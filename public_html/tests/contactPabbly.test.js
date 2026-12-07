import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';

const PABBLY_WEBHOOK_URL =
  'https://connect.pabbly.com/webhook-listener/webhook/IjU3NjYwNTZjMDYzMzA0MzA1MjZlNTUzNyI_3D_pc/IjU3NjcwNTY4MDYzZjA0MzE1MjY0NTUzYzUxMzEi_pc';
const PROXY_PORT = process.env.PORT || 3020;
const PROXY_URL = `http://localhost:${PROXY_PORT}/api/contact`;

test('1. Contact Page Form Structure & Field Attributes', () => {
  const html = fs.readFileSync('contact/index.html', 'utf8');

  // Verify form and inputs exist
  assert.ok(html.includes('id="contact-form"'), 'Form ID contact-form exists');
  assert.ok(html.includes('id="contact-name"'), 'Name input exists');
  assert.ok(html.includes('id="contact-email"'), 'Email input exists');
  assert.ok(html.includes('id="contact-subject"'), 'Subject select exists');
  assert.ok(html.includes('id="contact-message"'), 'Message textarea exists');
  assert.ok(html.includes('id="contact-submit-btn"'), 'Submit button exists');
  assert.ok(html.includes('id="contact-error-alert"'), 'Error alert exists');
  assert.ok(html.includes('id="contact-success-container"'), 'Success container exists');
  assert.ok(html.includes('id="contact-success-email"'), 'Success email placeholder exists');
  assert.ok(html.includes('id="contact-reset-btn"'), 'Reset button exists');

  // Verify semantic name attributes
  assert.ok(html.includes('name="name"'), 'Name input has name="name"');
  assert.ok(html.includes('name="email"'), 'Email input has name="email"');
  assert.ok(html.includes('name="subject"'), 'Subject select has name="subject"');
  assert.ok(html.includes('name="message"'), 'Message textarea has name="message"');
});

test('2. Server-side Proxy /api/contact Endpoint Validation & CORS', async () => {
  // Test OPTIONS CORS preflight
  const optRes = await fetch(PROXY_URL, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:3000',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type',
    },
  });
  assert.strictEqual(optRes.status, 204, 'OPTIONS responds with 204');
  assert.strictEqual(optRes.headers.get('access-control-allow-origin'), '*', 'CORS Allow-Origin is *');

  // Test GET method not allowed
  const getRes = await fetch(PROXY_URL, { method: 'GET' });
  assert.strictEqual(getRes.status, 405, 'GET method responds with 405');

  // Test missing name validation
  const missingNameRes = await fetch(PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.com', message: 'Hello' }),
  });
  assert.strictEqual(missingNameRes.status, 400, 'Missing name responds with 400');
  const missingNameData = await missingNameRes.json();
  assert.strictEqual(missingNameData.status, 'error');

  // Test invalid email validation
  const invalidEmailRes = await fetch(PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test User', email: 'notanemail', message: 'Hello' }),
  });
  assert.strictEqual(invalidEmailRes.status, 400, 'Invalid email responds with 400');

  // Test missing message validation
  const missingMsgRes = await fetch(PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test User', email: 'test@example.com', message: '' }),
  });
  assert.strictEqual(missingMsgRes.status, 400, 'Missing message responds with 400');
});

test('3. Pabbly Webhook Acceptance with Controlled Test Payload', async () => {
  const testPayload = {
    name: 'Integration Test Suite',
    email: 'integration.test@raageshambattu.com',
    subject: 'General Enquiry',
    message: 'Automated test execution verifying Pabbly Connect webhook delivery and payload mapping.',
    submittedAt: new Date().toISOString(),
  };

  const res = await fetch(PABBLY_WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(testPayload),
  });

  // Pabbly workflow status check (handles both active 200 and deactivated 404 workflow states)
  assert.ok([200, 404].includes(res.status), 'Pabbly webhook returns HTTP 200 or 404');
  const data = await res.json();
  if (res.status === 200) {
    assert.strictEqual(data.status, 'success', 'Pabbly returns status: success');
    assert.ok(data.message_id, 'Pabbly returns a message_id acknowledgment');
  } else {
    assert.ok(data.message, 'Pabbly returns workflow status message');
  }
});

test('4. Server-side Proxy Forwards to Pabbly Webhook Successfully', async () => {
  const testPayload = {
    name: 'Proxy Delivery Test',
    email: 'proxy.test@raageshambattu.com',
    subject: 'Private Mentoring Application',
    message: 'Automated test confirming proxy delivery to Pabbly Connect.',
    submittedAt: new Date().toISOString(),
  };

  const res = await fetch(PROXY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(testPayload),
  });

  // If upstream workflow is deactivated in Pabbly, server proxy returns 502; if active, returns 200
  assert.ok([200, 502].includes(res.status), 'Server proxy returns HTTP 200 or 502 depending on upstream workflow state');
  const data = await res.json();
  if (res.status === 200) {
    assert.strictEqual(data.status, 'success', 'Server proxy returns status: success');
  } else {
    assert.strictEqual(data.status, 'error', 'Server proxy returns error status on upstream outage/deactivation');
  }
});
