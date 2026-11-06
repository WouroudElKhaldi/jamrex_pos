import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ImageOff, ImageUp, Plus } from "lucide-react";
import type { BranchDto, BranchInput, BusinessDto, BusinessInput, CurrencyDto, SalesRules } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, Card, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { useCurrencies } from "../access/RolesPage";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { useBranches } from "../access/StaffPage";

// ───────────── Business ─────────────

export function BusinessSettingsPage() {
  const { t } = useI18n();
  const q = useQuery({ queryKey: ["business"], queryFn: () => api.get<BusinessDto>("/business") });
  return (
    <>
      <PageHeader title={t.settings.businessTitle} subtitle={t.settings.businessSubtitle} />
      <div className="flex flex-col gap-6">
        {q.data ? <BusinessForm initial={q.data} /> : <Spinner />}
        <SalesRulesCard />
      </div>
    </>
  );
}

/** Shop-wide selling rules. The switch takes effect on a rep's next request, no sign-out needed. */
function SalesRulesCard() {
  const { t } = useI18n();
  const err = useErrorText();
  const money = useMoney();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["sales-rules"], queryFn: () => api.get<SalesRules>("/settings/sales-rules") });
  const [limitText, setLimitText] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (rules: SalesRules) => api.put<SalesRules>("/settings/sales-rules", rules),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["sales-rules"] });
      setLimitText(null);
      toast("ok", t.app.saved);
    },
  });
  if (!q.data) return null;
  const rules = q.data;
  const text = limitText ?? money.toInput(rules.repReturnLimit);
  const limit = money.parse(text);
  return (
    <Card className="max-w-2xl p-6">
      <h2 className="font-semibold text-ink">{t.settings.salesRules}</h2>
      <div className="mt-4 flex flex-col gap-4">
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
        <div>
          <Switch checked={rules.repReturns} onChange={(repReturns) => save.mutate({ ...rules, repReturns })} label={t.settings.repReturns} disabled={save.isPending} />
          <p className="mt-1 text-sm text-ink-3">{t.settings.repReturnsHint}</p>
        </div>
        {rules.repReturns && (
          <div className="flex items-end gap-3">
            <Field label={t.settings.repReturnLimit}>
              {(p) => <Input {...p} value={text} onChange={(e) => setLimitText(e.target.value)} dir="ltr" inputMode="decimal" className="w-40" />}
            </Field>
            <Button variant="secondary" onClick={() => limit !== null && save.mutate({ ...rules, repReturnLimit: limit })} loading={save.isPending} disabled={limit === null || limit === rules.repReturnLimit}>{t.app.save}</Button>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Shrink to at most 512px on the long side, as png so a transparent logo stays transparent. */
async function shrinkLogo(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return (await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"))) ?? file;
}

/** The shop's logo: shown in the menu, on quotations, invoices and receipts. Saved at once. */
function LogoPicker({ logo, initial }: { logo: string | null; initial: string }) {
  const { t } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const done = async () => {
    await qc.invalidateQueries({ queryKey: ["business"] });
    await qc.invalidateQueries({ queryKey: ["me"] });
  };
  const upload = useMutation({ mutationFn: async (file: File) => api.upload("/business/logo", await shrinkLogo(file).catch(() => file)), onSuccess: done });
  const remove = useMutation({ mutationFn: () => api.del("/business/logo"), onSuccess: done });
  const failed = upload.error ?? remove.error;
  const busy = upload.isPending || remove.isPending;
  return (
    <div className="flex items-center gap-4 sm:col-span-2">
      <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-white">
        {logo ? <img src={logo} alt="" className="size-full object-contain p-1.5" /> : <span className="grid size-full place-items-center bg-brand text-3xl font-bold text-brand-ink">{initial}</span>}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-sm font-medium text-ink">{t.settings.logo}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" icon={<ImageUp className="size-4" />} loading={upload.isPending} disabled={busy} onClick={() => input.current?.click()}>
            {logo ? t.settings.logoChange : t.settings.logoChoose}
          </Button>
          {logo && <Button type="button" variant="ghost" icon={<ImageOff className="size-4" />} loading={remove.isPending} disabled={busy} onClick={() => remove.mutate()}>{t.settings.logoRemove}</Button>}
        </div>
        <p className={failed ? "text-xs text-danger" : "text-xs text-ink-3"}>{failed ? (err.field(failed, "logo") ?? err.message(failed)) : t.settings.logoHint}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload.mutate(file);
        }}
      />
    </div>
  );
}

function BusinessForm({ initial }: { initial: BusinessDto }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<BusinessInput>({
    nameAr: initial.nameAr,
    nameEn: initial.nameEn,
    brandColor: initial.brandColor,
    defaultLocale: initial.defaultLocale,
    digits: initial.digits,
  });
  const save = useMutation({
    mutationFn: () => api.put("/business", d),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["business"] });
      await qc.invalidateQueries({ queryKey: ["me"] });
      toast("ok", t.app.saved);
    },
  });

  return (
    <Card className="max-w-2xl p-6">
      <div className="grid gap-5 sm:grid-cols-2">
        {save.isError && <div className="sm:col-span-2"><Alert>{err.message(save.error)}</Alert></div>}
        <LogoPicker logo={initial.logo} initial={initial.nameAr.trim().charAt(0)} />
        <Field label={t.setup.nameAr} error={err.field(save.error, "nameAr")}>
          {(p) => <Input {...p} value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" />}
        </Field>
        <Field label={t.setup.nameEn} error={err.field(save.error, "nameEn")}>
          {(p) => <Input {...p} value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" />}
        </Field>
        <Field label={t.settings.brandColor}>
          {(p) => (
            <div className="flex items-center gap-3">
              <input {...p} type="color" value={d.brandColor} onChange={(e) => setD({ ...d, brandColor: e.target.value })} className="h-10 w-16 cursor-pointer rounded-lg border border-line bg-surface" />
              <code className="text-sm text-ink-2" dir="ltr">{d.brandColor}</code>
            </div>
          )}
        </Field>
        <Field label={t.settings.defaultLocale}>
          {(p) => (
            <Select {...p} value={d.defaultLocale} onChange={(e) => setD({ ...d, defaultLocale: e.target.value as "ar" | "en" })}>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </Select>
          )}
        </Field>
        <Field label={t.settings.digits}>
          {(p) => (
            <Select {...p} value={d.digits} onChange={(e) => setD({ ...d, digits: e.target.value as "latn" | "arab" })}>
              <option value="latn">{t.settings.latn}</option>
              <option value="arab">{t.settings.arab}</option>
            </Select>
          )}
        </Field>
      </div>
      <div className="mt-6 flex justify-end">
        <Button onClick={() => save.mutate()} loading={save.isPending}>
          {t.app.save}
        </Button>
      </div>
    </Card>
  );
}

// ───────────── Branches ─────────────

type BranchDraft = BranchInput & { id?: string };
const blankBranch = (): BranchDraft => ({ code: "", nameAr: "", nameEn: "", addressAr: "", addressEn: "", phone: "", active: true });

export function BranchesPage() {
  const { t, pick } = useI18n();
  const branches = useBranches();
  const listFilters = useMemo<Filter<NonNullable<typeof branches.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.code} ${r.nameAr} ${r.nameEn} ${r.phone}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof branches.data>[number]>({ rows: branches.data, filters: listFilters, loading: branches.isPending });
  const [draft, setDraft] = useState<BranchDraft | null>(null);
  const exportRows = () => [
    [t.settings.code, t.settings.nameAr, t.settings.nameEn, t.settings.addressAr, t.settings.addressEn, t.settings.phone, t.exporting.active],
    ...(branches.data ?? []).map((b) => [b.code, b.nameAr, b.nameEn, b.addressAr, b.addressEn, b.phone, b.active ? t.exporting.yes : t.exporting.no]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.settings.branchesTitle}
        subtitle={t.settings.branchesSubtitle}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setDraft(blankBranch())}>{t.settings.addBranch}</Button>}
      />
      <FilterBar list={list} />
      {branches.isPending ? (
        <Spinner />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {list.rows.map((b) => (
            <button key={b.id} className="text-start" onClick={() => setDraft({ ...b })}>
              <Card className="flex items-start gap-4 p-5 transition hover:border-brand">
                <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
                  <Building2 className="size-5" />
                </div>
                <div className="flex-1">
                  <p className="flex items-center gap-2 font-semibold text-ink">
                    {pick(b)} <Badge dir="ltr">{b.code}</Badge>
                    {!b.active && <Badge tone="warn">{t.app.inactive}</Badge>}
                  </p>
                  <p className="mt-1 text-sm text-ink-2">{pick({ nameAr: b.addressAr, nameEn: b.addressEn }) || "—"}</p>
                  {b.phone && <p className="mt-1 text-sm text-ink-3" dir="ltr">{b.phone}</p>}
                </div>
              </Card>
            </button>
          ))}
        </div>
      )}
      <Pager list={list} />
      {draft && <BranchEditor draft={draft} onClose={() => setDraft(null)} />}
    </>
  );
}

function BranchEditor({ draft, onClose }: { draft: BranchDraft; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<BranchDraft>(draft);
  const save = useMutation({
    mutationFn: () => {
      const { id, ...body } = d;
      return id ? api.put<BranchDto>(`/branches/${id}`, body) : api.post<BranchDto>("/branches", body);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["branches"] });
      await qc.invalidateQueries({ queryKey: ["me"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  const text = (k: keyof BranchInput, label: string, dir: "rtl" | "ltr" = "rtl") => (
    <Field label={label} error={err.field(save.error, k)}>
      {(p) => <Input {...p} value={String(d[k])} onChange={(e) => setD({ ...d, [k]: k === "code" ? e.target.value.toUpperCase() : e.target.value })} dir={dir} />}
    </Field>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title={d.id ? t.app.edit : t.settings.addBranch}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
        {text("code", t.settings.code, "ltr")}
        {text("nameAr", t.setup.branchNameAr)}
        {text("nameEn", t.setup.branchNameEn, "ltr")}
        {text("addressAr", t.settings.addressAr)}
        {text("addressEn", t.settings.addressEn, "ltr")}
        {text("phone", t.settings.phone, "ltr")}
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
      </div>
    </Sheet>
  );
}

// ───────────── Currencies ─────────────

export function CurrenciesPage() {
  const { t, pick, number } = useI18n();
  const currencies = useCurrencies();
  const [edit, setEdit] = useState<CurrencyDto | null>(null);
  const listFilters = useMemo<Filter<NonNullable<typeof currencies.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.code} ${r.nameAr} ${r.nameEn}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof currencies.data>[number]>({ rows: currencies.data, filters: listFilters, loading: currencies.isPending });
  const exportRows = () => [
    ["ISO", t.settings.nameAr, t.settings.nameEn, t.settings.symbol, t.settings.roundingStep, t.settings.base, t.exporting.active],
    ...(currencies.data ?? []).map((c) => [c.code, c.nameAr, c.nameEn, c.symbol, c.roundingStep, c.isBase ? t.exporting.yes : "", c.active ? t.exporting.yes : t.exporting.no]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.settings.currenciesTitle} subtitle={t.settings.currenciesSubtitle} />
      <FilterBar list={list} />
      {currencies.isPending ? (
        <Spinner />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {list.rows.map((c) => (
              <li key={c.code}>
                <button onClick={() => setEdit(c)} className="flex w-full items-center gap-4 px-5 py-4 text-start hover:bg-surface-2">
                  <span className="grid size-11 place-items-center rounded-xl bg-brand-soft text-lg font-bold text-brand">{c.symbol}</span>
                  <div className="flex-1">
                    <p className="flex items-center gap-2 font-medium text-ink">
                      {pick(c)} <Badge dir="ltr">{c.code}</Badge>
                      {c.isBase && <Badge tone="brand">{t.settings.base}</Badge>}
                      {!c.active && <Badge tone="warn">{t.app.inactive}</Badge>}
                    </p>
                  </div>
                  <span className="text-sm text-ink-2">
                    {t.settings.roundingStep}: {c.roundingStep > 1 ? `${number(c.roundingStep)} ${c.symbol}` : t.settings.noRounding}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Pager list={list} />
      {edit && <CurrencyEditor currency={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function CurrencyEditor({ currency, onClose }: { currency: CurrencyDto; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState(currency);
  const save = useMutation({
    mutationFn: () =>
      api.put(`/currencies/${currency.code}`, {
        code: d.code,
        nameAr: d.nameAr,
        nameEn: d.nameEn,
        symbol: d.symbol,
        minorUnits: d.minorUnits,
        roundingStep: d.roundingStep,
        active: d.active,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["currencies"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${currency.code}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
        <Field label={t.settings.nameAr}>{(p) => <Input {...p} value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" />}</Field>
        <Field label={t.settings.nameEn}>{(p) => <Input {...p} value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" />}</Field>
        <Field label={t.settings.symbol}>{(p) => <Input {...p} value={d.symbol} onChange={(e) => setD({ ...d, symbol: e.target.value })} />}</Field>
        <Field label={t.settings.roundingStep} error={err.field(save.error, "roundingStep")}>
          {(p) => (
            <Input {...p} inputMode="numeric" dir="ltr" value={String(d.roundingStep)} onChange={(e) => setD({ ...d, roundingStep: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
          )}
        </Field>
        {!d.isBase && <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />}
      </div>
    </Sheet>
  );
}
