import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ReceiptText } from "lucide-react";
import type { Page, SaleDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Badge, Card, EmptyState, Spinner } from "@/ui/layout";
import { SaleSheet } from "../sales/SalesPage";

/** The last sales this person may see, newest first. Tapping one opens it: receipt, and a return if allowed. */
export function HistoryPage() {
  const { t, f, dateTime } = useI18n();
  const money = useMoney();
  const sales = useQuery({ queryKey: ["sales", "mine"], queryFn: () => api.get<Page<SaleDto>>("/sales?limit=50") });
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink">{t.mobile.history}</h1>
      {sales.isPending ? (
        <Spinner />
      ) : !sales.data?.items.length ? (
        <EmptyState icon={<ReceiptText className="size-6" />} title={t.mobile.noSales} />
      ) : (
        <Card className="divide-y divide-line">
          {sales.data.items.map((s) => (
            <button key={s.id} onClick={() => setOpen(s.id)} className="flex w-full items-center gap-3 px-4 py-3 text-start transition hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{s.customerName || f(t.customers.saleNo, { n: s.number })}</p>
                <p className="text-xs text-ink-3"><bdi>#{s.number}</bdi> · {dateTime(s.at)}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-semibold tabular-nums text-ink">{money.format(s.total)}</span>
                {s.voided ? <Badge tone="danger">{t.sell.voided}</Badge> : s.creditAmount > 0 ? <Badge tone="warn">{t.mobile.onCredit}</Badge> : null}
              </div>
            </button>
          ))}
        </Card>
      )}
      {open && <SaleSheet saleId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
