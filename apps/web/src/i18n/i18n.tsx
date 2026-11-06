import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Locale } from "@pos/shared";
import { ar, type Dict } from "./ar";
import { en } from "./en";

const DICTS: Record<Locale, Dict> = { ar, en };
const STORAGE_KEY = "pos.locale";

interface I18n {
  locale: Locale;
  dir: "rtl" | "ltr";
  t: Dict;
  setLocale(l: Locale): void;
  /** fills {placeholders} */
  f(template: string, vars: Record<string, string | number>): string;
  /** local name of a bilingual record */
  pick<T extends { nameAr: string; nameEn: string }>(r: T): string;
  number(n: number, opts?: Intl.NumberFormatOptions): string;
  dateTime(iso: string): string;
  /** the date alone */
  day(iso: string): string;
  ago(iso: string): string;
}

const Ctx = createContext<I18n | null>(null);

function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved === "en" || saved === "ar" ? saved : "ar";
}

export function I18nProvider({ children, digits = "latn" }: { children: ReactNode; digits?: "latn" | "arab" }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const dir = locale === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  const setLocale = useCallback((l: Locale) => {
    localStorage.setItem(STORAGE_KEY, l);
    setLocaleState(l);
  }, []);

  const value = useMemo<I18n>(() => {
    // Dates follow the language. Numbers never do: money is always 1,300,000 and 12.50 (comma groups,
    // point decimals) as on Lebanese price tags; ar-LB would print 5.000, which reads like a price.
    // Arabic-Indic digits (٠-٩) are a business setting.
    const tag = `${locale === "ar" ? "ar-LB" : "en-GB"}-u-nu-${digits}`;
    const numTag = digits === "arab" ? "ar-u-nu-arab" : "en-US";
    const num = (n: number, opts?: Intl.NumberFormatOptions) => new Intl.NumberFormat(numTag, opts).format(n);
    const f = (template: string, vars: Record<string, string | number>) =>
      template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
    const t = DICTS[locale];
    return {
      locale,
      dir,
      t,
      setLocale,
      f,
      pick: (r) => (locale === "ar" ? r.nameAr : r.nameEn) || r.nameEn || r.nameAr,
      number: num,
      dateTime: (iso) => new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)),
      day: (iso) => new Intl.DateTimeFormat(tag, { dateStyle: "medium" }).format(new Date(iso)),
      ago: (iso) => {
        const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
        if (mins < 1) return t.time.justNow;
        if (mins < 60) return f(t.time.minutesAgo, { n: num(mins) });
        if (mins < 48 * 60) return f(t.time.hoursAgo, { n: num(Math.round(mins / 60)) });
        return f(t.time.daysAgo, { n: num(Math.round(mins / 1440)) });
      },
    };
  }, [locale, dir, digits, setLocale]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside I18nProvider");
  return v;
}
