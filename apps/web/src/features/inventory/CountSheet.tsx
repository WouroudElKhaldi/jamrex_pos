import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ItemDto, LocationDto, Page, StockCountDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { ItemPicker, itemLabel } from "./shared";

/**
 * Stocktake of one location: pick (or scan) an item, type what's on the shelf, repeat.
 * A manager approves; the differences become stock corrections with reason "count".
 */
export function CountSheet({ locations, onClose }: { locations: LocationDto[]; onClose(): void }) {
  const { t, pick } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const counts = useQuery({ queryKey: ["stock-counts", "open"], queryFn: () => api.get<Page<StockCountDto>>("/stock/counts?status=OPEN&limit=1") });
  const openCount = counts.data?.items[0];
  const [locationId, setLocationId] = useState(locations.find((l) => l.isSalesDefault)?.id ?? locations[0]?.id ?? "");

  const refresh = () => qc.invalidateQueries({ queryKey: ["stock-counts"] });
  const start = useMutation({ mutationFn: () => api.post<StockCountDto>("/stock/counts", { locationId, note: "" }), onSuccess: refresh });
  const approve = useMutation({
    mutationFn: (id: string) => api.post<StockCountDto>(`/stock/counts/${id}/approve`),
    onSuccess: async () => {
      await refresh();
      await qc.invalidateQueries({ queryKey: ["stock"] });
      toast("ok", t.inventory.countApproved);
    },
  });
  const cancel = useMutation({ mutationFn: (id: string) => api.post<StockCountDto>(`/stock/counts/${id}/cancel`), onSuccess: refresh });
  const failure = start.error ?? approve.error ?? cancel.error;

  return (
    <Sheet open wide onClose={onClose} title={t.inventory.countsTitle}>
      <div className="flex flex-col gap-5">
        {failure && <Alert>{err.message(failure)}</Alert>}
        <p className="text-sm text-ink-2">{t.inventory.countHint}</p>
        {!openCount ? (
          <div className="flex items-end gap-3">
            <Field label={t.inventory.location} className="flex-1">
              {(p) => (
                <Select {...p} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {pick(l)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button onClick={() => start.mutate()} loading={start.isPending}>
              {t.inventory.startCount}
            </Button>
          </div>
        ) : (
          <OpenCount
            count={openCount}
            location={locations.find((l) => l.id === openCount.locationId)}
            canApprove={can("stock.count_approve")}
            onApprove={() => approve.mutate(openCount.id)}
            onCancel={() => cancel.mutate(openCount.id)}
            busy={approve.isPending || cancel.isPending}
          />
        )}
      </div>
    </Sheet>
  );
}

function OpenCount({ count, location, canApprove, onApprove, onCancel, busy }: { count: StockCountDto; location?: LocationDto; canApprove: boolean; onApprove(): void; onCancel(): void; busy: boolean }) {
  const { t, locale, pick, number } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const [item, setItem] = useState<ItemDto | null>(null);
  const [counted, setCounted] = useState("");

  const line = useMutation({
    mutationFn: () => api.post<StockCountDto>(`/stock/counts/${count.id}/lines`, { itemId: item!.id, form: "LOOSE", counted: Number(counted) }),
    onSuccess: async () => {
      setItem(null);
      setCounted("");
      await qc.invalidateQueries({ queryKey: ["stock-counts"] });
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="font-semibold text-ink">
        {t.inventory.openCounts}: {location ? pick(location) : "—"} · {count.startedBy}
      </p>
      {line.isError && <Alert>{err.message(line.error)}</Alert>}
      {item ? (
        <div className="flex items-end gap-3 rounded-2xl border border-brand p-4">
          <p className="flex-1 self-center font-medium text-ink">{itemLabel(item, locale)}</p>
          <Field label={t.inventory.counted}>
            {(p) => (
              <Input
                {...p}
                value={counted}
                onChange={(e) => setCounted(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && counted !== "" && line.mutate()}
                inputMode="numeric"
                dir="ltr"
                autoFocus
                className="w-28 text-lg font-semibold"
              />
            )}
          </Field>
          <Button onClick={() => line.mutate()} loading={line.isPending} disabled={counted === ""}>
            {t.app.save}
          </Button>
        </div>
      ) : (
        <ItemPicker onPick={setItem} autoFocus />
      )}

      {count.lines.length > 0 && (
        <table className="w-full overflow-hidden rounded-2xl border border-line text-sm">
          <thead className="bg-surface-2 text-xs text-ink-3">
            <tr>
              <th className="px-4 py-2 text-start font-medium">{t.inventory.pickItem}</th>
              <th className="px-4 py-2 text-end font-medium">{t.inventory.expected}</th>
              <th className="px-4 py-2 text-end font-medium">{t.inventory.counted}</th>
              <th className="px-4 py-2 text-end font-medium">{t.inventory.difference}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {count.lines.map((l) => {
              const diff = l.counted - l.expected;
              return (
                <tr key={`${l.itemId}-${l.form}`}>
                  <td className="px-4 py-2 text-ink">{itemLabel(l.item, locale)}</td>
                  <td className="px-4 py-2 text-end tabular-nums text-ink-2">{number(l.expected)}</td>
                  <td className="px-4 py-2 text-end font-semibold tabular-nums text-ink">{number(l.counted)}</td>
                  <td className={cn("px-4 py-2 text-end font-semibold tabular-nums", diff < 0 ? "text-danger" : diff > 0 ? "text-ok" : "text-ink-3")} dir="ltr">
                    {diff > 0 ? "+" : ""}
                    {number(diff)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" className="text-danger" onClick={onCancel} disabled={busy}>
          {t.inventory.cancelCount}
        </Button>
        {canApprove && (
          <Button onClick={onApprove} loading={busy} disabled={count.lines.length === 0}>
            {t.inventory.approve}
          </Button>
        )}
      </div>
    </div>
  );
}
