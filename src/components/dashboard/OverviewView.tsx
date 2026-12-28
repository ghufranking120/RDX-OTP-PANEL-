import {
  ArrowRight,
  CheckCircle2,
  Code2,
  CreditCard,
  Gift,
  ListOrdered,
  Smartphone,
  Wallet,
} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {formatDateTime} from '../../lib/api';
import type {OrderRecord, TransactionRecord} from '../../types';

export interface OverviewData {
  stats: {
    totalOrders: number;
    activeOrders: number;
    completedOrders: number;
    pendingOrders: number;
    unreadNotifications: number;
  };
  recentOrders: OrderRecord[];
  recentTransactions: TransactionRecord[];
}

export function OverviewView({
  data,
  loading,
}: {
  data: OverviewData | null;
  loading: boolean;
}) {
  const {user, bootstrap, setDashboardTab, formatMoney} = useApp();
  const smsConnected = Boolean(bootstrap?.providersConfigured?.sms);
  const countriesCount = bootstrap?.countries?.length || 0;
  const servicesCount = bootstrap?.services?.length || 0;

  const kpis = [
    {
      label: 'Wallet Balance',
      value: formatMoney(user?.wallet_balance_cents || 0),
      hint: 'Available to spend',
      icon: Wallet,
      emphasis: true,
      action: () => setDashboardTab('deposit'),
    },
    {
      label: 'Total Orders',
      value: String(data?.stats.totalOrders ?? 0),
      hint: 'All-time activations',
      icon: ListOrdered,
      emphasis: false,
      action: () => setDashboardTab('orders'),
    },
    {
      label: 'Active Orders',
      value: String(data?.stats.activeOrders ?? 0),
      hint: 'Waiting for OTP',
      icon: Smartphone,
      emphasis: false,
      action: () => setDashboardTab('orders'),
    },
    {
      label: 'Completed',
      value: String(data?.stats.completedOrders ?? 0),
      hint: 'OTP received',
      icon: CheckCircle2,
      emphasis: false,
      action: () => setDashboardTab('orders'),
    },
    {
      label: 'Referral Bonus',
      value: formatMoney(user?.referral_earnings_cents || 0),
      hint: 'Earned from invites',
      icon: Gift,
      emphasis: false,
      action: () => setDashboardTab('referrals'),
    },
  ];

  const quickActions = [
    {
      title: 'Buy Virtual Number',
      desc: `${countriesCount} countries · ${servicesCount} apps`,
      icon: Smartphone,
      primary: true,
      onClick: () => setDashboardTab('buy'),
    },
    {
      title: 'Deposit Funds',
      desc: 'Manual proof or instant auto-pay',
      icon: CreditCard,
      primary: false,
      onClick: () => setDashboardTab('deposit'),
    },
    {
      title: 'API Connect',
      desc: 'REST keys & HTTPS OTP webhooks',
      icon: Code2,
      primary: false,
      onClick: () => setDashboardTab('api'),
    },
    {
      title: 'Referral Rewards',
      desc: 'Share your link & earn commission',
      icon: Gift,
      primary: false,
      onClick: () => setDashboardTab('referrals'),
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Welcome Console Header */}
      <div className="rdx-surface flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0">
          <p className="text-xs font-medium rdx-muted">
            {smsConnected
              ? 'Live SMS Provider Connected'
              : 'SMS Provider Pending Setup in Admin Panel'}
          </p>
          <h2 className="rdx-heading mt-1 font-display text-xl font-extrabold tracking-tight sm:text-2xl">
            Welcome back, {user?.full_name?.split(' ')[0] || user?.username}
          </h2>
          <p className="mt-1 text-xs rdx-muted sm:text-sm">
            Purchase virtual numbers, track incoming OTP codes in real time, and manage API automation from one console.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setDashboardTab('deposit')}
            className="rdx-btn-secondary inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold sm:text-sm whitespace-nowrap"
          >
            <CreditCard className="h-4 w-4" />
            <span>Add Funds</span>
          </button>
          <button
            type="button"
            onClick={() => setDashboardTab('buy')}
            className="rdx-accent-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold sm:text-sm whitespace-nowrap"
          >
            <span>Buy Number</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.action}
              className={`rdx-surface group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:border-[var(--rdx-accent)] sm:p-5 ${
                idx === 0 ? 'col-span-2 lg:col-span-1' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium rdx-muted">{kpi.label}</span>
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    kpi.emphasis ? 'rdx-accent-text' : 'rdx-muted group-hover:text-[var(--rdx-accent-text)]'
                  }`}
                />
              </div>
              <p
                className={`mt-3 font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                  kpi.emphasis ? 'rdx-accent-text' : 'rdx-heading'
                }`}
              >
                {loading ? '—' : kpi.value}
              </p>
              <p className="mt-1 text-[11px] rdx-muted">{kpi.hint}</p>
            </button>
          );
        })}
      </div>

      {/* Quick Launch Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {quickActions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.title}
              type="button"
              onClick={act.onClick}
              className="rdx-surface group flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-[var(--rdx-accent)]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    act.primary ? 'rdx-accent-btn' : 'rdx-accent-soft border'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="rdx-heading truncate font-display text-sm font-bold">{act.title}</p>
                  <p className="truncate text-xs rdx-muted">{act.desc}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 rdx-muted transition-transform group-hover:translate-x-0.5" />
            </button>
          );
        })}
      </div>

      {/* Recent Orders & Recent Transactions */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="rdx-surface overflow-hidden rounded-2xl border">
          <div className="flex items-center justify-between border-b rdx-border px-5 py-4">
            <h3 className="rdx-heading font-display text-base font-bold">Recent Orders</h3>
            <button
              type="button"
              onClick={() => setDashboardTab('orders')}
              className="rdx-accent-text text-xs font-semibold hover:underline"
            >
              View All →
            </button>
          </div>
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({length: 3}).map((_, i) => (
                <div key={i} className="rdx-surface-muted h-11 animate-pulse rounded-xl" />
              ))}
            </div>
          ) : !data || data.recentOrders.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <Smartphone className="mx-auto h-8 w-8 rdx-muted opacity-50" />
              <p className="rdx-heading mt-3 text-sm font-semibold">No orders placed yet</p>
              <p className="mx-auto mt-1 max-w-xs text-xs rdx-muted">
                Browse supported countries and apps in Buy Numbers to start your first verification.
              </p>
              <button
                type="button"
                onClick={() => setDashboardTab('buy')}
                className="rdx-accent-btn mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Browse Available Numbers
              </button>
            </div>
          ) : (
            <div className="rdx-divider divide-y">
              {data.recentOrders.map((order) => (
                <div key={order.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="rdx-heading truncate font-medium">
                      <span className="mr-1.5" aria-hidden="true">
                        {order.country_flag}
                      </span>
                      {order.service_name} · {order.country_name}
                    </p>
                    <p className="mt-0.5 font-mono text-xs rdx-muted tabular-nums">
                      {order.id} · {formatDateTime(order.created_at)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="rdx-heading font-mono text-sm font-semibold tabular-nums">
                      {formatMoney(order.price_cents)}
                    </p>
                    <p
                      className={`text-xs font-semibold ${
                        order.status === 'Completed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : order.status === 'Refunded' || order.status === 'Cancelled'
                            ? 'rdx-muted'
                            : 'rdx-accent-text'
                      }`}
                    >
                      {order.otp_code ? `OTP: ${order.otp_code}` : order.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rdx-surface overflow-hidden rounded-2xl border">
          <div className="flex items-center justify-between border-b rdx-border px-5 py-4">
            <h3 className="rdx-heading font-display text-base font-bold">Wallet Activity</h3>
            <button
              type="button"
              onClick={() => setDashboardTab('transactions')}
              className="rdx-accent-text text-xs font-semibold hover:underline"
            >
              View Ledger →
            </button>
          </div>
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({length: 3}).map((_, i) => (
                <div key={i} className="rdx-surface-muted h-11 animate-pulse rounded-xl" />
              ))}
            </div>
          ) : !data || data.recentTransactions.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <Wallet className="mx-auto h-8 w-8 rdx-muted opacity-50" />
              <p className="rdx-heading mt-3 text-sm font-semibold">No wallet transactions yet</p>
              <p className="mx-auto mt-1 max-w-xs text-xs rdx-muted">
                Deposits, purchases, promo bonuses, and automatic refunds appear here.
              </p>
              <button
                type="button"
                onClick={() => setDashboardTab('deposit')}
                className="rdx-btn-secondary mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Deposit Funds
              </button>
            </div>
          ) : (
            <div className="rdx-divider divide-y">
              {data.recentTransactions.map((txn) => (
                <div key={txn.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="rdx-heading truncate font-medium">{txn.description}</p>
                    <p className="mt-0.5 font-mono text-xs rdx-muted tabular-nums">
                      {txn.id} · {formatDateTime(txn.created_at)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        txn.amount_cents >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'rdx-heading'
                      }`}
                    >
                      {txn.amount_cents >= 0 ? `+${formatMoney(txn.amount_cents)}` : formatMoney(txn.amount_cents)}
                    </p>
                    <p className="font-mono text-xs rdx-muted tabular-nums">
                      Bal {formatMoney(txn.balance_after_cents)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
