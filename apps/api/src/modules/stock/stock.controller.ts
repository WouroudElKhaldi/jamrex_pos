import { Controller, Get, HttpCode, Post } from "@nestjs/common";
import {
  adjustInput,
  countLineInput,
  countStartInput,
  countsQuery,
  movementsQuery,
  receiptsQuery,
  openCartonInput,
  receiveInput,
  stockQuery,
  transferInput,
  type AdjustInput,
  type CountLineInput,
  type CountsQuery,
  type ReceiptsQuery,
  type GoodsReceiptDto,
  type MovementsQuery,
  type OpenCartonInput,
  type Page,
  type ReceiveInput,
  type StockCountDto,
  type StockLevelDto,
  type StockValueDto,
  type StockMoveDto,
  type StockQuery,
  type TransferInput,
  type MovementsPageDto,
} from "@pos/shared";
import { z } from "zod";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequireAnyPermission, RequirePermission } from "../auth/decorators";
import { StockService } from "./stock.service";

@Controller("stock")
export class StockController {
  constructor(private readonly stock: StockService) {}

  @RequirePermission("stock.view")
  @Get()
  levels(@ZQuery(stockQuery) q: StockQuery): Promise<Page<StockLevelDto>> {
    return this.stock.levels(q);
  }

  /** What the stock is worth at cost: only for people who may see costs. */
  @RequirePermission("items.cost_view")
  @Get("value")
  value(): Promise<StockValueDto> {
    return this.stock.value();
  }

  @RequirePermission("stock.view")
  @Get("movements")
  movements(@ZQuery(movementsQuery) q: MovementsQuery): Promise<MovementsPageDto> {
    return this.stock.movements(q);
  }

  @RequirePermission("stock.view")
  @Get("items/:id/moves")
  moves(@IdParam() id: string): Promise<StockMoveDto[]> {
    return this.stock.moves(id);
  }

  // ── goods received ──
  /** purchases (receipts from suppliers) are also read by whoever manages or pays suppliers */
  @RequireAnyPermission("stock.view", "suppliers.manage", "supplier.pay")
  @Get("receipts")
  receipts(@ZQuery(receiptsQuery) q: ReceiptsQuery): Promise<Page<GoodsReceiptDto>> {
    return this.stock.receipts(q);
  }

  @RequireAnyPermission("stock.view", "suppliers.manage", "supplier.pay", "supplier.return")
  @Get("receipts/:id")
  receipt(@IdParam() id: string): Promise<GoodsReceiptDto> {
    return this.stock.receiptHere(id);
  }

  @RequirePermission("stock.receive")
  @Post("receipts")
  receive(@ZBody(receiveInput) input: ReceiveInput): Promise<GoodsReceiptDto> {
    return this.stock.receive(input);
  }

  // ── moves ──
  @RequirePermission("stock.adjust")
  @Post("adjust")
  @HttpCode(204)
  adjust(@ZBody(adjustInput) input: AdjustInput): Promise<void> {
    return this.stock.adjust(input);
  }

  @RequirePermission("stock.transfer")
  @Post("transfer")
  @HttpCode(204)
  transfer(@ZBody(transferInput) input: TransferInput): Promise<void> {
    return this.stock.transfer(input);
  }

  @RequirePermission("stock.transfer")
  @Post("open-carton")
  @HttpCode(204)
  openCarton(@ZBody(openCartonInput) input: OpenCartonInput): Promise<void> {
    return this.stock.openCarton(input);
  }

  // ── stocktake ──
  @RequirePermission("stock.count")
  @Get("counts")
  counts(@ZQuery(countsQuery) q: CountsQuery): Promise<Page<StockCountDto>> {
    return this.stock.counts(q);
  }

  @RequirePermission("stock.count")
  @Post("counts")
  startCount(@ZBody(countStartInput) input: z.infer<typeof countStartInput>): Promise<StockCountDto> {
    return this.stock.startCount(input.locationId, input.note);
  }

  @RequirePermission("stock.count")
  @Post("counts/:id/lines")
  countLine(@IdParam() id: string, @ZBody(countLineInput) input: CountLineInput): Promise<StockCountDto> {
    return this.stock.countLine(id, input);
  }

  @RequirePermission("stock.count_approve")
  @Post("counts/:id/approve")
  approve(@IdParam() id: string): Promise<StockCountDto> {
    return this.stock.approveCount(id);
  }

  @RequirePermission("stock.count")
  @Post("counts/:id/cancel")
  cancel(@IdParam() id: string): Promise<StockCountDto> {
    return this.stock.cancelCount(id);
  }
}
