import type { ReactNode } from "react";
import { includedTax } from "@pos/shared";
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

/**
 * A full-page document (quotation, invoice) in black on white. It is the `.print-area`: printing the
 * page prints only this. The shop's details come from the business, branch and tax settings.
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
  note,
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
  note?: string;
  stamp?: string | null;
}) {
  const { t, f, locale } = useI18n();
  const { me } = useSession();
  const { tax } = useDocuments();
  const money = useMoney();
  const ar = locale === "ar";
  const branch = me.branches.find((b) => b.id === me.branchId);
  const [mainName, otherName] = ar ? [me.business.nameAr, me.business.nameEn] : [me.business.nameEn, me.business.nameAr];
  const taxName = ar ? tax.nameAr : tax.nameEn;

  return (
    <div className="print-area mx-auto w-full max-w-[210mm] bg-white p-[12mm] text-[12.5px] leading-snug text-black shadow-[var(--shadow-card)] ring-1 ring-line print:max-w-none print:p-0 print:shadow-none print:ring-0">
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-4">
        <div>
          <p className="text-[22px] font-bold leading-tight">{mainName}</p>
          {otherName && otherName !== mainName && <p className="text-[13px] font-medium">{otherName}</p>}
          {branch && <p className="mt-1">{ar ? branch.nameAr : branch.nameEn}{branch.addressAr && ` · ${branch.addressAr}`}</p>}
          {branch?.phone && <p dir="ltr" className="text-start">{branch.phone}</p>}
          {tax.enabled && tax.taxNumber && <p>{taxName}: <bdi>{tax.taxNumber}</bdi></p>}
        </div>
        <div className="text-end">
          <p className="text-[24px] font-bold uppercase tracking-wide">{title}</p>
          <p className="text-[15px] font-semibold"><bdi>#{number}</bdi></p>
          {stamp && <p className="mt-2 inline-block border-2 border-black px-3 py-0.5 text-[13px] font-bold">{stamp}</p>}
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-6">
        <div>
          {party && (
            <>
              <p className="text-[11px] font-bold uppercase">{party.title}</p>
              {party.rows.filter(Boolean).map((r, i) => (
                <p key={i} className={i === 0 ? "text-[14px] font-bold" : ""}><bdi>{r}</bdi></p>
              ))}
            </>
          )}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 self-start">
          {meta.map((m) => (
            <div key={m.k} className="contents">
              <dt className="font-semibold">{m.k}</dt>
              <dd className="text-end">{m.v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <table className="mt-5 w-full border-collapse">
        <thead>
          <tr className="border-y-2 border-black text-[11.5px]">
            <th className="w-8 py-1.5 text-start">#</th>
            <th className="py-1.5 text-start">{t.sell.itemCol}</th>
            <th className="py-1.5 text-end">{t.docs.qty}</th>
            <th className="py-1.5 text-end">{t.docs.unitPrice}</th>
            <th className="py-1.5 text-end">{t.sell.discount}</th>
            <th className="py-1.5 text-end">{t.sell.amountCol}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const [name, other] = ar ? [l.nameAr, l.nameEn] : [l.nameEn, l.nameAr];
            return (
              <tr key={i} className="border-b border-black/40 align-top">
                <td className="py-1.5 tabular-nums">{i + 1}</td>
                <td className="py-1.5">
                  <p className="font-semibold"><bdi>{name}</bdi></p>
                  {other && other !== name && <p className="text-[11px]"><bdi>{other}</bdi></p>}
                </td>
                <td className="py-1.5 text-end tabular-nums">{l.qty}</td>
                <td className="py-1.5 text-end tabular-nums">{money.format(l.unitPrice)}</td>
                <td className="py-1.5 text-end tabular-nums">{l.discountBp > 0 ? `${l.discountBp / 100}%` : ""}</td>
                <td className="py-1.5 text-end font-semibold tabular-nums">{money.format(l.lineTotal)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className="ms-auto mt-4 w-full max-w-[85mm] text-[13px]">
        {discount > 0 && (
          <>
            <Row k={t.sell.subtotal} v={money.format(subtotal)} />
            <Row k={t.sell.discount} v={money.format(-discount)} />
          </>
        )}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-y-2 border-black py-2">
          <span className="text-[15px] font-bold">{t.sell.total}</span>
          <span className="text-[20px] font-bold tabular-nums">{money.format(total)}</span>
        </div>
        {taxBp > 0 && <Row k={f(t.docs.includesTax, { name: taxName, rate: taxBp / 100 })} v={money.format(includedTax(total, taxBp))} />}
        {taxBp > 0 && <Row k={t.docs.beforeTax} v={money.format(total - includedTax(total, taxBp))} />}
      </section>

      {note && <p className="mt-6 whitespace-pre-line border-t border-black pt-2">{note}</p>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-0.5 tabular-nums">
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}
