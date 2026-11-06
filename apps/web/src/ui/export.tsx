import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { toCsv, toXlsx, type Cell, type Page } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Button } from "./controls";
import { useToast } from "./toast";

export type { Cell };

/** "12.50" → 12.5 so Excel can add it up; codes with leading zeros or very long digit runs (barcodes) stay text */
const NUMERIC = /^-?(0|[1-9][0-9]{0,9})([.][0-9]+)?$/;
const asCell = (c: Cell): Cell => (typeof c === "string" && NUMERIC.test(c) ? Number(c) : c);

function save(data: string | Uint8Array, type: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([typeof data === "string" ? data : new Uint8Array(data)], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Minor units → a plain number in major units (12.5), for spreadsheet cells. */
export function useMajor(): (minor: number | null | undefined, code?: string) => number | null {
  const money = useMoney();
  return (minor, code) => (minor == null ? null : minor / 10 ** ((code ? money.byCode.get(code) : money.base)?.minorUnits ?? 2));
}

/** A date and time Excel can sort and filter: "2026-11-06 14:05" in this computer's time zone. */
export function stamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Every page of a cursor-paged list (export wants all rows, not just what is on screen). */
export async function fetchAllPages<T>(path: string, max = 50_000): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  do {
    const sep = path.includes("?") ? "&" : "?";
    const page: Page<T> = await api.get<Page<T>>(`${path}${sep}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}

/**
 * "Export" for any table: Excel (.xlsx) or CSV. `rows` returns the header row first, then the data;
 * it may fetch (for paged lists). Open to everyone who can see the page: it exports only what they see.
 */
export function ExportMenu({ rows, filename, disabled }: { rows: () => Cell[][] | Promise<Cell[][]>; filename: string; disabled?: boolean }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  const run = async (kind: "xlsx" | "csv") => {
    setOpen(false);
    setBusy(true);
    try {
      const data = await rows();
      const base = filename.replace(/[\\/:*?"<>|]+/g, "-");
      if (kind === "xlsx") save(toXlsx(data.map((r, i) => (i === 0 ? r : r.map(asCell))), { sheetName: base, rtl: locale === "ar" }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${base}.xlsx`);
      else save(toCsv(data), "text/csv;charset=utf-8", `${base}.csv`);
    } catch {
      toast("danger", t.exporting.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={box} className="relative print:hidden">
      <Button variant="secondary" icon={<Download className="size-4" />} onClick={() => setOpen((o) => !o)} loading={busy} disabled={disabled} aria-haspopup="menu" aria-expanded={open}>
        {t.exporting.export}
        <ChevronDown className="size-4 text-ink-3" />
      </Button>
      {open && (
        <div role="menu" className="absolute end-0 top-full z-30 mt-1 w-52 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-[var(--shadow-pop)] animate-in">
          <button role="menuitem" onClick={() => void run("xlsx")} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-start text-sm text-ink hover:bg-surface-2">
            <FileSpreadsheet className="size-4 text-ok" />
            {t.exporting.excel}
          </button>
          <button role="menuitem" onClick={() => void run("csv")} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-start text-sm text-ink hover:bg-surface-2">
            <FileText className="size-4 text-ink-3" />
            {t.exporting.csv}
          </button>
        </div>
      )}
    </div>
  );
}
