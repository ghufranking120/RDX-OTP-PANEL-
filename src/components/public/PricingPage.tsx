import {useMemo, useState} from 'react';
import {Search, ArrowRight, Code2} from 'lucide-react';
import {useApp} from '../../context/AppContext';

export function PricingPage() {
  const {bootstrap, bootstrapLoading, navigate, user, formatMoney} = useApp();
  const [search, setSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available'>('all');

  const countries = bootstrap?.countries || [];
  const inventory = bootstrap?.inventory || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((row) => {
      if (countryFilter !== 'ALL' && row.country_code !== countryFilter) return false;
      if (availabilityFilter === 'available' && (row.stock <= 0 || !row.provider_supported)) return false;
      if (
        q &&
        !row.service_name.toLowerCase().includes(q) &&
        !row.country_name.toLowerCase().includes(q) &&
        !row.country_code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [inventory, search, countryFilter, availabilityFilter]);

  const handlePurchase = (inventoryId: number) => {
    if (user) {
      navigate('/dashboard', {tab: 'buy', inventoryId});
    } else {
      navigate('/register');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <div className="max-w-2xl">
        <p className="rdx-accent-text text-xs font-semibold sm:text-sm">Transparent Pricing</p>
        <h1 className="rdx-heading mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-4xl">
          Live Service & Country Pricing
        </h1>
        <p className="mt-2 text-xs rdx-muted sm:text-base">
          All rates synchronize automatically with live catalog settings.
        </p>
      </div>

      {/* Filters */}
      <div className="rdx-surface mt-5 grid grid-cols-1 gap-2.5 rounded-2xl border p-3.5 sm:mt-8 sm:grid-cols-12 sm:gap-4 sm:p-4">
        <div className="relative sm:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 rdx-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search service or country..."
            aria-label="Search pricing catalog"
            className="rdx-input w-full rounded-xl py-2 pl-9 pr-3 text-xs sm:py-2.5 sm:pl-10 sm:text-sm"
          />
        </div>
        <div className="sm:col-span-4">
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            aria-label="Filter by country"
            className="rdx-input w-full rounded-xl px-3 py-2 text-xs sm:px-3.5 sm:py-2.5 sm:text-sm"
          >
            <option value="ALL">All Countries ({countries.length})</option>
            {countries.map((c) => (
              <option key={c.id} value={c.code}>
                {c.flag} {c.name} ({c.dial_code})
              </option>
            ))}
          </select>
        </div>
        <div className="rdx-surface-muted flex items-center gap-1 rounded-xl border p-1 sm:col-span-3">
          <button
            type="button"
            onClick={() => setAvailabilityFilter('all')}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors sm:py-2 ${
              availabilityFilter === 'all' ? 'rdx-accent-btn shadow-sm' : 'rdx-muted'
            }`}
          >
            All Routes
          </button>
          <button
            type="button"
            onClick={() => setAvailabilityFilter('available')}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors sm:py-2 ${
              availabilityFilter === 'available' ? 'rdx-accent-btn shadow-sm' : 'rdx-muted'
            }`}
          >
            In Stock
          </button>
        </div>
      </div>

      {/* Mobile Compact Cards */}
      <div className="mt-4 space-y-2.5 md:hidden">
        {bootstrapLoading ? (
          Array.from({length: 5}).map((_, i) => (
            <div key={i} className="rdx-surface h-16 animate-pulse rounded-xl border" />
          ))
        ) : filtered.length === 0 ? (
          <div className="rdx-surface rounded-xl border p-8 text-center text-xs rdx-muted">
            No pricing entries match your selected filters.
          </div>
        ) : (
          filtered.map((row) => {
            const available = row.stock > 0 && row.provider_supported === 1;
            return (
              <div
                key={row.id}
                className="rdx-surface flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="rdx-heading truncate text-sm font-semibold">
                    <span className="mr-1.5" aria-hidden="true">
                      {row.country_flag}
                    </span>
                    {row.service_name}
                  </p>
                  <p className="mt-0.5 text-[11px] rdx-muted">
                    {row.country_name} ·{' '}
                    <span className={available ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'rdx-muted'}>
                      {available ? `${row.stock} in stock` : 'Unavailable'}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="rdx-heading font-mono text-xs font-bold tabular-nums">
                    {formatMoney(row.price_cents)}
                  </span>
                  <button
                    type="button"
                    disabled={!available}
                    onClick={() => handlePurchase(row.id)}
                    className="rdx-accent-btn rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-35"
                  >
                    {available ? 'Buy' : 'N/A'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Pricing Table */}
      <div className="rdx-surface mt-6 hidden overflow-hidden rounded-2xl border md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                <th className="px-5 py-3.5">Service</th>
                <th className="px-5 py-3.5">Country</th>
                <th className="px-5 py-3.5">Availability</th>
                <th className="px-5 py-3.5 text-right">Stock</th>
                <th className="px-5 py-3.5 text-right">Price</th>
                <th className="px-5 py-3.5 text-right">Purchase</th>
              </tr>
            </thead>
            <tbody className="rdx-divider divide-y">
              {bootstrapLoading ? (
                Array.from({length: 6}).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={6} className="px-5 py-4">
                      <div className="rdx-surface-muted h-4 w-full rounded" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm rdx-muted">
                    No pricing entries match your selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const available = row.stock > 0 && row.provider_supported === 1;
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-[var(--rdx-surface-hover)]">
                      <td className="rdx-heading px-5 py-3.5 font-semibold whitespace-nowrap">{row.service_name}</td>
                      <td className="rdx-heading px-5 py-3.5 whitespace-nowrap">
                        <span className="mr-2" aria-hidden="true">
                          {row.country_flag}
                        </span>
                        {row.country_name}
                        <span className="ml-1.5 font-mono text-xs rdx-muted">{row.dial_code}</span>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {available ? (
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Available</span>
                        ) : (
                          <span className="text-xs font-semibold rdx-muted">Currently Unavailable</span>
                        )}
                      </td>
                      <td className="rdx-muted px-5 py-3.5 text-right font-mono text-xs tabular-nums">
                        {available ? row.stock : 0}
                      </td>
                      <td className="rdx-heading px-5 py-3.5 text-right font-mono font-semibold tabular-nums">
                        {formatMoney(row.price_cents)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!available}
                          onClick={() => handlePurchase(row.id)}
                          className="rdx-accent-btn inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <span>{available ? 'Purchase' : 'Unavailable'}</span>
                          {available && <ArrowRight className="h-3.5 w-3.5" />}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Developer API Connect Banner */}
      <div className="rdx-sidebar mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border p-6 text-white sm:mt-14 sm:flex-row sm:items-center sm:p-8">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-300">
            <Code2 className="h-4 w-4" />
            <span>Developer REST API v1</span>
          </div>
          <h2 className="mt-2 font-display text-xl font-bold sm:text-2xl">
            Automate SMS orders with API Connect
          </h2>
          <p className="mt-1.5 text-xs text-[var(--rdx-sidebar-text)] sm:text-sm">
            Generate your personal API key, configure an HTTPS OTP webhook, and query live pricing directly from your own backend or bot.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate(user ? '/dashboard' : '/register', {tab: 'api'})}
          className="rdx-accent-btn inline-flex shrink-0 items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold sm:text-sm"
        >
          <span>{user ? 'Open API Connect' : 'Get API Access'}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
