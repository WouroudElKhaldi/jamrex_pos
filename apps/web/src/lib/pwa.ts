import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { PushKeyDto } from "@pos/shared";
import { api } from "./api";

/** The browser's install offer; not in the DOM typings yet. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let installPrompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Runs once at startup. Secure pages only: browsers refuse service workers on plain http. */
export function registerApp(): void {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we offer it from our own button
    installPrompt = e as InstallPrompt;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    changed();
  });
  if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}

export const isStandalone = (): boolean => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const isIos = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent);

const PREFER_FULL_KEY = "pos.fullSystem";

/** Phones, and the installed app on a small screen, open the app screens unless the person chose the full system. */
export function opensAsApp(): boolean {
  if (localStorage.getItem(PREFER_FULL_KEY) === "1") return false;
  return window.matchMedia(isStandalone() ? "(max-width: 1023px)" : "(max-width: 767px)").matches;
}

export function preferFullSystem(full: boolean): void {
  if (full) localStorage.setItem(PREFER_FULL_KEY, "1");
  else localStorage.removeItem(PREFER_FULL_KEY);
}

export function useInstall() {
  const offer = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => installPrompt,
  );
  const install = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    changed();
  }, []);
  return { canInstall: !!offer, install, installed: isStandalone(), ios: isIos() };
}

const pushWorks = (): boolean => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "="));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushWorks()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

const sendToServer = (sub: PushSubscription, locale: string) => {
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  return api.post("/push/subscribe", { endpoint: json.endpoint, keys: json.keys, locale });
};

/** Sign-out on a shared phone: the next person must not get this person's alerts. */
export async function dropDevicePush(): Promise<void> {
  await (await currentSubscription().catch(() => null))?.unsubscribe().catch(() => undefined);
}

export type PushState = "unsupported" | "needs-install" | "blocked" | "off" | "on";

export function usePush(locale: string) {
  const [state, setState] = useState<PushState>("off");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    // an iPhone only offers notifications to the installed app
    if (!pushWorks()) return setState(isIos() && !isStandalone() ? "needs-install" : "unsupported");
    if (Notification.permission === "denied") return setState("blocked");
    const sub = await currentSubscription();
    setState(sub ? "on" : "off");
    // keeps the server's copy current: browsers replace subscriptions, and the language may change
    if (sub) await sendToServer(sub, locale).catch(() => undefined);
  }, [locale]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") return;
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api.get<PushKeyDto>("/push/key");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      await sendToServer(sub, locale);
    } finally {
      setBusy(false);
      await refresh();
    }
  }, [locale, refresh]);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      const sub = await currentSubscription();
      if (sub) {
        await api.post("/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => undefined);
        await sub.unsubscribe();
      }
    } finally {
      setBusy(false);
      await refresh();
    }
  }, [refresh]);

  return { state, busy, enable, disable, test: () => api.post<{ devices: number }>("/push/test") };
}
