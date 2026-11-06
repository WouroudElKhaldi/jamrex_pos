import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useNav } from "./nav";
import { Building2, ChevronDown, LogOut, Moon, Smartphone, Sun, UserRound } from "lucide-react";
import { preferFullSystem } from "@/lib/pwa";
import { useI18n } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { useSession } from "./session";
import { useAppearance, useTheme } from "./theme";

const COLLAPSED_KEY = "pos.nav.collapsed";

/** The menu. `rail` is the narrow-screen form: icons only, one tap away, never hidden. */
function Sidebar({ rail = false }: { rail?: boolean }) {
  const { t, f, pick } = useI18n();
  const { me, can } = useSession();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]") as string[]));
  const toggle = (key: string) =>
    setCollapsed((c) => {
      const next = new Set(c);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      return next;
    });

  // a section disappears when the person can use nothing in it (pages still to come don't count)
  const sections = useNav()
    .map((sct) => ({ ...sct, items: sct.items.filter((it) => (it.soon ? true : !it.anyOf || it.anyOf.some(can))) }))
    .filter((sct) => sct.items.some((it) => !it.soon));
  // only the closest match lights up: /inventory/receipts is Receipts, not Stock levels as well
  const matches = (to: string) => (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`));
  const current = sections.flatMap((sct) => sct.items).filter((it) => !it.soon && matches(it.to)).reduce((best, it) => (it.to.length > best.length ? it.to : best), "");
  const isActive = (to: string) => to === current;

  return (
    <nav className={cn("flex h-full flex-col gap-1 overflow-y-auto py-5", rail ? "px-2" : "px-3")}>
      <div className={cn("mb-4 flex items-center gap-3", rail ? "justify-center" : "px-3")}>
        {me.business.logo ? (
          <img src={me.business.logo} alt="" className="size-10 shrink-0 rounded-xl border border-line bg-white object-contain p-0.5 shadow-sm" />
        ) : (
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-lg font-bold text-brand-ink shadow-sm">
            {pick(me.business).trim().charAt(0)}
          </div>
        )}
        <div className={cn("min-w-0", rail && "sr-only")}>
          <p className="truncate font-semibold text-ink">{pick(me.business)}</p>
          <p className="text-xs text-ink-3">{t.app.name}</p>
        </div>
      </div>
      {sections.map((sct) => {
        const holdsCurrent = sct.items.some((it) => !it.soon && isActive(it.to));
        const open = rail || holdsCurrent || !collapsed.has(sct.key);
        if (rail)
          return (
            <div key={sct.key} className="flex flex-col items-center gap-1 border-t border-line pt-2 pb-1 first-of-type:border-t-0">
              {sct.items
                .filter((it) => !it.soon)
                .map((it) => (
                  <NavLink
                    key={it.to}
                    to={it.to}
                    end
                    title={it.label}
                    aria-label={it.label}
                    className={cn("grid size-10 place-items-center rounded-xl transition", isActive(it.to) ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
                  >
                    {it.icon}
                  </NavLink>
                ))}
            </div>
          );
        return (
          <div key={sct.key} className="pb-2">
            <button
              type="button"
              onClick={() => toggle(sct.key)}
              aria-expanded={open}
              className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3 hover:text-ink-2"
            >
              {sct.title}
              <ChevronDown className={cn("size-3.5 transition-transform duration-300 ease-out", !open && "-rotate-90 rtl:rotate-90")} />
            </button>
            {/* rows grow from 0fr to 1fr, so the section slides open to its own height */}
            <div className={cn("mt-0.5 grid transition-[grid-template-rows,opacity] duration-300 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!open}>
              <div className="flex min-h-0 flex-col gap-0.5 overflow-hidden">
            {sct.items.map((it) =>
                it.soon ? (
                  <span key={it.to} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm text-ink-3/80" aria-disabled title={f(t.menu.phase, { n: it.soon })}>
                    {it.icon}
                    <span className="flex-1">{it.label}</span>
                    <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium">{it.soon === 1 ? t.nav.soon : f(t.menu.phase, { n: it.soon })}</span>
                  </span>
                ) : (
                  <NavLink
                    key={it.to}
                    to={it.to}
                    end
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-medium transition",
                      isActive(it.to) ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    {it.icon}
                    {it.label}
                  </NavLink>
                ),
              )}
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function TopBar() {
  const { t, locale, setLocale, pick } = useI18n();
  const { me, switchBranch, signOut } = useSession();
  const [theme, toggleTheme] = useTheme();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-1 border-b border-line bg-surface/80 px-2 backdrop-blur sm:gap-3 sm:px-4 lg:px-5">
      {me.branches.length > 0 && (
        <label className="flex min-w-0 items-center gap-2 text-sm">
          <Building2 className="hidden size-4 shrink-0 text-ink-3 sm:block" aria-hidden />
          <span className="sr-only">{t.shell.branch}</span>
          <select
            value={me.branchId ?? ""}
            onChange={(e) => switchBranch(e.target.value)}
            className="w-full min-w-0 truncate rounded-lg bg-transparent py-1 font-medium text-ink focus:outline-none sm:pe-6"
            disabled={me.branches.length < 2}
          >
            {me.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {pick(b)}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="ms-auto flex shrink-0 items-center sm:gap-1">
        <NavLink to="/app" onClick={() => preferFullSystem(false)} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink md:hidden" aria-label={t.mobile.openApp} title={t.mobile.openApp}>
          <Smartphone className="size-5" />
        </NavLink>
        <button
          onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
          className="rounded-lg px-1.5 py-2 text-sm font-semibold text-ink-2 sm:px-3 hover:bg-surface-2 hover:text-ink"
        >
          {t.shell.language}
        </button>
        <button onClick={toggleTheme} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={t.shell.theme}>
          {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
        <NavLink to="/account" className="flex items-center gap-2 rounded-xl px-1 py-1.5 sm:ms-1 sm:px-2 hover:bg-surface-2">
          <span className="grid size-8 place-items-center rounded-full bg-brand-soft text-brand">
            <UserRound className="size-4" />
          </span>
          <span className="hidden text-sm font-medium text-ink sm:block">{me.displayName}</span>
        </NavLink>
        <button onClick={() => void signOut()} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-danger" aria-label={t.shell.signOut} title={t.shell.signOut}>
          <LogOut className="size-5 rtl:-scale-x-100" />
        </button>
      </div>
    </header>
  );
}

export function AppShell() {
  const { compactMenu } = useAppearance();
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-dvh">
      {/* always on screen: the full menu from tablet width up, an icon rail on phones */}
      <aside className={cn("sticky top-0 h-dvh w-16 shrink-0 border-e border-line bg-surface transition-[width] duration-300 ease-out", !compactMenu && "md:w-64")}>
        <div className={cn("h-full", !compactMenu && "md:hidden")}>
          <Sidebar rail />
        </div>
        {!compactMenu && (
          <div className="hidden h-full md:block">
            <Sidebar />
          </div>
        )}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        {/* keyed by page, so every move to another page fades in (not query changes like ?new=1) */}
        <main key={pathname} className="w-full min-w-0 flex-1 px-3 py-4 sm:px-4 lg:px-5 page-in">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
