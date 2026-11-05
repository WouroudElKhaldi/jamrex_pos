import { AsyncLocalStorage } from "node:async_hooks";
import type { EffectivePermissions } from "@pos/shared";

/** Who is acting, from where. Set once per request; read anywhere without threading it through calls. */
export interface Actor {
  employeeId: string;
  displayName: string;
  isOwner: boolean;
  sessionId: string;
  mustChangePassword: boolean;
}

export interface RequestContext {
  requestId: string;
  ip: string;
  userAgent: string;
  actor: Actor | null;
  /** branch the request acts in (X-Branch-Id), validated against the actor's access */
  branchId: string | null;
  /** resolved lazily by the permission guard, cached for the request */
  permissions: EffectivePermissions | null;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const RequestContextStore = {
  run<T>(ctx: RequestContext, fn: () => T): T {
    return storage.run(ctx, fn);
  },
  get(): RequestContext {
    const ctx = storage.getStore();
    if (!ctx) throw new Error("No request context (called outside a request?)");
    return ctx;
  },
  tryGet(): RequestContext | undefined {
    return storage.getStore();
  },
};
