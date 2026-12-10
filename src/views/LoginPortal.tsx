import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Lock,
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

export const LoginPortal: React.FC<LoginPortalProps> = ({
  checkingSession,
  onAuthenticated,
}) => {
  const [phone, setPhone] = useState('');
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
  const [configUrl, setConfigUrl] = useState(
    () => getSupabaseUrlStorage() || 'https://ukkyoxsogixnjmijmgtt.supabase.co'
  );
  const [configKey, setConfigKey] = useState(() => getSupabaseAnonKeyStorage() || '');
  const [configSaved, setConfigSaved] = useState(false);

  useEffect(() => {
    if (!checkingSession) {
      const storedUrl = getSupabaseUrlStorage();
      const storedKey = getSupabaseAnonKeyStorage();
      if (storedUrl) setConfigUrl(storedUrl);
      if (storedKey) setConfigKey(storedKey);
    }
  }, [checkingSession]);

  const passwordInputRef = useRef<HTMLInputElement>(null);

  const handleCheckSupabase = async (override?: { url?: string; anonKey?: string }) => {
    if (checkingSupabase) return;
    setCheckingSupabase(true);
    try {
      const effectiveUrl = (override?.url ?? configUrl ?? getSupabaseUrlStorage() ?? '').trim();
      const effectiveKey = (override?.anonKey ?? configKey ?? getSupabaseAnonKeyStorage() ?? '').trim();

      if (effectiveUrl) {
        setSupabaseUrlStorage(effectiveUrl);
      }
      if (effectiveKey) {
        setSupabaseAnonKeyStorage(effectiveKey);
      }
      if (effectiveUrl || effectiveKey) {
        resetSupabaseClient();
      }

      const headers: Record<string, string> = {};
      const browserUrl = effectiveUrl || getSupabaseBrowserUrl();
      if (browserUrl) {
        headers['X-Frontend-Supabase-Url'] = browserUrl;
        headers['X-Supabase-Url'] = browserUrl;
      }
      if (effectiveKey) {
        headers['X-Supabase-Anon-Key'] = effectiveKey;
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
        if (data.publicSupabaseConfig) {
          if (data.publicSupabaseConfig.url && !effectiveUrl) {
            setConfigUrl(data.publicSupabaseConfig.url);
            setSupabaseUrlStorage(data.publicSupabaseConfig.url);
          }
          if (data.publicSupabaseConfig.anonKey && !effectiveKey) {
            setConfigKey(data.publicSupabaseConfig.anonKey);
            setSupabaseAnonKeyStorage(data.publicSupabaseConfig.anonKey);
            resetSupabaseClient();
          }
        }
        const msg =
          String(data.message || '').trim() ||
          (data.connected ? 'Supabase is connected.' : 'Supabase is not connected.');
        setSupabaseStatus({
          connected: Boolean(data.connected),
          profilesReady: Boolean(data.profilesReady),
          projectAligned: data.projectAligned !== false,
          schemaCacheReady: data.schemaCacheReady ?? null,
          message: msg,
        });
        if (!data.connected && /missing API key/i.test(msg)) {
          setShowConfig(true);
        }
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

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = configUrl.trim() || 'https://ukkyoxsogixnjmijmgtt.supabase.co';
    const trimmedKey = configKey.trim();
    setSupabaseUrlStorage(trimmedUrl);
    setSupabaseAnonKeyStorage(trimmedKey);
    resetSupabaseClient();
    try {
      await apiFetch('/api/auth/supabase-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Supabase-Url': trimmedUrl,
          'X-Supabase-Anon-Key': trimmedKey,
        },
        body: JSON.stringify({
          url: trimmedUrl,
          anonKey: trimmedKey,
        }),
      });
    } catch {
      // Proceed with header-based check even if config save request encountered a transient error
    }
    setConfigSaved(true);
    setTimeout(() => setConfigSaved(false), 3000);
    await handleCheckSupabase({ url: trimmedUrl, anonKey: trimmedKey });
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const cleanPhone = phone.trim();
    if (!cleanPhone) {
      setError('Phone number is required.');
      return;
    }
    if (/[a-zA-Z@]/.test(cleanPhone) || !isValidPhoneNumber(cleanPhone, '+91')) {
      setError('Please enter a valid phone number (e.g. 10-digit mobile or +91...).');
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

    if (configUrl.trim()) {
      setSupabaseUrlStorage(configUrl.trim());
    }
    if (configKey.trim()) {
      setSupabaseAnonKeyStorage(configKey.trim());
      resetSupabaseClient();
    }

    const normalizedPhone = normalizePhoneNumber(cleanPhone, '+91');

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
                  Sign in with your phone number and password to access your portal.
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

                  <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                    <div>
                      <label
                        htmlFor="login-phone"
                        className="block text-xs font-semibold text-slate-700 mb-1.5 text-left"
                      >
                        Phone Number
                      </label>
                      <div className="relative">
                        <Phone className="w-[18px] h-[18px] text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="login-phone"
                          type="tel"
                          inputMode="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="Enter your phone number (e.g. 9876543210)"
                          autoComplete="tel"
                          required
                          className="w-full h-11 pl-11 pr-4 text-sm bg-slate-50/60 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors tabular-nums"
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

                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCheckSupabase()}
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
