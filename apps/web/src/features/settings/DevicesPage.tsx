import { useRef, useState } from "react";
import { Bluetooth, Cable, Check, Monitor, Printer, ScanLine, Usb } from "lucide-react";
import type { ScanResultDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useDocuments } from "@/lib/documents";
import { connectPrinter, openDrawer, savePrinter, supports, testPrint, usePrinter, type PrintMethod } from "@/lib/printer";
import { hasArabic, latinize, useScanner } from "@/lib/scanner";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Select, Switch } from "@/ui/controls";
import { Alert, Badge, Card, PageHeader } from "@/ui/layout";
import { CameraScanButton } from "@/ui/CameraScan";

const METHODS: { key: PrintMethod; icon: typeof Printer }[] = [
  { key: "browser", icon: Monitor },
  { key: "serial", icon: Cable },
  { key: "usb", icon: Usb },
  { key: "bluetooth", icon: Bluetooth },
];

/** This device's receipt printer and barcode scanner. Kept on this device only: each till has its own. */
export function DevicesPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t.devices.title} subtitle={t.devices.subtitle} />
      <div className="grid max-w-5xl grid-cols-1 gap-4 xl:grid-cols-2">
        <PrinterCard />
        <ScannerCard />
      </div>
    </>
  );
}

function PrinterCard() {
  const { t, dateTime, pick } = useI18n();
  const { me } = useSession();
  const { receipt } = useDocuments();
  const p = usePrinter();
  const test = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ busy?: string; ok?: string; error?: string }>({});
  const direct = p.method !== "browser";
  const run = async (key: string, fn: () => Promise<void>, ok: string) => {
    setState({ busy: key });
    try {
      await fn();
      setState({ ok });
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setState({ error: m === "not_connected" ? t.devices.notConnected : m === "no_printer_interface" ? t.devices.noInterface : m.includes("cancel") || m.includes("No port selected") || m.includes("No device selected") ? t.devices.cancelled : `${t.devices.failed} (${m})` });
    }
  };

  return (
    <Card className="flex flex-col gap-5 p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand"><Printer className="size-5" /></span>
        <div>
          <h2 className="font-semibold text-ink">{t.devices.printer}</h2>
          <p className="text-xs text-ink-3">{t.devices.printerHint}</p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {METHODS.map(({ key, icon: Icon }) => {
          const on = p.method === key;
          const can = supports[key];
          return (
            <button
              key={key}
              type="button"
              disabled={!can}
              onClick={() => {
                savePrinter({ method: key });
                setState({});
              }}
              aria-pressed={on}
              className={cn("flex flex-col gap-1 rounded-xl border p-3 text-start transition disabled:cursor-not-allowed disabled:opacity-50", on ? "border-brand bg-brand-soft" : "border-line hover:border-ink-3")}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Icon className="size-4" />
                {t.devices.methods[key]}
                {on && <Check className="ms-auto size-4 text-brand" />}
              </span>
              <span className="text-xs leading-relaxed text-ink-3">{can ? t.devices.methodHints[key] : t.devices.notInBrowser}</span>
            </button>
          );
        })}
      </div>

      {p.method === "browser" && (
        <div className="rounded-xl bg-surface-2 p-4 text-sm text-ink-2">
          <p className="font-medium text-ink">{t.devices.silentTitle}</p>
          <p className="mt-1">{t.devices.silentBody}</p>
          <code className="mt-2 block overflow-x-auto rounded-lg bg-surface px-3 py-2 text-xs text-ink" dir="ltr">"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing {location.origin}/sell</code>
        </div>
      )}

      {direct && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Button icon={<Printer className="size-4" />} loading={state.busy === "connect"} onClick={() => void run("connect", connectPrinter, t.devices.connected)}>{t.devices.connect}</Button>
            <Button variant="secondary" loading={state.busy === "test"} onClick={() => void run("test", () => testPrint(test.current!), t.devices.testSent)}>{t.devices.test}</Button>
            <Button variant="secondary" loading={state.busy === "drawer"} onClick={() => void run("drawer", openDrawer, t.devices.drawerSent)}>{t.devices.openDrawer}</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.devices.width} hint={t.devices.widthHint}>
              {(f) => (
                <Select {...f} value={p.dots} onChange={(e) => savePrinter({ dots: Number(e.target.value) as 576 | 512 | 384 })}>
                  <option value={576}>80 mm · 576</option>
                  <option value={512}>80 mm · 512</option>
                  <option value={384}>58 mm · 384</option>
                </Select>
              )}
            </Field>
            {p.method === "serial" && (
              <Field label={t.devices.baud} hint={t.devices.baudHint}>
                {(f) => (
                  <Select {...f} value={p.baudRate} onChange={(e) => savePrinter({ baudRate: Number(e.target.value) })}>
                    {[9600, 19200, 38400, 57600, 115200].map((b) => <option key={b} value={b}>{b}</option>)}
                  </Select>
                )}
              </Field>
            )}
            <Field label={t.devices.copies}>
              {(f) => (
                <Select {...f} value={p.copies} onChange={(e) => savePrinter({ copies: Number(e.target.value) as 1 | 2 })}>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </Select>
              )}
            </Field>
          </div>
          <Switch checked={p.cut} onChange={(cut) => savePrinter({ cut })} label={t.devices.cut} />
          <Switch checked={p.drawer} onChange={(drawer) => savePrinter({ drawer })} label={t.devices.drawer} />
        </div>
      )}
      <Switch checked={p.auto} onChange={(auto) => savePrinter({ auto })} label={t.devices.auto} />

      {state.ok && <p className="flex items-center gap-2 text-sm font-medium text-ok"><Check className="size-4" />{state.ok}</p>}
      {state.error && <Alert>{state.error}</Alert>}

      {/* the test page, laid out off screen at the paper's width */}
      <div aria-hidden className="pointer-events-none fixed top-0 -left-[200mm] bg-white px-[4mm] py-[3mm] text-black" style={{ width: `${Number(receipt.paper)}mm`, fontFamily: "var(--font-sans)" }}>
        <div ref={test} className="bg-white text-center text-[13px] leading-snug">
          <p className="text-[20px] font-bold">{pick(me.business)}</p>
          <p className="mt-1 font-semibold">{t.devices.testTitle}</p>
          <p>{dateTime(new Date().toISOString())}</p>
          <p className="mt-2 border-y-2 border-black py-1 text-[12px]">تجربة الطباعة: عربي ١٢٣ · English 123</p>
          <div className="mt-2 flex justify-between text-[11px] font-bold"><span>|◀</span><span>{t.devices.edgeToEdge}</span><span>▶|</span></div>
          <div className="mt-1 h-3 bg-[repeating-linear-gradient(90deg,#000_0_2px,transparent_2px_8px)]" />
        </div>
      </div>
    </Card>
  );
}

function ScannerCard() {
  const { t, locale } = useI18n();
  const [seen, setSeen] = useState<{ code: string; fixed: string | null; name: string | null } | null>(null);
  const read = async (code: string) => {
    const fixed = hasArabic(code) ? latinize(code) : null;
    const r = await api.get<ScanResultDto>(`/scan/${encodeURIComponent(fixed ?? code)}`).catch(() => null);
    setSeen({ code, fixed, name: r ? (locale === "ar" ? r.item.nameAr : r.item.nameEn) : null });
  };
  useScanner((code) => void read(code));
  return (
    <Card className="flex flex-col gap-5 p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand"><ScanLine className="size-5" /></span>
        <div>
          <h2 className="font-semibold text-ink">{t.devices.scanner}</h2>
          <p className="text-xs text-ink-3">{t.devices.scannerHint}</p>
        </div>
      </div>
      <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm text-ink-2">
        {t.devices.scannerSteps.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <div className="grid min-h-28 place-items-center rounded-xl border-2 border-dashed border-line p-4 text-center">
        {seen ? (
          <div className="flex flex-col items-center gap-1.5">
            <bdi dir="ltr" className="font-mono text-lg font-bold text-ink">{seen.fixed ?? seen.code}</bdi>
            {seen.fixed && <span className="text-xs text-ink-3">{t.devices.fixedLayout}</span>}
            {seen.name ? <Badge tone="ok">{seen.name}</Badge> : <Badge>{t.devices.unknownItem}</Badge>}
          </div>
        ) : (
          <p className="text-sm text-ink-3">{t.devices.scanHere}</p>
        )}
      </div>
      <CameraScanButton onCode={(c) => void read(c)} className="self-start" />
      <div className="rounded-xl bg-surface-2 p-4 text-sm text-ink-2">
        <p className="font-medium text-ink">{t.devices.shortcutsTitle}</p>
        <ul className="mt-1 flex list-disc flex-col gap-1 ps-5">
          {t.devices.shortcuts.map((s) => <li key={s}>{s}</li>)}
        </ul>
      </div>
    </Card>
  );
}
