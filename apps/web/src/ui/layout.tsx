import { useEffect, type ReactNode } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { ExportMenu, type Cell } from "./export";
import { ghostOnRemove } from "@/lib/motion";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-[var(--radius-card)] border border-line bg-surface shadow-[var(--shadow-card)]", className)}>{children}</div>;
}

/**
 * A page title with its actions. `exportRows` adds the Export menu (Excel or CSV) in the same
 * place on every page: header row first, then the data; the file is named after the page.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  exportRows,
  exportName,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  exportRows?: () => Cell[][] | Promise<Cell[][]>;
  exportName?: string;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {(actions || exportRows) && (
        <div className="flex flex-wrap items-center gap-2">
          {exportRows && <ExportMenu rows={exportRows} filename={`${exportName ?? (typeof title === "string" ? title : "export")}_${new Date().toISOString().slice(0, 10)}`} />}
          {actions}
        </div>
      )}
    </header>
  );
}

type Tone = "neutral" | "brand" | "ok" | "warn" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2 border-line",
  brand: "bg-brand-soft text-brand border-transparent",
  ok: "bg-ok-soft text-ok border-transparent",
  warn: "bg-warn-soft text-warn border-transparent",
  danger: "bg-danger-soft text-danger border-transparent",
};

export function Badge({ tone = "neutral", children, className, dir }: { tone?: Tone; children: ReactNode; className?: string; dir?: "ltr" | "rtl" }) {
  return <span dir={dir} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", TONES[tone], className)}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("flex items-center justify-center gap-2 py-16 text-ink-3", className)} role="status">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      <span className="text-sm">{t.app.loading}</span>
    </div>
  );
}

export function EmptyState({ icon, title, action }: { icon: ReactNode; title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand pop-in">{icon}</div>
      <p className="text-sm text-ink-2">{title}</p>
      {action}
    </div>
  );
}

export function Alert({ tone = "danger", children }: { tone?: "danger" | "warn" | "ok"; children: ReactNode }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm pop-in", TONES[tone])} role="alert">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

/** A side panel for forms; slides in from the reading-end side (left in Arabic, right in English). */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose(): void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ghostOnRemove} className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] fade-in" data-exit="fade" onClick={onClose} />
      <div data-exit="sheet" className={cn("absolute inset-y-0 end-0 flex w-full flex-col bg-surface shadow-[var(--shadow-pop)] sheet-in", wide ? "max-w-3xl" : "max-w-lg")}>
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-3 transition hover:bg-surface-2 hover:text-ink active:scale-90" aria-label="close">
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}
