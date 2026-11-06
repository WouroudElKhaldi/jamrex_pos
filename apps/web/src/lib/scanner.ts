import { useEffect, useRef } from "react";

/**
 * A USB or Bluetooth barcode scanner is a keyboard: it "types" the code very fast and presses
 * Enter. Two things go wrong in a shop:
 *  - the keyboard is switched to Arabic, so a code like "AB12" arrives as "شلا12";
 *  - the cursor is in some other box, so the code lands there.
 * `latinize` undoes the first; `useScanner` catches whole scans wherever the cursor is.
 */

// what each key of the Arabic (101) layout types, mapped back to the Latin key it sits on
const AR_TO_LATIN: Record<string, string> = {
  "ض": "q", "ص": "w", "ث": "e", "ق": "r", "ف": "t", "غ": "y", "ع": "u", "ه": "i", "خ": "o", "ح": "p", "ج": "[", "د": "]",
  "ش": "a", "س": "s", "ي": "d", "ب": "f", "ل": "g", "ا": "h", "ت": "j", "ن": "k", "م": "l", "ك": ";", "ط": "'",
  "ئ": "z", "ء": "x", "ؤ": "c", "ر": "v", "لا": "b", "ى": "n", "ة": "m", "و": ",", "ز": ".", "ظ": "/", "ذ": "`",
  // shifted keys
  "َ": "Q", "ً": "W", "ُ": "E", "ٌ": "R", "لإ": "T", "إ": "Y", "‘": "U", "÷": "I", "×": "O", "؛": "P",
  "ِ": "A", "ٍ": "S", "لأ": "G", "أ": "H", "ـ": "J", "،": "K",
  "ْ": "X", "لآ": "B", "آ": "N", "’": "M", "؟": "?",
};
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Arabic-Indic digits to 0-9 (a scanner on an Arabic keyboard can type either). */
export function normalizeDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (d) => String(AR_DIGITS.indexOf(d) >= 0 ? AR_DIGITS.indexOf(d) : FA_DIGITS.indexOf(d)));
}

/** True when the text has Arabic letters, i.e. it may be a code typed on the Arabic layout. */
export const hasArabic = (s: string) => /[؀-ۿ]/.test(s.replace(/[٠-٩]/g, ""));

/** A code typed on the Arabic keyboard layout, turned back into what was printed on the label. */
export function latinize(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (AR_TO_LATIN[two]) {
      out += AR_TO_LATIN[two];
      i++;
    } else out += AR_TO_LATIN[s[i]!] ?? s[i];
  }
  return normalizeDigits(out);
}

/** The character a key stands for on a US layout, whatever layout is switched on. */
function keyChar(e: KeyboardEvent): string | null {
  const c = e.code;
  if (c.startsWith("Key") && c.length === 4) return e.shiftKey ? c[3]! : c[3]!.toLowerCase();
  if (c.startsWith("Digit")) return c[5]!;
  if (c.startsWith("Numpad") && c.length === 7) return c[6]!;
  const map: Record<string, [string, string]> = { Minus: ["-", "_"], Equal: ["=", "+"], Period: [".", ">"], Comma: [",", "<"], Slash: ["/", "?"], Space: [" ", " "], NumpadSubtract: ["-", "-"], NumpadAdd: ["+", "+"], NumpadDecimal: [".", "."], NumpadDivide: ["/", "/"], NumpadMultiply: ["*", "*"] };
  const m = map[c];
  if (m) return e.shiftKey ? m[1] : m[0];
  return e.key.length === 1 ? normalizeDigits(e.key) : null;
}

/** keys closer together than this are a machine, not a person */
const MAX_GAP_MS = 45;
const MIN_LENGTH = 4;

/**
 * Calls `onScan(code)` for every scan, wherever the cursor is. A scan is at least four characters
 * typed less than 45 ms apart and ended by Enter (or Tab). If the scan landed in a text box, the
 * box gets back what it had before, so the code never mixes into a quantity or a name.
 * People typing are never this fast, so their typing is left alone.
 */
export function useScanner(onScan: (code: string) => void, enabled = true): void {
  const handler = useRef(onScan);
  handler.current = onScan;
  useEffect(() => {
    if (!enabled) return;
    let buf = "";
    let last = 0;
    let fast = true;
    let target: HTMLInputElement | HTMLTextAreaElement | null = null;
    let before = "";
    const reset = () => {
      buf = "";
      fast = true;
      target = null;
    };
    const onKey = (e: KeyboardEvent) => {
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (e.key === "Enter" || e.key === "Tab") {
        if (buf.length >= MIN_LENGTH && fast && gap < MAX_GAP_MS * 3) {
          e.preventDefault();
          e.stopPropagation();
          const code = buf;
          // put back what the box held before the scanner typed into it
          if (target && target.isConnected) {
            const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target), "value")?.set;
            setter?.call(target, before);
            target.dispatchEvent(new Event("input", { bubbles: true }));
          }
          reset();
          handler.current(code);
          return;
        }
        reset();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return reset();
      const ch = keyChar(e);
      if (ch === null) return;
      if (buf === "" || gap > MAX_GAP_MS * 4) {
        // a new burst may be starting
        buf = "";
        fast = true;
        const t = e.target as HTMLElement;
        target = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement ? t : null;
        before = target?.value ?? "";
      } else if (gap > MAX_GAP_MS) fast = false;
      buf += ch;
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabled]);
}

/** Phones and tablets: the camera can read barcodes where the browser supports it (Chrome on Android, Safari 17+ no; Edge/Chrome on Windows no). */
export const cameraScanSupported = typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;
