import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CashPlaceDto, ExpenseCategoryDto, ShiftDto, SupplierDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";

export const expenseCategoriesQuery = { queryKey: ["expense-categories"], queryFn: () => api.get<ExpenseCategoryDto[]>("/cash/expense-categories"), staleTime: 300_000 } as const;

const todayLocal = () => new Intl.DateTimeFormat("en-CA").format(new Date());
const COUNTED = new Set(["DRAWER", "SAFE"]);

/**
 * Record money paid out from wherever it came from. The sources offered are only those the person
 * may pay from: their own open drawer, the safe, head office, bank, wallet, the owner's pocket.
 */
export function PaymentSheet({ shift, places, supplier, onClose }: { shift: ShiftDto | null; places: CashPlaceDto[]; supplier?: SupplierDto; onClose(): void }) {
  const { t, pick } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const money = useMoney();
  const categories = useQuery(expenseCategoriesQuery);

  const sources = places.filter((p) => {
    if (!p.active) return false;
    if (p.kind === "DRAWER") return p.id === shift?.cashPlaceId;
    if (p.kind === "SAFE") return can("cash.safe");
    if (p.kind === "HEAD_OFFICE") return can("cash.head_office");
    return can("cash.pay_other");
  });
  const [placeId, setPlaceId] = useState(sources[0]?.id ?? "");
  const place = sources.find((p) => p.id === placeId);
  const counted = !!place && COUNTED.has(place.kind);

  const active = money.currencies.filter((c) => c.active);
  const [currency, setCurrency] = useState(active.find((c) => !c.isBase)?.code ?? money.base?.code ?? "");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [payee, setPayee] = useState(supplier?.name ?? "");
  const [paidOn, setPaidOn] = useState(todayLocal());
  const [note, setNote] = useState("");
  const parsed = money.parse(amount, currency);

  const save = useMutation({
    mutationFn: () =>
      api.post("/cash/expenses", { categoryId, currency, amount: parsed, cashPlaceId: placeId, payee, note, ...(supplier ? { supplierId: supplier.id } : {}), ...(counted ? {} : { paidOn }) }),
    onSuccess: async () => {
      await Promise.all(["shift", "cash-places", "expenses", "money-report", "suppliers"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast("ok", t.app.saved);
      onClose();
    },
  });

  const cats = (categories.data ?? []).filter((c) => c.active && (supplier ? c.kind === "GOODS" : c.kind === "EXPENSE" || can("supplier.pay")));
  const group = (kind: "EXPENSE" | "GOODS") => cats.filter((c) => c.kind === kind);
  const failure = save.error ? [err.message(save.error), err.field(save.error, "cashPlaceId"), err.field(save.error, "paidOn"), err.field(save.error, "categoryId")].filter(Boolean).join(" · ") : null;

  return (
    <Sheet
      open
      onClose={onClose}
      title={supplier ? `${t.suppliers.pay} · ${supplier.name}` : t.payments.addTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!categoryId || !parsed || !placeId}>
            {t.app.save}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {failure && <Alert>{failure}</Alert>}
        {supplier && <p className="text-sm text-ink-2">{t.suppliers.payHint}</p>}

        <div>
          <p className="mb-2 text-sm font-medium text-ink">{t.payments.from}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {sources.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlaceId(p.id)}
                className={cn("rounded-xl border px-3 py-2.5 text-sm font-medium transition", placeId === p.id ? "border-brand bg-brand-soft text-brand" : "border-line text-ink-2 hover:bg-surface-2")}
              >
                {p.kind === "DRAWER" ? t.payments.sources.DRAWER : pick(p)}
              </button>
            ))}
          </div>
        </div>

        {(["EXPENSE", "GOODS"] as const).map(
          (kind) =>
            group(kind).length > 0 && (
              <div key={kind}>
                <p className="mb-2 text-sm font-medium text-ink">{kind === "EXPENSE" ? t.cash.category : t.payments.goods}</p>
                {kind === "GOODS" && <p className="mb-2 text-xs text-ink-3">{t.payments.goodsHint}</p>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {group(kind).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategoryId(c.id)}
                      className={cn("rounded-xl border px-3 py-2.5 text-sm font-medium transition", categoryId === c.id ? "border-brand bg-brand-soft text-brand" : "border-line text-ink-2 hover:bg-surface-2")}
                    >
                      {pick(c)}
                    </button>
                  ))}
                </div>
              </div>
            ),
        )}

        <div className="grid grid-cols-[1fr_9rem] gap-3">
          <Field label={t.cash.amount}>{(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" className="text-lg font-semibold" />}</Field>
          <Field label={t.cash.currency}>
            {(p) => (
              <Select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {active.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.symbol} {c.code}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`${t.payments.payee} (${t.app.optional})`} hint={t.payments.payeeHint}>
            {(p) => <Input {...p} value={payee} onChange={(e) => setPayee(e.target.value)} disabled={!!supplier} />}
          </Field>
          <Field label={t.payments.paidOn} hint={counted ? t.payments.paidOnHint : undefined}>
            {(p) => <Input {...p} type="date" value={counted ? todayLocal() : paidOn} max={todayLocal()} disabled={counted} onChange={(e) => setPaidOn(e.target.value)} dir="ltr" />}
          </Field>
        </div>
        <Field label={`${t.cash.note} (${t.app.optional})`}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}
