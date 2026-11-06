import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpRight, Lock, Plus, Receipt, Unlock, Vault, Wallet } from "lucide-react";
import type { CashPlaceDto, ShiftDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button } from "@/ui/controls";
import { Alert, Badge, Card, PageHeader, Spinner } from "@/ui/layout";
import { DataTable, FilterBar, useClientList, type Filter } from "@/ui/table";
import { PaymentSheet } from "../payments/PaymentSheet";
import { CountSheet, HandOverSheet, IncomeSheet } from "./CashSheets";
import { useMajor, stamp } from "@/ui/export";

/** the server returns the newest shifts only */
const SHIFTS_SHOWN = 50;

type SheetKind = "open" | "close" | "expense" | "income" | "handOver" | null;

export function CashPage() {
  const { t } = useI18n();
  const { me, can } = useSession();
  const shift = useQuery({ queryKey: ["shift", me.id], queryFn: () => api.get<ShiftDto | null>("/cash/shift") });
  const places = useQuery({ queryKey: ["cash-places", me.branchId], queryFn: () => api.get<CashPlaceDto[]>("/cash/places") });
  const [sheet, setSheet] = useState<SheetKind>(null);
  const drawers = places.data?.filter((p) => p.kind === "DRAWER" && p.active) ?? [];

  const exMajor = useMajor();
  const { pick: exPick } = useI18n();
  // every closed shift with its counted, expected and variance per currency
  const exportRows = async () => {
    const shifts = await api.get<ShiftDto[]>("/cash/shifts");
    const placeName = (id: string) => {
      const p = places.data?.find((x) => x.id === id);
      return p ? exPick(p) : "";
    };
    return [
      [t.exporting.number, t.exporting.by, t.finance.account, t.exporting.opened, t.exporting.closed, t.exporting.currency, t.cash.counted, t.cash.expected, t.cash.variance],
      ...shifts.flatMap((s) =>
        (s.closing ?? [{ currency: "", counted: null as number | null, expected: null as number | null, variance: null as number | null }]).map((c) => [
          s.number,
          s.employeeName,
          placeName(s.cashPlaceId),
          stamp(s.openedAt),
          s.closedAt ? stamp(s.closedAt) : t.dayReport.open,
          c.currency,
          c.counted == null ? null : exMajor(c.counted, c.currency),
          c.expected == null ? null : exMajor(c.expected, c.currency),
          c.variance == null ? null : exMajor(c.variance, c.currency),
        ]),
      ),
    ];
  };

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.cash.title} subtitle={t.cash.subtitle} />
      {shift.isPending || places.isPending ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-6">
          {shift.data ? (
            <ShiftCard shift={shift.data} places={places.data ?? []} onAction={setSheet} />
          ) : (
            can("drawer.open") && (
              <Card className="flex flex-wrap items-center gap-4 p-6">
                <div className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-ink-3">
                  <Lock className="size-6" />
                </div>
                <div className="flex-1">
                  <h2 className="font-semibold text-ink">{t.cash.noShift}</h2>
                  <p className="text-sm text-ink-2">{t.cash.noShiftHint}</p>
                </div>
                <Button size="lg" icon={<Unlock className="size-5" />} onClick={() => setSheet("open")} disabled={drawers.length === 0}>
                  {t.cash.openShift}
                </Button>
              </Card>
            )
          )}

          {places.data?.some((p) => p.balances) && <PlacesCard places={places.data} />}
          {can("cash.expense") && (
            <Link to="/payments" className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 text-sm font-medium text-ink transition hover:border-brand">
              <Receipt className="size-5 text-brand" />
              <span className="flex-1">{t.payments.title}</span>
              <ArrowUpRight className="size-4 text-ink-3 rtl:-scale-x-100" />
            </Link>
          )}
          {can("drawer.open") && <ShiftsCard places={places.data ?? []} />}
        </div>
      )}

      {sheet === "open" && <CountSheet mode="open" drawers={drawers} onClose={() => setSheet(null)} />}
      {sheet === "close" && shift.data && <CountSheet mode="close" shift={shift.data} drawers={drawers} onClose={() => setSheet(null)} />}
      {sheet === "expense" && <PaymentSheet shift={shift.data ?? null} places={places.data ?? []} onClose={() => setSheet(null)} />}
      {sheet === "income" && <IncomeSheet onClose={() => setSheet(null)} />}
      {sheet === "handOver" && shift.data && <HandOverSheet shift={shift.data} places={places.data ?? []} onClose={() => setSheet(null)} />}
    </>
  );
}

const ROWS = ["opening", "sales", "change", "refunds", "expenses", "otherIncome", "debtPayments", "transfersIn", "transfersOut", "countDiff"] as const;

function ShiftCard({ shift, places, onAction }: { shift: ShiftDto; places: CashPlaceDto[]; onAction(s: SheetKind): void }) {
  const { t, f, pick, ago } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const drawer = places.find((p) => p.id === shift.cashPlaceId);
  const currencies = Object.keys(shift.summary);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 border-b border-line bg-brand-soft/40 px-6 py-4">
        <div className="grid size-11 place-items-center rounded-2xl bg-brand text-brand-ink">
          <Wallet className="size-5" />
        </div>
        <div className="flex-1">
          <p className="font-semibold text-ink">
            {drawer ? pick(drawer) : t.cash.drawer} · {f(t.cash.shift, { n: shift.number })}
          </p>
          <p className="text-sm text-ink-2">{f(t.cash.since, { when: ago(shift.openedAt) })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("cash.expense") && (
            <Button variant="secondary" icon={<Receipt className="size-4" />} onClick={() => onAction("expense")}>
              {t.cash.actions.expense}
            </Button>
          )}
          <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => onAction("income")}>
            {t.cash.actions.income}
          </Button>
          {(can("cash.transfer") || can("cash.safe")) && (
            <Button variant="secondary" icon={<ArrowDownToLine className="size-4" />} onClick={() => onAction("handOver")}>
              {t.cash.actions.handOver}
            </Button>
          )}
          {can("drawer.close") && (
            <Button icon={<Lock className="size-4" />} onClick={() => onAction("close")}>
              {t.cash.actions.close}
            </Button>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3">
            <tr>
              <th className="px-6 py-3 text-start font-medium" />
              {currencies.map((c) => (
                <th key={c} className="px-6 py-3 text-end font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ROWS.filter((r) => r === "opening" || currencies.some((c) => shift.summary[c]![r] !== 0)).map((r) => (
              <tr key={r}>
                <td className="px-6 py-2.5 text-ink-2">{t.cash[r]}</td>
                {currencies.map((c) => {
                  const n = shift.summary[c]![r];
                  return (
                    <td key={c} className={cn("px-6 py-2.5 text-end tabular-nums", n < 0 ? "text-danger" : "text-ink")}>
                      {money.format(n, c)}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="bg-surface-2 font-semibold">
              <td className="px-6 py-3 text-ink">{t.cash.expected}</td>
              {currencies.map((c) => {
                const e = shift.summary[c]!.expected;
                return (
                  <td key={c} className="px-6 py-3 text-end tabular-nums text-ink">
                    {e === null ? <span className="text-xs font-normal text-ink-3">{t.cash.hiddenExpected}</span> : money.format(e, c)}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function PlacesCard({ places }: { places: CashPlaceDto[] }) {
  const { t, pick } = useI18n();
  const money = useMoney();
  return (
    <Card className="p-6">
      <h2 className="mb-4 flex items-center gap-2 font-semibold text-ink">
        <Vault className="size-5 text-ink-3" />
        {t.cash.places}
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {places
          .filter((p) => p.active)
          .map((p) => (
            <div key={p.id} className="rounded-2xl border border-line p-4">
              <p className="text-sm text-ink-3">{pick(p)}</p>
              {Object.entries(p.balances ?? {}).length === 0 ? (
                <p className="mt-1 text-ink-3">—</p>
              ) : (
                Object.entries(p.balances ?? {}).map(([cur, n]) => (
                  <p key={cur} className={cn("mt-1 text-lg font-semibold tabular-nums", n < 0 ? "text-danger" : "text-ink")}>
                    {money.format(n, cur)}
                  </p>
                ))
              )}
            </div>
          ))}
      </div>
    </Card>
  );
}

function ShiftsCard({ places }: { places: CashPlaceDto[] }) {
  const { t, f, pick, dateTime } = useI18n();
  const money = useMoney();
  const shifts = useQuery({ queryKey: ["shifts"], queryFn: () => api.get<ShiftDto[]>("/cash/shifts") });
  const closed = useMemo(() => shifts.data?.filter((s) => s.status === "CLOSED") ?? [], [shifts.data]);
  const drawerName = (id: string) => {
    const d = places.find((p) => p.id === id);
    return d ? pick(d) : "";
  };
  // exact, short or over: the worst currency decides
  const result = (s: ShiftDto) => (s.closing?.some((c) => c.variance < 0) ? "short" : s.closing?.some((c) => c.variance > 0) ? "over" : "exact");
  const filters = useMemo<Filter<ShiftDto>[]>(
    () => [
      { key: "q", label: t.stockPages.by, kind: "text", get: (s) => `${s.employeeName} ${s.number}` },
      { key: "closed", label: t.exporting.closed, kind: "date", params: ["closedFrom", "closedTo"], get: (s) => s.closedAt ?? "" },
      { key: "drawer", label: t.cash.drawer, kind: "select", options: places.map((p) => ({ value: p.id, label: pick(p) })), get: (s) => s.cashPlaceId },
      { key: "result", label: t.exporting.status, kind: "select", options: (["exact", "short", "over"] as const).map((k) => ({ value: k, label: t.cash[k] })), get: result },
    ],
    [t, places, pick],
  );
  const { list } = useClientList<ShiftDto>({ rows: closed, filters, loading: shifts.isPending, error: shifts.error, retry: () => void shifts.refetch() });
  if (!shifts.isPending && closed.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 font-semibold text-ink">{t.cash.shifts}</h2>
      {(shifts.data?.length ?? 0) >= SHIFTS_SHOWN && <div className="mb-3"><Alert tone="warn">{f(t.table.capped, { n: SHIFTS_SHOWN })}</Alert></div>}
      <FilterBar list={list} />
      <DataTable
        list={list}
        rowKey={(s) => s.id}
        empty={t.cash.shifts}
        columns={[
          { key: "n", header: "#", primary: true, cell: (s) => <span className="font-medium text-ink">{f(t.cash.shift, { n: s.number })}</span> },
          { key: "drawer", header: t.cash.drawer, cell: (s) => drawerName(s.cashPlaceId) },
          { key: "who", header: t.stockPages.by, cell: (s) => s.employeeName },
          { key: "closed", header: t.exporting.closed, cell: (s) => <span className="whitespace-nowrap">{s.closedAt ? dateTime(s.closedAt) : ""}</span> },
          {
            key: "result",
            header: t.exporting.status,
            align: "end",
            cell: (s) => (
              <span className="inline-flex flex-wrap justify-end gap-1.5">
                {s.closing?.map((c) => (
                  <Badge key={c.currency} tone={c.variance === 0 ? "ok" : c.variance < 0 ? "danger" : "warn"}>
                    {c.currency}: {c.variance === 0 ? t.cash.exact : `${c.variance < 0 ? t.cash.short : t.cash.over} ${money.format(Math.abs(c.variance), c.currency)}`}
                  </Badge>
                ))}
              </span>
            ),
          },
        ]}
      />
    </section>
  );
}
