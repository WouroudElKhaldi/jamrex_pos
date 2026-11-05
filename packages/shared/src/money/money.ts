import { Fraction } from "./fraction.js";

/**
 * Money rules (see DESIGN.md §9):
 *  - every amount is an integer in its currency's smallest unit (USD cents, whole LBP);
 *  - a rate says how many minor units of a currency equal ONE major unit of the base currency
 *    (Jamrex: LBP rate 89,500 = 89,500 LBP per $1; the base itself has rate 10^minorUnits = 100);
 *  - conversions are exact fractions; rounding happens once, on purpose, at the end.
 */

export interface CurrencySpec {
  code: string;
  minorUnits: number;
  /** cash rounding step in minor units (LBP 5000); 1 = none */
  roundingStep: number;
}

/** A currency with the rate in force for this transaction. */
export interface PricedCurrency extends CurrencySpec {
  /** minor units of this currency per ONE major unit of the base currency */
  perBaseMajor: number;
}

export const pow10 = (n: number): number => 10 ** n;

/** The base currency described as a PricedCurrency (its own rate is 10^minorUnits). */
export function asBase(c: CurrencySpec): PricedCurrency {
  return { ...c, perBaseMajor: pow10(c.minorUnits) };
}

/** Exact value, in base minor units, of `amount` minor units of currency `c`. */
export function toBase(amount: number, c: PricedCurrency, baseMinorUnits: number): Fraction {
  return Fraction.of(amount).mul(Fraction.of(pow10(baseMinorUnits), c.perBaseMajor));
}

/** Exact value, in minor units of `c`, of a base amount (a whole number or a fraction). */
export function fromBase(base: Fraction | number, c: PricedCurrency, baseMinorUnits: number): Fraction {
  const b = typeof base === "number" ? Fraction.of(base) : base;
  return b.mul(Fraction.of(c.perBaseMajor, pow10(baseMinorUnits)));
}

export type RoundMode = "nearest" | "up" | "down";

/** Rounds to a multiple of `step` (cash rounding). Half rounds away from zero. */
export function roundToStep(value: Fraction | number, step: number, mode: RoundMode = "nearest"): number {
  const v = typeof value === "number" ? Fraction.of(value) : value;
  const units = v.div(Fraction.of(step));
  const n = mode === "up" ? units.ceil() : mode === "down" ? units.floor() : units.round();
  return Number(n * BigInt(step));
}

/**
 * Reads an amount typed by a person: Western or Arabic-Indic digits, comma or Arabic thousands
 * separators, a point (or Arabic decimal separator) for decimals. Returns minor units, or null when
 * the text isn't a clean non-negative amount with no more decimals than the currency has.
 * No floating point: the digits are joined as text and read once as an integer.
 */
export function parseAmount(text: string, minorUnits: number): number | null {
  const s = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[,\s٬ ]/g, "")
    .replace(/٫/g, ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".") as [string, string?];
  if (frac.length > minorUnits) return null;
  const n = Number(whole + frac.padEnd(minorUnits, "0"));
  return Number.isSafeInteger(n) ? n : null;
}

/** "12.50", "1,300,000": the canonical text of an amount, digits only (no symbol). */
export function formatAmount(minor: number, minorUnits: number, opts: { grouping?: boolean } = {}): string {
  const neg = minor < 0;
  const abs = String(Math.abs(minor)).padStart(minorUnits + 1, "0");
  const whole = minorUnits > 0 ? abs.slice(0, -minorUnits) : abs;
  const frac = minorUnits > 0 ? abs.slice(-minorUnits) : "";
  const grouped = opts.grouping === false ? whole : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}
