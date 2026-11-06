import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, Shuffle, Ticket } from "lucide-react";
import type { CouponDto, CouponInput, CouponKind, CouponStatus } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { useMajor } from "@/ui/export";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { DataTable, FilterBar, useClientList, type Column, type Filter } from "@/ui/table";

const TONE: Record<CouponStatus, "ok" | "brand" | "neutral" | "warn"> = { running: "ok", scheduled: "brand", ended: "neutral", used_up: "warn", off: "neutral" };
/** 8 letters and digits, without the ones that look alike (0/O, 1/I) */
const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

export function CouponsPage() {
  const { t, f, day, number } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const toast = useToast();
  const coupons = useQuery({ queryKey: ["coupons"], queryFn: () => api.get<CouponDto[]>("/coupons") });
  const [editing, setEditing] = useState<CouponDto | "new" | null>(null);
  const value = (c: CouponDto) => (c.kind === "percent" ? `−${c.value / 100}%` : `−${money.format(c.value)}`);
  const period = (c: CouponDto) => (c.startsOn || c.endsOn ? `${c.startsOn ? day(c.startsOn) : "…"} → ${c.endsOn ? day(c.endsOn) : "…"}` : t.discounts.always);
  const filters = useMemo<Filter<CouponDto>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (c) => `${c.code} ${c.note}` },
      { key: "status", label: t.cols.status, kind: "select", options: (["running", "scheduled", "ended", "used_up", "off"] as const).map((s) => ({ value: s, label: t.coupons.status[s] })), get: (c) => c.status },
    ],
    [t],
  );
  const { list } = useClientList<CouponDto>({ rows: coupons.data, filters, loading: coupons.isPending, error: coupons.error, retry: () => void coupons.refetch() });

  const columns: Column<CouponDto>[] = [
    {
      key: "code",
      header: t.coupons.code,
      primary: true,
      cell: (c) => (
        <span className="inline-flex items-center gap-1.5">
          <bdi dir="ltr" className="rounded-md bg-surface-2 px-2 py-0.5 font-mono font-semibold tracking-wider text-ink">{c.code}</bdi>
          <button
            onClick={(e) => {
              e.stopPropagation();
              void navigator.clipboard?.writeText(c.code).then(() => toast("ok", t.coupons.copied));
            }}
            className="rounded p-1 text-ink-3 hover:text-ink"
            aria-label={t.app.copy}
            title={t.app.copy}
          >
            <Copy className="size-3.5" />
          </button>
          {c.note && <span className="text-xs text-ink-3">{c.note}</span>}
        </span>
      ),
    },
    { key: "value", header: t.discounts.off, align: "end", cell: (c) => <bdi dir="ltr" className="font-semibold tabular-nums text-ok">{value(c)}</bdi> },
    { key: "min", header: t.coupons.minTotal, align: "end", cell: (c) => (c.minTotal ? <span className="tabular-nums">{money.format(c.minTotal)}</span> : "—") },
    { key: "period", header: t.discounts.period, cell: (c) => <span className="whitespace-nowrap">{period(c)}</span> },
    { key: "uses", header: t.coupons.uses, align: "end", cell: (c) => <span className="tabular-nums">{c.maxUses != null ? f(t.coupons.usesOf, { n: number(c.uses), max: number(c.maxUses) }) : number(c.uses)}</span> },
    { key: "given", header: t.discounts.given, align: "end", cell: (c) => <span className="tabular-nums">{c.givenAway ? money.format(c.givenAway) : "—"}</span> },
    { key: "status", header: t.cols.status, cell: (c) => <Badge tone={TONE[c.status]}>{t.coupons.status[c.status]}</Badge> },
  ];
  const exportRows = () => [
    [t.coupons.code, t.coupons.note, t.discounts.off, t.coupons.minTotal, t.discounts.period, t.coupons.uses, t.coupons.maxUses, t.discounts.given, t.cols.status],
    ...(coupons.data ?? []).map((c) => [c.code, c.note, value(c), major(c.minTotal), period(c), c.uses, c.maxUses ?? "", major(c.givenAway), t.coupons.status[c.status]]),
  ];

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.coupons.title}
        subtitle={t.coupons.subtitle}
        actions={can("promotions.manage") && <Button icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>{t.coupons.add}</Button>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(c) => c.id} onRow={can("promotions.manage") ? (c) => setEditing(c) : undefined} emptyIcon={<Ticket className="size-6" />} empty={t.coupons.none} />
      {editing && <CouponEditor coupon={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CouponEditor({ coupon: c, onClose }: { coupon: CouponDto | null; onClose(): void }) {
  const { t } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const [code, setCode] = useState(c?.code ?? randomCode());
  const [note, setNote] = useState(c?.note ?? "");
  const [kind, setKind] = useState<CouponKind>(c?.kind ?? "percent");
  const [value, setValue] = useState(c ? (c.kind === "percent" ? String(c.value / 100) : money.toInput(c.value)) : "");
  const [minTotal, setMinTotal] = useState(c?.minTotal ? money.toInput(c.minTotal) : "");
  const [maxUses, setMaxUses] = useState(c?.maxUses != null ? String(c.maxUses) : "");
  const [startsOn, setStartsOn] = useState(c?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(c?.endsOn ?? "");
  const [active, setActive] = useState(c?.active ?? true);
  const amount = kind === "percent" ? Math.round((Number(value) || 0) * 100) : value.trim() ? money.parse(value) : null;
  const min = minTotal.trim() ? money.parse(minTotal) : 0;
  const ok = code.trim().length >= 3 && !!amount && amount > 0 && (kind !== "percent" || amount <= 10_000) && min !== null;

  const save = useMutation({
    mutationFn: () => {
      const body: CouponInput = {
        code: code.trim().toUpperCase(),
        note: note.trim(),
        kind,
        value: amount!,
        minTotal: min ?? 0,
        maxUses: maxUses.trim() ? Math.max(1, Number(maxUses)) : null,
        ...(startsOn ? { startsOn } : {}),
        ...(endsOn ? { endsOn } : {}),
        active,
      };
      return c ? api.put<CouponDto>(`/coupons/${c.id}`, body) : api.post<CouponDto>("/coupons", body);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["coupons"] });
      onClose();
    },
  });

  return (
    <Sheet
      open
      onClose={onClose}
      title={c ? t.coupons.edit : t.coupons.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!ok}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t.coupons.code} hint={t.coupons.codeHint} error={err.field(save.error, "code")}>
          {(p) => (
            <div className="flex gap-2">
              <Input {...p} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} dir="ltr" maxLength={24} className="font-mono font-semibold tracking-wider" />
              <Button type="button" variant="secondary" icon={<Shuffle className="size-4" />} onClick={() => setCode(randomCode())} title={t.coupons.random} aria-label={t.coupons.random} />
            </div>
          )}
        </Field>
        <Field label={`${t.coupons.note} (${t.app.optional})`}>
          {(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.coupons.notePlaceholder} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.coupons.kind}>
            {(p) => (
              <Select {...p} value={kind} onChange={(e) => setKind(e.target.value as CouponKind)}>
                <option value="percent">{t.coupons.percent}</option>
                <option value="amount">{f2(t.coupons.amount, money.base?.symbol ?? "")}</option>
              </Select>
            )}
          </Field>
          <Field label={t.coupons.value} error={err.field(save.error, "value")}>
            {(p) => <Input {...p} value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9.,]/g, ""))} inputMode="decimal" dir="ltr" placeholder={kind === "percent" ? "10" : "5"} />}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t.coupons.minTotal} (${t.app.optional})`} hint={t.coupons.minTotalHint}>
            {(p) => <Input {...p} value={minTotal} onChange={(e) => setMinTotal(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0" />}
          </Field>
          <Field label={`${t.coupons.maxUses} (${t.app.optional})`} hint={t.coupons.maxUsesHint}>
            {(p) => <Input {...p} value={maxUses} onChange={(e) => setMaxUses(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" placeholder="∞" />}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t.discounts.from} (${t.app.optional})`}>
            {(p) => <Input {...p} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} dir="ltr" />}
          </Field>
          <Field label={`${t.discounts.to} (${t.app.optional})`} error={err.field(save.error, "endsOn")}>
            {(p) => <Input {...p} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} dir="ltr" />}
          </Field>
        </div>
        <Switch checked={active} onChange={setActive} label={t.app.active} />
        <p className="text-xs text-ink-3">{t.coupons.howHint}</p>
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}

const f2 = (s: string, symbol: string) => s.replace("{symbol}", symbol);
