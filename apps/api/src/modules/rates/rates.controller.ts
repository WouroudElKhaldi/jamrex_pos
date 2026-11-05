import { Controller, Get, Post, Query } from "@nestjs/common";
import { currencyCode, rateInput, type RateDto, type RateInput, type RateStatusDto } from "@pos/shared";
import { ZBody } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { RatesService } from "./rates.service";

@Controller("rates")
export class RatesController {
  constructor(private readonly rates: RatesService) {}

  /** Everyone signed in can see today's rate (the till shows it). */
  @Get()
  status(): Promise<RateStatusDto> {
    return this.rates.status();
  }

  @Get("history")
  history(@Query("currency") currency?: string): Promise<RateDto[]> {
    return this.rates.history(currency ? currencyCode.parse(currency) : undefined);
  }

  @RequirePermission("rate.set")
  @Post()
  set(@ZBody(rateInput) input: RateInput): Promise<RateDto> {
    return this.rates.set(input);
  }

  @RequirePermission("rate.set")
  @Post("confirm")
  confirm(): Promise<RateStatusDto> {
    return this.rates.confirm();
  }
}
