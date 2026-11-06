import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Boxes, FolderTree, Package, Plus, X } from "lucide-react";
import type { CategoryDto, ItemDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Checkbox } from "@/ui/controls";
import { Badge, PageHeader } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { brandsQuery, unitsQuery } from "./LookupPages";
import { CategoriesSheet } from "./CategoriesSheet";
import { ItemEditor } from "./ItemEditor";
import { CartonsSheet } from "./CartonsSheet";
import { fetchAllPages, useMajor } from "@/ui/export";

export const categoriesQuery = { queryKey: ["categories"], queryFn: () => api.get<CategoryDto[]>("/categories") } as const;

const ALL_ITEMS = { active: "all" };

export function ProductsPage() {
  const { t, f, pick, locale } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const [editing, setEditing] = useState<ItemDto | "new" | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  // ticked items, kept across searches so several products can be gathered for one carton
  const [picked, setPicked] = useState<Map<string, ItemDto>>(new Map());
  const [addingCartons, setAddingCartons] = useState(false);
  const toggle = (i: ItemDto) =>
    setPicked((m) => {
      const n = new Map(m);
      if (n.has(i.id)) n.delete(i.id);
      else n.set(i.id, i);
      return n;
    });
  const categories = useQuery(categoriesQuery);

  const brands = useQuery(brandsQuery);
  const units = useQuery(unitsQuery);
  const filters = useMemo<Filter<ItemDto>[]>(
    () => [
      { key: "q", label: t.products.search, kind: "text" },
      { key: "categoryId", label: t.cols.category, kind: "select", options: (categories.data ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: `${pick(c)} · ${c.itemCount}` })) },
      { key: "brandId", label: t.cols.brand, kind: "select", options: (brands.data ?? []).map((b) => ({ value: b.id, label: pick(b) })) },
      { key: "unitId", label: t.cols.unit, kind: "select", options: (units.data ?? []).map((u) => ({ value: u.id, label: pick(u) })) },
      { key: "active", label: t.cols.status, kind: "select", required: true, options: [{ value: "all", label: t.table.any }, { value: "true", label: t.app.active }, { value: "false", label: t.app.inactive }] },
      { key: "photo", label: t.cols.photo, kind: "select", options: [{ value: "yes", label: t.cols.withPhoto }, { value: "no", label: t.cols.withoutPhoto }] },
      { key: "price", label: t.products.price, kind: "money" },
    ],
    [t, pick, categories.data, brands.data, units.data],
  );
  const { list, query } = useServerList<ItemDto>({ key: "items", path: "/items", filters, initial: ALL_ITEMS });
  const rows = list.rows;
  const catName = (id: string | null) => {
    const c = categories.data?.find((x) => x.id === id);
    return c ? pick(c) : t.products.noCategory;
  };
  const label = (i: ItemDto) => {
    const extra = [locale === "ar" ? i.sizeAr : i.sizeEn, locale === "ar" ? i.variantAr : i.variantEn].filter(Boolean).join(" · ");
    return { name: pick(i), extra };
  };

  const canEdit = can("items.edit");
  const major = useMajor();
  // every item matching the current search and category, one row per pack (single, carton…)
  const exportRows = async () => {
    const all = await fetchAllPages<ItemDto>(`/items?${query()}`);
    const withCost = all.some((i) => i.costMilli != null);
    const x = t.exporting;
    return [
      [t.products.code, t.products.nameAr, t.products.nameEn, locale === "ar" ? t.products.sizeAr : t.products.sizeEn, locale === "ar" ? t.products.variantAr : t.products.variantEn, t.products.category, x.pack, t.products.qtyBase, t.products.barcodes, t.products.price, t.products.wholesalePrice, ...(withCost ? [t.products.cost] : []), x.active],
      ...all.flatMap((i) =>
        i.packs.map((p) => [
          i.code,
          i.nameAr,
          i.nameEn,
          locale === "ar" ? i.sizeAr : i.sizeEn,
          locale === "ar" ? i.variantAr : i.variantEn,
          catName(i.categoryId),
          pick(p),
          p.qtyBase,
          p.barcodes.join(" "),
          major(p.price),
          major(p.wholesalePrice),
          ...(withCost ? [i.costMilli == null ? null : (major(Math.round((i.costMilli * p.qtyBase) / 1000)) ?? null)] : []),
          i.active && p.active ? x.yes : x.no,
        ]),
      ),
    ];
  };

  const columns: Column<ItemDto>[] = [
    {
      key: "item",
      header: t.stockPages.item,
      primary: true,
      cell: (i) => {
        const { name, extra } = label(i);
        return (
          <div className="flex items-center gap-3">
            {canEdit && (
              <span onClick={(e) => e.stopPropagation()}>
                <Checkbox checked={picked.has(i.id)} onChange={() => toggle(i)} label={<span className="sr-only">{t.products.selectRow}</span>} />
              </span>
            )}
            <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-2 text-ink-3">
              {i.imageUrl ? <img src={i.imageUrl} alt="" className="size-full object-cover" loading="lazy" referrerPolicy="no-referrer" /> : <Package className="size-5" />}
            </div>
            <div className="min-w-0">
              <p className="font-medium text-ink">{name}</p>
              <p className="text-xs text-ink-3">
                {extra && <span>{extra} · </span>}
                <span dir="ltr">{i.code}</span>
              </p>
            </div>
          </div>
        );
      },
    },
    { key: "category", header: t.cols.category, cell: (i) => catName(i.categoryId) },
    {
      key: "packs",
      header: t.cols.cartons,
      cell: (i) => {
        const cartons = i.packs.filter((p) => p.qtyBase > 1 && p.active);
        if (!cartons.length && i.active) return <span className="text-ink-3">—</span>;
        return (
          <div className="flex flex-wrap justify-end gap-1.5 @3xl:justify-start">
            {cartons.map((c) => (
              <Badge key={c.id}>
                {f(t.products.perCarton, { n: c.qtyBase })}: {money.format(c.price)}
                {c.wholesalePrice != null && <span className="text-ink-3"> · {t.products.wholesaleShort} {money.format(c.wholesalePrice)}</span>}
              </Badge>
            ))}
            {!i.active && <Badge tone="warn">{t.products.inactive}</Badge>}
          </div>
        );
      },
    },
    {
      key: "price",
      header: t.products.price,
      align: "end",
      cell: (i) => {
        const single = i.packs.find((p) => p.qtyBase === 1);
        return single?.price != null ? <span className="text-base font-semibold whitespace-nowrap tabular-nums text-ink">{money.format(single.price)}</span> : <span className="text-sm text-ink-3">{t.products.noPrice}</span>;
      },
    },
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.products.title}
        subtitle={t.products.subtitle}
        actions={
          can("items.edit") && (
            <>
              <Button variant="secondary" icon={<FolderTree className="size-4" />} onClick={() => setShowCategories(true)}>
                {t.products.manageCategories}
              </Button>
              <Button icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
                {t.products.add}
              </Button>
            </>
          )
        }
      />

      <FilterBar list={list} />

      {canEdit && picked.size > 0 && (
        <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-brand/30 bg-brand-soft px-4 py-2.5 shadow-[var(--shadow-card)]">
          <span className="font-semibold text-ink">{f(t.products.selected, { n: picked.size })}</span>
          <Button size="sm" icon={<Boxes className="size-4" />} onClick={() => setAddingCartons(true)}>
            {t.products.addCarton}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked((m) => new Map([...m, ...rows.map((i) => [i.id, i] as const)]))}>
            {t.products.selectAll}
          </Button>
          <Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={() => setPicked(new Map())} className="ms-auto">
            {t.products.clearSelection}
          </Button>
        </div>
      )}

      <DataTable list={list} columns={columns} rowKey={(i) => i.id} onRow={(i) => setEditing(i)} rowClass={(i) => !i.active && "opacity-60"} emptyIcon={<Package className="size-6" />} empty={t.products.empty} />

      {editing && money.ready && <ItemEditor item={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {addingCartons && (
        <CartonsSheet
          items={[...picked.values()]}
          onClose={() => setAddingCartons(false)}
          onDone={() => {
            setAddingCartons(false);
            setPicked(new Map());
          }}
        />
      )}
      {showCategories && <CategoriesSheet onClose={() => setShowCategories(false)} />}
    </>
  );
}
