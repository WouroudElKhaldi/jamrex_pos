import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n";

/** Mount Lebanon at dusk in the shop's colour: ridges, a cedar line and a low sun. Pure SVG, so it works with no connection. */
function Landscape() {
  return (
    <svg viewBox="0 0 1440 560" preserveAspectRatio="xMidYMax slice" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
      <circle cx="1040" cy="250" r="64" className="fill-brand opacity-20" />
      <path d="M0 360 C 160 300 260 250 400 280 S 640 200 780 240 S 1060 180 1200 230 S 1380 260 1440 240 V560 H0Z" className="fill-brand opacity-[0.12]" />
      <path d="M0 420 C 120 380 240 330 380 360 S 600 300 760 340 S 1020 290 1180 330 S 1360 360 1440 340 V560 H0Z" className="fill-brand opacity-25" />
      <g className="fill-brand opacity-50">
        {[120, 168, 214, 330, 374, 1060, 1104, 1210, 1262, 1318, 1366].map((x, i) => (
          <path key={x} d={`M${x} ${400 - (i % 3) * 8} l-14 22 h8 l-12 18 h10 l-14 20 h44 l-14 -20 h10 l-12 -18 h8z`} />
        ))}
      </g>
      <path d="M0 470 C 200 430 360 420 520 445 S 860 470 1040 440 S 1320 430 1440 450 V560 H0Z" className="fill-surface" />
    </svg>
  );
}

/**
 * A whole page that says one thing and offers a way on: not found, no connection, something went wrong.
 * It needs no signed-in session, so it still works when everything around it failed.
 * `framed`: shown inside the app's own frame, so no second name in the corner and only the height under it.
 */
export function MessagePage({ mark, title, body, footnote, framed = false, children }: { mark: ReactNode; title: string; body: string; footnote?: string; framed?: boolean; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <section className={`relative grid place-items-center overflow-hidden bg-surface px-6 text-center ${framed ? "min-h-[75dvh] rounded-card border border-line py-16" : "min-h-dvh py-24"}`}>
      <Landscape />
      {!framed && <p className="absolute start-6 top-8 font-bold text-ink">{t.app.name}</p>}
      <div className="relative max-w-xl">
        <div className="rise-in flex justify-center text-[clamp(5rem,18vw,11rem)] leading-none font-bold tracking-tighter text-brand">{mark}</div>
        <h1 className="rise-in mt-4 text-2xl font-semibold text-balance text-ink sm:text-3xl" style={{ animationDelay: "40ms" }}>{title}</h1>
        <p className="rise-in mx-auto mt-3 max-w-md text-ink-2" style={{ animationDelay: "80ms" }}>{body}</p>
        {children && <div className="rise-in mt-8 flex flex-wrap justify-center gap-3" style={{ animationDelay: "120ms" }}>{children}</div>}
        {footnote && <p className="rise-in mt-6 text-xs text-ink-3 tabular-nums" dir="ltr" style={{ animationDelay: "160ms" }}>{footnote}</p>}
      </div>
    </section>
  );
}
