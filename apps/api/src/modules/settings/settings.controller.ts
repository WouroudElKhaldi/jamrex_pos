import { Controller, Get, Put } from "@nestjs/common";
import { prefixesInput, receiptSettingsInput, taxSettingsInput, type DocumentsDto, type Prefixes, type ReceiptSettings, type TaxSettings } from "@pos/shared";
import { ZBody } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { SettingsService } from "./settings.service";

@Controller("settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Any signed-in person: this is what's printed on the documents they hand out. */
  @Get("documents")
  documents(): Promise<DocumentsDto> {
    return this.settings.documents();
  }

  @RequirePermission("settings.manage")
  @Put("receipt")
  receipt(@ZBody(receiptSettingsInput) input: ReceiptSettings): Promise<ReceiptSettings> {
    return this.settings.saveReceipt(input);
  }

  @RequirePermission("settings.manage")
  @Put("prefixes")
  prefixes(@ZBody(prefixesInput) input: Prefixes): Promise<Prefixes> {
    return this.settings.savePrefixes(input);
  }

  @RequirePermission("settings.manage")
  @Put("tax")
  tax(@ZBody(taxSettingsInput) input: TaxSettings): Promise<TaxSettings> {
    return this.settings.saveTax(input);
  }
}
