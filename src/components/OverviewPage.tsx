import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  Download,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  Mail,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import { formatINR } from '../utils/financials';
import type {
  ActionItem,
  AdminNotification,
  Customer,
  Expense,
  GeneratedReport,
  MonthlyRentRecord,
  MonthlyStatement,
  Property,
} from '../types/domain';
import { ConfirmDialog } from './ConfirmDialog';

interface OverviewPageProps {
  customers: Customer[];
  properties: Property[];
  statements: MonthlyStatement[];
  generatedReports: GeneratedReport[];
  rentRecords: MonthlyRentRecord[];
  expenses: Expense[];
  actionItems: ActionItem[];
  notifications: AdminNotification[];
  busySeed: boolean;
  busyEmail: boolean;
  isLocalMode?: boolean;
  onCreateNewReport: () => void;
  onOpenStatement: (customerId: string, month: number, year: number, target: 'create' | 'preview') => void;
  onDownloadReport: (report: GeneratedReport) => void;
  onPreviewReport: (report: GeneratedReport) => void;
  onLoadSampleData: () => void;
  onClearAllLocalData?: () => void;
  onSendEmailDigest: () => void;
}

export function OverviewPage({
  customers,
  properties,
  statements,
  generatedReports,
  rentRecords,
  expenses,
  actionItems,
  notifications,
  busySeed,
  busyEmail,
  isLocalMode = false,
  onCreateNewReport,
  onOpenStatement,
  onDownloadReport,
  onPreviewReport,
  onLoadSampleData,
  onClearAllLocalData,
  onSendEmailDigest,
}: OverviewPageProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const latestReports = generatedReports.slice(0, 5);

  const portfolioHealth = useMemo(() => {
    const due = statements.reduce((s, st) => s + (Number(st.total_rent_due) || 0), 0);
    const got = statements.reduce((s, st) => s + (Number(st.total_rent_collected) || 0), 0);
    const payout = statements.reduce((s, st) => s + (Number(st.owner_payout) || 0), 0);
    const pct = due > 0 ? Math.min(100, Math.round((got / due) * 100)) : 0;
    const filledBlocks = Math.round((pct / 100) * 12);
    return { due, got, payout, pct, filledBlocks };
  }, [statements]);

  const readinessRows = useMemo(() => {
    return customers.map((c) => {
      const custProps = properties.filter((p) => p.customer_id === c.id);
      const custStmts = statements
        .filter((s) => s.customer_id === c.id)
        .sort((a, b) => b.report_year - a.report_year || b.report_month - a.report_month);
      const latest = custStmts[0] ?? null;

      if (!latest) {
        return {
          customer: c,
          propCount: custProps.length,
          statement: null,
          rentDone: false,
          feeDone: false,
          actionsClear: true,
          pdfExported: false,
          expCount: 0,
        };
      }

      const stmtRents = rentRecords.filter((r) => r.statement_id === latest.id);
      const stmtExps = expenses.filter((e) => e.statement_id === latest.id);
      const stmtOpenActions = actionItems.filter(
        (a) => a.statement_id === latest.id && a.status === 'pending'
      );
      const hasPdf = generatedReports.some((r) => r.statement_id === latest.id);

      return {
        customer: c,
        propCount: custProps.length,
        statement: latest,
        rentDone: stmtRents.length > 0 && stmtRents.every((r) => r.payment_status === 'Paid'),
        feeDone: (Number(latest.management_fee) || 0) > 0,
        actionsClear: stmtOpenActions.length === 0,
        pdfExported: hasPdf,
        expCount: stmtExps.length,
      };
    });
  }, [customers, properties, statements, rentRecords, expenses, actionItems, generatedReports]);

  return (
    <div className="space-y-6">
      {/* Architectural Editorial Split Hero */}
      <div className="sd-page-enter grid border border-sd-forest bg-white shadow-[5px_5px_0px_rgba(23,63,53,0.1)] lg:grid-cols-12">
        <div className="flex flex-col justify-between p-6 lg:col-span-7">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-sd-muted">
              <span className="inline-block h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />
              Executive Command · SD Consulting
            </div>
            <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-sd-forest">
              Portfolio &amp; Statement Studio
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-sd-muted">
              Prepare owner rent ledgers, reconcile monthly property expenses, and generate
              official A4 advisory statements in seconds.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onCreateNewReport}
              className="sd-btn-primary text-xs uppercase tracking-wider"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              Create New Report
            </button>

            {customers.length === 0 ? (
              <button
                type="button"
                disabled={busySeed}
                onClick={onLoadSampleData}
                className="sd-btn-secondary text-xs uppercase tracking-wider"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {busySeed ? 'Loading…' : 'Load Sample Data'}
              </button>
            ) : (
              isLocalMode &&
              onClearAllLocalData && (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="sd-btn-secondary text-xs uppercase tracking-wider"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Start Blank
                </button>
              )
            )}
          </div>
        </div>

        {/* Right Forest Green Live Collection Telemetry Panel */}
        <div className="flex flex-col justify-between border-t border-sd-forest bg-sd-forest p-6 text-sd-ivory lg:col-span-5 lg:border-l lg:border-t-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#B8C7C1]">
                Cumulative Rent Collection
              </div>
              <div className="tabular-nums mt-1 font-display text-3xl font-bold">
                {portfolioHealth.pct}%
              </div>
            </div>
            <div className="border border-sd-ivory/30 bg-sd-forest-dark px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest">
              {statements.length} Statements
            </div>
          </div>

          {/* 12-Block Segmented Architectural Meter */}
          <div className="my-4">
            <div
              className="grid grid-cols-12 gap-1"
              role="img"
              aria-label={`Portfolio collection rate ${portfolioHealth.pct}%`}
            >
              {Array.from({ length: 12 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-3 transition-all duration-300 ${
                    idx < portfolioHealth.filledBlocks
                      ? 'bg-sd-ivory'
                      : 'border border-sd-ivory/25 bg-sd-forest-dark'
                  }`}
                />
              ))}
            </div>
            <div className="tabular-nums mt-2 flex justify-between text-[11px] text-[#CBD6D1]">
              <span>Collected: {formatINR(portfolioHealth.got)}</span>
              <span>Due: {formatINR(portfolioHealth.due)}</span>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-sd-forest-light pt-3 text-xs">
            <span className="text-[#B8C7C1]">Cumulative Net Owner Payouts</span>
            <span className="tabular-nums font-display text-base font-bold text-sd-ivory">
              {formatINR(portfolioHealth.payout)}
            </span>
          </div>
        </div>
      </div>

      {/* Sharp Architectural Corner-Bracket KPI Trio */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sd-card sd-card-hover sd-corner-brackets sd-page-enter sd-stagger-1 p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-sd-muted">
              Total Customers
            </span>
            <Users className="h-4 w-4 text-sd-forest" aria-hidden="true" />
          </div>
          <div className="tabular-nums mt-2 font-display text-4xl font-bold text-sd-forest">
            {customers.length}
          </div>
          <p className="mt-1 text-xs text-sd-muted">Saved owner profiles across portfolios</p>
        </div>

        <div className="sd-card sd-card-hover sd-corner-brackets sd-page-enter sd-stagger-2 p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-sd-muted">
              Total Properties
            </span>
            <Building2 className="h-4 w-4 text-sd-forest" aria-hidden="true" />
          </div>
          <div className="tabular-nums mt-2 font-display text-4xl font-bold text-sd-forest">
            {properties.length}
          </div>
          <p className="mt-1 text-xs text-sd-muted">
            {properties.filter((p) => p.status === 'Occupied').length} occupied ·{' '}
            {properties.filter((p) => p.status === 'Vacant').length} vacant
          </p>
        </div>

        <div className="sd-card sd-card-hover sd-corner-brackets sd-page-enter sd-stagger-3 bg-sd-ivory-soft p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-sd-forest">
              Reports Generated
            </span>
            <FileSpreadsheet className="h-4 w-4 text-sd-forest" aria-hidden="true" />
          </div>
          <div className="tabular-nums mt-2 font-display text-4xl font-bold text-sd-forest">
            {generatedReports.length}
          </div>
          <p className="mt-1 text-xs text-sd-muted">Official A4 PDFs stored on disk</p>
        </div>
      </div>

      {/* Client Statement Readiness Matrix (Scroll-Revealed) */}
      <section className="sd-card sd-scroll-reveal p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-sd-ivory pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-sd-forest">
              Monthly Statement Readiness Matrix
            </h2>
            <p className="text-xs text-sd-muted">
              Checkpoint status for every client&apos;s most recent monthly statement.
            </p>
          </div>
          <span className="sd-stamp border-sd-forest bg-sd-ivory-soft text-sd-forest">
            {readinessRows.length} Active Owner{readinessRows.length === 1 ? '' : 's'}
          </span>
        </div>

        {readinessRows.length === 0 ? (
          <div className="border border-dashed border-sd-border bg-sd-ivory-soft p-6 text-center text-sm text-sd-muted">
            No owners yet. Click <strong>Load Sample Data</strong> above or add your first customer
            under <strong>02 Customers</strong>.
          </div>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Client statement readiness matrix">
            <table className="w-full min-w-[740px] border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-sd-forest bg-sd-ivory-soft text-left text-[11px] font-bold uppercase tracking-wider text-sd-forest">
                  <th className="px-3 py-2.5">Owner &amp; Latest Period</th>
                  <th className="px-3 py-2.5">Rent Status</th>
                  <th className="px-3 py-2.5">Mgmt Fee</th>
                  <th className="px-3 py-2.5">Open Actions</th>
                  <th className="px-3 py-2.5">PDF Export</th>
                  <th className="px-3 py-2.5 text-right">Net Payout</th>
                  <th className="px-3 py-2.5 text-right">Quick Launch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sd-ivory">
                {readinessRows.map((row) => (
                  <tr key={row.customer.id} className="transition-colors hover:bg-sd-ivory-soft">
                    <th scope="row" className="px-3 py-3 text-left">
                      <div className="font-display text-sm font-bold text-sd-forest">
                        {row.customer.name}
                      </div>
                      <div className="text-[11px] font-normal text-sd-muted">
                        {row.customer.customer_code} · {row.propCount} propert
                        {row.propCount === 1 ? 'y' : 'ies'}
                        {row.statement ? ` · ${row.statement.period_label}` : ' · No statement yet'}
                      </div>
                    </th>
                    <td className="px-3 py-3">
                      {row.statement ? (
                        row.rentDone ? (
                          <span className="sd-stamp border-sd-forest bg-[#EDF5F1] text-sd-forest">
                            <Check className="h-3 w-3" /> 100% Paid
                          </span>
                        ) : (
                          <span className="sd-stamp border-[#5D5342] bg-sd-ivory text-[#4A4133]">
                            Pending Rent
                          </span>
                        )
                      ) : (
                        <span className="text-sd-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.statement ? (
                        row.feeDone ? (
                          <span className="sd-stamp border-sd-forest bg-[#EDF5F1] text-sd-forest">
                            {formatINR(row.statement.management_fee)}
                          </span>
                        ) : (
                          <span className="sd-stamp border-[#8E2A2B] bg-[#FDF0F0] text-[#8E2A2B]">
                            Fee ₹0
                          </span>
                        )
                      ) : (
                        <span className="text-sd-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.statement ? (
                        row.actionsClear ? (
                          <span className="sd-stamp border-sd-forest bg-[#EDF5F1] text-sd-forest">
                            Clear
                          </span>
                        ) : (
                          <span className="sd-stamp border-sd-forest bg-sd-ivory-soft text-sd-forest">
                            Action Needed
                          </span>
                        )
                      ) : (
                        <span className="text-sd-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.pdfExported ? (
                        <span className="sd-stamp border-sd-forest bg-sd-forest text-sd-ivory">
                          Exported
                        </span>
                      ) : (
                        <span className="sd-stamp border-sd-border bg-white text-sd-muted">
                          Not Exported
                        </span>
                      )}
                    </td>
                    <td className="tabular-nums px-3 py-3 text-right font-bold text-sd-forest">
                      {row.statement ? formatINR(row.statement.owner_payout) : '—'}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenStatement(
                              row.customer.id,
                              row.statement?.report_month ?? 11,
                              row.statement?.report_year ?? 2026,
                              'create'
                            )
                          }
                          className="sd-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenStatement(
                              row.customer.id,
                              row.statement?.report_month ?? 11,
                              row.statement?.report_year ?? 2026,
                              'preview'
                            )
                          }
                          className="sd-btn-primary px-2.5 py-1 text-[11px]"
                        >
                          PDF <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Two-Column Workspace: Latest Reports + Portfolio Alerts (Scroll-Revealed) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="sd-card sd-scroll-reveal p-5">
          <div className="mb-4 flex items-center justify-between border-b border-sd-ivory pb-3">
            <h2 className="font-display text-lg font-bold text-sd-forest">Latest Generated PDFs</h2>
            <span className="sd-stamp border-sd-forest bg-sd-ivory-soft text-sd-forest">
              {generatedReports.length} Archived
            </span>
          </div>

          {latestReports.length === 0 ? (
            <div className="border border-dashed border-sd-border bg-sd-ivory-soft p-6 text-center">
              <p className="text-sm font-semibold text-sd-forest">No PDFs generated yet</p>
              <p className="mt-1 text-xs text-sd-muted">
                Click <strong>PDF</strong> in the Readiness Matrix above to preview and slide to
                download your official SD Consulting PDF.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-sd-ivory">
              {latestReports.map((rep) => {
                const cust = customerMap.get(rep.customer_id);
                return (
                  <li
                    key={rep.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 transition-colors hover:bg-sd-ivory-soft/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-sd-forest">
                        {cust?.name ?? rep.snapshot_json.customer.name} · {rep.period_label}
                      </p>
                      <p className="truncate text-xs text-sd-muted">
                        {rep.filename} · {new Date(rep.created_at).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPreviewReport(rep)}
                        className="sd-btn-secondary px-2.5 py-1 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadReport(rep)}
                        className="sd-btn-primary px-2.5 py-1 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        PDF
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="sd-card sd-scroll-reveal p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-sd-ivory pb-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-sd-forest" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-sd-forest">Portfolio Alerts</h2>
              <span className="sd-stamp border-sd-forest bg-sd-ivory-soft text-sd-forest">
                {notifications.length}
              </span>
            </div>
            <button
              type="button"
              disabled={busyEmail || notifications.length === 0}
              onClick={onSendEmailDigest}
              className="sd-btn-secondary px-2.5 py-1 text-xs"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {busyEmail ? 'Sending…' : 'Email Reminder'}
            </button>
          </div>

          {notifications.length === 0 ? (
            <p className="text-sm text-sd-muted">
              All portfolios are clear — no pending rent, lease expiry, missing fee, or open
              maintenance alerts.
            </p>
          ) : (
            <ul className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
              {notifications.map((n) => {
                const badgeClass =
                  n.severity === 'urgent'
                    ? 'bg-[#FDF0F0] text-[#8E2A2B] border-[#8E2A2B]'
                    : n.severity === 'warning'
                      ? 'bg-sd-ivory text-sd-forest border-sd-forest'
                      : 'bg-white text-sd-muted border-sd-border';
                return (
                  <li
                    key={n.id}
                    className="border border-sd-border border-l-4 border-l-sd-forest bg-sd-ivory-soft p-3 transition-transform duration-200 hover:translate-x-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-sd-forest">{n.title}</span>
                      <span className={`sd-stamp ${badgeClass}`}>{n.severity}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-sd-muted">{n.message}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {onClearAllLocalData && (
        <ConfirmDialog
          open={confirmClear}
          title="Start with a Blank Workspace?"
          description="This will remove the sample customers, properties, and statements from disk and browser storage so you can enter your own clients from scratch."
          confirmLabel="Clear & Start Blank"
          onConfirm={() => {
            onClearAllLocalData();
            setConfirmClear(false);
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
}
