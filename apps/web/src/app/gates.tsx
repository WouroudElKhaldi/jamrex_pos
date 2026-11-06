import type { ReactNode } from "react";
import { Navigate, Outlet } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type { PermissionKey, SetupStatus } from "@pos/shared";
import { api } from "@/lib/api";
import { Spinner } from "@/ui/layout";
import { ForbiddenPage, LoadFailedPage } from "./StatusPages";
import { SessionProvider, isUnauthenticated, needsPasswordChange, useMeQuery, useSession } from "./session";

export const setupQuery = { queryKey: ["setup"], queryFn: () => api.get<SetupStatus>("/setup"), staleTime: Infinity } as const;

/** Sends a fresh installation to the setup wizard, and keeps a set-up one away from it. */
export function SetupGate({ when }: { when: "setUp" | "notSetUp" }) {
  const q = useQuery(setupQuery);
  if (q.isPending) return <Spinner className="min-h-dvh" />;
  if (!q.data) return <LoadFailedPage error={q.error} retry={() => void q.refetch()} />;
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
  }
  // a failed refresh in the background must never take the screen from someone mid-sale
  if (!q.data) return <LoadFailedPage error={q.error} retry={() => void q.refetch()} />;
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
  return anyOf.some(can) ? <>{children}</> : <ForbiddenPage />;
}
