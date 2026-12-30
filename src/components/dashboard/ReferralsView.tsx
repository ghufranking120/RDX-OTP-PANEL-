import {useCallback, useEffect, useState} from 'react';
import {Check, Copy, Gift, Share2, Users, Wallet} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, ApiError, formatDateTime} from '../../lib/api';
import type {ReferralData} from '../../types';

export function ReferralsView() {
  const {token, user, formatMoney, expireSession, pushToast} = useApp();
  const userId = user?.id ?? null;
  const [data, setData] = useState<ReferralData | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!token && !userId) return;
    setLoading(true);
    try {
      const res = await apiRequest<ReferralData>('/api/referrals', {token});
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
        return;
      }
    } finally {
      setLoading(false);
    }
  }, [token, userId, expireSession]);

  useEffect(() => {
    load();
  }, [load]);

  const refCode = data?.referralCode || user?.referral_code || '';
  const refLink =
    typeof window !== 'undefined' && refCode
      ? `${window.location.origin}/?ref=${encodeURIComponent(refCode)}`
      : '';

  const copyLink = async () => {
    if (!refLink) return;
    try {
      await navigator.clipboard.writeText(refLink);
      setCopied(true);
      pushToast('success', 'Referral link copied to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast('error', 'Unable to copy referral link.');
    }
  };

  const invitedUsers = Array.isArray(data?.invitedUsers) ? data.invitedUsers : [];
  const earnings = Array.isArray(data?.earnings) ? data.earnings : [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rdx-surface rounded-2xl border p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium rdx-muted">Commission Rate</span>
            <Gift className="h-4.5 w-4.5 rdx-accent-text" />
          </div>
          <p className="rdx-heading mt-2 font-mono text-2xl font-bold tabular-nums">
            {loading ? '—' : `${data?.commissionPercent ?? 5}%`}
          </p>
          <p className="mt-1 text-xs rdx-muted">Earned on every approved friend deposit</p>
        </div>

        <div className="rdx-surface rounded-2xl border p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium rdx-muted">Invited Users</span>
            <Users className="h-4.5 w-4.5 rdx-accent-text" />
          </div>
          <p className="rdx-heading mt-2 font-mono text-2xl font-bold tabular-nums">
            {loading ? '—' : data?.totalInvited ?? invitedUsers.length}
          </p>
          <p className="mt-1 text-xs rdx-muted">Registered via your link or code</p>
        </div>

        <div className="rdx-surface rounded-2xl border p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium rdx-muted">Total Earned</span>
            <Wallet className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {loading ? '—' : formatMoney(data?.totalEarnedCents ?? 0)}
          </p>
          <p className="mt-1 text-xs rdx-muted">Automatically credited to wallet</p>
        </div>
      </div>

      <div className="rdx-surface rounded-2xl border p-6">
        <div className="flex items-center gap-2">
          <Share2 className="h-5 w-5 rdx-accent-text" />
          <h2 className="rdx-heading font-display text-lg font-bold">Your Referral Link</h2>
        </div>
        <p className="mt-1 text-xs rdx-muted">
          Share this link with friends or resellers. When they sign up and top up their wallet, your commission is
          credited automatically.
        </p>

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            readOnly
            value={refLink || 'Loading...'}
            className="rdx-input flex-1 rounded-xl px-3.5 py-2.5 font-mono text-xs sm:text-sm"
          />
          <button
            type="button"
            disabled={!refLink}
            onClick={copyLink}
            className="rdx-accent-btn inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50 sm:text-sm"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copied!' : 'Copy Link'}</span>
          </button>
        </div>

        <p className="mt-3 text-xs rdx-muted">
          Referral Code:{' '}
          <code className="rdx-surface-muted rdx-heading rounded border px-2 py-0.5 font-mono font-bold">
            {refCode || '—'}
          </code>
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rdx-surface rounded-2xl border">
          <div className="border-b rdx-border px-5 py-4">
            <h3 className="rdx-heading font-display text-base font-bold">Invited Accounts</h3>
          </div>
          {invitedUsers.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs rdx-muted">
              No invited users yet. Share your link above to start earning commissions.
            </div>
          ) : (
            <div className="rdx-divider divide-y">
              {invitedUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                  <div>
                    <p className="rdx-heading font-semibold">@{u.username}</p>
                    <p className="font-mono text-xs rdx-muted">{formatDateTime(u.created_at)}</p>
                  </div>
                  <div className="text-right">
                    <p className="rdx-heading font-mono text-xs font-semibold tabular-nums">
                      Deposited {formatMoney(u.total_deposits_cents)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rdx-surface rounded-2xl border">
          <div className="border-b rdx-border px-5 py-4">
            <h3 className="rdx-heading font-display text-base font-bold">Commission History</h3>
          </div>
          {earnings.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs rdx-muted">
              Commission credits from approved referral deposits will appear here.
            </div>
          ) : (
            <div className="rdx-divider divide-y">
              {earnings.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="rdx-heading truncate font-medium">{e.description}</p>
                    <p className="font-mono text-xs rdx-muted">{formatDateTime(e.created_at)}</p>
                  </div>
                  <span className="shrink-0 font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    +{formatMoney(e.amount_cents)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
