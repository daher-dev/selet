"use client";

import type { MonthPoint } from "@/lib/dashboard-core";
import { formatBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DataList, DataListCell, DataListHeader, DataListRow } from "@/components/ui/data-list";
import { pctLabel } from "./chart-kit";
import { CHANNEL_SERIES, pointTitle, UNIT, type Unit } from "./evolution-charts";

type TablePoint = Pick<
  MonthPoint,
  "key" | "label" | "title" | "sales" | "mom" | "partial" | "orderCount" | "channels" | "novos" | "recorrentes"
>;

const COLUMNS = "minmax(170px,1.4fr) minmax(104px,1fr) 72px 96px repeat(3, 84px) repeat(2, 92px)";

const n = (v: number) => v.toLocaleString("pt-BR");

/**
 * The Evolução series as a table, newest period first: the same points the
 * Vendas, Canais de venda and Acessos charts plot, one row per month / week /
 * day. Scrolls inside its card (sticky header); scrolls sideways on phones.
 */
export function EvolutionTable({ points, unit = "month" }: { points: TablePoint[]; unit?: Unit }) {
  const rows = [...points].reverse();
  return (
    <div
      role="region"
      aria-label={`Detalhe ${UNIT[unit].adj}`}
      tabIndex={0}
      className="max-h-[560px] overflow-auto rounded-xl focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <DataList columns={COLUMNS} role="table" className="min-w-[920px] overflow-visible">
        <DataListHeader className="sticky top-0 z-10 bg-[#F4F8F2] px-3.5 normal-case tracking-normal text-[11.5px]">
          <span role="columnheader" className="sticky left-0 -my-[13px] -ml-3.5 bg-inherit py-[13px] pl-3.5">Período</span>
          <DataListCell role="columnheader" align="end">Faturamento</DataListCell>
          <DataListCell role="columnheader" align="end">Pedidos</DataListCell>
          <DataListCell role="columnheader" align="end">{UNIT[unit].prev}</DataListCell>
          {CHANNEL_SERIES.map((c) => (
            <DataListCell key={c.key} role="columnheader" align="end">{c.label}</DataListCell>
          ))}
          <DataListCell role="columnheader" align="end">Novos</DataListCell>
          <DataListCell role="columnheader" align="end">Recorrentes</DataListCell>
        </DataListHeader>
        {rows.map((p) => (
          <DataListRow key={p.key} data-key={p.key} className={cn("tabular bg-card px-3.5 py-2.5 text-[13px] hover:bg-[#F6FAF4]", p.partial && "bg-[#F1F8EC] hover:bg-[#F1F8EC]")}>
            <span role="cell" className="sticky left-0 -my-2.5 -ml-3.5 flex items-center gap-1.5 self-stretch bg-inherit py-2.5 pl-3.5 font-semibold whitespace-nowrap text-ink">
              {pointTitle(p)}
              {p.partial && (
                <span className="rounded-full bg-[#E2F0DA] px-1.5 py-0.5 text-[10.5px] font-bold text-primary">parcial</span>
              )}
            </span>
            <DataListCell role="cell" align="end" className="font-bold text-ink">{formatBRL(p.sales)}</DataListCell>
            <DataListCell role="cell" align="end">{n(p.orderCount)}</DataListCell>
            <DataListCell
              role="cell"
              align="end"
              className={cn("font-bold", p.mom === null || p.partial ? "text-ink-faint" : p.mom < 0 ? "text-destructive" : "text-primary")}
            >
              {p.mom === null || p.partial ? "—" : pctLabel(p.mom)}
            </DataListCell>
            {CHANNEL_SERIES.map((c) => (
              <DataListCell key={c.key} role="cell" align="end">{n(p.channels[c.key])}</DataListCell>
            ))}
            <DataListCell role="cell" align="end">{n(p.novos)}</DataListCell>
            <DataListCell role="cell" align="end">{n(p.recorrentes)}</DataListCell>
          </DataListRow>
        ))}
      </DataList>
    </div>
  );
}
