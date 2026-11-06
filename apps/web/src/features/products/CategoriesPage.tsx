import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FolderTree, Plus } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import { Button } from "@/ui/controls";
import { Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { CategoryRow } from "./CategoriesSheet";
import { categoriesQuery } from "./ProductsPage";

/** Categories as a page of their own; each row saves on its own, like the quick sheet in Products. */
export function CategoriesPage() {
  const { t } = useI18n();
  const categories = useQuery(categoriesQuery);
  const [adding, setAdding] = useState(false);
  const exportRows = () => [
    [t.settings.nameAr, t.settings.nameEn, t.menu.products, t.exporting.active],
    ...(categories.data ?? []).map((c) => [c.nameAr, c.nameEn, c.itemCount, c.active ? t.exporting.yes : t.exporting.no]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.menu.categories}
        subtitle={t.morePages.categoriesSubtitle}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={adding}>{t.products.addCategory}</Button>}
      />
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
          {categories.data?.map((c) => <CategoryRow key={c.id} category={c} />)}
        </Card>
      )}
    </>
  );
}
