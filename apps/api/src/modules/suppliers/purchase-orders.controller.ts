import { Controller, Get, Post, Put } from "@nestjs/common";
import { purchaseOrderInput, purchaseOrdersQuery, type Page, type PurchaseOrderDto, type PurchaseOrderInput, type PurchaseOrdersQuery } from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequireAnyPermission, RequirePermission } from "../auth/decorators";
import { PurchaseOrdersService } from "./purchase-orders.service";

@Controller("purchase-orders")
export class PurchaseOrdersController {
  constructor(private readonly orders: PurchaseOrdersService) {}

  /** whoever makes, approves or receives orders can read them */
  @RequireAnyPermission("po.create", "po.approve", "stock.receive", "suppliers.manage")
  @Get()
  list(@ZQuery(purchaseOrdersQuery) q: PurchaseOrdersQuery): Promise<Page<PurchaseOrderDto>> {
    return this.orders.list(q);
  }

  @RequireAnyPermission("po.create", "po.approve", "stock.receive", "suppliers.manage")
  @Get(":id")
  detail(@IdParam() id: string): Promise<PurchaseOrderDto> {
    return this.orders.detail(id);
  }

  @RequirePermission("po.create")
  @Post()
  create(@ZBody(purchaseOrderInput) input: PurchaseOrderInput): Promise<PurchaseOrderDto> {
    return this.orders.create(input);
  }

  @RequirePermission("po.create")
  @Put(":id")
  update(@IdParam() id: string, @ZBody(purchaseOrderInput) input: PurchaseOrderInput): Promise<PurchaseOrderDto> {
    return this.orders.update(id, input);
  }

  @RequirePermission("po.approve")
  @Post(":id/approve")
  approve(@IdParam() id: string): Promise<PurchaseOrderDto> {
    return this.orders.approve(id);
  }

  @RequireAnyPermission("po.create", "po.approve")
  @Post(":id/cancel")
  cancel(@IdParam() id: string): Promise<PurchaseOrderDto> {
    return this.orders.finish(id, "cancel");
  }

  @RequireAnyPermission("po.create", "po.approve", "stock.receive")
  @Post(":id/close")
  close(@IdParam() id: string): Promise<PurchaseOrderDto> {
    return this.orders.finish(id, "close");
  }
}
