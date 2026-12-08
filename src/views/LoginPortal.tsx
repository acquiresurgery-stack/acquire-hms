import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  XCircle,
} from 'lucide-react';
import { type Hospital, type UserAccount } from '../types/hms';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/rbac';
import {
  apiFetch,
  setAuthToken,
  getSupabaseUrlStorage,
  setSupabaseUrlStorage,
  getSupabaseAnonKeyStorage,
  setSupabaseAnonKeyStorage,
} from '../utils/api';
import { AcquireLogo } from '../components/AcquireLogo';
import { getSupabaseBrowserUrl, getSupabaseClient, resetSupabaseClient } from '../utils/supabaseClient';
import healthcareBackdropImg from '../assets/images/hms_login_healthcare_backdrop_1796204966970.jpg';

interface LoginPortalProps {
  checkingSession: boolean;
  onAuthenticated: (payload: {
    user: UserAccount;
    hospital: Hospital | null;
    token?: string | null;
  }) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function detectIdentifierType(value: string): 'email' | 'phone' {
  const trimmed = value.trim();
  if (trimmed.includes('@')) return 'email';
  if (/[a-zA-Z]/.test(trimmed)) return 'email';
  return 'phone';
}

export const LoginPortal: React.FC<LoginPortalProps> = ({
  checkingSession,
  onAuthenticated,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [checkingSupabase, setCheckingSupabase] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<{
    connected: boolean;
    profilesReady: boolean;
    projectAligned?: boolean;
    schemaCacheReady?: boolean | null;
    message: string;
  } | null>(null);

  const [showConfig, setShowConfig] = useState(false);
  const [configUrl, setConfigUrl] = useState(() => getSupabaseUrlStorage() || 'https://ukkyoxsogixnjmijmgtt.supabase.co');
  const [configKey, setConfigKey] = useState(() => getSupabaseAnonKeyStorage() || '');
  const [configSaved, setConfigSaved] = useState(false);

  const [authMode, setAuthMode] = useState<'login' | 'forgot' | 'recovery'>('login');
  const [resetEmail, setResetEmail] = useState('');
  const [recoveryAccessToken, setRecoveryAccessToken] = useState('');
  const [recoveryRefreshToken, setRecoveryRefreshToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawHash = window.location.hash || '';
    if (!rawHash.includes('access_token=') || !rawHash.includes('type=recovery')) return;
    const params = new URLSearchParams(rawHash.replace(/^#/, ''));
    const accessToken = params.get('access_token') || '';
    const refreshToken = params.get('refresh_token') || '';
    if (accessToken) {
      setRecoveryAccessToken(accessToken);
      setRecoveryRefreshToken(refreshToken);
      setAuthMode('recovery');
      setError('');
      setNotice('Enter your new password below to update your account.');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setSupabaseUrlStorage(configUrl);
    setSupabaseAnonKeyStorage(configKey);
    resetSupabaseClient();
    setConfigSaved(true);
    setTimeout(() => setConfigSaved(false), 3000);
    handleCheckSupabase();
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');
    const cleanEmail = (resetEmail || identifier).trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `Unable to send password reset email (HTTP ${res.status}).`);
        return;
      }
      setNotice(
        data?.message ||
          'If an account is registered with that email address, a password reset link has been sent.'
      );
    } catch {
      setError('Unable to reach the authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: recoveryAccessToken,
          refreshToken: recoveryRefreshToken,
          password: newPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `Unable to update password (HTTP ${res.status}).`);
        return;
      }
      setNewPassword('');
      setConfirmNewPassword('');
      setRecoveryAccessToken('');
      setRecoveryRefreshToken('');
      setAuthMode('login');
      setNotice(data?.message || 'Password updated successfully. You can now sign in.');
    } catch {
      setError('Unable to reach the authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const passwordInputRef = useRef<HTMLInputElement>(null);

  const handleCheckSupabase = async () => {
    if (checkingSupabase) return;
    setCheckingSupabase(true);
    try {
      const headers: Record<string, string> = {};
      const browserUrl = getSupabaseBrowserUrl();
      if (browserUrl) {
        headers['X-Frontend-Supabase-Url'] = browserUrl;
      }
      try {
        const supaClient = getSupabaseClient();
        if (supaClient) {
          const { data: sessionData } = await supaClient.auth.getSession();
          const accessToken = sessionData?.session?.access_token;
          if (accessToken) {
            headers['X-Supabase-Access-Token'] = accessToken;
          }
        }
      } catch {
        // Proceed with unauthenticated connectivity check if no browser session exists
      }

      const res = await apiFetch('/api/auth/supabase-status', {
        cache: 'no-store',
        headers,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && typeof data.connected === 'boolean') {
        setSupabaseStatus({
          connected: Boolean(data.connected),
          profilesReady: Boolean(data.profilesReady),
          projectAligned: data.projectAligned !== false,
          schemaCacheReady: data.schemaCacheReady ?? null,
          message:
            String(data.message || '').trim() ||
            (data.connected ? 'Supabase is connected.' : 'Supabase is not connected.'),
        });
        return;
      }
      setSupabaseStatus({
        connected: false,
        profilesReady: false,
        message: `Backend API is not responding properly (HTTP ${res.status}).`,
      });
    } catch {
      setSupabaseStatus({
        connected: false,
        profilesReady: false,
        message: 'Unable to reach backend /api/auth/supabase-status endpoint.',
      });
    } finally {
      setCheckingSupabase(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) {
      setError('Email or phone number is required.');
      return;
    }

    const detectedType = detectIdentifierType(cleanIdentifier);

    if (detectedType === 'email') {
      const cleanEmail = cleanIdentifier.toLowerCase();
      if (!EMAIL_PATTERN.test(cleanEmail)) {
        setError('Please enter a valid email address or phone number.');
        return;
      }
      if (!password) {
        setError('Password is required.');
        passwordInputRef.current?.focus();
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'email',
            email: cleanEmail,
            password,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(
            data?.error ||
              (res.status === 401
                ? 'Invalid email address or password.'
                : `Authentication server error (HTTP ${res.status}). Backend API is not responding correctly.`)
          );
          return;
        }
        if (data?.token) {
          setAuthToken(data.token);
        }
        setPassword('');
        onAuthenticated({
          user: data.user,
          hospital: data.hospital ?? null,
          token: data.token ?? null,
        });
      } catch {
        setError('Unable to reach the authentication server. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!isValidPhoneNumber(cleanIdentifier, '+91')) {
      setError('Please enter a valid phone number (e.g. 10-digit Indian mobile or +91...).');
      return;
    }
    if (!password) {
      setError('Password is required.');
      passwordInputRef.current?.focus();
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    const normalizedPhone = normalizePhoneNumber(cleanIdentifier, '+91');

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'phone',
          countryCode: '+91',
          phone: normalizedPhone,
          password,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          data?.error ||
            (res.status === 401
              ? 'Invalid phone number or password.'
              : `Authentication server error (HTTP ${res.status}). Backend API is not responding correctly.`)
        );
        return;
      }
      if (data?.token) {
        setAuthToken(data.token);
      }
      setPassword('');
      onAuthenticated({
        user: data.user,
        hospital: data.hospital ?? null,
        token: data.token ?? null,
      });
    } catch {
      setError('Unable to reach the authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const isPhoneInput =
    identifier.trim().length > 0 && detectIdentifierType(identifier) === 'phone';

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-sky-50 via-white to-teal-50 flex items-center">
      {/* Full-Screen Responsive Healthcare Background Image */}
      <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
        <img
          src={healthcareBackdropImg}
          alt="Modern hospital atrium with healthcare professionals"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-sky-100/75 via-white/80 to-teal-50/85 md:bg-gradient-to-r md:from-sky-900/20 md:via-white/65 md:to-white/95" />
      </div>

      {/* Centered Content Container */}
      <div className="relative z-10 w-full max-w-[1220px] mx-auto px-4 py-8 sm:px-6 lg:px-10">
        <div className="flex justify-center items-center min-h-[560px]">
          <div className="w-full max-w-[440px] bg-white border border-slate-200/90 rounded-2xl shadow-[0_18px_48px_-14px_rgba(15,23,42,0.16)] overflow-hidden">
            <div className="px-6 pt-8 pb-6 sm:px-8 sm:pt-9 sm:pb-7">
              <div className="flex flex-col items-center text-center mb-7">
                <AcquireLogo className="h-14 sm:h-16 w-auto max-w-[240px] mb-4" />
                <h1 className="font-display text-[22px] sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
                  Welcome to Acquire HMS
                </h1>
                <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                  Sign in with your email and password to access your portal.
                </p>
              </div>

              {checkingSession ? (
                <div className="py-12 text-center space-y-3">
                  <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-xs font-medium text-slate-500">
                    Verifying active session...
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {error && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-start gap-2.5"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{notice}</span>
                    </div>
                  )}

                  {authMode === 'login' && (
                    <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                      <div>
                        <label
                          htmlFor="login-identifier"
                          className="block text-xs font-semibold text-slate-700 mb-1.5 text-left"
                        >
                          Email / Phone Number
                        </label>
                        <div className="relative">
                          {isPhoneInput ? (
                            <Phone className="w-[18px] h-[18px] text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          ) : (
                            <Mail className="w-[18px] h-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          )}
                          <input
                            id="login-identifier"
                            type="text"
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            placeholder="Enter your email or phone number"
                            autoComplete="username"
                            required
                            className="w-full h-11 pl-11 pr-4 text-sm bg-slate-50/60 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="login-password"
                            className="block text-xs font-semibold text-slate-700 text-left"
                          >
                            Password
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setError('');
                              setNotice('');
                              if (identifier.includes('@')) {
                                setResetEmail(identifier.trim());
                              }
                              setAuthMode('forgot');
                            }}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <div className="relative">
                          <Lock className="w-[18px] h-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            ref={passwordInputRef}
                            id="login-password"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            autoComplete="current-password"
                            required
                            className="w-full h-11 pl-11 pr-11 text-sm bg-slate-50/60 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="w-[18px] h-[18px]" />
                            ) : (
                              <Eye className="w-[18px] h-[18px]" />
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {submitting ? 'Signing In...' : 'Sign In'}
                      </button>
                    </form>
                  )}

                  {authMode === 'forgot' && (
                    <form onSubmit={handleForgotSubmit} className="space-y-4" noValidate>
                      <div>
                        <label
                          htmlFor="reset-email"
                          className="block text-xs font-semibold text-slate-700 mb-1.5 text-left"
                        >
                          Registered Email Address
                        </label>
                        <div className="relative">
                          <Mail className="w-[18px] h-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="reset-email"
                            type="email"
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder="masteradmin@acquirehms.com"
                            autoComplete="email"
                            required
                            className="w-full h-11 pl-11 pr-4 text-sm bg-slate-50/60 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {submitting ? 'Sending Reset Link...' : 'Send Reset Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setNotice('');
                          setAuthMode('login');
                        }}
                        className="w-full h-9 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    </form>
                  )}

                  {authMode === 'recovery' && (
                    <form onSubmit={handleRecoverySubmit} className="space-y-4" noValidate>
                      <div>
                        <label
                          htmlFor="new-password"
                          className="block text-xs font-semibold text-slate-700 mb-1.5 text-left"
                        >
                          New Password
                        </label>
                        <div className="relative">
                          <Lock className="w-[18px] h-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="new-password"
                            type={showPassword ? 'text' : 'password'}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            autoComplete="new-password"
                            required
                            className="w-full h-11 pl-11 pr-4 text-sm bg-slate-50/60 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="confirm-new-password"
                          className="block text-xs font-semibold text-slate-700 mb-1.5 text-left"
                        >
                          Confirm New Password
                        </label>
                        <div className="relative">
                          <Lock className="w-[18px] h-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="confirm-new-password"
                            type={showPassword ? 'text' : 'password'}
                            value={confirmNewPassword}
                            onChange={(e) => setConfirmNewPassword(e.target.value)}
                            placeholder="Re-enter new password"
                            autoComplete="new-password"
                            required
                            className="w-full h-11 pl-11 pr-4 text-sm bg-slate-50/60 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {submitting ? 'Updating Password...' : 'Update Password'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setNotice('');
                          setAuthMode('login');
                        }}
                        className="w-full h-9 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    </form>
                  )}

                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCheckSupabase}
                        disabled={checkingSupabase}
                        className="flex-1 h-10 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <Database className="w-4 h-4 text-slate-500" />
                        <span>
                          {checkingSupabase ? 'Checking...' : 'Check Supabase Connection'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowConfig((prev) => !prev)}
                        className="h-10 px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                        title="Configure Supabase Keys"
                      >
                        {showConfig ? 'Hide Config' : 'Configure Keys'}
                      </button>
                    </div>

                    {showConfig && (
                      <form onSubmit={handleSaveConfig} className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5 text-left">
                        <p className="text-[11px] font-medium text-slate-600">
                          Enter your Supabase URL and Anon/Publishable Key for external deployment:
                        </p>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-700 mb-1">Supabase URL</label>
                          <input
                            type="text"
                            value={configUrl}
                            onChange={(e) => setConfigUrl(e.target.value)}
                            placeholder="https://your-project.supabase.co"
                            className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-700 mb-1">Supabase Anon Key</label>
                          <input
                            type="password"
                            value={configKey}
                            onChange={(e) => setConfigKey(e.target.value)}
                            placeholder="eyJhbGciOi..."
                            className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                          />
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          {configSaved && (
                            <span className="text-[10px] font-medium text-emerald-600">Saved successfully!</span>
                          )}
                          <button
                            type="submit"
                            className="ml-auto px-3 h-7 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded transition-colors cursor-pointer"
                          >
                            Save & Test
                          </button>
                        </div>
                      </form>
                    )}

                    {supabaseStatus && (
                      <div
                        role="status"
                        className={`p-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                          supabaseStatus.connected &&
                          supabaseStatus.profilesReady &&
                          supabaseStatus.projectAligned !== false &&
                          supabaseStatus.schemaCacheReady !== false
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : supabaseStatus.connected
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                      >
                        {supabaseStatus.connected &&
                        supabaseStatus.profilesReady &&
                        supabaseStatus.projectAligned !== false &&
                        supabaseStatus.schemaCacheReady !== false ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : supabaseStatus.connected ? (
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{supabaseStatus.message}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 sm:px-8 bg-slate-50/85 border-t border-slate-100 text-center">
              <p className="text-xs text-slate-500">
                &copy; Acquire HMS. All rights reserved.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
