import type {
  Expense,
  FinancialSummary,
  MonthlyRentRecord,
  RentPaymentStatus,
} from '../types/domain';

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function formatPeriodLabel(month: number, year: number): string {
  const name = MONTH_NAMES[month - 1] ?? 'Month';
  return `${name} ${year}`;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}₹${Math.abs(rounded).toLocaleString('en-IN')}`;
}

export function sanitizePositiveAmount(raw: string | number): number {
  const num = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

export interface ComputedRentLine {
  rentDue: number;
  amountCollected: number;
  advanceApplied: number;
  effectiveCollected: number;
  outstandingBalance: number;
  overpaymentAmount: number;
  collectionPct: number;
  paymentStatus: RentPaymentStatus;
}

/**
 * Computes per-property rent metrics safely, supporting partial payments,
 * advance adjustments, and overpayment detection without negative balances.
 */
export function computeRentLine(
  rentDueRaw: number,
  amountCollectedRaw: number,
  advanceAppliedRaw = 0
): ComputedRentLine {
  const rentDue = Math.max(0, Number.isFinite(rentDueRaw) ? rentDueRaw : 0);
  const amountCollected = Math.max(0, Number.isFinite(amountCollectedRaw) ? amountCollectedRaw : 0);
  const advanceApplied = Math.max(0, Number.isFinite(advanceAppliedRaw) ? advanceAppliedRaw : 0);

  const effectiveCollected = amountCollected + advanceApplied;
  const rawBalance = rentDue - effectiveCollected;
  const outstandingBalance = rawBalance > 0 ? Math.round(rawBalance * 100) / 100 : 0;
  const overpaymentAmount = rawBalance < 0 ? Math.round(Math.abs(rawBalance) * 100) / 100 : 0;

  let paymentStatus: RentPaymentStatus = 'Unpaid';
  if (rentDue === 0 && effectiveCollected === 0) {
    paymentStatus = 'Paid';
  } else if (effectiveCollected >= rentDue && rentDue > 0) {
    paymentStatus = 'Paid';
  } else if (effectiveCollected > 0) {
    paymentStatus = 'Partially Paid';
  }

  const collectionPct =
    rentDue > 0 ? Math.min(100, Math.round((effectiveCollected / rentDue) * 100)) : 0;

  return {
    rentDue,
    amountCollected,
    advanceApplied,
    effectiveCollected,
    outstandingBalance,
    overpaymentAmount,
    collectionPct,
    paymentStatus,
  };
}

/**
 * Official financial formulas (Section 8):
 * - Rent Collected = Sum of all payments received during the reporting month
 * - Rent Due = Sum of monthly rent due across applicable properties
 * - Outstanding Rent = Rent Due - Rent Collected (subject to advance payments)
 * - Total Expenses = Sum of expenses marked as Paid
 * - Management Fee = Amount manually entered by the administrator
 * - Owner Payout = Rent Collected - Total Expenses - Management Fee
 * - Collection Percentage = (Rent Collected / Rent Due) * 100
 */
export function calculateFinancialSummary(
  rentRecords: Pick<MonthlyRentRecord, 'rent_due' | 'amount_collected' | 'advance_applied'>[],
  expenses: Pick<Expense, 'amount' | 'payment_status'>[],
  managementFeeRaw: number
): FinancialSummary {
  const totalRentDue = rentRecords.reduce(
    (sum, r) => sum + Math.max(0, Number(r.rent_due) || 0),
    0
  );
  const totalRentCollected = rentRecords.reduce(
    (sum, r) => sum + Math.max(0, Number(r.amount_collected) || 0),
    0
  );
  const totalAdvanceApplied = rentRecords.reduce(
    (sum, r) => sum + Math.max(0, Number(r.advance_applied) || 0),
    0
  );

  let totalOutstandingRent = 0;
  let totalOverpayment = 0;
  for (const r of rentRecords) {
    const line = computeRentLine(r.rent_due, r.amount_collected, r.advance_applied);
    totalOutstandingRent += line.outstandingBalance;
    totalOverpayment += line.overpaymentAmount;
  }

  const paidExpenses = expenses.filter((e) => e.payment_status === 'Paid');
  const pendingExpenses = expenses.filter((e) => e.payment_status !== 'Paid');

  const totalPaidExpenses = paidExpenses.reduce(
    (sum, e) => sum + Math.max(0, Number(e.amount) || 0),
    0
  );
  const totalPendingExpenses = pendingExpenses.reduce(
    (sum, e) => sum + Math.max(0, Number(e.amount) || 0),
    0
  );

  const managementFee = Math.max(0, Number.isFinite(managementFeeRaw) ? managementFeeRaw : 0);
  const ownerPayout = totalRentCollected - totalPaidExpenses - managementFee;
  const collectionPercentage =
    totalRentDue > 0 ? Math.round((totalRentCollected / totalRentDue) * 100) : 0;

  return {
    totalRentDue,
    totalRentCollected,
    totalAdvanceApplied,
    totalOutstandingRent,
    totalOverpayment,
    totalPaidExpenses,
    totalPendingExpenses,
    paidExpenseCount: paidExpenses.length,
    totalExpenseCount: expenses.length,
    managementFee,
    ownerPayout,
    collectionPercentage,
  };
}

export function buildReportFilename(customerName: string, month: number, year: number): string {
  const cleanName = customerName
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const monthName = MONTH_NAMES[month - 1] ?? `Month_${month}`;
  return `${cleanName || 'Owner'}_${monthName}_${year}_Dashboard.pdf`;
}

export function getPreviousMonthYear(month: number, year: number): { month: number; year: number } {
  if (month === 1) return { month: 12, year: year - 1 };
  return { month: month - 1, year };
}
