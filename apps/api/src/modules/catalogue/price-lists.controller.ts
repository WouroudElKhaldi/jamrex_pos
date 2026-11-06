import { Controller, Get, Post, Put } from "@nestjs/common";
import { listPriceInput, priceListInput, type ListPriceInput, type PriceListDto, type PriceListInput, type PriceListRowDto, type PriceRulesDto } from "@pos/shared";
import { IdParam, ZBody } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { PriceListsService } from "./price-lists.service";

@Controller("price-lists")
export class PriceListsController {
  constructor(private readonly lists: PriceListsService) {}

  /** Any signed-in person: the till, sales and customers show list names. */
  @Get()
  list(): Promise<PriceListDto[]> {
    return this.lists.list();
  }

  /** Any signed-in person: the till prices carts with these. */
  @Get("rules")
  rules(): Promise<PriceRulesDto[]> {
    return this.lists.rules();
  }

  @RequirePermission("pricelists.manage")
  @Post()
  create(@ZBody(priceListInput) input: PriceListInput): Promise<PriceListDto> {
    return this.lists.create(input);
  }

  @RequirePermission("pricelists.manage")
  @Put(":id")
  update(@IdParam() id: string, @ZBody(priceListInput) input: PriceListInput): Promise<PriceListDto> {
    return this.lists.update(id, input);
  }

  @RequirePermission("pricelists.manage")
  @Get(":id/rows")
  rows(@IdParam() id: string): Promise<PriceListRowDto[]> {
    return this.lists.rows(id);
  }

  @RequirePermission("pricelists.manage")
  @Post(":id/prices")
  setPrice(@IdParam() id: string, @ZBody(listPriceInput) input: ListPriceInput): Promise<PriceListRowDto> {
    return this.lists.setPrice(id, input);
  }
}
