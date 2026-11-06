import { Controller, Get, Param, Post } from "@nestjs/common";
import {
  invoiceInput,
  invoicesQuery,
  quoteInput,
  quotesQuery,
  type InvoiceDetailDto,
  type InvoiceDto,
  type InvoiceInput,
  type InvoicesQuery,
  type Page,
  type QuoteDto,
  type QuoteInput,
  type QuotesQuery,
} from "@pos/shared";
import { AppError } from "../../core/http/app-error";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { DocumentsService } from "./documents.service";

@Controller()
export class DocumentsController {
  constructor(private readonly docs: DocumentsService) {}

  @RequirePermission("sales.quote")
  @Get("quotes")
  quotes(@ZQuery(quotesQuery) q: QuotesQuery): Promise<Page<QuoteDto>> {
    return this.docs.quotes(q);
  }

  @RequirePermission("sales.quote")
  @Post("quotes")
  createQuote(@ZBody(quoteInput) input: QuoteInput): Promise<QuoteDto> {
    return this.docs.createQuote(input);
  }

  @RequirePermission("sales.quote")
  @Get("quotes/:id")
  quote(@IdParam() id: string): Promise<QuoteDto> {
    return this.docs.quote(id);
  }

  @RequirePermission("sales.quote")
  @Post("quotes/:id/cancel")
  cancelQuote(@IdParam() id: string): Promise<QuoteDto> {
    return this.docs.cancelQuote(id);
  }

  @RequirePermission("sales.invoice")
  @Get("invoices")
  invoices(@ZQuery(invoicesQuery) q: InvoicesQuery): Promise<Page<InvoiceDto>> {
    return this.docs.invoices(q);
  }

  @RequirePermission("sales.invoice")
  @Post("invoices")
  issue(@ZBody(invoiceInput) input: InvoiceInput): Promise<InvoiceDetailDto> {
    return this.docs.issueInvoice(input);
  }

  @RequirePermission("sales.invoice")
  @Get("invoices/for-sale/:saleId")
  forSale(@Param("saleId") saleId: string): Promise<{ invoice: { id: string; number: number } | null }> {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(saleId)) throw new AppError("not_found");
    return this.docs.invoiceForSale(saleId).then((invoice) => ({ invoice }));
  }

  @RequirePermission("sales.invoice")
  @Get("invoices/:id")
  invoice(@IdParam() id: string): Promise<InvoiceDetailDto> {
    return this.docs.invoice(id);
  }
}
