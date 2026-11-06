import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Minus, Package, PauseCircle, Percent, Plus, ScanLine, Trash2, X } from "lucide-react";
import { fromBase, roundToStep, type HeldSaleDto, type ItemDto, type Page, type SaleDto, type ScanResultDto, type TillStateDto } from "@pos/shared";
import { api, ApiFailure } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Input } from "@/ui/controls";
import { Alert, Sheet, Spinner } from "@/ui/layout";
import { categoriesQuery } from "../products/ProductsPage";
import { lineFrom, pricedCurrencies, useCart } from "./cart";
import { beep } from "./feedback";
import { PaymentDialog } from "./PaymentDialog";
import { ReceiptView } from "./Receipt";

const tillQuery = { queryKey: ["till"], queryFn: () => api.get<TillStateDto>("/sales/till"), refetchInterval: 60_000 } as const;

/**
 * The till. Built for a queue: the scan box always has focus, a scan adds the line, F12 pays.
 * Typing «6*» before a scan sells six. Category tiles are the fallback for worn labels.
 */
export function SellPage() {
  const { t, f, pick, locale, setLocale } = useI18n();
  const { me, can } = useSession();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const till = useQuery(tillQuery);
  const categories = useQuery(categoriesQuery);
  const cart = useCart();

  const scanRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [pendingQty, setPendingQty] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<SaleDto | null>(null);
  const [showHeld, setShowHeld] = useState(false);
  const [discountFor, setDiscountFor] = useState<string | "cart" | null>(null);
  const search = useDeferredValue(text.trim());

  const currencies = useMemo(() => pricedCurrencies(money.currencies, till.data?.rates ?? {}), [money.currencies, till.data?.rates]);
  const blocked = !till.data?.shift || !till.data.rateConfirmedToday;
  const sheetOpen = paying || !!receipt || showHeld || !!discountFor;

  const focusScan = useCallback(() => {
    if (!sheetOpen) requestAnimationFrame(() => scanRef.current?.focus());
  }, [sheetOpen]);
  useEffect(focusScan, [focusScan, cart.lines.length]);

  // the item grid: a category, or what's being typed
  const items = useQuery({
    queryKey: ["till-items", categoryId, search.length >= 2 ? search : ""],
    queryFn: () => {
      const p = new URLSearchParams({ limit: "60" });
      if (search.length >= 2 && !/^\d+\*$/.test(search)) p.set("q", search);
      else if (categoryId) p.set("categoryId", categoryId);
      return api.get<Page<ItemDto>>(`/items?${p}`);
    },
  });

  const addPack = useCallback(
    (item: ItemDto, packId: string) => {
      const pack = item.packs.find((p) => p.id === packId);
      if (!pack) return;
      if (pack.price === null) {
        beep("error");
        setNotice(t.sell.noPrice);
        return;
      }
      cart.add(item, pack, pendingQty ?? 1);
      setPendingQty(null);
      setNotice(null);
      beep("ok");
    },
    [cart, pendingQty, t.sell.noPrice],
  );

  const onScan = async () => {
    const value = text.trim();
    setText("");
    if (!value) return;
    const qtyMatch = value.match(/^(\d{1,5})\*$/);
    if (qtyMatch) {
      setPendingQty(Number(qtyMatch[1]));
      return;
    }
    try {
      const r = await api.get<ScanResultDto>(`/scan/${encodeURIComponent(value)}`);
      addPack(r.item, r.pack.id);
    } catch (e) {
      // not a barcode we know: if the search finds exactly one item, take its single
      const found = await api.get<Page<ItemDto>>(`/items?limit=2&q=${encodeURIComponent(value)}`).catch(() => null);
      const only = found?.items.length === 1 ? found.items[0]! : null;
      const single = only?.packs.find((p) => p.qtyBase === 1 && p.active);
      if (only && single) return addPack(only, single.id);
      beep("error");
      setNotice(e instanceof ApiFailure && e.status === 404 ? f(t.sell.notFound, { code: value }) : err.message(e));
    }
  };

  // the key handler is registered once; it reads the latest onScan through this ref
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const hold = useMutation({
    mutationFn: () => api.post<HeldSaleDto>("/sales/held", { label: "", cart: cart.lines.map((l) => ({ packId: l.packId, qty: l.qty, discountBp: l.discountBp })), discountBp: cart.discountBp }),
    onSuccess: async () => {
      cart.clear();
      await qc.invalidateQueries({ queryKey: ["held"] });
      scanRef.current?.focus();
    },
  });

  const confirmRate = useMutation({
    mutationFn: () => api.post("/rates/confirm"),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["till"] });
      scanRef.current?.focus();
    },
  });

  // keyboard: F12 pay, F8 hold, Esc clears what's being typed
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheetOpen) return;
      // A USB scanner "types" its code. If focus was lost (a button that vanished, a click on
      // empty space), catch the keystrokes and put them in the scan box so no scan is ever lost.
      const target = e.target as HTMLElement;
      const typing = target.closest("input,textarea,select");
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === "Enter")) {
        // focusing during keydown lets the browser type this very character into the scan box,
        // so the box and the following keystrokes can never get out of order
        scanRef.current?.focus();
        if (e.key === "Enter") {
          e.preventDefault();
          void onScanRef.current();
        }
        return;
      }
      if (e.key === "F12") {
        e.preventDefault();
        if (cart.lines.length && !blocked) setPaying(true);
      } else if (e.key === "F8") {
        e.preventDefault();
        if (cart.lines.length && can("sell.hold")) hold.mutate();
      } else if (e.key === "Escape") {
        setText("");
        setPendingQty(null);
        setNotice(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, cart.lines.length, blocked, can, hold]);

  const lbpEquivalents = currencies
    .filter((c) => c.code !== money.base?.code)
    .map((c) => ({ code: c.code, amount: roundToStep(fromBase(cart.priced.total, c, money.base?.minorUnits ?? 2), c.roundingStep, "up") }));

  if (till.isPending || !money.ready) return <Spinner className="min-h-dvh" />;

  return (
    <div className="flex h-dvh flex-col bg-canvas" onClick={(e) => (e.target as HTMLElement).closest("input,button,select,textarea,[role=dialog]") || focusScan()}>
      {/* ── top bar ── */}
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-surface px-4">
        <Link to="/" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink-2 hover:bg-surface-2">
          <ArrowRight className="size-4 ltr:rotate-180" />
          {t.sell.back}
        </Link>
        <span className="font-semibold text-ink">{pick(me.business)}</span>
        {till.data?.shift && <span className="text-sm text-ink-2">{f(t.cash.shift, { n: till.data.shift.number })} · {me.displayName}</span>}
        <span className="ms-auto flex items-center gap-3 text-sm">
          {Object.entries(till.data?.rates ?? {}).map(([code, r]) => (
            <span key={code} className="rounded-lg bg-surface-2 px-2.5 py-1 font-medium tabular-nums text-ink">
              {f(t.sell.rate, { rate: money.format(r, code) })}
            </span>
          ))}
          <button onClick={() => setShowHeld(true)} className="rounded-lg px-2.5 py-1 text-ink-2 hover:bg-surface-2">
            {t.sell.held}
          </button>
          <button onClick={() => setLocale(locale === "ar" ? "en" : "ar")} className="rounded-lg px-2.5 py-1 font-semibold text-ink-2 hover:bg-surface-2">
            {t.shell.language}
          </button>
        </span>
      </header>

      {!till.data?.shift ? (
        <div className="m-auto flex max-w-sm flex-col items-center gap-4 text-center">
          <AlertTriangle className="size-10 text-warn" />
          <p className="text-lg font-semibold text-ink">{t.sell.noShift}</p>
          <Link to="/cash">
            <Button size="lg">{t.sell.openDrawer}</Button>
          </Link>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* ── scan, categories, items ── */}
          <main className="flex min-w-0 flex-1 flex-col gap-3 p-4">
            {!till.data.rateConfirmedToday && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm font-medium text-warn">
                <AlertTriangle className="size-5" />
                <span className="flex-1">{t.sell.rateNotConfirmed}</span>
                {can("rate.set") ? (
                  <Button size="sm" onClick={() => confirmRate.mutate()} loading={confirmRate.isPending}>
                    {f(t.sell.confirmRate, { rate: Object.entries(till.data.rates).map(([c, r]) => money.format(r, c)).join(" · ") })}
                  </Button>
                ) : (
                  <span>{t.sell.askManager}</span>
                )}
              </div>
            )}

            <div className="relative">
              <ScanLine className="pointer-events-none absolute start-4 top-1/2 size-6 -translate-y-1/2 text-brand" aria-hidden />
              <input
                ref={scanRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void onScan();
                  }
                }}
                placeholder={t.sell.scan}
                aria-label={t.sell.scan}
                autoComplete="off"
                spellCheck={false}
                className="h-16 w-full rounded-2xl border-2 border-brand bg-surface ps-14 pe-4 text-xl text-ink shadow-sm placeholder:text-base placeholder:text-ink-3 focus:outline-none focus:ring-4 focus:ring-brand-soft"
              />
              {pendingQty && (
                <span className="absolute end-4 top-1/2 -translate-y-1/2 rounded-lg bg-brand px-3 py-1 text-sm font-semibold text-brand-ink">{f(t.sell.qtyPending, { n: pendingQty })}</span>
              )}
            </div>
            <p className="-mt-1 text-xs text-ink-3">
              {t.sell.scanHint} · {t.sell.keyboard}
            </p>
            {notice && (
              <div className="flex items-center gap-2 rounded-xl bg-danger-soft px-4 py-2.5 text-sm font-medium text-danger animate-in">
                <AlertTriangle className="size-4" />
                <span className="flex-1">{notice}</span>
                <button onClick={() => setNotice(null)} aria-label="close">
                  <X className="size-4" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {[{ id: null as string | null, label: t.sell.favourites }, ...(categories.data ?? []).filter((c) => c.active && c.itemCount > 0).map((c) => ({ id: c.id, label: pick(c) }))].map((c) => (
                <button
                  key={c.id ?? "all"}
                  onClick={() => {
                    setCategoryId(c.id);
                    setText("");
                  }}
                  className={cn("rounded-xl border px-4 py-2.5 text-sm font-medium transition", categoryId === c.id ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand")}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2 overflow-y-auto pb-2">
              {items.data?.items
                .filter((i) => i.active)
                .flatMap((i) => i.packs.filter((p) => p.active && p.price !== null).map((p) => ({ i, p })))
                .map(({ i, p }) => (
                  <button
                    key={p.id}
                    onClick={() => addPack(i, p.id)}
                    className="flex flex-col items-start gap-1 rounded-2xl border border-line bg-surface p-3 text-start transition hover:-translate-y-0.5 hover:border-brand hover:shadow-[var(--shadow-card)] active:translate-y-0"
                  >
                    <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-ink-3">
                      {i.imageUrl ? <img src={i.imageUrl} alt="" className="size-full rounded-lg object-cover" referrerPolicy="no-referrer" /> : <Package className="size-4" />}
                    </span>
                    <span className="line-clamp-2 text-sm font-medium leading-tight text-ink">{lineFrom(i, p, 1)[locale === "ar" ? "nameAr" : "nameEn"]}</span>
                    {p.qtyBase > 1 && <span className="text-xs text-ink-3">{pick(p)} · {p.qtyBase}</span>}
                    <span className="mt-auto text-base font-bold tabular-nums text-brand">{money.format(p.price)}</span>
                  </button>
                ))}
            </div>
          </main>

          {/* ── the sale ── */}
          <aside className="flex w-[27rem] shrink-0 flex-col border-s border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="font-semibold text-ink">{t.sell.cart}</h2>
              {cart.lines.length > 0 && (
                <button onClick={() => window.confirm(t.sell.clearConfirm) && cart.clear()} className="text-sm text-ink-3 hover:text-danger">
                  {t.sell.clear}
                </button>
              )}
            </div>
            <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
              {cart.lines.length === 0 && <li className="p-10 text-center text-sm text-ink-3">{t.sell.empty}</li>}
              {cart.lines.map((l, i) => (
                <li key={l.packId} className={cn("px-4 py-3 animate-in", i === cart.lines.length - 1 && "bg-brand-soft/40")}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-tight text-ink">{locale === "ar" ? l.nameAr : l.nameEn}</p>
                      <p className="text-xs text-ink-3">
                        {l.qtyBase > 1 && `${locale === "ar" ? l.packAr : l.packEn} (${l.qtyBase}) · `}
                        {money.format(l.unitPrice)}
                        {l.discountBp > 0 && <span className="text-ok"> · −{l.discountBp / 100}%</span>}
                      </p>
                    </div>
                    <p className="text-sm font-bold tabular-nums text-ink">{money.format(cart.priced.lines[i]?.lineTotal ?? 0)}</p>
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    <button onClick={() => cart.setQty(l.packId, l.qty - 1)} className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 hover:bg-surface-2" aria-label="−">
                      <Minus className="size-4" />
                    </button>
                    <input
                      value={l.qty}
                      onChange={(e) => cart.setQty(l.packId, Number(e.target.value.replace(/\D/g, "")) || 0)}
                      inputMode="numeric"
                      dir="ltr"
                      aria-label={t.sell.qty}
                      className="h-8 w-14 rounded-lg border border-line bg-surface text-center text-sm font-semibold tabular-nums text-ink"
                    />
                    <button onClick={() => cart.setQty(l.packId, l.qty + 1)} className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 hover:bg-surface-2" aria-label="+">
                      <Plus className="size-4" />
                    </button>
                    {can("sell.discount") && (
                      <button onClick={() => setDiscountFor(l.packId)} className="ms-2 grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={t.sell.lineDiscount}>
                        <Percent className="size-4" />
                      </button>
                    )}
                    <button onClick={() => cart.remove(l.packId)} className="ms-auto grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label={t.sell.remove}>
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="border-t border-line p-4">
              {cart.priced.discount > 0 && (
                <div className="mb-2 flex justify-between text-sm text-ink-2">
                  <span>
                    {t.sell.subtotal} {money.format(cart.priced.subtotal)}
                  </span>
                  <span className="text-ok">
                    {t.sell.discount} −{money.format(cart.priced.discount)}
                  </span>
                </div>
              )}
              <div className="flex items-end justify-between">
                <span className="text-sm text-ink-2">{t.sell.total}</span>
                <span className="text-4xl font-bold tabular-nums tracking-tight text-ink">{money.format(cart.priced.total)}</span>
              </div>
              {lbpEquivalents.map((x) => (
                <p key={x.code} className="text-end text-lg tabular-nums text-ink-2">
                  {money.format(x.amount, x.code)}
                </p>
              ))}
              <div className="mt-3 grid grid-cols-[auto_auto_1fr] gap-2">
                {can("sell.discount") ? (
                  <Button variant="secondary" size="lg" onClick={() => setDiscountFor("cart")} disabled={!cart.lines.length} aria-label={t.sell.cartDiscount}>
                    <Percent className="size-5" />
                  </Button>
                ) : (
                  <span />
                )}
                {can("sell.hold") ? (
                  <Button variant="secondary" size="lg" icon={<PauseCircle className="size-5" />} onClick={() => hold.mutate()} loading={hold.isPending} disabled={!cart.lines.length}>
                    {t.sell.hold}
                  </Button>
                ) : (
                  <span />
                )}
                <Button size="lg" className="h-14 text-lg" onClick={() => setPaying(true)} disabled={!cart.lines.length || blocked}>
                  {t.sell.pay} · F12
                </Button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {paying && (
        <PaymentDialog
          cart={cart}
          currencies={currencies}
          onClose={() => setPaying(false)}
          onPaid={(sale) => {
            setPaying(false);
            setReceipt(sale);
            cart.clear();
            void qc.invalidateQueries({ queryKey: ["shift"] });
          }}
        />
      )}
      {receipt && <ReceiptView sale={receipt} onClose={() => setReceipt(null)} />}
      {showHeld && <HeldSheet onClose={() => setShowHeld(false)} onResume={(lines, bp) => cart.replace(lines, bp)} hasCart={cart.lines.length > 0} />}
      {discountFor && (
        <DiscountSheet
          initial={discountFor === "cart" ? cart.discountBp : (cart.lines.find((l) => l.packId === discountFor)?.discountBp ?? 0)}
          title={discountFor === "cart" ? t.sell.cartDiscount : t.sell.lineDiscount}
          onClose={() => setDiscountFor(null)}
          onSave={(bp) => {
            if (discountFor === "cart") cart.setDiscount(bp);
            else cart.setLineDiscount(discountFor, bp);
            setDiscountFor(null);
          }}
        />
      )}
    </div>
  );
}

function DiscountSheet({ initial, title, onSave, onClose }: { initial: number; title: string; onSave(bp: number): void; onClose(): void }) {
  const { t } = useI18n();
  const [value, setValue] = useState(initial ? String(initial / 100) : "");
  const bp = value.trim() === "" ? 0 : Math.round(Number(value.replace(",", ".")) * 100);
  const valid = Number.isFinite(bp) && bp >= 0 && bp <= 10_000;
  return (
    <Sheet open onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button><Button onClick={() => onSave(bp)} disabled={!valid}>{t.app.save}</Button></>}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Input value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && valid && onSave(bp)} inputMode="decimal" dir="ltr" autoFocus className="h-14 text-2xl font-bold" />
          <span className="text-2xl text-ink-2">%</span>
        </div>
        <div className="flex gap-2">
          {[5, 10, 15, 20].map((p) => (
            <Button key={p} variant="secondary" onClick={() => onSave(p * 100)}>
              {p}%
            </Button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

function HeldSheet({ onClose, onResume, hasCart }: { onClose(): void; onResume(lines: ReturnType<typeof lineFrom>[], discountBp: number): void; hasCart: boolean }) {
  const { t, ago } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const held = useQuery({ queryKey: ["held"], queryFn: () => api.get<HeldSaleDto[]>("/sales/held") });
  const resume = useMutation({
    mutationFn: async (id: string) => {
      const h = await api.post<HeldSaleDto>(`/sales/held/${id}/resume`);
      // prices are re-read now: a held cart never keeps an old price
      const lines = [];
      for (const l of h.cart) {
        const r = await api.get<ScanResultDto>(`/packs/${l.packId}`);
        lines.push({ ...lineFrom(r.item, r.pack, l.qty), discountBp: l.discountBp });
      }
      return { lines, discountBp: h.discountBp };
    },
    onSuccess: async ({ lines, discountBp }) => {
      onResume(lines, discountBp);
      await qc.invalidateQueries({ queryKey: ["held"] });
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title={t.sell.held}>
      {resume.isError && <Alert>{err.message(resume.error)}</Alert>}
      {held.data?.length === 0 && <p className="py-10 text-center text-sm text-ink-3">{t.sell.noHeld}</p>}
      <ul className="flex flex-col gap-2">
        {held.data?.map((h) => (
          <li key={h.id} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3">
            <div className="flex-1">
              <p className="font-medium text-ink">{h.label || `${h.cart.reduce((n, l) => n + l.qty, 0)} ×`}</p>
              <p className="text-xs text-ink-3">{ago(h.createdAt)}</p>
            </div>
            <Button size="sm" onClick={() => resume.mutate(h.id)} loading={resume.isPending} disabled={hasCart}>
              {t.sell.resume}
            </Button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
