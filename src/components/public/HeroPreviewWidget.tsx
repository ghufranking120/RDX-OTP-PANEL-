import {useState} from 'react';
import {Smartphone, Code2, Wallet, ShieldCheck, ArrowUpRight} from 'lucide-react';
import {useApp} from '../../context/AppContext';

export function HeroPreviewWidget() {
  const {bootstrap, navigate, user, formatMoney} = useApp();
  const [activeTab, setActiveTab] = useState<'numbers' | 'api' | 'wallet'>('numbers');

  const previewRoutes = (bootstrap?.inventory || []).slice(0, 4);
  const methods = (bootstrap?.paymentMethods || []).slice(0, 3);
  const smsConnected = Boolean(bootstrap?.providersConfigured?.sms);

  return (
    <div className="rdx-sidebar relative w-full rounded-2xl border p-4 text-white shadow-2xl sm:p-5">
      {/* Subtle architectural top bar */}
      <div className="flex items-center justify-between gap-4 border-b border-[var(--rdx-sidebar-border)] pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-white/10 text-white">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <span className="font-display text-sm font-semibold tracking-tight text-white">
            RDX Customer Console
          </span>
        </div>
        <span className={`text-xs font-medium ${smsConnected ? 'text-emerald-400' : 'text-[var(--rdx-sidebar-muted)]'}`}>
          {smsConnected ? 'Live Provider Ready' : 'API Ready Panel'}
        </span>
      </div>

      {/* Interactive Module Switcher */}
      <div className="rdx-sidebar-card mt-3.5 flex items-center gap-1 rounded-lg border p-1">
        <button
          type="button"
          onClick={() => setActiveTab('numbers')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
            activeTab === 'numbers'
              ? 'rdx-accent-btn shadow-sm'
              : 'text-[var(--rdx-sidebar-muted)] hover:text-white'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
          <span>SMS Numbers</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('api')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
            activeTab === 'api'
              ? 'rdx-accent-btn shadow-sm'
              : 'text-[var(--rdx-sidebar-muted)] hover:text-white'
          }`}
        >
          <Code2 className="h-3.5 w-3.5 shrink-0" />
          <span>API Connect</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('wallet')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
            activeTab === 'wallet'
              ? 'rdx-accent-btn shadow-sm'
              : 'text-[var(--rdx-sidebar-muted)] hover:text-white'
          }`}
        >
          <Wallet className="h-3.5 w-3.5 shrink-0" />
          <span>Wallet</span>
        </button>
      </div>

      {/* Panel Content — Real Database Data */}
      <div className="mt-4 min-h-[240px]">
        {activeTab === 'numbers' && (
          <div className="divide-y divide-[var(--rdx-sidebar-border)]">
            {previewRoutes.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--rdx-sidebar-muted)]">
                Connect your SMS provider API in Admin Panel to sync live routes.
              </p>
            ) : (
              previewRoutes.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="text-xl leading-none" aria-hidden="true">
                      {item.country_flag}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">
                        {item.service_name} · {item.country_name}
                      </p>
                      <p className="text-xs text-[var(--rdx-sidebar-muted)] tabular-nums">
                        {item.stock > 0 ? `${item.stock} available` : 'Awaiting live stock'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-semibold text-white tabular-nums">
                      {formatMoney(item.price_cents)}
                    </span>
                    <button
                      type="button"
                      disabled={item.stock <= 0}
                      onClick={() =>
                        user
                          ? navigate('/dashboard', {tab: 'buy', inventoryId: item.id})
                          : navigate('/register')
                      }
                      className="rdx-accent-btn rounded-md px-2.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Select
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'api' && (
          <div className="space-y-2.5">
            <p className="text-xs text-[var(--rdx-sidebar-muted)]">
              Automate orders, balance checks, and webhook OTP delivery with your own API key:
            </p>
            {[
              {method: 'GET', path: '/api/v1/balance', desc: 'Wallet balance'},
              {method: 'GET', path: '/api/v1/prices', desc: 'Live countries & stock'},
              {method: 'POST', path: '/api/v1/order', desc: 'Request virtual number'},
              {method: 'GET', path: '/api/v1/order/:id', desc: 'Poll incoming OTP'},
            ].map((ep) => (
              <div
                key={ep.path}
                className="rdx-sidebar-card flex items-center justify-between rounded-lg border px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      ep.method === 'POST'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/10 text-white'
                    }`}
                  >
                    {ep.method}
                  </span>
                  <span className="truncate font-mono text-xs text-white">{ep.path}</span>
                </div>
                <span className="text-[11px] text-[var(--rdx-sidebar-muted)] shrink-0 ml-2">{ep.desc}</span>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'wallet' && (
          <div className="space-y-3">
            <div className="rdx-sidebar-card rounded-xl border p-4">
              <p className="text-xs text-[var(--rdx-sidebar-muted)]">Supported Deposit Methods</p>
              <p className="mt-1 font-display text-lg font-bold text-white tabular-nums">
                {methods.length} Verified Channels
              </p>
            </div>
            <div className="space-y-2">
              {methods.map((m) => (
                <div
                  key={m.id}
                  className="rdx-sidebar-card flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                >
                  <span className="font-medium text-white">{m.name}</span>
                  <span className="font-mono text-[var(--rdx-sidebar-muted)] tabular-nums">
                    Min {formatMoney(m.min_amount_cents)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Console Action Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-[var(--rdx-sidebar-border)] pt-3.5 text-xs">
        <span className="text-[var(--rdx-sidebar-muted)]">
          {bootstrap?.countries.length || 0} countries · {bootstrap?.services.length || 0} services
        </span>
        <button
          type="button"
          onClick={() => navigate(user ? '/dashboard' : '/register')}
          className="inline-flex items-center gap-1 font-semibold text-white transition-opacity hover:opacity-80"
        >
          <span>{user ? 'Go to Dashboard' : 'Create Account'}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
