import { useDeferredValue, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Boxes, FolderTree, Package, Plus, Search, X } from "lucide-react";
import type { CategoryDto, ItemDto, Page } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Checkbox, Input } from "@/ui/controls";
import { Badge, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { CategoriesSheet } from "./CategoriesSheet";
import { ItemEditor } from "./ItemEditor";
import { CartonsSheet } from "./CartonsSheet";
import { fetchAllPages, useMajor } from "@/ui/export";

export const categoriesQuery = { queryKey: ["categories"], queryFn: () => api.get<CategoryDto[]>("/categories") } as const;

export function ProductsPage() {
  const { t, f, pick, locale } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [categoryId, setCategoryId] = useState<string | null>(null);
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

  const items = useInfiniteQuery({
    queryKey: ["items", q, categoryId],
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ active: "all", limit: "50" });
      if (q) params.set("q", q);
      if (categoryId) params.set("categoryId", categoryId);
      if (pageParam) params.set("cursor", pageParam);
      return api.get<Page<ItemDto>>(`/items?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = items.data?.pages.flatMap((p) => p.items) ?? [];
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
    const params = new URLSearchParams({ active: "all" });
    if (q) params.set("q", q);
    if (categoryId) params.set("categoryId", categoryId);
    const all = await fetchAllPages<ItemDto>(`/items?${params}`);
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

      <div className="mb-4 flex flex-col gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.products.search} className="h-11 ps-10" aria-label={t.app.search} />
        </div>
        <div className="flex flex-wrap gap-2">
          {[{ id: null, label: t.products.allCategories }, ...(categories.data ?? []).filter((c) => c.active && !c.parentId).map((c) => ({ id: c.id, label: `${pick(c)} · ${c.itemCount}` }))].map((c) => (
            <button
              key={c.id ?? "all"}
              onClick={() => setCategoryId(c.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition",
                categoryId === c.id ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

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

      {items.isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Package className="size-6" />} title={q ? t.products.emptySearch : t.products.empty} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {rows.map((i) => {
              const { name, extra } = label(i);
              const single = i.packs.find((p) => p.qtyBase === 1);
              const cartons = i.packs.filter((p) => p.qtyBase > 1 && p.active);
              return (
                <li key={i.id} className={cn("flex items-center", picked.has(i.id) && "bg-brand-soft/50")}>
                  {canEdit && <Checkbox checked={picked.has(i.id)} onChange={() => toggle(i)} className="ps-5 py-4" label={<span className="sr-only">{t.products.selectRow}</span>} />}
                  <button onClick={() => setEditing(i)} className={cn("flex min-w-0 flex-1 items-center gap-4 px-5 py-3 text-start transition hover:bg-surface-2", !i.active && "opacity-60")}>
                    <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-2 text-ink-3">
                      {i.imageUrl ? <img src={i.imageUrl} alt="" className="size-full object-cover" loading="lazy" referrerPolicy="no-referrer" /> : <Package className="size-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{name}</p>
                      <p className="truncate text-xs text-ink-3">
                        {extra && <span>{extra} · </span>}
                        {catName(i.categoryId)} · <span dir="ltr">{i.code}</span>
                      </p>
                    </div>
                    <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">
                      {cartons.map((c) => (
                        <Badge key={c.id}>
                          {f(t.products.perCarton, { n: c.qtyBase })}: {money.format(c.price)}
                          {c.wholesalePrice != null && <span className="text-ink-3"> · {t.products.wholesaleShort} {money.format(c.wholesalePrice)}</span>}
                        </Badge>
                      ))}
                      {!i.active && <Badge tone="warn">{t.products.inactive}</Badge>}
                    </div>
                    <p className="w-24 shrink-0 text-end text-lg font-semibold tabular-nums text-ink">{single?.price != null ? money.format(single.price) : <span className="text-sm font-normal text-ink-3">{t.products.noPrice}</span>}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {items.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => void items.fetchNextPage()} loading={items.isFetchingNextPage}>
            {t.products.loadMore}
          </Button>
        </div>
      )}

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
