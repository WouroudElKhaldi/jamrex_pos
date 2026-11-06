import { useEffect, useRef, useState } from "react";
import { cn } from "./cn";

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Ref callback for an overlay (sheet, dialog) that should animate out however it is closed:
 * the parent usually just stops rendering it, so when React takes the node away we leave a
 * copy behind for a moment and play the exit on it. Parts marked `data-exit="fade|sheet|pop"`
 * get the matching `*-out` class. The copy can't be clicked and is gone after 220 ms.
 */
export function ghostOnRemove(node: HTMLElement | null) {
  if (!node) return;
  return () => {
    if (reducedMotion()) return;
    const ghost = node.cloneNode(true) as HTMLElement;
    // a clone starts scrolled to the top; keep where each scrolled part was
    const from = node.querySelectorAll<HTMLElement>("*");
    const scrolled: [number, number][] = [];
    from.forEach((el, i) => el.scrollTop && scrolled.push([i, el.scrollTop]));
    queueMicrotask(() => {
      // React (or StrictMode's double mount) may have only re-attached the ref: then nothing closed
      if (node.isConnected) return;
      ghost.setAttribute("aria-hidden", "true");
      ghost.removeAttribute("role");
      ghost.inert = true;
      ghost.style.pointerEvents = "none";
      ghost.querySelectorAll<HTMLElement>("[data-exit]").forEach((el) => {
        el.classList.remove("fade-in", "sheet-in", "pop-in");
        el.classList.add(`${el.dataset.exit}-out`);
      });
      document.body.appendChild(ghost);
      const to = ghost.querySelectorAll<HTMLElement>("*");
      for (const [i, top] of scrolled) if (to[i]) to[i].scrollTop = top;
      setTimeout(() => ghost.remove(), 220);
    });
  };
}

/** A number that runs up to its value (from 0 the first time, then from the last value). */
export function CountUp({ value, format, ms = 700 }: { value: number; format(n: number): string; ms?: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  // what is on screen now, so a new value (or StrictMode's second run) carries on from there
  const onScreen = useRef(shown);
  useEffect(() => {
    const start = onScreen.current;
    if (start === value || reducedMotion()) {
      onScreen.current = value;
      return setShown(value);
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      const eased = 1 - (1 - p) ** 3;
      onScreen.current = p < 1 ? Math.round(start + (value - start) * eased) : value;
      setShown(onScreen.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{format(shown)}</>;
}

/** Grey placeholder shapes while a list loads, in the shape of what is coming. */
export function Skeleton({ className }: { className?: string }) {
  return <span className={cn("block animate-pulse rounded-md bg-ink-3/15", className)} aria-hidden />;
}
