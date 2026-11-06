import { Injectable } from "@nestjs/common";
import type { z } from "zod";
import {
  DEFAULT_PREFIXES,
  DEFAULT_RECEIPT,
  DEFAULT_TAX,
  PREFIXES_KEY,
  RECEIPT_KEY,
  TAX_KEY,
  prefixesInput,
  receiptSettingsInput,
  taxSettingsInput,
  type DocumentsDto,
  type Prefixes,
  type ReceiptSettings,
  type TaxSettings,
} from "@pos/shared";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

/** Reads a stored setting, or the default when it was never saved or no longer fits its schema. */
async function read<S extends z.ZodTypeAny>(db: Pick<Tx, "setting">, key: string, schema: S, fallback: z.output<S>): Promise<z.output<S>> {
  const row = await db.setting.findUnique({ where: { key } });
  const parsed = schema.safeParse(row?.value);
  return parsed.success ? (parsed.data as z.output<S>) : fallback;
}

/** The rate going onto a sale made now. */
export async function currentTaxBp(tx: Pick<Tx, "setting">): Promise<number> {
  const tax = await read(tx, TAX_KEY, taxSettingsInput, DEFAULT_TAX);
  return tax.enabled ? tax.rateBp : 0;
}

/** Settings that shape printed documents: receipt, number prefixes, tax. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async documents(): Promise<DocumentsDto> {
    const [receipt, prefixes, tax] = await Promise.all([
      read(this.db, RECEIPT_KEY, receiptSettingsInput, DEFAULT_RECEIPT),
      read(this.db, PREFIXES_KEY, prefixesInput, DEFAULT_PREFIXES),
      read(this.db, TAX_KEY, taxSettingsInput, DEFAULT_TAX),
    ]);
    return { receipt, prefixes, tax };
  }

  private save<S extends z.ZodTypeAny, T extends object>(key: string, action: string, schema: S, fallback: z.output<S>, input: T): Promise<T> {
    return this.db.write(async (tx) => {
      const before = await read(tx, key, schema, fallback);
      const value = input as never;
      await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
      await this.audit.record(tx, { action, entity: "setting", entityId: key, before, after: input });
      return input;
    });
  }

  saveReceipt = (input: ReceiptSettings) => this.save(RECEIPT_KEY, "settings.receipt", receiptSettingsInput, DEFAULT_RECEIPT, input);
  savePrefixes = (input: Prefixes) => this.save(PREFIXES_KEY, "settings.prefixes", prefixesInput, DEFAULT_PREFIXES, input);
  saveTax = (input: TaxSettings) => this.save(TAX_KEY, "settings.tax", taxSettingsInput, DEFAULT_TAX, input);
}
