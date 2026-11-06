import { Controller, Get, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  holdInput,
  returnInput,
  saleInput,
  salesQuery,
  voidInput,
  type HeldSaleDto,
  type HoldInput,
  type MyDayDto,
  type MyStockDto,
  type ReturnInput,
  type SaleReturnDto,
  type SaleDto,
  type SaleInput,
  type SalesQuery,
  type TillStateDto,
  type VoidInput,
} from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { dayAfter, dayStart } from "../cash/cash.service";
import { ReturnsService } from "./returns.service";
import { SalesService } from "./sales.service";

@Controller("sales")
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly returns: ReturnsService,
  ) {}

  // ── returns (declared before :id routes so the paths don't collide) ──
  @RequirePermission("sell.return")
  @Post("returns")
  createReturn(@ZBody(returnInput) input: ReturnInput): Promise<SaleReturnDto> {
    return this.returns.create(input);
  }

  @RequirePermission("sales.view")
  @Get("returns")
  listReturns(@ZQuery(salesQuery) q: SalesQuery): Promise<SaleReturnDto[]> {
    return this.returns.list({ from: q.from ? dayStart(q.from) : undefined, to: q.to ? dayAfter(q.to) : undefined });
  }

  @RequirePermission("sales.view")
  @Get("returns/:id")
  getReturn(@IdParam() id: string): Promise<SaleReturnDto> {
    return this.returns.get(id);
  }

  @RequirePermission("sell")
  @Get("till")
  till(): Promise<TillStateDto> {
    return this.sales.tillState();
  }

  @RequirePermission("sell")
  @Get("my-stock")
  myStock(): Promise<MyStockDto> {
    return this.sales.myStock();
  }

  @RequirePermission("sell")
  @Get("my-day")
  myDay(): Promise<MyDayDto> {
    return this.sales.myDay();
  }

  /** A busy till makes many sales a minute; the general limit is raised for this route only. */
  @RequirePermission("sell")
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post()
  create(@ZBody(saleInput) input: SaleInput): Promise<SaleDto> {
    return this.sales.create(input);
  }

  @RequirePermission("sales.view")
  @Get()
  list(@ZQuery(salesQuery) q: SalesQuery): Promise<SaleDto[]> {
    return this.sales.list(q);
  }

  @RequirePermission("sell")
  @Get("held")
  holds(): Promise<HeldSaleDto[]> {
    return this.sales.holds();
  }

  @RequirePermission("sell.hold")
  @Post("held")
  hold(@ZBody(holdInput) input: HoldInput): Promise<HeldSaleDto> {
    return this.sales.hold(input);
  }

  @RequirePermission("sell")
  @Post("held/:id/resume")
  resume(@IdParam() id: string): Promise<HeldSaleDto> {
    return this.sales.resume(id);
  }

  @RequirePermission("sell")
  @Get(":id")
  get(@IdParam() id: string): Promise<SaleDto> {
    return this.sales.get(id);
  }

  @RequirePermission("sell.void")
  @Post(":id/void")
  void(@IdParam() id: string, @ZBody(voidInput) input: VoidInput): Promise<SaleDto> {
    return this.sales.void(id, input.reason);
  }
}
