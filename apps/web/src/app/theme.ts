import { useSyncExternalStore } from "react";
import { DEFAULT_APPEARANCE, appearanceInput, type Appearance, type Palette } from "@pos/shared";
import { api } from "@/lib/api";

export type Theme = "light" | "dark";
const KEY = "pos.appearance";
const OLD_THEME_KEY = "pos.theme";

function load(): Appearance {
  try {
    const parsed = appearanceInput.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    if (parsed.success) return parsed.data;
  } catch {
    // unreadable: start from the defaults
  }
  const old = localStorage.getItem(OLD_THEME_KEY);
  return { ...DEFAULT_APPEARANCE, theme: old === "light" || old === "dark" ? old : "system" };
}

/** Each ready-made scheme: its accent on a light screen and on a dark one (brighter, so it still reads). */
export const PRESETS: Record<Exclude<Palette, "shop" | "custom">, { light: string; dark: string }> = {
  teal: { light: "#0f766e", dark: "#14b8a6" },
  ocean: { light: "#0369a1", dark: "#38bdf8" },
  indigo: { light: "#4338ca", dark: "#818cf8" },
  violet: { light: "#6d28d9", dark: "#a78bfa" },
  rose: { light: "#be123c", dark: "#fb7185" },
  sunset: { light: "#c2410c", dark: "#fb923c" },
  gold: { light: "#a16207", dark: "#facc15" },
  cedar: { light: "#166534", dark: "#4ade80" },
  graphite: { light: "#27272a", dark: "#e4e4e7" },
};

/** Black or white text on a colour, whichever reads (WCAG relative luminance). */
export function inkFor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#0f172a" : "#ffffff";
}

// the business's own colour, from its settings; the "shop" scheme follows it
let shopColor = "#0f766e";
export function setShopColor(hex: string): void {
  shopColor = hex;
  applyAppearance(current);
}

/** The accent a scheme puts on screen in this light. */
export function accentOf(a: Pick<Appearance, "palette" | "customColor">, theme: Theme): string {
  if (a.palette === "shop") return shopColor;
  if (a.palette === "custom") return a.customColor;
  return PRESETS[a.palette][theme];
}

let current = load();
const listeners = new Set<() => void>();
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");
const shownTheme = (a: Appearance): Theme => (a.theme === "system" ? (prefersDark.matches ? "dark" : "light") : a.theme);

/** Puts an appearance on screen and remembers it here, so the next load doesn't flash the old one. */
export function applyAppearance(a: Appearance): void {
  current = a;
  localStorage.setItem(KEY, JSON.stringify(a));
  document.documentElement.classList.toggle("dark", shownTheme(a) === "dark");
  document.documentElement.style.fontSize = a.textSize === "large" ? "112.5%" : "";
  const root = document.documentElement.style;
  const accent = accentOf(a, shownTheme(a));
  root.setProperty("--brand", accent);
  root.setProperty("--brand-ink", inkFor(accent));
  // the shop's own scheme keeps the plain greys; the others tint the page with their colour
  if (a.palette === "shop") root.removeProperty("--tint");
  else root.setProperty("--tint", accent);
  listeners.forEach((l) => l());
}

/** The person's choice: follows them to any device they sign in on. */
export function saveAppearance(a: Appearance): Promise<void> {
  applyAppearance(a);
  return api.put("/auth/appearance", a);
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function useTheme(): [Theme, () => void] {
  const a = useAppearance();
  const theme = shownTheme(a);
  return [theme, () => void saveAppearance({ ...a, theme: theme === "dark" ? "light" : "dark" }).catch(() => undefined)];
}

prefersDark.addEventListener("change", () => applyAppearance(current));
applyAppearance(current);
