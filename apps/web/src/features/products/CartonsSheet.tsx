import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ItemDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";

/** "= 0.85 a unit" under a carton price, so the owner sees what each piece sells for. */
export function PerPiece({ price, qtyBase }: { price: number | null; qtyBase: number }) {
  const { t, f } = useI18n();
  const money = useMoney();
  if (price == null || !(qtyBase > 1)) return null;
  return <>{f(t.products.perPiece, { price: money.format(Math.round(price / qtyBase)) })}</>;
}

/**
 * One carton for several items at once: every scent or size of a product usually comes in the
 * same box (24 to a carton), so it is set once instead of item by item.
 */
export function CartonsSheet({ items, onClose, onDone }: { items: ItemDto[]; onClose(): void; onDone(): void }) {
  const { t, f, pick, locale } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [nameAr, setNameAr] = useState("كرتونة");
  const [nameEn, setNameEn] = useState("Carton");
  const [qty, setQty] = useState("24");
  const [price, setPrice] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const qtyBase = Number(qty);
  const parsedPrice = price.trim() === "" ? null : money.parse(price);
  const parsedWholesale = wholesale.trim() === "" ? null : money.parse(wholesale);

  const save = useMutation({
    mutationFn: (body: unknown) => api.post<{ added: number; updated: number }>("/items/cartons", body),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["items"] });
      toast("ok", f(t.products.cartonsSaved, { added: r.added, updated: r.updated }));
      onDone();
    },
  });

  const submit = () => {
    if (!Number.isInteger(qtyBase) || qtyBase < 2 || (price.trim() !== "" && parsedPrice === null) || (wholesale.trim() !== "" && parsedWholesale === null) || !nameAr.trim() || !nameEn.trim())
      return setLocalError(t.errors.validation_failed);
    setLocalError(null);
    save.mutate({ itemIds: items.map((i) => i.id), nameAr: nameAr.trim(), nameEn: nameEn.trim(), qtyBase, price: parsedPrice, wholesalePrice: parsedWholesale });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t.products.cartonsTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            {t.products.saveCartons}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{t.products.cartonsHint}</p>
        {(save.isError || localError) && <Alert>{localError ?? err.message(save.error)}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t.products.cartonName} (ع)`}>{(p) => <Input {...p} value={nameAr} onChange={(e) => setNameAr(e.target.value)} dir="rtl" />}</Field>
          <Field label={`${t.products.cartonName} (EN)`}>{(p) => <Input {...p} value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" />}</Field>
          <Field label={t.products.qtyBase}>
            {(p) => <Input {...p} value={qty} inputMode="numeric" dir="ltr" onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} />}
          </Field>
          <Field
            label={`${t.products.cartonPrice} (${money.base?.symbol ?? ""})`}
            hint={parsedPrice != null ? <PerPiece price={parsedPrice} qtyBase={qtyBase} /> : t.products.cartonPriceHint}
          >
            {(p) => <Input {...p} value={price} disabled={!can("items.price")} inputMode="decimal" dir="ltr" placeholder={t.products.noPrice} onChange={(e) => setPrice(e.target.value)} />}
          </Field>
          <Field
            label={`${t.products.wholesalePrice} (${money.base?.symbol ?? ""})`}
            hint={parsedWholesale != null ? <PerPiece price={parsedWholesale} qtyBase={qtyBase} /> : t.products.cartonPriceHint}
            className="col-span-2 sm:col-span-1 sm:col-start-2"
          >
            {(p) => <Input {...p} value={wholesale} disabled={!can("items.price")} inputMode="decimal" dir="ltr" placeholder={t.products.noPrice} onChange={(e) => setWholesale(e.target.value)} />}
          </Field>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">{f(t.products.forItems, { n: items.length })}</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {items.map((i) => {
              const extra = [locale === "ar" ? i.sizeAr : i.sizeEn, locale === "ar" ? i.variantAr : i.variantEn].filter(Boolean).join(" · ");
              const same = i.packs.find((p) => p.qtyBase === qtyBase && p.active);
              return (
                <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-ink">
                    {pick(i)}
                    {extra && <span className="text-ink-3"> · {extra}</span>}
                  </span>
                  {same && (
                    <span className="shrink-0 text-xs text-ink-3">
                      {money.format(same.price)}
                      {same.wholesalePrice != null && ` · ${t.products.wholesaleShort} ${money.format(same.wholesalePrice)}`}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Sheet>
  );
}
