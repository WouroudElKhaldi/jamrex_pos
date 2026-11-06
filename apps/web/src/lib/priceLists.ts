import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PriceListDto, PriceRulesDto } from "@pos/shared";
import { setPriceRules } from "@/features/sell/cart";
import { useI18n } from "@/i18n/i18n";
import { api } from "./api";

export const priceListsQuery = { queryKey: ["price-lists"], queryFn: () => api.get<PriceListDto[]>("/price-lists"), staleTime: 60_000 } as const;

/** Every price list, and a list's name by id ("retail" when unknown). */
export function usePriceLists() {
  const { pick } = useI18n();
  const q = useQuery(priceListsQuery);
  const all = q.data ?? [];
  const nameOf = useCallback((id: string) => {
    const l = all.find((x) => x.id === id);
    return l ? pick(l) : id;
  }, [all, pick]);
  return { all, active: all.filter((l) => l.active), nameOf, isPending: q.isPending };
}

let loaded: PriceRulesDto[] | undefined;
/** The till: loads every list's rule and own prices so the cart prices the way the server will. */
export function usePriceRules() {
  const q = useQuery({ queryKey: ["price-lists", "rules"], queryFn: () => api.get<PriceRulesDto[]>("/price-lists/rules"), staleTime: 60_000 });
  if (q.data && q.data !== loaded) {
    loaded = q.data;
    setPriceRules(q.data);
  }
  return q;
}
