import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Laptop, LogOut } from "lucide-react";
import type { SessionDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button } from "@/ui/controls";
import { Badge, Card, PageHeader, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { ChangePasswordForm } from "../auth/ChangePasswordForm";

/** A readable device name from a user-agent string; good enough to recognise your own devices. */
function deviceName(ua: string): string {
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [browser, os].filter(Boolean).join(" · ") || ua.slice(0, 40) || "—";
}

export function AccountPage() {
  const { t, f, ago } = useI18n();
  const { me } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => api.get<SessionDto[]>("/auth/sessions") });
  const revoke = useMutation({
    mutationFn: (id: string) => api.del(`/auth/sessions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });

  return (
    <>
      <PageHeader title={t.account.title} subtitle={`${me.displayName} · @${me.username}`} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 font-semibold text-ink">{t.auth.changeTitle}</h2>
          <ChangePasswordForm onDone={() => toast("ok", t.auth.changed)} />
        </Card>
        <Card className="p-6">
          <h2 className="mb-4 font-semibold text-ink">{t.account.sessions}</h2>
          {sessions.isPending ? (
            <Spinner />
          ) : (
            <ul className="flex flex-col gap-2">
              {sessions.data?.map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3">
                  <Laptop className="size-5 text-ink-3" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-ink">{deviceName(s.userAgent)}</p>
                    <p className="text-xs text-ink-3">
                      <span dir="ltr">{s.ip}</span> · {f(t.account.started, { when: ago(s.createdAt) })}
                    </p>
                  </div>
                  {s.current ? (
                    <Badge tone="ok">{t.account.thisDevice}</Badge>
                  ) : (
                    <Button variant="ghost" size="sm" icon={<LogOut className="size-4 rtl:-scale-x-100" />} onClick={() => revoke.mutate(s.id)}>
                      {t.account.signOutDevice}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
