import { useMemo, useState } from "react";
import { Printer, Tag, Trash2 } from "lucide-react";
import { code128Widths, type ItemDto, type PackDto } from "@pos/shared";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Button, Checkbox, Field, Input, Select } from "@/ui/controls";
import { Card, EmptyState, PageHeader } from "@/ui/layout";
import { ItemPicker, itemLabel } from "../inventory/shared";

type Size = "s50x30" | "s38x25" | "a4";
const SIZES: Record<Size, { w: number; h: number; page: string }> = {
  s50x30: { w: 50, h: 30, page: "50mm 30mm" },
  s38x25: { w: 38, h: 25, page: "38mm 25mm" },
  // 3 × 8 labels of 70 × 37 mm on A4
  a4: { w: 70, h: 37, page: "A4" },
};

interface Line {
  item: ItemDto;
  packId: string;
  copies: string;
}

const codeOf = (item: ItemDto, pack: PackDto | undefined) => pack?.barcodes[0] ?? item.code;

/** Code 128 drawn as SVG bars, scaled to the label width; crisp at any printer resolution. */
function Barcode({ value, height }: { value: string; height: number }) {
  const widths = useMemo(() => {
    try {
      return code128Widths(value);
    } catch {
      return null;
    }
  }, [value]);
  if (!widths) return null;
  const quiet = 10;
  const total = widths.reduce((s, n) => s + n, 0) + quiet * 2;
  let x = quiet;
  const bars = widths.map((w, i) => {
    const bar = i % 2 === 0 ? <rect key={i} x={x} y={0} width={w} height={height} /> : null;
    x += w;
    return bar;
  });
  return (
    <svg viewBox={`0 0 ${total} ${height}`} preserveAspectRatio="none" className="block h-full w-full" fill="black" aria-label={value} role="img">
      {bars}
    </svg>
  );
}

function Label({ item, pack, size, showName, showPrice }: { item: ItemDto; pack: PackDto | undefined; size: Size; showName: boolean; showPrice: boolean }) {
  const { locale } = useI18n();
  const money = useMoney();
  const { w, h } = SIZES[size];
  const code = codeOf(item, pack);
  const small = size === "s38x25";
  return (
    <div className="label flex flex-col items-center justify-between overflow-hidden bg-white px-[1.5mm] py-[1mm] text-black" style={{ width: `${w}mm`, height: `${h}mm` }}>
      {showName && (
        <p className={cn("line-clamp-2 w-full text-center font-semibold leading-tight", small ? "text-[7pt]" : "text-[8pt]")}>
          {itemLabel(item, locale)}
          {pack && pack.qtyBase > 1 ? ` · ${locale === "ar" ? pack.nameAr : pack.nameEn}` : ""}
        </p>
      )}
      <div className="w-full flex-1 py-[0.5mm]" style={{ minHeight: "8mm" }}>
        <Barcode value={code} height={40} />
      </div>
      <div className="flex w-full items-baseline justify-between gap-1">
        <span className={cn("font-mono", small ? "text-[6pt]" : "text-[7pt]")} dir="ltr">{code}</span>
        {showPrice && pack?.price != null && <span className={cn("font-bold", small ? "text-[9pt]" : "text-[11pt]")}>{money.format(pack.price)}</span>}
      </div>
    </div>
  );
}

export function LabelsPage() {
  const { t, f, locale, number } = useI18n();
  const [lines, setLines] = useState<Line[]>([]);
  const [size, setSize] = useState<Size>("s50x30");
  const [showName, setShowName] = useState(true);
  const [showPrice, setShowPrice] = useState(true);

  const add = (item: ItemDto) =>
    setLines((ls) => {
      const pack = item.packs.find((p) => p.active && p.qtyBase === 1) ?? item.packs[0];
      const existing = ls.findIndex((l) => l.item.id === item.id && l.packId === pack?.id);
      if (existing >= 0) return ls.map((l, i) => (i === existing ? { ...l, copies: String((Number(l.copies) || 0) + 1) } : l));
      return [...ls, { item, packId: pack?.id ?? "", copies: "1" }];
    });
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const labels = lines.flatMap((l) => Array.from({ length: Math.min(Math.max(Math.floor(Number(l.copies) || 0), 0), 500) }, () => l));
  const { page } = SIZES[size];

  return (
    <>
      <PageHeader
        title={t.labels.title}
        subtitle={t.labels.subtitle}
        actions={
          <Button icon={<Printer className="size-4" />} disabled={labels.length === 0} onClick={() => window.print()}>
            {f(t.labels.print, { n: number(labels.length) })}
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-4">
          <Card className="p-4">
            <ItemPicker onPick={add} autoFocus />
            <p className="mt-2 text-xs text-ink-3">{t.labels.add}</p>
          </Card>
          {lines.length === 0 ? (
            <EmptyState icon={<Tag className="size-6" />} title={t.labels.empty} />
          ) : (
            <Card className="divide-y divide-line">
              {lines.map((l, i) => {
                const pack = l.item.packs.find((p) => p.id === l.packId);
                return (
                  <div key={`${l.item.id}-${i}`} className="flex flex-wrap items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{itemLabel(l.item, locale)}</p>
                      <p className="text-xs text-ink-3" dir={pack?.barcodes[0] ? "ltr" : undefined}>{pack?.barcodes[0] ?? t.labels.noBarcode}</p>
                    </div>
                    <Select value={l.packId} onChange={(e) => set(i, { packId: e.target.value })} className="w-40" aria-label={t.labels.pack}>
                      {l.item.packs
                        .filter((p) => p.active)
                        .map((p) => (
                          <option key={p.id} value={p.id}>{locale === "ar" ? p.nameAr : p.nameEn}</option>
                        ))}
                    </Select>
                    <Input value={l.copies} onChange={(e) => set(i, { copies: e.target.value.replace(/\D/g, "").slice(0, 3) })} inputMode="numeric" dir="ltr" className="w-20 text-center" aria-label={t.labels.copies} />
                    <Button variant="ghost" size="sm" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label={t.labels.remove}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                );
              })}
            </Card>
          )}
        </div>

        <Card className="flex h-fit flex-col gap-4 p-5">
          <Field label={t.labels.size}>
            {(p) => (
              <Select {...p} value={size} onChange={(e) => setSize(e.target.value as Size)}>
                {(Object.keys(SIZES) as Size[]).map((s) => (
                  <option key={s} value={s}>{t.labels.sizes[s]}</option>
                ))}
              </Select>
            )}
          </Field>
          <Checkbox checked={showName} onChange={setShowName} label={t.labels.showName} />
          <Checkbox checked={showPrice} onChange={setShowPrice} label={t.labels.showPrice} />
          <div>
            <p className="mb-2 text-sm font-medium text-ink">{t.labels.preview}</p>
            <div className="grid place-items-center rounded-xl bg-surface-2 p-4">
              {lines[0] ? (
                <div className="shadow-sm ring-1 ring-line">
                  <Label item={lines[0].item} pack={lines[0].item.packs.find((p) => p.id === lines[0]!.packId)} size={size} showName={showName} showPrice={showPrice} />
                </div>
              ) : (
                <Tag className="size-8 text-ink-3" />
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* what the printer gets: one label per page on thermal rolls, a 3 × 8 grid on A4 */}
      <style>{`@media print { @page { size: ${page}; margin: ${size === "a4" ? "10mm 0 0 0" : "0"}; } }`}</style>
      <div className={cn("print-area hidden print:block", size === "a4" && "print:grid print:grid-cols-[repeat(3,70mm)] print:justify-center")}>
        {labels.map((l, i) => (
          <div key={i} className={size === "a4" ? "" : "break-after-page"}>
            <Label item={l.item} pack={l.item.packs.find((p) => p.id === l.packId)} size={size} showName={showName} showPrice={showPrice} />
          </div>
        ))}
      </div>
    </>
  );
}
