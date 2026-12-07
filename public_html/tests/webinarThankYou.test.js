import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const THANK_YOU_HTML = path.join(ROOT_DIR, 'events/awaken-your-7-chakras/thank-you/index.html');
const THANK_YOU_JS = path.join(ROOT_DIR, 'js/thank-you.js');
const MAIN_CSS = path.join(ROOT_DIR, 'css/main.css');

test('Webinar Thank-You Page Integration: WhatsApp Community & Zoom Credentials', async (t) => {
  const html = fs.readFileSync(THANK_YOU_HTML, 'utf-8');
  const js = fs.readFileSync(THANK_YOU_JS, 'utf-8');
  const css = fs.readFileSync(MAIN_CSS, 'utf-8');

  const EXPECTED_WHATSAPP_URL = 'https://chat.whatsapp.com/IpsJgTRPyHwJo3NLryG04L';
  const EXPECTED_ZOOM_URL = 'https://zoom.us/meeting/register/v_kvzLfUR3qodutZTcVhrQ';
  const EXPECTED_MEETING_ID = '939 7419 2273';
  const EXPECTED_PASSCODE = '442293';

  await t.test('1. WhatsApp Community Link is correctly wired with security attributes', () => {
    assert.ok(html.includes(EXPECTED_WHATSAPP_URL), 'HTML must contain WhatsApp community URL');
    assert.ok(html.includes('id="btn-join-whatsapp"'), 'HTML must have WhatsApp button with id btn-join-whatsapp');
    assert.ok(html.includes('target="_blank"'), 'WhatsApp link must open in new tab');
    assert.ok(html.includes('rel="noopener noreferrer"'), 'WhatsApp link must have security rel attributes');
    assert.ok(js.includes(EXPECTED_WHATSAPP_URL), 'JS must include WhatsApp community URL');
  });

  await t.test('2. Zoom Pre-Registration Link is correctly wired with security attributes', () => {
    assert.ok(html.includes(EXPECTED_ZOOM_URL), 'HTML must contain Zoom registration URL');
    assert.ok(html.includes('id="btn-register-zoom"'), 'HTML must have Zoom button with id btn-register-zoom');
    assert.ok(js.includes(EXPECTED_ZOOM_URL), 'JS must include Zoom registration URL');
  });

  await t.test('3. Meeting ID and Passcode credentials and copy buttons are present', () => {
    assert.ok(html.includes(EXPECTED_MEETING_ID), 'HTML must display Meeting ID 939 7419 2273');
    assert.ok(html.includes(EXPECTED_PASSCODE), 'HTML must display Passcode 442293');
    assert.ok(html.includes('id="btn-copy-meeting-id"'), 'HTML must have copy button for Meeting ID');
    assert.ok(html.includes('id="btn-copy-passcode"'), 'HTML must have copy button for Passcode');
    assert.ok(js.includes(EXPECTED_MEETING_ID), 'JS must configure Meeting ID for copying');
    assert.ok(js.includes(EXPECTED_PASSCODE), 'JS must configure Passcode for copying');
    assert.ok(js.includes('setupCopyButton'), 'JS must implement copy button handler');
  });

  await t.test('4. Calendar generators include Zoom credentials and WhatsApp community link', () => {
    assert.ok(js.includes('Zoom Registration:'), 'Calendar description must mention Zoom Registration');
    assert.ok(js.includes('Meeting ID:'), 'Calendar description must include Meeting ID');
    assert.ok(js.includes('Passcode:'), 'Calendar description must include Passcode');
    assert.ok(js.includes('WhatsApp VIP Community:'), 'Calendar description must include WhatsApp link');
  });

  await t.test('5. Stylesheet contains custom action classes for WhatsApp and Zoom buttons', () => {
    assert.ok(css.includes('.btn-whatsapp'), 'CSS must define .btn-whatsapp');
    assert.ok(css.includes('.btn-zoom'), 'CSS must define .btn-zoom');
    assert.ok(css.includes('.copy-credential-btn'), 'CSS must define .copy-credential-btn');
    assert.ok(css.includes('.copy-credential-btn.is-copied'), 'CSS must define .copy-credential-btn.is-copied');
  });

  await t.test('6. First Screen Mobile CTAs are present with proper target links', () => {
    assert.ok(html.includes('id="btn-join-whatsapp-top"'), 'HTML must have top WhatsApp button for mobile first-screen');
    assert.ok(html.includes('id="btn-register-zoom-top"'), 'HTML must have top Zoom button for mobile first-screen');
    assert.ok(js.includes('btn-join-whatsapp-top'), 'JS must attach tracking to top WhatsApp button');
    assert.ok(js.includes('btn-register-zoom-top'), 'JS must attach tracking to top Zoom button');
  });

  await t.test('7. 10-Second Auto-Redirect Banner and Timer Logic are implemented', () => {
    assert.ok(html.includes('id="zoom-redirect-banner"'), 'HTML must contain auto-redirect banner');
    assert.ok(html.includes('id="zoom-redirect-countdown"'), 'HTML must contain countdown timer span');
    assert.ok(html.includes('id="btn-cancel-redirect"'), 'HTML must contain cancel/stay-on-page button');
    assert.ok(html.includes('id="btn-redirect-now"'), 'HTML must contain immediate redirect link');
    assert.ok(js.includes('10000'), 'JS must configure 10000ms timeout for redirect');
    assert.ok(js.includes('redirectSecondsRemaining = 10'), 'JS must initialize 10 second countdown');
    assert.ok(js.includes('cancelAutoRedirect'), 'JS must implement cancelAutoRedirect function');
    assert.ok(js.includes('zoom_auto_redirect'), 'JS must track zoom_auto_redirect event');
  });
});
