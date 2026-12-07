import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {
  buildPabblyPayload,
  normalizePhone,
  getStoredRegistrations,
  saveRegistrations,
} from '../server/registrationHandler.js';

const TEST_PORT = process.env.PORT || 3020;
const BASE_URL = `http://localhost:${TEST_PORT}`;
const REGISTER_API_URL = `${BASE_URL}/api/register-webinar`;

test('1. Ho\'oponopono Landing Page HTML & Assets Integrity', () => {
  const landingPath = path.resolve(process.cwd(), 'events', 'hooponopono-eft-healing', 'index.html');
  assert.ok(fs.existsSync(landingPath), 'Landing page index.html must exist at events/hooponopono-eft-healing/');

  const html = fs.readFileSync(landingPath, 'utf8');

  // Verify Critical Meta & SEO
  assert.ok(html.includes("Heal Your Life with Ho'oponopono & EFT"), 'Title should include English webinar name');
  assert.ok(html.includes('ഹോ\'ഓപോനോപോനോ'), 'HTML should contain Malayalam Ho\'oponopono text');
  assert.ok(html.includes('EFT'), 'HTML should reference EFT Emotional Freedom Techniques');

  // Verify Forms
  assert.ok(html.includes('id="hooponopono-form"'), 'Inline registration form must exist');
  assert.ok(html.includes('id="hooponopono-modal"'), 'Modal reservation container must exist');
  assert.ok(html.includes('id="hooponopono-modal-form"'), 'Modal registration form must exist');
  assert.ok(html.includes('name="fullName"'), 'Full name input must exist');
  assert.ok(html.includes('name="email"'), 'Email input must exist');
  assert.ok(html.includes('name="whatsapp"'), 'WhatsApp input must exist');
  assert.ok(html.includes('name="city"'), 'City input must exist');
  assert.ok(html.includes('name="whatsappConsent"'), 'WhatsApp consent checkbox must exist');

  // Verify Curriculum Modules
  assert.ok(html.includes('The 4 Sacred Healing Phrases') || html.includes('ഹോ\'ഓപോനോപോനോ രഹസ്യം'), 'Module 1 must be present');
  assert.ok(html.includes('Emotional Freedom Techniques') || html.includes('EFT എനർജി ടാപ്പിംഗ്'), 'Module 2 must be present');
  assert.ok(html.includes('റിലേഷൻഷിപ്പ് & മണി ബ്ലോക്ക്') || html.includes('മണി ബ്ലോക്ക്'), 'Module 3 must be present');
  assert.ok(html.includes('ലൈവ് ഗൈഡഡ് ഹീലിംഗ്') || html.includes('Live Guided Experience'), 'Module 4 must be present');

  // Verify FAQ Accordion & Mobile Sticky Bar
  assert.ok(html.includes('data-faq-item'), 'FAQ accordion items must be present');
  assert.ok(html.includes('id="mobile-sticky-bar"'), 'Mobile sticky reservation bar must exist');

  // Verify Image Assets & Aspect Ratio Integrity
  assert.ok(!html.includes('heal-your-money-blocks.jpg'), 'Landing page must not reference heal-your-money-blocks.jpg');
  assert.ok(html.includes('/images/events/hooponopono-webinar-banner.png'), 'Hero top banner must use hooponopono-webinar-banner.png');
  assert.ok(html.includes('/images/events/hooponopono-webinar-event.webp'), 'Open Graph must use hooponopono-webinar-event.webp');

  // Verify Script Integration
  assert.ok(html.includes('/js/hooponopono-registration.js'), 'Must load dedicated hooponopono-registration.js module');
});

test('2. Ho\'oponopono Thank You Page HTML & Credential Completeness', () => {
  const thankYouPath = path.resolve(process.cwd(), 'events', 'hooponopono-eft-healing', 'thank-you', 'index.html');
  assert.ok(fs.existsSync(thankYouPath), 'Thank you index.html must exist at events/hooponopono-eft-healing/thank-you/');

  const html = fs.readFileSync(thankYouPath, 'utf8');

  // Verify Image Assets
  assert.ok(!html.includes('heal-your-money-blocks.jpg'), 'Thank You page must not reference heal-your-money-blocks.jpg');
  assert.ok(html.includes('/images/events/hooponopono-webinar-event.webp'), 'Thank You Open Graph must use hooponopono-webinar-event.webp');

  // Verify Redirect Bar & Badge
  assert.ok(html.includes('id="zoom-redirect-bar"'), '10s zoom redirect bar must exist');
  assert.ok(html.includes('id="zoom-redirect-countdown"'), 'Countdown element must exist');
  assert.ok(html.includes('id="btn-cancel-zoom-redirect"'), 'Cancel redirect button must exist');
  assert.ok(html.includes('id="registration-id-badge"'), 'Registration ID badge container must exist');

  // Verify WhatsApp VIP Link
  assert.ok(
    html.includes('https://chat.whatsapp.com/LHddIgUiTxlAWpZvc7lr1l'),
    'WhatsApp VIP community must point to LHddIgUiTxlAWpZvc7lr1l'
  );

  // Verify Zoom Access Details
  assert.ok(
    html.includes('https://zoom.us/meeting/register/v_kvzLfUR3qodutZTcVhrQ'),
    'Zoom registration link must be correct'
  );
  assert.ok(html.includes('939 7419 2273'), 'Zoom Meeting ID must be present');
  assert.ok(html.includes('442293'), 'Zoom Passcode must be present');
  assert.ok(html.includes('data-copy-target="939 7419 2273"'), 'Meeting ID must have 1-click copy target');
  assert.ok(html.includes('data-copy-target="442293"'), 'Passcode must have 1-click copy target');

  // Verify Calendar Add
  assert.ok(html.includes('id="btn-google-calendar"'), 'Google Calendar button must exist');
  assert.ok(html.includes('id="btn-download-ics"'), 'iCal download button must exist');

  // Verify Script Integration
  assert.ok(html.includes('/js/hooponopono-thank-you.js'), 'Must load dedicated hooponopono-thank-you.js module');
});

test('3. Payload Builder & Sheet Routing for Ho\'oponopono', () => {
  const mockRegistration = {
    registrationId: 'REG-HOOPONOPONO-TEST-001',
    fullName: 'Lakshmi Nair',
    email: 'lakshmi.nair@example.com',
    countryCode: '+91',
    whatsapp: '+919876543210',
    city: 'Thrissur',
    eventId: 'ev-hooponopono-01',
    eventSlug: 'hooponopono-eft-healing',
    whatsappConsent: true,
    registeredAt: '2026-11-11T12:00:00.000Z',
  };

  const payload = buildPabblyPayload(mockRegistration);

  assert.strictEqual(payload.registrationId, 'REG-HOOPONOPONO-TEST-001');
  assert.strictEqual(payload.fullName, 'Lakshmi Nair');
  assert.strictEqual(payload.email, 'lakshmi.nair@example.com');
  assert.strictEqual(payload.whatsappNumber, '+919876543210');
  assert.strictEqual(payload.city, 'Thrissur');
  assert.strictEqual(payload.sourcePage, "Ho'oponopono & EFT (Landing Page)");
  assert.strictEqual(payload.webinarTitle, "Heal Your Life with Ho'oponopono & EFT");
  assert.strictEqual(payload.webinarDate, 'Wednesday, 18 November 2026');
  assert.strictEqual(payload.webinarTime, '8:00 PM–9:30 PM IST');
  assert.strictEqual(payload.sheetName, 'Hooponopono Leads');
  assert.strictEqual(payload.targetSheet, 'Hooponopono Leads');
});

test('4. Live Server Route Resolution for Funnel Pages', async () => {
  const testFetch = (path) =>
    new Promise((resolve, reject) => {
      const req = http.get(`${BASE_URL}${path}`, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      });
      req.on('error', reject);
    });

  // Test Landing Page
  const landingRes = await testFetch('/events/hooponopono-eft-healing');
  assert.strictEqual(landingRes.status, 200);
  assert.ok(landingRes.headers['content-type'].includes('text/html'));
  assert.ok(landingRes.body.includes("Heal Your Life with Ho'oponopono & EFT"));

  // Test Thank You Page
  const thankYouRes = await testFetch('/events/hooponopono-eft-healing/thank-you');
  assert.strictEqual(thankYouRes.status, 200);
  assert.ok(thankYouRes.headers['content-type'].includes('text/html'));
  assert.ok(thankYouRes.body.includes('LHddIgUiTxlAWpZvc7lr1l'));
});

test('5. Backend Registration API for Ho\'oponopono Lead Creation & ID Formatting', async () => {
  const uniqueTestEmail = `hooponopono.test.${Date.now()}@raageshambattu.com`;
  const uniqueTestPhone = '984' + Math.floor(1000000 + Math.random() * 9000000);
  const postData = {
    fullName: 'Test Participant',
    email: uniqueTestEmail,
    whatsapp: uniqueTestPhone,
    countryCode: '+91',
    city: 'Kochi',
    eventId: 'ev-hooponopono-01',
    eventSlug: 'hooponopono-eft-healing',
    whatsappConsent: true,
  };

  try {
    const res = await fetch(REGISTER_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(postData),
    });

    assert.strictEqual(res.status, 201, `Expected 201 Created but got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(
      data.registrationId.startsWith('REG-HOOPONOPONO-'),
      `Expected REG-HOOPONOPONO prefix, got ${data.registrationId}`
    );
    assert.strictEqual(data.eventTitle, "Heal Your Life with Ho'oponopono & EFT");
    assert.strictEqual(data.eventDate, 'Wednesday, 18 November 2026');
    assert.strictEqual(data.eventTime, '8:00 PM–9:30 PM IST');

    // Verify persistence in registrations.json
    const stored = getStoredRegistrations();
    const savedRecord = stored.find((r) => r.email === uniqueTestEmail);
    assert.ok(savedRecord, 'Registration must be persisted in storage');
    assert.strictEqual(savedRecord.eventId, 'ev-hooponopono-01');
    assert.strictEqual(savedRecord.eventSlug, 'hooponopono-eft-healing');
    assert.strictEqual(savedRecord.targetSheet, 'Hooponopono Leads');
  } finally {
    const current = getStoredRegistrations();
    saveRegistrations(current.filter((r) => r.email !== uniqueTestEmail));
  }
});

test('6. Ho\'oponopono Dedicated Image Assets & Events Listing Verification', async () => {
  // 1. Verify events/index.html uses dedicated hooponopono image and not heal-your-money-blocks
  const eventsIndexPath = path.resolve(process.cwd(), 'events', 'index.html');
  const eventsHtml = fs.readFileSync(eventsIndexPath, 'utf8');
  assert.ok(
    eventsHtml.includes('/images/events/hooponopono-webinar-event.webp'),
    'events/index.html must reference /images/events/hooponopono-webinar-event.webp'
  );
  assert.ok(
    !eventsHtml.includes('heal-your-money-blocks.jpg'),
    'events/index.html must not contain heal-your-money-blocks.jpg'
  );

  // 2. Verify disk presence of dedicated assets
  const bannerFile = path.resolve(process.cwd(), 'images', 'events', 'hooponopono-webinar-banner.png');
  const banner4x1File = path.resolve(process.cwd(), 'images', 'events', 'hooponopono-webinar-banner-4x1.png');
  const eventWebpFile = path.resolve(process.cwd(), 'images', 'events', 'hooponopono-webinar-event.webp');
  const eventPngFile = path.resolve(process.cwd(), 'images', 'events', 'hooponopono-webinar-event.png');

  assert.ok(fs.existsSync(bannerFile), 'hooponopono-webinar-banner.png must exist');
  assert.ok(fs.existsSync(banner4x1File), 'hooponopono-webinar-banner-4x1.png must exist');
  assert.ok(fs.existsSync(eventWebpFile), 'hooponopono-webinar-event.webp must exist');
  assert.ok(fs.existsSync(eventPngFile), 'hooponopono-webinar-event.png must exist');

  // 3. Verify HTTP 200 delivery for the new assets
  const resBanner = await fetch(`${BASE_URL}/images/events/hooponopono-webinar-banner.png`);
  assert.strictEqual(resBanner.status, 200, 'Banner image must return 200 OK');
  assert.strictEqual(resBanner.headers.get('content-type'), 'image/png');

  const resEvent = await fetch(`${BASE_URL}/images/events/hooponopono-webinar-event.webp`);
  assert.strictEqual(resEvent.status, 200, 'Event card webp image must return 200 OK');
  assert.strictEqual(resEvent.headers.get('content-type'), 'image/webp');
});
