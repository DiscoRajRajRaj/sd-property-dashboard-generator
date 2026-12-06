import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  Plus,
  Receipt,
  Save,
  Trash2,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  calculateFinancialSummary,
  computeRentLine,
  formatINR,
  formatPeriodLabel,
  MONTH_NAMES,
  sanitizePositiveAmount,
} from '../utils/financials';
import type {
  Customer,
  Expense,
  MaintenanceRequest,
  MonthlyRentRecord,
  Property,
  StatementBundle,
} from '../types/domain';
import { ConfirmDialog } from './ConfirmDialog';

interface CreateDashboardPageProps {
  customers: Customer[];
  properties: Property[];
  selectedCustomerId: string;
  selectedMonth: number;
  selectedYear: number;
  onSelectTarget: (customerId: string, month: number, year: number) => void;
  service: import('../services/dataService').DashboardDataService;
  onRefreshPortfolio: () => Promise<void>;
  onOpenPreview: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function CreateDashboardPage({
  customers,
  properties,
  selectedCustomerId,
  selectedMonth,
  selectedYear,
  onSelectTarget,
  service,
  onRefreshPortfolio,
  onOpenPreview,
  onToast,
}: CreateDashboardPageProps) {
  const [bundle, setBundle] = useState<StatementBundle | null>(null);
  const [loading, setLoading] = useState(false);

  // Management fee & notes local controlled inputs for smooth typing
  const [feeInput, setFeeInput] = useState('0');
  const [notesInput, setNotesInput] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Payment transaction modal/panel
  const [activePaymentRecord, setActivePaymentRecord] = useState<MonthlyRentRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState('');
  const [payMode, setPayMode] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [payIsAdvance, setPayIsAdvance] = useState(false);
  const [payNotes, setPayNotes] = useState('');

  // Expense form
  const [expPropId, setExpPropId] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState('');
  const [expCat, setExpCat] = useState('Repairs');
  const [expStatus, setExpStatus] = useState<'Paid' | 'Pending'>('Paid');
  const [expRecurring, setExpRecurring] = useState(false);
  const [expFile, setExpFile] = useState<File | null>(null);

  // Maintenance form
  const [maintPropId, setMaintPropId] = useState('');
  const [maintIssue, setMaintIssue] = useState('');
  const [maintStatus, setMaintStatus] = useState('Open');
  const [maintEst, setMaintEst] = useState('');
  const [maintActual, setMaintActual] = useState('');
  const [maintDate, setMaintDate] = useState('');
  const [maintNotes, setMaintNotes] = useState('');

  // Action item form
  const [actDesc, setActDesc] = useState('');
  const [actLabel, setActLabel] = useState('Approve');
  const [actPropId, setActPropId] = useState('');
  const [actDue, setActDue] = useState('');

  // Confirm delete
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'expense' | 'maintenance' | 'action' | 'payment';
    id: string;
    extraId?: string;
    label: string;
  } | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const customerProps = useMemo(
    () => properties.filter((p) => p.customer_id === selectedCustomerId),
    [properties, selectedCustomerId]
  );

  const propMap = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);

  async function loadBundle() {
    if (!selectedCustomerId) {
      setBundle(null);
      return;
    }
    setLoading(true);
    try {
      const b = await service.getOrCreateStatementBundle(
        selectedCustomerId,
        selectedMonth,
        selectedYear
      );
      setBundle(b);
      setFeeInput(String(b.statement.management_fee ?? 0));
      setNotesInput(b.statement.additional_notes ?? '');
      const defaultDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-15`;
      setExpDate(defaultDate);
      setPayDate(defaultDate);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load monthly statement');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBundle();
  }, [selectedCustomerId, selectedMonth, selectedYear]);

  useEffect(() => {
    if (customerProps.length > 0) {
      setExpPropId((prev) => (customerProps.some((p) => p.id === prev) ? prev : customerProps[0].id));
      setMaintPropId((prev) => (customerProps.some((p) => p.id === prev) ? prev : customerProps[0].id));
    } else {
      setExpPropId('');
      setMaintPropId('');
    }
  }, [customerProps]);

  const liveFinancials = useMemo(() => {
    if (!bundle) return null;
    return calculateFinancialSummary(
      bundle.rentRecords,
      bundle.expenses,
      sanitizePositiveAmount(feeInput)
    );
  }, [bundle, feeInput]);

  async function handleSaveMeta(nextStatus?: 'draft' | 'finalized') {
    if (!bundle) return;
    setSavingMeta(true);
    try {
      const fee = sanitizePositiveAmount(feeInput);
      await service.updateStatementMeta(bundle.statement.id, {
        management_fee: fee,
        additional_notes: notesInput,
        ...(nextStatus ? { status: nextStatus } : {}),
      });
      await loadBundle();
      await onRefreshPortfolio();
      onToast(
        'success',
        nextStatus === 'finalized'
          ? `Statement marked finalized for ${formatPeriodLabel(selectedMonth, selectedYear)}.`
          : 'Management fee & notes saved.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save statement details');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleDuplicatePrevious() {
    if (!selectedCustomerId) return;
    setBusyAction(true);
    try {
      const res = await service.duplicateFromPreviousMonth(
        selectedCustomerId,
        selectedMonth,
        selectedYear
      );
      await loadBundle();
      await onRefreshPortfolio();
      onToast(
        'success',
        `Copied ${res.copiedRecurringExpenses} recurring expense(s) and ${res.carriedPendingActions} pending action(s) from previous month.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Duplicate previous month failed');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDirectRentEdit(
    rec: MonthlyRentRecord,
    field: 'rent_due' | 'amount_collected' | 'advance_applied' | 'tenant_name_snapshot',
    value: string
  ) {
    try {
      if (field === 'tenant_name_snapshot') {
        await service.updateRentRecordDirect(rec.id, { tenant_name_snapshot: value });
      } else {
        const amt = sanitizePositiveAmount(value);
        await service.updateRentRecordDirect(rec.id, { [field]: amt });
      }
      await loadBundle();
      await onRefreshPortfolio();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update rent row');
    }
  }

  async function handleAddPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activePaymentRecord || !bundle) return;
    const amt = sanitizePositiveAmount(payAmount);
    if (amt <= 0) {
      onToast('error', 'Payment amount must be greater than ₹0.');
      return;
    }
    setBusyAction(true);
    try {
      await service.addRentPayment({
        rent_record_id: activePaymentRecord.id,
        statement_id: bundle.statement.id,
        customer_id: bundle.statement.customer_id,
        property_id: activePaymentRecord.property_id,
        amount: amt,
        payment_date: payDate || new Date().toISOString().slice(0, 10),
        payment_mode: payMode,
        reference_no: payRef,
        is_advance_adjustment: payIsAdvance,
        notes: payNotes,
      });
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      setPayIsAdvance(false);
      await loadBundle();
      await onRefreshPortfolio();
      onToast('success', `Recorded ${formatINR(amt)} payment transaction.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle || !expPropId || !expDesc.trim()) return;
    const amt = sanitizePositiveAmount(expAmount);
    setBusyAction(true);
    try {
      const created = await service.addExpense({
        statement_id: bundle.statement.id,
        customer_id: bundle.statement.customer_id,
        property_id: expPropId,
        description: expDesc.trim(),
        amount: amt,
        expense_date: expDate || new Date().toISOString().slice(0, 10),
        category: expCat,
        payment_status: expStatus,
        is_recurring: expRecurring,
      });
      if (expFile) {
        await service.uploadDocument({
          customer_id: bundle.statement.customer_id,
          property_id: expPropId,
          statement_id: bundle.statement.id,
          expense_id: created.id,
          document_type: 'Expense Receipt',
          file: expFile,
          notes: `Receipt for ${expDesc.trim()}`,
        });
      }
      setExpDesc('');
      setExpAmount('');
      setExpRecurring(false);
      setExpFile(null);
      await loadBundle();
      await onRefreshPortfolio();
      onToast('success', `Added expense "${created.description}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add expense');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleExpenseStatus(exp: Expense) {
    if (!bundle) return;
    const nextStatus = exp.payment_status === 'Paid' ? 'Pending' : 'Paid';
    try {
      await service.updateExpense(exp.id, bundle.statement.id, { payment_status: nextStatus });
      await loadBundle();
      await onRefreshPortfolio();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update expense status');
    }
  }

  async function handleAddMaintenance(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle || !maintPropId || !maintIssue.trim()) return;
    setBusyAction(true);
    try {
      await service.addMaintenanceRequest({
        statement_id: bundle.statement.id,
        customer_id: bundle.statement.customer_id,
        property_id: maintPropId,
        issue_description: maintIssue.trim(),
        current_status: maintStatus.trim() || 'Open',
        estimated_cost: maintEst ? sanitizePositiveAmount(maintEst) : null,
        actual_cost: maintActual ? sanitizePositiveAmount(maintActual) : null,
        completion_date: maintDate || null,
        notes: maintNotes.trim(),
      });
      setMaintIssue('');
      setMaintStatus('Open');
      setMaintEst('');
      setMaintActual('');
      setMaintDate('');
      setMaintNotes('');
      await loadBundle();
      await onRefreshPortfolio();
      onToast('success', 'Maintenance request added.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add maintenance request');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleUpdateMaintenanceStatus(m: MaintenanceRequest, nextStatus: string) {
    try {
      await service.updateMaintenanceRequest(m.id, { current_status: nextStatus });
      await loadBundle();
      await onRefreshPortfolio();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update maintenance status');
    }
  }

  async function handleAddAction(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle || !actDesc.trim()) return;
    setBusyAction(true);
    try {
      await service.addActionItem({
        statement_id: bundle.statement.id,
        customer_id: bundle.statement.customer_id,
        property_id: actPropId || null,
        description: actDesc.trim(),
        button_label: actLabel.trim() || 'Approve',
        due_date: actDue || null,
      });
      setActDesc('');
      setActLabel('Approve');
      setActDue('');
      await loadBundle();
      await onRefreshPortfolio();
      onToast('success', 'Action item added.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add action item');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleAction(id: string, current: 'pending' | 'completed') {
    try {
      await service.toggleActionItemStatus(id, current === 'pending' ? 'completed' : 'pending');
      await loadBundle();
      await onRefreshPortfolio();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to toggle action item');
    }
  }

  async function executeConfirmedDelete() {
    if (!confirmDelete || !bundle) return;
    setBusyAction(true);
    try {
      if (confirmDelete.kind === 'expense') {
        await service.deleteExpense(confirmDelete.id, bundle.statement.id);
      } else if (confirmDelete.kind === 'maintenance') {
        await service.deleteMaintenanceRequest(confirmDelete.id);
      } else if (confirmDelete.kind === 'action') {
        await service.deleteActionItem(confirmDelete.id);
      } else if (confirmDelete.kind === 'payment' && confirmDelete.extraId) {
        await service.deleteRentPayment(confirmDelete.id, confirmDelete.extraId);
      }
      setConfirmDelete(null);
      await loadBundle();
      await onRefreshPortfolio();
      onToast('success', `Removed "${confirmDelete.label}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyAction(false);
    }
  }

  const years = [2024, 2025, 2026, 2027, 2028];

  return (
    <div className="space-y-6">
      {/* Header & Customer/Month Selection Bar */}
      <div className="sd-card-accent p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sd-bronze">
              Monthly Statement Ledger
            </div>
            <h1 className="mt-0.5 font-display text-2xl font-bold text-sd-forest">
              Create Monthly Dashboard
            </h1>
            <p className="mt-0.5 text-sm text-sd-muted">
              Select a customer and reporting period. Property and tenant records load automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="cd-customer" className="mb-1 block text-xs font-semibold text-sd-forest">
                Customer
              </label>
              <select
                id="cd-customer"
                className="sd-input min-w-[210px]"
                value={selectedCustomerId}
                onChange={(e) => onSelectTarget(e.target.value, selectedMonth, selectedYear)}
              >
                {customers.length === 0 && <option value="">No customers yet</option>}
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.customer_code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cd-month" className="mb-1 block text-xs font-semibold text-sd-forest">
                Month
              </label>
              <select
                id="cd-month"
                className="sd-input"
                value={selectedMonth}
                onChange={(e) => onSelectTarget(selectedCustomerId, Number(e.target.value), selectedYear)}
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cd-year" className="mb-1 block text-xs font-semibold text-sd-forest">
                Year
              </label>
              <select
                id="cd-year"
                className="sd-input"
                value={selectedYear}
                onChange={(e) => onSelectTarget(selectedCustomerId, selectedMonth, Number(e.target.value))}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Action Toolbar */}
        {bundle && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-sd-ivory pt-4">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span
                className={`sd-stamp ${
                  bundle.statement.status === 'finalized'
                    ? 'border-[#173F35] bg-[#EDF5F1] text-sd-forest'
                    : 'border-[#A77B4F] bg-sd-bronze-soft text-[#7C552C]'
                }`}
              >
                {bundle.statement.status === 'finalized' ? 'Finalized' : 'Draft'}
              </span>
              <span className="text-sd-muted">
                Period: <strong className="text-sd-forest">{bundle.statement.period_label}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={handleDuplicatePrevious}
                className="sd-btn-secondary text-xs"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Duplicate Previous Month
              </button>
              <button
                type="button"
                onClick={() => handleSaveMeta(bundle.statement.status === 'finalized' ? 'draft' : 'finalized')}
                className="sd-btn-secondary text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {bundle.statement.status === 'finalized' ? 'Reopen as Draft' : 'Mark Finalized'}
              </button>
              <button type="button" onClick={onOpenPreview} className="sd-btn-primary text-xs">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Preview Dashboard &amp; Export PDF
              </button>
            </div>
          </div>
        )}
      </div>

      {!selectedCustomerId ? (
        <div className="sd-card p-8 text-center text-sm text-sd-muted">
          Create a customer first in the <strong>Customers</strong> tab before preparing a monthly dashboard.
        </div>
      ) : loading || !bundle || !liveFinancials ? (
        <div className="sd-card p-8 text-center text-sm text-sd-muted">
          Loading {formatPeriodLabel(selectedMonth, selectedYear)} records…
        </div>
      ) : (
        <>
          {/* Sticky Live Financial Telemetry Ribbon (stays visible while scrolling sections) */}
          <div className="sticky top-[52px] z-10 grid border border-sd-forest bg-white shadow-[0_6px_18px_rgba(23,63,53,0.1)] sm:grid-cols-2 lg:top-[48px] lg:grid-cols-4 lg:divide-x lg:divide-sd-border">
            <div className="border-b border-sd-border p-4 lg:border-b-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sd-muted">
                Rent Collected
              </div>
              <div className="tabular-nums mt-1 font-display text-2xl font-bold text-sd-forest">
                {formatINR(liveFinancials.totalRentCollected)}
              </div>
              <div className="mt-1 text-xs text-sd-muted">
                {liveFinancials.collectionPercentage}% of {formatINR(liveFinancials.totalRentDue)} due
                {liveFinancials.totalOutstandingRent > 0
                  ? ` · ${formatINR(liveFinancials.totalOutstandingRent)} due`
                  : ''}
              </div>
            </div>
            <div className="border-b border-sd-border p-4 lg:border-b-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sd-muted">
                Total Paid Expenses
              </div>
              <div className="tabular-nums mt-1 font-display text-2xl font-bold text-sd-ink">
                {formatINR(liveFinancials.totalPaidExpenses)}
              </div>
              <div className="mt-1 text-xs text-sd-muted">
                {liveFinancials.paidExpenseCount} paid · {formatINR(liveFinancials.totalPendingExpenses)} pending
              </div>
            </div>
            <div className="border-b border-sd-border p-4 sm:border-b-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sd-muted">
                Manual Management Fee
              </div>
              <div className="tabular-nums mt-1 font-display text-2xl font-bold text-sd-ink">
                {formatINR(liveFinancials.managementFee)}
              </div>
              <div className="mt-1 text-xs text-sd-muted">Independently configured below</div>
            </div>
            <div className="bg-sd-ivory-soft p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sd-forest">
                Owner Payout
              </div>
              <div className="tabular-nums mt-1 font-display text-2xl font-bold text-sd-forest">
                {formatINR(liveFinancials.ownerPayout)}
              </div>
              <div className="mt-1 text-xs text-sd-muted">Collected − Paid Expenses − Fee</div>
            </div>
          </div>

          {/* SECTION 1: RENT COLLECTION */}
          <section className="sd-card sd-scroll-reveal p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-sd-forest">
                  1. Rent Collection
                </h2>
                <p className="text-xs text-sd-muted">
                  Edit amounts directly, click <strong>Full Paid</strong> for 1-click settlement, or
                  open <strong>Payments</strong> to log partial installments.
                </p>
              </div>
              <div className="min-w-[220px]">
                <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-sd-forest">
                  <span>Collection Pulse</span>
                  <span className="tabular-nums">{liveFinancials.collectionPercentage}%</span>
                </div>
                <div className="h-2.5 w-full border border-sd-border bg-sd-ivory">
                  <div
                    className="h-full bg-sd-forest transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, liveFinancials.collectionPercentage))}%` }}
                  />
                </div>
              </div>
            </div>

            {bundle.rentRecords.length === 0 ? (
              <p className="text-sm text-sd-muted">
                No active properties found for this customer. Add properties in the Customers section.
              </p>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Monthly rent collection table">
                <table className="w-full min-w-[760px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-sd-border bg-sd-ivory-soft text-left text-xs font-semibold text-sd-forest">
                      <th className="px-3 py-2.5">Property</th>
                      <th className="px-3 py-2.5">Tenant</th>
                      <th className="px-3 py-2.5">Rent Due (₹)</th>
                      <th className="px-3 py-2.5">Collected (₹)</th>
                      <th className="px-3 py-2.5">Advance Adj. (₹)</th>
                      <th className="px-3 py-2.5">Outstanding</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Transactions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sd-ivory">
                    {bundle.rentRecords.map((rec) => {
                      const prop = propMap.get(rec.property_id);
                      const computed = computeRentLine(
                        rec.rent_due,
                        rec.amount_collected,
                        rec.advance_applied
                      );
                      const txCount = bundle.rentPayments.filter(
                        (p) => p.rent_record_id === rec.id
                      ).length;

                      const statusCls =
                        computed.paymentStatus === 'Paid'
                          ? 'bg-[#EDF5F1] text-sd-forest border-[#BDD9CC]'
                          : computed.paymentStatus === 'Partially Paid'
                            ? 'bg-[#FBF4EA] text-[#8B5E2B] border-[#E8CFAF]'
                            : 'bg-[#FDF0F0] text-[#8E2A2B] border-[#E7BABA]';

                      return (
                        <tr key={rec.id} className="hover:bg-sd-ivory-soft/50">
                          <th scope="row" className="px-3 py-2.5 text-left font-semibold text-sd-forest">
                            {prop?.name ?? 'Property'}
                          </th>
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              aria-label={`Tenant for ${prop?.name ?? 'property'}`}
                              className="sd-input py-1.5 text-xs"
                              defaultValue={rec.tenant_name_snapshot}
                              onBlur={(e) => {
                                if (e.target.value !== rec.tenant_name_snapshot) {
                                  void handleDirectRentEdit(rec, 'tenant_name_snapshot', e.target.value);
                                }
                              }}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              aria-label={`Rent due for ${prop?.name ?? 'property'}`}
                              className="sd-input w-28 py-1.5 text-xs"
                              defaultValue={rec.rent_due}
                              onBlur={(e) => {
                                if (Number(e.target.value) !== rec.rent_due) {
                                  void handleDirectRentEdit(rec, 'rent_due', e.target.value);
                                }
                              }}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              aria-label={`Amount collected for ${prop?.name ?? 'property'}`}
                              className="sd-input w-28 py-1.5 text-xs"
                              defaultValue={rec.amount_collected}
                              onBlur={(e) => {
                                if (Number(e.target.value) !== rec.amount_collected) {
                                  void handleDirectRentEdit(rec, 'amount_collected', e.target.value);
                                }
                              }}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              aria-label={`Advance applied for ${prop?.name ?? 'property'}`}
                              className="sd-input w-24 py-1.5 text-xs"
                              defaultValue={rec.advance_applied}
                              onBlur={(e) => {
                                if (Number(e.target.value) !== rec.advance_applied) {
                                  void handleDirectRentEdit(rec, 'advance_applied', e.target.value);
                                }
                              }}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-xs font-semibold">
                            {computed.overpaymentAmount > 0 ? (
                              <span className="text-sd-forest">
                                +{formatINR(computed.overpaymentAmount)} overpaid
                              </span>
                            ) : (
                              formatINR(computed.outstandingBalance)
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`sd-stamp ${statusCls}`}>{computed.paymentStatus}</span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {computed.outstandingBalance > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDirectRentEdit(
                                      rec,
                                      'amount_collected',
                                      String(Math.max(0, rec.rent_due - rec.advance_applied))
                                    )
                                  }
                                  className="border border-sd-forest bg-sd-forest px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-sd-ivory hover:bg-sd-forest-light"
                                >
                                  Full Paid
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setActivePaymentRecord(rec)}
                                className="sd-btn-secondary px-2.5 py-1 text-xs"
                              >
                                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                                Payments ({txCount})
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Payment Transactions Drawer */}
            {activePaymentRecord && (
              <div className="mt-4 rounded-xl border border-sd-bronze bg-sd-ivory-soft p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-sd-forest">
                    Rent Payment Transactions · {propMap.get(activePaymentRecord.property_id)?.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActivePaymentRecord(null)}
                    className="text-xs font-medium text-sd-muted hover:text-sd-forest"
                  >
                    Close
                  </button>
                </div>

                {/* Existing payments list */}
                <div className="mb-4 space-y-2">
                  {bundle.rentPayments.filter((p) => p.rent_record_id === activePaymentRecord.id).length ===
                  0 ? (
                    <p className="text-xs text-sd-muted">
                      No itemized transactions logged yet for this property this month.
                    </p>
                  ) : (
                    bundle.rentPayments
                      .filter((p) => p.rent_record_id === activePaymentRecord.id)
                      .map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sd-border bg-white px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-sd-forest">{formatINR(p.amount)}</span>{' '}
                            · {p.payment_date} · {p.payment_mode}
                            {p.reference_no ? ` · Ref: ${p.reference_no}` : ''}
                            {p.is_advance_adjustment && (
                              <span className="ml-2 rounded bg-sd-bronze-soft px-1.5 py-0.5 text-[10px] font-semibold text-sd-forest">
                                Advance Adjustment
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'payment',
                                id: p.id,
                                extraId: activePaymentRecord.id,
                                label: `${formatINR(p.amount)} payment`,
                              })
                            }
                            className="text-[#8E2A2B] hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      ))
                  )}
                </div>

                <form onSubmit={handleAddPayment} className="grid gap-3 sm:grid-cols-5">
                  <div>
                    <label htmlFor="pay-amt" className="mb-1 block text-[11px] font-semibold text-sd-forest">
                      Amount (₹) *
                    </label>
                    <input
                      id="pay-amt"
                      type="number"
                      min="1"
                      step="1"
                      required
                      className="sd-input text-xs"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-date" className="mb-1 block text-[11px] font-semibold text-sd-forest">
                      Date
                    </label>
                    <input
                      id="pay-date"
                      type="date"
                      className="sd-input text-xs"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-mode" className="mb-1 block text-[11px] font-semibold text-sd-forest">
                      Mode
                    </label>
                    <select
                      id="pay-mode"
                      className="sd-input text-xs"
                      value={payMode}
                      onChange={(e) => setPayMode(e.target.value)}
                    >
                      <option>UPI</option>
                      <option>NEFT</option>
                      <option>Bank Transfer</option>
                      <option>Cheque</option>
                      <option>Cash</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pay-ref" className="mb-1 block text-[11px] font-semibold text-sd-forest">
                      Reference / Notes
                    </label>
                    <input
                      id="pay-ref"
                      className="sd-input text-xs"
                      placeholder="UTR / Ref"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-1.5">
                    <label className="flex items-center gap-1.5 text-[11px] text-sd-forest">
                      <input
                        type="checkbox"
                        checked={payIsAdvance}
                        onChange={(e) => setPayIsAdvance(e.target.checked)}
                        className="accent-sd-forest"
                      />
                      Advance Adj.
                    </label>
                    <button type="submit" disabled={busyAction} className="sd-btn-primary py-1.5 text-xs">
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Payment
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>

          {/* SECTION 2: EXPENSES */}
          <section className="sd-card sd-scroll-reveal p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-sd-forest">2. Expenses</h2>
                <p className="text-xs text-sd-muted">
                  Only expenses marked <strong>Paid</strong> are deducted from the monthly owner payout.
                </p>
              </div>
              <div className="rounded-lg bg-sd-ivory-soft px-3 py-1.5 text-xs font-semibold text-sd-forest">
                Total Paid Expenses: {formatINR(liveFinancials.totalPaidExpenses)}
              </div>
            </div>

            <form
              onSubmit={handleAddExpense}
              className="mb-4 grid gap-3 rounded-xl border border-sd-border bg-sd-ivory-soft p-4 sm:grid-cols-6"
            >
              <div className="sm:col-span-2">
                <label htmlFor="exp-prop" className="mb-1 block text-xs font-semibold text-sd-forest">
                  Property *
                </label>
                <select
                  id="exp-prop"
                  required
                  className="sd-input text-xs"
                  value={expPropId}
                  onChange={(e) => setExpPropId(e.target.value)}
                >
                  {customerProps.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="exp-desc" className="mb-1 block text-xs font-semibold text-sd-forest">
                  Expense Description *
                </label>
                <input
                  id="exp-desc"
                  required
                  className="sd-input text-xs"
                  placeholder="e.g. Water heater repair"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="exp-amt" className="mb-1 block text-xs font-semibold text-sd-forest">
                  Amount (₹) *
                </label>
                <input
                  id="exp-amt"
                  type="number"
                  min="0"
                  step="1"
                  required
                  className="sd-input text-xs"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="exp-date" className="mb-1 block text-xs font-semibold text-sd-forest">
                  Date
                </label>
                <input
                  id="exp-date"
                  type="date"
                  className="sd-input text-xs"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="exp-cat" className="mb-1 block text-xs font-semibold text-sd-forest">
                  Category
                </label>
                <select
                  id="exp-cat"
                  className="sd-input text-xs"
                  value={expCat}
                  onChange={(e) => setExpCat(e.target.value)}
                >
                  <option>Repairs</option>
                  <option>Society Charges</option>
                  <option>Plumbing &amp; Appliances</option>
                  <option>Upkeep</option>
                  <option>Painting</option>
                  <option>Property Tax</option>
                  <option>Utilities</option>
                  <option>Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="exp-status" className="mb-1 block text-xs font-semibold text-sd-forest">
                  Payment Status
                </label>
                <select
                  id="exp-status"
                  className="sd-input text-xs"
                  value={expStatus}
                  onChange={(e) => setExpStatus(e.target.value as 'Paid' | 'Pending')}
                >
                  <option value="Paid">Paid</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="exp-file" className="mb-1 block text-xs font-semibold text-sd-forest">
                  Optional Receipt
                </label>
                <input
                  id="exp-file"
                  type="file"
                  className="block w-full text-xs text-sd-muted file:mr-2 file:rounded-md file:border file:border-sd-border file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-sd-forest"
                  onChange={(e) => setExpFile(e.target.files?.[0] ?? null)}
                />
              </div>
              <div className="flex items-end justify-between gap-2 sm:col-span-2">
                <label className="flex items-center gap-1.5 text-xs text-sd-forest">
                  <input
                    type="checkbox"
                    checked={expRecurring}
                    onChange={(e) => setExpRecurring(e.target.checked)}
                    className="accent-sd-forest"
                  />
                  Recurring monthly
                </label>
                <button type="submit" disabled={busyAction} className="sd-btn-primary text-xs">
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Expense
                </button>
              </div>
            </form>

            {bundle.expenses.length === 0 ? (
              <p className="text-sm text-sd-muted">No expenses added for this reporting month.</p>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Monthly expenses table">
                <table className="w-full min-w-[640px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-sd-border bg-sd-ivory-soft text-left text-xs font-semibold text-sd-forest">
                      <th className="px-3 py-2">Property</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2">Category &amp; Date</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sd-ivory">
                    {bundle.expenses.map((exp) => (
                      <tr key={exp.id}>
                        <th scope="row" className="px-3 py-2 text-left text-xs font-semibold text-sd-forest">
                          {propMap.get(exp.property_id)?.name ?? 'Property'}
                        </th>
                        <td className="px-3 py-2 text-xs">
                          {exp.description}
                          {exp.is_recurring && (
                            <span className="ml-2 rounded bg-sd-ivory px-1.5 py-0.5 text-[10px] font-semibold text-sd-forest">
                              Recurring
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs text-sd-muted">
                          {exp.category} · {exp.expense_date}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => handleToggleExpenseStatus(exp)}
                            className={`sd-stamp ${
                              exp.payment_status === 'Paid'
                                ? 'border-[#173F35] bg-[#EDF5F1] text-sd-forest'
                                : 'border-[#5D5342] bg-sd-ivory text-[#4A4133]'
                            }`}
                          >
                            {exp.payment_status}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-semibold">
                          {formatINR(exp.amount)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            aria-label={`Delete expense ${exp.description}`}
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'expense',
                                id: exp.id,
                                label: exp.description,
                              })
                            }
                            className="rounded p-1 text-[#8E2A2B] hover:bg-[#FDF2F2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-sd-border bg-sd-ivory-soft text-xs font-bold text-sd-forest">
                      <td colSpan={4} className="px-3 py-2">
                        Total Paid Expenses
                      </td>
                      <td className="px-3 py-2 text-right">{formatINR(liveFinancials.totalPaidExpenses)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* SECTION 3: MANAGEMENT FEE & SECTION 6: ADDITIONAL NOTES */}
          <div className="sd-scroll-reveal grid gap-6 lg:grid-cols-2">
            <section className="sd-card sd-corner-brackets p-5">
              <h2 className="font-display text-lg font-bold text-sd-forest">3. Management Fee (Manual)</h2>
              <p className="mt-0.5 text-xs text-sd-muted">
                Enter the exact management fee in Indian Rupees for {bundle.statement.period_label}.
                No automatic percentage is enforced.
              </p>
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <div className="flex-1">
                  <label htmlFor="mgmt-fee" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Management Fee (₹)
                  </label>
                  <input
                    id="mgmt-fee"
                    type="number"
                    min="0"
                    step="1"
                    className="sd-input"
                    value={feeInput}
                    onChange={(e) => setFeeInput(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={() => handleSaveMeta()}
                  className="sd-btn-primary text-sm"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {savingMeta ? 'Saving…' : 'Save Fee'}
                </button>
              </div>
            </section>

            <section className="sd-card p-5">
              <h2 className="font-display text-lg font-bold text-sd-forest">6. Additional Notes</h2>
              <p className="mt-0.5 text-xs text-sd-muted">
                Advisory comments or settlement highlights included in the Owner Dashboard &amp; PDF.
              </p>
              <div className="mt-3 space-y-2.5">
                <textarea
                  id="stmt-notes"
                  aria-label="Additional report notes"
                  rows={3}
                  className="sd-input text-sm"
                  placeholder="Enter any key notes for the owner…"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingMeta}
                    onClick={() => handleSaveMeta()}
                    className="sd-btn-secondary text-xs"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    Save Notes
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* SECTION 4: MAINTENANCE REQUESTS & SECTION 5: NEEDS YOUR ACTION */}
          <div className="sd-scroll-reveal grid gap-6 lg:grid-cols-2">
            {/* Maintenance */}
            <section className="sd-card sd-corner-brackets p-5">
              <h2 className="font-display text-lg font-bold text-sd-forest">
                4. Maintenance Requests
              </h2>
              <form
                onSubmit={handleAddMaintenance}
                className="mt-3 grid gap-2.5 rounded-xl border border-sd-border bg-sd-ivory-soft p-3.5 sm:grid-cols-2"
              >
                <div>
                  <label htmlFor="m-prop" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Property *
                  </label>
                  <select
                    id="m-prop"
                    required
                    className="sd-input text-xs"
                    value={maintPropId}
                    onChange={(e) => setMaintPropId(e.target.value)}
                  >
                    {customerProps.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="m-status" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Current Status *
                  </label>
                  <input
                    id="m-status"
                    required
                    className="sd-input text-xs"
                    placeholder="e.g. Awaiting approval / Fixed on 2 Dec"
                    value={maintStatus}
                    onChange={(e) => setMaintStatus(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="m-issue" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Issue Description *
                  </label>
                  <input
                    id="m-issue"
                    required
                    className="sd-input text-xs"
                    placeholder="e.g. AC not cooling, Villa 12"
                    value={maintIssue}
                    onChange={(e) => setMaintIssue(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="m-est" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Estimated Cost (₹)
                  </label>
                  <input
                    id="m-est"
                    type="number"
                    min="0"
                    className="sd-input text-xs"
                    value={maintEst}
                    onChange={(e) => setMaintEst(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="m-act" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Actual Cost (₹)
                  </label>
                  <input
                    id="m-act"
                    type="number"
                    min="0"
                    className="sd-input text-xs"
                    value={maintActual}
                    onChange={(e) => setMaintActual(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="m-date" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Completion Date
                  </label>
                  <input
                    id="m-date"
                    type="date"
                    className="sd-input text-xs"
                    value={maintDate}
                    onChange={(e) => setMaintDate(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="m-notes" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Notes
                  </label>
                  <input
                    id="m-notes"
                    className="sd-input text-xs"
                    value={maintNotes}
                    onChange={(e) => setMaintNotes(e.target.value)}
                  />
                </div>
                <div className="flex justify-end sm:col-span-2">
                  <button type="submit" disabled={busyAction} className="sd-btn-primary text-xs">
                    <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Maintenance Request
                  </button>
                </div>
              </form>

              <ul className="mt-4 divide-y divide-sd-ivory">
                {bundle.maintenanceRequests.length === 0 ? (
                  <li className="py-2 text-xs text-sd-muted">No maintenance requests this month.</li>
                ) : (
                  bundle.maintenanceRequests.map((m) => (
                    <li key={m.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sd-forest">{m.issue_description}</div>
                        <div className="text-sd-muted">
                          {propMap.get(m.property_id)?.name} · Est:{' '}
                          {m.estimated_cost != null ? formatINR(m.estimated_cost) : '—'} · Actual:{' '}
                          {m.actual_cost != null ? formatINR(m.actual_cost) : '—'}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <input
                            type="text"
                            aria-label={`Status for ${m.issue_description}`}
                            className="sd-input max-w-[230px] py-1 text-xs"
                            defaultValue={m.current_status}
                            onBlur={(e) => {
                              if (e.target.value !== m.current_status) {
                                void handleUpdateMaintenanceStatus(m, e.target.value);
                              }
                            }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete maintenance ${m.issue_description}`}
                        onClick={() =>
                          setConfirmDelete({
                            kind: 'maintenance',
                            id: m.id,
                            label: m.issue_description,
                          })
                        }
                        className="rounded p-1 text-[#8E2A2B] hover:bg-[#FDF2F2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </section>

            {/* Needs Your Action */}
            <section className="sd-card p-5">
              <h2 className="font-display text-lg font-bold text-sd-forest">5. Needs Your Action</h2>
              <form
                onSubmit={handleAddAction}
                className="mt-3 grid gap-2.5 rounded-xl border border-sd-border bg-sd-ivory-soft p-3.5 sm:grid-cols-2"
              >
                <div className="sm:col-span-2">
                  <label htmlFor="act-desc" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Action Description *
                  </label>
                  <input
                    id="act-desc"
                    required
                    className="sd-input text-xs"
                    placeholder="e.g. Sign lease renewal for Flat 3B"
                    value={actDesc}
                    onChange={(e) => setActDesc(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="act-label" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Action Button Label *
                  </label>
                  <input
                    id="act-label"
                    required
                    className="sd-input text-xs"
                    placeholder="Approve / Sign lease / Send reminder"
                    value={actLabel}
                    onChange={(e) => setActLabel(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="act-due" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Optional Due Date
                  </label>
                  <input
                    id="act-due"
                    type="date"
                    className="sd-input text-xs"
                    value={actDue}
                    onChange={(e) => setActDue(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="act-prop" className="mb-1 block text-xs font-semibold text-sd-forest">
                    Property (Optional)
                  </label>
                  <select
                    id="act-prop"
                    className="sd-input text-xs"
                    value={actPropId}
                    onChange={(e) => setActPropId(e.target.value)}
                  >
                    <option value="">General / All Properties</option>
                    {customerProps.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end justify-end">
                  <button type="submit" disabled={busyAction} className="sd-btn-primary text-xs">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Action Item
                  </button>
                </div>
              </form>

              <ul className="mt-4 divide-y divide-sd-ivory">
                {bundle.actionItems.length === 0 ? (
                  <li className="py-2 text-xs text-sd-muted">No pending action items added yet.</li>
                ) : (
                  bundle.actionItems.map((act) => (
                    <li key={act.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <p
                          className={`font-medium ${
                            act.status === 'completed'
                              ? 'text-sd-muted line-through'
                              : 'text-sd-forest'
                          }`}
                        >
                          {act.description}
                        </p>
                        <div className="text-sd-muted">
                          Button: <strong>{act.button_label}</strong>
                          {act.due_date ? ` · Due: ${act.due_date}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleAction(act.id, act.status)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                            act.status === 'completed'
                              ? 'border-sd-border bg-sd-ivory text-sd-muted'
                              : 'border-sd-bronze bg-white text-sd-forest hover:bg-sd-bronze-soft'
                          }`}
                        >
                          {act.status === 'completed' ? 'Completed ✓' : act.button_label}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete action ${act.description}`}
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'action',
                              id: act.id,
                              label: act.description,
                            })
                          }
                          className="rounded p-1 text-[#8E2A2B] hover:bg-[#FDF2F2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </section>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Confirm Removal"
        description={`Remove "${confirmDelete?.label}" from this monthly statement?`}
        confirmLabel="Remove"
        busy={busyAction}
        onConfirm={executeConfirmedDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
