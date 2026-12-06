import { useMemo, useState } from 'react';
import { Download, Eye, FileText, RefreshCw, Search } from 'lucide-react';
import { buildReportFilename, formatINR, MONTH_NAMES } from '../utils/financials';
import { generatePdfBlob, triggerBlobDownload } from '../services/pdfClient';
import type { Customer, GeneratedReport, Property } from '../types/domain';

interface SavedReportsPageProps {
  customers: Customer[];
  properties: Property[];
  generatedReports: GeneratedReport[];
  service: import('../services/dataService').DashboardDataService;
  onRefreshPortfolio: () => Promise<void>;
  onPreviewReport: (report: GeneratedReport) => void;
  onDownloadReport: (report: GeneratedReport) => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function SavedReportsPage({
  customers,
  properties,
  generatedReports,
  service,
  onRefreshPortfolio,
  onPreviewReport,
  onDownloadReport,
  onToast,
}: SavedReportsPageProps) {
  const [customerQuery, setCustomerQuery] = useState('');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterYear, setFilterYear] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const years = useMemo(() => {
    const ys = new Set(generatedReports.map((r) => r.report_year));
    return Array.from(ys).sort((a, b) => b - a);
  }, [generatedReports]);

  const filtered = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    return generatedReports.filter((r) => {
      const custName = (customerMap.get(r.customer_id)?.name ?? r.snapshot_json.customer.name).toLowerCase();
      const custCode = (customerMap.get(r.customer_id)?.customer_code ?? r.snapshot_json.customer.customer_code).toLowerCase();
      if (q && !custName.includes(q) && !custCode.includes(q) && !r.filename.toLowerCase().includes(q)) {
        return false;
      }
      if (filterMonth !== 'all' && r.report_month !== Number(filterMonth)) return false;
      if (filterYear !== 'all' && r.report_year !== Number(filterYear)) return false;
      return true;
    });
  }, [generatedReports, customerQuery, filterMonth, filterYear, customerMap]);

  async function handleRegenerate(report: GeneratedReport) {
    setBusyId(report.id);
    try {
      const customer = customerMap.get(report.customer_id);
      let snapshot = report.snapshot_json;
      if (customer) {
        const bundle = await service.getOrCreateStatementBundle(
          customer.id,
          report.report_month,
          report.report_year
        );
        snapshot = service.buildSnapshot(customer, properties, bundle);
      }
      const filename = buildReportFilename(
        snapshot.customer.name,
        report.report_month,
        report.report_year
      );
      const blob = await generatePdfBlob(snapshot, filename);
      await service.saveGeneratedReport(snapshot, blob);
      await onRefreshPortfolio();
      triggerBlobDownload(blob, filename);
      onToast('success', `Regenerated and downloaded ${filename}`);
    } catch {
      onPreviewReport(report);
      onToast('success', 'Opened report preview — slide to generate & download PDF.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="sd-card-accent sd-corner-brackets p-5">
        <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sd-muted">
          Report Archive · A4 PDF Vault
        </div>
        <h1 className="mt-0.5 font-display text-2xl font-bold text-sd-forest">Saved Reports</h1>
        <p className="mt-0.5 text-sm text-sd-muted">
          Search, preview, download, or regenerate previously generated owner dashboard PDFs.
        </p>
      </div>

      {/* Filters */}
      <search>
        <div className="sd-card flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="rep-search" className="mb-1 block text-xs font-semibold text-sd-forest">
              Search Customer or Filename
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sd-muted"
                aria-hidden="true"
              />
              <input
                id="rep-search"
                type="search"
                className="sd-input pl-9 text-sm"
                placeholder="Ravi Kumar, SDC-0001, November…"
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="rep-month" className="mb-1 block text-xs font-semibold text-sd-forest">
              Month
            </label>
            <select
              id="rep-month"
              className="sd-input text-sm"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
            >
              <option value="all">All Months</option>
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rep-year" className="mb-1 block text-xs font-semibold text-sd-forest">
              Year
            </label>
            <select
              id="rep-year"
              className="sd-input text-sm"
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
            >
              <option value="all">All Years</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </search>

      {/* Reports Table */}
      <section className="sd-card sd-scroll-reveal p-5">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-sm text-sd-muted">
            <FileText className="mx-auto mb-2 h-7 w-7 text-sd-bronze" aria-hidden="true" />
            No saved PDF reports match your filters yet. Generate a PDF from the Dashboard Preview page.
          </div>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Saved reports table">
            <table className="w-full min-w-[700px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-sd-border bg-sd-ivory-soft text-left text-xs font-semibold text-sd-forest">
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Reporting Period</th>
                  <th className="px-3 py-2.5">Filename</th>
                  <th className="px-3 py-2.5">Owner Payout</th>
                  <th className="px-3 py-2.5">Generated</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sd-ivory">
                {filtered.map((rep) => {
                  const cust = customerMap.get(rep.customer_id);
                  const payout = rep.snapshot_json.financials?.ownerPayout ?? 0;
                  return (
                    <tr key={rep.id} className="hover:bg-sd-ivory-soft/50">
                      <th scope="row" className="px-3 py-3 text-left font-semibold text-sd-forest">
                        {cust?.name ?? rep.snapshot_json.customer.name}
                        <div className="text-[11px] font-normal text-sd-muted">
                          {cust?.customer_code ?? rep.snapshot_json.customer.customer_code}
                        </div>
                      </th>
                      <td className="px-3 py-3 text-xs font-medium">{rep.period_label}</td>
                      <td className="px-3 py-3 text-xs text-sd-muted">{rep.filename}</td>
                      <td className="px-3 py-3 text-xs font-semibold text-sd-forest">
                        {formatINR(payout)}
                      </td>
                      <td className="px-3 py-3 text-xs text-sd-muted">
                        {new Date(rep.created_at).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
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
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleRegenerate(rep)}
                            className="sd-btn-secondary px-2.5 py-1 text-xs"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            {busyId === rep.id ? 'Working…' : 'Regenerate'}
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
      </section>
    </div>
  );
}
