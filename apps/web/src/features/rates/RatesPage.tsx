import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, TrendingUp } from "lucide-react";
import type { RateDto, RateStatusDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input } from "@/ui/controls";
import { Alert, Badge, Card, PageHeader, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { stamp } from "@/ui/export";

export const rateStatusQuery = { queryKey: ["rates"], queryFn: () => api.get<RateStatusDto>("/rates"), staleTime: 60_000 } as const;

export function RatesPage() {
  const { t } = useI18n();
  const status = useQuery(rateStatusQuery);
  const history = useQuery({ queryKey: ["rates", "history"], queryFn: () => api.get<RateDto[]>("/rates/history") });
  const money = useMoney();
  const foreign = money.currencies.filter((c) => !c.isBase && c.active);

  const exportRows = () => [
    [t.exporting.date, t.exporting.currency, t.rates.perDollar, t.exporting.status, t.exporting.by, t.rates.note],
    ...(history.data ?? []).map((r) => [stamp(r.at), r.currencyCode, r.perBaseMajor, r.kind === "SET" ? t.rates.kindSET : t.rates.kindCONFIRM, r.actorName, r.note]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.rates.title} subtitle={t.rates.subtitle} />
      {status.isPending || !money.ready ? (
        <Spinner />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="flex flex-col gap-6">
            <ConfirmBanner status={status.data!} />
            {foreign.map((c) => (
              <RateCard key={c.code} code={c.code} current={status.data?.current[c.code] ?? null} />
            ))}
          </div>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold text-ink">{t.rates.history}</h2>
            <ul className="flex flex-col gap-2 text-sm">
              {history.data?.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 odd:bg-surface-2">
                  <div>
                    <p className="font-semibold tabular-nums text-ink">{money.format(r.perBaseMajor, r.currencyCode)}</p>
                    <p className="text-xs text-ink-3">
                      {r.actorName} · {new Date(r.at).toLocaleString()}
                    </p>
                  </div>
                  <Badge tone={r.kind === "SET" ? "brand" : "ok"}>{r.kind === "SET" ? t.rates.kindSET : t.rates.kindCONFIRM}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}

function ConfirmBanner({ status }: { status: RateStatusDto }) {
  const { t } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const qc = useQueryClient();
  const confirm = useMutation({
    mutationFn: () => api.post<RateStatusDto>("/rates/confirm"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rates"] }),
  });
  const hasRates = Object.values(status.current).every((r) => r !== null);
  return status.confirmedToday ? (
    <div className="flex items-center gap-3 rounded-2xl bg-ok-soft px-4 py-3 text-sm font-medium text-ok">
      <CheckCircle2 className="size-5" />
      {t.rates.confirmed}
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm font-medium text-warn">
      <AlertTriangle className="size-5" />
      <span className="flex-1">{t.rates.notConfirmed}</span>
      {can("rate.set") && hasRates && (
        <Button size="sm" onClick={() => confirm.mutate()} loading={confirm.isPending}>
          {t.rates.confirm}
        </Button>
      )}
      {confirm.isError && <Alert>{err.message(confirm.error)}</Alert>}
    </div>
  );
}

function RateCard({ code, current }: { code: string; current: RateDto | null }) {
  const { t, number } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const parsed = money.parse(value, code);
  // a typo like 8950 or 895000 is the costliest mistake a Lebanese till can make: flag big jumps
  const bigChange = parsed !== null && current !== null && Math.abs(parsed - current.perBaseMajor) / current.perBaseMajor > 0.1;

  const save = useMutation({
    mutationFn: () => api.post<RateDto>("/rates", { currencyCode: code, perBaseMajor: parsed, note }),
    onSuccess: async () => {
      setValue("");
      setNote("");
      await qc.invalidateQueries({ queryKey: ["rates"] });
      toast("ok", t.app.saved);
    },
  });

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-sm text-ink-3">{t.rates.current}</p>
          <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight text-ink">{current ? number(current.perBaseMajor) : "—"}</p>
          <p className="mt-1 text-sm text-ink-2">{current ? `${t.rates.perDollar} · ${current.actorName}` : t.rates.never}</p>
        </div>
        <TrendingUp className="size-10 text-brand opacity-30" />
      </div>
      {can("rate.set") && (
        <div className="mt-6 flex flex-col gap-3 border-t border-line pt-5">
          {save.isError && <Alert>{err.message(save.error)}</Alert>}
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label={t.rates.newRate}>
              {(p) => <Input {...p} value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" dir="ltr" className={cn("text-lg font-semibold", bigChange && "border-warn")} />}
            </Field>
            <Field label={`${t.rates.note} (${t.app.optional})`}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={parsed === null || parsed < 1}>
              {t.rates.save}
            </Button>
          </div>
          {bigChange && <Alert tone="warn">{t.rates.bigChange}</Alert>}
        </div>
      )}
    </Card>
  );
}

/** Dashboard nudge for the morning check. */
export function RateReminder() {
  const { t } = useI18n();
  const { can } = useSession();
  const status = useQuery(rateStatusQuery);
  if (!can("rate.set") || !status.data || status.data.confirmedToday) return null;
  return (
    <Link to="/rates" className="flex items-center gap-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm font-medium text-warn transition hover:brightness-95">
      <AlertTriangle className="size-5" />
      {t.rates.notConfirmed}
    </Link>
  );
}
