import { Package } from "lucide-react";
import type { MyStockDto } from "@pos/shared";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { sizeOf, variantOf, type ProductGroup } from "./VariantPicker";

/** Pieces of this product at the seller's location. Null when nothing in it is stock-tracked. */
export function groupUnits(g: ProductGroup, levels: MyStockDto["levels"] | undefined): number | null {
  if (!levels) return null;
  const items = new Map(g.options.map((o) => [o.item.id, o.item]));
  const tracked = [...items.values()].filter((i) => i.trackStock);
  if (tracked.length === 0) return null;
  return tracked.reduce((n, i) => n + (levels[i.id]?.sealed ?? 0) + (levels[i.id]?.loose ?? 0), 0);
}

/** One product, on the till and on the phone. Every tile is the same shape so the grid scans fast. */
export function ProductTile({ group: g, units, inCart, onPick }: { group: ProductGroup; units: number | null; inCart: number; onPick(): void }) {
  const { t, f, pick, locale, number } = useI18n();
  const money = useMoney();
  const ar = locale === "ar";
  const many = g.options.length > 1;
  const only = g.options[0]!;
  const detail = many
    ? g.sizes.length > 1
      ? f(t.sell.sizesCount, { n: g.sizes.length })
      : g.variants.length > 1
        ? f(t.sell.variantsCount, { n: g.variants.length })
        : f(t.sell.packsCount, { n: g.options.length })
    : [only.pack.qtyBase > 1 ? `${pick(only.pack)} · ${only.pack.qtyBase}` : null, sizeOf(only.item, ar), variantOf(only.item, ar)].filter(Boolean).join(" · ");
  const out = units !== null && units <= 0;

  return (
    <button
      onClick={onPick}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border bg-surface text-start transition hover:shadow-[var(--shadow-card)] active:scale-[0.98]",
        inCart > 0 ? "border-brand ring-1 ring-brand" : "border-line hover:border-brand",
      )}
    >
      <span className="relative grid aspect-square w-full place-items-center bg-white text-slate-300">
        {g.imageUrl ? <img src={g.imageUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-contain p-3" referrerPolicy="no-referrer" /> : <Package className="size-9" />}
      </span>
      {inCart > 0 && <span className="absolute end-2 top-2 grid h-7 min-w-7 place-items-center rounded-full bg-brand px-1.5 text-sm font-bold tabular-nums text-brand-ink">{number(inCart)}</span>}
      <span className="flex flex-1 flex-col border-t border-line px-3 py-2.5">
        <span className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-ink">{ar ? g.first.nameAr : g.first.nameEn}</span>
        <span className={cn("mt-0.5 h-4 truncate text-xs leading-4", many ? "font-medium text-ink-2" : "text-ink-3")}>{detail}</span>
        <span className="mt-2 flex items-baseline justify-between gap-2">
          <span className="truncate text-[15px] font-bold tabular-nums text-ink">{g.minPrice === g.maxPrice ? money.format(g.minPrice) : f(t.sell.fromPrice, { price: money.format(g.minPrice) })}</span>
          {units !== null && <span className={cn("shrink-0 text-xs font-medium tabular-nums", out ? "text-danger" : "text-ink-3")}>{out ? t.sell.outOfStock : number(units)}</span>}
        </span>
      </span>
    </button>
  );
}
