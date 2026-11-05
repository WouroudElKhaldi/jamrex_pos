import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { COUNTRY_PRESETS, setupInput, type CurrencyInput, type SetupInput } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert } from "@/ui/layout";
import { AuthLayout } from "../auth/AuthLayout";

type Step = "business" | "money" | "branch" | "owner" | "review";
const STEPS: Step[] = ["business", "money", "branch", "owner", "review"];

/** First run: five short steps, everything editable later. Validated with the same schema the API uses. */
export function SetupWizard() {
  const { t, locale, dir, setLocale, number } = useI18n();
  const err = useErrorText();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>("business");
  const [preset, setPreset] = useState(COUNTRY_PRESETS[0]!.key);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [currencies, setCurrencies] = useState<CurrencyInput[]>(COUNTRY_PRESETS[0]!.currencies);
  const [branch, setBranch] = useState({ code: "", nameAr: "", nameEn: "" });
  const [owner, setOwner] = useState({ displayName: "", username: "", password: "" });

  const base = COUNTRY_PRESETS.find((p) => p.key === preset)!.baseCurrency;
  const parsed = setupInput.safeParse({
    business: { nameAr, nameEn, defaultLocale: locale, digits: "latn" },
    baseCurrency: base,
    currencies,
    branch,
    owner,
  });
  const payload: SetupInput | null = parsed.success ? parsed.data : null;
  const issues = new Set(parsed.success ? [] : parsed.error.issues.map((i) => i.path.join(".")));
  const stepValid: Record<Step, boolean> = {
    business: !issues.has("business.nameAr") && !issues.has("business.nameEn"),
    money: currencies.length > 0,
    branch: ![...issues].some((p) => p.startsWith("branch.")),
    owner: ![...issues].some((p) => p.startsWith("owner.")),
    review: payload !== null,
  };

  const finish = useMutation({
    mutationFn: () => api.post("/setup", payload),
    onSuccess: async () => {
      qc.setQueryData(["setup"], { setUp: true });
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate("/", { replace: true });
    },
  });

  const idx = STEPS.indexOf(step);
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;

  return (
    <AuthLayout title={t.setup.title} subtitle={t.setup.subtitle} wide>
      <ol className="mb-8 flex items-center gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 flex-col items-center gap-1.5">
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full text-sm font-semibold transition",
                i < idx && "bg-brand text-brand-ink",
                i === idx && "bg-brand-soft text-brand ring-2 ring-brand",
                i > idx && "bg-surface-2 text-ink-3",
              )}
            >
              {i < idx ? <Check className="size-4" /> : number(i + 1)}
            </span>
            <span className={cn("text-center text-[11px] font-medium", i === idx ? "text-ink" : "text-ink-3")}>{t.setup.steps[s]}</span>
          </li>
        ))}
      </ol>

      <div className="flex min-h-64 flex-col gap-4">
        {step === "business" && (
          <>
            <div className="flex gap-2">
              {(["ar", "en"] as const).map((l) => (
                <Choice key={l} active={locale === l} onClick={() => setLocale(l)}>
                  {l === "ar" ? "العربية" : "English"}
                </Choice>
              ))}
            </div>
            <Field label={t.setup.nameAr}>{(p) => <Input {...p} value={nameAr} onChange={(e) => setNameAr(e.target.value)} dir="rtl" autoFocus />}</Field>
            <Field label={t.setup.nameEn}>{(p) => <Input {...p} value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" />}</Field>
          </>
        )}

        {step === "money" && (
          <>
            <p className="text-sm font-medium text-ink">{t.setup.preset}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {COUNTRY_PRESETS.map((p) => (
                <Choice
                  key={p.key}
                  active={preset === p.key}
                  onClick={() => {
                    setPreset(p.key);
                    setCurrencies(p.currencies);
                  }}
                >
                  {locale === "ar" ? p.ar : p.en}
                </Choice>
              ))}
            </div>
            <p className="text-sm text-ink-2">
              {t.setup.baseCurrency}: <strong className="text-ink">{base}</strong>
            </p>
            {currencies
              .filter((c) => c.roundingStep > 1 || c.minorUnits === 0)
              .map((c) => (
                <Field key={c.code} label={`${t.setup.rounding} (${c.code})`}>
                  {(p) => (
                    <Select
                      {...p}
                      value={c.roundingStep}
                      onChange={(e) => setCurrencies((cs) => cs.map((x) => (x.code === c.code ? { ...x, roundingStep: Number(e.target.value) } : x)))}
                    >
                      {[1, 1000, 5000, 10000].map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? "—" : `${number(n)} ${c.symbol}`}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              ))}
          </>
        )}

        {step === "branch" && (
          <>
            <Field label={t.setup.branchCode} hint={t.setup.branchCodeHint}>
              {(p) => <Input {...p} value={branch.code} onChange={(e) => setBranch({ ...branch, code: e.target.value.toUpperCase() })} dir="ltr" maxLength={10} autoFocus />}
            </Field>
            <Field label={t.setup.branchNameAr}>{(p) => <Input {...p} value={branch.nameAr} onChange={(e) => setBranch({ ...branch, nameAr: e.target.value })} dir="rtl" />}</Field>
            <Field label={t.setup.branchNameEn}>{(p) => <Input {...p} value={branch.nameEn} onChange={(e) => setBranch({ ...branch, nameEn: e.target.value })} dir="ltr" />}</Field>
          </>
        )}

        {step === "owner" && (
          <>
            <Field label={t.setup.ownerName}>{(p) => <Input {...p} value={owner.displayName} onChange={(e) => setOwner({ ...owner, displayName: e.target.value })} autoFocus />}</Field>
            <Field label={t.auth.username}>
              {(p) => (
                <Input {...p} value={owner.username} onChange={(e) => setOwner({ ...owner, username: e.target.value.toLowerCase() })} dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} />
              )}
            </Field>
            <Field label={t.auth.password} hint={t.auth.hint} error={err.field(finish.error, "owner.password")}>
              {(p) => <Input {...p} type="password" value={owner.password} onChange={(e) => setOwner({ ...owner, password: e.target.value })} dir="ltr" autoComplete="new-password" />}
            </Field>
          </>
        )}

        {step === "review" && (
          <>
            <p className="text-sm text-ink-2">{t.setup.reviewText}</p>
            <dl className="divide-y divide-line rounded-2xl border border-line">
              <Row k={t.setup.steps.business} v={`${nameAr} · ${nameEn}`} />
              <Row k={t.setup.steps.money} v={currencies.map((c) => c.code).join(" + ")} />
              <Row k={t.setup.steps.branch} v={`${branch.code} · ${locale === "ar" ? branch.nameAr : branch.nameEn}`} />
              <Row k={t.setup.steps.owner} v={`${owner.displayName} (${owner.username})`} />
            </dl>
            {finish.isError && <Alert>{err.message(finish.error)}</Alert>}
          </>
        )}
      </div>

      <div className="mt-8 flex items-center justify-between gap-2">
        <Button variant="ghost" icon={<Prev className="size-4" />} onClick={() => setStep(STEPS[idx - 1]!)} disabled={idx === 0 || finish.isPending}>
          {t.app.back}
        </Button>
        {step === "review" ? (
          <Button size="lg" onClick={() => finish.mutate()} loading={finish.isPending} disabled={!payload}>
            {finish.isPending ? t.setup.finishing : t.setup.finish}
          </Button>
        ) : (
          <Button onClick={() => setStep(STEPS[idx + 1]!)} disabled={!stepValid[step]}>
            {t.app.next}
            <Next className="size-4" />
          </Button>
        )}
      </div>
    </AuthLayout>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex-1 rounded-xl border px-4 py-3 text-sm font-medium transition",
        active ? "border-brand bg-brand-soft text-brand" : "border-line text-ink-2 hover:bg-surface-2",
      )}
    >
      {children}
    </button>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
      <dt className="text-ink-3">{k}</dt>
      <dd className="font-medium text-ink">{v}</dd>
    </div>
  );
}
