import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizePhone, buildPabblyPayload } from '../server/registrationHandler.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANDING_PAGE_HTML = path.join(ROOT_DIR, 'events/awaken-your-7-chakras/index.html');
const THANK_YOU_HTML = path.join(ROOT_DIR, 'events/awaken-your-7-chakras/thank-you/index.html');
const REGISTRATION_JS = path.join(ROOT_DIR, 'js/registration.js');
const ANALYTICS_JS = path.join(ROOT_DIR, 'js/analytics.js');
const THANK_YOU_JS = path.join(ROOT_DIR, 'js/thank-you.js');
const CSS_FILE = path.join(ROOT_DIR, 'css/main.css');

test('Mobile Sprint: 1. CTA Component & Touch Target Audit', () => {
  const html = fs.readFileSync(LANDING_PAGE_HTML, 'utf-8');
  const regJs = fs.readFileSync(REGISTRATION_JS, 'utf-8');

  // Verify all CTA buttons use data-scroll-to="register" and have location tags
  assert.ok(html.includes('data-scroll-to="register"'), 'Missing data-scroll-to attribute');
  assert.ok(html.includes('data-location-tag="subconscious_awareness"'), 'Missing subconscious_awareness location tag');
  assert.ok(html.includes('data-location-tag="curriculum_exploration"'), 'Missing curriculum_exploration location tag');
  assert.ok(html.includes('data-location-tag="sticky_mobile"'), 'Missing sticky_mobile location tag');

  // Verify registration.js implements unified CTA handler with header offset calculation
  assert.ok(regJs.includes('scrollToRegistration'), 'Missing unified scrollToRegistration function');
  assert.ok(regJs.includes('headerHeight'), 'Missing sticky header offset calculation in registration.js');
  assert.ok(regJs.includes('input.focus'), 'Missing auto-focus on first input field');
  assert.ok(regJs.includes('cta_click'), 'Missing cta_click event tracking in CTA handler');
});

test('Mobile Sprint: 2. Mobile Form Input Attributes & Autocomplete', () => {
  const html = fs.readFileSync(LANDING_PAGE_HTML, 'utf-8');

  // Form input accessibility and mobile ergonomics
  assert.ok(html.includes('id="fullName"'), 'Missing fullName input');
  assert.ok(html.includes('autocomplete="name"'), 'Missing autocomplete="name" on fullName');
  assert.ok(html.includes('autocapitalize="words"'), 'Missing autocapitalize="words" on fullName');

  assert.ok(html.includes('id="email"'), 'Missing email input');
  assert.ok(html.includes('autocomplete="email"'), 'Missing autocomplete="email" on email');
  assert.ok(html.includes('inputmode="email"'), 'Missing inputmode="email" on email');

  assert.ok(html.includes('id="whatsapp"'), 'Missing whatsapp input');
  assert.ok(html.includes('autocomplete="tel"'), 'Missing autocomplete="tel" on whatsapp');
  assert.ok(html.includes('inputmode="tel"'), 'Missing inputmode="tel" on whatsapp');

  assert.ok(html.includes('id="city"'), 'Missing city input');
  assert.ok(html.includes('autocomplete="address-level2"'), 'Missing autocomplete="address-level2" on city');

  // Minimum touch target sizes
  assert.ok(html.includes('min-h-[48px]'), 'Missing min-h-[48px] touch targets on form fields');
});

test('Mobile Sprint: 3. Android WebView Bridge Error Guard', () => {
  const landingHtml = fs.readFileSync(LANDING_PAGE_HTML, 'utf-8');
  const thankYouHtml = fs.readFileSync(THANK_YOU_HTML, 'utf-8');

  // Check safe postMessage polyfill / error guard in both pages
  for (const pageHtml of [landingHtml, thankYouHtml]) {
    assert.ok(pageHtml.includes('Java object is gone'), 'Missing Java object is gone error guard');
    assert.ok(pageHtml.includes('Error invoking postMessage'), 'Missing Error invoking postMessage error guard');
    assert.ok(pageHtml.includes('Script error.'), 'Missing Script error guard');
    assert.ok(pageHtml.includes('window.postMessage'), 'Missing window.postMessage protective wrapper');
  }
});

test('Mobile Sprint: 4. Page Speed & LCP Asset Optimization', () => {
  const html = fs.readFileSync(LANDING_PAGE_HTML, 'utf-8');

  // Preload hero banner for mobile LCP
  assert.ok(
    html.includes('<link rel="preload" as="image" href="/images/events/chakra-webinar-banner.png" fetchpriority="high"'),
    'Missing high-priority preload for hero banner'
  );

  // Eager loading and fetchpriority on hero images
  assert.ok(
    html.includes('fetchpriority="high" decoding="async" src="/images/events/chakra-webinar-banner.png"'),
    'Missing high-priority decoding on hero banner img'
  );
  assert.ok(
    html.includes('fetchpriority="high" decoding="async" src="/images/events/chakra-webinar-event.webp"'),
    'Missing high-priority decoding on hero artwork img'
  );
});

test('Mobile Sprint: 5. UTM Parameter Extraction, Storage & Persistence', () => {
  const analyticsJs = fs.readFileSync(ANALYTICS_JS, 'utf-8');
  const regJs = fs.readFileSync(REGISTRATION_JS, 'utf-8');
  const thankYouJs = fs.readFileSync(THANK_YOU_JS, 'utf-8');

  // Verify UTM extraction & append helpers
  assert.ok(analyticsJs.includes('getUtmParameters'), 'Missing getUtmParameters in analytics.js');
  assert.ok(analyticsJs.includes('appendUtmToUrl'), 'Missing appendUtmToUrl in analytics.js');
  assert.ok(analyticsJs.includes('webinar_utm_params'), 'Missing webinar_utm_params sessionStorage key');

  // Verify registration payload and thank-you redirect retain UTMs
  assert.ok(regJs.includes('appendUtmToUrl'), 'Missing appendUtmToUrl in registration.js');
  assert.ok(thankYouJs.includes('getUtmParameters'), 'Missing getUtmParameters in thank-you.js');

  // Verify Pabbly payload constructor handles UTM fields
  const mockRegWithUtm = {
    registrationId: 'REG-CHAKRA-UTM-TEST',
    fullName: 'UTM Tester',
    email: 'utm@example.com',
    countryCode: '+91',
    whatsapp: '+919876543210',
    city: 'Kochi',
    whatsappConsent: true,
    utmSource: 'facebook_ads',
    utmMedium: 'cpc',
    utmCampaign: 'oct_launch',
  };
  const pabblyPayload = buildPabblyPayload(mockRegWithUtm);
  assert.strictEqual(pabblyPayload.utmSource, 'facebook_ads');
  assert.strictEqual(pabblyPayload.utmMedium, 'cpc');
  assert.strictEqual(pabblyPayload.utmCampaign, 'oct_launch');
});

test('Mobile Sprint: 6. Unified Conversion & Funnel Event Architecture', () => {
  const analyticsJs = fs.readFileSync(ANALYTICS_JS, 'utf-8');
  const regJs = fs.readFileSync(REGISTRATION_JS, 'utf-8');
  const thankYouJs = fs.readFileSync(THANK_YOU_JS, 'utf-8');

  // Check required events in analytics.js & registration.js
  const requiredEvents = [
    'landing_view',
    'cta_click',
    'form_start',
    'form_submit',
    'registration_success',
    'registration_error',
    'thankyou_view',
    'whatsapp_click',
  ];

  for (const ev of requiredEvents) {
    const found = analyticsJs.includes(ev) || regJs.includes(ev) || thankYouJs.includes(ev);
    assert.ok(found, `Missing event definition/trigger for: ${ev}`);
  }

  // Meta Pixel CompleteRegistration on confirmed registration_success
  assert.ok(analyticsJs.includes('CompleteRegistration'), 'Missing Meta Pixel CompleteRegistration mapping');
});

test('Mobile Sprint: 7. Duplicate Submission Prevention & Button Locking', () => {
  const regJs = fs.readFileSync(REGISTRATION_JS, 'utf-8');

  // Frontend synchronous lock and loading state
  assert.ok(regJs.includes('isSubmitting'), 'Missing isSubmitting lock flag');
  assert.ok(regJs.includes('submitBtn.disabled = true'), 'Missing submitBtn.disabled');
  assert.ok(regJs.includes('CONFIRMING REGISTRATION...'), 'Missing CONFIRMING REGISTRATION... loading state');
  assert.ok(regJs.includes('registration_duplicate'), 'Missing registration_duplicate event handler');
});

test('Mobile Sprint: 8. Mobile CSS & Tap Optimization', () => {
  const css = fs.readFileSync(CSS_FILE, 'utf-8');

  assert.ok(css.includes('overflow-x: hidden'), 'Missing overflow-x: hidden rule');
  assert.ok(css.includes('-webkit-tap-highlight-color: transparent'), 'Missing tap highlight elimination');
  assert.ok(css.includes('touch-action: manipulation'), 'Missing touch-action: manipulation');
});
