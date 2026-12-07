/**
 * Isolated Events Admin Authentication & Session Manager
 * Uses HMAC-SHA256 signed HttpOnly cookies and timing-safe password checks.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd().endsWith('public_html')
  ? process.cwd()
  : path.join(process.cwd(), 'public_html');

const SESSION_COOKIE_NAME = 'ra_events_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 10;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const failedAttempts = new Map();

function loadEnvIfNeeded() {
  if (!process.env.EVENTS_ADMIN_PASSWORD || !process.env.EVENTS_ADMIN_SECRET) {
    const envPath = path.join(ROOT_DIR, '.env');
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath);
      } catch {}
    }
  }
}

export function getAdminConfig() {
  loadEnvIfNeeded();
  const user = (process.env.EVENTS_ADMIN_USER || 'admin').trim();
  const password = (process.env.EVENTS_ADMIN_PASSWORD || '').trim();
  // Fallback ephemeral secret only if env secret isn't set (session invalidates on restart)
  const secret = (process.env.EVENTS_ADMIN_SECRET || crypto.createHash('sha256').update(`${user}:${password || 'raagesh-events'}`).digest('hex')).trim();
  return {
    user,
    password,
    secret,
    configured: Boolean(password),
  };
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) {
    // Perform dummy comparison to keep timing uniform
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(ip) {
  const rec = failedAttempts.get(ip);
  if (!rec) return { allowed: true, remaining: MAX_FAILED_ATTEMPTS };
  if (Date.now() - rec.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    failedAttempts.delete(ip);
    return { allowed: true, remaining: MAX_FAILED_ATTEMPTS };
  }
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    const retryAfterSec = Math.ceil((LOCKOUT_WINDOW_MS - (Date.now() - rec.firstAttemptAt)) / 1000);
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, remaining: MAX_FAILED_ATTEMPTS - rec.count };
}

export function recordFailedAttempt(ip) {
  const now = Date.now();
  const rec = failedAttempts.get(ip);
  if (!rec || now - rec.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    failedAttempts.set(ip, { count: 1, firstAttemptAt: now });
  } else {
    rec.count += 1;
  }
}

export function clearFailedAttempts(ip) {
  failedAttempts.delete(ip);
}

export function verifyAdminCredentials(username, password) {
  const cfg = getAdminConfig();
  if (!cfg.configured) {
    return { ok: false, reason: 'EVENTS_ADMIN_PASSWORD is not configured in .env.' };
  }
  const userOk = timingSafeEqualStr(String(username || '').trim(), cfg.user);
  const passOk = timingSafeEqualStr(String(password || ''), cfg.password);
  if (!userOk || !passOk) {
    return { ok: false, reason: 'Invalid username or password.' };
  }
  return { ok: true, user: cfg.user };
}

export function createSessionToken(username) {
  const cfg = getAdminConfig();
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ u: username, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', cfg.secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const cfg = getAdminConfig();
  if (!cfg.configured) return null;
  const expectedSig = crypto.createHmac('sha256', cfg.secret).update(payload).digest('hex');
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || !data.u || !data.exp || Date.now() > data.exp) {
      return null;
    }
    return { user: data.u, exp: data.exp };
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  const result = {};
  header.split(';').forEach((part) => {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) return;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  });
  return result;
}

export function getAuthenticatedAdmin(req) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  return verifySessionToken(token);
}

export function buildSessionCookieHeader(token, isSecure = false) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${isSecure ? '; Secure' : ''}`;
}

export function buildClearSessionCookieHeader() {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0`;
}
