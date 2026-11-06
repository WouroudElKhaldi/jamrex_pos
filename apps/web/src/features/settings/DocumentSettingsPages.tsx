import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PALETTES, includedTax, type Appearance, type Palette, type DocumentKind, type DocumentsDto, type Prefixes, type ReceiptSettings, type TaxSettings } from "@pos/shared";
import { accentOf, saveAppearance, useAppearance, useTheme } from "@/app/theme";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { documentsQuery } from "@/lib/documents";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Card, PageHeader, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";

/** Loads the documents settings, then hands them to a form that keeps its own draft. */
function WithDocuments({ title, subtitle, children }: { title: string; subtitle: string; children(d: DocumentsDto): ReactNode }) {
  const q = useQuery(documentsQuery);
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      {q.data ? children(q.data) : <Spinner />}
    </>
  );
}

function useSave<T>(path: string) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: T) => api.put(path, body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["documents"] });
      toast("ok", t.app.saved);
    },
  });
}

export function ReceiptSettingsPage() {
  const { t } = useI18n();
  return <WithDocuments title={t.docs.receiptTitle} subtitle={t.docs.receiptSubtitle}>{(d) => <ReceiptForm initial={d.receipt} />}</WithDocuments>;
}

function ReceiptForm({ initial }: { initial: ReceiptSettings }) {
  const { t } = useI18n();
  const err = useErrorText();
  const [d, setD] = useState(initial);
  const save = useSave<ReceiptSettings>("/settings/receipt");
  const text = (k: "headerAr" | "headerEn" | "footerAr" | "footerEn", label: string, dir: "rtl" | "ltr") => (
    <Field label={label} error={err.field(save.error, k)}>
      {(p) => <Input {...p} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} dir={dir} />}
    </Field>
  );
  return (
    <Card className="max-w-2xl p-6">
      <div className="grid gap-5 sm:grid-cols-2">
        {save.isError && <div className="sm:col-span-2"><Alert>{err.message(save.error)}</Alert></div>}
        {text("headerAr", t.docs.headerAr, "rtl")}
        {text("headerEn", t.docs.headerEn, "ltr")}
        {text("footerAr", t.docs.footerAr, "rtl")}
        {text("footerEn", t.docs.footerEn, "ltr")}
        <Field label={t.docs.paper} hint={t.docs.paperHint}>
          {(p) => (
            <Select {...p} value={d.paper} onChange={(e) => setD({ ...d, paper: e.target.value as ReceiptSettings["paper"] })}>
              <option value="80">80 mm</option>
              <option value="58">58 mm</option>
            </Select>
          )}
        </Field>
        <div className="flex flex-col justify-end gap-3 sm:col-span-2">
          <Switch checked={d.showCashier} onChange={(showCashier) => setD({ ...d, showCashier })} label={t.docs.showCashier} />
          <Switch checked={d.showOtherLanguage} onChange={(showOtherLanguage) => setD({ ...d, showOtherLanguage })} label={t.docs.showOtherLanguage} />
          <Switch checked={d.showRate} onChange={(showRate) => setD({ ...d, showRate })} label={t.docs.showRate} />
        </div>
        <div className="sm:col-span-2"><Button onClick={() => save.mutate(d)} loading={save.isPending}>{t.app.save}</Button></div>
      </div>
    </Card>
  );
}

export function TaxesPage() {
  const { t } = useI18n();
  return <WithDocuments title={t.docs.taxTitle} subtitle={t.docs.taxSubtitle}>{(d) => <TaxForm initial={d.tax} />}</WithDocuments>;
}

function TaxForm({ initial }: { initial: TaxSettings }) {
  const { t, f } = useI18n();
  const err = useErrorText();
  const money = useMoney();
  const [d, setD] = useState(initial);
  const [rateText, setRateText] = useState(String(initial.rateBp / 100));
  const save = useSave<TaxSettings>("/settings/tax");
  const rate = Number(rateText.replace(",", "."));
  const rateBp = Math.round(rate * 100);
  const valid = rateText.trim() !== "" && Number.isFinite(rate) && rateBp >= 0 && rateBp <= 10_000;
  const sample = 10_000;
  return (
    <Card className="max-w-2xl p-6">
      <div className="grid gap-5 sm:grid-cols-2">
        {save.isError && <div className="sm:col-span-2"><Alert>{err.message(save.error)}</Alert></div>}
        <div className="sm:col-span-2"><Switch checked={d.enabled} onChange={(enabled) => setD({ ...d, enabled })} label={t.docs.taxEnabled} /></div>
        <Field label={t.docs.taxNameAr}>{(p) => <Input {...p} value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" />}</Field>
        <Field label={t.docs.taxNameEn}>{(p) => <Input {...p} value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" />}</Field>
        <Field label={t.docs.taxRate}>{(p) => <Input {...p} value={rateText} onChange={(e) => setRateText(e.target.value)} dir="ltr" inputMode="decimal" />}</Field>
        <Field label={t.docs.taxNumber}>{(p) => <Input {...p} value={d.taxNumber} onChange={(e) => setD({ ...d, taxNumber: e.target.value })} dir="ltr" />}</Field>
        {valid && <p className="text-sm text-ink-2 sm:col-span-2">{f(t.docs.taxExample, { price: money.format(sample), tax: money.format(includedTax(sample, rateBp)) })}</p>}
        <div className="sm:col-span-2"><Button onClick={() => save.mutate({ ...d, rateBp })} loading={save.isPending} disabled={!valid}>{t.app.save}</Button></div>
      </div>
    </Card>
  );
}

export function PrefixesPage() {
  const { t } = useI18n();
  return <WithDocuments title={t.docs.prefixTitle} subtitle={t.docs.prefixSubtitle}>{(d) => <PrefixForm initial={d.prefixes} />}</WithDocuments>;
}

const KINDS: DocumentKind[] = ["sale", "return", "quote", "invoice", "purchase", "purchaseOrder", "purchaseReturn", "supplierPayment"];

function PrefixForm({ initial }: { initial: Prefixes }) {
  const { t } = useI18n();
  const err = useErrorText();
  const [d, setD] = useState(initial);
  const save = useSave<Prefixes>("/settings/prefixes");
  return (
    <Card className="max-w-2xl p-6">
      <div className="grid gap-5 sm:grid-cols-2">
        {save.isError && <div className="sm:col-span-2"><Alert>{err.message(save.error)}</Alert></div>}
        {KINDS.map((k) => (
          <Field key={k} label={t.docs.kinds[k]} hint={`${d[k]}125`} error={err.field(save.error, k)}>
            {(p) => <Input {...p} value={d[k]} maxLength={8} onChange={(e) => setD({ ...d, [k]: e.target.value })} dir="ltr" />}
          </Field>
        ))}
        <div className="sm:col-span-2"><Button onClick={() => save.mutate(d)} loading={save.isPending}>{t.app.save}</Button></div>
      </div>
    </Card>
  );
}

/** Each person's own: it applies at once and follows them to any device they sign in on. */
/** The colour schemes as swatches, the person's own colour, and a small preview of how it looks. */
function PalettePicker({ a, set }: { a: Appearance; set(patch: Partial<Appearance>): void }) {
  const { t } = useI18n();
  const [theme] = useTheme();
  const [custom, setCustom] = useState(a.customColor);
  const swatch = (p: Palette) => {
    const on = a.palette === p;
    const color = p === "custom" ? custom : accentOf({ palette: p, customColor: custom }, theme);
    return (
      <button
        key={p}
        type="button"
        onClick={() => set({ palette: p })}
        aria-pressed={on}
        className={cn("flex items-center gap-2.5 rounded-xl border p-2.5 text-start text-sm transition", on ? "border-brand bg-brand-soft font-semibold text-ink" : "border-line bg-surface text-ink-2 hover:border-ink-3")}
      >
        <span className="relative grid size-8 shrink-0 place-items-center rounded-lg shadow-inner ring-1 ring-black/10" style={{ background: color }}>
          {on && <span className="size-2.5 rounded-full ring-2 ring-white" style={{ background: "white" }} />}
        </span>
        <span className="min-w-0 truncate">{t.docs.palettes[p]}</span>
      </button>
    );
  };
  return (
    <div>
      <p className="text-sm font-medium text-ink">{t.docs.palette}</p>
      <p className="mb-3 text-xs text-ink-3">{t.docs.paletteHint}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{PALETTES.map(swatch)}</div>
      {a.palette === "custom" && (
        <label className="mt-3 flex items-center gap-3 text-sm text-ink-2">
          <input
            type="color"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onBlur={() => custom !== a.customColor && set({ customColor: custom })}
            className="h-10 w-16 cursor-pointer rounded-lg border border-line bg-surface p-1"
          />
          {t.docs.customColor}
          <bdi dir="ltr" className="font-mono text-xs text-ink-3">{custom}</bdi>
          {custom !== a.customColor && <Button variant="secondary" onClick={() => set({ customColor: custom })}>{t.app.save}</Button>}
        </label>
      )}
      <div className="mt-4 overflow-hidden rounded-xl border border-line bg-canvas p-3" aria-hidden>
        <p className="mb-2 text-xs text-ink-3">{t.docs.preview}</p>
        <div className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
          <span className="grid size-9 place-items-center rounded-lg bg-brand font-bold text-brand-ink">A</span>
          <div className="min-w-0 flex-1">
            <div className="h-2.5 w-28 rounded-full bg-ink/80" />
            <div className="mt-1.5 h-2 w-20 rounded-full bg-ink-3/60" />
          </div>
          <span className="rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">12%</span>
          <span className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-ink">{t.docs.previewButton}</span>
        </div>
      </div>
    </div>
  );
}

export function AppearancePage() {
  const { t } = useI18n();
  const err = useErrorText();
  const a = useAppearance();
  const [failed, setFailed] = useState<string | null>(null);
  const set = (patch: Partial<Appearance>) => {
    setFailed(null);
    saveAppearance({ ...a, ...patch }).catch((e: unknown) => setFailed(err.message(e)));
  };
  const choice = <K extends "theme" | "textSize">(key: K, value: Appearance[K], label: string) => (
    <button key={String(value)} onClick={() => set({ [key]: value })} aria-pressed={a[key] === value} className={cn("rounded-lg border px-4 py-2 text-sm font-medium transition", a[key] === value ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink")}>
      {label}
    </button>
  );
  return (
    <>
      <PageHeader title={t.docs.appearanceTitle} subtitle={t.docs.appearanceSubtitle} />
      <Card className="flex max-w-2xl flex-col gap-6 p-6">
        {failed && <Alert>{failed}</Alert>}
        <div>
          <p className="mb-2 text-sm font-medium text-ink">{t.docs.theme}</p>
          <div className="flex flex-wrap gap-2">{choice("theme", "system", t.docs.themeSystem)}{choice("theme", "light", t.docs.themeLight)}{choice("theme", "dark", t.docs.themeDark)}</div>
        </div>
        <PalettePicker a={a} set={set} />
        <div>
          <p className="mb-2 text-sm font-medium text-ink">{t.docs.textSize}</p>
          <div className="flex flex-wrap gap-2">{choice("textSize", "normal", t.docs.textNormal)}{choice("textSize", "large", t.docs.textLarge)}</div>
        </div>
        <Switch checked={a.compactMenu} onChange={(compactMenu) => set({ compactMenu })} label={t.docs.compactMenu} />
      </Card>
    </>
  );
}
