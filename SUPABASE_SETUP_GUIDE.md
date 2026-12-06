# Step-by-Step Supabase Setup Guide (For Beginners)

This guide explains **every single step** to create your free Supabase project, set up the database tables, enable private administrator security, and connect it to your **SD Consulting Property Owner Dashboard Generator**.

---

## Step 1: Create a Free Supabase Account & Project
1. Go to **[https://supabase.com](https://supabase.com)** and click **Start your project**.
2. Sign in with GitHub or Email.
3. Click **New Project**:
   - **Organization**: Keep the default or name it `SD Consulting`.
   - **Project Name**: `sd-owner-dashboard`
   - **Database Password**: Choose a strong password and save it somewhere safe.
   - **Region**: Select **South Asia (Mumbai)** (`ap-south-1`) for the fastest response in India.
   - Click **Create new project** and wait ~1–2 minutes until the dashboard says **Project is ready**.

---

## Step 2: Create All 13 Database Tables, Security Rules & Storage Buckets
1. In your Supabase project left sidebar, click **SQL Editor**.
2. Click **+ New query**.
3. Open the file `supabase/migrations/001_initial_schema.sql` from this project, select **all** text (`Ctrl+A`), copy it (`Ctrl+C`), and paste it into the Supabase SQL Editor.
4. Click **Run** (or press `Ctrl+Enter`).
   - You should see `Success. No rows returned`.
   - This automatically creates:
     - All 13 tables (`customers`, `properties`, `tenants`, `tenancies`, `monthly_statements`, `monthly_rent_records`, `rent_payments`, `expenses`, `maintenance_requests`, `action_items`, `documents`, `generated_reports`, `notifications`) plus `admin_profiles`.
     - Strict **Row Level Security (RLS)** so **only the single authorized administrator** can read or edit anything.
     - Two **private** Supabase Storage buckets: `property-documents` and `dashboard-reports`.

---

## Step 3: (Optional) Pre-Load Sample Data
If you want the sample data for **Ravi Kumar** and **Meena Reddy** (October & November 2026) pre-loaded:
- Either run `supabase/migrations/002_seed_sample_data.sql` in **SQL Editor → New Query**, **OR**
- Simply click the **"Load Sample Data (Ravi & Meena)"** button inside the app's **Overview** page after you sign in!

---

## Step 4: Configure Admin Authentication Settings
1. In the Supabase left sidebar, go to **Authentication → Sign In / Providers** (or **Authentication → Settings**).
2. Make sure **Email** provider is enabled.
3. *(Recommended for a private single-admin internal tool)*:
   - Under **Email**, you may turn **Confirm email** **OFF** if you want immediate login right after creating your admin account without waiting for a confirmation email, OR leave it ON and click the confirmation link sent to your inbox.
   - Once you have created your single administrator account (in Step 6 below), go to **Authentication → Settings → User Signups** and toggle **Allow new users to sign up** to **OFF** so nobody else can register an account!

---

## Step 5: Connect Supabase to Your Website (`.env` file)
1. In the Supabase left sidebar, click **Project Settings** (the gear icon at the bottom) → **API** (or **Data API** / **API Keys**).
2. Copy two values:
   - **Project URL** (looks like `https://abcdefghijklmno.supabase.co`)
   - **anon / public** key (or **Publishable** key)
3. Inside your project folder:
   `C:\Users\HP\.gemini\antigravity\scratch\sd-property-dashboard-generator`
   create a file named `.env` (you can copy `.env.example` and rename it to `.env`) with:

   ```env
   VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-ANON-PUBLIC-KEY
   ```

4. **Restart the app** (`Ctrl+C` in the terminal if running, then run `npm run dev`) so Vite loads your `.env` values.

---

## Step 6: Create Your First Administrator Login
1. Open the website (`http://localhost:5173`).
2. You will now see the **Administrator Sign In** card (instead of the setup screen).
3. Click **Create primary admin**, enter your admin email and password (at least 8 characters), and submit.
   - Because of the `on_auth_user_created_first_admin` database trigger we created in Step 2, the **very first user** who registers is automatically added to `admin_profiles` as the sole authorized administrator!
4. Sign in — your database is now live and persistent! Refreshing or reopening the browser keeps all data safely in Supabase PostgreSQL.

---

## Step 7: (Optional) Enable Email Reminder Alerts
If you want the **Email Reminder** button on the Overview page to send emails via [Resend](https://resend.com):
1. Install Supabase CLI (`npm i -g supabase`) and log in (`supabase login`).
2. Link your project: `supabase link --project-ref YOUR-PROJECT-REF`
3. Set your Resend API key secret:
   `supabase secrets set RESEND_API_KEY=re_your_key ADMIN_ALERT_EMAIL=you@yourdomain.com`
4. Deploy the Edge Function included in this project:
   `supabase functions deploy send-admin-reminder`
