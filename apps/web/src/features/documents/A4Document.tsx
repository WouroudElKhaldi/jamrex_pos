import type { ReactNode } from "react";
import { includedTax } from "@pos/shared";
import { cn } from "@/lib/cn";
import { useDocuments } from "@/lib/documents";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";

export interface A4Line {
  nameAr: string;
  nameEn: string;
  qty: number;
  unitPrice: number;
  discountBp: number;
  lineTotal: number;
}

/*
 * Fixed colours, not theme tokens: paper is white in dark mode too, and prints the same everywhere.
 * `print-color-adjust: exact` keeps the tints when printing.
 */
const ACCENT = "#0f766e";
const INK = "#18181b";
const MUTED = "#71717a";
const LINE = "#e4e4e7";
const TINT = "#f4f4f5";

/**
 * A full-page document (quotation, invoice). It is the `.print-area`: printing the page prints only
 * this. The shop's details come from the business, branch and tax settings.
 */
export function A4Document({
  title,
  number,
  meta,
  party,
  lines,
  subtotal,
  discount,
  total,
  taxBp,
  others = [],
  note,
  footer,
  stamp,
}: {
  title: string;
  number: string;
  meta: { k: string; v: ReactNode }[];
  party: { title: string; rows: (string | null | undefined)[] } | null;
  lines: A4Line[];
  subtotal: number;
  discount: number;
  total: number;
  taxBp: number;
  /** the total in other currencies, e.g. LBP at the sale's rate */
  others?: { code: string; amount: number }[];
  note?: string;
  footer?: string;
  stamp?: string | null;
}) {
  const { t, f, locale, number: num } = useI18n();
  const { me } = useSession();
  const { tax } = useDocuments();
  const money = useMoney();
  const ar = locale === "ar";
  const branch = me.branches.find((b) => b.id === me.branchId);
  const [mainName, otherName] = ar
    ? [me.business.nameAr, me.business.nameEn]
    : [me.business.nameEn, me.business.nameAr];
  const taxName = ar ? tax.nameAr : tax.nameEn;
  const pieces = lines.reduce((n, l) => n + l.qty, 0);
  const contact = [
    branch ? (ar ? branch.nameAr : branch.nameEn) : null,
    branch?.addressAr,
  ]
    .filter(Boolean)
    .join(" · ");
  const partyRows = party?.rows.filter((r): r is string => !!r) ?? [];

  return (
    <div
      className="print-area relative mx-auto flex w-full max-w-[210mm] flex-col overflow-hidden rounded-lg bg-white text-[12.5px] leading-normal shadow-[0_10px_40px_-12px_rgba(0,0,0,0.5)] print:max-w-none print:rounded-none print:shadow-none sm:min-h-[297mm] print:min-h-0"
      style={{
        color: INK,
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
      }}
    >
      <div className="h-2" style={{ background: ACCENT }} aria-hidden />

      <div className="flex flex-1 flex-col px-[8mm] py-[9mm] sm:px-[14mm] sm:py-[12mm]">
        {/* ── who issues it, and what it is ── */}
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex min-w-0 items-start gap-4">
            {me.business.logo ? (
              <img src={me.business.logo} alt="" className="size-16 shrink-0 object-contain" />
            ) : (
              <div
                className="grid size-14 shrink-0 place-items-center rounded-xl text-[24px] font-bold text-white"
                style={{ background: ACCENT }}
                aria-hidden
              >
                {mainName.trim().charAt(0)}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[21px] font-bold leading-tight">{mainName}</p>
              {otherName && otherName !== mainName && (
                <p className="text-[13px]" style={{ color: MUTED }}>
                  {otherName}
                </p>
              )}
              <div
                className="mt-1.5 flex flex-col gap-0.5 text-[11.5px]"
                style={{ color: MUTED }}
              >
                {contact && <p>{contact}</p>}
                {branch?.phone && (
                  <p dir="ltr" className="text-start">
                    {branch.phone}
                  </p>
                )}
                {tax.enabled && tax.taxNumber && (
                  <p>
                    {taxName}: <bdi style={{ color: INK }}>{tax.taxNumber}</bdi>
                  </p>
                )}
              </div>
            </div>
          </div>
          <div className="text-end">
            <p
              className="text-[28px] font-extrabold uppercase leading-none tracking-[0.12em]"
              style={{ color: ACCENT }}
            >
              {title}
            </p>
            <p
              className="mt-2 inline-block rounded-full px-3 py-1 text-[13px] font-semibold tabular-nums"
              style={{ background: TINT }}
            >
              <bdi>#{number}</bdi>
            </p>
          </div>
        </header>

        {/* ── for whom, and the details ── */}
        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl p-4" style={{ background: TINT }}>
            <p
              className="text-[10.5px] font-bold uppercase tracking-wider"
              style={{ color: MUTED }}
            >
              {party?.title ?? t.docs.party}
            </p>
            {partyRows.length ? (
              partyRows.map((r, i) => (
                <p
                  key={i}
                  className={
                    i === 0 ? "mt-1 text-[15px] font-bold" : "text-[12px]"
                  }
                  style={i === 0 ? undefined : { color: MUTED }}
                >
                  <bdi>{r}</bdi>
                </p>
              ))
            ) : (
              <p className="mt-1" style={{ color: MUTED }}>
                —
              </p>
            )}
          </div>
          <dl
            className="flex flex-col justify-center gap-1.5 rounded-xl border p-4"
            style={{ borderColor: LINE }}
          >
            {meta.map((m) => (
              <div
                key={m.k}
                className="flex items-baseline justify-between gap-4"
              >
                <dt className="text-[11.5px]" style={{ color: MUTED }}>
                  {m.k}
                </dt>
                <dd className="text-end font-semibold">{m.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ── the lines ── */}
        <div className="-mx-[8mm] mt-8 overflow-x-auto px-[8mm] sm:mx-0 sm:px-0 print:overflow-visible">
          <table className="w-full min-w-[540px] border-separate border-spacing-0 sm:min-w-0">
            <thead>
              <tr
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: MUTED }}
              >
                {[
                  { k: "#", c: "w-10 text-center" },
                  { k: t.sell.itemCol, c: "text-start" },
                  { k: t.docs.qty, c: "w-14 text-center" },
                  { k: t.docs.unitPrice, c: "w-24 text-end" },
                  { k: t.sell.discount, c: "w-20 text-end" },
                  { k: t.sell.amountCol, c: "w-28 text-end" },
                ].map((h, i, all) => (
                  <th
                    key={h.k}
                    className={cn(
                      "px-3 py-2.5",
                      h.c,
                      i === 0 && "rounded-s-lg",
                      i === all.length - 1 && "rounded-e-lg",
                    )}
                    style={{ background: TINT }}
                  >
                    {h.k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const [name, other] = ar
                  ? [l.nameAr, l.nameEn]
                  : [l.nameEn, l.nameAr];
                return (
                  <tr key={i} className="align-top break-inside-avoid">
                    <Td className="text-center tabular-nums" muted>
                      {num(i + 1)}
                    </Td>
                    <Td>
                      <p className="font-semibold">
                        <bdi>{name}</bdi>
                      </p>
                      {other && other !== name && (
                        <p className="text-[11px]" style={{ color: MUTED }}>
                          <bdi>{other}</bdi>
                        </p>
                      )}
                    </Td>
                    <Td className="text-center tabular-nums">{l.qty}</Td>
                    <Td className="text-end tabular-nums">
                      {money.format(l.unitPrice)}
                    </Td>
                    <Td className="text-end tabular-nums" muted={!l.discountBp}>
                      {l.discountBp > 0 ? `−${l.discountBp / 100}%` : "—"}
                    </Td>
                    <Td className="text-end font-semibold tabular-nums">
                      {money.format(l.lineTotal)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ── totals ── */}
        <section className="mt-6 flex flex-wrap items-start justify-between gap-6">
          <p className="pt-2 text-[11.5px]" style={{ color: MUTED }}>
            {f(t.docs.linesSummary, {
              lines: num(lines.length),
              pieces: num(pieces),
            })}
          </p>
          <div className="w-full max-w-[82mm] break-inside-avoid">
            <div className="flex flex-col gap-1 px-4 pb-2 text-[12.5px]">
              {discount > 0 && (
                <>
                  <Pair k={t.sell.subtotal} v={money.format(subtotal)} />
                  <Pair k={t.sell.discount} v={money.format(-discount)} />
                </>
              )}
              {taxBp > 0 && (
                <>
                  <Pair
                    k={t.docs.beforeTax}
                    v={money.format(total - includedTax(total, taxBp))}
                  />
                  <Pair
                    k={f(t.docs.includesTax, {
                      name: taxName,
                      rate: taxBp / 100,
                    })}
                    v={money.format(includedTax(total, taxBp))}
                  />
                </>
              )}
            </div>
            <div
              className="flex items-center justify-between gap-4 rounded-xl px-4 py-3 text-white"
              style={{ background: ACCENT }}
            >
              <span className="text-[14px] font-semibold">{t.sell.total}</span>
              <span className="text-[22px] font-bold tabular-nums">
                {money.format(total)}
              </span>
            </div>
            {others.map((o) => (
              <p
                key={o.code}
                className="mt-1.5 px-4 text-end text-[12.5px] font-semibold tabular-nums"
                style={{ color: MUTED }}
              >
                ≈ {money.format(o.amount, o.code)}
              </p>
            ))}
          </div>
        </section>

        {note && (
          <section
            className="mt-8 rounded-xl border-s-4 p-4 break-inside-avoid"
            style={{ background: TINT, borderColor: ACCENT }}
          >
            <p
              className="text-[10.5px] font-bold uppercase tracking-wider"
              style={{ color: MUTED }}
            >
              {t.docs.notes}
            </p>
            <p className="mt-1 whitespace-pre-line">{note}</p>
          </section>
        )}

        {/* ── signatures and footer, at the foot of the page ── */}
        <div className="mt-auto pt-14">
          <div className="grid grid-cols-2 gap-12 break-inside-avoid">
            {[t.docs.signCustomer, f(t.docs.signFor, { name: mainName })].map(
              (s) => (
                <div key={s}>
                  <div className="h-12 border-b" style={{ borderColor: INK }} />
                  <p className="mt-1.5 text-[11px]" style={{ color: MUTED }}>
                    {s}
                  </p>
                </div>
              ),
            )}
          </div>
          <footer
            className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px]"
            style={{ borderColor: LINE, color: MUTED }}
          >
            <span>{footer ?? t.sell.thanks}</span>
            <span className="font-semibold" style={{ color: INK }}>
              {mainName}
              {branch?.phone && (
                <span
                  dir="ltr"
                  className="ms-2 font-normal"
                  style={{ color: MUTED }}
                >
                  {branch.phone}
                </span>
              )}
            </span>
          </footer>
        </div>
      </div>

      {stamp && (
        <p
          className="pointer-events-none absolute end-[14mm] top-[44mm] -rotate-12 rounded-lg border-[3px] px-5 py-1.5 text-[22px] font-extrabold uppercase tracking-widest opacity-80"
          style={{ color: "#b91c1c", borderColor: "#b91c1c" }}
        >
          {stamp}
        </p>
      )}
    </div>
  );
}

function Td({
  children,
  className,
  muted,
}: {
  children: ReactNode;
  className?: string;
  muted?: boolean;
}) {
  return (
    <td
      className={cn("border-b px-3 py-3", className)}
      style={{ borderColor: LINE, color: muted ? MUTED : undefined }}
    >
      {children}
    </td>
  );
}

function Pair({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 tabular-nums">
      <span style={{ color: MUTED }}>{k}</span>
      <span className="font-medium">{v}</span>
    </div>
  );
}
