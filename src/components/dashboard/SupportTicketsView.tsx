import React, {useState} from 'react';
import {Headphones, Loader2, Mail, MessageCircle, Plus, Radio, Send, Youtube} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, formatDateTime} from '../../lib/api';
import type {SupportTicket} from '../../types';

export function SupportTicketsView({
  tickets,
  loading,
  onTicketsUpdated,
}: {
  tickets: SupportTicket[];
  loading: boolean;
  onTicketsUpdated: () => void;
}) {
  const {bootstrap, token, user, pushToast} = useApp();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Orders & Numbers');
  const [priority, setPriority] = useState('Normal');
  const [message, setMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);

  const whatsapp = bootstrap?.settings.support_whatsapp || '+92 311 3106280';
  const supportEmail = bootstrap?.settings.support_email || 'ghufranking43@gmail.com';
  const whatsappChannelUrl = bootstrap?.settings.whatsapp_channel_url?.trim() || '';
  const safeWhatsappChannelUrl = whatsappChannelUrl.startsWith('https://') ? whatsappChannelUrl : '';
  const youtubeChannelUrl = bootstrap?.settings.youtube_channel_url?.trim() || '';
  const safeYoutubeUrl = youtubeChannelUrl.startsWith('https://') ? youtubeChannelUrl : '';
  const activeTicket = tickets.find((t) => t.id === activeTicketId) || tickets[0] || null;

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token && !user) return;
    setCreating(true);
    try {
      const res = await apiRequest<{ticketId: string}>('/api/tickets', {
        method: 'POST',
        token,
        body: {subject, category, priority, message},
      });
      setSubject('');
      setMessage('');
      onTicketsUpdated();
      setActiveTicketId(res.ticketId);
      pushToast('success', `Support ticket ${res.ticketId} opened.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to create ticket.');
    } finally {
      setCreating(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!token && !user) || !activeTicket || !replyText.trim()) return;
    setReplying(true);
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(activeTicket.id)}/reply`, {
        method: 'POST',
        token,
        body: {message: replyText},
      });
      setReplyText('');
      onTicketsUpdated();
      pushToast('success', 'Reply posted to support ticket.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setReplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rdx-surface flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <h2 className="rdx-heading font-display text-xl font-bold">Need Help? We&apos;re Here for You!</h2>
          <p className="mt-1 text-sm rdx-muted">
            Create a tracked support ticket below or connect directly on WhatsApp or Email.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <a
            href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rdx-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <MessageCircle className="h-4 w-4 rdx-accent-text" />
            <span className="tabular-nums">{whatsapp}</span>
          </a>
          <a
            href={`mailto:${supportEmail}`}
            className="rdx-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <Mail className="h-4 w-4 rdx-accent-text" />
            <span>{supportEmail}</span>
          </a>
          {safeWhatsappChannelUrl && (
            <a
              href={safeWhatsappChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rdx-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Radio className="h-4 w-4 text-emerald-500" />
              <span>WhatsApp Channel</span>
            </a>
          )}
          {safeYoutubeUrl && (
            <a
              href={safeYoutubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rdx-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Youtube className="h-4 w-4 text-red-500" />
              <span>YouTube Channel</span>
            </a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-5">
          <h3 className="rdx-heading font-display text-base font-bold">Create Support Ticket</h3>
          <form onSubmit={handleCreateTicket} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold rdx-heading">Subject</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your issue"
                className="rdx-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold rdx-heading">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rdx-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                >
                  <option>Orders & Numbers</option>
                  <option>Wallet & Deposits</option>
                  <option>API Connect</option>
                  <option>Account Security</option>
                  <option>General</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="rdx-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                >
                  <option>Normal</option>
                  <option>High</option>
                  <option>Urgent</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold rdx-heading">Message</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Include Order ID or Deposit ID if applicable..."
                className="rdx-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="rdx-accent-btn flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{creating ? 'Submitting...' : 'Open Support Ticket'}</span>
            </button>
          </form>
        </div>

        <div className="rdx-surface rounded-2xl border p-5 sm:p-6 lg:col-span-7">
          <h3 className="rdx-heading font-display text-base font-bold">Your Support Tickets</h3>
          {loading ? (
            <div className="rdx-surface-muted mt-4 h-36 animate-pulse rounded-xl" />
          ) : tickets.length === 0 ? (
            <div className="py-14 text-center">
              <Headphones className="mx-auto h-10 w-10 rdx-muted opacity-40" />
              <p className="rdx-heading mt-3 text-sm font-semibold">No support tickets yet</p>
              <p className="mt-1 text-xs rdx-muted">Use the form to open a ticket with our support team.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              <div className="flex flex-wrap gap-2">
                {tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTicketId(t.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                      activeTicket?.id === t.id ? 'rdx-accent-soft font-semibold' : 'rdx-btn-secondary'
                    }`}
                  >
                    <span className="font-mono font-semibold">{t.id}</span> · <span>{t.status}</span>
                    <p className="mt-0.5 max-w-[180px] truncate font-medium">{t.subject}</p>
                  </button>
                ))}
              </div>

              {activeTicket && (
                <div className="rdx-surface-muted rounded-xl border p-4">
                  <div className="border-b rdx-border pb-3">
                    <p className="rdx-heading font-display text-sm font-bold">{activeTicket.subject}</p>
                    <p className="mt-0.5 text-xs rdx-muted">
                      {activeTicket.category} · Priority: {activeTicket.priority} · Status: {activeTicket.status}
                    </p>
                  </div>

                  <div className="mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
                    {activeTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-3 text-sm ${
                          m.sender_role === 'support' ? 'rdx-accent-soft' : 'rdx-surface'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs rdx-muted">
                          <span className="rdx-heading font-semibold">{m.sender_name}</span>
                          <span className="font-mono">{formatDateTime(m.created_at)}</span>
                        </div>
                        <p className="rdx-heading mt-1.5 whitespace-pre-wrap text-sm">{m.message}</p>
                      </div>
                    ))}
                  </div>

                  {activeTicket.status !== 'Closed' && (
                    <form onSubmit={handleReply} className="mt-4 flex gap-2">
                      <input
                        type="text"
                        required
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a reply..."
                        className="rdx-input flex-1 rounded-xl px-3.5 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={replying}
                        className="rdx-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Reply</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
