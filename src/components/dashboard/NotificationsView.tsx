import {useMemo, useState} from 'react';
import {Bell, CheckCheck} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, ApiError, formatDateTime} from '../../lib/api';
import type {AppNotification} from '../../types';

export function NotificationsView({
  notifications,
  loading,
  onUpdated,
}: {
  notifications: AppNotification[];
  loading: boolean;
  onUpdated: () => void;
}) {
  const {token, user, expireSession, pushToast} = useApp();
  const [filter, setFilter] = useState<'all' | AppNotification['category']>('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return notifications;
    return notifications.filter((n) => n.category === filter);
  }, [notifications, filter]);

  const markRead = async (id: number) => {
    if (!token && !user) return;
    try {
      await apiRequest(`/api/notifications/${id}/read`, {method: 'POST', token});
      onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) expireSession();
    }
  };

  const markAllRead = async () => {
    if (!token && !user) return;
    try {
      await apiRequest('/api/notifications/read-all', {method: 'POST', token});
      onUpdated();
      pushToast('info', 'All notifications marked as read.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) expireSession();
    }
  };

  return (
    <div className="space-y-4">
      <div className="rdx-surface flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center">
        <div className="rdx-surface-muted flex flex-wrap items-center gap-1 rounded-xl border p-1">
          {(['all', 'order', 'payment', 'announcement', 'support', 'security'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                filter === cat
                  ? 'rdx-accent-btn shadow-sm'
                  : 'rdx-muted hover:text-[var(--rdx-text-heading)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={markAllRead}
          className="rdx-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
        >
          <CheckCheck className="h-4 w-4 rdx-accent-text" />
          <span>Mark All Read</span>
        </button>
      </div>

      <div className="rdx-surface rounded-2xl border overflow-hidden">
        {loading ? (
          <div className="p-6">
            <div className="rdx-surface-muted h-20 animate-pulse rounded-xl" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Bell className="mx-auto h-10 w-10 rdx-muted opacity-40" />
            <p className="rdx-heading mt-3 text-sm font-semibold">No notifications in this category</p>
            <p className="mt-1 text-xs rdx-muted">Order, payment, security, and support alerts appear here.</p>
          </div>
        ) : (
          <div className="rdx-divider divide-y">
            {filtered.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-4 px-5 py-4 ${
                  n.is_read === 0 ? 'bg-[var(--rdx-accent-soft)]' : ''
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs rdx-muted">
                    <span className="rdx-accent-text font-semibold capitalize">{n.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatDateTime(n.created_at)}</span>
                    {n.is_read === 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="rdx-heading font-semibold">Unread</span>
                      </>
                    )}
                  </div>
                  <p className="rdx-heading mt-1 font-display text-sm font-bold">{n.title}</p>
                  <p className="mt-0.5 text-sm rdx-muted">{n.message}</p>
                </div>

                {n.is_read === 0 && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="rdx-btn-secondary shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
