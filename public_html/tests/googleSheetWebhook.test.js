import test from 'node:test';
import assert from 'node:assert';
import {
  getGoogleSheetWebhookUrl,
  DEFAULT_GOOGLE_SHEET_URL,
  buildPabblyPayload,
  sendGoogleSheetRegistration,
} from '../server/registrationHandler.js';

test('1. Environment Variable Configuration for Google Sheet Webhook', () => {
  const webhookUrl = getGoogleSheetWebhookUrl();
  assert.ok(webhookUrl, 'GOOGLE_SHEET_WEBHOOK_URL must be configured');
  assert.ok(
    webhookUrl.startsWith('https://script.google.com/macros/s/'),
    'GOOGLE_SHEET_WEBHOOK_URL must point to script.google.com'
  );
  assert.ok(
    webhookUrl.endsWith('/exec'),
    'GOOGLE_SHEET_WEBHOOK_URL must end with /exec'
  );
});

test('2. Structured Payload for Google Sheet App Script', () => {
  const mockRegistration = {
    registrationId: 'REG-CHAKRA-SHEET-TEST',
    fullName: 'Raagesh Ambattu Tester',
    email: 'test.sheet@example.com',
    countryCode: '+91',
    whatsapp: '+919847000111',
    city: 'Kochi',
    whatsappConsent: true,
    eventTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life',
    eventDate: 'Sunday, 8 November 2026',
    registeredAt: '2026-10-26T10:00:00.000Z',
    utmSource: 'facebook',
    utmMedium: 'cpc',
    utmCampaign: 'chakra_manifestation',
    utmContent: 'ad_banner_1',
  };

  const payload = buildPabblyPayload(mockRegistration);
  assert.strictEqual(payload.registrationId, 'REG-CHAKRA-SHEET-TEST');
  assert.strictEqual(payload.fullName, 'Raagesh Ambattu Tester');
  assert.strictEqual(payload.email, 'test.sheet@example.com');
  assert.strictEqual(payload.country, '91');
  assert.strictEqual(payload.mobile, '+919847000111');
  assert.strictEqual(payload.whatsappNumber, '+919847000111');
  assert.strictEqual(payload.city, 'Kochi');
  assert.strictEqual(payload.whatsappConsent, true);
  assert.strictEqual(payload.confirmation, 'Yes');
  assert.strictEqual(payload.sourcePage, 'Awaken Your 7 Chakras (Landing Page)');
  assert.strictEqual(payload.webinarTitle, 'Awaken Your 7 Chakras to Manifest Your Best Life');
  assert.strictEqual(payload.utmSource, 'facebook');
  assert.strictEqual(payload.utmMedium, 'cpc');
  assert.strictEqual(payload.utmCampaign, 'chakra_manifestation');
  assert.strictEqual(payload.utmContent, 'ad_banner_1');
});

test('3. Google Apps Script Live Web App Acceptance & 302 Redirect Handling', async () => {
  const testPayload = {
    registrationId: `TEST-UNIT-${Date.now()}`,
    fullName: 'Unit Test Attendee',
    email: 'unittest@example.com',
    whatsapp: '+919999988888',
    countryCode: '+91',
    city: 'Trivandrum',
    whatsappConsent: true,
    eventTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life',
    eventDate: 'Sunday, 8 November 2026',
    registeredAt: new Date().toISOString(),
    utmSource: 'unit_test',
  };

  const result = await sendGoogleSheetRegistration(testPayload);
  assert.strictEqual(result.status, 'delivered', 'Delivery status must be delivered');
  assert.strictEqual(result.statusCode, 200, 'HTTP status code must be 200 OK after 302 redirect');
  assert.ok(result.response, 'Response body should be returned');
});

test('4. Ho\'oponopono Sheet Tab Routing & Dedicated Webhook Support', () => {
  const mockHooponopono = {
    registrationId: 'REG-HOOPONOPONO-SHEET-TEST',
    fullName: 'Ananya Menon',
    email: 'ananya@example.com',
    countryCode: '+91',
    whatsapp: '+919847123456',
    city: 'Calicut',
    eventId: 'ev-hooponopono-01',
    eventSlug: 'hooponopono-eft-healing',
    eventTitle: "Heal Your Life with Ho'oponopono & EFT",
    eventDate: 'Wednesday, 18 November 2026',
    registeredAt: new Date().toISOString(),
  };

  const payload = buildPabblyPayload(mockHooponopono);
  assert.strictEqual(payload.targetSheet, 'Hooponopono Leads', 'Target sheet tab must be Hooponopono Leads');
  assert.strictEqual(payload.sheetName, 'Hooponopono Leads');

  const webhookUrl = getGoogleSheetWebhookUrl(mockHooponopono);
  assert.ok(webhookUrl.includes('script.google.com/macros/s/'), 'Must resolve to Google Apps Script');
  assert.ok(webhookUrl.includes('AKfycbxZxWm0PdNi_FTX5yShK3ZK7z10eE4CecDlceIvu-Vf4J40Y1PLdgU6g7H8VXvGBOJz'), 'Must point to new deployed Google Sheet Web App');
});
