import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Banknote, Building2, Landmark, Lock, Smartphone, UserRound } from "lucide-react";
import type { CashPlaceDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Input } from "@/ui/controls";

export const PLACE_ICON = { DRAWER: Banknote, SAFE: Lock, HEAD_OFFICE: Building2, BANK: Landmark, WALLET: Smartphone, OWNER: UserRound } as const;

/** Drawers, safe, head office, bank, wallets, owner; balances come only with the books rights. */
export function usePlaces() {
  const { me } = useSession();
  return useQuery({ queryKey: ["cash-places", me.branchId], queryFn: () => api.get<CashPlaceDto[]>("/cash/places") });
}

export function usePlaceName(places: CashPlaceDto[] | undefined) {
  const { pick } = useI18n();
  return (id: string) => {
    const p = places?.find((x) => x.id === id);
    return p ? pick(p) : "—";
  };
}

type PeriodKey = "today" | "week" | "month" | "lastMonth" | "custom";
const day = (d: Date) => new Intl.DateTimeFormat("en-CA").format(d);
function range(k: Exclude<PeriodKey, "custom">) {
  const now = new Date();
  if (k === "today") return { from: day(now), to: day(now) };
  if (k === "week") return { from: day(new Date(now.getTime() - 6 * 86_400_000)), to: day(now) };
  if (k === "month") return { from: day(new Date(now.getFullYear(), now.getMonth(), 1)), to: day(now) };
  return { from: day(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: day(new Date(now.getFullYear(), now.getMonth(), 0)) };
}

/** Period chips (today, 7 days, this month, last month, custom) with their date range. */
export function usePeriod(initial: Exclude<PeriodKey, "custom"> = "month") {
  const { t } = useI18n();
  const [key, setKey] = useState<PeriodKey>(initial);
  const [custom, setCustom] = useState(range(initial));
  const period = key === "custom" ? custom : range(key);
  const bar = (
    <div className="flex flex-wrap items-center gap-2">
      {(["today", "week", "month", "lastMonth", "custom"] as const).map((k) => (
        <button
          key={k}
          onClick={() => {
            if (k === "custom") setCustom(period);
            setKey(k);
          }}
          className={cn("rounded-full border px-3 py-1.5 text-sm transition", key === k ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink")}
        >
          {t.payments.period[k]}
        </button>
      ))}
      {key === "custom" && (
        <span className="flex items-center gap-2">
          <Input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="h-9 w-40" dir="ltr" aria-label={t.payments.fromDate} />
          <ArrowRight className="size-4 text-ink-3 rtl:-scale-x-100" aria-hidden />
          <Input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="h-9 w-40" dir="ltr" aria-label={t.payments.toDate} />
        </span>
      )}
    </div>
  );
  return { ...period, bar };
}
