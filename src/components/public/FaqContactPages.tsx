import React, {useState} from 'react';
import {ChevronDown, Mail, MessageCircle, Radio, Send, ShieldCheck, CheckCircle2, Youtube} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest} from '../../lib/api';

const FAQS = [
  {
    q: 'What is RDX OTP PANEL?',
    a: 'RDX OTP PANEL by GHUFRAN KING DIGITAL is a live digital verification platform offering virtual SMS numbers, Developer API Connect, order management, and wallet billing in one unified customer workspace.',
  },
  {
    q: 'How do I create an account?',
    a: 'Use the Get Started button in the navigation bar to sign up with Google or fill out your Full Name, Username, Email, and Password. Your customer dashboard is active immediately.',
  },
  {
    q: 'How do I add wallet balance?',
    a: 'Inside your dashboard, open Deposit, choose an available payment method, complete the transfer according to the instructions, enter your Transaction Reference, and attach your payment receipt screenshot.',
  },
  {
    q: 'How do I purchase a service?',
    a: 'Navigate to Buy Numbers or the Pricing directory, select an available country and supported platform, review the price and stock count, and confirm the order using your wallet balance.',
  },
  {
    q: 'How do I track orders?',
    a: 'Open My Orders to inspect Order ID, service, country, assigned number, price, expiry timer, and status. Auto-poll checks incoming OTP codes every 5 seconds.',
  },
  {
    q: 'How do refunds work?',
    a: 'Eligible active or pending orders that have not received a verification message can be cancelled directly from My Orders, returning the full order amount back to your wallet.',
  },
  {
    q: 'How can I contact support?',
    a: 'Registered users can open and track Support Tickets inside the dashboard. You can also reach our support team directly via WhatsApp at +92 311 3106280 or through the Contact page form.',
  },
];

export function FaqPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const {navigate} = useApp();

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="text-center">
        <p className="rdx-accent-text text-sm font-semibold">Help Center</p>
        <h1 className="rdx-heading mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Frequently Asked Questions
        </h1>
        <p className="mt-3 text-base rdx-muted">
          Everything you need to know about accounts, wallet deposits, order tracking, and refunds.
        </p>
      </div>

      <div className="rdx-surface rdx-divider mt-10 divide-y rounded-2xl border">
        {FAQS.map((item, idx) => {
          const open = openIndex === idx;
          return (
            <div key={item.q} className="px-6 py-5">
              <button
                type="button"
                onClick={() => setOpenIndex(open ? null : idx)}
                aria-expanded={open}
                className="rdx-heading flex w-full items-center justify-between gap-4 text-left font-display text-base font-semibold"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 rdx-muted transition-transform duration-150 ${
                    open ? 'rotate-180 rdx-accent-text' : ''
                  }`}
                />
              </button>
              {open && <p className="mt-3 text-sm leading-relaxed rdx-muted">{item.a}</p>}
            </div>
          );
        })}
      </div>

      <div className="rdx-accent-soft mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border p-6 sm:flex-row">
        <div>
          <h2 className="rdx-heading font-display text-lg font-bold">Still have questions?</h2>
          <p className="mt-1 text-sm rdx-muted">Our support team is available via ticket, email, and WhatsApp.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/contact')}
          className="rdx-accent-btn rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap"
        >
          Contact Support
        </button>
      </div>
    </div>
  );
}

export function ContactPage() {
  const {bootstrap, pushToast, navigate, user} = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const whatsapp = bootstrap?.settings.support_whatsapp || '+92 311 3106280';
  const supportEmail = bootstrap?.settings.support_email || 'ghufranking43@gmail.com';
  const whatsappChannelUrl = bootstrap?.settings.whatsapp_channel_url?.trim() || '';
  const safeWhatsappChannelUrl = whatsappChannelUrl.startsWith('https://') ? whatsappChannelUrl : '';
  const youtubeChannelUrl = bootstrap?.settings.youtube_channel_url?.trim() || '';
  const safeYoutubeUrl = youtubeChannelUrl.startsWith('https://') ? youtubeChannelUrl : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/public/contact', {
        method: 'POST',
        body: {name, email, subject, message},
      });
      setSent(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
      pushToast('success', 'Your support message has been submitted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <p className="rdx-accent-text text-sm font-semibold">Support Center</p>
        <h1 className="rdx-heading mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Need Help? We&apos;re Here for You!
        </h1>
        <p className="mt-3 text-base rdx-muted">
          Reach our support specialists directly on WhatsApp, email, or your customer ticket desk.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <a
            href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rdx-surface flex items-start gap-4 rounded-2xl border p-5 transition-colors hover:border-[var(--rdx-accent)]"
          >
            <div className="rdx-accent-soft flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="rdx-heading font-display text-base font-bold">WhatsApp Support</h2>
              <p className="rdx-accent-text mt-1 font-mono text-sm font-semibold tabular-nums">{whatsapp}</p>
              <p className="mt-1 text-xs rdx-muted">Direct chat for payment and order inquiries</p>
            </div>
          </a>

          <a
            href={`mailto:${supportEmail}`}
            className="rdx-surface flex items-start gap-4 rounded-2xl border p-5 transition-colors hover:border-[var(--rdx-accent)]"
          >
            <div className="rdx-accent-soft flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="rdx-heading font-display text-base font-bold">Email Support</h2>
              <p className="rdx-accent-text mt-1 text-sm font-semibold">{supportEmail}</p>
              <p className="mt-1 text-xs rdx-muted">Account assistance and compliance requests</p>
            </div>
          </a>

          {safeWhatsappChannelUrl && (
            <a
              href={safeWhatsappChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rdx-surface flex items-start gap-4 rounded-2xl border p-5 transition-colors hover:border-emerald-500"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-600">
                <Radio className="h-5 w-5" />
              </div>
              <div>
                <h2 className="rdx-heading font-display text-base font-bold">WhatsApp Channel</h2>
                <p className="mt-1 text-xs rdx-muted">Join for live stock updates, offers, and announcements</p>
              </div>
            </a>
          )}

          {safeYoutubeUrl && (
            <a
              href={safeYoutubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rdx-surface flex items-start gap-4 rounded-2xl border p-5 transition-colors hover:border-red-500"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-600">
                <Youtube className="h-5 w-5" />
              </div>
              <div>
                <h2 className="rdx-heading font-display text-base font-bold">YouTube Channel</h2>
                <p className="mt-1 text-xs rdx-muted">Watch tutorials, guides, and platform updates</p>
              </div>
            </a>
          )}

          <div className="rdx-surface rounded-2xl border p-5">
            <h2 className="rdx-heading font-display text-base font-bold">Customer Support Tickets</h2>
            <p className="mt-1.5 text-sm rdx-muted">
              Already registered? Open a tracked support ticket inside your dashboard for faster order-linked replies.
            </p>
            <button
              type="button"
              onClick={() => navigate(user ? '/dashboard' : '/login', {tab: 'tickets'})}
              className="rdx-accent-btn mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <span>{user ? 'Open Support Tickets' : 'Sign In to Open Ticket'}</span>
            </button>
          </div>
        </div>

        <div className="rdx-surface rounded-2xl border p-6 sm:p-8 lg:col-span-7">
          {sent ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="h-12 w-12 text-emerald-500" />
              <h3 className="rdx-heading mt-4 font-display text-xl font-bold">Message Received</h3>
              <p className="mt-2 max-w-md text-sm rdx-muted">
                Thank you for contacting RDX OTP PANEL. Our team will respond to your email address shortly.
              </p>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="rdx-btn-secondary mt-6 rounded-xl px-4 py-2 text-sm font-semibold"
              >
                Send Another Inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="rdx-heading font-display text-xl font-bold">Send a Message</h2>
              {error && (
                <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold rdx-heading">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold rdx-heading">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Subject</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="How can we help?"
                  className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold rdx-heading">Message</label>
                <textarea
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your question or order details..."
                  className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="rdx-accent-btn inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? 'Sending...' : 'Submit Message'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function LegalPage({doc}: {doc: 'terms' | 'privacy' | 'refund'}) {
  const {navigate} = useApp();
  const titles = {
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
    refund: 'Refund Policy',
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rdx-surface rounded-2xl border p-8 sm:p-10">
        <div className="rdx-accent-text flex items-center gap-2 text-xs font-semibold">
          <ShieldCheck className="h-4 w-4" />
          <span>RDX OTP PANEL · GHUFRAN KING DIGITAL</span>
        </div>
        <h1 className="rdx-heading mt-3 font-display text-3xl font-extrabold">{titles[doc]}</h1>
        <p className="mt-2 text-xs rdx-muted">Effective Date: January 1, 2026</p>

        <div className="mt-8 space-y-5 text-sm leading-relaxed rdx-muted">
          {doc === 'terms' && (
            <>
              <p>
                By registering an account or purchasing services on RDX OTP PANEL, operated by GHUFRAN KING DIGITAL, you
                agree to use all virtual SMS numbers and Developer API Connect tools strictly for lawful digital
                verification and privacy protection.
              </p>
              <p>
                Customers are responsible for maintaining the confidentiality of their account credentials and active
                sessions. Automated abuse, spam transmission, or unauthorized interference with third-party platforms is
                strictly prohibited.
              </p>
              <p>
                Service availability and per-activation pricing are dynamically synchronized with authorized provider
                inventory. Zero-stock routes appear as Currently Unavailable until restocked.
              </p>
            </>
          )}
          {doc === 'privacy' && (
            <>
              <p>
                RDX OTP PANEL collects only the account information necessary to authenticate you, process wallet
                transactions, and deliver active verification orders (Full Name, Username, Email, and encrypted security
                metadata).
              </p>
              <p>
                Passwords are stored exclusively using salted cryptographic hashing and Developer API keys are stored
                only as irreversible hashes. Access to orders, deposits, API settings, support tickets, and
                notifications is strictly isolated per authenticated user account.
              </p>
              <p>
                You may revoke or regenerate your Developer API key, review active sessions, and update your security
                preferences at any time from your dashboard Settings.
              </p>
            </>
          )}
          {doc === 'refund' && (
            <>
              <p>
                Wallet deposits approved into your RDX OTP PANEL balance are intended for platform service orders.
                Pending deposit requests that are rejected do not affect your wallet balance.
              </p>
              <p>
                When you purchase a virtual number order and cancel it while active/pending before any verification code
                is received, the full purchase amount is automatically refunded to your RDX OTP PANEL wallet balance.
              </p>
              <p>
                Completed orders where a verification message was delivered are non-refundable. If you encounter a
                billing discrepancy, open a Support Ticket with your Order ID or Transaction Reference.
              </p>
            </>
          )}
        </div>

        <div className="mt-8 border-t rdx-border pt-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="rdx-accent-text text-sm font-semibold hover:underline"
          >
            ← Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
