import { describe, expect, it } from "vitest";
import type { FinanceTx } from "@/lib/types";
import { monthBreakdown } from "./finance-breakdown";
import { todayDateInput } from "./finance-shared";

const tx = (p: Partial<FinanceTx>): FinanceTx => ({
  id: Math.random().toString(36),
  label: "x",
  category: "outros",
  amount: 0,
  direction: "in",
  source: "manual",
  date: "2026-07-15T15:00:00Z",
  ...p,
});

describe("monthBreakdown", () => {
  it("splits entradas into consumo/revenda/outras and saídas into insumos/operação", () => {
    const m = monthBreakdown([
      tx({ source: "order", category: "vendas", amount: 10000, revendaAmount: 4000 }),
      tx({ source: "order", category: "vendas", amount: 3000 }), // legacy mirror
      tx({ source: "manual", category: "outros", amount: 2000 }), // aporte
      tx({ direction: "out", source: "stock", category: "compras", amount: 1500 }),
      tx({ direction: "out", source: "manual", category: "aluguel", amount: 4200 }),
    ]).get("2026-07")!;
    expect(m).toEqual({
      in: 15000,
      out: 5700,
      consumo: 9000,
      revenda: 4000,
      outrasEntradas: 2000,
      insumos: 1500,
      operacao: 4200,
      comissoes: 0,
      previstoIn: 0,
      previstoOut: 0,
    });
  });
});

describe("monthBreakdown — caixa vs competência", () => {
  const txs = [
    // August rent paid in July: caixa July, competência August.
    tx({ direction: "out", category: "aluguel", amount: 4200, date: "2026-07-25T12:00:00Z", competence: "2026-08" }),
    // July power bill still pending, due in August.
    tx({ direction: "out", category: "luz", amount: 600, date: "2026-08-05T12:00:00Z", competence: "2026-07", pending: true }),
    // Pending receivable, due in July, no explicit competência.
    tx({ amount: 850, date: "2026-07-28T12:00:00Z", pending: true }),
  ];

  it("caixa groups by date, leaves pending out of totals, and counts them as previsto on the vencimento month", () => {
    const m = monthBreakdown(txs);
    expect(m.get("2026-07")).toMatchObject({ in: 0, out: 4200, previstoIn: 850, previstoOut: 0 });
    expect(m.get("2026-08")).toMatchObject({ in: 0, out: 0, previstoOut: 600 });
  });

  it("competência groups by competence (fallback: date month) and includes pending", () => {
    const m = monthBreakdown(txs, "competencia");
    expect(m.get("2026-07")).toMatchObject({ in: 850, out: 600 });
    expect(m.get("2026-08")).toMatchObject({ out: 4200, previstoOut: 600 });
  });
});

describe("monthBreakdown — configurable categories", () => {
  it("counts the Insumos category and the legacy compras key as Insumos", () => {
    const m = monthBreakdown([
      tx({ direction: "out", category: "insumos", amount: 1000 }),
      tx({ direction: "out", category: "compras", amount: 500 }),
      tx({ direction: "out", category: "custos-fixos", amount: 700 }),
    ]).get("2026-07")!;
    expect(m.insumos).toBe(1500);
    expect(m.operacao).toBe(700);
  });
});

describe("monthBreakdown — commissions", () => {
  it("counts the accrued commission as a Saída and ignores the payout rows", () => {
    const m = monthBreakdown([
      tx({
        source: "order",
        category: "vendas",
        amount: 10000,
        commission: { amount: 500, base: 10000, items: 2 },
      }),
      tx({ direction: "out", source: "manual", category: "aluguel", amount: 4200 }),
      // The payout of that commission — already counted above.
      tx({ direction: "out", source: "commission", category: "comissoes", amount: 500 }),
    ]).get("2026-07")!;
    expect(m.in).toBe(10000);
    expect(m.comissoes).toBe(500);
    expect(m.out).toBe(4700);
    expect(m.operacao).toBe(4200);
  });
});

describe("todayDateInput", () => {
  it("uses the store's calendar day, not the UTC one", () => {
    // 00:03 UTC on Oct 1 is still 21:03 on Sep 30 in São Paulo.
    expect(todayDateInput(new Date("2026-10-01T00:03:00Z"))).toBe("2026-09-30");
    expect(todayDateInput(new Date("2026-10-01T03:30:00Z"))).toBe("2026-10-01");
  });
});
