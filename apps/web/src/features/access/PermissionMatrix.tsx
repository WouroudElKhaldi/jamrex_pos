import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { MODULES, PERMISSIONS, SCOPES, type CurrencyDto, type PermissionDef, type Scope } from "@pos/shared";
import { useI18n } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { Checkbox, Input } from "@/ui/controls";
import { Badge } from "@/ui/layout";
import { limitFromDisplay, limitToDisplay } from "./limits";

export interface MatrixValue {
  key: string;
  limit: number | null;
  scope: Scope;
}

/** One row per permission, grouped by module. Limit and scope controls appear only where they apply. */
export function PermissionMatrix({
  value,
  onChange,
  baseCurrency,
  disabled,
}: {
  value: MatrixValue[];
  onChange(v: MatrixValue[]): void;
  baseCurrency: CurrencyDto | undefined;
  disabled?: boolean;
}) {
  const { t, locale, f } = useI18n();
  const byKey = useMemo(() => new Map(value.map((v) => [v.key, v])), [value]);
  const minor = baseCurrency?.minorUnits ?? 2;

  const set = (key: string, next: MatrixValue | null) => {
    const rest = value.filter((v) => v.key !== key);
    onChange(next ? [...rest, next] : rest);
  };

  const toggleModule = (defs: readonly PermissionDef[], on: boolean) => {
    const keys = new Set(defs.map((d) => d.key));
    const rest = value.filter((v) => !keys.has(v.key));
    onChange(on ? [...rest, ...defs.map((d) => byKey.get(d.key) ?? { key: d.key, limit: null, scope: "BRANCH" as Scope })] : rest);
  };

  const unit = (d: PermissionDef) =>
    d.limit === "percent" ? t.roles.limitUnits.percent : d.limit === "amount" ? (baseCurrency?.symbol ?? "") : t.roles.limitUnits.quantity;

  return (
    <div className="flex flex-col gap-5">
      {MODULES.map((m) => {
        const defs: readonly PermissionDef[] = PERMISSIONS.filter((d) => d.module === m);
        const on = defs.filter((d) => byKey.has(d.key)).length;
        return (
          <section key={m} className="overflow-hidden rounded-2xl border border-line">
            <header className="flex items-center justify-between bg-surface-2 px-4 py-2.5">
              <h3 className="text-sm font-semibold text-ink">
                {t.modules[m]} <span className="ms-1 font-normal text-ink-3">{f("{a}/{b}", { a: on, b: defs.length })}</span>
              </h3>
              {!disabled && (
                <div className="flex gap-1 text-xs">
                  <button type="button" className="rounded-md px-2 py-1 text-brand hover:bg-brand-soft" onClick={() => toggleModule(defs, true)}>
                    {t.roles.selectAll}
                  </button>
                  <button type="button" className="rounded-md px-2 py-1 text-ink-3 hover:bg-surface" onClick={() => toggleModule(defs, false)}>
                    {t.roles.clearAll}
                  </button>
                </div>
              )}
            </header>
            <ul className="divide-y divide-line">
              {defs.map((d) => {
                const v = byKey.get(d.key);
                return (
                  <li key={d.key} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5", v && "bg-brand-soft/40")}>
                    <Checkbox
                      checked={!!v}
                      onChange={(c) => !disabled && set(d.key, c ? { key: d.key, limit: null, scope: "BRANCH" } : null)}
                      label={
                        <span className="flex items-center gap-2">
                          {locale === "ar" ? d.ar : d.en}
                          {d.sensitive && (
                            <span title={t.roles.sensitive} className="text-warn">
                              <AlertTriangle className="size-3.5" />
                            </span>
                          )}
                          {d.phase > 0 && <Badge className="text-[10px]">{f(t.roles.phaseLater, { n: d.phase })}</Badge>}
                        </span>
                      }
                      className="min-w-56 flex-1"
                    />
                    {v && d.limit && (
                      <LimitInput
                        stored={v.limit}
                        unit={unit(d)}
                        disabled={disabled}
                        toDisplay={(n) => limitToDisplay(d.limit!, n, minor)}
                        fromDisplay={(s) => limitFromDisplay(d.limit!, s, minor)}
                        onChange={(limit) => set(d.key, { ...v, limit })}
                      />
                    )}
                    {v && d.scoped && (
                      <select
                        value={v.scope}
                        disabled={disabled}
                        onChange={(e) => set(d.key, { ...v, scope: e.target.value as Scope })}
                        aria-label={t.roles.scope}
                        className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink"
                      >
                        {SCOPES.map((s) => (
                          <option key={s} value={s}>
                            {t.roles.scopes[s]}
                          </option>
                        ))}
                      </select>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function LimitInput({
  stored,
  unit,
  disabled,
  toDisplay,
  fromDisplay,
  onChange,
}: {
  stored: number | null;
  unit: string;
  disabled?: boolean;
  toDisplay(n: number): string;
  fromDisplay(s: string): number | null;
  onChange(v: number | null): void;
}) {
  const { t } = useI18n();
  const unlimited = stored === null;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-ink-3">{t.roles.limit}</span>
      {!unlimited && (
        <div className="flex items-center gap-1">
          <Input
            key={stored}
            defaultValue={toDisplay(stored)}
            disabled={disabled}
            inputMode="decimal"
            dir="ltr"
            className="h-8 w-24 text-center text-xs"
            onBlur={(e) => {
              const n = fromDisplay(e.target.value);
              if (n === null) e.target.value = toDisplay(stored);
              else onChange(n);
            }}
          />
          <span className="text-ink-2">{unit}</span>
        </div>
      )}
      <Checkbox checked={unlimited} onChange={(c) => !disabled && onChange(c ? null : 0)} label={<span className="text-xs">{t.roles.noLimit}</span>} />
    </div>
  );
}
