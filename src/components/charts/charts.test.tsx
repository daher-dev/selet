// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MonthPoint } from "@/lib/dashboard-core";
import { ChannelStackChart, CustomerSplitChart, MonthlySalesChart } from "./evolution-charts";
import { EntradaSaidaChart, TicketChart } from "./finance-charts";
import { EvolutionTable } from "./evolution-table";

function month(key: string, over: Partial<MonthPoint> = {}): MonthPoint {
  return {
    key,
    label: key.slice(5),
    sales: 0,
    mom: null,
    partial: false,
    orderCount: 0,
    channels: { instagram: 0, whatsapp: 0, loja: 0 },
    novos: 0,
    recorrentes: 0,
    in: 0,
    out: 0,
    avgTicket: 0,
    activeCustomers: 0,
    ...over,
  };
}

const months: MonthPoint[] = [
  month("2026-01", {
    sales: 150_000,
    mom: -12.5,
    orderCount: 10,
    channels: { instagram: 6, whatsapp: 3, loja: 1 },
    novos: 4,
    recorrentes: 6,
    in: 200_000,
    out: 50_000,
    avgTicket: 15_000,
    activeCustomers: 10,
  }),
  month("2026-02", {
    sales: 250_000,
    mom: 66.7,
    orderCount: 12,
    channels: { instagram: 2, whatsapp: 2, loja: 8 },
    novos: 3,
    recorrentes: 9,
    in: 300_000,
    out: 400_000,
    avgTicket: 20_833,
    activeCustomers: 12,
  }),
  month("2026-03", { partial: true, sales: 100_000, orderCount: 5, in: 100_000, activeCustomers: 5, avgTicket: 20_000 }),
];

/** The hover targets of a chart, in month order. */
function columns(container: HTMLElement) {
  return Array.from(container.querySelectorAll<SVGRectElement>("[data-hover-col]"));
}

function seriesRects(container: HTMLElement, series: string) {
  return container.querySelectorAll(`[data-series="${series}"]`);
}

describe("chart tooltips", () => {
  it("MonthlySalesChart shows exact figures for the hovered month and clears on leave", async () => {
    const user = userEvent.setup();
    const { container } = render(<MonthlySalesChart months={months} />);
    expect(screen.queryByRole("tooltip")).toBeNull();

    await user.hover(columns(container)[1]);
    const tip = screen.getByRole("tooltip");
    expect(within(tip).getByText("Fevereiro de 2026")).toBeInTheDocument();
    expect(tip).toHaveTextContent(/R\$\s*2\.500,00/);
    expect(tip).toHaveTextContent("+66,7%");
    expect(tip).toHaveTextContent("12");

    await user.unhover(columns(container)[1]);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("flags the open month as parcial", async () => {
    const user = userEvent.setup();
    const { container } = render(<MonthlySalesChart months={months} />);
    await user.hover(columns(container)[2]);
    expect(within(screen.getByRole("tooltip")).getByText("parcial")).toBeInTheDocument();
  });

  it("opens from keyboard focus, moves with the arrow keys and closes on Escape", async () => {
    const user = userEvent.setup();
    const { container } = render(<MonthlySalesChart months={months} />);
    await user.tab();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Janeiro de 2026");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Fevereiro de 2026");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
    // One tab stop per chart, not one per month.
    expect(columns(container).filter((c) => c.tabIndex === 0)).toHaveLength(1);
  });

  it("names every column with the same figures for assistive tech", () => {
    const { container } = render(<MonthlySalesChart months={months} />);
    expect(columns(container)[0]).toHaveAccessibleName(/Janeiro de 2026.*Faturamento.*1\.500,00/);
  });
});

describe("weekly unit", () => {
  it("swaps the MoM row and tooltip wording for WoW, and thins labels when dense", async () => {
    const user = userEvent.setup();
    const weeks = Array.from({ length: 52 }, (_, i) =>
      month(`2026-W${i}`, { label: `${i}/01`, title: "Semana de 5 out a 11 out", sales: 100_000, mom: 10, partial: i === 51 }),
    );
    const { container } = render(<MonthlySalesChart months={weeks} unit="week" />);
    expect(screen.getByText(/WoW/)).toBeInTheDocument();
    expect(screen.getByText("51/01")).toBeInTheDocument(); // open week always labelled
    expect(screen.queryByText("50/01")).toBeNull(); // thinned
    await user.hover(columns(container)[0]);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Semana de 5 out a 11 out");
    expect(tip).toHaveTextContent("vs. semana anterior");
  });
});

describe("daily unit, 12 months", () => {
  it("labels only the 1st of each month and drops the DoD row when bars are hairline", () => {
    const days = Array.from({ length: 365 }, (_, i) => {
      const d = new Date(Date.UTC(2025, 10, 1 + i));
      return month(d.toISOString().slice(0, 10), {
        label: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`,
        sales: 10_000,
        mom: 5,
        partial: i === 364,
      });
    });
    render(<MonthlySalesChart months={days} unit="day" />);
    expect(screen.queryByText(/DoD/)).toBeNull();
    const labels = screen.getAllByText(/^\d+\/\d+$/).map((e) => e.textContent ?? "");
    expect(labels.length).toBeGreaterThanOrEqual(3);
    expect(labels.length).toBeLessThanOrEqual(12);
    expect(labels.every((l) => l.startsWith("1/"))).toBe(true);
  });
});

describe("legend toggles", () => {
  it("ChannelStackChart: hiding a channel removes it, renormalises the rest and drops it from the tooltip", async () => {
    const user = userEvent.setup();
    const { container } = render(<ChannelStackChart months={months} />);
    expect(seriesRects(container, "instagram")).toHaveLength(2);

    await user.hover(columns(container)[0]);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Instagram.*6 pedidos · 60%/);
    await user.unhover(columns(container)[0]);

    const btn = screen.getByRole("button", { name: "Instagram" });
    expect(btn).toHaveAttribute("aria-pressed", "true");
    await user.click(btn);
    expect(btn).toHaveAttribute("aria-pressed", "false");
    expect(seriesRects(container, "instagram")).toHaveLength(0);
    expect(seriesRects(container, "whatsapp")).toHaveLength(2);

    await user.hover(columns(container)[0]);
    const tip = screen.getByRole("tooltip");
    expect(tip).not.toHaveTextContent("Instagram");
    // 3 whatsapp + 1 loja left: 75% / 25%
    expect(tip).toHaveTextContent(/WhatsApp.*3 pedidos · 75%/);
    expect(tip).toHaveTextContent(/Total.*4 pedidos/);

    await user.click(btn);
    expect(seriesRects(container, "instagram")).toHaveLength(2);
  });

  it("never lets the last visible series be hidden", async () => {
    const user = userEvent.setup();
    const { container } = render(<CustomerSplitChart months={months} />);
    await user.click(screen.getByRole("button", { name: "Novos" }));
    expect(seriesRects(container, "novos")).toHaveLength(0);

    const last = screen.getByRole("button", { name: "Recorrentes" });
    expect(last).toHaveAttribute("aria-disabled", "true");
    await user.click(last);
    expect(last).toHaveAttribute("aria-pressed", "true");
    // Jan + Fev have recorrentes; the open month has none.
    expect(seriesRects(container, "recorrentes")).toHaveLength(2);
  });

  it("CustomerSplitChart: tooltip lists visible series and a total", async () => {
    const user = userEvent.setup();
    const { container } = render(<CustomerSplitChart months={months} />);
    await user.hover(columns(container)[1]);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent(/Recorrentes.*9/);
    expect(tip).toHaveTextContent(/Novos.*3/);
    expect(tip).toHaveTextContent(/Total.*12/);
  });

  it("CustomerSplitChart: MoM of the visible total in the row and tooltip, 'parcial' on the open month", async () => {
    const user = userEvent.setup();
    const { container } = render(<CustomerSplitChart months={months} />);
    expect(screen.getByText("+20%")).toBeInTheDocument(); // 10 → 12
    expect(screen.getByText("parcial")).toBeInTheDocument();
    await user.hover(columns(container)[1]);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/vs\. mês anterior.*\+20%/);
    await user.unhover(columns(container)[1]);
    await user.click(screen.getByRole("button", { name: "Novos" })); // 6 → 9 recorrentes only
    expect(screen.getByText("+50%")).toBeInTheDocument();
  });

  it("EntradaSaidaChart: shows saldo with both series, hides it (and the bars) with one", async () => {
    const user = userEvent.setup();
    const { container } = render(<EntradaSaidaChart months={months} />);
    await user.hover(columns(container)[1]);
    let tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent(/Entradas.*3\.000,00/);
    expect(tip).toHaveTextContent(/Saídas.*4\.000,00/);
    expect(tip).toHaveTextContent(/Saldo.*1\.000,00/);
    await user.unhover(columns(container)[1]);

    await user.click(screen.getByRole("button", { name: "Saídas" }));
    expect(seriesRects(container, "out")).toHaveLength(0);
    expect(seriesRects(container, "in")).toHaveLength(3);
    await user.hover(columns(container)[1]);
    tip = screen.getByRole("tooltip");
    expect(tip).not.toHaveTextContent("Saídas");
    expect(tip).not.toHaveTextContent("Saldo");
  });

  it("TicketChart: each series toggles independently, along with its axis title", async () => {
    const user = userEvent.setup();
    const { container } = render(<TicketChart months={months} />);
    expect(screen.getByText("Ticket médio (R$)")).toBeInTheDocument();
    expect(screen.getByText("Acessos (nº)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ticket médio" }));
    expect(seriesRects(container, "ticket")).toHaveLength(0);
    expect(screen.queryByText("Ticket médio (R$)")).toBeNull();
    expect(seriesRects(container, "clientes")).toHaveLength(3);

    await user.hover(columns(container)[0]);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent(/Acessos.*10/);
    expect(tip).not.toHaveTextContent("Ticket médio");
    await user.unhover(columns(container)[0]);

    await user.click(screen.getByRole("button", { name: "Ticket médio" }));
    await user.click(screen.getByRole("button", { name: "Acessos" }));
    expect(screen.queryByText("Acessos (nº)")).toBeNull();
    expect(seriesRects(container, "ticket").length).toBeGreaterThan(0);
    await user.hover(columns(container)[1]);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Ticket médio.*208,33/);
  });
});

describe("EvolutionTable", () => {
  const rows = () => screen.getAllByRole("row").slice(1);
  const cells = (row: HTMLElement) => within(row).getAllByRole("cell").map((c) => c.textContent);

  it("lists one row per period, newest first, with every plotted series", () => {
    render(<EvolutionTable points={months} />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Período", "Faturamento", "Pedidos", "vs. mês anterior",
      "Instagram", "WhatsApp", "Loja física", "Novos", "Recorrentes",
    ]);
    expect(rows().map((r) => r.dataset.key)).toEqual(["2026-03", "2026-02", "2026-01"]);
    expect(cells(rows()[1])).toEqual([
      "Fevereiro de 2026", "R$\u00a02.500,00", "12", "+66,7%", "2", "2", "8", "3", "9",
    ]);
    expect(cells(rows()[2])[3]).toBe("−12,5%");
  });

  it("marks the open period as parcial and shows no variation for it", () => {
    render(<EvolutionTable points={months} />);
    const [first] = cells(rows()[0]);
    expect(first).toBe("Março de 2026parcial");
    expect(cells(rows()[0])[3]).toBe("—");
  });

  it("uses the period title and unit copy for weeks and days", () => {
    render(
      <EvolutionTable
        unit="day"
        points={[month("2026-11-30", { title: "seg, 30 nov", sales: 35_300, orderCount: 16, mom: 102.9 })]}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "vs. dia anterior" })).toBeTruthy();
    expect(cells(rows()[0]).slice(0, 4)).toEqual(["seg, 30 nov", "R$\u00a0353,00", "16", "+102,9%"]);
  });
});
