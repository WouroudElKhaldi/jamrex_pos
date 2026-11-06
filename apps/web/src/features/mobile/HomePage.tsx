import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Banknote, ChevronLeft, History, Lock, Map as MapIcon, Package, ShoppingCart, Truck, Wallet } from "lucide-react";
import type { CashPlaceDto, DayReportDto, MyDayDto, MyStockDto, ReceivableRowDto, ShiftDto, TrackingMeDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button } from "@/ui/controls";
import { Alert, Card } from "@/ui/layout";
import { CountSheet } from "../cash/CashSheets";
import { InstallCard, NotificationsCard } from "./MorePage";

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-ink">{value}</p>
    </Card>
  );
}

function Row({ to, icon, title, hint }: { to: string; icon: ReactNode; title: string; hint?: string }) {
  return (
    <Link to={to} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{title}</span>
        {hint && <span className="block truncate text-sm text-ink-3">{hint}</span>}
      </span>
      <ChevronLeft className="size-5 text-ink-3 ltr:rotate-180" />
    </Link>
  );
}

/** Today at a glance. Each block shows only for people allowed to see it. */
export function HomePage() {
  const { t, f, pick, number } = useI18n();
  const { me, can } = useSession();
  const money = useMoney();
  const today = new Intl.DateTimeFormat("en-CA").format(new Date());
  const [count, setCount] = useState<"open" | "close" | null>(null);

  const myDay = useQuery({ queryKey: ["my-day"], queryFn: () => api.get<MyDayDto>("/sales/my-day"), enabled: can("sell"), refetchInterval: 60_000 });
  const myStock = useQuery({ queryKey: ["my-stock"], queryFn: () => api.get<MyStockDto>("/sales/my-stock"), enabled: can("sell") });
  const shift = useQuery({ queryKey: ["shift", me.id], queryFn: () => api.get<ShiftDto | null>("/cash/shift"), enabled: can("sell") });
  const places = useQuery({ queryKey: ["cash-places", me.branchId], queryFn: () => api.get<CashPlaceDto[]>("/cash/places"), enabled: can("drawer.open") });
  const report = useQuery({ queryKey: ["day-report", today], queryFn: () => api.get<DayReportDto>(`/reports/day?date=${today}`), enabled: can("reports.sales"), refetchInterval: 60_000 });
  const owed = useQuery({ queryKey: ["customers", "receivables"], queryFn: () => api.get<ReceivableRowDto[]>("/customers/receivables"), enabled: can("customers.view") });
  const trip = useQuery({ queryKey: ["vans", "me"], queryFn: () => api.get<TrackingMeDto>("/vans/tracking/me"), enabled: can("vans.track_self") });

  const drawers = places.data?.filter((p) => p.kind === "DRAWER" && p.active) ?? [];
  const totalOwed = owed.data?.reduce((n, r) => n + r.balance, 0) ?? 0;
  const carrying = Object.values(myStock.data?.levels ?? {}).reduce((n, l) => n + l.sealed + l.loose, 0);
  const place = myStock.data?.location;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-sm text-ink-3">{pick(me.business)}</p>
        <h1 className="text-2xl font-bold text-ink">{f(t.mobile.hello, { name: me.displayName })}</h1>
      </header>

      {can("sell") && shift.isSuccess && (
        <Card className="flex items-center gap-3 p-4">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">{shift.data ? <Banknote className="size-5" /> : <Lock className="size-5" />}</span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{shift.data ? t.mobile.drawerOpen : t.cash.noShift}</p>
            {!shift.data && <p className="text-sm text-ink-3">{t.mobile.drawerClosedHint}</p>}
          </div>
          {can("drawer.open") && !shift.data && drawers.length > 0 && <Button onClick={() => setCount("open")}>{t.cash.openShift}</Button>}
          {can("drawer.close") && shift.data && <Button variant="secondary" onClick={() => setCount("close")}>{t.mobile.closeDrawer}</Button>}
        </Card>
      )}
      {can("sell") && shift.isSuccess && !shift.data && can("drawer.open") && places.isSuccess && drawers.length === 0 && <Alert tone="warn">{t.mobile.noDrawer}</Alert>}

      {can("sell") && myDay.data && (
        <div className="grid grid-cols-2 gap-3">
          <Stat label={t.mobile.mySales} value={money.format(myDay.data.total - myDay.data.returns)} />
          <Stat label={t.mobile.receipts} value={number(myDay.data.sales)} />
          <Stat label={t.mobile.onCredit} value={money.format(myDay.data.onCredit)} />
          <Stat label={t.mobile.collected} value={money.format(myDay.data.collected)} />
        </div>
      )}
      {can("reports.sales") && report.data && <Stat label={t.mobile.shopToday} value={money.format(report.data.sales.net)} />}

      <Card className="divide-y divide-line">
        {can("sell") && <Row to="/app/sell" icon={<ShoppingCart className="size-5" />} title={t.mobile.newSale} hint={place ? pick(place) : undefined} />}
        {can("sell") && place?.kind === "VAN" && <Row to="/app/sell" icon={<Package className="size-5" />} title={t.mobile.vanStock} hint={f(t.mobile.units, { n: number(carrying) })} />}
        {can("customers.view") && <Row to="/app/customers" icon={<Wallet className="size-5" />} title={t.mobile.debts} hint={money.format(totalOwed)} />}
        {can("sales.view") && <Row to="/app/history" icon={<History className="size-5" />} title={t.mobile.history} />}
        {can("vans.track_self") && <Row to="/app/trip" icon={<Truck className="size-5" />} title={trip.data?.openTrip ? t.mobile.onTrip : t.mobile.startTrip} />}
        {can("vans.view_map") && <Row to="/app/map" icon={<MapIcon className="size-5" />} title={t.mobile.map} />}
      </Card>

      <InstallCard />
      <NotificationsCard onlyWhenOff />
      {count && <CountSheet mode={count} shift={shift.data ?? undefined} drawers={drawers} onClose={() => setCount(null)} />}
    </div>
  );
}
