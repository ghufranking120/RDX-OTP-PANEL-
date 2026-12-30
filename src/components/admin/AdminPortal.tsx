import React, {useCallback, useEffect, useState} from 'react';
import {
  Ban,
  CheckCircle2,
  CreditCard,
  Eye,
  Headphones,
  Home,
  LayoutDashboard,
  ListOrdered,
  Loader2,
  LogOut,
  Megaphone,
  Menu,
  Package,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, ApiError, formatDateTime, formatUsd} from '../../lib/api';
import {signInWithGooglePopup, syncPublicConfigToFirestore} from '../../lib/firebase';
import {BrandMark} from '../common/BrandMark';
import {ThemePickerGrid, ThemeSelectorDropdown} from '../common/ThemeSelector';
import {AdminApiConnectTab} from './AdminApiConnectTab';
import type {AuditLogItem, SmsProviderItem} from '../../types';

type AdminTab =
  | 'overview'
  | 'api'
  | 'catalog'
  | 'orders'
  | 'payments'
  | 'users'
  | 'promos'
  | 'tickets'
  | 'announcements'
  | 'settings';

interface AdminOverviewData {
  settings: Record<string, string>;
  currencyRates: Record<string, number>;
  smsProviders: SmsProviderItem[];
  paymentGateway: {
    gateway_name: string;
    checkout_url: string;
    has_api_key: boolean;
    masked_api_key: string;
    has_webhook_secret: boolean;
    masked_webhook_secret: string;
    min_amount_cents: number;
    enabled: number;
  };
  providersStatus: {
    sms: boolean;
    paymentGateway: boolean;
    primaryProviderName?: string | null;
  };
  metrics: {
    revenueCents: number;
    profitCents: number;
    activeOrders: number;
    approvedDepositsCents: number;
  };
  countries: Array<{id: number; code: string; name: string; flag: string; dial_code: string; provider_country_id?: string; enabled: number}>;
  services: Array<{id: number; slug: string; name: string; category: string; description: string; provider_service_code?: string; enabled: number}>;
  inventory: Array<{
    id: number;
    country_id: number;
    service_id: number;
    country_name: string;
    country_flag: string;
    service_name: string;
    cost_cents: number;
    price_cents: number;
    stock: number;
    enabled: number;
  }>;
  paymentMethods: Array<{
    id: number;
    name: string;
    account_title: string;
    account_number: string;
    instructions: string;
    fee_percent?: number;
    min_amount_cents: number;
    max_amount_cents: number;
    enabled: number;
  }>;
  deposits: Array<{
    id: string;
    username: string;
    email: string;
    method_name: string;
    amount_cents: number;
    reference_code: string;
    proof_filename: string | null;
    status: string;
    admin_note: string | null;
    created_at: string;
  }>;
  tickets: Array<{
    id: string;
    username: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    messages: Array<{id: number; sender_role: string; sender_name: string; message: string; created_at: string}>;
  }>;
  users: Array<{
    id: number;
    full_name: string;
    username: string;
    email: string;
    auth_provider: string;
    is_suspended: number;
    wallet_balance_cents: number;
    total_deposits_cents: number;
    total_spent_cents: number;
    referral_code: string | null;
    referral_earnings_cents: number;
    created_at: string;
  }>;
  orders: Array<{
    id: string;
    username: string;
    service_name: string;
    country_name: string;
    country_flag: string;
    phone_number: string | null;
    otp_code: string | null;
    price_cents: number;
    cost_cents: number;
    status: string;
    order_source: string;
    created_at: string;
  }>;
  promos: Array<{
    id: number;
    code: string;
    bonus_type: 'fixed' | 'percent';
    bonus_value: number;
    max_uses: number;
    used_count: number;
    min_deposit_cents: number;
    enabled: number;
    expires_at: string | null;
  }>;
  contactMessages: Array<{id: number; name: string; email: string; subject: string; message: string; created_at: string}>;
  auditLogs: AuditLogItem[];
}

const ADMIN_NAV: Array<{id: AdminTab; label: string; icon: React.ComponentType<{className?: string}>}> = [
  {id: 'overview', label: 'Overview', icon: LayoutDashboard},
  {id: 'api', label: 'API Connect', icon: PlugZap},
  {id: 'catalog', label: 'Services & Stock', icon: Package},
  {id: 'orders', label: 'Orders', icon: ListOrdered},
  {id: 'payments', label: 'Payments & Deposits', icon: CreditCard},
  {id: 'users', label: 'Users', icon: Users},
  {id: 'promos', label: 'Promo & Referrals', icon: Tag},
  {id: 'tickets', label: 'Tickets & Messages', icon: Headphones},
  {id: 'announcements', label: 'Announcements', icon: Megaphone},
  {id: 'settings', label: 'Settings', icon: Settings},
];

export function AdminPortal() {
  const {navigate, pushToast, refreshBootstrap, setGoogleAuthInProgress} = useApp();
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authStatus, setAuthStatus] = useState<{hasPasscode: boolean; googleAllowed: boolean} | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);

  // Catalog state
  const [marginPct, setMarginPct] = useState('25');
  const [newCountry, setNewCountry] = useState({code: '', name: '', flag: '', dialCode: '', providerCountryId: ''});
  const [newService, setNewService] = useState({slug: '', name: '', providerServiceCode: ''});
  const [newRoute, setNewRoute] = useState({countryId: '', serviceId: '', costUsd: '0.50', priceUsd: '0.75', stock: '0'});

  // Payment methods state
  const [newMethod, setNewMethod] = useState({
    name: '',
    accountTitle: '',
    accountNumber: '',
    instructions: '',
    feePercent: '0',
    minUsd: '2',
    maxUsd: '5000',
  });
  const [editingMethodId, setEditingMethodId] = useState<number | null>(null);
  const [editMethod, setEditMethod] = useState({
    accountTitle: '',
    accountNumber: '',
    instructions: '',
    feePercent: '0',
    minUsd: '1',
  });
  const [proofUrl, setProofUrl] = useState<string | null>(null);

  // Orders search
  const [orderSearch, setOrderSearch] = useState('');
  // Users search & adjustment
  const [userSearch, setUserSearch] = useState('');
  const [adjustDelta, setAdjustDelta] = useState<Record<number, string>>({});

  // Promos state
  const [newPromo, setNewPromo] = useState({code: '', bonusType: 'fixed' as 'fixed' | 'percent', bonusValue: '1', maxUses: '100', minDepositUsd: '0'});

  // Tickets reply
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  // Broadcast
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState<Record<string, string>>({});
  const [newAdminPasscode, setNewAdminPasscode] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    apiRequest<{hasPasscode?: boolean; configured?: boolean; googleAllowed?: boolean}>('/api/admin/status')
      .then((s) =>
        setAuthStatus({
          hasPasscode: Boolean(s.hasPasscode ?? s.configured),
          googleAllowed: Boolean(s.googleAllowed ?? true),
        }),
      )
      .catch(() => setAuthStatus({hasPasscode: false, googleAllowed: true}));
  }, []);

  const loadOverview = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const res = await apiRequest<AdminOverviewData>('/api/admin/overview', {token: adminToken});
      setData(res);
      setSettingsForm(res.settings || {});
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAdminToken(null);
        pushToast('info', 'Admin session expired. Please unlock again.');
        return;
      }
      pushToast('error', err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, pushToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const refreshAll = async () => {
    await Promise.all([loadOverview(), refreshBootstrap()]);
  };

  const handlePasscodeAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const endpoint = authStatus?.hasPasscode ? '/api/admin/login' : '/api/admin/claim';
      const res = await apiRequest<{token: string}>(endpoint, {
        method: 'POST',
        body: {passcode},
      });
      setAdminToken(res.token);
      setPasscode('');
      pushToast('success', 'Admin console unlocked.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleAdmin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    setGoogleAuthInProgress(true);
    try {
      const {idToken} = await signInWithGooglePopup();
      const res = await apiRequest<{token: string}>('/api/admin/google-login', {
        method: 'POST',
        body: {idToken},
      });
      setAdminToken(res.token);
      pushToast('success', 'Signed in to Admin Console via Google.');
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err || '');
      if (raw.includes('auth/popup-blocked')) {
        setAuthError('Google sign-in popup was blocked. Allow popups for this site or use Chrome/Safari.');
      } else if (raw.includes('auth/popup-closed-by-user') || raw.includes('auth/cancelled-popup-request')) {
        setAuthError('Google sign-in window was closed before completing login.');
      } else if (raw.includes('auth/operation-not-supported-in-this-environment')) {
        setAuthError('Open this app in Chrome/Safari to use Google Sign-In, or use your Admin Passcode below.');
      } else if (raw.includes('auth/unauthorized-domain')) {
        setAuthError('This domain is not authorized in Firebase Console → Authentication → Authorized domains.');
      } else {
        setAuthError(raw || 'Google owner login failed.');
      }
    } finally {
      setGoogleAuthInProgress(false);
      setAuthLoading(false);
    }
  };

  const viewProof = async (filename: string) => {
    if (!adminToken) return;
    try {
      const resp = await fetch(`/api/uploads/${encodeURIComponent(filename)}`, {
        headers: {Authorization: `Bearer ${adminToken}`},
      });
      if (!resp.ok) throw new Error('Unable to load receipt');
      setProofUrl(URL.createObjectURL(await resp.blob()));
    } catch {
      pushToast('error', 'Unable to preview deposit proof.');
    }
  };

  if (!adminToken) {
    return (
      <div className="rdx-canvas flex min-h-screen items-center justify-center px-4 py-12">
        <div className="rdx-surface w-full max-w-md rounded-2xl border p-7 shadow-xl sm:p-8">
          <div className="rdx-accent-text flex items-center gap-2 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4" />
            <span>Private Owner Console</span>
          </div>
          <h1 className="rdx-heading mt-2 font-display text-2xl font-extrabold tracking-tight">RDX Admin Portal</h1>
          <p className="rdx-muted mt-1.5 text-xs">
            {authStatus?.hasPasscode
              ? 'Sign in with your Owner Google Account (ghufrankingrdx12@gmail.com) or Admin Passcode.'
              : 'First-time setup: claim this panel by setting your Admin Passcode or signing in with your Owner Google account.'}
          </p>

          {authError && (
            <div role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300">
              {authError}
            </div>
          )}

          {authStatus?.googleAllowed !== false && (
            <button
              type="button"
              disabled={authLoading}
              onClick={handleGoogleAdmin}
              className="rdx-btn-secondary mt-5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {authLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4 rdx-accent-text" />}
              <span>Owner Sign In with Google</span>
            </button>
          )}

          <div className="my-5 flex items-center gap-3 text-[11px] rdx-muted">
            <div className="h-px flex-1 bg-[var(--rdx-border)]" />
            <span>or use passcode</span>
            <div className="h-px flex-1 bg-[var(--rdx-border)]" />
          </div>

          <form onSubmit={handlePasscodeAuth} className="space-y-3.5">
            <div>
              <label className="rdx-heading block text-xs font-semibold">
                {authStatus?.hasPasscode ? 'Admin Passcode' : 'Create Admin Passcode (min 8 chars)'}
              </label>
              <input
                type="password"
                required
                minLength={authStatus?.hasPasscode ? 1 : 8}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••••••••"
                className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="rdx-accent-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{authStatus?.hasPasscode ? 'Unlock Admin Panel' : 'Claim & Unlock Panel'}</span>
            </button>
          </form>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="rdx-muted mt-5 block w-full text-center text-xs font-semibold hover:text-[var(--rdx-text-heading)]"
          >
            ← Back to Public Website
          </button>
        </div>
      </div>
    );
  }

  const activeNav = ADMIN_NAV.find((n) => n.id === tab) || ADMIN_NAV[0];
  const pendingDepositsCount = data?.deposits.filter((d) => d.status === 'Pending').length || 0;
  const openTicketsCount = data?.tickets.filter((t) => t.status !== 'Closed').length || 0;

  const SidebarInner = (
    <div className="rdx-sidebar flex h-full flex-col border-r">
      <div className="flex h-16 items-center justify-between border-b border-[var(--rdx-sidebar-border)] px-5">
        <button type="button" onClick={() => setTab('overview')} className="min-w-0 text-left">
          <BrandMark name="RDX ADMIN" tagline="Control Console" lightText />
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1.5 text-[var(--rdx-sidebar-muted)] hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Admin Navigation">
        {ADMIN_NAV.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setSidebarOpen(false);
              }}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                active ? 'rdx-accent-btn shadow-sm' : 'rdx-sidebar-item text-[var(--rdx-sidebar-text)]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">{item.label}</span>
              </span>
              {item.id === 'payments' && pendingDepositsCount > 0 && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  {pendingDepositsCount}
                </span>
              )}
              {item.id === 'tickets' && openTicketsCount > 0 && (
                <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  {openTicketsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-[var(--rdx-sidebar-border)] p-3">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="rdx-sidebar-item flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[var(--rdx-sidebar-text)]"
        >
          <Home className="h-4 w-4 shrink-0" />
          <span>Public Website</span>
        </button>
        <button
          type="button"
          onClick={() => setAdminToken(null)}
          className="flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-950/50 hover:text-red-200"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Lock Console</span>
        </button>
      </div>
    </div>
  );

  const launchSteps = data
    ? [
        {
          id: 'sms',
          title: 'Add SMS Provider API',
          desc: 'Connect SMS-Activate, GrizzlySMS, HeroSMS, 5sim, or SMSPool.',
          done: data.smsProviders.length > 0,
          actionLabel: data.smsProviders.length > 0 ? 'Manage APIs' : 'Connect API',
          onClick: () => setTab('api'),
        },
        {
          id: 'stock',
          title: 'Test & Sync Live Stock',
          desc: 'Pull real available numbers and set your profit margin.',
          done: data.inventory.some((i) => i.stock > 0),
          actionLabel: 'Open Stock',
          onClick: () => setTab('catalog'),
        },
        {
          id: 'payments',
          title: 'Configure Payment Methods',
          desc: 'Enable EasyPaisa, USDT, Bank, or Instant Auto-Pay gateway.',
          done: data.paymentMethods.some((m) => m.enabled === 1),
          actionLabel: 'Manage Payments',
          onClick: () => setTab('payments'),
        },
        {
          id: 'brand',
          title: 'Customize Brand & Theme',
          desc: 'Set WhatsApp support, referral %, announcements, and visual theme.',
          done: Boolean(data.settings.brand_name && data.settings.support_whatsapp),
          actionLabel: 'Open Settings',
          onClick: () => setTab('settings'),
        },
      ]
    : [];

  return (
    <div className="rdx-canvas flex min-h-screen">
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{SidebarInner}</div>
      </aside>
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-[1px]" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 w-72 max-w-[85vw]">{SidebarInner}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="rdx-surface sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4 sm:h-16 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rdx-btn-secondary inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg lg:hidden"
              aria-label="Open admin menu"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <h1 className="rdx-heading truncate font-display text-base font-bold sm:text-lg">{activeNav.label}</h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden rounded-lg border px-2.5 py-1 text-xs font-semibold sm:inline-block ${
                data?.providersStatus.sms
                  ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-400/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              {data?.providersStatus.sms
                ? `SMS Live: ${data.providersStatus.primaryProviderName || 'Connected'}`
                : 'No SMS Provider Connected'}
            </span>
            <ThemeSelectorDropdown compact />
            <button
              type="button"
              onClick={refreshAll}
              disabled={loading}
              className="rdx-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {!data ? (
            <div className="rdx-muted flex items-center justify-center py-24 text-sm">
              <Loader2 className="mr-2 h-5 w-5 animate-spin rdx-accent-text" /> Loading admin console...
            </div>
          ) : (
            <>
              {/* 1. OVERVIEW */}
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    {[
                      {label: 'Total Revenue', val: formatUsd(data.metrics.revenueCents), cls: 'rdx-heading'},
                      {label: 'Estimated Profit', val: formatUsd(data.metrics.profitCents), cls: 'text-emerald-600 dark:text-emerald-400'},
                      {label: 'Approved Deposits', val: formatUsd(data.metrics.approvedDepositsCents), cls: 'rdx-accent-text'},
                      {label: 'Active Orders', val: String(data.metrics.activeOrders), cls: 'rdx-heading'},
                      {label: 'Registered Users', val: String(data.users.length), cls: 'rdx-heading'},
                      {label: 'Pending Deposits', val: String(pendingDepositsCount), cls: pendingDepositsCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'rdx-heading'},
                      {label: 'Open Tickets', val: String(openTicketsCount), cls: openTicketsCount > 0 ? 'rdx-accent-text' : 'rdx-heading'},
                      {label: 'SMS Providers', val: String(data.smsProviders.length), cls: data.smsProviders.length > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'},
                    ].map((card) => (
                      <div key={card.label} className="rdx-surface rounded-2xl border p-5">
                        <p className="text-xs font-medium rdx-muted">{card.label}</p>
                        <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${card.cls}`}>{card.val}</p>
                      </div>
                    ))}
                  </div>

                  {/* Launch Readiness Checklist */}
                  <div className="rdx-surface rounded-2xl border p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="rdx-heading font-display text-base font-bold">Launch Checklist</h2>
                        <p className="mt-0.5 text-xs rdx-muted">
                          Complete these 4 steps to launch live OTP sales immediately.
                        </p>
                      </div>
                      <span className="rdx-accent-soft rounded-lg border px-2.5 py-1 font-mono text-xs font-bold tabular-nums">
                        {launchSteps.filter((s) => s.done).length} / {launchSteps.length} Ready
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {launchSteps.map((step, i) => (
                        <div
                          key={step.id}
                          className={`flex flex-col justify-between rounded-xl border p-4 ${
                            step.done
                              ? 'border-emerald-400/40 bg-emerald-500/5'
                              : 'rdx-surface-muted'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-bold rdx-muted">0{i + 1}</span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  step.done ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {step.done ? 'Done' : 'Pending'}
                              </span>
                            </div>
                            <p className="rdx-heading mt-2 font-display text-sm font-bold">{step.title}</p>
                            <p className="mt-1 text-xs leading-relaxed rdx-muted">{step.desc}</p>
                          </div>
                          <button
                            type="button"
                            onClick={step.onClick}
                            className={`mt-4 w-full rounded-lg py-2 text-xs font-semibold ${
                              step.done ? 'rdx-btn-secondary' : 'rdx-accent-btn'
                            }`}
                          >
                            {step.actionLabel}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rdx-surface rounded-2xl border p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="rdx-heading font-display text-base font-bold">Recent Orders</h2>
                      <button type="button" onClick={() => setTab('orders')} className="rdx-accent-text text-xs font-semibold hover:underline">
                        View All
                      </button>
                    </div>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs sm:text-sm">
                        <thead>
                          <tr className="border-b rdx-border text-xs font-semibold rdx-muted">
                            <th className="py-2 pr-4">Order</th>
                            <th className="py-2 pr-4">User</th>
                            <th className="py-2 pr-4">Service</th>
                            <th className="py-2 pr-4">OTP</th>
                            <th className="py-2 pr-4">Status</th>
                            <th className="py-2 text-right">Price</th>
                          </tr>
                        </thead>
                        <tbody className="rdx-divider divide-y">
                          {data.orders.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-xs rdx-muted">
                                No customer orders placed yet.
                              </td>
                            </tr>
                          ) : (
                            data.orders.slice(0, 8).map((o) => (
                              <tr key={o.id}>
                                <td className="rdx-heading py-2.5 pr-4 font-mono text-xs font-semibold">{o.id}</td>
                                <td className="rdx-muted py-2.5 pr-4">@{o.username}</td>
                                <td className="rdx-heading py-2.5 pr-4">{o.country_flag} {o.service_name}</td>
                                <td className="py-2.5 pr-4 font-mono text-emerald-600 dark:text-emerald-400">{o.otp_code || '—'}</td>
                                <td className="rdx-heading py-2.5 pr-4 font-semibold">{o.status}</td>
                                <td className="rdx-heading py-2.5 text-right font-mono font-semibold tabular-nums">{formatUsd(o.price_cents)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. API CONNECT */}
              {tab === 'api' && (
                <AdminApiConnectTab
                  adminToken={adminToken}
                  smsProviders={data.smsProviders}
                  paymentGateway={data.paymentGateway}
                  onRefresh={refreshAll}
                />
              )}

              {/* 3. SERVICES & STOCK */}
              {tab === 'catalog' && (
                <div className="space-y-6">
                  {/* Global Profit Margin */}
                  <div className="rdx-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5">
                    <div>
                      <h2 className="rdx-heading font-display text-base font-bold">Global Profit Margin</h2>
                      <p className="rdx-muted text-xs">Recalculate selling price from provider cost across all routes.</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={marginPct}
                        onChange={(e) => setMarginPct(e.target.value)}
                        className="rdx-input w-24 rounded-xl px-3 py-2 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const r = await apiRequest<{updatedCount: number}>('/api/admin/inventory/apply-margin', {
                              method: 'POST',
                              token: adminToken,
                              body: {marginPercent: Number(marginPct)},
                            });
                            pushToast('success', `Applied ${marginPct}% margin across ${r.updatedCount} routes.`);
                            await refreshAll();
                          } catch (err) {
                            pushToast('error', err instanceof Error ? err.message : 'Margin update failed.');
                          }
                        }}
                        className="rdx-accent-btn rounded-xl px-4 py-2 text-xs font-semibold"
                      >
                        Apply Margin %
                      </button>
                    </div>
                  </div>

                  {/* Add Country & Service */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="rdx-surface rounded-2xl border p-5">
                      <h3 className="rdx-heading font-display text-sm font-bold">Countries ({data.countries.length})</h3>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          try {
                            await apiRequest('/api/admin/countries', {method: 'POST', token: adminToken, body: newCountry});
                            setNewCountry({code: '', name: '', flag: '', dialCode: '', providerCountryId: ''});
                            await refreshAll();
                            pushToast('success', 'Country added.');
                          } catch (err) {
                            pushToast('error', err instanceof Error ? err.message : 'Error');
                          }
                        }}
                        className="mt-3 grid grid-cols-5 gap-2"
                      >
                        <input required placeholder="US" value={newCountry.code} onChange={(e) => setNewCountry({...newCountry, code: e.target.value.toUpperCase()})} className="rdx-input rounded-lg px-2 py-1.5 text-xs" />
                        <input required placeholder="Name" value={newCountry.name} onChange={(e) => setNewCountry({...newCountry, name: e.target.value})} className="rdx-input rounded-lg px-2 py-1.5 text-xs" />
                        <input required placeholder="🇺🇸" value={newCountry.flag} onChange={(e) => setNewCountry({...newCountry, flag: e.target.value})} className="rdx-input rounded-lg px-2 py-1.5 text-xs" />
                        <input required placeholder="+1" value={newCountry.dialCode} onChange={(e) => setNewCountry({...newCountry, dialCode: e.target.value})} className="rdx-input rounded-lg px-2 py-1.5 text-xs" />
                        <button type="submit" className="rdx-accent-btn rounded-lg text-xs font-semibold">Add</button>
                      </form>
                      <div className="rdx-divider mt-3 max-h-56 divide-y overflow-y-auto text-xs">
                        {data.countries.map((c) => (
                          <div key={c.id} className="flex items-center justify-between py-2">
                            <span className="rdx-heading">{c.flag} <strong>{c.name}</strong> <span className="rdx-muted">({c.code} / ID: {c.provider_country_id || '—'})</span></span>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/admin/countries/${c.id}`, {method: 'DELETE', token: adminToken});
                                await refreshAll();
                              }}
                              className="text-red-500 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rdx-surface rounded-2xl border p-5">
                      <h3 className="rdx-heading font-display text-sm font-bold">Services ({data.services.length})</h3>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          try {
                            await apiRequest('/api/admin/services', {method: 'POST', token: adminToken, body: newService});
                            setNewService({slug: '', name: '', providerServiceCode: ''});
                            await refreshAll();
                            pushToast('success', 'Service added.');
                          } catch (err) {
                            pushToast('error', err instanceof Error ? err.message : 'Error');
                          }
                        }}
                        className="mt-3 grid grid-cols-4 gap-2"
                      >
                        <input required placeholder="slug" value={newService.slug} onChange={(e) => setNewService({...newService, slug: e.target.value.toLowerCase()})} className="rdx-input rounded-lg px-2 py-1.5 text-xs" />
                        <input required placeholder="Name" value={newService.name} onChange={(e) => setNewService({...newService, name: e.target.value})} className="rdx-input rounded-lg px-2 py-1.5 text-xs" />
                        <input placeholder="API code" value={newService.providerServiceCode} onChange={(e) => setNewService({...newService, providerServiceCode: e.target.value})} className="rdx-input rounded-lg px-2 py-1.5 text-xs" />
                        <button type="submit" className="rdx-accent-btn rounded-lg text-xs font-semibold">Add</button>
                      </form>
                      <div className="rdx-divider mt-3 max-h-56 divide-y overflow-y-auto text-xs">
                        {data.services.map((s) => (
                          <div key={s.id} className="flex items-center justify-between py-2">
                            <span className="rdx-heading"><strong>{s.name}</strong> <span className="rdx-muted">({s.slug} / Code: {s.provider_service_code || '—'})</span></span>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/admin/services/${s.id}`, {method: 'DELETE', token: adminToken});
                                await refreshAll();
                              }}
                              className="text-red-500 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Inventory Routes */}
                  <div className="rdx-surface rounded-2xl border p-5">
                    <h3 className="rdx-heading font-display text-sm font-bold">Add / Update Inventory Route</h3>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        try {
                          await apiRequest('/api/admin/inventory', {
                            method: 'POST',
                            token: adminToken,
                            body: {
                              countryId: Number(newRoute.countryId),
                              serviceId: Number(newRoute.serviceId),
                              costCents: Math.round(Number(newRoute.costUsd) * 100),
                              priceCents: Math.round(Number(newRoute.priceUsd) * 100),
                              stock: Math.round(Number(newRoute.stock)),
                            },
                          });
                          await refreshAll();
                          pushToast('success', 'Route saved.');
                        } catch (err) {
                          pushToast('error', err instanceof Error ? err.message : 'Error');
                        }
                      }}
                      className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-6"
                    >
                      <select required value={newRoute.countryId} onChange={(e) => setNewRoute({...newRoute, countryId: e.target.value})} className="rdx-input rounded-lg px-2 py-2 text-xs">
                        <option value="">Country</option>
                        {data.countries.map((c) => <option key={c.id} value={c.id}>{c.flag} {c.name}</option>)}
                      </select>
                      <select required value={newRoute.serviceId} onChange={(e) => setNewRoute({...newRoute, serviceId: e.target.value})} className="rdx-input rounded-lg px-2 py-2 text-xs">
                        <option value="">Service</option>
                        {data.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                      <input type="number" step="0.01" min={0} placeholder="Cost $" value={newRoute.costUsd} onChange={(e) => setNewRoute({...newRoute, costUsd: e.target.value})} className="rdx-input rounded-lg px-2 py-2 text-xs" />
                      <input type="number" step="0.01" min={0} placeholder="Price $" value={newRoute.priceUsd} onChange={(e) => setNewRoute({...newRoute, priceUsd: e.target.value})} className="rdx-input rounded-lg px-2 py-2 text-xs" />
                      <input type="number" min={0} placeholder="Stock" value={newRoute.stock} onChange={(e) => setNewRoute({...newRoute, stock: e.target.value})} className="rdx-input rounded-lg px-2 py-2 text-xs" />
                      <button type="submit" className="rdx-accent-btn inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold"><Plus className="h-3.5 w-3.5" /> Save</button>
                    </form>

                    <div className="mt-4 max-h-96 overflow-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="rdx-surface-muted border-b rdx-border font-semibold rdx-muted">
                            <th className="px-3 py-2.5">Route</th>
                            <th className="px-3 py-2.5 text-right">Cost</th>
                            <th className="px-3 py-2.5 text-right">Price</th>
                            <th className="px-3 py-2.5 text-right">Stock</th>
                            <th className="px-3 py-2.5 text-right">Toggle</th>
                          </tr>
                        </thead>
                        <tbody className="rdx-divider divide-y">
                          {data.inventory.map((i) => (
                            <tr key={i.id}>
                              <td className="rdx-heading px-3 py-2 font-medium">{i.country_flag} {i.service_name} · {i.country_name}</td>
                              <td className="rdx-muted px-3 py-2 text-right font-mono">{formatUsd(i.cost_cents || 0)}</td>
                              <td className="rdx-accent-text px-3 py-2 text-right font-mono font-bold">{formatUsd(i.price_cents)}</td>
                              <td className="rdx-heading px-3 py-2 text-right font-mono">{i.stock}</td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiRequest(`/api/admin/inventory/${i.id}`, {
                                      method: 'PATCH',
                                      token: adminToken,
                                      body: {enabled: i.enabled !== 1},
                                    });
                                    await refreshAll();
                                  }}
                                  className={`rounded px-2 py-0.5 font-semibold ${i.enabled === 1 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/15 rdx-muted'}`}
                                >
                                  {i.enabled === 1 ? 'Active' : 'Hidden'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 4. ORDERS */}
              {tab === 'orders' && (
                <div className="space-y-4">
                  <div className="rdx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                    <h2 className="rdx-heading font-display text-base font-bold">All Orders ({data.orders.length})</h2>
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search order ID, user, service, phone..."
                      className="rdx-input w-full max-w-xs rounded-xl px-3 py-2 text-xs sm:text-sm"
                    />
                  </div>
                  <div className="rdx-surface overflow-hidden rounded-2xl border">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs sm:text-sm">
                        <thead>
                          <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                            <th className="px-4 py-3">Order</th>
                            <th className="px-4 py-3">User</th>
                            <th className="px-4 py-3">Route</th>
                            <th className="px-4 py-3">Phone / OTP</th>
                            <th className="px-4 py-3 text-right">Price</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="rdx-divider divide-y">
                          {data.orders
                            .filter((o) => {
                              const q = orderSearch.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                o.id.toLowerCase().includes(q) ||
                                o.username.toLowerCase().includes(q) ||
                                o.service_name.toLowerCase().includes(q) ||
                                (o.phone_number || '').includes(q)
                              );
                            })
                            .map((o) => (
                              <tr key={o.id}>
                                <td className="rdx-heading px-4 py-3 font-mono text-xs font-semibold">
                                  <div>{o.id}</div>
                                  <div className="rdx-muted text-[10px]">{o.order_source || 'web'} · {formatDateTime(o.created_at)}</div>
                                </td>
                                <td className="rdx-muted px-4 py-3">@{o.username}</td>
                                <td className="rdx-heading px-4 py-3">{o.country_flag} {o.service_name}</td>
                                <td className="px-4 py-3 font-mono text-xs">
                                  <div className="rdx-heading">{o.phone_number || '—'}</div>
                                  <div className="font-bold text-emerald-600 dark:text-emerald-400">{o.otp_code || 'Waiting'}</div>
                                </td>
                                <td className="rdx-heading px-4 py-3 text-right font-mono font-semibold">{formatUsd(o.price_cents)}</td>
                                <td className="rdx-heading px-4 py-3 font-semibold">{o.status}</td>
                                <td className="px-4 py-3 text-right">
                                  {o.status !== 'Refunded' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await apiRequest(`/api/admin/orders/${encodeURIComponent(o.id)}/refund`, {
                                            method: 'POST',
                                            token: adminToken,
                                          });
                                          pushToast('success', `Refunded ${o.id}.`);
                                          await refreshAll();
                                        } catch (err) {
                                          pushToast('error', err instanceof Error ? err.message : 'Refund failed.');
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-500/20 dark:text-red-400"
                                    >
                                      <RotateCcw className="h-3 w-3" /> Refund
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 5. PAYMENTS & DEPOSITS */}
              {tab === 'payments' && (
                <div className="space-y-6">
                  {/* Pending & All Deposits */}
                  <div className="rdx-surface rounded-2xl border p-5">
                    <h2 className="rdx-heading font-display text-base font-bold">Deposit Requests ({data.deposits.length})</h2>
                    <div className="mt-4 space-y-3">
                      {data.deposits.length === 0 ? (
                        <p className="rdx-muted py-8 text-center text-xs">No deposits submitted yet.</p>
                      ) : (
                        data.deposits.map((dep) => (
                          <div key={dep.id} className="rdx-surface-muted flex flex-col justify-between gap-3 rounded-xl border rdx-border p-4 sm:flex-row sm:items-center">
                            <div>
                              <p className="rdx-heading font-mono text-xs font-bold">
                                {dep.id} · @{dep.username} · {dep.method_name}
                              </p>
                              <p className="rdx-muted mt-0.5 font-mono text-xs">
                                Amount: <strong className="rdx-accent-text">{formatUsd(dep.amount_cents)}</strong> · Ref: {dep.reference_code}
                              </p>
                              <p className="rdx-muted mt-0.5 font-mono text-[11px]">{formatDateTime(dep.created_at)} · Status: {dep.status}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {dep.proof_filename && (
                                <button
                                  type="button"
                                  onClick={() => viewProof(dep.proof_filename!)}
                                  className="rdx-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold"
                                >
                                  <Eye className="h-3.5 w-3.5" /> Receipt
                                </button>
                              )}
                              {dep.status === 'Pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await apiRequest(`/api/admin/deposits/${encodeURIComponent(dep.id)}/review`, {
                                        method: 'POST',
                                        token: adminToken,
                                        body: {decision: 'Approved'},
                                      });
                                      pushToast('success', `Deposit ${dep.id} approved.`);
                                      await refreshAll();
                                    }}
                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await apiRequest(`/api/admin/deposits/${encodeURIComponent(dep.id)}/review`, {
                                        method: 'POST',
                                        token: adminToken,
                                        body: {decision: 'Rejected', adminNote: 'Verification failed'},
                                      });
                                      pushToast('info', `Deposit ${dep.id} rejected.`);
                                      await refreshAll();
                                    }}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Manual Payment Methods CRUD */}
                  <div className="rdx-surface rounded-2xl border p-5">
                    <h3 className="rdx-heading font-display text-base font-bold">Manage Payment Methods</h3>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        try {
                          await apiRequest('/api/admin/payment-methods', {
                            method: 'POST',
                            token: adminToken,
                            body: {
                              name: newMethod.name,
                              accountTitle: newMethod.accountTitle,
                              accountNumber: newMethod.accountNumber,
                              instructions: newMethod.instructions,
                              feePercent: Number(newMethod.feePercent) || 0,
                              minAmountCents: Math.round((Number(newMethod.minUsd) || 2) * 100),
                              maxAmountCents: Math.round((Number(newMethod.maxUsd) || 5000) * 100),
                            },
                          });
                          setNewMethod({name: '', accountTitle: '', accountNumber: '', instructions: '', feePercent: '0', minUsd: '2', maxUsd: '5000'});
                          pushToast('success', 'Payment method added.');
                          await refreshAll();
                        } catch (err) {
                          pushToast('error', err instanceof Error ? err.message : 'Error');
                        }
                      }}
                      className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-6"
                    >
                      <input required placeholder="Method Name (e.g. EasyPaisa)" value={newMethod.name} onChange={(e) => setNewMethod({...newMethod, name: e.target.value})} className="rdx-input rounded-xl px-3 py-2 text-xs sm:col-span-2" />
                      <input required placeholder="Account Title" value={newMethod.accountTitle} onChange={(e) => setNewMethod({...newMethod, accountTitle: e.target.value})} className="rdx-input rounded-xl px-3 py-2 text-xs sm:col-span-2" />
                      <input required placeholder="Account / Wallet #" value={newMethod.accountNumber} onChange={(e) => setNewMethod({...newMethod, accountNumber: e.target.value})} className="rdx-input rounded-xl px-3 py-2 font-mono text-xs sm:col-span-2" />
                      <input placeholder="Instructions" value={newMethod.instructions} onChange={(e) => setNewMethod({...newMethod, instructions: e.target.value})} className="rdx-input rounded-xl px-3 py-2 text-xs sm:col-span-3" />
                      <input type="number" step="0.1" min={0} max={25} placeholder="Fee %" value={newMethod.feePercent} onChange={(e) => setNewMethod({...newMethod, feePercent: e.target.value})} className="rdx-input rounded-xl px-3 py-2 font-mono text-xs" />
                      <input type="number" min={1} placeholder="Min $" value={newMethod.minUsd} onChange={(e) => setNewMethod({...newMethod, minUsd: e.target.value})} className="rdx-input rounded-xl px-3 py-2 font-mono text-xs" />
                      <button type="submit" className="rdx-accent-btn inline-flex items-center justify-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold">
                        <Plus className="h-3.5 w-3.5" /> Add
                      </button>
                    </form>

                    <div className="mt-4 space-y-2.5">
                      {data.paymentMethods.map((m) => {
                        const isEditing = editingMethodId === m.id;
                        return (
                          <div key={m.id} className="rdx-surface-muted rounded-xl border rdx-border p-3.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <p className="rdx-heading font-bold">{m.name} {m.fee_percent ? `· Fee ${m.fee_percent}%` : ''}</p>
                                <p className="rdx-muted font-mono">{m.account_title} — {m.account_number} (Min {formatUsd(m.min_amount_cents)})</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingMethodId(null);
                                    } else {
                                      setEditingMethodId(m.id);
                                      setEditMethod({
                                        accountTitle: m.account_title,
                                        accountNumber: m.account_number,
                                        instructions: m.instructions || '',
                                        feePercent: String(m.fee_percent || 0),
                                        minUsd: String((m.min_amount_cents || 100) / 100),
                                      });
                                    }
                                  }}
                                  className="rdx-btn-secondary rounded-lg px-2.5 py-1 font-semibold"
                                >
                                  {isEditing ? 'Close' : 'Edit'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiRequest(`/api/admin/payment-methods/${m.id}`, {
                                      method: 'PATCH',
                                      token: adminToken,
                                      body: {enabled: m.enabled !== 1},
                                    });
                                    await refreshAll();
                                  }}
                                  className={`rounded-lg px-2.5 py-1 font-semibold ${m.enabled === 1 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/15 rdx-muted'}`}
                                >
                                  {m.enabled === 1 ? 'Enabled' : 'Disabled'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiRequest(`/api/admin/payment-methods/${m.id}`, {method: 'DELETE', token: adminToken});
                                    await refreshAll();
                                  }}
                                  className="rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-600 dark:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {isEditing && (
                              <div className="mt-3 grid grid-cols-1 gap-2.5 border-t rdx-border pt-3 sm:grid-cols-6">
                                <input
                                  type="text"
                                  placeholder="Account Title"
                                  value={editMethod.accountTitle}
                                  onChange={(e) => setEditMethod({...editMethod, accountTitle: e.target.value})}
                                  className="rdx-input rounded-lg px-2.5 py-1.5 sm:col-span-2"
                                />
                                <input
                                  type="text"
                                  placeholder="Number / IBAN / Wallet"
                                  value={editMethod.accountNumber}
                                  onChange={(e) => setEditMethod({...editMethod, accountNumber: e.target.value})}
                                  className="rdx-input rounded-lg px-2.5 py-1.5 font-mono sm:col-span-2"
                                />
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0}
                                  max={25}
                                  placeholder="Fee %"
                                  value={editMethod.feePercent}
                                  onChange={(e) => setEditMethod({...editMethod, feePercent: e.target.value})}
                                  className="rdx-input rounded-lg px-2.5 py-1.5 font-mono"
                                />
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0.5}
                                  placeholder="Min $"
                                  value={editMethod.minUsd}
                                  onChange={(e) => setEditMethod({...editMethod, minUsd: e.target.value})}
                                  className="rdx-input rounded-lg px-2.5 py-1.5 font-mono"
                                />
                                <input
                                  type="text"
                                  placeholder="Transfer instructions"
                                  value={editMethod.instructions}
                                  onChange={(e) => setEditMethod({...editMethod, instructions: e.target.value})}
                                  className="rdx-input rounded-lg px-2.5 py-1.5 sm:col-span-4"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiRequest(`/api/admin/payment-methods/${m.id}`, {
                                        method: 'PATCH',
                                        token: adminToken,
                                        body: {
                                          accountTitle: editMethod.accountTitle,
                                          accountNumber: editMethod.accountNumber,
                                          instructions: editMethod.instructions,
                                          feePercent: Number(editMethod.feePercent) || 0,
                                          minAmountCents: Math.max(50, Math.round((Number(editMethod.minUsd) || 1) * 100)),
                                        },
                                      });
                                      setEditingMethodId(null);
                                      pushToast('success', `${m.name} updated.`);
                                      await refreshAll();
                                    } catch (err) {
                                      pushToast('error', err instanceof Error ? err.message : 'Update failed.');
                                    }
                                  }}
                                  className="rdx-accent-btn rounded-lg px-3 py-1.5 font-semibold sm:col-span-2"
                                >
                                  Save {m.name}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* 6. USERS */}
              {tab === 'users' && (
                <div className="space-y-4">
                  <div className="rdx-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                    <h2 className="rdx-heading font-display text-base font-bold">Users ({data.users.length})</h2>
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search username or email..."
                      className="rdx-input w-full max-w-xs rounded-xl px-3 py-2 text-xs sm:text-sm"
                    />
                  </div>
                  <div className="rdx-surface overflow-hidden rounded-2xl border">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs sm:text-sm">
                        <thead>
                          <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                            <th className="px-4 py-3">User</th>
                            <th className="px-4 py-3">Auth</th>
                            <th className="px-4 py-3 text-right">Balance</th>
                            <th className="px-4 py-3">Adjust USD</th>
                            <th className="px-4 py-3 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="rdx-divider divide-y">
                          {data.users
                            .filter((u) => {
                              const q = userSearch.trim().toLowerCase();
                              return !q || u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                            })
                            .map((u) => (
                              <tr key={u.id}>
                                <td className="px-4 py-3">
                                  <p className="rdx-heading font-semibold">{u.full_name} (@{u.username})</p>
                                  <p className="rdx-muted text-xs">{u.email}</p>
                                </td>
                                <td className="rdx-accent-text px-4 py-3 text-xs uppercase font-semibold">{u.auth_provider}</td>
                                <td className="rdx-heading px-4 py-3 text-right font-mono font-bold tabular-nums">{formatUsd(u.wallet_balance_cents)}</td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      step="0.5"
                                      placeholder="+/- $"
                                      value={adjustDelta[u.id] || ''}
                                      onChange={(e) => setAdjustDelta({...adjustDelta, [u.id]: e.target.value})}
                                      className="rdx-input w-20 rounded-lg px-2 py-1 font-mono text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const amt = Number(adjustDelta[u.id]);
                                        if (!amt) return;
                                        await apiRequest(`/api/admin/users/${u.id}/adjust-wallet`, {
                                          method: 'POST',
                                          token: adminToken,
                                          body: {amountDollars: amt, note: 'Admin adjustment'},
                                        });
                                        setAdjustDelta({...adjustDelta, [u.id]: ''});
                                        pushToast('success', `Adjusted @${u.username} wallet by $${amt}.`);
                                        await refreshAll();
                                      }}
                                      className="rdx-btn-secondary rounded-lg px-2.5 py-1 text-xs font-semibold"
                                    >
                                      Apply
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await apiRequest(`/api/admin/users/${u.id}/suspend`, {
                                        method: 'PATCH',
                                        token: adminToken,
                                        body: {suspended: u.is_suspended !== 1},
                                      });
                                      pushToast('info', u.is_suspended === 1 ? `Unsuspended @${u.username}` : `Suspended @${u.username}`);
                                      await refreshAll();
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                                      u.is_suspended === 1
                                        ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    <Ban className="h-3 w-3" /> {u.is_suspended === 1 ? 'Suspended' : 'Active'}
                                  </button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 7. PROMOS & REFERRALS */}
              {tab === 'promos' && (
                <div className="space-y-6">
                  <div className="rdx-surface rounded-2xl border p-5">
                    <h2 className="rdx-heading font-display text-base font-bold">Create Promo Code</h2>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        try {
                          await apiRequest('/api/admin/promos', {
                            method: 'POST',
                            token: adminToken,
                            body: {
                              code: newPromo.code.trim().toUpperCase(),
                              bonusType: newPromo.bonusType,
                              bonusValue: Number(newPromo.bonusValue),
                              maxUses: Number(newPromo.maxUses),
                              minDepositUsd: Number(newPromo.minDepositUsd),
                            },
                          });
                          setNewPromo({code: '', bonusType: 'fixed', bonusValue: '1', maxUses: '100', minDepositUsd: '0'});
                          pushToast('success', 'Promo code created.');
                          await refreshAll();
                        } catch (err) {
                          pushToast('error', err instanceof Error ? err.message : 'Error');
                        }
                      }}
                      className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-6"
                    >
                      <input required placeholder="BONUS5" value={newPromo.code} onChange={(e) => setNewPromo({...newPromo, code: e.target.value.toUpperCase()})} className="rdx-input rounded-xl px-3 py-2 font-mono text-xs uppercase" />
                      <select value={newPromo.bonusType} onChange={(e) => setNewPromo({...newPromo, bonusType: e.target.value as 'fixed' | 'percent'})} className="rdx-input rounded-xl px-3 py-2 text-xs">
                        <option value="fixed">Fixed USD ($)</option>
                        <option value="percent">Percent (%)</option>
                      </select>
                      <input type="number" step="0.1" min={0.1} placeholder="Value" value={newPromo.bonusValue} onChange={(e) => setNewPromo({...newPromo, bonusValue: e.target.value})} className="rdx-input rounded-xl px-3 py-2 font-mono text-xs" />
                      <input type="number" min={1} placeholder="Max uses" value={newPromo.maxUses} onChange={(e) => setNewPromo({...newPromo, maxUses: e.target.value})} className="rdx-input rounded-xl px-3 py-2 font-mono text-xs" />
                      <input type="number" step="0.5" min={0} placeholder="Min dep $" value={newPromo.minDepositUsd} onChange={(e) => setNewPromo({...newPromo, minDepositUsd: e.target.value})} className="rdx-input rounded-xl px-3 py-2 font-mono text-xs" />
                      <button type="submit" className="rdx-accent-btn rounded-xl px-4 py-2 text-xs font-semibold">Create</button>
                    </form>

                    <div className="rdx-divider mt-4 divide-y text-xs sm:text-sm">
                      {data.promos.length === 0 ? (
                        <p className="rdx-muted py-8 text-center text-xs">No promo codes created yet.</p>
                      ) : (
                        data.promos.map((p) => (
                          <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div>
                              <span className="rdx-heading font-mono font-bold">{p.code}</span>
                              <span className="rdx-accent-text ml-2 text-xs">
                                {p.bonus_type === 'fixed' ? `$${p.bonus_value}` : `${p.bonus_value}%`} bonus
                              </span>
                              <span className="rdx-muted ml-2 text-xs">Uses: {p.used_count}/{p.max_uses}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/admin/promos/${p.id}`, {
                                    method: 'PATCH',
                                    token: adminToken,
                                    body: {enabled: p.enabled !== 1},
                                  });
                                  await refreshAll();
                                }}
                                className={`rounded px-2.5 py-1 text-xs font-semibold ${p.enabled === 1 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/15 rdx-muted'}`}
                              >
                                {p.enabled === 1 ? 'Active' : 'Disabled'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/admin/promos/${p.id}`, {method: 'DELETE', token: adminToken});
                                  await refreshAll();
                                }}
                                className="rounded border border-red-500/30 bg-red-500/10 p-1.5 text-red-600 dark:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 8. TICKETS & MESSAGES */}
              {tab === 'tickets' && (
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                  <div className="rdx-surface rounded-2xl border p-5">
                    <h2 className="rdx-heading font-display text-base font-bold">Support Tickets ({data.tickets.length})</h2>
                    <div className="mt-4 space-y-4">
                      {data.tickets.map((t) => (
                        <div key={t.id} className="rdx-surface-muted rounded-xl border rdx-border p-4 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="rdx-heading font-bold">{t.id} · {t.subject}</span>
                            <span className="rdx-accent-text font-semibold">{t.status}</span>
                          </div>
                          <p className="rdx-muted mt-0.5">@{t.username} · {t.category} · {t.priority}</p>
                          <div className="mt-2 space-y-1.5">
                            {t.messages.slice(-3).map((m) => (
                              <div key={m.id} className="rdx-surface rdx-heading rounded-lg border p-2">
                                <strong>{m.sender_name}:</strong> {m.message}
                              </div>
                            ))}
                          </div>
                          {t.status !== 'Closed' && (
                            <div className="mt-2.5 flex gap-2">
                              <input
                                type="text"
                                placeholder="Write reply..."
                                value={ticketReplies[t.id] || ''}
                                onChange={(e) => setTicketReplies({...ticketReplies, [t.id]: e.target.value})}
                                className="rdx-input flex-1 rounded-lg px-2.5 py-1.5"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!ticketReplies[t.id]?.trim()) return;
                                  await apiRequest(`/api/admin/tickets/${encodeURIComponent(t.id)}/reply`, {
                                    method: 'POST',
                                    token: adminToken,
                                    body: {message: ticketReplies[t.id], status: 'Answered'},
                                  });
                                  setTicketReplies({...ticketReplies, [t.id]: ''});
                                  pushToast('success', 'Reply sent.');
                                  await refreshAll();
                                }}
                                className="rdx-accent-btn rounded-lg px-3 py-1.5 font-semibold"
                              >
                                Reply
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rdx-surface rounded-2xl border p-5">
                    <h2 className="rdx-heading font-display text-base font-bold">Contact Messages ({data.contactMessages.length})</h2>
                    <div className="mt-4 space-y-3">
                      {data.contactMessages.map((m) => (
                        <div key={m.id} className="rdx-surface-muted rounded-xl border rdx-border p-4 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="rdx-heading font-bold">{m.subject}</p>
                              <p className="rdx-muted">{m.name} · {m.email}</p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/admin/contact-messages/${m.id}`, {method: 'DELETE', token: adminToken});
                                await refreshAll();
                              }}
                              className="text-red-500 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="rdx-heading mt-2">{m.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 9. ANNOUNCEMENTS */}
              {tab === 'announcements' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rdx-surface rounded-2xl border p-6">
                    <h2 className="rdx-heading font-display text-base font-bold">Broadcast Notification</h2>
                    <p className="rdx-muted mt-1 text-xs">Send an in-app notification to all registered customers.</p>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const r = await apiRequest<{recipients: number}>('/api/admin/notifications/broadcast', {
                          method: 'POST',
                          token: adminToken,
                          body: {title: broadcastTitle, message: broadcastMessage},
                        });
                        setBroadcastTitle('');
                        setBroadcastMessage('');
                        pushToast('success', `Sent to ${r.recipients} users.`);
                      }}
                      className="mt-4 space-y-3"
                    >
                      <input required placeholder="Announcement title" value={broadcastTitle} onChange={(e) => setBroadcastTitle(e.target.value)} className="rdx-input w-full rounded-xl px-3.5 py-2.5 text-sm" />
                      <textarea required rows={4} placeholder="Write announcement message..." value={broadcastMessage} onChange={(e) => setBroadcastMessage(e.target.value)} className="rdx-input w-full rounded-xl px-3.5 py-2.5 text-sm" />
                      <button type="submit" className="rdx-accent-btn rounded-xl px-5 py-2.5 text-sm font-semibold">Send Broadcast</button>
                    </form>
                  </div>

                  <div className="rdx-surface rounded-2xl border p-6">
                    <h2 className="rdx-heading font-display text-base font-bold">Top Announcement Bar</h2>
                    <div className="mt-4 space-y-3">
                      <label className="rdx-heading flex items-center gap-2 text-xs font-semibold">
                        <input
                          type="checkbox"
                          checked={settingsForm.announcement_enabled === 'true'}
                          onChange={(e) => setSettingsForm({...settingsForm, announcement_enabled: e.target.checked ? 'true' : 'false'})}
                          className="h-4 w-4 rounded accent-[var(--rdx-accent)]"
                        />
                        <span>Show Top Bar on Public Website</span>
                      </label>
                      <textarea
                        rows={3}
                        value={settingsForm.announcement_text || ''}
                        onChange={(e) => setSettingsForm({...settingsForm, announcement_text: e.target.value})}
                        className="rdx-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest('/api/admin/settings', {
                            method: 'PUT',
                            token: adminToken,
                            body: {
                              announcement_enabled: settingsForm.announcement_enabled,
                              announcement_text: settingsForm.announcement_text,
                            },
                          });
                          pushToast('success', 'Announcement bar updated.');
                          await refreshAll();
                        }}
                        className="rdx-btn-secondary rounded-xl px-5 py-2.5 text-sm font-semibold"
                      >
                        Save Bar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 10. SETTINGS (IN ADMIN SIDEBAR!) */}
              {tab === 'settings' && (
                <div className="space-y-6">
                  <div className="rdx-surface rounded-2xl border p-6">
                    <h2 className="rdx-heading font-display text-lg font-bold">Workspace Theme</h2>
                    <p className="mt-1 text-xs rdx-muted">Switch between 7 curated light and dark themes across the Admin Console, User Dashboard, and Public Site.</p>
                    <div className="mt-4">
                      <ThemePickerGrid />
                    </div>
                  </div>

                  <div className="rdx-surface rounded-2xl border p-6">
                    <h2 className="rdx-heading font-display text-lg font-bold">Platform Settings</h2>
                    <p className="mt-1 text-xs rdx-muted">Manage branding, support contacts, social channels, referrals, order expiry, and maintenance mode.</p>

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {[
                        {key: 'brand_name', label: 'Brand Name'},
                        {key: 'agency_name', label: 'Agency Name'},
                        {key: 'tagline', label: 'Tagline'},
                        {key: 'support_whatsapp', label: 'Support WhatsApp'},
                        {key: 'support_telegram', label: 'Support Telegram'},
                        {key: 'support_email', label: 'Support Email'},
                        {key: 'whatsapp_channel_url', label: 'WhatsApp Channel URL (https://...)'},
                        {key: 'youtube_channel_url', label: 'YouTube Channel URL (https://...)'},
                        {key: 'referral_commission_percent', label: 'Referral Commission (%)'},
                        {key: 'order_expiry_minutes', label: 'Order Expiry (Minutes)'},
                        {key: 'min_deposit_usd', label: 'Min Deposit (USD)'},
                      ].map((field) => (
                        <div key={field.key}>
                          <label className="block text-xs font-semibold rdx-heading">{field.label}</label>
                          <input
                            type="text"
                            value={settingsForm[field.key] || ''}
                            onChange={(e) => setSettingsForm({...settingsForm, [field.key]: e.target.value})}
                            className="rdx-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-2 text-xs font-semibold rdx-heading">
                        <input
                          type="checkbox"
                          checked={settingsForm.maintenance_mode === 'true'}
                          onChange={(e) => setSettingsForm({...settingsForm, maintenance_mode: e.target.checked ? 'true' : 'false'})}
                          className="h-4 w-4 rounded accent-[var(--rdx-accent)]"
                        />
                        <span>Maintenance Mode</span>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={async () => {
                        setSavingSettings(true);
                        try {
                          await apiRequest('/api/admin/settings', {
                            method: 'PUT',
                            token: adminToken,
                            body: settingsForm,
                          });
                          await syncPublicConfigToFirestore({
                            brandName: settingsForm.brand_name || 'RDX OTP PANEL',
                            agencyName: settingsForm.agency_name || 'GHUFRAN KING DIGITAL',
                            tagline: settingsForm.tagline || 'Your Digital Growth Partner.',
                            announcementText: settingsForm.announcement_text || '',
                            announcementEnabled: settingsForm.announcement_enabled === 'true',
                          }).catch(() => undefined);
                          pushToast('success', 'All settings saved.');
                          await refreshAll();
                        } catch (err) {
                          pushToast('error', err instanceof Error ? err.message : 'Save failed.');
                        } finally {
                          setSavingSettings(false);
                        }
                      }}
                      className="rdx-accent-btn mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                    >
                      {savingSettings ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      <span>Save Platform Settings</span>
                    </button>
                  </div>

                  {/* Change Admin Passcode */}
                  <div className="rdx-surface rounded-2xl border p-6">
                    <h3 className="rdx-heading font-display text-base font-bold">Change Admin Passcode</h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <input
                        type="password"
                        minLength={8}
                        value={newAdminPasscode}
                        onChange={(e) => setNewAdminPasscode(e.target.value)}
                        placeholder="New passcode (min 8 chars)"
                        className="rdx-input flex-1 min-w-[200px] rounded-xl px-3.5 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (newAdminPasscode.length < 8) {
                            pushToast('error', 'Passcode must be at least 8 characters.');
                            return;
                          }
                          await apiRequest('/api/admin/change-passcode', {
                            method: 'POST',
                            token: adminToken,
                            body: {newPasscode: newAdminPasscode},
                          });
                          setNewAdminPasscode('');
                          pushToast('success', 'Admin passcode updated.');
                        }}
                        className="rdx-btn-secondary rounded-xl px-5 py-2 text-sm font-semibold"
                      >
                        Update Passcode
                      </button>
                    </div>
                  </div>

                  {/* Recent Audit Logs */}
                  <div className="rdx-surface rounded-2xl border p-6">
                    <h3 className="rdx-heading font-display text-base font-bold">Recent Audit Logs</h3>
                    <div className="rdx-divider mt-3 max-h-72 divide-y overflow-y-auto text-xs">
                      {data.auditLogs.length === 0 ? (
                        <p className="py-6 text-center rdx-muted">No audit events recorded yet.</p>
                      ) : (
                        data.auditLogs.map((log) => (
                          <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                            <div>
                              <span className="rdx-accent-text font-mono font-bold">{log.action}</span>
                              <span className="rdx-heading ml-2">{log.details || log.target}</span>
                            </div>
                            <span className="rdx-muted font-mono">{formatDateTime(log.created_at)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {proofUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="rdx-surface max-w-lg rounded-2xl border p-4 shadow-2xl">
            <img src={proofUrl} alt="Deposit receipt" className="max-h-[75vh] rounded-xl object-contain" />
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(proofUrl);
                setProofUrl(null);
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
