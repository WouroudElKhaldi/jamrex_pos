import { useSyncExternalStore } from "react";
import { DEFAULT_APPEARANCE, appearanceInput, type Appearance } from "@pos/shared";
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
