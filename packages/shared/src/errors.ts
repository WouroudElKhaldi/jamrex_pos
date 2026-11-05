/**
 * Stable error codes returned by the API. The web app translates them; the API never sends
 * user-facing sentences, and never says *why* a sign-in failed beyond "invalid credentials".
 */
export const ERROR_CODES = [
  "validation_failed",
  "unauthenticated",
  "invalid_credentials",
  "account_locked",
  "too_many_attempts",
  "forbidden",
  "limit_exceeded",
  "not_found",
  "conflict",
  "already_set_up",
  "not_set_up",
  "password_change_required",
  "last_owner",
  "csrf_failed",
  "internal",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiError {
  error: ErrorCode;
  /** field → message codes, for validation_failed */
  fields?: Record<string, string[]>;
  /** correlation id to quote to support; maps to the server log line */
  requestId?: string;
}
