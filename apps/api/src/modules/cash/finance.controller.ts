import { Controller, Get, HttpCode, Post, Put } from "@nestjs/common";
import {
  cashPlaceInput,
  cashTransfersQuery,
  incomeCategoryInput,
  incomeInput,
  incomeQuery,
  openingBalanceInput,
  statementQuery,
  type CashPlaceDto,
  type CashPlaceInput,
  type CashStatementDto,
  type CashTransferDto,
  type CashTransfersQuery,
  type IncomeCategoryDto,
  type IncomeCategoryInput,
  type IncomeDto,
  type IncomeInput,
  type IncomeQuery,
  type OpeningBalanceInput,
  type StatementQuery,
} from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { FinanceService } from "./finance.service";

@Controller("cash")
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  // ── places ──
  @RequirePermission("settings.manage")
  @Post("places")
  createPlace(@ZBody(cashPlaceInput) input: CashPlaceInput): Promise<CashPlaceDto> {
    return this.finance.savePlace(null, input);
  }

  @RequirePermission("settings.manage")
  @Put("places/:id")
  updatePlace(@IdParam() id: string, @ZBody(cashPlaceInput) input: CashPlaceInput): Promise<CashPlaceDto> {
    return this.finance.savePlace(id, input);
  }

  @RequirePermission("cash.safe")
  @Post("places/:id/opening")
  @HttpCode(204)
  opening(@IdParam() id: string, @ZBody(openingBalanceInput) input: OpeningBalanceInput): Promise<void> {
    return this.finance.opening(id, input);
  }

  /** cash.safe or reports.cash, checked inside */
  @Get("places/:id/statement")
  statement(@IdParam() id: string, @ZQuery(statementQuery) q: StatementQuery): Promise<CashStatementDto> {
    return this.finance.statement(id, q);
  }

  /** cash.safe, reports.cash or cash.transfer, checked inside */
  @Get("transfers")
  transfers(@ZQuery(cashTransfersQuery) q: CashTransfersQuery): Promise<CashTransferDto[]> {
    return this.finance.transfers(q);
  }

  // ── income ──
  @Get("income-categories")
  incomeCategories(): Promise<IncomeCategoryDto[]> {
    return this.finance.incomeCategories();
  }

  @RequirePermission("settings.manage")
  @Post("income-categories")
  createIncomeCategory(@ZBody(incomeCategoryInput) input: IncomeCategoryInput): Promise<IncomeCategoryDto> {
    return this.finance.saveIncomeCategory(null, input);
  }

  @RequirePermission("settings.manage")
  @Put("income-categories/:id")
  updateIncomeCategory(@IdParam() id: string, @ZBody(incomeCategoryInput) input: IncomeCategoryInput): Promise<IncomeCategoryDto> {
    return this.finance.saveIncomeCategory(id, input);
  }

  /** Everyone sees what they recorded; cash.safe / reports.cash see all. */
  @Get("income")
  income(@ZQuery(incomeQuery) q: IncomeQuery): Promise<IncomeDto[]> {
    return this.finance.income(q);
  }

  /** Rights depend on where the money goes (own drawer, safe, bank/wallet/owner), checked inside. */
  @Post("income")
  receive(@ZBody(incomeInput) input: IncomeInput): Promise<IncomeDto> {
    return this.finance.receive(input);
  }
}
