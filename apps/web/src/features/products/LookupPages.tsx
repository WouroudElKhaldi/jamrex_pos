import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ListChecks, Plus, Tags, Trash2, Weight } from "lucide-react";
import type { AttributeDto, AttributeInput, LookupDto, LookupInput } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { Button, Checkbox, Field, Input, Switch } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { useToast } from "@/ui/toast";

export const brandsQuery = { queryKey: ["brands"], queryFn: () => api.get<LookupDto[]>("/brands") } as const;
export const unitsQuery = { queryKey: ["units"], queryFn: () => api.get<LookupDto[]>("/units") } as const;
export const attributesQuery = { queryKey: ["attributes"], queryFn: () => api.get<AttributeDto[]>("/attributes") } as const;

/** One editable row; like categories, each row saves on its own. */
function LookupRow({ path, row, onDone }: { path: "brands" | "units"; row: LookupDto | null; onDone?(): void }) {
  const { t, f } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const [d, setD] = useState<LookupInput>({ nameAr: row?.nameAr ?? "", nameEn: row?.nameEn ?? "", active: row?.active ?? true });
  const dirty = !row || d.nameAr !== row.nameAr || d.nameEn !== row.nameEn || d.active !== row.active;
  const save = useMutation({
    mutationFn: () => (row ? api.put(`/${path}/${row.id}`, d) : api.post(`/${path}`, d)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [path] });
      onDone?.();
    },
  });
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-[1fr_1fr_4.5rem_auto_auto] items-center gap-2">
        <Input value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" placeholder={t.settings.nameAr} aria-label={t.settings.nameAr} autoFocus={!row} />
        <Input value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" placeholder={t.settings.nameEn} aria-label={t.settings.nameEn} />
        <span className="text-end text-xs tabular-nums text-ink-3">{row ? f(t.catalogue.itemCount, { n: row.itemCount }) : ""}</span>
        <Checkbox checked={d.active} onChange={(active) => setD({ ...d, active })} />
        <Button size="sm" variant={dirty ? "primary" : "ghost"} disabled={!dirty || !d.nameAr.trim() || !d.nameEn.trim()} loading={save.isPending} onClick={() => save.mutate()} aria-label={t.app.save}>
          <Check className="size-4" />
        </Button>
      </div>
      {save.isError && <Alert>{err.message(save.error)}</Alert>}
    </div>
  );
}

function LookupPage({ path, title, subtitle, addLabel, icon }: { path: "brands" | "units"; title: string; subtitle: string; addLabel: string; icon: React.ReactNode }) {
  const { t } = useI18n();
  const rows = useQuery({ queryKey: [path], queryFn: () => api.get<LookupDto[]>(`/${path}`) });
  const listFilters = useMemo<Filter<NonNullable<typeof rows.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.nameAr} ${r.nameEn}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof rows.data>[number]>({ rows: rows.data, filters: listFilters, loading: rows.isPending });
  const [adding, setAdding] = useState(false);
  const exportRows = () => [
    [t.settings.nameAr, t.settings.nameEn, t.menu.products, t.exporting.active],
    ...(rows.data ?? []).map((r) => [r.nameAr, r.nameEn, r.itemCount, r.active ? t.exporting.yes : t.exporting.no]),
  ];
  return (
    <>
      <PageHeader exportRows={exportRows} title={title} subtitle={subtitle} actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={adding}>{addLabel}</Button>} />
      <FilterBar list={list} />
      {rows.isPending ? (
        <Spinner />
      ) : !rows.data?.length && !adding ? (
        <EmptyState icon={icon} title={addLabel} />
      ) : (
        <Card className="flex flex-col gap-2 p-5">
          {adding && <LookupRow path={path} row={null} onDone={() => setAdding(false)} />}
          {list.rows.map((r) => <LookupRow key={r.id} path={path} row={r} />)}
        </Card>
      )}
      <Pager list={list} />
    </>
  );
}

export function BrandsPage() {
  const { t } = useI18n();
  return <LookupPage path="brands" title={t.menu.brands} subtitle={t.catalogue.brandsSubtitle} addLabel={t.catalogue.addBrand} icon={<Tags className="size-6" />} />;
}

export function UnitsPage() {
  const { t } = useI18n();
  return <LookupPage path="units" title={t.menu.units} subtitle={t.catalogue.unitsSubtitle} addLabel={t.catalogue.addUnit} icon={<Weight className="size-6" />} />;
}

export function AttributesPage() {
  const { t, pick } = useI18n();
  const rows = useQuery(attributesQuery);
  const listFilters = useMemo<Filter<NonNullable<typeof rows.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.nameAr} ${r.nameEn} ${r.values.map((v) => `${v.nameAr} ${v.nameEn}`).join(" ")}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof rows.data>[number]>({ rows: rows.data, filters: listFilters, loading: rows.isPending });
  const [open, setOpen] = useState<AttributeDto | "new" | null>(null);
  const exportRows = () => [
    [t.settings.nameAr, t.settings.nameEn, t.catalogue.values, t.exporting.active],
    ...(rows.data ?? []).map((a) => [a.nameAr, a.nameEn, a.values.map((v) => v.nameEn).join(", "), a.active ? t.exporting.yes : t.exporting.no]),
  ];
  return (
    <>
      <PageHeader exportRows={exportRows} title={t.menu.attributes} subtitle={t.catalogue.attributesSubtitle} actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen("new")}>{t.catalogue.addAttribute}</Button>} />
      <FilterBar list={list} />
      {rows.isPending ? (
        <Spinner />
      ) : !rows.data?.length ? (
        <EmptyState icon={<ListChecks className="size-6" />} title={t.catalogue.addAttribute} />
      ) : (
        <Card className="divide-y divide-line">
          {list.rows.map((a) => (
            <button key={a.id} onClick={() => setOpen(a)} className="flex w-full flex-col gap-1.5 px-5 py-3.5 text-start transition hover:bg-surface-2">
              <span className="flex items-center gap-2 font-semibold text-ink">
                {pick(a)}
                {!a.active && <Badge tone="warn">{t.app.inactive}</Badge>}
              </span>
              <span className="flex flex-wrap gap-1">
                {a.values.map((v) => <span key={v.id} className="rounded-md bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-2">{pick(v)}</span>)}
              </span>
            </button>
          ))}
        </Card>
      )}
      <Pager list={list} />
      {open && <AttributeSheet attribute={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

function AttributeSheet({ attribute, onClose }: { attribute: AttributeDto | null; onClose(): void }) {
  const { t, f } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<AttributeInput>({
    nameAr: attribute?.nameAr ?? "",
    nameEn: attribute?.nameEn ?? "",
    active: attribute?.active ?? true,
    values: attribute?.values.map((v) => ({ id: v.id, nameAr: v.nameAr, nameEn: v.nameEn })) ?? [{ nameAr: "", nameEn: "" }],
  });
  const used = new Map(attribute?.values.map((v) => [v.id, v.itemCount]));
  const setValue = (i: number, patch: Partial<AttributeInput["values"][number]>) => setD({ ...d, values: d.values.map((v, n) => (n === i ? { ...v, ...patch } : v)) });
  const save = useMutation({
    mutationFn: () => (attribute ? api.put(`/attributes/${attribute.id}`, d) : api.post("/attributes", d)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["attributes"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  const ready = d.nameAr.trim() && d.nameEn.trim() && d.values.length > 0 && d.values.every((v) => v.nameAr.trim() && v.nameEn.trim());
  return (
    <Sheet
      open
      onClose={onClose}
      title={attribute ? t.catalogue.editAttribute : t.catalogue.addAttribute}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!ready}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.settings.nameAr}>{(p) => <Input {...p} value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" autoFocus />}</Field>
          <Field label={t.settings.nameEn}>{(p) => <Input {...p} value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" />}</Field>
        </div>
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink">{t.catalogue.values}</p>
          {d.values.map((v, i) => {
            const count = v.id ? (used.get(v.id) ?? 0) : 0;
            return (
              <div key={v.id ?? `new-${i}`} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <Input value={v.nameAr} onChange={(e) => setValue(i, { nameAr: e.target.value })} dir="rtl" placeholder={t.settings.nameAr} aria-label={t.settings.nameAr} />
                <Input value={v.nameEn} onChange={(e) => setValue(i, { nameEn: e.target.value })} dir="ltr" placeholder={t.settings.nameEn} aria-label={t.settings.nameEn} />
                <button
                  type="button"
                  disabled={count > 0}
                  title={count > 0 ? f(t.catalogue.itemCount, { n: count }) : t.sell.remove}
                  aria-label={t.sell.remove}
                  onClick={() => setD({ ...d, values: d.values.filter((_, n) => n !== i) })}
                  className="grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-danger-soft hover:text-danger disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-3"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            );
          })}
          <Button variant="secondary" size="sm" className="self-start" icon={<Plus className="size-4" />} onClick={() => setD({ ...d, values: [...d.values, { nameAr: "", nameEn: "" }] })}>{t.catalogue.addValue}</Button>
        </div>
        {save.isError && <Alert>{err.message(save.error)}{err.field(save.error, "values") ? ` · ${err.field(save.error, "values")}` : ""}</Alert>}
      </div>
    </Sheet>
  );
}
