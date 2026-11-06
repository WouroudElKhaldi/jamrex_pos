import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatAmount, parseAmount, type CurrencyDto } from "@pos/shared";
import { api } from "./api";

export const currenciesQuery = { queryKey: ["currencies"], queryFn: () => api.get<CurrencyDto[]>("/currencies"), staleTime: 300_000 } as const;

/**
 * Every amount is wrapped in a left-to-right isolate (U+2066 … U+2069) so that inside Arabic,
 * right-to-left text the sign, digits and symbol are never reordered: "-$9.25" stays "-$9.25"
 * and "-1,120,000 ل.ل." doesn't become "ل.ل. 1,120,000-". The marks are invisible.
 */
const ltr = (s: string) => `⁦${s}⁩`;

/**
 * Money on screen. Amounts are integers in minor units everywhere; this is the only place they
 * become text, and parsing goes through the shared exact parser (no floating point).
 */
export function useMoney() {
  const q = useQuery(currenciesQuery);
  const currencies = useMemo(() => q.data ?? [], [q.data]);
  const base = useMemo(() => currencies.find((c) => c.isBase), [currencies]);
  const byCode = useMemo(() => new Map(currencies.map((c) => [c.code, c])), [currencies]);

  const format = useCallback(
    (minor: number | null | undefined, code?: string) => {
      const c = code ? byCode.get(code) : base;
      if (minor === null || minor === undefined || !c) return "—";
      // the sign goes before the symbol: -$1,499.44, not $-1,499.44
      const sign = minor < 0 ? "-" : "";
      const n = formatAmount(Math.abs(minor), c.minorUnits);
      return ltr(c.symbol === "$" ? `${sign}$${n}` : `${sign}${n} ${c.symbol}`);
    },
    [base, byCode],
  );

  /** milli-minor units (costs) → "$1.2345" with only the decimals that matter */
  const formatMilli = useCallback(
    (milli: number | null | undefined) => {
      if (milli === null || milli === undefined || !base) return "—";
      const sign = milli < 0 ? "-" : "";
      const digits = base.minorUnits + 3;
      const text = formatAmount(Math.abs(milli), digits).replace(/0+$/, "").replace(/\.$/, "");
      const [w, f = ""] = text.split(".");
      const shown = f.length < base.minorUnits ? `${w}.${f.padEnd(base.minorUnits, "0")}` : `${w}.${f}`;
      return ltr(base.symbol === "$" ? `${sign}$${shown}` : `${sign}${shown} ${base.symbol}`);
    },
    [base],
  );

  const parse = useCallback((text: string, code?: string) => {
    const c = code ? byCode.get(code) : base;
    return c ? parseAmount(text, c.minorUnits) : null;
  }, [base, byCode]);

  const parseMilli = useCallback((text: string) => (base ? parseAmount(text, base.minorUnits + 3) : null), [base]);

  /** minor units → the plain text an input shows (no grouping, no symbol) */
  const toInput = useCallback(
    (minor: number | null | undefined, code?: string) => {
      const c = code ? byCode.get(code) : base;
      return minor === null || minor === undefined || !c ? "" : formatAmount(minor, c.minorUnits, { grouping: false });
    },
    [base, byCode],
  );

  return { ready: !!base, base, currencies, byCode, format, formatMilli, parse, parseMilli, toInput };
}
