import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
const uploadsDir = path.resolve(dataDir, 'uploads');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, {recursive: true});
}
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, {recursive: true});
}

export const UPLOADS_DIR = uploadsDir;
export const db = new Database(path.resolve(dataDir, 'rdx_panel.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const DEFAULT_CURRENCY_RATES: Record<string, number> = {
  USD: 1,
  PKR: 278.5,
  IDR: 15850,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  INR: 84.5,
};

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      firebase_uid TEXT UNIQUE,
      auth_provider TEXT NOT NULL DEFAULT 'password',
      full_name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      two_factor_enabled INTEGER NOT NULL DEFAULT 0,
      login_alerts INTEGER NOT NULL DEFAULT 1,
      wallet_balance_cents INTEGER NOT NULL DEFAULT 0,
      total_deposits_cents INTEGER NOT NULL DEFAULT 0,
      total_spent_cents INTEGER NOT NULL DEFAULT 0,
      referral_code TEXT UNIQUE,
      referred_by_user_id INTEGER,
      referral_earnings_cents INTEGER NOT NULL DEFAULT 0,
      is_suspended INTEGER NOT NULL DEFAULT 0,
      api_key_hash TEXT,
      api_key_prefix TEXT,
      api_key_created_at TEXT,
      webhook_url TEXT NOT NULL DEFAULT '',
      default_country_code TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      device_label TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS login_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      ip_address TEXT NOT NULL,
      device_label TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      password_hash TEXT NOT NULL,
      claimed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS provider_configs (
      provider_type TEXT PRIMARY KEY CHECK (provider_type IN ('sms', 'tempmail')),
      provider_name TEXT NOT NULL,
      base_url TEXT NOT NULL DEFAULT '',
      api_key TEXT NOT NULL DEFAULT '',
      auth_mode TEXT NOT NULL DEFAULT 'sms_activate',
      profit_margin_percent INTEGER NOT NULL DEFAULT 25,
      enabled INTEGER NOT NULL DEFAULT 0,
      last_balance TEXT NOT NULL DEFAULT '',
      last_tested_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sms_providers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      protocol TEXT NOT NULL DEFAULT 'sms_activate',
      base_url TEXT NOT NULL DEFAULT '',
      api_key TEXT NOT NULL DEFAULT '',
      profit_margin_percent INTEGER NOT NULL DEFAULT 25,
      is_primary INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_balance TEXT NOT NULL DEFAULT '',
      last_status TEXT NOT NULL DEFAULT 'untested',
      last_tested_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_gateway_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      gateway_name TEXT NOT NULL DEFAULT 'Automated Payment Gateway',
      checkout_url TEXT NOT NULL DEFAULT '',
      api_key TEXT NOT NULL DEFAULT '',
      webhook_secret TEXT NOT NULL DEFAULT '',
      min_amount_cents INTEGER NOT NULL DEFAULT 200,
      enabled INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS countries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      flag TEXT NOT NULL,
      dial_code TEXT NOT NULL,
      provider_country_id TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'platform',
      description TEXT NOT NULL,
      provider_service_code TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      country_id INTEGER NOT NULL,
      service_id INTEGER NOT NULL,
      cost_cents INTEGER NOT NULL DEFAULT 0,
      price_cents INTEGER NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      provider_supported INTEGER NOT NULL DEFAULT 1,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (country_id, service_id),
      FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE CASCADE,
      FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      inventory_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, inventory_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (inventory_id) REFERENCES inventory(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      account_title TEXT NOT NULL,
      account_number TEXT NOT NULL,
      instructions TEXT NOT NULL,
      fee_percent REAL NOT NULL DEFAULT 0,
      min_amount_cents INTEGER NOT NULL DEFAULT 500,
      max_amount_cents INTEGER NOT NULL DEFAULT 500000,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      country_id INTEGER NOT NULL,
      service_id INTEGER NOT NULL,
      country_name TEXT NOT NULL,
      country_flag TEXT NOT NULL,
      service_name TEXT NOT NULL,
      phone_number TEXT,
      otp_code TEXT,
      sms_text TEXT,
      price_cents INTEGER NOT NULL,
      cost_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Active', 'Completed', 'Cancelled', 'Refunded')),
      refund_status TEXT NOT NULL DEFAULT 'None' CHECK (refund_status IN ('None', 'Refunded')),
      provider_ref TEXT,
      provider_id INTEGER,
      order_source TEXT NOT NULL DEFAULT 'web',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS deposits (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      payment_method_id INTEGER NOT NULL,
      method_name TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      reference_code TEXT NOT NULL,
      proof_filename TEXT,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Rejected')),
      admin_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('deposit', 'purchase', 'refund', 'adjustment', 'bonus', 'referral')),
      amount_cents INTEGER NOT NULL,
      balance_after_cents INTEGER NOT NULL,
      description TEXT NOT NULL,
      reference_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      bonus_type TEXT NOT NULL CHECK (bonus_type IN ('fixed', 'percent')) DEFAULT 'fixed',
      bonus_value REAL NOT NULL,
      max_uses INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      min_deposit_cents INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS promo_redemptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      promo_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      bonus_cents INTEGER NOT NULL,
      redeemed_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (promo_id, user_id),
      FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      category TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Normal',
      status TEXT NOT NULL CHECK (status IN ('Open', 'Answered', 'Closed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ticket_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id TEXT NOT NULL,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'support')),
      sender_name TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('order', 'payment', 'security', 'announcement', 'support')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe schema migrations for existing DBs
  const ensureCol = (table: string, col: string, defSql: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name: string}>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql}`);
    }
  };

  ensureCol('users', 'firebase_uid', 'TEXT');
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid) WHERE firebase_uid IS NOT NULL`);
  ensureCol('users', 'auth_provider', `TEXT NOT NULL DEFAULT 'password'`);
  ensureCol('users', 'referral_code', 'TEXT');
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code) WHERE referral_code IS NOT NULL`);
  ensureCol('users', 'referred_by_user_id', 'INTEGER');
  ensureCol('users', 'referral_earnings_cents', 'INTEGER NOT NULL DEFAULT 0');
  ensureCol('users', 'is_suspended', 'INTEGER NOT NULL DEFAULT 0');
  ensureCol('users', 'api_key_hash', 'TEXT');
  ensureCol('users', 'api_key_prefix', 'TEXT');
  ensureCol('users', 'api_key_created_at', 'TEXT');
  ensureCol('users', 'webhook_url', `TEXT NOT NULL DEFAULT ''`);
  ensureCol('users', 'default_country_code', `TEXT NOT NULL DEFAULT ''`);

  ensureCol('inventory', 'cost_cents', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(`UPDATE inventory SET cost_cents = CAST(ROUND(price_cents * 0.78) AS INTEGER) WHERE cost_cents = 0`);

  ensureCol('provider_configs', 'auth_mode', `TEXT NOT NULL DEFAULT 'sms_activate'`);
  ensureCol('provider_configs', 'last_balance', `TEXT NOT NULL DEFAULT ''`);
  ensureCol('provider_configs', 'last_tested_at', 'TEXT');

  ensureCol('countries', 'provider_country_id', `TEXT NOT NULL DEFAULT ''`);
  ensureCol('services', 'provider_service_code', `TEXT NOT NULL DEFAULT ''`);
  ensureCol('payment_methods', 'fee_percent', 'REAL NOT NULL DEFAULT 0');

  ensureCol('orders', 'sms_text', 'TEXT');
  ensureCol('orders', 'cost_cents', 'INTEGER NOT NULL DEFAULT 0');
  ensureCol('orders', 'provider_id', 'INTEGER');
  ensureCol('orders', 'order_source', `TEXT NOT NULL DEFAULT 'web'`);

  // Migrate transactions table CHECK constraint if older DB doesn't include bonus/referral
  const txnSqlRow = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='transactions'`)
    .get() as {sql?: string} | undefined;
  if (txnSqlRow?.sql && !txnSqlRow.sql.includes("'referral'")) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      CREATE TABLE transactions_new (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('deposit', 'purchase', 'refund', 'adjustment', 'bonus', 'referral')),
        amount_cents INTEGER NOT NULL,
        balance_after_cents INTEGER NOT NULL,
        description TEXT NOT NULL,
        reference_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO transactions_new SELECT id, user_id, type, amount_cents, balance_after_cents, description, reference_id, created_at FROM transactions;
      DROP TABLE transactions;
      ALTER TABLE transactions_new RENAME TO transactions;
      PRAGMA foreign_keys = ON;
    `);
  }

  // Backfill referral codes for any existing users missing one
  const usersNoRef = db.prepare(`SELECT id, username FROM users WHERE referral_code IS NULL OR referral_code = ''`).all() as Array<{
    id: number;
    username: string;
  }>;
  if (usersNoRef.length > 0) {
    const updRef = db.prepare(`UPDATE users SET referral_code = ? WHERE id = ?`);
    for (const u of usersNoRef) {
      const code = `RDX${u.username.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5)}${u.id}`;
      try {
        updRef.run(code, u.id);
      } catch {
        updRef.run(`RDX${u.id}${Date.now().toString(36).slice(-4).toUpperCase()}`, u.id);
      }
    }
  }

  // Migrate legacy provider_configs sms row into sms_providers table if sms_providers is empty
  const spCount = db.prepare('SELECT COUNT(*) as c FROM sms_providers').get() as {c: number};
  if (spCount.c === 0) {
    const legacySms = db
      .prepare(`SELECT provider_name, base_url, api_key, auth_mode, profit_margin_percent, enabled FROM provider_configs WHERE provider_type = 'sms'`)
      .get() as
      | {
          provider_name: string;
          base_url: string;
          api_key: string;
          auth_mode: string;
          profit_margin_percent: number;
          enabled: number;
        }
      | undefined;
    if (legacySms && legacySms.base_url.trim() && legacySms.api_key.trim()) {
      db.prepare(
        `INSERT INTO sms_providers (name, protocol, base_url, api_key, profit_margin_percent, is_primary, enabled)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
      ).run(
        legacySms.provider_name || 'Primary SMS Provider',
        legacySms.auth_mode === 'query_api' ? 'sms_activate' : 'rest_bearer',
        legacySms.base_url,
        legacySms.api_key,
        legacySms.profit_margin_percent || 25,
        legacySms.enabled,
      );
    }
  }

  seedInitialCatalog();
}

function seedInitialCatalog(): void {
  const insertSetting = db.prepare('INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)');
  const defaults: Array<[string, string]> = [
    ['brand_name', 'RDX OTP PANEL'],
    ['agency_name', 'GHUFRAN KING DIGITAL'],
    ['tagline', 'Real Virtual Numbers. Instant OTP API.'],
    ['logo_url', ''],
    ['announcement_enabled', 'true'],
    ['announcement_text', '🚀 RDX OTP PANEL IS LIVE! | Virtual SMS Numbers | API Connect | Instant Auto-Refund'],
    ['support_whatsapp', '+92 311 3106280'],
    ['support_telegram', ''],
    ['support_email', 'ghufranking43@gmail.com'],
    ['youtube_channel_url', ''],
    ['whatsapp_channel_url', ''],
    ['maintenance_mode', 'false'],
    ['maintenance_message', 'Scheduled maintenance is currently underway. Services will resume shortly.'],
    ['referral_commission_percent', '5'],
    ['order_expiry_minutes', '20'],
    ['min_deposit_usd', '2.00'],
    ['currency_rates', JSON.stringify(DEFAULT_CURRENCY_RATES)],
  ];
  for (const [k, v] of defaults) {
    insertSetting.run(k, v);
  }

  // Upgrade old default support email on existing databases
  db.prepare(
    `UPDATE site_settings SET value = 'ghufranking43@gmail.com'
     WHERE key = 'support_email' AND (value = 'support@rdxotppanel.com' OR value = '')`,
  ).run();

  // Upgrade old announcement text mentioning Temp Mail
  db.prepare(
    `UPDATE site_settings SET value = '🚀 RDX OTP PANEL IS LIVE! | Virtual SMS Numbers | API Connect | Instant Auto-Refund'
     WHERE key = 'announcement_text' AND value LIKE '%Temp Mail%'`,
  ).run();

  const insertProv = db.prepare(
    'INSERT OR IGNORE INTO provider_configs (provider_type, provider_name, base_url, api_key, auth_mode, profit_margin_percent, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  insertProv.run('sms', 'Primary SMS API Partner', '', '', 'sms_activate', 25, 0);

  db.prepare(
    `INSERT OR IGNORE INTO payment_gateway_config (id, gateway_name, checkout_url, api_key, webhook_secret, min_amount_cents, enabled)
     VALUES (1, 'Automated Payment Gateway', '', '', '', 200, 0)`,
  ).run();

  const countryCount = db.prepare('SELECT COUNT(*) as c FROM countries').get() as {c: number};
  if (countryCount.c === 0) {
    const insertCountry = db.prepare(
      'INSERT INTO countries (code, name, flag, dial_code, provider_country_id, enabled) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const countries = [
      ['US', 'United States', '🇺🇸', '+1', '187', 1],
      ['GB', 'United Kingdom', '🇬🇧', '+44', '16', 1],
      ['CA', 'Canada', '🇨🇦', '+1', '36', 1],
      ['PK', 'Pakistan', '🇵🇰', '+92', '66', 1],
      ['IN', 'India', '🇮🇳', '+91', '22', 1],
      ['DE', 'Germany', '🇩🇪', '+49', '43', 1],
      ['NL', 'Netherlands', '🇳🇱', '+31', '48', 1],
      ['FR', 'France', '🇫🇷', '+33', '78', 1],
      ['AE', 'United Arab Emirates', '🇦🇪', '+971', '95', 1],
      ['SG', 'Singapore', '🇸🇬', '+65', '196', 1],
      ['ID', 'Indonesia', '🇮🇩', '+62', '6', 1],
      ['PH', 'Philippines', '🇵🇭', '+63', '4', 1],
    ];
    for (const c of countries) {
      insertCountry.run(...c);
    }
  }

  const serviceCount = db.prepare('SELECT COUNT(*) as c FROM services').get() as {c: number};
  if (serviceCount.c === 0) {
    const insertService = db.prepare(
      'INSERT INTO services (slug, name, category, description, provider_service_code, enabled, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const services = [
      ['whatsapp', 'WhatsApp', 'platform', 'Dedicated single-use verification numbers for WhatsApp accounts.', 'wa', 1, 1],
      ['telegram', 'Telegram', 'platform', 'Instant SMS activation numbers for Telegram registration.', 'tg', 1, 2],
      ['google', 'Google & Gmail', 'platform', 'Supported virtual numbers for Google account verification.', 'go', 1, 3],
      ['openai', 'OpenAI / ChatGPT', 'platform', 'Reliable phone verification for AI developer accounts.', 'dr', 1, 4],
      ['instagram', 'Instagram', 'platform', 'Private OTP reception for Instagram creator and business profiles.', 'ig', 1, 5],
      ['facebook', 'Facebook', 'platform', 'Supported virtual lines for Meta and Facebook verification.', 'fb', 1, 6],
      ['tiktok', 'TikTok', 'platform', 'Quick SMS verification codes for TikTok onboarding.', 'lf', 1, 7],
      ['discord', 'Discord', 'platform', 'Secure phone verification for Discord communities.', 'ds', 1, 8],
      ['amazon', 'Amazon', 'platform', 'Marketplace account verification across supported regions.', 'am', 1, 9],
      ['microsoft', 'Microsoft', 'platform', 'Virtual verification lines for Microsoft and Azure accounts.', 'mm', 1, 10],
      ['twitter', 'X / Twitter', 'platform', 'OTP verification for X / Twitter profiles.', 'tw', 1, 11],
      ['apple', 'Apple ID', 'platform', 'Verification SMS support for Apple ID accounts.', 'wx', 1, 12],
    ];
    for (const s of services) {
      insertService.run(...s);
    }
  }

  const inventoryCount = db.prepare('SELECT COUNT(*) as c FROM inventory').get() as {c: number};
  if (inventoryCount.c === 0) {
    const allCountries = db.prepare('SELECT id, code FROM countries').all() as Array<{id: number; code: string}>;
    const allServices = db.prepare('SELECT id, slug FROM services').all() as Array<{id: number; slug: string}>;
    const insertInv = db.prepare(
      'INSERT INTO inventory (country_id, service_id, cost_cents, price_cents, stock, provider_supported, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );

    const basePrices: Record<string, number> = {
      whatsapp: 145,
      telegram: 110,
      google: 95,
      openai: 165,
      instagram: 85,
      facebook: 90,
      tiktok: 80,
      discord: 75,
      amazon: 120,
      microsoft: 105,
      twitter: 90,
      apple: 130,
    };

    const countryMultiplier: Record<string, number> = {
      US: 1.25,
      GB: 1.2,
      CA: 1.2,
      PK: 0.7,
      IN: 0.65,
      DE: 1.35,
      NL: 1.15,
      FR: 1.25,
      AE: 1.45,
      SG: 1.3,
      ID: 0.65,
      PH: 0.6,
    };

    for (const c of allCountries) {
      for (const s of allServices) {
        const base = basePrices[s.slug] ?? 100;
        const mult = countryMultiplier[c.code] ?? 1;
        const priceCents = Math.round((base * mult) / 5) * 5;
        const costCents = Math.round(priceCents * 0.78);
        // Stock starts at 0 until synced from a live connected SMS Provider API in Admin > API Connect
        insertInv.run(c.id, s.id, costCents, priceCents, 0, 1, 1);
      }
    }
  }

  const methodCount = db.prepare('SELECT COUNT(*) as c FROM payment_methods').get() as {c: number};
  const insertMethod = db.prepare(
    'INSERT INTO payment_methods (name, account_title, account_number, instructions, fee_percent, min_amount_cents, max_amount_cents, enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  if (methodCount.c === 0) {
    insertMethod.run(
      'EasyPaisa',
      'GHUFRAN KING DIGITAL',
      'Configure in Admin Panel > Payments',
      'Send the exact PKR equivalent amount to our EasyPaisa account, enter your 11-digit Transaction ID (TID) below, and attach your payment receipt screenshot.',
      0,
      100,
      100000,
      1,
    );
    insertMethod.run(
      'JazzCash',
      'GHUFRAN KING DIGITAL',
      'Configure in Admin Panel > Payments',
      'Send the exact PKR equivalent amount to our JazzCash wallet, enter your Transaction ID (TID) below, and upload your receipt screenshot for verification.',
      0,
      100,
      100000,
      1,
    );
    insertMethod.run(
      'Bank Transfer / IBFT',
      'GHUFRAN KING DIGITAL',
      'Configure in Admin Panel > Payments',
      'Complete a Bank Transfer / IBFT (SadaPay, NayaPay, Meezan, HBL, etc.), enter your reference number below, and attach the transfer screenshot.',
      0,
      300,
      500000,
      1,
    );
    insertMethod.run(
      'USDT (TRC20)',
      'RDX Treasury Wallet',
      'Configure in Admin Panel > Payments',
      'Transfer USDT on the TRON (TRC20) network only. Paste the TXID hash below and attach confirmation screenshot.',
      0,
      500,
      200000,
      1,
    );
  } else {
    // Ensure separate EasyPaisa, JazzCash, and Bank Transfer options exist on existing DBs
    const existingRows = db.prepare('SELECT name FROM payment_methods').all() as Array<{name: string}>;
    const namesLower = existingRows.map((r) => r.name.toLowerCase());
    if (!namesLower.some((n) => n === 'easypaisa')) {
      insertMethod.run(
        'EasyPaisa',
        'GHUFRAN KING DIGITAL',
        'Configure in Admin Panel > Payments',
        'Send the exact PKR equivalent amount to our EasyPaisa account, enter your 11-digit Transaction ID (TID) below, and attach your receipt screenshot.',
        0,
        100,
        100000,
        1,
      );
    }
    if (!namesLower.some((n) => n === 'jazzcash')) {
      insertMethod.run(
        'JazzCash',
        'GHUFRAN KING DIGITAL',
        'Configure in Admin Panel > Payments',
        'Send the exact PKR equivalent amount to our JazzCash wallet, enter your Transaction ID (TID) below, and upload your receipt screenshot for verification.',
        0,
        100,
        100000,
        1,
      );
    }
    if (!namesLower.some((n) => n.includes('bank'))) {
      insertMethod.run(
        'Bank Transfer / IBFT',
        'GHUFRAN KING DIGITAL',
        'Configure in Admin Panel > Payments',
        'Complete a Bank Transfer / IBFT (SadaPay, NayaPay, Meezan, HBL, etc.), enter your reference number below, and attach the transfer screenshot.',
        0,
        300,
        500000,
        1,
      );
    }
    // Hide legacy combined EasyPaisa/JazzCash entry when separate cards exist
    db.prepare(
      `UPDATE payment_methods SET enabled = 0
       WHERE name = 'EasyPaisa / JazzCash (PK)'
         AND EXISTS (SELECT 1 FROM payment_methods WHERE LOWER(name) = 'easypaisa')
         AND EXISTS (SELECT 1 FROM payment_methods WHERE LOWER(name) = 'jazzcash')`,
    ).run();
  }
}
