"use client";

import type { MonthPoint, PeriodUnit } from "@/lib/dashboard-core";
import { formatBRL } from "@/lib/format";
import {
  AXIS_TEXT,
  ChartFrame,
  countAxisMax,
  CURRENT_BG,
  GRID,
  Hatch,
  HoverColumns,
  LABEL_TEXT,
  Legend,
  MONTH_TEXT,
  NEGATIVE,
  POSITIVE,
  STRONG_TEXT,
  dimOpacity,
  kLabel,
  axisLabels,
  milLabel,
  monthTitle,
  niceMax,
  pctLabel,
  useSeriesVisibility,
  type TooltipModel,
  type TooltipRow,
} from "./chart-kit";

type SalesPoint = Pick<MonthPoint, "key" | "label" | "title" | "sales" | "mom" | "partial" | "orderCount">;

/** Months (12-month view), or the finer weekly / daily views. */
export type Unit = "month" | PeriodUnit;

/** Tooltip title: the weekly range, or the month name. */
export function pointTitle(p: { key: string; title?: string }): string {
  return p.title ?? monthTitle(p.key);
}

export const UNIT = {
  month: { delta: "MoM", prev: "vs. mês anterior", per: "por mês", adj: "mensais" },
  week: { delta: "WoW", prev: "vs. semana anterior", per: "por semana", adj: "semanais" },
  day: { delta: "DoD", prev: "vs. dia anterior", per: "por dia", adj: "diários" },
} as const;

/** Month `<g>` style while another month is hovered. */
function dimStyle(hover: number | null, i: number) {
  return { opacity: dimOpacity(hover, i), transition: "opacity .12s" };
}

/** "1" → "1 pedido", "3" → "3 pedidos". */
function pedidos(n: number): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? "pedido" : "pedidos"}`;
}

/** Share of `total` as "33,3%" (one decimal, no sign). */
function share(part: number, total: number): string {
  if (total <= 0) return "0%";
  return `${((part / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

/**
 * 12-month faturamento bars (R$ mil) with a MoM row under the months. The
 * current month is darker, sits on a tinted column and is hatched ("parcial").
 */
export function MonthlySalesChart({
  months,
  unit = "month",
}: {
  months: SalesPoint[];
  unit?: Unit;
}) {
  const u = UNIT[unit];
  const tooltip = (i: number): TooltipModel => {
    const m = months[i];
    return {
      title: pointTitle(m),
      badge: m.partial ? "parcial" : undefined,
      rows: [
        { label: "Faturamento", value: formatBRL(m.sales), color: m.partial ? "#186B41" : "#92C17D" },
        { label: "Pedidos", value: m.orderCount.toLocaleString("pt-BR") },
        ...(m.mom !== null && !m.partial
          ? [
              {
                label: u.prev,
                value: pctLabel(m.mom),
                tone: m.mom < 0 ? ("negative" as const) : ("positive" as const),
              },
            ]
          : []),
      ],
    };
  };
  return (
    <ChartFrame height={252} fallback={1016} label={`Vendas ${u.adj}`} tooltip={tooltip}>
      {(W, hover) => {
        const left = 40;
        const top = 20;
        const base = 200;
        const n = Math.max(1, months.length);
        const slot = (W - left) / n;
        const bw = Math.min(46, slot * 0.56);
        const compact = slot < 34;
        const { show, dense } = axisLabels(months, slot, 34, unit);
        const maxReais = Math.max(0, ...months.map((m) => m.sales / 100));
        const axisMax = niceMax(maxReais, 4);
        const y = (reais: number) => base - (reais / axisMax) * (base - top);
        const ticks = [0, 1, 2, 3, 4].map((i) => (axisMax / 4) * i);
        return (
          <>
            <Hatch id="hatch-sales" />
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke={GRID} />
                <text
                  x={left - 8}
                  y={y(t) + 4}
                  textAnchor="end"
                  fontSize={11}
                  fontWeight={500}
                  fill={AXIS_TEXT}
                >
                  {kLabel(t)}
                </text>
              </g>
            ))}
            {!dense && (
              <text x={0} y={244} fontSize={compact ? 9 : 10.5} fontWeight={700} fill={AXIS_TEXT}>
                {u.delta}
              </text>
            )}
            {months.map((m, i) => {
              const cx = left + slot * i + slot / 2;
              const lx = Math.min(cx, W - 16); // keep the open week's labels inside the frame
              const barTop = y(m.sales / 100);
              const h = Math.max(0, base - barTop);
              const col = { x: cx - slot * 0.45, w: slot * 0.9 };
              return (
                <g key={m.key} style={dimStyle(hover, i)}>
                  {m.partial && (
                    <rect x={col.x} y={8} width={col.w} height={240} rx={10} fill={CURRENT_BG} />
                  )}
                  {h > 0 && (
                    <rect
                      x={cx - bw / 2}
                      y={barTop}
                      width={bw}
                      height={h}
                      rx={Math.min(6, bw / 4)}
                      fill={m.partial ? "#186B41" : "#92C17D"}
                    />
                  )}
                  {m.partial && (
                    <rect
                      x={col.x}
                      y={8}
                      width={col.w}
                      height={base - 8}
                      rx={6}
                      fill="url(#hatch-sales)"
                      stroke="#186B41"
                      strokeOpacity={0.35}
                      strokeDasharray="3 3"
                    />
                  )}
                  {m.sales > 0 && (!compact || m.partial) && (
                    <text
                      x={lx}
                      y={barTop - 7}
                      textAnchor="middle"
                      fontSize={compact ? 10 : 11.5}
                      fontWeight={m.partial ? 700 : 600}
                      fill={m.partial ? STRONG_TEXT : LABEL_TEXT}
                    >
                      {milLabel(m.sales)}
                    </text>
                  )}
                  {show[i] && (
                  <text
                    x={lx}
                    y={220}
                    textAnchor="middle"
                    fontSize={compact ? 10.5 : 12}
                    fontWeight={m.partial ? 700 : 500}
                    fill={m.partial ? STRONG_TEXT : MONTH_TEXT}
                  >
                    {m.label}
                  </text>
                  )}
                  {!show[i] || dense ? null : m.partial ? (
                    <text
                      x={lx}
                      y={244}
                      textAnchor="middle"
                      fontSize={compact ? 9.5 : 11}
                      fontWeight={700}
                      fill={POSITIVE}
                    >
                      {compact ? "parc." : "parcial"}
                    </text>
                  ) : (
                    m.mom !== null && (
                      <text
                        x={lx}
                        y={244}
                        textAnchor="middle"
                        fontSize={compact ? 9 : 11}
                        fontWeight={700}
                        fill={m.mom < 0 ? NEGATIVE : POSITIVE}
                      >
                        {/* Dense charts: whole percent, always with the "%". */}
                        {compact ? pctLabel(Math.round(m.mom)) : pctLabel(m.mom)}
                      </text>
                    )
                  )}
                </g>
              );
            })}
            <HoverColumns n={months.length} x0={left} slot={slot} top={0} bottom={252} />
          </>
        );
      }}
    </ChartFrame>
  );
}

export const CHANNEL_SERIES = [
  { key: "instagram", label: "Instagram", color: "#C2407E" },
  { key: "whatsapp", label: "WhatsApp", color: "#1E9E54" },
  { key: "loja", label: "Loja física", color: "#9DB394" },
] as const;

/** Shared frame for the two small 12-month stacked charts. */
function smallFrame(W: number, n: number) {
  const left = 32;
  const slot = (W - left - 2) / Math.max(1, n);
  return {
    left,
    slot,
    bw: Math.min(24, slot * 0.64),
    top: 40,
    base: 190,
    cx: (i: number) => left + slot * i + slot / 2,
  };
}

function CurrentColumn({
  cx,
  slot,
  hatchId,
  base,
}: {
  cx: number;
  slot: number;
  hatchId: string;
  base: number;
}) {
  const w = Math.min(slot * 0.95, 36);
  return (
    <rect
      x={cx - w / 2}
      y={30}
      width={w}
      height={base - 30}
      rx={6}
      fill={`url(#${hatchId})`}
      stroke="#186B41"
      strokeOpacity={0.35}
      strokeDasharray="3 3"
    />
  );
}

function CurrentBg({ cx, slot }: { cx: number; slot: number }) {
  const w = Math.min(slot * 0.95, 36);
  return <rect x={cx - w / 2} y={30} width={w} height={188} rx={6} fill={CURRENT_BG} />;
}

function MonthLabel({ x, m, compact, show = true, maxX = Infinity }: { x: number; m: { label: string; partial: boolean }; compact: boolean; show?: boolean; maxX?: number }) {
  if (!show) return null;
  return (
    <text
      x={Math.min(x, maxX)}
      y={209}
      textAnchor="middle"
      fontSize={compact ? 9.5 : 11}
      fontWeight={m.partial ? 700 : 500}
      fill={m.partial ? STRONG_TEXT : MONTH_TEXT}
    >
      {m.label}
    </text>
  );
}

type ChannelPoint = Pick<MonthPoint, "key" | "label" | "title" | "partial" | "channels">;

const CHANNEL_KEYS = CHANNEL_SERIES.map((c) => c.key);

/** 100% stacked bars of orders per channel (Loja bottom → Instagram top). */
export function ChannelStackChart({
  months,
  unit = "month",
}: {
  months: ChannelPoint[];
  unit?: Unit;
}) {
  const { hidden, isVisible, toggle } = useSeriesVisibility(CHANNEL_KEYS);
  // Stack order, bottom → top; hidden channels drop out and the rest renormalise.
  const order = (["loja", "whatsapp", "instagram"] as const).filter(isVisible);
  const color = Object.fromEntries(CHANNEL_SERIES.map((c) => [c.key, c.color]));
  const visibleTotal = (m: ChannelPoint) => order.reduce((sum, k) => sum + m.channels[k], 0);

  const tooltip = (i: number): TooltipModel => {
    const m = months[i];
    const total = visibleTotal(m);
    const rows = CHANNEL_SERIES.filter((c) => isVisible(c.key)).map((c) => ({
      label: c.label,
      value: `${pedidos(m.channels[c.key])} · ${share(m.channels[c.key], total)}`,
      color: c.color,
    }));
    return {
      title: pointTitle(m),
      badge: m.partial ? "parcial" : undefined,
      rows,
      footer: rows.length > 1 ? { label: "Total", value: pedidos(total) } : undefined,
    };
  };

  return (
    <>
      <div className="mb-2">
        <Legend
          items={CHANNEL_SERIES.map((c) => ({
            key: c.key,
            label: c.label,
            color: c.color,
            hidden: hidden.has(c.key),
          }))}
          onToggle={(k) => toggle(k as (typeof CHANNEL_KEYS)[number])}
        />
      </div>
      <ChartFrame height={218} label={`Canais de venda ${UNIT[unit].per}`} tooltip={tooltip}>
        {(W, hover) => {
          const f = smallFrame(W, months.length);
          const compact = f.slot < 30;
          const { show } = axisLabels(months, f.slot, unit === "week" ? 44 : 30, unit);
          const h = f.base - f.top;
          return (
            <>
              <Hatch id="hatch-channels" />
              {[0, 50, 100].map((t) => {
                const yy = f.base - (t / 100) * h;
                return (
                  <g key={t}>
                    <line x1={f.left} x2={W} y1={yy} y2={yy} stroke={GRID} />
                    <text x={f.left - 6} y={yy + 4} textAnchor="end" fontSize={10.5} fontWeight={500} fill={AXIS_TEXT}>
                      {t}%
                    </text>
                  </g>
                );
              })}
              {months.map((m, i) => {
                const cx = f.cx(i);
                const total = visibleTotal(m);
                let cursor = f.base - 1;
                return (
                  <g key={m.key} style={dimStyle(hover, i)}>
                    {m.partial && <CurrentBg cx={cx} slot={f.slot} />}
                    {total > 0 &&
                      order.map((k) => {
                        const v = m.channels[k];
                        if (v <= 0) return null;
                        const segH = (v / total) * (h - 1);
                        cursor -= segH;
                        return (
                          <rect
                            key={k}
                            data-series={k}
                            x={cx - f.bw / 2}
                            y={cursor}
                            width={f.bw}
                            height={Math.max(0, segH - 1)}
                            rx={2}
                            fill={color[k]}
                          />
                        );
                      })}
                    <MonthLabel x={cx} m={m} compact={compact} show={show[i]} maxX={W - 14} />
                    {m.partial && (
                      <CurrentColumn cx={cx} slot={f.slot} hatchId="hatch-channels" base={f.base} />
                    )}
                  </g>
                );
              })}
              <HoverColumns n={months.length} x0={f.left} slot={f.slot} top={0} bottom={f.base + 28} />
            </>
          );
        }}
      </ChartFrame>
    </>
  );
}

type CustomerPoint = Pick<MonthPoint, "key" | "label" | "title" | "partial" | "novos" | "recorrentes">;

const CUSTOMER_SERIES = [
  { key: "recorrentes", label: "Recorrentes", color: "#186B41" },
  { key: "novos", label: "Novos", color: "#2F6FB5" },
] as const;

const CUSTOMER_KEYS = CUSTOMER_SERIES.map((c) => c.key);

/** Stacked recorrentes (bottom) + novos (top) per month, total on top. */
export function CustomerSplitChart({
  months,
  unit = "month",
}: {
  months: CustomerPoint[];
  unit?: Unit;
}) {
  const { hidden, isVisible, toggle } = useSeriesVisibility(CUSTOMER_KEYS);
  const showRec = isVisible("recorrentes");
  const showNov = isVisible("novos");
  const parts = (m: CustomerPoint) => ({
    rec: showRec ? m.recorrentes : 0,
    nov: showNov ? m.novos : 0,
  });

  const total = (m: CustomerPoint) => parts(m).rec + parts(m).nov;
  /** % change of the (visible) total vs the previous period; null without a base. */
  const delta = (i: number): number | null => {
    const prev = i > 0 ? total(months[i - 1]) : 0;
    return prev > 0 ? Math.round(((total(months[i]) - prev) / prev) * 1000) / 10 : null;
  };
  const u = UNIT[unit];

  const tooltip = (i: number): TooltipModel => {
    const m = months[i];
    const { rec, nov } = parts(m);
    const rows: TooltipRow[] = CUSTOMER_SERIES.filter((c) => isVisible(c.key)).map((c) => ({
      label: c.label,
      value: (c.key === "recorrentes" ? rec : nov).toLocaleString("pt-BR"),
      color: c.color,
    }));
    const d = delta(i);
    if (d !== null && !m.partial) {
      rows.push({ label: u.prev, value: pctLabel(d), tone: d < 0 ? ("negative" as const) : ("positive" as const) });
    }
    return {
      title: pointTitle(m),
      badge: m.partial ? "parcial" : undefined,
      rows,
      footer: rows.length > 1 ? { label: "Total", value: (rec + nov).toLocaleString("pt-BR") } : undefined,
    };
  };

  return (
    <>
      <div className="mb-2">
        <Legend
          items={CUSTOMER_SERIES.map((c) => ({
            key: c.key,
            label: c.label,
            color: c.color,
            hidden: hidden.has(c.key),
          }))}
          onToggle={(k) => toggle(k as (typeof CUSTOMER_KEYS)[number])}
        />
      </div>
      <ChartFrame height={240} label={`Acessos ${UNIT[unit].per}`} tooltip={tooltip}>
        {(W, hover) => {
          const f = smallFrame(W, months.length);
          const compact = f.slot < 30;
          const { show, dense } = axisLabels(months, f.slot, unit === "week" ? 44 : 30, unit);
          const maxTotal = Math.max(0, ...months.map((m) => parts(m).rec + parts(m).nov));
          const axisMax = countAxisMax(maxTotal, 3);
          const h = f.base - f.top;
          const y = (v: number) => f.base - 1 - (v / axisMax) * (h - 1);
          return (
            <>
              <Hatch id="hatch-customers" />
              {!dense && (
                <text x={0} y={232} fontSize={compact ? 9 : 10.5} fontWeight={700} fill={AXIS_TEXT}>
                  {u.delta}
                </text>
              )}
              {[0, 1, 2, 3].map((i) => {
                const t = (axisMax / 3) * i;
                const yy = f.base - (i / 3) * h;
                return (
                  <g key={i}>
                    <line x1={f.left} x2={W} y1={yy} y2={yy} stroke={GRID} />
                    <text x={f.left - 6} y={yy + 4} textAnchor="end" fontSize={10.5} fontWeight={500} fill={AXIS_TEXT}>
                      {Math.round(t)}
                    </text>
                  </g>
                );
              })}
              {months.map((m, i) => {
                const cx = f.cx(i);
                const { rec, nov } = parts(m);
                const total = rec + nov;
                const recTop = y(rec);
                const totTop = y(total);
                return (
                  <g key={m.key} style={dimStyle(hover, i)}>
                    {m.partial && <CurrentBg cx={cx} slot={f.slot} />}
                    {rec > 0 && (
                      <rect
                        data-series="recorrentes"
                        x={cx - f.bw / 2}
                        y={recTop}
                        width={f.bw}
                        height={f.base - 1 - recTop}
                        rx={2}
                        fill="#186B41"
                        opacity={m.partial ? 1 : 0.8}
                      />
                    )}
                    {nov > 0 && (
                      <rect
                        data-series="novos"
                        x={cx - f.bw / 2}
                        y={totTop}
                        width={f.bw}
                        height={Math.max(0, recTop - totTop - 1)}
                        rx={2}
                        fill="#2F6FB5"
                      />
                    )}
                    <MonthLabel x={cx} m={m} compact={compact} show={show[i]} maxX={W - 14} />
                    {m.partial && (
                      <CurrentColumn cx={cx} slot={f.slot} hatchId="hatch-customers" base={f.base} />
                    )}
                    {show[i] && !dense &&
                      (m.partial ? (
                        <text
                          x={Math.min(cx, W - 18)}
                          y={232}
                          textAnchor="middle"
                          fontSize={compact ? 9.5 : 11}
                          fontWeight={700}
                          fill={POSITIVE}
                        >
                          {compact ? "parc." : "parcial"}
                        </text>
                      ) : (
                        delta(i) !== null && (
                          <text
                            x={Math.min(cx, W - 18)}
                            y={232}
                            textAnchor="middle"
                            fontSize={compact ? 9 : 11}
                            fontWeight={700}
                            fill={(delta(i) ?? 0) < 0 ? NEGATIVE : POSITIVE}
                          >
                            {compact ? pctLabel(Math.round(delta(i) ?? 0)) : pctLabel(delta(i) ?? 0)}
                          </text>
                        )
                      ))}
                    {total > 0 && (!compact || m.partial) && (
                      <text
                        x={cx}
                        y={totTop - 6}
                        textAnchor="middle"
                        fontSize={10.5}
                        fontWeight={m.partial ? 700 : 600}
                        fill={m.partial ? STRONG_TEXT : LABEL_TEXT}
                      >
                        {total}
                      </text>
                    )}
                  </g>
                );
              })}
              <HoverColumns n={months.length} x0={f.left} slot={f.slot} top={0} bottom={f.base + 28} />
            </>
          );
        }}
      </ChartFrame>
    </>
  );
}
