import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Lock, Plus, Trash2 } from "lucide-react";
import type { ItemDto, ItemInput, PackInput, PriceHistoryDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { attributesQuery, brandsQuery, unitsQuery } from "./LookupPages";
import { categoriesQuery } from "./ProductsPage";
import { PhotoPicker } from "./PhotoPicker";
import { PerPiece } from "./CartonsSheet";

/** A pack as edited on screen: prices and barcodes stay text until saved. */
interface PackDraft {
  id?: string;
  kind: PackInput["kind"];
  nameAr: string;
  nameEn: string;
  qtyBase: string;
  active: boolean;
  barcodes: string;
  price: string;
  wholesale: string;
}

const splitCodes = (s: string) => [...new Set(s.split(/[\s,،;]+/).map((x) => x.trim()).filter(Boolean))];

export function ItemEditor({ item, onClose }: { item: ItemDto | null; onClose(): void }) {
  const { t, pick } = useI18n();
  const { can } = useSession();
  const brands = useQuery(brandsQuery);
  const units = useQuery(unitsQuery);
  const attributes = useQuery(attributesQuery);
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const money = useMoney();
  const categories = useQuery(categoriesQuery);
  const canEdit = can("items.edit");
  const canPrice = can("items.price");
  const seeCost = can("items.cost_view");
  const canCost = can("items.cost_edit");

  const [d, setD] = useState(() => ({
    code: item?.code ?? "",
    nameAr: item?.nameAr ?? "",
    nameEn: item?.nameEn ?? "",
    sizeAr: item?.sizeAr ?? "",
    sizeEn: item?.sizeEn ?? "",
    variantAr: item?.variantAr ?? "",
    variantEn: item?.variantEn ?? "",
    categoryId: item?.categoryId ?? null,
    brandId: item?.brandId ?? null,
    unitId: item?.unitId ?? null,
    attributeValueIds: item?.attributeValueIds ?? [],
    imageUrl: item?.imageUrl ?? "",
    active: item?.active ?? true,
    trackStock: item?.trackStock ?? true,
    lowStockLevel: item?.lowStockLevel?.toString() ?? "",
    cost: item?.costMilli != null ? money.formatMilli(item.costMilli).replace(/[^\d.]/g, "") : "",
  }));
  const [packs, setPacks] = useState<PackDraft[]>(() =>
    item
      ? item.packs.map((p) => ({ id: p.id, kind: p.kind, nameAr: p.nameAr, nameEn: p.nameEn, qtyBase: String(p.qtyBase), active: p.active, barcodes: p.barcodes.join(", "), price: money.toInput(p.price), wholesale: money.toInput(p.wholesalePrice) }))
      : [{ kind: "UNIT", nameAr: "حبّة", nameEn: "Single", qtyBase: "1", active: true, barcodes: "", price: "", wholesale: "" }],
  );
  const [showHistory, setShowHistory] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const history = useQuery({ queryKey: ["item-prices", item?.id], queryFn: () => api.get<PriceHistoryDto[]>(`/items/${item!.id}/prices`), enabled: !!item && showHistory });

  const setPack = (i: number, patch: Partial<PackDraft>) => setPacks((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  /** Builds the request; any text that isn't a clean amount stops the save with a message. */
  const build = (): ItemInput | null => {
    const out: PackInput[] = [];
    for (const p of packs) {
      const price = p.price.trim() === "" ? null : money.parse(p.price);
      const wholesalePrice = p.wholesale.trim() === "" ? null : money.parse(p.wholesale);
      const qty = Number(p.qtyBase);
      if ((p.price.trim() !== "" && price === null) || (p.wholesale.trim() !== "" && wholesalePrice === null) || !Number.isInteger(qty) || qty < 1) {
        setLocalError(t.errors.validation_failed);
        return null;
      }
      out.push({ ...(p.id ? { id: p.id } : {}), kind: p.kind, nameAr: p.nameAr, nameEn: p.nameEn, qtyBase: qty, active: p.active, barcodes: splitCodes(p.barcodes), price, wholesalePrice });
    }
    const costMilli = d.cost.trim() === "" ? null : money.parseMilli(d.cost);
    if (d.cost.trim() !== "" && costMilli === null) {
      setLocalError(t.errors.validation_failed);
      return null;
    }
    setLocalError(null);
    return {
      code: d.code.trim(),
      nameAr: d.nameAr,
      nameEn: d.nameEn,
      sizeAr: d.sizeAr,
      sizeEn: d.sizeEn,
      variantAr: d.variantAr,
      variantEn: d.variantEn,
      categoryId: d.categoryId,
      brandId: d.brandId,
      unitId: d.unitId,
      attributeValueIds: d.attributeValueIds,
      imageUrl: d.imageUrl.trim() === "" ? null : d.imageUrl.trim(),
      active: d.active,
      trackStock: d.trackStock,
      lowStockLevel: d.lowStockLevel.trim() === "" ? null : Number(d.lowStockLevel),
      costMilli: canCost ? costMilli : null,
      packs: out,
    };
  };

  const save = useMutation({
    mutationFn: (body: ItemInput) => (item ? api.put<ItemDto>(`/items/${item.id}`, body) : api.post<ItemDto>("/items", body)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["items"] });
      await qc.invalidateQueries({ queryKey: ["categories"] });
      await qc.invalidateQueries({ queryKey: ["item-prices"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });

  const text = (k: "nameAr" | "nameEn" | "sizeAr" | "sizeEn" | "variantAr" | "variantEn", label: string, dir: "rtl" | "ltr") => (
    <Field label={label} error={err.field(save.error, k)}>
      {(p) => <Input {...p} value={d[k]} disabled={!canEdit} onChange={(e) => setD({ ...d, [k]: e.target.value })} dir={dir} />}
    </Field>
  );

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={item ? t.products.edit : t.products.add}
      footer={
        canEdit && (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t.app.cancel}
            </Button>
            <Button
              loading={save.isPending}
              disabled={!d.nameAr.trim() || !d.nameEn.trim()}
              onClick={() => {
                const body = build();
                if (body) save.mutate(body);
              }}
            >
              {t.app.save}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-6">
        {(save.isError || localError) && <Alert>{localError ?? err.message(save.error)}</Alert>}
        {save.isError && err.field(save.error, "packs") && <Alert>{err.field(save.error, "packs")}</Alert>}
        {item?.namesLocked && (
          <Badge tone="brand" className="self-start">
            <Lock className="size-3" />
            {t.products.namesLocked}
          </Badge>
        )}

        <section className="grid gap-4 sm:grid-cols-2">
          {text("nameAr", t.products.nameAr, "rtl")}
          {text("nameEn", t.products.nameEn, "ltr")}
          {text("sizeAr", t.products.sizeAr, "rtl")}
          {text("sizeEn", t.products.sizeEn, "ltr")}
          {text("variantAr", t.products.variantAr, "rtl")}
          {text("variantEn", t.products.variantEn, "ltr")}
          <Field label={t.products.category} error={err.field(save.error, "categoryId")}>
            {(p) => (
              <Select {...p} value={d.categoryId ?? ""} disabled={!canEdit} onChange={(e) => setD({ ...d, categoryId: e.target.value || null })}>
                <option value="">{t.products.noCategory}</option>
                {categories.data?.map((c) => {
                  const parent = categories.data.find((x) => x.id === c.parentId);
                  return (
                    <option key={c.id} value={c.id}>
                      {parent ? `${pick(parent)} › ${pick(c)}` : pick(c)}
                    </option>
                  );
                })}
              </Select>
            )}
          </Field>
          <Field label={t.catalogue.brand} error={err.field(save.error, "brandId")}>
            {(p) => (
              <Select {...p} value={d.brandId ?? ""} disabled={!canEdit} onChange={(e) => setD({ ...d, brandId: e.target.value || null })}>
                <option value="">{t.app.none}</option>
                {brands.data?.filter((b) => b.active || b.id === d.brandId).map((b) => <option key={b.id} value={b.id}>{pick(b)}</option>)}
              </Select>
            )}
          </Field>
          <Field label={t.catalogue.unit} error={err.field(save.error, "unitId")}>
            {(p) => (
              <Select {...p} value={d.unitId ?? ""} disabled={!canEdit} onChange={(e) => setD({ ...d, unitId: e.target.value || null })}>
                <option value="">{t.app.none}</option>
                {units.data?.filter((u) => u.active || u.id === d.unitId).map((u) => <option key={u.id} value={u.id}>{pick(u)}</option>)}
              </Select>
            )}
          </Field>
          {attributes.data?.filter((a) => a.active).map((a) => {
            const ids = new Set(a.values.map((v) => v.id));
            return (
              <Field key={a.id} label={pick(a)}>
                {(p) => (
                  <Select {...p} value={d.attributeValueIds.find((v) => ids.has(v)) ?? ""} disabled={!canEdit} onChange={(e) => setD({ ...d, attributeValueIds: [...d.attributeValueIds.filter((v) => !ids.has(v)), ...(e.target.value ? [e.target.value] : [])] })}>
                    <option value="">{t.app.none}</option>
                    {a.values.map((v) => <option key={v.id} value={v.id}>{pick(v)}</option>)}
                  </Select>
                )}
              </Field>
            );
          })}
          <Field label={t.products.code} hint={t.products.codeHint} error={err.field(save.error, "code")}>
            {(p) => <Input {...p} value={d.code} disabled={!canEdit} onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase() })} dir="ltr" />}
          </Field>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-sm font-medium text-ink">{t.products.image}</span>
            <PhotoPicker value={d.imageUrl} disabled={!canEdit} onChange={(url) => setD((cur) => ({ ...cur, imageUrl: url }))} />
            {err.field(save.error, "imageUrl") && <p className="text-xs text-danger">{err.field(save.error, "imageUrl")}</p>}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div>
            <h3 className="font-semibold text-ink">{t.products.packs}</h3>
            <p className="text-xs text-ink-3">{t.products.packsHint}</p>
          </div>
          {packs.map((p, i) => (
            <div key={p.id ?? `new-${i}`} className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[8rem_7rem_1fr_auto]">
              <Field label={t.products.packKinds[p.kind]}>
                {(fp) => (
                  <Input {...fp} value={p.nameAr} disabled={!canEdit} onChange={(e) => setPack(i, { nameAr: e.target.value })} />
                )}
              </Field>
              <Field label={t.products.qtyBase}>
                {(fp) => <Input {...fp} value={p.qtyBase} disabled={!canEdit || p.kind === "UNIT"} inputMode="numeric" dir="ltr" onChange={(e) => setPack(i, { qtyBase: e.target.value.replace(/\D/g, "") })} />}
              </Field>
              <Field label={t.products.barcodes} hint={i === 0 ? t.products.barcodesHint : undefined}>
                {(fp) => <Input {...fp} value={p.barcodes} disabled={!canEdit} dir="ltr" onChange={(e) => setPack(i, { barcodes: e.target.value })} />}
              </Field>
              {p.kind !== "UNIT" && canEdit ? (
                <button type="button" onClick={() => setPacks((ps) => ps.filter((_, j) => j !== i))} className="self-end rounded-lg p-2.5 text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label="remove">
                  <Trash2 className="size-4" />
                </button>
              ) : (
                <span />
              )}
              <div className="grid grid-cols-2 gap-3 sm:col-span-4">
                <Field label={`${p.kind === "UNIT" ? t.products.price : t.products.cartonPrice} (${money.base?.symbol ?? ""})`} hint={p.kind === "UNIT" ? undefined : <PerPiece price={p.price.trim() === "" ? null : money.parse(p.price)} qtyBase={Number(p.qtyBase)} />}>
                  {(fp) => <Input {...fp} value={p.price} disabled={!canEdit || !canPrice} inputMode="decimal" dir="ltr" placeholder={t.products.noPrice} onChange={(e) => setPack(i, { price: e.target.value })} />}
                </Field>
                <Field
                  label={`${t.products.wholesalePrice} (${money.base?.symbol ?? ""})`}
                  hint={p.wholesale.trim() === "" ? t.products.wholesaleHint : p.kind === "UNIT" ? undefined : <PerPiece price={money.parse(p.wholesale)} qtyBase={Number(p.qtyBase)} />}
                >
                  {(fp) => <Input {...fp} value={p.wholesale} disabled={!canEdit || !canPrice} inputMode="decimal" dir="ltr" placeholder={p.price || t.products.noPrice} onChange={(e) => setPack(i, { wholesale: e.target.value })} />}
                </Field>
              </div>
            </div>
          ))}
          {canEdit && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="size-4" />}
              className="self-start"
              onClick={() => setPacks((ps) => [...ps, { kind: "CARTON", nameAr: "كرتونة", nameEn: "Carton", qtyBase: "24", active: true, barcodes: "", price: "", wholesale: "" }])}
            >
              {t.products.addCarton}
            </Button>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          {seeCost && (
            <Field label={`${t.products.cost} (${money.base?.symbol ?? ""})`} hint={t.products.costHint} error={err.field(save.error, "costMilli")}>
              {(p) => <Input {...p} value={d.cost} disabled={!canCost} inputMode="decimal" dir="ltr" onChange={(e) => setD({ ...d, cost: e.target.value })} />}
            </Field>
          )}
          <Field label={`${t.products.lowStock} (${t.products.lowStockUnit})`}>
            {(p) => <Input {...p} value={d.lowStockLevel} disabled={!canEdit} inputMode="numeric" dir="ltr" onChange={(e) => setD({ ...d, lowStockLevel: e.target.value.replace(/\D/g, "") })} />}
          </Field>
          <Switch checked={d.trackStock} disabled={!canEdit} onChange={(trackStock) => setD({ ...d, trackStock })} label={t.products.trackStock} />
          <Switch checked={d.active} disabled={!canEdit} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
        </section>

        {item && (
          <section>
            <button type="button" onClick={() => setShowHistory((s) => !s)} className="flex items-center gap-2 text-sm font-medium text-brand">
              <History className="size-4" />
              {t.products.priceHistory}
            </button>
            {showHistory && history.data && (
              <ul className="mt-3 divide-y divide-line rounded-2xl border border-line text-sm">
                {history.data.map((h) => {
                  const pack = item.packs.find((p) => p.id === h.packId);
                  return (
                    <li key={h.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="text-ink-2">{pack ? pick(pack) : "—"}</span>
                      <span className="font-semibold tabular-nums text-ink">{money.format(h.amount)}</span>
                      <span className="text-xs text-ink-3">
                        {h.actorName} · {new Date(h.at).toLocaleString()}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </Sheet>
  );
}
