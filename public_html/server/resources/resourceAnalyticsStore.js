/**
 * Reliable Server-Side Analytics Store for Public Resource Portal
 * Records actual page views, form submissions, and file downloads per resource and date.
 * Persistent storage: server/data/resource_views.json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd().endsWith('public_html')
  ? process.cwd()
  : path.join(process.cwd(), 'public_html');

export const RESOURCE_ANALYTICS_FILE = path.join(ROOT_DIR, 'server', 'data', 'resource_views.json');

function ensureAnalyticsFile() {
  const dir = path.dirname(RESOURCE_ANALYTICS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(RESOURCE_ANALYTICS_FILE)) {
    fs.writeFileSync(
      RESOURCE_ANALYTICS_FILE,
      JSON.stringify({ byResource: {}, daily: {} }, null, 2),
      { mode: 0o600 }
    );
  }
}

export function readResourceAnalytics() {
  ensureAnalyticsFile();
  try {
    const parsed = JSON.parse(fs.readFileSync(RESOURCE_ANALYTICS_FILE, 'utf8'));
    return {
      byResource: parsed && typeof parsed.byResource === 'object' && parsed.byResource ? parsed.byResource : {},
      daily: parsed && typeof parsed.daily === 'object' && parsed.daily ? parsed.daily : {},
    };
  } catch {
    return { byResource: {}, daily: {} };
  }
}

function writeResourceAnalytics(data) {
  ensureAnalyticsFile();
  const tmpFile = `${RESOURCE_ANALYTICS_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, RESOURCE_ANALYTICS_FILE);
}

export function recordResourceMetric(resourceId, metricType) {
  if (!resourceId || !['views', 'submissions', 'downloads'].includes(metricType)) return;
  try {
    const store = readResourceAnalytics();
    const now = new Date().toISOString();
    const dayKey = now.slice(0, 10);

    if (!store.byResource[resourceId]) {
      store.byResource[resourceId] = { views: 0, submissions: 0, downloads: 0, updatedAt: now };
    }
    store.byResource[resourceId][metricType] = Number(store.byResource[resourceId][metricType] || 0) + 1;
    store.byResource[resourceId].updatedAt = now;

    if (!store.daily[dayKey]) {
      store.daily[dayKey] = { views: 0, submissions: 0, downloads: 0 };
    }
    store.daily[dayKey][metricType] = Number(store.daily[dayKey][metricType] || 0) + 1;

    // Trim daily entries older than 90 days
    const keys = Object.keys(store.daily).sort();
    while (keys.length > 90) {
      const oldest = keys.shift();
      if (oldest) delete store.daily[oldest];
    }

    writeResourceAnalytics(store);
  } catch (err) {
    console.warn('[Resource Analytics] Failed to record metric:', err.message);
  }
}
