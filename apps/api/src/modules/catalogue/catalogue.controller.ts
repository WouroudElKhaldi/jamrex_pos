import { Controller, Get, Param, Post, Put } from "@nestjs/common";
import {
  barcode,
  categoryInput,
  itemInput,
  itemQuery,
  type CategoryDto,
  type CategoryInput,
  type ItemDto,
  type ItemInputParsed,
  type ItemQuery,
  type Page,
  type PriceHistoryDto,
  type ScanResultDto,
} from "@pos/shared";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { CategoriesService } from "./categories.service";
import { ItemsService } from "./items.service";

@Controller()
export class CatalogueController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly items: ItemsService,
  ) {}

  // ── Categories ──
  @RequirePermission("items.view")
  @Get("categories")
  listCategories(): Promise<CategoryDto[]> {
    return this.categories.list();
  }

  @RequirePermission("items.edit")
  @Post("categories")
  createCategory(@ZBody(categoryInput) input: CategoryInput): Promise<CategoryDto> {
    return this.categories.create(input);
  }

  @RequirePermission("items.edit")
  @Put("categories/:id")
  updateCategory(@IdParam() id: string, @ZBody(categoryInput) input: CategoryInput): Promise<CategoryDto> {
    return this.categories.update(id, input);
  }

  // ── Items ──
  @RequirePermission("items.view")
  @Get("items")
  listItems(@ZQuery(itemQuery) q: ItemQuery): Promise<Page<ItemDto>> {
    return this.items.list(q);
  }

  /** The till's scan lookup. Only `sell` is needed: the cashier must not need product-edit rights to scan. */
  @RequirePermission("sell")
  @Get("scan/:code")
  scan(@Param("code") code: string): Promise<ScanResultDto> {
    return this.items.scan(barcode.parse(code));
  }

  @RequirePermission("sell")
  @Get("packs/:id")
  pack(@IdParam() id: string): Promise<ScanResultDto> {
    return this.items.byPack(id);
  }

  @RequirePermission("items.view")
  @Get("items/:id")
  getItem(@IdParam() id: string): Promise<ItemDto> {
    return this.items.get(id);
  }

  @RequirePermission("items.view")
  @Get("items/:id/prices")
  priceHistory(@IdParam() id: string): Promise<PriceHistoryDto[]> {
    return this.items.priceHistory(id);
  }

  @RequirePermission("items.edit")
  @Post("items")
  createItem(@ZBody(itemInput) input: ItemInputParsed): Promise<ItemDto> {
    return this.items.create(input);
  }

  @RequirePermission("items.edit")
  @Put("items/:id")
  updateItem(@IdParam() id: string, @ZBody(itemInput) input: ItemInputParsed): Promise<ItemDto> {
    return this.items.update(id, input);
  }
}
