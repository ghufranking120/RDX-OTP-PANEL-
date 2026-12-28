import React, {useState} from 'react';
import {Check, Code2, Copy, KeyRound, Loader2, RefreshCw, ShieldCheck, Trash2, Webhook} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {apiRequest, formatDateTime} from '../../lib/api';

type SnippetLang = 'curl' | 'node' | 'python';

export function ApiConnectView() {
  const {token, user, refreshUser, pushToast} = useApp();
  const [freshApiKey, setFreshApiKey] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(user?.webhook_url || '');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [snippetLang, setSnippetLang] = useState<SnippetLang>('curl');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.com';
  const sampleKey = freshApiKey || (user?.api_key_prefix ? `${user.api_key_prefix}••••••••` : 'YOUR_API_KEY');

  const copyText = async (id: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      pushToast('success', `${label} copied to clipboard.`);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      pushToast('error', 'Unable to copy to clipboard.');
    }
  };

  const handleGenerateKey = async () => {
    if (!token && !user) return;
    setGenerating(true);
    try {
      const res = await apiRequest<{apiKey: string; prefix: string; createdAt: string}>('/api/developer/api-key', {
        method: 'POST',
        token,
      });
      setFreshApiKey(res.apiKey);
      await refreshUser();
      pushToast('success', 'New API key generated. Copy and store it securely now.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to generate API key.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevokeKey = async () => {
    if (!token && !user) return;
    setRevoking(true);
    try {
      await apiRequest('/api/developer/api-key', {method: 'DELETE', token});
      setFreshApiKey(null);
      await refreshUser();
      pushToast('info', 'API key revoked immediately.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to revoke API key.');
    } finally {
      setRevoking(false);
    }
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token && !user) return;
    setSavingWebhook(true);
    try {
      await apiRequest('/api/developer/webhook', {
        method: 'PATCH',
        token,
        body: {webhookUrl: webhookUrl.trim()},
      });
      await refreshUser();
      pushToast('success', webhookUrl.trim() ? 'HTTPS webhook URL saved.' : 'Webhook URL cleared.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save webhook URL.');
    } finally {
      setSavingWebhook(false);
    }
  };

  const snippets: Record<SnippetLang, {balance: string; order: string; check: string}> = {
    curl: {
      balance: `curl -H "X-API-Key: ${sampleKey}" "${origin}/api/v1/balance"`,
      order: `curl -X POST "${origin}/api/v1/order" \\\n  -H "X-API-Key: ${sampleKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"countryCode":"US","serviceSlug":"whatsapp"}'`,
      check: `curl -H "X-API-Key: ${sampleKey}" "${origin}/api/v1/order/ORD-XXXXXX"`,
    },
    node: {
      balance: `const res = await fetch("${origin}/api/v1/balance", {\n  headers: { "X-API-Key": "${sampleKey}" }\n});\nconsole.log(await res.json());`,
      order: `const res = await fetch("${origin}/api/v1/order", {\n  method: "POST",\n  headers: {\n    "X-API-Key": "${sampleKey}",\n    "Content-Type": "application/json"\n  },\n  body: JSON.stringify({ countryCode: "US", serviceSlug: "whatsapp" })\n});\nconsole.log(await res.json());`,
      check: `const res = await fetch("${origin}/api/v1/order/ORD-XXXXXX", {\n  headers: { "X-API-Key": "${sampleKey}" }\n});\nconsole.log(await res.json());`,
    },
    python: {
      balance: `import requests\nr = requests.get("${origin}/api/v1/balance", headers={"X-API-Key": "${sampleKey}"})\nprint(r.json())`,
      order: `import requests\nr = requests.post(\n    "${origin}/api/v1/order",\n    headers={"X-API-Key": "${sampleKey}"},\n    json={"countryCode": "US", "serviceSlug": "whatsapp"}\n)\nprint(r.json())`,
      check: `import requests\nr = requests.get("${origin}/api/v1/order/ORD-XXXXXX", headers={"X-API-Key": "${sampleKey}"})\nprint(r.json())`,
    },
  };

  return (
    <div className="space-y-6">
      <div className="rdx-sidebar rounded-2xl border p-6 text-white">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-300">
              <Code2 className="h-4 w-4" />
              <span>REST API v1 & Webhooks</span>
            </div>
            <h2 className="mt-2 font-display text-xl font-bold sm:text-2xl">API Connect</h2>
            <p className="mt-1 max-w-2xl text-xs text-slate-300 sm:text-sm">
              Integrate RDX OTP PANEL directly into your apps, Telegram bots, or automation workflows. Authenticate
              requests with your personal <code className="font-mono text-blue-300">X-API-Key</code> header.
            </p>
          </div>
          <div className="rdx-sidebar-card rounded-xl border px-4 py-3 text-xs">
            <p className="text-[var(--rdx-sidebar-muted)]">Base Endpoint</p>
            <p className="mt-0.5 font-mono font-semibold text-white">{origin}/api/v1</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rdx-surface rounded-2xl border p-6 lg:col-span-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 rdx-accent-text" />
            <h3 className="rdx-heading font-display text-base font-bold">Your API Key</h3>
          </div>
          <p className="mt-1 text-xs rdx-muted">
            Keys are hashed securely on the server. Full keys are shown only once right after generation.
          </p>

          {freshApiKey && (
            <div className="mt-4 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-4">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                Copy your new API key now — it won&apos;t be displayed in full again:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="rdx-surface rdx-heading flex-1 overflow-x-auto rounded-lg border px-3 py-2 font-mono text-xs font-semibold">
                  {freshApiKey}
                </code>
                <button
                  type="button"
                  onClick={() => copyText('fresh-key', freshApiKey, 'API key')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  {copiedId === 'fresh-key' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Copy</span>
                </button>
              </div>
            </div>
          )}

          <div className="rdx-surface-muted mt-4 rounded-xl border p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="rdx-muted">Key Status</span>
              <span
                className={`font-semibold ${
                  user?.api_key_prefix ? 'text-emerald-600 dark:text-emerald-400' : 'rdx-muted'
                }`}
              >
                {user?.api_key_prefix ? 'Active' : 'Not Generated'}
              </span>
            </div>
            {user?.api_key_prefix && (
              <>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="rdx-muted">Prefix</span>
                  <span className="rdx-heading font-mono font-semibold">{user.api_key_prefix}••••••••</span>
                </div>
                {user.api_key_created_at && (
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="rdx-muted">Created</span>
                    <span className="rdx-muted font-mono">{formatDateTime(user.api_key_created_at)}</span>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateKey}
              className="rdx-accent-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
            >
              {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>{user?.api_key_prefix ? 'Regenerate API Key' : 'Generate API Key'}</span>
            </button>
            {user?.api_key_prefix && (
              <button
                type="button"
                disabled={revoking}
                onClick={handleRevokeKey}
                className="inline-flex items-center gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-500/20 disabled:opacity-60 dark:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Revoke</span>
              </button>
            )}
          </div>
        </div>

        <div className="rdx-surface rounded-2xl border p-6 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Webhook className="h-5 w-5 rdx-accent-text" />
            <h3 className="rdx-heading font-display text-base font-bold">OTP Webhook Callback</h3>
          </div>
          <p className="mt-1 text-xs rdx-muted">
            Receive an instant HTTPS POST request whenever an OTP arrives for your orders (web or API).
          </p>

          <form onSubmit={handleSaveWebhook} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold rdx-heading">Webhook URL (HTTPS only)</label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-server.com/webhooks/rdx-otp"
                className="rdx-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 font-mono text-xs sm:text-sm"
              />
            </div>

            <div className="rdx-surface-muted rounded-xl border p-3.5">
              <p className="text-[11px] font-semibold rdx-muted">Example JSON Payload</p>
              <pre className="rdx-heading mt-1.5 overflow-x-auto font-mono text-[11px] leading-relaxed">
{`{
  "event": "otp.received",
  "orderId": "ORD-123456",
  "phoneNumber": "+15551234567",
  "otpCode": "482910",
  "smsText": "Your verification code is 482910"
}`}
              </pre>
            </div>

            <button
              type="submit"
              disabled={savingWebhook}
              className="rdx-accent-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
            >
              {savingWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              <span>Save Webhook</span>
            </button>
          </form>
        </div>
      </div>

      <div className="rdx-surface rounded-2xl border p-6">
        <h3 className="rdx-heading font-display text-base font-bold">Available Endpoints</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="rdx-surface-muted border-b rdx-border text-xs font-semibold rdx-muted">
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="rdx-divider divide-y">
              {[
                {method: 'GET', path: '/api/v1/balance', desc: 'Get your current wallet balance in USD & cents.'},
                {method: 'GET', path: '/api/v1/countries', desc: 'List enabled countries with codes and dial prefixes.'},
                {method: 'GET', path: '/api/v1/services', desc: 'List enabled SMS verification services and slugs.'},
                {method: 'GET', path: '/api/v1/prices', desc: 'Live inventory prices and available stock counts.'},
                {method: 'POST', path: '/api/v1/order', desc: 'Purchase a virtual number via inventoryId or countryCode + serviceSlug.'},
                {method: 'GET', path: '/api/v1/order/:id', desc: 'Poll order status, phone number, OTP code, and full SMS text.'},
                {method: 'POST', path: '/api/v1/order/:id/cancel', desc: 'Cancel an active order without OTP and refund wallet.'},
              ].map((ep) => (
                <tr key={ep.path}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                        ep.method === 'POST'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'rdx-accent-soft border'
                      }`}
                    >
                      {ep.method}
                    </span>
                  </td>
                  <td className="rdx-heading px-4 py-3 font-mono text-xs font-semibold whitespace-nowrap">
                    {ep.path}
                  </td>
                  <td className="rdx-muted px-4 py-3">{ep.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rdx-surface rounded-2xl border p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="rdx-heading font-display text-base font-bold">Quick Start Code</h3>
          <div className="rdx-surface-muted flex items-center gap-1 rounded-xl border p-1">
            {(['curl', 'node', 'python'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setSnippetLang(lang)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  snippetLang === lang ? 'rdx-accent-btn shadow-sm' : 'rdx-muted'
                }`}
              >
                {lang === 'node' ? 'Node.js' : lang === 'curl' ? 'cURL' : 'Python'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {[
            {id: 'bal', title: '1. Check Balance', code: snippets[snippetLang].balance},
            {id: 'ord', title: '2. Order Virtual Number', code: snippets[snippetLang].order},
            {id: 'chk', title: '3. Poll OTP Status', code: snippets[snippetLang].check},
          ].map((block) => (
            <div key={block.id} className="overflow-hidden rounded-xl border border-slate-800 bg-[#081224]">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2 text-xs text-slate-300">
                <span className="font-semibold">{block.title}</span>
                <button
                  type="button"
                  onClick={() => copyText(block.id, block.code, block.title)}
                  className="inline-flex items-center gap-1 text-blue-300 hover:text-white"
                >
                  {copiedId === block.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedId === block.id ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-blue-100">{block.code}</pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
