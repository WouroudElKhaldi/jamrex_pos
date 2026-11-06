import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CashPlaceDto, ShiftDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { CountPanel, emptyCounts, toCountInputs, type CountState } from "./CountPanel";

const refreshCash = (qc: ReturnType<typeof useQueryClient>) =>
  Promise.all([qc.invalidateQueries({ queryKey: ["shift"] }), qc.invalidateQueries({ queryKey: ["cash-places"] }), qc.invalidateQueries({ queryKey: ["expenses"] }), qc.invalidateQueries({ queryKey: ["shifts"] })]);

/** Shared "amount in a currency" input for expense, income and hand-over. */
export function useAmountForm() {
  const money = useMoney();
  const active = money.currencies.filter((c) => c.active);
  const [currency, setCurrency] = useState(active.find((c) => !c.isBase)?.code ?? money.base?.code ?? "");
  const [amount, setAmount] = useState("");
  const parsed = money.parse(amount, currency);
  const fields = (labels: { amount: string; currency: string }) => (
    <div className="grid grid-cols-[1fr_9rem] gap-3">
      <Field label={labels.amount}>{(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" autoFocus className="text-lg font-semibold" />}</Field>
      <Field label={labels.currency}>
        {(p) => (
          <Select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {active.map((c) => (
              <option key={c.code} value={c.code}>
                {c.symbol} {c.code}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
  return { currency, amount: parsed, fields };
}

// ───────────── other income ─────────────

export function IncomeSheet({ onClose }: { onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const form = useAmountForm();
  const save = useMutation({
    mutationFn: () => api.post("/cash/other-income", { currency: form.currency, amount: form.amount, note }),
    onSuccess: async () => {
      await refreshCash(qc);
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title={t.cash.incomeTitle} footer={<><Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button><Button onClick={() => save.mutate()} loading={save.isPending} disabled={!form.amount || !note.trim()}>{t.app.save}</Button></>}>
      <div className="flex flex-col gap-4">
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
        {form.fields({ amount: t.cash.amount, currency: t.cash.currency })}
        <Field label={t.cash.incomeNote}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}

// ───────────── hand over takings ─────────────

export function HandOverSheet({ shift, places, onClose }: { shift: ShiftDto; places: CashPlaceDto[]; onClose(): void }) {
  const { t, pick } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const targets = places.filter((p) => p.kind === "SAFE" && p.active);
  const [toId, setToId] = useState(targets[0]?.id ?? "");
  const form = useAmountForm();
  const save = useMutation({
    mutationFn: () => api.post("/cash/transfers", { fromPlaceId: shift.cashPlaceId, toPlaceId: toId, currency: form.currency, amount: form.amount, note: "" }),
    onSuccess: async () => {
      await refreshCash(qc);
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title={t.cash.handOverTitle} footer={<><Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button><Button onClick={() => save.mutate()} loading={save.isPending} disabled={!form.amount || !toId}>{t.app.save}</Button></>}>
      <div className="flex flex-col gap-4">
        {save.isError && <Alert>{err.message(save.error)}{err.field(save.error, "amount") ? ` · ${err.field(save.error, "amount")}` : ""}</Alert>}
        {form.fields({ amount: t.cash.amount, currency: t.cash.currency })}
        <Field label={t.cash.to}>
          {(p) => (
            <Select {...p} value={toId} onChange={(e) => setToId(e.target.value)}>
              {targets.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pick(pl)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </Sheet>
  );
}

// ───────────── open / close the drawer ─────────────

/** Counting screen used to open (count the float) and to close (blind count). */
export function CountSheet({ mode, shift, drawers, onClose }: { mode: "open" | "close"; shift?: ShiftDto; drawers: CashPlaceDto[]; onClose(): void }) {
  const { t, pick } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const money = useMoney();
  const active = money.currencies.filter((c) => c.active);
  const [state, setState] = useState<CountState>(() => emptyCounts(active));
  const [drawerId, setDrawerId] = useState(drawers[0]?.id ?? "");
  const [result, setResult] = useState<ShiftDto | null>(null);
  const counts = toCountInputs(active, state, money.parse);

  const submit = useMutation({
    mutationFn: () =>
      mode === "open" ? api.post<ShiftDto>("/cash/shifts", { cashPlaceId: drawerId, counts }) : api.post<ShiftDto>(`/cash/shifts/${shift!.id}/close`, { counts }),
    onSuccess: async (s) => {
      await refreshCash(qc);
      if (mode === "close") setResult(s);
      else onClose();
    },
  });

  if (result) return <CloseResult shift={result} onClose={onClose} />;

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={mode === "open" ? t.cash.openShift : t.cash.closeTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          <Button onClick={() => submit.mutate()} loading={submit.isPending} disabled={!counts || (mode === "open" && !drawerId)}>
            {mode === "open" ? t.cash.openShift : t.cash.closeSubmit}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {submit.isError && <Alert>{err.message(submit.error)}{err.field(submit.error, "cashPlaceId") ? ` · ${err.field(submit.error, "cashPlaceId")}` : ""}</Alert>}
        <p className="text-sm text-ink-2">{mode === "open" ? t.cash.noShiftHint : t.cash.closeHint}</p>
        {mode === "open" && drawers.length > 1 && (
          <Field label={t.cash.drawer}>
            {(p) => (
              <Select {...p} value={drawerId} onChange={(e) => setDrawerId(e.target.value)}>
                {drawers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {pick(d)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {active.map((c) => (
          <CountPanel key={c.code} currency={c} state={state[c.code]!} onChange={(s) => setState((st) => ({ ...st, [c.code]: s }))} />
        ))}
      </div>
    </Sheet>
  );
}

function CloseResult({ shift, onClose }: { shift: ShiftDto; onClose(): void }) {
  const { t } = useI18n();
  const money = useMoney();
  return (
    <Sheet open onClose={onClose} title={t.cash.result} footer={<Button onClick={onClose}>{t.app.yes}</Button>}>
      <div className="flex flex-col gap-3">
        {shift.closing?.map((c) => (
          <div key={c.currency} className={cn("rounded-2xl p-4", c.variance === 0 ? "bg-ok-soft" : c.variance < 0 ? "bg-danger-soft" : "bg-warn-soft")}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink">{c.currency}</span>
              <span className={cn("text-lg font-bold", c.variance === 0 ? "text-ok" : c.variance < 0 ? "text-danger" : "text-warn")}>
                {c.variance === 0 ? t.cash.exact : `${c.variance < 0 ? t.cash.short : t.cash.over} ${money.format(Math.abs(c.variance), c.currency)}`}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <span className="text-ink-2">
                {t.cash.counted}: <strong className="tabular-nums text-ink">{money.format(c.counted, c.currency)}</strong>
              </span>
              <span className="text-ink-2">
                {t.cash.expected}: <strong className="tabular-nums text-ink">{money.format(c.expected, c.currency)}</strong>
              </span>
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
