import { PAY_METHODS, type FinanceTx, type PayMethod } from "./types";

export type ByMethod = Record<PayMethod, number>;

export const zeroByMethod = (): ByMethod => ({ pix: 0, cartao: 0, dinheiro: 0 });

/**
 * What should be in each payment method at the end of a day (centavos): the
 * day's settled movements (in − out) per payMethod, plus the opening cash in
 * Dinheiro. Commission payouts are real money out, so they count here (unlike
 * the monthly result). Pending contas and rows without a payMethod don't.
 */
export function expectedByMethod(dayTxs: FinanceTx[], opening: number): ByMethod {
  const out = zeroByMethod();
  out.dinheiro = opening;
  for (const tx of dayTxs) {
    if (tx.pending || !tx.payMethod) continue;
    out[tx.payMethod] += tx.direction === "in" ? tx.amount : -tx.amount;
  }
  return out;
}

/** counted − expected per method, and the total. */
export function closingDiff(expected: ByMethod, counted: ByMethod) {
  const byMethod = zeroByMethod();
  let total = 0;
  for (const m of PAY_METHODS) {
    byMethod[m] = counted[m] - expected[m];
    total += byMethod[m];
  }
  return { byMethod, total };
}

/** A closed day: stores/{id}/cashClosings/{YYYY-MM-DD}. */
export interface CashClosing {
  day: string; // "YYYY-MM-DD", store-local
  /** Dinheiro in the drawer when the day opened (centavos). */
  opening: number;
  expected: ByMethod;
  counted: ByMethod;
  note?: string;
  closedBy: string;
  closedAt: string; // ISO
}

/** The Fechamento screen's state for one day. */
export interface CashDay {
  day: string;
  txs: FinanceTx[];
  closing: CashClosing | null;
  /** Previous closing's counted Dinheiro — the default Saldo inicial. */
  suggestedOpening: number;
}
