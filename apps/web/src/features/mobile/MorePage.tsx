import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Bell, BellOff, Download, History, Languages, LayoutDashboard, LogOut, Moon, Share, Sun, UserRound } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { useTheme } from "@/app/theme";
import { useErrorText } from "@/lib/errors";
import { preferFullSystem, useInstall, usePush } from "@/lib/pwa";
import { Button } from "@/ui/controls";
import { Alert, Card } from "@/ui/layout";
import { useToast } from "@/ui/toast";

/** Offers to install the app. Android and desktop have a button; an iPhone has to be told how. */
export function InstallCard() {
  const { t } = useI18n();
  const { canInstall, install, installed, ios } = useInstall();
  if (installed || (!canInstall && !ios)) return null;
  return (
    <Card className="flex items-start gap-3 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">{ios ? <Share className="size-5" /> : <Download className="size-5" />}</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{t.mobile.installTitle}</p>
        <p className="text-sm text-ink-3">{ios ? t.mobile.installIos : t.mobile.installHint}</p>
      </div>
      {canInstall && <Button onClick={() => void install()}>{t.mobile.install}</Button>}
    </Card>
  );
}

export function NotificationsCard({ onlyWhenOff = false }: { onlyWhenOff?: boolean }) {
  const { t, locale } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const { state, busy, enable, disable, test } = usePush(locale);
  const [failed, setFailed] = useState<string | null>(null);
  if (state === "unsupported" || (onlyWhenOff && state !== "off")) return null;
  const run = (fn: () => Promise<unknown>, done?: string) => {
    setFailed(null);
    fn().then(() => done && toast("ok", done)).catch((e: unknown) => setFailed(err.message(e)));
  };
  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">{state === "on" ? <Bell className="size-5" /> : <BellOff className="size-5" />}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{t.mobile.notifications}</p>
          <p className="text-sm text-ink-3">{state === "on" ? t.mobile.notificationsOn : state === "blocked" ? t.mobile.notificationsBlocked : state === "needs-install" ? t.mobile.notificationsInstall : t.mobile.notificationsHint}</p>
        </div>
        {state === "off" && <Button loading={busy} onClick={() => run(enable)}>{t.mobile.turnOn}</Button>}
      </div>
      {state === "on" && (
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" onClick={() => run(test, t.mobile.testSent)}>{t.mobile.sendTest}</Button>
          <Button variant="secondary" loading={busy} onClick={() => run(disable)}>{t.mobile.turnOff}</Button>
        </div>
      )}
      {failed && <div className="mt-3"><Alert>{failed}</Alert></div>}
    </Card>
  );
}

export function MorePage() {
  const { t, locale, setLocale } = useI18n();
  const { me, can, signOut } = useSession();
  const [theme, toggleTheme] = useTheme();
  const navigate = useNavigate();
  const row = "flex w-full items-center gap-3 px-4 py-3.5 text-start font-medium text-ink transition hover:bg-surface-2";
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink">{t.mobile.more}</h1>
      <InstallCard />
      <NotificationsCard />
      <Card className="divide-y divide-line">
        <Link to="/account" className={row}><UserRound className="size-5 text-ink-3" />{me.displayName}</Link>
        {can("sales.view") && <Link to="/app/history" className={row}><History className="size-5 text-ink-3" />{t.mobile.history}</Link>}
        <button className={row} onClick={() => setLocale(locale === "ar" ? "en" : "ar")}><Languages className="size-5 text-ink-3" />{t.shell.language}</button>
        <button className={row} onClick={toggleTheme}>{theme === "dark" ? <Sun className="size-5 text-ink-3" /> : <Moon className="size-5 text-ink-3" />}{t.shell.theme}</button>
        <button className={row} onClick={() => { preferFullSystem(true); void navigate("/"); }}><LayoutDashboard className="size-5 text-ink-3" />{t.mobile.fullSystem}</button>
        <button className={`${row} text-danger`} onClick={() => void signOut()}><LogOut className="size-5 rtl:-scale-x-100" />{t.shell.signOut}</button>
      </Card>
    </div>
  );
}
