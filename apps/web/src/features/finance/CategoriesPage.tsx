import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import type { ExpenseCategoryDto, IncomeCategoryDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { Button, Checkbox, Input, Select } from "@/ui/controls";
import { Alert, Card, PageHeader, Spinner } from "@/ui/layout";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { expenseCategoriesQuery } from "../payments/PaymentSheet";

export const incomeCategoriesQuery = { queryKey: ["income-categories"], queryFn: () => api.get<IncomeCategoryDto[]>("/cash/income-categories"), staleTime: 300_000 } as const;

type Kind = "EXPENSE" | "GOODS";
interface Draft {
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  active: boolean;
  kind?: Kind;
}

/** Expense and income categories side by side; each row saves on its own. */
export function FinanceCategoriesPage() {
  const { t } = useI18n();
  const expense = useQuery(expenseCategoriesQuery);
  const income = useQuery(incomeCategoriesQuery);
  const exportRows = () => [
    [t.finance.kind, t.settings.nameAr, t.settings.nameEn, t.exporting.active],
    ...(expense.data ?? []).map((c) => [t.finance.expenseCats, c.nameAr, c.nameEn, c.active ? t.exporting.yes : t.exporting.no]),
    ...(income.data ?? []).map((c) => [t.finance.incomeCats, c.nameAr, c.nameEn, c.active ? t.exporting.yes : t.exporting.no]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.finance.categoriesTitle} subtitle={t.finance.categoriesSubtitle} />
      <div className="grid gap-6 lg:grid-cols-2">
        <List title={t.finance.expenseCats} path="/cash/expense-categories" queryKey="expense-categories" rows={expense.data} loading={expense.isPending} withKind />
        <List title={t.finance.incomeCats} path="/cash/income-categories" queryKey="income-categories" rows={income.data} loading={income.isPending} />
      </div>
    </>
  );
}

function List({ title, path, queryKey, rows, loading, withKind }: { title: string; path: string; queryKey: string; rows: (ExpenseCategoryDto | IncomeCategoryDto)[] | undefined; loading: boolean; withKind?: boolean }) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  type Cat = ExpenseCategoryDto | IncomeCategoryDto;
  const filters = useMemo<Filter<Cat>[]>(
    () => [
      { key: "q", label: t.settings.nameAr, kind: "text", get: (c) => `${c.nameAr} ${c.nameEn}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (c) => (c.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<Cat>({ rows, filters, loading });
  return (
    <Card className="flex flex-col gap-2 p-5">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold text-ink">{title}</h2>
        <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={adding}>
          {t.finance.addCategory}
        </Button>
      </div>
      <FilterBar list={list} />
      {loading ? (
        <Spinner />
      ) : (
        <>
          {adding && <Row path={path} queryKey={queryKey} row={null} withKind={withKind} onDone={() => setAdding(false)} />}
          {list.rows.map((r) => <Row key={r.id} path={path} queryKey={queryKey} row={r} withKind={withKind} />)}
          <Pager list={list} />
        </>
      )}
    </Card>
  );
}

function Row({ path, queryKey, row, withKind, onDone }: { path: string; queryKey: string; row: (ExpenseCategoryDto | IncomeCategoryDto) | null; withKind?: boolean; onDone?(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const initial: Draft = {
    nameAr: row?.nameAr ?? "",
    nameEn: row?.nameEn ?? "",
    sortOrder: row?.sortOrder ?? 0,
    active: row?.active ?? true,
    ...(withKind ? { kind: (row && "kind" in row ? row.kind : "EXPENSE") as Kind } : {}),
  };
  const [d, setD] = useState<Draft>(initial);
  const dirty = !row || d.nameAr !== initial.nameAr || d.nameEn !== initial.nameEn || d.active !== initial.active || d.kind !== initial.kind;
  const save = useMutation({
    mutationFn: () => (row ? api.put(`${path}/${row.id}`, d) : api.post(path, d)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [queryKey] });
      onDone?.();
    },
  });
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <Input value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" placeholder={t.settings.nameAr} autoFocus={!row} />
        <Input value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" placeholder={t.settings.nameEn} />
        {withKind && (
          <Select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as Kind })} className="w-36 shrink-0" aria-label={t.finance.category}>
            <option value="EXPENSE">{t.finance.catKind.EXPENSE}</option>
            <option value="GOODS">{t.finance.catKind.GOODS}</option>
          </Select>
        )}
        <Checkbox checked={d.active} onChange={(active) => setD({ ...d, active })} label={<span className="sr-only">{t.app.active}</span>} />
        <Button size="sm" variant={dirty ? "primary" : "ghost"} disabled={!dirty || !d.nameAr.trim() || !d.nameEn.trim()} loading={save.isPending} onClick={() => save.mutate()} aria-label={t.app.save}>
          <Check className="size-4" />
        </Button>
      </div>
      {save.isError && <Alert>{err.message(save.error)}</Alert>}
    </div>
  );
}
