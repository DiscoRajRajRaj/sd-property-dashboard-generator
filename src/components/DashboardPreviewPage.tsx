import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardCopy, Printer, Server } from 'lucide-react';
import { buildReportFilename, formatINR, MONTH_NAMES } from '../utils/financials';
import {
  checkPdfServerHealth,
  generateBrowserPdfBlob,
  generatePdfBlob,
  triggerBlobDownload,
} from '../services/pdfClient';
import type { Customer, MonthlyStatement, Property, ReportSnapshot } from '../types/domain';
import { SlideToDownloadButton } from './SlideToDownloadButton';

const ADVISOR_STORAGE_KEY = 'sd_consulting_advisor_name';

interface DashboardPreviewPageProps {
  customers: Customer[];
  properties: Property[];
  statements: MonthlyStatement[];
  selectedCustomerId: string;
  selectedMonth: number;
  selectedYear: number;
  frozenSnapshot: ReportSnapshot | null;
  onSelectTarget: (customerId: string, month: number, year: number) => void;
  onClearFrozenSnapshot: () => void;
  onBackToEditor: () => void;
  service: import('../services/dataService').DashboardDataService;
  onRefreshPortfolio: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function DashboardPreviewPage({
  customers,
  properties,
  statements,
  selectedCustomerId,
  selectedMonth,
  selectedYear,
  frozenSnapshot,
  onSelectTarget,
  onClearFrozenSnapshot,
  onBackToEditor,
  service,
  onRefreshPortfolio,
  onToast,
}: DashboardPreviewPageProps) {
  const [liveSnapshot, setLiveSnapshot] = useState<ReportSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pdfOnline, setPdfOnline] = useState<boolean | null>(null);
  const [advisorName, setAdvisorName] = useState(
    () => localStorage.getItem(ADVISOR_STORAGE_KEY) || 'SD Consulting Advisory Desk'
  );
  const sheetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    void checkPdfServerHealth().then(setPdfOnline);
  }, []);

  function handleAdvisorChange(val: string) {
    setAdvisorName(val);
    localStorage.setItem(ADVISOR_STORAGE_KEY, val);
  }

  async function loadLiveSnapshot() {
    if (!selectedCustomerId) {
      setLiveSnapshot(null);
      return;
    }
    const customer = customers.find((c) => c.id === selectedCustomerId);
    if (!customer) return;
    setLoading(true);
    try {
      const bundle = await service.getOrCreateStatementBundle(
        selectedCustomerId,
        selectedMonth,
        selectedYear
      );
      setLiveSnapshot(service.buildSnapshot(customer, properties, bundle));
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load preview data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!frozenSnapshot) {
      void loadLiveSnapshot();
    }
  }, [selectedCustomerId, selectedMonth, selectedYear, frozenSnapshot, customers, properties]);

  const snapshot = frozenSnapshot ?? liveSnapshot;

  async function handleToggleActionInPreview(actionId: string, currentStatus: 'pending' | 'completed') {
    if (frozenSnapshot) return;
    try {
      await service.toggleActionItemStatus(
        actionId,
        currentStatus === 'pending' ? 'completed' : 'pending'
      );
      await loadLiveSnapshot();
      await onRefreshPortfolio();
      onToast('success', 'Action status updated and saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update action item');
    }
  }

  async function handleGenerateAndDownloadPdf() {
    if (!snapshot) return;
    const filename = buildReportFilename(
      snapshot.customer.name,
      snapshot.statement.report_month,
      snapshot.statement.report_year
    );
    const enrichedSnapshot = {
      ...snapshot,
      advisor_name: advisorName.trim() || 'SD Consulting Advisory Desk',
    };
    setExporting(true);
    try {
      let blob: Blob;
      if (pdfOnline) {
        blob = await generatePdfBlob(enrichedSnapshot, filename);
      } else if (sheetRef.current) {
        blob = await generateBrowserPdfBlob(sheetRef.current);
      } else {
        throw new Error('Preview sheet not ready');
      }
      await service.saveGeneratedReport(snapshot, blob);
      await onRefreshPortfolio();
      triggerBlobDownload(blob, filename);
      onToast('success', `Generated & saved official PDF: ${filename}`);
    } catch {
      try {
        if (sheetRef.current) {
          const fallbackBlob = await generateBrowserPdfBlob(sheetRef.current);
          await service.saveGeneratedReport(snapshot, fallbackBlob);
          await onRefreshPortfolio();
          triggerBlobDownload(fallbackBlob, filename);
          onToast('success', `Generated & saved official PDF: ${filename}`);
          return;
        }
      } catch {
        // Fallback to print dialog if canvas capture fails
      }
      onToast('success', 'Opening A4 print dialog — choose "Save as PDF" to export.');
      window.print();
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyOwnerSummary() {
    if (!snapshot) return;
    const text = [
      `SD Consulting · ${snapshot.statement.period_label} Owner Statement`,
      `Owner: ${snapshot.customer.name} (${snapshot.customer.customer_code})`,
      `Rent Collected: ${formatINR(snapshot.financials.totalRentCollected)} (${snapshot.financials.collectionPercentage}% of ${formatINR(snapshot.financials.totalRentDue)} due)`,
      `Paid Expenses: ${formatINR(snapshot.financials.totalPaidExpenses)}`,
      `Management Fee: ${formatINR(snapshot.financials.managementFee)}`,
      `Net Owner Payout: ${formatINR(snapshot.financials.ownerPayout)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', 'Copied crisp owner summary to clipboard for WhatsApp/Email.');
    } catch {
      onToast('error', 'Could not access clipboard.');
    }
  }

  const availableYears = Array.from(
    new Set([2025, 2026, 2027, ...statements.map((s) => s.report_year)])
  ).sort();

  const stmtRef = snapshot
    ? `SDC-${snapshot.statement.report_year}${String(snapshot.statement.report_month).padStart(
        2,
        '0'
      )}-${snapshot.customer.customer_code.replace(/[^A-Z0-9]/gi, '')}`
    : '';

  return (
    <div className="space-y-5">
      {/* Studio Action & Slide-to-Download Deck (hidden in print) */}
      <div className="no-print sd-card-accent space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={onBackToEditor} className="sd-btn-secondary text-xs">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Ledger
            </button>

            {!frozenSnapshot ? (
              <>
                <select
                  aria-label="Choose owner for preview"
                  className="sd-input w-auto py-1.5 text-xs"
                  value={selectedCustomerId}
                  onChange={(e) => onSelectTarget(e.target.value, selectedMonth, selectedYear)}
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.customer_code})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Choose month for preview"
                  className="sd-input w-auto py-1.5 text-xs"
                  value={selectedMonth}
                  onChange={(e) =>
                    onSelectTarget(selectedCustomerId, Number(e.target.value), selectedYear)
                  }
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Choose year for preview"
                  className="sd-input w-auto py-1.5 text-xs"
                  value={selectedYear}
                  onChange={(e) =>
                    onSelectTarget(selectedCustomerId, selectedMonth, Number(e.target.value))
                  }
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <div className="flex items-center gap-2 border border-sd-forest bg-sd-ivory-soft px-3 py-1.5 text-xs text-sd-forest">
                <span>Viewing Archived Snapshot</span>
                <button
                  type="button"
                  onClick={onClearFrozenSnapshot}
                  className="font-bold underline"
                >
                  Switch to Live
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`sd-stamp ${
                pdfOnline
                  ? 'border-sd-forest bg-[#EDF5F1] text-sd-forest'
                  : 'border-sd-border bg-sd-ivory-soft text-sd-muted'
              }`}
            >
              <Server className="h-3 w-3" aria-hidden="true" />
              {pdfOnline ? 'Playwright A4 Engine' : 'Browser A4 PDF Ready'}
            </span>

            <button
              type="button"
              disabled={!snapshot}
              onClick={handleCopyOwnerSummary}
              className="sd-btn-secondary text-xs"
            >
              <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy Summary
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="sd-btn-secondary text-xs"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print
            </button>
          </div>
        </div>

        {/* Signatory & Tactile Slide-to-Download Row */}
        <div className="grid items-center gap-4 border-t border-sd-ivory pt-3.5 lg:grid-cols-12">
          <div className="flex items-center gap-2.5 text-xs lg:col-span-5">
            <label
              htmlFor="advisor-signatory"
              className="shrink-0 font-bold uppercase tracking-wider text-sd-muted"
            >
              Signatory:
            </label>
            <input
              id="advisor-signatory"
              type="text"
              className="sd-input py-1.5 text-xs"
              value={advisorName}
              onChange={(e) => handleAdvisorChange(e.target.value)}
              placeholder="e.g. Sanija Dasari · Principal Advisor"
            />
          </div>

          <div className="lg:col-span-7">
            <SlideToDownloadButton
              disabled={!snapshot}
              busy={exporting}
              label="Slide Right to Download Official A4 PDF"
              onTrigger={handleGenerateAndDownloadPdf}
            />
          </div>
        </div>
      </div>

      {/* Sharp Editorial Forest & Ivory Broadsheet */}
      {loading || !snapshot ? (
        <div className="sd-card p-10 text-center text-sm text-sd-muted">
          {loading ? 'Rendering official dashboard statement…' : 'Select a customer to preview.'}
        </div>
      ) : (
        <article
          ref={sheetRef}
          className="print-sheet sd-page-enter mx-auto max-w-[1040px] border-2 border-sd-forest bg-sd-ivory-soft p-6 shadow-[8px_8px_0px_rgba(23,63,53,0.12)] sm:p-8"
        >
          {/* Official Forest Green Architectural Letterhead (Minimal bronze micro-accent) */}
          <div className="print-break-inside-avoid mb-5 border-b-2 border-sd-forest bg-sd-forest px-6 py-5 text-sd-ivory">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center border border-sd-ivory/45 bg-sd-forest-dark font-display text-lg font-bold tracking-widest">
                  SD
                </div>
                <div>
                  <div className="font-display text-lg font-bold uppercase tracking-[0.16em]">
                    SD Consulting
                  </div>
                  <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.1em] text-[#CBD6D1]">
                    <span className="inline-block h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />
                    Property Portfolio Advisory &amp; Asset Management
                  </div>
                </div>
              </div>
              <div className="text-right text-xs text-[#E4ECE8]">
                <span className="mb-1 inline-block border border-sd-ivory/40 bg-sd-forest-dark px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em]">
                  Official Monthly Owner Statement
                </span>
                <div>
                  Ref: <strong>{stmtRef}</strong> · Client: <strong>{snapshot.customer.customer_code}</strong>
                </div>
                <div>
                  Statement Period: <strong>{snapshot.statement.period_label}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* 1. Owner Dashboard Header */}
          <header className="print-break-inside-avoid mb-5 flex flex-wrap items-center justify-between gap-4 border border-sd-border border-l-4 border-l-sd-forest bg-white px-5 py-4">
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-sd-forest">
                Hello, {(snapshot.customer.name || 'Owner').trim().split(/\s+/)[0]}
              </h1>
              <p className="mt-1 text-sm font-medium text-sd-muted">
                {snapshot.statement.period_label} · {snapshot.properties.length}{' '}
                {snapshot.properties.length === 1 ? 'property' : 'properties'} under management
              </p>
            </div>
            <div className="text-right text-xs leading-relaxed text-sd-muted">
              <div className="text-sm font-bold text-sd-forest">{snapshot.customer.name}</div>
              {snapshot.customer.address && <div>{snapshot.customer.address}</div>}
              {(snapshot.customer.email || snapshot.customer.phone) && (
                <div>
                  {[snapshot.customer.email, snapshot.customer.phone].filter(Boolean).join(' · ')}
                </div>
              )}
              {snapshot.customer.notes && <div className="italic">{snapshot.customer.notes}</div>}
            </div>
          </header>

          {/* 2. Four Sharp Financial Summary Cards */}
          <div className="print-break-inside-avoid mb-5 grid grid-cols-1 divide-y divide-sd-border border border-sd-border border-t-[3px] border-t-sd-forest bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
            <div className="p-5 transition-colors hover:bg-sd-ivory-soft/50">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-sd-muted">
                Rent collected
              </small>
              <b className="tabular-nums mt-1.5 block font-display text-2xl font-bold tracking-tight text-sd-ink">
                {formatINR(snapshot.financials.totalRentCollected)}
              </b>
              <span className="mt-1 block text-xs text-sd-muted">
                {snapshot.financials.collectionPercentage}% of{' '}
                {formatINR(snapshot.financials.totalRentDue)} due
              </span>
            </div>

            <div className="p-5 transition-colors hover:bg-sd-ivory-soft/50">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-sd-muted">
                Expenses
              </small>
              <b className="tabular-nums mt-1.5 block font-display text-2xl font-bold tracking-tight text-sd-ink">
                {formatINR(snapshot.financials.totalPaidExpenses)}
              </b>
              <span className="mt-1 block text-xs text-sd-muted">
                {snapshot.financials.paidExpenseCount} paid item
                {snapshot.financials.paidExpenseCount === 1 ? '' : 's'}
                {snapshot.financials.totalPendingExpenses > 0
                  ? ` (${formatINR(snapshot.financials.totalPendingExpenses)} pending)`
                  : ''}
              </span>
            </div>

            <div className="p-5 transition-colors hover:bg-sd-ivory-soft/50">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-sd-muted">
                Management fee
              </small>
              <b className="tabular-nums mt-1.5 block font-display text-2xl font-bold tracking-tight text-sd-ink">
                {formatINR(snapshot.financials.managementFee)}
              </b>
              <span className="mt-1 block text-xs text-sd-muted">Configured monthly fee</span>
            </div>

            <div className="bg-sd-forest p-5 text-sd-ivory">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-[#C6D5CF]">
                Payout to you
              </small>
              <b className="tabular-nums mt-1.5 block font-display text-2xl font-bold tracking-tight text-white">
                {formatINR(snapshot.financials.ownerPayout)}
              </b>
              <span className="mt-1 block text-xs text-[#C6D5CF]">
                Collected − fee − expenses
              </span>
            </div>
          </div>

          {/* 3. Needs Your Action & 4. Maintenance Requests */}
          <div className="grid gap-4 md:grid-cols-2">
            <section className="print-break-inside-avoid sd-corner-brackets border border-sd-border bg-white p-5">
              <h2 className="mb-3 flex items-center gap-2 border-b border-sd-ivory pb-2 font-display text-base font-bold uppercase tracking-wide text-sd-forest">
                <span className="inline-block h-2 w-2 bg-sd-forest" aria-hidden="true" />
                Needs your action
              </h2>
              {snapshot.action_items.filter((a) => a.status === 'pending').length === 0 ? (
                <p className="text-sm text-sd-muted">Nothing needs your action right now.</p>
              ) : (
                <div className="divide-y divide-sd-ivory">
                  {snapshot.action_items
                    .filter((a) => a.status === 'pending')
                    .map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div>
                          <p className="text-sm font-medium text-sd-ink">{a.description}</p>
                          {a.due_date && (
                            <span className="text-xs text-sd-muted">Due: {a.due_date}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(frozenSnapshot)}
                          onClick={() => handleToggleActionInPreview(a.id, a.status)}
                          className="shrink-0 border border-sd-forest bg-sd-ivory-soft px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-sd-forest transition-colors hover:bg-sd-forest hover:text-sd-ivory disabled:cursor-default disabled:hover:bg-sd-ivory-soft disabled:hover:text-sd-forest"
                        >
                          {a.button_label || 'Action'}
                        </button>
                      </div>
                    ))}
                </div>
              )}

              {snapshot.action_items.some((a) => a.status === 'completed') && (
                <div className="mt-4 border-t border-dashed border-sd-border pt-3">
                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-sd-muted">
                    Completed
                  </div>
                  {snapshot.action_items
                    .filter((a) => a.status === 'completed')
                    .map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 py-1 text-xs text-sd-muted"
                      >
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-sd-forest" aria-hidden="true" />
                          {a.description}
                        </span>
                        {!frozenSnapshot && (
                          <button
                            type="button"
                            onClick={() => handleToggleActionInPreview(a.id, a.status)}
                            className="text-[11px] font-semibold underline hover:text-sd-forest"
                          >
                            Undo
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </section>

            <section className="print-break-inside-avoid sd-corner-brackets border border-sd-border bg-white p-5">
              <h2 className="mb-3 flex items-center gap-2 border-b border-sd-ivory pb-2 font-display text-base font-bold uppercase tracking-wide text-sd-forest">
                <span className="inline-block h-2 w-2 bg-sd-forest" aria-hidden="true" />
                Maintenance requests
              </h2>
              {snapshot.maintenance_requests.length === 0 ? (
                <p className="text-sm text-sd-muted">No open requests for this month.</p>
              ) : (
                <div className="divide-y divide-sd-ivory">
                  {snapshot.maintenance_requests.map((m) => (
                    <div key={m.id} className="py-2.5">
                      <p className="text-sm font-medium text-sd-ink">{m.issue_description}</p>
                      <p className="mt-0.5 text-xs text-sd-muted">
                        {m.property_name} · <strong className="text-sd-forest">{m.current_status}</strong>
                        {m.estimated_cost != null && m.estimated_cost > 0
                          ? ` · Est: ${formatINR(m.estimated_cost)}`
                          : ''}
                        {m.actual_cost != null && m.actual_cost > 0
                          ? ` · Actual: ${formatINR(m.actual_cost)}`
                          : ''}
                        {m.completion_date ? ` · ${m.completion_date}` : ''}
                      </p>
                      {m.notes && <p className="mt-0.5 text-xs text-sd-muted">{m.notes}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 5. Rent by Property */}
            <section className="sd-scroll-reveal border border-sd-border bg-white p-5 md:col-span-2">
              <h2 className="mb-3 flex items-center gap-2 border-b border-sd-ivory pb-2 font-display text-base font-bold uppercase tracking-wide text-sd-forest">
                <span className="inline-block h-2 w-2 bg-sd-forest" aria-hidden="true" />
                Rent by property
              </h2>
              {snapshot.properties.length === 0 ? (
                <p className="text-sm text-sd-muted">No properties recorded for this period.</p>
              ) : (
                <div className="divide-y divide-sd-ivory">
                  {snapshot.properties.map((p) => {
                    const cls =
                      p.payment_status === 'Paid'
                        ? 'border-[#173F35] bg-[#EDF5F1] text-sd-forest'
                        : p.payment_status === 'Partially Paid'
                          ? 'border-[#5D5342] bg-sd-ivory text-[#4A4133]'
                          : 'border-[#8E2A2B] bg-[#FDF0F0] text-[#8E2A2B]';
                    const lbl =
                      p.payment_status === 'Paid'
                        ? 'Paid'
                        : p.payment_status === 'Partially Paid'
                          ? 'Part paid'
                          : 'Unpaid';

                    return (
                      <div key={p.property_id} className="print-break-inside-avoid py-3 first:pt-1 last:pb-1">
                        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-sd-ink">{p.property_name}</div>
                            <div className="tabular-nums text-xs text-sd-muted">
                              Tenant: <strong className="text-sd-ink">{p.tenant_name}</strong> ·{' '}
                              {formatINR(p.amount_collected)} of {formatINR(p.rent_due)} ({p.collection_pct}%)
                              {p.advance_applied > 0
                                ? ` · Advance applied: ${formatINR(p.advance_applied)}`
                                : ''}
                              {p.outstanding_balance > 0
                                ? ` · Outstanding: ${formatINR(p.outstanding_balance)}`
                                : ''}
                              {p.overpayment_amount > 0
                                ? ` · Overpaid: ${formatINR(p.overpayment_amount)}`
                                : ''}
                            </div>
                          </div>
                          <span className={`sd-stamp ${cls}`}>{lbl}</span>
                        </div>
                        <div
                          className="h-2.5 overflow-hidden border border-sd-border bg-sd-ivory"
                          role="img"
                          aria-label={`${p.collection_pct}% collected`}
                        >
                          <div
                            className="h-full bg-sd-forest transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.max(0, p.collection_pct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 6. Expenses This Month */}
            <section className="sd-scroll-reveal border border-sd-border bg-white p-5 md:col-span-2">
              <h2 className="mb-3 flex items-center gap-2 border-b border-sd-ivory pb-2 font-display text-base font-bold uppercase tracking-wide text-sd-forest">
                <span className="inline-block h-2 w-2 bg-sd-forest" aria-hidden="true" />
                Expenses this month
              </h2>
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Expenses this month">
                <table className="w-full min-w-[480px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b-2 border-sd-forest bg-sd-ivory-soft text-left text-[11px] font-bold uppercase tracking-wider text-sd-forest">
                      <th className="px-3 py-2.5">Property</th>
                      <th className="px-3 py-2.5">Description</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sd-ivory">
                    {snapshot.expenses.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-4 text-center text-xs text-sd-muted">
                          No expenses recorded for this month.
                        </td>
                      </tr>
                    ) : (
                      snapshot.expenses.map((e) => (
                        <tr key={e.id} className="even:bg-[#FCFBF8]">
                          <td className="px-3 py-2.5 font-semibold text-sd-ink">{e.property_name}</td>
                          <td className="px-3 py-2.5">
                            <div>{e.description}</div>
                            <div className="text-xs text-sd-muted">
                              {e.category}
                              {e.expense_date ? ` · ${e.expense_date}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`sd-stamp ${
                                e.payment_status === 'Paid'
                                  ? 'border-sd-forest bg-[#EDF5F1] text-sd-forest'
                                  : 'border-[#5D5342] bg-sd-ivory text-[#4A4133]'
                              }`}
                            >
                              {e.payment_status}
                            </span>
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-semibold text-sd-ink">
                            {formatINR(e.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-sd-forest bg-sd-ivory-soft font-bold text-sd-forest">
                      <td colSpan={3} className="px-3 py-2.5">
                        Total paid expenses
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right">
                        {formatINR(snapshot.financials.totalPaidExpenses)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-sd-border border-l-4 border-l-sd-forest bg-sd-ivory-soft px-3.5 py-2.5 text-xs text-sd-forest">
                <span>
                  <strong>Net Payout Reconciliation:</strong>{' '}
                  {formatINR(snapshot.financials.totalRentCollected)} (Collected) −{' '}
                  {formatINR(snapshot.financials.totalPaidExpenses)} (Expenses) −{' '}
                  {formatINR(snapshot.financials.managementFee)} (Fee)
                </span>
                <strong className="tabular-nums text-sm">{formatINR(snapshot.financials.ownerPayout)}</strong>
              </div>
            </section>

            {/* 7. Additional Notes */}
            {snapshot.statement.additional_notes?.trim() && (
              <section className="print-break-inside-avoid sd-scroll-reveal border border-sd-border bg-white p-5 md:col-span-2">
                <h2 className="mb-2 flex items-center gap-2 border-b border-sd-ivory pb-2 font-display text-base font-bold uppercase tracking-wide text-sd-forest">
                  <span className="inline-block h-2 w-2 bg-sd-forest" aria-hidden="true" />
                  Additional Notes &amp; Advisory Remarks
                </h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-sd-ink">
                  {snapshot.statement.additional_notes}
                </p>
              </section>
            )}
          </div>

          {/* Official SD Consulting Footer & Signatory Seal */}
          <footer className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t-2 border-sd-forest pt-4 text-xs text-sd-muted">
            <div>
              <strong className="uppercase tracking-wider text-sd-forest">
                SD Consulting · Private &amp; Confidential
              </strong>
              <div className="mt-0.5">
                Prepared exclusively for {snapshot.customer.name} ({snapshot.customer.customer_code}) for{' '}
                {snapshot.statement.period_label}.
              </div>
            </div>
            <div className="border border-sd-forest bg-white px-4 py-2 text-right">
              <div className="flex items-center justify-end gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-sd-muted">
                <span className="inline-block h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />
                Certified Portfolio Statement
              </div>
              <strong className="mt-0.5 block text-sd-forest">{advisorName}</strong>
              <span className="text-[11px]">
                Issued{' '}
                {new Date(snapshot.generated_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </div>
          </footer>
        </article>
      )}
    </div>
  );
}
