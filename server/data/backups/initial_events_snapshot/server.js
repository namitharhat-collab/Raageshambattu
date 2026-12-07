import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { handleRegistrationRequest, retryPendingDeliveries, handleTestWebhook } from './server/registrationHandler.js';
import { handleContactRequest } from './server/contactHandler.js';
import { handleMoneyBlocksLead, handleUpdateInterest } from './server/moneyBlocksHandler.js';

const ROOT_DIR = process.cwd();
const envPath = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envPath)) {
  try {
    process.loadEnvFile(envPath);
  } catch {}
}

const PORT = parseInt(process.env.PORT || '3000', 10);
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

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
};

// Route mapping for clean URLs
const ROUTE_MAP = {
  '/': 'index.html',
  '/about': 'about/index.html',
  '/programs': 'programs/index.html',
  '/events': 'events/index.html',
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

  // Security & standard headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Accept-Ranges', 'bytes');

  // Long-term caching for static media assets
  if (['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.mp4', '.webm'].includes(ext)) {
    res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=604800');
  } else if (['.css', '.js'].includes(ext)) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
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
  res.setHeader('Content-Length', totalSize);

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
  stream.on('error', () => {
    if (!res.headersSent) serve404(res);
  });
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

  // Security Gatekeeper: Disallow direct access to server backend code and private data
  const normalizedPath = pathname.toLowerCase();
  if (
    normalizedPath.startsWith('/server') ||
    normalizedPath.startsWith('/scripts') ||
    normalizedPath.startsWith('/tests') ||
    normalizedPath.startsWith('/.env') ||
    normalizedPath.startsWith('/.git') ||
    normalizedPath.startsWith('/.ds_store') ||
    normalizedPath === '/package.json' ||
    normalizedPath === '/package-lock.json' ||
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

  // 5. Look in root directory with case tolerance (e.g. assets/..., images/..., robots.txt, sitemap.xml)
  const rootFilePath = findFileOnDisk(ROOT_DIR, pathname);
  if (rootFilePath) {
    serveFile(req, res, rootFilePath);
    return;
  }

  // 6. Look in public directory with case tolerance (fallback for legacy paths)
  if (fs.existsSync(PUBLIC_DIR)) {
    const publicFilePath = findFileOnDisk(PUBLIC_DIR, pathname);
    if (publicFilePath) {
      serveFile(req, res, publicFilePath);
      return;
    }
  }

  // 7. 404 Fallback
  serve404(res);
});

if (process.argv[1] && process.argv[1].endsWith('server.js')) {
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
