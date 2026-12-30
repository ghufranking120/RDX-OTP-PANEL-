import {useEffect, useMemo, useState} from 'react';
import {Copy, Download, Eye, ListOrdered, MessageSquarePlus, RefreshCw, Search, XCircle} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, ApiError, formatDateTime, formatTimeRemaining} from '../../lib/api';
import type {OrderRecord} from '../../types';

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export function MyOrdersView({
  orders,
  loading,
  onOrdersUpdated,
}: {
  orders: OrderRecord[];
  loading: boolean;
  onOrdersUpdated: () => void;
}) {
  const {token, user, refreshUser, expireSession, pushToast, setDashboardTab, formatMoney} = useApp();
  const userId = user?.id ?? null;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [autoPoll, setAutoPoll] = useState(true);
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const activeOrderIds = useMemo(
    () => orders.filter((o) => o.status === 'Active' && !o.otp_code).map((o) => o.id),
    [orders],
  );

  useEffect(() => {
    if (!autoPoll || (!token && !userId) || activeOrderIds.length === 0) return;
    const id = setInterval(async () => {
      let updated = false;
      for (const orderId of activeOrderIds.slice(0, 3)) {
        try {
          const res = await apiRequest<{order?: OrderRecord}>(`/api/orders/${encodeURIComponent(orderId)}/refresh`, {
            method: 'POST',
            token,
          });
          if (res.order?.otp_code) {
            updated = true;
            pushToast('success', `OTP received for ${orderId}: ${res.order.otp_code}`);
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            expireSession();
            return;
          }
        }
      }
      if (updated) onOrdersUpdated();
    }, 5000);
    return () => clearInterval(id);
  }, [autoPoll, token, userId, activeOrderIds, onOrdersUpdated, expireSession, pushToast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (
        q &&
        !o.id.toLowerCase().includes(q) &&
        !o.service_name.toLowerCase().includes(q) &&
        !o.country_name.toLowerCase().includes(q) &&
        !(o.phone_number || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, search, statusFilter]);

  const copyValue = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      pushToast('success', `${label} copied.`);
    } catch {
      pushToast('error', `Unable to copy ${label}.`);
    }
  };

  const exportCsv = () => {
    const headers = ['Order ID', 'Service', 'Country', 'Phone', 'OTP', 'Price USD', 'Status', 'Source', 'Created'];
    const rows = filtered.map((o) =>
      [
        o.id,
        o.service_name,
        o.country_name,
        o.phone_number || '',
        o.otp_code || '',
        (o.price_cents / 100).toFixed(2),
        o.status,
        o.order_source || 'web',
        o.created_at,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const blob = new Blob([[headers.map(escapeCsvCell).join(','), ...rows].join('\n')], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rdx-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRefreshOrder = async (orderId: string) => {
    if (!token && !user) return;
    setBusyId(orderId);
    try {
      await apiRequest(`/api/orders/${encodeURIComponent(orderId)}/refresh`, {
        method: 'POST',
        token,
      });
      onOrdersUpdated();
      pushToast('info', 'Order status checked.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to refresh order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResendSms = async (orderId: string) => {
    if (!token && !user) return;
    setBusyId(orderId);
    try {
      await apiRequest(`/api/orders/${encodeURIComponent(orderId)}/resend`, {
        method: 'POST',
        token,
      });
      onOrdersUpdated();
      pushToast('success', 'Requested another SMS from provider.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to request another SMS.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token && !user) return;
    setBusyId(orderId);
    try {
      await apiRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
        token,
      });
      await refreshUser();
      onOrdersUpdated();
      setSelectedOrder(null);
      pushToast('success', `Order ${orderId} cancelled and refunded to your wallet.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="rdx-surface flex flex-col gap-3 rounded-2xl border p-3.5 sm:p-4">
        <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 rdx-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Order ID, service, or number..."
              className="rdx-input w-full rounded-xl py-2 pl-9 pr-3 text-xs sm:pl-10 sm:text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="rdx-surface-muted inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold rdx-heading">
              <input
                type="checkbox"
                checked={autoPoll}
                onChange={(e) => setAutoPoll(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--rdx-accent)]"
              />
              <span>Auto-Poll OTP (5s)</span>
            </label>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={exportCsv}
              className="rdx-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
        <div className="no-scrollbar rdx-surface-muted flex items-center gap-1 overflow-x-auto rounded-xl border p-1">
          {['ALL', 'Active', 'Pending', 'Completed', 'Cancelled', 'Refunded'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 ${
                statusFilter === status
                  ? 'rdx-accent-btn shadow-sm'
                  : 'rdx-muted hover:text-[var(--rdx-text-heading)]'
              }`}
            >
              {status === 'ALL' ? 'All' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Compact Cards */}
      <div className="space-y-2.5 md:hidden">
        {loading ? (
          Array.from({length: 3}).map((_, i) => (
            <div key={i} className="rdx-surface h-24 animate-pulse rounded-2xl border" />
          ))
        ) : filtered.length === 0 ? (
          <div className="rdx-surface rounded-2xl border px-4 py-12 text-center">
            <ListOrdered className="mx-auto h-9 w-9 rdx-muted opacity-40" />
            <p className="rdx-heading mt-2.5 text-sm font-semibold">No orders match your view</p>
            <button
              type="button"
              onClick={() => setDashboardTab('buy')}
              className="rdx-accent-btn mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Buy Virtual Number
            </button>
          </div>
        ) : (
          filtered.map((o) => {
            const eligibleCancel = (o.status === 'Active' || o.status === 'Pending') && !o.otp_code;
            return (
              <div key={o.id} className="rdx-surface rounded-2xl border p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="rdx-accent-text font-mono text-[11px] font-semibold">
                      {o.id} {o.order_source === 'api' ? '· API' : ''}
                    </p>
                    <p className="rdx-heading mt-0.5 truncate text-sm font-bold">
                      <span className="mr-1.5" aria-hidden="true">
                        {o.country_flag}
                      </span>
                      {o.service_name} · {o.country_name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="rdx-heading font-mono text-xs font-bold tabular-nums">
                      {formatMoney(o.price_cents)}
                    </p>
                    <p className="rdx-muted text-[11px] font-semibold">{o.status}</p>
                  </div>
                </div>

                <div className="rdx-surface-muted mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs">
                  <button
                    type="button"
                    onClick={() => o.phone_number && copyValue(o.phone_number, 'Phone number')}
                    className="rdx-heading inline-flex items-center gap-1 font-mono font-semibold"
                  >
                    <span>{o.phone_number || 'Awaiting Number'}</span>
                    {o.phone_number && <Copy className="h-3 w-3 rdx-muted" />}
                  </button>
                  {o.otp_code ? (
                    <button
                      type="button"
                      onClick={() => copyValue(o.otp_code!, 'OTP code')}
                      className="inline-flex items-center gap-1 font-mono font-bold text-emerald-600 dark:text-emerald-400"
                    >
                      <span>{o.otp_code}</span>
                      <Copy className="h-3 w-3" />
                    </button>
                  ) : (
                    <span className="rdx-accent-text font-mono font-semibold">{formatTimeRemaining(o.expires_at)}</span>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(o)}
                    className="rdx-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <Eye className="h-3.5 w-3.5" /> Details
                  </button>
                  {o.status === 'Active' && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => handleRefreshOrder(o.id)}
                      className="rdx-accent-soft inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busyId === o.id ? 'animate-spin' : ''}`} /> Check
                    </button>
                  )}
                  {o.status === 'Completed' && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => handleResendSms(o.id)}
                      className="rdx-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" /> Resend
                    </button>
                  )}
                  {eligibleCancel && (
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => handleCancelOrder(o.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-400/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Orders Table */}
      <div className="rdx-surface hidden overflow-hidden rounded-2xl border md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                <th className="px-4 py-3.5">Order ID</th>
                <th className="px-4 py-3.5">Service</th>
                <th className="px-4 py-3.5">Number</th>
                <th className="px-4 py-3.5">OTP Code</th>
                <th className="px-4 py-3.5 text-right">Price</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Expiry</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="rdx-divider divide-y">
              {loading ? (
                Array.from({length: 4}).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={8} className="px-4 py-4">
                      <div className="rdx-surface-muted h-4 w-full rounded" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-14 text-center">
                    <ListOrdered className="mx-auto h-10 w-10 rdx-muted opacity-40" />
                    <p className="rdx-heading mt-3 text-sm font-semibold">No orders match your view</p>
                    <p className="mt-1 text-xs rdx-muted">
                      Orders purchased from Buy Numbers or via API Connect appear here.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDashboardTab('buy')}
                      className="rdx-accent-btn mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
                    >
                      Buy Virtual Number
                    </button>
                  </td>
                </tr>
              ) : (
                filtered.map((o) => {
                  const eligibleCancel = (o.status === 'Active' || o.status === 'Pending') && !o.otp_code;
                  return (
                    <tr key={o.id} className="transition-colors hover:bg-[var(--rdx-surface-hover)]">
                      <td className="rdx-heading px-4 py-3.5 font-mono text-xs font-semibold whitespace-nowrap">
                        <div>{o.id}</div>
                        <div className="text-[10px] font-normal rdx-muted">
                          {formatDateTime(o.created_at)} {o.order_source === 'api' ? '· API' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="rdx-heading font-medium">{o.service_name}</div>
                        <div className="text-xs rdx-muted">
                          <span className="mr-1" aria-hidden="true">{o.country_flag}</span>
                          {o.country_name}
                        </div>
                      </td>
                      <td className="rdx-heading px-4 py-3.5 font-mono text-xs whitespace-nowrap">
                        {o.phone_number ? (
                          <button
                            type="button"
                            onClick={() => copyValue(o.phone_number!, 'Phone number')}
                            className="inline-flex items-center gap-1.5 hover:text-[var(--rdx-accent-text)]"
                          >
                            <span>{o.phone_number}</span>
                            <Copy className="h-3.5 w-3.5 rdx-muted" />
                          </button>
                        ) : (
                          'Awaiting Number'
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs whitespace-nowrap">
                        {o.otp_code ? (
                          <button
                            type="button"
                            onClick={() => copyValue(o.otp_code!, 'OTP code')}
                            className="inline-flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400"
                          >
                            <span>{o.otp_code}</span>
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <span className="rdx-muted">Waiting...</span>
                        )}
                      </td>
                      <td className="rdx-heading px-4 py-3.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatMoney(o.price_cents)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="rdx-heading text-xs font-semibold">{o.status}</span>
                        {o.refund_status === 'Refunded' && (
                          <span className="ml-1.5 text-xs text-emerald-600 dark:text-emerald-400">(Refunded)</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs rdx-muted whitespace-nowrap tabular-nums">
                        {formatTimeRemaining(o.expires_at)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(o)}
                            className="rdx-btn-secondary rounded-lg p-1.5"
                            title="Order Details"
                            aria-label="Order Details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {o.status === 'Active' && (
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => handleRefreshOrder(o.id)}
                              className="rdx-accent-soft rounded-lg border p-1.5"
                              title="Check for SMS"
                              aria-label="Check for SMS"
                            >
                              <RefreshCw className={`h-4 w-4 ${busyId === o.id ? 'animate-spin' : ''}`} />
                            </button>
                          )}
                          {(o.status === 'Completed' || o.status === 'Active') && o.otp_code && (
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => handleResendSms(o.id)}
                              className="rdx-btn-secondary rounded-lg p-1.5"
                              title="Request Another SMS"
                              aria-label="Request Another SMS"
                            >
                              <MessageSquarePlus className="h-4 w-4" />
                            </button>
                          )}
                          {eligibleCancel && (
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => handleCancelOrder(o.id)}
                              className="rounded-lg border border-red-400/40 bg-red-500/10 p-1.5 text-red-600 dark:text-red-300"
                              title="Cancel & Refund"
                              aria-label="Cancel and Refund"
                            >
                              <XCircle className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]">
          <div className="rdx-surface w-full max-w-lg rounded-2xl border p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="rdx-accent-text font-mono text-xs font-semibold">{selectedOrder.id}</p>
                <h3 className="rdx-heading mt-1 font-display text-lg font-bold">Order Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rdx-btn-secondary rounded-lg px-2.5 py-1 text-xs font-semibold"
              >
                Close
              </button>
            </div>

            <div className="rdx-surface-muted mt-4 space-y-2.5 rounded-xl border p-3.5 text-xs sm:mt-5 sm:space-y-3 sm:p-4 sm:text-sm">
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Service</span>
                <span className="rdx-heading font-semibold">{selectedOrder.service_name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Country</span>
                <span className="rdx-heading font-semibold">
                  {selectedOrder.country_flag} {selectedOrder.country_name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Assigned Number</span>
                <button
                  type="button"
                  onClick={() => selectedOrder.phone_number && copyValue(selectedOrder.phone_number, 'Phone number')}
                  className="rdx-heading inline-flex items-center gap-1.5 font-mono font-semibold"
                >
                  <span>{selectedOrder.phone_number || 'Not Assigned'}</span>
                  {selectedOrder.phone_number && <Copy className="h-3.5 w-3.5 rdx-muted" />}
                </button>
              </div>
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Verification Code</span>
                {selectedOrder.otp_code ? (
                  <button
                    type="button"
                    onClick={() => copyValue(selectedOrder.otp_code!, 'OTP code')}
                    className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-600 dark:text-emerald-400"
                  >
                    <span>{selectedOrder.otp_code}</span>
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <span className="rdx-accent-text font-mono font-semibold">Waiting for SMS...</span>
                )}
              </div>
              {selectedOrder.sms_text && (
                <div className="border-t rdx-border pt-2.5">
                  <p className="text-xs rdx-muted">Full SMS Text</p>
                  <p className="rdx-surface mt-1 rounded-lg border p-2.5 font-mono text-xs rdx-heading">
                    {selectedOrder.sms_text}
                  </p>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Price</span>
                <span className="rdx-heading font-mono font-semibold tabular-nums">
                  {formatMoney(selectedOrder.price_cents)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Status / Refund</span>
                <span className="rdx-heading font-semibold">
                  {selectedOrder.status} · Refund: {selectedOrder.refund_status}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Source</span>
                <span className="rdx-heading font-mono text-xs uppercase">{selectedOrder.order_source || 'web'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Purchased</span>
                <span className="rdx-muted font-mono text-xs">{formatDateTime(selectedOrder.created_at)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="rdx-muted">Expiry</span>
                <span className="rdx-muted font-mono text-xs">{formatDateTime(selectedOrder.expires_at)}</span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              {(selectedOrder.status === 'Active' || selectedOrder.status === 'Pending') && !selectedOrder.otp_code && (
                <button
                  type="button"
                  onClick={() => handleCancelOrder(selectedOrder.id)}
                  className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-300"
                >
                  Cancel & Refund
                </button>
              )}
              {selectedOrder.otp_code && (
                <button
                  type="button"
                  onClick={() => handleResendSms(selectedOrder.id)}
                  className="rdx-accent-soft rounded-xl border px-4 py-2 text-xs font-semibold"
                >
                  Request Another SMS
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rdx-accent-btn rounded-xl px-5 py-2 text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
