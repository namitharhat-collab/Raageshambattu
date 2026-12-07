import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ROOT_DIR, loadEnv } from './server/envLoader.js';
import { handleRegistrationRequest, retryPendingDeliveries, handleTestWebhook } from './server/registrationHandler.js';
import { handleContactRequest } from './server/contactHandler.js';
import { handleMoneyBlocksLead, handleUpdateInterest } from './server/moneyBlocksHandler.js';
import {
  handlePublicEventsRequest,
  handleEventsAdminRequest,
  handleEventsPreviewRequest,
} from './server/events/eventsHandler.js';
import { getEventByIdOrSlug } from './server/events/eventStore.js';
import {
  handlePublicResourcesRequest,
  handleResourcesAdminRequest,
  handleResourcesPreviewRequest,
} from './server/resources/resourcesHandler.js';
import { getResourceByIdOrSlug } from './server/resources/resourceStore.js';

loadEnv(ROOT_DIR);

const PORT = parseInt(process.env.PORT || '3000', 10);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ics': 'text/calendar; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.zip': 'application/zip',
  '.mp3': 'audio/mpeg',
};

// Route mapping for clean URLs
const ROUTE_MAP = {
  '/': 'index.html',
  '/admin': 'events/admin/index.html',
  '/about': 'about/index.html',
  '/programs': 'programs/index.html',
  '/events': 'events/index.html',
  '/events/admin': 'events/admin/index.html',
  '/resources': 'resources/index.html',
  '/events/awaken-your-7-chakras': 'events/awaken-your-7-chakras/index.html',
  '/events/awaken-your-7-chakras/thank-you': 'events/awaken-your-7-chakras/thank-you/index.html',
  '/events/hooponopono-eft-healing': 'events/hooponopono-eft-healing/index.html',
  '/events/hooponopono-eft-healing/thank-you': 'events/hooponopono-eft-healing/thank-you/index.html',
  '/contact': 'contact/index.html',
  '/privacy': 'privacy/index.html',
  '/terms': 'terms/index.html',
  '/disclaimer': 'disclaimer/index.html',
  '/heal-your-money-blocks': 'heal-your-money-blocks/index.html',
  '/heal-your-money-blocks/watch': 'heal-your-money-blocks/watch/index.html',
  '/heal-your-money-blocks/thank-you': 'heal-your-money-blocks/thank-you/index.html',
};

/**
 * Case-tolerant file resolver that safely checks exact path and falls back to
 * case-insensitive directory traversal for Linux production hosting environments.
 */
export function findFileOnDisk(baseDir, requestPath) {
  if (!requestPath) return null;
  const decoded = decodeURIComponent(requestPath);
  const direct = path.join(baseDir, decoded.startsWith('/') ? decoded.slice(1) : decoded);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return direct;
  }

  // Walk directory segments with case-insensitivity
  const segments = decoded.split('/').filter(Boolean);
  let current = baseDir;

  for (const seg of segments) {
    if (!fs.existsSync(current) || !fs.statSync(current).isDirectory()) {
      return null;
    }
    const entries = fs.readdirSync(current);
    const exactMatch = entries.find((e) => e === seg);
    if (exactMatch) {
      current = path.join(current, exactMatch);
    } else {
      const ciMatch = entries.find((e) => e.toLowerCase() === seg.toLowerCase());
      if (ciMatch) {
        current = path.join(current, ciMatch);
      } else {
        return null;
      }
    }
  }

  if (fs.existsSync(current) && fs.statSync(current).isFile()) {
    return current;
  }
  return null;
}

/**
 * High-performance file streaming server supporting HTTP 206 Partial Content (Range requests)
 * for video scrubbing/seeking, caching headers, and HEAD requests.
 */
const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.xml', '.txt', '.ics']);
const STATIC_MEDIA_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.mp4', '.webm', '.woff', '.woff2']);

function negotiateEncoding(req, ext, totalSize) {
  if (totalSize < 512 || !COMPRESSIBLE_EXTS.has(ext)) return null;
  const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
  if (!accept) return null;
  if (accept.includes('br') && typeof zlib.createBrotliCompress === 'function') return 'br';
  if (accept.includes('gzip')) return 'gzip';
  if (accept.includes('deflate')) return 'deflate';
  return null;
}

function serveFile(req, res, filePath, statusCode = 200) {
  let stats;
  try {
    stats = fs.statSync(filePath);
  } catch {
    serve404(res);
    return;
  }

  if (!stats.isFile()) {
    serve404(res);
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const totalSize = stats.size;
  const range = req.headers.range;
  const mtimeMs = Math.trunc(stats.mtimeMs);
  const etag = `W/"${totalSize.toString(16)}-${mtimeMs.toString(16)}"`;
  const lastModified = stats.mtime.toUTCString();

  // Security & standard headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('ETag', etag);
  res.setHeader('Last-Modified', lastModified);

  // Caching headers by asset class
  if (STATIC_MEDIA_EXTS.has(ext)) {
    res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=604800');
  } else if (ext === '.css' || ext === '.js' || ext === '.mjs') {
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
  } else if (ext === '.html') {
    res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
  }

  // Conditional request fast path (304 Not Modified)
  if (!range && statusCode === 200 && (req.method === 'GET' || req.method === 'HEAD')) {
    const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
    const ifModSince = req.headers['if-modified-since'];
    const etagMatches = ifNoneMatch && (ifNoneMatch === '*' || ifNoneMatch.split(',').some((t) => t.trim() === etag));
    const modMatches = !ifNoneMatch && ifModSince && Number.isFinite(Date.parse(ifModSince)) && Math.trunc(stats.mtimeMs / 1000) <= Math.trunc(Date.parse(ifModSince) / 1000);
    if (etagMatches || modMatches) {
      res.statusCode = 304;
      res.end();
      return;
    }
  }

  // Handle Range Requests (HTTP 206 Partial Content for video playback and seeking)
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

    if (isNaN(start) || start >= totalSize || end >= totalSize || start > end) {
      res.statusCode = 416; // Range Not Satisfiable
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.end();
      return;
    }

    const chunkSize = end - start + 1;
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', chunkSize);
    res.setHeader('Content-Type', mime);

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath, { start, end });
    stream.pipe(res);
    stream.on('error', () => {
      if (!res.headersSent) serve404(res);
    });
    return;
  }

  // Full file delivery (HTTP 200)
  res.statusCode = statusCode;
  res.setHeader('Content-Type', mime);

  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', totalSize);
    res.end();
    return;
  }

  const encoding = negotiateEncoding(req, ext, totalSize);
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) serve404(res);
  });

  if (encoding) {
    res.setHeader('Content-Encoding', encoding);
    res.setHeader('Vary', 'Accept-Encoding');
    const compressor =
      encoding === 'br'
        ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
        : encoding === 'gzip'
        ? zlib.createGzip({ level: 6 })
        : zlib.createDeflate({ level: 6 });
    stream.pipe(compressor).pipe(res);
    return;
  }

  res.setHeader('Content-Length', totalSize);
  stream.pipe(res);
}

function serve404(res) {
  const notFoundPath = path.join(ROOT_DIR, '404.html');
  fs.readFile(notFoundPath, (err, data) => {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (err) {
      res.end('<h1>404 Not Found</h1>');
    } else {
      res.end(data);
    }
  });
}

export const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let pathname = parsedUrl.pathname;

  // 1. API endpoint for webinar registration
  if (pathname === '/api/register-webinar' || pathname.startsWith('/api/register-webinar')) {
    handleRegistrationRequest(req, res);
    return;
  }

  // 2. API endpoint for contact form / Pabbly webhook proxy
  if (pathname === '/api/contact' || pathname.startsWith('/api/contact')) {
    handleContactRequest(req, res);
    return;
  }

  // 3. API endpoint for Pabbly webhook diagnostic test
  if (pathname === '/api/test-webhook' || pathname.startsWith('/api/test-webhook')) {
    handleTestWebhook(req, res);
    return;
  }

  // 4. API endpoints for Money Blocks Video Funnel
  if (pathname === '/api/money-blocks-lead' || pathname.startsWith('/api/money-blocks-lead')) {
    handleMoneyBlocksLead(req, res);
    return;
  }
  if (pathname === '/api/update-lead-interest' || pathname.startsWith('/api/update-lead-interest')) {
    handleUpdateInterest(req, res);
    return;
  }

  // 5. Isolated Events Management APIs & Admin Preview
  if (pathname === '/api/events-admin' || pathname.startsWith('/api/events-admin/')) {
    handleEventsAdminRequest(req, res);
    return;
  }
  if (pathname === '/api/events' || pathname.startsWith('/api/events/')) {
    handlePublicEventsRequest(req, res);
    return;
  }
  if (pathname.startsWith('/events/preview/')) {
    const previewSub = pathname.slice('/events/preview/'.length).replace(/\/+$/, '');
    const isTy = previewSub.endsWith('/thank-you');
    const previewSlug = isTy ? previewSub.slice(0, -'/thank-you'.length) : previewSub;
    handleEventsPreviewRequest(req, res, previewSlug, isTy);
    return;
  }

  // 6. Downloadable Resources Portal APIs & Admin Preview
  if (pathname === '/api/resources-admin' || pathname.startsWith('/api/resources-admin/')) {
    handleResourcesAdminRequest(req, res);
    return;
  }
  if (pathname === '/api/resources' || pathname.startsWith('/api/resources/')) {
    handlePublicResourcesRequest(req, res);
    return;
  }
  if (pathname.startsWith('/resources/preview/')) {
    const previewSub = pathname.slice('/resources/preview/'.length).replace(/\/+$/, '');
    const isTy = previewSub.endsWith('/thank-you');
    const previewSlug = isTy ? previewSub.slice(0, -'/thank-you'.length) : previewSub;
    handleResourcesPreviewRequest(req, res, previewSlug, isTy);
    return;
  }

  // Security Gatekeeper: Disallow direct access to server backend code and private data
  const normalizedPath = pathname.toLowerCase();
  if (
    normalizedPath.startsWith('/server') ||
    normalizedPath.startsWith('/scripts') ||
    normalizedPath.startsWith('/tests') ||
    normalizedPath.startsWith('/node_modules') ||
    normalizedPath.startsWith('/.env') ||
    normalizedPath.startsWith('/.git') ||
    normalizedPath.startsWith('/.htaccess') ||
    normalizedPath.startsWith('/.ds_store') ||
    normalizedPath === '/package.json' ||
    normalizedPath === '/package-lock.json' ||
    normalizedPath.endsWith('.php') ||
    (normalizedPath.endsWith('.json') && !normalizedPath.startsWith('/assets') && !normalizedPath.startsWith('/images'))
  ) {
    serve404(res);
    return;
  }

  // 3. Strip trailing slash (except root)
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  // 4. Exact clean route match
  if (ROUTE_MAP[pathname]) {
    const targetFile = path.join(ROOT_DIR, ROUTE_MAP[pathname]);
    serveFile(req, res, targetFile);
    return;
  }

  // 4.5 Dynamic Events clean URL resolution (/events/<slug> and /events/<slug>/thank-you)
  const dynMatch = pathname.match(/^\/events\/([a-z0-9-]+)(\/thank-you)?$/i);
  if (dynMatch) {
    const evSlug = dynMatch[1].toLowerCase();
    const isTy = Boolean(dynMatch[2]);
    if (evSlug !== 'admin' && evSlug !== 'js' && evSlug !== 'preview') {
      const evRecord = getEventByIdOrSlug(evSlug);
      if (evRecord && (evRecord.status === 'published' || evRecord.status === 'completed')) {
        const candidate = isTy
          ? path.join(ROOT_DIR, 'events', evSlug, 'thank-you', 'index.html')
          : path.join(ROOT_DIR, 'events', evSlug, 'index.html');
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          serveFile(req, res, candidate);
          return;
        }
      } else if (evRecord && evRecord.status === 'draft') {
        serve404(res);
        return;
      }
    }
  }

  // 4.6 Dynamic Resources clean URL resolution (/resources/<slug> and /resources/<slug>/thank-you)
  const resDynMatch = pathname.match(/^\/resources\/([a-z0-9-]+)(\/thank-you)?$/i);
  if (resDynMatch) {
    const resSlug = resDynMatch[1].toLowerCase();
    const isTy = Boolean(resDynMatch[2]);
    if (!['js', 'css', 'preview', 'api', 'admin'].includes(resSlug)) {
      const resRecord = getResourceByIdOrSlug(resSlug);
      if (resRecord && resRecord.status === 'published') {
        const candidate = isTy
          ? path.join(ROOT_DIR, 'resources', resSlug, 'thank-you', 'index.html')
          : path.join(ROOT_DIR, 'resources', resSlug, 'index.html');
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          serveFile(req, res, candidate);
          return;
        }
      } else if (resRecord && resRecord.status !== 'published') {
        serve404(res);
        return;
      }
    }
  }

  // 5. Look in root directory with case tolerance (e.g. assets/..., images/..., robots.txt, sitemap.xml)
  const rootFilePath = findFileOnDisk(ROOT_DIR, pathname);
  if (rootFilePath) {
    serveFile(req, res, rootFilePath);
    return;
  }

  // 6. 404 Fallback
  serve404(res);
});

const __serverFile = fileURLToPath(import.meta.url);
if (process.argv[1] && (path.resolve(process.argv[1]) === __serverFile || process.argv[1].endsWith('server.js'))) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n======================================================`);
    console.log(`  RAAGESH AMBATTU — PRODUCTION WEB SERVER`);
    console.log(`  Pure HTML5, CSS3 & Vanilla JavaScript Frontend`);
    console.log(`  Listening on: http://localhost:${PORT}`);
    console.log(`======================================================\n`);

    // Schedule background retries for any pending or failed webhook deliveries
    setInterval(retryPendingDeliveries, 5 * 60 * 1000).unref();
  });
}
