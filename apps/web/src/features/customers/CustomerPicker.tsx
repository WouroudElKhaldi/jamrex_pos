import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, UserRound, X } from "lucide-react";
import type { CustomerDto, Page } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Input } from "@/ui/controls";

/** Finds a customer on file by name or phone. Used at the till and on the phone. */
export function CustomerPicker({ value, onChange }: { value: CustomerDto | null; onChange(c: CustomerDto | null): void }) {
  const { t } = useI18n();
  const money = useMoney();
  const [text, setText] = useState("");
  const q = useDeferredValue(text.trim());
  const found = useQuery({
    queryKey: ["customers", "pick", q],
    queryFn: () => api.get<Page<CustomerDto>>(`/customers?limit=8&q=${encodeURIComponent(q)}`),
    enabled: !value && q.length >= 2,
  });

  if (value)
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2">
        <UserRound className="size-5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{value.name}</p>
          <p className="text-xs text-ink-3">
            {t.customers.owes}: {money.format(value.balance)}
          </p>
        </div>
        <button type="button" onClick={() => onChange(null)} className="rounded-lg p-1.5 text-ink-3 hover:bg-surface hover:text-ink" aria-label={t.app.cancel}>
          <X className="size-4" />
        </button>
      </div>
    );

  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.customers.findPlaceholder} className="ps-9" aria-label={t.customers.findPlaceholder} />
      </div>
      {q.length >= 2 && found.data && (
        <div className="overflow-hidden rounded-xl border border-line">
          {found.data.items.length === 0 ? (
            <p className="px-3 py-2 text-sm text-ink-3">{t.customers.noneFound}</p>
          ) : (
            found.data.items
              .filter((c) => c.active)
              .map((c) => (
                <button key={c.id} type="button" onClick={() => { onChange(c); setText(""); }} className="flex w-full items-center justify-between gap-3 border-b border-line px-3 py-2 text-start last:border-b-0 hover:bg-surface-2">
                  <span className="min-w-0 truncate text-sm font-medium text-ink">{c.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-3">{money.format(c.balance)}</span>
                </button>
              ))
          )}
        </div>
      )}
    </div>
  );
}
