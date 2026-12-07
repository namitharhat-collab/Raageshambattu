import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = `http://localhost:${process.env.PORT || 3020}`;

test('1. Money Blocks Funnel Routes & Static HTML Verification', async () => {
  // Landing Page
  const resLanding = await fetch(`${BASE_URL}/heal-your-money-blocks`);
  assert.strictEqual(resLanding.status, 200, 'Landing page should return 200 OK');
  const textLanding = await resLanding.text();
  assert.ok(textLanding.includes('Heal Your Money Blocks with Ho\'oponopono & EFT'));
  assert.ok(textLanding.includes('heal-your-money-blocks.jpg'));
  assert.ok(textLanding.includes('money-blocks-modal'));

  // Watch Page
  const resWatch = await fetch(`${BASE_URL}/heal-your-money-blocks/watch`);
  assert.strictEqual(resWatch.status, 200, 'Watch page should return 200 OK');
  const textWatch = await resWatch.text();
  assert.ok(textWatch.includes('ex1xb8t77b'), 'Watch page must embed Wistia player ex1xb8t77b');
  assert.ok(textWatch.includes('data-action="interested"'), 'Watch page must include Interested button');
  assert.ok(textWatch.includes('btn-interested'), 'Watch page must have btn-interested CSS class');
  assert.ok(textWatch.includes('#059669'), 'Watch page must include emerald #059669 background style');
  assert.ok(textWatch.includes('data-action="not-interested"'), 'Watch page must include Not Interested button');

  // Thank You Page
  const resThankYou = await fetch(`${BASE_URL}/heal-your-money-blocks/thank-you`);
  assert.strictEqual(resThankYou.status, 200, 'Thank you page should return 200 OK');
  const textThankYou = await resThankYou.text();
  assert.ok(textThankYou.includes('Thank You for Your Interest!'));
  assert.ok(textThankYou.includes('btn-whatsapp'), 'Thank you page must have btn-whatsapp CSS class');
  assert.ok(textThankYou.includes('#25D366'), 'Thank you page must include WhatsApp #25D366 background style');
  assert.ok(textThankYou.includes('chat.whatsapp.com/LHddIgUiTxlAWpZvc7lr1l'));
});

test('2. Thumbnail Image Asset Resolves Over HTTP with Correct MIME & Status 200', async () => {
  const resImg = await fetch(`${BASE_URL}/assets/Images/heal-your-money-blocks.jpg`);
  assert.strictEqual(resImg.status, 200, 'Thumbnail image must return 200 OK');
  const contentType = resImg.headers.get('content-type');
  assert.ok(contentType.includes('image/jpeg'), 'Content-type must be image/jpeg');
  const buffer = await resImg.arrayBuffer();
  assert.ok(buffer.byteLength > 10000, 'Image file size should be valid');
});

test('3. Money Blocks Lead API Validation & Rejection of Malformed Input', async () => {
  // Test invalid payload (empty fields)
  const resInvalid = await fetch(`${BASE_URL}/api/money-blocks-lead`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName: '', email: 'not-an-email', phone: '123' }),
  });
  assert.strictEqual(resInvalid.status, 422, 'Malformed lead input should return 422 Unprocessable Entity');
  const data = await resInvalid.json();
  assert.strictEqual(data.success, false);
  assert.ok(data.fields.fullName);
  assert.ok(data.fields.email);
  assert.ok(data.fields.phone);
});

test('4. End-to-End Money Blocks Lead Creation & Real-Time Interest Update', async () => {
  const testUnique = Date.now().toString(36);
  const testEmail = `mb.tester.${testUnique}@example.com`;

  // Step 1: Submit lead modal
  const resLead = await fetch(`${BASE_URL}/api/money-blocks-lead`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Money Blocks Automated Tester',
      email: testEmail,
      phone: '9847119988',
      countryCode: '+91',
      city: 'Kochi',
      utm_source: 'automated_test',
    }),
  });

  assert.strictEqual(resLead.status, 201, 'Valid lead should return 201 Created');
  const leadData = await resLead.json();
  assert.strictEqual(leadData.success, true);
  assert.ok(leadData.leadId, 'Lead response must include generated leadId');
  assert.strictEqual(leadData.email, testEmail);

  // Step 2: Update interest to "Interested"
  const resInterest = await fetch(`${BASE_URL}/api/update-lead-interest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      leadId: leadData.leadId,
      email: testEmail,
      interest: 'Interested',
    }),
  });

  assert.strictEqual(resInterest.status, 200, 'Interest update should return 200 OK');
  const interestData = await resInterest.json();
  assert.strictEqual(interestData.success, true);
  assert.strictEqual(interestData.interest, 'Interested');

  // Verify persistence in money_blocks_leads.json
  const leadsFile = path.join(process.cwd(), 'server', 'data', 'money_blocks_leads.json');
  const allLeads = JSON.parse(fs.readFileSync(leadsFile, 'utf8'));
  const found = allLeads.find((l) => l.leadId === leadData.leadId);
  assert.ok(found, 'Lead must exist in local storage');
  assert.strictEqual(found.interest, 'Interested', 'Lead interest status must be updated to Interested');

  // Clean up test entry
  const cleaned = allLeads.filter((l) => l.leadId !== leadData.leadId);
  fs.writeFileSync(leadsFile, JSON.stringify(cleaned, null, 2), 'utf8');
});

test('5. Money Blocks Google Sheet Payload Dispatches to Page 2 Tab', async () => {
  const handlerFile = path.join(process.cwd(), 'server', 'moneyBlocksHandler.js');
  const code = fs.readFileSync(handlerFile, 'utf8');
  assert.ok(
    code.includes("const MONEY_BLOCKS_TAB = process.env.GOOGLE_SHEET_MONEY_BLOCKS_TAB || 'Page 2';"),
    'Must default Money Blocks tab to Page 2'
  );
  assert.ok(
    code.includes('sheetName: MONEY_BLOCKS_TAB'),
    'Must send sheetName: MONEY_BLOCKS_TAB in payload'
  );
  assert.ok(
    code.includes('targetSheet: MONEY_BLOCKS_TAB'),
    'Must send targetSheet: MONEY_BLOCKS_TAB in payload'
  );
});

test('6. Dedicated Money Blocks Webhook URL Configuration Support', async () => {
  const { getMoneyBlocksGoogleSheetWebhookUrl } = await import('../server/moneyBlocksHandler.js');
  
  // Test dedicated URL override
  const originalEnv = process.env.MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL;
  try {
    process.env.MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/DEDICATED_TEST/exec';
    assert.strictEqual(
      getMoneyBlocksGoogleSheetWebhookUrl(),
      'https://script.google.com/macros/s/DEDICATED_TEST/exec',
      'Should use dedicated MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL when present'
    );
  } finally {
    if (originalEnv !== undefined) {
      process.env.MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL = originalEnv;
    } else {
      delete process.env.MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL;
    }
  }
});

test('7. Production .htaccess URL Rewriting Rules for Money Blocks APIs', () => {
  const htaccessPath = path.join(process.cwd(), '.htaccess');
  assert.ok(fs.existsSync(htaccessPath), '.htaccess file must exist in public_html');

  const content = fs.readFileSync(htaccessPath, 'utf8');
  assert.ok(
    content.includes('RewriteRule ^api/money-blocks-lead/?$ /api/money-blocks-lead.php [L,QSA]') ||
    content.includes('RewriteRule ^api/money-blocks-lead/?$ api/money-blocks-lead.php [L,QSA]'),
    '.htaccess must rewrite /api/money-blocks-lead to api/money-blocks-lead.php'
  );
  assert.ok(
    content.includes('RewriteRule ^api/update-lead-interest/?$ /api/update-lead-interest.php [L,QSA]') ||
    content.includes('RewriteRule ^api/update-lead-interest/?$ api/update-lead-interest.php [L,QSA]'),
    '.htaccess must rewrite /api/update-lead-interest to api/update-lead-interest.php'
  );
  assert.ok(
    content.includes('Options -MultiViews'),
    '.htaccess must include Options -MultiViews to prevent mod_negotiation 404s'
  );
  assert.ok(
    content.includes('money_blocks_leads'),
    '.htaccess must protect money_blocks_leads.json from direct public download'
  );
});

test('8. Dual-Protocol Fallback: Direct .php Endpoints Accept Requests', async () => {
  const testEmail = `php.fallback.${Date.now()}@example.com`;

  // Submit directly to .php endpoint
  const resLead = await fetch(`${BASE_URL}/api/money-blocks-lead.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'PHP Fallback Lead',
      email: testEmail,
      phone: '9847112233',
      countryCode: '+91',
      city: 'Calicut',
    }),
  });

  assert.strictEqual(resLead.status, 201, 'Direct .php endpoint must return 201 Created');
  const leadData = await resLead.json();
  assert.strictEqual(leadData.success, true);
  assert.ok(leadData.leadId);

  // Update interest directly to .php endpoint
  const resInterest = await fetch(`${BASE_URL}/api/update-lead-interest.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      leadId: leadData.leadId,
      email: testEmail,
      interest: 'Interested',
    }),
  });

  assert.strictEqual(resInterest.status, 200, 'Direct .php interest endpoint must return 200 OK');
  const interestData = await resInterest.json();
  assert.strictEqual(interestData.success, true);

  // Clean up
  const leadsFile = path.join(process.cwd(), 'server', 'data', 'money_blocks_leads.json');
  if (fs.existsSync(leadsFile)) {
    const allLeads = JSON.parse(fs.readFileSync(leadsFile, 'utf8'));
    const cleaned = allLeads.filter((l) => l.leadId !== leadData.leadId);
    fs.writeFileSync(leadsFile, JSON.stringify(cleaned, null, 2), 'utf8');
  }
});

test('9. Hardened PHP Endpoints Configuration & Error Suppression', () => {
  const leadPhp = fs.readFileSync(path.join(process.cwd(), 'api', 'money-blocks-lead.php'), 'utf8');
  const interestPhp = fs.readFileSync(path.join(process.cwd(), 'api', 'update-lead-interest.php'), 'utf8');

  assert.ok(leadPhp.includes('error_reporting(0);'), 'money-blocks-lead.php must disable error reporting to protect JSON output');
  assert.ok(leadPhp.includes("ini_set('display_errors', '0');"), 'money-blocks-lead.php must hide display errors');
  assert.ok(leadPhp.includes("open_basedir"), 'money-blocks-lead.php must guard CURLOPT_FOLLOWLOCATION with open_basedir');

  assert.ok(interestPhp.includes('error_reporting(0);'), 'update-lead-interest.php must disable error reporting to protect JSON output');
  assert.ok(interestPhp.includes("ini_set('display_errors', '0');"), 'update-lead-interest.php must hide display errors');
  assert.ok(interestPhp.includes("open_basedir"), 'update-lead-interest.php must guard CURLOPT_FOLLOWLOCATION with open_basedir');
});
