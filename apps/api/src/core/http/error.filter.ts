import { ArgumentsHost, Catch, HttpException, HttpStatus, Logger, type ExceptionFilter } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ApiError } from "@pos/shared";
import type { Response } from "express";
import { ZodError } from "zod";
import { RequestContextStore } from "../context/request-context";
import { AppError } from "./app-error";

/**
 * Turns every error into the same small JSON shape. Internal details (stack traces, SQL, Prisma
 * messages) are logged with the request id and never sent to the client.
 */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger("Error");

  catch(err: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = RequestContextStore.tryGet()?.requestId;
    const { status, body } = this.map(err);
    if (status >= 500) this.log.error(`[${requestId}] ${err instanceof Error ? err.stack : String(err)}`);
    res.status(status).json({ ...body, requestId } satisfies ApiError);
  }

  private map(err: unknown): { status: number; body: ApiError } {
    if (err instanceof AppError) return { status: err.status, body: { error: err.code, fields: err.fields } };

    if (err instanceof ZodError) {
      const fields: Record<string, string[]> = {};
      for (const issue of err.issues) (fields[issue.path.join(".") || "_"] ??= []).push(issue.message);
      return { status: HttpStatus.UNPROCESSABLE_ENTITY, body: { error: "validation_failed", fields } };
    }

    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") return { status: HttpStatus.CONFLICT, body: { error: "conflict" } };
      if (err.code === "P2025") return { status: HttpStatus.NOT_FOUND, body: { error: "not_found" } };
      if (err.code === "P2003") return { status: HttpStatus.CONFLICT, body: { error: "conflict" } };
    }

    if (err instanceof HttpException) {
      const status = err.getStatus();
      if (status === HttpStatus.NOT_FOUND) return { status, body: { error: "not_found" } };
      if (status === HttpStatus.TOO_MANY_REQUESTS) return { status, body: { error: "too_many_attempts" } };
      if (status === HttpStatus.PAYLOAD_TOO_LARGE || status === HttpStatus.BAD_REQUEST)
        return { status: HttpStatus.UNPROCESSABLE_ENTITY, body: { error: "validation_failed" } };
      if (status === HttpStatus.FORBIDDEN) return { status, body: { error: "forbidden" } };
      if (status === HttpStatus.UNAUTHORIZED) return { status, body: { error: "unauthenticated" } };
    }

    return { status: HttpStatus.INTERNAL_SERVER_ERROR, body: { error: "internal" } };
  }
}
