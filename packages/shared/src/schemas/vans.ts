import { z } from "zod";
import { optionalText, text } from "./common.js";

// ───────────── Vans & live tracking ─────────────

/** Bump to ask every distributor for their consent again (the text on screen changed). */
export const TRACKING_CONSENT_VERSION = 1;

/** Positions are kept this long, then purged (the database refuses earlier deletes). */
export const VAN_POSITION_RETENTION_DAYS = 90;

export const vanInput = z.object({
  name: text(60),
  plate: optionalText(20),
  active: z.boolean().default(true),
});
export type VanInput = z.infer<typeof vanInput>;

export const tripStartInput = z.object({
  vanId: z.string().min(1).max(64),
  destination: optionalText(120),
});
export type TripStartInput = z.infer<typeof tripStartInput>;

export const tripDestinationInput = z.object({ destination: optionalText(120) });
export type TripDestinationInput = z.infer<typeof tripDestinationInput>;

/** One fix from the distributor's phone, as sent over the tracking socket. */
export const positionFix = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  /** metres */
  accuracy: z.number().finite().min(0).max(100_000).nullable().default(null),
  /** metres per second */
  speed: z.number().finite().min(0).max(100).nullable().default(null),
  heading: z.number().finite().min(0).max(360).nullable().default(null),
  /** when the phone took it, epoch ms */
  at: z.number().int().positive(),
});
export type PositionFix = z.infer<typeof positionFix>;

/** Messages the phone sends on the socket. */
export const trackClientMessage = z.discriminatedUnion("t", [
  z.object({ t: z.literal("pos"), tripId: z.string().min(1).max(64), fix: positionFix }),
  z.object({ t: z.literal("ping") }),
]);
export type TrackClientMessage = z.infer<typeof trackClientMessage>;

export interface VanDto {
  id: string;
  name: string;
  plate: string;
  active: boolean;
  /** the open trip in this van, if any */
  openTripId: string | null;
}

export interface LivePositionDto {
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  /** ISO time the phone took it */
  at: string;
}

export interface TripDto {
  id: string;
  vanId: string;
  vanName: string;
  employeeId: string;
  employeeName: string;
  destination: string;
  startedAt: string;
  endedAt: string | null;
  endedByName: string | null;
  /** last known position (live map), null before the first fix */
  last: LivePositionDto | null;
}

export interface TripPathDto {
  trip: TripDto;
  /** [lat, lng, epoch ms] in time order */
  points: Array<[number, number, number]>;
}

export interface TrackingMeDto {
  /** consent given for the current text version */
  consented: boolean;
  consentVersion: number;
  /** the distributor's own open trip */
  openTrip: TripDto | null;
}

/** Messages the server pushes to the live map. */
export type TrackServerMessage =
  | { t: "pos"; tripId: string; vanId: string; pos: LivePositionDto }
  | { t: "trip"; trip: TripDto }
  | { t: "trip_end"; tripId: string; vanId: string }
  | { t: "ended"; tripId: string }
  | { t: "ready" }
  | { t: "pong" }
  | { t: "error"; code: string };
