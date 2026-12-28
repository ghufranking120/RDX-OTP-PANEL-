import React, {useState} from 'react';
import {Eye, EyeOff, ArrowRight, ShieldCheck, Loader2} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest} from '../../lib/api';
import {signInWithGooglePopup, syncUserProfileToFirestore} from '../../lib/firebase';
import type {UserProfile} from '../../types';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

function formatGoogleError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (raw.includes('auth/popup-blocked')) {
    return 'Google sign-in popup was blocked by your browser. Please allow popups for this site and tap Continue with Google again.';
  }
  if (raw.includes('auth/popup-closed-by-user') || raw.includes('auth/cancelled-popup-request')) {
    return 'Google sign-in window was closed before completing login. Please try again.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    return 'This domain is not authorized for Google Sign-In yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Google Sign-In is disabled in Firebase Console. Enable Google under Authentication → Sign-in method.';
  }
  if (raw.includes('auth/operation-not-supported-in-this-environment')) {
    return 'Google popup is not supported inside this embedded browser. Please open the link in Chrome/Safari or sign up with Email below.';
  }
  if (raw.includes('auth/network-request-failed')) {
    return 'Network error while connecting to Google. Check your internet connection and try again.';
  }
  if (raw.includes('auth/internal-error')) {
    return 'Google Sign-In encountered a temporary browser error. Try refreshing or open the site directly in Chrome.';
  }
  return raw || 'Google sign-in was cancelled or failed. Please try again.';
}

function useGoogleAuthAction() {
  const {navigate, setSession, setGoogleAuthInProgress, pushToast, currency, language, referralCode, clearReferralCode} =
    useApp();
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleGoogleSignIn = async (onError: (msg: string) => void) => {
    setGoogleLoading(true);
    setGoogleAuthInProgress(true);
    try {
      const {idToken} = await signInWithGooglePopup();
      const res = await apiRequest<{token: string; user: UserProfile}>('/api/auth/google', {
        method: 'POST',
        body: {idToken, referralCode: referralCode || undefined},
      });

      clearReferralCode();
      setSession(res.token, res.user);
      pushToast('success', `Signed in with Google as ${res.user.full_name}`);
      navigate('/dashboard', {tab: 'buy'});

      // Sync profile to Firestore in the background (never block login completion)
      void syncUserProfileToFirestore({
        username: res.user.username,
        displayName: res.user.full_name,
        preferredCurrency: currency,
        preferredLanguage: language,
      }).catch(() => undefined);
    } catch (err) {
      onError(formatGoogleError(err));
    } finally {
      setGoogleAuthInProgress(false);
      setGoogleLoading(false);
    }
  };

  return {googleLoading, handleGoogleSignIn};
}

export function RegisterPage() {
  const {navigate, setSession, pushToast, t, bootstrap, referralCode, clearReferralCode} = useApp();
  const {googleLoading, handleGoogleSignIn} = useGoogleAuthAction();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [refInput, setRefInput] = useState(referralCode);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleEnabled = bootstrap?.googleAuthEnabled ?? true;

  const sanitizeUsername = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+/g, '')
      .slice(0, 28);

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (!usernameEdited) {
      const prefix = value.split('@')[0] || '';
      const suggested = sanitizeUsername(prefix);
      if (suggested) setUsername(suggested);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    const cleanUsername = sanitizeUsername(username || email.split('@')[0] || '').replace(/_+$/g, '');
    if (cleanUsername.length < 3) {
      setError('Username must be at least 3 letters, numbers, or underscores.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptTerms) {
      setError('Please check the box to accept the Terms and Conditions and Privacy Policy.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{token: string; user: UserProfile}>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: fullName.trim(),
          username: cleanUsername,
          email: email.trim().toLowerCase(),
          password,
          confirmPassword,
          acceptTerms,
          referralCode: refInput.trim().toUpperCase() || undefined,
        },
      });
      clearReferralCode();
      setSession(res.token, res.user);
      pushToast('success', `Welcome to RDX OTP PANEL, ${res.user.full_name}!`);
      navigate('/dashboard', {tab: 'buy'});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col justify-center px-4 py-12 sm:px-6 lg:py-16">
      <div className="rdx-surface rounded-2xl border p-7 sm:p-9">
        <div className="rdx-accent-text flex items-center gap-2 text-xs font-semibold">
          <ShieldCheck className="h-4 w-4" />
          <span>Secure Customer Registration</span>
        </div>
        <h1 className="rdx-heading mt-2 font-display text-2xl font-extrabold tracking-tight">
          Create your RDX OTP PANEL account
        </h1>
        <p className="mt-1.5 text-sm rdx-muted">
          Manage virtual SMS numbers, Developer API keys, and wallet funds in one dashboard.
        </p>

        {error && (
          <div className="mt-5 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {googleEnabled && (
          <div className="mt-6">
            <button
              type="button"
              disabled={googleLoading}
              onClick={() => handleGoogleSignIn(setError)}
              className="rdx-btn-secondary flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
              <span>{t.continueWithGoogle}</span>
            </button>

            <div className="my-5 flex items-center gap-3 text-xs rdx-muted">
              <div className="h-px flex-1 bg-[var(--rdx-border)]" />
              <span>or register with email</span>
              <div className="h-px flex-1 bg-[var(--rdx-border)]" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold rdx-heading">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Ali Raza"
              className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold rdx-heading">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => handleEmailChange(e.target.value)}
                placeholder="you@gmail.com"
                className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold rdx-heading">Username</label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsernameEdited(true);
                  setUsername(sanitizeUsername(e.target.value));
                }}
                placeholder="letters, numbers, _"
                className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold rdx-heading">Password</label>
            <div className="relative mt-1.5">
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="rdx-input w-full rounded-xl py-2.5 pl-3.5 pr-11 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 rdx-muted"
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold rdx-heading">Confirm Password</label>
            <div className="relative mt-1.5">
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat your password"
                className="rdx-input w-full rounded-xl py-2.5 pl-3.5 pr-11 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 rdx-muted"
                aria-label={showConfirm ? 'Hide password confirmation' : 'Show password confirmation'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold rdx-heading">
              Referral Code <span className="font-normal rdx-muted">(optional)</span>
            </label>
            <input
              type="text"
              value={refInput}
              onChange={(e) => setRefInput(e.target.value.toUpperCase())}
              placeholder="e.g. RDX1A2B3C"
              className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 font-mono text-sm uppercase"
            />
          </div>

          <label className="flex items-start gap-2.5 pt-1 text-xs rdx-muted">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--rdx-accent)]"
            />
            <span>
              I agree to the{' '}
              <button
                type="button"
                onClick={() => navigate('/legal/terms')}
                className="rdx-accent-text font-semibold hover:underline"
              >
                Terms and Conditions
              </button>{' '}
              and{' '}
              <button
                type="button"
                onClick={() => navigate('/legal/privacy')}
                className="rdx-accent-text font-semibold hover:underline"
              >
                Privacy Policy
              </button>
              .
            </span>
          </label>

          {error && (
            <div role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="rdx-accent-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            <span>{loading ? 'Creating Account...' : 'Create Account'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm rdx-muted">
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="rdx-accent-text font-semibold hover:underline"
          >
            Sign in
          </button>
        </p>
      </div>
    </div>
  );
}

export function LoginPage() {
  const {navigate, setSession, pushToast, t, bootstrap} = useApp();
  const {googleLoading, handleGoogleSignIn} = useGoogleAuthAction();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleEnabled = bootstrap?.googleAuthEnabled ?? true;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{token: string; user: UserProfile}>('/api/auth/login', {
        method: 'POST',
        body: {identifier, password, rememberMe},
      });
      setSession(res.token, res.user);
      pushToast('success', 'Signed in successfully.');
      navigate('/dashboard', {tab: 'buy'});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14 sm:px-6 lg:py-20">
      <div className="rdx-surface rounded-2xl border p-7 sm:p-9">
        <div className="rdx-accent-text flex items-center gap-2 text-xs font-semibold">
          <ShieldCheck className="h-4 w-4" />
          <span>Customer Portal</span>
        </div>
        <h1 className="rdx-heading mt-2 font-display text-2xl font-extrabold tracking-tight">
          Sign in to RDX OTP PANEL
        </h1>
        <p className="mt-1.5 text-sm rdx-muted">Access your orders, wallet balance, and Developer API keys.</p>

        {error && (
          <div className="mt-5 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {googleEnabled && (
          <div className="mt-6">
            <button
              type="button"
              disabled={googleLoading}
              onClick={() => handleGoogleSignIn(setError)}
              className="rdx-btn-secondary flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
              <span>{t.continueWithGoogle}</span>
            </button>

            <div className="my-5 flex items-center gap-3 text-xs rdx-muted">
              <div className="h-px flex-1 bg-[var(--rdx-border)]" />
              <span>or sign in with password</span>
              <div className="h-px flex-1 bg-[var(--rdx-border)]" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold rdx-heading">Email or Username</label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or username"
              className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold rdx-heading">Password</label>
            <div className="relative mt-1.5">
              <input
                type={showPass ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="rdx-input w-full rounded-xl py-2.5 pl-3.5 pr-11 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 rdx-muted"
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 text-xs">
            <label className="flex items-center gap-2 rdx-muted">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--rdx-accent)]"
              />
              <span>Remember Me</span>
            </label>
            <button
              type="button"
              onClick={() => navigate('/forgot-password')}
              className="rdx-accent-text font-semibold hover:underline"
            >
              Forgot Password?
            </button>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="rdx-accent-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            <span>{loading ? 'Signing In...' : 'Sign In'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm rdx-muted">
          New to RDX OTP PANEL?{' '}
          <button
            type="button"
            onClick={() => navigate('/register')}
            className="rdx-accent-text font-semibold hover:underline"
          >
            Create an account
          </button>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const {navigate, bootstrap} = useApp();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const supportWhatsapp = bootstrap?.settings.support_whatsapp || '+92 311 3106280';
  const supportEmail = bootstrap?.settings.support_email || 'ghufranking43@gmail.com';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{message: string}>('/api/auth/forgot-password', {
        method: 'POST',
        body: {email: email.trim().toLowerCase()},
      });
      setResultMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14 sm:px-6 lg:py-20">
      <div className="rdx-surface rounded-2xl border p-7 sm:p-9">
        <h1 className="rdx-heading font-display text-2xl font-extrabold">Reset your password</h1>
        <p className="mt-1.5 text-sm rdx-muted">
          Enter your registered email address to request account recovery assistance.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {resultMsg && (
          <div className="rdx-accent-soft mt-4 space-y-2.5 rounded-xl border px-4 py-3 text-sm">
            <p>{resultMsg}</p>
            <div className="flex flex-wrap gap-2 pt-1 text-xs font-semibold">
              <a
                href={`https://wa.me/${supportWhatsapp.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rdx-accent-btn rounded-lg px-3 py-1.5"
              >
                WhatsApp Support
              </a>
              <a
                href={`mailto:${supportEmail}`}
                className="rdx-btn-secondary rounded-lg px-3 py-1.5"
              >
                {supportEmail}
              </a>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold rdx-heading">Registered Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="rdx-accent-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            <span>{loading ? 'Submitting...' : 'Request Recovery'}</span>
          </button>
        </form>

        <button
          type="button"
          onClick={() => navigate('/login')}
          className="rdx-accent-text mt-5 block w-full text-center text-sm font-semibold hover:underline"
        >
          ← Back to Login
        </button>
      </div>
    </div>
  );
}
