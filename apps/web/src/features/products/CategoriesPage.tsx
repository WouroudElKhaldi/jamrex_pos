import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FolderTree, Plus } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import { Button } from "@/ui/controls";
import { Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { CategoryRow } from "./CategoriesSheet";
import { categoriesQuery } from "./ProductsPage";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";

/** Categories as a page of their own; each row saves on its own, like the quick sheet in Products. */
export function CategoriesPage() {
  const { t, pick } = useI18n();
  const categories = useQuery(categoriesQuery);
  const [adding, setAdding] = useState(false);
  const top = useMemo(() => categories.data?.filter((c) => !c.parentId) ?? [], [categories.data]);
  type Cat = NonNullable<typeof categories.data>[number];
  const filters = useMemo<Filter<Cat>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (c) => `${c.nameAr} ${c.nameEn}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (c) => (c.active ? "yes" : "no") },
    ],
    [t, categories.data],
  );
  const { list } = useClientList<Cat>({ rows: top, filters, loading: categories.isPending });
  const exportRows = () => [
    [t.settings.nameAr, t.settings.nameEn, t.menu.products, t.exporting.active],
    ...top.map((c) => [c.nameAr, c.nameEn, c.itemCount, c.active ? t.exporting.yes : t.exporting.no]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.menu.categories}
        subtitle={t.morePages.categoriesSubtitle}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={adding}>{t.products.addCategory}</Button>}
      />
      <FilterBar list={list} />
      {categories.isPending ? (
        <Spinner />
      ) : !categories.data?.length && !adding ? (
        <EmptyState icon={<FolderTree className="size-6" />} title={t.products.addCategory} />
      ) : (
        <Card className="flex flex-col gap-2 p-5">
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 px-1 text-xs font-medium text-ink-3">
            <span>{t.settings.nameAr}</span>
            <span>{t.settings.nameEn}</span>
            <span className="w-24 text-end">{t.app.active}</span>
          </div>
          {adding && <CategoryRow category={null} onDone={() => setAdding(false)} />}
          {list.rows.map((c) => <CategoryRow key={c.id} category={c} />)}
        </Card>
      )}
      <Pager list={list} />
    </>
  );
}

/** Sub-categories: each sits under one top-level category, and counts towards it everywhere. */
export function SubCategoriesPage() {
  const { t, pick } = useI18n();
  const categories = useQuery(categoriesQuery);
  const [adding, setAdding] = useState(false);
  const parents = categories.data?.filter((c) => !c.parentId) ?? [];
  const subs = useMemo(() => categories.data?.filter((c) => c.parentId) ?? [], [categories.data]);
  type Cat = NonNullable<typeof categories.data>[number];
  const filters = useMemo<Filter<Cat>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (c) => `${c.nameAr} ${c.nameEn}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (c) => (c.active ? "yes" : "no") },
      { key: "parent", label: t.catalogue.parent, kind: "select", options: (categories.data ?? []).filter((c) => !c.parentId).map((c) => ({ value: c.id, label: pick(c) })), get: (c) => c.parentId },
    ],
    [t, categories.data, pick],
  );
  const { list } = useClientList<Cat>({ rows: subs, filters, loading: categories.isPending });
  const parentName = (id: string | null) => {
    const c = parents.find((x) => x.id === id);
    return c ? pick(c) : "";
  };
  const exportRows = () => [
    [t.catalogue.parent, t.settings.nameAr, t.settings.nameEn, t.menu.products, t.exporting.active],
    ...subs.map((c) => [parentName(c.parentId), c.nameAr, c.nameEn, c.itemCount, c.active ? t.exporting.yes : t.exporting.no]),
  ];
  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.menu.subCategories}
        subtitle={t.catalogue.subCategoriesSubtitle}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={adding || !parents.length}>{t.catalogue.addSubCategory}</Button>}
      />
      <FilterBar list={list} />
      {categories.isPending ? (
        <Spinner />
      ) : !subs.length && !adding ? (
        <EmptyState icon={<FolderTree className="size-6" />} title={t.catalogue.addSubCategory} />
      ) : (
        <Card className="flex flex-col gap-2 p-5">
          {adding && <CategoryRow category={null} parents={parents} onDone={() => setAdding(false)} />}
          {list.rows.map((c) => <CategoryRow key={c.id} category={c} parents={parents} />)}
        </Card>
      )}
      <Pager list={list} />
    </>
  );
}
