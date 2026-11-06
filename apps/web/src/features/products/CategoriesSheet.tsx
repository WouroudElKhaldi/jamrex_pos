import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import type { CategoryDto, CategoryInput } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { Button, Checkbox, Input, Select } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { categoriesQuery } from "./ProductsPage";

/** Inline list editor: every row saves on its own, so there's no "save all" to forget. */
export function CategoriesSheet({ onClose }: { onClose(): void }) {
  const { t } = useI18n();
  const categories = useQuery(categoriesQuery);
  const [adding, setAdding] = useState(false);
  return (
    <Sheet open onClose={onClose} title={t.products.categories}>
      <div className="flex flex-col gap-2">
        {categories.data?.filter((c) => !c.parentId).map((c) => <CategoryRow key={c.id} category={c} />)}
        {adding ? (
          <CategoryRow category={null} onDone={() => setAdding(false)} />
        ) : (
          <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} className="mt-2 self-start" onClick={() => setAdding(true)}>
            {t.products.addCategory}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

/** With `parents`, the row is a sub-category and picks which category it sits under. */
export function CategoryRow({ category, onDone, parents }: { category: CategoryDto | null; onDone?(): void; parents?: CategoryDto[] }) {
  const { t, pick } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const [d, setD] = useState<CategoryInput>({
    nameAr: category?.nameAr ?? "",
    nameEn: category?.nameEn ?? "",
    sortOrder: category?.sortOrder ?? 0,
    active: category?.active ?? true,
    parentId: category?.parentId ?? parents?.[0]?.id ?? null,
  });
  const dirty = !category || d.nameAr !== category.nameAr || d.nameEn !== category.nameEn || d.active !== category.active || d.parentId !== category.parentId;
  const save = useMutation({
    mutationFn: () => (category ? api.put(`/categories/${category.id}`, d) : api.post("/categories", d)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["categories"] });
      onDone?.();
    },
  });
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        {parents && (
          <Select value={d.parentId ?? ""} onChange={(e) => setD({ ...d, parentId: e.target.value })} aria-label={t.catalogue.parent}>
            {parents.map((c) => <option key={c.id} value={c.id}>{pick(c)}</option>)}
          </Select>
        )}
        <Input value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" placeholder={t.settings.nameAr} autoFocus={!category} />
        <Input value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" placeholder={t.settings.nameEn} />
        <Checkbox checked={d.active} onChange={(active) => setD({ ...d, active })} />
        <Button size="sm" variant={dirty ? "primary" : "ghost"} disabled={!dirty || !d.nameAr.trim() || !d.nameEn.trim()} loading={save.isPending} onClick={() => save.mutate()} aria-label={t.app.save}>
          <Check className="size-4" />
        </Button>
      </div>
      {save.isError && <Alert>{err.message(save.error)}</Alert>}
    </div>
  );
}
