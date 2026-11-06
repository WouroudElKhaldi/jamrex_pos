import type { Branch, Business, Currency } from "@prisma/client";
import type { BranchDto, BusinessDto, CurrencyDto } from "@pos/shared";

export const toBranchDto = (b: Branch): BranchDto => ({
  id: b.id,
  code: b.code,
  nameAr: b.nameAr,
  nameEn: b.nameEn,
  addressAr: b.addressAr,
  addressEn: b.addressEn,
  phone: b.phone,
  active: b.active,
});

export const toBusinessDto = (b: Business): BusinessDto => ({
  nameAr: b.nameAr,
  nameEn: b.nameEn,
  brandColor: b.brandColor,
  baseCurrency: b.baseCurrency,
  defaultLocale: b.defaultLocale === "en" ? "en" : "ar",
  digits: b.digits === "arab" ? "arab" : "latn",
  logo: b.logoPath,
});

export const toCurrencyDto = (c: Currency): CurrencyDto => ({
  code: c.code,
  nameAr: c.nameAr,
  nameEn: c.nameEn,
  symbol: c.symbol,
  minorUnits: c.minorUnits,
  roundingStep: c.roundingStep,
  isBase: c.isBase,
  active: c.active,
});
