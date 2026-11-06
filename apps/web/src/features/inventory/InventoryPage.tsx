import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Boxes, ClipboardList, Package, PackagePlus } from "lucide-react";
import type { StockAlert, StockLevelDto } from "@pos/shared";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button } from "@/ui/controls";
import { Badge, PageHeader } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { brandsQuery } from "../products/LookupPages";
import { categoriesQuery } from "../products/ProductsPage";
import { CountSheet } from "./CountSheet";
import { ItemStockSheet } from "./ItemStockSheet";
import { ReceiveSheet } from "./ReceiveSheet";
import { itemLabel, locationsQuery, useQtyText } from "./shared";
import { fetchAllPages } from "@/ui/export";

const ALERT_TONE: Record<StockAlert, "danger" | "warn" | "brand"> = { OUT: "danger", LOW: "warn", RESTOCK: "brand" };

const LOW = { alert: "LOW" };

/** The stock list. `low` mode is the "ناقص وخالص" page: it starts on the items that need attention. */
export function InventoryPage({ mode = "all" }: { mode?: "all" | "low" }) {
  const { t, locale, pick, number } = useI18n();
  const { me, can } = useSession();
  const qtyText = useQtyText();
  const [open, setOpen] = useState<StockLevelDto | null>(null);
  const [sheet, setSheet] = useState<"receive" | "count" | null>(null);
  const locations = useQuery(locationsQuery(me.branchId));
  const categories = useQuery({ ...categoriesQuery, enabled: can("items.view") });
  const brands = useQuery({ ...brandsQuery, enabled: can("items.view") });
  const locs = useMemo(() => locations.data?.filter((l) => l.active) ?? [], [locations.data]);

  const filters = useMemo<Filter<StockLevelDto>[]>(
    () => [
      { key: "q", label: t.inventory.search, kind: "text" },
      { key: "alert", label: t.cols.status, kind: "select", options: (["RESTOCK", "LOW", "OUT"] as const).map((a) => ({ value: a, label: t.inventory.alerts[a] })) },
      { key: "locationId", label: t.cols.location, kind: "select", options: locs.map((l) => ({ value: l.id, label: pick(l) })) },
      { key: "categoryId", label: t.cols.category, kind: "select", options: (categories.data ?? []).map((c) => ({ value: c.id, label: pick(c) })) },
      { key: "brandId", label: t.cols.brand, kind: "select", options: (brands.data ?? []).map((b) => ({ value: b.id, label: pick(b) })) },
      { key: "qty", label: t.inventory.total, kind: "number" },
    ],
    [t, locs, categories.data, brands.data, pick],
  );
  const { list, query } = useServerList<StockLevelDto>({ key: "stock", path: "/stock", filters, initial: mode === "low" ? LOW : undefined });
  const shown = list.values.locationId ? locs.filter((l) => l.id === list.values.locationId) : locs;

  // all matching items (not only this page), units per location and in total
  const exportRows = async () => {
    const all = await fetchAllPages<StockLevelDto>(`/stock?${query()}`);
    return [
      [t.products.code, t.stockPages.item, ...shown.map((l) => pick(l)), t.inventory.total, t.products.lowStock],
      ...all.map((r) => [
        r.item.code,
        itemLabel(r.item, locale),
        ...shown.map((l) => {
          const at = r.locations.find((x) => x.locationId === l.id);
          return (at?.sealed ?? 0) + (at?.loose ?? 0);
        }),
        r.total,
        r.item.lowStockLevel,
      ]),
    ];
  };

  const columns: Column<StockLevelDto>[] = [
    {
      key: "item",
      header: t.stockPages.item,
      primary: true,
      cell: (r) => (
        <div className="flex items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2 text-ink-3">
            {r.item.imageUrl ? <img src={r.item.imageUrl} alt="" className="size-full object-cover" loading="lazy" referrerPolicy="no-referrer" /> : <Package className="size-4" />}
          </div>
          <div className="min-w-0">
            <p className="font-medium text-ink">{itemLabel(r.item, locale)}</p>
            <p className="text-xs text-ink-3" dir="ltr">{r.item.code}</p>
          </div>
        </div>
      ),
    },
    ...shown.map((l): Column<StockLevelDto> => ({
      key: l.id,
      header: pick(l),
      cell: (r) => {
        const at = r.locations.find((x) => x.locationId === l.id);
        const qty = (at?.sealed ?? 0) + (at?.loose ?? 0);
        return <span className={cn("whitespace-nowrap tabular-nums", qty < 0 ? "text-danger" : qty === 0 ? "text-ink-3" : "text-ink")}>{qtyText(at?.sealed ?? 0, at?.loose ?? 0, r.item.perCarton)}</span>;
      },
    })),
    {
      key: "total",
      header: t.inventory.total,
      align: "end",
      cell: (r) => (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span className="font-semibold tabular-nums text-ink">{number(r.total)}</span>
          {r.alert && <Badge tone={ALERT_TONE[r.alert]}>{t.inventory.alerts[r.alert]}</Badge>}
        </span>
      ),
    },
  ];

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
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(r) => r.item.id} onRow={(r) => setOpen(r)} emptyIcon={<Boxes className="size-6" />} empty={mode === "low" ? t.stockPages.nothingLow : t.inventory.empty} />

      {open && <ItemStockSheet level={open} locations={locs} onClose={() => setOpen(null)} />}
      {sheet === "receive" && <ReceiveSheet locations={locs} onClose={() => setSheet(null)} />}
      {sheet === "count" && <CountSheet locations={locs} onClose={() => setSheet(null)} />}
    </>
  );
}
