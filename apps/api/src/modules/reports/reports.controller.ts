import { Controller, Get } from "@nestjs/common";
import { isoDay, marginQuery, reportRangeQuery, type MarginMonthDto, type MarginQuery, type DayReportDto, type ItemSalesReportDto, type LocationSalesReportDto, type ReportRangeQuery, type StockHistoryRowDto } from "@pos/shared";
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

  /** Gross profit for each month of a year. */
  @RequirePermission("reports.margin")
  @Get("margin")
  margin(@ZQuery(marginQuery) q: MarginQuery): Promise<MarginMonthDto[]> {
    return this.reports.margin(q.year);
  }

  /** Sales per item over a period (also feeds the best sellers page). */
  @RequirePermission("reports.sales")
  @Get("items")
  items(@ZQuery(reportRangeQuery) q: ReportRangeQuery): Promise<ItemSalesReportDto> {
    return this.reports.items(q);
  }

  /** Sales per place (shop floor, each van) over a period, with the daily trend. */
  @RequirePermission("reports.sales")
  @Get("locations")
  locations(@ZQuery(reportRangeQuery) q: ReportRangeQuery): Promise<LocationSalesReportDto> {
    return this.reports.locations(q);
  }

  /** Opening, in, out and closing stock per item over a period. */
  @RequirePermission("reports.stock")
  @Get("stock")
  stock(@ZQuery(reportRangeQuery) q: ReportRangeQuery): Promise<StockHistoryRowDto[]> {
    return this.reports.stock(q);
  }
}
