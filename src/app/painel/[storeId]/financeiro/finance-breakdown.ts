import type { FinanceTx } from "@/lib/types";
import { INSUMOS_CATEGORY_ID, LEGACY_INSUMOS_CATEGORY_ID } from "@/lib/stock-settings";
import { monthKeyOf } from "./finance-shared";

/** One competência's totals and the hero's Entradas/Saídas splits (centavos). */
export interface MonthBreakdown {
  in: number;
  out: number;
  /** order income from prepared items (menu/adicional/cartelas) */
  consumo: number;
  /** order income from resold stock items */
  revenda: number;
  /** manual income (aporte, ajustes…) — not a sale */
  outrasEntradas: number;
  /** Insumos saídas (category "insumos", legacy "compras") */
  insumos: number;
  /** every other expense (salários, aluguel, marketing, outros) */
  operacao: number;
  /** seller commissions accrued by the month's paid orders (also counted in `out`) */
  comissoes: number;
  /** pending contas a receber / a pagar whose vencimento falls in the month (never in `in`/`out` of caixa) */
  previstoIn: number;
  previstoOut: number;
}

export type BreakdownMode = "caixa" | "competencia";

/**
 * Groups transactions by competência month. Entradas split by origin: order
 * mirrors are Consumo minus their `revendaAmount` share, manual income is
 * "Outras". Saídas split into Insumos (category "insumos", or the legacy
 * "compras" key until migrate-settings runs) and Operação (everything else).
 * Seller commissions are accrued by the order mirror that earned them and count
 * as a third Saída (Comissões); the later payout rows (source "commission") are
 * informational and skipped so the same money is never counted twice.
 *
 * Caixa (default) groups by the cash `date` and leaves pending contas out;
 * Competência groups by `competence` (fallback: month of `date`) and counts
 * pending contas too. Either way pending ones also feed `previsto*` of their
 * vencimento month.
 */
export function monthBreakdown(
  txs: FinanceTx[],
  mode: BreakdownMode = "caixa",
): Map<string, MonthBreakdown> {
  const map = new Map<string, MonthBreakdown>();
  const at = (key: string) => {
    let b = map.get(key);
    if (!b) {
      b = {
        in: 0, out: 0, consumo: 0, revenda: 0, outrasEntradas: 0, insumos: 0, operacao: 0,
        comissoes: 0, previstoIn: 0, previstoOut: 0,
      };
      map.set(key, b);
    }
    return b;
  };
  for (const tx of txs) {
    if (!tx.date || tx.source === "commission") continue;
    if (tx.pending) {
      const p = at(monthKeyOf(tx.date));
      if (tx.direction === "in") p.previstoIn += tx.amount;
      else p.previstoOut += tx.amount;
      // Caixa: money that hasn't moved stays out; Competência: it's part of the month's result.
      if (mode === "caixa") continue;
    }
    const b = at(mode === "competencia" ? (tx.competence ?? monthKeyOf(tx.date)) : monthKeyOf(tx.date));
    if (tx.direction === "in") {
      b.in += tx.amount;
      if (tx.source === "order") {
        const revenda = Math.min(tx.amount, Math.max(0, tx.revendaAmount ?? 0));
        b.revenda += revenda;
        b.consumo += tx.amount - revenda;
        const commission = tx.commission?.amount ?? 0;
        b.comissoes += commission;
        b.out += commission;
      } else {
        b.outrasEntradas += tx.amount;
      }
    } else {
      b.out += tx.amount;
      if (tx.category === INSUMOS_CATEGORY_ID || tx.category === LEGACY_INSUMOS_CATEGORY_ID) b.insumos += tx.amount;
      else b.operacao += tx.amount;
    }
  }
  return map;
}
