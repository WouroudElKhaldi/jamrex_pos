import { Injectable } from "@nestjs/common";
import type { LivePositionDto, TrackServerMessage } from "@pos/shared";
import type { WebSocket } from "ws";

/** What the hub needs to know about an open trip to accept and route its positions. */
export interface OpenTrip {
  id: string;
  branchId: string;
  vanId: string;
  employeeId: string;
}

/**
 * In-memory state of live tracking for this store's single API process: who is watching the
 * map, which phone is sending for which trip, and each open trip's latest position.
 * The database stays the record (trips, stored positions); this is only the live layer, rebuilt
 * from the database after a restart.
 */
@Injectable()
export class TrackingHub {
  /** map viewers per branch */
  private readonly viewers = new Map<string, Set<WebSocket>>();
  /** the phone currently sending for a trip */
  private readonly drivers = new Map<string, WebSocket>();
  /** open trips by id (null = looked up and not open) */
  private readonly trips = new Map<string, OpenTrip | null>();
  private readonly last = new Map<string, LivePositionDto>();

  addViewer(branchId: string, ws: WebSocket): void {
    let set = this.viewers.get(branchId);
    if (!set) this.viewers.set(branchId, (set = new Set()));
    set.add(ws);
  }

  removeViewer(branchId: string, ws: WebSocket): void {
    this.viewers.get(branchId)?.delete(ws);
  }

  setDriver(tripId: string, ws: WebSocket): void {
    const prev = this.drivers.get(tripId);
    if (prev && prev !== ws) send(prev, { t: "ended", tripId }); // the trip moved to another tab or phone
    this.drivers.set(tripId, ws);
  }

  removeDriver(ws: WebSocket): void {
    for (const [tripId, d] of this.drivers) if (d === ws) this.drivers.delete(tripId);
  }

  cachedTrip(tripId: string): OpenTrip | null | undefined {
    return this.trips.get(tripId);
  }

  cacheTrip(tripId: string, trip: OpenTrip | null): void {
    if (this.trips.size > 5000) this.trips.clear(); // bounded: closed ids are only negative cache
    this.trips.set(tripId, trip);
  }

  lastPosition(tripId: string): LivePositionDto | undefined {
    return this.last.get(tripId);
  }

  position(trip: OpenTrip, pos: LivePositionDto): void {
    this.last.set(trip.id, pos);
    this.broadcast(trip.branchId, { t: "pos", tripId: trip.id, vanId: trip.vanId, pos });
  }

  tripChanged(branchId: string, msg: TrackServerMessage): void {
    this.broadcast(branchId, msg);
  }

  tripEnded(trip: OpenTrip): void {
    this.trips.set(trip.id, null);
    this.last.delete(trip.id);
    const d = this.drivers.get(trip.id);
    if (d) send(d, { t: "ended", tripId: trip.id });
    this.drivers.delete(trip.id);
    this.broadcast(trip.branchId, { t: "trip_end", tripId: trip.id, vanId: trip.vanId });
  }

  private broadcast(branchId: string, msg: TrackServerMessage): void {
    const data = JSON.stringify(msg);
    for (const ws of this.viewers.get(branchId) ?? []) if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

export function send(ws: WebSocket, msg: TrackServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}
