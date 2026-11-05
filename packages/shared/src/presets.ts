import type { CurrencyInput } from "./schemas/business.js";

/** Country presets offered by the setup wizard. Nothing here is hard-wired into the system. */
export interface CountryPreset {
  key: string;
  ar: string;
  en: string;
  baseCurrency: string;
  currencies: CurrencyInput[];
}

export const COUNTRY_PRESETS: readonly CountryPreset[] = [
  {
    key: "lebanon",
    ar: "لبنان: دولار وليرة",
    en: "Lebanon: USD and LBP",
    baseCurrency: "USD",
    currencies: [
      { code: "USD", nameAr: "دولار", nameEn: "US dollar", symbol: "$", minorUnits: 2, roundingStep: 1, active: true },
      { code: "LBP", nameAr: "ليرة لبنانية", nameEn: "Lebanese pound", symbol: "ل.ل.", minorUnits: 0, roundingStep: 5000, active: true },
    ],
  },
  {
    key: "usd_only",
    ar: "دولار فقط",
    en: "US dollar only",
    baseCurrency: "USD",
    currencies: [{ code: "USD", nameAr: "دولار", nameEn: "US dollar", symbol: "$", minorUnits: 2, roundingStep: 1, active: true }],
  },
];
