import { Controller, Get } from "@nestjs/common";
import { isoDay, type DayReportDto } from "@pos/shared";
import { z } from "zod";
import { ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { ReportsService } from "./reports.service";

const dayQuery = z.object({ date: isoDay });

@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** End-of-day (Z) report for the branch the request acts in. */
  @RequirePermission("reports.sales")
  @Get("day")
  day(@ZQuery(dayQuery) q: z.infer<typeof dayQuery>): Promise<DayReportDto> {
    return this.reports.day(q.date);
  }
}
