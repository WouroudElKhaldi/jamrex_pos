/**
 * Customer debts. The debt ledger only ever records signed movements: + the customer owes more,
 * − they owe less. What is still open on each sale is worked out from it, never stored, oldest
 * first: a payment clears the oldest debt, then the next. So nothing has to be re-allocated when a
 * payment is reversed, and the open list can never disagree with the balance.
 */
export interface DebtEntry {
  /** signed, base minor units */
  amount: number;
  /** ISO time */
  at: string;
}

export type Open<T> = T & { open: number };

/** The debts (positive entries) not yet covered by the credits, oldest first. `entries` in time order. */
export function openDebts<T extends DebtEntry>(entries: readonly T[]): Open<T>[] {
  let credit = entries.reduce((n, e) => (e.amount < 0 ? n - e.amount : n), 0);
  const out: Open<T>[] = [];
  for (const e of entries) {
    if (e.amount <= 0) continue;
    const used = Math.min(credit, e.amount);
    credit -= used;
    if (e.amount > used) out.push({ ...e, open: e.amount - used });
  }
  return out;
}

export interface AgeBuckets {
  /** 0 to 30 days old */
  current: number;
  d31: number;
  d61: number;
  /** more than 90 days old */
  d91: number;
}

const DAY_MS = 86_400_000;

/** How old the open debts are, for the receivables report. */
export function ageDebts(open: readonly { open: number; at: string }[], now: Date): AgeBuckets {
  const b: AgeBuckets = { current: 0, d31: 0, d61: 0, d91: 0 };
  for (const d of open) {
    const days = Math.floor((now.getTime() - Date.parse(d.at)) / DAY_MS);
    if (days <= 30) b.current += d.open;
    else if (days <= 60) b.d31 += d.open;
    else if (days <= 90) b.d61 += d.open;
    else b.d91 += d.open;
  }
  return b;
}

/** Room left under a credit limit. A limit of zero means the customer buys for cash only. */
export function creditRoom(creditLimit: number, balance: number): number {
  return Math.max(0, creditLimit - balance);
}
