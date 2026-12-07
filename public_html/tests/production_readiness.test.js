import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const TEST_PORT = process.env.PORT || 3020;
const BASE_URL = `http://localhost:${TEST_PORT}`;

const ALL_16_PAGES = [
  'index.html',
  'about/index.html',
  'programs/index.html',
  'events/index.html',
  'events/awaken-your-7-chakras/index.html',
  'events/awaken-your-7-chakras/thank-you/index.html',
  'events/hooponopono-eft-healing/index.html',
  'events/hooponopono-eft-healing/thank-you/index.html',
  'heal-your-money-blocks/index.html',
  'heal-your-money-blocks/thank-you/index.html',
  'heal-your-money-blocks/watch/index.html',
  'contact/index.html',
  'privacy/index.html',
  'terms/index.html',
  'disclaimer/index.html',
  '404.html',
];

function fetchEndpoint(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(`${BASE_URL}${urlPath}`, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    }).on('error', reject);
  });
}

test('1. Production Security Isolation & Sensitive File Shielding', async () => {
  const sensitivePaths = [
    '/server/data/registrations.json',
    '/.env',
    '/scripts/export_registrations.js',
    '/tests/site_audit.test.js',
    '/package.json',
    '/package-lock.json',
  ];

  for (const sPath of sensitivePaths) {
    const res = await fetchEndpoint(sPath);
    assert.strictEqual(
      res.status,
      404,
      `Sensitive path ${sPath} must return 404 (got ${res.status})`
    );
  }
});

test('2. Production Security Headers Verification', async () => {
  const res = await fetchEndpoint('/');
  assert.strictEqual(res.status, 200);

  const xFrame = res.headers['x-frame-options'];
  const xContent = res.headers['x-content-type-options'];
  const referrerPolicy = res.headers['referrer-policy'];

  assert.strictEqual(xFrame, 'SAMEORIGIN', 'X-Frame-Options must be SAMEORIGIN');
  assert.strictEqual(xContent, 'nosniff', 'X-Content-Type-Options must be nosniff');
  assert.strictEqual(
    referrerPolicy,
    'strict-origin-when-cross-origin',
    'Referrer-Policy must be strict-origin-when-cross-origin'
  );
});

test('3. Universal Dual Meta Pixel & Clarity Tracking Across All 16 HTML Pages', () => {
  const PIXEL_1 = '1420805400120525';
  const PIXEL_2 = '1591873138545564';
  const CLARITY = 'yxjyf7fekj';

  for (const relPath of ALL_16_PAGES) {
    const fullPath = path.resolve(process.cwd(), relPath);
    assert.ok(fs.existsSync(fullPath), `Page must exist on disk: ${relPath}`);
    const html = fs.readFileSync(fullPath, 'utf8');

    assert.ok(
      html.includes(PIXEL_1),
      `Page ${relPath} must include Primary Meta Pixel ${PIXEL_1}`
    );
    assert.ok(
      html.includes(PIXEL_2),
      `Page ${relPath} must include Secondary Meta Pixel ${PIXEL_2}`
    );
    assert.ok(
      html.includes(CLARITY),
      `Page ${relPath} must include Microsoft Clarity ${CLARITY}`
    );
  }
});

test('4. Meta Conversion Tracking Events on Thank-You & Contact Pages', () => {
  // Ho'oponopono Thank You Controller
  const hooponoponoThankYouJs = fs.readFileSync(
    path.resolve(process.cwd(), 'js', 'hooponopono-thank-you.js'),
    'utf8'
  );
  assert.ok(
    hooponoponoThankYouJs.includes("track', 'CompleteRegistration'"),
    'hooponopono-thank-you.js must fire CompleteRegistration'
  );
  assert.ok(
    hooponoponoThankYouJs.includes("track', 'Lead'"),
    'hooponopono-thank-you.js must fire Lead'
  );

  // Chakra Thank You Controller
  const chakraThankYouJs = fs.readFileSync(
    path.resolve(process.cwd(), 'js', 'thank-you.js'),
    'utf8'
  );
  assert.ok(
    chakraThankYouJs.includes("track', 'CompleteRegistration'"),
    'thank-you.js must fire CompleteRegistration'
  );
  assert.ok(
    chakraThankYouJs.includes("track', 'Lead'"),
    'thank-you.js must fire Lead'
  );

  // Money Blocks Thank You Page
  const moneyBlocksThankYouHtml = fs.readFileSync(
    path.resolve(process.cwd(), 'heal-your-money-blocks', 'thank-you', 'index.html'),
    'utf8'
  );
  assert.ok(
    moneyBlocksThankYouHtml.includes("fbq('track', 'Lead'"),
    'heal-your-money-blocks thank-you page must fire Lead event'
  );

  // Contact Page Controller
  const contactJs = fs.readFileSync(
    path.resolve(process.cwd(), 'js', 'contact.js'),
    'utf8'
  );
  assert.ok(
    contactJs.includes("track', 'Contact'"),
    'contact.js must fire Contact conversion'
  );
  assert.ok(
    contactJs.includes("track', 'Lead'"),
    'contact.js must fire Lead conversion'
  );
});

test('5. Sitemap & Robots.txt Production Routing & Exclusions', () => {
  // Sitemap
  const sitemapPath = path.resolve(process.cwd(), 'sitemap.xml');
  assert.ok(fs.existsSync(sitemapPath), 'sitemap.xml must exist');
  const sitemap = fs.readFileSync(sitemapPath, 'utf8');

  assert.ok(
    sitemap.includes('https://raageshambattu.com/events/hooponopono-eft-healing'),
    'sitemap.xml must include Ho\'oponopono webinar page'
  );
  assert.ok(
    sitemap.includes('https://raageshambattu.com/heal-your-money-blocks'),
    'sitemap.xml must include Money Blocks page'
  );

  // Robots.txt
  const robotsPath = path.resolve(process.cwd(), 'robots.txt');
  assert.ok(fs.existsSync(robotsPath), 'robots.txt must exist');
  const robots = fs.readFileSync(robotsPath, 'utf8');

  assert.ok(robots.includes('Disallow: /api/'), 'robots.txt must disallow /api/');
  assert.ok(robots.includes('Disallow: /server/'), 'robots.txt must disallow /server/');
  assert.ok(
    robots.includes('Disallow: /events/*/thank-you'),
    'robots.txt must disallow private event thank-you pages'
  );
  assert.ok(
    robots.includes('Disallow: /heal-your-money-blocks/thank-you'),
    'robots.txt must disallow money blocks thank-you page'
  );
  assert.ok(
    robots.includes('Disallow: /heal-your-money-blocks/watch'),
    'robots.txt must disallow private money blocks watch page'
  );
});

test('6. Anti-Bot Honeypot Protection on Webinar Registration API', async () => {
  const botPayload = {
    fullName: 'Spam Bot Automation',
    email: 'spambot@automatedscrapers.com',
    whatsapp: '9847123456',
    countryCode: '+91',
    city: 'BotCity',
    website_url_check: 'https://spam-marketing-scam.com',
    eventId: 'ev-hooponopono-01',
    eventSlug: 'hooponopono-eft-healing',
  };

  const res = await fetch(`${BASE_URL}/api/register-webinar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(botPayload),
  });

  assert.strictEqual(res.status, 201, 'Bot submission should return 201 to gracefully fool the bot');
  const data = await res.json();
  assert.strictEqual(data.success, true);
  assert.strictEqual(data.registrationId, 'REG-BOT-IGNORED', 'Must tag as REG-BOT-IGNORED');

  // Verify that spam was NOT saved into registrations.json
  const storedJson = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'server', 'data', 'registrations.json'), 'utf8')
  );
  const foundBot = storedJson.find((r) => r.email === 'spambot@automatedscrapers.com');
  assert.strictEqual(foundBot, undefined, 'Bot registration must NOT be persisted in storage');
});
