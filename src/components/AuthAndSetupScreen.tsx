import { useState } from 'react';
import { Building2, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Database } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface AuthAndSetupScreenProps {
  onAuthenticated: () => void;
  onEnterLocalPreview: () => void;
}

export function AuthAndSetupScreen({
  onAuthenticated,
  onEnterLocalPreview,
}: AuthAndSetupScreenProps) {
  const configured = isSupabaseConfigured();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('SD Consulting Administrator');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (authMode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        onAuthenticated();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });
        if (error) throw error;
        if (data.session) {
          onAuthenticated();
        } else {
          setInfoMsg(
            'Admin account created. Check your email for the confirmation link (or disable email confirmation in Supabase Auth settings for instant sign-in), then sign in.'
          );
          setAuthMode('signin');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-sd-ivory px-4 py-10 text-sd-ink">
      <div className="mx-auto max-w-4xl">
        {/* Brand Header */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-b-4 border-sd-bronze bg-sd-forest px-6 py-5 text-sd-ivory shadow-sm">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sd-bronze bg-sd-forest-dark font-display text-lg font-bold tracking-wide text-sd-ivory">
              SD
            </div>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight">
                SD Consulting · Property Owner Dashboard Generator
              </h1>
              <p className="text-xs text-[#D9CEBC]">
                Private Administrator Console · Monthly Portfolio Reports &amp; A4 PDFs
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sd-bronze/60 bg-sd-forest-dark px-3 py-1 text-xs font-medium text-sd-ivory">
            <Lock className="h-3.5 w-3.5 text-sd-bronze-light" aria-hidden="true" />
            Admin-Only Workspace
          </span>
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          {/* Left: Auth Card or Connection Prompt */}
          <div className="sd-card p-6 lg:col-span-3">
            {configured ? (
              <>
                <div className="mb-5 flex items-center justify-between border-b border-sd-ivory pb-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-sd-forest">
                      {authMode === 'signin' ? 'Administrator Sign In' : 'Create Primary Admin Account'}
                    </h2>
                    <p className="mt-0.5 text-sm text-sd-muted">
                      Connected to your Supabase PostgreSQL &amp; Storage workspace.
                    </p>
                  </div>
                  <ShieldCheck className="h-6 w-6 text-sd-bronze" aria-hidden="true" />
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-4 rounded-lg border border-[#D9A7A7] bg-[#FDF2F2] px-3.5 py-2.5 text-sm text-[#742021]"
                  >
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="mb-4 rounded-lg border border-sd-bronze bg-sd-ivory-soft px-3.5 py-2.5 text-sm text-sd-forest"
                  >
                    {infoMsg}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  {authMode === 'signup' && (
                    <div>
                      <label htmlFor="admin-name" className="mb-1 block text-sm font-medium text-sd-forest">
                        Administrator Name
                      </label>
                      <input
                        id="admin-name"
                        type="text"
                        required
                        className="sd-input"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="admin-email" className="mb-1 block text-sm font-medium text-sd-forest">
                      Email Address
                    </label>
                    <input
                      id="admin-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      spellCheck={false}
                      className="sd-input"
                      placeholder="admin@sdconsulting.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  <div>
                    <label htmlFor="admin-password" className="mb-1 block text-sm font-medium text-sd-forest">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="admin-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                        className="sd-input pr-11"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-pressed={showPassword}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-sd-muted hover:text-sd-forest"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button type="submit" disabled={loading} className="sd-btn-primary w-full py-2.5">
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    {loading
                      ? 'Authenticating…'
                      : authMode === 'signin'
                        ? 'Sign In to Dashboard Generator'
                        : 'Register First Authorized Admin'}
                  </button>
                </form>

                <div className="mt-5 flex items-center justify-between border-t border-sd-ivory pt-4 text-sm">
                  <span className="text-sd-muted">
                    {authMode === 'signin' ? 'First time setting up Supabase?' : 'Already registered?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setAuthMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                    }}
                    className="font-medium text-sd-forest underline decoration-sd-bronze underline-offset-4 hover:text-sd-forest-light"
                  >
                    {authMode === 'signin' ? 'Create primary admin' : 'Back to sign in'}
                  </button>
                </div>
              </>
            ) : (
              <div>
                <div className="mb-4 flex items-center gap-2.5">
                  <Database className="h-6 w-6 text-sd-bronze" aria-hidden="true" />
                  <h2 className="font-display text-xl font-bold text-sd-forest">
                    Connect Your Supabase Database
                  </h2>
                </div>
                <p className="text-sm leading-relaxed text-sd-muted">
                  No <code className="rounded bg-sd-ivory px-1.5 py-0.5 text-xs text-sd-forest">.env</code>{' '}
                  Supabase credentials were found yet. Follow the 5 steps on the right (or the full{' '}
                  <code className="rounded bg-sd-ivory px-1.5 py-0.5 text-xs text-sd-forest">SUPABASE_SETUP_GUIDE.md</code>
                  ) to connect permanent PostgreSQL storage, private document buckets, and admin login.
                </p>

                <div className="mt-5 rounded-xl border border-sd-bronze/60 bg-sd-ivory-soft p-4">
                  <h3 className="font-display text-sm font-bold text-sd-forest">
                    Want to test the entire app right now before creating Supabase?
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-sd-muted">
                    You can launch Local Preview Mode pre-loaded with Ravi Kumar &amp; Meena Reddy
                    (October &amp; November 2026) to test customers, properties, monthly data entry,
                    dashboard preview, and Playwright A4 PDF generation immediately.
                  </p>
                  <button
                    type="button"
                    onClick={onEnterLocalPreview}
                    className="sd-btn-primary mt-3 w-full text-sm"
                  >
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    Launch Local Preview Mode (Sample Data)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right: Step-by-Step Supabase Checklist */}
          <aside className="sd-card bg-sd-ivory-soft p-6 lg:col-span-2">
            <h2 className="font-display text-base font-bold text-sd-forest">
              Supabase Quick-Connect Steps
            </h2>
            <ol className="mt-4 space-y-3 text-xs leading-relaxed text-sd-ink">
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sd-forest text-[11px] font-bold text-sd-ivory">
                  1
                </span>
                <span>
                  Create a free project at <strong>supabase.com</strong> (choose Mumbai / South Asia
                  region for best speed).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sd-forest text-[11px] font-bold text-sd-ivory">
                  2
                </span>
                <span>
                  Open <strong>SQL Editor → New Query</strong> and run{' '}
                  <code className="rounded bg-white px-1 py-0.5">001_initial_schema.sql</code> to create all
                  13 tables, RLS security, and private buckets.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sd-forest text-[11px] font-bold text-sd-ivory">
                  3
                </span>
                <span>
                  Copy your <strong>Project URL</strong> and <strong>anon public key</strong> from{' '}
                  <strong>Project Settings → API</strong> into a new <code className="rounded bg-white px-1 py-0.5">.env</code> file.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sd-forest text-[11px] font-bold text-sd-ivory">
                  4
                </span>
                <span>
                  Restart <code className="rounded bg-white px-1 py-0.5">npm run dev</code>, refresh this
                  page, and register your single admin login.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sd-forest text-[11px] font-bold text-sd-ivory">
                  5
                </span>
                <span>
                  Optionally run <code className="rounded bg-white px-1 py-0.5">002_seed_sample_data.sql</code>{' '}
                  or click <strong>Load Sample Data</strong> inside the app.
                </span>
              </li>
            </ol>
          </aside>
        </div>
      </div>
    </div>
  );
}
