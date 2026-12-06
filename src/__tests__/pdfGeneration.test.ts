import { describe, expect, it } from 'vitest';
import { buildReportHtml } from '../../server/reportHtml.mjs';
import { SAMPLE_SEED_DATA } from '../lib/demoSeed';
import { calculateFinancialSummary, computeRentLine } from '../utils/financials';
import type { ReportSnapshot } from '../types/domain';

describe('SD Consulting Report HTML & PDF Snapshot Rendering', () => {
  it('renders all 8 dashboard sections with SD Consulting branding and manual fee', () => {
    const ravi = SAMPLE_SEED_DATA.customers[0];
    const novStmt = SAMPLE_SEED_DATA.statements[1];
    const props = SAMPLE_SEED_DATA.properties.filter((p) => p.customer_id === ravi.id);
    const propMap = new Map(props.map((p) => [p.id, p]));
    const rentRecords = SAMPLE_SEED_DATA.rentRecords.filter((r) => r.statement_id === novStmt.id);
    const expenses = SAMPLE_SEED_DATA.expenses.filter((e) => e.statement_id === novStmt.id);
    const maint = SAMPLE_SEED_DATA.maintenanceRequests.filter((m) => m.statement_id === novStmt.id);
    const actions = SAMPLE_SEED_DATA.actionItems.filter((a) => a.statement_id === novStmt.id);

    const snapshot: ReportSnapshot = {
      customer: ravi,
      statement: novStmt,
      properties: rentRecords.map((r) => {
        const c = computeRentLine(r.rent_due, r.amount_collected, r.advance_applied);
        return {
          property_id: r.property_id,
          property_name: propMap.get(r.property_id)!.name,
          property_address: propMap.get(r.property_id)!.address,
          tenant_name: r.tenant_name_snapshot,
          rent_due: c.rentDue,
          amount_collected: c.amountCollected,
          advance_applied: c.advanceApplied,
          outstanding_balance: c.outstandingBalance,
          overpayment_amount: c.overpaymentAmount,
          collection_pct: c.collectionPct,
          payment_status: c.paymentStatus,
        };
      }),
      expenses: expenses.map((e) => ({
        id: e.id,
        property_id: e.property_id,
        property_name: propMap.get(e.property_id)!.name,
        description: e.description,
        amount: e.amount,
        expense_date: e.expense_date,
        category: e.category,
        payment_status: e.payment_status,
      })),
      maintenance_requests: maint.map((m) => ({
        id: m.id,
        property_id: m.property_id,
        property_name: propMap.get(m.property_id)!.name,
        issue_description: m.issue_description,
        current_status: m.current_status,
        estimated_cost: m.estimated_cost,
        actual_cost: m.actual_cost,
        completion_date: m.completion_date,
        notes: m.notes,
      })),
      action_items: actions.map((a) => ({
        id: a.id,
        property_id: a.property_id,
        property_name: a.property_id ? propMap.get(a.property_id)?.name ?? null : null,
        description: a.description,
        button_label: a.button_label,
        status: a.status,
        due_date: a.due_date,
      })),
      financials: calculateFinancialSummary(rentRecords, expenses, novStmt.management_fee),
      generated_at: '2026-12-05T08:00:00.000Z',
    };

    const html = buildReportHtml(snapshot);
    expect(html).toContain('#173F35');
    expect(html).toContain('#F4F0E6');
    expect(html).toContain('#A77B4F');
    expect(html).toContain('Hello, Ravi');
    expect(html).toContain('November 2026');
    expect(html).toContain('₹1,05,000');
    expect(html).toContain('₹15,500');
    expect(html).toContain('₹8,400');
    expect(html).toContain('₹81,100');
    expect(html).toContain('Needs your action');
    expect(html).toContain('Maintenance requests');
    expect(html).toContain('Rent by property');
    expect(html).toContain('Expenses this month');
    expect(html).toContain('Additional Notes &amp; Advisory Remarks');
    expect(html).toContain('SD Consulting');
  });
});
