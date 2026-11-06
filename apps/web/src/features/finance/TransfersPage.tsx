import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowRight } from "lucide-react";
import type { CashPlaceDto, CashTransferDto, ShiftDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { useAmountForm } from "../cash/CashSheets";
import { usePeriod, usePlaceName, usePlaces } from "./shared";
import { useMajor, stamp } from "@/ui/export";

/** Money moved between places: takings to the safe, safe to head office, safe to bank… */
export function MoneyTransfersPage() {
  const { t, dateTime } = useI18n();
  const { me } = useSession();
  const money = useMoney();
  const period = usePeriod("month");
  const [adding, setAdding] = useState(false);
  const places = usePlaces();
  const placeName = usePlaceName(places.data);
  const shift = useQuery({ queryKey: ["shift", me.id], queryFn: () => api.get<ShiftDto | null>("/cash/shift") });
  const transfers = useQuery({ queryKey: ["cash-transfers", period.from, period.to], queryFn: () => api.get<CashTransferDto[]>(`/cash/transfers?from=${period.from}&to=${period.to}`) });
  const rows = transfers.data ?? [];

  const exMajor = useMajor();
  const exportRows = () => [
    [t.exporting.date, t.finance.from, t.finance.to, t.exporting.amount, t.exporting.currency, t.exporting.by, t.exporting.note],
    ...rows.map((r) => [stamp(r.at), placeName(r.fromPlaceId), placeName(r.toPlaceId), exMajor(r.amount, r.currency), r.currency, r.actorName, r.note]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.finance.trTitle} subtitle={t.finance.trSubtitle} actions={<Button icon={<ArrowLeftRight className="size-4" />} onClick={() => setAdding(true)}>{t.finance.newTransfer}</Button>} />
      <div className="mb-4">{period.bar}</div>
      {transfers.isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState icon={<ArrowLeftRight className="size-6" />} title={t.finance.noTransfers} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.date}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.route}</th>
                <th className="px-4 py-3 text-start font-medium">{t.stockPages.by}</th>
                <th className="px-4 py-3 text-end font-medium">{t.cash.amount}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.groupId}>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-2">{dateTime(r.at)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 text-ink-2">
                      {placeName(r.fromPlaceId)}
                      <ArrowRight className="size-3.5 text-ink-3 rtl:-scale-x-100" aria-hidden />
                      <span className="text-ink">{placeName(r.toPlaceId)}</span>
                    </span>
                    {r.note && <p className="text-xs text-ink-3">{r.note}</p>}
                  </td>
                  <td className="px-4 py-3 text-ink-2">{r.actorName}</td>
                  <td className="px-4 py-3 text-end font-semibold tabular-nums text-ink">{money.format(r.amount, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {adding && places.data && <TransferSheet shift={shift.data ?? null} places={places.data} onClose={() => setAdding(false)} />}
    </>
  );
}

/** Sources and destinations offered match what the server allows; it re-checks anyway. */
function TransferSheet({ shift, places, onClose }: { shift: ShiftDto | null; places: CashPlaceDto[]; onClose(): void }) {
  const { t, pick } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const active = places.filter((p) => p.active);
  const sources = active.filter((p) => {
    if (p.kind === "HEAD_OFFICE") return false;
    if (p.kind === "DRAWER") return can("cash.safe") || (p.id === shift?.cashPlaceId && can("cash.transfer"));
    if (p.kind === "SAFE") return can("cash.safe");
    return can("cash.safe") && can("cash.pay_other");
  });
  const [fromId, setFromId] = useState(sources[0]?.id ?? "");
  const fromDrawer = sources.find((p) => p.id === fromId)?.kind === "DRAWER";
  const targets = active.filter(
    (p) => p.id !== fromId && (p.kind !== "HEAD_OFFICE" || can("cash.head_office")) && (!fromDrawer || can("cash.safe") || p.kind === "SAFE"),
  );
  const [toId, setToId] = useState("");
  const to = targets.find((p) => p.id === toId)?.id ?? targets[0]?.id ?? "";
  const [note, setNote] = useState("");
  const form = useAmountForm();
  const save = useMutation({
    mutationFn: () => api.post("/cash/transfers", { fromPlaceId: fromId, toPlaceId: to, currency: form.currency, amount: form.amount, note }),
    onSuccess: async () => {
      await Promise.all(["cash-transfers", "cash-places", "shift"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast("ok", t.app.saved);
      onClose();
    },
  });
  const place = (label: string, value: string, set: (v: string) => void, list: CashPlaceDto[]) => (
    <Field label={label}>
      {(p) => (
        <Select {...p} value={value} onChange={(e) => set(e.target.value)}>
          {list.map((pl) => (
            <option key={pl.id} value={pl.id}>{pick(pl)}</option>
          ))}
        </Select>
      )}
    </Field>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.finance.newTransfer}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!form.amount || !fromId || !to}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {save.isError && <Alert>{[err.message(save.error), err.field(save.error, "amount"), err.field(save.error, "fromPlaceId"), err.field(save.error, "toPlaceId")].filter(Boolean).join(" · ")}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          {place(t.finance.from, fromId, setFromId, sources)}
          {place(t.finance.to, to, setToId, targets)}
        </div>
        {form.fields({ amount: t.cash.amount, currency: t.cash.currency })}
        <Field label={`${t.cash.note} (${t.app.optional})`}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}
