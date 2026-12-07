/**
 * HTTP Handlers for the Downloadable Resources Portal & Admin Module
 * Reuses centralized session auth from server/events/auth.js without duplication.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getAuthenticatedAdmin } from '../events/auth.js';
import {
  getSampleResourceTemplate,
  normalizeAndValidateResource,
  sanitizeText,
} from './resourceSchema.js';
import {
  getAllResources,
  getResourceByIdOrSlug,
  createResourceRecord,
  updateResourceRecord,
  updateResourceStatusRecord,
  duplicateResourceRecord,
  deleteResourceRecord,
  saveAllResources,
  resolveStoredResourceFilePath,
  RESOURCES_BACKUP_DIR,
  RESOURCE_FILES_DIR,
  RESOURCE_IMAGE_UPLOADS_DIR,
} from './resourceStore.js';
import {
  LEAD_STATUSES,
  validateAndCaptureResourceLead,
  markResourceLeadDownloaded,
  listResourceLeads,
  getResourceLeadById,
  updateResourceLead,
  deleteResourceLead,
  exportResourceLeadsToCsv,
  computeResourceAnalytics,
  RESOURCE_LEADS_BACKUP_DIR,
  RESOURCE_LEADS_DATA_FILE,
  createResourceLeadsBackup,
} from './resourceLeadStore.js';
import { recordResourceMetric } from './resourceAnalyticsStore.js';
import {
  renderResourceLandingHtml,
  renderResourceThankYouHtml,
  syncResourcesToDisk,
} from './resourceRenderer.js';

const ROOT_DIR = process.cwd().endsWith('public_html')
  ? process.cwd()
  : path.join(process.cwd(), 'public_html');

const MAX_JSON_BODY = 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_RESOURCE_FILE_BYTES = 25 * 1024 * 1024;

const ALLOWED_IMAGE_MIMES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
};

const ALLOWED_FILE_EXTENSIONS = new Set(['.pdf', '.epub', '.zip', '.doc', '.docx', '.txt', '.mp3']);

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.zip': 'application/zip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
};

function isSameOriginRequest(req) {
  const host = (req.headers.host || '').toLowerCase();
  if (!host) return true;
  const checkHeader = req.headers.origin || req.headers.referer;
  if (!checkHeader) return true;
  try {
    return new URL(checkHeader).host.toLowerCase() === host;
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
    req.on('error', reject);
  });
}

function readRawBufferBody(req, maxBytes = MAX_RESOURCE_FILE_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function isValidImageMagic(buffer, mime) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mime === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function isValidDocumentMagic(buffer, ext) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
  if (ext === '.pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ext === '.zip' || ext === '.docx' || ext === '.epub') {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  }
  if (ext === '.doc') {
    return buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
  }
  return true; // .txt / .mp3 validated by extension & size
}

function sanitizeResourceForPublic(r) {
  return {
    id: r.id,
    slug: r.slug,
    status: r.status,
    featured: Boolean(r.featured),
    showOnListing: r.showOnListing !== false,
    title: r.title,
    shortTagline: r.shortTagline || '',
    shortDescription: r.shortDescription || '',
    category: r.category || '',
    resourceType: r.resourceType || 'eBook',
    coverImage: r.coverImage || '/assets/Logo/raagesh-ambattu.png',
    author: r.author || '',
    hasFile: Boolean(r.downloadConfig?.storedFileName),
    fileName: r.downloadConfig?.fileName || '',
    fileSizeBytes: r.downloadConfig?.fileSizeBytes || 0,
    downloadButtonText: r.downloadConfig?.downloadButtonText || 'Download Now',
    url: `/resources/${r.slug}`,
  };
}

function streamDownloadFile(req, res, resource, refId = '', isPreview = false) {
  const dl = resource.downloadConfig || {};
  const filePath = resolveStoredResourceFilePath(dl.storedFileName);
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendJson(res, 404, {
      success: false,
      error: 'The downloadable file for this resource is unavailable or missing.',
    });
    return;
  }

  const stat = fs.statSync(filePath);
  const safeDisplayName = String(dl.fileName || `${resource.slug}.pdf`).replace(/["\r\n\\/]/g, '_');
  const ext = path.extname(filePath).toLowerCase();
  const mime = dl.fileMime || MIME_BY_EXT[ext] || 'application/octet-stream';

  if (!isPreview) {
    recordResourceMetric(resource.id, 'downloads');
    if (refId) markResourceLeadDownloaded(refId, resource.id);
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', stat.size);
  res.setHeader('Content-Disposition', `attachment; filename="${safeDisplayName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendJson(res, 500, { success: false, error: 'Failed reading downloadable file.' });
    }
  });
}

function listAvailableResourceAssets() {
  const dirs = [
    { dir: path.join(ROOT_DIR, 'images', 'resources'), prefix: '/images/resources' },
    { dir: path.join(ROOT_DIR, 'assets', 'Images'), prefix: '/assets/Images' },
    { dir: path.join(ROOT_DIR, 'assets', 'programs'), prefix: '/assets/programs' },
  ];
  const results = [];
  for (const { dir, prefix } of dirs) {
    if (!fs.existsSync(dir)) continue;
    const walk = (cur, pfx) => {
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(cur, entry.name), `${pfx}/${entry.name}`);
        else if (/\.(png|jpe?g|webp)$/i.test(entry.name)) results.push(`${pfx}/${entry.name}`);
      }
    };
    walk(dir, prefix);
  }
  return results.sort();
}

export async function handlePublicResourcesRequest(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/api/resources', `http://${req.headers.host || 'localhost'}`);
  const subPath = parsedUrl.pathname.replace(/^\/api\/resources\/?/, '').replace(/\/+$/, '');

  // POST /api/resources/track-view
  if (subPath === 'track-view' && req.method === 'POST') {
    let body = {};
    try {
      body = await readJsonBody(req, 8192);
    } catch {
      sendJson(res, 400, { success: false });
      return;
    }
    const slug = sanitizeText(body.slug || body.resourceId || '', 120);
    const resRec = getResourceByIdOrSlug(slug);
    if (resRec && resRec.status === 'published') {
      recordResourceMetric(resRec.id, 'views');
    }
    sendJson(res, 200, { success: true });
    return;
  }

  // POST /api/resources/submit (Lead Capture)
  if (subPath === 'submit' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req, 65536);
    } catch {
      sendJson(res, 400, { success: false, error: 'Invalid submission payload.' });
      return;
    }

    if (body.website_url_check && String(body.website_url_check).trim() !== '') {
      sendJson(res, 400, { success: false, error: 'Invalid submission detected.' });
      return;
    }

    const resKey = sanitizeText(body.resourceId || body.resourceSlug || '', 120);
    const resource = getResourceByIdOrSlug(resKey);
    if (!resource || resource.status !== 'published') {
      sendJson(res, 404, { success: false, error: 'Requested resource is not available.' });
      return;
    }

    const result = validateAndCaptureResourceLead(resource, body);
    if (!result.ok) {
      sendJson(res, result.statusCode, {
        success: false,
        error: Object.values(result.errors)[0] || 'Please fix the highlighted fields.',
        fields: result.errors,
      });
      return;
    }

    sendJson(res, result.statusCode, {
      success: true,
      leadId: result.lead.id,
      referenceId: result.lead.referenceId,
      resourceId: resource.id,
      resourceSlug: resource.slug,
      resourceTitle: resource.title,
      thankYouUrl: `/resources/${resource.slug}/thank-you?ref=${encodeURIComponent(result.lead.referenceId)}`,
    });
    return;
  }

  // GET /api/resources/download?slug=...&ref=...
  if (subPath === 'download' && (req.method === 'GET' || req.method === 'HEAD')) {
    const slug = sanitizeText(parsedUrl.searchParams.get('slug') || '', 120);
    const refId = sanitizeText(parsedUrl.searchParams.get('ref') || '', 120);
    const resource = getResourceByIdOrSlug(slug);
    if (!resource || resource.status !== 'published') {
      sendJson(res, 404, { success: false, error: 'Resource not found or unavailable.' });
      return;
    }
    streamDownloadFile(req, res, resource, refId, false);
    return;
  }

  // GET /api/resources (listing or ?slug=...)
  if (subPath === '' && req.method === 'GET') {
    const slug = parsedUrl.searchParams.get('slug');
    const published = getAllResources().filter((r) => r.status === 'published');
    if (slug) {
      const found = published.find((r) => r.slug === slug);
      if (!found) {
        sendJson(res, 404, { success: false, error: 'Resource not found.' });
        return;
      }
      sendJson(res, 200, { success: true, resource: sanitizeResourceForPublic(found) });
      return;
    }
    sendJson(res, 200, {
      success: true,
      resources: published.filter((r) => r.showOnListing !== false).map(sanitizeResourceForPublic),
    });
    return;
  }

  sendJson(res, 404, { success: false, error: 'Unknown public resource endpoint.' });
}

export async function handleResourcesPreviewRequest(req, res, slug, isThankYou = false) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<h1>401 Unauthorized</h1><p>Please sign in at <a href="/admin">/admin</a> to preview draft resources.</p>');
    return;
  }

  const resource = getResourceByIdOrSlug(slug);
  if (!resource) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<h1>404 Resource Not Found</h1>');
    return;
  }

  const html = isThankYou
    ? renderResourceThankYouHtml(resource, { isPreview: true })
    : renderResourceLandingHtml(resource, { isPreview: true });

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.end(html);
}

export async function handleResourcesAdminRequest(req, res) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    sendJson(res, 401, { success: false, error: 'Authentication required.' });
    return;
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isSameOriginRequest(req)) {
    sendJson(res, 403, { success: false, error: 'Cross-origin mutation rejected.' });
    return;
  }

  const parsedUrl = new URL(req.url || '/api/resources-admin', `http://${req.headers.host || 'localhost'}`);
  const subPath = parsedUrl.pathname.replace(/^\/api\/resources-admin\/?/, '').replace(/\/+$/, '');

  // Sample & Cover Asset Listing
  if (subPath === 'sample-template' && req.method === 'GET') {
    sendJson(res, 200, { success: true, sample: getSampleResourceTemplate() });
    return;
  }

  if (subPath === 'assets' && req.method === 'GET') {
    sendJson(res, 200, { success: true, images: listAvailableResourceAssets() });
    return;
  }

  // Cover Image Upload (base64 JSON)
  if (subPath === 'upload-image' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req, 8 * 1024 * 1024);
    } catch (err) {
      sendJson(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
        success: false,
        error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Image payload exceeds 5 MB limit.' : 'Invalid JSON upload payload.',
      });
      return;
    }

    const dataUrl = String(body.dataUrl || '');
    const originalName = String(body.filename || 'resource-cover').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      sendJson(res, 422, { success: false, error: 'Only PNG, JPG, JPEG, and WebP images are allowed.' });
      return;
    }

    const mime = match[1].toLowerCase();
    const ext = ALLOWED_IMAGE_MIMES[mime];
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > MAX_IMAGE_BYTES || !isValidImageMagic(buffer, mime)) {
      sendJson(res, 422, { success: false, error: 'Valid image file (up to 5 MB) is required.' });
      return;
    }

    fs.mkdirSync(RESOURCE_IMAGE_UPLOADS_DIR, { recursive: true });
    const baseName = path.basename(originalName, path.extname(originalName)).replace(/[^a-z0-9-]/g, '-').slice(0, 40) || 'resource-cover';
    const finalName = `${baseName}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(RESOURCE_IMAGE_UPLOADS_DIR, finalName), buffer);

    sendJson(res, 201, {
      success: true,
      url: `/images/resources/uploads/${finalName}`,
      filename: finalName,
      bytes: buffer.length,
    });
    return;
  }

  // Downloadable Resource File Upload (Raw Binary stream or Base64 JSON, stored in protected server/data/resource_files/)
  if (subPath === 'upload-file' && req.method === 'POST') {
    const contentType = (req.headers['content-type'] || '').toLowerCase();
    let buffer;
    let rawFileName = '';
    let declaredMime = '';

    try {
      if (contentType.includes('application/json')) {
        const body = await readJsonBody(req, 35 * 1024 * 1024);
        rawFileName = String(body.filename || 'resource.pdf');
        const b64 = String(body.dataUrl || body.base64 || '');
        const match = b64.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          declaredMime = match[1].toLowerCase();
          buffer = Buffer.from(match[2], 'base64');
        } else {
          buffer = Buffer.from(b64, 'base64');
        }
      } else {
        rawFileName = decodeURIComponent(String(parsedUrl.searchParams.get('filename') || req.headers['x-file-name'] || 'resource.pdf'));
        declaredMime = String(req.headers['x-file-mime'] || contentType.split(';')[0] || '');
        buffer = await readRawBufferBody(req, MAX_RESOURCE_FILE_BYTES);
      }
    } catch (err) {
      sendJson(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, {
        success: false,
        error: err.message === 'PAYLOAD_TOO_LARGE' ? 'Uploaded file exceeds the 25 MB limit.' : 'Failed reading uploaded file.',
      });
      return;
    }

    const cleanOrig = path.basename(rawFileName).replace(/[^a-zA-Z0-9._\s()-]/g, '-').trim() || 'resource.pdf';
    const ext = path.extname(cleanOrig).toLowerCase();
    if (!ALLOWED_FILE_EXTENSIONS.has(ext)) {
      sendJson(res, 422, {
        success: false,
        error: `Unsupported file extension "${ext || '(none)'}". Allowed: PDF, EPUB, DOC, DOCX, ZIP, TXT, MP3.`,
      });
      return;
    }
    if (!buffer || buffer.length === 0 || buffer.length > MAX_RESOURCE_FILE_BYTES) {
      sendJson(res, 422, { success: false, error: 'File size must be between 1 byte and 25 MB.' });
      return;
    }
    if (!isValidDocumentMagic(buffer, ext)) {
      sendJson(res, 422, { success: false, error: `Uploaded file signature does not match ${ext.toUpperCase()} format.` });
      return;
    }

    fs.mkdirSync(RESOURCE_FILES_DIR, { recursive: true, mode: 0o700 });
    const base = path.basename(cleanOrig, ext).toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 48) || 'resource';
    const storedFileName = `${base}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(RESOURCE_FILES_DIR, storedFileName), buffer, { mode: 0o600 });

    sendJson(res, 201, {
      success: true,
      storedFileName,
      fileName: cleanOrig,
      fileMime: MIME_BY_EXT[ext] || declaredMime || 'application/octet-stream',
      fileSizeBytes: buffer.length,
    });
    return;
  }

  // Resource Analytics
  if (subPath === 'analytics' && req.method === 'GET') {
    sendJson(res, 200, {
      success: true,
      statuses: LEAD_STATUSES,
      ...computeResourceAnalytics(),
    });
    return;
  }

  // Resource Backups & Recovery
  if (subPath === 'backups' && req.method === 'GET') {
    const listDir = (dir) => {
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .reverse()
        .slice(0, 20)
        .map((f) => {
          const st = fs.statSync(path.join(dir, f));
          return { filename: f, bytes: st.size, modifiedAt: st.mtime.toISOString() };
        });
    };
    sendJson(res, 200, {
      success: true,
      resourcesBackups: listDir(RESOURCES_BACKUP_DIR),
      resourceLeadsBackups: listDir(RESOURCE_LEADS_BACKUP_DIR),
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
    if (!['resources', 'resource_leads'].includes(kind) || !/^[a-zA-Z0-9._-]+\.json$/.test(filename)) {
      sendJson(res, 422, { success: false, error: 'Valid backup kind and filename required.' });
      return;
    }
    const baseDir = kind === 'resources' ? RESOURCES_BACKUP_DIR : RESOURCE_LEADS_BACKUP_DIR;
    const srcPath = path.resolve(baseDir, filename);
    if (!srcPath.startsWith(baseDir + path.sep) || !fs.existsSync(srcPath)) {
      sendJson(res, 404, { success: false, error: 'Backup file not found.' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
      if (!Array.isArray(parsed)) throw new Error('Must be array');
    } catch {
      sendJson(res, 422, { success: false, error: 'Backup file is not valid JSON.' });
      return;
    }
    if (kind === 'resources') {
      saveAllResources(parsed, `restore-${filename}`);
      syncResourcesToDisk(parsed);
    } else {
      createResourceLeadsBackup(`pre-restore-${filename}`);
      fs.writeFileSync(RESOURCE_LEADS_DATA_FILE, JSON.stringify(parsed, null, 2), { mode: 0o600 });
    }
    sendJson(res, 200, { success: true, kind, filename, count: parsed.length });
    return;
  }

  // Resource Leads Export CSV
  if (subPath === 'leads/export' && req.method === 'GET') {
    const params = parsedUrl.searchParams;
    let leads = listResourceLeads({
      resourceId: params.get('resourceId') || '',
      status: params.get('status') || '',
      dateFrom: params.get('dateFrom') || '',
      dateTo: params.get('dateTo') || '',
      q: params.get('q') || '',
      sort: params.get('sort') || 'newest',
    });
    const idsParam = params.get('ids');
    if (idsParam) {
      const idSet = new Set(idsParam.split(',').map((s) => s.trim()).filter(Boolean));
      leads = leads.filter((l) => idSet.has(l.id));
    }
    const csv = exportResourceLeadsToCsv(leads);
    const stamp = new Date().toISOString().slice(0, 10);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="resource-leads-${stamp}.csv"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.end(csv);
    return;
  }

  // Resource Leads Collection
  if (subPath === 'leads' && req.method === 'GET') {
    const params = parsedUrl.searchParams;
    const leads = listResourceLeads({
      resourceId: params.get('resourceId') || '',
      status: params.get('status') || '',
      dateFrom: params.get('dateFrom') || '',
      dateTo: params.get('dateTo') || '',
      q: params.get('q') || '',
      sort: params.get('sort') || 'newest',
    });
    sendJson(res, 200, { success: true, leads, statuses: LEAD_STATUSES });
    return;
  }

  // Resource Lead Item
  const leadMatch = subPath.match(/^leads\/([^/]+)$/);
  if (leadMatch) {
    const id = decodeURIComponent(leadMatch[1]);
    if (req.method === 'GET') {
      const lead = getResourceLeadById(id);
      if (!lead) {
        sendJson(res, 404, { success: false, error: 'Resource lead not found.' });
        return;
      }
      sendJson(res, 200, { success: true, lead });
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
      const result = updateResourceLead(id, body);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Validation failed.',
          errors: result.errors,
        });
        return;
      }
      sendJson(res, 200, { success: true, lead: result.lead });
      return;
    }
    if (req.method === 'DELETE') {
      const result = deleteResourceLead(id);
      if (!result.ok) {
        sendJson(res, result.statusCode, { success: false, error: 'Resource lead not found.' });
        return;
      }
      sendJson(res, 200, { success: true, deletedId: result.deletedId });
      return;
    }
  }

  // Resources Collection: GET / POST /resources
  if (subPath === '' || subPath === 'resources') {
    if (req.method === 'GET') {
      const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
      const st = (parsedUrl.searchParams.get('status') || '').trim().toLowerCase();
      const ty = (parsedUrl.searchParams.get('type') || '').trim().toLowerCase();
      const analytics = computeResourceAnalytics();
      const statsMap = new Map(analytics.byResource.map((row) => [row.resourceId, row]));

      let list = getAllResources().map((r) => {
        const s = statsMap.get(r.id) || { totalLeads: 0, views: 0, downloads: 0, conversionRate: 0 };
        return {
          ...r,
          leadCount: s.totalLeads,
          viewCount: s.views,
          downloadCount: s.downloads,
          conversionRate: s.conversionRate,
        };
      });

      if (st && ['draft', 'published', 'unpublished'].includes(st)) {
        list = list.filter((r) => String(r.status || 'draft').trim().toLowerCase() === st);
      }
      if (ty) {
        list = list.filter((r) => (r.resourceType || '').toLowerCase() === ty);
      }
      if (q) {
        list = list.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            r.slug.toLowerCase().includes(q) ||
            (r.category || '').toLowerCase().includes(q) ||
            (r.resourceType || '').toLowerCase().includes(q)
        );
      }
      sendJson(res, 200, { success: true, resources: list });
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
      const result = createResourceRecord(body);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Validation failed.',
          errors: result.errors,
        });
        return;
      }
      syncResourcesToDisk(getAllResources());
      sendJson(res, 201, { success: true, resource: result.resource });
      return;
    }
  }

  // Validate without saving
  if (subPath === 'validate' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { success: false, error: 'Invalid JSON syntax.' });
      return;
    }
    const validation = normalizeAndValidateResource(body.resource || body, getAllResources(), body.editingId || null);
    sendJson(res, validation.valid ? 200 : 422, {
      success: validation.valid,
      valid: validation.valid,
      errors: validation.errors,
      normalized: validation.resource,
    });
    return;
  }

  // Item Routes: /resources/<idOrSlug>[/action]
  const itemMatch = subPath.match(/^resources\/([^/]+)(?:\/([^/]+))?$/);
  if (itemMatch) {
    const idOrSlug = decodeURIComponent(itemMatch[1]);
    const action = itemMatch[2] || '';

    if (!action && req.method === 'GET') {
      const resource = getResourceByIdOrSlug(idOrSlug);
      if (!resource) {
        sendJson(res, 404, { success: false, error: 'Resource not found.' });
        return;
      }
      sendJson(res, 200, { success: true, resource });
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
      const result = updateResourceRecord(idOrSlug, body);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Validation failed.',
          errors: result.errors,
        });
        return;
      }
      syncResourcesToDisk(getAllResources(), { previousSlug: result.previousSlug });
      sendJson(res, 200, { success: true, resource: result.resource });
      return;
    }

    if (!action && req.method === 'DELETE') {
      const result = deleteResourceRecord(idOrSlug);
      if (!result.ok) {
        sendJson(res, result.statusCode, { success: false, error: 'Resource not found.' });
        return;
      }
      syncResourcesToDisk(getAllResources(), { deletedSlug: result.deleted.slug });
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
      const result = updateResourceStatusRecord(idOrSlug, body.status);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Status update failed.',
          errors: result.errors,
        });
        return;
      }
      syncResourcesToDisk(getAllResources());
      sendJson(res, 200, { success: true, resource: result.resource });
      return;
    }

    if (action === 'duplicate' && req.method === 'POST') {
      const result = duplicateResourceRecord(idOrSlug);
      if (!result.ok) {
        sendJson(res, result.statusCode, { success: false, error: 'Source resource not found.' });
        return;
      }
      syncResourcesToDisk(getAllResources());
      sendJson(res, 201, { success: true, resource: result.resource });
      return;
    }

    if (action === 'download' && (req.method === 'GET' || req.method === 'HEAD')) {
      const resource = getResourceByIdOrSlug(idOrSlug);
      if (!resource) {
        sendJson(res, 404, { success: false, error: 'Resource not found.' });
        return;
      }
      streamDownloadFile(req, res, resource, '', true);
      return;
    }
  }

  sendJson(res, 404, { success: false, error: 'Unknown Resources Admin endpoint.' });
}
