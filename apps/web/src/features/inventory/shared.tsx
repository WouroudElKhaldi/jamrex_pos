import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Package, ScanLine } from "lucide-react";
import type { ItemDto, LocationDto, Page, StockItemRef } from "@pos/shared";
import { api } from "@/lib/api";
import { useI18n } from "@/i18n/i18n";
import { Input } from "@/ui/controls";

export const locationsQuery = (branchId: string | null) =>
  ({ queryKey: ["locations", branchId], queryFn: () => api.get<LocationDto[]>(`/locations${branchId ? `?branchId=${branchId}` : ""}`), staleTime: 300_000 }) as const;

/** "3 كراتين و11 حبّة": sealed stock is shown as whole cartons, loose as units. */
export function useQtyText() {
  const { t, f, number } = useI18n();
  return (sealed: number, loose: number, perCarton: number | null) => {
    if (perCarton && perCarton > 1 && sealed !== 0)
      return loose === 0 ? f(t.inventory.cartonsOnly, { c: number(sealed / perCarton) }) : f(t.inventory.cartonsLoose, { c: number(sealed / perCarton), l: number(loose) });
    return f(t.inventory.loose, { l: number(sealed + loose) });
  };
}

export function itemLabel(i: Pick<StockItemRef, "nameAr" | "nameEn" | "sizeAr" | "sizeEn" | "variantAr" | "variantEn">, locale: "ar" | "en"): string {
  const parts = locale === "ar" ? [i.nameAr, i.sizeAr, i.variantAr] : [i.nameEn, i.sizeEn, i.variantEn];
  return parts.filter(Boolean).join(" · ");
}

/**
 * Find an item by typing part of its name or scanning its barcode (a USB scanner types the code
 * and presses Enter). Uses the item search, so stock keepers don't need till rights to scan.
 */
export function ItemPicker({ onPick, autoFocus }: { onPick(item: ItemDto): void; autoFocus?: boolean }) {
  const { t, locale } = useI18n();
  const [text, setText] = useState("");
  const q = useDeferredValue(text.trim());
  const results = useQuery({
    queryKey: ["item-picker", q],
    queryFn: () => api.get<Page<ItemDto>>(`/items?limit=8&q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2,
  });
  const pick = (i: ItemDto) => {
    onPick(i);
    setText("");
  };
  return (
    <div className="relative">
      <ScanLine className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
      <Input
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Enter after a scan: take the single exact match
          if (e.key === "Enter" && results.data?.items.length === 1) {
            e.preventDefault();
            pick(results.data.items[0]!);
          }
        }}
        placeholder={t.inventory.search}
        className="ps-10"
        aria-label={t.inventory.pickItem}
      />
      {q.length >= 2 && results.data && results.data.items.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-auto rounded-xl border border-line bg-surface shadow-[var(--shadow-pop)]">
          {results.data.items.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => pick(i)} className="flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-surface-2">
                <Package className="size-4 text-ink-3" />
                <span className="flex-1 text-ink">{itemLabel(i, locale)}</span>
                <span className="text-xs text-ink-3" dir="ltr">
                  {i.code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
