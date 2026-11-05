import { DENOMINATIONS, formatAmount, type CurrencyDto, type DrawerCountInput } from "@pos/shared";
import { useI18n } from "@/i18n/i18n";
import { useMoney } from "@/lib/money";
import { Input } from "@/ui/controls";

/** Per-currency counting state: banknote counts (as typed) or a single total for currencies without notes. */
export type CountState = Record<string, { notes: Record<string, string>; total: string }>;

export const emptyCounts = (currencies: CurrencyDto[]): CountState =>
  Object.fromEntries(currencies.map((c) => [c.code, { notes: {}, total: "" }]));

/** Sum of a currency's count, in minor units (exact integer arithmetic). */
export function countedOf(code: string, s: CountState[string] | undefined, parse: (t: string, c?: string) => number | null): number | null {
  if (!s) return 0;
  const notes = DENOMINATIONS[code];
  if (notes) return notes.reduce((sum, n) => sum + n * (Number(s.notes[String(n)] || 0) || 0), 0);
  return s.total.trim() === "" ? 0 : parse(s.total, code);
}

export function toCountInputs(currencies: CurrencyDto[], state: CountState, parse: (t: string, c?: string) => number | null): DrawerCountInput[] | null {
  const out: DrawerCountInput[] = [];
  for (const c of currencies) {
    const counted = countedOf(c.code, state[c.code], parse);
    if (counted === null) return null;
    const notes = DENOMINATIONS[c.code];
    const denominations = notes
      ? Object.fromEntries(notes.map((n) => [String(n), Number(state[c.code]?.notes[String(n)] || 0)]).filter(([, q]) => (q as number) > 0))
      : undefined;
    out.push({ currency: c.code, counted, ...(denominations ? { denominations } : {}) });
  }
  return out;
}

/** Count one currency: a row per banknote ("100,000 × 3"), or one total box. */
export function CountPanel({ currency, state, onChange }: { currency: CurrencyDto; state: CountState[string]; onChange(s: CountState[string]): void }) {
  const { t, f, pick } = useI18n();
  const money = useMoney();
  const notes = DENOMINATIONS[currency.code];
  const total = countedOf(currency.code, state, money.parse);

  return (
    <section className="rounded-2xl border border-line p-4">
      <h3 className="mb-3 font-semibold text-ink">{f(t.cash.countIn, { currency: pick(currency) })}</h3>
      {notes ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {notes.map((n) => (
            <label key={n} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
              <span className="w-24 shrink-0 text-sm font-medium tabular-nums text-ink" dir="ltr">
                {formatAmount(n, currency.minorUnits).replace(/\.00$/, "")}
              </span>
              <span className="text-ink-3">×</span>
              <Input
                value={state.notes[String(n)] ?? ""}
                onChange={(e) => onChange({ ...state, notes: { ...state.notes, [String(n)]: e.target.value.replace(/\D/g, "") } })}
                inputMode="numeric"
                dir="ltr"
                className="h-9 text-center"
                aria-label={`${formatAmount(n, currency.minorUnits)} ${currency.code}`}
              />
            </label>
          ))}
        </div>
      ) : (
        <Input value={state.total} onChange={(e) => onChange({ ...state, total: e.target.value })} inputMode="decimal" dir="ltr" />
      )}
      <p className="mt-3 flex items-center justify-between text-sm">
        <span className="text-ink-3">{t.cash.total}</span>
        <span className="text-lg font-bold tabular-nums text-ink">{total === null ? "—" : money.format(total, currency.code)}</span>
      </p>
    </section>
  );
}
