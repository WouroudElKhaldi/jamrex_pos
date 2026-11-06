import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Banknote, ChartColumn, DatabaseBackup, PackagePlus, ShieldCheck, ShoppingCart, Store, TriangleAlert, Users, Wallet } from "lucide-react";
import type { DayReportDto, Page, PayableRowDto, StockLevelDto, StockValueDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Badge, Card } from "@/ui/layout";
import { CountUp } from "@/lib/motion";
import { RateReminder } from "../rates/RatesPage";
import { itemLabel } from "../inventory/shared";
import { usePlaceName, usePlaces } from "../finance/shared";

interface BackupStatus {
  lastBackupAt: string | null;
  stale: boolean;
}

const localDay = (offset = 0) => new Intl.DateTimeFormat("en-CA").format(new Date(Date.now() + offset * 86_400_000));

/**
 * The first screen: how today is going (for whoever may see it), what needs attention, and the
 * things people do most, one tap away. Every block appears only with the rights behind it.
 */
export function DashboardPage() {
  const { t, f, locale } = useI18n();
  const { me, can } = useSession();
  const seesSales = can("reports.sales");
  const today = useQuery({ queryKey: ["day-report", localDay()], queryFn: () => api.get<DayReportDto>(`/reports/day?date=${localDay()}`), enabled: seesSales, refetchInterval: 60_000 });
  const yesterday = useQuery({ queryKey: ["day-report", localDay(-1)], queryFn: () => api.get<DayReportDto>(`/reports/day?date=${localDay(-1)}`), enabled: seesSales, staleTime: 600_000 });
  const dateText = new Intl.DateTimeFormat(locale === "ar" ? "ar-LB-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">{f(t.dashboard.hello, { name: me.displayName })}</h1>
        <p className="mt-1 text-sm text-ink-2">{dateText}</p>
      </div>

      <RateReminder />
      <QuickActions />

      {seesSales && today.data && <TodayTiles day={today.data} yesterday={yesterday.data} showMargin={can("reports.margin")} />}

      <div className="grid gap-6 lg:grid-cols-3">
        {seesSales && today.data && (
          <Card className="p-5 lg:col-span-2">
            <h2 className="mb-4 font-semibold text-ink">{t.dashboard.byHour}</h2>
            <HourChart hours={today.data.byHour} />
          </Card>
        )}
        {seesSales && today.data && <TopItems day={today.data} />}
        {can("stock.view") && <Attention />}
        {(can("items.cost_view") || can("suppliers.manage") || can("supplier.pay")) && <Worth />}
        {(can("reports.cash") || can("cash.safe")) && today.data && <CashToday day={today.data} />}
        {seesSales && today.data && <OpenShifts day={today.data} />}
        <SetupAndBackup />
      </div>
    </div>
  );
}

function QuickActions() {
  const { t } = useI18n();
  const { can } = useSession();
  const actions = [
    { to: "/sell", icon: <ShoppingCart className="size-5" />, label: t.dashboard.actSell, show: can("sell"), primary: true },
    { to: "/cash", icon: <Banknote className="size-5" />, label: t.dashboard.actDrawer, show: can("drawer.open") },
    { to: "/inventory/receipts", icon: <PackagePlus className="size-5" />, label: t.dashboard.actReceive, show: can("stock.receive") },
    { to: "/payments", icon: <ArrowUpRight className="size-5" />, label: t.dashboard.actPay, show: can("cash.expense") },
    { to: "/finance/income", icon: <ArrowDownLeft className="size-5" />, label: t.dashboard.actIncome, show: can("drawer.open") || can("cash.safe") || can("cash.pay_other") },
    { to: "/reports/day", icon: <ChartColumn className="size-5" />, label: t.dashboard.actDayReport, show: can("reports.sales") },
  ].filter((a) => a.show);
  if (actions.length === 0) return null;
  return (
    <nav aria-label={t.dashboard.quick} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {actions.map((a) => (
        <Link
          key={a.to}
          to={a.to}
          className={cn(
            "flex flex-col items-start gap-2 rounded-2xl border p-4 text-sm font-medium transition",
            a.primary ? "border-brand bg-brand text-brand-ink hover:opacity-90" : "border-line bg-surface text-ink hover:border-brand hover:bg-brand-soft",
          )}
        >
          <span className={a.primary ? "" : "text-brand"}>{a.icon}</span>
          {a.label}
        </Link>
      ))}
    </nav>
  );
}

function TodayTiles({ day, yesterday, showMargin }: { day: DayReportDto; yesterday: DayReportDto | undefined; showMargin: boolean }) {
  const { t, f, number } = useI18n();
  const money = useMoney();
  const s = day.sales;
  const prev = yesterday?.sales.net;
  const change =
    prev === undefined ? null : prev === 0 ? (s.net === 0 ? t.dashboard.sameAsYesterday : t.dashboard.noYesterday) : s.net === prev ? t.dashboard.sameAsYesterday : f(t.dashboard.vsYesterday, { p: `⁦${s.net > prev ? "+" : ""}${(((s.net - prev) / prev) * 100).toFixed(0)}%⁩` });
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", showMargin ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
      <Tile label={t.dashboard.netSales} value={<CountUp value={s.net} format={money.format} />} hint={change} strong />
      <Tile label={t.dashboard.receipts} value={<CountUp value={s.count} format={number} />} />
      <Tile label={t.dashboard.avgBasket} value={<CountUp value={s.averageBasket} format={money.format} />} />
      <Tile label={t.dashboard.returnsToday} value={<CountUp value={s.returns.total} format={money.format} />} hint={s.returns.count ? number(s.returns.count) : undefined} tone={s.returns.total ? "danger" : undefined} />
      {showMargin && <Tile label={t.dashboard.marginToday} value={<CountUp value={s.grossMargin} format={money.format} />} hint={s.net ? `${((s.grossMargin / s.net) * 100).toFixed(1)}%` : undefined} tone="ok" />}
    </div>
  );
}

function Tile({ label, value, hint, tone, strong }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "ok" | "danger"; strong?: boolean }) {
  return (
    <Card className={cn("p-4", strong && "border-brand")}>
      <p className="text-xs text-ink-3">{label}</p>
      <p className={cn("mt-1 font-semibold tabular-nums", strong ? "text-2xl" : "text-xl", tone === "ok" ? "text-ok" : tone === "danger" ? "text-danger" : "text-ink")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
    </Card>
  );
}

/** One series (sales per hour): thin bars on a shared baseline, a tooltip per hour, a table for screen readers. */
function HourChart({ hours }: { hours: DayReportDto["byHour"] }) {
  const { t, f, number } = useI18n();
  const money = useMoney();
  const [hover, setHover] = useState<number | null>(null);
  if (hours.length === 0) return <p className="py-10 text-center text-sm text-ink-3">{t.dashboard.noSalesYet}</p>;
  const first = Math.min(8, ...hours.map((h) => h.hour));
  const last = Math.max(new Date().getHours(), 20, ...hours.map((h) => h.hour));
  const slots = Array.from({ length: last - first + 1 }, (_, i) => hours.find((h) => h.hour === first + i) ?? { hour: first + i, count: 0, total: 0 });
  const max = Math.max(...slots.map((s) => s.total), 1);
  const tip = (s: (typeof slots)[number]) => f(t.dashboard.hourTip, { h: number(s.hour), n: number(s.count), total: money.format(s.total) });
  return (
    <div>
      <div className="relative flex h-44 items-end gap-0.5 border-b border-line" dir="ltr" onMouseLeave={() => setHover(null)}>
        {slots.map((s) => (
          <div key={s.hour} className="relative flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(s.hour)} aria-hidden>
            <div className={cn("grow-up w-full max-w-6 rounded-t-[4px] transition-colors", hover === s.hour ? "bg-brand" : "bg-brand/70")} style={{ height: s.total ? `max(${(s.total / max) * 100}%, 3px)` : 0, animationDelay: `${s.hour * 18}ms` }} />
            {hover === s.hour && (
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink shadow-[var(--shadow-pop)]" dir="auto">
                {tip(s)}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 text-[10px] tabular-nums text-ink-3" dir="ltr" aria-hidden>
        {slots.map((s) => (
          <span key={s.hour} className="flex-1 text-center">{s.hour % 2 === 0 ? s.hour : ""}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{t.dashboard.byHour}</caption>
        <tbody>
          {slots.filter((s) => s.count).map((s) => (
            <tr key={s.hour}>
              <th scope="row">{t.dashboard.hour} {s.hour}</th>
              <td>{number(s.count)}</td>
              <td>{money.format(s.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopItems({ day }: { day: DayReportDto }) {
  const { t, locale, number } = useI18n();
  const money = useMoney();
  const top = day.topItems.slice(0, 5);
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-ink">{t.dashboard.topToday}</h2>
        <Link to="/reports/best-sellers" className="text-xs font-medium text-brand hover:underline">{t.dashboard.seeAll}</Link>
      </div>
      {top.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-3">{t.dashboard.noSalesYet}</p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {top.map((it, i) => (
            <li key={it.itemId} className="flex items-center gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-2 text-xs font-bold tabular-nums text-ink-2">{number(i + 1)}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{locale === "ar" ? it.nameAr : it.nameEn}</span>
              <span className="text-xs tabular-nums text-ink-3">× {number(it.qtyBase)}</span>
              <span className="w-20 text-end text-sm font-semibold tabular-nums text-ink">{money.format(it.amount)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Attention() {
  const { t, locale } = useI18n();
  const { me } = useSession();
  const fetchAlert = (alert: "OUT" | "LOW") => api.get<Page<StockLevelDto>>(`/stock?alert=${alert}&limit=5`);
  const out = useQuery({ queryKey: ["stock-alert", "OUT", me.branchId], queryFn: () => fetchAlert("OUT") });
  const low = useQuery({ queryKey: ["stock-alert", "LOW", me.branchId], queryFn: () => fetchAlert("LOW") });
  const rows = [...(out.data?.items ?? []).map((r) => ({ r, tone: "danger" as const, label: t.dashboard.outOfStock })), ...(low.data?.items ?? []).map((r) => ({ r, tone: "warn" as const, label: t.dashboard.lowStock }))].slice(0, 6);
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold text-ink">
          <TriangleAlert className="size-4 text-warn" aria-hidden />
          {t.dashboard.attention}
        </h2>
        <Link to="/inventory/low" className="text-xs font-medium text-brand hover:underline">{t.dashboard.seeAll}</Link>
      </div>
      {out.isPending || low.isPending ? null : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-3">{t.dashboard.allGood}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map(({ r, tone, label }) => (
            <li key={r.item.id} className="flex items-center gap-3 text-sm">
              <Badge tone={tone}>{label}</Badge>
              <span className="min-w-0 flex-1 truncate text-ink">{itemLabel(r.item, locale)}</span>
              <span className="tabular-nums text-ink-3">{r.total}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function CashToday({ day }: { day: DayReportDto }) {
  const { t } = useI18n();
  const money = useMoney();
  const entries = Object.entries(day.cash);
  return (
    <Card className="flex flex-col p-5">
      <h2 className="flex items-center gap-2 font-semibold text-ink">
        <Wallet className="size-4 text-ink-3" aria-hidden />
        {t.dashboard.cashToday}
      </h2>
      <p className="mb-3 text-xs text-ink-3">{t.dashboard.cashHint}</p>
      <dl className="flex flex-col gap-2">
        {(entries.length ? entries : money.currencies.filter((c) => c.active).map((c) => [c.code, { net: 0 }] as const)).map(([cur, c]) => (
          <div key={cur} className="flex items-baseline justify-between">
            <dt className="text-sm text-ink-3">{cur}</dt>
            <dd className={cn("text-lg font-semibold tabular-nums", c.net < 0 ? "text-danger" : "text-ink")}><CountUp value={c.net} format={(n) => money.format(n, cur)} /></dd>
          </div>
        ))}
      </dl>
      <Link to="/finance/accounts" className="mt-auto pt-3 text-xs font-medium text-brand hover:underline">{t.dashboard.seeAll}</Link>
    </Card>
  );
}

function OpenShifts({ day }: { day: DayReportDto }) {
  const { t, ago } = useI18n();
  const places = usePlaces();
  const placeName = usePlaceName(places.data);
  const open = day.shifts.filter((s) => s.status === "OPEN");
  return (
    <Card className="flex flex-col p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-ink">
        <Banknote className="size-4 text-ink-3" aria-hidden />
        {t.dashboard.openShifts}
      </h2>
      {open.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">{t.dashboard.noOpenShifts}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {open.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-ink">
                {placeName(s.cashPlaceId)} · {s.employeeName}
              </span>
              <span className="text-xs text-ink-3">{ago(s.openedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Setup steps (until done) and the backup status, for the people who look after those. */
function SetupAndBackup() {
  const { t, f, ago } = useI18n();
  const { can } = useSession();
  const backups = useQuery({ queryKey: ["backups"], queryFn: () => api.get<BackupStatus>("/system/backups"), enabled: can("system.backup") });
  const steps = [
    { to: "/roles", icon: <ShieldCheck className="size-5" />, text: t.dashboard.stepRoles, show: can("roles.manage") },
    { to: "/staff", icon: <Users className="size-5" />, text: t.dashboard.stepStaff, show: can("staff.manage") },
    { to: "/settings/branches", icon: <Store className="size-5" />, text: t.dashboard.stepBranch, show: can("branches.manage") },
  ].filter((s) => s.show);
  return (
    <>
      {steps.length > 0 && (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-ink">{t.dashboard.nextSteps}</h2>
          <ul className="flex flex-col gap-2">
            {steps.map((s) => (
              <li key={s.to}>
                <Link to={s.to} className="group flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 transition hover:border-brand hover:bg-brand-soft">
                  <span className="text-brand">{s.icon}</span>
                  <span className="flex-1 text-sm font-medium text-ink">{s.text}</span>
                  <ArrowUpRight className="size-4 text-ink-3 transition group-hover:text-brand rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {can("system.backup") && (
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <DatabaseBackup className="size-5 text-ink-3" />
            <h2 className="font-semibold text-ink">{t.dashboard.backup}</h2>
          </div>
          {backups.data && <p className="text-sm text-ink-2">{backups.data.lastBackupAt ? f(t.dashboard.backupLast, { when: ago(backups.data.lastBackupAt) }) : t.dashboard.backupNone}</p>}
          {backups.data?.stale && (
            <Badge tone="warn" className="mt-3">
              {t.dashboard.backupStale}
            </Badge>
          )}
        </Card>
      )}
    </>
  );
}

/** What the stock is worth at cost, and what we owe suppliers (overdue in red). */
function Worth() {
  const { t, f, number } = useI18n();
  const { can, me } = useSession();
  const money = useMoney();
  const value = useQuery({ queryKey: ["stock-value", me.branchId], queryFn: () => api.get<StockValueDto>("/stock/value"), enabled: can("items.cost_view") });
  const owe = useQuery({ queryKey: ["suppliers", "payables"], queryFn: () => api.get<PayableRowDto[]>("/suppliers/payables"), enabled: can("suppliers.manage") || can("supplier.pay") });
  const total = owe.data?.reduce((n, r) => n + r.balance, 0) ?? 0;
  const overdue = owe.data?.reduce((n, r) => n + r.overdue, 0) ?? 0;
  return (
    <Card className="flex flex-col gap-4 p-5">
      {value.data && (
        <Link to="/inventory" className="group">
          <p className="text-xs text-ink-3">{t.dashboard.stockValue}</p>
          <p className="text-2xl font-semibold tabular-nums text-ink group-hover:text-brand"><CountUp value={Math.round(value.data.valueMilli / 1000)} format={money.format} /></p>
          <p className="text-xs text-ink-3">
            {f(t.dashboard.stockUnits, { n: number(value.data.units) })}
            {value.data.missingCost > 0 && <span className="text-warn"> · {f(t.dashboard.noCostItems, { n: number(value.data.missingCost) })}</span>}
          </p>
        </Link>
      )}
      {owe.data && (
        <Link to="/payables" className="group border-t border-line pt-4 first:border-t-0 first:pt-0">
          <p className="text-xs text-ink-3">{t.payables.total}</p>
          <p className="text-2xl font-semibold tabular-nums text-ink group-hover:text-brand"><CountUp value={total} format={money.format} /></p>
          {overdue > 0 && <p className="text-xs font-medium text-danger">{t.payables.overdue}: {money.format(overdue)}</p>}
        </Link>
      )}
    </Card>
  );
}
