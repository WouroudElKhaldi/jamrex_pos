import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Body, Controller, Get, Inject, Param, Post, Put } from "@nestjs/common";
import {
  barcode,
  attributeInput,
  cartonsInput,
  categoryInput,
  lookupInput,
  type AttributeDto,
  type AttributeInput,
  type LookupDto,
  type LookupInput,
  itemInput,
  itemQuery,
  type CartonsInput,
  type CategoryDto,
  type CategoryInput,
  type ItemDto,
  type ItemInputParsed,
  type ItemQuery,
  type Page,
  type PriceHistoryDto,
  type ScanResultDto,
} from "@pos/shared";
import { ENV, type Env } from "../../config/env";
import { AppError } from "../../core/http/app-error";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { AuditService } from "../audit/audit.service";
import { PrismaService } from "../../core/prisma/prisma.service";
import { PHOTO_MAX_BYTES, sniffPhoto } from "./photo";
import { RequirePermission } from "../auth/decorators";
import { CategoriesService } from "./categories.service";
import { ItemsService } from "./items.service";
import { LookupsService } from "./lookups.service";

@Controller()
export class CatalogueController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly items: ItemsService,
    private readonly lookups: LookupsService,
    private readonly db: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ── Photos ──

  /**
   * Store a product photo (raw image bytes, already resized by the browser) and return its URL
   * for the item's imageUrl. Only real webp/jpeg/png bytes are kept, under a random name.
   */
  @RequirePermission("items.edit")
  @Post("items/photo")
  async uploadPhoto(@Body() body: unknown): Promise<{ url: string }> {
    if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError("validation_failed", { photo: ["not_an_image"] });
    if (body.length > PHOTO_MAX_BYTES) throw new AppError("validation_failed", { photo: ["too_large"] });
    const type = sniffPhoto(body);
    if (!type) throw new AppError("validation_failed", { photo: ["not_an_image"] });
    const month = new Date().toISOString().slice(0, 7).replace("-", "/");
    const rel = `items/${month}/${randomBytes(12).toString("hex")}.${type}`;
    const file = path.join(path.resolve(this.env.MEDIA_DIR), rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body, { flag: "wx" });
    const url = `/api/media/${rel}`;
    await this.db.write((tx) => this.audit.record(tx, { action: "item.photo_upload", entity: "item", summary: url }));
    return { url };
  }

  // ── Brands, units, attributes ──
  @RequirePermission("items.view")
  @Get("brands")
  listBrands(): Promise<LookupDto[]> {
    return this.lookups.list("brand");
  }

  @RequirePermission("items.edit")
  @Post("brands")
  createBrand(@ZBody(lookupInput) input: LookupInput): Promise<LookupDto> {
    return this.lookups.create("brand", input);
  }

  @RequirePermission("items.edit")
  @Put("brands/:id")
  updateBrand(@IdParam() id: string, @ZBody(lookupInput) input: LookupInput): Promise<LookupDto> {
    return this.lookups.update("brand", id, input);
  }

  @RequirePermission("items.view")
  @Get("units")
  listUnits(): Promise<LookupDto[]> {
    return this.lookups.list("unit");
  }

  @RequirePermission("items.edit")
  @Post("units")
  createUnit(@ZBody(lookupInput) input: LookupInput): Promise<LookupDto> {
    return this.lookups.create("unit", input);
  }

  @RequirePermission("items.edit")
  @Put("units/:id")
  updateUnit(@IdParam() id: string, @ZBody(lookupInput) input: LookupInput): Promise<LookupDto> {
    return this.lookups.update("unit", id, input);
  }

  @RequirePermission("items.view")
  @Get("attributes")
  listAttributes(): Promise<AttributeDto[]> {
    return this.lookups.attributes();
  }

  @RequirePermission("items.edit")
  @Post("attributes")
  createAttribute(@ZBody(attributeInput) input: AttributeInput): Promise<AttributeDto> {
    return this.lookups.createAttribute(input);
  }

  @RequirePermission("items.edit")
  @Put("attributes/:id")
  updateAttribute(@IdParam() id: string, @ZBody(attributeInput) input: AttributeInput): Promise<AttributeDto> {
    return this.lookups.updateAttribute(id, input);
  }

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
  @Post("items/cartons")
  addCartons(@ZBody(cartonsInput) input: CartonsInput): Promise<{ added: number; updated: number }> {
    return this.items.addCartons(input);
  }

  @RequirePermission("items.edit")
  @Put("items/:id")
  updateItem(@IdParam() id: string, @ZBody(itemInput) input: ItemInputParsed): Promise<ItemDto> {
    return this.items.update(id, input);
  }
}
