import { Controller, Get, Post, Put } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  customerInput,
  customersQuery,
  debtPaymentInput,
  openingDebtInput,
  writeOffInput,
  type CustomerDetailDto,
  type CustomerDto,
  type CustomerInput,
  type CustomersQuery,
  type DebtPaymentDto,
  type DebtPaymentInput,
  type OpeningDebtInput,
  type Page,
  type ReceivableRowDto,
  type StatementLineDto,
  type WriteOffInput,
} from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { CustomersService } from "./customers.service";

@Controller("customers")
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @RequirePermission("customers.view")
  @Get()
  list(@ZQuery(customersQuery) q: CustomersQuery): Promise<Page<CustomerDto>> {
    return this.customers.list(q);
  }

  /** declared before :id so the path doesn't collide */
  @RequirePermission("customers.view")
  @Get("receivables")
  receivables(): Promise<ReceivableRowDto[]> {
    return this.customers.receivables();
  }

  @RequirePermission("customers.edit")
  @Post()
  create(@ZBody(customerInput) input: CustomerInput): Promise<CustomerDto> {
    return this.customers.create(input);
  }

  @RequirePermission("customers.view")
  @Get(":id")
  detail(@IdParam() id: string): Promise<CustomerDetailDto> {
    return this.customers.detail(id);
  }

  @RequirePermission("customers.edit")
  @Put(":id")
  update(@IdParam() id: string, @ZBody(customerInput) input: CustomerInput): Promise<CustomerDto> {
    return this.customers.update(id, input);
  }

  @RequirePermission("customers.view")
  @Get(":id/statement")
  statement(@IdParam() id: string): Promise<StatementLineDto[]> {
    return this.customers.statement(id);
  }

  /** a rep on a round takes many payments an hour; same raised limit as the till */
  @RequirePermission("debt.collect")
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post(":id/payments")
  collect(@IdParam() id: string, @ZBody(debtPaymentInput) input: DebtPaymentInput): Promise<DebtPaymentDto> {
    return this.customers.collect(id, input);
  }

  @RequirePermission("customers.credit_limit")
  @Post(":id/opening")
  opening(@IdParam() id: string, @ZBody(openingDebtInput) input: OpeningDebtInput): Promise<CustomerDetailDto> {
    return this.customers.opening(id, input);
  }

  @RequirePermission("debt.write_off")
  @Post(":id/write-off")
  writeOff(@IdParam() id: string, @ZBody(writeOffInput) input: WriteOffInput): Promise<CustomerDetailDto> {
    return this.customers.writeOff(id, input);
  }
}
