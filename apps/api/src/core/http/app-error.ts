import { HttpStatus } from "@nestjs/common";
import type { ErrorCode } from "@pos/shared";

const STATUS: Record<ErrorCode, HttpStatus> = {
  validation_failed: HttpStatus.UNPROCESSABLE_ENTITY,
  unauthenticated: HttpStatus.UNAUTHORIZED,
  invalid_credentials: HttpStatus.UNAUTHORIZED,
  account_locked: HttpStatus.LOCKED,
  too_many_attempts: HttpStatus.TOO_MANY_REQUESTS,
  forbidden: HttpStatus.FORBIDDEN,
  limit_exceeded: HttpStatus.FORBIDDEN,
  not_found: HttpStatus.NOT_FOUND,
  conflict: HttpStatus.CONFLICT,
  already_set_up: HttpStatus.CONFLICT,
  not_set_up: HttpStatus.CONFLICT,
  password_change_required: HttpStatus.FORBIDDEN,
  last_owner: HttpStatus.CONFLICT,
  csrf_failed: HttpStatus.FORBIDDEN,
  internal: HttpStatus.INTERNAL_SERVER_ERROR,
};

/** The only error type services throw. Carries a stable code; the web app translates it. */
export class AppError extends Error {
  readonly status: HttpStatus;
  constructor(
    readonly code: ErrorCode,
    readonly fields?: Record<string, string[]>,
  ) {
    super(code);
    this.status = STATUS[code];
  }
}
