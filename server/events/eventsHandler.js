/**
 * HTTP Request Handlers for the Isolated Events Management System
 * - Public API: GET /api/events (published & completed events only)
 * - Admin API: /api/events-admin/* (authenticated session required)
 * - Preview Route: GET /events/preview/<slug> (authenticated session required)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {
  getAdminConfig,
  getClientIp,
  checkRateLimit,
  recordFailedAttempt,
  clearFailedAttempts,
  verifyAdminCredentials,
  createSessionToken,
  getAuthenticatedAdmin,
  buildSessionCookieHeader,
  buildClearSessionCookieHeader,
} from './auth.js';
import {
  getSampleEventJson,
  normalizeAndValidateEvent,
  evaluateRegistrationAvailability,
} from './eventSchema.js';
import { getSharedContent, saveSharedContent } from './sharedContentStore.js';
import { getStoredRegistrations } from '../registrationHandler.js';
import {
  getAllEvents,
  getEventByIdOrSlug,
  createEventRecord,
  updateEventRecord,
  updateEventStatusRecord,
  duplicateEventRecord,
  deleteEventRecord,
  saveAllEvents,
  EVENTS_BACKUP_DIR,
} from './eventStore.js';
import {
  renderEventLandingHtml,
  renderEventThankYouHtml,
  syncEventsToDisk,
} from './eventRenderer.js';
import { handleLeadsAndAnalyticsAdmin } from './leadsHandler.js';
import { LEADS_BACKUP_DIR, LEADS_DATA_FILE, createLeadsBackup } from './leadStore.js';
import { ROOT_DIR } from '../envLoader.js';

const UPLOADS_DIR = path.join(ROOT_DIR, 'images', 'events', 'uploads');
const MAX_JSON_BODY = 1024 * 1024; // 1MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

const ALLOWED_IMAGE_MIMES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
};

function isValidImageMagicBytes(buffer, mime) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mime === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function isSameOriginRequest(req) {
  const host = (req.headers.host || '').toLowerCase();
  if (!host) return true;
  const checkHeader = req.headers.origin || req.headers.referer;
  if (!checkHeader) return true; // Non-browser API clients (curl/tests) omit Origin/Referer
  try {
    const parsed = new URL(checkHeader);
    return parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  Object.entries(extraHeaders).forEach(([k, v]) => res.setHeader(k, v));
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = MAX_JSON_BODY) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function countEventRegistrations(ev, registrations) {
  if (!ev || !Array.isArray(registrations)) return 0;
  return registrations.filter((r) => (r.eventId && r.eventId === ev.id) || (r.eventSlug && r.eventSlug === ev.slug)).length;
}

function sanitizeEventForPublic(ev, regCount = 0) {
  const availability = evaluateRegistrationAvailability(ev, regCount);
  const maxParticipants = ev.maxParticipants !== null && ev.maxParticipants !== undefined && ev.maxParticipants !== ''
    ? Number(ev.maxParticipants)
    : null;
  const priceAmount = Number(ev.price?.amount || 0);
  const paymentType = ev.payment?.type === 'paid' || priceAmount > 0 ? 'paid' : 'free';
  const isPaidEvent = paymentType === 'paid';
  return {
    id: ev.id,
    slug: ev.slug,
    status: ev.status,
    featured: Boolean(ev.featured),
    showOnListing: ev.showOnListing !== false,
    title: ev.title,
    subtitle: ev.subtitle,
    shortTagline: ev.shortTagline || ev.subtitle || '',
    shortDescription: ev.shortDescription || ev.description,
    bannerImage: ev.bannerImage,
    cardImage: ev.cardImage,
    dateDisplay: ev.dateDisplay,
    dateShort: ev.dateShort,
    timeDisplay: ev.timeDisplay,
    timeShort: ev.timeShort,
    startDateISO: ev.startDateISO || '',
    endDateISO: ev.endDateISO || '',
    startTime24: ev.startTime24 || '',
    endTime24: ev.endTime24 || '',
    duration: ev.duration,
    timezone: ev.timezone,
    language: ev.language,
    format: ev.format,
    eventType: ev.eventType || 'Webinar',
    mode: ev.mode || 'Online',
    platform: ev.platform || 'Zoom',
    location: ev.location || '',
    category: ev.category || '',
    price: ev.price,
    isPaidEvent,
    payment: {
      type: paymentType,
      gateway: isPaidEvent ? (ev.payment?.gateway === 'other' ? 'other' : 'razorpay') : 'none',
      pageUrl: isPaidEvent ? (ev.payment?.pageUrl || '') : '',
      redirectEnabled: isPaidEvent ? (ev.payment?.redirectEnabled !== false) : false,
    },
    registrationStatus: ev.registrationStatus || 'open',
    maxParticipants,
    registrationDeadline: ev.registrationDeadline || '',
    registrationOpen: availability.isOpen,
    registrationClosedReason: availability.reason,
    registeredCount: regCount,
    spotsRemaining: maxParticipants ? Math.max(0, maxParticipants - regCount) : null,
    url: `/events/${ev.slug}`,
  };
}

function listAvailableEventAssets() {
  const baseDir = path.join(ROOT_DIR, 'images', 'events');
  const results = [];
  if (!fs.existsSync(baseDir)) return results;

  const walk = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        walk(path.join(dir, entry.name), `${prefix}/${entry.name}`);
      } else if (/\.(png|jpe?g|webp)$/i.test(entry.name)) {
        results.push(`${prefix}/${entry.name}`);
      }
    }
  };
  walk(baseDir, '/images/events');
  return results.sort();
}

function buildRegistrationCountMap(publicEvents, registrations) {
  const counts = new Map();
  if (!Array.isArray(registrations) || !registrations.length) return counts;
  const byId = new Map();
  const bySlug = new Map();
  for (const ev of publicEvents) {
    if (ev.id) byId.set(ev.id, ev.id);
    if (ev.slug) bySlug.set(ev.slug, ev.id);
  }
  for (const r of registrations) {
    const m1 = r?.eventId ? byId.get(r.eventId) : undefined;
    const m2 = r?.eventSlug ? bySlug.get(r.eventSlug) : undefined;
    if (m1) counts.set(m1, (counts.get(m1) || 0) + 1);
    if (m2 && m2 !== m1) counts.set(m2, (counts.get(m2) || 0) + 1);
  }
  return counts;
}

function sendPublicCachedJson(req, res, statusCode, data) {
  const jsonStr = JSON.stringify(data);
  const etag = `W/"${crypto.createHash('sha1').update(jsonStr).digest('hex').slice(0, 16)}"`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=15, must-revalidate');
  res.setHeader('ETag', etag);

  if (statusCode === 200) {
    const inm = String(req.headers['if-none-match'] || '').trim();
    if (inm && (inm === '*' || inm.split(',').some((t) => t.trim() === etag))) {
      res.statusCode = 304;
      res.end();
      return;
    }
  }

  const buf = Buffer.from(jsonStr, 'utf8');
  const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
  res.statusCode = statusCode;
  if (buf.length >= 512 && accept.includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.end(zlib.gzipSync(buf, { level: 6 }));
    return;
  }
  res.setHeader('Content-Length', buf.length);
  res.end(buf);
}

export async function handlePublicEventsRequest(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'GET') {
    sendJson(res, 405, { success: false, error: 'Method not allowed.' });
    return;
  }
  const url = new URL(req.url || '/api/events', `http://${req.headers.host || 'localhost'}`);
  const slug = url.searchParams.get('slug');
  const all = getAllEvents();
  const registrations = getStoredRegistrations();
  const publicEvents = all.filter((ev) => ev.status === 'published' || ev.status === 'completed');

  if (slug) {
    const found = publicEvents.find((ev) => ev.slug === slug);
    if (!found) {
      sendJson(res, 404, { success: false, error: 'Event not found.' });
      return;
    }
    const count = countEventRegistrations(found, registrations);
    sendPublicCachedJson(req, res, 200, { success: true, event: sanitizeEventForPublic(found, count) });
    return;
  }

  const listedEvents = publicEvents.filter((ev) => ev.showOnListing !== false);
  const countMap = buildRegistrationCountMap(listedEvents, registrations);
  sendPublicCachedJson(req, res, 200, {
    success: true,
    events: listedEvents.map((ev) => sanitizeEventForPublic(ev, countMap.get(ev.id) || 0)),
  });
}

export async function handleEventsPreviewRequest(req, res, slug, isThankYou = false) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<h1>401 Unauthorized</h1><p>Please sign in at <a href="/events/admin">/events/admin</a> to preview draft events.</p>');
    return;
  }

  const event = getEventByIdOrSlug(slug);
  if (!event) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<h1>404 Event Not Found</h1>');
    return;
  }

  const html = isThankYou
    ? renderEventThankYouHtml(event, { isPreview: true })
    : renderEventLandingHtml(event, { isPreview: true });

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.end(html);
}

export async function handleEventsAdminRequest(req, res) {
  const parsedUrl = new URL(req.url || '/api/events-admin', `http://${req.headers.host || 'localhost'}`);
  const subPath = parsedUrl.pathname.replace(/^\/api\/events-admin\/?/, '').replace(/\/+$/, '');

  // 1. Auth Endpoints
  if (subPath === 'session' && req.method === 'GET') {
    const cfg = getAdminConfig();
    const admin = getAuthenticatedAdmin(req);
    sendJson(res, 200, {
      success: true,
      authenticated: Boolean(admin),
      user: admin?.user || null,
      configured: cfg.configured,
    });
    return;
  }

  if (subPath === 'login' && req.method === 'POST') {
    const ip = getClientIp(req);
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      sendJson(res, 429, {
        success: false,
        error: `Too many failed login attempts. Try again in ${rate.retryAfterSec} seconds.`,
      });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req, 16384);
    } catch {
      sendJson(res, 400, { success: false, error: 'Invalid request payload.' });
      return;
    }

    const result = verifyAdminCredentials(body.username, body.password);
    if (!result.ok) {
      recordFailedAttempt(ip);
      sendJson(res, 401, { success: false, error: result.reason });
      return;
    }

    clearFailedAttempts(ip);
    const token = createSessionToken(result.user);
    const isSecure = req.headers['x-forwarded-proto'] === 'https';
    sendJson(
      res,
      200,
      { success: true, user: result.user },
      { 'Set-Cookie': buildSessionCookieHeader(token, isSecure) }
    );
    return;
  }

  if (subPath === 'logout' && req.method === 'POST') {
    sendJson(
      res,
      200,
      { success: true },
      { 'Set-Cookie': buildClearSessionCookieHeader() }
    );
    return;
  }

  // Require valid admin session for all endpoints below
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    sendJson(res, 401, { success: false, error: 'Authentication required.' });
    return;
  }

  // CSRF Same-Origin guard for state-changing admin requests
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isSameOriginRequest(req)) {
    sendJson(res, 403, { success: false, error: 'Cross-origin mutation rejected.' });
    return;
  }

  // Backup list & restore endpoints
  if (subPath === 'backups' && req.method === 'GET') {
    const listDir = (dir) => {
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .reverse()
        .slice(0, 25)
        .map((f) => {
          const st = fs.statSync(path.join(dir, f));
          return { filename: f, bytes: st.size, modifiedAt: st.mtime.toISOString() };
        });
    };
    sendJson(res, 200, {
      success: true,
      eventsBackups: listDir(EVENTS_BACKUP_DIR),
      leadsBackups: listDir(LEADS_BACKUP_DIR),
    });
    return;
  }

  if (subPath === 'backups/restore' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req, 8192);
    } catch {
      sendJson(res, 400, { success: false, error: 'Invalid JSON request.' });
      return;
    }
    const kind = String(body.kind || '');
    const filename = String(body.filename || '');
    if (!['events', 'leads'].includes(kind) || !/^[a-zA-Z0-9._-]+\.json$/.test(filename)) {
      sendJson(res, 422, { success: false, error: 'Valid backup kind (events|leads) and filename are required.' });
      return;
    }
    const baseDir = kind === 'events' ? EVENTS_BACKUP_DIR : LEADS_BACKUP_DIR;
    const srcPath = path.resolve(baseDir, filename);
    if (!srcPath.startsWith(baseDir + path.sep) || !fs.existsSync(srcPath)) {
      sendJson(res, 404, { success: false, error: 'Backup file not found.' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
      if (!Array.isArray(parsed)) throw new Error('Must be JSON array');
    } catch {
      sendJson(res, 422, { success: false, error: 'Backup file is not a valid array.' });
      return;
    }
    if (kind === 'events') {
      saveAllEvents(parsed, `restore-${filename}`);
      syncEventsToDisk(parsed);
    } else {
      createLeadsBackup(`pre-restore-${filename}`);
      fs.writeFileSync(LEADS_DATA_FILE, JSON.stringify(parsed, null, 2), { mode: 0o600 });
    }
    sendJson(res, 200, { success: true, kind, filename, count: parsed.length });
    return;
  }

  // 2. Sample JSON & Media Assets
  if (subPath === 'sample-json' && req.method === 'GET') {
    sendJson(res, 200, { success: true, sample: getSampleEventJson() });
    return;
  }

  if (subPath === 'assets' && req.method === 'GET') {
    sendJson(res, 200, { success: true, images: listAvailableEventAssets() });
    return;
  }

  // 3. Image Upload (base64 JSON payload for zero third-party dependency parity across Node & PHP)
  if (subPath === 'upload-image' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req, 8 * 1024 * 1024);
    } catch (err) {
      sendJson(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
        success: false,
        error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Image payload exceeds limit.' : 'Invalid JSON upload payload.',
      });
      return;
    }

    const dataUrl = String(body.dataUrl || '');
    const originalName = String(body.filename || 'banner').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      sendJson(res, 422, {
        success: false,
        error: 'Only PNG, JPG, JPEG, and WebP images are allowed.',
      });
      return;
    }

    const mime = match[1].toLowerCase();
    const ext = ALLOWED_IMAGE_MIMES[mime];
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
      sendJson(res, 422, {
        success: false,
        error: 'Image size must be between 1 byte and 5 MB.',
      });
      return;
    }

    if (!isValidImageMagicBytes(buffer, mime)) {
      sendJson(res, 422, {
        success: false,
        error: 'Uploaded file signature does not match PNG, JPEG, or WebP format.',
      });
      return;
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const baseName = path.basename(originalName, path.extname(originalName)).replace(/[^a-z0-9-]/g, '-').slice(0, 40) || 'event-image';
    const uniqueSuffix = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const finalName = `${baseName}-${uniqueSuffix}${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, finalName), buffer);

    sendJson(res, 201, {
      success: true,
      url: `/images/events/uploads/${finalName}`,
      filename: finalName,
      bytes: buffer.length,
    });
    return;
  }

  // 4. Validate JSON without saving
  if (subPath === 'validate-json' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { success: false, error: 'Malformed JSON syntax.' });
      return;
    }
    const existing = getAllEvents();
    const validation = normalizeAndValidateEvent(body.event || body, existing, body.editingId || null);
    sendJson(res, validation.valid ? 200 : 422, {
      success: validation.valid,
      valid: validation.valid,
      errors: validation.errors,
      normalized: validation.event,
    });
    return;
  }

  // 4.5 CRM Lead Management & Analytics Routes
  if (subPath === 'analytics' || subPath === 'leads' || subPath.startsWith('leads/')) {
    const handled = await handleLeadsAndAnalyticsAdmin(req, res, subPath, parsedUrl, admin, {
      sendJson,
      readJsonBody,
    });
    if (handled) return;
  }

  // 4.6 Global / Shared Content Routes (Speaker Profile + Testimonials)
  if (subPath === 'shared-content') {
    if (req.method === 'GET') {
      sendJson(res, 200, { success: true, sharedContent: getSharedContent() });
      return;
    }
    if (req.method === 'PUT' || req.method === 'PATCH') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
        return;
      }
      const saved = saveSharedContent(body);
      syncEventsToDisk(getAllEvents());
      sendJson(res, 200, { success: true, sharedContent: saved });
      return;
    }
  }

  // 5. Collection Routes: GET / POST /events
  if (subPath === '' || subPath === 'events') {
    if (req.method === 'GET') {
      const search = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
      const statusFilter = (parsedUrl.searchParams.get('status') || '').trim().toLowerCase();
      let events = getAllEvents();
      if (statusFilter && ['draft', 'published', 'completed'].includes(statusFilter)) {
        events = events.filter((ev) => ev.status === statusFilter);
      }
      if (search) {
        events = events.filter(
          (ev) =>
            ev.title.toLowerCase().includes(search) ||
            ev.slug.toLowerCase().includes(search) ||
            (ev.language || '').toLowerCase().includes(search)
        );
      }
      sendJson(res, 200, { success: true, events });
      return;
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
        return;
      }
      const result = createEventRecord(body);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Validation failed.',
          errors: result.errors,
        });
        return;
      }
      syncEventsToDisk(getAllEvents(), { targetSlug: result.event.slug });
      sendJson(res, 201, { success: true, event: result.event });
      return;
    }
  }

  // 6. Item Routes: /events/<idOrSlug>[/action]
  const itemMatch = subPath.match(/^events\/([^/]+)(?:\/([^/]+))?$/);
  if (itemMatch) {
    const idOrSlug = decodeURIComponent(itemMatch[1]);
    const action = itemMatch[2] || '';

    if (!action && req.method === 'GET') {
      const ev = getEventByIdOrSlug(idOrSlug);
      if (!ev) {
        sendJson(res, 404, { success: false, error: 'Event not found.' });
        return;
      }
      sendJson(res, 200, { success: true, event: ev });
      return;
    }

    if (!action && (req.method === 'PUT' || req.method === 'PATCH')) {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
        return;
      }
      const result = updateEventRecord(idOrSlug, body);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Validation failed.',
          errors: result.errors,
        });
        return;
      }
      syncEventsToDisk(getAllEvents(), { previousSlug: result.previousSlug, targetSlug: result.event.slug });
      sendJson(res, 200, { success: true, event: result.event });
      return;
    }

    if (!action && req.method === 'DELETE') {
      const result = deleteEventRecord(idOrSlug);
      if (!result.ok) {
        sendJson(res, result.statusCode, { success: false, error: 'Event not found.' });
        return;
      }
      syncEventsToDisk(getAllEvents(), { deletedSlug: result.deleted.slug, listingOnly: true });
      sendJson(res, 200, { success: true, deletedId: result.deleted.id, deletedSlug: result.deleted.slug });
      return;
    }

    if (action === 'status' && req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req, 4096);
      } catch {
        sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
        return;
      }
      const result = updateEventStatusRecord(idOrSlug, String(body.status || '').toLowerCase());
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Status update failed.',
          errors: result.errors,
        });
        return;
      }
      syncEventsToDisk(getAllEvents(), { targetSlug: result.event.slug });
      sendJson(res, 200, { success: true, event: result.event });
      return;
    }

    if (action === 'duplicate' && req.method === 'POST') {
      const result = duplicateEventRecord(idOrSlug);
      if (!result.ok) {
        sendJson(res, result.statusCode, { success: false, error: 'Source event not found.' });
        return;
      }
      syncEventsToDisk(getAllEvents(), { targetSlug: result.event.slug });
      sendJson(res, 201, { success: true, event: result.event });
      return;
    }
  }

  sendJson(res, 404, { success: false, error: 'Unknown Events Admin endpoint.' });
}
