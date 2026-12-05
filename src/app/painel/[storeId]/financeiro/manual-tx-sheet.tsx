"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Loader2,
  Lock,
  Package,
  Percent,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PAY_METHODS, type FinanceTx, type PayMethod } from "@/lib/types";
import { PALETTE, financeCategoriesFor, type FinanceCategoryDef } from "@/lib/stock-settings";
import { FinanceCategoryDialog } from "@/components/settings-dialogs";
import { useCategoryLabels, useFinanceSettings } from "@/components/finance-settings-context";
import { formatBRL, formatDate, orderCode, parseBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  createManualTxAction,
  deleteManualTxAction,
  updateLinkedTxDateAction,
  updateManualTxAction,
} from "@/actions/finance";
import {
  PAY_METHOD_LABELS,
  competenciaLabel,
  dayMonth,
  monthNameOnly,
  todayDateInput,
} from "./finance-shared";
import { isoToDateInput } from "@/lib/timezone";
import { MonthPicker } from "@/components/ui/date-picker";
import { TxAmount, TxIcon } from "./tx-visuals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

interface ManualTxSheetProps {
  storeId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Row being opened for edit/view. Omit (or null) to create a new one. */
  editingTx?: FinanceTx | null;
  /** stockItemId → name, to label a vinculado-ao-estoque row's Origem chip. */
  stockItemNames?: Record<string, string>;
}

export function ManualTxSheet({
  storeId,
  open,
  onOpenChange,
  editingTx = null,
  stockItemNames = {},
}: ManualTxSheetProps) {
  const isLinked = editingTx != null && editingTx.source !== "manual";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto sm:max-w-md"
        // Form: land focus on Descrição — the default would focus the
        // Entrada/Saída toggle, whose focus ring reads like a second selected
        // option. Read-only linked view: keep Radix's default so focus still
        // moves inside the dialog.
        onOpenAutoFocus={(e) => {
          if (isLinked) return;
          e.preventDefault();
          document.getElementById("tx-label")?.focus();
        }}
      >
        <SheetHeader className="border-b border-border">
          <SheetTitle className="text-[17px] font-bold">
            {editingTx == null
              ? "Novo lançamento"
              : isLinked
                ? "Lançamento vinculado"
                : "Editar lançamento"}
          </SheetTitle>
          {editingTx && (
            <SheetDescription className="text-[12px] text-ink-faint">
              {isLinked
                ? editingTx.source === "commission" || editingTx.source === "stock"
                  ? "Gerado automaticamente · só a data muda aqui"
                  : "Gerado automaticamente · somente leitura"
                : `Avulso · criado em ${dayMonth(editingTx.date)}${
                    editingTx.createdBy ? ` por ${editingTx.createdBy}` : ""
                  }`}
            </SheetDescription>
          )}
        </SheetHeader>
        {open && isLinked && editingTx && (
          <LinkedTxView
            storeId={storeId}
            tx={editingTx}
            stockItemNames={stockItemNames}
            onClose={() => onOpenChange(false)}
          />
        )}
        {open && !isLinked && (
          <ManualTxForm
            storeId={storeId}
            editingTx={editingTx}
            onClose={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

/**
 * Pill segmented control (same look as the Entrada/Saída toggle). Clicking the
 * selected option again calls onChange with it, so optional fields can clear.
 */
export function Segmented({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div role="group" aria-label={label} className="flex h-11 gap-1 rounded-[11px] bg-[#F3F7F1] p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={cn(
            "flex flex-1 items-center justify-center rounded-lg text-[13px] transition-colors",
            value === opt.value
              ? "bg-white font-bold text-ink shadow-[0_1px_3px_rgba(21,40,30,.12)]"
              : "font-semibold text-ink-faint hover:text-ink-soft",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/** Design field label: small uppercase caption above a 44px input. */
const FIELD_LABEL = "text-[11px] font-bold tracking-[.4px] text-ink-faint uppercase";
const FIELD_INPUT = "h-11 rounded-[11px] border-[#DDE7D8] px-3.5 text-[14px] font-medium";

function ManualTxForm({
  storeId,
  editingTx,
  onClose,
}: {
  storeId: string;
  editingTx: FinanceTx | null;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(editingTx?.label ?? "");
  const [direction, setDirection] = useState<"in" | "out">(editingTx?.direction ?? "out");
  const { categories, isAdmin } = useFinanceSettings();
  const options = financeCategoriesFor(categories, editingTx?.direction ?? "out");
  const [category, setCategory] = useState<string>(editingTx?.category ?? options[0]?.id ?? "");
  const [amount, setAmount] = useState(
    editingTx ? formatBRL(editingTx.amount).replace("R$", "").trim() : "",
  );
  const [date, setDate] = useState(() =>
    editingTx ? editingTx.date.slice(0, 10) : todayDateInput(),
  );
  const [note, setNote] = useState(editingTx?.note ?? "");
  const [isPending, setIsPending] = useState(editingTx?.pending === true);
  // null = follows the Data month (only a hand-picked month is stored).
  const [competence, setCompetence] = useState<string | null>(editingTx?.competence ?? null);
  const [payMethod, setPayMethod] = useState<PayMethod | undefined>(editingTx?.payMethod);
  const [pending, startTransition] = useTransition();
  const dateMonth = date.slice(0, 7);
  const effectiveCompetence = competence ?? dateMonth;

  function submit() {
    let amountCentavos: number;
    try {
      amountCentavos = parseBRL(amount);
    } catch {
      toast.error("Valor inválido.");
      return;
    }
    startTransition(async () => {
      const data = {
        storeId,
        label,
        category,
        amount: amountCentavos,
        direction,
        date: new Date(`${date}T12:00:00Z`).toISOString(),
        note: note.trim() || undefined,
        competence: effectiveCompetence !== dateMonth ? effectiveCompetence : undefined,
        pending: isPending || undefined,
        payMethod,
      };
      const result = editingTx
        ? await updateManualTxAction(editingTx.id, data)
        : await createManualTxAction(data);
      if (result.ok) {
        toast.success(editingTx ? "Lançamento atualizado." : "Lançamento registrado.");
        onClose();
      } else {
        toast.error(result.error);
      }
    });
  }

  function handleDelete() {
    if (!editingTx) return;
    startTransition(async () => {
      const result = await deleteManualTxAction(storeId, editingTx.id);
      if (result.ok) {
        toast.success("Lançamento excluído.");
        onClose();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <>
      <div className="flex-1 space-y-4 p-[22px]">
        <div
          role="group"
          aria-label="Tipo de lançamento"
          className="flex gap-2 rounded-[11px] bg-[#F3F7F1] p-1"
        >
          {(
            [
              { value: "in", label: "Entrada", active: "text-success" },
              { value: "out", label: "Saída", active: "text-amber" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={direction === opt.value}
              onClick={() => {
                setDirection(opt.value);
                const list = financeCategoriesFor(categories, opt.value);
                if (!list.some((c) => c.id === category)) setCategory(list[0]?.id ?? "");
              }}
              className={cn(
                "flex h-9 flex-1 items-center justify-center rounded-lg text-[13px] transition-colors",
                direction === opt.value
                  ? cn("bg-white font-bold shadow-[0_1px_3px_rgba(21,40,30,.12)]", opt.active)
                  : "font-semibold text-ink-faint hover:text-ink-soft",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <Label className={FIELD_LABEL} htmlFor="tx-label">Descrição</Label>
          <Input
            id="tx-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Compra de embalagens"
            className={FIELD_INPUT}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className={FIELD_LABEL} htmlFor="tx-amount">Valor</Label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] font-bold text-ink">
                R$
              </span>
              <Input
                id="tx-amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="150,00"
                inputMode="decimal"
                className={cn(FIELD_INPUT, "tabular pl-10 text-[15px] font-bold")}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className={FIELD_LABEL}>Situação</Label>
            <Segmented
              label="Situação"
              value={isPending ? "pendente" : "pago"}
              onChange={(v) => setIsPending(v === "pendente")}
              options={[
                { value: "pago", label: "Pago" },
                { value: "pendente", label: "Pendente" },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className={FIELD_LABEL} htmlFor="tx-date">
              {isPending ? "Vencimento" : "Data"}
            </Label>
            <Input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={FIELD_INPUT}
            />
          </div>
          <div className="space-y-1.5">
            <Label className={FIELD_LABEL}>Competência</Label>
            <MonthPicker
              value={{
                year: Number(effectiveCompetence.slice(0, 4)),
                month: Number(effectiveCompetence.slice(5, 7)) - 1,
              }}
              onChange={({ year, month }) => {
                const key = `${year}-${String(month + 1).padStart(2, "0")}`;
                setCompetence(key === dateMonth ? null : key);
              }}
              className={cn(FIELD_INPUT, "bg-white")}
            />
          </div>
        </div>
        <p className="-mt-2 text-[11.5px] text-ink-faint">
          {effectiveCompetence === dateMonth ? (
            isPending ? "Competência segue o vencimento." : "Competência segue a data."
          ) : (
            <>
              {competenciaLabel(effectiveCompetence)} · diferente {isPending ? "do vencimento" : "da data"}.{" "}
              <button
                type="button"
                onClick={() => setCompetence(null)}
                className="font-semibold text-primary hover:underline"
              >
                {isPending ? "Seguir o vencimento" : "Seguir a data"}
              </button>
            </>
          )}
        </p>

        <div className="space-y-1.5">
          <Label className={FIELD_LABEL}>
            Forma de pagamento <span className="font-semibold normal-case tracking-normal">(opcional)</span>
          </Label>
          <Segmented
            label="Forma de pagamento"
            value={payMethod ?? ""}
            onChange={(v) => setPayMethod(v === payMethod ? undefined : (v as PayMethod))}
            options={PAY_METHODS.map((m) => ({ value: m, label: PAY_METHOD_LABELS[m] }))}
          />
          {isPending && !payMethod && (
            <p className="text-[11.5px] text-ink-faint">Se ainda não souber, escolha ao marcar como pago.</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label className={FIELD_LABEL}>Categoria</Label>
          <CategoryPicker
            storeId={storeId}
            direction={direction}
            value={category}
            onChange={setCategory}
            isAdmin={!!isAdmin}
          />
        </div>

        <div className="space-y-1.5">
          <Label className={FIELD_LABEL} htmlFor="tx-note">Observação</Label>
          <Textarea
            id="tx-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Opcional"
            className="min-h-16 rounded-[11px] border-[#DDE7D8] px-3.5 py-3 text-[13.5px]"
          />
        </div>
      </div>

      <SheetFooter
        className={cn(
          "border-t border-border",
          editingTx ? "flex-row items-center justify-between" : "flex-row gap-2",
        )}
      >
        {editingTx && (
          <Button
            type="button"
            variant="ghost"
            onClick={handleDelete}
            disabled={pending}
            className="h-[42px] gap-[7px] rounded-[11px] px-3.5 text-[13px] font-semibold text-[#C0492F] hover:bg-danger-wash hover:text-[#C0492F]"
          >
            <Trash2 className="size-4" />
            Excluir
          </Button>
        )}
        <span className={cn("flex gap-2", !editingTx && "flex-1")}>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={pending}
            className={cn(
              "h-[42px] rounded-[11px] border-[#DDE7D8] bg-white px-4 text-[13px] font-semibold text-ink-soft",
              !editingTx && "flex-1",
            )}
          >
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={pending || !label.trim() || !amount.trim()}
            className={cn("h-[42px] rounded-[11px] px-5 text-[13px] font-semibold", !editingTx && "flex-1")}
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </Button>
        </span>
      </SheetFooter>
    </>
  );
}

function LinkedTxView({
  storeId,
  tx,
  stockItemNames,
  onClose,
}: {
  storeId: string;
  tx: FinanceTx;
  stockItemNames: Record<string, string>;
  onClose: () => void;
}) {
  const isStock = tx.source === "stock";
  const isCommission = tx.source === "commission";
  const originId = isStock ? tx.stockItemId : tx.orderId;
  const originHref = isCommission
    ? `/painel/${storeId}/financeiro`
    : originId
      ? isStock
        ? `/painel/${storeId}/estoque?item=${originId}`
        : `/painel/${storeId}/pedidos?order=${originId}`
      : null;
  const originLabel = isCommission
    ? `Comissões de ${tx.commissionMonth ? monthNameOnly(tx.commissionMonth).toLowerCase() : "mês"}`
    : isStock
      ? (originId && stockItemNames[originId]) || "Item removido"
      : originId
        ? `Pedido #${orderCode(originId)}`
        : "Pedido removido";
  const originMeta = isCommission
    ? `Financeiro · pago em ${dayMonth(tx.date)}`
    : isStock
      ? `Estoque · entrada de ${dayMonth(tx.date)}`
      : `Pedidos · ${dayMonth(tx.date)}`;
  const calloutText = isCommission
    ? "Para mudar o valor, desfaça o pagamento em Comissões. A data pode ser ajustada aqui."
    : isStock
      ? "Se a compra foi lançada no dia errado, ajuste a data. O valor continua o da entrada."
      : "Para alterar valor ou data, edite o pedido. A movimentação é atualizada junto.";

  return (
    <div className="flex-1 space-y-4 p-[22px]">
      <div className="flex items-center gap-3">
        <TxIcon direction={tx.direction} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-ink">{tx.label}</span>
          <span className="block text-[12px] text-[#A0AC9D]">{formatDate(tx.date)}</span>
        </span>
        <TxAmount tx={tx} className="shrink-0 text-[18px]" />
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-border bg-[#F7FAF5] px-4 py-3.5">
        <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] border border-border bg-white text-ink-soft">
          <Lock className="size-4" />
        </span>
        <span className="flex-1 text-[12.5px]">
          <span className="block font-bold text-ink">Valor controlado pela origem</span>
          <span className="mt-0.5 block text-ink-faint text-wrap-pretty">{calloutText}</span>
        </span>
      </div>

      {(isCommission || isStock) && <LinkedDateField storeId={storeId} tx={tx} onSaved={onClose} />}

      <div className="space-y-2">
        <Label className={FIELD_LABEL}>Origem</Label>
        {originHref ? (
          <Link
            href={originHref}
            className="flex items-center gap-3 rounded-xl border border-[#DDE7D8] px-3.5 py-[13px] transition-colors hover:bg-mist"
          >
            <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#EEF3EA] text-primary">
              {isCommission ? <Percent className="size-4" /> : isStock ? <Package className="size-4" /> : <ShoppingBag className="size-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-semibold text-ink">
                {originLabel}
              </span>
              <span className="block truncate text-[11.5px] text-[#A0AC9D]">{originMeta}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-primary" />
          </Link>
        ) : (
          <span className="flex items-center gap-3 rounded-xl border border-border p-3.5 opacity-60">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-mist text-ink-faint">
              {isCommission ? <Percent className="size-4" /> : isStock ? <Package className="size-4" /> : <ShoppingBag className="size-4" />}
            </span>
            <span className="min-w-0 flex-1 text-[13.5px] font-semibold text-ink-faint">
              {originLabel}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

/** "Ajustar data" on a commission payout or legacy stock row — the only editable field. */
function LinkedDateField({ storeId, tx, onSaved }: { storeId: string; tx: FinanceTx; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(() => isoToDateInput(tx.date));
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await updateLinkedTxDateAction(
        storeId,
        tx.id,
        new Date(`${date}T12:00:00Z`).toISOString(),
      );
      if (result.ok) {
        toast.success("Data ajustada.");
        // The row may leave the month being listed — close rather than show a stale sheet.
        onSaved();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <div className="space-y-1.5">
      <Label className={FIELD_LABEL} htmlFor="linked-date">Data</Label>
      {editing ? (
        <>
          <div className="flex gap-2">
            <Input
              id="linked-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={cn(FIELD_INPUT, "flex-1")}
            />
            <Button
              variant="outline"
              onClick={() => {
                setDate(isoToDateInput(tx.date));
                setEditing(false);
              }}
              disabled={pending}
              className="h-11 rounded-[11px] border-[#DDE7D8] px-3.5 text-[13px] font-semibold text-ink-soft"
            >
              Cancelar
            </Button>
            <Button onClick={save} disabled={pending || !date} className="h-11 rounded-[11px] px-4 text-[13px] font-semibold">
              {pending && <Loader2 className="size-4 animate-spin" />}
              Salvar data
            </Button>
          </div>
          <p className="text-[11.5px] text-ink-faint">Muda só o dia em que a saída entra no caixa.</p>
        </>
      ) : (
        <div className="flex h-11 items-center gap-3 rounded-[11px] border border-[#DDE7D8] px-3.5">
          <span id="linked-date" className="flex-1 text-[14px] font-medium text-ink">{formatDate(tx.date)}</span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-[13px] font-bold text-primary hover:underline"
          >
            Ajustar data
          </button>
        </div>
      )}
    </div>
  );
}

/** Colored category dropdown (design: Mock Financeiro 4b) with inline "Nova categoria". */
function CategoryPicker({
  storeId,
  direction,
  value,
  onChange,
  isAdmin,
}: {
  storeId: string;
  direction: "in" | "out";
  value: string;
  onChange: (id: string) => void;
  isAdmin: boolean;
}) {
  const { categories } = useFinanceSettings();
  const labels = useCategoryLabels();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const options: FinanceCategoryDef[] = financeCategoriesFor(categories, direction);
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Categoria"
            className={cn(
              "flex h-11 w-full items-center rounded-[11px] bg-white px-3.5 text-left text-[14px] font-medium text-ink",
              open ? "border-[1.5px] border-primary" : "border border-[#DDE7D8]",
            )}
          >
            <span className="flex-1 truncate">{labels[value] ?? "Escolha a categoria"}</span>
            <Chevron className="size-4 text-ink-faint" strokeWidth={2.2} />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) rounded-xl border-[#DDE7D8] p-1.5 shadow-[0_18px_40px_-14px_rgba(21,40,30,.3)]"
        >
          <ul role="listbox" aria-label="Categorias">
            {options.map((c) => {
              const on = c.id === value;
              return (
                <li key={c.id} role="option" aria-selected={on}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(c.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[9px] text-left text-[14px]",
                      on ? "bg-primary/8 font-semibold text-primary" : "hover:bg-mist",
                    )}
                  >
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: PALETTE[c.color]?.hex }} />
                    <span className="flex-1">{c.name}</span>
                    {on && <Check className="size-4" strokeWidth={2.4} />}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-1 flex items-center gap-2 border-t border-[#F0F4ED] px-2.5 pb-1.5 pt-2.5 text-[13px]">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setCreating(true);
              }}
              className="flex items-center gap-2 font-bold text-primary"
            >
              <Plus className="size-3.5" strokeWidth={2.2} />
              Nova categoria
            </button>
            <span className="flex-1" />
            {isAdmin && (
              <Link
                href={`/painel/${storeId}/configuracoes/financeiro`}
                className="font-semibold text-ink-faint hover:text-ink-soft"
              >
                Gerenciar em Configurações
              </Link>
            )}
          </div>
        </PopoverContent>
      </Popover>
      <FinanceCategoryDialog
        storeId={storeId}
        open={creating}
        onOpenChange={setCreating}
        defaultDirection={direction}
        lockDirection
        onSaved={(id) => id && onChange(id)}
      />
    </>
  );
}
