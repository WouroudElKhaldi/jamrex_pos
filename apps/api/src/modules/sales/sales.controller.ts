import { Controller, Get, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  holdInput,
  saleInput,
  salesQuery,
  voidInput,
  type HeldSaleDto,
  type HoldInput,
  type SaleDto,
  type SaleInput,
  type SalesQuery,
  type TillStateDto,
  type VoidInput,
} from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { SalesService } from "./sales.service";

@Controller("sales")
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @RequirePermission("sell")
  @Get("till")
  till(): Promise<TillStateDto> {
    return this.sales.tillState();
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
