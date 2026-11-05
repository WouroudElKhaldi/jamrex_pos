import { Injectable } from "@nestjs/common";
import type { CategoryDto, CategoryInput } from "@pos/shared";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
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
    return rows.map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, sortOrder: c.sortOrder, active: c.active, itemCount: c._count.items }));
  }

  create(input: CategoryInput): Promise<CategoryDto> {
    return this.db.write(async (tx) => {
      const c = await tx.category.create({ data: input });
      await this.audit.record(tx, { action: "category.create", entity: "category", entityId: c.id, summary: c.nameEn, after: input });
      return { ...input, id: c.id, itemCount: 0 };
    });
  }

  update(id: string, input: CategoryInput): Promise<CategoryDto> {
    return this.db.write(async (tx) => {
      const before = await tx.category.findUnique({ where: { id } });
      if (!before) throw new AppError("not_found");
      const c = await tx.category.update({ where: { id }, data: input });
      await this.audit.record(tx, { action: "category.update", entity: "category", entityId: id, summary: c.nameEn, before, after: input });
      const itemCount = await tx.item.count({ where: { categoryId: id, active: true } });
      return { ...input, id, itemCount };
    });
  }
}
