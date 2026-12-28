import net from 'net';
import {db} from './db.ts';

export interface ProviderStatus {
  sms: boolean;
  paymentGateway: boolean;
  primaryProviderName: string;
}

export type SmsProtocol = 'sms_activate' | 'fivesim' | 'smspool' | 'rest_bearer' | 'query_api';

export interface SmsProviderRecord {
  id: number;
  name: string;
  protocol: SmsProtocol;
  base_url: string;
  api_key: string;
  profit_margin_percent: number;
  is_primary: number;
  enabled: number;
  last_balance: string;
  last_status: string;
  last_tested_at: string | null;
}

interface PaymentGatewayRow {
  gateway_name: string;
  checkout_url: string;
  api_key: string;
  webhook_secret: string;
  min_amount_cents: number;
  enabled: number;
}

export function isAllowedExternalUrl(rawUrl: string | undefined): URL | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    if (net.isIP(host)) {
      if (
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('127.') ||
        host.startsWith('169.254.') ||
        host.startsWith('0.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function resolveActiveSmsProvider(preferredId?: number | null): {
  id: number | null;
  name: string;
  protocol: SmsProtocol;
  baseUrl: URL | null;
  apiKey: string;
  profitMarginPercent: number;
} {
  // 1. Specific provider requested (e.g., for polling/cancelling an existing order)
  if (preferredId && preferredId > 0) {
    const specific = db
      .prepare('SELECT * FROM sms_providers WHERE id = ? LIMIT 1')
      .get(preferredId) as SmsProviderRecord | undefined;
    if (specific && specific.base_url && specific.api_key) {
      const url = isAllowedExternalUrl(specific.base_url);
      if (url) {
        return {
          id: specific.id,
          name: specific.name,
          protocol: normalizeProtocol(specific.protocol),
          baseUrl: url,
          apiKey: specific.api_key.trim(),
          profitMarginPercent: specific.profit_margin_percent || 25,
        };
      }
    }
  }

  // 2. Primary enabled provider from Admin Panel (sms_providers table)
  const primary = db
    .prepare(
      `SELECT * FROM sms_providers
       WHERE enabled = 1 AND trim(base_url) != '' AND trim(api_key) != ''
       ORDER BY is_primary DESC, id ASC LIMIT 1`,
    )
    .get() as SmsProviderRecord | undefined;

  if (primary) {
    const url = isAllowedExternalUrl(primary.base_url);
    if (url) {
      return {
        id: primary.id,
        name: primary.name,
        protocol: normalizeProtocol(primary.protocol),
        baseUrl: url,
        apiKey: primary.api_key.trim(),
        profitMarginPercent: primary.profit_margin_percent || 25,
      };
    }
  }

  // 3. Fallback to server environment variables
  const envUrl = isAllowedExternalUrl(process.env.SMS_PROVIDER_BASE_URL);
  const envKey = (process.env.SMS_PROVIDER_API_KEY || '').trim();
  const envMode = process.env.SMS_PROVIDER_AUTH_MODE;
  if (envUrl && envKey.length > 0) {
    return {
      id: null,
      name: 'Environment SMS Provider',
      protocol: normalizeProtocol(envMode || 'sms_activate'),
      baseUrl: envUrl,
      apiKey: envKey,
      profitMarginPercent: 25,
    };
  }

  return {
    id: null,
    name: '',
    protocol: 'sms_activate',
    baseUrl: null,
    apiKey: '',
    profitMarginPercent: 25,
  };
}

function normalizeProtocol(raw: string): SmsProtocol {
  if (raw === 'fivesim' || raw === 'smspool' || raw === 'rest_bearer' || raw === 'query_api') return raw;
  return 'sms_activate';
}

export function getPaymentGatewayRuntimeConfig(): {
  configured: boolean;
  gatewayName: string;
  checkoutUrl: URL | null;
  apiKey: string;
  webhookSecret: string;
  minAmountCents: number;
} {
  const envSecret = (process.env.PAYMENT_GATEWAY_SECRET || '').trim();
  const envCheckout = isAllowedExternalUrl(process.env.PAYMENT_GATEWAY_CHECKOUT_URL);
  const envKey = (process.env.PAYMENT_GATEWAY_API_KEY || '').trim();

  if (envSecret && envCheckout && envKey) {
    return {
      configured: true,
      gatewayName: 'Environment Payment Gateway',
      checkoutUrl: envCheckout,
      apiKey: envKey,
      webhookSecret: envSecret,
      minAmountCents: 200,
    };
  }

  const row = db
    .prepare(
      'SELECT gateway_name, checkout_url, api_key, webhook_secret, min_amount_cents, enabled FROM payment_gateway_config WHERE id = 1',
    )
    .get() as PaymentGatewayRow | undefined;

  if (row && row.enabled === 1) {
    const cleanUrl = isAllowedExternalUrl(row.checkout_url);
    const key = (row.api_key || '').trim();
    const secret = (row.webhook_secret || '').trim();
    if (cleanUrl && key.length > 0 && secret.length > 0) {
      return {
        configured: true,
        gatewayName: row.gateway_name || 'Automated Payment Gateway',
        checkoutUrl: cleanUrl,
        apiKey: key,
        webhookSecret: secret,
        minAmountCents: row.min_amount_cents || 200,
      };
    }
  }

  return {
    configured: false,
    gatewayName: row?.gateway_name || 'Automated Payment Gateway',
    checkoutUrl: null,
    apiKey: '',
    webhookSecret: envSecret || (row?.webhook_secret || '').trim(),
    minAmountCents: row?.min_amount_cents || 200,
  };
}

export function getProviderStatus(): ProviderStatus {
  const sms = resolveActiveSmsProvider();
  const gateway = getPaymentGatewayRuntimeConfig();

  return {
    sms: Boolean(sms.baseUrl && sms.apiKey),
    paymentGateway: gateway.configured,
    primaryProviderName: sms.name || '',
  };
}

function buildSmsActivateUrl(baseUrl: URL): URL {
  const endpoint = new URL(baseUrl.toString());
  if (endpoint.pathname === '/' || endpoint.pathname === '') {
    endpoint.pathname = '/stubs/handler_api.php';
  }
  return endpoint;
}

export async function testSmsProviderConnection(params: {
  protocol: SmsProtocol;
  baseUrl: string;
  apiKey: string;
}): Promise<{ok: boolean; balance?: string; message: string}> {
  const parsed = isAllowedExternalUrl(params.baseUrl);
  if (!parsed) {
    return {ok: false, message: 'Base URL must be a valid public HTTPS URL.'};
  }
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    return {ok: false, message: 'API key is required.'};
  }

  try {
    if (params.protocol === 'sms_activate' || params.protocol === 'query_api') {
      const endpoint =
        params.protocol === 'sms_activate' ? buildSmsActivateUrl(parsed) : new URL(parsed.toString());
      endpoint.searchParams.set('api_key', apiKey);
      endpoint.searchParams.set('action', 'getBalance');

      const resp = await fetch(endpoint.toString(), {signal: AbortSignal.timeout(10000)});
      const text = (await resp.text()).trim();
      if (!resp.ok) {
        return {ok: false, message: `Provider returned HTTP ${resp.status}.`};
      }
      if (text.startsWith('ACCESS_BALANCE:')) {
        const bal = text.slice('ACCESS_BALANCE:'.length).trim();
        return {ok: true, balance: bal, message: `Connected! Live Balance: ${bal}`};
      }
      if (text.includes('BAD_KEY') || text.includes('ERROR_KEY')) {
        return {ok: false, message: 'Invalid API key rejected by provider.'};
      }
      try {
        const json = JSON.parse(text) as {balance?: number | string; error?: string};
        if (json.balance !== undefined) {
          return {ok: true, balance: String(json.balance), message: `Connected! Live Balance: ${json.balance}`};
        }
        return {ok: false, message: json.error || `Unexpected response: ${text.slice(0, 100)}`};
      } catch {
        return {ok: false, message: `Provider responded: ${text.slice(0, 100)}`};
      }
    }

    if (params.protocol === 'fivesim') {
      const endpoint = new URL('/v1/user/profile', parsed);
      const resp = await fetch(endpoint.toString(), {
        headers: {Authorization: `Bearer ${apiKey}`, Accept: 'application/json'},
        signal: AbortSignal.timeout(10000),
      });
      if (!resp.ok) {
        return {ok: false, message: `5sim API rejected request (HTTP ${resp.status}).`};
      }
      const data = (await resp.json()) as {balance?: number; email?: string};
      const bal = data.balance !== undefined ? `${data.balance}` : 'OK';
      return {ok: true, balance: bal, message: `Connected to 5sim! Balance: ${bal}`};
    }

    if (params.protocol === 'smspool') {
      const endpoint = new URL('/request/balance', parsed);
      endpoint.searchParams.set('key', apiKey);
      const resp = await fetch(endpoint.toString(), {signal: AbortSignal.timeout(10000)});
      if (!resp.ok) {
        return {ok: false, message: `SMSPool returned HTTP ${resp.status}.`};
      }
      const data = (await resp.json()) as {balance?: string | number; success?: number; message?: string};
      if (data.balance !== undefined) {
        return {ok: true, balance: `$${data.balance}`, message: `Connected to SMSPool! Balance: $${data.balance}`};
      }
      return {ok: false, message: data.message || 'Invalid SMSPool API key.'};
    }

    // rest_bearer generic
    const endpoint = new URL('/v1/balance', parsed);
    const resp = await fetch(endpoint.toString(), {
      headers: {Authorization: `Bearer ${apiKey}`, Accept: 'application/json'},
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      return {ok: false, message: `REST API returned HTTP ${resp.status}.`};
    }
    const data = (await resp.json().catch(() => ({}))) as {balance?: number | string};
    const bal = data.balance !== undefined ? String(data.balance) : 'Connected';
    return {ok: true, balance: bal, message: `Connected! Balance: ${bal}`};
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? `Connection error: ${err.message}` : 'Unable to reach provider endpoint.',
    };
  }
}

export async function syncInventoryFromSmsProvider(provider: SmsProviderRecord): Promise<{
  ok: boolean;
  updatedRoutes: number;
  message: string;
}> {
  const parsed = isAllowedExternalUrl(provider.base_url);
  if (!parsed || !provider.api_key.trim()) {
    return {ok: false, updatedRoutes: 0, message: 'Provider URL and API key are required to sync.'};
  }

  const marginMult = 1 + Math.max(0, provider.profit_margin_percent || 25) / 100;
  const countries = db.prepare('SELECT id, code, name, provider_country_id FROM countries WHERE enabled = 1').all() as Array<{
    id: number;
    code: string;
    name: string;
    provider_country_id: string;
  }>;
  const services = db.prepare('SELECT id, slug, name, provider_service_code FROM services WHERE enabled = 1').all() as Array<{
    id: number;
    slug: string;
    name: string;
    provider_service_code: string;
  }>;

  try {
    if (provider.protocol === 'sms_activate' || provider.protocol === 'query_api') {
      const endpoint =
        provider.protocol === 'sms_activate' ? buildSmsActivateUrl(parsed) : new URL(parsed.toString());
      endpoint.searchParams.set('api_key', provider.api_key.trim());
      endpoint.searchParams.set('action', 'getPrices');

      const resp = await fetch(endpoint.toString(), {signal: AbortSignal.timeout(15000)});
      if (!resp.ok) {
        return {ok: false, updatedRoutes: 0, message: `Provider getPrices failed (HTTP ${resp.status}).`};
      }
      const data = (await resp.json()) as Record<string, Record<string, {cost?: number | string; count?: number | string}>>;
      if (!data || typeof data !== 'object') {
        return {ok: false, updatedRoutes: 0, message: 'Invalid price matrix returned by provider.'};
      }

      const upsert = db.prepare(`
        INSERT INTO inventory (country_id, service_id, cost_cents, price_cents, stock, provider_supported, enabled, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, 1, datetime('now'))
        ON CONFLICT(country_id, service_id) DO UPDATE SET
          cost_cents = excluded.cost_cents,
          price_cents = excluded.price_cents,
          stock = excluded.stock,
          provider_supported = 1,
          updated_at = datetime('now')
      `);

      let updated = 0;
      db.transaction(() => {
        for (const c of countries) {
          const cKey = c.provider_country_id || c.code;
          const countryData = data[cKey] || data[c.code];
          if (!countryData || typeof countryData !== 'object') continue;
          for (const s of services) {
            const sKey = s.provider_service_code || s.slug;
            const entry = countryData[sKey] || countryData[s.slug];
            if (!entry) continue;
            const costNum = Number(entry.cost);
            const countNum = Math.max(0, Math.floor(Number(entry.count) || 0));
            if (!Number.isFinite(costNum) || costNum <= 0) continue;
            const costCents = Math.max(1, Math.round(costNum * 100));
            const sellCents = Math.max(costCents + 1, Math.round(costCents * marginMult));
            upsert.run(c.id, s.id, costCents, sellCents, countNum);
            updated++;
          }
        }
      })();

      return {
        ok: true,
        updatedRoutes: updated,
        message:
          updated > 0
            ? `Synced ${updated} live routes with stock & ${provider.profit_margin_percent}% markup.`
            : 'Connected to provider, but no matching country/service codes found. Verify provider codes in Services & Stock.',
      };
    }

    if (provider.protocol === 'fivesim') {
      const endpoint = new URL('/v1/guest/prices', parsed);
      const resp = await fetch(endpoint.toString(), {
        headers: {Accept: 'application/json'},
        signal: AbortSignal.timeout(15000),
      });
      if (!resp.ok) {
        return {ok: false, updatedRoutes: 0, message: `5sim prices failed (HTTP ${resp.status}).`};
      }
      const data = (await resp.json()) as Record<
        string,
        Record<string, Record<string, {cost?: number; count?: number}>>
      >;
      const upsert = db.prepare(`
        INSERT INTO inventory (country_id, service_id, cost_cents, price_cents, stock, provider_supported, enabled, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, 1, datetime('now'))
        ON CONFLICT(country_id, service_id) DO UPDATE SET
          cost_cents = excluded.cost_cents,
          price_cents = excluded.price_cents,
          stock = excluded.stock,
          provider_supported = 1,
          updated_at = datetime('now')
      `);

      let updated = 0;
      db.transaction(() => {
        for (const c of countries) {
          const cData = data[c.name.toLowerCase()] || data[c.code.toLowerCase()];
          if (!cData) continue;
          for (const s of services) {
            const ops = cData[s.slug.toLowerCase()];
            if (!ops || typeof ops !== 'object') continue;
            let bestCost = Infinity;
            let totalStock = 0;
            for (const op of Object.values(ops)) {
              const cnt = Number(op?.count) || 0;
              const cst = Number(op?.cost) || 0;
              if (cnt > 0 && cst > 0) {
                totalStock += cnt;
                if (cst < bestCost) bestCost = cst;
              }
            }
            if (totalStock > 0 && Number.isFinite(bestCost)) {
              const costCents = Math.max(1, Math.round(bestCost * 100));
              const sellCents = Math.max(costCents + 1, Math.round(costCents * marginMult));
              upsert.run(c.id, s.id, costCents, sellCents, totalStock);
              updated++;
            }
          }
        }
      })();
      return {
        ok: true,
        updatedRoutes: updated,
        message: `Synced ${updated} live 5sim routes with stock & ${provider.profit_margin_percent}% markup.`,
      };
    }

    // Generic REST / SMSPool fallback
    const endpoint =
      provider.protocol === 'smspool' ? new URL('/request/suggested_countries', parsed) : new URL('/v1/prices', parsed);
    const resp = await fetch(endpoint.toString(), {
      headers: {Authorization: `Bearer ${provider.api_key.trim()}`, Accept: 'application/json'},
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      return {ok: false, updatedRoutes: 0, message: `Provider sync endpoint returned HTTP ${resp.status}.`};
    }
    const payload = (await resp.json().catch(() => null)) as
      | {routes?: Array<{country: string; service: string; cost: number; stock: number}>}
      | null;

    if (payload && Array.isArray(payload.routes)) {
      const upsert = db.prepare(`
        INSERT INTO inventory (country_id, service_id, cost_cents, price_cents, stock, provider_supported, enabled, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, 1, datetime('now'))
        ON CONFLICT(country_id, service_id) DO UPDATE SET
          cost_cents = excluded.cost_cents,
          price_cents = excluded.price_cents,
          stock = excluded.stock,
          provider_supported = 1,
          updated_at = datetime('now')
      `);
      let updated = 0;
      db.transaction(() => {
        for (const r of payload.routes!) {
          const c = countries.find((x) => x.code.toLowerCase() === String(r.country).toLowerCase());
          const s = services.find((x) => x.slug.toLowerCase() === String(r.service).toLowerCase());
          if (!c || !s) continue;
          const costCents = Math.max(1, Math.round(Number(r.cost) * 100));
          const sellCents = Math.max(costCents + 1, Math.round(costCents * marginMult));
          upsert.run(c.id, s.id, costCents, sellCents, Math.max(0, Math.floor(Number(r.stock) || 0)));
          updated++;
        }
      })();
      return {ok: true, updatedRoutes: updated, message: `Synced ${updated} live routes from REST API.`};
    }

    return {ok: true, updatedRoutes: 0, message: 'Provider responded successfully. Manual route stock/pricing is ready.'};
  } catch (err) {
    return {
      ok: false,
      updatedRoutes: 0,
      message: err instanceof Error ? `Sync failed: ${err.message}` : 'Unable to sync from provider.',
    };
  }
}

export async function provisionLiveSmsNumber(params: {
  countryCode: string;
  providerCountryId?: string;
  serviceSlug: string;
  providerServiceCode?: string;
  countryName?: string;
}): Promise<
  | {ok: true; phoneNumber: string; providerRef: string; providerId: number | null}
  | {ok: false; code: 'PROVIDER_NOT_CONFIGURED' | 'PROVIDER_ERROR'; message: string}
> {
  const provider = resolveActiveSmsProvider();
  const {baseUrl, apiKey, protocol} = provider;

  if (!baseUrl || !apiKey) {
    return {
      ok: false,
      code: 'PROVIDER_NOT_CONFIGURED',
      message:
        'No live SMS provider API is connected yet. Connect your provider API in Admin Panel → API Connect to provision real numbers.',
    };
  }

  const pService = params.providerServiceCode || params.serviceSlug;
  const pCountry = params.providerCountryId || params.countryCode;

  try {
    if (protocol === 'sms_activate' || protocol === 'query_api') {
      const endpoint = protocol === 'sms_activate' ? buildSmsActivateUrl(baseUrl) : new URL(baseUrl.toString());
      endpoint.searchParams.set('api_key', apiKey);
      endpoint.searchParams.set('action', 'getNumber');
      endpoint.searchParams.set('service', pService);
      endpoint.searchParams.set('country', pCountry);

      const resp = await fetch(endpoint.toString(), {method: 'GET', signal: AbortSignal.timeout(12000)});
      if (!resp.ok) {
        return {ok: false, code: 'PROVIDER_ERROR', message: `SMS provider returned HTTP ${resp.status}.`};
      }
      const rawText = (await resp.text()).trim();
      if (rawText.startsWith('ACCESS_NUMBER:')) {
        const parts = rawText.split(':');
        if (parts.length >= 3 && parts[1] && parts[2]) {
          return {
            ok: true,
            providerRef: parts[1].trim(),
            phoneNumber: parts[2].trim().startsWith('+') ? parts[2].trim() : `+${parts[2].trim()}`,
            providerId: provider.id,
          };
        }
      }
      if (rawText === 'NO_NUMBERS') {
        return {ok: false, code: 'PROVIDER_ERROR', message: 'No live numbers in stock right now for this country & service.'};
      }
      if (rawText === 'NO_BALANCE') {
        return {ok: false, code: 'PROVIDER_ERROR', message: 'Provider account balance is insufficient. Admin needs to top up.'};
      }
      try {
        const json = JSON.parse(rawText) as {id?: string; activationId?: string; phoneNumber?: string; phone?: string};
        const ref = json.id || json.activationId;
        const phone = json.phoneNumber || json.phone;
        if (ref && phone) {
          return {ok: true, providerRef: String(ref), phoneNumber: String(phone), providerId: provider.id};
        }
      } catch {
        // fall through
      }
      return {
        ok: false,
        code: 'PROVIDER_ERROR',
        message: `Provider response: ${rawText.slice(0, 120) || 'No live number available.'}`,
      };
    }

    if (protocol === 'fivesim') {
      const cName = (params.countryName || params.countryCode).toLowerCase().replace(/\s+/g, '');
      const endpoint = new URL(
        `/v1/user/buy/activation/${encodeURIComponent(cName)}/any/${encodeURIComponent(params.serviceSlug.toLowerCase())}`,
        baseUrl,
      );
      const resp = await fetch(endpoint.toString(), {
        headers: {Authorization: `Bearer ${apiKey}`, Accept: 'application/json'},
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) {
        return {ok: false, code: 'PROVIDER_ERROR', message: '5sim has no stock for this route or rejected request.'};
      }
      const data = (await resp.json()) as {id?: number | string; phone?: string};
      if (!data.id || !data.phone) {
        return {ok: false, code: 'PROVIDER_ERROR', message: '5sim did not return a phone number.'};
      }
      return {ok: true, providerRef: String(data.id), phoneNumber: String(data.phone), providerId: provider.id};
    }

    if (protocol === 'smspool') {
      const endpoint = new URL('/purchase/sms', baseUrl);
      const form = new URLSearchParams({
        key: apiKey,
        country: pCountry,
        service: pService,
      });
      const resp = await fetch(endpoint.toString(), {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: form.toString(),
        signal: AbortSignal.timeout(12000),
      });
      const data = (await resp.json()) as {success?: number; order_id?: string; number?: string; message?: string};
      if (!data.success || !data.order_id || !data.number) {
        return {ok: false, code: 'PROVIDER_ERROR', message: data.message || 'SMSPool has no available number.'};
      }
      return {
        ok: true,
        providerRef: String(data.order_id),
        phoneNumber: String(data.number).startsWith('+') ? String(data.number) : `+${data.number}`,
        providerId: provider.id,
      };
    }

    // Generic REST Bearer
    const endpoint = new URL('/v1/numbers/order', baseUrl);
    const resp = await fetch(endpoint.toString(), {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`},
      body: JSON.stringify({country: params.countryCode, service: params.serviceSlug}),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      return {ok: false, code: 'PROVIDER_ERROR', message: 'SMS provider returned an error or has no live stock.'};
    }
    const data = (await resp.json()) as {phoneNumber?: string; id?: string};
    if (!data.phoneNumber || !data.id) {
      return {ok: false, code: 'PROVIDER_ERROR', message: 'Provider response did not include a provisioned number.'};
    }
    return {ok: true, phoneNumber: String(data.phoneNumber), providerRef: String(data.id), providerId: provider.id};
  } catch {
    return {ok: false, code: 'PROVIDER_ERROR', message: 'Unable to reach SMS provider endpoint.'};
  }
}

export async function fetchLiveSmsCode(
  providerRef: string,
  providerId?: number | null,
): Promise<{otpCode: string | null; smsText: string | null; cancelled?: boolean}> {
  const {baseUrl, apiKey, protocol} = resolveActiveSmsProvider(providerId);
  if (!baseUrl || !apiKey || !providerRef) {
    return {otpCode: null, smsText: null};
  }

  try {
    if (protocol === 'sms_activate' || protocol === 'query_api') {
      const endpoint = protocol === 'sms_activate' ? buildSmsActivateUrl(baseUrl) : new URL(baseUrl.toString());
      endpoint.searchParams.set('api_key', apiKey);
      endpoint.searchParams.set('action', 'getStatus');
      endpoint.searchParams.set('id', providerRef);

      const resp = await fetch(endpoint.toString(), {signal: AbortSignal.timeout(8000)});
      if (!resp.ok) return {otpCode: null, smsText: null};
      const rawText = (await resp.text()).trim();
      if (rawText.startsWith('STATUS_OK:')) {
        const code = rawText.slice('STATUS_OK:'.length).trim();
        return {otpCode: code || null, smsText: code || null};
      }
      if (rawText === 'STATUS_CANCEL') {
        return {otpCode: null, smsText: null, cancelled: true};
      }
      try {
        const json = JSON.parse(rawText) as {otpCode?: string | null; code?: string | null; text?: string | null};
        const c = json.otpCode || json.code;
        return {otpCode: c ? String(c) : null, smsText: json.text ? String(json.text) : c ? String(c) : null};
      } catch {
        return {otpCode: null, smsText: null};
      }
    }

    if (protocol === 'fivesim') {
      const endpoint = new URL(`/v1/user/check/${encodeURIComponent(providerRef)}`, baseUrl);
      const resp = await fetch(endpoint.toString(), {
        headers: {Authorization: `Bearer ${apiKey}`, Accept: 'application/json'},
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) return {otpCode: null, smsText: null};
      const data = (await resp.json()) as {
        status?: string;
        sms?: Array<{code?: string; text?: string}>;
      };
      if (Array.isArray(data.sms) && data.sms.length > 0) {
        const last = data.sms[data.sms.length - 1];
        return {otpCode: last.code ? String(last.code) : null, smsText: last.text ? String(last.text) : null};
      }
      if (data.status === 'CANCELED' || data.status === 'TIMEOUT') {
        return {otpCode: null, smsText: null, cancelled: true};
      }
      return {otpCode: null, smsText: null};
    }

    if (protocol === 'smspool') {
      const endpoint = new URL('/sms/check', baseUrl);
      const form = new URLSearchParams({key: apiKey, orderid: providerRef});
      const resp = await fetch(endpoint.toString(), {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      });
      const data = (await resp.json()) as {status?: number; sms?: string; full_sms?: string};
      if (data.status === 3 && data.sms) {
        return {otpCode: String(data.sms), smsText: String(data.full_sms || data.sms)};
      }
      if (data.status === 6) {
        return {otpCode: null, smsText: null, cancelled: true};
      }
      return {otpCode: null, smsText: null};
    }

    // Generic REST Bearer
    const endpoint = new URL(`/v1/numbers/${encodeURIComponent(providerRef)}`, baseUrl);
    const resp = await fetch(endpoint.toString(), {
      headers: {Authorization: `Bearer ${apiKey}`},
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return {otpCode: null, smsText: null};
    const data = (await resp.json()) as {otpCode?: string | null; smsText?: string | null};
    return {
      otpCode: data.otpCode ? String(data.otpCode) : null,
      smsText: data.smsText ? String(data.smsText) : data.otpCode ? String(data.otpCode) : null,
    };
  } catch {
    return {otpCode: null, smsText: null};
  }
}

export async function setLiveSmsOrderAction(
  providerRef: string,
  action: 'cancel' | 'resend' | 'finish',
  providerId?: number | null,
): Promise<{ok: boolean}> {
  const {baseUrl, apiKey, protocol} = resolveActiveSmsProvider(providerId);
  if (!baseUrl || !apiKey || !providerRef) return {ok: false};

  try {
    if (protocol === 'sms_activate' || protocol === 'query_api') {
      const statusMap = {cancel: '8', resend: '3', finish: '6'};
      const endpoint = protocol === 'sms_activate' ? buildSmsActivateUrl(baseUrl) : new URL(baseUrl.toString());
      endpoint.searchParams.set('api_key', apiKey);
      endpoint.searchParams.set('action', 'setStatus');
      endpoint.searchParams.set('id', providerRef);
      endpoint.searchParams.set('status', statusMap[action]);
      const resp = await fetch(endpoint.toString(), {signal: AbortSignal.timeout(8000)});
      return {ok: resp.ok};
    }
    if (protocol === 'fivesim') {
      const pathMap = {cancel: 'cancel', resend: 'check', finish: 'finish'};
      const endpoint = new URL(`/v1/user/${pathMap[action]}/${encodeURIComponent(providerRef)}`, baseUrl);
      const resp = await fetch(endpoint.toString(), {
        headers: {Authorization: `Bearer ${apiKey}`, Accept: 'application/json'},
        signal: AbortSignal.timeout(8000),
      });
      return {ok: resp.ok};
    }
    if (protocol === 'smspool' && action === 'cancel') {
      const endpoint = new URL('/sms/cancel', baseUrl);
      const form = new URLSearchParams({key: apiKey, orderid: providerRef});
      const resp = await fetch(endpoint.toString(), {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      });
      return {ok: resp.ok};
    }
    const endpoint = new URL(`/v1/numbers/${encodeURIComponent(providerRef)}/${action}`, baseUrl);
    const resp = await fetch(endpoint.toString(), {
      method: 'POST',
      headers: {Authorization: `Bearer ${apiKey}`},
      signal: AbortSignal.timeout(8000),
    });
    return {ok: resp.ok};
  } catch {
    return {ok: false};
  }
}

export async function dispatchUserWebhook(
  webhookUrl: string | undefined,
  payload: Record<string, unknown>,
): Promise<void> {
  const valid = isAllowedExternalUrl(webhookUrl);
  if (!valid) return;
  try {
    await fetch(valid.toString(), {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'User-Agent': 'RDX-OTP-PANEL-Webhook/1.0'},
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // non-fatal webhook delivery
  }
}

export async function createLivePaymentCheckout(params: {
  depositId: string;
  amountCents: number;
  userEmail: string;
  callbackUrl: string;
  returnUrl: string;
}): Promise<
  | {ok: true; checkoutUrl: string; gatewayRef: string}
  | {ok: false; code: 'PROVIDER_NOT_CONFIGURED' | 'PROVIDER_ERROR'; message: string}
> {
  const gw = getPaymentGatewayRuntimeConfig();
  if (!gw.configured || !gw.checkoutUrl || !gw.apiKey) {
    return {
      ok: false,
      code: 'PROVIDER_NOT_CONFIGURED',
      message: 'Automated payment gateway is not configured yet. Please use an available manual payment method.',
    };
  }

  try {
    const resp = await fetch(gw.checkoutUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${gw.apiKey}`,
      },
      body: JSON.stringify({
        orderId: params.depositId,
        amountUsd: Number((params.amountCents / 100).toFixed(2)),
        currency: 'USD',
        customerEmail: params.userEmail,
        webhookUrl: params.callbackUrl,
        returnUrl: params.returnUrl,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resp.ok) {
      return {
        ok: false,
        code: 'PROVIDER_ERROR',
        message: 'Payment gateway could not create an instant checkout session.',
      };
    }

    const data = (await resp.json()) as {checkoutUrl?: string; url?: string; paymentUrl?: string; id?: string};
    const rawTarget = data.checkoutUrl || data.url || data.paymentUrl;
    const validTarget = isAllowedExternalUrl(rawTarget);
    if (!validTarget) {
      return {
        ok: false,
        code: 'PROVIDER_ERROR',
        message: 'Payment gateway did not return a valid HTTPS checkout URL.',
      };
    }

    return {
      ok: true,
      checkoutUrl: validTarget.toString(),
      gatewayRef: String(data.id || params.depositId),
    };
  } catch {
    return {
      ok: false,
      code: 'PROVIDER_ERROR',
      message: 'Unable to reach automated payment gateway endpoint.',
    };
  }
}
