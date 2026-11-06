import { Inject, Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import webpush from "web-push";
import type { Locale, PermissionKey, PushKeyDto, PushSubscribeInput } from "@pos/shared";
import { ENV, type Env } from "../../config/env";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { isPushEndpoint } from "./push.endpoint";
import { noticeText, noticeUrl, type Notice } from "./push.texts";

const VAPID_SETTING = "push.vapid";
const SEND_TTL_SECONDS = 24 * 60 * 60;

interface Vapid {
  publicKey: string;
  privateKey: string;
}

/**
 * Web push: the phone or browser subscribes once, then messages reach it even when the app is
 * closed. Keys are made per installation on first use and live in the database (so backups keep
 * them: new keys would cut off every phone). Sending never gets in the way of the work that caused
 * it: it runs after the transaction, and a failure is only logged.
 */
@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);
  private vapid: Promise<Vapid> | null = null;

  constructor(
    private readonly db: PrismaService,
    private readonly access: AccessService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private keys(): Promise<Vapid> {
    this.vapid ??= this.loadKeys().catch((e: unknown) => {
      this.vapid = null;
      throw e;
    });
    return this.vapid;
  }

  private async loadKeys(): Promise<Vapid> {
    const row = await this.db.setting.findUnique({ where: { key: VAPID_SETTING } });
    if (row) return row.value as unknown as Vapid;
    const made = webpush.generateVAPIDKeys();
    try {
      await this.db.setting.create({ data: { key: VAPID_SETTING, value: { publicKey: made.publicKey, privateKey: made.privateKey } } });
      return made;
    } catch (e) {
      // two first requests at once: the other one won, and its keys are the ones to use
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
        return (await this.db.setting.findUniqueOrThrow({ where: { key: VAPID_SETTING } })).value as unknown as Vapid;
      throw e;
    }
  }

  /** Who the push services can contact about this installation. */
  private subject(): string {
    const https = this.env.APP_ORIGINS.split(",").map((o) => o.trim()).find((o) => o.startsWith("https://"));
    return https ?? "mailto:admin@example.com";
  }

  async publicKey(): Promise<PushKeyDto> {
    return { publicKey: (await this.keys()).publicKey };
  }

  /** One device, one person: signing in as someone else on a phone moves its subscription to them. */
  async subscribe(input: PushSubscribeInput): Promise<void> {
    const ctx = RequestContextStore.get();
    const actor = ctx.actor!;
    if (!isPushEndpoint(input.endpoint)) throw new AppError("validation_failed", { endpoint: ["unknown_push_service"] });
    const data = { employeeId: actor.employeeId, sessionId: actor.sessionId, p256dh: input.keys.p256dh, auth: input.keys.auth, locale: input.locale, userAgent: ctx.userAgent.slice(0, 200) };
    await this.db.pushSubscription.upsert({ where: { endpoint: input.endpoint }, create: { endpoint: input.endpoint, ...data }, update: data });
  }

  async unsubscribe(endpoint: string): Promise<void> {
    await this.db.pushSubscription.deleteMany({ where: { endpoint, employeeId: RequestContextStore.get().actor!.employeeId } });
  }

  /** A shared phone must stop showing someone's alerts once they sign out. */
  async forgetSession(sessionId: string): Promise<void> {
    await this.db.pushSubscription.deleteMany({ where: { sessionId } });
  }

  /** From the settings screen: proves the whole path works on this person's devices. */
  async test(): Promise<number> {
    const rows = await this.db.pushSubscription.findMany({ where: { employeeId: RequestContextStore.get().actor!.employeeId } });
    if (!rows.length) throw new AppError("conflict", { _: ["push_not_enabled"] });
    await this.send(rows, { kind: "test" });
    return rows.length;
  }

  /** To one person, on every device of theirs. */
  toEmployee(employeeId: string, notice: Notice): void {
    void this.safely(async () => this.send(await this.db.pushSubscription.findMany({ where: { employeeId } }), notice));
  }

  /** To everyone holding one of these permissions in this branch, except the person who did it. */
  toPermission(branchId: string, anyOf: PermissionKey[], notice: Notice, exceptEmployeeId?: string): void {
    void this.safely(async () => {
      const rows = await this.db.pushSubscription.findMany({ where: exceptEmployeeId ? { employeeId: { not: exceptEmployeeId } } : {} });
      const allowed = new Map<string, boolean>();
      for (const employeeId of new Set(rows.map((r) => r.employeeId))) {
        const g = await this.access.effective(employeeId, branchId);
        allowed.set(employeeId, anyOf.some((k) => g[k] !== undefined));
      }
      await this.send(rows.filter((r) => allowed.get(r.employeeId)), notice);
    });
  }

  private async safely(fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (e) {
      this.log.warn(`push not sent: ${String(e)}`);
    }
  }

  private async send(rows: { id: string; endpoint: string; p256dh: string; auth: string; locale: string }[], notice: Notice): Promise<void> {
    if (!rows.length) return;
    const { publicKey, privateKey } = await this.keys();
    const vapidDetails = { subject: this.subject(), publicKey, privateKey };
    await Promise.all(
      rows.map(async (r) => {
        const locale: Locale = r.locale === "en" ? "en" : "ar";
        const payload = JSON.stringify({ ...noticeText(notice, locale), url: noticeUrl(notice), lang: locale, tag: notice.kind });
        try {
          await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload, { vapidDetails, TTL: SEND_TTL_SECONDS, timeout: 10_000 });
          await this.db.pushSubscription.updateMany({ where: { id: r.id }, data: { lastSentAt: new Date() } });
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // 404/410: the phone dropped this subscription, it will never work again
          if (status === 404 || status === 410) await this.db.pushSubscription.deleteMany({ where: { id: r.id } });
          else this.log.warn(`push failed (${status ?? "network"}) for subscription ${r.id}`);
        }
      }),
    );
  }

  /** Base minor units as text for a message, e.g. "$12.50". */
  async amount(minor: number): Promise<string> {
    const base = await this.db.currency.findFirst({ where: { isBase: true } });
    if (!base) return String(minor);
    return `${base.symbol}${(minor / 10 ** base.minorUnits).toFixed(base.minorUnits)}`;
  }
}
