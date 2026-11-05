import type { ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import { useTheme } from "@/app/theme";

/** Centered card on a soft brand backdrop, for sign-in, password change and setup. */
export function AuthLayout({ title, subtitle, children, wide }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode; wide?: boolean }) {
  const { t, locale, setLocale } = useI18n();
  const [theme, toggle] = useTheme();
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div aria-hidden className="pointer-events-none absolute -top-40 start-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-brand opacity-[0.08] blur-3xl rtl:translate-x-1/2" />
      <div className="absolute end-4 top-4 flex gap-1">
        <button onClick={() => setLocale(locale === "ar" ? "en" : "ar")} className="rounded-lg px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-surface">
          {t.shell.language}
        </button>
        <button onClick={toggle} className="rounded-lg p-2 text-ink-2 hover:bg-surface" aria-label={t.shell.theme}>
          {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
      </div>
      <div className={`relative w-full animate-in ${wide ? "max-w-2xl" : "max-w-md"}`}>
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-brand text-2xl font-bold text-brand-ink shadow-lg">◆</div>
          <h1 className="text-2xl font-bold text-ink">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-ink-2">{subtitle}</p>}
        </div>
        <div className="rounded-3xl border border-line bg-surface p-6 shadow-[var(--shadow-card)] sm:p-8">{children}</div>
      </div>
    </div>
  );
}
