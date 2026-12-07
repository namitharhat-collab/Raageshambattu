import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();

const HTML_PAGES = [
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

const EXPECTED_PIXEL_ID = '1420805400120525';
const EXPECTED_CLARITY_ID = 'yxjyf7fekj';

test('1. Meta Pixel & Microsoft Clarity Site-Wide Integration', async (t) => {
  for (const pageRelPath of HTML_PAGES) {
    const fullPath = path.join(ROOT_DIR, pageRelPath);
    await t.test(`Page ${pageRelPath} has correct Meta Pixel & Clarity configuration`, () => {
      assert.ok(fs.existsSync(fullPath), `File does not exist: ${fullPath}`);
      const content = fs.readFileSync(fullPath, 'utf-8');

      // 1. Verify placed inside <head>
      const headCloseIndex = content.indexOf('</head>');
      assert.ok(headCloseIndex > -1, `Missing </head> in ${pageRelPath}`);

      const metaPixelIndex = content.indexOf('<!-- Meta Pixel Code -->');
      assert.ok(metaPixelIndex > -1, `Missing Meta Pixel block in ${pageRelPath}`);
      assert.ok(metaPixelIndex < headCloseIndex, `Meta Pixel must be inside <head> in ${pageRelPath}`);

      const clarityIndex = content.indexOf('<!-- Microsoft Clarity -->');
      assert.ok(clarityIndex > -1, `Missing Clarity block in ${pageRelPath}`);
      assert.ok(clarityIndex < headCloseIndex, `Clarity must be inside <head> in ${pageRelPath}`);

      // 2. Meta Pixel verification
      assert.ok(
        content.includes(`fbq('init', '${EXPECTED_PIXEL_ID}');`),
        `Missing fbq('init', '${EXPECTED_PIXEL_ID}') in ${pageRelPath}`
      );
      assert.ok(
        content.includes("fbq('track', 'PageView');"),
        `Missing fbq('track', 'PageView') in ${pageRelPath}`
      );
      assert.ok(
        content.includes(`https://www.facebook.com/tr?id=${EXPECTED_PIXEL_ID}&ev=PageView&noscript=1`),
        `Missing noscript fallback pixel in ${pageRelPath}`
      );

      // Verify pixel initialized only once
      const pixelInitCount = (content.match(new RegExp(`fbq\\('init',\\s*'${EXPECTED_PIXEL_ID}'\\)`, 'g')) || []).length;
      assert.strictEqual(pixelInitCount, 1, `Meta Pixel should be initialized exactly once in ${pageRelPath}`);

      // 3. Microsoft Clarity verification
      assert.ok(
        content.includes(`"clarity", "script", "${EXPECTED_CLARITY_ID}"`),
        `Missing Clarity initialization with project ID ${EXPECTED_CLARITY_ID} in ${pageRelPath}`
      );

      // Verify clarity initialized only once
      const clarityCount = (content.match(new RegExp(`"${EXPECTED_CLARITY_ID}"`, 'g')) || []).length;
      assert.strictEqual(clarityCount, 1, `Clarity should be initialized exactly once in ${pageRelPath}`);
    });
  }
});

test('2. Analytics Utility Client-Side Route Tracking & Deduplication', async (t) => {
  const analyticsPath = path.join(ROOT_DIR, 'js/analytics.js');
  const mainPath = path.join(ROOT_DIR, 'js/main.js');

  await t.test('analytics.js exports trackPageView and initRouteTracking', () => {
    const analyticsContent = fs.readFileSync(analyticsPath, 'utf-8');
    assert.ok(analyticsContent.includes('export function trackPageView('));
    assert.ok(analyticsContent.includes('export function initRouteTracking('));
    assert.ok(analyticsContent.includes("window.fbq('track', 'PageView')"));
    assert.ok(analyticsContent.includes('currentPath === lastTrackedPath'));
  });

  await t.test('main.js imports and invokes initRouteTracking', () => {
    const mainContent = fs.readFileSync(mainPath, 'utf-8');
    assert.ok(mainContent.includes("import { initRouteTracking } from './analytics.js';"));
    assert.ok(mainContent.includes('initRouteTracking();'));
  });
});
