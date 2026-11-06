import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowRight, ClipboardList, PackagePlus } from "lucide-react";
import { ADJUST_REASONS, type GoodsReceiptDto, type ItemDto, type LocationDto, type Page, type StockCountDto, type StockLevelDto, type StockMovementDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Input } from "@/ui/controls";
import { Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { CountSheet } from "./CountSheet";
import { ItemStockSheet } from "./ItemStockSheet";
import { ReceiveSheet } from "./ReceiveSheet";
import { ItemPicker, itemLabel, locationsQuery } from "./shared";
import { useMajor } from "@/ui/export";

/** milli-minor cost × units → minor units, rounded half away from zero */
const costOf = (qty: number, unitCostMilli: number | null) => (unitCostMilli === null ? null : Math.round((qty * unitCostMilli) / 1000));

function useLocations() {
  const { me } = useSession();
  const q = useQuery(locationsQuery(me.branchId));
  return useMemo(() => q.data?.filter((l) => l.active) ?? [], [q.data]);
}

function useLocName(locations: LocationDto[]) {
  const { pick } = useI18n();
  return (id: string) => {
    const l = locations.find((x) => x.id === id);
    return l ? pick(l) : "—";
  };
}

function Chips<T extends string>({ value, options, onChange }: { value: T | null; options: { key: T | null; label: string }[]; onChange(v: T | null): void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.key ?? "all"}
          onClick={() => onChange(o.key)}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm transition",
            value === o.key ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function DateRange({ from, to, onChange }: { from: string; to: string; onChange(v: { from: string; to: string }): void }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2">
      <Input type="date" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} className="h-9 w-40" dir="ltr" aria-label={t.stockPages.fromDate} />
      <ArrowRight className="size-4 text-ink-3 rtl:-scale-x-100" aria-hidden />
      <Input type="date" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} className="h-9 w-40" dir="ltr" aria-label={t.stockPages.toDate} />
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: ReactNode; tone?: "danger" | "ok" }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-ink-3">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums", tone === "danger" ? "text-danger" : tone === "ok" ? "text-ok" : "text-ink")}>{value}</p>
    </Card>
  );
}

/** Pick an item (or scan it), then open its stock sheet where the correction or transfer is made. */
function PickThenAct({ title, locations, onClose }: { title: string; locations: LocationDto[]; onClose(): void }) {
  const [level, setLevel] = useState<StockLevelDto | null>(null);
  const [loading, setLoading] = useState(false);
  const choose = async (item: ItemDto) => {
    setLoading(true);
    try {
      const page = await api.get<Page<StockLevelDto>>(`/stock?limit=20&q=${encodeURIComponent(item.code)}`);
      setLevel(page.items.find((l) => l.item.id === item.id) ?? null);
    } finally {
      setLoading(false);
    }
  };
  if (level) return <ItemStockSheet level={level} locations={locations} onClose={onClose} />;
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="min-h-64">{loading ? <Spinner /> : <ItemPicker onPick={(i) => void choose(i)} autoFocus />}</div>
    </Sheet>
  );
}

function useMovements(kind: "ADJUST" | "TRANSFER", reason: string | null, range: { from: string; to: string }) {
  const p = new URLSearchParams({ kind });
  if (reason) p.set("reason", reason);
  if (range.from) p.set("from", range.from);
  if (range.to) p.set("to", range.to);
  return useQuery({ queryKey: ["stock-movements", kind, reason, range.from, range.to], queryFn: () => api.get<StockMovementDto[]>(`/stock/movements?${p}`) });
}

// ───────────── goods received ─────────────

export function ReceiptsPage() {
  const { t, f, locale, number, dateTime } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const locations = useLocations();
  const locName = useLocName(locations);
  const [open, setOpen] = useState<GoodsReceiptDto | null>(null);
  const [receiving, setReceiving] = useState(false);
  const receipts = useQuery({ queryKey: ["stock-receipts"], queryFn: () => api.get<GoodsReceiptDto[]>("/stock/receipts") });
  const total = (r: GoodsReceiptDto) => r.lines.reduce((s, l) => s + (costOf(l.qtyBase, l.unitCostMilli) ?? 0), 0);

  const exMajor = useMajor();
  // one row per received line
  const exportRows = () => [
    [t.exporting.number, t.stockPages.date, t.inventory.source, t.inventory.reference, t.stockPages.item, t.inventory.qtyPacks, t.inventory.qtyUnits, t.inventory.location, t.stockPages.cost, t.stockPages.by, t.stockPages.note],
    ...(receipts.data ?? []).flatMap((r) =>
      r.lines.map((l) => [r.number, dateTime(r.at), r.source, r.reference, locale === "ar" ? l.nameAr : l.nameEn, l.qtyPacks, l.qtyBase, locName(l.locationId), exMajor(costOf(l.qtyBase, l.unitCostMilli)), r.actorName, r.note]),
    ),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.stockPages.receiptsTitle}
        subtitle={t.stockPages.receiptsSubtitle}
        actions={can("stock.receive") && <Button icon={<PackagePlus className="size-4" />} onClick={() => setReceiving(true)}>{t.inventory.receive}</Button>}
      />
      {receipts.isPending ? (
        <Spinner />
      ) : !receipts.data?.length ? (
        <EmptyState icon={<PackagePlus className="size-6" />} title={t.stockPages.noReceipts} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-3 text-start font-medium">#</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.date}</th>
                <th className="px-4 py-3 text-start font-medium">{t.inventory.source}</th>
                <th className="px-4 py-3 text-start font-medium">{t.inventory.reference}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.by}</th>
                <th className="px-4 py-3 text-end font-medium">{t.stockPages.cost}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {receipts.data.map((r) => (
                <tr key={r.id} onClick={() => setOpen(r)} className="cursor-pointer hover:bg-surface-2">
                  <td className="px-4 py-3 font-semibold tabular-nums text-ink">{number(r.number)}</td>
                  <td className="px-4 py-3 text-ink-2">{dateTime(r.at)}</td>
                  <td className="px-4 py-3">
                    <p className="text-ink">{r.source || "—"}</p>
                    <p className="text-xs text-ink-3">{f(t.stockPages.lines, { n: number(r.lines.length) })}</p>
                  </td>
                  <td className="px-4 py-3 text-ink-2" dir="ltr">{r.reference || "—"}</td>
                  <td className="px-4 py-3 text-ink-2">{r.actorName}</td>
                  <td className="px-4 py-3 text-end font-semibold tabular-nums text-ink">{money.format(total(r))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {open && (
        <Sheet open onClose={() => setOpen(null)} title={f(t.stockPages.receiptNo, { n: number(open.number) })} wide>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-2">
              <span>{dateTime(open.at)}</span>
              {open.source && <span>{open.source}</span>}
              {open.reference && <span dir="ltr">{open.reference}</span>}
              <span>{open.actorName}</span>
            </div>
            {open.note && <p className="rounded-xl bg-surface-2 p-3 text-sm text-ink-2">{open.note}</p>}
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-3">
                <tr>
                  <th className="py-2 text-start font-medium">{t.stockPages.item}</th>
                  <th className="py-2 text-start font-medium">{t.inventory.location}</th>
                  <th className="py-2 text-end font-medium">{t.inventory.qtyUnits}</th>
                  <th className="py-2 text-end font-medium">{t.stockPages.cost}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {open.lines.map((l, i) => (
                  <tr key={i}>
                    <td className="py-2 text-ink">{locale === "ar" ? l.nameAr : l.nameEn}</td>
                    <td className="py-2 text-ink-2">{locName(l.locationId)}</td>
                    <td className="py-2 text-end tabular-nums">{number(l.qtyBase)}</td>
                    <td className="py-2 text-end tabular-nums">{money.format(costOf(l.qtyBase, l.unitCostMilli))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line font-semibold">
                  <td className="py-2" colSpan={3}>{t.inventory.total}</td>
                  <td className="py-2 text-end tabular-nums">{money.format(total(open))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Sheet>
      )}
      {receiving && <ReceiveSheet locations={locations} onClose={() => setReceiving(false)} />}
    </>
  );
}

// ───────────── corrections & damaged ─────────────

export function AdjustmentsPage() {
  const { t, locale, number, dateTime } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const locations = useLocations();
  const locName = useLocName(locations);
  const [reason, setReason] = useState<(typeof ADJUST_REASONS)[number] | null>(null);
  const [range, setRange] = useState({ from: "", to: "" });
  const [adding, setAdding] = useState(false);
  const moves = useMovements("ADJUST", reason, range);
  const rows = moves.data ?? [];
  const sums = useMemo(() => {
    let added = 0, removed = 0, loss = 0;
    for (const m of rows) {
      if (m.qtyBase > 0) added += m.qtyBase;
      else {
        removed -= m.qtyBase;
        loss += costOf(-m.qtyBase, m.unitCostMilli) ?? 0;
      }
    }
    return { added, removed, loss };
  }, [rows]);

  const exMajor = useMajor();
  const exportRows = () => [
    [t.stockPages.date, t.products.code, t.stockPages.item, t.inventory.reason, t.inventory.qtyUnits, t.inventory.location, t.stockPages.value, t.stockPages.by, t.stockPages.note],
    ...rows.map((m) => [
      dateTime(m.at),
      m.item.code,
      itemLabel(m.item, locale),
      t.inventory.reasons[m.reason as (typeof ADJUST_REASONS)[number]] ?? m.reason,
      m.qtyBase,
      locName(m.locationId),
      exMajor(costOf(Math.abs(m.qtyBase), m.unitCostMilli)),
      m.actorName,
      m.note,
    ]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.stockPages.adjTitle}
        subtitle={t.stockPages.adjSubtitle}
        actions={can("stock.adjust") && <Button icon={<ClipboardList className="size-4" />} onClick={() => setAdding(true)}>{t.stockPages.newAdjust}</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Chips<(typeof ADJUST_REASONS)[number]> value={reason} onChange={setReason} options={[{ key: null, label: t.stockPages.allReasons }, ...ADJUST_REASONS.map((r) => ({ key: r, label: t.inventory.reasons[r] }))]} />
        <DateRange {...range} onChange={setRange} />
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Tile label={t.stockPages.movesCount} value={number(rows.length)} />
        <Tile label={t.stockPages.unitsIn} value={number(sums.added)} tone="ok" />
        <Tile label={t.stockPages.unitsOut} value={number(sums.removed)} tone="danger" />
        <Tile label={t.stockPages.lossValue} value={money.format(sums.loss)} tone="danger" />
      </div>
      {moves.isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState icon={<ClipboardList className="size-6" />} title={t.stockPages.noMoves} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.date}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.item}</th>
                <th className="px-4 py-3 text-start font-medium">{t.inventory.location}</th>
                <th className="px-4 py-3 text-start font-medium">{t.inventory.reason}</th>
                <th className="px-4 py-3 text-end font-medium">{t.inventory.qtyUnits}</th>
                <th className="px-4 py-3 text-end font-medium">{t.stockPages.value}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.by}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-2">{dateTime(m.at)}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{itemLabel(m.item, locale)}</p>
                    {m.note && <p className="text-xs text-ink-3">{m.note}</p>}
                  </td>
                  <td className="px-4 py-3 text-ink-2">{locName(m.locationId)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={m.reason === "damaged" || m.reason === "expired" ? "danger" : m.reason === "count" ? "brand" : "neutral"}>
                      {t.inventory.reasons[m.reason as (typeof ADJUST_REASONS)[number]] ?? m.reason}
                    </Badge>
                  </td>
                  <td className={cn("px-4 py-3 text-end font-semibold tabular-nums", m.qtyBase < 0 ? "text-danger" : "text-ok")} dir="ltr">
                    {m.qtyBase > 0 ? "+" : ""}
                    {number(m.qtyBase)}
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums text-ink-2">{money.format(costOf(m.qtyBase, m.unitCostMilli))}</td>
                  <td className="px-4 py-3 text-ink-2">{m.actorName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {adding && <PickThenAct title={t.stockPages.pickToAdjust} locations={locations} onClose={() => setAdding(false)} />}
    </>
  );
}

// ───────────── transfers ─────────────

export function TransfersPage() {
  const { t, locale, number, dateTime } = useI18n();
  const { can } = useSession();
  const locations = useLocations();
  const locName = useLocName(locations);
  const [range, setRange] = useState({ from: "", to: "" });
  const [adding, setAdding] = useState(false);
  const moves = useMovements("TRANSFER", null, range);

  // a transfer is two moves sharing a group: the minus leaves, the plus arrives
  const transfers = useMemo(() => {
    const groups = new Map<string, StockMovementDto[]>();
    for (const m of moves.data ?? []) {
      const key = m.groupId ?? m.id;
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    return [...groups.entries()].map(([key, ms]) => {
      const out = ms.find((m) => m.qtyBase < 0);
      const into = ms.find((m) => m.qtyBase > 0);
      const any = (out ?? into)!;
      return { key, at: any.at, item: any.item, qty: Math.abs(any.qtyBase), from: out?.locationId, to: into?.locationId, by: any.actorName, note: any.note };
    });
  }, [moves.data]);

  const exportRows = () => [
    [t.stockPages.date, t.products.code, t.stockPages.item, t.inventory.qtyUnits, t.inventory.from, t.inventory.to, t.stockPages.by, t.stockPages.note],
    ...transfers.map((x) => [dateTime(x.at), x.item.code, itemLabel(x.item, locale), x.qty, x.from ? locName(x.from) : "", x.to ? locName(x.to) : "", x.by, x.note]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.stockPages.trTitle}
        subtitle={t.stockPages.trSubtitle}
        actions={can("stock.transfer") && <Button icon={<ArrowLeftRight className="size-4" />} onClick={() => setAdding(true)}>{t.stockPages.newTransfer}</Button>}
      />
      <div className="mb-4 flex justify-end">
        <DateRange {...range} onChange={setRange} />
      </div>
      {moves.isPending ? (
        <Spinner />
      ) : transfers.length === 0 ? (
        <EmptyState icon={<ArrowLeftRight className="size-6" />} title={t.stockPages.noMoves} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.date}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.item}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.route}</th>
                <th className="px-4 py-3 text-end font-medium">{t.inventory.qtyUnits}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.by}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {transfers.map((x) => (
                <tr key={x.key}>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-2">{dateTime(x.at)}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{itemLabel(x.item, locale)}</p>
                    {x.note && <p className="text-xs text-ink-3">{x.note}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 text-ink-2">
                      {x.from ? locName(x.from) : "—"}
                      <ArrowRight className="size-3.5 text-ink-3 rtl:-scale-x-100" aria-hidden />
                      <span className="text-ink">{x.to ? locName(x.to) : "—"}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-end font-semibold tabular-nums text-ink">{number(x.qty)}</td>
                  <td className="px-4 py-3 text-ink-2">{x.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {adding && <PickThenAct title={t.stockPages.pickToTransfer} locations={locations} onClose={() => setAdding(false)} />}
    </>
  );
}

// ───────────── stocktakes ─────────────

const STATUS_TONE = { OPEN: "warn", APPROVED: "ok", CANCELLED: "neutral" } as const;

export function CountsPage() {
  const { t, f, locale, number, dateTime } = useI18n();
  const locations = useLocations();
  const locName = useLocName(locations);
  const [counting, setCounting] = useState(false);
  const [open, setOpen] = useState<StockCountDto | null>(null);
  const counts = useQuery({ queryKey: ["stock-counts"], queryFn: () => api.get<StockCountDto[]>("/stock/counts") });
  const hasOpen = counts.data?.some((c) => c.status === "OPEN");
  const diff = (c: StockCountDto) => {
    let short = 0, over = 0;
    for (const l of c.lines) {
      const d = l.counted - l.expected;
      if (d < 0) short -= d;
      else over += d;
    }
    return { short, over };
  };

  // one row per counted line, so the differences can be checked in Excel
  const exportRows = () => [
    [t.stockPages.date, t.inventory.location, t.stockPages.item, t.inventory.expected, t.inventory.counted, t.inventory.difference, t.stockPages.by, t.exporting.note],
    ...(counts.data ?? []).flatMap((c) =>
      c.lines.map((l) => [dateTime(c.startedAt), locName(c.locationId), itemLabel(l.item, locale), l.expected, l.counted, l.counted - l.expected, l.countedBy, c.status === "APPROVED" ? f(t.stockPages.approvedBy, { name: c.approvedBy ?? "" }) : c.status]),
    ),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.stockPages.countsTitle}
        subtitle={t.stockPages.countsSubtitle}
        actions={<Button icon={<ClipboardList className="size-4" />} onClick={() => setCounting(true)}>{hasOpen ? t.stockPages.continueCount : t.inventory.startCount}</Button>}
      />
      {counts.isPending ? (
        <Spinner />
      ) : !counts.data?.length ? (
        <EmptyState icon={<ClipboardList className="size-6" />} title={t.stockPages.noCountHistory} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {counts.data.map((c) => {
            const d = diff(c);
            return (
              <button key={c.id} onClick={() => setOpen(c)} className="text-start">
                <Card className="p-5 transition hover:border-brand">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-ink">{locName(c.locationId)}</p>
                      <p className="mt-0.5 text-xs text-ink-3">
                        {dateTime(c.startedAt)} · {c.startedBy}
                      </p>
                    </div>
                    <Badge tone={STATUS_TONE[c.status]}>{t.stockPages.status[c.status]}</Badge>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                    <span className="text-ink-2">
                      {t.stockPages.itemsCounted}: <b className="tabular-nums text-ink">{number(c.lines.length)}</b>
                    </span>
                    <span className="text-ink-2">
                      {t.stockPages.shortBy}: <b className="tabular-nums text-danger">{number(d.short)}</b>
                    </span>
                    <span className="text-ink-2">
                      {t.stockPages.overBy}: <b className="tabular-nums text-ok">{number(d.over)}</b>
                    </span>
                  </div>
                  {c.approvedBy && <p className="mt-2 text-xs text-ink-3">{f(t.stockPages.approvedBy, { name: c.approvedBy })}</p>}
                </Card>
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <Sheet open onClose={() => setOpen(null)} title={`${t.stockPages.countsTitle} · ${locName(open.locationId)}`} wide>
          <table className="w-full text-sm">
            <thead className="text-xs text-ink-3">
              <tr>
                <th className="py-2 text-start font-medium">{t.stockPages.item}</th>
                <th className="py-2 text-end font-medium">{t.inventory.expected}</th>
                <th className="py-2 text-end font-medium">{t.inventory.counted}</th>
                <th className="py-2 text-end font-medium">{t.inventory.difference}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {open.lines.map((l) => {
                const d = l.counted - l.expected;
                return (
                  <tr key={`${l.itemId}-${l.form}`}>
                    <td className="py-2">
                      <p className="text-ink">{itemLabel(l.item, locale)}</p>
                      <p className="text-xs text-ink-3">{l.form === "SEALED" ? t.inventory.sealed : t.inventory.looseForm} · {l.countedBy}</p>
                    </td>
                    <td className="py-2 text-end tabular-nums text-ink-2">{number(l.expected)}</td>
                    <td className="py-2 text-end tabular-nums text-ink">{number(l.counted)}</td>
                    <td className={cn("py-2 text-end font-semibold tabular-nums", d < 0 ? "text-danger" : d > 0 ? "text-ok" : "text-ink-3")} dir="ltr">
                      {d > 0 ? "+" : ""}
                      {number(d)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Sheet>
      )}
      {counting && <CountSheet locations={locations} onClose={() => setCounting(false)} />}
    </>
  );
}
