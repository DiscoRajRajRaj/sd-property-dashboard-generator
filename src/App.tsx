import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  PenSquare,
  Pin,
  PinOff,
  Upload,
  Users,
  X,
  Database,
  HardDrive,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  DashboardDataService,
  deriveAdminNotifications,
  type DataMode,
  type PortfolioData,
} from './services/dataService';
import { formatINR } from './utils/financials';
import { generatePdfBlob, triggerBlobDownload } from './services/pdfClient';
import { AuthAndSetupScreen } from './components/AuthAndSetupScreen';
import { OverviewPage } from './components/OverviewPage';
import { CustomersPage } from './components/CustomersPage';
import { CreateDashboardPage } from './components/CreateDashboardPage';
import { DashboardPreviewPage } from './components/DashboardPreviewPage';
import { SavedReportsPage } from './components/SavedReportsPage';
import { DocumentsPage } from './components/DocumentsPage';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import type { GeneratedReport, NavSection, ReportSnapshot } from './types/domain';

const EMPTY_PORTFOLIO: PortfolioData = {
  customers: [],
  properties: [],
  tenants: [],
  tenancies: [],
  statements: [],
  generatedReports: [],
  documents: [],
  notifications: [],
  rentRecords: [],
  maintenanceRequests: [],
  expenses: [],
  actionItems: [],
};

export function App() {
  const supabaseReady = isSupabaseConfigured();
  const [authChecked, setAuthChecked] = useState(!supabaseReady);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showSupabaseSetup, setShowSupabaseSetup] = useState(false);

  const activeMode: DataMode | null = useMemo(() => {
    if (supabaseReady && isAuthenticated) return 'supabase';
    if (!supabaseReady && !showSupabaseSetup) return 'local-preview';
    return null;
  }, [supabaseReady, isAuthenticated, showSupabaseSetup]);

  const service = useMemo(
    () => (activeMode ? new DashboardDataService(activeMode) : null),
    [activeMode]
  );

  const [nav, setNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [railPinned, setRailPinned] = useState(false);
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [portfolio, setPortfolio] = useState<PortfolioData>(EMPTY_PORTFOLIO);
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(11);
  const [selectedYear, setSelectedYear] = useState(2026);
  const [frozenSnapshot, setFrozenSnapshot] = useState<ReportSnapshot | null>(null);

  const [busySeed, setBusySeed] = useState(false);
  const [busyEmail, setBusyEmail] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const navigateWithTransition = useCallback((nextNav: NavSection) => {
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    if (
      typeof doc.startViewTransition === 'function' &&
      window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    ) {
      doc.startViewTransition(() => {
        setNav(nextNav);
      });
    } else {
      setNav(nextNav);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolledHeader(window.scrollY > 20);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = String(Date.now());
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 5000);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthChecked(true);
      return;
    }
    void supabase.auth.getSession().then(({ data }) => {
      setIsAuthenticated(Boolean(data.session));
      setAuthChecked(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthenticated(Boolean(session));
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  const refreshPortfolio = useCallback(async () => {
    if (!service) return;
    setLoadingPortfolio(true);
    try {
      const data = await service.loadPortfolio();
      setPortfolio(data);
      setSelectedCustomerId((prev) => {
        if (prev && data.customers.some((c) => c.id === prev)) return prev;
        return data.customers[0]?.id ?? '';
      });
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load workspace data');
    } finally {
      setLoadingPortfolio(false);
    }
  }, [service, showToast]);

  useEffect(() => {
    if (service) {
      void refreshPortfolio();
    }
  }, [service, refreshPortfolio]);

  const notifications = useMemo(() => deriveAdminNotifications(portfolio), [portfolio]);

  const totalMonthlyRentRoll = useMemo(
    () =>
      portfolio.properties
        .filter((p) => p.status !== 'Inactive')
        .reduce((sum, p) => sum + (Number(p.monthly_rent) || 0), 0),
    [portfolio.properties]
  );

  async function handleLoadSampleData() {
    if (!service) return;
    setBusySeed(true);
    try {
      await service.loadSampleDataIntoDatabase();
      await refreshPortfolio();
      showToast('success', 'Loaded sample data for Ravi Kumar & Meena Reddy (Oct & Nov 2026).');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load sample data');
    } finally {
      setBusySeed(false);
    }
  }

  async function handleClearAllLocalData() {
    if (!service || activeMode !== 'local-preview') return;
    service.clearLocalData();
    await refreshPortfolio();
    setSelectedCustomerId('');
    showToast('success', 'Cleared all sample data. Workspace is ready for your own clients.');
  }

  function handleExportBackup() {
    if (!service || activeMode !== 'local-preview') return;
    const json = service.exportLocalBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(blob, `SD_Consulting_Backup_${stamp}.json`);
    showToast('success', `Exported backup file SD_Consulting_Backup_${stamp}.json`);
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !service || activeMode !== 'local-preview') return;
    try {
      const text = await file.text();
      await service.importLocalBackupJson(text);
      await refreshPortfolio();
      showToast('success', `Restored workspace data from "${file.name}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to import backup file');
    }
  }

  async function handleSendEmailDigest() {
    if (notifications.length === 0) return;
    if (activeMode !== 'supabase' || !supabase) {
      showToast(
        'error',
        'Email reminders require connecting Supabase (optional) with the Edge Function deployed.'
      );
      return;
    }
    setBusyEmail(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-admin-reminder', {
        body: {
          subject: `SD Consulting — ${notifications.length} Portfolio Alert(s)`,
          items: notifications.slice(0, 15).map((n) => ({
            title: n.title,
            message: n.message,
            severity: n.severity,
          })),
        },
      });
      if (error) throw error;
      if (data?.sent) {
        showToast('success', `Email alert summary sent to ${data.targetEmail}.`);
      } else {
        showToast('error', data?.message || 'RESEND_API_KEY not configured in Supabase Secrets.');
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not invoke send-admin-reminder Edge Function.'
      );
    } finally {
      setBusyEmail(false);
    }
  }

  async function handleDownloadReport(report: GeneratedReport) {
    if (!service) return;
    try {
      const storedBlob = await service.downloadSavedReportPdf(report);
      if (storedBlob) {
        triggerBlobDownload(storedBlob, report.filename);
        showToast('success', `Downloaded ${report.filename}`);
        return;
      }
      const regeneratedBlob = await generatePdfBlob(report.snapshot_json, report.filename);
      triggerBlobDownload(regeneratedBlob, report.filename);
      showToast('success', `Generated & downloaded ${report.filename}`);
    } catch {
      handlePreviewReport(report);
      showToast('success', 'Opened report preview — slide to download A4 PDF.');
    }
  }

  function handlePreviewReport(report: GeneratedReport) {
    setFrozenSnapshot(report.snapshot_json);
    setSelectedCustomerId(report.customer_id);
    setSelectedMonth(report.report_month);
    setSelectedYear(report.report_year);
    navigateWithTransition('preview');
  }

  function handleOpenStatement(
    customerId: string,
    month: number,
    year: number,
    target: 'create' | 'preview'
  ) {
    setFrozenSnapshot(null);
    setSelectedCustomerId(customerId);
    setSelectedMonth(month);
    setSelectedYear(year);
    navigateWithTransition(target);
  }

  async function handleSignOut() {
    if (supabase && isAuthenticated) {
      await supabase.auth.signOut();
      setIsAuthenticated(false);
      setPortfolio(EMPTY_PORTFOLIO);
    } else {
      setShowSupabaseSetup(true);
    }
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-sd-ivory text-sm text-sd-forest">
        Loading SD Consulting Advisory Desk…
      </div>
    );
  }

  if (!activeMode || !service) {
    return (
      <AuthAndSetupScreen
        onAuthenticated={() => setIsAuthenticated(true)}
        onEnterLocalPreview={() => setShowSupabaseSetup(false)}
      />
    );
  }

  const navItems: Array<{
    id: NavSection;
    code: string;
    label: string;
    sub: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', code: '01', label: 'Overview', sub: 'Portfolio Pulse', icon: LayoutDashboard },
    { id: 'customers', code: '02', label: 'Customers', sub: 'Owners & Assets', icon: Users },
    { id: 'create', code: '03', label: 'Create Dashboard', sub: 'Monthly Ledger', icon: PenSquare },
    { id: 'reports', code: '04', label: 'Saved Reports', sub: 'PDF Archive', icon: FileSpreadsheet },
  ];

  const isNavActive = (id: NavSection) =>
    nav === id || (id === 'create' && nav === 'preview' && !frozenSnapshot);

  return (
    <div className="flex min-h-screen bg-sd-ivory text-sd-ink">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-[#0F2B24]/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Dynamic Hover-Expanding Forest Green Studio Rail */}
      <aside
        aria-label="Primary sidebar"
        className={`group/rail no-print fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col justify-between overflow-hidden border-r border-sd-forest-dark bg-sd-forest text-sd-ivory transition-[width,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          railPinned ? 'lg:w-72' : 'lg:w-[76px] lg:hover:w-72 lg:focus-within:w-72'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div>
          {/* Crest Header */}
          <div className="border-b border-sd-forest-light px-3.5 py-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-sd-ivory/40 bg-sd-forest-dark font-display text-base font-bold tracking-widest text-sd-ivory">
                  SD
                </div>
                <div
                  className={`whitespace-nowrap transition-all duration-300 ${
                    railPinned
                      ? 'opacity-100 translate-x-0'
                      : 'lg:opacity-0 lg:-translate-x-2 lg:group-hover/rail:opacity-100 lg:group-hover/rail:translate-x-0 lg:group-focus-within/rail:opacity-100 lg:group-focus-within/rail:translate-x-0'
                  }`}
                >
                  <div className="font-display text-base font-bold uppercase tracking-[0.14em]">
                    SD Consulting
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-[#C8C3B4]">
                    <span className="inline-block h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />
                    Private Advisory Desk
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setRailPinned((p) => !p)}
                aria-label={railPinned ? 'Unpin navigation menu' : 'Pin navigation menu open'}
                title={railPinned ? 'Collapse on mouse leave' : 'Pin sidebar open'}
                className={`hidden shrink-0 border border-sd-forest-light p-1.5 text-[#CBD6D1] transition-all duration-200 hover:border-sd-ivory/50 hover:text-white lg:inline-flex ${
                  railPinned
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100'
                }`}
              >
                {railPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="border border-sd-forest-light p-1 text-sd-ivory lg:hidden"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div
            className={`whitespace-nowrap px-5 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9EB0AA] transition-opacity duration-200 ${
              railPinned
                ? 'opacity-100'
                : 'lg:opacity-0 lg:group-hover/rail:opacity-100 lg:group-focus-within/rail:opacity-100'
            }`}
          >
            Workspace Index
          </div>

          <nav aria-label="Main navigation" className="space-y-1 px-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    if (item.id !== 'preview') setFrozenSnapshot(null);
                    navigateWithTransition(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`group flex w-full items-center border-l-4 py-3 text-left transition-all duration-200 ${
                    active
                      ? 'border-sd-ivory bg-sd-forest-dark text-sd-ivory shadow-[inset_0_0_0_1px_rgba(244,240,230,0.12)]'
                      : 'border-transparent text-[#DDE5E2] hover:border-sd-ivory/40 hover:bg-sd-forest-light hover:text-white'
                  }`}
                >
                  {/* Fixed-width left icon anchor so icons never shift during hover expansion */}
                  <div className="flex w-[52px] shrink-0 flex-col items-center justify-center gap-0.5">
                    <Icon
                      className={`h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110 ${
                        active ? 'text-sd-ivory' : 'text-[#A9B8B2] group-hover:text-sd-ivory'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={`font-mono text-[9px] font-bold ${
                        active ? 'text-sd-ivory' : 'text-[#8FA39C]'
                      }`}
                    >
                      {item.code}
                    </span>
                  </div>

                  {/* Expanding Label & Subtitle */}
                  <div
                    className={`flex flex-1 items-center justify-between pr-3.5 whitespace-nowrap transition-all duration-300 ${
                      railPinned
                        ? 'opacity-100 translate-x-0'
                        : 'lg:opacity-0 lg:-translate-x-2 lg:group-hover/rail:opacity-100 lg:group-hover/rail:translate-x-0 lg:group-focus-within/rail:opacity-100 lg:group-focus-within/rail:translate-x-0'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold leading-tight">{item.label}</div>
                      <div className="text-[10px] uppercase tracking-wider text-[#A9B8B2]">
                        {item.sub}
                      </div>
                    </div>
                    {active && <span className="h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />}
                  </div>
                </button>
              );
            })}

            <div className="my-3 border-t border-sd-forest-light" />

            <button
              type="button"
              title="Documents Vault"
              onClick={() => {
                navigateWithTransition('documents');
                setMobileMenuOpen(false);
              }}
              className={`group flex w-full items-center border-l-4 py-2.5 text-left transition-all duration-200 ${
                nav === 'documents'
                  ? 'border-sd-ivory bg-sd-forest-dark text-sd-ivory shadow-[inset_0_0_0_1px_rgba(244,240,230,0.12)]'
                  : 'border-transparent text-[#DDE5E2] hover:border-sd-ivory/40 hover:bg-sd-forest-light hover:text-white'
              }`}
            >
              <div className="flex w-[52px] shrink-0 flex-col items-center justify-center gap-0.5">
                <FolderOpen
                  className={`h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110 ${
                    nav === 'documents' ? 'text-sd-ivory' : 'text-[#A9B8B2] group-hover:text-sd-ivory'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`font-mono text-[9px] font-bold ${
                    nav === 'documents' ? 'text-sd-ivory' : 'text-[#8FA39C]'
                  }`}
                >
                  05
                </span>
              </div>
              <div
                className={`flex flex-1 items-center justify-between pr-3.5 whitespace-nowrap transition-all duration-300 ${
                  railPinned
                    ? 'opacity-100 translate-x-0'
                    : 'lg:opacity-0 lg:-translate-x-2 lg:group-hover/rail:opacity-100 lg:group-hover/rail:translate-x-0 lg:group-focus-within/rail:opacity-100 lg:group-focus-within/rail:translate-x-0'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold leading-tight">Documents Vault</div>
                  <div className="text-[10px] uppercase tracking-wider text-[#A9B8B2]">
                    Deeds &amp; Receipts
                  </div>
                </div>
                {nav === 'documents' && <span className="h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />}
              </div>
            </button>
          </nav>
        </div>

        <div className="space-y-2 border-t border-sd-forest-light p-3">
          <div
            title={activeMode === 'supabase' ? 'Supabase Live' : 'Saved on PC Disk'}
            className="flex items-center justify-between border border-sd-forest-light bg-sd-forest-dark px-3 py-2 text-[11px]"
          >
            <span className="flex items-center gap-2.5 overflow-hidden">
              {activeMode === 'supabase' ? (
                <Database className="h-4 w-4 shrink-0 text-sd-ivory" aria-hidden="true" />
              ) : (
                <HardDrive className="h-4 w-4 shrink-0 text-sd-ivory" aria-hidden="true" />
              )}
              <span
                className={`whitespace-nowrap font-medium transition-opacity duration-200 ${
                  railPinned
                    ? 'opacity-100'
                    : 'lg:opacity-0 lg:group-hover/rail:opacity-100 lg:group-focus-within/rail:opacity-100'
                }`}
              >
                {activeMode === 'supabase' ? 'Supabase Live' : 'Saved on PC Disk'}
              </span>
            </span>
            <span className="h-2 w-2 shrink-0 bg-emerald-400" />
          </div>

          {activeMode === 'local-preview' && (
            <div
              className={`grid gap-1.5 ${
                railPinned
                  ? 'grid-cols-2'
                  : 'grid-cols-2 lg:grid-cols-1 lg:group-hover/rail:grid-cols-2 lg:group-focus-within/rail:grid-cols-2'
              }`}
            >
              <button
                type="button"
                title="Export Backup JSON"
                onClick={handleExportBackup}
                className="flex items-center justify-center gap-1.5 border border-sd-forest-light bg-sd-forest-dark px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-sd-ivory transition-colors hover:bg-sd-forest-light"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                  className={`whitespace-nowrap ${
                    railPinned
                      ? 'inline'
                      : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                  }`}
                >
                  Backup
                </span>
              </button>
              <button
                type="button"
                title="Restore Backup JSON"
                onClick={() => importInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 border border-sd-forest-light bg-sd-forest-dark px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-sd-ivory transition-colors hover:bg-sd-forest-light"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                  className={`whitespace-nowrap ${
                    railPinned
                      ? 'inline'
                      : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                  }`}
                >
                  Restore
                </span>
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportBackup}
              />
            </div>
          )}

          <button
            type="button"
            title={activeMode === 'supabase' ? 'Sign Out' : 'Connect Supabase (Optional)'}
            onClick={handleSignOut}
            className="flex w-full items-center justify-center gap-2 border border-sd-ivory/35 px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-sd-ivory transition-colors hover:bg-sd-forest-light"
          >
            {activeMode === 'supabase' ? (
              <>
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                  className={`whitespace-nowrap ${
                    railPinned
                      ? 'inline'
                      : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                  }`}
                >
                  Sign Out
                </span>
              </>
            ) : (
              <>
                <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                  className={`whitespace-nowrap ${
                    railPinned
                      ? 'inline'
                      : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                  }`}
                >
                  Connect Supabase
                </span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="sd-editorial-grid flex min-w-0 flex-1 flex-col">
        {/* Top Mobile Bar */}
        <header className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-sd-border bg-white/95 px-4 py-3 backdrop-blur-sm lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="border border-sd-forest p-2 text-sd-forest"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-sm font-bold uppercase tracking-widest text-sd-forest">
            SD Consulting
          </span>
          <span className="border border-sd-forest px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sd-forest">
            {activeMode === 'supabase' ? 'Live' : 'Disk'}
          </span>
        </header>

        {/* Scroll-Reactive Desktop Sticky Telemetry Header + Top Scroll Progress Ribbon */}
        <div
          className={`no-print sticky top-0 z-20 hidden border-b border-sd-border bg-white/95 backdrop-blur-sm transition-all duration-300 lg:block ${
            scrolledHeader ? 'shadow-[0_6px_20px_rgba(23,63,53,0.08)]' : ''
          }`}
        >
          {/* Native Scroll-Driven Progress Indicator */}
          <div className="h-[3px] w-full bg-sd-ivory">
            <div className="sd-scroll-progress-bar h-full w-full bg-sd-forest" />
          </div>

          <div
            className={`flex items-center justify-between px-6 transition-all duration-300 ${
              scrolledHeader ? 'py-2' : 'py-3'
            }`}
          >
            <div className="flex items-center gap-6 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">Clients</span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {portfolio.customers.length}
                </span>
              </div>
              <span className="text-sd-border">|</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">Properties</span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {portfolio.properties.length}
                </span>
              </div>
              <span className="text-sd-border">|</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">
                  Monthly Rent Roll
                </span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {formatINR(totalMonthlyRentRoll)}
                </span>
              </div>
              <span className="text-sd-border">|</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">
                  PDFs Archived
                </span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {portfolio.generatedReports.length}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-sd-forest">
              <span className="inline-block h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />
              SD Consulting · A4 Report Studio
            </div>
          </div>
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {loadingPortfolio && portfolio.customers.length === 0 ? (
            <div className="sd-card p-10 text-center text-sm text-sd-muted">
              Loading portfolio workspace…
            </div>
          ) : (
            <div key={nav} className="sd-page-enter">
              {nav === 'overview' && (
                <OverviewPage
                  customers={portfolio.customers}
                  properties={portfolio.properties}
                  statements={portfolio.statements}
                  generatedReports={portfolio.generatedReports}
                  rentRecords={portfolio.rentRecords}
                  expenses={portfolio.expenses}
                  actionItems={portfolio.actionItems}
                  notifications={notifications}
                  busySeed={busySeed}
                  busyEmail={busyEmail}
                  isLocalMode={activeMode === 'local-preview'}
                  onCreateNewReport={() => {
                    setFrozenSnapshot(null);
                    navigateWithTransition('create');
                  }}
                  onOpenStatement={handleOpenStatement}
                  onDownloadReport={handleDownloadReport}
                  onPreviewReport={handlePreviewReport}
                  onLoadSampleData={handleLoadSampleData}
                  onClearAllLocalData={handleClearAllLocalData}
                  onSendEmailDigest={handleSendEmailDigest}
                />
              )}

              {nav === 'customers' && (
                <CustomersPage
                  customers={portfolio.customers}
                  properties={portfolio.properties}
                  tenancies={portfolio.tenancies}
                  statements={portfolio.statements}
                  generatedReports={portfolio.generatedReports}
                  service={service}
                  onRefresh={refreshPortfolio}
                  onToast={showToast}
                  onOpenStatement={handleOpenStatement}
                  onDownloadReport={handleDownloadReport}
                  onPreviewReport={handlePreviewReport}
                />
              )}

              {nav === 'create' && (
                <CreateDashboardPage
                  customers={portfolio.customers}
                  properties={portfolio.properties}
                  selectedCustomerId={selectedCustomerId}
                  selectedMonth={selectedMonth}
                  selectedYear={selectedYear}
                  onSelectTarget={(cid, m, y) => {
                    setFrozenSnapshot(null);
                    setSelectedCustomerId(cid);
                    setSelectedMonth(m);
                    setSelectedYear(y);
                  }}
                  service={service}
                  onRefreshPortfolio={refreshPortfolio}
                  onOpenPreview={() => {
                    setFrozenSnapshot(null);
                    navigateWithTransition('preview');
                  }}
                  onToast={showToast}
                />
              )}

              {nav === 'preview' && (
                <DashboardPreviewPage
                  customers={portfolio.customers}
                  properties={portfolio.properties}
                  statements={portfolio.statements}
                  selectedCustomerId={selectedCustomerId}
                  selectedMonth={selectedMonth}
                  selectedYear={selectedYear}
                  frozenSnapshot={frozenSnapshot}
                  onSelectTarget={(cid, m, y) => {
                    setFrozenSnapshot(null);
                    setSelectedCustomerId(cid);
                    setSelectedMonth(m);
                    setSelectedYear(y);
                  }}
                  onClearFrozenSnapshot={() => setFrozenSnapshot(null)}
                  onBackToEditor={() => {
                    setFrozenSnapshot(null);
                    navigateWithTransition('create');
                  }}
                  service={service}
                  onRefreshPortfolio={refreshPortfolio}
                  onToast={showToast}
                />
              )}

              {nav === 'reports' && (
                <SavedReportsPage
                  customers={portfolio.customers}
                  properties={portfolio.properties}
                  generatedReports={portfolio.generatedReports}
                  service={service}
                  onRefreshPortfolio={refreshPortfolio}
                  onPreviewReport={handlePreviewReport}
                  onDownloadReport={handleDownloadReport}
                  onToast={showToast}
                />
              )}

              {nav === 'documents' && (
                <DocumentsPage
                  customers={portfolio.customers}
                  properties={portfolio.properties}
                  documents={portfolio.documents}
                  service={service}
                  onRefreshPortfolio={refreshPortfolio}
                  onToast={showToast}
                />
              )}
            </div>
          )}
        </main>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;
