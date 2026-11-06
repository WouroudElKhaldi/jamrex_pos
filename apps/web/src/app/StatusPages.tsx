import { useEffect, useSyncExternalStore } from "react";
import { isRouteErrorResponse, useNavigate, useRouteError } from "react-router";
import { House, Lock, RotateCcw, ScanSearch, ServerOff, TriangleAlert, WifiOff } from "lucide-react";
import { ApiFailure } from "@/lib/api";
import { useI18n } from "@/i18n/i18n";
import { Button } from "@/ui/controls";
import { MessagePage } from "@/ui/MessagePage";

const icon = "size-14";

function HomeButton() {
  const { t } = useI18n();
  const navigate = useNavigate();
  return <Button icon={<House className="size-4" />} onClick={() => navigate("/")}>{t.status.home}</Button>;
}

export function NotFoundPage() {
  const { t } = useI18n();
  return <MessagePage framed mark={<ScanSearch className={icon} strokeWidth={1.6} aria-hidden />} code="404" title={t.status.notFoundTitle} body={t.status.notFoundBody}><HomeButton /></MessagePage>;
}

export function ForbiddenPage() {
  const { t } = useI18n();
  return <MessagePage framed mark={<Lock className={icon} strokeWidth={1.6} aria-hidden />} code="403" title={t.status.forbiddenTitle} body={t.status.forbiddenBody}><HomeButton /></MessagePage>;
}

const subscribe = (l: () => void) => {
  window.addEventListener("online", l);
  window.addEventListener("offline", l);
  return () => {
    window.removeEventListener("online", l);
    window.removeEventListener("offline", l);
  };
};
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);

/** The first load failed: no connection, the server not answering, or anything else. Picks itself up when the connection is back. */
export function LoadFailedPage({ error, retry }: { error: unknown; retry(): void }) {
  const { t, f } = useI18n();
  const online = useOnline();
  useEffect(() => {
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [retry]);
  const failure = error instanceof ApiFailure ? error : null;
  const unreachable = failure !== null && (failure.status === 0 || failure.status >= 500);
  const footnote = failure?.requestId ? f(t.status.reference, { id: failure.requestId }) : undefined;
  const again = <Button icon={<RotateCcw className="size-4" />} onClick={retry}>{t.app.retry}</Button>;
  if (!online) return <MessagePage mark={<WifiOff className={icon} strokeWidth={1.6} aria-hidden />} code={t.status.codeOffline} title={t.status.offlineTitle} body={t.status.offlineBody}>{again}</MessagePage>;
  if (unreachable) return <MessagePage mark={<ServerOff className={icon} strokeWidth={1.6} aria-hidden />} code="503" title={t.status.serverTitle} body={t.status.serverBody} footnote={footnote}>{again}</MessagePage>;
  return <MessagePage mark={<TriangleAlert className={icon} strokeWidth={1.6} aria-hidden />} code="500" title={t.status.errorTitle} body={t.status.errorBody} footnote={footnote}>{again}</MessagePage>;
}

const RELOAD_KEY = "pos.error-reload";

/** A page left open across an update asks for files that are gone: one reload brings the new version. At most once a minute, so a real bug shows this page instead of looping. */
function reloadOnce() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < 60_000) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  location.reload();
}

/** A page crashed while drawing. Never the error itself: a calm sentence and a way on. */
export function CrashPage({ framed }: { framed?: boolean }) {
  const { t } = useI18n();
  const error = useRouteError();
  const stale = error instanceof Error && /dynamically imported module|Importing a module script/i.test(error.message);
  useEffect(() => {
    console.error(error);
    if (stale) reloadOnce();
  }, [error, stale]);
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return (
    <MessagePage framed={framed} mark={<TriangleAlert className={icon} strokeWidth={1.6} aria-hidden />} code="500" title={t.status.errorTitle} body={t.status.errorBody}>
      <Button icon={<RotateCcw className="size-4" />} onClick={() => location.reload()}>{t.app.retry}</Button>
      <Button variant="secondary" icon={<House className="size-4" />} onClick={() => location.assign("/")}>{t.status.home}</Button>
    </MessagePage>
  );
}

/** A slim line while the connection is down, so nobody wonders why a page isn't updating. */
export function OfflineBar() {
  const { t } = useI18n();
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-warn px-3 py-1 text-xs font-medium text-white print:hidden">
      <WifiOff className="size-3.5" aria-hidden />
      {t.status.offlineBar}
    </div>
  );
}
