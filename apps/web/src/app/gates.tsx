import type { ReactNode } from "react";
import { Navigate, Outlet } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type { PermissionKey, SetupStatus } from "@pos/shared";
import { api } from "@/lib/api";
import { Alert, Spinner } from "@/ui/layout";
import { Button } from "@/ui/controls";
import { useI18n } from "@/i18n/i18n";
import { useErrorText } from "@/lib/errors";
import { SessionProvider, isUnauthenticated, needsPasswordChange, useMeQuery, useSession } from "./session";

export const setupQuery = { queryKey: ["setup"], queryFn: () => api.get<SetupStatus>("/setup"), staleTime: Infinity } as const;

function LoadError({ error, retry }: { error: unknown; retry(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  return (
    <div className="mx-auto mt-24 flex max-w-sm flex-col gap-4 px-4">
      <Alert>{err.message(error)}</Alert>
      <Button variant="secondary" onClick={retry}>
        {t.app.retry}
      </Button>
    </div>
  );
}

/** Sends a fresh installation to the setup wizard, and keeps a set-up one away from it. */
export function SetupGate({ when }: { when: "setUp" | "notSetUp" }) {
  const q = useQuery(setupQuery);
  if (q.isPending) return <Spinner className="min-h-dvh" />;
  if (q.isError) return <LoadError error={q.error} retry={() => void q.refetch()} />;
  if (when === "setUp" && !q.data.setUp) return <Navigate to="/setup" replace />;
  if (when === "notSetUp" && q.data.setUp) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Everything behind sign-in. A pending password change allows only the change-password screen. */
export function AuthGate({ passwordChange = false }: { passwordChange?: boolean }) {
  const q = useMeQuery();
  if (q.isPending) return <Spinner className="min-h-dvh" />;
  if (q.isError) {
    if (isUnauthenticated(q.error)) return <Navigate to="/login" replace />;
    if (needsPasswordChange(q.error)) return <Navigate to="/change-password" replace />;
    return <LoadError error={q.error} retry={() => void q.refetch()} />;
  }
  if (q.data.mustChangePassword && !passwordChange) return <Navigate to="/change-password" replace />;
  if (!q.data.mustChangePassword && passwordChange) return <Navigate to="/" replace />;
  return (
    <SessionProvider me={q.data}>
      <Outlet />
    </SessionProvider>
  );
}

/** Hides a page the user can't use. The API refuses it anyway; this just avoids a dead screen. */
export function RequirePermission({ anyOf, children }: { anyOf: PermissionKey[]; children: ReactNode }) {
  const { can } = useSession();
  return anyOf.some(can) ? <>{children}</> : <Navigate to="/" replace />;
}
