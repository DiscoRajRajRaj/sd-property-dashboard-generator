import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { SAMPLE_SEED_DATA, type LocalStoreState } from '../lib/demoSeed';
import {
  buildReportFilename,
  calculateFinancialSummary,
  computeRentLine,
  formatPeriodLabel,
  getPreviousMonthYear,
} from '../utils/financials';
import type {
  ActionItem,
  AdminNotification,
  Customer,
  DocumentType,
  Expense,
  GeneratedReport,
  MaintenanceRequest,
  MonthlyRentRecord,
  MonthlyStatement,
  Property,
  PropertyDocument,
  RentPayment,
  ReportSnapshot,
  StatementBundle,
  Tenancy,
  Tenant,
} from '../types/domain';

const LOCAL_STORE_KEY = 'sd_consulting_preview_v1';
const LOCAL_PDF_BLOBS_KEY = 'sd_consulting_preview_pdfs_v1';

export type DataMode = 'supabase' | 'local-preview';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let diskSyncEnabled = true;

function syncToDiskAsync(state: LocalStoreState): void {
  if (!diskSyncEnabled || typeof fetch !== 'function') return;
  void fetch('/api/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  }).catch(() => {
    // Graceful fallback: localStorage remains updated even if local server is offline.
  });
}

async function loadDiskOrLocalStore(): Promise<{ state: LocalStoreState; diskBacked: boolean }> {
  try {
    const res = await fetch('/api/data');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = (await res.json()) as { exists?: boolean; data?: LocalStoreState | null };
      if (json.exists && json.data && Array.isArray(json.data.customers)) {
        localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(json.data));
        return { state: json.data, diskBacked: true };
      }
      const local = loadLocalStore();
      syncToDiskAsync(local);
      return { state: local, diskBacked: true };
    }
    // Static hosting (e.g., GitHub Pages) does not have /api/data
    diskSyncEnabled = false;
  } catch {
    diskSyncEnabled = false;
  }
  return { state: loadLocalStore(), diskBacked: false };
}

function loadLocalStore(): LocalStoreState {
  const raw = localStorage.getItem(LOCAL_STORE_KEY);
  if (!raw) {
    const initial = structuredClone(SAMPLE_SEED_DATA);
    localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(initial));
    return initial;
  }
  return JSON.parse(raw) as LocalStoreState;
}

function saveLocalStore(state: LocalStoreState): void {
  localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(state));
  syncToDiskAsync(state);
}

function loadLocalPdfMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_PDF_BLOBS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveLocalPdfBase64(key: string, base64: string): void {
  try {
    const map = loadLocalPdfMap();
    map[key] = base64;
    localStorage.setItem(LOCAL_PDF_BLOBS_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota overflow in preview mode; report snapshot still regenerates PDF on demand.
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mime = 'application/pdf'): Blob {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export interface OverviewStats {
  totalCustomers: number;
  totalProperties: number;
  totalReports: number;
  latestReports: Array<GeneratedReport & { customer_name?: string }>;
}

export interface PortfolioData {
  customers: Customer[];
  properties: Property[];
  tenants: Tenant[];
  tenancies: Tenancy[];
  statements: MonthlyStatement[];
  generatedReports: GeneratedReport[];
  documents: PropertyDocument[];
  notifications: AdminNotification[];
  rentRecords: MonthlyRentRecord[];
  maintenanceRequests: MaintenanceRequest[];
  expenses: Expense[];
  actionItems: ActionItem[];
}

export class DashboardDataService {
  private mode: DataMode;

  constructor(mode: DataMode) {
    this.mode = mode;
  }

  getMode(): DataMode {
    return this.mode;
  }

  clearLocalData(): void {
    const emptyState: LocalStoreState = {
      customers: [],
      properties: [],
      tenants: [],
      tenancies: [],
      statements: [],
      rentRecords: [],
      rentPayments: [],
      expenses: [],
      maintenanceRequests: [],
      actionItems: [],
      documents: [],
      generatedReports: [],
      notifications: [],
      seqCounter: 0,
    };
    saveLocalStore(emptyState);
    localStorage.removeItem(LOCAL_PDF_BLOBS_KEY);
  }

  exportLocalBackupJson(): string {
    const state = loadLocalStore();
    return JSON.stringify(state, null, 2);
  }

  async importLocalBackupJson(jsonText: string): Promise<void> {
    const parsed = JSON.parse(jsonText) as Partial<LocalStoreState>;
    if (!parsed || !Array.isArray(parsed.customers) || !Array.isArray(parsed.properties)) {
      throw new Error('Invalid backup file format. Expected SD Consulting JSON backup.');
    }
    const normalized: LocalStoreState = {
      customers: parsed.customers ?? [],
      properties: parsed.properties ?? [],
      tenants: parsed.tenants ?? [],
      tenancies: parsed.tenancies ?? [],
      statements: parsed.statements ?? [],
      rentRecords: parsed.rentRecords ?? [],
      rentPayments: parsed.rentPayments ?? [],
      expenses: parsed.expenses ?? [],
      maintenanceRequests: parsed.maintenanceRequests ?? [],
      actionItems: parsed.actionItems ?? [],
      documents: parsed.documents ?? [],
      generatedReports: parsed.generatedReports ?? [],
      notifications: parsed.notifications ?? [],
      seqCounter: typeof parsed.seqCounter === 'number' ? parsed.seqCounter : parsed.customers.length,
    };
    saveLocalStore(normalized);
  }

  private get db() {
    if (!supabase || !isSupabaseConfigured()) {
      throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.');
    }
    return supabase;
  }

  async loadPortfolio(): Promise<PortfolioData> {
    if (this.mode === 'local-preview') {
      const { state: s } = await loadDiskOrLocalStore();
      const tenantById = new Map(s.tenants.map((t) => [t.id, t]));
      return {
        customers: [...s.customers].sort((a, b) => a.name.localeCompare(b.name)),
        properties: s.properties,
        tenants: s.tenants,
        tenancies: s.tenancies.map((tn) => ({ ...tn, tenant: tenantById.get(tn.tenant_id) })),
        statements: [...s.statements].sort(
          (a, b) => b.report_year - a.report_year || b.report_month - a.report_month
        ),
        generatedReports: [...s.generatedReports].sort(
          (a, b) => b.created_at.localeCompare(a.created_at)
        ),
        documents: [...s.documents].sort((a, b) => b.created_at.localeCompare(a.created_at)),
        notifications: s.notifications,
        rentRecords: s.rentRecords,
        maintenanceRequests: s.maintenanceRequests,
        expenses: s.expenses,
        actionItems: s.actionItems,
      };
    }

    const db = this.db;
    const [
      customersRes,
      propertiesRes,
      tenantsRes,
      tenanciesRes,
      statementsRes,
      reportsRes,
      docsRes,
      notifRes,
      rentRecRes,
      maintRes,
      expRes,
      actionsRes,
    ] = await Promise.all([
      db.from('customers').select('*').order('name', { ascending: true }),
      db.from('properties').select('*').order('name', { ascending: true }),
      db.from('tenants').select('*').order('full_name', { ascending: true }),
      db.from('tenancies').select('*, tenant:tenants(*)').order('created_at', { ascending: false }),
      db
        .from('monthly_statements')
        .select('*')
        .order('report_year', { ascending: false })
        .order('report_month', { ascending: false }),
      db.from('generated_reports').select('*').order('created_at', { ascending: false }),
      db.from('documents').select('*').order('created_at', { ascending: false }),
      db.from('notifications').select('*').order('created_at', { ascending: false }),
      db.from('monthly_rent_records').select('*'),
      db.from('maintenance_requests').select('*'),
      db.from('expenses').select('*'),
      db.from('action_items').select('*'),
    ]);

    for (const r of [
      customersRes,
      propertiesRes,
      tenantsRes,
      tenanciesRes,
      statementsRes,
      reportsRes,
      docsRes,
      notifRes,
      rentRecRes,
      maintRes,
      expRes,
      actionsRes,
    ]) {
      if (r.error) throw new Error(r.error.message);
    }

    return {
      customers: (customersRes.data ?? []) as Customer[],
      properties: (propertiesRes.data ?? []) as Property[],
      tenants: (tenantsRes.data ?? []) as Tenant[],
      tenancies: (tenanciesRes.data ?? []) as Tenancy[],
      statements: (statementsRes.data ?? []) as MonthlyStatement[],
      generatedReports: (reportsRes.data ?? []) as GeneratedReport[],
      documents: (docsRes.data ?? []) as PropertyDocument[],
      notifications: (notifRes.data ?? []) as AdminNotification[],
      rentRecords: (rentRecRes.data ?? []) as MonthlyRentRecord[],
      maintenanceRequests: (maintRes.data ?? []) as MaintenanceRequest[],
      expenses: (expRes.data ?? []) as Expense[],
      actionItems: (actionsRes.data ?? []) as ActionItem[],
    };
  }

  // --------------------------------------------------------------------------
  // CUSTOMERS CRUD
  // --------------------------------------------------------------------------
  async createCustomer(input: {
    name: string;
    email: string;
    phone: string;
    address: string;
    notes: string;
  }): Promise<Customer> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.seqCounter += 1;
      const now = new Date().toISOString();
      const customer: Customer = {
        id: uuid(),
        customer_code: `SDC-${String(s.seqCounter).padStart(4, '0')}`,
        name: input.name.trim(),
        email: input.email.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        notes: input.notes.trim(),
        created_at: now,
        updated_at: now,
      };
      s.customers.push(customer);
      saveLocalStore(s);
      return customer;
    }

    const { data, error } = await this.db
      .from('customers')
      .insert({
        customer_code: '',
        name: input.name.trim(),
        email: input.email.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        notes: input.notes.trim(),
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Customer;
  }

  async updateCustomer(
    id: string,
    input: Partial<Pick<Customer, 'name' | 'email' | 'phone' | 'address' | 'notes'>>
  ): Promise<Customer> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.customers.findIndex((c) => c.id === id);
      if (idx < 0) throw new Error('Customer not found');
      s.customers[idx] = { ...s.customers[idx], ...input, updated_at: new Date().toISOString() };
      saveLocalStore(s);
      return s.customers[idx];
    }

    const { data, error } = await this.db
      .from('customers')
      .update(input)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Customer;
  }

  async deleteCustomer(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const propIds = new Set(s.properties.filter((p) => p.customer_id === id).map((p) => p.id));
      s.customers = s.customers.filter((c) => c.id !== id);
      s.properties = s.properties.filter((p) => p.customer_id !== id);
      s.tenancies = s.tenancies.filter((t) => !propIds.has(t.property_id));
      s.statements = s.statements.filter((st) => st.customer_id !== id);
      s.rentRecords = s.rentRecords.filter((r) => r.customer_id !== id);
      s.rentPayments = s.rentPayments.filter((p) => p.customer_id !== id);
      s.expenses = s.expenses.filter((e) => e.customer_id !== id);
      s.maintenanceRequests = s.maintenanceRequests.filter((m) => m.customer_id !== id);
      s.actionItems = s.actionItems.filter((a) => a.customer_id !== id);
      s.documents = s.documents.filter((d) => d.customer_id !== id);
      s.generatedReports = s.generatedReports.filter((g) => g.customer_id !== id);
      s.notifications = s.notifications.filter((n) => n.customer_id !== id);
      saveLocalStore(s);
      return;
    }

    const { error } = await this.db.from('customers').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // PROPERTIES CRUD
  // --------------------------------------------------------------------------
  async createProperty(input: {
    customer_id: string;
    name: string;
    address: string;
    property_type: string;
    monthly_rent: number;
    security_deposit: number;
    status: Property['status'];
    notes: string;
  }): Promise<Property> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const now = new Date().toISOString();
      const prop: Property = {
        id: uuid(),
        ...input,
        monthly_rent: Math.max(0, input.monthly_rent),
        security_deposit: Math.max(0, input.security_deposit),
        created_at: now,
        updated_at: now,
      };
      s.properties.push(prop);
      saveLocalStore(s);
      return prop;
    }

    const { data, error } = await this.db
      .from('properties')
      .insert({
        ...input,
        monthly_rent: Math.max(0, input.monthly_rent),
        security_deposit: Math.max(0, input.security_deposit),
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Property;
  }

  async updateProperty(
    id: string,
    input: Partial<
      Pick<Property, 'name' | 'address' | 'property_type' | 'monthly_rent' | 'security_deposit' | 'status' | 'notes'>
    >
  ): Promise<Property> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.properties.findIndex((p) => p.id === id);
      if (idx < 0) throw new Error('Property not found');
      s.properties[idx] = { ...s.properties[idx], ...input, updated_at: new Date().toISOString() };
      saveLocalStore(s);
      return s.properties[idx];
    }

    const { data, error } = await this.db
      .from('properties')
      .update(input)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Property;
  }

  async deleteProperty(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.properties = s.properties.filter((p) => p.id !== id);
      s.tenancies = s.tenancies.filter((t) => t.property_id !== id);
      s.rentRecords = s.rentRecords.filter((r) => r.property_id !== id);
      s.rentPayments = s.rentPayments.filter((p) => p.property_id !== id);
      s.expenses = s.expenses.filter((e) => e.property_id !== id);
      s.maintenanceRequests = s.maintenanceRequests.filter((m) => m.property_id !== id);
      s.actionItems = s.actionItems.filter((a) => a.property_id !== id);
      saveLocalStore(s);
      return;
    }

    const { error } = await this.db.from('properties').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // TENANTS & TENANCY HISTORY (Preserves historical tenancy records!)
  // --------------------------------------------------------------------------
  async assignOrUpdateTenant(input: {
    property_id: string;
    existing_tenancy_id?: string | null;
    existing_tenant_id?: string | null;
    full_name: string;
    phone: string;
    email: string;
    monthly_rent: number;
    lease_start_date: string | null;
    lease_end_date: string | null;
    tenant_status: Tenant['status'];
    replace_previous_tenancy: boolean;
    notes?: string;
  }): Promise<Tenancy> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const now = new Date().toISOString();

      if (!input.replace_previous_tenancy && input.existing_tenancy_id && input.existing_tenant_id) {
        const tIdx = s.tenants.findIndex((t) => t.id === input.existing_tenant_id);
        if (tIdx >= 0) {
          s.tenants[tIdx] = {
            ...s.tenants[tIdx],
            full_name: input.full_name.trim(),
            phone: input.phone.trim(),
            email: input.email.trim(),
            status: input.tenant_status,
            updated_at: now,
          };
        }
        const tnIdx = s.tenancies.findIndex((tn) => tn.id === input.existing_tenancy_id);
        if (tnIdx >= 0) {
          s.tenancies[tnIdx] = {
            ...s.tenancies[tnIdx],
            monthly_rent: Math.max(0, input.monthly_rent),
            lease_start_date: input.lease_start_date || null,
            lease_end_date: input.lease_end_date || null,
            status: input.tenant_status === 'Past' ? 'Ended' : input.tenant_status === 'Notice Period' ? 'Notice Period' : 'Active',
            is_current: input.tenant_status !== 'Past',
            notes: input.notes ?? '',
            updated_at: now,
          };
          saveLocalStore(s);
          return { ...s.tenancies[tnIdx], tenant: s.tenants[tIdx] };
        }
      }

      // Close previous current tenancies on this property without deleting history
      for (let i = 0; i < s.tenancies.length; i++) {
        if (s.tenancies[i].property_id === input.property_id && s.tenancies[i].is_current) {
          s.tenancies[i] = {
            ...s.tenancies[i],
            is_current: false,
            status: 'Ended',
            updated_at: now,
          };
          const prevTenantIdx = s.tenants.findIndex((t) => t.id === s.tenancies[i].tenant_id);
          if (prevTenantIdx >= 0) {
            s.tenants[prevTenantIdx] = { ...s.tenants[prevTenantIdx], status: 'Past', updated_at: now };
          }
        }
      }

      const tenant: Tenant = {
        id: uuid(),
        full_name: input.full_name.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        status: input.tenant_status,
        notes: input.notes ?? '',
        created_at: now,
        updated_at: now,
      };
      s.tenants.push(tenant);

      const tenancy: Tenancy = {
        id: uuid(),
        property_id: input.property_id,
        tenant_id: tenant.id,
        monthly_rent: Math.max(0, input.monthly_rent),
        lease_start_date: input.lease_start_date || null,
        lease_end_date: input.lease_end_date || null,
        status: input.tenant_status === 'Past' ? 'Ended' : input.tenant_status === 'Notice Period' ? 'Notice Period' : 'Active',
        is_current: input.tenant_status !== 'Past',
        notes: input.notes ?? '',
        created_at: now,
        updated_at: now,
      };
      s.tenancies.push(tenancy);
      saveLocalStore(s);
      return { ...tenancy, tenant };
    }

    const db = this.db;
    if (!input.replace_previous_tenancy && input.existing_tenancy_id && input.existing_tenant_id) {
      const { error: tErr } = await db
        .from('tenants')
        .update({
          full_name: input.full_name.trim(),
          phone: input.phone.trim(),
          email: input.email.trim(),
          status: input.tenant_status,
        })
        .eq('id', input.existing_tenant_id);
      if (tErr) throw new Error(tErr.message);

      const { data: tnData, error: tnErr } = await db
        .from('tenancies')
        .update({
          monthly_rent: Math.max(0, input.monthly_rent),
          lease_start_date: input.lease_start_date || null,
          lease_end_date: input.lease_end_date || null,
          status:
            input.tenant_status === 'Past'
              ? 'Ended'
              : input.tenant_status === 'Notice Period'
                ? 'Notice Period'
                : 'Active',
          is_current: input.tenant_status !== 'Past',
          notes: input.notes ?? '',
        })
        .eq('id', input.existing_tenancy_id)
        .select('*, tenant:tenants(*)')
        .single();
      if (tnErr) throw new Error(tnErr.message);
      return tnData as Tenancy;
    }

    // Archive existing current tenancy on this property
    const { data: activeTenancies } = await db
      .from('tenancies')
      .select('id, tenant_id')
      .eq('property_id', input.property_id)
      .eq('is_current', true);

    if (activeTenancies && activeTenancies.length > 0) {
      const activeIds = activeTenancies.map((a) => a.id);
      const activeTenantIds = activeTenancies.map((a) => a.tenant_id);
      await db.from('tenancies').update({ is_current: false, status: 'Ended' }).in('id', activeIds);
      await db.from('tenants').update({ status: 'Past' }).in('id', activeTenantIds);
    }

    const { data: newTenant, error: tenantErr } = await db
      .from('tenants')
      .insert({
        full_name: input.full_name.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        status: input.tenant_status,
        notes: input.notes ?? '',
      })
      .select()
      .single();
    if (tenantErr) throw new Error(tenantErr.message);

    const { data: newTenancy, error: tenancyErr } = await db
      .from('tenancies')
      .insert({
        property_id: input.property_id,
        tenant_id: newTenant.id,
        monthly_rent: Math.max(0, input.monthly_rent),
        lease_start_date: input.lease_start_date || null,
        lease_end_date: input.lease_end_date || null,
        status:
          input.tenant_status === 'Past'
            ? 'Ended'
            : input.tenant_status === 'Notice Period'
              ? 'Notice Period'
              : 'Active',
        is_current: input.tenant_status !== 'Past',
        notes: input.notes ?? '',
      })
      .select('*, tenant:tenants(*)')
      .single();
    if (tenancyErr) throw new Error(tenancyErr.message);
    return newTenancy as Tenancy;
  }

  // --------------------------------------------------------------------------
  // MONTHLY STATEMENT BUNDLE (Retrieve or Auto-Initialize from Customer Props)
  // --------------------------------------------------------------------------
  async getOrCreateStatementBundle(
    customerId: string,
    month: number,
    year: number
  ): Promise<StatementBundle> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      let stmt = s.statements.find(
        (st) => st.customer_id === customerId && st.report_month === month && st.report_year === year
      );
      const now = new Date().toISOString();

      if (!stmt) {
        const props = s.properties.filter((p) => p.customer_id === customerId && p.status !== 'Inactive');
        const tenantMap = new Map(s.tenants.map((t) => [t.id, t]));
        stmt = {
          id: uuid(),
          customer_id: customerId,
          report_month: month,
          report_year: year,
          period_label: formatPeriodLabel(month, year),
          management_fee: 0,
          additional_notes: '',
          status: 'draft',
          total_rent_due: 0,
          total_rent_collected: 0,
          total_expenses: 0,
          owner_payout: 0,
          finalized_at: null,
          created_at: now,
          updated_at: now,
        };
        s.statements.push(stmt);

        for (const prop of props) {
          const curTenancy = s.tenancies.find((t) => t.property_id === prop.id && t.is_current);
          const curTenant = curTenancy ? tenantMap.get(curTenancy.tenant_id) : undefined;
          const rentDue = curTenancy ? curTenancy.monthly_rent : prop.monthly_rent;
          s.rentRecords.push({
            id: uuid(),
            statement_id: stmt.id,
            customer_id: customerId,
            property_id: prop.id,
            tenancy_id: curTenancy?.id ?? null,
            tenant_name_snapshot: curTenant?.full_name ?? (prop.status === 'Vacant' ? 'Vacant' : 'Unassigned'),
            rent_due: rentDue,
            amount_collected: 0,
            advance_applied: 0,
            outstanding_balance: rentDue,
            payment_status: rentDue === 0 ? 'Paid' : 'Unpaid',
            notes: '',
            created_at: now,
            updated_at: now,
          });
        }
        const summary = calculateFinancialSummary(
          s.rentRecords.filter((r) => r.statement_id === stmt!.id),
          [],
          0
        );
        stmt.total_rent_due = summary.totalRentDue;
        stmt.total_rent_collected = summary.totalRentCollected;
        stmt.total_expenses = summary.totalPaidExpenses;
        stmt.owner_payout = summary.ownerPayout;
        saveLocalStore(s);
      } else {
        // Ensure any newly added customer properties also appear if missing from draft statement
        const existingPropIds = new Set(
          s.rentRecords.filter((r) => r.statement_id === stmt!.id).map((r) => r.property_id)
        );
        const props = s.properties.filter(
          (p) => p.customer_id === customerId && p.status !== 'Inactive' && !existingPropIds.has(p.id)
        );
        if (props.length > 0 && stmt.status === 'draft') {
          const tenantMap = new Map(s.tenants.map((t) => [t.id, t]));
          for (const prop of props) {
            const curTenancy = s.tenancies.find((t) => t.property_id === prop.id && t.is_current);
            const curTenant = curTenancy ? tenantMap.get(curTenancy.tenant_id) : undefined;
            const rentDue = curTenancy ? curTenancy.monthly_rent : prop.monthly_rent;
            s.rentRecords.push({
              id: uuid(),
              statement_id: stmt.id,
              customer_id: customerId,
              property_id: prop.id,
              tenancy_id: curTenancy?.id ?? null,
              tenant_name_snapshot: curTenant?.full_name ?? (prop.status === 'Vacant' ? 'Vacant' : 'Unassigned'),
              rent_due: rentDue,
              amount_collected: 0,
              advance_applied: 0,
              outstanding_balance: rentDue,
              payment_status: rentDue === 0 ? 'Paid' : 'Unpaid',
              notes: '',
              created_at: now,
              updated_at: now,
            });
          }
          saveLocalStore(s);
        }
      }

      return {
        statement: stmt,
        rentRecords: s.rentRecords.filter((r) => r.statement_id === stmt!.id),
        rentPayments: s.rentPayments.filter((p) => p.statement_id === stmt!.id),
        expenses: s.expenses.filter((e) => e.statement_id === stmt!.id),
        maintenanceRequests: s.maintenanceRequests.filter((m) => m.statement_id === stmt!.id),
        actionItems: s.actionItems.filter((a) => a.statement_id === stmt!.id),
      };
    }

    const db = this.db;
    const { data: existingStmt, error: stmtErr } = await db
      .from('monthly_statements')
      .select('*')
      .eq('customer_id', customerId)
      .eq('report_month', month)
      .eq('report_year', year)
      .maybeSingle();
    if (stmtErr) throw new Error(stmtErr.message);

    let statement = existingStmt as MonthlyStatement | null;
    if (!statement) {
      const { data: createdStmt, error: createErr } = await db
        .from('monthly_statements')
        .insert({
          customer_id: customerId,
          report_month: month,
          report_year: year,
          period_label: formatPeriodLabel(month, year),
          management_fee: 0,
          additional_notes: '',
          status: 'draft',
        })
        .select()
        .single();
      if (createErr) throw new Error(createErr.message);
      statement = createdStmt as MonthlyStatement;
    }

    // Retrieve existing rent records, and auto-populate missing active properties if draft
    const [{ data: curRentRecs }, { data: props }, { data: tenancies }] = await Promise.all([
      db.from('monthly_rent_records').select('*').eq('statement_id', statement.id),
      db
        .from('properties')
        .select('*')
        .eq('customer_id', customerId)
        .neq('status', 'Inactive'),
      db
        .from('tenancies')
        .select('*, tenant:tenants(*)')
        .eq('is_current', true),
    ]);

    const existingPropIds = new Set((curRentRecs ?? []).map((r: MonthlyRentRecord) => r.property_id));
    const missingProps = (props ?? []).filter((p: Property) => !existingPropIds.has(p.id));
    if (missingProps.length > 0 && statement.status === 'draft') {
      const tenancyByProp = new Map(
        (tenancies ?? []).map((tn: Tenancy) => [tn.property_id, tn])
      );
      const inserts = missingProps.map((prop: Property) => {
        const curTn = tenancyByProp.get(prop.id);
        const rentDue = curTn ? curTn.monthly_rent : prop.monthly_rent;
        const tenantName = curTn?.tenant?.full_name ?? (prop.status === 'Vacant' ? 'Vacant' : 'Unassigned');
        return {
          statement_id: statement!.id,
          customer_id: customerId,
          property_id: prop.id,
          tenancy_id: curTn?.id ?? null,
          tenant_name_snapshot: tenantName,
          rent_due: rentDue,
          amount_collected: 0,
          advance_applied: 0,
          outstanding_balance: rentDue,
          payment_status: rentDue === 0 ? 'Paid' : 'Unpaid',
        };
      });
      await db.from('monthly_rent_records').insert(inserts);
    }

    return this.fetchStatementBundleById(statement.id);
  }

  async fetchStatementBundleById(statementId: string): Promise<StatementBundle> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const statement = s.statements.find((st) => st.id === statementId);
      if (!statement) throw new Error('Monthly statement not found');
      return {
        statement,
        rentRecords: s.rentRecords.filter((r) => r.statement_id === statementId),
        rentPayments: s.rentPayments.filter((p) => p.statement_id === statementId),
        expenses: s.expenses.filter((e) => e.statement_id === statementId),
        maintenanceRequests: s.maintenanceRequests.filter((m) => m.statement_id === statementId),
        actionItems: s.actionItems.filter((a) => a.statement_id === statementId),
      };
    }

    const db = this.db;
    const [stmtRes, rrRes, payRes, expRes, maintRes, actRes] = await Promise.all([
      db.from('monthly_statements').select('*').eq('id', statementId).single(),
      db.from('monthly_rent_records').select('*').eq('statement_id', statementId).order('created_at'),
      db.from('rent_payments').select('*').eq('statement_id', statementId).order('payment_date', { ascending: true }),
      db.from('expenses').select('*').eq('statement_id', statementId).order('expense_date', { ascending: true }),
      db.from('maintenance_requests').select('*').eq('statement_id', statementId).order('created_at', { ascending: true }),
      db.from('action_items').select('*').eq('statement_id', statementId).order('created_at', { ascending: true }),
    ]);

    for (const r of [stmtRes, rrRes, payRes, expRes, maintRes, actRes]) {
      if (r.error) throw new Error(r.error.message);
    }

    return {
      statement: stmtRes.data as MonthlyStatement,
      rentRecords: (rrRes.data ?? []) as MonthlyRentRecord[],
      rentPayments: (payRes.data ?? []) as RentPayment[],
      expenses: (expRes.data ?? []) as Expense[],
      maintenanceRequests: (maintRes.data ?? []) as MaintenanceRequest[],
      actionItems: (actRes.data ?? []) as ActionItem[],
    };
  }

  private async recalculateStatementTotals(statementId: string): Promise<MonthlyStatement> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.statements.findIndex((st) => st.id === statementId);
      if (idx < 0) throw new Error('Statement not found');
      const recs = s.rentRecords.filter((r) => r.statement_id === statementId);
      const exps = s.expenses.filter((e) => e.statement_id === statementId);
      const summary = calculateFinancialSummary(recs, exps, s.statements[idx].management_fee);
      s.statements[idx] = {
        ...s.statements[idx],
        total_rent_due: summary.totalRentDue,
        total_rent_collected: summary.totalRentCollected,
        total_expenses: summary.totalPaidExpenses,
        owner_payout: summary.ownerPayout,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      return s.statements[idx];
    }

    const db = this.db;
    const [{ data: stmt }, { data: recs }, { data: exps }] = await Promise.all([
      db.from('monthly_statements').select('*').eq('id', statementId).single(),
      db.from('monthly_rent_records').select('*').eq('statement_id', statementId),
      db.from('expenses').select('*').eq('statement_id', statementId),
    ]);
    if (!stmt) throw new Error('Statement not found');
    const summary = calculateFinancialSummary(
      (recs ?? []) as MonthlyRentRecord[],
      (exps ?? []) as Expense[],
      Number(stmt.management_fee) || 0
    );
    const { data: updated, error } = await db
      .from('monthly_statements')
      .update({
        total_rent_due: summary.totalRentDue,
        total_rent_collected: summary.totalRentCollected,
        total_expenses: summary.totalPaidExpenses,
        owner_payout: summary.ownerPayout,
      })
      .eq('id', statementId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return updated as MonthlyStatement;
  }

  async updateStatementMeta(
    statementId: string,
    patch: Partial<Pick<MonthlyStatement, 'management_fee' | 'additional_notes' | 'status'>>
  ): Promise<MonthlyStatement> {
    const cleanPatch = {
      ...patch,
      ...(patch.management_fee !== undefined
        ? { management_fee: Math.max(0, Number(patch.management_fee) || 0) }
        : {}),
      ...(patch.status === 'finalized' ? { finalized_at: new Date().toISOString() } : {}),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.statements.findIndex((st) => st.id === statementId);
      if (idx < 0) throw new Error('Statement not found');
      s.statements[idx] = { ...s.statements[idx], ...cleanPatch, updated_at: new Date().toISOString() };
      saveLocalStore(s);
      return this.recalculateStatementTotals(statementId);
    }

    const { error } = await this.db
      .from('monthly_statements')
      .update(cleanPatch)
      .eq('id', statementId);
    if (error) throw new Error(error.message);
    return this.recalculateStatementTotals(statementId);
  }

  // --------------------------------------------------------------------------
  // RENT RECORDS & PARTIAL / MULTIPLE PAYMENTS
  // --------------------------------------------------------------------------
  async updateRentRecordDirect(
    rentRecordId: string,
    patch: { rent_due?: number; amount_collected?: number; advance_applied?: number; tenant_name_snapshot?: string; notes?: string }
  ): Promise<MonthlyRentRecord> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.rentRecords.findIndex((r) => r.id === rentRecordId);
      if (idx < 0) throw new Error('Rent record not found');
      const cur = s.rentRecords[idx];
      const nextDue = patch.rent_due !== undefined ? Math.max(0, patch.rent_due) : cur.rent_due;
      const nextCollected =
        patch.amount_collected !== undefined ? Math.max(0, patch.amount_collected) : cur.amount_collected;
      const nextAdv =
        patch.advance_applied !== undefined ? Math.max(0, patch.advance_applied) : cur.advance_applied;
      const computed = computeRentLine(nextDue, nextCollected, nextAdv);
      s.rentRecords[idx] = {
        ...cur,
        ...patch,
        rent_due: computed.rentDue,
        amount_collected: computed.amountCollected,
        advance_applied: computed.advanceApplied,
        outstanding_balance: computed.outstandingBalance,
        payment_status: computed.paymentStatus,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      await this.recalculateStatementTotals(cur.statement_id);
      return s.rentRecords[idx];
    }

    const db = this.db;
    const { data: cur, error: getErr } = await db
      .from('monthly_rent_records')
      .select('*')
      .eq('id', rentRecordId)
      .single();
    if (getErr) throw new Error(getErr.message);

    const nextDue = patch.rent_due !== undefined ? Math.max(0, patch.rent_due) : Number(cur.rent_due);
    const nextCollected =
      patch.amount_collected !== undefined ? Math.max(0, patch.amount_collected) : Number(cur.amount_collected);
    const nextAdv =
      patch.advance_applied !== undefined ? Math.max(0, patch.advance_applied) : Number(cur.advance_applied);
    const computed = computeRentLine(nextDue, nextCollected, nextAdv);

    const { data: updated, error } = await db
      .from('monthly_rent_records')
      .update({
        ...patch,
        rent_due: computed.rentDue,
        amount_collected: computed.amountCollected,
        advance_applied: computed.advanceApplied,
        outstanding_balance: computed.outstandingBalance,
        payment_status: computed.paymentStatus,
      })
      .eq('id', rentRecordId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await this.recalculateStatementTotals(cur.statement_id);
    return updated as MonthlyRentRecord;
  }

  async addRentPayment(input: {
    rent_record_id: string;
    statement_id: string;
    customer_id: string;
    property_id: string;
    amount: number;
    payment_date: string;
    payment_mode: string;
    reference_no: string;
    is_advance_adjustment: boolean;
    notes: string;
  }): Promise<void> {
    const cleanAmount = Math.max(0.01, Number(input.amount) || 0);
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const payment: RentPayment = {
        id: uuid(),
        ...input,
        amount: cleanAmount,
        created_at: new Date().toISOString(),
      };
      s.rentPayments.push(payment);
      saveLocalStore(s);
      await this.syncRentRecordFromPayments(input.rent_record_id);
      return;
    }

    const { error } = await this.db.from('rent_payments').insert({
      ...input,
      amount: cleanAmount,
    });
    if (error) throw new Error(error.message);
    await this.syncRentRecordFromPayments(input.rent_record_id);
  }

  async deleteRentPayment(paymentId: string, rentRecordId: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.rentPayments = s.rentPayments.filter((p) => p.id !== paymentId);
      saveLocalStore(s);
      await this.syncRentRecordFromPayments(rentRecordId);
      return;
    }

    const { error } = await this.db.from('rent_payments').delete().eq('id', paymentId);
    if (error) throw new Error(error.message);
    await this.syncRentRecordFromPayments(rentRecordId);
  }

  private async syncRentRecordFromPayments(rentRecordId: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.rentRecords.findIndex((r) => r.id === rentRecordId);
      if (idx < 0) return;
      const payments = s.rentPayments.filter((p) => p.rent_record_id === rentRecordId);
      const collected = payments
        .filter((p) => !p.is_advance_adjustment)
        .reduce((sum, p) => sum + p.amount, 0);
      const advance = payments
        .filter((p) => p.is_advance_adjustment)
        .reduce((sum, p) => sum + p.amount, 0);
      const computed = computeRentLine(s.rentRecords[idx].rent_due, collected, advance);
      s.rentRecords[idx] = {
        ...s.rentRecords[idx],
        amount_collected: computed.amountCollected,
        advance_applied: computed.advanceApplied,
        outstanding_balance: computed.outstandingBalance,
        payment_status: computed.paymentStatus,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      await this.recalculateStatementTotals(s.rentRecords[idx].statement_id);
      return;
    }

    const db = this.db;
    const [{ data: rec }, { data: payments }] = await Promise.all([
      db.from('monthly_rent_records').select('*').eq('id', rentRecordId).single(),
      db.from('rent_payments').select('*').eq('rent_record_id', rentRecordId),
    ]);
    if (!rec) return;
    const collected = (payments ?? [])
      .filter((p: RentPayment) => !p.is_advance_adjustment)
      .reduce((sum: number, p: RentPayment) => sum + Number(p.amount), 0);
    const advance = (payments ?? [])
      .filter((p: RentPayment) => p.is_advance_adjustment)
      .reduce((sum: number, p: RentPayment) => sum + Number(p.amount), 0);
    const computed = computeRentLine(Number(rec.rent_due), collected, advance);
    await db
      .from('monthly_rent_records')
      .update({
        amount_collected: computed.amountCollected,
        advance_applied: computed.advanceApplied,
        outstanding_balance: computed.outstandingBalance,
        payment_status: computed.paymentStatus,
      })
      .eq('id', rentRecordId);
    await this.recalculateStatementTotals(rec.statement_id);
  }

  // --------------------------------------------------------------------------
  // EXPENSES
  // --------------------------------------------------------------------------
  async addExpense(input: {
    statement_id: string;
    customer_id: string;
    property_id: string;
    description: string;
    amount: number;
    expense_date: string;
    category: string;
    payment_status: Expense['payment_status'];
    is_recurring: boolean;
    receipt_document_id?: string | null;
  }): Promise<Expense> {
    const cleanAmount = Math.max(0, Number(input.amount) || 0);
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const now = new Date().toISOString();
      const exp: Expense = {
        id: uuid(),
        ...input,
        amount: cleanAmount,
        receipt_document_id: input.receipt_document_id ?? null,
        created_at: now,
        updated_at: now,
      };
      s.expenses.push(exp);
      saveLocalStore(s);
      await this.recalculateStatementTotals(input.statement_id);
      return exp;
    }

    const { data, error } = await this.db
      .from('expenses')
      .insert({ ...input, amount: cleanAmount })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await this.recalculateStatementTotals(input.statement_id);
    return data as Expense;
  }

  async updateExpense(
    expenseId: string,
    statementId: string,
    patch: Partial<
      Pick<
        Expense,
        'property_id' | 'description' | 'amount' | 'expense_date' | 'category' | 'payment_status' | 'is_recurring'
      >
    >
  ): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.expenses.findIndex((e) => e.id === expenseId);
      if (idx < 0) return;
      s.expenses[idx] = {
        ...s.expenses[idx],
        ...patch,
        ...(patch.amount !== undefined ? { amount: Math.max(0, patch.amount) } : {}),
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      await this.recalculateStatementTotals(statementId);
      return;
    }

    const { error } = await this.db
      .from('expenses')
      .update({
        ...patch,
        ...(patch.amount !== undefined ? { amount: Math.max(0, patch.amount) } : {}),
      })
      .eq('id', expenseId);
    if (error) throw new Error(error.message);
    await this.recalculateStatementTotals(statementId);
  }

  async deleteExpense(expenseId: string, statementId: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.expenses = s.expenses.filter((e) => e.id !== expenseId);
      saveLocalStore(s);
      await this.recalculateStatementTotals(statementId);
      return;
    }
    const { error } = await this.db.from('expenses').delete().eq('id', expenseId);
    if (error) throw new Error(error.message);
    await this.recalculateStatementTotals(statementId);
  }

  // --------------------------------------------------------------------------
  // MAINTENANCE REQUESTS
  // --------------------------------------------------------------------------
  async addMaintenanceRequest(input: {
    statement_id: string;
    customer_id: string;
    property_id: string;
    issue_description: string;
    current_status: string;
    estimated_cost: number | null;
    actual_cost: number | null;
    completion_date: string | null;
    notes: string;
  }): Promise<MaintenanceRequest> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const now = new Date().toISOString();
      const item: MaintenanceRequest = {
        id: uuid(),
        ...input,
        created_at: now,
        updated_at: now,
      };
      s.maintenanceRequests.push(item);
      saveLocalStore(s);
      return item;
    }
    const { data, error } = await this.db
      .from('maintenance_requests')
      .insert(input)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as MaintenanceRequest;
  }

  async updateMaintenanceRequest(
    id: string,
    patch: Partial<
      Pick<
        MaintenanceRequest,
        'property_id' | 'issue_description' | 'current_status' | 'estimated_cost' | 'actual_cost' | 'completion_date' | 'notes'
      >
    >
  ): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.maintenanceRequests.findIndex((m) => m.id === id);
      if (idx < 0) return;
      s.maintenanceRequests[idx] = {
        ...s.maintenanceRequests[idx],
        ...patch,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      return;
    }
    const { error } = await this.db.from('maintenance_requests').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
  }

  async deleteMaintenanceRequest(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.maintenanceRequests = s.maintenanceRequests.filter((m) => m.id !== id);
      saveLocalStore(s);
      return;
    }
    const { error } = await this.db.from('maintenance_requests').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // ACTION ITEMS (Needs Your Action)
  // --------------------------------------------------------------------------
  async addActionItem(input: {
    statement_id: string;
    customer_id: string;
    property_id: string | null;
    description: string;
    button_label: string;
    due_date: string | null;
  }): Promise<ActionItem> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const now = new Date().toISOString();
      const item: ActionItem = {
        id: uuid(),
        ...input,
        status: 'pending',
        completed_at: null,
        created_at: now,
        updated_at: now,
      };
      s.actionItems.push(item);
      saveLocalStore(s);
      return item;
    }
    const { data, error } = await this.db
      .from('action_items')
      .insert({ ...input, status: 'pending' })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ActionItem;
  }

  async toggleActionItemStatus(id: string, nextStatus: 'pending' | 'completed'): Promise<void> {
    const completed_at = nextStatus === 'completed' ? new Date().toISOString() : null;
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.actionItems.findIndex((a) => a.id === id);
      if (idx < 0) return;
      s.actionItems[idx] = {
        ...s.actionItems[idx],
        status: nextStatus,
        completed_at,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      return;
    }
    const { error } = await this.db
      .from('action_items')
      .update({ status: nextStatus, completed_at })
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  async deleteActionItem(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.actionItems = s.actionItems.filter((a) => a.id !== id);
      saveLocalStore(s);
      return;
    }
    const { error } = await this.db.from('action_items').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // DUPLICATE PREVIOUS MONTH (Section 12 Rules)
  // Copies reusable property, current tenant, and recurring expenses ONLY.
  // Never duplicates rent payments, completed actions, one-time expenses, or management fee.
  // --------------------------------------------------------------------------
  async duplicateFromPreviousMonth(
    customerId: string,
    targetMonth: number,
    targetYear: number
  ): Promise<{ copiedRecurringExpenses: number; carriedPendingActions: number }> {
    const prev = getPreviousMonthYear(targetMonth, targetYear);
    const targetBundle = await this.getOrCreateStatementBundle(customerId, targetMonth, targetYear);

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const prevStmt = s.statements.find(
        (st) => st.customer_id === customerId && st.report_month === prev.month && st.report_year === prev.year
      );
      if (!prevStmt) {
        throw new Error(`No statement found for ${formatPeriodLabel(prev.month, prev.year)}.`);
      }

      const prevRecurring = s.expenses.filter(
        (e) => e.statement_id === prevStmt.id && e.is_recurring
      );
      const existingDescSet = new Set(
        s.expenses
          .filter((e) => e.statement_id === targetBundle.statement.id)
          .map((e) => `${e.property_id}:${e.description.toLowerCase()}`)
      );

      let copiedRecurringExpenses = 0;
      const now = new Date().toISOString();
      const defaultDate = `${targetYear}-${String(targetMonth).padStart(2, '0')}-05`;

      for (const exp of prevRecurring) {
        const key = `${exp.property_id}:${exp.description.toLowerCase()}`;
        if (!existingDescSet.has(key)) {
          s.expenses.push({
            id: uuid(),
            statement_id: targetBundle.statement.id,
            customer_id: customerId,
            property_id: exp.property_id,
            description: exp.description,
            amount: exp.amount,
            expense_date: defaultDate,
            category: exp.category,
            payment_status: 'Pending',
            is_recurring: true,
            receipt_document_id: null,
            created_at: now,
            updated_at: now,
          });
          copiedRecurringExpenses += 1;
        }
      }

      // Only carry forward UNCOMPLETED pending actions (never completed actions)
      const prevPendingActions = s.actionItems.filter(
        (a) => a.statement_id === prevStmt.id && a.status === 'pending'
      );
      const existingActionSet = new Set(
        s.actionItems
          .filter((a) => a.statement_id === targetBundle.statement.id)
          .map((a) => a.description.toLowerCase())
      );
      let carriedPendingActions = 0;
      for (const act of prevPendingActions) {
        if (!existingActionSet.has(act.description.toLowerCase())) {
          s.actionItems.push({
            id: uuid(),
            statement_id: targetBundle.statement.id,
            customer_id: customerId,
            property_id: act.property_id,
            description: act.description,
            button_label: act.button_label,
            status: 'pending',
            due_date: act.due_date,
            completed_at: null,
            created_at: now,
            updated_at: now,
          });
          carriedPendingActions += 1;
        }
      }

      saveLocalStore(s);
      await this.recalculateStatementTotals(targetBundle.statement.id);
      return { copiedRecurringExpenses, carriedPendingActions };
    }

    const db = this.db;
    const { data: prevStmt } = await db
      .from('monthly_statements')
      .select('*')
      .eq('customer_id', customerId)
      .eq('report_month', prev.month)
      .eq('report_year', prev.year)
      .maybeSingle();

    if (!prevStmt) {
      throw new Error(`No statement found for ${formatPeriodLabel(prev.month, prev.year)}.`);
    }

    const [{ data: prevExps }, { data: curExps }, { data: prevActs }, { data: curActs }] =
      await Promise.all([
        db.from('expenses').select('*').eq('statement_id', prevStmt.id).eq('is_recurring', true),
        db.from('expenses').select('*').eq('statement_id', targetBundle.statement.id),
        db.from('action_items').select('*').eq('statement_id', prevStmt.id).eq('status', 'pending'),
        db.from('action_items').select('*').eq('statement_id', targetBundle.statement.id),
      ]);

    const existingExpKeys = new Set(
      (curExps ?? []).map((e: Expense) => `${e.property_id}:${e.description.toLowerCase()}`)
    );
    const defaultDate = `${targetYear}-${String(targetMonth).padStart(2, '0')}-05`;
    const expInserts = (prevExps ?? [])
      .filter((e: Expense) => !existingExpKeys.has(`${e.property_id}:${e.description.toLowerCase()}`))
      .map((e: Expense) => ({
        statement_id: targetBundle.statement.id,
        customer_id: customerId,
        property_id: e.property_id,
        description: e.description,
        amount: e.amount,
        expense_date: defaultDate,
        category: e.category,
        payment_status: 'Pending',
        is_recurring: true,
      }));
    if (expInserts.length > 0) {
      await db.from('expenses').insert(expInserts);
    }

    const existingActKeys = new Set(
      (curActs ?? []).map((a: ActionItem) => a.description.toLowerCase())
    );
    const actInserts = (prevActs ?? [])
      .filter((a: ActionItem) => !existingActKeys.has(a.description.toLowerCase()))
      .map((a: ActionItem) => ({
        statement_id: targetBundle.statement.id,
        customer_id: customerId,
        property_id: a.property_id,
        description: a.description,
        button_label: a.button_label,
        status: 'pending',
        due_date: a.due_date,
      }));
    if (actInserts.length > 0) {
      await db.from('action_items').insert(actInserts);
    }

    await this.recalculateStatementTotals(targetBundle.statement.id);
    return {
      copiedRecurringExpenses: expInserts.length,
      carriedPendingActions: actInserts.length,
    };
  }

  // --------------------------------------------------------------------------
  // BUILD SNAPSHOT & SAVE GENERATED REPORT PDF
  // --------------------------------------------------------------------------
  buildSnapshot(
    customer: Customer,
    properties: Property[],
    bundle: StatementBundle
  ): ReportSnapshot {
    const propById = new Map(properties.map((p) => [p.id, p]));
    const financials = calculateFinancialSummary(
      bundle.rentRecords,
      bundle.expenses,
      bundle.statement.management_fee
    );

    return {
      customer: {
        id: customer.id,
        customer_code: customer.customer_code,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        address: customer.address,
        notes: customer.notes,
      },
      statement: bundle.statement,
      properties: bundle.rentRecords.map((rec) => {
        const prop = propById.get(rec.property_id);
        const computed = computeRentLine(rec.rent_due, rec.amount_collected, rec.advance_applied);
        return {
          property_id: rec.property_id,
          property_name: prop?.name ?? 'Property',
          property_address: prop?.address ?? '',
          tenant_name: rec.tenant_name_snapshot || '—',
          rent_due: computed.rentDue,
          amount_collected: computed.amountCollected,
          advance_applied: computed.advanceApplied,
          outstanding_balance: computed.outstandingBalance,
          overpayment_amount: computed.overpaymentAmount,
          collection_pct: computed.collectionPct,
          payment_status: computed.paymentStatus,
        };
      }),
      expenses: bundle.expenses.map((exp) => ({
        id: exp.id,
        property_id: exp.property_id,
        property_name: propById.get(exp.property_id)?.name ?? 'Property',
        description: exp.description,
        amount: exp.amount,
        expense_date: exp.expense_date,
        category: exp.category,
        payment_status: exp.payment_status,
      })),
      maintenance_requests: bundle.maintenanceRequests.map((m) => ({
        id: m.id,
        property_id: m.property_id,
        property_name: propById.get(m.property_id)?.name ?? 'Property',
        issue_description: m.issue_description,
        current_status: m.current_status,
        estimated_cost: m.estimated_cost,
        actual_cost: m.actual_cost,
        completion_date: m.completion_date,
        notes: m.notes,
      })),
      action_items: bundle.actionItems.map((a) => ({
        id: a.id,
        property_id: a.property_id,
        property_name: a.property_id ? propById.get(a.property_id)?.name ?? null : null,
        description: a.description,
        button_label: a.button_label,
        status: a.status,
        due_date: a.due_date,
      })),
      financials,
      generated_at: new Date().toISOString(),
    };
  }

  async saveGeneratedReport(
    snapshot: ReportSnapshot,
    pdfBlob: Blob | null
  ): Promise<GeneratedReport> {
    const { customer, statement } = snapshot;
    const filename = buildReportFilename(customer.name, statement.report_month, statement.report_year);
    const storagePath = `${customer.id}/${statement.report_year}-${String(statement.report_month).padStart(2, '0')}/${Date.now()}_${filename}`;

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      if (pdfBlob) {
        const b64 = await blobToBase64(pdfBlob);
        saveLocalPdfBase64(storagePath, b64);
      }
      const report: GeneratedReport = {
        id: uuid(),
        statement_id: statement.id,
        customer_id: customer.id,
        report_month: statement.report_month,
        report_year: statement.report_year,
        period_label: statement.period_label,
        filename,
        storage_bucket: 'dashboard-reports',
        storage_path: pdfBlob ? storagePath : '',
        snapshot_json: snapshot,
        created_at: new Date().toISOString(),
      };
      s.generatedReports.unshift(report);
      saveLocalStore(s);
      return report;
    }

    const db = this.db;
    let uploadedPath = '';
    if (pdfBlob) {
      const { error: uploadErr } = await db.storage
        .from('dashboard-reports')
        .upload(storagePath, pdfBlob, {
          contentType: 'application/pdf',
          upsert: true,
        });
      if (uploadErr) throw new Error(`Storage upload failed: ${uploadErr.message}`);
      uploadedPath = storagePath;
    }

    const { data, error } = await db
      .from('generated_reports')
      .insert({
        statement_id: statement.id,
        customer_id: customer.id,
        report_month: statement.report_month,
        report_year: statement.report_year,
        period_label: statement.period_label,
        filename,
        storage_bucket: 'dashboard-reports',
        storage_path: uploadedPath,
        snapshot_json: snapshot,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as GeneratedReport;
  }

  async downloadSavedReportPdf(report: GeneratedReport): Promise<Blob | null> {
    if (this.mode === 'local-preview') {
      if (diskSyncEnabled) {
        try {
          const res = await fetch(`/api/reports/file/${encodeURIComponent(report.filename)}`);
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/pdf')) {
            return await res.blob();
          }
        } catch {
          // Fallback to localStorage cache
        }
      }
      if (!report.storage_path) return null;
      const map = loadLocalPdfMap();
      const b64 = map[report.storage_path];
      return b64 ? base64ToBlob(b64, 'application/pdf') : null;
    }

    if (!report.storage_path) return null;
    const { data, error } = await this.db.storage
      .from(report.storage_bucket || 'dashboard-reports')
      .download(report.storage_path);
    if (error) return null;
    return data;
  }

  // --------------------------------------------------------------------------
  // DOCUMENTS (Private Supabase Storage)
  // --------------------------------------------------------------------------
  async uploadDocument(input: {
    customer_id: string;
    property_id: string | null;
    statement_id: string | null;
    expense_id: string | null;
    document_type: DocumentType;
    file: File;
    notes: string;
  }): Promise<PropertyDocument> {
    const safeName = input.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${input.customer_id}/${Date.now()}_${safeName}`;

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const doc: PropertyDocument = {
        id: uuid(),
        customer_id: input.customer_id,
        property_id: input.property_id,
        statement_id: input.statement_id,
        expense_id: input.expense_id,
        document_type: input.document_type,
        file_name: input.file.name,
        storage_bucket: 'property-documents',
        storage_path: storagePath,
        mime_type: input.file.type || 'application/octet-stream',
        file_size_bytes: input.file.size,
        notes: input.notes,
        created_at: new Date().toISOString(),
      };
      s.documents.unshift(doc);
      saveLocalStore(s);
      return doc;
    }

    const db = this.db;
    const { error: upErr } = await db.storage
      .from('property-documents')
      .upload(storagePath, input.file, { contentType: input.file.type || 'application/octet-stream' });
    if (upErr) throw new Error(upErr.message);

    const { data, error } = await db
      .from('documents')
      .insert({
        customer_id: input.customer_id,
        property_id: input.property_id,
        statement_id: input.statement_id,
        expense_id: input.expense_id,
        document_type: input.document_type,
        file_name: input.file.name,
        storage_bucket: 'property-documents',
        storage_path: storagePath,
        mime_type: input.file.type || 'application/octet-stream',
        file_size_bytes: input.file.size,
        notes: input.notes,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as PropertyDocument;
  }

  async getDocumentSignedUrl(doc: PropertyDocument): Promise<string | null> {
    if (this.mode === 'local-preview') return null;
    const { data, error } = await this.db.storage
      .from(doc.storage_bucket || 'property-documents')
      .createSignedUrl(doc.storage_path, 300);
    if (error) throw new Error(error.message);
    return data.signedUrl;
  }

  async deleteDocument(doc: PropertyDocument): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.documents = s.documents.filter((d) => d.id !== doc.id);
      saveLocalStore(s);
      return;
    }
    const db = this.db;
    if (doc.storage_path) {
      await db.storage.from(doc.storage_bucket || 'property-documents').remove([doc.storage_path]);
    }
    const { error } = await db.from('documents').delete().eq('id', doc.id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // SEED DEMO DATA INTO SUPABASE (Optional 1-click sample loader)
  // --------------------------------------------------------------------------
  async loadSampleDataIntoDatabase(): Promise<void> {
    if (this.mode === 'local-preview') {
      localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(structuredClone(SAMPLE_SEED_DATA)));
      return;
    }

    const db = this.db;
    const { data: existing } = await db.from('customers').select('id').limit(1);
    if (existing && existing.length > 0) {
      throw new Error('Database already contains customers. Sample seed only runs on an empty database.');
    }

    // Insert sequentially to respect FKs cleanly
    const seed = SAMPLE_SEED_DATA;
    await db.from('customers').insert(
      seed.customers.map(({ id, customer_code, name, email, phone, address, notes }) => ({
        id,
        customer_code,
        name,
        email,
        phone,
        address,
        notes,
      }))
    );
    await db.from('properties').insert(
      seed.properties.map(({ id, customer_id, name, address, property_type, monthly_rent, security_deposit, status, notes }) => ({
        id,
        customer_id,
        name,
        address,
        property_type,
        monthly_rent,
        security_deposit,
        status,
        notes,
      }))
    );
    await db.from('tenants').insert(
      seed.tenants.map(({ id, full_name, phone, email, status, notes }) => ({
        id,
        full_name,
        phone,
        email,
        status,
        notes,
      }))
    );
    await db.from('tenancies').insert(
      seed.tenancies.map(({ id, property_id, tenant_id, monthly_rent, lease_start_date, lease_end_date, status, is_current, notes }) => ({
        id,
        property_id,
        tenant_id,
        monthly_rent,
        lease_start_date,
        lease_end_date,
        status,
        is_current,
        notes,
      }))
    );
    await db.from('monthly_statements').insert(
      seed.statements.map(({ id, customer_id, report_month, report_year, period_label, management_fee, additional_notes, status, total_rent_due, total_rent_collected, total_expenses, owner_payout, finalized_at }) => ({
        id,
        customer_id,
        report_month,
        report_year,
        period_label,
        management_fee,
        additional_notes,
        status,
        total_rent_due,
        total_rent_collected,
        total_expenses,
        owner_payout,
        finalized_at,
      }))
    );
    await db.from('monthly_rent_records').insert(
      seed.rentRecords.map(({ id, statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, advance_applied, outstanding_balance, payment_status, notes }) => ({
        id,
        statement_id,
        customer_id,
        property_id,
        tenancy_id,
        tenant_name_snapshot,
        rent_due,
        amount_collected,
        advance_applied,
        outstanding_balance,
        payment_status,
        notes,
      }))
    );
    await db.from('rent_payments').insert(
      seed.rentPayments.map(({ id, rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no, is_advance_adjustment, notes }) => ({
        id,
        rent_record_id,
        statement_id,
        customer_id,
        property_id,
        amount,
        payment_date,
        payment_mode,
        reference_no,
        is_advance_adjustment,
        notes,
      }))
    );
    await db.from('expenses').insert(
      seed.expenses.map(({ id, statement_id, customer_id, property_id, description, amount, expense_date, category, payment_status, is_recurring }) => ({
        id,
        statement_id,
        customer_id,
        property_id,
        description,
        amount,
        expense_date,
        category,
        payment_status,
        is_recurring,
      }))
    );
    await db.from('maintenance_requests').insert(
      seed.maintenanceRequests.map(({ id, statement_id, customer_id, property_id, issue_description, current_status, estimated_cost, actual_cost, completion_date, notes }) => ({
        id,
        statement_id,
        customer_id,
        property_id,
        issue_description,
        current_status,
        estimated_cost,
        actual_cost,
        completion_date,
        notes,
      }))
    );
    await db.from('action_items').insert(
      seed.actionItems.map(({ id, statement_id, customer_id, property_id, description, button_label, status, due_date }) => ({
        id,
        statement_id,
        customer_id,
        property_id,
        description,
        button_label,
        status,
        due_date,
      }))
    );
  }
}

export function deriveAdminNotifications(portfolio: PortfolioData): AdminNotification[] {
  const customerMap = new Map(portfolio.customers.map((c) => [c.id, c]));
  const propMap = new Map(portfolio.properties.map((p) => [p.id, p]));
  const stmtMap = new Map(portfolio.statements.map((s) => [s.id, s]));
  const alerts: AdminNotification[] = [];
  const nowIso = new Date().toISOString();
  const today = new Date();

  // 1. Pending Rent
  for (const r of portfolio.rentRecords) {
    if (r.outstanding_balance > 0) {
      const c = customerMap.get(r.customer_id);
      const p = propMap.get(r.property_id);
      const st = stmtMap.get(r.statement_id);
      alerts.push({
        id: `pending-rent-${r.id}`,
        customer_id: r.customer_id,
        property_id: r.property_id,
        statement_id: r.statement_id,
        notification_type: 'pending_rent',
        title: `Pending Rent · ${p?.name ?? 'Property'}`,
        message: `${c?.name ?? 'Owner'} (${st?.period_label ?? ''}): ₹${Math.round(r.outstanding_balance).toLocaleString('en-IN')} outstanding from ${r.tenant_name_snapshot || 'tenant'}.`,
        severity: r.amount_collected === 0 ? 'urgent' : 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  // 2. Upcoming Lease Expiry (within 45 days or past due while active)
  for (const tn of portfolio.tenancies) {
    if (!tn.is_current || !tn.lease_end_date) continue;
    const end = new Date(tn.lease_end_date);
    const diffDays = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 45) {
      const p = propMap.get(tn.property_id);
      const c = p ? customerMap.get(p.customer_id) : undefined;
      alerts.push({
        id: `lease-expiry-${tn.id}`,
        customer_id: p?.customer_id ?? null,
        property_id: tn.property_id,
        statement_id: null,
        notification_type: 'lease_expiry',
        title: `Lease ${diffDays < 0 ? 'Expired' : 'Expiring Soon'} · ${p?.name ?? 'Property'}`,
        message: `${c?.name ?? 'Owner'}: Tenant ${tn.tenant?.full_name ?? ''} lease ends ${tn.lease_end_date} (${diffDays < 0 ? `${Math.abs(diffDays)} days overdue` : `${diffDays} days remaining`}).`,
        severity: diffDays <= 14 ? 'urgent' : 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  // 3. Incomplete Monthly Reports & 4. Missing Management Fee
  for (const st of portfolio.statements) {
    const c = customerMap.get(st.customer_id);
    if (st.status === 'draft') {
      alerts.push({
        id: `incomplete-report-${st.id}`,
        customer_id: st.customer_id,
        property_id: null,
        statement_id: st.id,
        notification_type: 'incomplete_report',
        title: `Draft Report · ${c?.name ?? 'Customer'}`,
        message: `${st.period_label} statement is still in draft status and not yet finalized/exported.`,
        severity: 'info',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
    if ((Number(st.management_fee) || 0) === 0 && (st.total_rent_due > 0 || st.total_rent_collected > 0)) {
      alerts.push({
        id: `missing-fee-${st.id}`,
        customer_id: st.customer_id,
        property_id: null,
        statement_id: st.id,
        notification_type: 'missing_management_fee',
        title: `Missing Management Fee · ${c?.name ?? 'Customer'}`,
        message: `${st.period_label} has ₹0 management fee entered. Confirm or enter the manual fee before generating PDF.`,
        severity: 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  // 5. Pending Maintenance
  for (const m of portfolio.maintenanceRequests) {
    const lower = m.current_status.toLowerCase();
    const isClosed =
      lower.includes('fixed') ||
      lower.includes('completed') ||
      lower.includes('closed') ||
      lower.includes('resolved') ||
      Boolean(m.completion_date);
    if (!isClosed) {
      const p = propMap.get(m.property_id);
      const c = customerMap.get(m.customer_id);
      alerts.push({
        id: `pending-maint-${m.id}`,
        customer_id: m.customer_id,
        property_id: m.property_id,
        statement_id: m.statement_id,
        notification_type: 'pending_maintenance',
        title: `Pending Maintenance · ${p?.name ?? 'Property'}`,
        message: `${c?.name ?? 'Owner'}: ${m.issue_description} — Status: ${m.current_status}.`,
        severity: 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  return alerts;
}
