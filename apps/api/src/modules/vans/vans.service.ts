import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { Van, VanTrip } from "@prisma/client";
import {
  TRACKING_CONSENT_VERSION,
  VAN_POSITION_RETENTION_DAYS,
  type LivePositionDto,
  type PositionFix,
  type TrackingMeDto,
  type TripDestinationInput,
  type TripDto,
  type TripPathDto,
  type TripStartInput,
  type VanDto,
  type VanInput,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { PushService } from "../push/push.service";
import { TrackingHub, type OpenTrip } from "./tracking.hub";

/**
 * Storing vs broadcasting: every fix is pushed to the live map at once, but a fix is only saved
 * when the van moved STORE_MIN_METRES since the last saved one, or STORE_MAX_GAP_MS passed
 * (so a parked van still leaves a point a minute), and never more than one per STORE_MIN_GAP_MS.
 * Fixes vaguer than STORE_MAX_ACCURACY metres are shown live but not saved in the path.
 */
const STORE_MIN_METRES = 25;
const STORE_MIN_GAP_MS = 2_000;
const STORE_MAX_GAP_MS = 60_000;
const STORE_MAX_ACCURACY = 150;
/** a phone clock further off than this is replaced by the server's time */
const MAX_CLOCK_SKEW_MS = 2 * 60_000;
const PURGE_EVERY_MS = 6 * 60 * 60_000;

const tripInclude = { van: true } as const;
type TripRow = VanTrip & { van: Van };

const iso = (d: Date) => d.toISOString();

function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

const openTrip = (t: VanTrip): OpenTrip => ({ id: t.id, branchId: t.branchId, vanId: t.vanId, employeeId: t.employeeId });

/** Vans, trips, the distributor's consent, and the positions phones send during a trip. */
@Injectable()
export class VansService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("Vans");
  private purgeTimer: NodeJS.Timeout | null = null;
  /** last saved fix per trip, to decide whether the next one is worth saving */
  private readonly lastStored = new Map<string, { at: number; lat: number; lng: number }>();

  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
    private readonly hub: TrackingHub,
    private readonly push: PushService,
  ) {}

  onModuleInit(): void {
    // the database refuses deletes of positions younger than the retention, so this is the only cleanup
    const run = () => void this.purge().catch((e: unknown) => this.log.warn(`position purge failed: ${String(e)}`));
    setTimeout(run, 30_000).unref();
    this.purgeTimer = setInterval(run, PURGE_EVERY_MS);
    this.purgeTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.purgeTimer) clearInterval(this.purgeTimer);
  }

  async purge(): Promise<number> {
    // one hour of margin over the database's own 90-day rule, so clock rounding never trips the trigger
    const before = new Date(Date.now() - VAN_POSITION_RETENTION_DAYS * 86_400_000 - 3_600_000);
    const { count } = await this.db.vanPosition.deleteMany({ where: { savedAt: { lt: before } } });
    if (count > 0) this.log.log(`purged ${count} van positions older than ${VAN_POSITION_RETENTION_DAYS} days`);
    return count;
  }

  private branch(): string {
    const b = RequestContextStore.get().branchId;
    if (!b) throw new AppError("forbidden");
    return b;
  }

  private tripDto(t: TripRow, last: LivePositionDto | null = null): TripDto {
    return {
      id: t.id,
      vanId: t.vanId,
      vanName: t.van.name,
      employeeId: t.employeeId,
      employeeName: t.employeeName,
      destination: t.destination,
      startedAt: iso(t.startedAt),
      endedAt: t.endedAt ? iso(t.endedAt) : null,
      endedByName: t.endedByName,
      last,
    };
  }

  // ───────────── Vans ─────────────

  async vans(): Promise<VanDto[]> {
    const branchId = this.branch();
    const rows = await this.db.van.findMany({
      where: { branchId },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: { trips: { where: { endedAt: null }, select: { id: true } } },
    });
    return rows.map((v) => ({ id: v.id, name: v.name, plate: v.plate, active: v.active, openTripId: v.trips[0]?.id ?? null }));
  }

  createVan(input: VanInput): Promise<VanDto> {
    const branchId = this.branch();
    return this.db.write(async (tx) => {
      const v = await tx.van.create({ data: { branchId, name: input.name, plate: input.plate, active: input.active } });
      await this.audit.record(tx, { action: "van.create", entity: "van", entityId: v.id, summary: v.name, after: input });
      return { id: v.id, name: v.name, plate: v.plate, active: v.active, openTripId: null };
    });
  }

  updateVan(id: string, input: VanInput): Promise<VanDto> {
    const branchId = this.branch();
    return this.db.write(async (tx) => {
      const before = await tx.van.findFirst({ where: { id, branchId } });
      if (!before) throw new AppError("not_found");
      const open = await tx.vanTrip.findFirst({ where: { vanId: id, endedAt: null }, select: { id: true } });
      if (!input.active && open) throw new AppError("conflict", { active: ["van_on_trip"] });
      const v = await tx.van.update({ where: { id }, data: { name: input.name, plate: input.plate, active: input.active } });
      await this.audit.record(tx, {
        action: "van.update",
        entity: "van",
        entityId: id,
        summary: before.name === v.name ? v.name : `${before.name} → ${v.name}`,
        before: { name: before.name, plate: before.plate, active: before.active },
        after: input,
      });
      return { id: v.id, name: v.name, plate: v.plate, active: v.active, openTripId: open?.id ?? null };
    });
  }

  // ───────────── The distributor ─────────────

  async me(): Promise<TrackingMeDto> {
    const actor = RequestContextStore.get().actor!;
    const consent = await this.db.trackingConsent.findFirst({ where: { employeeId: actor.employeeId, version: TRACKING_CONSENT_VERSION } });
    const trip = await this.db.vanTrip.findFirst({ where: { employeeId: actor.employeeId, endedAt: null }, include: tripInclude });
    return {
      consented: !!consent,
      consentVersion: TRACKING_CONSENT_VERSION,
      openTrip: trip ? this.tripDto(trip, this.hub.lastPosition(trip.id) ?? null) : null,
    };
  }

  consent(): Promise<TrackingMeDto> {
    const ctx = RequestContextStore.get();
    const actor = ctx.actor!;
    return this.db
      .write(async (tx) => {
        await tx.trackingConsent.create({ data: { employeeId: actor.employeeId, version: TRACKING_CONSENT_VERSION, ip: ctx.ip, userAgent: ctx.userAgent } });
        await this.audit.record(tx, {
          action: "tracking.consent",
          entity: "employee",
          entityId: actor.employeeId,
          summary: `Location sharing during trips accepted (v${TRACKING_CONSENT_VERSION})`,
        });
      })
      .then(() => this.me());
  }

  async startTrip(input: TripStartInput): Promise<TripDto> {
    const branchId = this.branch();
    const actor = RequestContextStore.get().actor!;
    const consent = await this.db.trackingConsent.findFirst({ where: { employeeId: actor.employeeId, version: TRACKING_CONSENT_VERSION } });
    if (!consent) throw new AppError("conflict", { consent: ["consent_required"] });
    const trip = await this.db.write(async (tx) => {
      const van = await tx.van.findFirst({ where: { id: input.vanId, branchId } });
      if (!van || !van.active) throw new AppError("validation_failed", { vanId: ["unknown_van"] });
      if (await tx.vanTrip.findFirst({ where: { vanId: van.id, endedAt: null }, select: { id: true } })) {
        throw new AppError("conflict", { vanId: ["van_on_trip"] });
      }
      if (await tx.vanTrip.findFirst({ where: { employeeId: actor.employeeId, endedAt: null }, select: { id: true } })) {
        throw new AppError("conflict", { vanId: ["already_on_trip"] });
      }
      const t = await tx.vanTrip.create({
        data: { branchId, vanId: van.id, employeeId: actor.employeeId, employeeName: actor.displayName, destination: input.destination },
        include: tripInclude,
      });
      await this.audit.record(tx, {
        action: "trip.start",
        entity: "van_trip",
        entityId: t.id,
        summary: `${van.name}${t.destination ? ` → ${t.destination}` : ""}`,
        after: { vanId: van.id, destination: t.destination },
      });
      return t;
    });
    this.hub.cacheTrip(trip.id, openTrip(trip));
    const dto = this.tripDto(trip);
    this.hub.tripChanged(branchId, { t: "trip", trip: dto });
    this.push.toPermission(branchId, ["vans.view_map"], { kind: "trip_started", by: actor.displayName, van: trip.van.name }, actor.employeeId);
    return dto;
  }

  /** The driver may change their own trip; vans.manage may change anyone's in the branch. */
  private async ownOrManaged(id: string, canManage: boolean): Promise<TripRow> {
    const branchId = this.branch();
    const actor = RequestContextStore.get().actor!;
    const t = await this.db.vanTrip.findFirst({ where: { id, branchId }, include: tripInclude });
    if (!t) throw new AppError("not_found");
    if (t.employeeId !== actor.employeeId && !canManage) throw new AppError("forbidden");
    if (t.endedAt) throw new AppError("conflict", { trip: ["trip_ended"] });
    return t;
  }

  async setDestination(id: string, input: TripDestinationInput, canManage: boolean): Promise<TripDto> {
    const t = await this.ownOrManaged(id, canManage);
    const updated = await this.db.write(async (tx) => {
      const u = await tx.vanTrip.update({ where: { id }, data: { destination: input.destination }, include: tripInclude });
      await this.audit.record(tx, {
        action: "trip.destination",
        entity: "van_trip",
        entityId: id,
        summary: `${t.van.name}: ${t.destination || "—"} → ${input.destination || "—"}`,
        before: { destination: t.destination },
        after: { destination: input.destination },
      });
      return u;
    });
    const dto = this.tripDto(updated, this.hub.lastPosition(id) ?? null);
    this.hub.tripChanged(updated.branchId, { t: "trip", trip: dto });
    return dto;
  }

  async endTrip(id: string, canManage: boolean): Promise<TripDto> {
    const t = await this.ownOrManaged(id, canManage);
    const actor = RequestContextStore.get().actor!;
    const ended = await this.db.write(async (tx) => {
      const { count } = await tx.vanTrip.updateMany({
        where: { id, endedAt: null },
        data: { endedAt: new Date(), endedById: actor.employeeId, endedByName: actor.displayName },
      });
      if (count === 0) throw new AppError("conflict", { trip: ["trip_ended"] });
      const byOther = t.employeeId !== actor.employeeId;
      await this.audit.record(tx, {
        action: "trip.end",
        entity: "van_trip",
        entityId: id,
        summary: `${t.van.name}, ${t.employeeName}${byOther ? ` (ended by ${actor.displayName})` : ""}`,
      });
      return tx.vanTrip.findUniqueOrThrow({ where: { id }, include: tripInclude });
    });
    // save where the trip ended, even if it was too close to the last saved point
    const last = this.hub.lastPosition(id);
    if (last) await this.savePosition(id, last).catch(() => undefined);
    this.lastStored.delete(id);
    this.hub.tripEnded(openTrip(t));
    this.push.toPermission(t.branchId, ["vans.view_map"], { kind: "trip_ended", by: t.employeeName, van: t.van.name }, actor.employeeId);
    return this.tripDto(ended);
  }

  // ───────────── The owner's map ─────────────

  async live(): Promise<TripDto[]> {
    const branchId = this.branch();
    const trips = await this.db.vanTrip.findMany({ where: { branchId, endedAt: null }, include: tripInclude, orderBy: { startedAt: "asc" } });
    const out: TripDto[] = [];
    for (const t of trips) {
      let last = this.hub.lastPosition(t.id) ?? null;
      if (!last) {
        const p = await this.db.vanPosition.findFirst({ where: { tripId: t.id }, orderBy: { at: "desc" } });
        if (p) last = { lat: p.lat, lng: p.lng, accuracy: p.accuracy, speed: p.speed, heading: p.heading, at: iso(p.at) };
      }
      out.push(this.tripDto(t, last));
    }
    return out;
  }

  async trips(q: { vanId?: string; limit: number }): Promise<TripDto[]> {
    const branchId = this.branch();
    const rows = await this.db.vanTrip.findMany({
      where: { branchId, vanId: q.vanId },
      include: tripInclude,
      orderBy: { startedAt: "desc" },
      take: q.limit,
    });
    return rows.map((t) => this.tripDto(t));
  }

  async path(id: string): Promise<TripPathDto> {
    const branchId = this.branch();
    const t = await this.db.vanTrip.findFirst({ where: { id, branchId }, include: tripInclude });
    if (!t) throw new AppError("not_found");
    const pts = await this.db.vanPosition.findMany({ where: { tripId: id }, orderBy: { at: "asc" }, select: { lat: true, lng: true, at: true }, take: 20_000 });
    return { trip: this.tripDto(t), points: pts.map((p) => [p.lat, p.lng, p.at.getTime()]) };
  }

  // ───────────── Positions from the phone ─────────────

  /** The open trip `tripId` if it belongs to this employee, else null. Cached; the hub is told on start/end. */
  async tripForDriver(tripId: string, employeeId: string): Promise<OpenTrip | null> {
    let trip = this.hub.cachedTrip(tripId);
    if (trip === undefined) {
      const t = await this.db.vanTrip.findFirst({ where: { id: tripId, endedAt: null } });
      trip = t ? openTrip(t) : null;
      this.hub.cacheTrip(tripId, trip);
    }
    return trip && trip.employeeId === employeeId ? trip : null;
  }

  async ingest(trip: OpenTrip, fix: PositionFix): Promise<void> {
    const now = Date.now();
    const at = Math.abs(fix.at - now) > MAX_CLOCK_SKEW_MS ? now : fix.at;
    const pos: LivePositionDto = { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, speed: fix.speed, heading: fix.heading, at: new Date(at).toISOString() };
    this.hub.position(trip, pos);

    if (fix.accuracy !== null && fix.accuracy > STORE_MAX_ACCURACY) return;
    const prev = this.lastStored.get(trip.id);
    if (prev) {
      const gap = at - prev.at;
      if (gap < STORE_MIN_GAP_MS) return;
      if (gap < STORE_MAX_GAP_MS && metres(prev, fix) < STORE_MIN_METRES) return;
    }
    await this.savePosition(trip.id, pos);
  }

  private async savePosition(tripId: string, pos: LivePositionDto): Promise<void> {
    const at = new Date(pos.at);
    this.lastStored.set(tripId, { at: at.getTime(), lat: pos.lat, lng: pos.lng });
    await this.db.vanPosition.create({
      data: { tripId, at, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, speed: pos.speed, heading: pos.heading },
    });
  }
}
