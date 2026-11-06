import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Banknote, ClipboardList, Pencil, Phone, ShoppingBag } from "lucide-react";
import type { CashPlaceDto, ShiftDto, SupplierDto, SupplierStatementLineDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { stamp, useMajor } from "@/ui/export";
import { Button, Field, Input } from "@/ui/controls";
import { Alert, Card, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { PaymentSheet } from "../payments/PaymentSheet";
import { SupplierEditor } from "./SuppliersPage";
import { ReceiveSheet } from "../inventory/ReceiveSheet";
import { useLocations } from "../inventory/ReceiptDetail";

/** One supplier: what we owe them and every movement on their account. */
export function SupplierPage() {
  const { id = "" } = useParams();
  const { t, dateTime } = useI18n();
  const { can, me } = useSession();
  const navigate = useNavigate();
  const money = useMoney();
  const major = useMajor();
  const detail = useQuery({ queryKey: ["suppliers", "detail", id], queryFn: () => api.get<SupplierDto>(`/suppliers/${id}`) });
  const statement = useQuery({ queryKey: ["suppliers", "statement", id], queryFn: () => api.get<SupplierStatementLineDto[]>(`/suppliers/${id}/statement`) });
  const places = useQuery({ queryKey: ["cash-places", me.branchId], queryFn: () => api.get<CashPlaceDto[]>("/cash/places"), enabled: can("supplier.pay") });
  const shift = useQuery({ queryKey: ["shift", me.id], queryFn: () => api.get<ShiftDto | null>("/cash/shift"), enabled: can("supplier.pay") });
  const filters = useMemo<Filter<SupplierStatementLineDto>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.note} ${r.actorName} ${r.number ?? ""}` },
      { key: "kind", label: t.finance.movement, kind: "select", options: Object.entries(t.suppliers.kinds).map(([value, label]) => ({ value, label })), get: (r) => r.kind },
      { key: "at", label: t.stockPages.date, kind: "date", params: ["atFrom", "atTo"], get: (r) => r.at },
    ],
    [t],
  );
  const { list } = useClientList<SupplierStatementLineDto>({ rows: statement.data, filters, loading: statement.isPending });
  const [sheet, setSheet] = useState<"edit" | "pay" | "opening" | "adjust" | "buy" | null>(null);
  const locations = useLocations();
  const s = detail.data;
  if (detail.isPending || !s) return <Spinner />;
  const empty = statement.data?.length === 0;
  const exportRows = () => [
    [t.exporting.date, t.exporting.status, t.exporting.number, t.exporting.amount, t.suppliers.balanceAfter, t.exporting.by, t.exporting.note],
    ...(statement.data ?? []).map((l) => [stamp(l.at), t.suppliers.kinds[l.kind], l.number, major(l.amount), major(l.balance), l.actorName, l.note]),
  ];

  return (
    <>
      <Link to="/suppliers" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t.suppliers.title}
      </Link>
      <PageHeader
        exportRows={exportRows}
        exportName={s.name}
        title={s.name}
        subtitle={[s.contact, s.address].filter(Boolean).join(" · ") || undefined}
        actions={can("suppliers.manage") && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setSheet("edit")}>{t.app.edit}</Button>}
      />
      <div className="flex flex-col gap-4">
        <Card className="p-5">
          <p className="text-sm text-ink-2">{s.balance < 0 ? t.suppliers.inCredit : t.suppliers.weOwe}</p>
          <p className={cn("text-3xl font-bold tabular-nums", s.balance > 0 ? "text-danger" : "text-ink")}>{money.format(Math.abs(s.balance))}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {can("supplier.pay") && <Button icon={<Banknote className="size-4" />} onClick={() => setSheet("pay")} disabled={!places.data || !money.ready}>{t.suppliers.pay}</Button>}
            {can("stock.receive") && s.active && <Button variant="secondary" icon={<ShoppingBag className="size-4" />} onClick={() => setSheet("buy")}>{t.purchases.add}</Button>}
            {can("po.create") && s.active && <Button variant="secondary" icon={<ClipboardList className="size-4" />} onClick={() => navigate(`/purchase-orders?new=1&supplier=${s.id}`)}>{t.purchaseOrders.order}</Button>}
            {s.phone && <a href={`tel:${s.phone}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-ink hover:bg-surface-2"><Phone className="size-4" />{t.customers.call}</a>}
            {can("supplier.pay") && empty && <Button variant="secondary" onClick={() => setSheet("opening")}>{t.suppliers.opening}</Button>}
            {can("supplier.pay") && <Button variant="secondary" onClick={() => setSheet("adjust")}>{t.suppliers.adjust}</Button>}
          </div>
        </Card>

        <Card>
          <h2 className="border-b border-line px-5 py-3 font-semibold text-ink">{t.suppliers.statement}</h2>
          <div className="px-5 pt-4"><FilterBar list={list} /></div>
          {statement.isPending ? <Spinner /> : !statement.data?.length ? (
            <p className="px-5 py-6 text-center text-sm text-ink-3">{t.suppliers.noMoves}</p>
          ) : (
            <div className="divide-y divide-line">
              {list.rows.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      {t.suppliers.kinds[l.kind]}
                      {l.number && <bdi className="ms-1 text-ink-3">#{l.number}</bdi>}
                    </p>
                    <p className="truncate text-xs text-ink-3">{dateTime(l.at)} · {l.actorName}{l.note && ` · ${l.note}`}</p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className={cn("font-semibold tabular-nums", l.amount > 0 ? "text-danger" : "text-ok")}>{money.format(l.amount)}</p>
                    <p className="text-xs tabular-nums text-ink-3">{money.format(l.balance)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="px-5 pb-4"><Pager list={list} /></div>
        </Card>
      </div>
      {sheet === "buy" && <ReceiveSheet locations={locations} purchase supplierId={s.id} onClose={() => setSheet(null)} />}
      {sheet === "edit" && <SupplierEditor draft={s} onClose={() => setSheet(null)} />}
      {sheet === "pay" && places.data && <PaymentSheet shift={shift.data ?? null} places={places.data} supplier={s} onClose={() => setSheet(null)} />}
      {(sheet === "opening" || sheet === "adjust") && <BalanceSheet supplier={s} mode={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

/** An earlier balance (once, while empty) or a signed correction with a reason. */
function BalanceSheet({ supplier, mode, onClose }: { supplier: SupplierDto; mode: "opening" | "adjust"; onClose(): void }) {
  const { t } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const raw = amountText.trim();
  const negative = mode === "adjust" && raw.startsWith("-");
  const size = money.parse(raw.replace(/^[+-]/, ""));
  const amount = size === null ? null : negative ? -size : size;
  const save = useMutation({
    mutationFn: () => (mode === "opening" ? api.post(`/suppliers/${supplier.id}/opening`, { amount, note }) : api.post(`/suppliers/${supplier.id}/adjust`, { amount, reason: note })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["suppliers"] });
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={mode === "opening" ? t.suppliers.opening : t.suppliers.adjust}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!amount || (mode === "adjust" && !note.trim())}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{mode === "opening" ? t.suppliers.openingHint : t.suppliers.adjustHint}</p>
        <Field label={t.exporting.amount} error={err.field(save.error, "amount")}>
          {(p) => <Input {...p} value={amountText} onChange={(e) => setAmountText(e.target.value)} dir="ltr" inputMode="decimal" autoFocus />}
        </Field>
        <Field label={mode === "adjust" ? t.suppliers.reason : t.exporting.note}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
