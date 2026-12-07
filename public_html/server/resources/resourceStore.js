/**
 * Persistent JSON Store & Backup Manager for Downloadable Resources
 * Stored separately in server/data/resources.json and server/data/backups/resources/
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ALLOWED_RESOURCE_STATUSES,
  normalizeAndValidateResource,
  slugify,
} from './resourceSchema.js';

const ROOT_DIR = process.cwd().endsWith('public_html')
  ? process.cwd()
  : path.join(process.cwd(), 'public_html');

export const RESOURCES_DATA_FILE = path.join(ROOT_DIR, 'server', 'data', 'resources.json');
export const RESOURCES_BACKUP_DIR = path.join(ROOT_DIR, 'server', 'data', 'backups', 'resources');
export const RESOURCE_FILES_DIR = path.join(ROOT_DIR, 'server', 'data', 'resource_files');
export const RESOURCE_IMAGE_UPLOADS_DIR = path.join(ROOT_DIR, 'images', 'resources', 'uploads');

function ensureResourcesStorage() {
  const dir = path.dirname(RESOURCES_DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(RESOURCES_BACKUP_DIR)) fs.mkdirSync(RESOURCES_BACKUP_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(RESOURCE_FILES_DIR)) fs.mkdirSync(RESOURCE_FILES_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(RESOURCE_IMAGE_UPLOADS_DIR)) fs.mkdirSync(RESOURCE_IMAGE_UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(RESOURCES_DATA_FILE)) {
    fs.writeFileSync(RESOURCES_DATA_FILE, JSON.stringify([], null, 2), { mode: 0o600 });
  }
}

export function createResourcesBackup(reason = 'update') {
  try {
    ensureResourcesStorage();
    if (!fs.existsSync(RESOURCES_DATA_FILE)) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeReason = String(reason).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const backupFile = path.join(RESOURCES_BACKUP_DIR, `resources-${stamp}-${safeReason}.json`);
    fs.copyFileSync(RESOURCES_DATA_FILE, backupFile);

    const files = fs
      .readdirSync(RESOURCES_BACKUP_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();
    while (files.length > 30) {
      const oldest = files.shift();
      if (oldest) fs.unlinkSync(path.join(RESOURCES_BACKUP_DIR, oldest));
    }
    return backupFile;
  } catch (err) {
    console.warn('[Resources Backup] Failed to write backup:', err.message);
    return null;
  }
}

export function getAllResources() {
  ensureResourcesStorage();
  try {
    const raw = fs.readFileSync(RESOURCES_DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('[Resources Store] Failed reading resources.json:', err.message);
    return [];
  }
}

export function saveAllResources(resources, reason = 'save') {
  ensureResourcesStorage();
  createResourcesBackup(reason);
  const tmpFile = `${RESOURCES_DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(resources, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, RESOURCES_DATA_FILE);
}

export function getResourceByIdOrSlug(idOrSlug) {
  if (!idOrSlug) return null;
  const target = String(idOrSlug).trim().toLowerCase();
  const list = getAllResources();
  return list.find((r) => r.id.toLowerCase() === target || r.slug.toLowerCase() === target) || null;
}

export function resolveStoredResourceFilePath(storedFileName) {
  if (!storedFileName || typeof storedFileName !== 'string') return null;
  const baseName = path.basename(storedFileName.trim());
  if (!baseName || baseName.includes('..') || !/^[a-zA-Z0-9._-]+$/.test(baseName)) {
    return null;
  }
  const resolved = path.resolve(RESOURCE_FILES_DIR, baseName);
  if (!resolved.startsWith(RESOURCE_FILES_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function generateUniqueResourceId(slug) {
  const short = slug.replace(/[^a-z0-9]/g, '').slice(0, 12) || 'resource';
  const rand = crypto.randomBytes(3).toString('hex');
  return `res-${short}-${rand}`;
}

export function createResourceRecord(rawInput) {
  const existing = getAllResources();
  const validation = normalizeAndValidateResource(rawInput, existing, null);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: validation.errors.slug && validation.errors.slug.includes('Duplicate') ? 409 : 422,
      errors: validation.errors,
    };
  }

  const now = new Date().toISOString();
  const resource = {
    ...validation.resource,
    id: validation.resource.id || generateUniqueResourceId(validation.resource.slug),
    createdAt: now,
    updatedAt: now,
  };

  const nextList = existing.map((r) => (resource.featured ? { ...r, featured: false } : r));
  nextList.push(resource);
  saveAllResources(nextList, `create-${resource.slug}`);
  return { ok: true, statusCode: 201, resource };
}

export function updateResourceRecord(idOrSlug, rawInput) {
  const existing = getAllResources();
  const idx = existing.findIndex((r) => r.id === idOrSlug || r.slug === idOrSlug);
  if (idx === -1) {
    return { ok: false, statusCode: 404, errors: { _root: 'Resource not found.' } };
  }

  const current = existing[idx];
  const mergedInput = {
    ...current,
    ...rawInput,
    id: current.id,
    landingContent: {
      ...(current.landingContent || {}),
      ...(rawInput.landingContent || {}),
    },
    downloadConfig: {
      ...(current.downloadConfig || {}),
      ...(rawInput.downloadConfig || {}),
    },
    leadForm: {
      ...(current.leadForm || {}),
      ...(rawInput.leadForm || {}),
      fields: {
        ...((current.leadForm && current.leadForm.fields) || {}),
        ...((rawInput.leadForm && rawInput.leadForm.fields) || {}),
      },
    },
    seo: {
      ...(current.seo || {}),
      ...(rawInput.seo || {}),
    },
  };

  const validation = normalizeAndValidateResource(mergedInput, existing, current.id);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: validation.errors.slug && validation.errors.slug.includes('Duplicate') ? 409 : 422,
      errors: validation.errors,
    };
  }

  const updated = {
    ...validation.resource,
    id: current.id,
    createdAt: current.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  let nextList = existing.map((r, i) => (i === idx ? updated : r));
  if (updated.featured) {
    nextList = nextList.map((r) => (r.id === updated.id ? r : { ...r, featured: false }));
  }

  saveAllResources(nextList, `update-${updated.slug}`);
  return { ok: true, statusCode: 200, resource: updated, previousSlug: current.slug };
}

export function updateResourceStatusRecord(idOrSlug, newStatus) {
  const st = String(newStatus || '').trim().toLowerCase();
  if (!ALLOWED_RESOURCE_STATUSES.has(st)) {
    return { ok: false, statusCode: 422, errors: { status: 'Invalid status. Must be draft, published, or unpublished.' } };
  }
  const existing = getAllResources();
  const idx = existing.findIndex((r) => r.id === idOrSlug || r.slug === idOrSlug);
  if (idx === -1) {
    return { ok: false, statusCode: 404, errors: { _root: 'Resource not found.' } };
  }

  const current = existing[idx];
  if (st === 'published' && !current.downloadConfig?.storedFileName) {
    return {
      ok: false,
      statusCode: 422,
      errors: { downloadFile: 'Upload a downloadable file (e.g., PDF or eBook) before publishing this resource.' },
    };
  }

  const updated = {
    ...current,
    status: st,
    updatedAt: new Date().toISOString(),
  };
  existing[idx] = updated;
  saveAllResources(existing, `status-${updated.slug}-${st}`);
  return { ok: true, statusCode: 200, resource: updated };
}

export function duplicateResourceRecord(idOrSlug) {
  const existing = getAllResources();
  const source = existing.find((r) => r.id === idOrSlug || r.slug === idOrSlug);
  if (!source) {
    return { ok: false, statusCode: 404, errors: { _root: 'Source resource not found.' } };
  }

  const baseSlug = slugify(`${source.slug}-copy`) || 'resource-copy';
  let candidateSlug = baseSlug;
  let counter = 2;
  while (existing.some((r) => r.slug.toLowerCase() === candidateSlug.toLowerCase())) {
    candidateSlug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const now = new Date().toISOString();
  const cloned = {
    ...JSON.parse(JSON.stringify(source)),
    id: generateUniqueResourceId(candidateSlug),
    slug: candidateSlug,
    title: `${source.title} (Copy)`,
    status: 'draft',
    featured: false,
    createdAt: now,
    updatedAt: now,
  };

  existing.push(cloned);
  saveAllResources(existing, `duplicate-${cloned.slug}`);
  return { ok: true, statusCode: 201, resource: cloned };
}

export function deleteResourceRecord(idOrSlug) {
  const existing = getAllResources();
  const target = existing.find((r) => r.id === idOrSlug || r.slug === idOrSlug);
  if (!target) {
    return { ok: false, statusCode: 404, errors: { _root: 'Resource not found.' } };
  }
  const filtered = existing.filter((r) => r.id !== target.id);
  saveAllResources(filtered, `delete-${target.slug}`);

  // Remove associated file only if no remaining resource references the same storedFileName
  const stored = target.downloadConfig?.storedFileName;
  if (stored && !filtered.some((r) => r.downloadConfig?.storedFileName === stored)) {
    const filePath = resolveStoredResourceFilePath(stored);
    if (filePath && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {}
    }
  }

  return { ok: true, statusCode: 200, deleted: target };
}
