-- SD Consulting — Property Owner Dashboard Generator
-- Initial PostgreSQL Schema, RLS Policies, Triggers & Private Storage Setup
-- Run this entire script in the Supabase SQL Editor (Project -> SQL Editor -> New Query).

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 0. ADMIN ALLOWLIST (Single Authorized Administrator Security)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT DEFAULT 'SD Consulting Administrator',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_authorized_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

CREATE POLICY "Admins can view own profile"
  ON public.admin_profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() AND is_active = true);

-- Automatically authorize ONLY the very first user created in auth.users.
-- Any subsequent signups are NOT authorized unless explicitly added to admin_profiles.
CREATE OR REPLACE FUNCTION public.handle_first_admin_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_profiles) THEN
    INSERT INTO public.admin_profiles (id, email, full_name, is_active)
    VALUES (
      NEW.id,
      COALESCE(NEW.email, ''),
      COALESCE(NEW.raw_user_meta_data->>'full_name', 'SD Consulting Administrator'),
      true
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_first_admin ON auth.users;
CREATE TRIGGER on_auth_user_created_first_admin
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_first_admin_signup();

-- Helper function to auto-update updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Sequence for human-readable Customer IDs (SDC-0001, SDC-0002, ...)
CREATE SEQUENCE IF NOT EXISTS public.customer_code_seq START 1;

CREATE OR REPLACE FUNCTION public.assign_customer_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.customer_code IS NULL OR btrim(NEW.customer_code) = '' THEN
    NEW.customer_code := 'SDC-' || lpad(nextval('public.customer_code_seq')::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. CUSTOMERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  address TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_customers_code ON public.customers;
CREATE TRIGGER trg_customers_code
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_customer_code();

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. PROPERTIES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT DEFAULT '',
  property_type TEXT NOT NULL DEFAULT 'Apartment',
  monthly_rent NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monthly_rent >= 0),
  security_deposit NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (security_deposit >= 0),
  status TEXT NOT NULL DEFAULT 'Occupied' CHECK (status IN ('Occupied', 'Vacant', 'Under Maintenance', 'Inactive')),
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_properties_customer_id ON public.properties(customer_id);

DROP TRIGGER IF EXISTS trg_properties_updated_at ON public.properties;
CREATE TRIGGER trg_properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. TENANTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Past', 'Notice Period')),
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_tenants_updated_at ON public.tenants;
CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. TENANCIES (Preserves complete historical tenancy records per property)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tenancies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  monthly_rent NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monthly_rent >= 0),
  lease_start_date DATE,
  lease_end_date DATE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Notice Period', 'Ended')),
  is_current BOOLEAN NOT NULL DEFAULT true,
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenancies_property_id ON public.tenancies(property_id);
CREATE INDEX IF NOT EXISTS idx_tenancies_tenant_id ON public.tenancies(tenant_id);

DROP TRIGGER IF EXISTS trg_tenancies_updated_at ON public.tenancies;
CREATE TRIGGER trg_tenancies_updated_at
  BEFORE UPDATE ON public.tenancies
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. MONTHLY STATEMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.monthly_statements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  report_month INTEGER NOT NULL CHECK (report_month BETWEEN 1 AND 12),
  report_year INTEGER NOT NULL CHECK (report_year BETWEEN 2000 AND 2100),
  period_label TEXT NOT NULL,
  management_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (management_fee >= 0),
  additional_notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized')),
  total_rent_due NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_rent_collected NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_expenses NUMERIC(12,2) NOT NULL DEFAULT 0,
  owner_payout NUMERIC(12,2) NOT NULL DEFAULT 0,
  finalized_at TIMESTAMPTZ,
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (customer_id, report_month, report_year)
);

CREATE INDEX IF NOT EXISTS idx_monthly_statements_customer_period ON public.monthly_statements(customer_id, report_year DESC, report_month DESC);

DROP TRIGGER IF EXISTS trg_monthly_statements_updated_at ON public.monthly_statements;
CREATE TRIGGER trg_monthly_statements_updated_at
  BEFORE UPDATE ON public.monthly_statements
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. MONTHLY RENT RECORDS (One per property per monthly statement)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.monthly_rent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID NOT NULL REFERENCES public.monthly_statements(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  tenancy_id UUID REFERENCES public.tenancies(id) ON DELETE SET NULL,
  tenant_name_snapshot TEXT NOT NULL DEFAULT '',
  rent_due NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (rent_due >= 0),
  amount_collected NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_collected >= 0),
  advance_applied NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (advance_applied >= 0),
  outstanding_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Paid', 'Partially Paid', 'Unpaid')),
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (statement_id, property_id)
);

CREATE INDEX IF NOT EXISTS idx_monthly_rent_records_statement_id ON public.monthly_rent_records(statement_id);

DROP TRIGGER IF EXISTS trg_monthly_rent_records_updated_at ON public.monthly_rent_records;
CREATE TRIGGER trg_monthly_rent_records_updated_at
  BEFORE UPDATE ON public.monthly_rent_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. RENT PAYMENTS (Supports partial & multiple payments per monthly rent)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rent_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rent_record_id UUID NOT NULL REFERENCES public.monthly_rent_records(id) ON DELETE CASCADE,
  statement_id UUID NOT NULL REFERENCES public.monthly_statements(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_mode TEXT NOT NULL DEFAULT 'Bank Transfer',
  reference_no TEXT DEFAULT '',
  is_advance_adjustment BOOLEAN NOT NULL DEFAULT false,
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rent_payments_rent_record_id ON public.rent_payments(rent_record_id);

-- ============================================================================
-- 8. EXPENSES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID NOT NULL REFERENCES public.monthly_statements(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL DEFAULT 'Maintenance',
  payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK (payment_status IN ('Paid', 'Pending')),
  is_recurring BOOLEAN NOT NULL DEFAULT false,
  receipt_document_id UUID,
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_statement_id ON public.expenses(statement_id);

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 9. MAINTENANCE REQUESTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.maintenance_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID NOT NULL REFERENCES public.monthly_statements(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  issue_description TEXT NOT NULL,
  current_status TEXT NOT NULL DEFAULT 'Open',
  estimated_cost NUMERIC(12,2) CHECK (estimated_cost IS NULL OR estimated_cost >= 0),
  actual_cost NUMERIC(12,2) CHECK (actual_cost IS NULL OR actual_cost >= 0),
  completion_date DATE,
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_requests_statement_id ON public.maintenance_requests(statement_id);

DROP TRIGGER IF EXISTS trg_maintenance_requests_updated_at ON public.maintenance_requests;
CREATE TRIGGER trg_maintenance_requests_updated_at
  BEFORE UPDATE ON public.maintenance_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 10. ACTION ITEMS (Needs Your Action)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.action_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID NOT NULL REFERENCES public.monthly_statements(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  button_label TEXT NOT NULL DEFAULT 'Approve',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  due_date DATE,
  completed_at TIMESTAMPTZ,
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_action_items_statement_id ON public.action_items(statement_id);

DROP TRIGGER IF EXISTS trg_action_items_updated_at ON public.action_items;
CREATE TRIGGER trg_action_items_updated_at
  BEFORE UPDATE ON public.action_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 11. DOCUMENTS (Private Supabase Storage Metadata)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  statement_id UUID REFERENCES public.monthly_statements(id) ON DELETE SET NULL,
  expense_id UUID REFERENCES public.expenses(id) ON DELETE SET NULL,
  document_type TEXT NOT NULL DEFAULT 'Other' CHECK (document_type IN ('Rental Agreement', 'Expense Receipt', 'Maintenance Bill', 'Other')),
  file_name TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'property-documents',
  storage_path TEXT NOT NULL,
  mime_type TEXT DEFAULT '',
  file_size_bytes BIGINT DEFAULT 0,
  notes TEXT DEFAULT '',
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_customer_id ON public.documents(customer_id);

-- ============================================================================
-- 12. GENERATED REPORTS (Saved PDFs + Snapshots)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.generated_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID NOT NULL REFERENCES public.monthly_statements(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  report_month INTEGER NOT NULL CHECK (report_month BETWEEN 1 AND 12),
  report_year INTEGER NOT NULL CHECK (report_year BETWEEN 2000 AND 2100),
  period_label TEXT NOT NULL,
  filename TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'dashboard-reports',
  storage_path TEXT DEFAULT '',
  snapshot_json JSONB NOT NULL,
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_generated_reports_customer_id ON public.generated_reports(customer_id, report_year DESC, report_month DESC);

-- ============================================================================
-- 13. NOTIFICATIONS (Admin Alerts & Reminders)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  statement_id UUID REFERENCES public.monthly_statements(id) ON DELETE SET NULL,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('pending_rent', 'lease_expiry', 'incomplete_report', 'missing_management_fee', 'pending_maintenance', 'general')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'urgent')),
  is_read BOOLEAN NOT NULL DEFAULT false,
  is_resolved BOOLEAN NOT NULL DEFAULT false,
  email_sent_at TIMESTAMPTZ,
  admin_user_id UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- ============================================================================
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_rent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Strict Admin-Only Policies
CREATE POLICY "Admin full access on customers" ON public.customers FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on properties" ON public.properties FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on tenants" ON public.tenants FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on tenancies" ON public.tenancies FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on monthly_statements" ON public.monthly_statements FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on monthly_rent_records" ON public.monthly_rent_records FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on rent_payments" ON public.rent_payments FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on expenses" ON public.expenses FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on maintenance_requests" ON public.maintenance_requests FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on action_items" ON public.action_items FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on documents" ON public.documents FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on generated_reports" ON public.generated_reports FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());
CREATE POLICY "Admin full access on notifications" ON public.notifications FOR ALL TO authenticated USING (public.is_authorized_admin()) WITH CHECK (public.is_authorized_admin());

-- ============================================================================
-- PRIVATE SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('property-documents', 'property-documents', false),
  ('dashboard-reports', 'dashboard-reports', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Admin read property-documents"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('property-documents', 'dashboard-reports') AND public.is_authorized_admin());

CREATE POLICY "Admin insert property-documents"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('property-documents', 'dashboard-reports') AND public.is_authorized_admin());

CREATE POLICY "Admin update property-documents"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('property-documents', 'dashboard-reports') AND public.is_authorized_admin());

CREATE POLICY "Admin delete property-documents"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('property-documents', 'dashboard-reports') AND public.is_authorized_admin());
