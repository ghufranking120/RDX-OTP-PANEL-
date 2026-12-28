import React, {useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Home,
  LayoutDashboard,
  Layers,
  LogIn,
  Mail,
  Menu,
  MessageCircle,
  Radio,
  Tag,
  X,
  Youtube,
} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {BrandMark} from '../common/BrandMark';
import {LocaleCurrencySelector} from '../common/LocaleCurrencySelector';
import {ThemeSelectorDropdown} from '../common/ThemeSelector';

export function PublicLayout({children}: {children: React.ReactNode}) {
  const {route, navigate, bootstrap, user, t} = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const settings = bootstrap?.settings;
  const brandName = settings?.brand_name || 'RDX OTP PANEL';
  const agencyName = settings?.agency_name || 'GHUFRAN KING DIGITAL';
  const tagline = settings?.tagline || 'Your Digital Growth Partner.';
  const announcementEnabled = settings?.announcement_enabled === 'true';
  const announcementText =
    settings?.announcement_text ||
    'RDX OTP PANEL is Live — Virtual SMS Numbers, Instant OTP Delivery & Developer API Connect.';
  const supportWhatsapp = settings?.support_whatsapp || '+92 311 3106280';
  const supportEmail = settings?.support_email || 'ghufranking43@gmail.com';
  const youtubeChannelUrl = settings?.youtube_channel_url?.trim() || '';
  const safeYoutubeUrl = youtubeChannelUrl.startsWith('https://') ? youtubeChannelUrl : '';
  const whatsappChannelUrl = settings?.whatsapp_channel_url?.trim() || '';
  const safeWhatsappChannelUrl = whatsappChannelUrl.startsWith('https://') ? whatsappChannelUrl : '';
  const isMaintenance = settings?.maintenance_mode === 'true';

  const navItems = [
    {label: t.navHome, to: '/'},
    {label: t.navServices, to: '/#services'},
    {label: t.navHowItWorks, to: '/#how-it-works'},
    {label: t.navPricing, to: '/pricing'},
    {label: t.navFaq, to: '/faq'},
    {label: t.navContact, to: '/contact'},
  ];

  const handleNav = (to: string) => {
    setMobileMenuOpen(false);
    navigate(to);
  };

  return (
    <div className="rdx-canvas flex min-h-screen flex-col">
      {/* Top Announcement Bar */}
      {announcementEnabled && announcementText && (
        <div className="rdx-sidebar border-b border-[var(--rdx-sidebar-border)] px-3 py-1.5 text-center text-[11px] font-medium text-white/90 sm:px-4 sm:py-2 sm:text-xs">
          <p className="mx-auto max-w-6xl truncate">{announcementText}</p>
        </div>
      )}

      {/* Maintenance Notice Banner */}
      {isMaintenance && (
        <div className="border-b border-amber-400/40 bg-amber-500/10 px-3 py-2 text-amber-900 dark:text-amber-200 sm:px-4">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 text-xs font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{settings?.maintenance_message || 'Scheduled platform maintenance is active.'}</span>
          </div>
        </div>
      )}

      {/* Clean Sticky Header */}
      <header className="rdx-surface sticky top-0 z-40 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-6 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="min-w-0 rounded-lg focus:outline-none"
          >
            <BrandMark name={brandName} tagline={tagline} logoUrl={settings?.logo_url} />
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-5 lg:flex" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const active = route === item.to;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => handleNav(item.to)}
                  className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus:outline-none ${
                    active ? 'rdx-accent-text' : 'rdx-muted hover:text-[var(--rdx-text-heading)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Desktop Action Zone */}
          <div className="hidden items-center gap-2 shrink-0 lg:flex">
            <LocaleCurrencySelector />
            <ThemeSelectorDropdown compact />
            {user ? (
              <button
                type="button"
                onClick={() => handleNav('/dashboard')}
                className="rdx-accent-btn inline-flex h-9 items-center gap-2 rounded-lg px-4 text-sm font-semibold shadow-sm transition-all duration-150 whitespace-nowrap shrink-0"
              >
                <span>{t.openDashboard}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleNav('/login')}
                  className="rdx-btn-secondary h-9 rounded-lg px-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  {t.login}
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('/register')}
                  className="rdx-accent-btn inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold shadow-sm transition-all duration-150 whitespace-nowrap shrink-0"
                >
                  <span>{t.getStarted}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}
          </div>

          {/* Mobile Currency/Theme/Menu Controls */}
          <div className="flex items-center gap-1.5 shrink-0 lg:hidden">
            <ThemeSelectorDropdown compact />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rdx-btn-secondary inline-flex h-9 w-9 items-center justify-center rounded-lg"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {mobileMenuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div className="rdx-surface border-t px-4 py-3 shadow-lg lg:hidden">
            <nav className="grid grid-cols-2 gap-1.5">
              {navItems.map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => handleNav(item.to)}
                  className="rdx-heading flex min-h-[40px] items-center rounded-lg px-3 text-left text-xs font-semibold hover:bg-[var(--rdx-surface-hover)]"
                >
                  {item.label}
                </button>
              ))}
            </nav>
            <div className="mt-3 flex items-center justify-between border-t rdx-border pt-3">
              <LocaleCurrencySelector />
            </div>
            <div className="mt-3 flex gap-2 border-t rdx-border pt-3">
              {user ? (
                <button
                  type="button"
                  onClick={() => handleNav('/dashboard')}
                  className="rdx-accent-btn flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold"
                >
                  <span>{t.openDashboard}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleNav('/login')}
                    className="rdx-btn-secondary flex min-h-[42px] flex-1 items-center justify-center rounded-xl px-3 text-xs font-semibold"
                  >
                    {t.login}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav('/register')}
                    className="rdx-accent-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
                  >
                    <span>{t.getStarted}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Responsive Theme-Matched Footer */}
      <footer className="rdx-sidebar border-t pb-20 lg:pb-0">
        <div className="mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid grid-cols-2 gap-7 md:grid-cols-4 lg:gap-10">
            <div className="col-span-2 md:col-span-1">
              <BrandMark name={brandName} tagline={tagline} logoUrl={settings?.logo_url} lightText />
              <p className="mt-3 text-xs leading-relaxed text-[var(--rdx-sidebar-muted)] sm:text-sm">
                Virtual SMS numbers, live OTP delivery, Developer API Connect, and secure wallet management built for speed.
              </p>
              <p className="mt-2.5 text-xs font-semibold text-white">{agencyName}</p>
            </div>

            <div>
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-white sm:text-sm sm:normal-case sm:tracking-normal">
                Platform
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[var(--rdx-sidebar-text)] sm:text-sm">
                <li>
                  <button type="button" onClick={() => handleNav('/')} className="hover:text-white transition-colors">
                    {t.navHome}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('/#services')} className="hover:text-white transition-colors">
                    {t.navServices}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('/pricing')} className="hover:text-white transition-colors">
                    {t.navPricing}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('/faq')} className="hover:text-white transition-colors">
                    {t.navFaq}
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-white sm:text-sm sm:normal-case sm:tracking-normal">
                Policies
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[var(--rdx-sidebar-text)] sm:text-sm">
                <li>
                  <button type="button" onClick={() => handleNav('/legal/terms')} className="hover:text-white transition-colors">
                    Terms of Service
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('/legal/privacy')} className="hover:text-white transition-colors">
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('/legal/refund')} className="hover:text-white transition-colors">
                    Refund Policy
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('/contact')} className="hover:text-white transition-colors">
                    {t.navContact}
                  </button>
                </li>
              </ul>
            </div>

            <div className="col-span-2 md:col-span-1">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-white sm:text-sm sm:normal-case sm:tracking-normal">
                Direct Support
              </h3>
              <div className="mt-3 flex flex-wrap gap-3 md:flex-col md:space-y-1">
                <a
                  href={`https://wa.me/${supportWhatsapp.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-xs text-[var(--rdx-sidebar-text)] transition-colors hover:text-white sm:text-sm"
                >
                  <MessageCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="tabular-nums">{supportWhatsapp}</span>
                </a>
                <a
                  href={`mailto:${supportEmail}`}
                  className="flex items-center gap-2 text-xs text-[var(--rdx-sidebar-text)] transition-colors hover:text-white sm:text-sm"
                >
                  <Mail className="h-4 w-4 text-white/80 shrink-0" />
                  <span className="truncate">{supportEmail}</span>
                </a>
                {safeWhatsappChannelUrl && (
                  <a
                    href={safeWhatsappChannelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 text-xs text-[var(--rdx-sidebar-text)] transition-colors hover:text-white sm:text-sm"
                  >
                    <Radio className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>WhatsApp Channel</span>
                  </a>
                )}
                {safeYoutubeUrl && (
                  <a
                    href={safeYoutubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 text-xs text-[var(--rdx-sidebar-text)] transition-colors hover:text-white sm:text-sm"
                  >
                    <Youtube className="h-4 w-4 text-red-400 shrink-0" />
                    <span>YouTube Channel</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-[var(--rdx-sidebar-border)] pt-5 text-[11px] text-[var(--rdx-sidebar-muted)] sm:flex-row sm:text-xs">
            <p>
              © 2026 {brandName} · {tagline}
            </p>
            <p className="font-medium text-white">Powered by {agencyName}</p>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom App Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="rdx-surface fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t backdrop-blur-md lg:hidden"
      >
        <button
          type="button"
          onClick={() => handleNav('/')}
          className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${
            route === '/' ? 'rdx-accent-text' : 'rdx-muted'
          }`}
        >
          <Home className="h-4.5 w-4.5" />
          <span>{t.navHome}</span>
        </button>
        <button
          type="button"
          onClick={() => handleNav('/#services')}
          className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${
            route === '/#services' ? 'rdx-accent-text' : 'rdx-muted'
          }`}
        >
          <Layers className="h-4.5 w-4.5" />
          <span>{t.navServices}</span>
        </button>
        <button
          type="button"
          onClick={() => handleNav('/pricing')}
          className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${
            route === '/pricing' ? 'rdx-accent-text' : 'rdx-muted'
          }`}
        >
          <Tag className="h-4.5 w-4.5" />
          <span>{t.navPricing}</span>
        </button>
        <button
          type="button"
          onClick={() => handleNav(user ? '/dashboard' : '/login')}
          className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${
            route === '/login' || route === '/register' ? 'rdx-accent-text' : 'rdx-muted'
          }`}
        >
          {user ? <LayoutDashboard className="h-4.5 w-4.5" /> : <LogIn className="h-4.5 w-4.5" />}
          <span>{user ? 'Panel' : t.login}</span>
        </button>
      </nav>
    </div>
  );
}
