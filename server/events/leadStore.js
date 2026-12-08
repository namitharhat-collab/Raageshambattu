/**
 * Isolated Events Lead Management CRM Store & Analytics Engine
 * Persistent storage: server/data/event_leads.json
 * Backups: server/data/backups/leads/
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sanitizeText } from './eventSchema.js';
import { getAllEvents, getEventByIdOrSlug } from './eventStore.js';
import { ROOT_DIR } from '../envLoader.js';

export const LEADS_DATA_FILE = path.join(ROOT_DIR, 'server', 'data', 'event_leads.json');
export const LEADS_META_FILE = path.join(ROOT_DIR, 'server', 'data', 'event_leads_meta.json');
export const LEADS_BACKUP_DIR = path.join(ROOT_DIR, 'server', 'data', 'backups', 'leads');
const REGISTRATIONS_FILE = path.join(ROOT_DIR, 'server', 'data', 'registrations.json');

export const LEAD_STATUSES = [
  'New Lead',
  'Contacted',
  'Follow-up',
  'Interested',
  'Qualified',
  'Converted',
  'Not Interested',
  'Lost',
  'Invalid',
];

const LEGACY_STATUS_MAP = {
  New: 'New Lead',
  'Converted/Paid': 'Converted',
  'Payment Pending': 'Follow-up',
};

export function normalizeLeadStatus(status) {
  const s = String(status || '').trim();
  if (LEAD_STATUSES.includes(s)) return s;
  if (LEGACY_STATUS_MAP[s]) return LEGACY_STATUS_MAP[s];
  return 'New Lead';
}

export const PAYMENT_STATUSES = ['free', 'unpaid', 'pending', 'paid'];
export const ATTENDANCE_STATUSES = ['pending', 'attended', 'absent'];
export const FOLLOWUP_STATUSES = ['none', 'scheduled', 'completed'];

function ensureLeadStorage() {
  const dir = path.dirname(LEADS_DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(LEADS_BACKUP_DIR)) fs.mkdirSync(LEADS_BACKUP_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(LEADS_DATA_FILE)) {
    fs.writeFileSync(LEADS_DATA_FILE, JSON.stringify([], null, 2), { mode: 0o600 });
  }
  if (!fs.existsSync(LEADS_META_FILE)) {
    fs.writeFileSync(LEADS_META_FILE, JSON.stringify({ deletedRegistrationIds: [] }, null, 2), { mode: 0o600 });
  }
}

export function createLeadsBackup(reason = 'update') {
  try {
    ensureLeadStorage();
    if (!fs.existsSync(LEADS_DATA_FILE)) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeReason = String(reason).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const backupFile = path.join(LEADS_BACKUP_DIR, `leads-${stamp}-${safeReason}.json`);
    fs.copyFileSync(LEADS_DATA_FILE, backupFile);
    const files = fs
      .readdirSync(LEADS_BACKUP_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();
    while (files.length > 40) {
      const oldest = files.shift();
      if (oldest) fs.unlinkSync(path.join(LEADS_BACKUP_DIR, oldest));
    }
    return backupFile;
  } catch (err) {
    console.warn('[Leads Backup] Failed to write backup:', err.message);
    return null;
  }
}

function readMeta() {
  ensureLeadStorage();
  try {
    const parsed = JSON.parse(fs.readFileSync(LEADS_META_FILE, 'utf8'));
    return {
      deletedRegistrationIds: Array.isArray(parsed?.deletedRegistrationIds)
        ? parsed.deletedRegistrationIds
        : [],
    };
  } catch {
    return { deletedRegistrationIds: [] };
  }
}

function writeAtomicJson(filePath, content, options = { mode: 0o600 }) {
  const rand = Math.random().toString(36).slice(2, 7);
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.${rand}.tmp`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      fs.writeFileSync(tmpFile, content, options);
      fs.renameSync(tmpFile, filePath);
      return;
    } catch (err) {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
      const transient = err && ['UNKNOWN', 'EBUSY', 'EPERM', 'EACCES'].includes(err.code);
      if (!transient || attempt === 3) {
        fs.writeFileSync(filePath, content, options);
        return;
      }
    }
  }
}

function writeMeta(meta) {
  ensureLeadStorage();
  const trimmed = {
    deletedRegistrationIds: (meta.deletedRegistrationIds || []).slice(-500),
  };
  writeAtomicJson(LEADS_META_FILE, JSON.stringify(trimmed, null, 2), { mode: 0o600 });
}

let _leadsCache = null;
let _leadsSyncSig = null;

function readRawLeads() {
  ensureLeadStorage();
  try {
    const st = fs.statSync(LEADS_DATA_FILE);
    if (_leadsCache && _leadsCache.mtimeMs === st.mtimeMs && _leadsCache.size === st.size) {
      return _leadsCache.data;
    }
    const parsed = JSON.parse(fs.readFileSync(LEADS_DATA_FILE, 'utf8'));
    const list = Array.isArray(parsed) ? parsed : [];
    _leadsCache = { mtimeMs: st.mtimeMs, size: st.size, data: list };
    return list;
  } catch {
    return [];
  }
}

function writeRawLeads(leads, reason = 'save') {
  ensureLeadStorage();
  createLeadsBackup(reason);
  writeAtomicJson(LEADS_DATA_FILE, JSON.stringify(leads, null, 2), { mode: 0o600 });
  try {
    const st = fs.statSync(LEADS_DATA_FILE);
    _leadsCache = { mtimeMs: st.mtimeMs, size: st.size, data: leads };
  } catch {
    _leadsCache = null;
  }
  _leadsSyncSig = null;
}

function resolveEventMeta(reg, allEvents) {
  const byId = reg.eventId ? allEvents.find((e) => e.id === reg.eventId) : null;
  const bySlug = !byId && reg.eventSlug ? allEvents.find((e) => e.slug === reg.eventSlug) : null;
  const matched = byId || bySlug || null;
  const priceAmount = Number(matched?.price?.amount ?? 0);
  const isPaidEvent = Boolean(matched?.payment?.type === 'paid' || priceAmount > 0 || reg.isPaidEvent);
  return {
    eventId: matched?.id || reg.eventId || 'ev-chakras-01',
    eventSlug: matched?.slug || reg.eventSlug || 'awaken-your-7-chakras',
    eventTitle: matched?.title || reg.eventTitle || 'Live Event',
    priceAmount,
    priceCurrency: matched?.price?.currency || 'INR',
    isPaidEvent,
    paymentGateway: isPaidEvent ? (matched?.payment?.gateway || reg.paymentGateway || 'razorpay') : '',
  };
}

function deriveLeadSource(reg) {
  if (reg.utmSource || reg.utm?.source) return sanitizeText(reg.utmSource || reg.utm.source, 100);
  if (reg.source) return sanitizeText(reg.source, 120);
  if (reg.sourcePage) return sanitizeText(reg.sourcePage, 120);
  return 'Direct / Landing Page';
}

function sanitizeCustomFields(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  Object.entries(raw).slice(0, 30).forEach(([k, v]) => {
    const key = sanitizeText(k, 80);
    if (!key) return;
    out[key] = sanitizeText(v, 500);
  });
  return out;
}

function buildLeadFromRegistration(reg, allEvents) {
  const evMeta = resolveEventMeta(reg, allEvents);
  const now = new Date().toISOString();
  const isPaidEvent = evMeta.isPaidEvent;
  const regAt = reg.registeredAt || now;
  const initialPaymentStatus = isPaidEvent
    ? (PAYMENT_STATUSES.includes(reg.paymentStatus) && reg.paymentStatus !== 'free' ? reg.paymentStatus : 'pending')
    : 'free';

  return {
    id: `lead-${crypto.createHash('sha1').update(String(reg.registrationId || `${evMeta.eventId}:${reg.email}:${regAt}`)).digest('hex').slice(0, 12)}`,
    registrationId: sanitizeText(reg.registrationId || '', 80),
    eventId: evMeta.eventId,
    eventSlug: evMeta.eventSlug,
    eventTitle: evMeta.eventTitle,
    fullName: sanitizeText(reg.fullName || '', 120),
    email: sanitizeText(reg.email || '', 160).toLowerCase(),
    phone: sanitizeText(reg.whatsapp || reg.phone || '', 40),
    countryCode: sanitizeText(reg.countryCode || '+91', 15),
    city: sanitizeText(reg.city || '', 120),
    status: LEAD_STATUSES.includes(reg.leadStatus) ? reg.leadStatus : 'New Lead',
    paymentStatus: initialPaymentStatus,
    paymentAmount: evMeta.priceAmount,
    paymentCurrency: evMeta.priceCurrency,
    paymentGateway: evMeta.paymentGateway,
    paymentVerificationStatus: isPaidEvent
      ? (initialPaymentStatus === 'paid' ? 'verified' : 'pending_verification')
      : 'not_applicable',
    attendanceStatus: 'pending',
    source: deriveLeadSource(reg),
    sourcePage: sanitizeText(reg.sourcePage || `${evMeta.eventTitle} (Landing Page)`, 160),
    utm: {
      source: sanitizeText(reg.utmSource || reg.utm?.source || '', 100),
      medium: sanitizeText(reg.utmMedium || reg.utm?.medium || '', 100),
      campaign: sanitizeText(reg.utmCampaign || reg.utm?.campaign || '', 120),
      content: sanitizeText(reg.utmContent || reg.utm?.content || '', 120),
      term: sanitizeText(reg.utmTerm || reg.utm?.term || '', 120),
      fbclid: sanitizeText(reg.fbclid || reg.utm?.fbclid || '', 180),
      gclid: sanitizeText(reg.gclid || reg.utm?.gclid || '', 180),
    },
    customFields: sanitizeCustomFields(reg.customFields),
    whatsappConsent: Boolean(reg.whatsappConsent),
    notes: '',
    followUp: {
      dateISO: '',
      status: 'none',
      note: '',
    },
    submissionCount: 1,
    activityLog: [
      {
        timestamp: regAt,
        actor: 'system',
        action: 'captured',
        note: `Registered for ${evMeta.eventTitle}`,
      },
    ],
    registeredAt: regAt,
    createdAt: regAt,
    updatedAt: now,
  };
}

/**
 * Import any historical or newly written registrations from registrations.json
 * without overwriting CRM edits on already-synced leads.
 */
export function syncLeadsFromRegistrations() {
  const leads = readRawLeads();
  if (!fs.existsSync(REGISTRATIONS_FILE)) return leads;

  let regStat;
  let leadsStat;
  let metaStat;
  try {
    regStat = fs.statSync(REGISTRATIONS_FILE);
    leadsStat = fs.statSync(LEADS_DATA_FILE);
    metaStat = fs.existsSync(LEADS_META_FILE) ? fs.statSync(LEADS_META_FILE) : { mtimeMs: 0, size: 0 };
  } catch {
    regStat = null;
  }
  const syncSig = regStat
    ? `${regStat.mtimeMs}:${regStat.size}|${leadsStat.mtimeMs}:${leadsStat.size}|${metaStat.mtimeMs}:${metaStat.size}`
    : '';
  if (syncSig && _leadsSyncSig === syncSig) {
    return leads;
  }

  let regs = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(REGISTRATIONS_FILE, 'utf8'));
    if (Array.isArray(parsed)) regs = parsed;
  } catch {
    return leads;
  }

  const meta = readMeta();
  const deletedSet = new Set(meta.deletedRegistrationIds);
  const existingByRegId = new Map();
  leads.forEach((l) => {
    if (l.registrationId) existingByRegId.set(l.registrationId, l);
  });

  const allEvents = getAllEvents();
  let changed = false;

  for (const reg of regs) {
    if (!reg || !reg.registrationId || reg.registrationId === 'REG-BOT-IGNORED') continue;
    if (deletedSet.has(reg.registrationId)) continue;
    if (existingByRegId.has(reg.registrationId)) continue;

    const lead = buildLeadFromRegistration(reg, allEvents);
    leads.push(lead);
    existingByRegId.set(reg.registrationId, lead);
    changed = true;
  }

  if (changed) {
    writeRawLeads(leads, 'sync-registrations');
  } else if (syncSig) {
    _leadsSyncSig = syncSig;
  }
  return leads;
}

/**
 * Automatically capture or refresh a CRM lead when an event registration occurs.
 */
export function upsertLeadFromRegistration(reg) {
  if (!reg || reg.registrationId === 'REG-BOT-IGNORED') return null;
  const leads = syncLeadsFromRegistrations();
  const allEvents = getAllEvents();
  const evMeta = resolveEventMeta(reg, allEvents);
  const now = new Date().toISOString();

  const existingIdx = leads.findIndex(
    (l) =>
      (reg.registrationId && l.registrationId === reg.registrationId) ||
      (l.eventId === evMeta.eventId &&
        ((reg.email && l.email === String(reg.email).toLowerCase()) ||
          (reg.whatsapp && l.phone === reg.whatsapp)))
  );

  if (existingIdx !== -1) {
    const cur = leads[existingIdx];
    const preservedPaymentStatus = cur.paymentStatus === 'paid'
      ? 'paid'
      : (evMeta.isPaidEvent ? 'pending' : 'free');
    const updated = {
      ...cur,
      registrationId: reg.registrationId || cur.registrationId,
      eventId: evMeta.eventId,
      eventSlug: evMeta.eventSlug,
      eventTitle: evMeta.eventTitle,
      fullName: sanitizeText(reg.fullName || cur.fullName, 120),
      email: sanitizeText(reg.email || cur.email, 160).toLowerCase(),
      phone: sanitizeText(reg.whatsapp || reg.phone || cur.phone, 40),
      countryCode: sanitizeText(reg.countryCode || cur.countryCode, 15),
      city: sanitizeText(reg.city || cur.city, 120),
      paymentStatus: preservedPaymentStatus,
      paymentAmount: evMeta.priceAmount,
      paymentCurrency: evMeta.priceCurrency,
      paymentGateway: evMeta.paymentGateway || cur.paymentGateway || '',
      paymentVerificationStatus: evMeta.isPaidEvent
        ? (preservedPaymentStatus === 'paid' ? 'verified' : 'pending_verification')
        : 'not_applicable',
      whatsappConsent: reg.whatsappConsent !== undefined ? Boolean(reg.whatsappConsent) : cur.whatsappConsent,
      customFields: { ...(cur.customFields || {}), ...sanitizeCustomFields(reg.customFields) },
      submissionCount: (cur.submissionCount || 1) + 1,
      activityLog: [
        ...(cur.activityLog || []).slice(-29),
        {
          timestamp: now,
          actor: 'system',
          action: 're_registered',
          note: 'Updated registration details from landing page form',
        },
      ],
      updatedAt: now,
    };
    leads[existingIdx] = updated;
    writeRawLeads(leads, 'upsert-registration');
    return updated;
  }

  const created = buildLeadFromRegistration(reg, allEvents);
  leads.push(created);
  writeRawLeads(leads, 'capture-registration');
  return created;
}

function phoneKey(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-10) : digits;
}

/**
 * Annotate leads with duplicate detection flags (same email or phone across leads / within event).
 */
export function annotateDuplicates(leads) {
  const emailMap = new Map();
  const phoneMap = new Map();

  for (const l of leads) {
    const e = (l.email || '').trim().toLowerCase();
    const p = phoneKey(l.phone);
    if (e) {
      if (!emailMap.has(e)) emailMap.set(e, []);
      emailMap.get(e).push(l);
    }
    if (p) {
      if (!phoneMap.has(p)) phoneMap.set(p, []);
      phoneMap.get(p).push(l);
    }
  }

  return leads.map((l) => {
    const e = (l.email || '').trim().toLowerCase();
    const p = phoneKey(l.phone);
    const matches = new Set();
    let sameEventDup = false;

    (emailMap.get(e) || []).forEach((other) => {
      if (other.id !== l.id) {
        matches.add(other.id);
        if (other.eventId === l.eventId) sameEventDup = true;
      }
    });
    (phoneMap.get(p) || []).forEach((other) => {
      if (other.id !== l.id) {
        matches.add(other.id);
        if (other.eventId === l.eventId) sameEventDup = true;
      }
    });

    const duplicateCount = matches.size;
    return {
      ...l,
      status: normalizeLeadStatus(l.status),
      duplicateCount,
      duplicateScope: sameEventDup ? 'same_event' : duplicateCount > 0 ? 'cross_event' : 'none',
      duplicateLeadIds: Array.from(matches),
    };
  });
}

export function listLeads(filters = {}) {
  const rawLeads = syncLeadsFromRegistrations();
  const annotated = annotateDuplicates(rawLeads);
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  let result = annotated.filter((l) => {
    if (filters.eventId && l.eventId !== filters.eventId && l.eventSlug !== filters.eventId) {
      return false;
    }
    if (filters.status && l.status !== filters.status) return false;
    if (filters.paymentStatus && l.paymentStatus !== filters.paymentStatus) return false;
    if (filters.attendanceStatus && l.attendanceStatus !== filters.attendanceStatus) return false;
    if (filters.source && (l.source || '').toLowerCase() !== String(filters.source).toLowerCase()) return false;
    if (filters.duplicatesOnly === true || filters.duplicatesOnly === 'true') {
      if (l.duplicateCount === 0) return false;
    }
    if (filters.followUpStatus) {
      const fStatus = l.followUp?.status || 'none';
      const fDate = (l.followUp?.dateISO || '').slice(0, 10);
      if (filters.followUpStatus === 'overdue') {
        if (!(fStatus === 'scheduled' && fDate && fDate < todayStr)) return false;
      } else if (filters.followUpStatus === 'due_today') {
        if (!(fStatus === 'scheduled' && fDate === todayStr)) return false;
      } else if (fStatus !== filters.followUpStatus) {
        return false;
      }
    }
    if (filters.dateFrom) {
      const fromTs = Date.parse(`${String(filters.dateFrom).slice(0, 10)}T00:00:00.000Z`);
      const regTs = Date.parse(l.registeredAt || '');
      if (!Number.isFinite(regTs) || (Number.isFinite(fromTs) && regTs < fromTs)) return false;
    }
    if (filters.dateTo) {
      const toTs = Date.parse(`${String(filters.dateTo).slice(0, 10)}T23:59:59.999Z`);
      const regTs = Date.parse(l.registeredAt || '');
      if (!Number.isFinite(regTs) || (Number.isFinite(toTs) && regTs > toTs)) return false;
    }
    if (filters.q) {
      const q = String(filters.q).trim().toLowerCase();
      const hay = `${l.fullName} ${l.email} ${l.phone} ${l.city} ${l.registrationId} ${l.eventTitle} ${l.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sort = filters.sort || 'newest';
  result.sort((a, b) => {
    if (sort === 'oldest') {
      return new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime();
    }
    if (sort === 'name_asc') {
      return (a.fullName || '').localeCompare(b.fullName || '');
    }
    if (sort === 'follow_up') {
      const da = a.followUp?.dateISO || '9999-12-31';
      const db = b.followUp?.dateISO || '9999-12-31';
      return da.localeCompare(db);
    }
    return new Date(b.registeredAt).getTime() - new Date(a.registeredAt).getTime();
  });

  return result;
}

export function getLeadById(id) {
  const leads = annotateDuplicates(syncLeadsFromRegistrations());
  return leads.find((l) => l.id === id) || null;
}

export function createManualLead(input, actor = 'admin') {
  const errors = {};
  const fullName = sanitizeText(input.fullName || '', 120);
  const email = sanitizeText(input.email || '', 160).toLowerCase();
  const phone = sanitizeText(input.phone || input.whatsapp || '', 40);
  const city = sanitizeText(input.city || '', 120);
  const ev = getEventByIdOrSlug(input.eventId || input.eventSlug || '');

  if (fullName.length < 2) errors.fullName = 'Full name is required (min 2 characters).';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Valid email is required.';
  if (phone.replace(/\D/g, '').length < 6) errors.phone = 'Valid phone number is required.';
  if (!ev) errors.eventId = 'A valid associated event is required.';

  const status = input.status || 'New Lead';
  if (!LEAD_STATUSES.includes(status)) errors.status = 'Invalid lead status.';

  const isPaidEvent = ev?.payment?.type === 'paid' || Number(ev?.price?.amount ?? 0) > 0;
  const paymentStatus = input.paymentStatus || (isPaidEvent ? 'pending' : 'free');
  if (!PAYMENT_STATUSES.includes(paymentStatus)) errors.paymentStatus = 'Invalid payment status.';

  const attendanceStatus = input.attendanceStatus || 'pending';
  if (!ATTENDANCE_STATUSES.includes(attendanceStatus)) errors.attendanceStatus = 'Invalid attendance status.';

  if (Object.keys(errors).length > 0) {
    return { ok: false, statusCode: 422, errors };
  }

  const leads = syncLeadsFromRegistrations();
  const now = new Date().toISOString();
  const lead = {
    id: `lead-${crypto.randomBytes(6).toString('hex')}`,
    registrationId: sanitizeText(input.registrationId || `REG-MANUAL-${Date.now().toString(36).toUpperCase()}`, 80),
    eventId: ev.id,
    eventSlug: ev.slug,
    eventTitle: ev.title,
    fullName,
    email,
    phone,
    countryCode: sanitizeText(input.countryCode || '+91', 15),
    city,
    status,
    paymentStatus,
    paymentAmount: Number(input.paymentAmount ?? ev.price?.amount ?? 0),
    paymentCurrency: sanitizeText(input.paymentCurrency || ev.price?.currency || 'INR', 10),
    attendanceStatus,
    source: sanitizeText(input.source || 'Manual Admin Entry', 120),
    sourcePage: sanitizeText(input.sourcePage || 'Events Admin CRM', 160),
    utm: {
      source: sanitizeText(input.utm?.source || input.utmSource || '', 100),
      medium: sanitizeText(input.utm?.medium || input.utmMedium || '', 100),
      campaign: sanitizeText(input.utm?.campaign || input.utmCampaign || '', 120),
      content: sanitizeText(input.utm?.content || '', 120),
      term: sanitizeText(input.utm?.term || '', 120),
      fbclid: '',
      gclid: '',
    },
    customFields: sanitizeCustomFields(input.customFields),
    whatsappConsent: Boolean(input.whatsappConsent ?? true),
    notes: sanitizeText(input.notes || '', 3000),
    followUp: {
      dateISO: sanitizeText(input.followUp?.dateISO || '', 40),
      status: FOLLOWUP_STATUSES.includes(input.followUp?.status) ? input.followUp.status : 'none',
      note: sanitizeText(input.followUp?.note || '', 500),
    },
    submissionCount: 1,
    activityLog: [
      {
        timestamp: now,
        actor,
        action: 'created_manual',
        note: `Manually added to ${ev.title}`,
      },
    ],
    registeredAt: input.registeredAt && !Number.isNaN(Date.parse(input.registeredAt))
      ? new Date(input.registeredAt).toISOString()
      : now,
    createdAt: now,
    updatedAt: now,
  };

  leads.push(lead);
  writeRawLeads(leads, 'manual-create');
  return { ok: true, statusCode: 201, lead };
}

export function updateLead(id, patch, actor = 'admin') {
  const leads = syncLeadsFromRegistrations();
  const idx = leads.findIndex((l) => l.id === id);
  if (idx === -1) {
    return { ok: false, statusCode: 404, errors: { _root: 'Lead not found.' } };
  }

  const cur = leads[idx];
  const errors = {};
  const next = { ...cur };

  if (patch.fullName !== undefined) {
    const fn = sanitizeText(patch.fullName, 120);
    if (fn.length < 2) errors.fullName = 'Full name must be at least 2 characters.';
    else next.fullName = fn;
  }
  if (patch.email !== undefined) {
    const em = sanitizeText(patch.email, 160).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) errors.email = 'Valid email is required.';
    else next.email = em;
  }
  if (patch.phone !== undefined) {
    const ph = sanitizeText(patch.phone, 40);
    if (ph.replace(/\D/g, '').length < 6) errors.phone = 'Valid phone number is required.';
    else next.phone = ph;
  }
  if (patch.city !== undefined) next.city = sanitizeText(patch.city, 120);
  if (patch.source !== undefined) next.source = sanitizeText(patch.source, 120);
  if (patch.notes !== undefined) next.notes = sanitizeText(patch.notes, 3000);
  if (patch.whatsappConsent !== undefined) next.whatsappConsent = Boolean(patch.whatsappConsent);

  if (patch.eventId !== undefined && patch.eventId !== cur.eventId) {
    const ev = getEventByIdOrSlug(patch.eventId);
    if (!ev) errors.eventId = 'Associated event not found.';
    else {
      next.eventId = ev.id;
      next.eventSlug = ev.slug;
      next.eventTitle = ev.title;
    }
  }

  if (patch.status !== undefined) {
    if (!LEAD_STATUSES.includes(patch.status)) errors.status = 'Invalid lead status.';
    else next.status = patch.status;
  }
  if (patch.paymentStatus !== undefined) {
    if (!PAYMENT_STATUSES.includes(patch.paymentStatus)) errors.paymentStatus = 'Invalid payment status.';
    else next.paymentStatus = patch.paymentStatus;
  }
  if (patch.paymentAmount !== undefined) {
    const amt = Number(patch.paymentAmount);
    if (Number.isNaN(amt) || amt < 0) errors.paymentAmount = 'Payment amount must be non-negative.';
    else next.paymentAmount = amt;
  }
  if (patch.attendanceStatus !== undefined) {
    if (!ATTENDANCE_STATUSES.includes(patch.attendanceStatus)) errors.attendanceStatus = 'Invalid attendance status.';
    else next.attendanceStatus = patch.attendanceStatus;
  }
  if (patch.customFields !== undefined) {
    next.customFields = sanitizeCustomFields(patch.customFields);
  }
  if (patch.followUp && typeof patch.followUp === 'object') {
    const fDate = patch.followUp.dateISO !== undefined
      ? sanitizeText(patch.followUp.dateISO, 40)
      : (cur.followUp?.dateISO || '');
    const fStatus = patch.followUp.status !== undefined
      ? patch.followUp.status
      : (cur.followUp?.status || 'none');
    if (!FOLLOWUP_STATUSES.includes(fStatus)) {
      errors.followUp = 'Invalid follow-up status.';
    } else if (fDate && Number.isNaN(Date.parse(fDate))) {
      errors.followUp = 'Follow-up date must be valid.';
    } else {
      next.followUp = {
        dateISO: fDate,
        status: fStatus,
        note: patch.followUp.note !== undefined
          ? sanitizeText(patch.followUp.note, 500)
          : (cur.followUp?.note || ''),
      };
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, statusCode: 422, errors };
  }

  const now = new Date().toISOString();
  const changes = [];
  if (next.status !== cur.status) changes.push(`status -> ${next.status}`);
  if (next.paymentStatus !== cur.paymentStatus) changes.push(`payment -> ${next.paymentStatus}`);
  if (next.attendanceStatus !== cur.attendanceStatus) changes.push(`attendance -> ${next.attendanceStatus}`);
  if (patch.appendNote) {
    const noteText = sanitizeText(patch.appendNote, 500);
    if (noteText) {
      changes.push(`note: ${noteText}`);
      next.notes = next.notes ? `${next.notes}\n[${now.slice(0, 10)}] ${noteText}` : `[${now.slice(0, 10)}] ${noteText}`;
    }
  }

  next.activityLog = [
    ...(cur.activityLog || []).slice(-29),
    {
      timestamp: now,
      actor,
      action: 'updated',
      note: changes.length ? changes.join(', ') : 'Lead details updated',
    },
  ];
  next.updatedAt = now;

  leads[idx] = next;
  writeRawLeads(leads, `update-lead-${id}`);
  return { ok: true, statusCode: 200, lead: next };
}

export function deleteLead(id) {
  const leads = syncLeadsFromRegistrations();
  const target = leads.find((l) => l.id === id);
  if (!target) return { ok: false, statusCode: 404, errors: { _root: 'Lead not found.' } };

  const remaining = leads.filter((l) => l.id !== id);
  writeRawLeads(remaining, `delete-lead-${id}`);

  if (target.registrationId) {
    const meta = readMeta();
    if (!meta.deletedRegistrationIds.includes(target.registrationId)) {
      meta.deletedRegistrationIds.push(target.registrationId);
      writeMeta(meta);
    }
  }
  return { ok: true, statusCode: 200, deletedId: id };
}

export function bulkLeadAction(payload, actor = 'admin') {
  const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : [];
  const action = String(payload.action || '');
  if (!ids.length) {
    return { ok: false, statusCode: 422, errors: { ids: 'Select at least one lead.' } };
  }

  const idSet = new Set(ids);
  let leads = syncLeadsFromRegistrations();
  const now = new Date().toISOString();
  let affected = 0;

  if (action === 'delete') {
    const meta = readMeta();
    const toDelete = leads.filter((l) => idSet.has(l.id));
    affected = toDelete.length;
    toDelete.forEach((l) => {
      if (l.registrationId && !meta.deletedRegistrationIds.includes(l.registrationId)) {
        meta.deletedRegistrationIds.push(l.registrationId);
      }
    });
    leads = leads.filter((l) => !idSet.has(l.id));
    writeRawLeads(leads, 'bulk-delete');
    writeMeta(meta);
    return { ok: true, statusCode: 200, affected };
  }

  if (action === 'status') {
    if (!LEAD_STATUSES.includes(payload.value)) {
      return { ok: false, statusCode: 422, errors: { value: 'Invalid lead status.' } };
    }
    leads = leads.map((l) => {
      if (!idSet.has(l.id)) return l;
      affected += 1;
      return {
        ...l,
        status: payload.value,
        updatedAt: now,
        activityLog: [...(l.activityLog || []).slice(-29), { timestamp: now, actor, action: 'bulk_status', note: `Status -> ${payload.value}` }],
      };
    });
  } else if (action === 'paymentStatus') {
    if (!PAYMENT_STATUSES.includes(payload.value)) {
      return { ok: false, statusCode: 422, errors: { value: 'Invalid payment status.' } };
    }
    leads = leads.map((l) => {
      if (!idSet.has(l.id)) return l;
      affected += 1;
      return {
        ...l,
        paymentStatus: payload.value,
        updatedAt: now,
        activityLog: [...(l.activityLog || []).slice(-29), { timestamp: now, actor, action: 'bulk_payment', note: `Payment -> ${payload.value}` }],
      };
    });
  } else if (action === 'attendanceStatus') {
    if (!ATTENDANCE_STATUSES.includes(payload.value)) {
      return { ok: false, statusCode: 422, errors: { value: 'Invalid attendance status.' } };
    }
    leads = leads.map((l) => {
      if (!idSet.has(l.id)) return l;
      affected += 1;
      return {
        ...l,
        attendanceStatus: payload.value,
        updatedAt: now,
        activityLog: [...(l.activityLog || []).slice(-29), { timestamp: now, actor, action: 'bulk_attendance', note: `Attendance -> ${payload.value}` }],
      };
    });
  } else {
    return { ok: false, statusCode: 422, errors: { action: 'Unsupported bulk action.' } };
  }

  writeRawLeads(leads, `bulk-${action}`);
  return { ok: true, statusCode: 200, affected };
}

function getIsoWeekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeLeadAnalytics(options = {}) {
  const eventId = options.eventId || '';
  const allEvents = getAllEvents();
  const allLeads = annotateDuplicates(syncLeadsFromRegistrations());
  const leads = eventId
    ? allLeads.filter((l) => l.eventId === eventId || l.eventSlug === eventId)
    : allLeads;

  const todayStr = new Date().toISOString().slice(0, 10);
  const byStatus = {};
  LEAD_STATUSES.forEach((s) => { byStatus[s] = 0; });

  let paidCount = 0;
  let unpaidCount = 0;
  let freeCount = 0;
  let paymentPendingCount = 0;
  let totalRevenue = 0;
  let attendedCount = 0;
  let absentCount = 0;
  let attendancePendingCount = 0;
  let convertedCount = 0;
  let duplicateLeadsCount = 0;
  let followUpsDueCount = 0;

  const sourceMap = new Map();
  const eventMap = new Map();
  const dailyMap = new Map();
  const weeklyMap = new Map();
  const monthlyMap = new Map();

  for (const ev of allEvents) {
    if (eventId && ev.id !== eventId && ev.slug !== eventId) continue;
    eventMap.set(ev.id, {
      eventId: ev.id,
      eventSlug: ev.slug,
      eventTitle: ev.title,
      eventStatus: ev.status,
      totalLeads: 0,
      paidCount: 0,
      unpaidCount: 0,
      freeCount: 0,
      attendedCount: 0,
      absentCount: 0,
      convertedCount: 0,
      conversionRate: 0,
      revenue: 0,
    });
  }

  for (const l of leads) {
    const st = normalizeLeadStatus(l.status);
    byStatus[st] += 1;
    if (st === 'Converted') convertedCount += 1;

    if (l.paymentStatus === 'paid') {
      paidCount += 1;
      totalRevenue += Number(l.paymentAmount || 0);
    } else if (l.paymentStatus === 'unpaid') {
      unpaidCount += 1;
    } else if (l.paymentStatus === 'pending') {
      paymentPendingCount += 1;
    } else {
      freeCount += 1;
    }

    if (l.attendanceStatus === 'attended') attendedCount += 1;
    else if (l.attendanceStatus === 'absent') absentCount += 1;
    else attendancePendingCount += 1;

    if (l.duplicateCount > 0) duplicateLeadsCount += 1;

    const fDate = (l.followUp?.dateISO || '').slice(0, 10);
    if (l.followUp?.status === 'scheduled' && fDate && fDate <= todayStr) {
      followUpsDueCount += 1;
    }

    const srcKey = l.source || 'Direct / Landing Page';
    sourceMap.set(srcKey, (sourceMap.get(srcKey) || 0) + 1);

    if (!eventMap.has(l.eventId)) {
      eventMap.set(l.eventId, {
        eventId: l.eventId,
        eventSlug: l.eventSlug,
        eventTitle: l.eventTitle,
        eventStatus: 'published',
        totalLeads: 0,
        paidCount: 0,
        unpaidCount: 0,
        freeCount: 0,
        attendedCount: 0,
        absentCount: 0,
        convertedCount: 0,
        conversionRate: 0,
        revenue: 0,
      });
    }
    const evRow = eventMap.get(l.eventId);
    evRow.totalLeads += 1;
    if (l.paymentStatus === 'paid') {
      evRow.paidCount += 1;
      evRow.revenue += Number(l.paymentAmount || 0);
    } else if (l.paymentStatus === 'unpaid' || l.paymentStatus === 'pending') {
      evRow.unpaidCount += 1;
    } else {
      evRow.freeCount += 1;
    }
    if (l.attendanceStatus === 'attended') evRow.attendedCount += 1;
    else if (l.attendanceStatus === 'absent') evRow.absentCount += 1;
    if (st === 'Converted') evRow.convertedCount += 1;

    const dt = new Date(l.registeredAt || l.createdAt || Date.now());
    if (!Number.isNaN(dt.getTime())) {
      const dayKey = dt.toISOString().slice(0, 10);
      const weekKey = getIsoWeekKey(dt);
      const monthKey = dt.toISOString().slice(0, 7);

      const bump = (map, key) => {
        if (!map.has(key)) map.set(key, { label: key, count: 0, converted: 0, paid: 0 });
        const entry = map.get(key);
        entry.count += 1;
        if (st === 'Converted') entry.converted += 1;
        if (l.paymentStatus === 'paid') entry.paid += 1;
      };
      bump(dailyMap, dayKey);
      bump(weeklyMap, weekKey);
      bump(monthlyMap, monthKey);
    }
  }

  const totalLeads = leads.length;
  const conversionRate = totalLeads > 0 ? Number(((convertedCount / totalLeads) * 100).toFixed(1)) : 0;

  const byEvent = Array.from(eventMap.values()).map((row) => ({
    ...row,
    conversionRate: row.totalLeads > 0 ? Number(((row.convertedCount / row.totalLeads) * 100).toFixed(1)) : 0,
  }));

  const bySource = Array.from(sourceMap.entries())
    .map(([source, count]) => ({
      source,
      count,
      percentage: totalLeads > 0 ? Number(((count / totalLeads) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const sortSeries = (map, limit) =>
    Array.from(map.values())
      .sort((a, b) => a.label.localeCompare(b.label))
      .slice(-limit);

  return {
    summary: {
      totalLeads,
      paidCount,
      unpaidCount,
      freeCount,
      paymentPendingCount,
      totalRevenue,
      attendedCount,
      absentCount,
      attendancePendingCount,
      convertedCount,
      conversionRate,
      duplicateLeadsCount,
      followUpsDueCount,
    },
    byStatus,
    bySource,
    byEvent,
    trends: {
      daily: sortSeries(dailyMap, 30),
      weekly: sortSeries(weeklyMap, 16),
      monthly: sortSeries(monthlyMap, 12),
    },
  };
}

function escapeCsvCell(val) {
  let str = String(val ?? '').replace(/\r?\n/g, ' ');
  // Guard against spreadsheet formula injection
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportLeadsToCsv(leads) {
  const headers = [
    'Lead ID',
    'Registration ID',
    'Event ID',
    'Event Title',
    'Full Name',
    'Email',
    'Phone',
    'City',
    'Status',
    'Payment Status',
    'Payment Amount',
    'Currency',
    'Attendance',
    'Source',
    'UTM Source',
    'UTM Medium',
    'UTM Campaign',
    'UTM Content',
    'UTM Term',
    'Duplicate Flag',
    'Follow-up Status',
    'Follow-up Date',
    'Follow-up Note',
    'Admin Notes',
    'Custom Fields',
    'Registered At',
  ];

  const rows = leads.map((l) => [
    l.id,
    l.registrationId,
    l.eventId,
    l.eventTitle,
    l.fullName,
    l.email,
    l.phone,
    l.city,
    l.status,
    l.paymentStatus,
    l.paymentAmount ?? 0,
    l.paymentCurrency || 'INR',
    l.attendanceStatus,
    l.source,
    l.utm?.source || '',
    l.utm?.medium || '',
    l.utm?.campaign || '',
    l.utm?.content || '',
    l.utm?.term || '',
    l.duplicateScope && l.duplicateScope !== 'none' ? `${l.duplicateScope} (${l.duplicateCount})` : 'unique',
    l.followUp?.status || 'none',
    l.followUp?.dateISO || '',
    l.followUp?.note || '',
    l.notes || '',
    l.customFields && Object.keys(l.customFields).length ? JSON.stringify(l.customFields) : '',
    l.registeredAt,
  ]);

  const csvBody = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  // Prepend UTF-8 BOM for clean Excel Unicode/Malayalam rendering
  return `\uFEFF${csvBody}`;
}
