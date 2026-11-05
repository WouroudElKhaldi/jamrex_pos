import { Injectable } from "@nestjs/common";
import { ROLE_TEMPLATES, type SetupInput, type SetupStatus } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { hashPassword } from "../../core/security/password";
import { AuditService } from "../audit/audit.service";
import { SessionService } from "../auth/session.service";
import { createDefaultLocations } from "../business/business.service";

@Injectable()
export class SetupService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  async status(): Promise<SetupStatus> {
    return { setUp: (await this.db.business.count()) > 0 };
  }

  /**
   * First run only. Creates the business, its currencies, the first branch, the starter roles and
   * the owner, then signs the owner in. The singleton constraint on Business makes a second,
   * concurrent setup fail inside the transaction even if both pass the first check.
   */
  async run(input: SetupInput): Promise<{ token: string }> {
    if ((await this.status()).setUp) throw new AppError("already_set_up");
    if (!input.currencies.some((c) => c.code === input.baseCurrency))
      throw new AppError("validation_failed", { baseCurrency: ["base_currency_not_listed"] });
    if (new Set(input.currencies.map((c) => c.code)).size !== input.currencies.length)
      throw new AppError("validation_failed", { currencies: ["duplicate_currency"] });
    if (input.owner.password.toLowerCase().includes(input.owner.username))
      throw new AppError("validation_failed", { "owner.password": ["password_contains_username"] });

    const passwordHash = await hashPassword(input.owner.password);
    const ctx = RequestContextStore.get();

    return this.db.write(async (tx) => {
      await tx.business.create({ data: { ...input.business, baseCurrency: input.baseCurrency } });
      await tx.currency.createMany({
        data: input.currencies.map((c, i) => ({ ...c, isBase: c.code === input.baseCurrency, sortOrder: i })),
      });
      const branch = await tx.branch.create({ data: input.branch });
      await createDefaultLocations(tx, branch.id);

      for (const t of ROLE_TEMPLATES) {
        await tx.role.create({
          data: {
            nameAr: t.ar,
            nameEn: t.en,
            descriptionAr: t.descriptionAr,
            descriptionEn: t.descriptionEn,
            template: t.template,
            permissions: {
              create: t.permissions.map((p) => ({
                key: p.key,
                limit: p.limit === undefined || p.limit === null ? null : BigInt(p.limit),
                scope: p.scope ?? "BRANCH",
              })),
            },
          },
        });
      }

      const owner = await tx.employee.create({
        data: { username: input.owner.username, displayName: input.owner.displayName, passwordHash, isOwner: true },
      });

      await this.audit.record(tx, {
        action: "setup.completed",
        entity: "business",
        actorId: owner.id,
        actorName: owner.displayName,
        summary: `Installation set up for ${input.business.nameEn}`,
        after: { business: input.business, baseCurrency: input.baseCurrency, branch: { id: branch.id, code: branch.code } },
      });

      const s = await this.sessions.create(tx, owner.id, { ip: ctx.ip, userAgent: ctx.userAgent });
      return { token: s.token };
    });
  }
}
