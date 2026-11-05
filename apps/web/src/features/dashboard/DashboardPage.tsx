import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, DatabaseBackup, ShieldCheck, Sparkles, Store, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Badge, Card } from "@/ui/layout";
import { RateReminder } from "../rates/RatesPage";

interface BackupStatus {
  lastBackupAt: string | null;
  stale: boolean;
}

export function DashboardPage() {
  const { t, f, ago } = useI18n();
  const { me, can } = useSession();
  const backups = useQuery({ queryKey: ["backups"], queryFn: () => api.get<BackupStatus>("/system/backups"), enabled: can("system.backup") });

  const steps = [
    { to: "/roles", icon: <ShieldCheck className="size-5" />, text: t.dashboard.stepRoles, show: can("roles.manage") },
    { to: "/staff", icon: <Users className="size-5" />, text: t.dashboard.stepStaff, show: can("staff.manage") },
    { to: "/settings/branches", icon: <Store className="size-5" />, text: t.dashboard.stepBranch, show: can("branches.manage") },
  ].filter((s) => s.show);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">{f(t.dashboard.hello, { name: me.displayName })}</h1>
        <p className="mt-1 text-sm text-ink-2">{t.dashboard.subtitle}</p>
      </div>

      <RateReminder />

      <Card className="relative overflow-hidden p-6">
        <div aria-hidden className="absolute -end-16 -top-16 size-56 rounded-full bg-brand opacity-10 blur-2xl" />
        <div className="relative flex items-start gap-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand text-brand-ink">
            <Sparkles className="size-6" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-ink">{t.dashboard.phase0}</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-2">{t.dashboard.phase0Text}</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {steps.length > 0 && (
          <Card className="p-6 lg:col-span-2">
            <h2 className="mb-4 font-semibold text-ink">{t.dashboard.nextSteps}</h2>
            <ul className="flex flex-col gap-2">
              {steps.map((s) => (
                <li key={s.to}>
                  <Link to={s.to} className="group flex items-center gap-3 rounded-xl border border-line px-4 py-3 transition hover:border-brand hover:bg-brand-soft">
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
          <Card className="p-6">
            <div className="mb-3 flex items-center gap-2">
              <DatabaseBackup className="size-5 text-ink-3" />
              <h2 className="font-semibold text-ink">{t.dashboard.backup}</h2>
            </div>
            {backups.data &&
              (backups.data.lastBackupAt ? (
                <p className="text-sm text-ink-2">{f(t.dashboard.backupLast, { when: ago(backups.data.lastBackupAt) })}</p>
              ) : (
                <p className="text-sm text-ink-2">{t.dashboard.backupNone}</p>
              ))}
            {backups.data?.stale && (
              <Badge tone="warn" className="mt-3">
                {t.dashboard.backupStale}
              </Badge>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
