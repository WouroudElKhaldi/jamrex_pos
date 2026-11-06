import { useEffect, useMemo, useState } from "react";
import { Check, Package, X } from "lucide-react";
import type { ItemDto, PackDto } from "@pos/shared";
import { cn } from "@/lib/cn";
import { ghostOnRemove } from "@/lib/motion";
import { useMoney } from "@/lib/money";
import { PerPiece } from "@/features/products/CartonsSheet";
import type { PriceListKey } from "@pos/shared";
import { priceOf } from "./cart";
import { useI18n } from "@/i18n/i18n";

export interface SellOption {
  item: ItemDto;
  pack: PackDto;
}

/** One product on the till: every size, scent/colour and pack of the same name in the same category. */
export interface ProductGroup {
  key: string;
  first: ItemDto;
  imageUrl: string | null;
  options: SellOption[];
  sizes: string[];
  variants: string[];
  minPrice: number;
  maxPrice: number;
}

const sizeOf = (i: ItemDto, ar: boolean) => (ar ? i.sizeAr || i.sizeEn : i.sizeEn || i.sizeAr);
const variantOf = (i: ItemDto, ar: boolean) => (ar ? i.variantAr || i.variantEn : i.variantEn || i.variantAr);

/** Groups sellable packs by product (same names + category), keeping the order the items came in. */
export function groupProducts(items: ItemDto[], ar: boolean, list: PriceListKey = "retail"): ProductGroup[] {
  const groups = new Map<string, ProductGroup>();
  for (const item of items) {
    if (!item.active) continue;
    const packs = item.packs.filter((p) => p.active && p.price !== null);
    if (packs.length === 0) continue;
    const key = `${item.nameAr}|${item.nameEn}|${item.categoryId ?? ""}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, first: item, imageUrl: null, options: [], sizes: [], variants: [], minPrice: Infinity, maxPrice: 0 };
      groups.set(key, g);
    }
    g.imageUrl ??= item.imageUrl;
    const size = sizeOf(item, ar);
    const variant = variantOf(item, ar);
    if (size && !g.sizes.includes(size)) g.sizes.push(size);
    if (variant && !g.variants.includes(variant)) g.variants.push(variant);
    for (const pack of packs) {
      g.options.push({ item, pack });
      g.minPrice = Math.min(g.minPrice, priceOf(pack, list)!);
      g.maxPrice = Math.max(g.maxPrice, priceOf(pack, list)!);
    }
  }
  return [...groups.values()];
}

/**
 * The pop-up for a product with several sizes, scents/colours or packs: pick the size, then the
 * scent or colour, then the pack (single or carton) with its price. Choices that don't exist for
 * the picked size are hidden, so the cashier can only reach something that is really sold.
 */
export function VariantPicker({ group, categoryName, priceList, onPick, onClose }: { group: ProductGroup; categoryName: string; priceList: PriceListKey; onPick(o: SellOption): void; onClose(): void }) {
  const { t, f, pick, locale } = useI18n();
  const money = useMoney();
  const ar = locale === "ar";
  const [size, setSize] = useState<string | null>(group.sizes.length === 1 ? group.sizes[0]! : null);
  const [variant, setVariant] = useState<string | null>(group.variants.length === 1 ? group.variants[0]! : null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const forSize = group.options.filter((o) => !size || sizeOf(o.item, ar) === size);
  const variantsHere = group.variants.filter((v) => forSize.some((o) => variantOf(o.item, ar) === v));
  const needSize = group.sizes.length > 1 && !size;
  const needVariant = variantsHere.length > 1 && !(variant && variantsHere.includes(variant));
  const matching = useMemo(
    () => (needSize || needVariant ? [] : forSize.filter((o) => !variantsHere.length || variantOf(o.item, ar) === (variantsHere.length === 1 ? variantsHere[0] : variant))),
    [needSize, needVariant, forSize, variantsHere, variant, ar],
  );
  const name = ar ? group.first.nameAr : group.first.nameEn;
  const imageUrl = (matching[0]?.item.imageUrl ?? forSize.find((o) => o.item.imageUrl && (!variant || variantOf(o.item, ar) === variant))?.item.imageUrl) || group.imageUrl;

  const chip = (active: boolean) => cn("flex items-center gap-1.5 rounded-xl border-2 px-4 py-2.5 text-sm font-semibold transition", active ? "border-brand bg-brand-soft text-ink" : "border-line bg-surface text-ink-2 hover:border-brand/60 hover:text-ink");

  return (
    <div ref={ghostOnRemove} className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={name}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] fade-in" data-exit="fade" onClick={onClose} />
      <div data-exit="pop" className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-surface shadow-[var(--shadow-pop)] pop-in">
        <div className="flex gap-4 border-b border-line p-5">
          <span className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white text-ink-3">
            {imageUrl ? <img src={imageUrl} alt="" className="size-full object-contain p-1.5" referrerPolicy="no-referrer" /> : <Package className="size-8" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-brand">{categoryName}</p>
            <h2 className="mt-0.5 text-xl font-bold leading-snug text-ink">{name}</h2>
            <p className="mt-1 text-sm text-ink-3">
              {[group.sizes.length > 1 && f(t.sell.sizesCount, { n: group.sizes.length }), group.variants.length > 1 && f(t.sell.variantsCount, { n: group.variants.length })].filter(Boolean).join(" · ")}
            </p>
          </div>
          <button onClick={onClose} className="self-start rounded-lg p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="close">
            <X className="size-5" />
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto p-5">
          {group.sizes.length > 1 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-ink-2">{t.sell.chooseSize}</h3>
              <div className="flex flex-wrap gap-2">
                {group.sizes.map((s) => (
                  <button key={s} className={chip(size === s)} onClick={() => setSize(s)}>
                    {size === s && <Check className="size-4 text-brand" />}
                    {s}
                  </button>
                ))}
              </div>
            </section>
          )}

          {variantsHere.length > 1 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-ink-2">{t.sell.chooseVariant}</h3>
              <div className="flex flex-wrap gap-2">
                {variantsHere.map((v) => (
                  <button key={v} className={chip(variant === v)} onClick={() => setVariant(v)}>
                    {variant === v && <Check className="size-4 text-brand" />}
                    {v}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold text-ink-2">{t.sell.choosePack}</h3>
            {matching.length === 0 ? (
              <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-ink-3">{needSize ? t.sell.chooseSize : t.sell.chooseVariant}</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {matching.map((o) => (
                  <button
                    key={o.pack.id}
                    onClick={() => onPick(o)}
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-3 text-start transition hover:border-brand hover:bg-brand-soft"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{o.pack.qtyBase > 1 ? `${pick(o.pack)} · ${o.pack.qtyBase}` : pick(o.pack)}</span>
                      <span className="block truncate text-xs text-ink-3">{[sizeOf(o.item, ar), variantOf(o.item, ar)].filter(Boolean).join(" · ") || o.item.code}</span>
                    </span>
                    <span className="shrink-0 text-end">
                      <span className="block text-lg font-bold tabular-nums text-brand">{money.format(priceOf(o.pack, priceList))}</span>
                      {o.pack.qtyBase > 1 && (
                        <span className="block text-[11px] text-ink-3">
                          <PerPiece price={priceOf(o.pack, priceList)} qtyBase={o.pack.qtyBase} />
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export { sizeOf, variantOf };
