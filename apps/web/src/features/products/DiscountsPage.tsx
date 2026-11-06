import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Percent, Plus, X } from "lucide-react";
import type { DiscountDto, DiscountInput, DiscountScope, DiscountStatus } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { useMajor } from "@/ui/export";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet } from "@/ui/layout";
import { DataTable, FilterBar, useClientList, type Column, type Filter } from "@/ui/table";
import { ItemPicker, itemLabel } from "../inventory/shared";
import { categoriesQuery } from "./ProductsPage";

const TONE: Record<DiscountStatus, "ok" | "brand" | "neutral" | "warn"> = { running: "ok", scheduled: "brand", ended: "neutral", off: "neutral" };
const pct = (bp: number) => `${(bp / 100).toLocaleString("en", { maximumFractionDigits: 2 })}%`;

export function DiscountsPage() {
  const { t, f, pick, day, number } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const discounts = useQuery({ queryKey: ["discounts", "list"], queryFn: () => api.get<DiscountDto[]>("/discounts") });
  const [editing, setEditing] = useState<DiscountDto | "new" | null>(null);
  const target = (d: DiscountDto) => (d.scope === "all" ? t.discounts.everything : pick({ nameAr: d.targetAr, nameEn: d.targetEn }) || "—");
  const filters = useMemo<Filter<DiscountDto>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (d) => `${d.nameAr} ${d.nameEn} ${d.targetAr} ${d.targetEn}` },
      { key: "status", label: t.cols.status, kind: "select", options: (["running", "scheduled", "ended", "off"] as const).map((s) => ({ value: s, label: t.discounts.status[s] })), get: (d) => d.status },
    ],
    [t],
  );
  const { list } = useClientList<DiscountDto>({ rows: discounts.data, filters, loading: discounts.isPending, error: discounts.error, retry: () => void discounts.refetch() });
  const period = (d: DiscountDto) => (d.startsOn || d.endsOn ? `${d.startsOn ? day(d.startsOn) : "…"} → ${d.endsOn ? day(d.endsOn) : "…"}` : t.discounts.always);

  const columns: Column<DiscountDto>[] = [
    { key: "name", header: t.discounts.name, primary: true, cell: (d) => <span className="font-semibold text-ink">{pick(d)}</span> },
    { key: "off", header: t.discounts.off, align: "end", cell: (d) => <bdi dir="ltr" className="font-semibold tabular-nums text-ok">−{pct(d.discountBp)}</bdi> },
    {
      key: "on",
      header: t.discounts.on,
      cell: (d) => (
        <span>
          {target(d)}
          {d.minQtyBase > 1 && <span className="block text-xs text-ink-3">{f(t.discounts.fromQty, { n: number(d.minQtyBase) })}</span>}
          {!d.retailOnly && <span className="block text-xs text-ink-3">{t.discounts.allLists}</span>}
        </span>
      ),
    },
    { key: "period", header: t.discounts.period, cell: (d) => <span className="whitespace-nowrap">{period(d)}</span> },
    { key: "status", header: t.cols.status, cell: (d) => <Badge tone={TONE[d.status]}>{t.discounts.status[d.status]}</Badge> },
    { key: "given", header: t.discounts.given, align: "end", cell: (d) => <span className="tabular-nums">{d.usedLines ? `${money.format(d.givenAway)} · ${f(t.discounts.lines, { n: number(d.usedLines) })}` : "—"}</span> },
  ];
  const exportRows = () => [
    [t.discounts.name, t.discounts.off, t.discounts.on, t.discounts.minQty, t.discounts.period, t.cols.status, t.discounts.given],
    ...(discounts.data ?? []).map((d) => [pick(d), d.discountBp / 100, target(d), d.minQtyBase, period(d), t.discounts.status[d.status], major(d.givenAway)]),
  ];

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.discounts.title}
        subtitle={t.discounts.subtitle}
        actions={can("promotions.manage") && <Button icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>{t.discounts.add}</Button>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(d) => d.id} onRow={can("promotions.manage") ? (d) => setEditing(d) : undefined} emptyIcon={<Percent className="size-6" />} empty={t.discounts.none} />
      {editing && <DiscountEditor discount={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function DiscountEditor({ discount: d, onClose }: { discount: DiscountDto | null; onClose(): void }) {
  const { t, pick, locale } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const categories = useQuery(categoriesQuery);
  const [nameAr, setNameAr] = useState(d?.nameAr ?? "");
  const [nameEn, setNameEn] = useState(d?.nameEn ?? "");
  const [off, setOff] = useState(d ? String(d.discountBp / 100) : "");
  const [scope, setScope] = useState<DiscountScope>(d?.scope ?? "category");
  const [categoryId, setCategoryId] = useState(d?.scope === "category" ? (d.targetId ?? "") : "");
  const [item, setItem] = useState<{ id: string; label: string } | null>(d?.scope === "item" && d.targetId ? { id: d.targetId, label: pick({ nameAr: d.targetAr, nameEn: d.targetEn }) } : null);
  const [minQty, setMinQty] = useState(d && d.minQtyBase > 1 ? String(d.minQtyBase) : "");
  const [startsOn, setStartsOn] = useState(d?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(d?.endsOn ?? "");
  const [retailOnly, setRetailOnly] = useState(d?.retailOnly ?? true);
  const [active, setActive] = useState(d?.active ?? true);
  const bp = Math.round((Number(off) || 0) * 100);
  const targetId = scope === "category" ? categoryId || null : scope === "item" ? (item?.id ?? null) : null;

  const save = useMutation({
    mutationFn: () => {
      const body: DiscountInput = {
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim() || nameAr.trim(),
        discountBp: bp,
        scope,
        targetId,
        minQtyBase: Math.max(1, Number(minQty) || 1),
        ...(startsOn ? { startsOn } : {}),
        ...(endsOn ? { endsOn } : {}),
        retailOnly,
        active,
      };
      return d ? api.put<DiscountDto>(`/discounts/${d.id}`, body) : api.post<DiscountDto>("/discounts", body);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["discounts"] });
      onClose();
    },
  });
  const ok = !!nameAr.trim() && bp >= 1 && bp <= 10_000 && (scope === "all" || !!targetId);

  return (
    <Sheet
      open
      onClose={onClose}
      title={d ? t.discounts.edit : t.discounts.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!ok}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t.discounts.nameAr} error={err.field(save.error, "nameAr")}>
          {(p) => <Input {...p} value={nameAr} onChange={(e) => setNameAr(e.target.value)} autoFocus placeholder={t.discounts.namePlaceholder} />}
        </Field>
        <Field label={t.discounts.nameEn} error={err.field(save.error, "nameEn")}>
          {(p) => <Input {...p} value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" />}
        </Field>
        <Field label={t.discounts.offPct} error={err.field(save.error, "discountBp")}>
          {(p) => <Input {...p} value={off} placeholder="10" onChange={(e) => setOff(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" dir="ltr" />}
        </Field>
        <Field label={t.discounts.on}>
          {(p) => (
            <Select {...p} value={scope} onChange={(e) => setScope(e.target.value as DiscountScope)}>
              <option value="category">{t.discounts.aCategory}</option>
              <option value="item">{t.discounts.anItem}</option>
              <option value="all">{t.discounts.everything}</option>
            </Select>
          )}
        </Field>
        {scope === "category" && (
          <Field label={t.cols.category} hint={t.discounts.categoryHint} error={err.field(save.error, "targetId")}>
            {(p) => (
              <Select {...p} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">—</option>
                {(categories.data ?? [])
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.parentId ? `  ↳ ${pick(c)}` : pick(c)}</option>
                  ))}
              </Select>
            )}
          </Field>
        )}
        {scope === "item" &&
          (item ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2">
              <span className="font-medium text-ink">{item.label}</span>
              <button type="button" onClick={() => setItem(null)} className="rounded-md p-1 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={t.app.cancel}>
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <ItemPicker onPick={(it) => setItem({ id: it.id, label: itemLabel(it, locale) })} />
          ))}
        <Field label={`${t.discounts.minQty} (${t.app.optional})`} hint={t.discounts.minQtyHint}>
          {(p) => <Input {...p} value={minQty} placeholder="1" onChange={(e) => setMinQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t.discounts.from} (${t.app.optional})`}>
            {(p) => <Input {...p} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} dir="ltr" />}
          </Field>
          <Field label={`${t.discounts.to} (${t.app.optional})`} error={err.field(save.error, "endsOn")}>
            {(p) => <Input {...p} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} dir="ltr" />}
          </Field>
        </div>
        <Switch checked={retailOnly} onChange={setRetailOnly} label={t.discounts.retailOnly} />
        <Switch checked={active} onChange={setActive} label={t.app.active} />
        <p className="text-xs text-ink-3">{t.discounts.howHint}</p>
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
