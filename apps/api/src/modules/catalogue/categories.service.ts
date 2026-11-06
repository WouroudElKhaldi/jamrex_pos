import { Injectable } from "@nestjs/common";
import type { CategoryDto, CategoryInput } from "@pos/shared";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";

@Injectable()
export class CategoriesService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<CategoryDto[]> {
    const rows = await this.db.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }],
      include: { _count: { select: { items: { where: { active: true } } } } },
    });
    const under = new Map<string, number>();
    for (const c of rows) if (c.parentId) under.set(c.parentId, (under.get(c.parentId) ?? 0) + c._count.items);
    return rows.map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, sortOrder: c.sortOrder, active: c.active, parentId: c.parentId, itemCount: c._count.items + (under.get(c.id) ?? 0) }));
  }

  /** One level only: the parent must be top level, and a category with sub-categories stays top level. */
  private async assertParent(tx: Tx, id: string | null, parentId: string | null): Promise<void> {
    if (!parentId) return;
    if (parentId === id) throw new AppError("validation_failed", { parentId: ["own_parent"] });
    const parent = await tx.category.findUnique({ where: { id: parentId } });
    if (!parent) throw new AppError("validation_failed", { parentId: ["unknown_category"] });
    if (parent.parentId) throw new AppError("validation_failed", { parentId: ["parent_is_sub"] });
    if (id && (await tx.category.count({ where: { parentId: id } }))) throw new AppError("conflict", { parentId: ["has_sub_categories"] });
  }

  create(input: CategoryInput): Promise<CategoryDto> {
    return this.db.write(async (tx) => {
      await this.assertParent(tx, null, input.parentId);
      const c = await tx.category.create({ data: input });
      await this.audit.record(tx, { action: "category.create", entity: "category", entityId: c.id, summary: c.nameEn, after: input });
      return { ...input, id: c.id, itemCount: 0 };
    });
  }

  update(id: string, input: CategoryInput): Promise<CategoryDto> {
    return this.db.write(async (tx) => {
      const before = await tx.category.findUnique({ where: { id } });
      if (!before) throw new AppError("not_found");
      await this.assertParent(tx, id, input.parentId);
      const c = await tx.category.update({ where: { id }, data: input });
      await this.audit.record(tx, { action: "category.update", entity: "category", entityId: id, summary: c.nameEn, before, after: input });
      const itemCount = await tx.item.count({ where: { categoryId: id, active: true } });
      return { ...input, id, itemCount };
    });
  }
}
