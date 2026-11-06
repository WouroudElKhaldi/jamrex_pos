import { Controller, Get, Post, Put } from "@nestjs/common";
import {
  supplierAdjustInput,
  supplierInput,
  supplierOpeningInput,
  suppliersQuery,
  type Page,
  type PayableRowDto,
  type SupplierAdjustInput,
  type SupplierDto,
  type SupplierInput,
  type SupplierOpeningInput,
  type SuppliersQuery,
  type SupplierStatementLineDto,
} from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequireAnyPermission, RequirePermission } from "../auth/decorators";
import { SuppliersService } from "./suppliers.service";

@Controller("suppliers")
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  /** paying a supplier needs to find them too */
  @RequireAnyPermission("suppliers.manage", "supplier.pay")
  @Get()
  list(@ZQuery(suppliersQuery) q: SuppliersQuery): Promise<Page<SupplierDto>> {
    return this.suppliers.list(q);
  }

  /** declared before :id so the path doesn't collide */
  @RequireAnyPermission("suppliers.manage", "supplier.pay")
  @Get("payables")
  payables(): Promise<PayableRowDto[]> {
    return this.suppliers.payables();
  }

  @RequirePermission("suppliers.manage")
  @Post()
  create(@ZBody(supplierInput) input: SupplierInput): Promise<SupplierDto> {
    return this.suppliers.create(input);
  }

  @RequireAnyPermission("suppliers.manage", "supplier.pay")
  @Get(":id")
  detail(@IdParam() id: string): Promise<SupplierDto> {
    return this.suppliers.detail(id);
  }

  @RequirePermission("suppliers.manage")
  @Put(":id")
  update(@IdParam() id: string, @ZBody(supplierInput) input: SupplierInput): Promise<SupplierDto> {
    return this.suppliers.update(id, input);
  }

  @RequireAnyPermission("suppliers.manage", "supplier.pay")
  @Get(":id/statement")
  statement(@IdParam() id: string): Promise<SupplierStatementLineDto[]> {
    return this.suppliers.statement(id);
  }

  @RequirePermission("supplier.pay")
  @Post(":id/opening")
  opening(@IdParam() id: string, @ZBody(supplierOpeningInput) input: SupplierOpeningInput): Promise<SupplierDto> {
    return this.suppliers.opening(id, input);
  }

  @RequirePermission("supplier.pay")
  @Post(":id/adjust")
  adjust(@IdParam() id: string, @ZBody(supplierAdjustInput) input: SupplierAdjustInput): Promise<SupplierDto> {
    return this.suppliers.adjust(id, input);
  }
}
