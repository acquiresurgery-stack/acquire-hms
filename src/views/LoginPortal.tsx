import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  ShieldCheck,
  Stethoscope,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  COUNTRY_CODES,
  type DemoAccountSummary,
  type Hospital,
  type UserAccount,
  type UserRole,
} from '../types/hms';
import {
  isValidPhoneNumber,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from '../utils/rbac';
import { apiFetch, setAuthToken } from '../utils/api';

interface LoginPortalProps {
  needsBootstrap: boolean;
  hasEnvAdminPasscode: boolean;
  demoAccountsReady: boolean;
  demoManagedByEnv: boolean;
  demoAccounts: DemoAccountSummary[];
  checkingSession: boolean;
  onDemoConfigured: (status: {
    demoAccountsReady: boolean;
    demoManagedByEnv: boolean;
    demoAccounts: DemoAccountSummary[];
  }) => void;
  onAuthenticated: (payload: {
    user: UserAccount;
    hospital: Hospital | null;
    token?: string | null;
  }) => void;
}

const DEMO_ROLE_META: Record<
  UserRole,
  {
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    badge: string;
  }
> = {
  admin: {
    icon: ShieldCheck,
    accent: 'text-teal-300 bg-teal-500/15 border-teal-500/30',
    badge: 'text-teal-200 bg-teal-500/20 border-teal-400/30',
  },
  sales: {
    icon: Users,
    accent: 'text-sky-300 bg-sky-500/15 border-sky-500/30',
    badge: 'text-sky-200 bg-sky-500/20 border-sky-400/30',
  },
  front_desk: {
    icon: UserCheck,
    accent: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
    badge: 'text-amber-200 bg-amber-500/20 border-amber-400/30',
  },
  hospital_admin: {
    icon: Building2,
    accent: 'text-violet-300 bg-violet-500/15 border-violet-500/30',
    badge: 'text-violet-200 bg-violet-500/20 border-violet-400/30',
  },
};

export const LoginPortal: React.FC<LoginPortalProps> = ({
  needsBootstrap,
  hasEnvAdminPasscode,
  demoAccountsReady,
  demoManagedByEnv,
  demoAccounts,
  checkingSession,
  onDemoConfigured,
  onAuthenticated,
}) => {
  // First-Run Setup state (Phone Number + Password)
  const [setupName, setSetupName] = useState('');
  const [setupCountryCode, setSetupCountryCode] = useState('+91');
  const [setupPhone, setSetupPhone] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  // Standard Phone + Password Login state
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Controlled Demo Accounts setup & transient demo password state (never hardcoded or persisted)
  const [demoSetupPassword, setDemoSetupPassword] = useState('');
  const [showDemoSetupPassword, setShowDemoSetupPassword] = useState(false);
  const [demoPassword, setDemoPassword] = useState('');
  const [showDemoPassword, setShowDemoPassword] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [activeDemoRole, setActiveDemoRole] = useState<UserRole | null>(null);
  const [demoError, setDemoError] = useState('');
  const [demoNotice, setDemoNotice] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loginPasswordRef = useRef<HTMLInputElement>(null);
  const demoPasswordRef = useRef<HTMLInputElement>(null);

  const clearTransientPasswords = () => {
    setSetupPassword('');
    setSetupConfirmPassword('');
    setPassword('');
    setDemoSetupPassword('');
    setDemoPassword('');
  };

  const performPhoneLogin = async (
    loginCountryCode: string,
    loginPhone: string,
    loginPassword: string
  ) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        countryCode: loginCountryCode,
        phone: loginPhone,
        password: loginPassword,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false as const, error: data?.error || 'Invalid phone number or password.' };
    }
    if (data?.token) {
      setAuthToken(data.token);
    }
    clearTransientPasswords();
    onAuthenticated({
      user: data.user,
      hospital: data.hospital ?? null,
      token: data.token ?? null,
    });
    return { ok: true as const };
  };

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const cleanName = setupName.trim();
    const cleanPhone = setupPhone.trim();
    if (!cleanName) {
      setError('Full name is required to create the Master Admin account.');
      return;
    }
    if (!cleanPhone || !isValidPhoneNumber(cleanPhone, setupCountryCode)) {
      setError('Please enter a valid phone number (e.g. 10 digits for India +91).');
      return;
    }
    if (setupPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          countryCode: setupCountryCode,
          phone: cleanPhone,
          password: setupPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Unable to complete initial setup.');
        return;
      }
      if (data?.token) {
        setAuthToken(data.token);
      }
      clearTransientPasswords();
      onAuthenticated({
        user: data.user,
        hospital: data.hospital ?? null,
        token: data.token ?? null,
      });
    } catch {
      setError('Network error while setting up Master Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setDemoError('');

    const cleanPhone = phone.trim();
    if (!cleanPhone) {
      setError('Phone number is required.');
      return;
    }
    if (!isValidPhoneNumber(cleanPhone, countryCode)) {
      setError('Please enter a valid phone number for the selected country code.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await performPhoneLogin(countryCode, cleanPhone, password);
      if (!result.ok) {
        setError(result.error);
      }
    } catch {
      setError('Network error while signing in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (demoSubmitting) return;
    setDemoError('');
    setDemoNotice('');

    if (demoSetupPassword.length < 6) {
      setDemoError('Demo testing passcode must be at least 6 characters.');
      return;
    }

    setDemoSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/demo-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: demoSetupPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDemoError(data?.error || 'Unable to initialize demo testing accounts.');
        return;
      }

      // Keep entered passcode only in transient component memory until user logs in
      setDemoPassword(demoSetupPassword);
      setDemoSetupPassword('');
      onDemoConfigured({
        demoAccountsReady: Boolean(data.demoAccountsReady),
        demoManagedByEnv: Boolean(data.demoManagedByEnv),
        demoAccounts: Array.isArray(data.demoAccounts) ? data.demoAccounts : [],
      });
      setDemoNotice(
        'All 4 demo role accounts are active. Click any demo account card below to sign in.'
      );
    } catch {
      setDemoError('Network error while configuring demo testing accounts.');
    } finally {
      setDemoSubmitting(false);
    }
  };

  const handleDemoAccountSelect = async (account: DemoAccountSummary) => {
    if (submitting || demoSubmitting) return;
    setError('');
    setDemoError('');
    setDemoNotice('');

    const candidatePassword = demoPassword || (!needsBootstrap ? password : '');
    if (!candidatePassword) {
      setCountryCode(account.countryCode);
      setPhone(account.localPhone);
      setDemoNotice(
        `Selected ${account.label} (${account.phone}). Enter your demo passcode above or password on the left.`
      );
      if (demoPasswordRef.current) {
        demoPasswordRef.current.focus();
      } else {
        loginPasswordRef.current?.focus();
      }
      return;
    }

    setActiveDemoRole(account.role);
    setSubmitting(true);
    try {
      const result = await performPhoneLogin(
        account.countryCode,
        account.localPhone,
        candidatePassword
      );
      if (!result.ok) {
        setDemoError(result.error);
      }
    } catch {
      setDemoError('Network error while signing into demo account.');
    } finally {
      setActiveDemoRole(null);
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fc] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200/90 rounded-2xl shadow-lg overflow-hidden">
        {/* Left Auth Form Column */}
        <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            {/* Brand Header */}
            <div className="flex items-center gap-3.5 pb-6 border-b border-slate-100">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Stethoscope className="w-6 h-6" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                  MedFlow HMS
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Role-Based Hospital Operations &amp; Patient Registry Portal
                </p>
              </div>
            </div>

            {checkingSession ? (
              <div className="py-16 text-center space-y-2">
                <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-medium text-slate-500">Verifying active session...</p>
              </div>
            ) : needsBootstrap ? (
              <form onSubmit={handleBootstrapSubmit} className="mt-6 space-y-4" noValidate>
                <div className="p-3.5 rounded-xl bg-blue-50/80 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Initial Master Admin Setup</div>
                    <p className="text-blue-800/90 mt-0.5 leading-relaxed">
                      Create the primary Master Admin account with your phone number, or enable the
                      4 Demo Testing Accounts on the right.
                    </p>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="setup-name"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Admin Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      id="setup-name"
                      type="text"
                      value={setupName}
                      onChange={(e) => setSetupName(e.target.value)}
                      placeholder="e.g. Dr. Elena Vance"
                      required
                      className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="setup-phone"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Phone Number
                  </label>
                  <div className="flex gap-2">
                    <select
                      id="setup-country-code"
                      aria-label="Country code"
                      value={setupCountryCode}
                      onChange={(e) => setSetupCountryCode(e.target.value)}
                      className="h-10 px-2.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 shrink-0"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                    <div className="relative flex-1">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        id="setup-phone"
                        type="tel"
                        inputMode="tel"
                        value={setupPhone}
                        onChange={(e) => setSetupPhone(e.target.value)}
                        placeholder="9876543210"
                        autoComplete="tel-national"
                        required
                        className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="setup-password"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        id="setup-password"
                        type={showSetupPassword ? 'text' : 'password'}
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        required
                        className="w-full h-10 pl-9 pr-9 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSetupPassword((prev) => !prev)}
                        aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showSetupPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-confirm-password"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        id="setup-confirm-password"
                        type={showSetupPassword ? 'text' : 'password'}
                        value={setupConfirmPassword}
                        onChange={(e) => setSetupConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        required
                        className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10.5 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white text-sm font-semibold rounded-xl shadow-sm shadow-blue-600/20 transition-all disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Creating Master Admin...' : 'Create Master Admin & Login'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4" noValidate>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Sign In with Phone Number</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Enter your registered phone number and password to access your role dashboard.
                  </p>
                </div>

                {hasEnvAdminPasscode && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    Environment Master Admin phone passcode sign-in is enabled.
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-phone"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Phone Number
                  </label>
                  <div className="flex gap-2">
                    <select
                      id="login-country-code"
                      aria-label="Country code"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="h-10 px-2.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 shrink-0"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <div className="relative flex-1">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        id="login-phone"
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="9876543210"
                        autoComplete="tel-national"
                        required
                        className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      ref={loginPasswordRef}
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      required
                      className="w-full h-10 pl-9 pr-9 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10.5 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white text-sm font-semibold rounded-xl shadow-sm shadow-blue-600/20 transition-all disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Logging in...' : 'Login'}
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between gap-2">
            <span>Protected by role-based access enforcement</span>
            <span className="font-mono">Phone Auth + HttpOnly Session</span>
          </div>
        </div>

        {/* Right Demo Login Accounts & Role Scope Column */}
        <div className="lg:col-span-6 bg-slate-900 text-white p-6 sm:p-8 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-teal-400">
                  Demo Login Accounts
                </div>
                <h2 className="font-display text-lg font-bold text-white mt-1">
                  Quick Role Testing
                </h2>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  Test Admin, Sales, Front Desk, and Hospital Admin portals with real phone
                  credentials and strict data scoping.
                </p>
              </div>
              {demoAccountsReady && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{demoManagedByEnv ? 'Env Active' : 'Ready'}</span>
                </span>
              )}
            </div>

            {demoError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs font-medium text-rose-200 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
                <span>{demoError}</span>
              </div>
            )}

            {demoNotice && (
              <div className="p-3 rounded-xl bg-teal-500/15 border border-teal-500/35 text-xs font-medium text-teal-100 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0" />
                <span>{demoNotice}</span>
              </div>
            )}

            {demoAccountsReady ? (
              <>
                <div className="p-3 rounded-xl bg-slate-800/90 border border-slate-700/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="demo-passcode"
                      className="text-[11px] font-bold text-slate-200"
                    >
                      Demo Testing Passcode
                    </label>
                    <span className="text-[10px] text-slate-400">Not stored in browser code</span>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      ref={demoPasswordRef}
                      id="demo-passcode"
                      type={showDemoPassword ? 'text' : 'password'}
                      value={demoPassword}
                      onChange={(e) => setDemoPassword(e.target.value)}
                      placeholder="Enter your demo passcode for 1-click login"
                      autoComplete="off"
                      className="w-full h-9 pl-8 pr-9 text-xs bg-slate-900/90 text-white placeholder:text-slate-500 border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/35 focus:border-teal-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDemoPassword((prev) => !prev)}
                      aria-label={showDemoPassword ? 'Hide demo passcode' : 'Show demo passcode'}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {showDemoPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {demoAccounts.map((account) => {
                    const meta = DEMO_ROLE_META[account.role];
                    const Icon = meta.icon;
                    const isBusy = activeDemoRole === account.role && submitting;
                    return (
                      <button
                        key={account.role}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDemoAccountSelect(account)}
                        className="w-full text-left p-3 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 hover:border-teal-500/50 transition-all flex items-start gap-3 group disabled:opacity-60 cursor-pointer"
                      >
                        <div className={`p-2 rounded-lg border shrink-0 ${meta.accent}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">{account.label}</span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${meta.badge}`}
                            >
                              {ROLE_LABELS[account.role]}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 mt-0.5">{account.scope}</p>
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-teal-300">{account.phone}</span>
                            <span className="inline-flex items-center gap-1 text-slate-300 group-hover:text-teal-300 font-semibold shrink-0">
                              <span>
                                {isBusy
                                  ? 'Signing in...'
                                  : demoPassword || (!needsBootstrap && password)
                                    ? 'Login as Demo'
                                    : 'Select Phone'}
                              </span>
                              <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                          {account.hospitalName && (
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              Assigned Hospital: {account.hospitalName}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : needsBootstrap ? (
              <div className="space-y-3">
                <form
                  onSubmit={handleDemoSetupSubmit}
                  className="p-3.5 rounded-xl bg-slate-800/90 border border-teal-500/35 space-y-3"
                  noValidate
                >
                  <div>
                    <div className="text-xs font-bold text-white">
                      Controlled Demo Testing Setup
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                      Set a testing passcode to create all 4 hashed demo role accounts on the
                      server. No passwords are stored in browser source code.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="demo-setup-passcode"
                      className="block text-[11px] font-bold text-slate-200 mb-1"
                    >
                      Create Demo Passcode (min 6 characters)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        id="demo-setup-passcode"
                        type={showDemoSetupPassword ? 'text' : 'password'}
                        value={demoSetupPassword}
                        onChange={(e) => setDemoSetupPassword(e.target.value)}
                        placeholder="Choose a testing passcode"
                        autoComplete="new-password"
                        className="w-full h-9 pl-8 pr-9 text-xs bg-slate-900/90 text-white placeholder:text-slate-500 border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/35 focus:border-teal-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDemoSetupPassword((prev) => !prev)}
                        aria-label={
                          showDemoSetupPassword ? 'Hide demo setup passcode' : 'Show demo setup passcode'
                        }
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showDemoSetupPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={demoSubmitting}
                    className="w-full h-9 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {demoSubmitting ? 'Provisioning Demo Accounts...' : 'Enable 4 Demo Accounts'}
                  </button>
                </form>

                <div className="space-y-2">
                  {demoAccounts.map((account) => {
                    const meta = DEMO_ROLE_META[account.role];
                    const Icon = meta.icon;
                    return (
                      <div
                        key={account.role}
                        className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`p-1.5 rounded-lg border shrink-0 ${meta.accent}`}>
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {account.label}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {account.scope}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-slate-300 shrink-0">
                          {account.phone}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/80 text-xs text-slate-300 leading-relaxed">
                  Demo testing accounts have not been enabled by the Master Admin yet. Sign in as
                  Admin and open <strong className="text-white">Users &amp; Permissions</strong> to
                  configure Demo Accounts.
                </div>
                {(['admin', 'sales', 'front_desk', 'hospital_admin'] as const).map((role) => {
                  const meta = DEMO_ROLE_META[role];
                  const Icon = meta.icon;
                  return (
                    <div
                      key={role}
                      className="p-3 rounded-xl bg-slate-800/70 border border-slate-700/70 flex items-start gap-3"
                    >
                      <div className={`p-2 rounded-lg border shrink-0 ${meta.accent}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{ROLE_LABELS[role]}</div>
                        <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                          {ROLE_DESCRIPTIONS[role]}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800 text-[11px] text-slate-400">
            All logins authenticate against hashed server credentials and auto-route to the
            account&apos;s permitted dashboard.
          </div>
        </div>
      </div>
    </div>
  );
};
