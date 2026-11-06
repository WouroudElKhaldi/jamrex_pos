import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Pencil, Plus, Tags, Undo2 } from "lucide-react";
import type { PriceListDto, PriceListInput, PriceListRowDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { priceListsQuery } from "@/lib/priceLists";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { useMajor } from "@/ui/export";
import { Button, Field, Input, Switch } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { DataTable, FilterBar, useClientList, type Column, type Filter } from "@/ui/table";
import { categoriesQuery } from "./ProductsPage";

const pct = (bp: number) => `${(bp / 100).toLocaleString("en", { maximumFractionDigits: 2 })}%`;

export function PriceListsPage() {
  const { t, f, pick, number } = useI18n();
  const { can } = useSession();
  const navigate = useNavigate();
  const lists = useQuery(priceListsQuery);
  const [editing, setEditing] = useState<PriceListDto | "new" | null>(null);
  const filters = useMemo<Filter<PriceListDto>[]>(() => [{ key: "q", label: t.app.search, kind: "text", get: (l) => `${l.nameAr} ${l.nameEn}` }], [t]);
  const { list } = useClientList<PriceListDto>({ rows: lists.data, filters, loading: lists.isPending });

  const columns: Column<PriceListDto>[] = [
    { key: "name", header: t.priceLists.name, primary: true, cell: (l) => <span className="font-semibold text-ink">{pick(l)}</span> },
    { key: "rule", header: t.priceLists.rule, cell: (l) => (l.isRetail ? <span className="text-ink-3">{t.priceLists.itemPrices}</span> : l.discountBp ? f(t.priceLists.offRetail, { pct: pct(l.discountBp) }) : t.priceLists.sameAsRetail) },
    { key: "own", header: t.priceLists.ownPrices, align: "end", cell: (l) => (l.isRetail ? "—" : <span className="tabular-nums">{number(l.ownPrices)}</span>) },
    { key: "customers", header: t.priceLists.customers, align: "end", cell: (l) => <span className="tabular-nums">{number(l.customers)}</span> },
    { key: "active", header: t.cols.status, cell: (l) => <Badge tone={l.active ? "ok" : "neutral"}>{l.active ? t.app.active : t.app.inactive}</Badge> },
  ];

  return (
    <>
      <PageHeader
        title={t.priceLists.title}
        subtitle={t.priceLists.subtitle}
        actions={can("pricelists.manage") && <Button icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>{t.priceLists.add}</Button>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(l) => l.id} onRow={(l) => navigate(`/price-lists/${l.id}`)} emptyIcon={<Tags className="size-6" />} empty={t.priceLists.none} />
      {editing && <ListEditor list={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(l) => editing === "new" && navigate(`/price-lists/${l.id}`)} />}
    </>
  );
}

function ListEditor({ list, onClose, onSaved }: { list: PriceListDto | null; onClose(): void; onSaved(l: PriceListDto): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const [nameAr, setNameAr] = useState(list?.nameAr ?? "");
  const [nameEn, setNameEn] = useState(list?.nameEn ?? "");
  const [disc, setDisc] = useState(list?.discountBp ? String(list.discountBp / 100) : "");
  const [order, setOrder] = useState(String(list?.sortOrder ?? 10));
  const [active, setActive] = useState(list?.active ?? true);
  const retail = !!list?.isRetail;
  const save = useMutation({
    mutationFn: () => {
      const body: PriceListInput = { nameAr: nameAr.trim(), nameEn: nameEn.trim() || nameAr.trim(), discountBp: Math.min(10_000, Math.round((Number(disc) || 0) * 100)), sortOrder: Math.min(1000, Number(order) || 0), active };
      return list ? api.put<PriceListDto>(`/price-lists/${list.id}`, body) : api.post<PriceListDto>("/price-lists", body);
    },
    onSuccess: async (l) => {
      await qc.invalidateQueries({ queryKey: ["price-lists"] });
      onSaved(l);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={list ? t.priceLists.edit : t.priceLists.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!nameAr.trim()}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t.priceLists.nameAr} error={err.field(save.error, "nameAr")}>
          {(p) => <Input {...p} value={nameAr} onChange={(e) => setNameAr(e.target.value)} autoFocus placeholder={t.priceLists.namePlaceholder} />}
        </Field>
        <Field label={t.priceLists.nameEn} error={err.field(save.error, "nameEn")}>
          {(p) => <Input {...p} value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" />}
        </Field>
        {!retail && (
          <>
            <Field label={t.priceLists.discount} hint={t.priceLists.discountHint}>
              {(p) => <Input {...p} value={disc} placeholder="0" onChange={(e) => setDisc(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" dir="ltr" />}
            </Field>
            <Field label={t.priceLists.order} hint={t.priceLists.orderHint}>
              {(p) => <Input {...p} value={order} onChange={(e) => setOrder(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" />}
            </Field>
            <Switch checked={active} onChange={setActive} label={t.app.active} />
          </>
        )}
        {retail && <p className="text-sm text-ink-3">{t.priceLists.retailHint}</p>}
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}

export function PriceListPage() {
  const { id = "" } = useParams();
  const { t, f, pick, locale } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const lists = useQuery(priceListsQuery);
  const l = lists.data?.find((x) => x.id === id);
  const rows = useQuery({ queryKey: ["price-lists", "rows", id], queryFn: () => api.get<PriceListRowDto[]>(`/price-lists/${id}/rows`) });
  const categories = useQuery(categoriesQuery);
  const [editing, setEditing] = useState(false);
  const ar = locale === "ar";
  const filters = useMemo<Filter<PriceListRowDto>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.nameAr} ${r.nameEn} ${r.code}` },
      { key: "categoryId", label: t.cols.category, kind: "select", options: (categories.data ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: pick(c) })), get: (r) => r.categoryId ?? "" },
      ...(l && !l.isRetail ? [{ key: "own", label: t.priceLists.priceFrom, kind: "select" as const, options: [{ value: "own", label: t.priceLists.ownPrice }, { value: "rule", label: t.priceLists.fromRule }], get: (r: PriceListRowDto) => (r.own != null ? "own" : "rule") }] : []),
    ],
    [t, pick, categories.data, l],
  );
  const { list } = useClientList<PriceListRowDto>({ rows: rows.data, filters, loading: rows.isPending, error: rows.error, retry: () => void rows.refetch() });
  if (!l) return lists.isPending ? <Spinner /> : <Alert>{t.priceLists.none}</Alert>;
  const editable = !l.isRetail && can("pricelists.manage");
  const seeCost = rows.data?.some((r) => r.costMilli != null);

  const columns: Column<PriceListRowDto>[] = [
    {
      key: "item",
      header: t.stockPages.item,
      primary: true,
      cell: (r) => (
        <span>
          <span className="font-medium text-ink">{ar ? r.nameAr : r.nameEn}</span>
          {r.qtyBase > 1 && <span className="text-ink-3"> · {ar ? r.packAr : r.packEn} ({r.qtyBase})</span>}
          <span className="block text-xs text-ink-3" dir="ltr">{r.code}</span>
        </span>
      ),
    },
    ...(seeCost ? [{ key: "cost", header: t.priceLists.cost, align: "end" as const, cell: (r: PriceListRowDto) => <span className="tabular-nums text-ink-3">{r.costMilli == null ? "—" : money.format(Math.round(r.costMilli / 1000))}</span> }] : []),
    ...(!l.isRetail ? [{ key: "retail", header: t.sell.retail, align: "end" as const, cell: (r: PriceListRowDto) => <span className="tabular-nums text-ink-3">{r.retail == null ? "—" : money.format(r.retail)}</span> }] : []),
    { key: "price", header: pick(l), align: "end", cell: (r) => (editable ? <PriceCell listId={l.id} row={r} /> : <span className="font-semibold tabular-nums text-ink">{r.price == null ? "—" : money.format(r.price)}</span>) },
    ...(seeCost
      ? [
          {
            key: "margin",
            header: t.priceLists.margin,
            align: "end" as const,
            cell: (r: PriceListRowDto) => {
              if (r.price == null || r.costMilli == null || r.price === 0) return "—";
              const m = (r.price * 1000 - r.costMilli) / (r.price * 1000);
              return <span className={cn("tabular-nums", m < 0 ? "font-semibold text-danger" : m < 0.05 ? "text-warn" : "text-ink-2")}>{(m * 100).toFixed(1)}%</span>;
            },
          },
        ]
      : []),
  ];

  const exportRows = () => [
    [t.products.code, t.stockPages.item, t.inventory.pack, t.sell.retail, pick(l), t.priceLists.priceFrom],
    ...(rows.data ?? []).map((r) => [r.code, ar ? r.nameAr : r.nameEn, ar ? r.packAr : r.packEn, major(r.retail), major(r.price), r.own != null ? t.priceLists.ownPrice : t.priceLists.fromRule]),
  ];

  return (
    <>
      <Link to="/price-lists" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t.priceLists.title}
      </Link>
      <PageHeader
        exportRows={exportRows}
        title={pick(l)}
        subtitle={l.isRetail ? t.priceLists.retailHint : `${l.discountBp ? f(t.priceLists.offRetail, { pct: pct(l.discountBp) }) : t.priceLists.sameAsRetail} · ${t.priceLists.pageHint}`}
        actions={can("pricelists.manage") && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>{t.app.edit}</Button>}
      />
      {!l.active && <div className="mb-4"><Alert tone="warn">{t.priceLists.inactiveHint}</Alert></div>}
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(r) => r.packId} emptyIcon={<Tags className="size-6" />} empty={t.priceLists.noItems} />
      {editing && <ListEditor list={l} onClose={() => setEditing(false)} onSaved={() => undefined} />}
    </>
  );
}

/** A pack's own price on the list: type and press Enter (or leave the box); the arrow goes back to the rule. */
function PriceCell({ listId, row }: { listId: string; row: PriceListRowDto }) {
  const { t } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const shown = row.own != null ? money.toInput(row.own) : "";
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const save = useMutation({
    mutationFn: (amount: number | null) => api.post<PriceListRowDto>(`/price-lists/${listId}/prices`, { packId: row.packId, amount }),
    onSuccess: (r) => {
      qc.setQueryData<PriceListRowDto[]>(["price-lists", "rows", listId], (rs) => rs?.map((x) => (x.packId === r.packId ? r : x)));
      void qc.invalidateQueries({ queryKey: ["price-lists"], exact: true });
      void qc.invalidateQueries({ queryKey: ["price-lists", "rules"] });
      void qc.invalidateQueries({ queryKey: ["items"] });
    },
  });
  const commit = () => {
    if (text.trim() === shown) return;
    if (text.trim() === "") return save.mutate(null);
    const n = money.parse(text);
    if (n === null) return setText(shown);
    save.mutate(n);
  };
  return (
    <span className="inline-flex items-center justify-end gap-1">
      {row.own != null && (
        <button type="button" title={t.priceLists.backToRule} onClick={() => save.mutate(null)} className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink">
          <Undo2 className="size-3.5" />
        </button>
      )}
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        placeholder={row.price == null ? "—" : money.toInput(row.price)}
        inputMode="decimal"
        dir="ltr"
        aria-label={t.priceLists.ownPrice}
        title={save.isError ? err.message(save.error) : undefined}
        className={cn("h-9 w-28 text-end tabular-nums", row.own != null && "border-brand font-semibold", save.isError && "border-danger", save.isPending && "opacity-60")}
      />
    </span>
  );
}
