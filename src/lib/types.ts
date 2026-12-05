/**
 * Domain types. Firestore document shapes live in src/data/ (with Timestamps);
 * these are the serialized shapes the UI receives (dates as ISO strings,
 * money as integer centavos).
 */

export const SECTIONS = [
  "pedidos",
  "clientes",
  "produtos",
  "estoque",
  "deposito",
  "financeiro",
  "cartelas",
  "shakes",
  "pudim",
  "sorteios",
  "equipe",
  "configuracoes",
] as const;
export type Section = (typeof SECTIONS)[number];

// The modules a funcionário can be granted access to. Only "equipe" (team
// management) and "configuracoes" (store settings) are admin-only by design — it stays in SECTIONS so nav gating
// keeps working (admins see the Equipe item via their role), but it is
// intentionally NOT grantable: a funcionário can never be given
// team-management rights through the member form or a server action, since
// that would let staff manage other staff's own access.
//
// "shakes" was excluded here until a bug report surfaced that some
// funcionários genuinely need it (staff building shakes at the counter) but
// had no way to be granted it — there was no toggle for it anywhere, and
// the server action rejected it even if one existed (z.enum(GRANTABLE_SECTIONS)
// below). It's now grantable like every other operational module.
export const GRANTABLE_SECTIONS = [
  "pedidos",
  "clientes",
  "produtos",
  "estoque",
  // Sub-permission of estoque: without it the funcionário sees only the Loja.
  "deposito",
  "financeiro",
  "cartelas",
  "shakes",
  "pudim",
] as const;
export type GrantableSection = (typeof GRANTABLE_SECTIONS)[number];

export const ORDER_CHANNELS = ["instagram", "whatsapp", "loja"] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

export const ORDER_STATUSES = [
  "novo",
  "preparando",
  "entrega",
  "concluido",
  "cancelado",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAY_METHODS = ["pix", "cartao", "dinheiro"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export const DISCOUNT_KINDS = ["flat", "percent", "free"] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

export const DISCOUNT_REASONS = [
  "cortesia",
  "combinado",
  "erro-preparo",
] as const;
export type DiscountReason = (typeof DISCOUNT_REASONS)[number];

/**
 * Manual, order-level discount (orthogonal to per-line cartela coverage).
 * `value` is centavos for "flat", whole 1-100 for "percent", always 0 for
 * "free". `amount` is server-computed centavos — never trust a client-sent
 * amount (see src/lib/order-money.ts). `reason` is optional even for "free".
 */
export interface OrderDiscount {
  kind: DiscountKind;
  value: number;
  amount: number; // centavos, server-computed
  reason?: DiscountReason;
}

// DEFAULT stock categories/units (their ids). Both are per-store configurable
// now (Configurações → Estoque, see src/lib/stock-settings.ts): `category` and
// `unit` on a StockItem are the ids of those per-store definitions, so these
// lists only seed new stores and the import scripts.
export const STOCK_CATEGORIES = [
  "secos",
  "proteinas",
  "bebidas",
  "hortifruti",
  "suplementos",
  "beleza",
  "descartaveis",
] as const;
export type StockCategory = string;

export const STOCK_UNITS = ["g", "ml", "L", "kg", "un", "sache"] as const;
export type StockUnit = string;

// How an item's open package is consumed. "medido": deduct a measured amount
// (g/un/sachê) per use. "continuo": not measured per use — the open package is
// tracked by a `usos` counter and marked empty after N uses.
export const CONSUMPTION_MODES = ["medido", "continuo"] as const;
export type ConsumptionMode = (typeof CONSUMPTION_MODES)[number];

/**
 * Unit → consumption-mode rule (single source of truth, reused by the app and
 * the import/seed scripts). WEIGHT/VOLUME items (g/kg/ml/L) are never weighed
 * per use: they are "contínuo" — tracked by a `usos` counter and marked empty.
 * COUNTABLE items (un/sachê) are "medido" — deducted by an exact count.
 */
export function isWeightVolumeUnit(unit: string): boolean {
  return unit === "g" || unit === "kg" || unit === "ml" || unit === "L";
}
export function consumptionModeForUnit(unit: string): ConsumptionMode {
  return isWeightVolumeUnit(unit) ? "continuo" : "medido";
}

export type UserRole = "admin" | "funcionario";
export type UserStatus = "ativo" | "inativo" | "convidado";

export interface SessionUser {
  email: string;
  uid: string | null;
  name: string;
  phone?: string;
  role: UserRole;
  storeIds: string[] | "all";
  sections: Section[];
  status: UserStatus;
}

export interface Store {
  id: string;
  name: string;
  sub: string;
  initial: string;
  /** Area code prefilled on new-client phone inputs (e.g. "35" for Passos/MG). */
  defaultDDD?: string;
  /** Store profile (Configurações → Loja). */
  address?: string;
  whatsapp?: string;
  email?: string;
  /** Instagram handle without "@" (e.g. "selet.vv"); default profile of new sorteios. */
  instagram?: string;
  /** Fixed data printed on the Pix receipt generated from paid orders. */
  receipt?: StoreReceipt;
}

/** Configurações → Loja → Recibo do Pix. Absent fields are simply not printed. */
export interface StoreReceipt {
  /** Account holder that received the Pix ("Para"). */
  recipient?: string;
  institution?: string;
  pixKey?: string;
  /** "Carteira" line, e.g. "Alimentação/despesas hotel". */
  wallet?: string;
  category?: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number; // centavos
  /**
   * Product saleType snapshotted when the order is written — splits revenue
   * into Consumo (menu/adicional) vs Revenda in Financeiro. Absent on legacy
   * lines (treated as "menu").
   */
  saleType?: ProductSaleType;
  /**
   * Product commission % snapshotted when the order is written (same convention
   * as `saleType`), so a later change to the product never rewrites history.
   * Absent/0 = the line earns no commission.
   */
  commissionPercent?: number;
  /** Which offer of a dual product this line sells; absent = derive from saleType (legacy). */
  offer?: "sale" | "resale";
  addons?: string[];
  /** Present only for "Montar shake" lines; mutually exclusive with `addons`. */
  shake?: ShakeSelection;
  /** Present only for "Montar pudim" lines; mutually exclusive with `addons`/`shake`. */
  pudim?: PudimSelection;
  /** Present only on the line that SELLS a new cartela; qty is always 1. */
  cartelaSale?: { paidUses: number; totalUses: number; unitValue: number };
  /**
   * Present on a line a cartela paid down. `unitPrice` is already net of
   * `covered` (folds in exactly like addons already do, per the existing
   * order-sheet.tsx convention).
   */
  cartelaUse?: { cartelaId: string; code: string; uses: number; covered: number; listPrice: number };
}

/**
 * One reversible unit of stock the order drew when it was placed. Persisted on
 * the order so cancel/uncancel/update can apply the EXACT inverse regardless of
 * how the product's recipe changes afterwards.
 *  - kind "insumo": a tracked stockItems doc. medido → `amount` base units were
 *    deducted (reverse by returning them). continuo → `usos` uses were tallied
 *    on the open package (reverse by subtracting).
 *  - kind "produced": LEGACY — batch production was removed; old orders may
 *    still carry these draws. They are ignored when reversing.
 */
export interface ConsumptionDraw {
  kind: "insumo" | "produced";
  /** stockItems doc id (insumo) or products doc id (produced). */
  refId: string;
  mode?: ConsumptionMode;
  amount?: number;
  usos?: number;
  /** Sealed packages debited whole (resale) — reversed straight back into `sealed`. */
  packages?: number;
}

export interface Order {
  id: string;
  code: string; // short display code derived from id, e.g. "A3F8"
  customerId: string | null;
  customerName: string;
  channel: OrderChannel;
  items: OrderItem[];
  total: number; // centavos
  status: OrderStatus;
  paid: boolean;
  payMethod: PayMethod | null;
  /** Reversal manifest — the stock this order currently holds (empty when cancelled). */
  stockConsumed: ConsumptionDraw[];
  /** Reversal manifest — the cartela uses this order currently holds (empty when cancelled). */
  cartelaConsumed: { cartelaId: string; uses: number }[];
  /** Cartela ids created (sold) by this order — used by the cancel cascade. */
  cartelaSold: string[];
  /** Manual order-level discount (applied after cartela coverage, before total). */
  discount?: OrderDiscount | null;
  /** Snapshot of customer.internal at write time: comped + excluded from reports. */
  internal?: boolean;
  /** Free-text order note, visible to the team only (never shown in list rows). */
  notes?: string;
  /** Who sold it (member email); earns the commission of the lines that carry one. */
  sellerEmail?: string;
  /** Display name snapshot of the seller, resolved server-side at write time. */
  sellerName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  city?: string;
  state?: string; // UF, e.g. "ES"
  street?: string; // "Rua, número, bairro" — free text, optional
  instagram?: string;
  birthday?: { day: number; month: number };
  since: string;
  tags: string[];
  notes?: string;
  /** Team / friends of the house: orders are comped (100% off) and excluded from reports. */
  internal?: boolean;
  archived: boolean;
  orderCount: number;
  totalSpent: number; // centavos
  /** Date of the earliest non-cancelled order (drives "novo" vs "recorrente"). */
  firstOrderAt?: string | null;
  lastOrderAt: string | null;
  avgReorderDays: number | null;
  /** Predicted repurchase product (names *what* to re-offer in the reorder card). */
  reorderProduct?: string | null;
}

// Café menu sections are per-store settings now (Configurações → Cardápio,
// see DEFAULT_PRODUCT_CATEGORIES in src/lib/stock-settings.ts); a product's
// `category` is just the id of one of them.

export const PRODUCT_TYPE_TAGS = [
  "vegano",
  "vegetariano",
  "sem-lactose",
  "sem-gluten",
  "proteico",
] as const;
export type ProductTypeTag = (typeof PRODUCT_TYPE_TAGS)[number];

// How a catalog item is sold (derived from its offers, see Product.sale/resale).
// "menu" = prepared in-store from a recipe (BASE) that consumes stock;
// "revenda" = a stock item resold directly; "adicional" = a resale-style item
// that is ALSO offered as a live-linked add-on inside other products. All of
// them can be ordered on their own. A product offering both sale and resale
// reports "menu".
export const PRODUCT_SALE_TYPES = ["menu", "revenda", "adicional"] as const;
export type ProductSaleType = (typeof PRODUCT_SALE_TYPES)[number];

/**
 * One BASE ingredient of a prepared (menu) item. Name-based (mirrors the real
 * café recipe cards): `stockItemId` links to a stockItems doc when the
 * ingredient is a tracked Herbalife insumo, but stays undefined for untracked
 * pantry items (Ninho, Morango…). `qty: null` renders as "sem medição".
 */
export interface RecipeItem {
  stockItemId?: string;
  name: string;
  qty: number | null;
  unit: string;
}

/** An optional add-on for a menu item — also a consumed item, with an extra price. */
export interface ProductAddon {
  stockItemId?: string;
  name: string;
  price: number; // centavos, extra charge (mirrors the qty:1 tier below)
  qty?: number | null;
  unit?: string;
  /** Optional price tiers (e.g. "2 doses" costs more than 1) — lets an addon
   *  carry its own price list without promoting it to a full catalog product. */
  tiers?: PriceTier[];
}

/** Price-by-quantity row. The `qty: 1` tier is the unit price; higher tiers are lote/batches. */
export interface PriceTier {
  qty: number;
  price: number; // centavos
}

/** The prepared-in-store offer: consumes the open package by portion. */
export interface SaleOffer {
  recipe: RecipeItem[];
  adicionais: ProductAddon[];
  tiers: PriceTier[];
  /** Seller commission, % of the amount sold by the dose. Absent/0 = none. */
  commissionPercent?: number;
}

/** The resale offer: sells whole sealed packages of one stock item; earns commission. */
export interface ResaleOffer {
  insumoId: string;
  tiers: PriceTier[];
  /** Seller commission, % of the amount sold (after discount). Absent/0 = none. */
  commissionPercent?: number;
}

export interface Product {
  id: string;
  name: string;
  price: number; // centavos — the unit price (mirrors the qty:1 tier)
  category: string;
  typeTags: string[];
  description?: string;
  active: boolean;
  createdAt: string;
  /** At least one of the two offers exists. Legacy docs are read into this shape. */
  sale?: SaleOffer;
  resale?: ResaleOffer;
  /**
   * Derived from the offers (and mirrored with the fields below so older
   * readers keep working): sale only → menu, resale only → revenda/adicional,
   * both → menu.
   */
  saleType: ProductSaleType;
  /** BASE recipe (menu items). Empty for revenda/adicional. */
  recipe: RecipeItem[];
  /** Optional add-ons (menu items). Empty for revenda/adicional. */
  adicionais: ProductAddon[];
  /** Price tiers; always includes the unit (qty:1) tier. */
  tiers: PriceTier[];
  /** Linked stock item slug (revenda/adicional items link one insumo). */
  insumoId?: string;
  /** Display mirror of the offers' commission (resale first); each line stamps its own offer's rate. */
  commissionPercent?: number;
  /** Hidden from the default catálogo list (e.g. old retail SKUs archived on sync). */
  archived: boolean;
}

export interface StockItem {
  id: string;
  name: string;
  category: StockCategory;
  unit: StockUnit;
  /** rastreado: packaging ledger (sealed packages + open loose amount) */
  tracked: boolean;
  pkgLabel?: string;
  /** Manual plural of pkgLabel (irregular plurals); absent → derived by appending "s". */
  pkgLabelPlural?: string;
  pkgSize?: number; // base units per package
  sealed: number; // sealed package count in the Loja (tracked items)
  /** Sealed packages kept in the Depósito (tracked items only); the Loja fields above are the Loja balance. */
  depSealed: number;
  open: number; // loose amount in base unit
  /** total in base unit; tracked items: sealed*pkgSize + open */
  qty: number;
  /** contínuo: consumed without per-use measurement, only package opens */
  continuousUse: boolean;
  /** How the open package is consumed: measured amount vs mark-empty-after-N-uses. */
  consumptionMode: ConsumptionMode;
  /** contínuo: whether a package is currently open and being consumed (usos accrue on it). */
  openPkg: boolean;
  /** Uses tallied on the currently-open package (contínuo items); reset on next open. */
  usos: number;
  /** How many uses the last package served before it was marked empty (feeds "Abrir embalagem"). */
  lastUsos?: number;
  resellable: boolean;
  cost?: number; // centavos per package (tracked) or base unit
  sellPrice?: number; // centavos, resellable items
  /** null = the user never configured a minimum: no low-stock alert, no transfer suggestion. */
  reorderAt: number | null;
  lowStock: boolean;
  yieldPct?: number; // rendimento
  /** hidden from the default estoque list (e.g. non-food resale lines) */
  archived: boolean;
  updatedAt: string;
}

export const STOCK_MOVEMENT_TYPES = ["entrada", "saida", "abertura", "transferencia"] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

/** Movements a user can book by hand; transferências have their own flow (Transferir para a loja). */
export const MANUAL_MOVEMENT_TYPES = ["entrada", "saida", "abertura"] as const;

/** Where stock physically sits. "Loja" here is the sales floor, not the tenant (`Store`). */
export const STOCK_LOCATIONS = ["loja", "deposito"] as const;
export type StockLocation = (typeof STOCK_LOCATIONS)[number];

// The semantic cause of a movement (the design's reason taxonomy). `type` is the
// physical direction; `reason` is why: manual adjust, restock, loss, a sale, or
// consumption by production.
export const STOCK_MOVEMENT_REASONS = [
  "AJUSTE",
  "ENTRADA",
  "SAIDA",
  "VENDA",
  "CONSUMO",
  "PERDA",
  "TRANSFERENCIA",
] as const;
export type StockMovementReason = (typeof STOCK_MOVEMENT_REASONS)[number];

/**
 * Why the open package of a per-unit item (copos, sachês) was corrected by
 * hand ("Ajustar embalagem aberta"). Optional in the UI; "PERDA" books the
 * decrease as a loss, the others as a plain AJUSTE.
 */
export const OPEN_ADJUST_REASONS = ["CONTAGEM", "PERDA", "OUTRO"] as const;
export type OpenAdjustReason = (typeof OPEN_ADJUST_REASONS)[number];

export const OPEN_ADJUST_REASON_LABELS: Record<OpenAdjustReason, string> = {
  CONTAGEM: "Contagem errada",
  PERDA: "Perda",
  OUTRO: "Outro",
};

export interface StockMovement {
  id: string;
  type: StockMovementType;
  /** entrada/saida: base units, or packages when byPackage */
  qty: number;
  byPackage: boolean;
  price?: number; // centavos, entradas
  reason?: StockMovementReason;
  /** The order this movement fulfilled (VENDA). */
  refOrder?: string;
  /** The product/menu item this movement was consumed for (CONSUMO/production). */
  refItem?: string;
  /** Where it happened; transferências and aberturas from the depósito touch both. Missing on old docs = loja. */
  loc: StockLocation | "ambos";
  /** TR-0001: shared by every line of one transferência. */
  trCode?: string;
  /** Free text shown under the title (transfer note, "Pote anterior rendeu 18 usos"). */
  note?: string;
  by: string; // user email
  /** Effective date: the purchase date the user picked, or when it happened. Drives replay order. */
  at: string;
}

/** Lançamento categories are per-store (Configurações → Financeiro); see src/lib/stock-settings.ts. */
export type FinanceCategory = string;

/** Commission one paid order accrues for its seller (centavos). */
export interface CommissionAccrual {
  amount: number;
  /** Discounted amount sold on the commissioned lines — what the % applies to. */
  base: number;
  /** Units sold on the commissioned lines. */
  items: number;
}

/** A member who can be picked in "Vendido por". */
export interface SellerOption {
  email: string;
  name: string;
}

/** "Ver por item": one product's commissioned sales in a month. */
export interface CommissionItemRow {
  productId: string;
  name: string;
  percent: number;
  qty: number;
  sold: number; // centavos, after discount
  commission: number; // centavos
}

/** One payout of a seller's commission for a competência month. */
export interface CommissionPayment {
  id: string;
  sellerEmail: string;
  sellerName: string;
  /** Competência, "YYYY-MM". */
  month: string;
  amount: number; // centavos
  payMethod?: PayMethod;
  paidAt: string;
  createdBy?: string;
}

export interface FinanceTx {
  id: string;
  label: string;
  category: string;
  amount: number; // centavos, always positive
  direction: "in" | "out";
  /** "commission" = the payout of a seller's monthly commission (informational: the accrual is already in Saídas). */
  source: "order" | "manual" | "stock" | "commission";
  orderId?: string;
  /**
   * Order mirrors only: the part of `amount` that came from revenda lines
   * (centavos). The rest of an order mirror's amount is Consumo.
   */
  revendaAmount?: number;
  /**
   * Order mirrors only: the seller commission this paid order accrues. Counts
   * as a Saída of the mirror's month (`amount` stays the gross sale).
   */
  commission?: CommissionAccrual;
  /** Seller of the order (mirrors) or payee of a commission payout. */
  sellerEmail?: string;
  sellerName?: string;
  /** Commission payouts only: the competência ("YYYY-MM") being paid. */
  commissionMonth?: string;
  /** The stock item this purchase mirrors — set only when source === "stock". */
  stockItemId?: string;
  payMethod?: PayMethod;
  /** Cash date: when the money moved (the vencimento while `pending`). */
  date: string;
  /** Competência "YYYY-MM" when it differs from the month of `date`. Manual entries only. */
  competence?: string;
  /** Conta a pagar/receber not settled yet — out of the cash totals. Manual entries only. */
  pending?: true;
  /** Observação — free text, manual entries only. */
  note?: string;
  /**
   * Display NAME snapshot of who created this (not email), same
   * denormalization-at-write-time precedent as CartelaManualUse.by — there's
   * no email→name resolver to join against later. Manual entries only.
   */
  createdBy?: string;
}

// --- Cartelas: single product-agnostic punch cards sold ad hoc (no
// template/"Modelos" screen). N paid uses at one fixed R$ value each, plus one
// bonus free "brinde" use built in (totalUses = paidUses + 1). No expiry, no
// per-cartela payment-status field — money flows through the order that sold
// it (see OrderItem.cartelaSale), never a separate finance mirror doc. ---

export type CartelaStatus = "ativa" | "esgotada" | "cancelada";

/** One redemption event tied to an order/product line. */
export interface CartelaOrderUse {
  kind: "order";
  orderId: string;
  orderCode: string;
  productName: string;
  at: string;
}

// The semantic reason for a manual (order-less) adjustment — staff marking a
// use as consumed without it going through a sale (e.g. redeemed in-store but
// never rung up at the register).
export const CARTELA_MANUAL_REASONS = ["NAO_REGISTRADO", "CORTESIA", "CORRECAO"] as const;
export type CartelaManualReason = (typeof CARTELA_MANUAL_REASONS)[number];

/**
 * One redemption event marked by staff directly, with no order/product
 * behind it. `by` snapshots the acting user's DISPLAY NAME (not email, unlike
 * StockMovement.by/ActivityInput.by) — this is the one place in the app that
 * renders a "who did this" name straight into the UI, and there's no
 * email→name resolver to join against later, so it's denormalized at write
 * time like Cartela.customerName / CartelaOrderUse.productName already are.
 */
export interface CartelaManualUse {
  kind: "manual";
  reason: CartelaManualReason;
  note?: string;
  by: string;
  at: string;
}

/** One redemption event, appended to Cartela.uses in the order it happened. */
export type CartelaUse = CartelaOrderUse | CartelaManualUse;

/**
 * A punch card. `uses` is the ONLY source of truth for how much has been
 * redeemed — remaining/balance/status/punch-dot rendering are always derived
 * from `uses.length` vs `totalUses` (see src/lib/cartelas.ts), never persisted
 * separately. Punch order: index 0 of the card is always the brinde (free,
 * consumed first); indices 1..N are the paid uses, consumed in order.
 */
export interface Cartela {
  id: string;
  code: string; // short display code derived from id, e.g. "C3F8" (mirrors Order.code)
  customerId: string;
  customerName: string;
  paidUses: number;
  totalUses: number; // paidUses + 1 (the brinde)
  unitValue: number; // centavos, the fixed value a single use is worth
  amount: number; // centavos, paidUses * unitValue — what was actually charged
  /** Reajustes do valor do uso (só afetam usos pendentes; usos feitos guardam seu `covered`). */
  unitValueHistory?: { at: string; by: string; from: number; to: number }[];
  uses: CartelaUse[];
  status: CartelaStatus;
  soldOnOrderId: string;
  purchasedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeamMember extends SessionUser {
  invitedAt: string;
  firstLoginAt?: string;
}

export interface ActivityEntry {
  id: string;
  /** lucide icon name (kebab-case, e.g. "inbox", "circle-check"). */
  icon: string;
  label: string;
  detail: string;
  /** Acting user email. */
  by: string;
  at: string;
  /** The module the event belongs to (for filtering/metadata). */
  section?: Section;
}

// --- Shakes: a shared, store-wide modifier catalog for build-a-shake orders,
// replacing the old per-flavor duplicated ProductAddon lists. A "Sabor" is a
// slimmed, standalone entity (not a Product) — see src/data/shakes.ts. ---

/** Max number of sabores a single "Montar shake" line may select ("até 3"). */
export const MAX_SHAKE_FLAVORS = 3;

/** A flavor's own insumo list — reuses RecipeItem verbatim ("insumos do sabor"). */
export interface ShakeFlavor {
  id: string;
  name: string;
  price: number; // centavos, "R$ X / copo"
  recipe: RecipeItem[];
  archived: boolean;
  createdAt: string;
}

/** Single-choice modifier (picked once per order), usually free with an optional flat surcharge. */
export interface ShakeBase {
  id: string;
  name: string;
  insumo: RecipeItem;
  price: number; // centavos, "Acréscimo"; 0 = incluso no preço do sabor
  archived: boolean;
  createdAt: string;
}

/** "Borda" — charged separately, quantity-tiered (supports dose dupla via PriceTier). */
export interface ShakeRim {
  id: string;
  name: string;
  insumo: RecipeItem;
  tiers: PriceTier[];
  archived: boolean;
  createdAt: string;
}

/**
 * Shake-scoped "Adicional" — unlimited multi-select, quantity-tiered, shared
 * across all flavors. Named ShakeMixin (not ShakeAddon) to avoid colliding
 * with ProductAddon (a Product's own list) and ProductSaleType's "adicional"
 * (standalone catalog SKUs) — the Portuguese UI copy still says "Adicionais".
 */
export interface ShakeMixin {
  id: string;
  name: string;
  insumo: RecipeItem;
  tiers: PriceTier[];
  archived: boolean;
  createdAt: string;
}

/** Never priced/shown on the order — pure stock draw, opt-in/out per order line. */
export interface ShakeUtensil {
  id: string;
  name: string;
  insumo: RecipeItem;
  /** "Padrão em todo shake" — auto-applies unless overridden per order line. */
  defaultIncluded: boolean;
  archived: boolean;
  createdAt: string;
}

/**
 * A café menu Product given away free alongside a "Montar shake" order line.
 * `id === productId` — pure join against products, no recipe/price of its
 * own; always read the LIVE Product for display (name/category/price).
 */
export interface ShakeBrinde {
  id: string;
  productId: string;
  name: string;
  archived: boolean;
  createdAt: string;
}

/**
 * A "Montar shake" order line's chosen brinde. `listPrice` is the struck-
 * through menu price (charged as 0); `addons` are the brinde's own add-ons
 * the customer still pays for, money-snapshotted at order time so a later
 * menu re-price never rewrites a historical order's price.
 */
export interface ShakeBrindeSelection {
  productId: string;
  name: string;
  listPrice: number; // centavos, struck-through; charged as 0
  addons?: { name: string; price: number }[]; // still charged, snapshotted
}

/** A "Montar shake" order line's picks, embedded on OrderItem.shake. */
export interface ShakeSelection {
  /** 1 to MAX_SHAKE_FLAVORS sabor ids; pricing/productId use the primary (max-price) flavor. */
  flavorIds: string[];
  baseId: string | null;
  rims: { modifierId: string; qty: number }[];
  mixins: { modifierId: string; qty: number }[];
  /** Per-order overrides against each utensílio's catalog default. Absent id = use current default. */
  utensilOverrides?: { utensilId: string; included: boolean }[];
  brinde?: ShakeBrindeSelection;
}

// --- Pudim: a shared, store-wide modifier catalog for build-a-pudim orders,
// structured exactly like Shakes (src/data/pudim.ts) minus a "Borda" tier. ---

/** Max number of sabores a single "Montar pudim" line may select ("até 2"). */
export const MAX_PUDIM_FLAVORS = 2;

/** A flavor's own insumo list — reuses RecipeItem verbatim ("insumos do sabor"). */
export interface PudimFlavor {
  id: string;
  name: string;
  price: number; // centavos, "R$ X / copo"
  recipe: RecipeItem[];
  archived: boolean;
  createdAt: string;
}

/** Single-choice modifier (picked once per order), usually free with an optional flat surcharge. */
export interface PudimBase {
  id: string;
  name: string;
  insumo: RecipeItem;
  price: number; // centavos, "Acréscimo"; 0 = incluso no preço do sabor
  archived: boolean;
  createdAt: string;
}

/**
 * Pudim-scoped "Adicional" — unlimited multi-select, quantity-tiered, shared
 * across all sabores. Named PudimMixin (not PudimAddon) to avoid colliding
 * with ProductAddon (a Product's own list) and ProductSaleType's "adicional"
 * (standalone catalog SKUs) — the Portuguese UI copy still says "Adicionais".
 */
export interface PudimMixin {
  id: string;
  name: string;
  insumo: RecipeItem;
  tiers: PriceTier[];
  archived: boolean;
  createdAt: string;
}

/** Never priced/shown on the order — pure stock draw, opt-in/out per order line. */
export interface PudimUtensil {
  id: string;
  name: string;
  insumo: RecipeItem;
  /** "Padrão em todo pudim" — auto-applies unless overridden per order line. */
  defaultIncluded: boolean;
  archived: boolean;
  createdAt: string;
}

/**
 * A café menu Product given away free alongside a "Montar pudim" order line.
 * `id === productId` — pure join against products, no recipe/price of its
 * own; always read the LIVE Product for display (name/category/price).
 */
export interface PudimBrinde {
  id: string;
  productId: string;
  name: string;
  archived: boolean;
  createdAt: string;
}

/**
 * A "Montar pudim" order line's chosen brinde. `listPrice` is the struck-
 * through menu price (charged as 0); `addons` are the brinde's own add-ons
 * the customer still pays for, money-snapshotted at order time so a later
 * menu re-price never rewrites a historical order's price.
 */
export interface PudimBrindeSelection {
  productId: string;
  name: string;
  listPrice: number; // centavos, struck-through; charged as 0
  addons?: { name: string; price: number }[]; // still charged, snapshotted
}

/** A "Montar pudim" order line's picks, embedded on OrderItem.pudim. */
export interface PudimSelection {
  /** 1 to MAX_PUDIM_FLAVORS sabor ids; pricing/productId use the primary (max-price) flavor. */
  flavorIds: string[];
  baseId: string | null;
  mixins: { modifierId: string; qty: number }[];
  /** Per-order overrides against each utensílio's catalog default. Absent id = use current default. */
  utensilOverrides?: { utensilId: string; included: boolean }[];
  brinde?: PudimBrindeSelection;
}
