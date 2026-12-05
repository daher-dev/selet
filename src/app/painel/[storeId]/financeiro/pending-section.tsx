"use client";

import { useMemo, useState, useTransition } from "react";
import { CalendarClock, CircleCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PAY_METHODS, type FinanceTx, type PayMethod } from "@/lib/types";
import { formatBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { settleTxAction } from "@/actions/finance";
import { useCategoryLabels } from "@/components/finance-settings-context";
import { SectionHeading } from "@/components/tinted-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Segmented } from "./manual-tx-sheet";
import { PAY_METHOD_LABELS, competenciaLabel, dayMonth, monthKeyOf, todayDateInput } from "./finance-shared";

const settleVerb = (tx: FinanceTx) => (tx.direction === "in" ? "Marcar como recebido" : "Marcar como pago");

/**
 * A pagar e a receber (design financeiro-1a / 8b): every pending lançamento,
 * whatever its month, by vencimento — vencidos first.
 */
export function PendingSection({
  storeId,
  transactions,
  onOpen,
}: {
  storeId: string;
  transactions: FinanceTx[];
  /** Opens the lançamento in the edit sheet. */
  onOpen: (tx: FinanceTx) => void;
}) {
  const [settling, setSettling] = useState<FinanceTx | null>(null);
  const today = todayDateInput();
  const { overdue, upcoming, toReceive, toPay } = useMemo(() => {
    const pending = transactions
      .filter((t) => t.pending)
      .sort((a, b) => a.date.localeCompare(b.date));
    // The date input of the vencimento (manual rows are stored at 12:00Z).
    const due = (t: FinanceTx) => t.date.slice(0, 10);
    return {
      overdue: pending.filter((t) => due(t) < today),
      upcoming: pending.filter((t) => due(t) >= today),
      toReceive: pending.filter((t) => t.direction === "in").reduce((s, t) => s + t.amount, 0),
      toPay: pending.filter((t) => t.direction === "out").reduce((s, t) => s + t.amount, 0),
    };
  }, [transactions, today]);
  const empty = overdue.length === 0 && upcoming.length === 0;

  return (
    <section className="mb-7">
      <SectionHeading title="A pagar e a receber" chip="Por vencimento" />
      <div className="rounded-2xl border border-border bg-card px-5 py-4">
        {empty ? (
          <div className="flex items-center gap-3 py-2">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-wash text-primary">
              <CircleCheck className="size-[18px]" />
            </span>
            <span>
              <span className="block text-[13.5px] font-bold text-ink">Nada pendente</span>
              <span className="block text-[12px] text-ink-faint">
                Lançamentos salvos como Pendente aparecem aqui até serem pagos.
              </span>
            </span>
          </div>
        ) : (
          <>
            <div className="mb-2 flex gap-6 text-[12px] text-ink-faint">
              <span>
                A receber{" "}
                <span className="tabular font-bold text-success">{formatBRL(toReceive)}</span>
              </span>
              <span>
                A pagar <span className="tabular font-bold text-amber">{formatBRL(toPay)}</span>
              </span>
            </div>
            <PendingGroup
              title={`Vencidos · ${overdue.length}`}
              txs={overdue}
              overdue
              onOpen={onOpen}
              onSettle={setSettling}
            />
            <PendingGroup
              title={`Próximos · ${upcoming.length}`}
              txs={upcoming}
              onOpen={onOpen}
              onSettle={setSettling}
            />
          </>
        )}
      </div>
      <SettleDialog storeId={storeId} tx={settling} onClose={() => setSettling(null)} />
    </section>
  );
}

function PendingGroup({
  title,
  txs,
  overdue = false,
  onOpen,
  onSettle,
}: {
  title: string;
  txs: FinanceTx[];
  overdue?: boolean;
  onOpen: (tx: FinanceTx) => void;
  onSettle: (tx: FinanceTx) => void;
}) {
  const labels = useCategoryLabels();
  if (txs.length === 0) return null;
  return (
    <div className="mt-2">
      <span
        className={cn(
          "block text-[10.5px] font-bold tracking-[.4px] uppercase",
          overdue ? "text-destructive" : "text-ink-faint",
        )}
      >
        {title}
      </span>
      <ul>
        {txs.map((tx) => (
          <li key={tx.id} className="flex items-center gap-3 border-t border-[#F0F4ED] py-3 first:border-t-0">
            <CalendarClock
              aria-hidden
              className={cn("size-4 shrink-0", overdue ? "text-destructive" : "text-ink-faint")}
            />
            <button type="button" onClick={() => onOpen(tx)} className="min-w-0 flex-1 text-left">
              <span className="block truncate text-[13.5px] font-semibold text-ink">{tx.label}</span>
              <span className={cn("block truncate text-[11.5px]", overdue ? "text-destructive" : "text-[#A0AC9D]")}>
                {overdue ? "Venceu" : "Vence"} {dayMonth(tx.date)} · {labels[tx.category] ?? tx.category},
                competência {competenciaLabel(tx.competence ?? monthKeyOf(tx.date)).toLowerCase()}
              </span>
            </button>
            <span
              className={cn(
                "tabular shrink-0 text-[14px] font-bold",
                tx.direction === "in" ? "text-success" : "text-ink",
              )}
            >
              {tx.direction === "in" ? "+ " : "− "}
              {formatBRL(tx.amount)}
            </span>
            <Button
              variant="outline"
              onClick={() => onSettle(tx)}
              className="h-9 shrink-0 rounded-[10px] border-[#DDE7D8] px-3 text-[12.5px] font-semibold"
            >
              {settleVerb(tx)}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Marcar como pago (design financeiro-8a): payment date (today) + forma de pagamento. */
function SettleDialog({
  storeId,
  tx,
  onClose,
}: {
  storeId: string;
  tx: FinanceTx | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={tx != null} onOpenChange={(o) => !o && onClose()}>
      {tx && <SettleForm key={tx.id} storeId={storeId} tx={tx} onClose={onClose} />}
    </Dialog>
  );
}

function SettleForm({ storeId, tx, onClose }: { storeId: string; tx: FinanceTx; onClose: () => void }) {
  const [date, setDate] = useState(todayDateInput());
  const [payMethod, setPayMethod] = useState<PayMethod | undefined>(tx.payMethod);
  const [pending, startTransition] = useTransition();
  const competence = tx.competence ?? monthKeyOf(tx.date);

  function submit() {
    startTransition(async () => {
      const result = await settleTxAction(storeId, tx.id, {
        date: new Date(`${date}T12:00:00Z`).toISOString(),
        payMethod,
      });
      if (result.ok) {
        toast.success(tx.direction === "in" ? "Marcado como recebido." : "Marcado como pago.");
        onClose();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>{settleVerb(tx)}</DialogTitle>
        <DialogDescription>
          {tx.label} · {tx.direction === "in" ? "+ " : "− "}
          {formatBRL(tx.amount)}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="settle-date" className="text-[11px] font-bold tracking-[.4px] text-ink-faint uppercase">
            Data do pagamento
          </Label>
          <Input
            id="settle-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 rounded-[11px] border-[#DDE7D8]"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11px] font-bold tracking-[.4px] text-ink-faint uppercase">
            Forma de pagamento
          </Label>
          <Segmented
            label="Forma de pagamento"
            value={payMethod ?? ""}
            onChange={(v) => setPayMethod(v === payMethod ? undefined : (v as PayMethod))}
            options={PAY_METHODS.map((m) => ({ value: m, label: PAY_METHOD_LABELS[m] }))}
          />
        </div>
        {date && (
          <p className="text-[12px] text-ink-faint">
            Entra no caixa em {dayMonth(new Date(`${date}T12:00:00Z`).toISOString())}. A competência continua{" "}
            {competenciaLabel(competence).toLowerCase()}.
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={submit} disabled={pending || !date}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {settleVerb(tx)}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
