import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { MeDto, PermissionKey } from "@pos/shared";
import { api, ApiFailure, setApiBranch } from "@/lib/api";
import { dropDevicePush } from "@/lib/pwa";
import { applyAppearance, setShopColor } from "./theme";

const BRANCH_KEY = "pos.branch";

interface Session {
  me: MeDto;
  /** UI hint only: the server re-checks every permission on every request */
  can(key: PermissionKey): boolean;
  switchBranch(id: string): void;
  signOut(): Promise<void>;
}

const Ctx = createContext<Session | null>(null);

// restore the last branch before the first request goes out
setApiBranch(localStorage.getItem(BRANCH_KEY));

export const meQuery = { queryKey: ["me"], queryFn: () => api.get<MeDto>("/auth/me"), retry: false, staleTime: 60_000 } as const;

export function useMeQuery() {
  return useQuery(meQuery);
}

export function SessionProvider({ me, children }: { me: MeDto; children: ReactNode }) {
  const qc = useQueryClient();

  useEffect(() => {
    setShopColor(me.business.brandColor);
    document.title = `${me.business.nameEn} · POS`;
  }, [me.business.brandColor, me.business.nameEn]);

  // the person's own look, from whichever device they last set it on
  useEffect(() => applyAppearance(me.appearance), [me.appearance]);

  // keep the request branch in step with what the server says is current
  useEffect(() => {
    setApiBranch(me.branchId);
    if (me.branchId) localStorage.setItem(BRANCH_KEY, me.branchId);
  }, [me.branchId]);

  const switchBranch = useCallback(
    (id: string) => {
      setApiBranch(id);
      localStorage.setItem(BRANCH_KEY, id);
      void qc.invalidateQueries();
    },
    [qc],
  );

  const signOut = useCallback(async () => {
    try {
      await dropDevicePush();
      await api.post("/auth/logout");
    } finally {
      qc.clear();
      window.location.assign("/login");
    }
  }, [qc]);

  const value = useMemo<Session>(
    () => ({ me, can: (key) => !!me.permissions[key], switchBranch, signOut }),
    [me, switchBranch, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}

export const isUnauthenticated = (e: unknown) => e instanceof ApiFailure && e.status === 401;
export const needsPasswordChange = (e: unknown) => e instanceof ApiFailure && e.code === "password_change_required";
