import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import {getApp, getApps, initializeApp} from 'firebase-admin/app';
import {getAuth as getFirebaseAdminAuth} from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import {createServer as createViteServer} from 'vite';
import {
  clearSessionCookie,
  extractBearer,
  extractSessionToken,
  generateToken,
  generateUserApiKey,
  getClientIp,
  getDeviceLabel,
  hashPassword,
  hashToken,
  isAdminConfigured,
  requireAdminAuth,
  requireApiKeyAuth,
  requireUserAuth,
  SAFE_USER_SELECT,
  setSessionCookie,
  verifyAdminPasscode,
  verifyPassword,
  type AuthedRequest,
} from './server/auth.ts';
import {db, DEFAULT_CURRENCY_RATES, initDatabase, UPLOADS_DIR} from './server/db.ts';
import {
  createLivePaymentCheckout,
  dispatchUserWebhook,
  fetchLiveSmsCode,
  getPaymentGatewayRuntimeConfig,
  getProviderStatus,
  isAllowedExternalUrl,
  provisionLiveSmsNumber,
  setLiveSmsOrderAction,
  syncInventoryFromSmsProvider,
  testSmsProviderConnection,
  type SmsProtocol,
  type SmsProviderRecord,
} from './server/providers.ts';

dotenv.config();
initDatabase();

function getVerifiedFirebaseProjectId(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {projectId?: string};
    if (!raw.projectId || raw.projectId === 'remixed-project-id') return null;
    return raw.projectId;
  } catch {
    return null;
  }
}

async function verifyGoogleFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}> {
  const projectId = getVerifiedFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project is not configured on this server.');
  }
  const adminApp = getApps().length ? getApp() : initializeApp({projectId});
  const decoded = await getFirebaseAdminAuth(adminApp).verifyIdToken(idToken);
  if (!decoded.email) {
    throw new Error('Google account did not return an email address.');
  }
  const isGoogleProvider = decoded.firebase?.sign_in_provider === 'google.com';
  if (decoded.email_verified !== true && !isGoogleProvider) {
    throw new Error('Please verify your Google email address before signing in.');
  }
  return {
    uid: decoded.uid,
    email: decoded.email.toLowerCase(),
    emailVerified: Boolean(decoded.email_verified || isGoogleProvider),
    name: typeof decoded.name === 'string' && decoded.name.trim() ? decoded.name.trim() : decoded.email.split('@')[0],
  };
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(
  express.json({
    limit: '4mb',
    verify: (req, _res, buf) => {
      (req as unknown as {rawBody?: Buffer}).rawBody = buf;
    },
  }),
);

function nextSeqId(
  prefix: string,
  table: 'orders' | 'transactions' | 'deposits' | 'support_tickets',
): string {
  const row = db.prepare(`SELECT COUNT(*) as c FROM ${table}`).get() as {c: number};
  const num = 10001 + row.c;
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${num}-${rand}`;
}

function logAudit(actor: string, action: string, details = ''): void {
  try {
    db.prepare('INSERT INTO audit_logs (actor, action, details) VALUES (?, ?, ?)').run(
      actor.slice(0, 60),
      action.slice(0, 120),
      details.slice(0, 500),
    );
  } catch {
    // non-fatal
  }
}

function getSiteSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as Array<{key: string; value: string}>;
  const out: Record<string, string> = {};
  for (const r of rows) {
    out[r.key] = r.value;
  }
  return out;
}

function getParsedCurrencyRates(settings: Record<string, string>): Record<string, number> {
  try {
    const parsed = JSON.parse(settings.currency_rates || '{}') as Record<string, number>;
    return {...DEFAULT_CURRENCY_RATES, ...parsed};
  } catch {
    return DEFAULT_CURRENCY_RATES;
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_]{3,28}$/.test(username);
}

function makeReferralCode(username: string): string {
  const clean = username.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'RDX';
  return `RDX${clean}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function creditReferralCommission(depositorUserId: number, depositAmountCents: number, depositId: string): void {
  const depositor = db
    .prepare('SELECT referred_by_user_id, username FROM users WHERE id = ?')
    .get(depositorUserId) as {referred_by_user_id: number | null; username: string} | undefined;
  if (!depositor?.referred_by_user_id) return;

  const settings = getSiteSettingsMap();
  const pct = Math.max(0, Math.min(50, Number(settings.referral_commission_percent || 0)));
  if (!Number.isFinite(pct) || pct <= 0) return;

  const bonusCents = Math.floor((depositAmountCents * pct) / 100);
  if (bonusCents <= 0) return;

  const referrer = db
    .prepare('SELECT id, wallet_balance_cents, referral_earnings_cents FROM users WHERE id = ?')
    .get(depositor.referred_by_user_id) as
    | {id: number; wallet_balance_cents: number; referral_earnings_cents: number}
    | undefined;
  if (!referrer) return;

  const nextBal = referrer.wallet_balance_cents + bonusCents;
  const txnId = nextSeqId('TXN', 'transactions');
  db.prepare(
    'UPDATE users SET wallet_balance_cents = ?, referral_earnings_cents = ? WHERE id = ?',
  ).run(nextBal, (referrer.referral_earnings_cents || 0) + bonusCents, referrer.id);

  db.prepare(
    `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
     VALUES (?, ?, 'referral', ?, ?, ?, ?)`,
  ).run(
    txnId,
    referrer.id,
    bonusCents,
    nextBal,
    `Referral commission (${pct}%) from @${depositor.username}`,
    depositId,
  );

  db.prepare(
    `INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'payment', ?, ?)`,
  ).run(
    referrer.id,
    'Referral Bonus Credited',
    `You earned $${(bonusCents / 100).toFixed(2)} (${pct}%) from @${depositor.username}'s approved deposit.`,
  );
}

function saveValidatedProofImage(base64DataUrl: string): string | null {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(base64DataUrl.trim());
  if (!match) return null;

  const mime = match[1];
  const rawBuf = Buffer.from(match[2], 'base64');
  if (rawBuf.length === 0 || rawBuf.length > 2 * 1024 * 1024) return null;

  const isPng = rawBuf.length > 8 && rawBuf[0] === 0x89 && rawBuf[1] === 0x50 && rawBuf[2] === 0x4e && rawBuf[3] === 0x47;
  const isJpg = rawBuf.length > 3 && rawBuf[0] === 0xff && rawBuf[1] === 0xd8 && rawBuf[2] === 0xff;
  const isWebp =
    rawBuf.length > 12 &&
    rawBuf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuf.subarray(8, 12).toString('ascii') === 'WEBP';

  if ((mime === 'image/png' && !isPng) || (mime === 'image/jpeg' && !isJpg) || (mime === 'image/webp' && !isWebp)) {
    return null;
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `proof_${crypto.randomUUID()}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;

  fs.writeFileSync(resolved, rawBuf);
  return filename;
}

// Shared helper to place a real SMS order (used by both Web Dashboard & Developer API v1)
async function executeSmsOrder(
  userId: number,
  inventoryId: number,
  source: 'web' | 'api',
): Promise<
  | {ok: true; order: Record<string, unknown>}
  | {ok: false; status: number; error: string; code?: string}
> {
  const item = db
    .prepare(
      `SELECT i.id, i.country_id, i.service_id, i.cost_cents, i.price_cents, i.stock, i.provider_supported, i.enabled,
              c.code as country_code, c.name as country_name, c.flag as country_flag, c.provider_country_id, c.enabled as c_enabled,
              s.slug as service_slug, s.name as service_name, s.provider_service_code, s.enabled as s_enabled
       FROM inventory i
       JOIN countries c ON c.id = i.country_id
       JOIN services s ON s.id = i.service_id
       WHERE i.id = ? LIMIT 1`,
    )
    .get(inventoryId) as
    | {
        id: number;
        country_id: number;
        service_id: number;
        cost_cents: number;
        price_cents: number;
        stock: number;
        provider_supported: number;
        enabled: number;
        country_code: string;
        country_name: string;
        country_flag: string;
        provider_country_id: string;
        c_enabled: number;
        service_slug: string;
        service_name: string;
        provider_service_code: string;
        s_enabled: number;
      }
    | undefined;

  if (!item || !item.enabled || !item.c_enabled || !item.s_enabled) {
    return {ok: false, status: 404, error: 'Selected service route is not available.'};
  }

  const freshUser = db.prepare('SELECT wallet_balance_cents, is_suspended FROM users WHERE id = ?').get(userId) as {
    wallet_balance_cents: number;
    is_suspended: number;
  };
  if (freshUser.is_suspended === 1) {
    return {ok: false, status: 403, error: 'Account is suspended.'};
  }
  if (freshUser.wallet_balance_cents < item.price_cents) {
    return {
      ok: false,
      status: 402,
      error: 'Insufficient wallet balance. Please deposit funds before purchasing.',
      code: 'INSUFFICIENT_BALANCE',
    };
  }

  const provision = await provisionLiveSmsNumber({
    countryCode: item.country_code,
    countryName: item.country_name,
    providerCountryId: item.provider_country_id,
    serviceSlug: item.service_slug,
    providerServiceCode: item.provider_service_code,
  });

  if (!provision.ok) {
    return {
      ok: false,
      status: provision.code === 'PROVIDER_NOT_CONFIGURED' ? 503 : 502,
      error: provision.message,
      code: provision.code,
    };
  }

  const settings = getSiteSettingsMap();
  const expiryMins = Math.max(5, Math.min(120, Number(settings.order_expiry_minutes) || 20));
  const orderId = nextSeqId('ORD', 'orders');
  const txnId = nextSeqId('TXN', 'transactions');
  const expiresAt = new Date(Date.now() + expiryMins * 60 * 1000).toISOString();

  try {
    const order = db.transaction(() => {
      const userBal = db.prepare('SELECT wallet_balance_cents, total_spent_cents FROM users WHERE id = ?').get(userId) as {
        wallet_balance_cents: number;
        total_spent_cents: number;
      };
      if (userBal.wallet_balance_cents < item.price_cents) {
        throw new Error('INSUFFICIENT_BALANCE');
      }

      const newBalance = userBal.wallet_balance_cents - item.price_cents;
      db.prepare('UPDATE users SET wallet_balance_cents = ?, total_spent_cents = ? WHERE id = ?').run(
        newBalance,
        userBal.total_spent_cents + item.price_cents,
        userId,
      );
      if (item.stock > 0) {
        db.prepare(`UPDATE inventory SET stock = MAX(0, stock - 1), updated_at = datetime('now') WHERE id = ?`).run(item.id);
      }

      db.prepare(
        `INSERT INTO orders (id, user_id, country_id, service_id, country_name, country_flag, service_name,
                             phone_number, price_cents, cost_cents, status, provider_ref, provider_id, order_source, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?)`,
      ).run(
        orderId,
        userId,
        item.country_id,
        item.service_id,
        item.country_name,
        item.country_flag,
        item.service_name,
        provision.phoneNumber,
        item.price_cents,
        item.cost_cents || 0,
        provision.providerRef,
        provision.providerId,
        source,
        expiresAt,
      );

      db.prepare(
        `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
         VALUES (?, ?, 'purchase', ?, ?, ?, ?)`,
      ).run(
        txnId,
        userId,
        -item.price_cents,
        newBalance,
        `Virtual number order (${item.service_name} - ${item.country_name})`,
        orderId,
      );

      db.prepare(
        `INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'order', ?, ?)`,
      ).run(userId, `Order ${orderId} Active`, `${item.service_name} (${item.country_name}) number ${provision.phoneNumber} issued.`);

      return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
    })();

    return {ok: true, order};
  } catch (err) {
    // Attempt cleanup cancel on provider if wallet deduction failed
    await setLiveSmsOrderAction(provision.providerRef, 'cancel', provision.providerId).catch(() => undefined);
    const msg = err instanceof Error && err.message === 'INSUFFICIENT_BALANCE'
      ? 'Insufficient wallet balance.'
      : 'Unable to record order.';
    return {ok: false, status: 402, error: msg};
  }
}

// ============================================================================
// PUBLIC ROUTES
// ============================================================================

app.get('/api/public/bootstrap', (_req, res) => {
  const settings = getSiteSettingsMap();
  const currencyRates = getParsedCurrencyRates(settings);
  const countries = db
    .prepare('SELECT id, code, name, flag, dial_code FROM countries WHERE enabled = 1 ORDER BY name ASC')
    .all();
  const services = db
    .prepare('SELECT id, slug, name, category, description FROM services WHERE enabled = 1 ORDER BY sort_order ASC, name ASC')
    .all();
  const inventory = db
    .prepare(
      `SELECT i.id, i.country_id, i.service_id, i.price_cents, i.stock, i.provider_supported,
              c.code as country_code, c.name as country_name, c.flag as country_flag, c.dial_code,
              s.slug as service_slug, s.name as service_name, s.category as service_category
       FROM inventory i
       JOIN countries c ON c.id = i.country_id
       JOIN services s ON s.id = i.service_id
       WHERE i.enabled = 1 AND c.enabled = 1 AND s.enabled = 1
       ORDER BY s.sort_order ASC, c.name ASC`,
    )
    .all();
  const paymentMethods = db
    .prepare(
      'SELECT id, name, account_title, account_number, instructions, fee_percent, min_amount_cents, max_amount_cents FROM payment_methods WHERE enabled = 1 ORDER BY id ASC',
    )
    .all();

  res.json({
    settings,
    currencyRates,
    countries,
    services,
    inventory,
    paymentMethods,
    providersConfigured: getProviderStatus(),
    googleAuthEnabled: Boolean(getVerifiedFirebaseProjectId()),
  });
});

app.post('/api/public/contact', (req, res) => {
  const {name, email, subject, message} = req.body || {};
  if (
    typeof name !== 'string' ||
    typeof email !== 'string' ||
    typeof subject !== 'string' ||
    typeof message !== 'string' ||
    name.trim().length < 2 ||
    !isValidEmail(email.trim()) ||
    subject.trim().length < 3 ||
    message.trim().length < 10
  ) {
    res.status(400).json({error: 'Please complete all fields with a valid email address and message.'});
    return;
  }

  db.prepare('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)').run(
    name.trim().slice(0, 120),
    email.trim().toLowerCase(),
    subject.trim().slice(0, 160),
    message.trim().slice(0, 3000),
  );

  res.status(201).json({ok: true, message: 'Message received. Our support team will reply shortly.'});
});

// ============================================================================
// AUTHENTICATION ROUTES (Email/Password + Continue with Google)
// ============================================================================

app.post('/api/auth/google', async (req, res) => {
  const {idToken, referralCode} = req.body || {};
  if (typeof idToken !== 'string' || idToken.trim().length < 20) {
    res.status(400).json({error: 'Invalid Google verification token.'});
    return;
  }

  let verified;
  try {
    verified = await verifyGoogleFirebaseIdToken(idToken);
  } catch (err) {
    const code = (err as {code?: string})?.code || '';
    console.error('[Google Auth Verify Error]', code, err instanceof Error ? err.message : err);
    if (code === 'auth/id-token-expired') {
      res.status(401).json({error: 'Your Google sign-in token expired. Please click Continue with Google again.'});
      return;
    }
    res.status(401).json({
      error:
        err instanceof Error && err.message && !code.startsWith('auth/')
          ? err.message
          : 'Unable to verify Google account token. Please try signing in again.',
    });
    return;
  }

  const ip = getClientIp(req);
  const device = getDeviceLabel(req);
  const token = generateToken();
  const ttlMs = 30 * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  const findExisting = () =>
    db
      .prepare('SELECT id, is_suspended FROM users WHERE firebase_uid = ? OR LOWER(email) = ? LIMIT 1')
      .get(verified.uid, verified.email) as {id: number; is_suspended: number} | undefined;

  const existingCheck = findExisting();
  if (existingCheck && existingCheck.is_suspended === 1) {
    res.status(403).json({error: 'This account has been suspended. Contact support for help.'});
    return;
  }

  const user = db.transaction(() => {
    let existingRow = findExisting();
    let userId: number;

    if (!existingRow) {
      const baseSlug = verified.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 18) || 'user';
      let candidateUsername = `${baseSlug}_${crypto.randomBytes(2).toString('hex')}`.toLowerCase();
      while (db.prepare('SELECT 1 FROM users WHERE LOWER(username) = ?').get(candidateUsername)) {
        candidateUsername = `${baseSlug}_${crypto.randomBytes(3).toString('hex')}`.toLowerCase();
      }
      const placeholderHash = hashPassword(crypto.randomBytes(24).toString('hex'));
      const newRefCode = makeReferralCode(candidateUsername);

      let referrerId: number | null = null;
      if (typeof referralCode === 'string' && referralCode.trim()) {
        const refUser = db
          .prepare('SELECT id FROM users WHERE UPPER(referral_code) = ? LIMIT 1')
          .get(referralCode.trim().toUpperCase()) as {id: number} | undefined;
        if (refUser) referrerId = refUser.id;
      }

      try {
        const info = db
          .prepare(
            `INSERT INTO users (firebase_uid, auth_provider, full_name, username, email, password_hash, email_verified, referral_code, referred_by_user_id)
             VALUES (?, 'google', ?, ?, ?, ?, 1, ?, ?)`,
          )
          .run(verified.uid, verified.name.slice(0, 80), candidateUsername, verified.email, placeholderHash, newRefCode, referrerId);

        userId = Number(info.lastInsertRowid);

        db.prepare(
          `INSERT INTO notifications (user_id, category, title, message)
           VALUES (?, 'announcement', 'Welcome to RDX OTP PANEL', 'Your Google account is connected and verified. Add wallet funds to order virtual SMS numbers or connect via API.')`,
        ).run(userId);
      } catch {
        existingRow = findExisting();
        if (!existingRow) {
          throw new Error('Unable to create Google account.');
        }
        userId = existingRow.id;
      }
    } else {
      userId = existingRow.id;
      db.prepare(`UPDATE users SET firebase_uid = COALESCE(firebase_uid, ?), email_verified = 1 WHERE id = ?`).run(
        verified.uid,
        userId,
      );
    }

    db.prepare(
      `INSERT INTO sessions (user_id, token_hash, device_label, ip_address, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(userId, token.hash, `${device} (Google)`, ip, expiresAt);

    db.prepare(
      `INSERT INTO login_history (user_id, ip_address, device_label, status)
       VALUES (?, ?, ?, 'success')`,
    ).run(userId, ip, `${device} (Google)`);

    return db.prepare(`SELECT ${SAFE_USER_SELECT} FROM users WHERE id = ?`).get(userId);
  })();

  setSessionCookie(res, req, token.raw, ttlMs);
  res.json({token: token.raw, user});
});

app.post('/api/auth/register', (req, res) => {
  const {fullName, username, email, password, confirmPassword, acceptTerms, referralCode} = req.body || {};

  if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 80) {
    res.status(400).json({error: 'Please enter your full name (2–80 characters).'});
    return;
  }
  if (typeof email !== 'string' || !isValidEmail(email.trim())) {
    res.status(400).json({error: 'Please provide a valid email address.'});
    return;
  }

  const rawUsername =
    typeof username === 'string' && username.trim().length > 0
      ? username.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
      : email
          .trim()
          .split('@')[0]
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_');

  const normalizedUsername = rawUsername.slice(0, 28);
  if (!isValidUsername(normalizedUsername)) {
    res.status(400).json({error: 'Username must be 3–28 letters, numbers, or underscores.'});
    return;
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    res.status(400).json({error: 'Password must be at least 8 characters long.'});
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({error: 'Passwords do not match.'});
    return;
  }
  if (acceptTerms !== true) {
    res.status(400).json({error: 'You must accept the Terms of Service and Privacy Policy.'});
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();

  const existingEmail = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1')
    .get(normalizedEmail);
  if (existingEmail) {
    res.status(409).json({error: 'An account with this email already exists. Try signing in instead.'});
    return;
  }
  const existingUsername = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = ? LIMIT 1')
    .get(normalizedUsername);
  if (existingUsername) {
    res.status(409).json({error: 'That username is already taken. Please choose another username.'});
    return;
  }

  const passwordHash = hashPassword(password);
  const ip = getClientIp(req);
  const device = getDeviceLabel(req);
  const token = generateToken();
  const ttlMs = 30 * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const newRefCode = makeReferralCode(normalizedUsername);

  let referrerId: number | null = null;
  if (typeof referralCode === 'string' && referralCode.trim()) {
    const refUser = db
      .prepare('SELECT id FROM users WHERE UPPER(referral_code) = ? LIMIT 1')
      .get(referralCode.trim().toUpperCase()) as {id: number} | undefined;
    if (refUser) referrerId = refUser.id;
  }

  const createdUser = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO users (auth_provider, full_name, username, email, password_hash, referral_code, referred_by_user_id)
         VALUES ('password', ?, ?, ?, ?, ?, ?)`,
      )
      .run(fullName.trim(), normalizedUsername, normalizedEmail, passwordHash, newRefCode, referrerId);

    const userId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO sessions (user_id, token_hash, device_label, ip_address, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(userId, token.hash, device, ip, expiresAt);

    db.prepare(
      `INSERT INTO login_history (user_id, ip_address, device_label, status)
       VALUES (?, ?, ?, 'success')`,
    ).run(userId, ip, device);

    db.prepare(
      `INSERT INTO notifications (user_id, category, title, message)
       VALUES (?, 'announcement', 'Welcome to RDX OTP PANEL', 'Your account is active. Add wallet funds to order virtual SMS numbers or integrate our Developer API.')`,
    ).run(userId);

    return db.prepare(`SELECT ${SAFE_USER_SELECT} FROM users WHERE id = ?`).get(userId);
  })();

  setSessionCookie(res, req, token.raw, ttlMs);
  res.status(201).json({token: token.raw, user: createdUser});
});

app.post('/api/auth/login', (req, res) => {
  const {identifier, password, rememberMe} = req.body || {};
  if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) {
    res.status(400).json({error: 'Please enter your email or username and password.'});
    return;
  }

  const normalized = identifier.trim().toLowerCase();
  const userRow = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1')
    .get(normalized, normalized) as
    | (Record<string, unknown> & {id: number; password_hash: string; is_suspended: number; auth_provider?: string})
    | undefined;

  const ip = getClientIp(req);
  const device = getDeviceLabel(req);

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    if (userRow) {
      db.prepare(`INSERT INTO login_history (user_id, ip_address, device_label, status) VALUES (?, ?, ?, 'failed')`).run(
        userRow.id,
        ip,
        device,
      );
      if (userRow.auth_provider === 'google') {
        res.status(401).json({
          error: 'This account uses Google Sign-In. Please click "Continue with Google" above.',
          code: 'USE_GOOGLE_AUTH',
        });
        return;
      }
    }
    res.status(401).json({error: 'Invalid email/username or password. Please try again.'});
    return;
  }

  if (userRow.is_suspended === 1) {
    res.status(403).json({error: 'Your account has been suspended. Please contact support.'});
    return;
  }

  const ttlMs = rememberMe !== false ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const token = generateToken();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO sessions (user_id, token_hash, device_label, ip_address, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(userRow.id, token.hash, device, ip, expiresAt);

    db.prepare(`INSERT INTO login_history (user_id, ip_address, device_label, status) VALUES (?, ?, ?, 'success')`).run(
      userRow.id,
      ip,
      device,
    );
  })();

  const safeUser = db.prepare(`SELECT ${SAFE_USER_SELECT} FROM users WHERE id = ?`).get(userRow.id);
  setSessionCookie(res, req, token.raw, ttlMs);
  res.json({token: token.raw, user: safeUser});
});

app.post('/api/auth/forgot-password', (req, res) => {
  const {email} = req.body || {};
  if (typeof email !== 'string' || !isValidEmail(email.trim())) {
    res.status(400).json({error: 'Please enter a valid account email address.'});
    return;
  }
  const normalized = email.trim().toLowerCase();
  const account = db
    .prepare('SELECT id, username, auth_provider FROM users WHERE LOWER(email) = ? LIMIT 1')
    .get(normalized) as {id: number; username: string; auth_provider?: string} | undefined;

  if (account?.auth_provider === 'google') {
    res.json({
      ok: true,
      mode: 'google',
      message:
        'This email is connected with Google Sign-In. You do not need a separate password — simply click "Continue with Google" on the Login page.',
    });
    return;
  }

  if (account) {
    db.prepare(
      `INSERT INTO contact_messages (name, email, subject, message)
       VALUES (?, ?, 'Password Reset Request', ?)`,
    ).run(
      account.username,
      normalized,
      `Automated recovery request for @${account.username} (${normalized}) from ${getClientIp(req)}. Verify ownership and send reset assistance.`,
    );
  }

  res.json({
    ok: true,
    mode: 'support',
    message:
      'Your recovery request has been logged for our support team. Please reach us on WhatsApp or email ghufranking43@gmail.com to verify ownership and reset your password quickly.',
  });
});

app.post('/api/auth/logout', (req, res) => {
  const raw = extractSessionToken(req);
  if (raw) {
    db.prepare('UPDATE sessions SET revoked = 1 WHERE token_hash = ?').run(hashToken(raw));
  }
  clearSessionCookie(res, req);
  res.json({ok: true});
});

app.get('/api/auth/me', requireUserAuth, (req: AuthedRequest, res) => {
  res.json({user: req.user});
});

// ============================================================================
// CUSTOMER DASHBOARD ROUTES
// ============================================================================

app.get('/api/dashboard/overview', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) as total_orders,
        SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) as active_orders,
        SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed_orders,
        SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pending_orders
       FROM orders WHERE user_id = ?`,
    )
    .get(uid) as {
    total_orders: number;
    active_orders: number | null;
    completed_orders: number | null;
    pending_orders: number | null;
  };

  const recentOrders = db
    .prepare(
      `SELECT id, country_name, country_flag, service_name, phone_number, otp_code, sms_text, price_cents, status, refund_status, expires_at, created_at
       FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 6`,
    )
    .all(uid);

  const recentTransactions = db
    .prepare(
      `SELECT id, type, amount_cents, balance_after_cents, description, reference_id, created_at
       FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 6`,
    )
    .all(uid);

  const unreadNotifications = db
    .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(uid) as {c: number};

  const referralCount = db
    .prepare('SELECT COUNT(*) as c FROM users WHERE referred_by_user_id = ?')
    .get(uid) as {c: number};

  res.json({
    user: req.user,
    stats: {
      totalOrders: counts.total_orders || 0,
      activeOrders: counts.active_orders || 0,
      completedOrders: counts.completed_orders || 0,
      pendingOrders: counts.pending_orders || 0,
      unreadNotifications: unreadNotifications.c || 0,
      referralCount: referralCount.c || 0,
    },
    recentOrders,
    recentTransactions,
  });
});

// FAVORITES
app.get('/api/favorites', requireUserAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT inventory_id FROM user_favorites WHERE user_id = ?')
    .all(req.user!.id) as Array<{inventory_id: number}>;
  res.json({favoriteIds: rows.map((r) => r.inventory_id)});
});

app.post('/api/favorites/toggle', requireUserAuth, (req: AuthedRequest, res) => {
  const inventoryId = Number(req.body?.inventoryId);
  if (!Number.isInteger(inventoryId) || inventoryId <= 0) {
    res.status(400).json({error: 'Invalid inventory ID.'});
    return;
  }
  const existing = db
    .prepare('SELECT id FROM user_favorites WHERE user_id = ? AND inventory_id = ?')
    .get(req.user!.id, inventoryId);
  if (existing) {
    db.prepare('DELETE FROM user_favorites WHERE user_id = ? AND inventory_id = ?').run(req.user!.id, inventoryId);
    res.json({favorited: false});
  } else {
    db.prepare('INSERT OR IGNORE INTO user_favorites (user_id, inventory_id) VALUES (?, ?)').run(
      req.user!.id,
      inventoryId,
    );
    res.json({favorited: true});
  }
});

// BUY NUMBERS & ORDERS
app.get('/api/orders', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const rows = db
    .prepare(
      `SELECT id, country_id, service_id, country_name, country_flag, service_name,
              phone_number, otp_code, sms_text, price_cents, status, refund_status,
              provider_ref, order_source, expires_at, created_at
       FROM orders WHERE user_id = ? ORDER BY created_at DESC`,
    )
    .all(uid);
  res.json({orders: rows});
});

app.post('/api/orders', requireUserAuth, async (req: AuthedRequest, res) => {
  const inventoryId = Number(req.body?.inventoryId);
  if (!Number.isInteger(inventoryId) || inventoryId <= 0) {
    res.status(400).json({error: 'Invalid service selection.'});
    return;
  }
  const result = await executeSmsOrder(req.user!.id, inventoryId, 'web');
  if (!result.ok) {
    res.status(result.status).json({error: result.error, code: result.code});
    return;
  }
  res.status(201).json({order: result.order});
});

app.post('/api/orders/:id/refresh', requireUserAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const orderId = String(req.params.id || '');
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1')
    .get(orderId, uid) as
    | {id: string; provider_ref: string | null; provider_id: number | null; otp_code: string | null; status: string; service_name: string; phone_number: string | null}
    | undefined;

  if (!order) {
    res.status(404).json({error: 'Order not found.'});
    return;
  }

  if (order.status === 'Active' && order.provider_ref) {
    const polled = await fetchLiveSmsCode(order.provider_ref, order.provider_id);
    if (polled.otpCode && polled.otpCode !== order.otp_code) {
      db.prepare(`UPDATE orders SET otp_code = ?, sms_text = ?, status = 'Completed' WHERE id = ? AND user_id = ?`).run(
        polled.otpCode,
        polled.smsText || polled.otpCode,
        order.id,
        uid,
      );
      db.prepare(
        `INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'order', ?, ?)`,
      ).run(uid, `OTP Received (${order.id})`, `Code received for ${order.service_name}: ${polled.otpCode}`);

      if (req.user?.webhook_url) {
        void dispatchUserWebhook(req.user.webhook_url, {
          event: 'otp.received',
          orderId: order.id,
          service: order.service_name,
          phoneNumber: order.phone_number,
          otpCode: polled.otpCode,
          smsText: polled.smsText || polled.otpCode,
          timestamp: new Date().toISOString(),
        });
      }
    }
  }

  const updated = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, uid);
  res.json({order: updated});
});

app.post('/api/orders/:id/resend', requireUserAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const orderId = String(req.params.id || '');
  const order = db
    .prepare('SELECT id, provider_ref, provider_id, status FROM orders WHERE id = ? AND user_id = ? LIMIT 1')
    .get(orderId, uid) as {id: string; provider_ref: string | null; provider_id: number | null; status: string} | undefined;
  if (!order) {
    res.status(404).json({error: 'Order not found.'});
    return;
  }
  if (!order.provider_ref || (order.status !== 'Active' && order.status !== 'Completed')) {
    res.status(400).json({error: 'This order is not eligible for another SMS request.'});
    return;
  }
  await setLiveSmsOrderAction(order.provider_ref, 'resend', order.provider_id);
  db.prepare(`UPDATE orders SET status = 'Active' WHERE id = ? AND user_id = ?`).run(order.id, uid);
  const updated = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, uid);
  res.json({ok: true, order: updated, message: 'Requested another SMS from provider.'});
});

app.post('/api/orders/:id/cancel', requireUserAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const orderId = String(req.params.id || '');

  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1')
    .get(orderId, uid) as
    | {
        id: string;
        status: string;
        otp_code: string | null;
        price_cents: number;
        service_name: string;
        provider_ref: string | null;
        provider_id: number | null;
      }
    | undefined;

  if (!order) {
    res.status(404).json({error: 'Order not found.'});
    return;
  }

  if (order.status !== 'Active' && order.status !== 'Pending') {
    res.status(400).json({error: 'Only active or pending orders without a delivered message can be cancelled.'});
    return;
  }
  if (order.otp_code) {
    res.status(400).json({error: 'Orders with a received verification message are not eligible for cancellation.'});
    return;
  }

  if (order.provider_ref) {
    await setLiveSmsOrderAction(order.provider_ref, 'cancel', order.provider_id).catch(() => undefined);
  }

  const txnId = nextSeqId('TXN', 'transactions');
  const updated = db.transaction(() => {
    const userBal = db.prepare('SELECT wallet_balance_cents FROM users WHERE id = ?').get(uid) as {
      wallet_balance_cents: number;
    };
    const newBal = userBal.wallet_balance_cents + order.price_cents;

    db.prepare(`UPDATE orders SET status = 'Refunded', refund_status = 'Refunded' WHERE id = ? AND user_id = ?`).run(
      order.id,
      uid,
    );
    db.prepare('UPDATE users SET wallet_balance_cents = ? WHERE id = ?').run(newBal, uid);
    db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
       VALUES (?, ?, 'refund', ?, ?, ?, ?)`,
    ).run(txnId, uid, order.price_cents, newBal, `Order cancellation refund (${order.service_name})`, order.id);

    db.prepare(
      `INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'order', ?, ?)`,
    ).run(uid, `Order ${order.id} Refunded`, `Your wallet was credited $${(order.price_cents / 100).toFixed(2)} for cancelled order ${order.id}.`);

    return db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
  })();

  res.json({order: updated});
});

// DEVELOPER API CONNECT (User API Key & Webhook)
app.post('/api/developer/api-key', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const generated = generateUserApiKey();
  const nowIso = new Date().toISOString();
  db.prepare(
    'UPDATE users SET api_key_hash = ?, api_key_prefix = ?, api_key_created_at = ? WHERE id = ?',
  ).run(generated.hash, generated.prefix, nowIso, uid);

  res.json({
    apiKey: generated.raw,
    prefix: generated.prefix,
    createdAt: nowIso,
  });
});

app.delete('/api/developer/api-key', requireUserAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE users SET api_key_hash = NULL, api_key_prefix = NULL, api_key_created_at = NULL WHERE id = ?').run(
    req.user!.id,
  );
  res.json({ok: true});
});

app.patch('/api/developer/webhook', requireUserAuth, (req: AuthedRequest, res) => {
  const raw = String(req.body?.webhookUrl || '').trim();
  if (raw.length > 0 && !isAllowedExternalUrl(raw)) {
    res.status(400).json({error: 'Webhook URL must be a valid public HTTPS endpoint.'});
    return;
  }
  db.prepare('UPDATE users SET webhook_url = ? WHERE id = ?').run(raw.slice(0, 300), req.user!.id);
  const updated = db.prepare(`SELECT ${SAFE_USER_SELECT} FROM users WHERE id = ?`).get(req.user!.id);
  res.json({ok: true, user: updated});
});

// PUBLIC DEVELOPER REST API v1 (Authenticated via X-API-Key: rdx_live_...)
app.get('/api/v1/balance', requireApiKeyAuth, (req: AuthedRequest, res) => {
  res.json({
    ok: true,
    username: req.user!.username,
    balanceUsd: Number((req.user!.wallet_balance_cents / 100).toFixed(2)),
    balanceCents: req.user!.wallet_balance_cents,
    currency: 'USD',
  });
});

app.get('/api/v1/countries', requireApiKeyAuth, (_req, res) => {
  const countries = db
    .prepare('SELECT id, code, name, dial_code FROM countries WHERE enabled = 1 ORDER BY name ASC')
    .all();
  res.json({ok: true, countries});
});

app.get('/api/v1/services', requireApiKeyAuth, (_req, res) => {
  const services = db
    .prepare('SELECT id, slug, name, description FROM services WHERE enabled = 1 ORDER BY sort_order ASC')
    .all();
  res.json({ok: true, services});
});

app.get('/api/v1/prices', requireApiKeyAuth, (req, res) => {
  const countryCode = String(req.query.country || '').trim().toUpperCase();
  const serviceSlug = String(req.query.service || '').trim().toLowerCase();
  let sql = `
    SELECT i.id as route_id, c.code as country, c.name as country_name,
           s.slug as service, s.name as service_name,
           ROUND(i.price_cents / 100.0, 2) as price_usd, i.price_cents, i.stock
    FROM inventory i
    JOIN countries c ON c.id = i.country_id
    JOIN services s ON s.id = i.service_id
    WHERE i.enabled = 1 AND c.enabled = 1 AND s.enabled = 1
  `;
  const params: string[] = [];
  if (countryCode) {
    sql += ' AND UPPER(c.code) = ?';
    params.push(countryCode);
  }
  if (serviceSlug) {
    sql += ' AND LOWER(s.slug) = ?';
    params.push(serviceSlug);
  }
  sql += ' ORDER BY s.sort_order ASC, c.name ASC';
  const routes = db.prepare(sql).all(...params);
  res.json({ok: true, routes});
});

app.post('/api/v1/order', requireApiKeyAuth, async (req: AuthedRequest, res) => {
  let inventoryId = Number(req.body?.routeId || req.body?.inventoryId || 0);
  if (!inventoryId && req.body?.country && req.body?.service) {
    const found = db
      .prepare(
        `SELECT i.id FROM inventory i
         JOIN countries c ON c.id = i.country_id
         JOIN services s ON s.id = i.service_id
         WHERE UPPER(c.code) = ? AND LOWER(s.slug) = ? AND i.enabled = 1 LIMIT 1`,
      )
      .get(String(req.body.country).toUpperCase(), String(req.body.service).toLowerCase()) as {id: number} | undefined;
    if (found) inventoryId = found.id;
  }
  if (!Number.isInteger(inventoryId) || inventoryId <= 0) {
    res.status(400).json({ok: false, error: 'Provide routeId or valid country + service codes.'});
    return;
  }

  const result = await executeSmsOrder(req.user!.id, inventoryId, 'api');
  if (!result.ok) {
    res.status(result.status).json({ok: false, error: result.error, code: result.code});
    return;
  }
  res.status(201).json({
    ok: true,
    order: {
      id: result.order.id,
      phoneNumber: result.order.phone_number,
      service: result.order.service_name,
      country: result.order.country_name,
      status: result.order.status,
      priceUsd: Number((Number(result.order.price_cents) / 100).toFixed(2)),
      expiresAt: result.order.expires_at,
    },
  });
});

app.get('/api/v1/order/:id', requireApiKeyAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const orderId = String(req.params.id || '');
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1')
    .get(orderId, uid) as
    | {
        id: string;
        phone_number: string | null;
        otp_code: string | null;
        sms_text: string | null;
        status: string;
        provider_ref: string | null;
        provider_id: number | null;
        expires_at: string;
      }
    | undefined;
  if (!order) {
    res.status(404).json({ok: false, error: 'Order not found.'});
    return;
  }
  if (order.status === 'Active' && order.provider_ref) {
    const polled = await fetchLiveSmsCode(order.provider_ref, order.provider_id);
    if (polled.otpCode && polled.otpCode !== order.otp_code) {
      db.prepare(`UPDATE orders SET otp_code = ?, sms_text = ?, status = 'Completed' WHERE id = ?`).run(
        polled.otpCode,
        polled.smsText || polled.otpCode,
        order.id,
      );
      order.otp_code = polled.otpCode;
      order.sms_text = polled.smsText || polled.otpCode;
      order.status = 'Completed';
    }
  }
  res.json({
    ok: true,
    order: {
      id: order.id,
      phoneNumber: order.phone_number,
      otpCode: order.otp_code,
      smsText: order.sms_text,
      status: order.status,
      expiresAt: order.expires_at,
    },
  });
});

app.post('/api/v1/order/:id/cancel', requireApiKeyAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const orderId = String(req.params.id || '');
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1')
    .get(orderId, uid) as
    | {
        id: string;
        status: string;
        otp_code: string | null;
        price_cents: number;
        service_name: string;
        provider_ref: string | null;
        provider_id: number | null;
      }
    | undefined;
  if (!order) {
    res.status(404).json({ok: false, error: 'Order not found.'});
    return;
  }
  if (order.otp_code || (order.status !== 'Active' && order.status !== 'Pending')) {
    res.status(400).json({ok: false, error: 'Order cannot be cancelled.'});
    return;
  }
  if (order.provider_ref) {
    await setLiveSmsOrderAction(order.provider_ref, 'cancel', order.provider_id).catch(() => undefined);
  }
  const txnId = nextSeqId('TXN', 'transactions');
  db.transaction(() => {
    const u = db.prepare('SELECT wallet_balance_cents FROM users WHERE id = ?').get(uid) as {wallet_balance_cents: number};
    const nextBal = u.wallet_balance_cents + order.price_cents;
    db.prepare(`UPDATE orders SET status = 'Refunded', refund_status = 'Refunded' WHERE id = ?`).run(order.id);
    db.prepare('UPDATE users SET wallet_balance_cents = ? WHERE id = ?').run(nextBal, uid);
    db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
       VALUES (?, ?, 'refund', ?, ?, ?, ?)`,
    ).run(txnId, uid, order.price_cents, nextBal, `API cancellation refund (${order.service_name})`, order.id);
  })();
  res.json({ok: true, status: 'Refunded', refundedUsd: Number((order.price_cents / 100).toFixed(2))});
});

// REFERRALS
app.get('/api/referrals', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const settings = getSiteSettingsMap();
  const commissionPercent = Number(settings.referral_commission_percent || 5);
  const invited = db
    .prepare(
      `SELECT id, username, full_name, total_deposits_cents, created_at
       FROM users WHERE referred_by_user_id = ? ORDER BY created_at DESC LIMIT 50`,
    )
    .all(uid);
  const earningsHistory = db
    .prepare(
      `SELECT id, amount_cents, description, reference_id, created_at
       FROM transactions WHERE user_id = ? AND type = 'referral' ORDER BY created_at DESC LIMIT 50`,
    )
    .all(uid);

  res.json({
    referralCode: req.user!.referral_code,
    commissionPercent,
    totalEarnedCents: req.user!.referral_earnings_cents || 0,
    totalInvited: invited.length,
    invitedUsers: invited,
    earnings: earningsHistory,
  });
});

// WALLET, DEPOSITS, PROMO CODES & TRANSACTIONS
app.get('/api/wallet', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const deposits = db
    .prepare(
      `SELECT id, method_name, amount_cents, reference_code, proof_filename, status, admin_note, created_at, reviewed_at
       FROM deposits WHERE user_id = ? ORDER BY created_at DESC`,
    )
    .all(uid);
  const transactions = db
    .prepare(
      `SELECT id, type, amount_cents, balance_after_cents, description, reference_id, created_at
       FROM transactions WHERE user_id = ? ORDER BY created_at DESC`,
    )
    .all(uid);

  res.json({
    balanceCents: req.user!.wallet_balance_cents,
    totalDepositsCents: req.user!.total_deposits_cents,
    totalSpentCents: req.user!.total_spent_cents,
    deposits,
    transactions,
  });
});

app.post('/api/wallet/redeem-promo', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const rawCode = String(req.body?.code || '').trim().toUpperCase();
  if (rawCode.length < 3) {
    res.status(400).json({error: 'Please enter a valid promo code.'});
    return;
  }

  const promo = db
    .prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ? LIMIT 1')
    .get(rawCode) as
    | {
        id: number;
        code: string;
        bonus_type: 'fixed' | 'percent';
        bonus_value: number;
        max_uses: number;
        used_count: number;
        min_deposit_cents: number;
        expires_at: string | null;
        enabled: number;
      }
    | undefined;

  if (!promo || promo.enabled !== 1) {
    res.status(404).json({error: 'Promo code not found or inactive.'});
    return;
  }
  if (promo.expires_at && new Date(promo.expires_at).getTime() < Date.now()) {
    res.status(400).json({error: 'This promo code has expired.'});
    return;
  }
  if (promo.used_count >= promo.max_uses) {
    res.status(400).json({error: 'This promo code has reached its redemption limit.'});
    return;
  }
  const already = db
    .prepare('SELECT id FROM promo_redemptions WHERE promo_id = ? AND user_id = ?')
    .get(promo.id, uid);
  if (already) {
    res.status(400).json({error: 'You have already redeemed this promo code.'});
    return;
  }
  if (req.user!.total_deposits_cents < promo.min_deposit_cents) {
    res.status(400).json({
      error: `Minimum $${(promo.min_deposit_cents / 100).toFixed(2)} in approved deposits required to redeem this code.`,
    });
    return;
  }

  const bonusCents =
    promo.bonus_type === 'fixed'
      ? Math.max(1, Math.round(promo.bonus_value * 100))
      : Math.max(1, Math.round((Math.max(promo.min_deposit_cents, 500) * promo.bonus_value) / 100));

  const txnId = nextSeqId('TXN', 'transactions');
  db.transaction(() => {
    const u = db.prepare('SELECT wallet_balance_cents FROM users WHERE id = ?').get(uid) as {
      wallet_balance_cents: number;
    };
    const nextBal = u.wallet_balance_cents + bonusCents;
    db.prepare('UPDATE users SET wallet_balance_cents = ? WHERE id = ?').run(nextBal, uid);
    db.prepare('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?').run(promo.id);
    db.prepare('INSERT INTO promo_redemptions (promo_id, user_id, bonus_cents) VALUES (?, ?, ?)').run(
      promo.id,
      uid,
      bonusCents,
    );
    db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
       VALUES (?, ?, 'bonus', ?, ?, ?, ?)`,
    ).run(txnId, uid, bonusCents, nextBal, `Promo code bonus (${promo.code})`, promo.code);
    db.prepare(
      `INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'payment', ?, ?)`,
    ).run(uid, `Promo Code ${promo.code} Applied`, `$${(bonusCents / 100).toFixed(2)} bonus credited to your wallet.`);
  })();

  res.json({ok: true, bonusCents, message: `$${(bonusCents / 100).toFixed(2)} bonus added to your wallet!`});
});

app.post('/api/deposits', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const {paymentMethodId, amountDollars, referenceCode, proofImageBase64} = req.body || {};

  if (typeof paymentMethodId !== 'number' || !Number.isInteger(paymentMethodId)) {
    res.status(400).json({error: 'Please select a valid payment method.'});
    return;
  }

  const method = db
    .prepare('SELECT id, name, min_amount_cents, max_amount_cents, enabled FROM payment_methods WHERE id = ? LIMIT 1')
    .get(paymentMethodId) as
    | {id: number; name: string; min_amount_cents: number; max_amount_cents: number; enabled: number}
    | undefined;

  if (!method || !method.enabled) {
    res.status(404).json({error: 'Selected payment method is currently disabled.'});
    return;
  }

  const parsedAmount = Number(amountDollars);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    res.status(400).json({error: 'Please enter a valid deposit amount.'});
    return;
  }
  const amountCents = Math.round(parsedAmount * 100);
  if (amountCents < method.min_amount_cents || amountCents > method.max_amount_cents) {
    res.status(400).json({
      error: `Amount must be between $${(method.min_amount_cents / 100).toFixed(2)} and $${(method.max_amount_cents / 100).toFixed(2)}.`,
    });
    return;
  }

  if (typeof referenceCode !== 'string' || referenceCode.trim().length < 4 || referenceCode.trim().length > 100) {
    res.status(400).json({error: 'Please enter a valid transaction reference ID (4–100 characters).'});
    return;
  }

  let proofFilename: string | null = null;
  if (typeof proofImageBase64 === 'string' && proofImageBase64.trim().length > 0) {
    proofFilename = saveValidatedProofImage(proofImageBase64);
    if (!proofFilename) {
      res.status(400).json({error: 'Invalid payment proof image. Please upload a PNG, JPG, or WEBP file under 2MB.'});
      return;
    }
  } else {
    res.status(400).json({error: 'Please upload a screenshot or receipt of your payment proof.'});
    return;
  }

  const depositId = nextSeqId('DEP', 'deposits');
  db.transaction(() => {
    db.prepare(
      `INSERT INTO deposits (id, user_id, payment_method_id, method_name, amount_cents, reference_code, proof_filename, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending')`,
    ).run(depositId, uid, method.id, method.name, amountCents, referenceCode.trim(), proofFilename);

    db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'payment', ?, ?)`).run(
      uid,
      `Deposit ${depositId} Submitted`,
      `Your $${(amountCents / 100).toFixed(2)} deposit request via ${method.name} is pending verification.`,
    );
  })();

  const deposit = db.prepare('SELECT * FROM deposits WHERE id = ?').get(depositId);
  res.status(201).json({deposit});
});

app.post('/api/payments/create-checkout', requireUserAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const parsedAmount = Number(req.body?.amountDollars);
  const gw = getPaymentGatewayRuntimeConfig();

  if (!gw.configured) {
    res.status(503).json({
      error: 'Automated payment gateway is not configured yet. Please use a manual deposit method.',
      code: 'PROVIDER_NOT_CONFIGURED',
    });
    return;
  }

  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    res.status(400).json({error: 'Please enter a valid deposit amount.'});
    return;
  }
  const amountCents = Math.round(parsedAmount * 100);
  if (amountCents < gw.minAmountCents || amountCents > 500000) {
    res.status(400).json({
      error: `Amount must be between $${(gw.minAmountCents / 100).toFixed(2)} and $5,000.00.`,
    });
    return;
  }

  const depositId = nextSeqId('DEP', 'deposits');
  const origin = `${req.protocol}://${req.get('host')}`;
  const checkout = await createLivePaymentCheckout({
    depositId,
    amountCents,
    userEmail: req.user!.email,
    callbackUrl: `${origin}/api/payments/webhook`,
    returnUrl: `${origin}/dashboard`,
  });

  if (!checkout.ok) {
    res.status(checkout.code === 'PROVIDER_NOT_CONFIGURED' ? 503 : 502).json({
      error: checkout.message,
      code: checkout.code,
    });
    return;
  }

  db.prepare(
    `INSERT INTO deposits (id, user_id, payment_method_id, method_name, amount_cents, reference_code, proof_filename, status)
     VALUES (?, ?, 0, ?, ?, ?, NULL, 'Pending')`,
  ).run(depositId, uid, `${gw.gatewayName} (Auto)`, amountCents, checkout.gatewayRef);

  res.status(201).json({depositId, checkoutUrl: checkout.checkoutUrl});
});

app.post('/api/payments/webhook', (req, res) => {
  const gw = getPaymentGatewayRuntimeConfig();
  if (!gw.webhookSecret) {
    res.status(503).json({error: 'Webhook signing secret is not configured.'});
    return;
  }

  const sigHeader = String(req.headers['x-webhook-signature'] || req.headers['x-signature'] || '').trim();
  const cleanSig = sigHeader.startsWith('sha256=') ? sigHeader.slice(7) : sigHeader;
  const rawBuf = (req as unknown as {rawBody?: Buffer}).rawBody || Buffer.from(JSON.stringify(req.body || {}));
  const expectedHex = crypto.createHmac('sha256', gw.webhookSecret).update(rawBuf).digest('hex');

  if (!/^[a-f0-9]{64}$/i.test(cleanSig)) {
    res.status(401).json({error: 'Missing or invalid webhook signature.'});
    return;
  }

  const sigBuf = Buffer.from(cleanSig.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    res.status(401).json({error: 'Webhook signature mismatch.'});
    return;
  }

  const {orderId, depositId, status} = req.body || {};
  const targetId = String(orderId || depositId || '').trim();
  const normalizedStatus = String(status || '').trim().toLowerCase();

  if (!targetId) {
    res.status(400).json({error: 'Missing orderId/depositId in webhook payload.'});
    return;
  }
  if (!['paid', 'confirmed', 'completed', 'success', 'succeeded'].includes(normalizedStatus)) {
    res.json({ok: true, ignored: true});
    return;
  }

  const dep = db
    .prepare('SELECT id, user_id, amount_cents, method_name, status FROM deposits WHERE id = ? LIMIT 1')
    .get(targetId) as
    | {id: string; user_id: number; amount_cents: number; method_name: string; status: string}
    | undefined;

  if (!dep) {
    res.status(404).json({error: 'Deposit record not found.'});
    return;
  }
  if (dep.status === 'Approved') {
    res.json({ok: true, alreadyProcessed: true});
    return;
  }
  if (dep.status !== 'Pending') {
    res.status(409).json({error: 'Deposit is not in pending state.'});
    return;
  }

  const txnId = nextSeqId('TXN', 'transactions');
  db.transaction(() => {
    const freshDep = db.prepare('SELECT status FROM deposits WHERE id = ?').get(dep.id) as {status: string};
    if (freshDep.status !== 'Pending') return;

    db.prepare(
      `UPDATE deposits SET status = 'Approved', admin_note = 'Auto-verified via Payment Gateway Webhook', reviewed_at = datetime('now') WHERE id = ?`,
    ).run(dep.id);

    const u = db
      .prepare('SELECT wallet_balance_cents, total_deposits_cents FROM users WHERE id = ?')
      .get(dep.user_id) as {wallet_balance_cents: number; total_deposits_cents: number};
    const nextBal = u.wallet_balance_cents + dep.amount_cents;
    db.prepare('UPDATE users SET wallet_balance_cents = ?, total_deposits_cents = ? WHERE id = ?').run(
      nextBal,
      u.total_deposits_cents + dep.amount_cents,
      dep.user_id,
    );
    db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
       VALUES (?, ?, 'deposit', ?, ?, ?, ?)`,
    ).run(txnId, dep.user_id, dep.amount_cents, nextBal, `Instant deposit (${dep.method_name})`, dep.id);
    db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'payment', ?, ?)`).run(
      dep.user_id,
      `Instant Payment Received (${dep.id})`,
      `Your $${(dep.amount_cents / 100).toFixed(2)} automatic deposit was confirmed and credited.`,
    );
    creditReferralCommission(dep.user_id, dep.amount_cents, dep.id);
  })();

  res.json({ok: true, credited: true});
});

app.get('/api/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!/^proof_[a-f0-9-]+\.(png|jpg|webp)$/i.test(filename)) {
    res.status(400).json({error: 'Invalid filename.'});
    return;
  }

  const raw = extractBearer(req);
  if (!raw) {
    res.status(401).json({error: 'Authentication required.'});
    return;
  }
  const tokenHash = hashToken(raw);
  const adminSess = db.prepare('SELECT id FROM admin_sessions WHERE token_hash = ?').get(tokenHash);

  if (!adminSess) {
    const userSess = db
      .prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND revoked = 0')
      .get(tokenHash) as {user_id: number} | undefined;
    if (!userSess) {
      res.status(401).json({error: 'Unauthorized.'});
      return;
    }
    const owns = db
      .prepare('SELECT id FROM deposits WHERE proof_filename = ? AND user_id = ? LIMIT 1')
      .get(filename, userSess.user_id);
    if (!owns) {
      res.status(403).json({error: 'Forbidden.'});
      return;
    }
  }

  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({error: 'File not found.'});
    return;
  }
  res.sendFile(resolved);
});

// SUPPORT TICKETS
app.get('/api/tickets', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const tickets = db
    .prepare(
      'SELECT id, subject, category, priority, status, created_at, updated_at FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC',
    )
    .all(uid) as Array<{
    id: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    created_at: string;
    updated_at: string;
  }>;

  const msgStmt = db.prepare(
    'SELECT id, sender_role, sender_name, message, created_at FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC',
  );
  res.json({tickets: tickets.map((t) => ({...t, messages: msgStmt.all(t.id)}))});
});

app.post('/api/tickets', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const {subject, category, priority, message} = req.body || {};

  if (typeof subject !== 'string' || subject.trim().length < 4 || subject.trim().length > 140) {
    res.status(400).json({error: 'Subject must be 4–140 characters.'});
    return;
  }
  if (typeof message !== 'string' || message.trim().length < 10 || message.trim().length > 3000) {
    res.status(400).json({error: 'Please enter a detailed message (at least 10 characters).'});
    return;
  }

  const allowedCategories = ['Orders & Numbers', 'Wallet & Deposits', 'API Connect', 'Account Security', 'General'];
  const cleanCat = allowedCategories.includes(category) ? category : 'General';
  const cleanPriority = ['Normal', 'High', 'Urgent'].includes(priority) ? priority : 'Normal';
  const ticketId = nextSeqId('TKT', 'support_tickets');

  db.transaction(() => {
    db.prepare(
      `INSERT INTO support_tickets (id, user_id, subject, category, priority, status)
       VALUES (?, ?, ?, ?, ?, 'Open')`,
    ).run(ticketId, uid, subject.trim(), cleanCat, cleanPriority);

    db.prepare(
      `INSERT INTO ticket_messages (ticket_id, sender_role, sender_name, message)
       VALUES (?, 'user', ?, ?)`,
    ).run(ticketId, req.user!.full_name, message.trim());

    db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'support', ?, ?)`).run(
      uid,
      `Ticket ${ticketId} Opened`,
      `Support received your request: "${subject.trim()}".`,
    );
  })();

  res.status(201).json({ticketId});
});

app.post('/api/tickets/:id/reply', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const ticketId = String(req.params.id || '');
  const {message} = req.body || {};

  if (typeof message !== 'string' || message.trim().length < 2 || message.trim().length > 3000) {
    res.status(400).json({error: 'Reply cannot be empty.'});
    return;
  }

  const ticket = db
    .prepare('SELECT id, status FROM support_tickets WHERE id = ? AND user_id = ? LIMIT 1')
    .get(ticketId, uid) as {id: string; status: string} | undefined;
  if (!ticket) {
    res.status(404).json({error: 'Support ticket not found.'});
    return;
  }

  db.transaction(() => {
    db.prepare(
      `INSERT INTO ticket_messages (ticket_id, sender_role, sender_name, message) VALUES (?, 'user', ?, ?)`,
    ).run(ticketId, req.user!.full_name, message.trim());
    db.prepare(`UPDATE support_tickets SET status = 'Open', updated_at = datetime('now') WHERE id = ?`).run(ticketId);
  })();

  res.json({ok: true});
});

// NOTIFICATIONS
app.get('/api/notifications', requireUserAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT id, category, title, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id);
  res.json({notifications: rows});
});

app.post('/api/notifications/read-all', requireUserAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ok: true});
});

app.post('/api/notifications/:id/read', requireUserAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({error: 'Invalid notification ID.'});
    return;
  }
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id);
  res.json({ok: true});
});

// PROFILE, SETTINGS, SECURITY & SESSIONS
app.patch('/api/profile', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const {fullName, loginAlerts, twoFactorEnabled, defaultCountryCode} = req.body || {};

  if (typeof fullName === 'string') {
    if (fullName.trim().length < 2 || fullName.trim().length > 80) {
      res.status(400).json({error: 'Full name must be 2–80 characters.'});
      return;
    }
    db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(fullName.trim(), uid);
  }
  if (typeof loginAlerts === 'boolean') {
    db.prepare('UPDATE users SET login_alerts = ? WHERE id = ?').run(loginAlerts ? 1 : 0, uid);
  }
  if (typeof twoFactorEnabled === 'boolean') {
    db.prepare('UPDATE users SET two_factor_enabled = ? WHERE id = ?').run(twoFactorEnabled ? 1 : 0, uid);
  }
  if (typeof defaultCountryCode === 'string') {
    db.prepare('UPDATE users SET default_country_code = ? WHERE id = ?').run(
      defaultCountryCode.trim().toUpperCase().slice(0, 6),
      uid,
    );
  }

  const updated = db.prepare(`SELECT ${SAFE_USER_SELECT} FROM users WHERE id = ?`).get(uid);
  res.json({user: updated});
});

app.post('/api/profile/verify-email', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(uid);
  db.prepare(
    `INSERT INTO notifications (user_id, category, title, message)
     VALUES (?, 'security', 'Email Verified', 'Your account email address has been verified for security alerts.')`,
  ).run(uid);
  res.json({ok: true});
});

app.post('/api/profile/change-password', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const {currentPassword, newPassword, confirmPassword} = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(400).json({error: 'New password must be at least 8 characters.'});
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({error: 'New passwords do not match.'});
    return;
  }

  const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(uid) as {password_hash: string};
  if (!verifyPassword(currentPassword, userRow.password_hash)) {
    res.status(401).json({error: 'Current password is incorrect.'});
    return;
  }

  const nextHash = hashPassword(newPassword);
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, uid);
    db.prepare(
      `INSERT INTO notifications (user_id, category, title, message)
       VALUES (?, 'security', 'Password Updated', 'Your account password was changed successfully.')`,
    ).run(uid);
  })();

  res.json({ok: true});
});

app.get('/api/security/sessions', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const sessions = db
    .prepare(
      `SELECT id, device_label, ip_address, created_at, last_active_at, expires_at
       FROM sessions WHERE user_id = ? AND revoked = 0 ORDER BY last_active_at DESC`,
    )
    .all(uid) as Array<{
    id: number;
    device_label: string;
    ip_address: string;
    created_at: string;
    last_active_at: string;
    expires_at: string;
  }>;

  const history = db
    .prepare(
      `SELECT id, ip_address, device_label, status, created_at
       FROM login_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
    )
    .all(uid);

  res.json({
    sessions: sessions.map((s) => ({...s, isCurrent: s.id === req.sessionId})),
    loginHistory: history,
  });
});

app.post('/api/security/sessions/:id/revoke', requireUserAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId)) {
    res.status(400).json({error: 'Invalid session ID.'});
    return;
  }
  db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ? AND user_id = ?').run(targetId, uid);
  res.json({ok: true});
});

app.post('/api/security/sessions/revoke-others', requireUserAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ? AND id != ?').run(req.user!.id, req.sessionId || -1);
  res.json({ok: true});
});

// ============================================================================
// PRIVATE SUPER ADMIN API (/admin)
// ============================================================================

app.get('/api/admin/status', (_req, res) => {
  res.json({
    configured: isAdminConfigured(),
    googleAdminEnabled: Boolean(getVerifiedFirebaseProjectId()),
  });
});

app.post('/api/admin/claim', (req, res) => {
  if (isAdminConfigured()) {
    res.status(403).json({error: 'Admin passcode is already configured.'});
    return;
  }
  const {passcode} = req.body || {};
  if (typeof passcode !== 'string' || passcode.length < 8) {
    res.status(400).json({error: 'Choose an admin passcode of at least 8 characters.'});
    return;
  }

  const hash = hashPassword(passcode);
  const token = generateToken();
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

  db.transaction(() => {
    db.prepare('INSERT INTO admin_credentials (id, password_hash) VALUES (1, ?)').run(hash);
    db.prepare('INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)').run(token.hash, expiresAt);
  })();
  logAudit('admin', 'admin.claim', 'Initial admin passcode claimed');
  res.status(201).json({token: token.raw});
});

app.post('/api/admin/login', (req, res) => {
  if (!isAdminConfigured()) {
    res.status(400).json({error: 'Admin passcode has not been claimed yet.'});
    return;
  }
  const {passcode} = req.body || {};
  if (typeof passcode !== 'string' || !verifyAdminPasscode(passcode)) {
    res.status(401).json({error: 'Invalid admin passcode.'});
    return;
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)').run(token.hash, expiresAt);
  logAudit('admin', 'admin.login', 'Passcode login');
  res.json({token: token.raw});
});

app.post('/api/admin/google-login', async (req, res) => {
  const {idToken} = req.body || {};
  if (typeof idToken !== 'string' || idToken.trim().length < 20) {
    res.status(400).json({error: 'Invalid Google verification token.'});
    return;
  }
  try {
    const verified = await verifyGoogleFirebaseIdToken(idToken);
    const allowedOwnerEmail = (process.env.ADMIN_EMAIL || 'ghufrankingrdx12@gmail.com').trim().toLowerCase();
    if (!verified || verified.email !== allowedOwnerEmail) {
      res.status(403).json({error: 'This Google account is not authorized as Super Admin.'});
      return;
    }
    const token = generateToken();
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)').run(token.hash, expiresAt);
    logAudit(verified.email, 'admin.google_login', 'Owner Google login');
    res.json({token: token.raw});
  } catch {
    res.status(401).json({error: 'Google Admin verification failed.'});
  }
});

app.post('/api/admin/change-passcode', requireAdminAuth, (req, res) => {
  const {newPasscode} = req.body || {};
  if (typeof newPasscode !== 'string' || newPasscode.length < 8) {
    res.status(400).json({error: 'New passcode must be at least 8 characters.'});
    return;
  }
  const hash = hashPassword(newPasscode);
  db.prepare(
    `INSERT INTO admin_credentials (id, password_hash, claimed_at) VALUES (1, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET password_hash = excluded.password_hash, claimed_at = datetime('now')`,
  ).run(hash);
  logAudit('admin', 'admin.change_passcode', 'Admin passcode updated');
  res.json({ok: true, message: 'Admin passcode updated successfully.'});
});

app.get('/api/admin/overview', requireAdminAuth, (_req, res) => {
  const settings = getSiteSettingsMap();
  const currencyRates = getParsedCurrencyRates(settings);
  const countries = db.prepare('SELECT * FROM countries ORDER BY name ASC').all();
  const services = db.prepare('SELECT * FROM services ORDER BY sort_order ASC, name ASC').all();
  const inventory = db
    .prepare(
      `SELECT i.*, c.name as country_name, c.flag as country_flag, c.code as country_code,
              s.name as service_name, s.slug as service_slug
       FROM inventory i
       JOIN countries c ON c.id = i.country_id
       JOIN services s ON s.id = i.service_id
       ORDER BY s.sort_order ASC, c.name ASC`,
    )
    .all();
  const paymentMethods = db.prepare('SELECT * FROM payment_methods ORDER BY id ASC').all();
  const deposits = db
    .prepare(
      `SELECT d.*, u.username, u.email
       FROM deposits d JOIN users u ON u.id = d.user_id
       ORDER BY d.created_at DESC LIMIT 200`,
    )
    .all();
  const tickets = db
    .prepare(
      `SELECT t.*, u.username, u.email
       FROM support_tickets t JOIN users u ON u.id = t.user_id
       ORDER BY t.updated_at DESC LIMIT 100`,
    )
    .all() as Array<Record<string, unknown> & {id: string}>;
  const ticketMsgStmt = db.prepare(
    'SELECT id, sender_role, sender_name, message, created_at FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC',
  );
  const enrichedTickets = tickets.map((t) => ({...t, messages: ticketMsgStmt.all(t.id)}));

  const users = db
    .prepare(
      `SELECT id, full_name, username, email, auth_provider, email_verified, is_suspended,
              wallet_balance_cents, total_deposits_cents, total_spent_cents,
              referral_code, referral_earnings_cents, created_at
       FROM users ORDER BY created_at DESC LIMIT 200`,
    )
    .all();

  const orders = db
    .prepare(
      `SELECT o.*, u.username
       FROM orders o JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC LIMIT 200`,
    )
    .all();

  const contactMessages = db
    .prepare('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 100')
    .all();

  const promos = db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC').all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60').all();

  const smsProviderRows = db
    .prepare('SELECT * FROM sms_providers ORDER BY is_primary DESC, id ASC')
    .all() as SmsProviderRecord[];

  const smsProviders = smsProviderRows.map((p) => ({
    id: p.id,
    name: p.name,
    protocol: p.protocol,
    base_url: p.base_url,
    has_api_key: p.api_key.trim().length > 0,
    masked_key: p.api_key.trim().length > 4 ? `••••${p.api_key.trim().slice(-4)}` : '',
    profit_margin_percent: p.profit_margin_percent,
    is_primary: p.is_primary,
    enabled: p.enabled,
    last_balance: p.last_balance,
    last_status: p.last_status,
    last_tested_at: p.last_tested_at,
  }));

  const gwRow = db.prepare('SELECT * FROM payment_gateway_config WHERE id = 1').get() as
    | {
        gateway_name: string;
        checkout_url: string;
        api_key: string;
        webhook_secret: string;
        min_amount_cents: number;
        enabled: number;
        updated_at: string;
      }
    | undefined;

  const paymentGateway = {
    gateway_name: gwRow?.gateway_name || 'Automated Payment Gateway',
    checkout_url: gwRow?.checkout_url || '',
    has_api_key: Boolean(gwRow?.api_key.trim()),
    masked_api_key: gwRow && gwRow.api_key.trim().length > 4 ? `••••${gwRow.api_key.trim().slice(-4)}` : '',
    has_webhook_secret: Boolean(gwRow?.webhook_secret.trim()),
    masked_webhook_secret:
      gwRow && gwRow.webhook_secret.trim().length > 4 ? `••••${gwRow.webhook_secret.trim().slice(-4)}` : '',
    min_amount_cents: gwRow?.min_amount_cents ?? 200,
    enabled: gwRow?.enabled ?? 0,
    updated_at: gwRow?.updated_at || '',
  };

  // Financial KPIs
  const metrics = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status IN ('Completed','Active') THEN price_cents ELSE 0 END), 0) as revenue_cents,
        COALESCE(SUM(CASE WHEN status IN ('Completed','Active') THEN (price_cents - cost_cents) ELSE 0 END), 0) as profit_cents,
        SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) as active_orders
       FROM orders`,
    )
    .get() as {revenue_cents: number; profit_cents: number; active_orders: number | null};

  const approvedDepositsTotal = db
    .prepare(`SELECT COALESCE(SUM(amount_cents), 0) as total FROM deposits WHERE status = 'Approved'`)
    .get() as {total: number};

  res.json({
    settings,
    currencyRates,
    smsProviders,
    paymentGateway,
    providersStatus: getProviderStatus(),
    metrics: {
      revenueCents: metrics.revenue_cents || 0,
      profitCents: metrics.profit_cents || 0,
      activeOrders: metrics.active_orders || 0,
      approvedDepositsCents: approvedDepositsTotal.total || 0,
    },
    countries,
    services,
    inventory,
    paymentMethods,
    deposits,
    tickets: enrichedTickets,
    users,
    orders,
    promos,
    contactMessages,
    auditLogs,
  });
});

// ADMIN SETTINGS
app.put('/api/admin/settings', requireAdminAuth, (req, res) => {
  const updates = req.body || {};
  const allowedKeys = [
    'brand_name',
    'agency_name',
    'tagline',
    'logo_url',
    'announcement_enabled',
    'announcement_text',
    'support_whatsapp',
    'support_telegram',
    'support_email',
    'youtube_channel_url',
    'whatsapp_channel_url',
    'maintenance_mode',
    'maintenance_message',
    'referral_commission_percent',
    'order_expiry_minutes',
    'min_deposit_usd',
    'currency_rates',
  ];
  const stmt = db.prepare(
    `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  );
  for (const key of allowedKeys) {
    if (typeof updates[key] === 'string') {
      stmt.run(key, updates[key].slice(0, 1000));
    }
  }
  logAudit('admin', 'settings.update', 'Updated site & brand settings');
  res.json({settings: getSiteSettingsMap()});
});

// ADMIN MULTI-PROVIDER SMS API CONNECT
app.post('/api/admin/sms-providers', requireAdminAuth, (req, res) => {
  const {name, protocol, baseUrl, apiKey, profitMarginPercent, isPrimary, enabled} = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({error: 'Provider name is required.'});
    return;
  }
  if (!isAllowedExternalUrl(baseUrl)) {
    res.status(400).json({error: 'Provider Base URL must be a valid public HTTPS URL (e.g. https://api.sms-activate.org).'});
    return;
  }
  if (typeof apiKey !== 'string' || apiKey.trim().length < 4) {
    res.status(400).json({error: 'Valid provider API key is required.'});
    return;
  }
  const cleanProtocol: SmsProtocol = ['sms_activate', 'fivesim', 'smspool', 'rest_bearer', 'query_api'].includes(protocol)
    ? protocol
    : 'sms_activate';
  const margin = Number.isFinite(Number(profitMarginPercent))
    ? Math.max(0, Math.min(500, Math.round(Number(profitMarginPercent))))
    : 25;

  const info = db.transaction(() => {
    const countRow = db.prepare('SELECT COUNT(*) as c FROM sms_providers').get() as {c: number};
    const makePrimary = isPrimary === true || countRow.c === 0;
    if (makePrimary) {
      db.prepare('UPDATE sms_providers SET is_primary = 0').run();
    }
    return db
      .prepare(
        `INSERT INTO sms_providers (name, protocol, base_url, api_key, profit_margin_percent, is_primary, enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        name.trim().slice(0, 100),
        cleanProtocol,
        baseUrl.trim().slice(0, 300),
        apiKey.trim(),
        margin,
        makePrimary ? 1 : 0,
        enabled === false ? 0 : 1,
      );
  })();

  logAudit('admin', 'provider.add', `Added SMS provider: ${name.trim()}`);
  res.status(201).json({id: info.lastInsertRowid, providersStatus: getProviderStatus()});
});

app.put('/api/admin/sms-providers/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({error: 'Invalid provider ID.'});
    return;
  }
  const existing = db.prepare('SELECT * FROM sms_providers WHERE id = ?').get(id) as SmsProviderRecord | undefined;
  if (!existing) {
    res.status(404).json({error: 'Provider not found.'});
    return;
  }
  const {name, protocol, baseUrl, apiKey, profitMarginPercent, enabled} = req.body || {};
  if (typeof baseUrl === 'string' && baseUrl.trim().length > 0 && !isAllowedExternalUrl(baseUrl)) {
    res.status(400).json({error: 'Base URL must be a valid public HTTPS URL.'});
    return;
  }
  const cleanProtocol: SmsProtocol = ['sms_activate', 'fivesim', 'smspool', 'rest_bearer', 'query_api'].includes(protocol)
    ? protocol
    : existing.protocol;
  const finalKey = typeof apiKey === 'string' && apiKey.trim().length > 0 ? apiKey.trim() : existing.api_key;
  const margin = Number.isFinite(Number(profitMarginPercent))
    ? Math.max(0, Math.min(500, Math.round(Number(profitMarginPercent))))
    : existing.profit_margin_percent;

  db.prepare(
    `UPDATE sms_providers
     SET name = ?, protocol = ?, base_url = ?, api_key = ?, profit_margin_percent = ?, enabled = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : existing.name,
    cleanProtocol,
    typeof baseUrl === 'string' && baseUrl.trim() ? baseUrl.trim().slice(0, 300) : existing.base_url,
    finalKey,
    margin,
    typeof enabled === 'boolean' ? (enabled ? 1 : 0) : existing.enabled,
    id,
  );

  res.json({ok: true, providersStatus: getProviderStatus()});
});

app.post('/api/admin/sms-providers/:id/primary', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({error: 'Invalid provider ID.'});
    return;
  }
  db.transaction(() => {
    db.prepare('UPDATE sms_providers SET is_primary = 0').run();
    db.prepare('UPDATE sms_providers SET is_primary = 1, enabled = 1 WHERE id = ?').run(id);
  })();
  res.json({ok: true, providersStatus: getProviderStatus()});
});

app.post('/api/admin/sms-providers/:id/test', requireAdminAuth, async (req, res) => {
  const id = Number(req.params.id);
  const provider = db.prepare('SELECT * FROM sms_providers WHERE id = ?').get(id) as SmsProviderRecord | undefined;
  if (!provider) {
    res.status(404).json({error: 'Provider not found.'});
    return;
  }
  const result = await testSmsProviderConnection({
    protocol: provider.protocol,
    baseUrl: provider.base_url,
    apiKey: provider.api_key,
  });
  db.prepare(
    `UPDATE sms_providers SET last_balance = ?, last_status = ?, last_tested_at = datetime('now') WHERE id = ?`,
  ).run(result.balance ?? provider.last_balance, result.ok ? 'connected' : 'error', id);
  res.json(result);
});

app.post('/api/admin/sms-providers/:id/sync', requireAdminAuth, async (req, res) => {
  const id = Number(req.params.id);
  const provider = db.prepare('SELECT * FROM sms_providers WHERE id = ?').get(id) as SmsProviderRecord | undefined;
  if (!provider) {
    res.status(404).json({error: 'Provider not found.'});
    return;
  }
  const result = await syncInventoryFromSmsProvider(provider);
  logAudit('admin', 'provider.sync', `${provider.name}: ${result.message}`);
  res.json(result);
});

app.delete('/api/admin/sms-providers/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM sms_providers WHERE id = ?').run(id);
  res.json({ok: true, providersStatus: getProviderStatus()});
});

// ADMIN PAYMENT GATEWAY
app.put('/api/admin/payment-gateway', requireAdminAuth, (req, res) => {
  const {gatewayName, checkoutUrl, apiKey, webhookSecret, minAmountCents, enabled} = req.body || {};

  if (typeof checkoutUrl === 'string' && checkoutUrl.trim().length > 0 && !isAllowedExternalUrl(checkoutUrl)) {
    res.status(400).json({error: 'Checkout API URL must be a valid public HTTPS URL.'});
    return;
  }

  const existing = db
    .prepare('SELECT api_key, webhook_secret FROM payment_gateway_config WHERE id = 1')
    .get() as {api_key: string; webhook_secret: string} | undefined;

  const finalApiKey =
    typeof apiKey === 'string' && apiKey.trim().length > 0 ? apiKey.trim() : existing?.api_key || '';
  const finalSecret =
    typeof webhookSecret === 'string' && webhookSecret.trim().length > 0
      ? webhookSecret.trim()
      : existing?.webhook_secret || '';
  const minC =
    typeof minAmountCents === 'number' && Number.isInteger(minAmountCents) && minAmountCents >= 50
      ? minAmountCents
      : 200;

  db.prepare(
    `INSERT INTO payment_gateway_config (id, gateway_name, checkout_url, api_key, webhook_secret, min_amount_cents, enabled, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       gateway_name = excluded.gateway_name,
       checkout_url = excluded.checkout_url,
       api_key = excluded.api_key,
       webhook_secret = excluded.webhook_secret,
       min_amount_cents = excluded.min_amount_cents,
       enabled = excluded.enabled,
       updated_at = datetime('now')`,
  ).run(
    typeof gatewayName === 'string' && gatewayName.trim()
      ? gatewayName.trim().slice(0, 100)
      : 'Automated Payment Gateway',
    typeof checkoutUrl === 'string' ? checkoutUrl.trim().slice(0, 300) : '',
    finalApiKey,
    finalSecret,
    minC,
    enabled ? 1 : 0,
  );

  res.json({ok: true, providersStatus: getProviderStatus()});
});

// ADMIN COUNTRIES, SERVICES & INVENTORY
app.post('/api/admin/countries', requireAdminAuth, (req, res) => {
  const {code, name, flag, dialCode, providerCountryId} = req.body || {};
  if (
    typeof code !== 'string' ||
    typeof name !== 'string' ||
    typeof flag !== 'string' ||
    typeof dialCode !== 'string' ||
    !/^[A-Z]{2,3}$/.test(code.trim().toUpperCase())
  ) {
    res.status(400).json({error: 'Provide valid ISO code, country name, flag, and dial code.'});
    return;
  }
  try {
    const info = db
      .prepare('INSERT INTO countries (code, name, flag, dial_code, provider_country_id, enabled) VALUES (?, ?, ?, ?, ?, 1)')
      .run(
        code.trim().toUpperCase(),
        name.trim().slice(0, 80),
        flag.trim().slice(0, 16),
        dialCode.trim().slice(0, 12),
        typeof providerCountryId === 'string' ? providerCountryId.trim().slice(0, 32) : '',
      );
    res.status(201).json({id: info.lastInsertRowid});
  } catch {
    res.status(409).json({error: 'Country code already exists.'});
  }
});

app.patch('/api/admin/countries/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const {enabled, providerCountryId} = req.body || {};
  if (!Number.isInteger(id)) {
    res.status(400).json({error: 'Invalid country ID.'});
    return;
  }
  if (typeof enabled === 'boolean') {
    db.prepare('UPDATE countries SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  }
  if (typeof providerCountryId === 'string') {
    db.prepare('UPDATE countries SET provider_country_id = ? WHERE id = ?').run(providerCountryId.trim().slice(0, 32), id);
  }
  res.json({ok: true});
});

app.delete('/api/admin/countries/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM countries WHERE id = ?').run(Number(req.params.id));
  res.json({ok: true});
});

app.post('/api/admin/services', requireAdminAuth, (req, res) => {
  const {slug, name, description, providerServiceCode} = req.body || {};
  if (typeof slug !== 'string' || typeof name !== 'string' || !/^[a-z0-9_-]{2,40}$/.test(slug.trim().toLowerCase())) {
    res.status(400).json({error: 'Provide valid lowercase slug and service name.'});
    return;
  }
  try {
    const info = db
      .prepare(
        `INSERT INTO services (slug, name, category, description, provider_service_code, enabled, sort_order)
         VALUES (?, ?, 'platform', ?, ?, 1, 20)`,
      )
      .run(
        slug.trim().toLowerCase(),
        name.trim().slice(0, 80),
        typeof description === 'string' && description.trim()
          ? description.trim().slice(0, 240)
          : `Supported verification numbers for ${name.trim()}.`,
        typeof providerServiceCode === 'string' ? providerServiceCode.trim().slice(0, 32) : '',
      );
    res.status(201).json({id: info.lastInsertRowid});
  } catch {
    res.status(409).json({error: 'Service slug already exists.'});
  }
});

app.patch('/api/admin/services/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const {enabled, providerServiceCode} = req.body || {};
  if (!Number.isInteger(id)) {
    res.status(400).json({error: 'Invalid service ID.'});
    return;
  }
  if (typeof enabled === 'boolean') {
    db.prepare('UPDATE services SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  }
  if (typeof providerServiceCode === 'string') {
    db.prepare('UPDATE services SET provider_service_code = ? WHERE id = ?').run(providerServiceCode.trim().slice(0, 32), id);
  }
  res.json({ok: true});
});

app.delete('/api/admin/services/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM services WHERE id = ?').run(Number(req.params.id));
  res.json({ok: true});
});

app.post('/api/admin/inventory', requireAdminAuth, (req, res) => {
  const {countryId, serviceId, costCents, priceCents, stock} = req.body || {};
  if (
    !Number.isInteger(countryId) ||
    !Number.isInteger(serviceId) ||
    !Number.isInteger(priceCents) ||
    priceCents < 0 ||
    !Number.isInteger(stock) ||
    stock < 0
  ) {
    res.status(400).json({error: 'Invalid route pricing or stock values.'});
    return;
  }
  const cleanCost = Number.isInteger(costCents) && costCents >= 0 ? costCents : Math.round(priceCents * 0.78);
  db.prepare(
    `INSERT INTO inventory (country_id, service_id, cost_cents, price_cents, stock, provider_supported, enabled)
     VALUES (?, ?, ?, ?, ?, 1, 1)
     ON CONFLICT(country_id, service_id) DO UPDATE SET
       cost_cents = excluded.cost_cents,
       price_cents = excluded.price_cents,
       stock = excluded.stock,
       enabled = 1,
       updated_at = datetime('now')`,
  ).run(countryId, serviceId, cleanCost, priceCents, stock);
  res.status(201).json({ok: true});
});

app.patch('/api/admin/inventory/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const {costCents, priceCents, stock, enabled} = req.body || {};
  if (!Number.isInteger(id)) {
    res.status(400).json({error: 'Invalid inventory ID.'});
    return;
  }
  if (typeof costCents === 'number' && Number.isInteger(costCents) && costCents >= 0) {
    db.prepare(`UPDATE inventory SET cost_cents = ?, updated_at = datetime('now') WHERE id = ?`).run(costCents, id);
  }
  if (typeof priceCents === 'number' && Number.isInteger(priceCents) && priceCents >= 0) {
    db.prepare(`UPDATE inventory SET price_cents = ?, updated_at = datetime('now') WHERE id = ?`).run(priceCents, id);
  }
  if (typeof stock === 'number' && Number.isInteger(stock) && stock >= 0) {
    db.prepare(`UPDATE inventory SET stock = ?, updated_at = datetime('now') WHERE id = ?`).run(stock, id);
  }
  if (typeof enabled === 'boolean') {
    db.prepare(`UPDATE inventory SET enabled = ?, updated_at = datetime('now') WHERE id = ?`).run(enabled ? 1 : 0, id);
  }
  res.json({ok: true});
});

app.post('/api/admin/inventory/apply-margin', requireAdminAuth, (req, res) => {
  const marginPercent = Number(req.body?.marginPercent);
  if (!Number.isFinite(marginPercent) || marginPercent < 0 || marginPercent > 500) {
    res.status(400).json({error: 'Profit margin must be between 0% and 500%.'});
    return;
  }
  const rows = db.prepare('SELECT id, cost_cents FROM inventory').all() as Array<{id: number; cost_cents: number}>;
  const upd = db.prepare(`UPDATE inventory SET price_cents = ?, updated_at = datetime('now') WHERE id = ?`);
  db.transaction(() => {
    for (const r of rows) {
      const selling = Math.max(5, Math.round((r.cost_cents * (1 + marginPercent / 100)) / 5) * 5);
      upd.run(selling, r.id);
    }
  })();
  logAudit('admin', 'inventory.margin', `Applied ${marginPercent}% margin across ${rows.length} routes`);
  res.json({ok: true, updatedCount: rows.length});
});

// ADMIN ORDERS MONITOR
app.post('/api/admin/orders/:id/refund', requireAdminAuth, async (req, res) => {
  const orderId = String(req.params.id || '');
  const order = db.prepare('SELECT * FROM orders WHERE id = ? LIMIT 1').get(orderId) as
    | {
        id: string;
        user_id: number;
        price_cents: number;
        status: string;
        service_name: string;
        provider_ref: string | null;
        provider_id: number | null;
      }
    | undefined;
  if (!order) {
    res.status(404).json({error: 'Order not found.'});
    return;
  }
  if (order.status === 'Refunded') {
    res.status(400).json({error: 'Order already refunded.'});
    return;
  }
  if (order.provider_ref) {
    await setLiveSmsOrderAction(order.provider_ref, 'cancel', order.provider_id).catch(() => undefined);
  }
  const txnId = nextSeqId('TXN', 'transactions');
  db.transaction(() => {
    const u = db.prepare('SELECT wallet_balance_cents FROM users WHERE id = ?').get(order.user_id) as {
      wallet_balance_cents: number;
    };
    const nextBal = u.wallet_balance_cents + order.price_cents;
    db.prepare(`UPDATE orders SET status = 'Refunded', refund_status = 'Refunded' WHERE id = ?`).run(order.id);
    db.prepare('UPDATE users SET wallet_balance_cents = ? WHERE id = ?').run(nextBal, order.user_id);
    db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
       VALUES (?, ?, 'refund', ?, ?, ?, ?)`,
    ).run(txnId, order.user_id, order.price_cents, nextBal, `Admin refund (${order.service_name})`, order.id);
    db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'order', ?, ?)`).run(
      order.user_id,
      `Order ${order.id} Refunded`,
      `Admin issued a $${(order.price_cents / 100).toFixed(2)} refund for order ${order.id}.`,
    );
  })();
  logAudit('admin', 'order.refund', `Refunded order ${order.id}`);
  res.json({ok: true});
});

// ADMIN PAYMENT METHODS CRUD
app.post('/api/admin/payment-methods', requireAdminAuth, (req, res) => {
  const {name, accountTitle, accountNumber, instructions, feePercent, minAmountCents, maxAmountCents} = req.body || {};
  if (
    typeof name !== 'string' ||
    typeof accountTitle !== 'string' ||
    typeof accountNumber !== 'string' ||
    name.trim().length < 2 ||
    accountTitle.trim().length < 2 ||
    accountNumber.trim().length < 3
  ) {
    res.status(400).json({error: 'Method name, account title, and account number are required.'});
    return;
  }
  const minC = Number.isInteger(minAmountCents) && minAmountCents >= 50 ? minAmountCents : 200;
  const maxC = Number.isInteger(maxAmountCents) && maxAmountCents >= minC ? maxAmountCents : 500000;
  const fee = Number.isFinite(Number(feePercent)) ? Math.max(0, Math.min(25, Number(feePercent))) : 0;
  try {
    const info = db
      .prepare(
        `INSERT INTO payment_methods (name, account_title, account_number, instructions, fee_percent, min_amount_cents, max_amount_cents, enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        name.trim().slice(0, 80),
        accountTitle.trim().slice(0, 100),
        accountNumber.trim().slice(0, 160),
        typeof instructions === 'string' ? instructions.trim().slice(0, 500) : 'Send transfer and submit reference ID + receipt.',
        fee,
        minC,
        maxC,
      );
    logAudit('admin', 'payment_method.add', `Added ${name.trim()}`);
    res.status(201).json({id: info.lastInsertRowid});
  } catch {
    res.status(409).json({error: 'Payment method with this name already exists.'});
  }
});

app.patch('/api/admin/payment-methods/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({error: 'Invalid payment method ID.'});
    return;
  }
  const {accountTitle, accountNumber, instructions, feePercent, minAmountCents, maxAmountCents, enabled} = req.body || {};
  if (typeof accountTitle === 'string' && accountTitle.trim()) {
    db.prepare('UPDATE payment_methods SET account_title = ? WHERE id = ?').run(accountTitle.trim().slice(0, 100), id);
  }
  if (typeof accountNumber === 'string' && accountNumber.trim()) {
    db.prepare('UPDATE payment_methods SET account_number = ? WHERE id = ?').run(accountNumber.trim().slice(0, 160), id);
  }
  if (typeof instructions === 'string') {
    db.prepare('UPDATE payment_methods SET instructions = ? WHERE id = ?').run(instructions.trim().slice(0, 500), id);
  }
  if (feePercent !== undefined && Number.isFinite(Number(feePercent))) {
    db.prepare('UPDATE payment_methods SET fee_percent = ? WHERE id = ?').run(Math.max(0, Math.min(25, Number(feePercent))), id);
  }
  if (typeof minAmountCents === 'number' && Number.isInteger(minAmountCents) && minAmountCents >= 50) {
    db.prepare('UPDATE payment_methods SET min_amount_cents = ? WHERE id = ?').run(minAmountCents, id);
  }
  if (typeof maxAmountCents === 'number' && Number.isInteger(maxAmountCents) && maxAmountCents >= 50) {
    db.prepare('UPDATE payment_methods SET max_amount_cents = ? WHERE id = ?').run(maxAmountCents, id);
  }
  if (typeof enabled === 'boolean') {
    db.prepare('UPDATE payment_methods SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  }
  res.json({ok: true});
});

app.delete('/api/admin/payment-methods/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM payment_methods WHERE id = ?').run(Number(req.params.id));
  res.json({ok: true});
});

// ADMIN PROMO CODES CRUD
app.post('/api/admin/promos', requireAdminAuth, (req, res) => {
  const {code, bonusType, bonusValue, maxUses, minDepositUsd, expiresAt} = req.body || {};
  if (typeof code !== 'string' || !/^[A-Z0-9_-]{3,24}$/.test(code.trim().toUpperCase())) {
    res.status(400).json({error: 'Promo code must be 3–24 letters, numbers, - or _.'});
    return;
  }
  const cleanType = bonusType === 'percent' ? 'percent' : 'fixed';
  const cleanVal = Number(bonusValue);
  if (!Number.isFinite(cleanVal) || cleanVal <= 0) {
    res.status(400).json({error: 'Bonus value must be greater than 0.'});
    return;
  }
  const cleanMax = Math.max(1, Math.floor(Number(maxUses) || 100));
  const cleanMinCents = Math.max(0, Math.round((Number(minDepositUsd) || 0) * 100));
  try {
    const info = db
      .prepare(
        `INSERT INTO promo_codes (code, bonus_type, bonus_value, max_uses, min_deposit_cents, expires_at, enabled)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        code.trim().toUpperCase(),
        cleanType,
        cleanVal,
        cleanMax,
        cleanMinCents,
        typeof expiresAt === 'string' && expiresAt.trim() ? expiresAt.trim() : null,
      );
    logAudit('admin', 'promo.create', `Created promo ${code.trim().toUpperCase()}`);
    res.status(201).json({id: info.lastInsertRowid});
  } catch {
    res.status(409).json({error: 'Promo code already exists.'});
  }
});

app.patch('/api/admin/promos/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const {enabled} = req.body || {};
  if (typeof enabled === 'boolean') {
    db.prepare('UPDATE promo_codes SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  }
  res.json({ok: true});
});

app.delete('/api/admin/promos/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM promo_codes WHERE id = ?').run(Number(req.params.id));
  res.json({ok: true});
});

// ADMIN USERS MANAGEMENT
app.post('/api/admin/users/:id/adjust-wallet', requireAdminAuth, (req, res) => {
  const userId = Number(req.params.id);
  const {amountDollars, note} = req.body || {};
  const parsed = Number(amountDollars);
  if (!Number.isInteger(userId) || !Number.isFinite(parsed) || parsed === 0) {
    res.status(400).json({error: 'Provide a valid non-zero USD adjustment amount.'});
    return;
  }
  const deltaCents = Math.round(parsed * 100);
  const txnId = nextSeqId('TXN', 'transactions');

  try {
    db.transaction(() => {
      const u = db.prepare('SELECT wallet_balance_cents, total_deposits_cents FROM users WHERE id = ?').get(userId) as
        | {wallet_balance_cents: number; total_deposits_cents: number}
        | undefined;
      if (!u) throw new Error('NOT_FOUND');
      const nextBal = Math.max(0, u.wallet_balance_cents + deltaCents);
      const nextDeposits = deltaCents > 0 ? u.total_deposits_cents + deltaCents : u.total_deposits_cents;
      db.prepare('UPDATE users SET wallet_balance_cents = ?, total_deposits_cents = ? WHERE id = ?').run(
        nextBal,
        nextDeposits,
        userId,
      );
      db.prepare(
        `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
         VALUES (?, ?, 'adjustment', ?, ?, ?, ?)`,
      ).run(
        txnId,
        userId,
        deltaCents,
        nextBal,
        typeof note === 'string' && note.trim() ? note.trim().slice(0, 160) : 'Admin wallet adjustment',
        'ADMIN',
      );
      db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'payment', 'Wallet Balance Updated', ?)`).run(
        userId,
        `Your wallet was adjusted by ${deltaCents > 0 ? '+' : '-'}$${(Math.abs(deltaCents) / 100).toFixed(2)}.`,
      );
    })();
    logAudit('admin', 'user.wallet_adjust', `User #${userId}: $${parsed}`);
    res.json({ok: true});
  } catch {
    res.status(404).json({error: 'User not found.'});
  }
});

app.patch('/api/admin/users/:id/suspend', requireAdminAuth, (req, res) => {
  const userId = Number(req.params.id);
  const suspended = Boolean(req.body?.suspended);
  db.prepare('UPDATE users SET is_suspended = ? WHERE id = ?').run(suspended ? 1 : 0, userId);
  if (suspended) {
    db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(userId);
  }
  logAudit('admin', suspended ? 'user.suspend' : 'user.unsuspend', `User #${userId}`);
  res.json({ok: true});
});

// ADMIN BROADCAST, DEPOSITS & TICKETS
app.post('/api/admin/notifications/broadcast', requireAdminAuth, (req, res) => {
  const {title, message} = req.body || {};
  if (typeof title !== 'string' || typeof message !== 'string' || title.trim().length < 3 || message.trim().length < 5) {
    res.status(400).json({error: 'Title and message are required.'});
    return;
  }
  const users = db.prepare('SELECT id FROM users').all() as Array<{id: number}>;
  const ins = db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'announcement', ?, ?)`);
  db.transaction(() => {
    for (const u of users) {
      ins.run(u.id, title.trim().slice(0, 120), message.trim().slice(0, 500));
    }
  })();
  logAudit('admin', 'notification.broadcast', `Sent "${title.trim()}" to ${users.length} users`);
  res.json({ok: true, recipients: users.length});
});

app.post('/api/admin/deposits/:id/review', requireAdminAuth, (req, res) => {
  const depositId = String(req.params.id || '');
  const {decision, adminNote} = req.body || {};
  if (decision !== 'Approved' && decision !== 'Rejected') {
    res.status(400).json({error: 'Decision must be Approved or Rejected.'});
    return;
  }

  const dep = db.prepare('SELECT * FROM deposits WHERE id = ? LIMIT 1').get(depositId) as
    | {id: string; user_id: number; amount_cents: number; status: string; method_name: string}
    | undefined;
  if (!dep) {
    res.status(404).json({error: 'Deposit not found.'});
    return;
  }
  if (dep.status !== 'Pending') {
    res.status(400).json({error: 'Deposit has already been reviewed.'});
    return;
  }

  const txnId = nextSeqId('TXN', 'transactions');
  db.transaction(() => {
    db.prepare(`UPDATE deposits SET status = ?, admin_note = ?, reviewed_at = datetime('now') WHERE id = ?`).run(
      decision,
      typeof adminNote === 'string' ? adminNote.trim().slice(0, 300) : null,
      dep.id,
    );

    if (decision === 'Approved') {
      const u = db
        .prepare('SELECT wallet_balance_cents, total_deposits_cents FROM users WHERE id = ?')
        .get(dep.user_id) as {wallet_balance_cents: number; total_deposits_cents: number};
      const newBal = u.wallet_balance_cents + dep.amount_cents;
      db.prepare('UPDATE users SET wallet_balance_cents = ?, total_deposits_cents = ? WHERE id = ?').run(
        newBal,
        u.total_deposits_cents + dep.amount_cents,
        dep.user_id,
      );
      db.prepare(
        `INSERT INTO transactions (id, user_id, type, amount_cents, balance_after_cents, description, reference_id)
         VALUES (?, ?, 'deposit', ?, ?, ?, ?)`,
      ).run(txnId, dep.user_id, dep.amount_cents, newBal, `Deposit approved (${dep.method_name})`, dep.id);

      creditReferralCommission(dep.user_id, dep.amount_cents, dep.id);
    }

    db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'payment', ?, ?)`).run(
      dep.user_id,
      `Deposit ${dep.id} ${decision}`,
      decision === 'Approved'
        ? `Your $${(dep.amount_cents / 100).toFixed(2)} deposit has been credited to your wallet.`
        : `Your deposit request ${dep.id} was rejected.${adminNote ? ` Note: ${adminNote}` : ''}`,
    );
  })();
  logAudit('admin', `deposit.${decision.toLowerCase()}`, `${dep.id} ($${(dep.amount_cents / 100).toFixed(2)})`);
  res.json({ok: true});
});

app.post('/api/admin/tickets/:id/reply', requireAdminAuth, (req, res) => {
  const ticketId = String(req.params.id || '');
  const {message, status} = req.body || {};
  const ticket = db
    .prepare('SELECT id, user_id, subject FROM support_tickets WHERE id = ? LIMIT 1')
    .get(ticketId) as {id: string; user_id: number; subject: string} | undefined;
  if (!ticket) {
    res.status(404).json({error: 'Ticket not found.'});
    return;
  }
  if (typeof message !== 'string' || message.trim().length < 2) {
    res.status(400).json({error: 'Reply message is required.'});
    return;
  }

  const nextStatus = status === 'Closed' ? 'Closed' : 'Answered';
  db.transaction(() => {
    db.prepare(
      `INSERT INTO ticket_messages (ticket_id, sender_role, sender_name, message)
       VALUES (?, 'support', 'RDX Support Team', ?)`,
    ).run(ticket.id, message.trim().slice(0, 3000));
    db.prepare(`UPDATE support_tickets SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(nextStatus, ticket.id);
    db.prepare(`INSERT INTO notifications (user_id, category, title, message) VALUES (?, 'support', ?, ?)`).run(
      ticket.user_id,
      `Support Reply on ${ticket.id}`,
      `Support replied to "${ticket.subject}".`,
    );
  })();
  res.json({ok: true});
});

app.delete('/api/admin/contact-messages/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM contact_messages WHERE id = ?').run(Number(req.params.id));
  res.json({ok: true});
});

// ============================================================================
// VITE / STATIC SERVING
// ============================================================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RDX OTP PANEL server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
