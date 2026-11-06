import { useDeferredValue, useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Package, Plus, Search, ShoppingCart, Trash2 } from "lucide-react";
import type { ItemDto, MyStockDto, PackDto, Page, SaleDto, TillStateDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Input } from "@/ui/controls";
import { Alert, EmptyState, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { categoriesQuery } from "../products/ProductsPage";
import { pricedCurrencies, useCart } from "../sell/cart";
import { PaymentDialog } from "../sell/PaymentDialog";
import { ReceiptView } from "../sell/Receipt";
import { groupUnits, ProductTile } from "../sell/ProductTile";
import { groupProducts, VariantPicker, type ProductGroup } from "../sell/VariantPicker";
import { usePriceLists, usePriceRules } from "@/lib/priceLists";

/**
 * Selling from the phone: search, tap, pay. Same cart, same checkout and same server rules as the
 * till. On a van, what's shown is what the van carries and the phone won't add more than that.
 */
export function AppSellPage() {
  const { t, f, pick, locale, number } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const toast = useToast();
  const qc = useQueryClient();
  const cart = useCart();
  const lists = usePriceLists();
  usePriceRules();
  const ar = locale === "ar";

  const till = useQuery({ queryKey: ["till"], queryFn: () => api.get<TillStateDto>("/sales/till"), refetchInterval: 60_000 });
  const stock = useQuery({ queryKey: ["my-stock"], queryFn: () => api.get<MyStockDto>("/sales/my-stock") });
  const categories = useQuery(categoriesQuery);
  const [text, setText] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const search = useDeferredValue(text.trim());
  const items = useQuery({
    queryKey: ["app-items", categoryId, search.length >= 2 ? search : ""],
    queryFn: () => {
      const p = new URLSearchParams({ limit: "100" });
      if (search.length >= 2) p.set("q", search);
      else if (categoryId) p.set("categoryId", categoryId);
      return api.get<Page<ItemDto>>(`/items?${p}`);
    },
  });

  const [picking, setPicking] = useState<ProductGroup | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<SaleDto | null>(null);

  const onVan = stock.data?.location?.kind === "VAN";
  const unitsOf = (itemId: string) => {
    const l = stock.data?.levels[itemId];
    return l ? l.sealed + l.loose : 0;
  };
  const inCart = (itemId: string) => cart.lines.filter((l) => l.itemId === itemId).reduce((n, l) => n + l.qty * l.qtyBase, 0);
  const fits = (item: ItemDto, pack: PackDto) => !onVan || !item.trackStock || inCart(item.id) + pack.qtyBase <= unitsOf(item.id);

  const add = (item: ItemDto, pack: PackDto) => {
    if (!fits(item, pack)) return toast("danger", t.mobile.notOnVan);
    cart.add(item, pack, 1);
  };

  const groups = useMemo(() => {
    // a van offers only what it carries, down to each size and scent; the counter offers everything
    const list = items.data?.items ?? [];
    return groupProducts(onVan ? list.filter((i) => !i.trackStock || unitsOf(i.id) > 0) : list, ar, cart.priceList);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.data, ar, cart.priceList, onVan, stock.data]);

  const currencies = useMemo(() => pricedCurrencies(money.currencies, till.data?.rates ?? {}), [money.currencies, till.data?.rates]);
  const count = cart.lines.reduce((n, l) => n + l.qty, 0);
  const blocked = !till.data?.shift ? t.mobile.needShift : !till.data.rateConfirmedToday ? t.mobile.needRate : null;

  if (till.isPending || !money.ready) return <Spinner />;

  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{t.mobile.sell}</h1>
        {stock.data?.location && <p className="truncate text-sm text-ink-3">{pick(stock.data.location)}</p>}
      </header>
      {blocked && (
        <Alert tone="warn">
          {blocked} <Link to="/app" className="font-semibold underline">{t.mobile.home}</Link>
        </Alert>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.mobile.searchItems} className="h-12 ps-9" aria-label={t.mobile.searchItems} />
      </div>
      {can("sell.wholesale_price") && (
        <div className="flex flex-wrap gap-1 rounded-xl bg-surface-2 p-1" role="group">
          {lists.active.map((l) => (
            <button key={l.id} onClick={() => cart.setPriceList(l.id)} className={cn("min-w-[30%] flex-1 rounded-lg px-2 py-2 text-sm font-semibold transition", cart.priceList === l.id ? "bg-surface text-ink shadow-sm" : "text-ink-3")}>
              {pick(l)}
            </button>
          ))}
        </div>
      )}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <button onClick={() => setCategoryId(null)} className={cn("shrink-0 rounded-lg border px-3.5 py-1.5 text-sm font-medium", !categoryId ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2")}>{t.app.all}</button>
        {(categories.data ?? []).filter((c) => c.active && !c.parentId && c.itemCount > 0).map((c) => (
          <button key={c.id} onClick={() => setCategoryId(c.id)} className={cn("shrink-0 rounded-lg border px-3.5 py-1.5 text-sm font-medium", categoryId === c.id ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2")}>{pick(c)}</button>
        ))}
      </div>

      {items.isPending ? (
        <Spinner />
      ) : groups.length === 0 ? (
        <EmptyState icon={<Package className="size-6" />} title={onVan ? t.mobile.vanEmpty : t.mobile.noItems} />
      ) : (
        <div className="grid grid-cols-2 gap-3 pb-16 sm:grid-cols-3">
          {groups.map((g) => (
            <ProductTile
              key={g.key}
              group={g}
              units={groupUnits(g, stock.data?.levels)}
              inCart={cart.lines.reduce((n, l) => (g.options.some((o) => o.pack.id === l.packId) ? n + l.qty : n), 0)}
              onPick={() => (g.options.length === 1 ? add(g.options[0]!.item, g.options[0]!.pack) : setPicking(g))}
            />
          ))}
        </div>
      )}

      {count > 0 && (
        <button onClick={() => setShowCart(true)} className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-[calc(42rem-2rem)] items-center gap-3 rounded-2xl bg-brand px-4 py-3.5 font-semibold text-brand-ink shadow-[var(--shadow-pop)]">
          <ShoppingCart className="size-5" />
          <span>{f(t.mobile.cartCount, { n: number(count) })}</span>
          <span className="ms-auto text-lg font-bold tabular-nums">{money.format(cart.priced.total)}</span>
        </button>
      )}

      {picking && (
        <VariantPicker
          group={picking}
          categoryName={categories.data?.find((c) => c.id === picking.first.categoryId)?.[ar ? "nameAr" : "nameEn"] ?? ""}
          priceList={cart.priceList}
          onClose={() => setPicking(null)}
          onPick={(o) => {
            add(o.item, o.pack);
            setPicking(null);
          }}
        />
      )}

      <Sheet
        open={showCart}
        onClose={() => setShowCart(false)}
        title={t.mobile.cart}
        footer={
          <Button size="lg" className="w-full" disabled={!!blocked || cart.lines.length === 0} onClick={() => { setShowCart(false); setPaying(true); }}>
            {t.mobile.pay} {money.format(cart.priced.total)}
          </Button>
        }
      >
        <div className="flex flex-col divide-y divide-line">
          {cart.lines.map((l, i) => (
            <div key={l.packId} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{ar ? l.nameAr : l.nameEn}</p>
                <p className="text-xs text-ink-3">{ar ? l.packAr : l.packEn} {money.format(l.unitPrice)}</p>
                <p className="font-bold tabular-nums text-ink">{money.format(cart.priced.lines[i]?.lineTotal ?? 0)}</p>
              </div>
              <div className="flex items-center gap-1">
                <button aria-label={t.mobile.less} onClick={() => (l.qty > 1 ? cart.setQty(l.packId, l.qty - 1) : cart.remove(l.packId))} className="grid size-11 place-items-center rounded-xl border border-line text-ink">
                  {l.qty > 1 ? <Minus className="size-4" /> : <Trash2 className="size-4 text-danger" />}
                </button>
                <span className="w-8 text-center font-semibold tabular-nums text-ink">{l.qty}</span>
                <button
                  aria-label={t.mobile.more1}
                  onClick={() => {
                    if (onVan && inCart(l.itemId) + l.qtyBase > unitsOf(l.itemId)) toast("danger", t.mobile.notOnVan);
                    else cart.setQty(l.packId, l.qty + 1);
                  }}
                  className="grid size-11 place-items-center rounded-xl border border-line text-ink"
                >
                  <Plus className="size-4" />
                </button>
              </div>
            </div>
          ))}
          {cart.lines.length === 0 && <p className="py-8 text-center text-sm text-ink-3">{t.mobile.cartEmpty}</p>}
        </div>
      </Sheet>

      {paying && (
        <PaymentDialog
          cart={cart}
          currencies={currencies}
          onClose={() => setPaying(false)}
          onPaid={(sale) => {
            setPaying(false);
            setReceipt(sale);
            cart.clear();
            void qc.invalidateQueries({ queryKey: ["my-stock"] });
            void qc.invalidateQueries({ queryKey: ["my-day"] });
            void qc.invalidateQueries({ queryKey: ["customers"] });
            void qc.invalidateQueries({ queryKey: ["sales"] });
          }}
        />
      )}
      {receipt && <ReceiptView sale={receipt} auto onClose={() => setReceipt(null)} />}
    </div>
  );
}
