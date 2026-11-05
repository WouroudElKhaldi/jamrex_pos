import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ADJUST_REASONS, type LocationDto, type StockLevelDto, type StockMoveDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Badge, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { itemLabel, useQtyText } from "./shared";

type Action = "adjust" | "transfer" | "open" | null;

/** One item: where it is, the three things you can do to it, and every movement it ever had. */
export function ItemStockSheet({ level, locations, onClose }: { level: StockLevelDto; locations: LocationDto[]; onClose(): void }) {
  const { t, locale, pick, number, dateTime } = useI18n();
  const { can } = useSession();
  const qtyText = useQtyText();
  const [action, setAction] = useState<Action>(null);
  const moves = useQuery({ queryKey: ["stock-moves", level.item.id], queryFn: () => api.get<StockMoveDto[]>(`/stock/items/${level.item.id}/moves`) });
  const locName = (id: string) => {
    const l = locations.find((x) => x.id === id);
    return l ? pick(l) : "—";
  };

  return (
    <Sheet open onClose={onClose} title={itemLabel(level.item, locale)} wide>
      <div className="flex flex-col gap-6">
        <div className="grid gap-3 sm:grid-cols-2">
          {level.locations.map((l) => (
            <div key={l.locationId} className="rounded-2xl border border-line p-4">
              <p className="text-sm text-ink-3">{locName(l.locationId)}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{qtyText(l.sealed, l.loose, level.item.perCarton)}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {can("stock.adjust") && (
            <Button variant={action === "adjust" ? "primary" : "secondary"} size="sm" onClick={() => setAction(action === "adjust" ? null : "adjust")}>
              {t.inventory.adjust}
            </Button>
          )}
          {can("stock.transfer") && (
            <Button variant={action === "transfer" ? "primary" : "secondary"} size="sm" onClick={() => setAction(action === "transfer" ? null : "transfer")}>
              {t.inventory.transfer}
            </Button>
          )}
          {can("stock.transfer") && level.item.cartonPackId && (
            <Button variant={action === "open" ? "primary" : "secondary"} size="sm" onClick={() => setAction(action === "open" ? null : "open")}>
              {t.inventory.openCarton}
            </Button>
          )}
        </div>

        {action && <MoveForm action={action} level={level} locations={locations} onDone={() => setAction(null)} />}

        <section>
          <h3 className="mb-2 font-semibold text-ink">{t.inventory.history}</h3>
          <ul className="divide-y divide-line rounded-2xl border border-line text-sm">
            {moves.data?.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <Badge tone={m.qtyBase > 0 ? "ok" : "danger"}>{t.inventory.kinds[m.kind as keyof typeof t.inventory.kinds] ?? m.kind}</Badge>
                <span className={cn("w-16 font-semibold tabular-nums", m.qtyBase > 0 ? "text-ok" : "text-danger")} dir="ltr">
                  {m.qtyBase > 0 ? "+" : ""}
                  {number(m.qtyBase)}
                </span>
                <span className="text-ink-2">
                  {locName(m.locationId)} · {m.form === "SEALED" ? t.inventory.sealed : t.inventory.looseForm}
                </span>
                {m.reason && <span className="text-ink-2">· {t.inventory.reasons[m.reason as keyof typeof t.inventory.reasons] ?? m.reason}</span>}
                {m.note && <span className="text-ink-3">· {m.note}</span>}
                <span className="ms-auto text-xs text-ink-3">
                  {m.actorName} · {dateTime(m.at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}

function MoveForm({ action, level, locations, onDone }: { action: Exclude<Action, null>; level: StockLevelDto; locations: LocationDto[]; onDone(): void }) {
  const { t, pick } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const floor = locations.find((l) => l.isSalesDefault) ?? locations[0];
  const [locationId, setLocationId] = useState(action === "transfer" ? (locations.find((l) => !l.isSalesDefault)?.id ?? floor?.id ?? "") : (floor?.id ?? ""));
  const [toId, setToId] = useState(floor?.id ?? "");
  const [form, setForm] = useState<"LOOSE" | "SEALED">(action === "open" ? "SEALED" : "LOOSE");
  const [qty, setQty] = useState("");
  const [sign, setSign] = useState<1 | -1>(-1);
  const [reason, setReason] = useState<(typeof ADJUST_REASONS)[number]>("damaged");
  const [note, setNote] = useState("");
  const n = Number(qty);
  const valid = Number.isInteger(n) && n > 0;
  // sealed quantities are typed in cartons, stored in units
  const units = form === "SEALED" && level.item.perCarton ? n * level.item.perCarton : n;

  const run = useMutation({
    mutationFn: () => {
      if (action === "adjust") return api.post("/stock/adjust", { locationId, itemId: level.item.id, form, qtyBase: sign * units, reason, note });
      if (action === "transfer") return api.post("/stock/transfer", { fromLocationId: locationId, toLocationId: toId, itemId: level.item.id, form, qtyBase: units, note });
      return api.post("/stock/open-carton", { locationId, packId: level.item.cartonPackId, cartons: n });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["stock"] });
      await qc.invalidateQueries({ queryKey: ["stock-moves", level.item.id] });
      toast("ok", t.app.saved);
      onDone();
    },
  });

  const locationSelect = (value: string, set: (v: string) => void, label: string) => (
    <Field label={label}>
      {(p) => (
        <Select {...p} value={value} onChange={(e) => set(e.target.value)}>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {pick(l)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-brand bg-brand-soft/30 p-4">
      {run.isError && <Alert>{err.message(run.error)}{err.field(run.error, "qtyBase") ? ` · ${err.field(run.error, "qtyBase")}` : ""}</Alert>}
      <div className="grid gap-3 sm:grid-cols-3">
        {locationSelect(locationId, setLocationId, action === "transfer" ? t.inventory.from : t.inventory.location)}
        {action === "transfer" && locationSelect(toId, setToId, t.inventory.to)}
        {action !== "open" && level.item.perCarton && (
          <Field label={t.inventory.form}>
            {(p) => (
              <Select {...p} value={form} onChange={(e) => setForm(e.target.value as "LOOSE" | "SEALED")}>
                <option value="LOOSE">{t.inventory.looseForm}</option>
                <option value="SEALED">{t.inventory.sealed}</option>
              </Select>
            )}
          </Field>
        )}
        {action === "adjust" && (
          <>
            <Field label={t.inventory.direction}>
              {(p) => (
                <Select {...p} value={sign} onChange={(e) => setSign(Number(e.target.value) as 1 | -1)}>
                  <option value={-1}>{t.inventory.remove}</option>
                  <option value={1}>{t.inventory.add}</option>
                </Select>
              )}
            </Field>
            <Field label={t.inventory.reason}>
              {(p) => (
                <Select {...p} value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
                  {ADJUST_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {t.inventory.reasons[r]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </>
        )}
        <Field label={action === "open" || form === "SEALED" ? t.inventory.cartons : t.inventory.qtyUnits}>
          {(p) => <Input {...p} value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" autoFocus />}
        </Field>
        {action !== "open" && (
          <Field label={`${t.rates.note} (${t.app.optional})`} className="sm:col-span-2">
            {(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t.app.cancel}
        </Button>
        <Button onClick={() => run.mutate()} loading={run.isPending} disabled={!valid}>
          {t.app.save}
        </Button>
      </div>
    </div>
  );
}
