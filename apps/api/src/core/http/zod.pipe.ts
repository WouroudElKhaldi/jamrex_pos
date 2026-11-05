import { Body, Param, Query, type PipeTransform } from "@nestjs/common";
import type { ZodTypeAny, z } from "zod";
import { id } from "@pos/shared";

/** Validates and strips input against a shared zod schema; unknown keys never reach a service. */
class ZodPipe<S extends ZodTypeAny> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}
  transform(value: unknown): z.infer<S> {
    return this.schema.parse(value);
  }
}

export const ZBody = <S extends ZodTypeAny>(schema: S) => Body(new ZodPipe(schema));
export const ZQuery = <S extends ZodTypeAny>(schema: S) => Query(new ZodPipe(schema));
/** A path id, checked against the id format so junk never reaches a query. */
export const IdParam = (name = "id") => Param(name, new ZodPipe(id));
