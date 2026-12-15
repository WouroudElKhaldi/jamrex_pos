import { Injectable } from "@nestjs/common";
import type { RateChange } from "@prisma/client";
import type { RateDto, RateInput, RateStatusDto } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

const toDto = (r: RateChange): RateDto => ({
  id: r.id.toString(),
  currencyCode: r.currencyCode,
  perBaseMajor: r.perBaseMajor,
  kind: r.kind,
  actorName: r.actorName,
  note: r.note,
  at: r.at.toISOString(),
});

/** The store's calendar day, so "confirmed today" flips at local midnight, not UTC. */
export function localDay(d: Date, timeZone = process.env.TZ || "Asia/Beirut"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * Exchange rates are records, not a setting: each change (and each morning confirmation) is a new
 * row with who and when. Every sale and payment copies the rate it used.
 */
@Injectable()
export class RatesService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async foreignCurrencies(tx: Tx = this.db): Promise<string[]> {
    return (await tx.currency.findMany({ where: { isBase: false, active: true }, orderBy: { sortOrder: "asc" } })).map((c) => c.code);
  }

  private async latest(code: string, tx: Tx = this.db): Promise<RateChange | null> {
    return tx.rateChange.findFirst({ where: { currencyCode: code }, orderBy: { id: "desc" } });
  }

  /** Inside a transaction, pass it: a second connection there can freeze every till on a small server. */
  async status(tx: Tx = this.db): Promise<RateStatusDto> {
    const codes = await this.foreignCurrencies(tx);
    const today = localDay(new Date());
    const current: Record<string, RateDto | null> = {};
    let confirmedToday = true;
    for (const code of codes) {
      const r = await this.latest(code, tx);
      current[code] = r ? toDto(r) : null;
      if (!r || localDay(r.at) !== today) confirmedToday = false;
    }
    return { current, confirmedToday };
  }

  /** The exact rates in force right now, for pricing a sale. Throws if any accepted currency has none. */
  async inForce(tx: Tx = this.db): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    for (const code of await this.foreignCurrencies(tx)) {
      const r = await this.latest(code, tx);
      if (!r) throw new AppError("conflict", { rate: [`rate_missing:${code}`] });
      out.set(code, r.perBaseMajor);
    }
    return out;
  }

  /**
   * The rate to freeze on a record in `code`: minor units of it per one base major unit.
   * The base currency's own rate is 10^minorUnits (USD: 100). Throws if a foreign rate was never set.
   */
  async rateFor(code: string, tx: Tx = this.db): Promise<number> {
    const c = await tx.currency.findUnique({ where: { code } });
    if (!c || !c.active) throw new AppError("validation_failed", { currency: ["unknown_currency"] });
    if (c.isBase) return 10 ** c.minorUnits;
    const r = await this.latest(code, tx);
    if (!r) throw new AppError("conflict", { rate: [`rate_missing:${code}`] });
    return r.perBaseMajor;
  }

  async history(currencyCode?: string): Promise<RateDto[]> {
    const rows = await this.db.rateChange.findMany({ where: currencyCode ? { currencyCode } : {}, orderBy: { id: "desc" }, take: 200 });
    return rows.map(toDto);
  }

  set(input: RateInput): Promise<RateDto> {
    const actor = RequestContextStore.get().actor!;
    return this.db.write(async (tx) => {
      const currency = await tx.currency.findUnique({ where: { code: input.currencyCode } });
      if (!currency || currency.isBase || !currency.active) throw new AppError("validation_failed", { currencyCode: ["not_a_foreign_currency"] });
      const before = await this.latest(input.currencyCode, tx);
      const r = await tx.rateChange.create({
        data: { currencyCode: input.currencyCode, perBaseMajor: input.perBaseMajor, kind: "SET", note: input.note, actorId: actor.employeeId, actorName: actor.displayName },
      });
      await this.audit.record(tx, {
        action: "rate.set",
        entity: "currency",
        entityId: input.currencyCode,
        summary: `${input.currencyCode}: ${before?.perBaseMajor ?? "—"} → ${input.perBaseMajor}`,
        before: before ? { perBaseMajor: before.perBaseMajor } : null,
        after: { perBaseMajor: input.perBaseMajor, note: input.note },
      });
      return toDto(r);
    });
  }

  /** The morning check: "today's rate is still X", recorded for every foreign currency. */
  confirm(): Promise<RateStatusDto> {
    const actor = RequestContextStore.get().actor!;
    return this.db
      .write(async (tx) => {
        for (const code of await this.foreignCurrencies(tx)) {
          const r = await this.latest(code, tx);
          if (!r) throw new AppError("conflict", { rate: [`rate_missing:${code}`] });
          await tx.rateChange.create({ data: { currencyCode: code, perBaseMajor: r.perBaseMajor, kind: "CONFIRM", actorId: actor.employeeId, actorName: actor.displayName } });
        }
        await this.audit.record(tx, { action: "rate.confirm", entity: "currency", summary: "Rates confirmed for today" });
      })
      .then(() => this.status());
  }
}
