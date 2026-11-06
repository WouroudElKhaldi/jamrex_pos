import { useDeferredValue, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer, Search } from "lucide-react";
import { useI18n } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { Button, Input, Select } from "@/ui/controls";
import { Card } from "@/ui/layout";
import { ExportMenu, type Cell } from "@/ui/export";
import { categoriesQuery } from "../products/ProductsPage";
import { usePeriod } from "../finance/shared";

/** Period, category and search: the filters every item report shares. */
export function useReportFilters() {
  const { t, pick } = useI18n();
  const period = usePeriod("month");
  const categories = useQuery(categoriesQuery);
  const [categoryId, setCategoryId] = useState("");
  const [text, setText] = useState("");
  const search = useDeferredValue(text.trim().toLowerCase());
  const params = new URLSearchParams({ from: period.from, to: period.to, ...(categoryId ? { categoryId } : {}) });
  const bar = (
    <div className="mb-4 flex flex-col gap-3 print:hidden">
      {period.bar}
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.itemReports.search} className="h-10 ps-10" aria-label={t.app.search} />
        </div>
        <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="h-10 w-56" aria-label={t.itemReports.allCategories}>
          <option value="">{t.itemReports.allCategories}</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>{pick(c)}</option>
          ))}
        </Select>
      </div>
    </div>
  );
  const matches = (r: { nameAr: string; nameEn: string; code: string }) => !search || `${r.nameAr} ${r.nameEn} ${r.code}`.toLowerCase().includes(search);
  return { ...period, params, bar, matches };
}

/** Export (Excel or CSV, for everyone who can open the report) and print. */
export function ReportActions({ csv, filename }: { csv: () => Cell[][]; filename: string }) {
  const { t } = useI18n();
  return (
    <>
      <ExportMenu rows={csv} filename={filename.replace(/[.]csv$/, "")} />
      <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>
        {t.itemReports.print}
      </Button>
    </>
  );
}

export function Tile({ label, value, tone, hint }: { label: string; value: ReactNode; tone?: "ok" | "danger"; hint?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-ink-3">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums", tone === "ok" ? "text-ok" : tone === "danger" ? "text-danger" : "text-ink")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
    </Card>
  );
}
