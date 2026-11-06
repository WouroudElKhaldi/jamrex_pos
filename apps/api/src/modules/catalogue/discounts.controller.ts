import { Controller, Get, Post, Put } from "@nestjs/common";
import { discountInput, type DiscountDto, type DiscountInput, type RunningDiscountsDto } from "@pos/shared";
import { IdParam, ZBody } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { DiscountsService } from "./discounts.service";

@Controller("discounts")
export class DiscountsController {
  constructor(private readonly discounts: DiscountsService) {}

  /** Any signed-in person: the till applies these. */
  @Get("running")
  async running(): Promise<RunningDiscountsDto> {
    return this.discounts.forTill();
  }

  @RequirePermission("promotions.manage")
  @Get()
  list(): Promise<DiscountDto[]> {
    return this.discounts.list();
  }

  @RequirePermission("promotions.manage")
  @Post()
  create(@ZBody(discountInput) input: DiscountInput): Promise<DiscountDto> {
    return this.discounts.create(input);
  }

  @RequirePermission("promotions.manage")
  @Put(":id")
  update(@IdParam() id: string, @ZBody(discountInput) input: DiscountInput): Promise<DiscountDto> {
    return this.discounts.update(id, input);
  }
}
