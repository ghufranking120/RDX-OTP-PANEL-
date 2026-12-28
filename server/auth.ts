import crypto from 'crypto';
import type {NextFunction, Request, Response} from 'express';
import {db} from './db.ts';

export interface AuthenticatedUser {
  id: number;
  full_name: string;
  username: string;
  email: string;
  auth_provider?: string;
  email_verified: number;
  two_factor_enabled: number;
  login_alerts: number;
  wallet_balance_cents: number;
  total_deposits_cents: number;
  total_spent_cents: number;
  referral_code?: string | null;
  referral_earnings_cents?: number;
  is_suspended?: number;
  api_key_prefix?: string | null;
  api_key_created_at?: string | null;
  webhook_url?: string;
  default_country_code?: string;
  created_at: string;
}

export const SAFE_USER_SELECT = `
  id, full_name, username, email, auth_provider, email_verified, two_factor_enabled, login_alerts,
  wallet_balance_cents, total_deposits_cents, total_spent_cents,
  referral_code, referral_earnings_cents, is_suspended,
  api_key_prefix, api_key_created_at, webhook_url, default_country_code, created_at
`;

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
  sessionId?: number;
  isAdmin?: boolean;
  isApiKey?: boolean;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function generateToken(): {raw: string; hash: string} {
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = hashToken(raw);
  return {raw, hash};
}

export function generateUserApiKey(): {raw: string; hash: string; prefix: string} {
  const raw = `rdx_live_${crypto.randomBytes(24).toString('hex')}`;
  const hash = hashToken(raw);
  const prefix = `${raw.slice(0, 15)}••••${raw.slice(-4)}`;
  return {raw, hash, prefix};
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export const SESSION_COOKIE_NAME = 'rdx_session';

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (fwdProto === 'https') return true;
  if (req.secure) return true;
  const host = String(req.headers.host || '').toLowerCase();
  return !host.startsWith('localhost') && !host.startsWith('127.0.0.1');
}

export function setSessionCookie(res: Response, req: Request, rawToken: string, ttlMs: number): void {
  const maxAgeSec = Math.max(60, Math.floor(ttlMs / 1000));
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req: Request): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function extractSessionToken(req: Request): string | null {
  const bearer = extractBearer(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  return cookieToken && cookieToken.length > 10 ? cookieToken : null;
}

export function extractApiKey(req: Request): string | null {
  const xKey = req.headers['x-api-key'];
  if (typeof xKey === 'string' && xKey.trim().length > 0) return xKey.trim();
  const bearer = extractBearer(req);
  if (bearer && bearer.startsWith('rdx_live_')) return bearer;
  const qKey = req.query.api_key;
  if (typeof qKey === 'string' && qKey.trim().startsWith('rdx_live_')) return qKey.trim();
  return null;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || '127.0.0.1').slice(0, 64);
}

export function getDeviceLabel(req: Request): string {
  const ua = String(req.headers['user-agent'] || 'Unknown Browser');
  if (ua.includes('Android')) return 'Android Mobile Browser';
  if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS Safari / Mobile';
  if (ua.includes('Windows')) return 'Windows Desktop Browser';
  if (ua.includes('Mac OS')) return 'macOS Desktop Browser';
  if (ua.includes('Linux')) return 'Linux Desktop Browser';
  return 'Web Browser';
}

export function requireUserAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const raw = extractSessionToken(req);
  if (!raw) {
    res.status(401).json({error: 'Authentication required.'});
    return;
  }
  const tokenHash = hashToken(raw);
  const session = db
    .prepare(`SELECT id, user_id, expires_at, revoked FROM sessions WHERE token_hash = ? LIMIT 1`)
    .get(tokenHash) as {id: number; user_id: number; expires_at: string; revoked: number} | undefined;

  if (!session || session.revoked === 1 || new Date(session.expires_at).getTime() <= Date.now()) {
    res.status(401).json({error: 'Session expired or revoked. Please sign in again.'});
    return;
  }

  const user = db
    .prepare(`SELECT ${SAFE_USER_SELECT} FROM users WHERE id = ? LIMIT 1`)
    .get(session.user_id) as AuthenticatedUser | undefined;

  if (!user) {
    res.status(401).json({error: 'Account not found.'});
    return;
  }
  if (user.is_suspended === 1) {
    res.status(403).json({error: 'Your account has been suspended. Please contact support.'});
    return;
  }

  db.prepare(`UPDATE sessions SET last_active_at = datetime('now') WHERE id = ?`).run(session.id);

  req.user = user;
  req.sessionId = session.id;
  next();
}

export function requireApiKeyAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const rawKey = extractApiKey(req);
  if (!rawKey) {
    res.status(401).json({error: 'Missing API key. Send X-API-Key header or Authorization: Bearer rdx_live_...'});
    return;
  }
  const keyHash = hashToken(rawKey);
  const user = db
    .prepare(`SELECT ${SAFE_USER_SELECT} FROM users WHERE api_key_hash = ? LIMIT 1`)
    .get(keyHash) as AuthenticatedUser | undefined;

  if (!user) {
    res.status(401).json({error: 'Invalid or revoked API key.'});
    return;
  }
  if (user.is_suspended === 1) {
    res.status(403).json({error: 'Account suspended.'});
    return;
  }
  req.user = user;
  req.isApiKey = true;
  next();
}

export function verifyAdminPasscode(inputPasscode: string): boolean {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0) {
    const a = Buffer.from(inputPasscode, 'utf8');
    const b = Buffer.from(envPasscode, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const row = db.prepare('SELECT password_hash FROM admin_credentials WHERE id = 1').get() as
    | {password_hash: string}
    | undefined;
  if (!row) return false;
  return verifyPassword(inputPasscode, row.password_hash);
}

export function isAdminConfigured(): boolean {
  if ((process.env.ADMIN_PASSCODE || '').trim().length > 0) return true;
  const row = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
  return Boolean(row);
}

export function requireAdminAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const raw = extractBearer(req);
  if (!raw) {
    res.status(401).json({error: 'Admin authentication required.'});
    return;
  }
  const tokenHash = hashToken(raw);
  const session = db
    .prepare(`SELECT id, expires_at FROM admin_sessions WHERE token_hash = ? LIMIT 1`)
    .get(tokenHash) as {id: number; expires_at: string} | undefined;

  if (!session || new Date(session.expires_at).getTime() <= Date.now()) {
    res.status(401).json({error: 'Admin session expired.'});
    return;
  }

  req.isAdmin = true;
  next();
}
