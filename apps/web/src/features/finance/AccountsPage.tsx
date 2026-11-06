import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpenText, Plus, Wallet } from "lucide-react";
import { CASH_PLACE_KINDS, type CashPlaceDto, type CashPlaceInput } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { useAmountForm } from "../cash/CashSheets";
import { PLACE_ICON, usePlaces } from "./shared";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { useMajor } from "@/ui/export";

type Draft = CashPlaceInput & { id?: string };

/** Every place money sits in, with its balance per currency. */
export function AccountsPage() {
  const { t, pick } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const places = usePlaces();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [opening, setOpening] = useState<CashPlaceDto | null>(null);
  const canEdit = can("settings.manage");
  const currencies = money.currencies.filter((c) => c.active);
  const filters = useMemo<Filter<CashPlaceDto>[]>(
    () => [
      { key: "q", label: t.finance.account, kind: "text", get: (p) => `${p.nameAr} ${p.nameEn}` },
      { key: "kind", label: t.finance.kind, kind: "select", options: Object.entries(t.finance.kinds).map(([value, label]) => ({ value, label })), get: (p) => p.kind },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (p) => (p.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list, filtered } = useClientList<CashPlaceDto>({ rows: places.data, filters, loading: places.isPending, error: places.error, retry: () => void places.refetch() });

  const exMajor = useMajor();
  const exportRows = () => [
    [t.finance.account, t.finance.kind, ...currencies.map((c) => `${t.finance.balance} ${c.code}`), t.exporting.active],
    ...filtered.map((p) => [pick(p), t.finance.kinds[p.kind], ...currencies.map((c) => exMajor(p.balances?.[c.code] ?? 0, c.code)), p.active ? t.exporting.yes : t.exporting.no]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.finance.accountsTitle}
        subtitle={t.finance.accountsSubtitle}
        actions={canEdit && <Button icon={<Plus className="size-4" />} onClick={() => setDraft({ kind: "BANK", nameAr: "", nameEn: "", active: true })}>{t.finance.addPlace}</Button>}
      />
      <FilterBar list={list} />
      {places.isPending ? (
        <Spinner />
      ) : !list.rows.length ? (
        <EmptyState icon={<Wallet className="size-6" />} title={list.total === 0 && (places.data?.length ?? 0) > 0 ? t.table.noMatch : t.finance.addPlace} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.rows.map((p) => {
            const Icon = PLACE_ICON[p.kind];
            return (
              <Card key={p.id} className="flex flex-col gap-4 p-5">
                <div className="flex items-start gap-3">
                  <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                    <Icon className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                      {pick(p)}
                      {!p.active && <Badge tone="warn">{t.app.inactive}</Badge>}
                    </p>
                    <p className="text-sm text-ink-3">{t.finance.kinds[p.kind]}</p>
                  </div>
                </div>
                {p.balances && (
                  <dl className="grid gap-1">
                    {currencies.map((c) => (
                      <div key={c.code} className="flex items-baseline justify-between">
                        <dt className="text-sm text-ink-3">{c.code}</dt>
                        <dd className={`text-lg font-semibold tabular-nums ${(p.balances?.[c.code] ?? 0) < 0 ? "text-danger" : "text-ink"}`}>{money.format(p.balances?.[c.code] ?? 0, c.code)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
                  {p.balances && (
                    <Link to={`/finance/statement?place=${p.id}`} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-brand hover:bg-brand-soft">
                      <BookOpenText className="size-4" />
                      {t.finance.statement}
                    </Link>
                  )}
                  {can("cash.safe") && p.kind !== "DRAWER" && p.active && (
                    <Button size="sm" variant="ghost" onClick={() => setOpening(p)}>{t.finance.opening}</Button>
                  )}
                  {canEdit && (
                    <Button size="sm" variant="ghost" onClick={() => setDraft({ id: p.id, kind: p.kind, nameAr: p.nameAr, nameEn: p.nameEn, active: p.active })}>{t.app.edit}</Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Pager list={list} />
      {draft && <PlaceEditor draft={draft} onClose={() => setDraft(null)} />}
      {opening && <OpeningSheet place={opening} onClose={() => setOpening(null)} />}
    </>
  );
}

function PlaceEditor({ draft, onClose }: { draft: Draft; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(draft);
  const save = useMutation({
    mutationFn: () => {
      const body: CashPlaceInput = { kind: d.kind, nameAr: d.nameAr, nameEn: d.nameEn, active: d.active };
      return d.id ? api.put(`/cash/places/${d.id}`, body) : api.post("/cash/places", body);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["cash-places"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={d.id ? t.finance.editPlace : t.finance.addPlace}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!d.nameAr.trim() || !d.nameEn.trim()}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {save.isError && <Alert>{[err.message(save.error), err.field(save.error, "kind"), err.field(save.error, "active")].filter(Boolean).join(" · ")}</Alert>}
        <Field label={t.finance.kind} hint={t.finance.kindHint}>
          {(p) => (
            <Select {...p} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as CashPlaceInput["kind"] })}>
              {CASH_PLACE_KINDS.map((k) => (
                <option key={k} value={k}>{t.finance.kinds[k]}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t.settings.nameAr}>{(p) => <Input {...p} value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" autoFocus />}</Field>
        <Field label={t.settings.nameEn}>{(p) => <Input {...p} value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" />}</Field>
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
      </div>
    </Sheet>
  );
}

function OpeningSheet({ place, onClose }: { place: CashPlaceDto; onClose(): void }) {
  const { t, pick } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const form = useAmountForm();
  const save = useMutation({
    mutationFn: () => api.post(`/cash/places/${place.id}/opening`, { currency: form.currency, amount: form.amount, note }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["cash-places"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${t.finance.openingTitle} · ${pick(place)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={form.amount === null}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{t.finance.openingHint}</p>
        {save.isError && <Alert>{[err.message(save.error), err.field(save.error, "currency"), err.field(save.error, "cashPlaceId")].filter(Boolean).join(" · ")}</Alert>}
        {form.fields({ amount: t.cash.amount, currency: t.cash.currency })}
        <Field label={`${t.cash.note} (${t.app.optional})`}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}
