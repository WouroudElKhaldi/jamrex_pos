import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Clock, FileText, Languages, Minus, PauseCircle, Percent, Plus, ScanLine, Ticket, Trash2, UserRound, X } from "lucide-react";
import { fromBase, priceCart, roundToStep, type HeldSaleDto, type CouponRule, type ItemDto, type MyStockDto, type Page, type QuoteDto, type SaleDto, type ScanResultDto, type TillStateDto } from "@pos/shared";
import { api, ApiFailure } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input } from "@/ui/controls";
import { useDocuments } from "@/lib/documents";
import { Alert, Sheet, Spinner } from "@/ui/layout";
import { categoriesQuery } from "../products/ProductsPage";
import { lineFrom, priceOf, pricedCurrencies, useCart } from "./cart";
import type { PriceListKey } from "@pos/shared";
import { usePriceLists, usePriceRules } from "@/lib/priceLists";
import { beep } from "./feedback";
import { hasArabic, latinize, normalizeDigits, useScanner } from "@/lib/scanner";
import { CameraScanButton } from "@/ui/CameraScan";
import { PaymentDialog } from "./PaymentDialog";
import { ReceiptView } from "./Receipt";
import { groupUnits, ProductTile } from "./ProductTile";
import { groupProducts, VariantPicker, type ProductGroup } from "./VariantPicker";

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
  const stock = useQuery({ queryKey: ["my-stock"], queryFn: () => api.get<MyStockDto>("/sales/my-stock"), refetchInterval: 60_000 });
  const cart = useCart();
  const lists = usePriceLists();
  usePriceRules();

  const scanRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [pendingQty, setPendingQty] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<SaleDto | null>(null);
  const [showHeld, setShowHeld] = useState(false);
  const [discountFor, setDiscountFor] = useState<string | "cart" | null>(null);
  const [picking, setPicking] = useState<ProductGroup | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const { docNo } = useDocuments();
  const navigate = useNavigate();

  // «Open in the till» from a quotation: its lines come in at today's prices, and the sale takes it up
  const [params, setParams] = useSearchParams();
  const quoteParam = params.get("quote");
  const loadingQuote = useRef<string | null>(null);
  useEffect(() => {
    if (!quoteParam || loadingQuote.current === quoteParam) return;
    loadingQuote.current = quoteParam;
    void (async () => {
      try {
        const q = await api.get<QuoteDto>(`/quotes/${quoteParam}`);
        const lines = [];
        for (const l of q.lines) {
          const r = await api.get<ScanResultDto>(`/packs/${l.packId}`);
          lines.push({ ...lineFrom(r.item, r.pack, l.qty, q.priceList), discountBp: l.discountBp });
        }
        cart.replace(lines, q.discountBp, q.customerName, q.priceList, q.id);
        const now = priceCart(lines, q.discountBp).total;
        setNotice(now === q.total ? f(t.quotes.loaded, { n: docNo("quote", q.number) }) : f(t.quotes.pricesChanged, { then: money.format(q.total), now: money.format(now) }));
      } catch (e) {
        setNotice(err.message(e));
      } finally {
        setParams({}, { replace: true });
      }
    })();
  }, [quoteParam, cart, docNo, err, f, money, setParams, t]);
  const search = useDeferredValue(text.trim());

  const currencies = useMemo(() => pricedCurrencies(money.currencies, till.data?.rates ?? {}), [money.currencies, till.data?.rates]);
  const blocked = !till.data?.shift || !till.data.rateConfirmedToday;
  const [couponOpen, setCouponOpen] = useState(false);
  const sheetOpen = paying || !!receipt || showHeld || !!discountFor || !!picking || couponOpen;

  const focusScan = useCallback(() => {
    if (!sheetOpen) requestAnimationFrame(() => scanRef.current?.focus());
  }, [sheetOpen]);
  useEffect(focusScan, [focusScan, cart.lines.length]);

  // the item grid: a category, or what's being typed
  const held = useQuery({ queryKey: ["held"], queryFn: () => api.get<HeldSaleDto[]>("/sales/held"), enabled: can("sell.hold") });
  const items = useQuery({
    queryKey: ["till-items", categoryId, search.length >= 2 ? search : ""],
    queryFn: () => {
      const p = new URLSearchParams({ limit: "200" });
      if (search.length >= 2 && !/^\d+\*$/.test(search)) p.set("q", search);
      else if (categoryId) p.set("categoryId", categoryId);
      return api.get<Page<ItemDto>>(`/items?${p}`);
    },
  });

  const addPack = useCallback(
    (item: ItemDto, packId: string, qty?: number) => {
      const pack = item.packs.find((p) => p.id === packId);
      if (!pack) return;
      if (priceOf(pack, cart.priceList) === null) {
        beep("error");
        setNotice(t.sell.noPrice);
        return;
      }
      cart.add(item, pack, qty ?? pendingQty ?? 1);
      setPendingQty(null);
      setNotice(null);
      beep("ok");
    },
    [cart, pendingQty, t.sell.noPrice],
  );

  /**
   * What was typed or scanned: «6*» (or 6x, 6×) sets how many the next item adds; «6*code» adds
   * six of that code at once. A code typed on the Arabic keyboard is read back as its Latin keys.
   */
  const lookUp = async (raw: string) => {
    const value = normalizeDigits(raw.trim());
    if (!value) return;
    const m = value.match(/^(\d{1,5})\s*[*xX×]\s*(.*)$/);
    const qty = m ? Math.max(1, Number(m[1])) : undefined;
    const code = m ? m[2]!.trim() : value;
    if (!code) {
      setPendingQty(qty ?? null);
      return;
    }
    const tryScan = (c: string) => api.get<ScanResultDto>(`/scan/${encodeURIComponent(c)}`);
    try {
      const r = await tryScan(code).catch((e: unknown) => (hasArabic(code) ? tryScan(latinize(code)) : Promise.reject(e)));
      addPack(r.item, r.pack.id, qty);
    } catch (e) {
      // not a barcode we know: if the search finds exactly one item, take its single
      const found = await api.get<Page<ItemDto>>(`/items?limit=2&q=${encodeURIComponent(code)}`).catch(() => null);
      const only = found?.items.length === 1 ? found.items[0]! : null;
      const single = only?.packs.find((p) => p.qtyBase === 1 && p.active);
      if (only && single) return addPack(only, single.id, qty);
      beep("error");
      setNotice(e instanceof ApiFailure && e.status === 404 ? f(t.sell.notFound, { code }) : err.message(e));
    }
  };
  const onScan = async () => {
    const value = text;
    setText("");
    await lookUp(value);
  };
  // a scanner works wherever the cursor is (the customer's name, a quantity): the code never
  // lands in that box. A «6*» already typed in the scan box still counts for this scan.
  const textRef = useRef(text);
  textRef.current = text;
  useScanner((code) => {
    const typed = normalizeDigits(textRef.current.trim());
    setText("");
    void lookUp(/^\d{1,5}\s*[*xX×]$/.test(typed) ? `${typed}${code}` : code);
  }, !sheetOpen);

  const cartRef = useRef(cart);
  cartRef.current = cart;
  // the key handler is registered once; it reads the latest onScan through this ref
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const hold = useMutation({
    mutationFn: () => api.post<HeldSaleDto>("/sales/held", { label: cart.customerName.trim(), cart: cart.lines.map((l) => ({ packId: l.packId, qty: l.qty, discountBp: l.discountBp })), discountBp: cart.discountBp, priceList: cart.priceList }),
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
      // a pop-up of its own (the number pad) handles its own keys
      if (target.closest("[role=dialog]")) return;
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
      } else if ((e.key === "+" || e.key === "-") && target === scanRef.current && !scanRef.current?.value) {
        // with nothing typed: + adds one more of the last item, − takes one off
        e.preventDefault();
        const last = cartRef.current.lines.at(-1);
        if (last) cartRef.current.setQty(last.packId, last.qty + (e.key === "+" ? 1 : -1));
      } else if (e.key === "F2") {
        // F2: type a new quantity for the last item
        e.preventDefault();
        const inputs = document.querySelectorAll<HTMLInputElement>("[data-line-qty]");
        const el = inputs[inputs.length - 1];
        el?.focus();
        el?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, cart.lines.length, blocked, can, hold]);

  const lbpEquivalents = currencies
    .filter((c) => c.code !== money.base?.code)
    .map((c) => ({ code: c.code, amount: roundToStep(fromBase(cart.priced.total, c, money.base?.minorUnits ?? 2), c.roundingStep, "up") }));

  if (till.isPending || !money.ready) return <Spinner className="min-h-dvh" />;

  const pieces = cart.lines.reduce((n, l) => n + l.qty, 0);
  const heldCount = held.data?.length ?? 0;
  const ar = locale === "ar";
  // one tile per product; its sizes, scents/colours and packs are chosen in the pop-up
  const tiles = groupProducts(items.data?.items ?? [], ar, cart.priceList);
  const wholesale = cart.priceList !== "retail";
  const categoryList = [{ id: null as string | null, label: t.sell.favourites, count: null as number | null }, ...(categories.data ?? []).filter((c) => c.active && !c.parentId && c.itemCount > 0).map((c) => ({ id: c.id, label: pick(c), count: c.itemCount }))];
  const pickCategory = (id: string | null) => {
    setCategoryId(id);
    setText("");
  };
  const cartCount = (g: ProductGroup) => cart.lines.reduce((n, l) => (g.options.some((o) => o.pack.id === l.packId) ? n + l.qty : n), 0);
  const categoryName = (id: string | null) => {
    const c = categories.data?.find((x) => x.id === id);
    return c ? pick(c) : "";
  };

  return (
    <div className="flex h-dvh flex-col bg-canvas" onClick={(e) => (e.target as HTMLElement).closest("input,button,select,textarea,[role=dialog]") || focusScan()}>
      {/* ── top bar ── */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-3">
        <Link to="/" className="grid size-9 place-items-center rounded-xl text-ink-2 hover:bg-surface-2" aria-label={t.sell.back} title={t.sell.back}>
          <ArrowRight className="size-5 ltr:rotate-180" />
        </Link>
        <span className="grid size-9 place-items-center rounded-xl bg-brand text-sm font-bold text-brand-ink">{pick(me.business).slice(0, 1)}</span>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-semibold text-ink">{pick(me.business)}</span>
          {till.data?.shift && <span className="truncate text-xs text-ink-3">{f(t.cash.shift, { n: till.data.shift.number })} · {me.displayName}</span>}
        </div>
        <span className="ms-auto flex items-center gap-2 text-sm">
          {Object.entries(till.data?.rates ?? {}).map(([code, r]) => (
            <span key={code} className="hidden rounded-xl border border-line px-3 py-1.5 font-medium tabular-nums text-ink-2 sm:inline">
              {f(t.sell.rate, { rate: money.format(r, code) })}
            </span>
          ))}
          {can("sell.hold") && (
            <button onClick={() => setShowHeld(true)} className="flex items-center gap-2 rounded-xl border border-line px-3 py-1.5 text-ink-2 hover:border-brand hover:text-ink">
              <PauseCircle className="size-4" />
              {t.sell.held}
              {heldCount > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-warn px-1.5 text-xs font-bold text-white">{heldCount}</span>}
            </button>
          )}
          <button onClick={() => setLocale(locale === "ar" ? "en" : "ar")} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold text-ink-2 hover:bg-surface-2">
            <Languages className="size-4" />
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
          {/* ── categories: all of them in view on a wide screen ── */}
          <nav className="hidden w-48 shrink-0 flex-col gap-0.5 overflow-y-auto border-e border-line bg-surface p-2 xl:flex" aria-label={t.sell.categories}>
            {categoryList.map((c) => (
              <button
                key={c.id ?? "all"}
                onClick={() => pickCategory(c.id)}
                className={cn("flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-start text-sm transition", categoryId === c.id ? "bg-brand-soft font-semibold text-ink" : "font-medium text-ink-2 hover:bg-surface-2 hover:text-ink")}
              >
                <span className="min-w-0 truncate">{c.label}</span>
                {c.count !== null && <span className="shrink-0 text-xs tabular-nums text-ink-3">{c.count}</span>}
              </button>
            ))}
          </nav>

          {/* ── scan and items ── */}
          <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-col gap-3 p-4 pb-3">
              {!till.data.rateConfirmedToday && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-warn-soft px-4 py-3 text-sm font-medium text-warn">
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
                <ScanLine className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-brand" aria-hidden />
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
                  className="h-12 w-full rounded-xl border border-line bg-surface ps-12 pe-4 text-base text-ink transition placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-soft"
                />
                {pendingQty && (
                  <span className="absolute end-2 top-1/2 -translate-y-1/2 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-brand-ink">{f(t.sell.qtyPending, { n: pendingQty })}</span>
                )}
              </div>
              <div className="-mt-1 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label={t.sell.quickQty}>
                <span className="shrink-0 text-xs font-medium text-ink-3">{t.sell.quickQty}</span>
                {QUICK_QTY.map((n) => (
                  <button
                    key={n}
                    onClick={() => setPendingQty(pendingQty === n ? null : n)}
                    aria-pressed={pendingQty === n}
                    className={cn("h-8 min-w-10 shrink-0 rounded-lg border px-2 text-sm font-bold tabular-nums transition", pendingQty === n ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink")}
                  >
                    ×{n}
                  </button>
                ))}
                <QtyPadButton value={pendingQty} onPick={setPendingQty} />
                <CameraScanButton onCode={(c) => void lookUp(c)} className="ms-auto" />
              </div>
              {notice && (
                <div className="flex items-center gap-2 rounded-xl bg-danger-soft px-4 py-2.5 text-sm font-medium text-danger animate-in">
                  <AlertTriangle className="size-4" />
                  <span className="flex-1">{notice}</span>
                  <button onClick={() => setNotice(null)} aria-label="close">
                    <X className="size-4" />
                  </button>
                </div>
              )}

              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 [scrollbar-width:none] xl:hidden">
                {categoryList.map((c) => (
                  <button
                    key={c.id ?? "all"}
                    onClick={() => pickCategory(c.id)}
                    className={cn("shrink-0 whitespace-nowrap rounded-lg border px-3.5 py-1.5 text-sm font-medium transition", categoryId === c.id ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink")}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 overflow-y-auto px-4 pb-4">
              {tiles.map((g) => (
                <ProductTile key={g.key} group={g} units={groupUnits(g, stock.data?.levels)} inCart={cartCount(g)} onPick={() => (g.options.length > 1 ? setPicking(g) : addPack(g.options[0]!.item, g.options[0]!.pack.id))} />
              ))}
              {items.isSuccess && tiles.length === 0 && <p className="col-span-full py-16 text-center text-sm text-ink-3">{t.sell.noItems}</p>}
            </div>

            <p className="hidden shrink-0 truncate border-t border-line bg-surface px-4 py-1.5 text-xs text-ink-3 lg:block">
              {t.sell.keyboard} · {t.sell.scanHint}
            </p>
          </main>

          {/* ── the sale ── */}
          <aside className="flex w-80 shrink-0 flex-col border-s border-line bg-surface lg:w-[23rem] 2xl:w-[26rem]">
            <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
              <h2 className="font-semibold text-ink">{t.sell.cart}</h2>
              {pieces > 0 && <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-2">{f(t.sell.heldItems, { n: pieces })}</span>}
              {cart.lines.length > 0 &&
                (confirmClear ? (
                  <span className="ms-auto flex items-center gap-1 text-sm animate-in">
                    <span className="text-ink-2">{t.sell.clearConfirm}</span>
                    <button
                      onClick={() => {
                        cart.clear();
                        setConfirmClear(false);
                      }}
                      className="rounded-lg bg-danger px-2.5 py-1 font-semibold text-white hover:brightness-110"
                    >
                      {t.sell.clearYes}
                    </button>
                    <button onClick={() => setConfirmClear(false)} className="rounded-lg px-2 py-1 text-ink-2 hover:bg-surface-2">
                      {t.app.cancel}
                    </button>
                  </span>
                ) : (
                  <button onClick={() => setConfirmClear(true)} className="ms-auto rounded-lg px-2 py-1 text-sm text-ink-3 hover:bg-danger-soft hover:text-danger">
                    {t.sell.clear}
                  </button>
                ))}
            </div>

            <div className="flex shrink-0 flex-col gap-2 border-b border-line p-3">
              {can("sell.wholesale_price") && (
                <div className="flex flex-wrap gap-1 rounded-lg bg-surface-2 p-0.5" role="radiogroup" aria-label={t.sell.priceList}>
                  {lists.active.map((l) => (
                    <button
                      key={l.id}
                      role="radio"
                      aria-checked={cart.priceList === l.id}
                      onClick={() => cart.setPriceList(l.id)}
                      className={cn("min-w-[30%] flex-1 rounded-md px-2 py-1.5 text-sm font-semibold transition", cart.priceList === l.id ? (l.isRetail ? "bg-surface text-ink shadow-sm" : "bg-warn text-white shadow-sm") : "text-ink-3 hover:text-ink")}
                    >
                      {pick(l)}
                    </button>
                  ))}
                </div>
              )}
              {wholesale && <p className="rounded-lg bg-warn-soft px-3 py-1.5 text-xs font-medium text-warn">{f(t.sell.listOn, { list: lists.nameOf(cart.priceList) })}</p>}
              <label className="flex items-center gap-2 rounded-lg border border-line px-3 focus-within:border-brand">
                <UserRound className="size-4 shrink-0 text-ink-3" aria-hidden />
                <input
                  value={cart.customerName}
                  onChange={(e) => cart.setCustomerName(e.target.value.slice(0, 60))}
                  onKeyDown={(e) => e.key === "Enter" && scanRef.current?.focus()}
                  placeholder={t.sell.customerName}
                  aria-label={t.sell.customerName}
                  autoComplete="off"
                  className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-3 focus:outline-none focus-visible:outline-none"
                />
                {cart.customerName && (
                  <button onClick={() => cart.setCustomerName("")} className="text-ink-3 hover:text-ink" aria-label={t.app.cancel}>
                    <X className="size-4" />
                  </button>
                )}
              </label>
            </div>

            <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
              {cart.lines.length === 0 && (
                <li className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-ink-3">
                  <ScanLine className="size-9 text-ink-3" aria-hidden />
                  {t.sell.empty}
                </li>
              )}
              {cart.lines.map((l, i) => (
                <li key={l.packId} className={cn("px-4 py-3 animate-in", i === cart.lines.length - 1 && "bg-brand-soft/40")}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-sm font-semibold leading-5 text-ink">{locale === "ar" ? l.nameAr : l.nameEn}</p>
                    <p className="shrink-0 text-sm font-bold tabular-nums text-ink">{money.format(cart.priced.lines[i]?.lineTotal ?? 0)}</p>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-line bg-surface" dir="ltr">
                      <button onClick={() => cart.setQty(l.packId, l.qty - 1)} className="grid size-8 place-items-center text-ink-2 hover:text-ink" aria-label="−">
                        <Minus className="size-4" />
                      </button>
                      <input
                        data-line-qty
                        value={l.qty}
                        onFocus={(e) => e.currentTarget.select()}
                        onKeyDown={(e) => e.key === "Enter" && scanRef.current?.focus()}
                        onChange={(e) => cart.setQty(l.packId, Number(normalizeDigits(e.target.value).replace(/\D/g, "")) || 0)}
                        inputMode="numeric"
                        aria-label={t.sell.qty}
                        className="h-8 w-10 border-x border-line bg-transparent text-center text-sm font-semibold tabular-nums text-ink focus:outline-none"
                      />
                      <button onClick={() => cart.setQty(l.packId, l.qty + 1)} className="grid size-8 place-items-center text-ink-2 hover:text-ink" aria-label="+">
                        <Plus className="size-4" />
                      </button>
                    </div>
                    <p className="min-w-0 flex-1 truncate text-xs text-ink-3">
                      {l.qtyBase > 1 && `${locale === "ar" ? l.packAr : l.packEn} (${l.qtyBase}) · `}
                      {money.format(l.unitPrice)}
                      {(() => {
                        const a = cart.autoOf(l);
                        const bp = a ? a.discountBp : l.discountBp;
                        return bp > 0 && <span className="font-medium text-ok" title={a ? pick(a) : undefined}> · −{bp / 100}%{a && ` ${pick(a)}`}</span>;
                      })()}
                    </p>
                    {can("sell.discount") && (
                      <button onClick={() => setDiscountFor(l.packId)} className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={t.sell.lineDiscount} title={t.sell.lineDiscount}>
                        <Percent className="size-4" />
                      </button>
                    )}
                    <button onClick={() => cart.remove(l.packId)} className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label={t.sell.remove} title={t.sell.remove}>
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="shrink-0 border-t border-line bg-surface-2 p-4">
              {(cart.priced.discount > 0 || cart.coupon) && (
                <div className="mb-3 flex flex-col gap-1 border-b border-line pb-3 text-sm">
                  <div className="flex justify-between text-ink-2">
                    <span>{t.sell.subtotal}</span>
                    <span className="tabular-nums">{money.format(cart.priced.subtotal)}</span>
                  </div>
                  {cart.priced.discount - cart.priced.couponOff > 0 && (
                    <div className="flex justify-between text-ok">
                      <span>{t.sell.discount}</span>
                      <span className="tabular-nums">{money.format(-(cart.priced.discount - cart.priced.couponOff))}</span>
                    </div>
                  )}
                  {cart.coupon && (
                    <div className="flex items-center justify-between gap-2 text-ok">
                      <span className="inline-flex items-center gap-1">
                        <Ticket className="size-3.5" />
                        {t.coupons.one} <bdi className="font-semibold" dir="ltr">{cart.coupon.code}</bdi>
                        <button onClick={() => cart.setCoupon(null)} className="rounded p-0.5 text-ink-3 hover:text-danger" aria-label={t.coupons.remove} title={t.coupons.remove}>
                          <X className="size-3.5" />
                        </button>
                      </span>
                      {cart.priced.couponOff > 0 ? (
                        <span className="tabular-nums">{money.format(-cart.priced.couponOff)}</span>
                      ) : (
                        <span className="text-xs text-warn">{f(t.coupons.needsMin, { min: money.format(cart.coupon.minTotal) })}</span>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div className="flex items-start justify-between gap-3">
                <span className="pt-1.5 font-semibold text-ink-2">{t.sell.total}</span>
                <div className="min-w-0 text-end">
                  <p className="truncate text-3xl font-bold tabular-nums tracking-tight text-ink">{money.format(cart.priced.total)}</p>
                  {lbpEquivalents.map((x) => (
                    <p key={x.code} className="truncate text-sm font-medium tabular-nums text-ink-2">
                      {money.format(x.amount, x.code)}
                    </p>
                  ))}
                </div>
              </div>
              {(
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="secondary" className="flex-1" icon={<Ticket className="size-4" />} onClick={() => setCouponOpen(true)} disabled={!cart.lines.length}>
                    {t.coupons.one}
                  </Button>
                  {can("sell.discount") && (
                    <Button variant="secondary" className="flex-1" icon={<Percent className="size-4" />} onClick={() => setDiscountFor("cart")} disabled={!cart.lines.length}>
                      {t.sell.discount}
                    </Button>
                  )}
                  {can("sell.hold") && (
                    <Button variant="secondary" className="flex-1" icon={<PauseCircle className="size-4" />} onClick={() => hold.mutate()} loading={hold.isPending} disabled={!cart.lines.length} title="F8">
                      {t.sell.hold}
                    </Button>
                  )}
                  {can("sales.quote") && (
                    <Button variant="secondary" className="flex-1" icon={<FileText className="size-4" />} onClick={() => setQuoting(true)} disabled={!cart.lines.length}>
                      {t.quotes.save}
                    </Button>
                  )}
                </div>
              )}
              <Button size="lg" className="mt-2 h-14 w-full text-lg" onClick={() => setPaying(true)} disabled={!cart.lines.length || blocked}>
                {t.sell.payNow}
                <kbd className="rounded-md bg-white/20 px-1.5 py-0.5 text-xs font-semibold">F12</kbd>
              </Button>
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
            void qc.invalidateQueries({ queryKey: ["my-stock"] });
          }}
        />
      )}
      {receipt && <ReceiptView sale={receipt} auto onClose={() => setReceipt(null)} />}
      {quoting && (
        <QuoteSheet
          cart={cart}
          onClose={() => setQuoting(false)}
          onSaved={(q) => {
            cart.clear();
            navigate(`/quotations/${q.id}`);
          }}
        />
      )}
      {picking && (
        <VariantPicker
          group={picking}
          categoryName={categoryName(picking.first.categoryId)}
          priceList={cart.priceList}
          onClose={() => setPicking(null)}
          onPick={(o) => {
            addPack(o.item, o.pack.id);
            setPicking(null);
          }}
        />
      )}
      {couponOpen && <CouponSheet onApply={cart.setCoupon} onClose={() => setCouponOpen(false)} />}
      {showHeld && <HeldSheet onClose={() => setShowHeld(false)} onResume={(lines, bp, name, list) => cart.replace(lines, bp, name, list)} hasCart={cart.lines.length > 0} />}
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

/** Type or scan the customer's coupon code; the server checks it and the cart takes it off. */
function CouponSheet({ onApply, onClose }: { onApply(c: CouponRule): void; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const [code, setCode] = useState("");
  const check = useMutation({
    mutationFn: () => api.get<CouponRule>(`/coupons/check/${encodeURIComponent(latinize(normalizeDigits(code.trim())).toUpperCase())}`),
    onSuccess: (c) => {
      onApply(c);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.coupons.apply}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => check.mutate()} loading={check.isPending} disabled={code.trim().length < 3}>{t.coupons.apply}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); if (code.trim().length >= 3) check.mutate(); }} className="flex flex-col gap-3">
        <Input value={code} onChange={(e) => setCode(e.target.value)} autoFocus dir="ltr" placeholder="SUMMER10" aria-label={t.coupons.code} className="h-12 text-center text-lg font-semibold uppercase tracking-widest" />
        <p className="text-xs text-ink-3">{t.coupons.applyHint}</p>
        {check.isError && <Alert>{err.message(check.error)}</Alert>}
      </form>
    </Sheet>
  );
}

function HeldSheet({ onClose, onResume, hasCart }: { onClose(): void; onResume(lines: ReturnType<typeof lineFrom>[], discountBp: number, customerName: string, priceList: PriceListKey): void; hasCart: boolean }) {
  const { t, f, ago, number } = useI18n();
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
        lines.push({ ...lineFrom(r.item, r.pack, l.qty, h.priceList), discountBp: l.discountBp });
      }
      return { lines, discountBp: h.discountBp, customerName: h.label, priceList: h.priceList };
    },
    onSuccess: async ({ lines, discountBp, customerName, priceList }) => {
      onResume(lines, discountBp, customerName, priceList);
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
          <li key={h.id} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", h.label ? "bg-brand-soft text-brand" : "bg-surface-2 text-ink-3")}>
              <UserRound className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("truncate font-semibold", h.label ? "text-ink" : "text-ink-3")}>{h.label || t.sell.noCustomer}</p>
              <p className="flex items-center gap-1.5 text-xs text-ink-3">
                {f(t.sell.heldItems, { n: number(h.cart.reduce((n, l) => n + l.qty, 0)) })}
                <span aria-hidden>·</span>
                <Clock className="size-3" aria-hidden />
                {ago(h.createdAt)}
              </p>
            </div>
            <Button size="sm" onClick={() => resume.mutate(h.id)} loading={resume.isPending && resume.variables === h.id} disabled={hasCart}>
              {t.sell.resume}
            </Button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** Keep the cart as a quotation: prices frozen on the server, nothing leaves stock. */
function QuoteSheet({ cart, onClose, onSaved }: { cart: ReturnType<typeof useCart>; onClose(): void; onSaved(q: QuoteDto): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const [customerName, setCustomerName] = useState(cart.customerName);
  const [days, setDays] = useState("15");
  const [note, setNote] = useState("");
  const validDays = Number(days);
  const save = useMutation({
    mutationFn: () =>
      api.post<QuoteDto>("/quotes", {
        lines: cart.lines.map((l) => ({ packId: l.packId, qty: l.qty, discountBp: l.discountBp })),
        discountBp: cart.discountBp,
        priceList: cart.priceList,
        customerName: customerName.trim(),
        validDays,
        note,
      }),
    onSuccess: async (q) => {
      await qc.invalidateQueries({ queryKey: ["quotes"] });
      onSaved(q);
    },
  });
  const okDays = Number.isInteger(validDays) && validDays >= 1 && validDays <= 365;
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.quotes.saveTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!okDays}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{t.quotes.saveHint}</p>
        <Field label={t.sell.customerName}>{(p) => <Input {...p} value={customerName} onChange={(e) => setCustomerName(e.target.value)} autoFocus />}</Field>
        <Field label={t.quotes.validDays}>{(p) => <Input {...p} value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" />}</Field>
        <Field label={`${t.exporting.note} (${t.app.optional})`}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}

const QUICK_QTY = [2, 3, 5, 6, 10, 12, 24];

/** A number pad for any quantity: the next item scanned or tapped is added that many times. */
function QtyPadButton({ value, onPick }: { value: number | null; onPick(n: number | null): void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const custom = value !== null && !QUICK_QTY.includes(value);
  const press = (k: string) => setTyped((v) => (k === "⌫" ? v.slice(0, -1) : (v + k).replace(/^0+/, "").slice(0, 5)));
  const done = () => {
    const n = Number(typed);
    onPick(n > 0 ? n : null);
    setOpen(false);
    setTyped("");
  };
  return (
    <>
      <button onClick={() => setOpen(true)} className={cn("h-8 shrink-0 rounded-lg border px-2.5 text-sm font-semibold transition", custom ? "border-brand bg-brand text-brand-ink" : "border-dashed border-line text-ink-2 hover:border-brand hover:text-ink")}>
        {custom ? `×${value}` : t.sell.otherQty}
      </button>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title={t.sell.qtyPadTitle}>
          <div
            className="mx-auto flex max-w-xs flex-col gap-3 outline-none"
            tabIndex={-1}
            ref={(el) => el?.focus()}
            onKeyDown={(e) => {
              const k = normalizeDigits(e.key);
              if (/^[0-9]$/.test(k)) press(k);
              else if (e.key === "Backspace") press("⌫");
              else if (e.key === "Enter") done();
            }}
          >
            <p className="rounded-xl border border-line bg-surface-2 py-3 text-center text-4xl font-bold tabular-nums text-ink" dir="ltr">{typed || "0"}</p>
            <p className="text-center text-sm text-ink-3">{t.sell.qtyPadHint}</p>
            <div className="grid grid-cols-3 gap-2" dir="ltr">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((k) => (
                <button key={k} onClick={() => press(k)} className="h-14 rounded-xl border border-line bg-surface text-xl font-semibold text-ink transition hover:bg-surface-2 active:scale-95">{k}</button>
              ))}
              <button onClick={done} className="h-14 rounded-xl bg-brand text-lg font-bold text-brand-ink transition active:scale-95">OK</button>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}
