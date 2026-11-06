import type { ApiError, ErrorCode } from "@pos/shared";

/** Thrown for any non-2xx response. `code` is a stable error code; the UI translates it. */
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | "network",
    readonly fields: Record<string, string[]> = {},
    readonly requestId?: string,
  ) {
    super(code);
  }
}

let branchId: string | null = null;
/** The branch every request acts in (sent as X-Branch-Id; the server re-checks access). */
export function setApiBranch(id: string | null): void {
  branchId = id;
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { "X-Requested-With": "pos", Accept: "application/json" };
  const raw = body instanceof Blob;
  if (body !== undefined) headers["Content-Type"] = raw ? body.type : "application/json";
  if (branchId) headers["X-Branch-Id"] = branchId;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiFailure(0, "network");
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const e = (data ?? {}) as Partial<ApiError>;
    throw new ApiFailure(res.status, e.error ?? "internal", e.fields ?? {}, e.requestId);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T = void>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T = void>(path: string, body: unknown) => request<T>("PUT", path, body),
  del: <T = void>(path: string) => request<T>("DELETE", path),
  /** send a file's bytes as-is (its type becomes the Content-Type) */
  upload: <T>(path: string, file: Blob) => request<T>("POST", path, file),
};
