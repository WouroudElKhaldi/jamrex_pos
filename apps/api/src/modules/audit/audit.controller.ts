import { Controller, Get } from "@nestjs/common";
import { dayFilter, id, pageNumber, pageQuery, textFilter, type AuditEventDto, type Page } from "@pos/shared";
import { z } from "zod";
import { ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { dayAfter, dayStart } from "../cash/cash.service";
import { AuditService } from "./audit.service";

const auditQuery = pageQuery.extend({
  page: pageNumber.optional(),
  action: textFilter,
  actor: textFilter,
  q: textFilter,
  from: dayFilter,
  to: dayFilter,
  cursor: z.string().regex(/^\d{1,19}$/).optional(),
  entity: z.string().regex(/^[a-z_]{1,30}$/).optional(),
  actorId: id.optional(),
});

@Controller("audit")
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @RequirePermission("audit.view")
  @Get()
  list(@ZQuery(auditQuery) q: z.infer<typeof auditQuery>): Promise<Page<AuditEventDto>> {
    return this.audit.list({ ...q, from: q.from ? dayStart(q.from) : undefined, to: q.to ? dayAfter(q.to) : undefined });
  }
}
