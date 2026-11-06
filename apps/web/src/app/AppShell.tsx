import { useState, type ReactNode } from "react";
import { NavLink, Outlet } from "react-router";
import {
  Banknote,
  Boxes,
  Building2,
  ChartColumn,
  Coins,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Store,
  Sun,
  TrendingUp,
  UserRound,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import type { PermissionKey } from "@pos/shared";
import { useI18n } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { useSession } from "./session";
import { useTheme } from "./theme";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  /** hidden unless the user holds one of these */
  anyOf?: PermissionKey[];
  soon?: boolean;
}

function useNav(): { title?: string; items: NavItem[] }[] {
  const { t } = useI18n();
  const i = "size-[18px]";
  return [
    {
      items: [
        { to: "/", label: t.nav.dashboard, icon: <LayoutDashboard className={i} /> },
        { to: "/sell", label: t.nav.sell, icon: <ShoppingCart className={i} />, anyOf: ["sell"] },
        { to: "/products", label: t.nav.products, icon: <Package className={i} />, anyOf: ["items.view"] },
        { to: "/inventory", label: t.nav.inventory, icon: <Boxes className={i} />, anyOf: ["stock.view"] },
        { to: "/cash", label: t.nav.cash, icon: <Banknote className={i} />, anyOf: ["drawer.open", "cash.expense", "cash.safe", "reports.cash"] },
        { to: "/payments", label: t.nav.payments, icon: <Receipt className={i} />, anyOf: ["cash.expense", "reports.cash"] },
        { to: "/rates", label: t.nav.rates, icon: <TrendingUp className={i} /> },
        { to: "/customers", label: t.nav.customers, icon: <UsersRound className={i} />, soon: true },
        { to: "/sales", label: t.nav.sales, icon: <ReceiptText className={i} />, anyOf: ["sales.view"] },
        { to: "/reports/day", label: t.nav.dayReport, icon: <ChartColumn className={i} />, anyOf: ["reports.sales"] },
      ],
    },
    {
      title: t.nav.staff,
      items: [
        { to: "/staff", label: t.nav.staff, icon: <Users className={i} />, anyOf: ["staff.view"] },
        { to: "/roles", label: t.nav.roles, icon: <ShieldCheck className={i} />, anyOf: ["staff.view", "roles.manage"] },
      ],
    },
    {
      title: t.nav.settings,
      items: [
        { to: "/settings/business", label: t.nav.business, icon: <Store className={i} />, anyOf: ["settings.manage"] },
        { to: "/settings/branches", label: t.nav.branches, icon: <Building2 className={i} />, anyOf: ["branches.manage"] },
        { to: "/settings/currencies", label: t.nav.currencies, icon: <Coins className={i} />, anyOf: ["settings.manage"] },
        { to: "/audit", label: t.nav.audit, icon: <ScrollText className={i} />, anyOf: ["audit.view"] },
      ],
    },
  ];
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t, pick } = useI18n();
  const { me, can } = useSession();
  const groups = useNav()
    .map((g) => ({ ...g, items: g.items.filter((it) => !it.anyOf || it.anyOf.some(can)) }))
    .filter((g) => g.items.length > 0);

  return (
    <nav className="flex h-full flex-col gap-6 overflow-y-auto px-3 py-5">
      <div className="flex items-center gap-3 px-3">
        <div className="grid size-10 place-items-center rounded-xl bg-brand text-lg font-bold text-brand-ink shadow-sm">
          {pick(me.business).trim().charAt(0)}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{pick(me.business)}</p>
          <p className="text-xs text-ink-3">{t.app.name}</p>
        </div>
      </div>
      {groups.map((g, gi) => (
        <div key={gi} className="flex flex-col gap-0.5">
          {g.title && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{g.title}</p>}
          {g.items.map((it) =>
            it.soon ? (
              <span key={it.to} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-ink-3" aria-disabled>
                {it.icon}
                <span className="flex-1">{it.label}</span>
                <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium">{t.nav.soon}</span>
              </span>
            ) : (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.to === "/"}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
                    isActive ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                  )
                }
              >
                {it.icon}
                {it.label}
              </NavLink>
            ),
          )}
        </div>
      ))}
    </nav>
  );
}

function TopBar({ onMenu }: { onMenu(): void }) {
  const { t, locale, setLocale, pick } = useI18n();
  const { me, switchBranch, signOut } = useSession();
  const [theme, toggleTheme] = useTheme();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/80 px-4 backdrop-blur lg:px-8">
      <button onClick={onMenu} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 lg:hidden" aria-label={t.shell.menu}>
        <Menu className="size-5" />
      </button>

      {me.branches.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <Building2 className="size-4 text-ink-3" aria-hidden />
          <span className="sr-only">{t.shell.branch}</span>
          <select
            value={me.branchId ?? ""}
            onChange={(e) => switchBranch(e.target.value)}
            className="rounded-lg bg-transparent py-1 pe-6 font-medium text-ink focus:outline-none"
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

      <div className="ms-auto flex items-center gap-1">
        <button
          onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
          className="rounded-lg px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-surface-2 hover:text-ink"
        >
          {t.shell.language}
        </button>
        <button onClick={toggleTheme} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={t.shell.theme}>
          {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
        <NavLink to="/account" className="ms-1 flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-2">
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
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-e border-line bg-surface lg:block">
        <Sidebar />
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72 bg-surface shadow-[var(--shadow-pop)] animate-in">
            <button onClick={() => setOpen(false)} className="absolute end-3 top-4 rounded-lg p-1.5 text-ink-3 hover:bg-surface-2" aria-label="close">
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setOpen(true)} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 lg:px-8 animate-in">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
