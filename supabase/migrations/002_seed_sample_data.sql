-- Optional Sample Seed Data (Ravi Kumar & Meena Reddy — Oct & Nov 2026)
-- Only run this in Supabase SQL Editor if you want the illustrative sample data pre-loaded.
-- Alternatively, you can click "Load Sample Demo Data" inside the application UI after signing in.

DO $$
DECLARE
  v_ravi UUID;
  v_meena UUID;

  v_ravi_p1 UUID;
  v_ravi_p2 UUID;
  v_ravi_p3 UUID;
  v_meena_p1 UUID;
  v_meena_p2 UUID;

  v_t_anil UUID;
  v_t_priya UUID;
  v_t_farhan UUID;
  v_t_suresh UUID;
  v_t_lakshmi UUID;

  v_ten_r1 UUID;
  v_ten_r2 UUID;
  v_ten_r3 UUID;
  v_ten_m1 UUID;
  v_ten_m2 UUID;

  v_ravi_oct UUID;
  v_ravi_nov UUID;
  v_meena_oct UUID;
  v_meena_nov UUID;

  v_rr_id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.customers WHERE name = 'Ravi Kumar') THEN
    RAISE NOTICE 'Sample data already exists, skipping seed.';
    RETURN;
  END IF;

  -- Customers
  INSERT INTO public.customers (name, email, phone, address, notes)
  VALUES ('Ravi Kumar', 'ravi.kumar@example.com', '+971 50 482 1900', 'Dubai Marina, UAE', 'Owner based in Dubai')
  RETURNING id INTO v_ravi;

  INSERT INTO public.customers (name, email, phone, address, notes)
  VALUES ('Meena Reddy', 'meena.reddy@example.com', '+91 98490 55120', 'Jubilee Hills, Hyderabad', 'Owner based in Hyderabad')
  RETURNING id INTO v_meena;

  -- Properties
  INSERT INTO public.properties (customer_id, name, address, property_type, monthly_rent, security_deposit, status, notes)
  VALUES (v_ravi, 'Flat 402, KPHB, Kukatpally', 'Phase 3, KPHB Colony, Hyderabad 500072', 'Apartment', 24000, 48000, 'Occupied', '2 BHK North-facing')
  RETURNING id INTO v_ravi_p1;

  INSERT INTO public.properties (customer_id, name, address, property_type, monthly_rent, security_deposit, status, notes)
  VALUES (v_ravi, 'Villa 12, Gachibowli', 'Financial District Road, Gachibowli, Hyderabad 500032', 'Villa', 65000, 195000, 'Occupied', '4 BHK Gated Community')
  RETURNING id INTO v_ravi_p2;

  INSERT INTO public.properties (customer_id, name, address, property_type, monthly_rent, security_deposit, status, notes)
  VALUES (v_ravi, 'Flat 3B, Kondapur', 'Botanical Garden Rd, Kondapur, Hyderabad 500084', 'Apartment', 32000, 64000, 'Occupied', '3 BHK Semi-furnished')
  RETURNING id INTO v_ravi_p3;

  INSERT INTO public.properties (customer_id, name, address, property_type, monthly_rent, security_deposit, status, notes)
  VALUES (v_meena, 'Apartment 1204, Miyapur', 'Allwyn X Road, Miyapur, Hyderabad 500049', 'Apartment', 28000, 56000, 'Occupied', '3 BHK High-rise')
  RETURNING id INTO v_meena_p1;

  INSERT INTO public.properties (customer_id, name, address, property_type, monthly_rent, security_deposit, status, notes)
  VALUES (v_meena, 'Independent house, Warangal', 'Hanamkonda Main Road, Warangal 506001', 'Independent House', 18000, 36000, 'Occupied', 'Ground + 1 independent unit')
  RETURNING id INTO v_meena_p2;

  -- Tenants & Tenancies
  INSERT INTO public.tenants (full_name, phone, email, status) VALUES ('Anil M.', '+91 98480 11223', 'anil.m@example.com', 'Active') RETURNING id INTO v_t_anil;
  INSERT INTO public.tenants (full_name, phone, email, status) VALUES ('Priya S.', '+91 98480 22334', 'priya.s@example.com', 'Active') RETURNING id INTO v_t_priya;
  INSERT INTO public.tenants (full_name, phone, email, status) VALUES ('Farhan K.', '+91 98480 33445', 'farhan.k@example.com', 'Active') RETURNING id INTO v_t_farhan;
  INSERT INTO public.tenants (full_name, phone, email, status) VALUES ('Suresh B.', '+91 98480 44556', 'suresh.b@example.com', 'Active') RETURNING id INTO v_t_suresh;
  INSERT INTO public.tenants (full_name, phone, email, status) VALUES ('Lakshmi D.', '+91 98480 55667', 'lakshmi.d@example.com', 'Active') RETURNING id INTO v_t_lakshmi;

  INSERT INTO public.tenancies (property_id, tenant_id, monthly_rent, lease_start_date, lease_end_date, status, is_current)
  VALUES (v_ravi_p1, v_t_anil, 24000, '2026-01-01', '2026-12-31', 'Active', true) RETURNING id INTO v_ten_r1;
  INSERT INTO public.tenancies (property_id, tenant_id, monthly_rent, lease_start_date, lease_end_date, status, is_current)
  VALUES (v_ravi_p2, v_t_priya, 65000, '2026-03-01', '2027-02-28', 'Active', true) RETURNING id INTO v_ten_r2;
  INSERT INTO public.tenancies (property_id, tenant_id, monthly_rent, lease_start_date, lease_end_date, status, is_current)
  VALUES (v_ravi_p3, v_t_farhan, 32000, '2025-12-15', '2026-12-14', 'Active', true) RETURNING id INTO v_ten_r3;
  INSERT INTO public.tenancies (property_id, tenant_id, monthly_rent, lease_start_date, lease_end_date, status, is_current)
  VALUES (v_meena_p1, v_t_suresh, 28000, '2026-02-01', '2027-01-31', 'Active', true) RETURNING id INTO v_ten_m1;
  INSERT INTO public.tenancies (property_id, tenant_id, monthly_rent, lease_start_date, lease_end_date, status, is_current)
  VALUES (v_meena_p2, v_t_lakshmi, 18000, '2026-04-01', '2027-03-31', 'Active', true) RETURNING id INTO v_ten_m2;

  -- Ravi Kumar: October 2026
  INSERT INTO public.monthly_statements (customer_id, report_month, report_year, period_label, management_fee, additional_notes, status, total_rent_due, total_rent_collected, total_expenses, owner_payout, finalized_at)
  VALUES (v_ravi, 10, 2026, 'October 2026', 9680, 'All October rents collected on time. Society maintenance settled.', 'finalized', 121000, 121000, 8800, 102520, now())
  RETURNING id INTO v_ravi_oct;

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_ravi_oct, v_ravi, v_ravi_p1, v_ten_r1, 'Anil M.', 24000, 24000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_ravi_oct, v_ravi, v_ravi_p1, 24000, '2026-10-05', 'UPI', 'UPI-OCT-402');

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_ravi_oct, v_ravi, v_ravi_p2, v_ten_r2, 'Priya S.', 65000, 65000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_ravi_oct, v_ravi, v_ravi_p2, 65000, '2026-10-03', 'NEFT', 'NEFT-OCT-V12');

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_ravi_oct, v_ravi, v_ravi_p3, v_ten_r3, 'Farhan K.', 32000, 32000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_ravi_oct, v_ravi, v_ravi_p3, 32000, '2026-10-06', 'Bank Transfer', 'IMPS-OCT-3B');

  INSERT INTO public.expenses (statement_id, customer_id, property_id, description, amount, expense_date, category, payment_status, is_recurring)
  VALUES
    (v_ravi_oct, v_ravi, v_ravi_p1, 'Society maintenance', 6000, '2026-10-08', 'Society Charges', 'Paid', true),
    (v_ravi_oct, v_ravi, v_ravi_p2, 'Electrical repair', 2800, '2026-10-12', 'Repairs', 'Paid', false);

  INSERT INTO public.maintenance_requests (statement_id, customer_id, property_id, issue_description, current_status, estimated_cost, actual_cost, completion_date, notes)
  VALUES (v_ravi_oct, v_ravi, v_ravi_p3, 'Ceiling fan noise, Flat 3B', 'Fixed on 14 Oct', 600, 500, '2026-10-14', 'Capacitor replaced by building electrician.');

  -- Ravi Kumar: November 2026
  INSERT INTO public.monthly_statements (customer_id, report_month, report_year, period_label, management_fee, additional_notes, status, total_rent_due, total_rent_collected, total_expenses, owner_payout)
  VALUES (v_ravi, 11, 2026, 'November 2026', 8400, 'Flat 3B tenant Farhan K. paid ₹16,000 partial rent; balance ₹16,000 scheduled for early December. Lease renewal ready for owner signature.', 'draft', 121000, 105000, 15500, 81100)
  RETURNING id INTO v_ravi_nov;

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_ravi_nov, v_ravi, v_ravi_p1, v_ten_r1, 'Anil M.', 24000, 24000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_ravi_nov, v_ravi, v_ravi_p1, 24000, '2026-11-04', 'UPI', 'UPI-NOV-402');

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_ravi_nov, v_ravi, v_ravi_p2, v_ten_r2, 'Priya S.', 65000, 65000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_ravi_nov, v_ravi, v_ravi_p2, 65000, '2026-11-02', 'NEFT', 'NEFT-NOV-V12');

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_ravi_nov, v_ravi, v_ravi_p3, v_ten_r3, 'Farhan K.', 32000, 16000, 16000, 'Partially Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no, notes)
  VALUES (v_rr_id, v_ravi_nov, v_ravi, v_ravi_p3, 16000, '2026-11-10', 'UPI', 'UPI-NOV-3B-P1', 'First installment received');

  INSERT INTO public.expenses (statement_id, customer_id, property_id, description, amount, expense_date, category, payment_status, is_recurring)
  VALUES
    (v_ravi_nov, v_ravi, v_ravi_p1, 'Water heater repair', 3800, '2026-11-09', 'Plumbing & Appliances', 'Paid', false),
    (v_ravi_nov, v_ravi, v_ravi_p2, 'Garden and pest control', 4500, '2026-11-15', 'Upkeep', 'Paid', true),
    (v_ravi_nov, v_ravi, v_ravi_p3, 'Painting touch-up', 7200, '2026-11-21', 'Painting', 'Paid', false);

  INSERT INTO public.maintenance_requests (statement_id, customer_id, property_id, issue_description, current_status, estimated_cost, actual_cost, completion_date, notes)
  VALUES
    (v_ravi_nov, v_ravi, v_ravi_p1, 'Leaking tap, Flat 402', 'Fixed on 2 Dec', 800, 750, '2026-12-02', 'Washer & cartridge replaced'),
    (v_ravi_nov, v_ravi, v_ravi_p2, 'AC not cooling, Villa 12', 'Awaiting your approval', 2400, NULL, NULL, 'Gas refill + coil servicing quote shared'),
    (v_ravi_nov, v_ravi, v_ravi_p3, 'Balcony door lock, Flat 3B', 'Technician booked for 8 Dec', 1200, NULL, NULL, 'Vendor confirmed morning slot');

  INSERT INTO public.action_items (statement_id, customer_id, property_id, description, button_label, status, due_date)
  VALUES
    (v_ravi_nov, v_ravi, v_ravi_p3, 'Sign lease renewal for Flat 3B', 'Sign lease', 'pending', '2026-12-10'),
    (v_ravi_nov, v_ravi, v_ravi_p2, 'Approve AC servicing quote, Villa 12 (₹2,400)', 'Approve', 'pending', '2026-12-07');

  -- Meena Reddy: October 2026
  INSERT INTO public.monthly_statements (customer_id, report_month, report_year, period_label, management_fee, additional_notes, status, total_rent_due, total_rent_collected, total_expenses, owner_payout, finalized_at)
  VALUES (v_meena, 10, 2026, 'October 2026', 3680, 'Both properties 100% collected in October.', 'finalized', 46000, 46000, 3200, 39120, now())
  RETURNING id INTO v_meena_oct;

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_meena_oct, v_meena, v_meena_p1, v_ten_m1, 'Suresh B.', 28000, 28000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_meena_oct, v_meena, v_meena_p1, 28000, '2026-10-04', 'Bank Transfer', 'IMPS-OCT-1204');

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_meena_oct, v_meena, v_meena_p2, v_ten_m2, 'Lakshmi D.', 18000, 18000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_meena_oct, v_meena, v_meena_p2, 18000, '2026-10-07', 'UPI', 'UPI-OCT-WGL');

  INSERT INTO public.expenses (statement_id, customer_id, property_id, description, amount, expense_date, category, payment_status, is_recurring)
  VALUES (v_meena_oct, v_meena, v_meena_p1, 'Lift AMC share', 3200, '2026-10-15', 'Society Charges', 'Paid', true);

  -- Meena Reddy: November 2026
  INSERT INTO public.monthly_statements (customer_id, report_month, report_year, period_label, management_fee, additional_notes, status, total_rent_due, total_rent_collected, total_expenses, owner_payout)
  VALUES (v_meena, 11, 2026, 'November 2026', 2240, 'Warangal independent house rent pending from Lakshmi D.; follow-up reminder prepared.', 'draft', 46000, 28000, 12300, 13460)
  RETURNING id INTO v_meena_nov;

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_meena_nov, v_meena, v_meena_p1, v_ten_m1, 'Suresh B.', 28000, 28000, 0, 'Paid') RETURNING id INTO v_rr_id;
  INSERT INTO public.rent_payments (rent_record_id, statement_id, customer_id, property_id, amount, payment_date, payment_mode, reference_no)
  VALUES (v_rr_id, v_meena_nov, v_meena, v_meena_p1, 28000, '2026-11-05', 'Bank Transfer', 'IMPS-NOV-1204');

  INSERT INTO public.monthly_rent_records (statement_id, customer_id, property_id, tenancy_id, tenant_name_snapshot, rent_due, amount_collected, outstanding_balance, payment_status)
  VALUES (v_meena_nov, v_meena, v_meena_p2, v_ten_m2, 'Lakshmi D.', 18000, 0, 18000, 'Unpaid');

  INSERT INTO public.expenses (statement_id, customer_id, property_id, description, amount, expense_date, category, payment_status, is_recurring)
  VALUES
    (v_meena_nov, v_meena, v_meena_p1, 'Deep cleaning', 2500, '2026-11-11', 'Upkeep', 'Paid', false),
    (v_meena_nov, v_meena, v_meena_p2, 'Roof leak repair', 9800, '2026-11-26', 'Repairs', 'Paid', false);

  INSERT INTO public.maintenance_requests (statement_id, customer_id, property_id, issue_description, current_status, estimated_cost, actual_cost, completion_date, notes)
  VALUES (v_meena_nov, v_meena, v_meena_p2, 'Roof leak, Warangal house', 'Repair completed 28 Nov', 10000, 9800, '2026-11-28', 'Waterproofing sealant applied across terrace parapet.');

  INSERT INTO public.action_items (statement_id, customer_id, property_id, description, button_label, status, due_date)
  VALUES (v_meena_nov, v_meena, v_meena_p2, 'Review rent reminder for Warangal house', 'Send reminder', 'pending', '2026-12-06');
END $$;
