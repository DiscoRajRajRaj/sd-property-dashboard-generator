export type PropertyStatus = 'Occupied' | 'Vacant' | 'Under Maintenance' | 'Inactive';
export type TenantStatus = 'Active' | 'Past' | 'Notice Period';
export type TenancyStatus = 'Active' | 'Notice Period' | 'Ended';
export type RentPaymentStatus = 'Paid' | 'Partially Paid' | 'Unpaid';
export type ExpensePaymentStatus = 'Paid' | 'Pending';
export type ActionStatus = 'pending' | 'completed';
export type DocumentType = 'Rental Agreement' | 'Expense Receipt' | 'Maintenance Bill' | 'Other';
export type NotificationType =
  | 'pending_rent'
  | 'lease_expiry'
  | 'incomplete_report'
  | 'missing_management_fee'
  | 'pending_maintenance'
  | 'general';
export type NotificationSeverity = 'info' | 'warning' | 'urgent';

export interface Customer {
  id: string;
  customer_code: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Property {
  id: string;
  customer_id: string;
  name: string;
  address: string;
  property_type: string;
  monthly_rent: number;
  security_deposit: number;
  status: PropertyStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  status: TenantStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Tenancy {
  id: string;
  property_id: string;
  tenant_id: string;
  monthly_rent: number;
  lease_start_date: string | null;
  lease_end_date: string | null;
  status: TenancyStatus;
  is_current: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
  tenant?: Tenant;
}

export interface MonthlyStatement {
  id: string;
  customer_id: string;
  report_month: number;
  report_year: number;
  period_label: string;
  management_fee: number;
  additional_notes: string;
  status: 'draft' | 'finalized';
  total_rent_due: number;
  total_rent_collected: number;
  total_expenses: number;
  owner_payout: number;
  finalized_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonthlyRentRecord {
  id: string;
  statement_id: string;
  customer_id: string;
  property_id: string;
  tenancy_id: string | null;
  tenant_name_snapshot: string;
  rent_due: number;
  amount_collected: number;
  advance_applied: number;
  outstanding_balance: number;
  payment_status: RentPaymentStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface RentPayment {
  id: string;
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
  created_at: string;
}

export interface Expense {
  id: string;
  statement_id: string;
  customer_id: string;
  property_id: string;
  description: string;
  amount: number;
  expense_date: string;
  category: string;
  payment_status: ExpensePaymentStatus;
  is_recurring: boolean;
  receipt_document_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceRequest {
  id: string;
  statement_id: string;
  customer_id: string;
  property_id: string;
  issue_description: string;
  current_status: string;
  estimated_cost: number | null;
  actual_cost: number | null;
  completion_date: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ActionItem {
  id: string;
  statement_id: string;
  customer_id: string;
  property_id: string | null;
  description: string;
  button_label: string;
  status: ActionStatus;
  due_date: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PropertyDocument {
  id: string;
  customer_id: string;
  property_id: string | null;
  statement_id: string | null;
  expense_id: string | null;
  document_type: DocumentType;
  file_name: string;
  storage_bucket: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
  notes: string;
  created_at: string;
}

export interface ReportSnapshot {
  customer: Pick<Customer, 'id' | 'customer_code' | 'name' | 'email' | 'phone' | 'address' | 'notes'>;
  statement: MonthlyStatement;
  properties: Array<{
    property_id: string;
    property_name: string;
    property_address: string;
    tenant_name: string;
    rent_due: number;
    amount_collected: number;
    advance_applied: number;
    outstanding_balance: number;
    overpayment_amount: number;
    collection_pct: number;
    payment_status: RentPaymentStatus;
  }>;
  expenses: Array<{
    id: string;
    property_id: string;
    property_name: string;
    description: string;
    amount: number;
    expense_date: string;
    category: string;
    payment_status: ExpensePaymentStatus;
  }>;
  maintenance_requests: Array<{
    id: string;
    property_id: string;
    property_name: string;
    issue_description: string;
    current_status: string;
    estimated_cost: number | null;
    actual_cost: number | null;
    completion_date: string | null;
    notes: string;
  }>;
  action_items: Array<{
    id: string;
    property_id: string | null;
    property_name: string | null;
    description: string;
    button_label: string;
    status: ActionStatus;
    due_date: string | null;
  }>;
  financials: FinancialSummary;
  generated_at: string;
}

export interface GeneratedReport {
  id: string;
  statement_id: string;
  customer_id: string;
  report_month: number;
  report_year: number;
  period_label: string;
  filename: string;
  storage_bucket: string;
  storage_path: string;
  snapshot_json: ReportSnapshot;
  created_at: string;
}

export interface AdminNotification {
  id: string;
  customer_id: string | null;
  property_id: string | null;
  statement_id: string | null;
  notification_type: NotificationType;
  title: string;
  message: string;
  severity: NotificationSeverity;
  is_read: boolean;
  is_resolved: boolean;
  email_sent_at: string | null;
  created_at: string;
}

export interface FinancialSummary {
  totalRentDue: number;
  totalRentCollected: number;
  totalAdvanceApplied: number;
  totalOutstandingRent: number;
  totalOverpayment: number;
  totalPaidExpenses: number;
  totalPendingExpenses: number;
  paidExpenseCount: number;
  totalExpenseCount: number;
  managementFee: number;
  ownerPayout: number;
  collectionPercentage: number;
}

export interface StatementBundle {
  statement: MonthlyStatement;
  rentRecords: MonthlyRentRecord[];
  rentPayments: RentPayment[];
  expenses: Expense[];
  maintenanceRequests: MaintenanceRequest[];
  actionItems: ActionItem[];
}

export type NavSection = 'overview' | 'customers' | 'create' | 'preview' | 'reports' | 'documents';
