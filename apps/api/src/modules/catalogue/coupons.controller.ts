import { Controller, Get, Param, Post, Put } from "@nestjs/common";
import { couponInput, type CouponDto, type CouponInput, type CouponRule } from "@pos/shared";
import { IdParam, ZBody } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { CouponsService } from "./coupons.service";

@Controller("coupons")
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  /** Any signed-in person: the till checks a code the customer brought. */
  @Get("check/:code")
  check(@Param("code") code: string): Promise<CouponRule> {
    return this.coupons.resolve(String(code).slice(0, 24));
  }

  @RequirePermission("promotions.manage")
  @Get()
  list(): Promise<CouponDto[]> {
    return this.coupons.list();
  }

  @RequirePermission("promotions.manage")
  @Post()
  create(@ZBody(couponInput) input: CouponInput): Promise<CouponDto> {
    return this.coupons.create(input);
  }

  @RequirePermission("promotions.manage")
  @Put(":id")
  update(@IdParam() id: string, @ZBody(couponInput) input: CouponInput): Promise<CouponDto> {
    return this.coupons.update(id, input);
  }
}
