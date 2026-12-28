import React, {useState} from 'react';
import {
  Bell,
  ChevronDown,
  Code2,
  CreditCard,
  Headphones,
  History,
  Home,
  Hourglass,
  ListChecks,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import {useApp, type DashboardTab} from '../../context/AppContext';
import {CURRENCY_META, type CurrencyCode} from '../../lib/i18n';
import {BrandMark} from '../common/BrandMark';
import {ThemeSelectorDropdown} from '../common/ThemeSelector';

interface MenuItem {
  id: DashboardTab;
  label: string;
  icon: React.ComponentType<{className?: string}>;
  badge?: boolean;
}

const PRIMARY_MENU: MenuItem[] = [
  {id: 'buy', label: 'Buy Number', icon: Smartphone},
  {id: 'orders', label: 'Activations', icon: Hourglass},
  {id: 'overview', label: 'Orders Summary', icon: ListChecks},
  {id: 'deposit', label: 'Add Funds', icon: CreditCard},
  {id: 'transactions', label: 'Balance Logs', icon: History},
  {id: 'referrals', label: 'Affiliate', icon: Users},
  {id: 'api', label: 'API', icon: Code2},
];

const SECONDARY_MENU: MenuItem[] = [
  {id: 'settings', label: 'Account', icon: Settings},
  {id: 'tickets', label: 'Support', icon: Headphones},
  {id: 'notifications', label: 'Notifications', icon: Bell, badge: true},
];

const ALL_MENU = [...PRIMARY_MENU, ...SECONDARY_MENU];
const CURRENCY_OPTIONS: CurrencyCode[] = ['PKR', 'USD', 'INR', 'IDR', 'EUR', 'GBP', 'AED'];

export function DashboardShell({
  unreadCount,
  children,
}: {
  unreadCount: number;
  children: React.ReactNode;
}) {
  const {
    user,
    dashboardTab,
    setDashboardTab,
    navigate,
    logout,
    bootstrap,
    currency,
    setCurrency,
    formatMoney,
  } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);

  const brandName = bootstrap?.settings.brand_name || 'RDX OTP PANEL';
  const tagline = bootstrap?.settings.tagline || 'Your Privacy. Your Numbers.';
  const whatsappRaw = (bootstrap?.settings.support_whatsapp || '').replace(/[^\d]/g, '');
  const whatsappHref = whatsappRaw.length >= 8 ? `https://wa.me/${whatsappRaw}` : null;
  const activeLabel = ALL_MENU.find((m) => m.id === dashboardTab)?.label || 'Buy Number';

  const handleSelect = (tab: DashboardTab) => {
    setDashboardTab(tab);
    setMenuOpen(false);
  };

  return (
    <div className="rdx-canvas flex min-h-screen">
      {/* Desktop Clean Light/Theme Sidebar */}
      <aside className="rdx-surface hidden w-64 shrink-0 flex-col border-r lg:flex">
        <div className="flex h-16 items-center gap-2 border-b rdx-border px-5">
          <button type="button" onClick={() => handleSelect('buy')} className="min-w-0 text-left focus:outline-none">
            <BrandMark name={brandName} tagline={tagline} logoUrl={bootstrap?.settings.logo_url} />
          </button>
        </div>

        {/* Account mini-strip */}
        <div className="border-b rdx-border px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="rdx-heading truncate text-sm font-bold">{user?.full_name || user?.username}</p>
              <p className="rdx-muted truncate text-xs">@{user?.username}</p>
            </div>
            <button
              type="button"
              onClick={() => handleSelect('deposit')}
              className="rdx-accent-soft rounded-lg border px-2 py-1 font-mono text-[11px] font-bold tabular-nums shrink-0"
            >
              {formatMoney(user?.wallet_balance_cents || 0)}
            </button>
          </div>
        </div>

        <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-4" aria-label="Dashboard Navigation">
          <div className="space-y-0.5">
            {PRIMARY_MENU.map((item) => {
              const Icon = item.icon;
              const active = dashboardTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? 'rdx-accent-soft'
                      : 'rdx-heading hover:bg-[var(--rdx-surface-muted)]'
                  }`}
                >
                  <Icon className={`h-4.5 w-4.5 shrink-0 ${active ? 'rdx-accent-text' : 'rdx-accent-text opacity-85'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="my-3.5 border-t rdx-border" />

          <div className="space-y-0.5">
            {SECONDARY_MENU.map((item) => {
              const Icon = item.icon;
              const active = dashboardTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex min-h-[42px] w-full items-center justify-between rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? 'rdx-accent-soft'
                      : 'rdx-heading hover:bg-[var(--rdx-surface-muted)]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4.5 w-4.5 shrink-0 rdx-accent-text opacity-85" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && unreadCount > 0 && (
                    <span className="rdx-accent-btn rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium rdx-muted transition-colors hover:bg-[var(--rdx-surface-muted)] hover:text-[var(--rdx-text-heading)]"
            >
              <Home className="h-4.5 w-4.5 shrink-0" />
              <span>Public Website</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
            >
              <LogOut className="h-4.5 w-4.5 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </nav>
      </aside>

      {/* Main Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Branded Header Bar (matches screenshot mobile bar) */}
        <header className="sticky top-0 z-40 shadow-sm" style={{backgroundColor: 'var(--rdx-accent)'}}>
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:px-6">
            <button
              type="button"
              onClick={() => handleSelect('buy')}
              className="min-w-0 text-left focus:outline-none"
            >
              <span className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap truncate block sm:text-xl lg:hidden">
                {brandName}
              </span>
              <span className="hidden font-display text-lg font-bold tracking-tight text-white lg:block">
                {activeLabel}
              </span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {/* Compact Translucent Currency Dropdown (PKR ▾) */}
              <div className="relative">
                <select
                  aria-label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="appearance-none rounded-lg bg-white/20 py-1.5 pl-2.5 pr-6 text-xs font-bold text-white backdrop-blur-xs transition-colors hover:bg-white/30 focus:outline-none focus:ring-2 focus:ring-white/50 sm:text-sm"
                >
                  {CURRENCY_OPTIONS.map((code) => (
                    <option key={code} value={code} className="text-slate-900">
                      {code} {CURRENCY_META[code].symbol.trim()}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white" />
              </div>

              <div className="hidden sm:block rounded-lg bg-white/15">
                <ThemeSelectorDropdown compact />
              </div>

              {/* Mobile Menu Button (≡) */}
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/20 text-white transition-colors hover:bg-white/30 lg:hidden"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
              >
                {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* Mobile Slide-Down Dropdown Menu (matches reference screenshot 2 & 3) */}
          {menuOpen && (
            <>
              <div
                className="fixed inset-0 top-14 z-30 bg-black/25 lg:hidden"
                onClick={() => setMenuOpen(false)}
              />
              <div className="rdx-surface absolute inset-x-0 top-full z-40 border-b shadow-2xl lg:hidden">
                <nav className="max-h-[calc(100vh-4rem)] overflow-y-auto px-3 py-3" aria-label="Mobile menu">
                  <div className="space-y-0.5">
                    {PRIMARY_MENU.map((item) => {
                      const Icon = item.icon;
                      const active = dashboardTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                            active
                              ? 'rdx-accent-soft'
                              : 'rdx-heading hover:bg-[var(--rdx-surface-muted)]'
                          }`}
                        >
                          <Icon className="h-4.5 w-4.5 shrink-0 rdx-accent-text" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="my-2.5 border-t rdx-border" />

                  <div className="space-y-0.5">
                    {SECONDARY_MENU.map((item) => {
                      const Icon = item.icon;
                      const active = dashboardTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                            active
                              ? 'rdx-accent-soft'
                              : 'rdx-heading hover:bg-[var(--rdx-surface-muted)]'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="h-4.5 w-4.5 shrink-0 rdx-accent-text" />
                            <span>{item.label}</span>
                          </span>
                          {item.badge && unreadCount > 0 && (
                            <span className="rdx-accent-btn rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold">
                              {unreadCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <div className="flex items-center justify-between px-3.5 py-2 sm:hidden">
                      <span className="text-xs font-semibold rdx-muted">Theme</span>
                      <ThemeSelectorDropdown compact />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        logout();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <LogOut className="h-4.5 w-4.5 shrink-0" />
                      <span>Logout</span>
                    </button>
                  </div>
                </nav>
              </div>
            </>
          )}
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-3.5 py-4 pb-20 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>

      {/* Floating WhatsApp Support Button (shown only when configured in Admin Settings) */}
      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="WhatsApp Support"
          className="fixed bottom-5 right-5 z-30 flex h-13 w-13 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg ring-4 ring-white/80 transition-transform hover:scale-105 active:scale-95 dark:ring-black/30"
        >
          <MessageCircle className="h-7 w-7 fill-white" />
        </a>
      )}
    </div>
  );
}
