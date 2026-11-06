import { useMemo, useState } from "react";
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
import { DataTable, FilterBar, useClientList, type Filter } from "@/ui/table";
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
  type Row = CashStatementDto["rows"][number];
  const kindName = (k: string) => t.finance.moveKinds[k as keyof typeof t.finance.moveKinds] ?? k;
  const filters = useMemo<Filter<Row>[]>(
    () => [
      { key: "q", label: t.exporting.note, kind: "text", get: (r) => `${r.note} ${r.actorName}` },
      { key: "kind", label: t.finance.movement, kind: "select", options: Object.entries(t.finance.moveKinds).map(([value, label]) => ({ value, label })), get: (r) => r.kind },
      { key: "dir", label: `${t.finance.in} / ${t.finance.out}`, kind: "select", options: [{ value: "in", label: t.finance.in }, { value: "out", label: t.finance.out }], get: (r) => (r.amount > 0 ? "in" : "out") },
      { key: "by", label: t.stockPages.by, kind: "select", get: (r) => r.actorName },
      { key: "at", label: t.stockPages.date, kind: "date", params: ["atFrom", "atTo"], get: (r) => r.at },
    ],
    [t],
  );
  const { list, filtered } = useClientList<Row>({ rows: st.data?.rows, filters, loading: st.isPending && !!placeId, error: null });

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
            <div className="print:hidden">
              <FilterBar list={list} />
              <DataTable
                list={list}
                rowKey={(r) => String(r.id)}
                emptyIcon={<BookOpenText className="size-6" />}
                empty={t.finance.noMoves}
                columns={[
                  {
                    key: "kind",
                    header: t.finance.movement,
                    primary: true,
                    cell: (r) => (
                      <>
                        <p className="text-ink">{kindName(r.kind)}</p>
                        {r.note && <p className="text-xs font-normal text-ink-3">{r.note}</p>}
                      </>
                    ),
                  },
                  { key: "at", header: t.stockPages.date, cell: (r) => <span className="whitespace-nowrap">{dateTime(r.at)}</span> },
                  { key: "by", header: t.stockPages.by, cell: (r) => r.actorName },
                  { key: "in", header: t.finance.in, align: "end", cell: (r) => <span className="tabular-nums text-ok">{r.amount > 0 ? fmt(r.amount) : ""}</span> },
                  { key: "out", header: t.finance.out, align: "end", cell: (r) => <span className="tabular-nums text-danger">{r.amount < 0 ? fmt(r.amount) : ""}</span> },
                  { key: "bal", header: t.finance.balance, align: "end", cell: (r) => <span className={cn("font-semibold tabular-nums", r.balance < 0 ? "text-danger" : "text-ink")}>{fmt(r.balance)}</span> },
                ]}
              />
            </div>
            {/* printed: every row the filters match, not just this page */}
            <table className="hidden w-full text-sm print:table">
              <thead className="text-xs">
                <tr>
                  <th className="py-1 text-start">{t.stockPages.date}</th>
                  <th className="py-1 text-start">{t.finance.movement}</th>
                  <th className="py-1 text-start">{t.stockPages.by}</th>
                  <th className="py-1 text-end">{t.finance.in}</th>
                  <th className="py-1 text-end">{t.finance.out}</th>
                  <th className="py-1 text-end">{t.finance.balance}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td className="py-1">{dateTime(r.at)}</td>
                    <td className="py-1">{kindName(r.kind)}{r.note && ` · ${r.note}`}</td>
                    <td className="py-1">{r.actorName}</td>
                    <td className="py-1 text-end tabular-nums">{r.amount > 0 ? fmt(r.amount) : ""}</td>
                    <td className="py-1 text-end tabular-nums">{r.amount < 0 ? fmt(r.amount) : ""}</td>
                    <td className="py-1 text-end tabular-nums">{fmt(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
