import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { type Hospital, type UserAccount } from '../types/hms';
import { isValidPhoneNumber, normalizePhoneNumber } from '../utils/rbac';
import { apiFetch, setAuthToken } from '../utils/api';
import { getSupabaseClient } from '../utils/supabaseClient';
import { AcquireLogo } from '../components/AcquireLogo';
import healthcareBackdropImg from '../assets/images/hms_login_healthcare_backdrop_1796204966970.jpg';

interface LoginPortalProps {
  checkingSession: boolean;
  onAuthenticated: (payload: {
    user: UserAccount;
    hospital: Hospital | null;
    token?: string | null;
  }) => void;
}

type PortalView = 'signin' | 'forgot-password' | 'reset-password';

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
  const [portalView, setPortalView] = useState<PortalView>('signin');

  // Single Login Form State (two fields only: Email / Phone Number + Password)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot Password & Recovery State
  const [resetEmail, setResetEmail] = useState('');
  const [resetSuccessMessage, setResetSuccessMessage] = useState('');
  const [recoveryAccessToken, setRecoveryAccessToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [recoveryCompleteMessage, setRecoveryCompleteMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const hash = window.location.hash || '';
    if (hash.includes('access_token=')) {
      const params = new URLSearchParams(hash.replace(/^#/, ''));
      const token = params.get('access_token');
      const type = params.get('type');
      if (token && type === 'recovery') {
        setRecoveryAccessToken(token);
        setPortalView('reset-password');
        setError('');
        window.history.replaceState(null, '', window.location.pathname);
      }
    }

    const supa = getSupabaseClient();
    if (!supa) return;

    const { data: listener } = supa.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPortalView('reset-password');
        setError('');
      }
    });

    return () => {
      listener?.subscription.unsubscribe();
    };
  }, []);

  const clearTransientPasswords = () => {
    setPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
  };

  const openForgotPassword = () => {
    setError('');
    setResetSuccessMessage('');
    const trimmed = identifier.trim();
    setResetEmail(trimmed.includes('@') ? trimmed : '');
    setPortalView('forgot-password');
  };

  const backToSignIn = () => {
    setError('');
    setResetSuccessMessage('');
    setRecoveryCompleteMessage('');
    setPortalView('signin');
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
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.error || 'Invalid email address or password.');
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
        setError('Unable to reach the authentication server. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Auto-detected Phone Number (supports +91 default and explicit +countryCode)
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Invalid phone number or password.');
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
      setError('Unable to reach the authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (role: string) => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not sign in with demo role.');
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
      setError('Unable to reach authentication server for demo login.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setResetSuccessMessage('');

    const cleanResetEmail = resetEmail.trim().toLowerCase();
    if (!cleanResetEmail || !EMAIL_PATTERN.test(cleanResetEmail)) {
      setError('Please enter your registered email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanResetEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Unable to process password reset request.');
        return;
      }
      setResetSuccessMessage(
        data?.message ||
          'If an account exists for that email address, a password reset link has been sent.'
      );
    } catch {
      setError('Network error while requesting password reset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setRecoveryCompleteMessage('');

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
      if (recoveryAccessToken) {
        const res = await apiFetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accessToken: recoveryAccessToken,
            password: newPassword,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setRecoveryAccessToken('');
          clearTransientPasswords();
          setRecoveryCompleteMessage(
            data?.message || 'Your password has been updated. You can now sign in.'
          );
          return;
        }
        if (res.status !== 503) {
          setError(data?.error || 'Unable to update password.');
          return;
        }
      }

      const supa = getSupabaseClient();
      if (supa) {
        const { error: updateError } = await supa.auth.updateUser({ password: newPassword });
        if (updateError) {
          setError(updateError.message || 'Recovery session expired. Please request a new reset link.');
          return;
        }
        await supa.auth.signOut();
        setRecoveryAccessToken('');
        clearTransientPasswords();
        setRecoveryCompleteMessage('Your password has been updated. You can now sign in.');
        return;
      }

      setError('Recovery link is invalid or expired. Please request a new password reset.');
    } catch {
      setError('Network error while updating password.');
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
        {/* Bright, welcoming white/blue healthcare veil for clear readability */}
        <div className="absolute inset-0 bg-gradient-to-br from-sky-100/75 via-white/80 to-teal-50/85 md:bg-gradient-to-r md:from-sky-900/20 md:via-white/65 md:to-white/95" />
      </div>

      {/* Centered Content Container */}
      <div className="relative z-10 w-full max-w-[1220px] mx-auto px-4 py-8 sm:px-6 lg:px-10">
        <div className="flex justify-center items-center min-h-[560px]">
          {/* Centered Login Card */}
          <div className="w-full max-w-[440px] bg-white border border-slate-200/90 rounded-2xl shadow-[0_18px_48px_-14px_rgba(15,23,42,0.16)] overflow-hidden">
              <div className="px-6 pt-8 pb-6 sm:px-8 sm:pt-9 sm:pb-7">
                {/* Official Acquire HMS Logo & Welcome Heading */}
                <div className="flex flex-col items-center text-center mb-7">
                  <AcquireLogo className="h-14 sm:h-16 w-auto max-w-[240px] mb-4" />
                  <h1 className="font-display text-[22px] sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
                    {portalView === 'forgot-password'
                      ? 'Reset Your Password'
                      : portalView === 'reset-password'
                        ? 'Set New Password'
                        : 'Welcome to Acquire HMS'}
                  </h1>
                  <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                    {portalView === 'forgot-password'
                      ? 'Enter your registered email to receive a password recovery link.'
                      : portalView === 'reset-password'
                        ? 'Create a strong password for your Acquire HMS account.'
                        : 'Sign in to access your Hospital Management System.'}
                  </p>
                </div>

                {checkingSession ? (
                  <div className="py-12 text-center space-y-3">
                    <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs font-medium text-slate-500">
                      Verifying active session...
                    </p>
                  </div>
                ) : portalView === 'forgot-password' ? (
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

                    {resetSuccessMessage && (
                      <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{resetSuccessMessage}</span>
                      </div>
                    )}

                    <form onSubmit={handleForgotPasswordSubmit} className="space-y-4" noValidate>
                      <div>
                        <label
                          htmlFor="reset-email"
                          className="block text-xs font-semibold text-slate-700 mb-1.5 text-left"
                        >
                          Email Address
                        </label>
                        <div className="relative">
                          <Mail className="w-[18px] h-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="reset-email"
                            type="email"
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder="Enter your registered email"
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
                    </form>

                    <button
                      type="button"
                      onClick={backToSignIn}
                      className="w-full h-10 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Sign In</span>
                    </button>
                  </div>
                ) : portalView === 'reset-password' ? (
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

                    {recoveryCompleteMessage ? (
                      <div className="space-y-5">
                        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{recoveryCompleteMessage}</span>
                        </div>
                        <button
                          type="button"
                          onClick={backToSignIn}
                          className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
                        >
                          Continue to Sign In
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleResetPasswordSubmit} className="space-y-4" noValidate>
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
                              type={showNewPassword ? 'text' : 'password'}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Enter new password"
                              autoComplete="new-password"
                              required
                              className="w-full h-11 pl-11 pr-11 text-sm bg-slate-50/60 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPassword((prev) => !prev)}
                              aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              {showNewPassword ? (
                                <EyeOff className="w-[18px] h-[18px]" />
                              ) : (
                                <Eye className="w-[18px] h-[18px]" />
                              )}
                            </button>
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
                            <KeyRound className="w-[18px] h-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="confirm-new-password"
                              type={showNewPassword ? 'text' : 'password'}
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
                          onClick={backToSignIn}
                          className="w-full h-10 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Back to Sign In</span>
                        </button>
                      </form>
                    )}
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
                      {/* Field 1: Email / Phone Number */}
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

                      {/* Field 2: Password */}
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label
                            htmlFor="login-password"
                            className="text-xs font-semibold text-slate-700"
                          >
                            Password
                          </label>
                          <button
                            type="button"
                            onClick={openForgotPassword}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors cursor-pointer"
                          >
                            Forgot Password?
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

                    <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 text-center">
                        Quick Demo Logins (4 Roles)
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDemoLogin('admin')}
                          className="h-10 px-3 text-xs font-semibold text-blue-900 bg-blue-50/80 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                        >
                          Master Admin
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDemoLogin('sales')}
                          className="h-10 px-3 text-xs font-semibold text-indigo-900 bg-indigo-50/80 border border-indigo-200 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                        >
                          Sales Executive
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDemoLogin('front_desk')}
                          className="h-10 px-3 text-xs font-semibold text-teal-900 bg-teal-50/80 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                        >
                          Front Desk
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDemoLogin('hospital_admin')}
                          className="h-10 px-3 text-xs font-semibold text-purple-900 bg-purple-50/80 border border-purple-200 hover:bg-purple-100 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                        >
                          Hospital Admin
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Footer */}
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
