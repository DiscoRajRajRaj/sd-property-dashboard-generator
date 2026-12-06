import { describe, expect, it } from 'vitest';
import {
  buildReportFilename,
  calculateFinancialSummary,
  computeRentLine,
  formatINR,
  getPreviousMonthYear,
  sanitizePositiveAmount,
} from '../utils/financials';

describe('Financial calculations & Indian Rupee formatting', () => {
  it('computes Ravi Kumar November 2026 sample accurately with manual management fee', () => {
    const rentRecords = [
      { rent_due: 24000, amount_collected: 24000, advance_applied: 0 },
      { rent_due: 65000, amount_collected: 65000, advance_applied: 0 },
      { rent_due: 32000, amount_collected: 16000, advance_applied: 0 },
    ];
    const expenses = [
      { amount: 3800, payment_status: 'Paid' as const },
      { amount: 4500, payment_status: 'Paid' as const },
      { amount: 7200, payment_status: 'Paid' as const },
      { amount: 5000, payment_status: 'Pending' as const }, // pending must not reduce owner payout
    ];
    const manualFee = 8400;

    const summary = calculateFinancialSummary(rentRecords, expenses, manualFee);
    expect(summary.totalRentDue).toBe(121000);
    expect(summary.totalRentCollected).toBe(105000);
    expect(summary.totalOutstandingRent).toBe(16000);
    expect(summary.totalPaidExpenses).toBe(15500);
    expect(summary.totalPendingExpenses).toBe(5000);
    expect(summary.managementFee).toBe(8400);
    expect(summary.ownerPayout).toBe(105000 - 15500 - 8400);
    expect(summary.collectionPercentage).toBe(87);
  });

  it('handles advance payments and overpayments cleanly without negative outstanding', () => {
    const partialWithAdvance = computeRentLine(32000, 16000, 16000);
    expect(partialWithAdvance.outstandingBalance).toBe(0);
    expect(partialWithAdvance.overpaymentAmount).toBe(0);
    expect(partialWithAdvance.paymentStatus).toBe('Paid');
    expect(partialWithAdvance.collectionPct).toBe(100);

    const overpaid = computeRentLine(24000, 30000, 0);
    expect(overpaid.outstandingBalance).toBe(0);
    expect(overpaid.overpaymentAmount).toBe(6000);
    expect(overpaid.paymentStatus).toBe('Paid');
    expect(overpaid.collectionPct).toBe(100);
  });

  it('prevents negative or invalid financial inputs', () => {
    expect(sanitizePositiveAmount('-500')).toBe(0);
    expect(sanitizePositiveAmount('abc')).toBe(0);
    expect(sanitizePositiveAmount('₹12,450.50')).toBe(12450.5);
  });

  it('formats amounts in Indian Rupee en-IN locale', () => {
    expect(formatINR(121000)).toBe('₹1,21,000');
    expect(formatINR(-4500)).toBe('-₹4,500');
  });

  it('builds clean descriptive PDF filenames and previous month lookup', () => {
    expect(buildReportFilename('Ravi Kumar', 12, 2026)).toBe('Ravi_Kumar_December_2026_Dashboard.pdf');
    expect(getPreviousMonthYear(1, 2026)).toEqual({ month: 12, year: 2025 });
    expect(getPreviousMonthYear(11, 2026)).toEqual({ month: 10, year: 2026 });
  });
});
