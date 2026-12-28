import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Globe2,
  History,
  Info,
  Loader2,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest} from '../../lib/api';
import type {InventoryItem, OrderRecord} from '../../types';

const TIPS = [
  {
    title: "Use a VPN for the number's country",
    body: 'Connect your VPN to the same country as your number before you request the code for a much better chance of getting the OTP.',
  },
  {
    title: 'No OTP? Get an instant refund',
    body: 'If your verification code does not arrive before the timer expires, cancel the activation in Activations to automatically refund your wallet.',
  },
];

function getServiceBadgeStyle(name: string): {bg: string; text: string; short: string} {
  const n = name.toLowerCase();
  if (n.includes('whatsapp')) return {bg: '#22c55e', text: '#ffffff', short: 'W'};
  if (n.includes('telegram')) return {bg: '#0ea5e9', text: '#ffffff', short: 'T'};
  if (n.includes('uber')) return {bg: '#0f172a', text: '#ffffff', short: 'U'};
  if (n.includes('viber')) return {bg: '#7c3aed', text: '#ffffff', short: 'V'};
  if (n.includes('foodpanda')) return {bg: '#e11d74', text: '#ffffff', short: 'F'};
  if (n.includes('kakao')) return {bg: '#facc15', text: '#1f2937', short: 'K'};
  if (n.includes('zoho')) return {bg: '#dc2626', text: '#ffffff', short: 'Z'};
  if (n.includes('google') || n.includes('gmail')) return {bg: '#2563eb', text: '#ffffff', short: 'G'};
  if (n.includes('facebook')) return {bg: '#1d4ed8', text: '#ffffff', short: 'f'};
  if (n.includes('instagram')) return {bg: '#db2777', text: '#ffffff', short: 'I'};
  if (n.includes('tiktok')) return {bg: '#111827', text: '#ffffff', short: '♪'};
  if (n.includes('twitter') || n === 'x') return {bg: '#020617', text: '#ffffff', short: 'X'};
  if (n.includes('amazon')) return {bg: '#f59e0b', text: '#111827', short: 'a'};
  if (n.includes('openai') || n.includes('chatgpt')) return {bg: '#0d9488', text: '#ffffff', short: 'O'};
  if (n.includes('netflix')) return {bg: '#b91c1c', text: '#ffffff', short: 'N'};
  if (n.includes('paypal')) return {bg: '#1e40af', text: '#ffffff', short: 'P'};
  if (n.includes('discord')) return {bg: '#4f46e5', text: '#ffffff', short: 'D'};
  if (n.includes('snapchat')) return {bg: '#eab308', text: '#111827', short: 'S'};
  if (n.includes('microsoft') || n.includes('outlook')) return {bg: '#0284c7', text: '#ffffff', short: 'M'};

  const palette = ['#d9480f', '#0284c7', '#059669', '#7c3aed', '#e11d48', '#b45309', '#4f46e5', '#0f766e'];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return {
    bg: palette[hash % palette.length],
    text: '#ffffff',
    short: name.trim().charAt(0).toUpperCase() || '?',
  };
}

interface ServiceSummary {
  serviceId: number;
  serviceName: string;
  minPriceCents: number;
  totalStock: number;
  routes: InventoryItem[];
  bestRoute: InventoryItem;
}

export function BuyNumbersView({onOrderCreated}: {onOrderCreated: () => void}) {
  const {
    bootstrap,
    preselectedInventoryId,
    token,
    user,
    refreshUser,
    setDashboardTab,
    pushToast,
    formatMoney,
  } = useApp();

  const [mode, setMode] = useState<'normal' | 'smart'>('normal');
  const [tipIdx, setTipIdx] = useState(0);
  const [serviceMenuOpen, setServiceMenuOpen] = useState(false);
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const [serviceSearch, setServiceSearch] = useState('');
  const [countrySearch, setCountrySearch] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [confirmItem, setConfirmItem] = useState<InventoryItem | null>(null);
  const [purchasing, setPurchasing] = useState(false);

  const serviceRef = useRef<HTMLDivElement>(null);
  const countryRef = useRef<HTMLDivElement>(null);

  const inventory = bootstrap?.inventory || [];
  const allServices = bootstrap?.services || [];
  const smsConnected = Boolean(bootstrap?.providersConfigured?.sms);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTipIdx((prev) => (prev + 1) % TIPS.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (serviceRef.current && !serviceRef.current.contains(e.target as Node)) {
        setServiceMenuOpen(false);
      }
      if (countryRef.current && !countryRef.current.contains(e.target as Node)) {
        setCountryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const serviceSummaries = useMemo<ServiceSummary[]>(() => {
    const map = new Map<number, InventoryItem[]>();
    for (const item of inventory) {
      const list = map.get(item.service_id) || [];
      list.push(item);
      map.set(item.service_id, list);
    }

    const rows: ServiceSummary[] = [];
    for (const [serviceId, routes] of map.entries()) {
      const sorted = [...routes].sort((a, b) => {
        const aInStock = a.stock > 0 && a.provider_supported === 1 ? 0 : 1;
        const bInStock = b.stock > 0 && b.provider_supported === 1 ? 0 : 1;
        if (aInStock !== bInStock) return aInStock - bInStock;
        return a.price_cents - b.price_cents;
      });
      const totalStock = routes.reduce((acc, r) => acc + (r.provider_supported === 1 ? Math.max(0, r.stock) : 0), 0);
      rows.push({
        serviceId,
        serviceName: sorted[0].service_name,
        minPriceCents: sorted[0].price_cents,
        totalStock,
        routes: sorted,
        bestRoute: sorted[0],
      });
    }

    return rows.sort((a, b) => {
      const aAvail = a.totalStock > 0 ? 0 : 1;
      const bAvail = b.totalStock > 0 ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      return a.serviceName.localeCompare(b.serviceName);
    });
  }, [inventory]);

  useEffect(() => {
    if (preselectedInventoryId && inventory.length > 0) {
      const found = inventory.find((i) => i.id === preselectedInventoryId);
      if (found) {
        setSelectedServiceId(found.service_id);
        setSelectedRouteId(found.id);
      }
    }
  }, [preselectedInventoryId, inventory]);

  const selectedService = useMemo(
    () => serviceSummaries.find((s) => s.serviceId === selectedServiceId) || null,
    [serviceSummaries, selectedServiceId],
  );

  const selectedRoute = useMemo(() => {
    if (!selectedService) return null;
    if (mode === 'smart') return selectedService.bestRoute;
    return selectedService.routes.find((r) => r.id === selectedRouteId) || selectedService.bestRoute;
  }, [selectedService, selectedRouteId, mode]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return serviceSummaries;
    return serviceSummaries.filter((s) => s.serviceName.toLowerCase().includes(q));
  }, [serviceSummaries, serviceSearch]);

  const filteredRoutes = useMemo(() => {
    if (!selectedService) return [];
    const q = countrySearch.trim().toLowerCase();
    if (!q) return selectedService.routes;
    return selectedService.routes.filter(
      (r) =>
        r.country_name.toLowerCase().includes(q) ||
        r.country_code.toLowerCase().includes(q) ||
        r.dial_code.toLowerCase().includes(q),
    );
  }, [selectedService, countrySearch]);

  const handleSelectService = (svc: ServiceSummary) => {
    setSelectedServiceId(svc.serviceId);
    setSelectedRouteId(svc.bestRoute.id);
    setServiceMenuOpen(false);
    setServiceSearch('');
    setCountrySearch('');
  };

  const handleConfirmPurchase = async () => {
    if (!confirmItem || (!token && !user)) return;
    setPurchasing(true);
    try {
      const res = await apiRequest<{order: OrderRecord}>('/api/orders', {
        method: 'POST',
        token,
        body: {inventoryId: confirmItem.id},
      });
      await refreshUser();
      onOrderCreated();
      setConfirmItem(null);
      pushToast('success', `Order ${res.order.id} created! Number: ${res.order.phone_number || 'Pending'}`);
      setDashboardTab('orders');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to complete purchase.');
    } finally {
      setPurchasing(false);
    }
  };

  const currentTip = TIPS[tipIdx] || TIPS[0];
  const canBuy = Boolean(
    selectedRoute && selectedRoute.stock > 0 && selectedRoute.provider_supported === 1,
  );
  const hasEnoughBalance = selectedRoute
    ? (user?.wallet_balance_cents || 0) >= selectedRoute.price_cents
    : true;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {/* 1. WALLET BALANCE CARD (matches screenshot 1) */}
      <div
        className="rdx-surface overflow-hidden rounded-2xl border shadow-xs"
        style={{borderLeftWidth: '4px', borderLeftColor: 'var(--rdx-accent)'}}
      >
        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="rdx-accent-soft flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
              <Wallet className="h-6 w-6 rdx-accent-text" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider rdx-muted">
                Wallet Balance
              </p>
              <p className="rdx-heading mt-0.5 font-display text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl">
                {formatMoney(user?.wallet_balance_cents || 0)}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setDashboardTab('transactions')}
              className="rdx-btn-secondary inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors"
            >
              <History className="h-4 w-4" />
              <span>History</span>
            </button>
            <button
              type="button"
              onClick={() => setDashboardTab('deposit')}
              className="rdx-accent-btn inline-flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold shadow-xs transition-colors"
            >
              <Plus className="h-4.5 w-4.5" />
              <span>Add Funds</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. ROTATING TIPS CARD (matches screenshot 1) */}
      <div className="rdx-accent-soft relative overflow-hidden rounded-2xl border p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full opacity-15"
          style={{backgroundColor: 'var(--rdx-accent)'}}
        />
        <div className="relative flex items-start gap-3.5">
          <div className="rdx-accent-btn flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-xs">
            <Shield className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="rdx-heading font-display text-base font-bold leading-snug">
              {currentTip.title}
            </h2>
            <p className="mt-1 text-xs leading-relaxed rdx-muted sm:text-sm">
              {currentTip.body}
            </p>
          </div>
        </div>

        <div className="relative mt-4 flex items-center gap-2 pl-15 sm:pl-16">
          {TIPS.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Show tip ${i + 1}`}
              onClick={() => setTipIdx(i)}
              className={`h-2 rounded-full transition-all ${
                tipIdx === i ? 'w-6' : 'w-2 opacity-35'
              }`}
              style={{backgroundColor: 'var(--rdx-accent)'}}
            />
          ))}
        </div>
      </div>

      {/* 3. ORDER BUILDER CARD: Normal / Smart + Searchable Service & Country Pickers */}
      <div className="rdx-surface rounded-2xl border p-4 shadow-xs sm:p-5">
        {/* Normal / Smart Mode Toggle */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMode('normal')}
            className={`flex h-12 items-center justify-between rounded-xl border-2 px-3.5 text-sm font-bold transition-all ${
              mode === 'normal'
                ? 'rdx-accent-soft border-[var(--rdx-accent)]'
                : 'rdx-surface-muted rdx-border rdx-muted hover:border-[var(--rdx-border-strong)]'
            }`}
          >
            <span className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full ${
                  mode === 'normal' ? 'rdx-accent-btn' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </span>
              <span className={mode === 'normal' ? 'rdx-accent-text' : 'rdx-heading'}>Normal</span>
            </span>
            {mode === 'normal' && (
              <span className="rdx-accent-btn flex h-5 w-5 items-center justify-center rounded-full">
                <Check className="h-3 w-3" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMode('smart')}
            className={`flex h-12 items-center justify-between rounded-xl border-2 px-3.5 text-sm font-bold transition-all ${
              mode === 'smart'
                ? 'rdx-accent-soft border-[var(--rdx-accent)]'
                : 'rdx-surface-muted rdx-border rdx-muted hover:border-[var(--rdx-border-strong)]'
            }`}
          >
            <span className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full ${
                  mode === 'smart' ? 'rdx-accent-btn' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span className={mode === 'smart' ? 'rdx-accent-text' : 'rdx-heading'}>Smart</span>
            </span>
            {mode === 'smart' && (
              <span className="rdx-accent-btn flex h-5 w-5 items-center justify-center rounded-full">
                <Check className="h-3 w-3" />
              </span>
            )}
          </button>
        </div>

        {/* Service Selector Dropdown (matches screenshot 4) */}
        <div className="relative mt-5" ref={serviceRef}>
          <label className="mb-1.5 block text-sm font-bold rdx-heading">Service</label>
          <button
            type="button"
            onClick={() => {
              setServiceMenuOpen((v) => !v);
              setCountryMenuOpen(false);
            }}
            className={`flex min-h-[50px] w-full items-center justify-between rounded-xl border-2 px-3.5 py-2.5 text-left transition-colors ${
              serviceMenuOpen
                ? 'border-[var(--rdx-accent)] rdx-surface'
                : 'rdx-input hover:border-[var(--rdx-border-strong)]'
            }`}
          >
            {selectedService ? (
              <span className="flex min-w-0 items-center gap-3">
                {(() => {
                  const badge = getServiceBadgeStyle(selectedService.serviceName);
                  return (
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold shadow-xs"
                      style={{backgroundColor: badge.bg, color: badge.text}}
                    >
                      {badge.short}
                    </span>
                  );
                })()}
                <span className="rdx-heading truncate text-sm font-semibold">
                  {selectedService.serviceName}
                </span>
              </span>
            ) : (
              <span className="text-sm font-medium rdx-muted">Select a service</span>
            )}
            <span className="flex items-center gap-2 shrink-0">
              {selectedService && (
                <span className="rdx-surface-muted rdx-heading rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums">
                  {formatMoney(selectedService.minPriceCents)}
                </span>
              )}
              <ChevronDown
                className={`h-4 w-4 rdx-muted transition-transform ${serviceMenuOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>

          {serviceMenuOpen && (
            <div className="rdx-surface absolute inset-x-0 z-30 mt-2 overflow-hidden rounded-2xl border shadow-2xl">
              <div className="border-b rdx-border p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 rdx-muted" />
                  <input
                    type="text"
                    autoFocus
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search..."
                    className="rdx-input w-full rounded-xl py-2.5 pl-9 pr-3 text-sm"
                  />
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y rdx-divider">
                {filteredServices.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs rdx-muted">
                    {serviceSummaries.length === 0
                      ? smsConnected
                        ? 'No services synced yet. Click Sync Stock in Admin Panel → API Connect.'
                        : `${allServices.length} catalog services configured. Connect your SMS provider API in Admin Panel → API Connect to load live pricing & stock.`
                      : 'No matching services found.'}
                  </div>
                ) : (
                  filteredServices.map((svc) => {
                    const badge = getServiceBadgeStyle(svc.serviceName);
                    const isSelected = selectedServiceId === svc.serviceId;
                    return (
                      <button
                        key={svc.serviceId}
                        type="button"
                        onClick={() => handleSelectService(svc)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--rdx-surface-hover)] ${
                          isSelected ? 'rdx-accent-soft' : ''
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold shadow-xs"
                            style={{backgroundColor: badge.bg, color: badge.text}}
                          >
                            {badge.short}
                          </span>
                          <span className="rdx-heading truncate text-sm font-semibold">
                            {svc.serviceName}
                          </span>
                        </span>
                        <span className="rdx-surface-muted rdx-heading shrink-0 rounded-full border px-2.5 py-1 font-mono text-xs font-bold tabular-nums">
                          {formatMoney(svc.minPriceCents)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Country Selector (Normal mode = choose country; Smart mode = auto best route!) */}
        {selectedService && (
          <div className="relative mt-4" ref={countryRef}>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-bold rdx-heading">
                {mode === 'smart' ? 'Smart Best Country' : 'Country'}
              </label>
              {mode === 'smart' && (
                <span className="rdx-accent-text text-[11px] font-semibold">
                  Auto-selected lowest price
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={mode === 'smart'}
              onClick={() => {
                setCountryMenuOpen((v) => !v);
                setServiceMenuOpen(false);
              }}
              className={`flex min-h-[50px] w-full items-center justify-between rounded-xl border-2 px-3.5 py-2.5 text-left transition-colors ${
                mode === 'smart'
                  ? 'rdx-accent-soft border-[var(--rdx-accent-border)] cursor-default'
                  : countryMenuOpen
                    ? 'border-[var(--rdx-accent)] rdx-surface'
                    : 'rdx-input hover:border-[var(--rdx-border-strong)]'
              }`}
            >
              {selectedRoute ? (
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="text-xl leading-none" aria-hidden="true">
                    {selectedRoute.country_flag}
                  </span>
                  <span className="min-w-0">
                    <span className="rdx-heading block truncate text-sm font-semibold">
                      {selectedRoute.country_name}
                    </span>
                    <span className="rdx-muted block font-mono text-[11px]">
                      {selectedRoute.dial_code} ·{' '}
                      {selectedRoute.provider_supported === 1 && selectedRoute.stock > 0
                        ? `${selectedRoute.stock} available`
                        : 'Out of stock'}
                    </span>
                  </span>
                </span>
              ) : (
                <span className="flex items-center gap-2 text-sm rdx-muted">
                  <Globe2 className="h-4 w-4" />
                  <span>Select a country</span>
                </span>
              )}
              <span className="flex items-center gap-2 shrink-0">
                {selectedRoute && (
                  <span className="rdx-surface rdx-heading rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums">
                    {formatMoney(selectedRoute.price_cents)}
                  </span>
                )}
                {mode === 'normal' && (
                  <ChevronDown
                    className={`h-4 w-4 rdx-muted transition-transform ${countryMenuOpen ? 'rotate-180' : ''}`}
                  />
                )}
              </span>
            </button>

            {mode === 'normal' && countryMenuOpen && (
              <div className="rdx-surface absolute inset-x-0 z-20 mt-2 overflow-hidden rounded-2xl border shadow-2xl">
                <div className="border-b rdx-border p-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 rdx-muted" />
                    <input
                      type="text"
                      autoFocus
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder="Search country..."
                      className="rdx-input w-full rounded-xl py-2.5 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y rdx-divider">
                  {filteredRoutes.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs rdx-muted">
                      No matching countries found.
                    </div>
                  ) : (
                    filteredRoutes.map((route) => {
                      const active = selectedRoute?.id === route.id;
                      const avail = route.provider_supported === 1 && route.stock > 0;
                      return (
                        <button
                          key={route.id}
                          type="button"
                          onClick={() => {
                            setSelectedRouteId(route.id);
                            setCountryMenuOpen(false);
                            setCountrySearch('');
                          }}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--rdx-surface-hover)] ${
                            active ? 'rdx-accent-soft' : ''
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className="text-xl leading-none" aria-hidden="true">
                              {route.country_flag}
                            </span>
                            <span className="min-w-0">
                              <span className="rdx-heading block truncate text-sm font-semibold">
                                {route.country_name}
                              </span>
                              <span className="rdx-muted block font-mono text-[11px]">
                                {route.dial_code} · {avail ? `${route.stock} in stock` : 'Awaiting stock'}
                              </span>
                            </span>
                          </span>
                          <span className="rdx-surface-muted rdx-heading shrink-0 rounded-full border px-2.5 py-1 font-mono text-xs font-bold tabular-nums">
                            {formatMoney(route.price_cents)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Primary Purchase Button */}
        <div className="mt-5">
          {selectedRoute && !hasEnoughBalance ? (
            <button
              type="button"
              onClick={() => setDashboardTab('deposit')}
              className="rdx-accent-btn flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold shadow-xs"
            >
              <Plus className="h-4 w-4" />
              <span>Add Funds to Buy ({formatMoney(selectedRoute.price_cents)})</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canBuy}
              onClick={() => selectedRoute && setConfirmItem(selectedRoute)}
              className="rdx-accent-btn flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold shadow-xs disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>
                {selectedRoute
                  ? canBuy
                    ? `Get Number · ${formatMoney(selectedRoute.price_cents)}`
                    : 'No Live Stock Available'
                  : 'Select a Service to Continue'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Honest Provider Status Banner when live API isn't connected yet */}
      {!smsConnected && (
        <div className="rdx-surface flex items-start gap-3 rounded-2xl border p-4 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0 rdx-accent-text" />
          <p className="leading-relaxed rdx-muted">
            Numbers and OTP codes come directly from your connected SMS provider API — no fake numbers are ever shown.
            Connect your provider key in <strong className="rdx-heading">Admin Panel → API Connect</strong> and click{' '}
            <strong className="rdx-heading">Sync Stock</strong> to populate live prices.
          </p>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]">
          <div className="rdx-surface w-full max-w-md rounded-2xl border p-6 shadow-2xl">
            <h3 className="rdx-heading font-display text-lg font-bold">Confirm Number Order</h3>
            <p className="mt-1 text-xs rdx-muted">
              The amount below will be reserved from your wallet balance.
            </p>

            <div className="rdx-surface-muted mt-4 space-y-2 rounded-xl border p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="rdx-muted">Service</span>
                <span className="rdx-heading font-semibold">{confirmItem.service_name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="rdx-muted">Country</span>
                <span className="rdx-heading font-semibold">
                  {confirmItem.country_flag} {confirmItem.country_name}
                </span>
              </div>
              <div className="flex items-center justify-between border-t rdx-border pt-2">
                <span className="font-semibold rdx-heading">Order Price</span>
                <span className="rdx-accent-text font-mono text-base font-bold tabular-nums">
                  {formatMoney(confirmItem.price_cents)}
                </span>
              </div>
            </div>

            {!hasEnoughBalance && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs font-medium text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Insufficient balance. Please add funds before ordering.</span>
              </div>
            )}

            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                disabled={purchasing}
                onClick={() => setConfirmItem(null)}
                className="rdx-btn-secondary flex-1 rounded-xl py-2.5 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={purchasing || !hasEnoughBalance}
                onClick={handleConfirmPurchase}
                className="rdx-accent-btn flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold disabled:opacity-50"
              >
                {purchasing && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{purchasing ? 'Ordering...' : 'Confirm & Buy'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
