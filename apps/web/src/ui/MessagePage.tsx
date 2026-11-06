import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";

/** Bars of a pretend barcode, the same for the same text. Decoration only. */
function Barcode({ text }: { text: string }) {
  let seed = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const bars: number[] = [];
  for (let i = 0; i < 42; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    bars.push(1 + (seed % 3));
  }
  let x = 0;
  return (
    <svg viewBox="0 0 168 34" className="mx-auto h-9 w-44" aria-hidden>
      {bars.map((w, i) => {
        const r = i % 2 === 0 ? <rect key={i} x={x} y={0} width={w} height={34} fill="currentColor" /> : null;
        x += w + 1;
        return r;
      })}
    </svg>
  );
}

/**
 * A whole page that says one thing and offers a way on: not found, no connection, something went wrong.
 * Printed on a till receipt sliding out of the printer, so it reads like the rest of the shop.
 * It needs no signed-in session, so it still works when everything around it failed.
 * `framed`: shown inside the app's own frame, so no second name in the corner and only the height under it.
 */
export function MessagePage({ mark, code, title, body, footnote, framed = false, children }: { mark: ReactNode; code?: string; title: string; body: string; footnote?: string; framed?: boolean; children?: ReactNode }) {
  const { t, dateTime } = useI18n();
  const now = new Date().toISOString();
  return (
    <section
      className={`relative grid place-items-center overflow-hidden bg-canvas px-4 text-center ${framed ? "min-h-[75dvh] rounded-card border border-line py-12" : "min-h-dvh py-16"}`}
      style={{ backgroundImage: "radial-gradient(color-mix(in oklab, var(--color-ink-3) 22%, transparent) 1px, transparent 1px)", backgroundSize: "22px 22px" }}
    >
      {!framed && <p className="absolute start-6 top-6 font-bold text-ink">{t.app.name}</p>}

      <div className="relative w-full max-w-[22rem]">
        {/* the printer's slot */}
        <div className="relative z-10 mx-auto h-5 w-[calc(100%+2rem)] -translate-x-4 rounded-full bg-zinc-800 shadow-[0_6px_14px_-6px_rgba(0,0,0,0.6)] ring-1 ring-white/10 rtl:translate-x-4">
          <div className="absolute inset-x-6 top-1/2 h-1 -translate-y-1/2 rounded-full bg-black/60" />
        </div>

        {/* the receipt, printed out of it */}
        <div className="-mt-2.5 overflow-hidden px-1">
          <div className="receipt-out relative bg-white px-6 pt-8 pb-10 text-zinc-900 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)]" style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" }}>
            <div className="flex justify-center text-zinc-900 [&_svg]:size-14">{mark}</div>
            {code && <p className="mt-3 text-[2.6rem] leading-none font-bold tracking-tight">{code}</p>}
            <Dashes />
            <h1 className="text-lg leading-snug font-bold text-balance" style={{ fontFamily: "var(--font-sans, inherit)" }}>{title}</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-zinc-600" style={{ fontFamily: "var(--font-sans, inherit)" }}>{body}</p>
            <Dashes />
            <div className="flex flex-col gap-1 text-[11.5px] text-zinc-600">
              <Row k={t.status.receiptStatus} v={code ?? "—"} />
              <Row k={t.status.receiptTime} v={dateTime(now)} />
              {footnote && <Row k={t.status.receiptRef} v={<span dir="ltr">{footnote}</span>} />}
            </div>
            <Dashes />
            <Barcode text={`${code ?? ""}${title}`} />
            <p className="mt-1 text-[10px] tracking-[0.3em] text-zinc-500">{t.status.receiptThanks}</p>
            {/* torn edge */}
            <div
              className="absolute inset-x-0 -bottom-px h-3"
              style={{ background: "linear-gradient(-45deg, transparent 6px, white 0) 0 0/12px 12px repeat-x, linear-gradient(45deg, transparent 6px, white 0) 0 0/12px 12px repeat-x", transform: "rotate(180deg)" }}
              aria-hidden
            />
          </div>
        </div>

        {children && <div className="rise-in mt-8 flex flex-wrap justify-center gap-3" style={{ animationDelay: "600ms" }}>{children}</div>}
      </div>
    </section>
  );
}

function Dashes() {
  return <div className="my-4 border-t-2 border-dashed border-zinc-300" aria-hidden />;
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span>{k}</span>
      <span className="text-end font-semibold text-zinc-800">{v}</span>
    </div>
  );
}
