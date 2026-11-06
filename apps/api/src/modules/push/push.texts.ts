import type { Locale } from "@pos/shared";

/** What each notification says. Texts stay here, on the server, so a phone only ever shows what we sent. */
export type Notice =
  | { kind: "test" }
  | { kind: "sale_void"; number: number; amount: string; by: string }
  | { kind: "drawer_difference"; by: string; detail: string }
  | { kind: "credit_refused"; customer: string; by: string }
  | { kind: "debt_collected"; customer: string; amount: string; by: string }
  | { kind: "trip_started"; by: string; van: string }
  | { kind: "trip_ended"; by: string; van: string }
  | { kind: "van_loaded"; item: string; qty: number };

type Text = { title: string; body: string };

const AR: { [K in Notice["kind"]]: (n: Extract<Notice, { kind: K }>) => Text } = {
  test: () => ({ title: "الإشعارات شغّالة", body: "رح توصلك التنبيهات على هالجهاز." }),
  sale_void: (n) => ({ title: "إلغاء بيعة", body: `${n.by} لغى البيعة رقم ${n.number} (${n.amount})` }),
  drawer_difference: (n) => ({ title: "فرق بالصندوق", body: `${n.by} سكّر الصندوق بفرق: ${n.detail}` }),
  credit_refused: (n) => ({ title: "فوق سقف الدين", body: `${n.by} حاول يبيع ${n.customer} فوق سقف الدين` }),
  debt_collected: (n) => ({ title: "قبض دين", body: `${n.by} قبض ${n.amount} من ${n.customer}` }),
  trip_started: (n) => ({ title: "مشوار جديد", body: `${n.by} طلع بالفان ${n.van}` }),
  trip_ended: (n) => ({ title: "خلص المشوار", body: `${n.by} خلّص مشواره بالفان ${n.van}` }),
  van_loaded: (n) => ({ title: "بضاعة جديدة عالفان", body: `انحمّل ${n.qty} من ${n.item}` }),
};

const EN: typeof AR = {
  test: () => ({ title: "Notifications are on", body: "Alerts will reach this device." }),
  sale_void: (n) => ({ title: "Sale voided", body: `${n.by} voided sale #${n.number} (${n.amount})` }),
  drawer_difference: (n) => ({ title: "Drawer difference", body: `${n.by} closed a drawer with a difference: ${n.detail}` }),
  credit_refused: (n) => ({ title: "Over credit limit", body: `${n.by} tried to sell to ${n.customer} above their credit limit` }),
  debt_collected: (n) => ({ title: "Debt collected", body: `${n.by} collected ${n.amount} from ${n.customer}` }),
  trip_started: (n) => ({ title: "Trip started", body: `${n.by} left in van ${n.van}` }),
  trip_ended: (n) => ({ title: "Trip ended", body: `${n.by} finished their trip in van ${n.van}` }),
  van_loaded: (n) => ({ title: "Stock loaded on your van", body: `${n.qty} of ${n.item} loaded` }),
};

export function noticeText(n: Notice, locale: Locale): Text {
  const table = locale === "en" ? EN : AR;
  return (table[n.kind] as (x: Notice) => Text)(n);
}

/** The page a notification opens. */
export function noticeUrl(n: Notice): string {
  if (n.kind === "trip_started" || n.kind === "trip_ended") return "/vans/map";
  if (n.kind === "sale_void") return "/sales";
  if (n.kind === "drawer_difference") return "/cash";
  if (n.kind === "credit_refused" || n.kind === "debt_collected") return "/customers";
  if (n.kind === "van_loaded") return "/app/sell";
  return "/app";
}
