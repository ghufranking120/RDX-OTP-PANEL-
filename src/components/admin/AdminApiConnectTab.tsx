import React, {useState} from 'react';
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Zap,
} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, formatDateTime} from '../../lib/api';
import type {SmsProviderItem, SmsProviderProtocol} from '../../types';

interface GatewayConfig {
  gateway_name: string;
  checkout_url: string;
  has_api_key: boolean;
  masked_api_key: string;
  has_webhook_secret: boolean;
  masked_webhook_secret: string;
  min_amount_cents: number;
  enabled: number;
}

const PROVIDER_PRESETS: Array<{label: string; protocol: SmsProviderProtocol; baseUrl: string}> = [
  {label: 'SMS-Activate', protocol: 'sms_activate', baseUrl: 'https://api.sms-activate.org'},
  {label: 'GrizzlySMS', protocol: 'sms_activate', baseUrl: 'https://api.grizzlysms.com'},
  {label: 'HeroSMS', protocol: 'sms_activate', baseUrl: 'https://hero-sms.com'},
  {label: '5sim', protocol: 'fivesim', baseUrl: 'https://5sim.net'},
  {label: 'SMSPool', protocol: 'smspool', baseUrl: 'https://api.smspool.net'},
];

export function AdminApiConnectTab({
  adminToken,
  smsProviders,
  paymentGateway,
  onRefresh,
}: {
  adminToken: string;
  smsProviders: SmsProviderItem[];
  paymentGateway: GatewayConfig;
  onRefresh: () => Promise<void>;
}) {
  const {pushToast} = useApp();

  // Add Provider form
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<SmsProviderProtocol>('sms_activate');
  const [baseUrl, setBaseUrl] = useState('https://api.sms-activate.org');
  const [apiKey, setApiKey] = useState('');
  const [margin, setMargin] = useState('25');
  const [isPrimary, setIsPrimary] = useState(smsProviders.length === 0);
  const [adding, setAdding] = useState(false);

  // Per-provider actions
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editKey, setEditKey] = useState('');
  const [editMargin, setEditMargin] = useState('');
  const [editBaseUrl, setEditBaseUrl] = useState('');

  // Payment Gateway form
  const [gwName, setGwName] = useState(paymentGateway.gateway_name);
  const [gwUrl, setGwUrl] = useState(paymentGateway.checkout_url);
  const [gwKey, setGwKey] = useState('');
  const [gwSecret, setGwSecret] = useState('');
  const [gwMinUsd, setGwMinUsd] = useState(String((paymentGateway.min_amount_cents || 200) / 100));
  const [gwEnabled, setGwEnabled] = useState(paymentGateway.enabled === 1);
  const [savingGw, setSavingGw] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.com';

  const applyPreset = (preset: (typeof PROVIDER_PRESETS)[number]) => {
    setName(preset.label);
    setProtocol(preset.protocol);
    setBaseUrl(preset.baseUrl);
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    try {
      await apiRequest('/api/admin/sms-providers', {
        method: 'POST',
        token: adminToken,
        body: {
          name: name.trim(),
          protocol,
          baseUrl: baseUrl.trim(),
          apiKey: apiKey.trim(),
          profitMarginPercent: Number(margin) || 25,
          isPrimary,
          enabled: true,
        },
      });
      setName('');
      setApiKey('');
      pushToast('success', 'SMS provider connected and saved securely.');
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to add provider.');
    } finally {
      setAdding(false);
    }
  };

  const handleTest = async (p: SmsProviderItem) => {
    setBusyId(p.id);
    try {
      const res = await apiRequest<{ok: boolean; message: string; balance?: string}>(
        `/api/admin/sms-providers/${p.id}/test`,
        {method: 'POST', token: adminToken},
      );
      pushToast(res.ok ? 'success' : 'error', res.ok ? `${p.name}: ${res.message}` : `${p.name}: ${res.message}`);
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSync = async (p: SmsProviderItem) => {
    setBusyId(p.id);
    try {
      const res = await apiRequest<{ok: boolean; message: string}>(`/api/admin/sms-providers/${p.id}/sync`, {
        method: 'POST',
        token: adminToken,
      });
      pushToast(res.ok ? 'success' : 'error', res.message || 'Sync finished.');
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Inventory sync failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetPrimary = async (p: SmsProviderItem) => {
    setBusyId(p.id);
    try {
      await apiRequest(`/api/admin/sms-providers/${p.id}/primary`, {method: 'POST', token: adminToken});
      pushToast('success', `${p.name} set as primary provider.`);
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update primary provider.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (p: SmsProviderItem) => {
    setBusyId(p.id);
    try {
      await apiRequest(`/api/admin/sms-providers/${p.id}`, {
        method: 'PUT',
        token: adminToken,
        body: {enabled: p.enabled !== 1},
      });
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to toggle provider.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (id: number) => {
    setBusyId(id);
    try {
      await apiRequest(`/api/admin/sms-providers/${id}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          baseUrl: editBaseUrl.trim() || undefined,
          apiKey: editKey.trim() || undefined,
          profitMarginPercent: Number(editMargin),
        },
      });
      setEditingId(null);
      setEditKey('');
      pushToast('success', 'Provider updated.');
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (p: SmsProviderItem) => {
    setBusyId(p.id);
    try {
      await apiRequest(`/api/admin/sms-providers/${p.id}`, {method: 'DELETE', token: adminToken});
      pushToast('info', `${p.name} removed.`);
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGw(true);
    try {
      await apiRequest('/api/admin/payment-gateway', {
        method: 'PUT',
        token: adminToken,
        body: {
          gatewayName: gwName.trim(),
          checkoutUrl: gwUrl.trim(),
          apiKey: gwKey.trim() || undefined,
          webhookSecret: gwSecret.trim() || undefined,
          minAmountCents: Math.max(50, Math.round((Number(gwMinUsd) || 2) * 100)),
          enabled: gwEnabled,
        },
      });
      setGwKey('');
      setGwSecret('');
      pushToast('success', 'Payment gateway settings saved.');
      await onRefresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save payment gateway.');
    } finally {
      setSavingGw(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add SMS Provider Form */}
      <div className="rdx-surface rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="rdx-heading font-display text-lg font-bold">Connect SMS Provider API</h2>
            <p className="rdx-muted mt-0.5 text-xs">
              Add your real SMS provider API keys here. Keys stay encrypted on the server and are never exposed to users.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rdx-btn-secondary rounded-lg px-2.5 py-1 text-[11px] font-semibold"
              >
                + {preset.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleAddProvider} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-3">
            <label className="rdx-heading block text-xs font-semibold">Provider Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. SMS-Activate Main"
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-3">
            <label className="rdx-heading block text-xs font-semibold">API Protocol</label>
            <select
              value={protocol}
              onChange={(e) => setProtocol(e.target.value as SmsProviderProtocol)}
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="sms_activate">SMS-Activate / GrizzlySMS / HeroSMS</option>
              <option value="fivesim">5sim (Bearer JSON)</option>
              <option value="smspool">SMSPool (REST Key)</option>
              <option value="rest_bearer">Custom REST Bearer</option>
              <option value="query_api">Custom Query API</option>
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="rdx-heading block text-xs font-semibold">Base URL (HTTPS)</label>
            <input
              type="url"
              required
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.sms-activate.org"
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs sm:text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="rdx-heading block text-xs font-semibold">Margin %</label>
            <input
              type="number"
              min={0}
              max={500}
              value={margin}
              onChange={(e) => setMargin(e.target.value)}
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
            />
          </div>
          <div className="md:col-span-6">
            <label className="rdx-heading block text-xs font-semibold">Provider API Key</label>
            <input
              type="password"
              required
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste your secret API key"
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
            />
          </div>
          <div className="flex items-end gap-3 md:col-span-6">
            <label className="rdx-surface-muted rdx-heading flex items-center gap-2 rounded-xl border rdx-border px-3 py-2.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--rdx-accent)]"
              />
              <span>Set Primary</span>
            </label>
            <button
              type="submit"
              disabled={adding}
              className="rdx-accent-btn inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{adding ? 'Connecting...' : 'Add Provider API'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Connected Providers List */}
      <div className="rdx-surface rounded-2xl border p-5 sm:p-6">
        <h3 className="rdx-heading font-display text-base font-bold">Connected SMS Providers ({smsProviders.length})</h3>
        {smsProviders.length === 0 ? (
          <div className="rdx-surface-muted rdx-muted mt-4 rounded-xl border border-dashed rdx-border p-10 text-center text-xs">
            No SMS provider connected yet. Use a preset above to add your API key, then click <strong className="rdx-heading">Test</strong> and{' '}
            <strong className="rdx-heading">Sync Stock</strong> to pull live countries, prices, and stock.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {smsProviders.map((p) => {
              const isBusy = busyId === p.id;
              const isEditing = editingId === p.id;
              return (
                <div key={p.id} className="rdx-surface-muted rounded-xl border rdx-border p-4">
                  <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rdx-heading font-display text-sm font-bold">{p.name}</span>
                        {p.is_primary === 1 && (
                          <span className="rdx-accent-btn rounded px-2 py-0.5 text-[10px] font-bold uppercase">
                            Primary
                          </span>
                        )}
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            p.enabled === 1
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-500/15 rdx-muted'
                          }`}
                        >
                          {p.enabled === 1 ? 'Enabled' : 'Disabled'}
                        </span>
                        <span className="rdx-muted font-mono text-[11px]">{p.protocol}</span>
                      </div>
                      <p className="rdx-muted mt-1 truncate font-mono text-xs">
                        {p.base_url} · Key: {p.masked_key || 'Not set'} · Margin: +{p.profit_margin_percent}%
                      </p>
                      <p className="rdx-muted mt-1 text-xs">
                        Balance:{' '}
                        <strong className="rdx-heading font-mono">{p.last_balance ?? 'Not tested'}</strong>
                        {p.last_status && (
                          <span
                            className={`ml-2 font-semibold ${
                              p.last_status === 'connected'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            ({p.last_status})
                          </span>
                        )}
                        {p.last_tested_at && <span className="ml-2 font-mono text-[11px]">· {formatDateTime(p.last_tested_at)}</span>}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleTest(p)}
                        className="rdx-accent-soft rdx-accent-text inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                      >
                        <Zap className="h-3.5 w-3.5" /> Test
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSync(p)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} /> Sync Stock
                      </button>
                      {p.is_primary !== 1 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetPrimary(p)}
                          className="rdx-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                        >
                          <Star className="h-3.5 w-3.5" /> Primary
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingId(null);
                          } else {
                            setEditingId(p.id);
                            setEditBaseUrl(p.base_url);
                            setEditMargin(String(p.profit_margin_percent));
                            setEditKey('');
                          }
                        }}
                        className="rdx-btn-secondary rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                      >
                        {isEditing ? 'Close' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleEnabled(p)}
                        className="rdx-btn-secondary rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                      >
                        {p.enabled === 1 ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(p)}
                        className="rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-600 hover:bg-red-500/20 dark:text-red-400"
                        aria-label={`Delete ${p.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-3 grid grid-cols-1 gap-3 border-t rdx-border pt-3 sm:grid-cols-4">
                      <input
                        type="url"
                        value={editBaseUrl}
                        onChange={(e) => setEditBaseUrl(e.target.value)}
                        placeholder="Base URL"
                        className="rdx-input rounded-lg px-3 py-1.5 font-mono text-xs"
                      />
                      <input
                        type="password"
                        value={editKey}
                        onChange={(e) => setEditKey(e.target.value)}
                        placeholder="New API Key (leave blank to keep)"
                        className="rdx-input rounded-lg px-3 py-1.5 font-mono text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={editMargin}
                        onChange={(e) => setEditMargin(e.target.value)}
                        placeholder="Margin %"
                        className="rdx-input rounded-lg px-3 py-1.5 font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSaveEdit(p.id)}
                        className="rdx-accent-btn inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Save Changes
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Automated Payment Gateway */}
      <div className="rdx-surface rounded-2xl border p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <CreditCard className="rdx-accent-text h-5 w-5" />
          <h3 className="rdx-heading font-display text-base font-bold">Automated Payment Gateway (Optional)</h3>
        </div>
        <p className="rdx-muted mt-1 text-xs">
          Enable instant automated wallet top-ups alongside your manual payment methods. Webhook callback URL:{' '}
          <code className="rdx-surface-muted rdx-heading rounded border rdx-border px-1.5 py-0.5 font-mono">
            {origin}/api/payments/webhook
          </code>
        </p>

        <form onSubmit={handleSaveGateway} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-3">
            <label className="rdx-heading block text-xs font-semibold">Gateway Name</label>
            <input
              type="text"
              value={gwName}
              onChange={(e) => setGwName(e.target.value)}
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-5">
            <label className="rdx-heading block text-xs font-semibold">Checkout Create URL (HTTPS)</label>
            <input
              type="url"
              value={gwUrl}
              onChange={(e) => setGwUrl(e.target.value)}
              placeholder="https://gateway.example.com/v1/checkout"
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs sm:text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="rdx-heading block text-xs font-semibold">Min Deposit ($)</label>
            <input
              type="number"
              min={0.5}
              step="0.5"
              value={gwMinUsd}
              onChange={(e) => setGwMinUsd(e.target.value)}
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
            />
          </div>
          <div className="flex items-end md:col-span-2">
            <label className="rdx-surface-muted rdx-heading flex w-full items-center gap-2 rounded-xl border rdx-border px-3 py-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={gwEnabled}
                onChange={(e) => setGwEnabled(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--rdx-accent)]"
              />
              <span>Enabled</span>
            </label>
          </div>
          <div className="md:col-span-4">
            <label className="rdx-heading block text-xs font-semibold">
              API Key {paymentGateway.has_api_key ? `(${paymentGateway.masked_api_key})` : ''}
            </label>
            <input
              type="password"
              value={gwKey}
              onChange={(e) => setGwKey(e.target.value)}
              placeholder={paymentGateway.has_api_key ? 'Leave blank to keep existing' : 'Enter API key'}
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs sm:text-sm"
            />
          </div>
          <div className="md:col-span-4">
            <label className="rdx-heading block text-xs font-semibold">
              Webhook Secret {paymentGateway.has_webhook_secret ? `(${paymentGateway.masked_webhook_secret})` : ''}
            </label>
            <input
              type="password"
              value={gwSecret}
              onChange={(e) => setGwSecret(e.target.value)}
              placeholder={paymentGateway.has_webhook_secret ? 'Leave blank to keep existing' : 'Enter webhook secret'}
              className="rdx-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs sm:text-sm"
            />
          </div>
          <div className="flex items-end md:col-span-4">
            <button
              type="submit"
              disabled={savingGw}
              className="rdx-accent-btn inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {savingGw ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              <span>Save Gateway</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
