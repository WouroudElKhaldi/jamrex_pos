import { Controller, Get, Post } from "@nestjs/common";
import { purchaseReturnInput, purchaseReturnsQuery, type Page, type PurchaseReturnDto, type PurchaseReturnInput, type PurchaseReturnsQuery } from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequireAnyPermission, RequirePermission } from "../auth/decorators";
import { PurchaseReturnsService } from "./purchase-returns.service";

@Controller("purchase-returns")
export class PurchaseReturnsController {
  constructor(private readonly returns: PurchaseReturnsService) {}

  @RequireAnyPermission("supplier.return", "stock.view", "suppliers.manage", "supplier.pay")
  @Get()
  list(@ZQuery(purchaseReturnsQuery) q: PurchaseReturnsQuery): Promise<Page<PurchaseReturnDto>> {
    return this.returns.list(q);
  }

  @RequireAnyPermission("supplier.return", "stock.view", "suppliers.manage", "supplier.pay")
  @Get(":id")
  detail(@IdParam() id: string): Promise<PurchaseReturnDto> {
    return this.returns.detail(id);
  }

  @RequirePermission("supplier.return")
  @Post()
  create(@ZBody(purchaseReturnInput) input: PurchaseReturnInput): Promise<PurchaseReturnDto> {
    return this.returns.create(input);
  }
}
