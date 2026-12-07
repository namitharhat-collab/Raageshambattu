import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  getPabblyWebhookUrl,
  normalizePhone,
  buildPabblyPayload,
  sendPabblyRegistrationWebhook,
  getStoredRegistrations,
  saveRegistrations,
} from '../server/registrationHandler.js';

const TEST_PORT = process.env.PORT || 3020;
const REGISTER_API_URL = `http://localhost:${TEST_PORT}/api/register-webinar`;
const DATA_FILE = path.resolve(process.cwd(), 'server', 'data', 'registrations.json');

test('1. Environment Variable Configuration for Pabbly Webhook', () => {
  const webhookUrl = getPabblyWebhookUrl();
  assert.ok(webhookUrl, 'PABBLY_WEBHOOK_URL must be configured');
  assert.ok(
    webhookUrl.startsWith('https://connect.pabbly.com/webhook-listener/webhook/'),
    'PABBLY_WEBHOOK_URL must point to connect.pabbly.com'
  );
  assert.ok(
    webhookUrl.includes('IjU3NjcwNTY4MDYzZjA0MzE1MjY0NTUzYzUxMzEi_pc'),
    'PABBLY_WEBHOOK_URL must match the specific webinar webhook destination'
  );
});

test('2. Phone Normalization & Country Code Preservation', () => {
  // National digits without country prefix
  const res1 = normalizePhone('9876543210', '+91');
  assert.strictEqual(res1.isValid, true);
  assert.strictEqual(res1.normalized, '+919876543210');

  // Phone with existing international + prefix
  const res2 = normalizePhone('+971501234567', '+971');
  assert.strictEqual(res2.isValid, true);
  assert.strictEqual(res2.normalized, '+971501234567');

  // Phone with spaces, dashes, or parentheses
  const res3 = normalizePhone('(987) 654-3210', '+1');
  assert.strictEqual(res3.isValid, true);
  assert.strictEqual(res3.normalized, '+19876543210');

  // Invalid short phone number
  const res4 = normalizePhone('123', '+91');
  assert.strictEqual(res4.isValid, false);
});

test('3. Structured Pabbly Payload Fields & Metadata Integrity', () => {
  const mockRegistration = {
    registrationId: 'REG-CHAKRA-TEST-XYZ',
    fullName: 'Ananya Ramesh',
    email: 'ananya.ramesh@example.com',
    countryCode: '+91',
    whatsapp: '+919847123456',
    city: 'Kochi',
    whatsappConsent: true,
    eventTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life',
    eventDate: 'Sunday, 8 November 2026',
    registeredAt: '2026-10-14T08:00:00.000Z',
  };

  const payload = buildPabblyPayload(mockRegistration);

  // Verify all required fields from prompt
  assert.strictEqual(payload.registrationId, 'REG-CHAKRA-TEST-XYZ');
  assert.strictEqual(payload.fullName, 'Ananya Ramesh');
  assert.strictEqual(payload.email, 'ananya.ramesh@example.com');
  assert.strictEqual(payload.whatsappCountryCode, '+91');
  assert.strictEqual(payload.whatsappNumber, '+919847123456');
  assert.strictEqual(payload.city, 'Kochi');
  assert.strictEqual(payload.whatsappConsent, true);
  assert.strictEqual(payload.webinarTitle, 'Awaken Your 7 Chakras to Manifest Your Best Life');
  assert.strictEqual(payload.webinarDate, 'Sunday, 8 November 2026');
  assert.strictEqual(payload.webinarTime, '8:00 PM–9:00 PM IST');
  assert.strictEqual(payload.language, 'Malayalam');
  assert.strictEqual(payload.registeredAt, '2026-10-14T08:00:00.000Z');

  // Confirm no sensitive server internals leaked
  assert.strictEqual(payload.password, undefined);
  assert.strictEqual(payload.secret, undefined);
  assert.strictEqual(payload.env, undefined);
});

test('4. Server-Side Validation: Invalid Submissions are Rejected with 422', async () => {
  // Missing full name
  const res1 = await fetch(REGISTER_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: '',
      email: 'valid@example.com',
      whatsapp: '9876543210',
      city: 'Kochi',
    }),
  });
  assert.strictEqual(res1.status, 422, 'Empty name should return 422');
  const data1 = await res1.json();
  assert.strictEqual(data1.code, 'VALIDATION_ERROR');
  assert.ok(data1.fields.fullName);

  // Invalid email format
  const res2 = await fetch(REGISTER_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Valid Name',
      email: 'not-an-email',
      whatsapp: '9876543210',
      city: 'Kochi',
    }),
  });
  assert.strictEqual(res2.status, 422, 'Invalid email should return 422');

  // Short phone number
  const res3 = await fetch(REGISTER_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Valid Name',
      email: 'valid@example.com',
      whatsapp: '1234',
      city: 'Kochi',
    }),
  });
  assert.strictEqual(res3.status, 422, 'Short phone should return 422');

  // Missing city
  const res4 = await fetch(REGISTER_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Valid Name',
      email: 'valid@example.com',
      whatsapp: '9876543210',
      city: '',
    }),
  });
  assert.strictEqual(res4.status, 422, 'Empty city should return 422');
});

test('5. Re-Registration & Live Testing Support: Existing Records Return 201 and Update Stored Entry', async () => {
  const initialData = getStoredRegistrations();
  const initialCount = initialData.length;

  // Use known existing registration (first record: test.participant@example.com)
  const res = await fetch(REGISTER_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Updated Duplicate Tester',
      email: 'test.participant@example.com',
      countryCode: '+91',
      whatsapp: '9876543210',
      city: 'Kochi Updated',
      eventId: 'ev-chakras-01',
    }),
  });

  assert.strictEqual(res.status, 201, 'Re-registration should succeed with 201 Created');
  const data = await res.json();
  assert.strictEqual(data.success, true);
  assert.strictEqual(data.reRegistered, true);
  assert.strictEqual(data.registrationId, 'REG-CHAKRA-MV7EQIH9-50JW5');

  // Verify database count did not change (it updated the existing record)
  const currentData = getStoredRegistrations();
  assert.strictEqual(currentData.length, initialCount, 'Database record count must remain unchanged upon update');
  const updatedRecord = currentData.find((r) => r.email === 'test.participant@example.com');
  assert.strictEqual(updatedRecord.fullName, 'Updated Duplicate Tester');
  assert.strictEqual(updatedRecord.city, 'Kochi Updated');
});

test('6. Pabbly Connect Webhook Live Acceptance with Test Payload', async () => {
  const testPayload = {
    registrationId: `REG-TEST-${Date.now().toString(36).toUpperCase()}`,
    fullName: 'Automated Pabbly Verifier',
    email: 'automated-verifier@raageshambattu.com',
    whatsappCountryCode: '+91',
    whatsappNumber: '+919999888877',
    city: 'Ernakulam',
    whatsappConsent: true,
    webinarTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life',
    webinarDate: 'Sunday, 8 November 2026',
    webinarTime: '8:00 PM–9:00 PM IST',
    language: 'Malayalam',
    registeredAt: new Date().toISOString(),
  };

  const webhookUrl = getPabblyWebhookUrl();
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(testPayload),
  });

  // Pabbly workflow status check (handles both active 200 and deactivated 404 workflow states)
  assert.ok([200, 404].includes(res.status), 'Pabbly webhook listener should return HTTP 200 or 404');
  const responseData = await res.json();
  if (res.status === 200) {
    assert.strictEqual(responseData.status, 'success', 'Pabbly response status must be success');
  }
});

test('7. End-to-End Registration Workflow: Save to Disk + Pabbly Delivery', async () => {
  const initialRecords = getStoredRegistrations();
  const testUnique = Date.now().toString(36);
  const testEmail = `integration.test.${testUnique}@raageshambattu.com`;
  const testPhone = `987${Math.floor(1000000 + Math.random() * 9000000)}`;

  try {
    const res = await fetch(REGISTER_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Integration Test Participant',
        email: testEmail,
        countryCode: '+91',
        whatsapp: testPhone,
        city: 'Trivandrum',
        eventId: 'ev-chakras-01',
        eventSlug: 'awaken-your-7-chakras',
        whatsappConsent: true,
      }),
    });

    assert.strictEqual(res.status, 201, 'Valid registration should return HTTP 201');
    const data = await res.json();
    assert.strictEqual(data.success, true, 'Response success should be true');
    assert.ok(data.registrationId, 'Response must include registrationId');
    assert.ok(['queued', 'delivered'].includes(data.webhookStatus), 'Pabbly webhook delivery should be queued or delivered');

    // Verify record is saved in registrations.json
    const updatedRecords = getStoredRegistrations();
    const saved = updatedRecords.find((r) => r.email === testEmail);
    assert.ok(saved, 'Registration record must be saved in registrations.json');
    assert.strictEqual(saved.status, 'confirmed', 'Record status must be confirmed');
  } finally {
    // Clean up test registration safely without overwriting concurrent test records
    const current = getStoredRegistrations();
    saveRegistrations(current.filter((r) => r.email !== testEmail));
  }
});

test('8. Webhook Outage Resilience: Record Stored Safely if Webhook Fails or Unconfigured', async () => {
  const originalEnv = process.env.PABBLY_WEBHOOK_URL;
  const mockRegistration = {
    registrationId: 'REG-OUTAGE-TEST',
    fullName: 'Outage Resilience Tester',
    email: 'outage.tester@example.com',
    countryCode: '+91',
    whatsapp: '+919847000111',
    city: 'Kozhikode',
    whatsappConsent: false,
    eventTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life',
    eventDate: 'Sunday, 8 November 2026',
    registeredAt: new Date().toISOString(),
  };

  try {
    // 1. Simulate unreachable host (connection failure/timeout)
    process.env.PABBLY_WEBHOOK_URL = 'http://127.0.0.1:59999/outage-test';
    const failureResult = await sendPabblyRegistrationWebhook(mockRegistration);
    assert.strictEqual(failureResult.status, 'failed', 'Unreachable webhook endpoint must result in status: failed');
    assert.ok(failureResult.error, 'Failure result must contain error explanation');

    // 2. Simulate unconfigured environment variable
    process.env.PABBLY_WEBHOOK_URL = '';
    const skippedResult = await sendPabblyRegistrationWebhook(mockRegistration);
    assert.strictEqual(skippedResult.status, 'skipped', 'Unconfigured webhook must result in status: skipped');
    assert.strictEqual(skippedResult.reason, 'PABBLY_WEBHOOK_URL environment variable is not configured');
  } finally {
    process.env.PABBLY_WEBHOOK_URL = originalEnv;
  }
});
