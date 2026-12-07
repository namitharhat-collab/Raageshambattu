import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = `http://localhost:${process.env.PORT || 3020}`;
const ROOT = path.resolve(process.cwd());

// Helper to extract media references
function extractMediaReferences() {
  const htmlFiles = [
    'index.html',
    'about/index.html',
    'programs/index.html',
    'events/index.html',
    'events/awaken-your-7-chakras/index.html',
    'events/awaken-your-7-chakras/thank-you/index.html',
    'contact/index.html',
    'privacy/index.html',
    'terms/index.html',
    'disclaimer/index.html',
    '404.html',
  ];

  const refs = new Set();
  const srcRegex = /(?:src|href|poster|data-video-src|data-video-poster)=["\x27]([^"\x27]+\.(?:png|jpg|jpeg|webp|svg|gif|mp4|webm|mov|ico))["\x27]/gi;

  for (const relFile of htmlFiles) {
    const fullPath = path.join(ROOT, relFile);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');
    let match;
    while ((match = srcRegex.exec(content)) !== null) {
      const clean = match[1].split('?')[0].split('#')[0];
      if (!clean.startsWith('http') && !clean.startsWith('data:')) {
        refs.add(clean);
      }
    }
  }

  return Array.from(refs).sort();
}

test('1. Every Audited HTML Media Reference Resolves Over HTTP with Correct MIME & Status 200', async () => {
  const mediaRefs = extractMediaReferences();
  assert.ok(mediaRefs.length >= 20, `Expected at least 20 media references, found ${mediaRefs.length}`);

  for (const ref of mediaRefs) {
    const url = `${BASE_URL}${ref.startsWith('/') ? ref : `/${ref}`}`;
    const res = await fetch(url);

    assert.strictEqual(
      res.status,
      200,
      `Media asset ${ref} must return HTTP 200 (Got ${res.status} at ${url})`
    );

    const contentType = res.headers.get('content-type') || '';
    const contentLength = parseInt(res.headers.get('content-length') || '0', 10);

    assert.ok(contentLength > 0, `Media asset ${ref} must have non-zero Content-Length (Got ${contentLength})`);

    const ext = path.extname(ref).toLowerCase();
    if (ext === '.webp') {
      assert.ok(contentType.includes('image/webp'), `${ref} should be image/webp`);
    } else if (ext === '.png') {
      assert.ok(contentType.includes('image/png'), `${ref} should be image/png`);
    } else if (ext === '.jpg' || ext === '.jpeg') {
      assert.ok(contentType.includes('image/jpeg'), `${ref} should be image/jpeg`);
    } else if (ext === '.mp4') {
      assert.ok(contentType.includes('video/mp4'), `${ref} should be video/mp4`);
    }
  }
});

test('2. Video Byte-Range Streaming Support (HTTP 206 Partial Content)', async () => {
  const videoUrl = `${BASE_URL}/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.mp4`;

  // Standard Range Request
  const res = await fetch(videoUrl, {
    headers: {
      Range: 'bytes=0-1023',
    },
  });

  assert.strictEqual(res.status, 206, 'Video Range request must return HTTP 206 Partial Content');
  assert.strictEqual(res.headers.get('accept-ranges'), 'bytes', 'Must return Accept-Ranges: bytes');
  assert.ok(res.headers.get('content-range')?.startsWith('bytes 0-1023/'), 'Must return valid Content-Range header');
  assert.strictEqual(res.headers.get('content-length'), '1024', 'Content-Length must match chunk size');
  assert.ok(res.headers.get('content-type')?.includes('video/mp4'), 'Content-Type must be video/mp4');

  // Verify buffer received is exactly 1024 bytes
  const buffer = await res.arrayBuffer();
  assert.strictEqual(buffer.byteLength, 1024, 'Received buffer must match 1024 bytes');
});

test('3. Case-Insensitive URL Tolerance for Production Servers', async () => {
  // Test lowercase videos path vs on-disk folder
  const res1 = await fetch(`${BASE_URL}/assets/videos/RAAGESH-AMBATTU-SUCCESS-STORIES.mp4`);
  assert.strictEqual(res1.status, 200, 'Lowercase /assets/videos/ must resolve correctly');

  // Test uppercase Assets path
  const res2 = await fetch(`${BASE_URL}/Assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.mp4`);
  assert.strictEqual(res2.status, 200, 'Uppercase /Assets/Videos/ must resolve correctly');

  // Test lowercase images path
  const res3 = await fetch(`${BASE_URL}/assets/images/RAAGESH-AMBATTU-24-1.png`);
  assert.strictEqual(res3.status, 200, 'Lowercase /assets/images/ must resolve correctly');
});

test('4. Root SEO & Crawl Files Exist and Serve Directly', async () => {
  const robotsRes = await fetch(`${BASE_URL}/robots.txt`);
  assert.strictEqual(robotsRes.status, 200, 'robots.txt must return 200 at root');
  const robotsText = await robotsRes.text();
  assert.ok(robotsText.includes('User-agent: *'), 'robots.txt must contain valid directives');

  const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`);
  assert.strictEqual(sitemapRes.status, 200, 'sitemap.xml must return 200 at root');
  const sitemapText = await sitemapRes.text();
  assert.ok(sitemapText.includes('<urlset'), 'sitemap.xml must contain valid urlset');
});

test('5. Production .htaccess Configuration File Exists with Required Rules', () => {
  const htaccessPath = path.join(ROOT, '.htaccess');
  assert.ok(fs.existsSync(htaccessPath), '.htaccess file must exist in public_html');

  const htaccess = fs.readFileSync(htaccessPath, 'utf8');
  assert.ok(htaccess.includes('RewriteEngine On'), 'Must enable RewriteEngine');
  assert.ok(htaccess.includes('Accept-Ranges "bytes"'), 'Must configure Accept-Ranges header');
  assert.ok(htaccess.includes('registrations'), 'Must deny access to sensitive files');
});
