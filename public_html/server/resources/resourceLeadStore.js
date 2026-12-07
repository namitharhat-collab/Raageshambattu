/**
 * Persistent Resource Lead CRM Store & Analytics Engine
 * Stored separately from Event leads in server/data/resource_leads.json
 * Backups stored in server/data/backups/resource_leads/
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sanitizeText } from './resourceSchema.js';
import { LEAD_STATUSES, normalizeLeadStatus } from '../events/leadStore.js';
import { getAllResources, getResourceByIdOrSlug } from './resourceStore.js';
import { readResourceAnalytics, recordResourceMetric } from './resourceAnalyticsStore.js';

const ROOT_DIR = process.cwd().endsWith('public_html')
  ? process.cwd()
  : path.join(process.cwd(), 'public_html');

export const RESOURCE_LEADS_DATA_FILE = path.join(ROOT_DIR, 'server', 'data', 'resource_leads.json');
export const RESOURCE_LEADS_BACKUP_DIR = path.join(ROOT_DIR, 'server', 'data', 'backups', 'resource_leads');

export { LEAD_STATUSES, normalizeLeadStatus };

function ensureLeadStorage() {
  const dir = path.dirname(RESOURCE_LEADS_DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(RESOURCE_LEADS_BACKUP_DIR)) fs.mkdirSync(RESOURCE_LEADS_BACKUP_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(RESOURCE_LEADS_DATA_FILE)) {
    fs.writeFileSync(RESOURCE_LEADS_DATA_FILE, JSON.stringify([], null, 2), { mode: 0o600 });
  }
}

export function createResourceLeadsBackup(reason = 'update') {
  try {
    ensureLeadStorage();
    if (!fs.existsSync(RESOURCE_LEADS_DATA_FILE)) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeReason = String(reason).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const backupFile = path.join(RESOURCE_LEADS_BACKUP_DIR, `resource-leads-${stamp}-${safeReason}.json`);
    fs.copyFileSync(RESOURCE_LEADS_DATA_FILE, backupFile);
    const files = fs
      .readdirSync(RESOURCE_LEADS_BACKUP_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();
    while (files.length > 30) {
      const oldest = files.shift();
      if (oldest) fs.unlinkSync(path.join(RESOURCE_LEADS_BACKUP_DIR, oldest));
    }
    return backupFile;
  } catch (err) {
    console.warn('[Resource Leads Backup] Failed:', err.message);
    return null;
  }
}

export function readRawResourceLeads() {
  ensureLeadStorage();
  try {
    const parsed = JSON.parse(fs.readFileSync(RESOURCE_LEADS_DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeRawResourceLeads(leads, reason = 'save') {
  ensureLeadStorage();
  createResourceLeadsBackup(reason);
  const tmpFile = `${RESOURCE_LEADS_DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(leads, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, RESOURCE_LEADS_DATA_FILE);
}

function sanitizeCustomFields(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  Object.entries(raw).slice(0, 20).forEach(([k, v]) => {
    const key = sanitizeText(k, 80);
    if (!key) return;
    out[key] = sanitizeText(v, 500);
  });
  return out;
}

export function normalizePhone(rawPhone, rawCountryCode = '+91') {
  const cleanCountry = String(rawCountryCode || '+91').startsWith('+')
    ? String(rawCountryCode || '+91').trim()
    : `+${String(rawCountryCode || '91').replace(/[^\d]/g, '')}`;
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (!digits) return { isValid: false, normalized: '' };
  if (digits.length < 6 || digits.length > 15) return { isValid: false, normalized: '' };
  if (String(rawPhone || '').trim().startsWith('+')) {
    return { isValid: digits.length >= 7 && digits.length <= 15, normalized: `+${digits}` };
  }
  return { isValid: true, normalized: `${cleanCountry}${digits}` };
}

export function validateAndCaptureResourceLead(resource, payload) {
  const errors = {};
  const fieldsCfg = resource.leadForm?.fields || {};

  const fullName = sanitizeText(payload.fullName || payload.name || '', 120);
  const email = sanitizeText(payload.email || '', 160).toLowerCase();
  const countryCode = sanitizeText(payload.countryCode || '+91', 15) || '+91';
  const rawWhatsapp = sanitizeText(payload.whatsapp || payload.phone || '', 40);
  const location = sanitizeText(payload.location || payload.city || '', 120);

  const nameReq = fieldsCfg.name?.required !== false;
  const emailReq = fieldsCfg.email?.required !== false;
  const waEnabled = fieldsCfg.whatsapp?.enabled !== false;
  const waReq = waEnabled && fieldsCfg.whatsapp?.required !== false;
  const locEnabled = fieldsCfg.location?.enabled !== false;
  const locReq = locEnabled && Boolean(fieldsCfg.location?.required);

  if (nameReq && fullName.length < 2) {
    errors.fullName = `Please enter your ${fieldsCfg.name?.label || 'Full Name'} (minimum 2 characters).`;
  }
  if ((emailReq || email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = `Please enter a valid ${fieldsCfg.email?.label || 'Email Address'}.`;
  }

  let normalizedWhatsapp = '';
  if (waEnabled) {
    const phCheck = normalizePhone(rawWhatsapp, countryCode);
    if (waReq && !phCheck.isValid) {
      errors.whatsapp = `Please enter a valid ${fieldsCfg.whatsapp?.label || 'WhatsApp Number'} (6–15 digits).`;
    } else if (rawWhatsapp && !phCheck.isValid) {
      errors.whatsapp = `Please enter a valid ${fieldsCfg.whatsapp?.label || 'WhatsApp Number'}.`;
    } else if (phCheck.isValid) {
      normalizedWhatsapp = phCheck.normalized;
    }
  }

  if (locReq && location.length < 2) {
    errors.location = `Please enter your ${fieldsCfg.location?.label || 'Location'}.`;
  }

  const rawCustom = sanitizeCustomFields(payload.customFields);
  for (const cf of resource.leadForm?.customFields || []) {
    const val = rawCustom[cf.name] || '';
    if (cf.required && !val) {
      errors[`cf_${cf.name}`] = `${cf.label} is required.`;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, statusCode: 422, errors };
  }

  const leads = readRawResourceLeads();
  const now = new Date().toISOString();

  // Deduplicate rapid accidental double-submissions (within 20 seconds for same email & resourceId)
  const recentDupIdx = leads.findIndex(
    (l) =>
      l.resourceId === resource.id &&
      l.email === email &&
      Math.abs(Date.now() - Date.parse(l.submittedAt || 0)) < 20000
  );

  if (recentDupIdx !== -1) {
    const existing = leads[recentDupIdx];
    existing.fullName = fullName || existing.fullName;
    existing.whatsapp = normalizedWhatsapp || existing.whatsapp;
    existing.location = location || existing.location;
    existing.customFields = { ...(existing.customFields || {}), ...rawCustom };
    existing.updatedAt = now;
    writeRawResourceLeads(leads, `dedupe-${resource.slug}`);
    return { ok: true, statusCode: 200, lead: existing, deduplicated: true };
  }

  const utm = {
    source: sanitizeText(payload.utm_source || payload.utmSource || '', 100),
    medium: sanitizeText(payload.utm_medium || payload.utmMedium || '', 100),
    campaign: sanitizeText(payload.utm_campaign || payload.utmCampaign || '', 120),
    content: sanitizeText(payload.utm_content || payload.utmContent || '', 120),
    term: sanitizeText(payload.utm_term || payload.utmTerm || '', 120),
  };

  const lead = {
    id: `rlead-${crypto.randomBytes(6).toString('hex')}`,
    leadType: 'resource',
    referenceId: `RES-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    resourceId: resource.id,
    resourceSlug: resource.slug,
    resourceTitle: resource.title,
    resourceType: resource.resourceType || 'eBook',
    resourceCategory: resource.category || '',
    fullName,
    email,
    whatsapp: normalizedWhatsapp || rawWhatsapp,
    countryCode,
    location,
    customFields: rawCustom,
    status: 'New Lead',
    source: utm.source || sanitizeText(payload.source || '', 100) || 'Resource Landing Page',
    sourcePage: sanitizeText(payload.sourcePage || `/resources/${resource.slug}`, 160),
    utm,
    notes: '',
    downloadedCount: 0,
    lastDownloadedAt: '',
    submittedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  leads.push(lead);
  writeRawResourceLeads(leads, `capture-${resource.slug}`);
  recordResourceMetric(resource.id, 'submissions');

  return { ok: true, statusCode: 201, lead, deduplicated: false };
}

export function markResourceLeadDownloaded(refOrLeadId, resourceId) {
  if (!refOrLeadId) return;
  try {
    const leads = readRawResourceLeads();
    const target = String(refOrLeadId).trim();
    const idx = leads.findIndex(
      (l) =>
        (l.id === target || l.referenceId === target) &&
        (!resourceId || l.resourceId === resourceId)
    );
    if (idx !== -1) {
      const now = new Date().toISOString();
      leads[idx].downloadedCount = Number(leads[idx].downloadedCount || 0) + 1;
      leads[idx].lastDownloadedAt = now;
      leads[idx].updatedAt = now;
      writeRawResourceLeads(leads, 'download-hit');
    }
  } catch (err) {
    console.warn('[Resource Leads] Failed marking download:', err.message);
  }
}

export function listResourceLeads(filters = {}) {
  const leads = readRawResourceLeads().map((l) => ({
    ...l,
    leadType: 'resource',
    status: normalizeLeadStatus(l.status),
  }));

  let filtered = leads.filter((l) => {
    if (filters.resourceId && l.resourceId !== filters.resourceId && l.resourceSlug !== filters.resourceId) {
      return false;
    }
    if (filters.status && l.status !== filters.status) return false;
    if (filters.dateFrom) {
      const fromTs = Date.parse(`${String(filters.dateFrom).slice(0, 10)}T00:00:00.000Z`);
      const subTs = Date.parse(l.submittedAt || l.createdAt || '');
      if (!Number.isFinite(subTs) || (Number.isFinite(fromTs) && subTs < fromTs)) return false;
    }
    if (filters.dateTo) {
      const toTs = Date.parse(`${String(filters.dateTo).slice(0, 10)}T23:59:59.999Z`);
      const subTs = Date.parse(l.submittedAt || l.createdAt || '');
      if (!Number.isFinite(subTs) || (Number.isFinite(toTs) && subTs > toTs)) return false;
    }
    if (filters.q) {
      const q = String(filters.q).trim().toLowerCase();
      const hay = `${l.fullName} ${l.email} ${l.whatsapp} ${l.location} ${l.resourceTitle} ${l.referenceId} ${l.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sort = filters.sort || 'newest';
  filtered.sort((a, b) => {
    if (sort === 'oldest') {
      return new Date(a.submittedAt || a.createdAt).getTime() - new Date(b.submittedAt || b.createdAt).getTime();
    }
    if (sort === 'name_asc') {
      return (a.fullName || '').localeCompare(b.fullName || '');
    }
    return new Date(b.submittedAt || b.createdAt).getTime() - new Date(a.submittedAt || a.createdAt).getTime();
  });

  return filtered;
}

export function getResourceLeadById(id) {
  const leads = readRawResourceLeads();
  const found = leads.find((l) => l.id === id);
  return found ? { ...found, leadType: 'resource', status: normalizeLeadStatus(found.status) } : null;
}

export function updateResourceLead(id, patch) {
  const leads = readRawResourceLeads();
  const idx = leads.findIndex((l) => l.id === id);
  if (idx === -1) {
    return { ok: false, statusCode: 404, errors: { _root: 'Resource lead not found.' } };
  }
  const cur = leads[idx];
  const next = { ...cur };
  const errors = {};

  if (patch.status !== undefined) {
    if (!LEAD_STATUSES.includes(patch.status)) errors.status = 'Invalid lead status.';
    else next.status = patch.status;
  }
  if (patch.notes !== undefined) {
    next.notes = sanitizeText(patch.notes, 3000);
  }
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
  if (patch.whatsapp !== undefined) {
    next.whatsapp = sanitizeText(patch.whatsapp, 40);
  }
  if (patch.location !== undefined) {
    next.location = sanitizeText(patch.location, 120);
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, statusCode: 422, errors };
  }

  next.updatedAt = new Date().toISOString();
  leads[idx] = next;
  writeRawResourceLeads(leads, 'update-lead');
  return { ok: true, statusCode: 200, lead: next };
}

export function deleteResourceLead(id) {
  const leads = readRawResourceLeads();
  const exists = leads.some((l) => l.id === id);
  if (!exists) {
    return { ok: false, statusCode: 404, errors: { _root: 'Resource lead not found.' } };
  }
  const filtered = leads.filter((l) => l.id !== id);
  writeRawResourceLeads(filtered, 'delete-lead');
  return { ok: true, statusCode: 200, deletedId: id };
}

function escapeCsvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportResourceLeadsToCsv(leads) {
  const headers = [
    'Reference ID',
    'Lead Type',
    'Lead Name',
    'Email',
    'WhatsApp Number',
    'Location',
    'Resource Name',
    'Resource Type',
    'Status',
    'Downloads',
    'Source / UTM',
    'Submission Date (IST)',
    'Submission Time (IST)',
    'Notes',
  ];

  const rows = leads.map((l) => {
    const dt = new Date(l.submittedAt || l.createdAt || Date.now());
    const dateIst = dt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
    const timeIst = dt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true });
    return [
      l.referenceId || l.id,
      'Resource Lead',
      l.fullName,
      l.email,
      l.whatsapp,
      l.location || '',
      l.resourceTitle,
      l.resourceType || '',
      l.status || 'New Lead',
      l.downloadedCount ?? 0,
      l.utm?.source || l.source || 'Resource Landing Page',
      dateIst,
      timeIst,
      l.notes || '',
    ].map(escapeCsvCell).join(',');
  });

  // Prefix UTF-8 BOM so Microsoft Excel renders Malayalam and Unicode characters properly
  return `\uFEFF${headers.map(escapeCsvCell).join(',')}\n${rows.join('\n')}\n`;
}

export function computeResourceAnalytics() {
  const resources = getAllResources();
  const leads = listResourceLeads({});
  const metrics = readResourceAnalytics();

  const totalResources = resources.length;
  const publishedResources = resources.filter((r) => r.status === 'published').length;
  const draftResources = resources.filter((r) => r.status === 'draft').length;
  const unpublishedResources = resources.filter((r) => r.status === 'unpublished').length;

  const statusBreakdown = {};
  for (const st of LEAD_STATUSES) statusBreakdown[st] = 0;
  for (const l of leads) {
    const st = normalizeLeadStatus(l.status);
    statusBreakdown[st] = (statusBreakdown[st] || 0) + 1;
  }

  let totalViews = 0;
  let totalDownloads = 0;
  const leadsCountMap = new Map();

  for (const l of leads) {
    leadsCountMap.set(l.resourceId, (leadsCountMap.get(l.resourceId) || 0) + 1);
  }

  const byResource = resources.map((r) => {
    const m = metrics.byResource[r.id] || { views: 0, submissions: 0, downloads: 0 };
    const totalResLeads = leadsCountMap.get(r.id) || 0;
    const views = Number(m.views || 0);
    const submissions = Math.max(Number(m.submissions || 0), totalResLeads);
    const downloads = Number(m.downloads || 0);
    totalViews += views;
    totalDownloads += downloads;
    const conversionRate = views > 0 ? Number(((submissions / views) * 100).toFixed(1)) : 0;
    return {
      resourceId: r.id,
      resourceSlug: r.slug,
      resourceTitle: r.title,
      resourceType: r.resourceType || 'eBook',
      category: r.category || '',
      status: r.status,
      totalLeads: totalResLeads,
      views,
      submissions,
      downloads,
      conversionRate,
    };
  });

  // Account for any orphan leads or views if a resource was deleted later
  const totalSubmissions = leads.length;
  const overallConversionRate = totalViews > 0
    ? Number(((totalSubmissions / totalViews) * 100).toFixed(1))
    : 0;

  return {
    totalResources,
    publishedResources,
    draftResources,
    unpublishedResources,
    totalLeads: leads.length,
    totalViews,
    totalSubmissions,
    totalDownloads,
    overallConversionRate,
    statusBreakdown,
    byResource,
    daily: metrics.daily,
  };
}
