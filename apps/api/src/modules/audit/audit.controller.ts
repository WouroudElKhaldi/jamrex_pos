import { Controller, Get } from "@nestjs/common";
import { id, pageQuery, type AuditEventDto, type Page } from "@pos/shared";
import { z } from "zod";
import { ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { AuditService } from "./audit.service";

const auditQuery = pageQuery.extend({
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
    return this.audit.list(q);
  }
}
