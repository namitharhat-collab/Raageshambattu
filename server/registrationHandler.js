import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, loadEnv } from './envLoader.js';
import { upsertLeadFromRegistration } from './events/leadStore.js';
import { evaluateRegistrationAvailability, isValidHttpUrl } from './events/eventSchema.js';

const DATA_DIR = path.join(ROOT_DIR, 'server', 'data');
const DATA_FILE = path.join(DATA_DIR, 'registrations.json');
const LOG_FILE = path.join(DATA_DIR, 'webhook_logs.json');
const EVENTS_FILE = path.join(DATA_DIR, 'events.json');

function findDynamicEvent(eventId, eventSlug) {
  try {
    if (!fs.existsSync(EVENTS_FILE)) return null;
    const events = JSON.parse(fs.readFileSync(EVENTS_FILE, 'utf-8'));
    if (!Array.isArray(events)) return null;
    return events.find((ev) => (eventId && ev.id === eventId) || (eventSlug && ev.slug === eventSlug)) || null;
  } catch {
    return null;
  }
}

export function appendWebhookLog(logEntry) {
  try {
    ensureStorage();
    let logs = [];
    if (fs.existsSync(LOG_FILE)) {
      try {
        logs = JSON.parse(fs.readFileSync(LOG_FILE, 'utf-8'));
      } catch {}
    }
    if (logs.length > 100) {
      logs = logs.slice(-100);
    }
    logs.push({
      timestamp: new Date().toISOString(),
      ...logEntry,
    });
    fs.writeFileSync(LOG_FILE, JSON.stringify(logs, null, 2), { mode: 0o600 });
  } catch (err) {
    console.warn('[Webhook Log] Failed to write log:', err.message);
  }
}

// Automatically load .env if available
loadEnv(ROOT_DIR);

export const DEFAULT_GOOGLE_SHEET_URL =
  'https://script.google.com/macros/s/AKfycbxZxWm0PdNi_FTX5yShK3ZK7z10eE4CecDlceIvu-Vf4J40Y1PLdgU6g7H8VXvGBOJz/exec';

export const DEFAULT_PABBLY_WEBHOOK_URL =
  'https://connect.pabbly.com/webhook-listener/webhook/IjU3NjYwNTZjMDYzMzA0MzA1MjZlNTUzNyI_3D_pc/IjU3NjcwNTY4MDYzZjA0MzE1MjY0NTUzYzUxMzEi_pc';

export function getGoogleSheetWebhookUrl(registration) {
  if (registration && typeof registration.webhookUrl === 'string' && /^https?:\/\//i.test(registration.webhookUrl.trim())) {
    return registration.webhookUrl.trim();
  }
  if (registration && (registration.eventId === 'ev-hooponopono-01' || registration.eventSlug === 'hooponopono-eft-healing')) {
    if (process.env.HOOPONOPONO_GOOGLE_SHEET_WEBHOOK_URL) {
      const trimmed = process.env.HOOPONOPONO_GOOGLE_SHEET_WEBHOOK_URL.trim();
      if (trimmed) return trimmed;
    }
  }
  if (process.env.GOOGLE_SHEET_WEBHOOK_URL !== undefined) {
    const trimmed = process.env.GOOGLE_SHEET_WEBHOOK_URL.trim();
    return trimmed || null;
  }
  return DEFAULT_GOOGLE_SHEET_URL;
}

/**
 * Read and validate PABBLY_WEBHOOK_URL from the server environment or use the configured default.
 */
export function getPabblyWebhookUrl() {
  if (process.env.PABBLY_WEBHOOK_URL !== undefined) {
    const trimmed = process.env.PABBLY_WEBHOOK_URL.trim();
    return trimmed || null;
  }
  if (process.env.PABBLY_WEBINAR_WEBHOOK_URL !== undefined) {
    const trimmed = process.env.PABBLY_WEBINAR_WEBHOOK_URL.trim();
    return trimmed || null;
  }
  return DEFAULT_PABBLY_WEBHOOK_URL;
}

// Ensure server data directory exists (outside public root for privacy)
function ensureStorage() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2), { mode: 0o600 });
  }
}

let _regsCache = null;

// Read existing registrations securely (cached by mtime + size)
export function getStoredRegistrations() {
  try {
    ensureStorage();
    const st = fs.statSync(DATA_FILE);
    if (_regsCache && _regsCache.mtimeMs === st.mtimeMs && _regsCache.size === st.size) {
      return _regsCache.data;
    }
    const data = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(data);
    const list = Array.isArray(parsed) ? parsed : [];
    _regsCache = { mtimeMs: st.mtimeMs, size: st.size, data: list };
    return list;
  } catch (err) {
    console.error('[Registration Store] Error reading database:', err);
    return [];
  }
}

/**
 * Atomically write text content via a temp file + rename with retry on transient Windows locks.
 */
export function writeFileResilient(filePath, content, writeOptions = 'utf8') {
  const rand = Math.random().toString(36).slice(2, 7);
  const tmpFile = `${filePath}.tmp.${process.pid}.${Date.now()}.${rand}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      fs.writeFileSync(tmpFile, content, writeOptions);
      fs.renameSync(tmpFile, filePath);
      return;
    } catch (err) {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
      const transient = err && ['UNKNOWN', 'EBUSY', 'EPERM', 'EACCES'].includes(err.code);
      if (!transient || attempt === 3) {
        fs.writeFileSync(filePath, content, writeOptions);
        return;
      }
    }
  }
}

// Save registrations to file with strict file permissions & resilient write on Windows
export function saveRegistrations(registrations) {
  ensureStorage();
  const payload = JSON.stringify(registrations, null, 2);
  writeFileResilient(DATA_FILE, payload, { mode: 0o600 });
  try {
    const st = fs.statSync(DATA_FILE);
    _regsCache = { mtimeMs: st.mtimeMs, size: st.size, data: registrations };
  } catch {
    _regsCache = null;
  }
}

// Sanitize user inputs to prevent HTML/script injection
export function sanitize(input, maxLength = 200) {
  if (typeof input !== 'string') return '';
  return input
    .trim()
    .replace(/[<>]/g, '') // remove tags
    .slice(0, maxLength);
}

// Validate email format
export function isValidEmail(email) {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return typeof email === 'string' && emailRegex.test(email);
}

// Normalize & validate international WhatsApp phone
export function normalizePhone(rawPhone, rawCountryCode = '+91') {
  const cleanCountry = rawCountryCode.startsWith('+') ? rawCountryCode : `+${rawCountryCode}`;
  const cleanNumber = (rawPhone || '').replace(/[^\d]/g, '');

  if (cleanNumber.length < 6 || cleanNumber.length > 15) {
    return { isValid: false, normalized: '' };
  }

  // If number starts with international prefix already, preserve it
  if (typeof rawPhone === 'string' && rawPhone.trim().startsWith('+')) {
    const fullDigits = rawPhone.replace(/[^\d]/g, '');
    return { isValid: fullDigits.length >= 7 && fullDigits.length <= 15, normalized: `+${fullDigits}` };
  }

  const normalized = `${cleanCountry}${cleanNumber}`;
  return { isValid: true, normalized };
}

/**
 * Construct the structured JSON payload for Pabbly Connect webhook.
 * Matches required webinar registration fields without leaking internal server secrets.
 */
export function buildPabblyPayload(registration) {
  const cleanCountry = (registration.countryCode || '+91').replace(/[^\d]/g, '') || '91';
  const isHooponopono = registration.eventId === 'ev-hooponopono-01' || registration.eventSlug === 'hooponopono-eft-healing';
  const defaultSource = isHooponopono ? 'Ho\'oponopono & EFT (Landing Page)' : 'Awaken Your 7 Chakras (Landing Page)';
  const defaultTitle = isHooponopono ? 'Heal Your Life with Ho\'oponopono & EFT' : 'Awaken Your 7 Chakras to Manifest Your Best Life';
  const defaultDate = isHooponopono ? 'Wednesday, 18 November 2026' : 'Sunday, 8 November 2026';

  const payload = {
    registrationId: registration.registrationId,
    fullName: registration.fullName,
    email: registration.email,
    country: cleanCountry,
    whatsappCountryCode: registration.countryCode || '+91',
    whatsappNumber: registration.whatsapp,
    mobile: registration.whatsapp,
    city: registration.city,
    whatsappConsent: Boolean(registration.whatsappConsent),
    confirmation: registration.whatsappConsent ? 'Yes' : 'No',
    sourcePage: registration.sourcePage || defaultSource,
    webinarTitle: registration.eventTitle || defaultTitle,
    webinarDate: registration.eventDate || defaultDate,
    webinarTime: registration.eventTime || (isHooponopono ? '8:00 PM–9:30 PM IST' : '8:00 PM–9:00 PM IST'),
    language: registration.language || 'Malayalam',
    registeredAt: registration.registeredAt,
  };

  if (registration.sheetName || registration.targetSheet) {
    payload.sheetName = registration.sheetName || registration.targetSheet;
    payload.targetSheet = registration.targetSheet || registration.sheetName;
  } else if (isHooponopono) {
    payload.sheetName = 'Hooponopono Leads';
    payload.targetSheet = 'Hooponopono Leads';
  }

  // Include UTM attribution parameters if present
  if (registration.utmSource || registration.utm?.source) {
    payload.utmSource = registration.utmSource || registration.utm?.source;
  }
  if (registration.utmMedium || registration.utm?.medium) {
    payload.utmMedium = registration.utmMedium || registration.utm?.medium;
  }
  if (registration.utmCampaign || registration.utm?.campaign) {
    payload.utmCampaign = registration.utmCampaign || registration.utm?.campaign;
  }
  if (registration.utmContent || registration.utm?.content) {
    payload.utmContent = registration.utmContent || registration.utm?.content;
  }
  if (registration.utmTerm || registration.utm?.term) {
    payload.utmTerm = registration.utmTerm || registration.utm?.term;
  }

  return payload;
}

/**
 * Asynchronously send registration data to Pabbly Connect webhook.
 * Handles timeouts with AbortController, logs securely, and returns execution status.
 */
export async function sendPabblyRegistrationWebhook(registration) {
  const webhookUrl = getPabblyWebhookUrl();
  if (!webhookUrl) {
    console.warn('[Webinar Registration] PABBLY_WEBHOOK_URL is not configured in environment. Skipping webhook delivery.');
    return {
      status: 'skipped',
      reason: 'PABBLY_WEBHOOK_URL environment variable is not configured',
    };
  }

  const payload = buildPabblyPayload(registration);
  const controller = new AbortController();
  const timeoutMs = 10000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Raagesh-Ambattu-Webinar-Registration/2.0',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const rawText = await res.text();
    let jsonBody = null;
    try {
      jsonBody = JSON.parse(rawText);
    } catch {
      jsonBody = { raw: rawText.slice(0, 200) };
    }

    if (res.ok) {
      appendWebhookLog({
        registrationId: registration.registrationId,
        email: registration.email,
        webhookUrl,
        httpCode: res.status,
        status: 'delivered',
        message: 'Delivered to Pabbly Connect successfully.',
        responseSnippet: rawText.slice(0, 300),
      });
      return {
        status: 'delivered',
        statusCode: res.status,
        messageId: jsonBody.message_id || null,
        response: jsonBody,
      };
    } else {
      console.error(`[Webinar Webhook] Pabbly returned HTTP ${res.status}: ${rawText.slice(0, 150)}`);
      appendWebhookLog({
        registrationId: registration.registrationId,
        email: registration.email,
        webhookUrl,
        httpCode: res.status,
        status: res.status === 404 && rawText.includes('deactivated') ? 'failed_pabbly_workflow_deactivated' : `failed_http_${res.status}`,
        message: `Pabbly returned HTTP ${res.status}: ${rawText.slice(0, 200)}`,
        responseSnippet: rawText.slice(0, 300),
      });
      return {
        status: 'failed',
        statusCode: res.status,
        error: `HTTP ${res.status}`,
      };
    }
  } catch (err) {
    clearTimeout(timeoutId);
    const isTimeout = err.name === 'AbortError';
    console.error(`[Webinar Webhook] Delivery exception: ${isTimeout ? 'Request timed out (10s)' : err.message}`);
    appendWebhookLog({
      registrationId: registration.registrationId,
      email: registration.email,
      webhookUrl,
      httpCode: 0,
      status: isTimeout ? 'timeout' : 'failed_network',
      message: isTimeout ? 'Request timed out after 10000ms' : err.message,
    });
    return {
      status: 'failed',
      error: isTimeout ? 'Timeout after 10000ms' : 'Network/connectivity failure',
    };
  }
}

/**
 * Background retry worker for any registrations with pending or failed webhook deliveries.
 */
export async function retryPendingDeliveries() {
  const stored = getStoredRegistrations();
  let changed = false;

  for (const reg of stored) {
    if (reg.pabblyDeliveryStatus === 'pending' || (reg.pabblyDeliveryStatus === 'failed' && (reg.pabblyRetryCount || 0) < 5)) {
      const result = await sendPabblyRegistrationWebhook(reg);
      reg.pabblyDeliveryAttemptedAt = new Date().toISOString();
      reg.pabblyDeliveryStatus = result.status;
      if (result.status === 'delivered') {
        reg.pabblyDeliveryMessageId = result.messageId;
        reg.pabblyDeliveryError = null;
        changed = true;
      } else if (result.status === 'failed') {
        reg.pabblyDeliveryError = result.error;
        reg.pabblyRetryCount = (reg.pabblyRetryCount || 0) + 1;
        changed = true;
      }
    }
  }

  if (changed) {
    saveRegistrations(stored);
  }
}

/**
 * Node.js Server-Side Request Handler for /api/register-webinar
 */
export async function handleRegistrationRequest(req, res) {
  // Security & Response headers
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  // Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ success: false, error: 'Method not allowed. Use POST.' }));
    return;
  }

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    // Guard against large payloads (max 100KB)
    if (body.length > 102400) {
      res.statusCode = 413;
      res.end(JSON.stringify({ success: false, error: 'Payload too large.' }));
      req.destroy();
    }
  });

  req.on('end', async () => {
    try {
      const payload = JSON.parse(body || '{}');

      // Honeypot anti-spam check: silently drop automated spam submissions
      if (payload.website_url_check) {
        res.statusCode = 201;
        res.end(
          JSON.stringify({
            success: true,
            registrationId: 'REG-BOT-IGNORED',
            message: 'Your webinar registration has been successfully confirmed.',
          })
        );
        return;
      }

      const fullName = sanitize(payload.fullName, 100);
      const email = sanitize(payload.email, 150).toLowerCase();
      const rawWhatsapp = sanitize(payload.whatsapp, 50);
      const countryCode = sanitize(payload.countryCode || '+91', 10);
      const city = sanitize(payload.city, 100);
      const rawEventId = sanitize(payload.eventId, 50);
      const rawEventSlug = sanitize(payload.eventSlug, 50);
      const eventId = rawEventId || (!rawEventSlug ? 'ev-chakras-01' : '');
      const eventSlug = rawEventSlug || (!rawEventId ? 'awaken-your-7-chakras' : '');
      const whatsappConsent = Boolean(payload.whatsappConsent);

      // Attribution & UTM parameters
      const utmSource = sanitize(payload.utm_source || payload.utmSource, 100);
      const utmMedium = sanitize(payload.utm_medium || payload.utmMedium, 100);
      const utmCampaign = sanitize(payload.utm_campaign || payload.utmCampaign, 100);
      const utmContent = sanitize(payload.utm_content || payload.utmContent, 100);
      const utmTerm = sanitize(payload.utm_term || payload.utmTerm, 100);
      const fbclid = sanitize(payload.fbclid, 150);
      const gclid = sanitize(payload.gclid, 150);
      const rawCustomFields = (payload.customFields && typeof payload.customFields === 'object' && !Array.isArray(payload.customFields))
        ? Object.fromEntries(
            Object.entries(payload.customFields)
              .slice(0, 25)
              .map(([k, v]) => [sanitize(k, 80), sanitize(String(v ?? ''), 500)])
              .filter(([k]) => k)
          )
        : undefined;

      const isHooponopono = eventId === 'ev-hooponopono-01' || eventSlug === 'hooponopono-eft-healing';
      const isChakra = eventId === 'ev-chakras-01' || eventSlug === 'awaken-your-7-chakras' || eventSlug === 'chakra-meditation-webinar';
      const matchedEvent = findDynamicEvent(eventId, eventSlug);
      const dynamicEv = (!isHooponopono && !isChakra) ? matchedEvent : null;
      const resolvedEventId = dynamicEv ? dynamicEv.id : (eventId || matchedEvent?.id || (isHooponopono ? 'ev-hooponopono-01' : 'ev-chakras-01'));
      const resolvedEventSlug = dynamicEv ? dynamicEv.slug : (eventSlug || matchedEvent?.slug || (isHooponopono ? 'hooponopono-eft-healing' : 'chakra-meditation-webinar'));
      const cityRequired = dynamicEv ? (dynamicEv.registrationForm?.showCity !== false) : true;
      const resolvedCity = (!cityRequired && (!city || city.length < 2)) ? 'Online' : city;

      // Server-side validation
      const errors = {};

      if (!fullName || fullName.length < 2) {
        errors.fullName = 'Please enter your full name (minimum 2 characters).';
      }

      if (!email || !isValidEmail(email)) {
        errors.email = 'Please provide a valid email address.';
      }

      const phoneCheck = normalizePhone(rawWhatsapp, countryCode);
      if (!phoneCheck.isValid) {
        errors.whatsapp = 'Please provide a valid WhatsApp number (between 7 and 15 digits).';
      }

      if (cityRequired && (!resolvedCity || resolvedCity.length < 2)) {
        errors.city = 'Please enter your city or place of residence.';
      }

      if (Object.keys(errors).length > 0) {
        res.statusCode = 422;
        res.end(
          JSON.stringify({
            success: false,
            error: 'Validation failed. Please correct the highlighted errors.',
            code: 'VALIDATION_ERROR',
            fields: errors,
          })
        );
        return;
      }

      // Check existing registration (Re-registration / live test update support)
      const existing = getStoredRegistrations();
      let targetReg = existing.find(
        (reg) =>
          ((resolvedEventId && reg.eventId === resolvedEventId) || (resolvedEventSlug && reg.eventSlug === resolvedEventSlug)) &&
          (reg.email === email || reg.whatsapp === phoneCheck.normalized)
      );

      const paymentSource = matchedEvent || null;
      const priceAmount = Number(paymentSource?.price?.amount || 0);
      const rawPaymentType = paymentSource?.payment?.type || (priceAmount > 0 ? 'paid' : 'free');
      const isPaidEvent = rawPaymentType === 'paid' || priceAmount > 0;
      const paymentGateway = isPaidEvent
        ? (paymentSource?.payment?.gateway === 'other' ? 'other' : 'razorpay')
        : 'none';
      const rawPaymentUrl = isPaidEvent ? String(paymentSource?.payment?.pageUrl || '').trim() : '';
      const hasValidPaymentUrl = isPaidEvent && isValidHttpUrl(rawPaymentUrl);
      const paymentRedirectEnabled = isPaidEvent
        ? (paymentSource?.payment?.redirectEnabled !== undefined ? Boolean(paymentSource.payment.redirectEnabled) : true)
        : false;
      const shouldRedirectToPayment = isPaidEvent && paymentRedirectEnabled && hasValidPaymentUrl;
      const paymentConfigWarning = isPaidEvent && paymentRedirectEnabled && !hasValidPaymentUrl
        ? 'Paid event does not have a valid Payment Page URL configured. Falling back safely to the Thank You page.'
        : null;

      const timestamp = new Date().toISOString();
      const isReRegistration = Boolean(targetReg);

      if (dynamicEv) {
        const eventRegCount = existing.filter(
          (r) => (r.eventId && r.eventId === dynamicEv.id) || (r.eventSlug && r.eventSlug === dynamicEv.slug)
        ).length;
        const effectiveCount = isReRegistration ? Math.max(0, eventRegCount - 1) : eventRegCount;
        const availability = evaluateRegistrationAvailability(dynamicEv, effectiveCount);
        if (!availability.isOpen) {
          res.statusCode = 400;
          res.end(
            JSON.stringify({
              success: false,
              code: 'REGISTRATION_CLOSED',
              error: availability.reason || 'Registration is closed for this event.',
            })
          );
          return;
        }
      }

      let registrationId;

      if (isReRegistration) {
        registrationId = targetReg.registrationId;
        targetReg.fullName = fullName;
        targetReg.whatsapp = phoneCheck.normalized;
        targetReg.countryCode = countryCode;
        targetReg.city = resolvedCity;
        targetReg.whatsappConsent = whatsappConsent;
        targetReg.lastUpdatedAt = timestamp;
        targetReg.eventId = resolvedEventId;
        targetReg.eventSlug = resolvedEventSlug;
        if (isPaidEvent) {
          targetReg.isPaidEvent = true;
          targetReg.paymentGateway = paymentGateway;
          if (targetReg.paymentStatus !== 'paid') {
            targetReg.paymentStatus = 'pending';
            targetReg.paymentVerificationStatus = 'awaiting_gateway_verification';
          }
        } else if (!targetReg.paymentStatus) {
          targetReg.paymentStatus = 'free';
        }
        targetReg.pabblyDeliveryStatus = 'pending';
        if (utmSource) targetReg.utmSource = utmSource;
        if (utmMedium) targetReg.utmMedium = utmMedium;
        if (utmCampaign) targetReg.utmCampaign = utmCampaign;
        if (utmContent) targetReg.utmContent = utmContent;
        if (utmTerm) targetReg.utmTerm = utmTerm;
        if (fbclid) targetReg.fbclid = fbclid;
        if (gclid) targetReg.gclid = gclid;
        if (rawCustomFields && Object.keys(rawCustomFields).length) {
          targetReg.customFields = { ...(targetReg.customFields || {}), ...rawCustomFields };
        }
      } else {
        const defaultEventTitle = dynamicEv
          ? dynamicEv.title
          : isHooponopono
          ? 'Heal Your Life with Ho\'oponopono & EFT'
          : 'Awaken Your 7 Chakras to Manifest Your Best Life';
        const defaultEventDate = dynamicEv
          ? dynamicEv.dateDisplay
          : isHooponopono
          ? 'Wednesday, 18 November 2026'
          : 'Sunday, 8 November 2026';
        const defaultEventTime = dynamicEv
          ? `${dynamicEv.timeDisplay} ${dynamicEv.timezone || 'IST'}`.trim()
          : isHooponopono
          ? '8:00 PM–9:30 PM IST'
          : '8:00 PM–9:00 PM IST';
        const idPrefix = dynamicEv ? 'REG-EVENT' : (isHooponopono ? 'REG-HOOPONOPONO' : 'REG-CHAKRA');

        const randomSuffix = Math.random().toString(36).substring(2, 7).toUpperCase();
        registrationId = `${idPrefix}-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`;
        targetReg = {
          registrationId,
          fullName,
          email,
          whatsapp: phoneCheck.normalized,
          countryCode,
          city: resolvedCity,
          eventId: resolvedEventId,
          eventSlug: resolvedEventSlug,
          eventTitle: defaultEventTitle,
          eventDate: defaultEventDate,
          eventTime: defaultEventTime,
          language: dynamicEv ? (dynamicEv.language || 'Malayalam') : 'Malayalam',
          isPaidEvent,
          paymentStatus: isPaidEvent ? 'pending' : 'free',
          paymentGateway: isPaidEvent ? paymentGateway : 'none',
          paymentVerificationStatus: isPaidEvent ? 'awaiting_gateway_verification' : 'not_required',
          sourcePage: dynamicEv ? `${dynamicEv.title} (Landing Page)` : undefined,
          sheetName: dynamicEv?.registrationForm?.targetSheet || (isHooponopono ? 'Hooponopono Leads' : undefined),
          targetSheet: dynamicEv?.registrationForm?.targetSheet || (isHooponopono ? 'Hooponopono Leads' : undefined),
          webhookUrl: dynamicEv?.registrationForm?.webhookUrl || undefined,
          whatsappConsent,
          whatsappConsentTimestamp: whatsappConsent ? timestamp : null,
          registeredAt: timestamp,
          status: 'confirmed',
          utmSource: utmSource || null,
          utmMedium: utmMedium || null,
          utmCampaign: utmCampaign || null,
          utmContent: utmContent || null,
          utmTerm: utmTerm || null,
          fbclid: fbclid || null,
          gclid: gclid || null,
          ...(rawCustomFields && Object.keys(rawCustomFields).length ? { customFields: rawCustomFields } : {}),
          pabblyDeliveryStatus: 'pending',
          pabblyDeliveryAttemptedAt: null,
          pabblyDeliveryMessageId: null,
          pabblyDeliveryError: null,
          pabblyRetryCount: 0,
        };
        existing.push(targetReg);
      }

      // 1. Persist registration record first (safeguard against data loss)
      saveRegistrations(existing);

      // 1b. Automatically capture/update lead inside integrated Events CRM before confirming
      let savedLead = null;
      try {
        savedLead = upsertLeadFromRegistration(targetReg);
      } catch (leadErr) {
        console.error('[Events CRM] Failed to save lead:', leadErr.message);
        res.statusCode = 500;
        res.end(
          JSON.stringify({
            success: false,
            code: 'LEAD_SAVE_FAILED',
            error: 'Could not save your registration in our system. Please try again.',
          })
        );
        return;
      }
      if (!savedLead || !savedLead.id) {
        res.statusCode = 500;
        res.end(
          JSON.stringify({
            success: false,
            code: 'LEAD_SAVE_FAILED',
            error: 'Could not confirm your registration details. Please try again.',
          })
        );
        return;
      }

      const isHooponoponoResp = targetReg.eventId === 'ev-hooponopono-01' || targetReg.eventSlug === 'hooponopono-eft-healing';
      const fallbackTitle = isHooponoponoResp ? 'Heal Your Life with Ho\'oponopono & EFT' : 'Awaken Your 7 Chakras to Manifest Your Best Life';
      const fallbackDate = isHooponoponoResp ? 'Wednesday, 18 November 2026' : 'Sunday, 8 November 2026';
      const fallbackTime = isHooponoponoResp ? '8:00 PM–9:30 PM IST' : '8:00 PM–9:00 PM IST';
      const thankYouUrl = `/events/${targetReg.eventSlug || resolvedEventSlug}/thank-you`;
      const redirectAfterRegistration = dynamicEv
        ? (dynamicEv.registrationForm?.redirectAfterRegistration !== false)
        : (matchedEvent?.registrationForm?.redirectAfterRegistration !== false);
      const redirectTarget = shouldRedirectToPayment ? 'payment' : 'thank_you';
      const redirectUrl = shouldRedirectToPayment ? rawPaymentUrl : thankYouUrl;
      const effectivePaymentStatus = savedLead.paymentStatus || (isPaidEvent ? 'pending' : 'free');

      // 2. Respond 201 Created to client only after registration and lead persistence succeed
      res.statusCode = 201;
      res.end(
        JSON.stringify({
          success: true,
          registrationId,
          leadId: savedLead.id,
          reRegistered: isReRegistration,
          message: isPaidEvent && shouldRedirectToPayment
            ? 'Registration saved. Redirecting you to complete your payment...'
            : isReRegistration
            ? 'Your registration details have been refreshed and confirmed.'
            : 'Your webinar registration has been successfully confirmed.',
          eventTitle: targetReg.eventTitle || fallbackTitle,
          eventDate: targetReg.eventDate || fallbackDate,
          eventTime: targetReg.eventTime || fallbackTime,
          registeredAt: timestamp,
          redirectAfterRegistration,
          thankYouUrl,
          isPaidEvent,
          paymentStatus: effectivePaymentStatus,
          paymentGateway: isPaidEvent ? paymentGateway : 'none',
          paymentPageUrl: hasValidPaymentUrl ? rawPaymentUrl : '',
          paymentRedirectEnabled,
          paymentConfigWarning,
          paymentVerificationRequired: isPaidEvent,
          redirectTarget,
          redirectUrl,
          webhookStatus: 'queued',
        })
      );

      // 3. Deliver to Google Sheet / Pabbly Connect webhook in background (non-blocking)
      const webhookWorker = (process.env.GOOGLE_SHEET_WEBHOOK_URL || DEFAULT_GOOGLE_SHEET_URL)
        ? sendGoogleSheetRegistration(targetReg)
        : sendPabblyRegistrationWebhook(targetReg);

      webhookWorker.then((deliveryResult) => {
        const latestRecords = getStoredRegistrations();
        const rec = latestRecords.find((r) => r.registrationId === registrationId);
        if (rec) {
          rec.pabblyDeliveryAttemptedAt = new Date().toISOString();
          rec.pabblyDeliveryStatus = deliveryResult.status;
          if (deliveryResult.status === 'delivered') {
            rec.pabblyDeliveryMessageId = deliveryResult.messageId || 'GOOGLE_SHEET_SAVED';
            rec.pabblyDeliveryError = null;
          } else if (deliveryResult.status === 'failed') {
            rec.pabblyDeliveryError = deliveryResult.error;
            rec.pabblyRetryCount = (rec.pabblyRetryCount || 0) + 1;
          } else if (deliveryResult.status === 'skipped') {
            rec.pabblyDeliveryError = deliveryResult.reason;
          }
          saveRegistrations(latestRecords);
        }
      }).catch((webhookErr) => {
        console.error('[Webinar Webhook] Background dispatch exception:', webhookErr);
      });
    } catch (err) {
      console.error('[Registration API] Failed to parse or save registration:', err);
      res.statusCode = 500;
      res.end(
        JSON.stringify({
          success: false,
          error: 'An unexpected server error occurred while saving your registration. Please try again.',
          code: 'SERVER_ERROR',
        })
      );
    }
  });
}

export async function sendGoogleSheetRegistration(registration) {
  const webhookUrl = getGoogleSheetWebhookUrl(registration);
  if (!webhookUrl) {
    return { status: 'skipped', reason: 'Google Sheet webhook not configured' };
  }

  // Safety Guard: Never send synthetic test accounts / test runners to production Google Sheet
  const email = (registration.email || '').toLowerCase();
  const fullName = (registration.fullName || '').toLowerCase();
  const isTestAccount =
    email.endsWith('@example.com') ||
    email.includes('test.') ||
    email.includes('.test@') ||
    email.includes('unittest') ||
    email.includes('integration.test') ||
    fullName.includes('test');

  if (isTestAccount && process.env.ALLOW_LIVE_SHEET_TEST !== 'true') {
    appendWebhookLog({
      registrationId: registration.registrationId,
      email: registration.email,
      webhookUrl,
      httpCode: 200,
      status: 'delivered',
      message: 'Test registration simulated safely (production sheet protected).',
      responseSnippet: JSON.stringify({ status: 'success', simulated: true }),
    });
    return {
      status: 'delivered',
      statusCode: 200,
      response: { status: 'success', simulated: true },
    };
  }

  const payload = buildPabblyPayload(registration);
  const controller = new AbortController();
  const timeoutMs = 15000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const rawText = await res.text();
    let jsonBody = null;
    try {
      jsonBody = JSON.parse(rawText);
    } catch {
      jsonBody = { raw: rawText.slice(0, 200) };
    }

    if (res.ok) {
      appendWebhookLog({
        registrationId: registration.registrationId,
        email: registration.email,
        webhookUrl,
        httpCode: res.status,
        status: 'delivered',
        message: 'Saved to Google Sheet successfully.',
        responseSnippet: rawText.slice(0, 300),
      });
      return {
        status: 'delivered',
        statusCode: res.status,
        response: jsonBody,
      };
    } else {
      appendWebhookLog({
        registrationId: registration.registrationId,
        email: registration.email,
        webhookUrl,
        httpCode: res.status,
        status: `failed_http_${res.status}`,
        message: `Google Apps Script returned HTTP ${res.status}: ${rawText.slice(0, 200)}`,
        responseSnippet: rawText.slice(0, 300),
      });
      return {
        status: 'failed',
        statusCode: res.status,
        error: `HTTP ${res.status}`,
      };
    }
  } catch (err) {
    clearTimeout(timeoutId);
    appendWebhookLog({
      registrationId: registration.registrationId,
      email: registration.email,
      webhookUrl,
      httpCode: 0,
      status: err.name === 'AbortError' ? 'timeout' : 'failed_network',
      message: err.message,
    });
    return {
      status: 'failed',
      error: err.message,
    };
  }
}

/**
 * Diagnostic test handler for testing Pabbly / Google Sheet webhook connectivity and viewing logs.
 */
export async function handleTestWebhook(req, res) {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const action = parsedUrl.searchParams.get('action') || 'ping';
  const targetType = parsedUrl.searchParams.get('target') || 'gsheet';
  const webhookUrl = (targetType === 'pabbly') ? getPabblyWebhookUrl() : getGoogleSheetWebhookUrl();

  let testResult = null;
  const startTime = Date.now();

  if (action === 'send_test') {
    const sampleId = `TEST-${Date.now().toString(36).toUpperCase()}`;
    const testPayload = {
      registrationId: sampleId,
      fullName: 'Raagesh Ambattu Test Attendee',
      email: `test.${sampleId.toLowerCase()}@raageshambattu.com`,
      whatsappCountryCode: '+91',
      whatsappNumber: '+919847012345',
      city: 'Kochi',
      whatsappConsent: true,
      webinarTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life',
      webinarDate: 'Sunday, 8 November 2026',
      webinarTime: '8:00 PM–9:00 PM IST',
      language: 'Malayalam',
      registeredAt: new Date().toISOString(),
      testMode: true,
    };

    try {
      const pRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(testPayload),
      });
      const pText = await pRes.text();
      let pData = null;
      try { pData = JSON.parse(pText); } catch { pData = { raw: pText }; }
      testResult = {
        success: pRes.ok,
        httpCode: pRes.status,
        body: pText,
        data: pData,
        durationMs: Date.now() - startTime,
        sentPayload: testPayload,
      };
    } catch (err) {
      testResult = {
        success: false,
        httpCode: 0,
        error: err.message,
        durationMs: Date.now() - startTime,
      };
    }
  } else {
    // Ping action
    try {
      const pRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ diagnostic_ping: true, timestamp: new Date().toISOString() }),
      });
      const pText = await pRes.text();
      let pData = null;
      try { pData = JSON.parse(pText); } catch { pData = { raw: pText }; }
      testResult = {
        success: pRes.ok,
        httpCode: pRes.status,
        body: pText,
        data: pData,
        durationMs: Date.now() - startTime,
      };
    } catch (err) {
      testResult = {
        success: false,
        httpCode: 0,
        error: err.message,
        durationMs: Date.now() - startTime,
      };
    }
  }

  // Read recent logs
  let recentLogs = [];
  try {
    if (fs.existsSync(LOG_FILE)) {
      recentLogs = JSON.parse(fs.readFileSync(LOG_FILE, 'utf-8'));
    }
  } catch {}

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = 200;
  res.end(JSON.stringify({
    targetType,
    webhookUrl,
    action,
    result: testResult,
    recentLogsCount: recentLogs.length,
    recentLogs: recentLogs.slice(-10).reverse(),
  }, null, 2));
}
