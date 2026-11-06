import { useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpenText, Printer } from "lucide-react";
import type { CashStatementDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Button, Field, Select } from "@/ui/controls";
import { Alert, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { usePeriod, usePlaces } from "./shared";
import { useMajor, stamp } from "@/ui/export";

/** One account, one currency, a period: opening, every movement with its running balance, closing. */
export function StatementPage() {
  const { t, pick, dateTime } = useI18n();
  const money = useMoney();
  const [params, setParams] = useSearchParams();
  const places = usePlaces();
  const period = usePeriod("month");
  const placeId = params.get("place") ?? places.data?.find((p) => p.kind === "SAFE")?.id ?? places.data?.[0]?.id ?? "";
  const currencies = money.currencies.filter((c) => c.active);
  const [currency, setCurrency] = useState("");
  const cur = currency || currencies[0]?.code || "";
  const place = places.data?.find((p) => p.id === placeId);

  const st = useQuery({
    queryKey: ["cash-statement", placeId, cur, period.from, period.to],
    queryFn: () => api.get<CashStatementDto>(`/cash/places/${placeId}/statement?currency=${cur}&from=${period.from}&to=${period.to}`),
    enabled: !!placeId && !!cur,
  });
  const fmt = (n: number) => money.format(n, cur);

  const exMajor = useMajor();
  const exportRows = () => {
    const s = st.data;
    if (!s) return [[t.finance.stTitle]];
    return [
      [t.exporting.date, t.finance.movement, t.finance.in, t.finance.out, t.finance.balance, t.exporting.by, t.exporting.note],
      [period.from, t.finance.openingBal, null, null, exMajor(s.opening, cur), "", ""],
      ...s.rows.map((r) => [stamp(r.at), t.finance.moveKinds[r.kind as keyof typeof t.finance.moveKinds] ?? r.kind, r.amount > 0 ? exMajor(r.amount, cur) : null, r.amount < 0 ? exMajor(-r.amount, cur) : null, exMajor(r.balance, cur), r.actorName, r.note]),
      [period.to, t.finance.closingBal, exMajor(s.moneyIn, cur), exMajor(s.moneyOut, cur), exMajor(s.closing, cur), "", ""],
    ];
  };

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.finance.stTitle}
        subtitle={t.finance.stSubtitle}
        actions={st.data && <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>{t.finance.print}</Button>}
      />
      <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <Field label={t.finance.account}>
          {(p) => (
            <Select {...p} value={placeId} onChange={(e) => setParams({ place: e.target.value })} className="w-56">
              {places.data?.map((pl) => (
                <option key={pl.id} value={pl.id}>{pick(pl)}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t.cash.currency}>
          {(p) => (
            <Select {...p} value={cur} onChange={(e) => setCurrency(e.target.value)} className="w-32">
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>{c.code}</option>
              ))}
            </Select>
          )}
        </Field>
        <div className="pb-0.5">{period.bar}</div>
      </div>

      <div className="print-area">
        {place && (
          <p className="mb-3 hidden text-sm print:block">
            {pick(place)} · {cur} · {period.from} → {period.to}
          </p>
        )}
        {st.isPending ? (
          <Spinner />
        ) : st.isError || !st.data ? (
          <EmptyState icon={<BookOpenText className="size-6" />} title={t.finance.noMoves} />
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-4">
              <Tile label={t.finance.openingBal} value={fmt(st.data.opening)} />
              <Tile label={t.finance.in} value={fmt(st.data.moneyIn)} tone="ok" />
              <Tile label={t.finance.out} value={fmt(-st.data.moneyOut)} tone="danger" />
              <Tile label={t.finance.closingBal} value={fmt(st.data.closing)} strong />
            </div>
            {st.data.truncated && <div className="mb-3"><Alert tone="warn">{t.finance.truncated}</Alert></div>}
            {st.data.rows.length === 0 ? (
              <EmptyState icon={<BookOpenText className="size-6" />} title={t.finance.noMoves} />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-2 text-xs text-ink-3">
                    <tr>
                      <th className="px-4 py-3 text-start font-medium">{t.stockPages.date}</th>
                      <th className="px-4 py-3 text-start font-medium">{t.finance.movement}</th>
                      <th className="px-4 py-3 text-start font-medium">{t.stockPages.by}</th>
                      <th className="px-4 py-3 text-end font-medium">{t.finance.in}</th>
                      <th className="px-4 py-3 text-end font-medium">{t.finance.out}</th>
                      <th className="px-4 py-3 text-end font-medium">{t.finance.balance}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {st.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap text-ink-2">{dateTime(r.at)}</td>
                        <td className="px-4 py-2.5">
                          <p className="text-ink">{t.finance.moveKinds[r.kind as keyof typeof t.finance.moveKinds] ?? r.kind}</p>
                          {r.note && <p className="text-xs text-ink-3">{r.note}</p>}
                        </td>
                        <td className="px-4 py-2.5 text-ink-2">{r.actorName}</td>
                        <td className="px-4 py-2.5 text-end tabular-nums text-ok">{r.amount > 0 ? fmt(r.amount) : ""}</td>
                        <td className="px-4 py-2.5 text-end tabular-nums text-danger">{r.amount < 0 ? fmt(r.amount) : ""}</td>
                        <td className={cn("px-4 py-2.5 text-end font-semibold tabular-nums", r.balance < 0 ? "text-danger" : "text-ink")}>{fmt(r.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Tile({ label, value, tone, strong }: { label: string; value: string; tone?: "ok" | "danger"; strong?: boolean }) {
  return (
    <Card className={cn("p-4", strong && "border-brand")}>
      <p className="text-xs text-ink-3">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums", tone === "ok" ? "text-ok" : tone === "danger" ? "text-danger" : "text-ink")}>{value}</p>
    </Card>
  );
}
