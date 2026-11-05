import { Controller, Get, HttpCode, Post, Put } from "@nestjs/common";
import {
  cashTransferInput,
  closeShiftInput,
  expenseCategoryInput,
  expenseInput,
  expenseQuery,
  openShiftInput,
  otherIncomeInput,
  reportPeriod,
  reviewInput,
  type CashPlaceDto,
  type CashTransferInput,
  type CloseShiftInput,
  type ExpenseCategoryDto,
  type ExpenseCategoryInput,
  type ExpenseDto,
  type ExpenseInput,
  type ExpenseQuery,
  type MoneyReportDto,
  type OpenShiftInput,
  type OtherIncomeInput,
  type ReportPeriod,
  type ReviewInput,
  type ShiftDto,
} from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { CashService } from "./cash.service";

@Controller("cash")
export class CashController {
  constructor(private readonly cash: CashService) {}

  /** Places are listed for anyone signed in (the till needs the drawers); balances only with rights. */
  @Get("places")
  places(): Promise<CashPlaceDto[]> {
    return this.cash.places();
  }

  // ── shifts ──
  @Get("shift")
  current(): Promise<ShiftDto | null> {
    return this.cash.current();
  }

  @RequirePermission("drawer.open")
  @Get("shifts")
  shifts(): Promise<ShiftDto[]> {
    return this.cash.shifts();
  }

  @RequirePermission("drawer.open")
  @Post("shifts")
  open(@ZBody(openShiftInput) input: OpenShiftInput): Promise<ShiftDto> {
    return this.cash.open(input);
  }

  @RequirePermission("drawer.close")
  @Post("shifts/:id/close")
  close(@IdParam() id: string, @ZBody(closeShiftInput) input: CloseShiftInput): Promise<ShiftDto> {
    return this.cash.close(id, input);
  }

  // ── expenses ──
  @Get("expense-categories")
  categories(): Promise<ExpenseCategoryDto[]> {
    return this.cash.categories();
  }

  @RequirePermission("settings.manage")
  @Post("expense-categories")
  createCategory(@ZBody(expenseCategoryInput) input: ExpenseCategoryInput): Promise<ExpenseCategoryDto> {
    return this.cash.saveCategory(null, input);
  }

  @RequirePermission("settings.manage")
  @Put("expense-categories/:id")
  updateCategory(@IdParam() id: string, @ZBody(expenseCategoryInput) input: ExpenseCategoryInput): Promise<ExpenseCategoryDto> {
    return this.cash.saveCategory(id, input);
  }

  @RequirePermission("cash.expense")
  @Get("expenses")
  expenses(@ZQuery(expenseQuery) q: ExpenseQuery): Promise<ExpenseDto[]> {
    return this.cash.expenses(q);
  }

  /** Money in and out over a period, by category and by source. */
  @RequirePermission("reports.cash")
  @Get("report")
  report(@ZQuery(reportPeriod) q: ReportPeriod): Promise<MoneyReportDto> {
    return this.cash.report(q);
  }

  @RequirePermission("cash.expense")
  @Post("expenses")
  expense(@ZBody(expenseInput) input: ExpenseInput): Promise<ExpenseDto> {
    return this.cash.expense(input);
  }

  @RequirePermission("cash.expense_approve")
  @Post("expenses/:id/review")
  review(@IdParam() id: string, @ZBody(reviewInput) input: ReviewInput): Promise<ExpenseDto> {
    return this.cash.review(id, input);
  }

  // ── movements ──
  /** Rights are checked inside, per source and destination (drawer, safe, head office). */
  @Post("transfers")
  @HttpCode(204)
  transfer(@ZBody(cashTransferInput) input: CashTransferInput): Promise<void> {
    return this.cash.transfer(input);
  }

  @RequirePermission("drawer.open")
  @Post("other-income")
  @HttpCode(204)
  otherIncome(@ZBody(otherIncomeInput) input: OtherIncomeInput): Promise<void> {
    return this.cash.otherIncome(input);
  }
}
