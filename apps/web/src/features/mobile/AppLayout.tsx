import type { ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { Home, Map as MapIcon, Menu, Route, ShoppingCart, UsersRound } from "lucide-react";
import type { PermissionKey } from "@pos/shared";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";

interface Tab {
  to: string;
  label: string;
  icon: ReactNode;
  anyOf?: PermissionKey[];
}

/**
 * The phone app: the same website, laid out like an app, with tabs along the bottom. What opens on
 * a phone and in the installed app. The full system with its sidebar stays one tap away in More.
 */
export function AppLayout() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const { can } = useSession();
  const i = "size-6";
  const tabs: Tab[] = [
    { to: "/app", label: t.mobile.home, icon: <Home className={i} /> },
    { to: "/app/sell", label: t.mobile.sell, icon: <ShoppingCart className={i} />, anyOf: ["sell"] },
    { to: "/app/customers", label: t.mobile.customers, icon: <UsersRound className={i} />, anyOf: ["customers.view"] },
    can("vans.track_self") ? { to: "/app/trip", label: t.mobile.trip, icon: <Route className={i} /> } : { to: "/app/map", label: t.mobile.map, icon: <MapIcon className={i} />, anyOf: ["vans.view_map"] },
    { to: "/app/more", label: t.mobile.more, icon: <Menu className={i} /> },
  ];
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] page-in" key={pathname}>
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]" aria-label={t.shell.menu}>
        <div className="mx-auto flex max-w-2xl">
          {tabs
            .filter((tab) => !tab.anyOf || tab.anyOf.some(can))
            .map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.to === "/app"}
                className={({ isActive }) => cn("flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition", isActive ? "text-brand" : "text-ink-3")}
              >
                {tab.icon}
                {tab.label}
              </NavLink>
            ))}
        </div>
      </nav>
    </div>
  );
}
