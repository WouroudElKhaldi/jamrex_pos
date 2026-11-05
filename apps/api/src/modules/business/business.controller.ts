import { Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import {
  branchInput,
  businessInput,
  currencyCode,
  currencyInput,
  id as idSchema,
  type LocationDto,
  type BranchDto,
  type BranchInput,
  type BusinessDto,
  type BusinessInput,
  type CurrencyDto,
  type CurrencyInput,
} from "@pos/shared";
import { IdParam, ZBody } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { BusinessService } from "./business.service";

@Controller()
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  @Get("business")
  get(): Promise<BusinessDto> {
    return this.business.get();
  }

  @RequirePermission("settings.manage")
  @Put("business")
  update(@ZBody(businessInput) input: BusinessInput): Promise<BusinessDto> {
    return this.business.update(input);
  }

  @Get("branches")
  branches(): Promise<BranchDto[]> {
    return this.business.branches();
  }

  @RequirePermission("branches.manage")
  @Post("branches")
  createBranch(@ZBody(branchInput) input: BranchInput): Promise<BranchDto> {
    return this.business.createBranch(input);
  }

  @RequirePermission("branches.manage")
  @Put("branches/:id")
  updateBranch(@IdParam() id: string, @ZBody(branchInput) input: BranchInput): Promise<BranchDto> {
    return this.business.updateBranch(id, input);
  }

  @Get("locations")
  locations(@Query("branchId") branchId?: string): Promise<LocationDto[]> {
    return this.business.locations(branchId ? idSchema.parse(branchId) : undefined);
  }

  @Get("currencies")
  currencies(): Promise<CurrencyDto[]> {
    return this.business.currencies();
  }

  @RequirePermission("settings.manage")
  @Put("currencies/:code")
  updateCurrency(@Param("code") code: string, @ZBody(currencyInput) input: CurrencyInput): Promise<CurrencyDto> {
    return this.business.updateCurrency(currencyCode.parse(code), input);
  }
}
