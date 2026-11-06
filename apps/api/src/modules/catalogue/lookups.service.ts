import { Injectable } from "@nestjs/common";
import type { AttributeDto, AttributeInput, LookupDto, LookupInput } from "@pos/shared";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

type Kind = "brand" | "unit";

/** The small lists that describe an item: brands, units and attributes with their values. */
@Injectable()
export class LookupsService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(kind: Kind): Promise<LookupDto[]> {
    const query = { orderBy: { nameEn: "asc" as const }, include: { _count: { select: { items: { where: { active: true } } } } } };
    const rows = kind === "brand" ? await this.db.brand.findMany(query) : await this.db.unit.findMany(query);
    return rows.map((r) => ({ id: r.id, nameAr: r.nameAr, nameEn: r.nameEn, active: r.active, itemCount: r._count.items }));
  }

  create(kind: Kind, input: LookupInput): Promise<LookupDto> {
    return this.db.write(async (tx) => {
      const row = kind === "brand" ? await tx.brand.create({ data: input }) : await tx.unit.create({ data: input });
      await this.audit.record(tx, { action: `${kind}.create`, entity: kind, entityId: row.id, summary: row.nameEn, after: input });
      return { ...input, id: row.id, itemCount: 0 };
    });
  }

  update(kind: Kind, id: string, input: LookupInput): Promise<LookupDto> {
    return this.db.write(async (tx) => {
      const before = kind === "brand" ? await tx.brand.findUnique({ where: { id } }) : await tx.unit.findUnique({ where: { id } });
      if (!before) throw new AppError("not_found");
      if (kind === "brand") await tx.brand.update({ where: { id }, data: input });
      else await tx.unit.update({ where: { id }, data: input });
      await this.audit.record(tx, { action: `${kind}.update`, entity: kind, entityId: id, summary: input.nameEn, before, after: input });
      const itemCount = await tx.item.count({ where: { active: true, ...(kind === "brand" ? { brandId: id } : { unitId: id }) } });
      return { ...input, id, itemCount };
    });
  }

  private async attributeDto(tx: Tx, id: string): Promise<AttributeDto> {
    const a = await tx.attribute.findUniqueOrThrow({ where: { id }, include: { values: { orderBy: { nameEn: "asc" }, include: { _count: { select: { items: true } } } } } });
    return { id: a.id, nameAr: a.nameAr, nameEn: a.nameEn, active: a.active, values: a.values.map((v) => ({ id: v.id, nameAr: v.nameAr, nameEn: v.nameEn, itemCount: v._count.items })) };
  }

  async attributes(): Promise<AttributeDto[]> {
    const rows = await this.db.attribute.findMany({ orderBy: { nameEn: "asc" }, select: { id: true } });
    return Promise.all(rows.map((r) => this.attributeDto(this.db, r.id)));
  }

  createAttribute(input: AttributeInput): Promise<AttributeDto> {
    return this.db.write(async (tx) => {
      const { values, ...fields } = input;
      const a = await tx.attribute.create({ data: { ...fields, values: { create: values.map((v) => ({ nameAr: v.nameAr, nameEn: v.nameEn })) } } });
      await this.audit.record(tx, { action: "attribute.create", entity: "attribute", entityId: a.id, summary: a.nameEn, after: input });
      return this.attributeDto(tx, a.id);
    });
  }

  /** Values are kept by id; one that items still use can't be dropped, only renamed. */
  updateAttribute(id: string, input: AttributeInput): Promise<AttributeDto> {
    return this.db.write(async (tx) => {
      const before = await tx.attribute.findUnique({ where: { id }, include: { values: true } });
      if (!before) throw new AppError("not_found");
      const { values, ...fields } = input;
      const kept = new Set(values.flatMap((v) => (v.id ? [v.id] : [])));
      if ([...kept].some((k) => !before.values.some((v) => v.id === k))) throw new AppError("validation_failed", { values: ["unknown_value"] });
      const dropped = before.values.filter((v) => !kept.has(v.id)).map((v) => v.id);
      if (dropped.length && (await tx.itemAttributeValue.count({ where: { valueId: { in: dropped } } }))) throw new AppError("conflict", { values: ["value_in_use"] });
      await tx.attribute.update({ where: { id }, data: fields });
      await tx.attributeValue.deleteMany({ where: { id: { in: dropped } } });
      for (const v of values) {
        const data = { nameAr: v.nameAr, nameEn: v.nameEn };
        if (v.id) await tx.attributeValue.update({ where: { id: v.id }, data });
        else await tx.attributeValue.create({ data: { ...data, attributeId: id } });
      }
      await this.audit.record(tx, { action: "attribute.update", entity: "attribute", entityId: id, summary: input.nameEn, before, after: input });
      return this.attributeDto(tx, id);
    });
  }
}
