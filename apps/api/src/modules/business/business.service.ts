import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Inject, Injectable } from "@nestjs/common";
import { ENV, type Env } from "../../config/env";
import { PHOTO_MAX_BYTES, sniffPhoto } from "../catalogue/photo";
import { DEFAULT_SALES_RULES, SALES_RULES_KEY, salesRulesInput, type BranchDto, type BranchInput, type BusinessDto, type BusinessInput, type CurrencyDto, type CurrencyInput, type LocationDto, type LocationInput, type SalesRules } from "@pos/shared";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { toBranchDto, toBusinessDto, toCurrencyDto } from "./business.mapper";

@Injectable()
export class BusinessService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async get(): Promise<BusinessDto> {
    const b = await this.db.business.findFirst();
    if (!b) throw new AppError("not_set_up");
    return toBusinessDto(b);
  }

  update(input: BusinessInput): Promise<BusinessDto> {
    return this.db.write(async (tx) => {
      const before = await tx.business.findFirstOrThrow();
      const after = await tx.business.update({ where: { id: before.id }, data: input });
      await this.audit.record(tx, { action: "business.update", entity: "business", entityId: after.id, before: toBusinessDto(before), after: toBusinessDto(after) });
      return toBusinessDto(after);
    });
  }

  /** The shop's logo: real webp/jpeg/png bytes only, under a fresh name; null takes it off. */
  async setLogo(body: unknown): Promise<BusinessDto> {
    let url: string | null = null;
    if (body !== null) {
      if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError("validation_failed", { logo: ["not_an_image"] });
      if (body.length > PHOTO_MAX_BYTES) throw new AppError("validation_failed", { logo: ["too_large"] });
      const type = sniffPhoto(body);
      if (!type) throw new AppError("validation_failed", { logo: ["not_an_image"] });
      const rel = `logo/${randomBytes(12).toString("hex")}.${type}`;
      const file = path.join(path.resolve(this.env.MEDIA_DIR), rel);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body, { flag: "wx" });
      url = `/api/media/${rel}`;
    }
    return this.db.write(async (tx) => {
      const before = await tx.business.findFirstOrThrow();
      const after = await tx.business.update({ where: { id: before.id }, data: { logoPath: url } });
      await this.audit.record(tx, { action: url ? "business.logo_set" : "business.logo_remove", entity: "business", entityId: after.id, before: { logo: before.logoPath }, after: { logo: url } });
      return toBusinessDto(after);
    });
  }

  // ── Selling rules ──
  async salesRules(tx: Tx = this.db): Promise<SalesRules> {
    const row = await tx.setting.findUnique({ where: { key: SALES_RULES_KEY } });
    const parsed = salesRulesInput.safeParse(row?.value);
    return parsed.success ? parsed.data : DEFAULT_SALES_RULES;
  }

  updateSalesRules(input: SalesRules): Promise<SalesRules> {
    return this.db.write(async (tx) => {
      const before = await this.salesRules(tx);
      await tx.setting.upsert({ where: { key: SALES_RULES_KEY }, create: { key: SALES_RULES_KEY, value: input }, update: { value: input } });
      await this.audit.record(tx, { action: "settings.sales_rules", entity: "setting", entityId: SALES_RULES_KEY, before, after: input });
      return input;
    });
  }

  // ── Branches ──
  async branches(): Promise<BranchDto[]> {
    return (await this.db.branch.findMany({ orderBy: { createdAt: "asc" } })).map(toBranchDto);
  }

  createBranch(input: BranchInput): Promise<BranchDto> {
    return this.db.write(async (tx) => {
      const b = await tx.branch.create({ data: input });
      await createBranchDefaults(tx, b.id);
      await this.audit.record(tx, { action: "branch.create", entity: "branch", entityId: b.id, after: toBranchDto(b), summary: b.nameEn });
      return toBranchDto(b);
    });
  }

  updateBranch(id: string, input: BranchInput): Promise<BranchDto> {
    return this.db.write(async (tx) => {
      const before = await tx.branch.findUnique({ where: { id } });
      if (!before) throw new AppError("not_found");
      if (before.active && !input.active && (await tx.branch.count({ where: { active: true } })) <= 1)
        throw new AppError("conflict", { active: ["last_active_branch"] });
      const after = await tx.branch.update({ where: { id }, data: input });
      await this.audit.record(tx, { action: "branch.update", entity: "branch", entityId: id, before: toBranchDto(before), after: toBranchDto(after) });
      return toBranchDto(after);
    });
  }

  // ── Stock locations ──
  async locations(branchId?: string): Promise<LocationDto[]> {
    const rows = await this.db.location.findMany({ where: branchId ? { branchId } : {}, orderBy: [{ branchId: "asc" }, { kind: "asc" }] });
    return rows.map((l) => ({ id: l.id, branchId: l.branchId, kind: l.kind, nameAr: l.nameAr, nameEn: l.nameEn, isSalesDefault: l.isSalesDefault, employeeId: l.employeeId, active: l.active }));
  }

  /** Add or change a stock location of a branch. Only one location per branch takes till sales. */
  saveLocation(id: string | null, branchId: string, input: LocationInput): Promise<LocationDto> {
    return this.db.write(async (tx) => {
      if (!(await tx.branch.findUnique({ where: { id: branchId } }))) throw new AppError("validation_failed", { branchId: ["unknown_branch"] });
      if (input.isSalesDefault) await tx.location.updateMany({ where: { branchId, isSalesDefault: true, ...(id ? { id: { not: id } } : {}) }, data: { isSalesDefault: false } });
      const before = id ? await tx.location.findUnique({ where: { id } }) : null;
      if (id && (!before || before.branchId !== branchId)) throw new AppError("not_found");
      if (before?.isSalesDefault && !input.isSalesDefault) throw new AppError("conflict", { isSalesDefault: ["need_sales_location"] });
      // only a van has a rep; a rep has one van, or their sales couldn't tell which stock to take
      const employeeId = input.kind === "VAN" ? input.employeeId : null;
      if (employeeId) {
        if (!(await tx.employee.findUnique({ where: { id: employeeId } }))) throw new AppError("validation_failed", { employeeId: ["unknown_employee"] });
        if (await tx.location.findFirst({ where: { branchId, kind: "VAN", employeeId, active: true, ...(id ? { id: { not: id } } : {}) } })) throw new AppError("conflict", { employeeId: ["rep_has_a_van"] });
      }
      const data = { ...input, employeeId };
      const l = id ? await tx.location.update({ where: { id }, data }) : await tx.location.create({ data: { ...data, branchId } });
      await this.audit.record(tx, { action: id ? "location.update" : "location.create", entity: "location", entityId: l.id, summary: l.nameEn, before, after: input });
      return { id: l.id, branchId: l.branchId, kind: l.kind, nameAr: l.nameAr, nameEn: l.nameEn, isSalesDefault: l.isSalesDefault, employeeId: l.employeeId, active: l.active };
    });
  }

  // ── Currencies ──
  async currencies(): Promise<CurrencyDto[]> {
    return (await this.db.currency.findMany({ orderBy: { sortOrder: "asc" } })).map(toCurrencyDto);
  }

  /** Name, symbol and rounding can change; the base currency and its minor units never do (history depends on them). */
  updateCurrency(code: string, input: CurrencyInput): Promise<CurrencyDto> {
    return this.db.write(async (tx) => {
      const before = await tx.currency.findUnique({ where: { code } });
      if (!before) throw new AppError("not_found");
      if (input.code !== code || input.minorUnits !== before.minorUnits)
        throw new AppError("validation_failed", { minorUnits: ["immutable"] });
      if (before.isBase && !input.active) throw new AppError("conflict", { active: ["base_currency"] });
      const after = await tx.currency.update({
        where: { code },
        data: { nameAr: input.nameAr, nameEn: input.nameEn, symbol: input.symbol, roundingStep: input.roundingStep, active: input.active },
      });
      await this.audit.record(tx, { action: "currency.update", entity: "currency", entityId: code, before: toCurrencyDto(before), after: toCurrencyDto(after) });
      return toCurrencyDto(after);
    });
  }
}

/**
 * What every new branch starts with: a shop floor (till sales take stock from it) and a back room
 * for stock; one drawer, the safe and "head office" for cash; bank, wallet and owner as payment sources.
 */
export async function createBranchDefaults(tx: Tx, branchId: string): Promise<void> {
  await tx.location.createMany({
    data: [
      { branchId, kind: "FLOOR", nameAr: "المحل", nameEn: "Shop floor", isSalesDefault: true },
      { branchId, kind: "BACKROOM", nameAr: "المستودع", nameEn: "Back room" },
    ],
  });
  await tx.cashPlace.createMany({
    data: [
      { branchId, kind: "DRAWER", nameAr: "صندوق ١", nameEn: "Drawer 1" },
      { branchId, kind: "SAFE", nameAr: "الخزنة", nameEn: "Safe" },
      { branchId, kind: "HEAD_OFFICE", nameAr: "الإدارة", nameEn: "Head office" },
      { branchId, kind: "BANK", nameAr: "البنك", nameEn: "Bank" },
      { branchId, kind: "WALLET", nameAr: "ويش / OMT", nameEn: "Whish / OMT" },
      { branchId, kind: "OWNER", nameAr: "من جيبة المالك", nameEn: "Owner paid personally" },
    ],
  });
}
