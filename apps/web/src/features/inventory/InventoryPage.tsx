import { useDeferredValue, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Boxes, ClipboardList, Package, PackagePlus, Search } from "lucide-react";
import type { Page, StockAlert, StockLevelDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Input } from "@/ui/controls";
import { Badge, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { CountSheet } from "./CountSheet";
import { ItemStockSheet } from "./ItemStockSheet";
import { ReceiveSheet } from "./ReceiveSheet";
import { itemLabel, locationsQuery, useQtyText } from "./shared";
import { fetchAllPages } from "@/ui/export";

const ALERT_TONE: Record<StockAlert, "danger" | "warn" | "brand"> = { OUT: "danger", LOW: "warn", RESTOCK: "brand" };

/** The stock list. `low` mode is the "ناقص وخالص" page: only items that need attention. */
export function InventoryPage({ mode = "all" }: { mode?: "all" | "low" }) {
  const { t, locale, pick, number } = useI18n();
  const { me, can } = useSession();
  const qtyText = useQtyText();
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [alert, setAlert] = useState<StockAlert | null>(mode === "low" ? "LOW" : null);
  const [open, setOpen] = useState<StockLevelDto | null>(null);
  const [sheet, setSheet] = useState<"receive" | "count" | null>(null);
  const locations = useQuery(locationsQuery(me.branchId));

  const levels = useInfiniteQuery({
    queryKey: ["stock", q, alert, me.branchId],
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: "50" });
      if (q) p.set("q", q);
      if (alert) p.set("alert", alert);
      if (pageParam) p.set("cursor", pageParam);
      return api.get<Page<StockLevelDto>>(`/stock?${p}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = levels.data?.pages.flatMap((p) => p.items) ?? [];
  const locs = locations.data?.filter((l) => l.active) ?? [];

  // all matching items (not only the loaded page), units per location and in total
  const exportRows = async () => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (alert) p.set("alert", alert);
    const all = await fetchAllPages<StockLevelDto>(`/stock?${p}`);
    return [
      [t.products.code, t.stockPages.item, ...locs.map((l) => pick(l)), t.inventory.total, t.products.lowStock],
      ...all.map((r) => [
        r.item.code,
        itemLabel(r.item, locale),
        ...locs.map((l) => {
          const at = r.locations.find((x) => x.locationId === l.id);
          return (at?.sealed ?? 0) + (at?.loose ?? 0);
        }),
        r.total,
        r.item.lowStockLevel,
      ]),
    ];
  };

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={mode === "low" ? t.stockPages.lowTitle : t.inventory.title}
        subtitle={mode === "low" ? t.stockPages.lowSubtitle : t.inventory.subtitle}
        actions={
          <>
            {can("stock.count") && (
              <Button variant="secondary" icon={<ClipboardList className="size-4" />} onClick={() => setSheet("count")}>
                {t.inventory.count}
              </Button>
            )}
            {can("stock.receive") && (
              <Button icon={<PackagePlus className="size-4" />} onClick={() => setSheet("receive")}>
                {t.inventory.receive}
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.inventory.search} className="h-11 ps-10" aria-label={t.app.search} />
        </div>
        <div className="flex flex-wrap gap-2">
          {(mode === "low" ? (["LOW", "OUT", "RESTOCK"] as const) : ([null, "RESTOCK", "LOW", "OUT"] as const)).map((a) => (
            <button
              key={a ?? "all"}
              onClick={() => setAlert(a)}
              title={a ? t.inventory.alertHint[a] : undefined}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition",
                alert === a ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink",
              )}
            >
              {a ? t.inventory.alerts[a] : t.inventory.alerts.all}
            </button>
          ))}
        </div>
      </div>

      {levels.isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Boxes className="size-6" />} title={mode === "low" && !q ? t.stockPages.nothingLow : t.inventory.empty} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.item}</th>
                {locs.map((l) => (
                  <th key={l.id} className="px-4 py-3 text-start font-medium">
                    {pick(l)}
                  </th>
                ))}
                <th className="px-4 py-3 text-end font-medium">{t.inventory.total}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.item.id} onClick={() => setOpen(r)} className="cursor-pointer hover:bg-surface-2">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2 text-ink-3">
                        {r.item.imageUrl ? <img src={r.item.imageUrl} alt="" className="size-full object-cover" loading="lazy" referrerPolicy="no-referrer" /> : <Package className="size-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-ink">{itemLabel(r.item, locale)}</p>
                        <p className="text-xs text-ink-3" dir="ltr">
                          {r.item.code}
                        </p>
                      </div>
                    </div>
                  </td>
                  {locs.map((l) => {
                    const at = r.locations.find((x) => x.locationId === l.id);
                    const qty = (at?.sealed ?? 0) + (at?.loose ?? 0);
                    return (
                      <td key={l.id} className={cn("px-4 py-3 tabular-nums", qty < 0 ? "text-danger" : qty === 0 ? "text-ink-3" : "text-ink")}>
                        {qtyText(at?.sealed ?? 0, at?.loose ?? 0, r.item.perCarton)}
                      </td>
                    );
                  })}
                  <td className="px-4 py-3 text-end">
                    <span className="font-semibold tabular-nums text-ink">{number(r.total)}</span>
                    {r.alert && (
                      <Badge tone={ALERT_TONE[r.alert]} className="ms-2">
                        {t.inventory.alerts[r.alert]}
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {levels.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => void levels.fetchNextPage()} loading={levels.isFetchingNextPage}>
            {t.products.loadMore}
          </Button>
        </div>
      )}

      {open && <ItemStockSheet level={open} locations={locs} onClose={() => setOpen(null)} />}
      {sheet === "receive" && <ReceiveSheet locations={locs} onClose={() => setSheet(null)} />}
      {sheet === "count" && <CountSheet locations={locs} onClose={() => setSheet(null)} />}
    </>
  );
}
