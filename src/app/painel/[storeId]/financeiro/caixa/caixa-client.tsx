"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { PAY_METHODS, type PayMethod } from "@/lib/types";
import {
  closingDiff,
  expectedByMethod,
  zeroByMethod,
  type ByMethod,
  type CashClosing,
  type CashDay,
} from "@/lib/cash-closing";
import { formatBRL, parseBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { closeCashDayAction } from "@/actions/cash-closings";
import { usePageHeader } from "@/components/shell/app-shell-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PAY_METHOD_LABELS } from "../finance-shared";

const FIELD_LABEL = "text-[11px] font-bold tracking-[.4px] text-ink-faint uppercase";
const ORDER: PayMethod[] = ["dinheiro", "pix", "cartao"];

/** "− R$ 12,00" — signed money as the design writes it. */
const money = (c: number) => (c < 0 ? `− ${formatBRL(-c)}` : formatBRL(c));

/** "1.234,56" for an editable centavos field. */
const toField = (c: number) => formatBRL(c).replace("R$", "").trim();
const fromField = (v: string): number | null => {
  try {
    return parseBRL(v);
  } catch {
    return null;
  }
};

/** "Terça, 04/08" for a "YYYY-MM-DD" store day. */
function dayLabel(day: string, today: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const weekday = d.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
  const label = `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${day.slice(8, 10)}/${day.slice(5, 7)}`;
  return day === today ? `${label} (hoje)` : label;
}

function Diff({ value }: { value: number }) {
  if (value === 0) {
    return <span className="rounded-full bg-wash px-2 py-0.5 text-[12px] font-bold text-primary">Bateu</span>;
  }
  return (
    <span
      className={cn(
        "tabular rounded-full px-2 py-0.5 text-[12px] font-bold",
        value < 0 ? "bg-danger-wash text-destructive" : "bg-wash text-success",
      )}
    >
      {value < 0 ? "− " : "+ "}
      {formatBRL(Math.abs(value))}
    </span>
  );
}

/** Fechamento de caixa (design financeiro-9a open day / 9b closed day). */
export function CaixaClient({
  storeId,
  today,
  cashDay,
  history,
}: {
  storeId: string;
  today: string;
  cashDay: CashDay;
  history: CashClosing[];
}) {
  const router = useRouter();
  usePageHeader({ title: "Fechamento de caixa", subtitle: "Confira o que entrou em cada forma de pagamento" });
  const closing = cashDay.closing;

  return (
    <div className="grid grid-cols-1 gap-5 min-[1280px]:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-[14px] border border-border bg-card px-4 py-3">
          <Label htmlFor="caixa-dia" className={FIELD_LABEL}>Dia</Label>
          <Input
            id="caixa-dia"
            type="date"
            max={today}
            value={cashDay.day}
            onChange={(e) => e.target.value && router.push(`/painel/${storeId}/financeiro/caixa?dia=${e.target.value}`)}
            className="h-10 w-auto rounded-[10px]"
          />
          <span className="text-[13px] font-semibold text-ink-soft">{dayLabel(cashDay.day, today)}</span>
        </div>
        {closing ? (
          <ClosedDay closing={closing} />
        ) : (
          <OpenDay key={cashDay.day} storeId={storeId} cashDay={cashDay} onClosed={() => router.refresh()} />
        )}
      </div>

      <aside className="rounded-2xl border border-border bg-card px-5 py-4">
        <span className="block text-[14px] font-bold text-ink">Fechamentos anteriores</span>
        <span className="block text-[12px] text-ink-faint">Diferença total de cada dia</span>
        {history.length === 0 ? (
          <p className="py-6 text-center text-[12.5px] text-ink-faint">Nenhum dia fechado ainda.</p>
        ) : (
          <ul className="mt-2">
            {history.map((c) => (
              <li key={c.day} className="border-t border-[#F0F4ED] first:border-t-0">
                <button
                  type="button"
                  onClick={() => router.push(`/painel/${storeId}/financeiro/caixa?dia=${c.day}`)}
                  className="flex w-full items-center gap-3 py-2.5 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">{dayLabel(c.day, today)}</span>
                    <span className="block text-[11.5px] text-ink-faint">Fechado por {c.closedBy}</span>
                  </span>
                  <Diff value={closingDiff(c.expected, c.counted).total} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

function Table({
  expected,
  counted,
  dayCount,
  editable,
  fields,
  onField,
}: {
  expected: ByMethod;
  counted: ByMethod;
  dayCount?: Record<PayMethod, number>;
  editable: boolean;
  fields?: Record<PayMethod, string>;
  onField?: (m: PayMethod, v: string) => void;
}) {
  const diff = closingDiff(expected, counted);
  const sum = (b: ByMethod) => PAY_METHODS.reduce((s, m) => s + b[m], 0);
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[520px] text-[13px]">
        <thead>
          <tr className="text-left">
            <th className={cn(FIELD_LABEL, "px-4 py-3")}>Forma de pagamento</th>
            <th className={cn(FIELD_LABEL, "px-4 py-3 text-right")}>Esperado</th>
            <th className={cn(FIELD_LABEL, "px-4 py-3 text-right")}>Contado</th>
            <th className={cn(FIELD_LABEL, "px-4 py-3 text-right")}>Diferença</th>
          </tr>
        </thead>
        <tbody>
          {ORDER.map((m) => (
            <tr key={m} className="border-t border-[#F0F4ED]">
              <td className="px-4 py-3">
                <span className="block font-semibold text-ink">{PAY_METHOD_LABELS[m]}</span>
                {dayCount && (
                  <span className="block text-[11.5px] text-ink-faint">
                    {dayCount[m]} {dayCount[m] === 1 ? "lançamento" : "lançamentos"}
                  </span>
                )}
              </td>
              <td className="tabular px-4 py-3 text-right font-semibold">{money(expected[m])}</td>
              <td className="px-4 py-3 text-right">
                {editable && fields && onField ? (
                  <Input
                    aria-label={`Contado em ${PAY_METHOD_LABELS[m]}`}
                    inputMode="decimal"
                    value={fields[m]}
                    onChange={(e) => onField(m, e.target.value)}
                    className="tabular ml-auto h-9 w-28 rounded-[9px] text-right font-bold"
                  />
                ) : (
                  <span className="tabular font-semibold">{money(counted[m])}</span>
                )}
              </td>
              <td className="px-4 py-3 text-right">
                <Diff value={diff.byMethod[m]} />
              </td>
            </tr>
          ))}
          <tr className="border-t border-border font-bold">
            <td className="px-4 py-3">Total do dia</td>
            <td className="tabular px-4 py-3 text-right">{money(sum(expected))}</td>
            <td className="tabular px-4 py-3 text-right">{money(sum(counted))}</td>
            <td className="px-4 py-3 text-right">
              <Diff value={diff.total} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function countByMethod(cashDay: CashDay): Record<PayMethod, number> {
  const c = zeroByMethod();
  for (const tx of cashDay.txs) if (!tx.pending && tx.payMethod) c[tx.payMethod] += 1;
  return c;
}

function OpenDay({ storeId, cashDay, onClosed }: { storeId: string; cashDay: CashDay; onClosed: () => void }) {
  const [opening, setOpening] = useState(toField(cashDay.suggestedOpening));
  const openingC = fromField(opening) ?? 0;
  const expected = expectedByMethod(cashDay.txs, openingC);
  // Contado starts at Esperado: the person only fixes what didn't match.
  const [fields, setFields] = useState<Record<PayMethod, string>>(() => ({
    dinheiro: toField(expected.dinheiro),
    pix: toField(expected.pix),
    cartao: toField(expected.cartao),
  }));
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const counted = { dinheiro: 0, pix: 0, cartao: 0 } as ByMethod;
  let invalid = fromField(opening) == null;
  for (const m of PAY_METHODS) {
    const v = fromField(fields[m]);
    if (v == null) invalid = true;
    counted[m] = v ?? 0;
  }

  function submit() {
    startTransition(async () => {
      const result = await closeCashDayAction(storeId, {
        day: cashDay.day,
        opening: openingC,
        counted,
        note: note.trim() || undefined,
      });
      if (result.ok) {
        toast.success("Caixa fechado.");
        onClosed();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-border bg-card px-4 py-3">
        <span className="min-w-0 flex-1">
          <Label htmlFor="caixa-inicial" className={FIELD_LABEL}>Saldo inicial (dinheiro)</Label>
          <span className="block text-[11.5px] text-ink-faint">
            Veio do último fechamento. Mude se a gaveta começou com outro valor.
          </span>
        </span>
        <span className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-bold">R$</span>
          <Input
            id="caixa-inicial"
            inputMode="decimal"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
            className="tabular h-10 w-32 rounded-[10px] pl-9 text-right font-bold"
          />
        </span>
      </div>
      <Table
        expected={expected}
        counted={counted}
        dayCount={countByMethod(cashDay)}
        editable
        fields={fields}
        onField={(m, v) => setFields((f) => ({ ...f, [m]: v }))}
      />
      <div className="space-y-1.5">
        <Label htmlFor="caixa-obs" className={FIELD_LABEL}>Observação</Label>
        <Textarea
          id="caixa-obs"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Opcional"
          className="min-h-16 rounded-[11px]"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-[12px] text-ink-faint">
          Ao fechar, os valores contados ficam salvos e {money(counted.dinheiro)} em dinheiro vira o saldo inicial
          do próximo dia.
        </p>
        <Button onClick={submit} disabled={pending || invalid} className="h-[42px] rounded-[11px] px-5 font-semibold">
          {pending && <Loader2 className="size-4 animate-spin" />}
          Fechar caixa
        </Button>
      </div>
    </>
  );
}

function ClosedDay({ closing }: { closing: CashClosing }) {
  const closedAt = closing.closedAt
    ? new Date(closing.closedAt).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Sao_Paulo",
      })
    : "";
  return (
    <>
      <div className="flex items-center gap-3 rounded-[14px] border border-border bg-[#F7FAF5] px-4 py-3">
        <Lock className="size-4 text-ink-soft" />
        <span className="text-[13px]">
          <span className="font-bold text-ink">Caixa fechado</span>
          <span className="text-ink-faint">
            {" "}
            por {closing.closedBy}
            {closedAt && ` às ${closedAt}`} · saldo inicial {formatBRL(closing.opening)}
          </span>
        </span>
      </div>
      <Table
        expected={closing.expected}
        counted={closing.counted}
        editable={false}
      />
      {closing.note && (
        <p className="rounded-[11px] border border-border bg-card px-4 py-3 text-[13px] text-ink-soft">
          {closing.note}
        </p>
      )}
    </>
  );
}
