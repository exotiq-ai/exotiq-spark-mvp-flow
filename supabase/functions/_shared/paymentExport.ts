// Vault's payment export: the CSV and QuickBooks (IIF) files the export-payments edge function writes, and the
// printable report PaymentExportDialog builds in the browser. Both read the rules below, so the file an accountant
// imports and the report's total always agree. Tested in src/test/paymentExport.test.ts.
//
// What counts as the operator's rental income (a QuickBooks "Rental Income" line, and the report's total):
//   • money actually received: status completed, paid, succeeded or captured, or partially refunded (the part
//     kept). Pending, requested, overdue, held, failed and cancelled rows are not money received.
//   • the operator's own money: never the Exotiq charge of a marketplace booking (`fee` / `extension_fees` rows are
//     Exotiq's revenue, src/lib/paymentLegs.ts). Those rows are left out of the export altogether.
//   • not a security deposit (`security_deposit` / `security_deposit_hold`): a hold is the renter's money until it is
//     kept, and a deposit that is kept covers damage, which the accountant books by hand. Listed, never booked.
//   • not a refund row (`refund`): it pays money back. Listed for the accountant, never booked as income.
// A refunded payment counts only what was kept: amount less refund_amount.

/** Mirrors EXOTIQ_FEE_PAYMENT_TYPES in src/lib/paymentLegs.ts (a test keeps the two in step). */
export const EXOTIQ_CHARGE_TYPES: ReadonlySet<string> = new Set(["fee", "extension_fees"]);
export const SECURITY_DEPOSIT_TYPES: ReadonlySet<string> = new Set(["security_deposit", "security_deposit_hold"]);
/** The statuses the database's own money queries treat as received ('succeeded','paid','completed','captured'). */
export const RECEIVED_STATUSES: ReadonlySet<string> = new Set([
  "completed",
  "paid",
  "succeeded",
  "captured",
  "partially_refunded",
]);

type Num = number | string | null | undefined;

export interface ExportPaymentRow {
  amount?: Num;
  payment_type?: string | null;
  payment_status?: string | null;
  refund_amount?: Num;
}

export type NotCountedReason = "exotiq_charge" | "security_deposit" | "refund" | "not_received" | "refunded" | "no_amount";

/** `reason` is set only when the row is not counted. (A plain shape: the app's non-strict typecheck cannot narrow
 * a union on a true/false tag.) */
export interface IncomeDecision {
  counted: boolean;
  income: number;
  reason?: NotCountedReason;
}

/** Why a listed row is not in the rental income, in words for the CSV and the report. */
export const NOT_COUNTED_LABELS: Record<NotCountedReason, string> = {
  exotiq_charge: "Exotiq charge, not your revenue",
  security_deposit: "Security deposit",
  refund: "Refund",
  not_received: "Not received",
  refunded: "Refunded",
  no_amount: "No amount",
};

/** Why a row adds nothing to rental income, in words ("" when it is counted). */
export const notCountedLabel = (d: IncomeDecision): string => (d.counted || !d.reason ? "" : NOT_COUNTED_LABELS[d.reason]);

const key = (v: string | null | undefined): string => String(v ?? "").trim().toLowerCase();

const cents = (v: Num): number => {
  const n = typeof v === "string" ? parseFloat(v) : Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

export const isExotiqCharge = (p: Pick<ExportPaymentRow, "payment_type"> | null | undefined): boolean =>
  EXOTIQ_CHARGE_TYPES.has(key(p?.payment_type));

/** The operator's own payment rows: everything but the Exotiq charge. */
export const operatorRows = <T extends ExportPaymentRow>(rows: readonly T[] | null | undefined): T[] =>
  (rows ?? []).filter((p) => !isExotiqCharge(p));

/** Whether a payment row is the operator's rental income, and how much of it. */
export function rentalIncome(p: ExportPaymentRow): IncomeDecision {
  const type = key(p.payment_type);
  const no = (reason: NotCountedReason): IncomeDecision => ({ counted: false, income: 0, reason });
  if (EXOTIQ_CHARGE_TYPES.has(type)) return no("exotiq_charge");
  if (SECURITY_DEPOSIT_TYPES.has(type)) return no("security_deposit");
  if (type === "refund") return no("refund");
  if (!RECEIVED_STATUSES.has(key(p.payment_status))) return key(p.payment_status) === "refunded" ? no("refunded") : no("not_received");
  const refunded = Math.max(0, cents(p.refund_amount));
  const kept = cents(p.amount) - refunded;
  if (kept <= 0) return no(refunded > 0 ? "refunded" : "no_amount");
  return { counted: true, income: kept / 100 };
}

/** The rental income in a set of rows (what QuickBooks receives and the report totals). */
export const totalRentalIncome = (rows: readonly ExportPaymentRow[] | null | undefined): number =>
  (rows ?? []).reduce((sum, p) => sum + cents(rentalIncome(p).income), 0) / 100;

// ── Labels ─────────────────────────────────────────────────────────────────────────────────────────────────
// A stored key ("rental", "completed") is never printed as it is.

const sentenceCase = (v: string): string => {
  const words = v.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
};

const TYPE_LABELS: Record<string, string> = {
  rental: "Rental",
  balance: "Balance",
  deposit: "Deposit",
  extension_rental: "Extension rental",
  security_deposit: "Security deposit",
  security_deposit_hold: "Security deposit hold",
  overage_fee: "Overage fee",
  damage_fee: "Damage fee",
  damage: "Damage",
  refund: "Refund",
  fee: "Exotiq charge, not your revenue",
  extension_fees: "Exotiq charge on the extension, not your revenue",
};

const STATUS_LABELS: Record<string, string> = {
  completed: "Completed",
  paid: "Paid",
  succeeded: "Paid",
  captured: "Paid",
  pending: "Pending",
  processing: "Processing",
  requested: "Requested",
  overdue: "Overdue",
  held: "Held",
  failed: "Failed",
  canceled: "Cancelled",
  cancelled: "Cancelled",
  refunded: "Refunded",
  partially_refunded: "Partly refunded",
};

const METHOD_LABELS: Record<string, string> = {
  card: "Card",
  stripe: "Stripe",
  cash: "Cash",
  check: "Check",
  bank_transfer: "Bank transfer",
  zelle: "Zelle",
  venmo: "Venmo",
};

export const paymentTypeLabel = (type: string | null | undefined): string =>
  TYPE_LABELS[key(type)] ?? (sentenceCase(key(type)) || "Payment");

export const paymentStatusLabel = (status: string | null | undefined): string =>
  STATUS_LABELS[key(status)] ?? (sentenceCase(key(status)) || "Pending");

export const paymentMethodLabel = (method: string | null | undefined): string =>
  METHOD_LABELS[key(method)] ?? (sentenceCase(key(method)) || "—");

// ── Dates ──────────────────────────────────────────────────────────────────────────────────────────────────

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The browser side: the dialog's From and To days as instants covering whole days in local time — From at the
 * start of its day, To at the end of its day (as wholeDayRange in src/lib/marginDates.ts does for Margin). A bare
 * To day was compared with `created_at` as that day's midnight, so the last day's payments were left out.
 */
export function exportRange(
  startDay: string | null | undefined,
  endDay: string | null | undefined,
): { start_date?: string; end_date?: string; error?: string } {
  const at = (day: string | null | undefined, endOfDay: boolean): Date | null | "invalid" => {
    if (!day) return null;
    const m = DAY.exec(day.trim());
    if (!m) return "invalid";
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    const date = endOfDay ? new Date(y, mo, d, 23, 59, 59, 999) : new Date(y, mo, d, 0, 0, 0, 0);
    return Number.isNaN(date.getTime()) ? "invalid" : date;
  };
  const start = at(startDay, false);
  const end = at(endDay, true);
  if (start === "invalid") return { error: "The start date is not a date." };
  if (end === "invalid") return { error: "The end date is not a date." };
  if (start && end && start.getTime() > end.getTime()) return { error: "The start date is after the end date." };
  return {
    ...(start ? { start_date: start.toISOString() } : {}),
    ...(end ? { end_date: end.toISOString() } : {}),
  };
}

/**
 * The edge function side: the bounds for `created_at`. The dialog sends instants (see exportRange). A bare day,
 * sent by a dialog older than this change, still covers its whole day (in UTC: the function cannot know the zone).
 */
export function queryBounds(start: unknown, end: unknown): { ok: true; gte?: string; lte?: string } | { ok: false; error: string } {
  const read = (v: unknown, endOfDay: boolean): string | null | "invalid" => {
    if (v == null || v === "") return null;
    if (typeof v !== "string") return "invalid";
    const s = v.trim();
    if (DAY.test(s)) return `${s}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`;
    const t = Date.parse(s);
    return Number.isNaN(t) ? "invalid" : new Date(t).toISOString();
  };
  const gte = read(start, false);
  const lte = read(end, true);
  if (gte === "invalid") return { ok: false, error: "The start date is not a date." };
  if (lte === "invalid") return { ok: false, error: "The end date is not a date." };
  if (gte && lte && gte > lte) return { ok: false, error: "The start date is after the end date." };
  return { ok: true, ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
}

/** A timestamp's calendar day as M/D/YYYY in the operator's time zone (UTC when the zone is missing or unknown). */
export function dayLabel(value: string | null | undefined, timeZone?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const opts: Intl.DateTimeFormatOptions = { year: "numeric", month: "numeric", day: "numeric" };
  try {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: timeZone || "UTC" }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(d);
  }
}

// ── Team ───────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The team whose payments are exported: the team the dialog names, when the caller is an active member of it.
 * A dialog older than this change names none; then it is the caller's first active team, as Vault's history does.
 */
export function exportTeam(
  activeTeamIds: readonly string[],
  requested: unknown,
): { ok: true; teamId: string } | { ok: false; error: string } {
  if (typeof requested === "string" && requested.trim()) {
    return activeTeamIds.includes(requested.trim())
      ? { ok: true, teamId: requested.trim() }
      : { ok: false, error: "You are not a member of this team." };
  }
  return activeTeamIds.length
    ? { ok: true, teamId: activeTeamIds[0] }
    : { ok: false, error: "Join a team to export its payments." };
}

// ── Files ──────────────────────────────────────────────────────────────────────────────────────────────────

interface ExportVehicle {
  name?: string | null;
  make?: string | null;
  model?: string | null;
}

interface ExportBooking {
  customer_name?: string | null;
  customer_email?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  vehicles?: ExportVehicle | ExportVehicle[] | null;
}

export interface ExportPayment extends ExportPaymentRow {
  id: string;
  payment_method?: string | null;
  notes?: string | null;
  created_at?: string | null;
  bookings?: ExportBooking | ExportBooking[] | null;
}

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

export const bookingOf = (p: ExportPayment): ExportBooking | null => one(p.bookings);

export const vehicleOf = (p: ExportPayment): string => {
  const v = one(bookingOf(p)?.vehicles);
  if (!v) return "";
  return [v.make, v.model].filter(Boolean).join(" ") || v.name || "";
};

const money2 = (v: Num): string => (cents(v) / 100).toFixed(2);

const csvCell = (v: unknown): string => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** The CSV: every one of the operator's payment rows (never the Exotiq charge), with what each adds to income. */
export function paymentsCsv(rows: readonly ExportPayment[] | null | undefined, timeZone?: string | null): string {
  const headers = [
    "Date",
    "Transaction ID",
    "Customer Name",
    "Customer Email",
    "Vehicle",
    "Payment Type",
    "Payment Method",
    "Amount",
    "Status",
    "Booking Start",
    "Booking End",
    "Notes",
    "Rental Income",
    "Not Counted Because",
  ];
  const lines = operatorRows(rows).map((p) => {
    const b = bookingOf(p);
    const decision = rentalIncome(p);
    return [
      dayLabel(p.created_at, timeZone),
      p.id,
      b?.customer_name ?? "",
      b?.customer_email ?? "",
      vehicleOf(p),
      p.payment_type ?? "",
      p.payment_method ?? "",
      money2(p.amount),
      p.payment_status ?? "",
      b?.start_date ?? "",
      b?.end_date ?? "",
      String(p.notes ?? "").replace(/,/g, ";").replace(/[\r\n]+/g, " "),
      money2(decision.income),
      notCountedLabel(decision),
    ];
  });
  return [headers.join(","), ...lines.map((cells) => cells.map(csvCell).join(","))].join("\n");
}

const iifText = (v: unknown): string => String(v ?? "").replace(/[\t\r\n]+/g, " ").trim();

/**
 * The QuickBooks IIF file: one Undeposited Funds → Rental Income transaction per row of rental income, for the
 * amount kept. Nothing else is booked (see the rules at the top of this file).
 */
export function paymentsIif(rows: readonly ExportPayment[] | null | undefined, timeZone?: string | null): string {
  const lines = [
    "!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO",
    "!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO",
    "!ENDTRNS",
  ];
  for (const p of rows ?? []) {
    const decision = rentalIncome(p);
    if (!decision.counted) continue;
    const date = dayLabel(p.created_at, timeZone);
    const name = iifText(bookingOf(p)?.customer_name) || "Customer";
    const amount = decision.income.toFixed(2);
    const memo = iifText(p.notes) || paymentTypeLabel(p.payment_type);
    lines.push(`TRNS\tPAYMENT\t${date}\tUndeposited Funds\t${name}\t${amount}\t${memo}`);
    lines.push(`SPL\tPAYMENT\t${date}\tRental Income\t${name}\t-${amount}\t${memo}`);
    lines.push("ENDTRNS");
  }
  return lines.join("\n");
}
