import React, {useCallback, useEffect, useState} from 'react';
import {CheckCircle2, Globe, Loader2, Palette, Shield, Trash2, User} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, ApiError, formatDateTime} from '../../lib/api';
import {syncUserProfileToFirestore} from '../../lib/firebase';
import {CURRENCY_META, LANGUAGE_META, type CurrencyCode, type LanguageCode} from '../../lib/i18n';
import {ThemePickerGrid} from '../common/ThemeSelector';
import type {ActiveSession, LoginHistoryRow, UserProfile} from '../../types';

export function SettingsView() {
  const {
    user,
    token,
    bootstrap,
    currency,
    setCurrency,
    language,
    setLanguage,
    updateUser,
    expireSession,
    pushToast,
  } = useApp();
  const userId = user?.id ?? null;

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [defaultCountryCode, setDefaultCountryCode] = useState(user?.default_country_code || '');
  const [saving, setSaving] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [history, setHistory] = useState<LoginHistoryRow[]>([]);
  const [loadingSess, setLoadingSess] = useState(true);

  const countries = bootstrap?.countries || [];

  const loadSecurity = useCallback(async () => {
    if (!token && !userId) return;
    setLoadingSess(true);
    try {
      const res = await apiRequest<{sessions: ActiveSession[]; loginHistory: LoginHistoryRow[]}>(
        '/api/security/sessions',
        {token},
      );
      setSessions(res.sessions);
      setHistory(res.loginHistory);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return;
      }
      pushToast('error', err instanceof Error ? err.message : 'Unable to load security sessions.');
    } finally {
      setLoadingSess(false);
    }
  }, [token, userId, expireSession, pushToast]);

  useEffect(() => {
    loadSecurity();
  }, [loadSecurity]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token && !user) return;
    setSaving(true);
    try {
      const res = await apiRequest<{user: UserProfile}>('/api/profile', {
        method: 'PATCH',
        token,
        body: {fullName, defaultCountryCode},
      });
      updateUser(res.user);
      await syncUserProfileToFirestore({
        username: res.user.username,
        displayName: res.user.full_name,
        preferredCurrency: currency,
        preferredLanguage: language,
      }).catch(() => undefined);
      pushToast('success', 'Settings saved and synced successfully.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!token && !user) return;
    setVerifyingEmail(true);
    try {
      await apiRequest('/api/profile/verify-email', {method: 'POST', token});
      const me = await apiRequest<{user: UserProfile}>('/api/auth/me', {token});
      updateUser(me.user);
      pushToast('success', 'Email marked as verified.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token && !user) return;
    setChangingPass(true);
    try {
      await apiRequest('/api/profile/change-password', {
        method: 'POST',
        token,
        body: {currentPassword, newPassword, confirmPassword},
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushToast('success', 'Password changed successfully.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setChangingPass(false);
    }
  };

  const toggleSetting = async (field: 'twoFactorEnabled' | 'loginAlerts', value: boolean) => {
    if (!token && !user) return;
    try {
      const res = await apiRequest<{user: UserProfile}>('/api/profile', {
        method: 'PATCH',
        token,
        body: {[field]: value},
      });
      updateUser(res.user);
      pushToast('success', 'Security preference updated.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const revokeSession = async (id: number) => {
    if (!token && !user) return;
    try {
      await apiRequest(`/api/security/sessions/${id}/revoke`, {method: 'POST', token});
      await loadSecurity();
      pushToast('info', 'Session signed out.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return;
      }
      pushToast('error', err instanceof Error ? err.message : 'Unable to revoke session.');
    }
  };

  const revokeOtherSessions = async () => {
    if (!token && !user) return;
    try {
      await apiRequest('/api/security/sessions/revoke-others', {method: 'POST', token});
      await loadSecurity();
      pushToast('info', 'All other active sessions signed out.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return;
      }
      pushToast('error', err instanceof Error ? err.message : 'Unable to sign out other sessions.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Appearance / 7-Theme Selector */}
      <div className="rdx-surface rounded-2xl border p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Palette className="h-5 w-5 rdx-accent-text" />
          <h2 className="rdx-heading font-display text-lg font-bold">Appearance & Theme</h2>
        </div>
        <p className="mt-1 text-xs rdx-muted">
          Choose from 7 high-contrast light and dark themes. Your preference applies immediately across the dashboard and public site.
        </p>
        <div className="mt-4">
          <ThemePickerGrid />
        </div>
      </div>

      {/* Profile & Preferences */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 rdx-accent-text" />
            <h2 className="rdx-heading font-display text-lg font-bold">Profile & Preferences</h2>
          </div>
          <p className="mt-1 text-xs rdx-muted">
            Update your display name, default country filter, currency, and language.
          </p>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold rdx-heading">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold rdx-heading">Username</label>
                <input
                  type="text"
                  disabled
                  value={`@${user?.username || ''}`}
                  className="rdx-surface-muted mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm rdx-muted"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Email Address</label>
                <input
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="rdx-surface-muted mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm rdx-muted"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold rdx-heading">Default Country</label>
                <select
                  value={defaultCountryCode}
                  onChange={(e) => setDefaultCountryCode(e.target.value)}
                  className="rdx-input mt-1.5 w-full rounded-xl px-3 py-2.5 text-sm"
                >
                  <option value="">All Countries</option>
                  {countries.map((c) => (
                    <option key={c.id} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Display Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="rdx-input mt-1.5 w-full rounded-xl px-3 py-2.5 text-sm"
                >
                  {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                    <option key={code} value={code}>
                      {CURRENCY_META[code].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                  className="rdx-input mt-1.5 w-full rounded-xl px-3 py-2.5 text-sm"
                >
                  {(Object.keys(LANGUAGE_META) as LanguageCode[]).map((code) => (
                    <option key={code} value={code}>
                      {LANGUAGE_META[code].native}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rdx-accent-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save Settings</span>
            </button>
          </form>
        </div>

        <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 rdx-accent-text" />
            <h2 className="rdx-heading font-display text-lg font-bold">Account Status</h2>
          </div>

          <div className="rdx-surface-muted mt-5 space-y-3 rounded-xl border p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold rdx-muted">Sign-In Method</span>
              <span className="rdx-accent-text font-semibold uppercase">{user?.auth_provider || 'email'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold rdx-muted">Email Verification</span>
              {user?.email_verified === 1 ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" /> Verified
                </span>
              ) : (
                <span className="font-semibold text-amber-600 dark:text-amber-400">Unverified</span>
              )}
            </div>
            <p className="rdx-heading truncate border-t rdx-border pt-2.5 text-sm font-medium">
              {user?.email}
            </p>
            {user?.email_verified !== 1 && (
              <button
                type="button"
                disabled={verifyingEmail}
                onClick={handleVerifyEmail}
                className="rdx-accent-btn w-full rounded-xl py-2 text-xs font-semibold disabled:opacity-60"
              >
                {verifyingEmail ? 'Verifying...' : 'Verify Email Now'}
              </button>
            )}
          </div>

          <p className="mt-4 text-xs rdx-muted">
            Member since {user?.created_at ? formatDateTime(user.created_at) : '—'}
          </p>
        </div>
      </div>

      {/* Password & Security Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-6">
          <h2 className="rdx-heading font-display text-lg font-bold">Change Password</h2>
          {user?.auth_provider === 'google' ? (
            <p className="rdx-accent-soft mt-3 rounded-xl border p-4 text-xs leading-relaxed">
              Your account uses <strong>Continue with Google</strong>. Password management is handled securely through
              your Google Account.
            </p>
          ) : (
            <form onSubmit={handlePasswordChange} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold rdx-heading">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="rdx-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="rdx-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="rdx-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={changingPass}
                className="rdx-accent-btn rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                {changingPass ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}
        </div>

        <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 rdx-accent-text" />
            <h2 className="rdx-heading font-display text-lg font-bold">Security Preferences</h2>
          </div>

          <div className="mt-5 space-y-4">
            <label className="rdx-surface-muted flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4">
              <div>
                <p className="rdx-heading text-sm font-semibold">Login Security Alerts</p>
                <p className="mt-0.5 text-xs rdx-muted">
                  Receive notifications when new devices sign into your account.
                </p>
              </div>
              <input
                type="checkbox"
                checked={user?.login_alerts === 1}
                onChange={(e) => toggleSetting('loginAlerts', e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-[var(--rdx-accent)]"
              />
            </label>

            <label className="rdx-surface-muted flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4">
              <div>
                <p className="rdx-heading text-sm font-semibold">Enhanced Session Protection</p>
                <p className="mt-0.5 text-xs rdx-muted">
                  Require strict session validation on sensitive wallet operations.
                </p>
              </div>
              <input
                type="checkbox"
                checked={user?.two_factor_enabled === 1}
                onChange={(e) => toggleSetting('twoFactorEnabled', e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-[var(--rdx-accent)]"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Active Sessions */}
      <div className="rdx-surface rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="rdx-heading font-display text-base font-bold">Active Sessions</h2>
            <p className="text-xs rdx-muted">Devices currently signed into your RDX OTP PANEL account.</p>
          </div>
          <button
            type="button"
            onClick={revokeOtherSessions}
            className="rounded-xl border border-red-300/60 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-500/20 dark:text-red-300"
          >
            Logout Other Sessions
          </button>
        </div>

        <div className="rdx-divider mt-4 divide-y">
          {loadingSess ? (
            <div className="rdx-surface-muted h-16 animate-pulse rounded-xl" />
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <div>
                  <p className="rdx-heading font-semibold">
                    {s.device_label}{' '}
                    {s.isCurrent && <span className="rdx-accent-text ml-1.5 text-xs font-semibold">(Current)</span>}
                  </p>
                  <p className="font-mono text-xs rdx-muted tabular-nums">
                    IP {s.ip_address} · Last active {formatDateTime(s.last_active_at)}
                  </p>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => revokeSession(s.id)}
                    className="rdx-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Logout</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Login History */}
      <div className="rdx-surface rounded-2xl border p-5 sm:p-6">
        <h2 className="rdx-heading font-display text-base font-bold">Login History</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                <th className="px-4 py-3">Device</th>
                <th className="px-4 py-3">IP Address</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3">Time</th>
              </tr>
            </thead>
            <tbody className="rdx-divider divide-y">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="rdx-heading px-4 py-3">{h.device_label}</td>
                  <td className="px-4 py-3 font-mono text-xs rdx-muted">{h.ip_address}</td>
                  <td className="px-4 py-3 text-xs font-semibold capitalize">
                    <span
                      className={
                        h.status === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }
                    >
                      {h.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs rdx-muted tabular-nums">
                    {formatDateTime(h.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
