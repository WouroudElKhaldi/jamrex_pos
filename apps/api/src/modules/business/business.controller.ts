import { Body, Controller, Delete, Get, Param, Post, Put, Query } from "@nestjs/common";
import {
  branchInput,
  businessInput,
  currencyCode,
  currencyInput,
  id as idSchema,
  locationInput,
  salesRulesInput,
  type SalesRules,
  type LocationDto,
  type LocationInput,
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
  @Get("settings/sales-rules")
  salesRules(): Promise<SalesRules> {
    return this.business.salesRules();
  }

  @RequirePermission("settings.manage")
  @Put("settings/sales-rules")
  updateSalesRules(@ZBody(salesRulesInput) input: SalesRules): Promise<SalesRules> {
    return this.business.updateSalesRules(input);
  }

  @RequirePermission("settings.manage")
  @Put("business")
  update(@ZBody(businessInput) input: BusinessInput): Promise<BusinessDto> {
    return this.business.update(input);
  }

  @RequirePermission("settings.manage")
  @Post("business/logo")
  setLogo(@Body() body: unknown): Promise<BusinessDto> {
    return this.business.setLogo(body);
  }

  @RequirePermission("settings.manage")
  @Delete("business/logo")
  removeLogo(): Promise<BusinessDto> {
    return this.business.setLogo(null);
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

  @RequirePermission("branches.manage")
  @Post("branches/:id/locations")
  createLocation(@IdParam() branchId: string, @ZBody(locationInput) input: LocationInput): Promise<LocationDto> {
    return this.business.saveLocation(null, branchId, input);
  }

  @RequirePermission("branches.manage")
  @Put("branches/:branchId/locations/:id")
  updateLocation(@IdParam("branchId") branchId: string, @IdParam() id: string, @ZBody(locationInput) input: LocationInput): Promise<LocationDto> {
    return this.business.saveLocation(id, branchId, input);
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
