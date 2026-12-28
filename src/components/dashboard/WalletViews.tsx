import React, {useMemo, useState} from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Check,
  Coins,
  Copy,
  Download,
  Eye,
  Loader2,
  Smartphone,
  Tag,
  Upload,
  Wallet,
} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, formatDateTime} from '../../lib/api';
import type {DepositRecord, TransactionRecord} from '../../types';

function getMethodVisual(name: string): {
  bg: string;
  label: string;
  Icon: React.ComponentType<{className?: string}>;
} {
  const n = name.toLowerCase();
  if (n.includes('easypaisa')) return {bg: '#00a859', label: 'Mobile Wallet', Icon: Smartphone};
  if (n.includes('jazzcash') || n.includes('jazz')) return {bg: '#e11d48', label: 'Mobile Wallet', Icon: Smartphone};
  if (n.includes('bank') || n.includes('ibft') || n.includes('meezan') || n.includes('hbl')) {
    return {bg: '#1e3a8a', label: 'IBFT / Bank', Icon: Building2};
  }
  if (n.includes('usdt') || n.includes('crypto') || n.includes('trc')) {
    return {bg: '#0d9488', label: 'Crypto TRC20', Icon: Coins};
  }
  return {bg: '#d9480f', label: 'Payment', Icon: Wallet};
}

export interface WalletData {
  balanceCents: number;
  totalDepositsCents: number;
  totalSpentCents: number;
  deposits: DepositRecord[];
  transactions: TransactionRecord[];
}

export function WalletSummaryView({
  data,
  loading,
}: {
  data: WalletData | null;
  loading: boolean;
}) {
  const {user, setDashboardTab, formatMoney} = useApp();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rdx-surface rounded-2xl border p-5">
          <p className="text-xs font-medium rdx-muted">Available Balance</p>
          <p className="rdx-accent-text mt-2 font-mono text-2xl font-bold tabular-nums">
            {formatMoney(data?.balanceCents ?? user?.wallet_balance_cents ?? 0)}
          </p>
          <button
            type="button"
            onClick={() => setDashboardTab('deposit')}
            className="rdx-accent-btn mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            Deposit Funds
          </button>
        </div>

        <div className="rdx-surface rounded-2xl border p-5">
          <p className="text-xs font-medium rdx-muted">Total Deposits</p>
          <p className="rdx-heading mt-2 font-mono text-2xl font-bold tabular-nums">
            {formatMoney(data?.totalDepositsCents ?? user?.total_deposits_cents ?? 0)}
          </p>
          <p className="mt-4 text-xs rdx-muted">Approved wallet top-ups</p>
        </div>

        <div className="rdx-surface rounded-2xl border p-5">
          <p className="text-xs font-medium rdx-muted">Total Spending</p>
          <p className="rdx-heading mt-2 font-mono text-2xl font-bold tabular-nums">
            {formatMoney(data?.totalSpentCents ?? user?.total_spent_cents ?? 0)}
          </p>
          <p className="mt-4 text-xs rdx-muted">Virtual SMS numbers & API orders</p>
        </div>
      </div>

      <div className="rdx-surface overflow-hidden rounded-2xl border">
        <div className="flex items-center justify-between border-b rdx-border px-5 py-4">
          <h2 className="rdx-heading font-display text-base font-bold">Deposit Requests</h2>
          <button
            type="button"
            onClick={() => setDashboardTab('deposit')}
            className="rdx-accent-text text-xs font-semibold hover:underline"
          >
            New Deposit
          </button>
        </div>
        {loading ? (
          <div className="p-5">
            <div className="rdx-surface-muted h-16 animate-pulse rounded-xl" />
          </div>
        ) : !data || data.deposits.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Wallet className="mx-auto h-9 w-9 rdx-muted opacity-40" />
            <p className="rdx-heading mt-2 text-sm font-semibold">No deposits submitted yet</p>
            <p className="mt-1 text-xs rdx-muted">Submit a deposit request to fund your wallet balance.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                  <th className="px-5 py-3">Deposit ID</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="rdx-divider divide-y">
                {data.deposits.map((d) => (
                  <tr key={d.id}>
                    <td className="rdx-heading px-5 py-3 font-mono text-xs font-semibold">{d.id}</td>
                    <td className="rdx-heading px-5 py-3">{d.method_name}</td>
                    <td className="rdx-muted px-5 py-3 font-mono text-xs">{d.reference_code}</td>
                    <td className="rdx-heading px-5 py-3 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(d.amount_cents)}
                    </td>
                    <td className="px-5 py-3 text-xs font-semibold">
                      <span
                        className={
                          d.status === 'Approved'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : d.status === 'Rejected'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="rdx-muted px-5 py-3 font-mono text-xs tabular-nums">
                      {formatDateTime(d.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function DepositView({
  data,
  onDepositSubmitted,
}: {
  data: WalletData | null;
  onDepositSubmitted: () => void;
}) {
  const {bootstrap, token, user, pushToast, formatMoney, currency} = useApp();
  const methods = bootstrap?.paymentMethods || [];
  const autoGatewayEnabled = Boolean(bootstrap?.providersConfigured.paymentGateway);

  const [depositMode, setDepositMode] = useState<'manual' | 'auto'>('manual');
  const [selectedMethodId, setSelectedMethodId] = useState<number>(() => methods[0]?.id || 0);
  const [amountDollars, setAmountDollars] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [proofBase64, setProofBase64] = useState<string>('');
  const [proofFileName, setProofFileName] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [copiedAcct, setCopiedAcct] = useState(false);

  const copyAccount = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedAcct(true);
      setTimeout(() => setCopiedAcct(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRedeemPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!token && !user) || !promoCode.trim()) return;
    setRedeeming(true);
    try {
      const res = await apiRequest<{message: string}>('/api/wallet/redeem-promo', {
        method: 'POST',
        token,
        body: {code: promoCode.trim().toUpperCase()},
      });
      setPromoCode('');
      onDepositSubmitted();
      pushToast('success', res.message || 'Promo code applied to your wallet!');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to redeem promo code.');
    } finally {
      setRedeeming(false);
    }
  };

  const selectedMethod = useMemo(
    () => methods.find((m) => m.id === selectedMethodId) || methods[0],
    [methods, selectedMethodId],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      pushToast('error', 'Please upload a PNG, JPG, or WEBP screenshot.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      pushToast('error', 'Payment proof image must be under 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofBase64(reader.result);
        setProofFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token && !user) return;

    if (depositMode === 'auto') {
      setSubmitting(true);
      try {
        const res = await apiRequest<{depositId: string; checkoutUrl: string}>('/api/payments/create-checkout', {
          method: 'POST',
          token,
          body: {amountDollars: Number(amountDollars)},
        });
        if (res.checkoutUrl && res.checkoutUrl.startsWith('https://')) {
          onDepositSubmitted();
          window.location.assign(res.checkoutUrl);
          return;
        }
        throw new Error('Gateway did not return a valid HTTPS checkout link.');
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Unable to start instant checkout.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!selectedMethod) return;
    if (!proofBase64) {
      pushToast('error', 'Please upload your payment proof screenshot.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/deposits', {
        method: 'POST',
        token,
        body: {
          paymentMethodId: selectedMethod.id,
          amountDollars: Number(amountDollars),
          referenceCode,
          proofImageBase64: proofBase64,
        },
      });
      setAmountDollars('');
      setReferenceCode('');
      setProofBase64('');
      setProofFileName('');
      onDepositSubmitted();
      pushToast('success', 'Deposit request submitted! Pending verification.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to submit deposit.');
    } finally {
      setSubmitting(false);
    }
  };

  const viewProof = async (filename: string) => {
    if (!token && !user) return;
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(`/api/uploads/${encodeURIComponent(filename)}`, {
        headers,
        credentials: 'include',
      });
      if (!resp.ok) throw new Error('Unable to load proof');
      const blob = await resp.blob();
      setProofPreviewUrl(URL.createObjectURL(blob));
    } catch {
      pushToast('error', 'Unable to preview payment proof.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-6">
        <h2 className="rdx-heading font-display text-lg font-bold">Submit Wallet Deposit</h2>
        <p className="mt-1 text-xs rdx-muted">
          {autoGatewayEnabled
            ? 'Pay instantly via automated gateway or submit a manual transfer receipt.'
            : 'Select an admin-verified payment method, transfer funds, and upload your receipt proof.'}
        </p>

        {autoGatewayEnabled && (
          <div className="rdx-surface-muted mt-4 flex items-center gap-1 rounded-xl border p-1">
            <button
              type="button"
              onClick={() => setDepositMode('auto')}
              className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                depositMode === 'auto' ? 'rdx-accent-btn shadow-sm' : 'rdx-muted'
              }`}
            >
              Instant Auto-Pay
            </button>
            <button
              type="button"
              onClick={() => setDepositMode('manual')}
              className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                depositMode === 'manual' ? 'rdx-surface rdx-heading shadow-sm' : 'rdx-muted'
              }`}
            >
              Manual Transfer + Proof
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {depositMode === 'auto' && autoGatewayEnabled ? (
            <>
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-xs text-emerald-900 dark:text-emerald-200">
                <p className="font-semibold">Automatic Instant Credit</p>
                <p className="mt-1 leading-relaxed opacity-90">
                  Your wallet credits automatically as soon as the payment gateway confirms your payment.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Amount (USD Base)</label>
                <input
                  type="number"
                  step="0.01"
                  min={2}
                  required
                  value={amountDollars}
                  onChange={(e) => setAmountDollars(e.target.value)}
                  placeholder="e.g. 10.00"
                  className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
                />
                {currency !== 'USD' && Number(amountDollars) > 0 && (
                  <p className="rdx-accent-text mt-1 font-mono text-[11px] tabular-nums">
                    ≈ {formatMoney(Math.round(Number(amountDollars) * 100))} ({currency})
                  </p>
                )}
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="rdx-accent-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Opening Checkout...' : 'Continue to Instant Checkout'}</span>
              </button>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold rdx-heading">
                  Choose Receiving Payment Method
                </label>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {methods.map((m) => {
                    const visual = getMethodVisual(m.name);
                    const Icon = visual.Icon;
                    const active = selectedMethod?.id === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMethodId(m.id);
                          setCopiedAcct(false);
                        }}
                        className={`flex items-center gap-3 rounded-xl border-2 p-3 text-left transition-all ${
                          active
                            ? 'rdx-accent-soft border-[var(--rdx-accent)] shadow-xs'
                            : 'rdx-surface-muted rdx-border hover:border-[var(--rdx-border-strong)]'
                        }`}
                      >
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                          style={{backgroundColor: visual.bg}}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="rdx-heading block truncate text-sm font-bold">{m.name}</span>
                          <span className="rdx-muted block truncate text-[11px]">
                            {visual.label} · Min {formatMoney(m.min_amount_cents)}
                          </span>
                        </span>
                        {active && (
                          <span className="rdx-accent-btn flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedMethod && (
                <div className="rdx-accent-soft rounded-xl border p-4 text-xs">
                  <p className="font-bold">Transfer Details · {selectedMethod.name}</p>
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="opacity-85">Account Title</span>
                      <strong className="font-semibold rdx-heading">{selectedMethod.account_title}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="opacity-85">Account / IBAN / #</span>
                      <span className="flex items-center gap-1.5">
                        <strong className="rdx-heading font-mono text-xs font-bold">
                          {selectedMethod.account_number}
                        </strong>
                        <button
                          type="button"
                          onClick={() => copyAccount(selectedMethod.account_number)}
                          className="rdx-surface inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold rdx-heading hover:border-[var(--rdx-accent)]"
                        >
                          {copiedAcct ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                          <span>{copiedAcct ? 'Copied' : 'Copy'}</span>
                        </button>
                      </span>
                    </div>
                    {(selectedMethod.fee_percent ?? 0) > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="opacity-85">Processing Fee</span>
                        <strong className="font-mono font-semibold">{selectedMethod.fee_percent}%</strong>
                      </div>
                    )}
                  </div>
                  <p className="mt-2.5 border-t border-[var(--rdx-accent-border)] pt-2 leading-relaxed opacity-90">
                    {selectedMethod.instructions}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold rdx-heading">Amount (USD Base)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={selectedMethod ? selectedMethod.min_amount_cents / 100 : 1}
                    required
                    value={amountDollars}
                    onChange={(e) => setAmountDollars(e.target.value)}
                    placeholder="e.g. 10.00"
                    className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
                  />
                  {currency !== 'USD' && Number(amountDollars) > 0 && (
                    <p className="rdx-accent-text mt-1 font-mono text-[11px] tabular-nums">
                      ≈ {formatMoney(Math.round(Number(amountDollars) * 100))} ({currency})
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold rdx-heading">Transaction Reference</label>
                  <input
                    type="text"
                    required
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value)}
                    placeholder="TXID / Reference #"
                    className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold rdx-heading">Upload Payment Proof</label>
                <label className="rdx-surface-muted mt-1.5 flex cursor-pointer items-center justify-between rounded-xl border border-dashed px-4 py-3 text-xs rdx-muted transition-colors hover:border-[var(--rdx-accent)]">
                  <span className="flex items-center gap-2 truncate">
                    <Upload className="h-4 w-4 shrink-0 rdx-accent-text" />
                    <span className="truncate">{proofFileName || 'Choose PNG, JPG, or WEBP receipt (max 2MB)'}</span>
                  </span>
                  <span className="rdx-accent-text font-semibold">Browse</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} className="hidden" />
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting || !selectedMethod}
                className="rdx-accent-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Submitting Request...' : 'Submit Deposit Request'}</span>
              </button>
            </>
          )}
        </form>

        <form onSubmit={handleRedeemPromo} className="mt-6 border-t rdx-border pt-5">
          <div className="flex items-center gap-2 text-xs font-semibold rdx-heading">
            <Tag className="h-4 w-4 rdx-accent-text" />
            <span>Have a Promo / Bonus Code?</span>
          </div>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="ENTER CODE"
              className="rdx-input flex-1 rounded-xl px-3.5 py-2 font-mono text-xs uppercase sm:text-sm"
            />
            <button
              type="submit"
              disabled={redeeming || !promoCode.trim()}
              className="rdx-btn-secondary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {redeeming ? 'Applying...' : 'Redeem'}
            </button>
          </div>
        </form>
      </div>

      <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-6">
        <h2 className="rdx-heading font-display text-lg font-bold">Deposit Status History</h2>
        <p className="mt-1 text-xs rdx-muted">Track verification status for every submitted deposit.</p>

        {!data || data.deposits.length === 0 ? (
          <div className="py-16 text-center text-sm rdx-muted">No deposit requests submitted yet.</div>
        ) : (
          <div className="rdx-divider mt-4 divide-y">
            {data.deposits.map((dep) => (
              <div key={dep.id} className="flex items-start justify-between gap-4 py-3.5">
                <div>
                  <p className="rdx-heading font-mono text-xs font-semibold">
                    {dep.id} · {dep.method_name}
                  </p>
                  <p className="rdx-muted mt-0.5 font-mono text-xs">Ref: {dep.reference_code}</p>
                  {dep.admin_note && <p className="rdx-muted mt-1 text-xs">Note: {dep.admin_note}</p>}
                  <p className="rdx-muted mt-1 font-mono text-[11px]">{formatDateTime(dep.created_at)}</p>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="rdx-heading font-mono text-sm font-bold tabular-nums">
                    {formatMoney(dep.amount_cents)}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      dep.status === 'Approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : dep.status === 'Rejected'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {dep.status}
                  </span>
                  {dep.proof_filename && (
                    <button
                      type="button"
                      onClick={() => viewProof(dep.proof_filename!)}
                      className="rdx-accent-text inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Proof</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {proofPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="rdx-surface max-w-lg rounded-2xl border p-4">
            <img src={proofPreviewUrl} alt="Submitted payment proof" className="max-h-[75vh] rounded-xl object-contain" />
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(proofPreviewUrl);
                setProofPreviewUrl(null);
              }}
              className="rdx-accent-btn mt-3 w-full rounded-xl py-2 text-xs font-semibold"
            >
              Close Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TransactionsView({
  transactions,
  loading,
}: {
  transactions: TransactionRecord[];
  loading: boolean;
}) {
  const {formatMoney} = useApp();
  const [typeFilter, setTypeFilter] = useState<'all' | 'deposit' | 'purchase' | 'refund' | 'bonus' | 'referral'>('all');

  const filtered = useMemo(() => {
    if (typeFilter === 'all') return transactions;
    return transactions.filter((t) => t.type === typeFilter);
  }, [transactions, typeFilter]);

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Transaction ID', 'Type', 'Description', 'Amount USD', 'Balance After USD', 'Date'];
    const rows = filtered.map((t) =>
      [t.id, t.type, t.description, (t.amount_cents / 100).toFixed(2), (t.balance_after_cents / 100).toFixed(2), t.created_at]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([[headers.map(esc).join(','), ...rows].join('\n')], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rdx-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="rdx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
        <div className="flex items-center gap-3">
          <h2 className="rdx-heading font-display text-base font-bold">Transaction History</h2>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={exportCsv}
            className="rdx-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
        <div className="no-scrollbar rdx-surface-muted flex items-center gap-1 overflow-x-auto rounded-xl border p-1">
          {(['all', 'deposit', 'purchase', 'refund', 'bonus', 'referral'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                typeFilter === t ? 'rdx-accent-btn shadow-sm' : 'rdx-muted'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="rdx-surface overflow-hidden rounded-2xl border">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                <th className="px-5 py-3.5">Transaction ID</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5">Description</th>
                <th className="px-5 py-3.5 text-right">Amount</th>
                <th className="px-5 py-3.5 text-right">Balance After</th>
                <th className="px-5 py-3.5">Date</th>
              </tr>
            </thead>
            <tbody className="rdx-divider divide-y">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs rdx-muted">
                    Loading transactions...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm rdx-muted">
                    No matching transactions recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((txn) => (
                  <tr key={txn.id} className="hover:bg-[var(--rdx-surface-hover)]">
                    <td className="rdx-heading px-5 py-3.5 font-mono text-xs font-semibold whitespace-nowrap">
                      {txn.id}
                    </td>
                    <td className="px-5 py-3.5 capitalize whitespace-nowrap">
                      <span className="rdx-heading inline-flex items-center gap-1.5 text-xs font-semibold">
                        {txn.amount_cents >= 0 ? (
                          <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 rdx-muted" />
                        )}
                        {txn.type}
                      </span>
                    </td>
                    <td className="rdx-heading px-5 py-3.5">{txn.description}</td>
                    <td
                      className={`px-5 py-3.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        txn.amount_cents >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'rdx-heading'
                      }`}
                    >
                      {txn.amount_cents >= 0 ? `+${formatMoney(txn.amount_cents)}` : formatMoney(txn.amount_cents)}
                    </td>
                    <td className="rdx-muted px-5 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {formatMoney(txn.balance_after_cents)}
                    </td>
                    <td className="rdx-muted px-5 py-3.5 font-mono text-xs whitespace-nowrap tabular-nums">
                      {formatDateTime(txn.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
