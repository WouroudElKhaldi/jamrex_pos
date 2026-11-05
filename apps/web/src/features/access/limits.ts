import type { LimitKind } from "@pos/shared";

/**
 * Limits are stored as integers (basis points, minor currency units, base units) and shown in
 * everyday units (%, dollars, pieces). These two functions are the only place that converts.
 */
export function limitToDisplay(kind: LimitKind, stored: number, minorUnits: number): string {
  if (kind === "percent") return String(stored / 100);
  if (kind === "amount") return String(stored / 10 ** minorUnits);
  return String(stored);
}

/** Parses what the user typed; returns null for anything that isn't a clean non-negative number. */
export function limitFromDisplay(kind: LimitKind, typed: string, minorUnits: number): number | null {
  const s = typed.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".") as [string, string?];
  const decimals = kind === "percent" ? 2 : kind === "amount" ? minorUnits : 0;
  if (frac.length > decimals) return null;
  // exact integer arithmetic on the digits: no floating point between the screen and the database
  return Number(whole + frac.padEnd(decimals, "0"));
}
