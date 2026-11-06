import { useSyncExternalStore } from "react";
import { elementToCanvas } from "./rasterize";

/**
 * The receipt printer of THIS device (a till, a phone), kept in this browser only.
 *
 * - "browser": the normal print window. With Chrome started with --kiosk-printing it prints
 *   straight to the default printer without asking. Works with any printer Windows knows.
 * - "serial": a printer on a COM port: USB printers with a serial (virtual COM) driver, and
 *   Bluetooth printers paired in Windows (they get a COM port). Chrome/Edge on a computer.
 * - "usb": straight over USB (WebUSB). On Windows only after the printer's driver is swapped for
 *   WinUSB (Zadig); on Android and Linux it works as is.
 * - "bluetooth": Bluetooth Low Energy printers (most small portable ones). Chrome on Android,
 *   Windows and Mac. Older "Bluetooth Classic" printers: pair them in Windows and use "serial".
 *
 * Direct methods send ESC/POS: the receipt is printed as a picture (Arabic comes out right),
 * then paper feed, cut, and the cash drawer kick when asked.
 */
export type PrintMethod = "browser" | "serial" | "usb" | "bluetooth";
export interface PrinterSettings {
  method: PrintMethod;
  /** dots across: 576 for most 80 mm printers, 512 for some, 384 for 58 mm */
  dots: 576 | 512 | 384;
  baudRate: number;
  /** print by itself when a sale is paid */
  auto: boolean;
  /** open the cash drawer (plugged into the printer) when cash was taken */
  drawer: boolean;
  cut: boolean;
  copies: 1 | 2;
}

const KEY = "pos.printer";
const DEFAULTS: PrinterSettings = { method: "browser", dots: 576, baudRate: 9600, auto: false, drawer: false, cut: true, copies: 1 };

function load(): PrinterSettings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<PrinterSettings>) };
  } catch {
    return DEFAULTS;
  }
}
let current = load();
const listeners = new Set<() => void>();
export function savePrinter(patch: Partial<PrinterSettings>): void {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}
export function usePrinter(): PrinterSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
export const printerSettings = () => current;

// ───────────── what each browser can do ─────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
const nav = navigator as any;
export const supports: Record<PrintMethod, boolean> = {
  browser: true,
  serial: !!nav.serial,
  usb: !!nav.usb,
  bluetooth: !!nav.bluetooth,
};

// ───────────── ESC/POS ─────────────

const ESC = 0x1b;
const GS = 0x1d;

/** The picture as 1-bit raster lines (GS v 0), in bands a small printer buffer can take. */
function raster(canvas: HTMLCanvasElement): Uint8Array[] {
  const { width, height } = canvas;
  const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  const bytesPerRow = Math.ceil(width / 8);
  const out: Uint8Array[] = [];
  const BAND = 128;
  for (let y0 = 0; y0 < height; y0 += BAND) {
    const rows = Math.min(BAND, height - y0);
    const band = new Uint8Array(8 + bytesPerRow * rows);
    band.set([GS, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8]);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) {
        const i = ((y0 + y) * width + x) * 4;
        const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
        if (lum < 150) band[8 + y * bytesPerRow + (x >> 3)]! |= 0x80 >> (x & 7);
      }
    }
    out.push(band);
  }
  return out;
}

const drawerKick = () => new Uint8Array([ESC, 0x70, 0x00, 0x19, 0xfa]);
const feedAndCut = (cut: boolean) => new Uint8Array(cut ? [ESC, 0x64, 0x04, GS, 0x56, 0x42, 0x00] : [ESC, 0x64, 0x05]);
const init = () => new Uint8Array([ESC, 0x40]);

// ───────────── the connections ─────────────

interface Link {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

async function serialLink(ask: boolean): Promise<Link> {
  const ports: any[] = await nav.serial.getPorts();
  const port = ports[0] ?? (ask ? await nav.serial.requestPort() : null);
  if (!port) throw new Error("not_connected");
  await port.open({ baudRate: current.baudRate });
  const writer = port.writable.getWriter();
  return {
    write: async (b) => {
      for (let i = 0; i < b.length; i += 4096) await writer.write(b.subarray(i, i + 4096));
    },
    close: async () => {
      await writer.ready;
      writer.releaseLock();
      await port.close();
    },
  };
}

async function usbLink(ask: boolean): Promise<Link> {
  const devices: any[] = await nav.usb.getDevices();
  const dev = devices[0] ?? (ask ? await nav.usb.requestDevice({ filters: [] }) : null);
  if (!dev) throw new Error("not_connected");
  await dev.open();
  if (dev.configuration === null) await dev.selectConfiguration(1);
  // the first interface with a bulk OUT endpoint is the printer's
  let iface: any = null;
  let endpoint: any = null;
  for (const i of dev.configuration.interfaces) {
    const alt = i.alternates[0];
    const ep = alt.endpoints.find((e: any) => e.direction === "out" && e.type === "bulk");
    if (ep) {
      iface = i;
      endpoint = ep;
      break;
    }
  }
  if (!iface) throw new Error("no_printer_interface");
  await dev.claimInterface(iface.interfaceNumber);
  return {
    write: async (b) => {
      for (let i = 0; i < b.length; i += 4096) await dev.transferOut(endpoint.endpointNumber, b.subarray(i, i + 4096));
    },
    close: async () => {
      await dev.releaseInterface(iface.interfaceNumber);
      await dev.close();
    },
  };
}

// services portable BLE printers use for "write bytes to print"
const BLE_SERVICES = ["000018f0-0000-1000-8000-00805f9b34fb", "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "0000ff00-0000-1000-8000-00805f9b34fb", "0000ae30-0000-1000-8000-00805f9b34fb"];
let bleChar: any = null;
let bleChunk = 180;

async function bluetoothLink(ask: boolean): Promise<Link> {
  if (!bleChar || !bleChar.service.device.gatt.connected) {
    if (bleChar) await bleChar.service.device.gatt.connect();
    else {
      if (!ask) throw new Error("not_connected");
      const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
      const server = await device.gatt.connect();
      for (const uuid of BLE_SERVICES) {
        const service = await server.getPrimaryService(uuid).catch(() => null);
        if (!service) continue;
        const chars: any[] = await service.getCharacteristics();
        const c = chars.find((x) => x.properties.writeWithoutResponse || x.properties.write);
        if (c) {
          bleChar = c;
          break;
        }
      }
      if (!bleChar) throw new Error("no_printer_interface");
    }
  }
  const c = bleChar;
  const send = async (part: Uint8Array) => (c.properties.writeWithoutResponse ? c.writeValueWithoutResponse(part) : c.writeValue(part));
  return {
    write: async (b) => {
      for (let i = 0; i < b.length; ) {
        const part = b.subarray(i, i + bleChunk);
        try {
          await send(part);
          i += part.length;
        } catch (e) {
          // the link takes smaller pieces: drop to the size every BLE link accepts
          if (bleChunk > 20) bleChunk = 20;
          else throw e;
        }
      }
    },
    close: async () => undefined,
  };
}

function open(ask: boolean): Promise<Link> {
  if (current.method === "serial") return serialLink(ask);
  if (current.method === "usb") return usbLink(ask);
  if (current.method === "bluetooth") return bluetoothLink(ask);
  throw new Error("browser_printing");
}

/** Asks the browser for the printer (a click is needed for that). Remembered for next time where the browser allows. */
export async function connectPrinter(): Promise<void> {
  if (current.method === "bluetooth") bleChar = null;
  const link = await open(true);
  await link.close();
}

async function send(parts: Uint8Array[], ask = false): Promise<void> {
  const link = await open(ask);
  try {
    for (const p of parts) await link.write(p);
  } finally {
    await link.close().catch(() => undefined);
  }
}

/** Prints an element (the receipt's printer copy) on the direct printer. */
export async function printDirect(el: HTMLElement, opts: { drawer?: boolean } = {}): Promise<void> {
  const canvas = await elementToCanvas(el, current.dots);
  const body = raster(canvas);
  const parts: Uint8Array[] = [];
  if (opts.drawer && current.drawer) parts.push(drawerKick());
  for (let n = 0; n < current.copies; n++) parts.push(init(), ...body, feedAndCut(current.cut));
  await send(parts);
}

export const openDrawer = () => send([drawerKick()]);

/** A short test page: a ruler across the full width shows whether "dots" is right. */
export async function testPrint(el: HTMLElement): Promise<void> {
  const canvas = await elementToCanvas(el, current.dots);
  await send([init(), ...raster(canvas), feedAndCut(current.cut)], true);
}
