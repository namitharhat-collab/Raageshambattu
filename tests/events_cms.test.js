import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getStoredRegistrations, saveRegistrations } from '../server/registrationHandler.js';

const TEST_PORT = process.env.PORT || 3020;
const BASE_URL = `http://localhost:${TEST_PORT}`;
const ROOT_DIR = process.cwd();

// Load .env admin credentials for authenticated test calls
function readAdminCredentials() {
  const envPath = path.join(ROOT_DIR, '.env');
  const map = {};
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .forEach((line) => {
        const t = line.trim();
        if (!t || t.startsWith('#') || !t.includes('=')) return;
        const idx = t.indexOf('=');
        map[t.slice(0, idx).trim()] = t.slice(idx + 1).trim();
      });
  }
  return {
    username: map.EVENTS_ADMIN_USER || process.env.EVENTS_ADMIN_USER || 'admin',
    password: map.EVENTS_ADMIN_PASSWORD || process.env.EVENTS_ADMIN_PASSWORD || '',
  };
}

let sessionCookie = '';
const testSlug = `cms-test-event-${Date.now().toString(36)}`;
let createdId = '';
let duplicatedId = '';
let uploadedFileRel = '';

test('Events CMS 1: Admin Page Accessibility & Sensitive Store Shielding', async () => {
  const adminRes = await fetch(`${BASE_URL}/events/admin`);
  assert.strictEqual(adminRes.status, 200, 'Admin dashboard HTML must serve 200');
  const html = await adminRes.text();
  assert.ok(html.includes('Events Management Studio'));
  assert.ok(html.includes('noindex, nofollow'));

  const dataRes = await fetch(`${BASE_URL}/server/data/events.json`);
  assert.strictEqual(dataRes.status, 404, 'events.json must be shielded from direct HTTP access');
});

test('Events CMS 2: Unauthenticated Admin Requests Are Blocked (401)', async () => {
  const resList = await fetch(`${BASE_URL}/api/events-admin/events`);
  assert.strictEqual(resList.status, 401);

  const resPreview = await fetch(`${BASE_URL}/events/preview/hooponopono-eft-healing`);
  assert.strictEqual(resPreview.status, 401);

  const resBadLogin = await fetch(`${BASE_URL}/api/events-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'wrong-password-123' }),
  });
  assert.strictEqual(resBadLogin.status, 401);
});

test('Events CMS 3: Admin Authentication & Session Cookie', async () => {
  const creds = readAdminCredentials();
  assert.ok(creds.password, 'EVENTS_ADMIN_PASSWORD must be configured in .env');

  const res = await fetch(`${BASE_URL}/api/events-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(creds),
  });
  assert.strictEqual(res.status, 200);
  const setCookie = res.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('ra_events_admin_session='), 'Must set signed session cookie');
  assert.ok(setCookie.includes('HttpOnly'), 'Cookie must be HttpOnly');
  sessionCookie = setCookie.split(';')[0];

  const sessRes = await fetch(`${BASE_URL}/api/events-admin/session`, {
    headers: { Cookie: sessionCookie },
  });
  const sessData = await sessRes.json();
  assert.strictEqual(sessData.authenticated, true);
});

test('Events CMS 4: JSON Validation & Duplicate Slug Prevention', async () => {
  // Invalid payload
  const badRes = await fetch(`${BASE_URL}/api/events-admin/validate-json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ event: { title: 'Hi', slug: 'admin', status: 'invalid' } }),
  });
  assert.strictEqual(badRes.status, 422);
  const badData = await badRes.json();
  assert.strictEqual(badData.valid, false);
  assert.ok(badData.errors.title);
  assert.ok(badData.errors.slug);
  assert.ok(badData.errors.status);

  // Duplicate slug check against existing hooponopono-eft-healing
  const dupRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({
      title: 'Duplicate Slug Attempt',
      slug: 'hooponopono-eft-healing',
      description: 'Attempting to reuse an existing slug should fail with 409.',
      dateDisplay: 'Sunday, 27 December 2026',
      timeDisplay: '8:00 PM–9:00 PM',
      status: 'draft',
    }),
  });
  assert.strictEqual(dupRes.status, 409);
});

test('Events CMS 5: Image Upload Validation & Serving', async () => {
  const badImg = await fetch(`${BASE_URL}/api/events-admin/upload-image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ filename: 'bad.txt', dataUrl: 'data:text/plain;base64,SGVsbG8=' }),
  });
  assert.strictEqual(badImg.status, 422);

  // 1x1 transparent PNG
  const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const goodImg = await fetch(`${BASE_URL}/api/events-admin/upload-image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({ filename: 'test-banner.png', dataUrl: `data:image/png;base64,${pngB64}` }),
  });
  assert.strictEqual(goodImg.status, 201);
  const imgData = await goodImg.json();
  assert.ok(imgData.url.startsWith('/images/events/uploads/'));
  uploadedFileRel = imgData.url.replace(/^\//, '');

  const fetchImg = await fetch(`${BASE_URL}${imgData.url}`);
  assert.strictEqual(fetchImg.status, 200);
  assert.strictEqual(fetchImg.headers.get('content-type'), 'image/png');
});

test('Events CMS 6: Create Draft -> Preview -> Publish -> Registration -> Complete -> Duplicate -> Delete', async () => {
  try {
    // 1. Create Draft Event
    const createPayload = {
      title: 'Dynamic CMS Masterclass Test',
      slug: testSlug,
      status: 'draft',
      featured: false,
      headline: 'Unlock Inner Clarity Through Guided Practice',
      subtitle: '90-Minute Dynamic Test Session',
      description: 'A comprehensive test event validating dynamic rendering, registration, Zoom credentials, and SEO.',
      bannerImage: `/${uploadedFileRel}`,
      cardImage: '/images/events/hooponopono-webinar-event.webp',
      dateDisplay: 'Sunday, 27 December 2026',
      dateShort: '27 Dec 2026',
      timeDisplay: '8:00 PM–9:30 PM',
      timeShort: '8:00–9:30 PM',
      duration: '90 Minutes',
      timezone: 'IST',
      language: 'English',
      format: 'Live Online Webinar',
      startDateISO: '2026-12-27T20:00:00+05:30',
      endDateISO: '2026-12-27T21:30:00+05:30',
      price: { amount: 499, currency: 'INR', label: '₹499' },
      benefits: [{ title: 'Deep Clarity', description: 'Practical tools for everyday focus.' }],
      topics: [{ title: 'Module 1: Subconscious Reprogramming', description: 'Understanding core patterns.' }],
      testimonials: [{ theme: 'Peace', headline: 'Transformative', quote: 'Truly life changing.', participant: 'Anjali' }],
      faqs: [{ question: 'Will a recording be shared?', answer: 'Yes, for 48 hours.' }],
      zoom: {
        registrationUrl: 'https://zoom.us/meeting/register/test-dynamic',
        meetingId: '111 2222 3333',
        passcode: '998877',
        whatsappCommunityUrl: 'https://chat.whatsapp.com/test-dynamic',
        autoRedirectSeconds: 10,
      },
      registrationForm: {
        heading: 'Reserve Your Seat',
        submitButtonText: 'Complete Registration',
        targetSheet: 'Dynamic Test Sheet',
      },
    };

    const createRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(createPayload),
    });
    assert.strictEqual(createRes.status, 201);
    const created = (await createRes.json()).event;
    createdId = created.id;
    assert.strictEqual(created.slug, testSlug);
    assert.strictEqual(created.status, 'draft');

    // Draft must NOT be publicly accessible
    const draftPublicRes = await fetch(`${BASE_URL}/events/${testSlug}`);
    assert.strictEqual(draftPublicRes.status, 404, 'Draft event must return 404 publicly');

    // Draft MUST be previewable by authenticated admin
    const previewRes = await fetch(`${BASE_URL}/events/preview/${testSlug}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(previewRes.status, 200);
    const previewHtml = await previewRes.text();
    assert.ok(previewHtml.includes('PREVIEW MODE (DRAFT)'));
    assert.ok(previewHtml.includes('Unlock Inner Clarity Through Guided Practice'));
    assert.ok(previewHtml.includes('₹499'));

    // 2. Publish Event
    const pubRes = await fetch(`${BASE_URL}/api/events-admin/events/${createdId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ status: 'published' }),
    });
    assert.strictEqual(pubRes.status, 200);

    // Public listing & event page must now resolve 200 with full SEO & pixels
    const liveRes = await fetch(`${BASE_URL}/events/${testSlug}`);
    assert.strictEqual(liveRes.status, 200);
    const liveHtml = await liveRes.text();
    assert.ok(liveHtml.includes('1420805400120525'), 'Must include Primary Meta Pixel');
    assert.ok(liveHtml.includes('1591873138545564'), 'Must include Secondary Meta Pixel');
    assert.ok(liveHtml.includes('yxjyf7fekj'), 'Must include Clarity');
    assert.ok(liveHtml.includes('"@type": "Event"'), 'Must include Schema.org Event');
    assert.ok(liveHtml.includes('Module 1: Subconscious Reprogramming'));
    assert.ok(liveHtml.includes('Will a recording be shared?'));

    const tyRes = await fetch(`${BASE_URL}/events/${testSlug}/thank-you`);
    assert.strictEqual(tyRes.status, 200);
    const tyHtml = await tyRes.text();
    assert.ok(tyHtml.includes('111 2222 3333'));
    assert.ok(tyHtml.includes('998877'));
    assert.ok(tyHtml.includes('btn-join-whatsapp-top'), 'Must include mobile Step 1 WhatsApp CTA bar');
    assert.ok(tyHtml.includes('btn-register-zoom-top'), 'Must include mobile Step 2 Zoom CTA bar');
    assert.ok(tyHtml.includes('btn-copy-meeting-id'), 'Must include 1-click Meeting ID copy button');
    assert.ok(tyHtml.includes('btn-copy-passcode'), 'Must include 1-click Passcode copy button');
    assert.ok(tyHtml.includes('WHAT HAPPENS NEXT'), 'Must include What Happens Next checklist');
    assert.ok(tyHtml.includes('calendar.google.com/calendar/render'), 'Must pre-render dynamic Google Calendar link');
    assert.ok(!tyHtml.includes('LHddIgUiTxlAWpZvc7lr1l') && !tyHtml.includes('939 7419 2273'), 'Must never hardcode Hooponopono URLs or credentials');

    const listingRes = await fetch(`${BASE_URL}/events`);
    const listingHtml = await listingRes.text();
    assert.ok(listingHtml.includes(`/events/${testSlug}`), 'Published event must appear on /events');

    // 3. Test Dynamic Event Registration Integration
    const regEmail = `dyn.test.${Date.now()}@example.com`;
    const regRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Test Dynamic Attendee',
        email: regEmail,
        whatsapp: '9847001122',
        countryCode: '+91',
        city: 'Kochi',
        eventId: createdId,
        eventSlug: testSlug,
        whatsappConsent: true,
      }),
    });
    assert.strictEqual(regRes.status, 201);
    const regData = await regRes.json();
    assert.ok(regData.registrationId.startsWith('REG-EVENT-'));
    assert.strictEqual(regData.eventTitle, 'Dynamic CMS Masterclass Test');

    // Clean up test registration & auto-captured lead
    const regs = getStoredRegistrations();
    saveRegistrations(regs.filter((r) => r.email !== regEmail));
    const capLeadsRes = await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${encodeURIComponent(createdId)}`, {
      headers: { Cookie: sessionCookie },
    });
    if (capLeadsRes.ok) {
      const capIds = ((await capLeadsRes.json()).leads || []).map((l) => l.id);
      if (capIds.length) {
        await fetch(`${BASE_URL}/api/events-admin/leads/bulk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
          body: JSON.stringify({ ids: capIds, action: 'delete' }),
        });
      }
    }

    // 4. Mark Completed
    const compRes = await fetch(`${BASE_URL}/api/events-admin/events/${createdId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.strictEqual(compRes.status, 200);
    const compHtml = await (await fetch(`${BASE_URL}/events/${testSlug}`)).text();
    assert.ok(compHtml.includes('This Live Event Has Concluded'));

    const listingCompletedHtml = await (await fetch(`${BASE_URL}/events`)).text();
    assert.ok(listingCompletedHtml.includes('Completed Sessions'), 'Listing must show Completed Sessions section');
    assert.ok(listingCompletedHtml.includes('Frequently Asked Questions About Live Sessions'), 'Listing must include FAQ accordion');

    const closedReg = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Test Closed',
        email: 'closed.test@example.com',
        whatsapp: '9847001199',
        countryCode: '+91',
        city: 'Kochi',
        eventId: createdId,
        eventSlug: testSlug,
      }),
    });
    assert.strictEqual(closedReg.status, 400);

    // 5. Duplicate Event
    const cloneRes = await fetch(`${BASE_URL}/api/events-admin/events/${createdId}/duplicate`, {
      method: 'POST',
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(cloneRes.status, 201);
    const cloneData = (await cloneRes.json()).event;
    duplicatedId = cloneData.id;
    assert.ok(cloneData.slug.startsWith(`${testSlug}-copy`));
    assert.strictEqual(cloneData.status, 'draft');
  } finally {
    // Clean up created & duplicated test events + uploaded test image
    if (duplicatedId) {
      await fetch(`${BASE_URL}/api/events-admin/events/${duplicatedId}`, {
        method: 'DELETE',
        headers: { Cookie: sessionCookie },
      });
    }
    if (createdId) {
      await fetch(`${BASE_URL}/api/events-admin/events/${createdId}`, {
        method: 'DELETE',
        headers: { Cookie: sessionCookie },
      });
    }
    if (uploadedFileRel) {
      const absImg = path.join(ROOT_DIR, uploadedFileRel);
      if (fs.existsSync(absImg)) fs.unlinkSync(absImg);
    }
  }
});

test('Events CRM 7: Lead Endpoints Require Auth & Store Is Shielded', async () => {
  const unauthLeads = await fetch(`${BASE_URL}/api/events-admin/leads`);
  assert.strictEqual(unauthLeads.status, 401);

  const unauthAnalytics = await fetch(`${BASE_URL}/api/events-admin/analytics`);
  assert.strictEqual(unauthAnalytics.status, 401);

  const shielded = await fetch(`${BASE_URL}/server/data/event_leads.json`);
  assert.strictEqual(shielded.status, 404);
});

test('Events CRM 8: Auto-Capture, Custom Fields, UTM, Statuses, Duplicates, Bulk, Export & Analytics', async () => {
  const crmEventSlug = `crm-analytics-ev-${Date.now().toString(36)}`;
  let crmEventId = '';
  const createdLeadIds = [];
  const regEmails = [];

  try {
    // 1. Create a paid event with custom registration field
    const evRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        title: 'CRM Paid Workshop Test',
        slug: crmEventSlug,
        status: 'published',
        description: 'Testing automatic CRM lead capture, custom fields, and event analytics.',
        dateDisplay: 'Sunday, 27 December 2026',
        timeDisplay: '8:00 PM–9:30 PM',
        price: { amount: 999, currency: 'INR', label: '₹999' },
        registrationForm: {
          customFields: [{ label: 'Profession', type: 'text', required: true }],
        },
      }),
    });
    assert.strictEqual(evRes.status, 201);
    crmEventId = (await evRes.json()).event.id;

    // Verify rendered event page includes custom field
    const evHtml = await (await fetch(`${BASE_URL}/events/${crmEventSlug}`)).text();
    assert.ok(evHtml.includes('data-custom-field="profession"'), 'Rendered page must include custom field');

    // 2. Register an attendee via /api/register-webinar with UTM + customFields
    const email1 = `crm.lead1.${Date.now()}@example.com`;
    regEmails.push(email1);
    const reg1 = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Meera Menon',
        email: email1,
        whatsapp: '9847112233',
        countryCode: '+91',
        city: 'Kochi',
        eventId: crmEventId,
        eventSlug: crmEventSlug,
        utm_source: 'meta_ads',
        utm_medium: 'paid_social',
        utm_campaign: 'december_launch',
        customFields: { profession: 'Architect' },
      }),
    });
    assert.strictEqual(reg1.status, 201);

    // 3. Add a second manual lead with the same phone to verify duplicate detection
    const email2 = `crm.lead2.${Date.now()}@example.com`;
    const manRes = await fetch(`${BASE_URL}/api/events-admin/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        fullName: '=Meera Duplicate',
        email: email2,
        phone: '+919847112233',
        city: 'Kochi',
        eventId: crmEventId,
        status: 'Contacted',
        paymentStatus: 'paid',
        paymentAmount: 999,
        attendanceStatus: 'attended',
      }),
    });
    assert.strictEqual(manRes.status, 201);
    const manLead = (await manRes.json()).lead;
    createdLeadIds.push(manLead.id);

    // 4. Filter leads by eventId and verify auto-captured lead + duplicate flag
    const listRes = await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${encodeURIComponent(crmEventId)}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(listRes.status, 200);
    const listData = await listRes.json();
    assert.strictEqual(listData.leads.length, 2);

    const capturedLead = listData.leads.find((l) => l.email === email1);
    assert.ok(capturedLead, 'Registered lead must be auto-captured in CRM');
    createdLeadIds.push(capturedLead.id);
    assert.strictEqual(capturedLead.eventId, crmEventId);
    assert.strictEqual(capturedLead.status, 'New Lead');
    assert.strictEqual(capturedLead.paymentStatus, 'pending');
    assert.strictEqual(capturedLead.source, 'meta_ads');
    assert.strictEqual(capturedLead.utm.campaign, 'december_launch');
    assert.strictEqual(capturedLead.customFields.profession, 'Architect');
    assert.ok(capturedLead.duplicateCount >= 1, 'Duplicate phone across leads must be flagged');

    // 4b. Verify all 9 Lead Status options, inline status update, filtering & rejection
    const expectedStatuses = ['New Lead', 'Contacted', 'Follow-up', 'Interested', 'Qualified', 'Converted', 'Not Interested', 'Lost', 'Invalid'];
    assert.deepStrictEqual(listData.statuses, expectedStatuses);

    const badStRes = await fetch(`${BASE_URL}/api/events-admin/leads/${manLead.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ status: 'InvalidCustomStatus' }),
    });
    assert.strictEqual(badStRes.status, 422);

    const fuRes = await fetch(`${BASE_URL}/api/events-admin/leads/${manLead.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ status: 'Follow-up' }),
    });
    assert.strictEqual(fuRes.status, 200);
    assert.strictEqual((await fuRes.json()).lead.status, 'Follow-up');

    const fuFilterRes = await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${encodeURIComponent(crmEventId)}&status=${encodeURIComponent('Follow-up')}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(fuFilterRes.status, 200);
    assert.strictEqual((await fuFilterRes.json()).leads.length, 1);

    // 5. Edit lead details, notes, follow-up & Converted status
    const updRes = await fetch(`${BASE_URL}/api/events-admin/leads/${capturedLead.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        status: 'Converted',
        paymentStatus: 'paid',
        paymentAmount: 999,
        attendanceStatus: 'attended',
        appendNote: 'Confirmed payment via UPI',
        followUp: {
          status: 'scheduled',
          dateISO: '2026-12-01T10:00:00.000Z',
          note: 'Send workbook before session',
        },
      }),
    });
    assert.strictEqual(updRes.status, 200);
    const updatedLead = (await updRes.json()).lead;
    assert.strictEqual(updatedLead.status, 'Converted');
    assert.strictEqual(updatedLead.paymentStatus, 'paid');
    assert.strictEqual(updatedLead.attendanceStatus, 'attended');
    assert.ok(updatedLead.notes.includes('Confirmed payment via UPI'));

    // 6. Bulk action test across all 9 allowed statuses (set Invalid then Qualified)
    const bulkInvalidRes = await fetch(`${BASE_URL}/api/events-admin/leads/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ ids: [manLead.id], action: 'status', value: 'Invalid' }),
    });
    assert.strictEqual(bulkInvalidRes.status, 200);

    const bulkRes = await fetch(`${BASE_URL}/api/events-admin/leads/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ ids: [manLead.id], action: 'status', value: 'Qualified' }),
    });
    assert.strictEqual(bulkRes.status, 200);
    assert.strictEqual((await bulkRes.json()).affected, 1);

    // 7. CSV / Excel export with formula injection protection
    const csvRes = await fetch(`${BASE_URL}/api/events-admin/leads/export?eventId=${encodeURIComponent(crmEventId)}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Meera Menon'));
    assert.ok(csvText.includes("'=Meera Duplicate"), 'Must neutralize spreadsheet formula prefixes');

    // 8. Individual event analytics check (includes per-status counts for all 9 statuses)
    const anRes = await fetch(`${BASE_URL}/api/events-admin/analytics?eventId=${encodeURIComponent(crmEventId)}`, {
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(anRes.status, 200);
    const an = await anRes.json();
    assert.strictEqual(an.summary.totalLeads, 2);
    assert.strictEqual(an.summary.paidCount, 2);
    assert.strictEqual(an.summary.totalRevenue, 1998);
    assert.strictEqual(an.summary.attendedCount, 2);
    assert.strictEqual(an.summary.convertedCount, 1);
    assert.strictEqual(an.summary.conversionRate, 50);
    assert.strictEqual(an.byStatus['Converted'], 1);
    assert.strictEqual(an.byStatus['Qualified'], 1);
    assert.strictEqual(an.byStatus['New Lead'], 0);
    assert.strictEqual(an.byStatus['Invalid'], 0);
    assert.ok(an.trends.daily.length >= 1);
    assert.ok(an.trends.weekly.length >= 1);
    assert.ok(an.trends.monthly.length >= 1);
  } finally {
    if (createdLeadIds.length) {
      await fetch(`${BASE_URL}/api/events-admin/leads/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ ids: createdLeadIds, action: 'delete' }),
      });
    }
    if (crmEventId) {
      await fetch(`${BASE_URL}/api/events-admin/events/${crmEventId}`, {
        method: 'DELETE',
        headers: { Cookie: sessionCookie },
      });
    }
    if (regEmails.length) {
      const regs = getStoredRegistrations();
      saveRegistrations(regs.filter((r) => !regEmails.includes(r.email)));
    }
  }
});

test('Events Security & Hardening: Magic Bytes, CSRF Guard, Date Filters & Backups', async () => {
  let badPngUploaded = '';
  let goodPngUploaded = '';
  let secEvId = '';
  let secLeadId = '';
  const secSlug = `sec-hardening-${Date.now().toString(36)}`;

  try {
    // 1. Magic-byte rejection on spoofed PNG header
    const fakePngB64 = Buffer.from('not-really-a-png-file-payload').toString('base64');
    const badUpRes = await fetch(`${BASE_URL}/api/events-admin/upload-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ filename: 'spoof.png', dataUrl: `data:image/png;base64,${fakePngB64}` }),
    });
    assert.strictEqual(badUpRes.status, 422);

    // Valid PNG magic header acceptance
    const validPngHdr = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');
    const goodUpRes = await fetch(`${BASE_URL}/api/events-admin/upload-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ filename: 'valid.png', dataUrl: `data:image/png;base64,${validPngHdr}` }),
    });
    assert.strictEqual(goodUpRes.status, 201);
    const goodUpData = await goodUpRes.json();
    goodPngUploaded = goodUpData.url || '';

    // 2. Same-origin CSRF guard on foreign Origin header
    const csrfRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie, Origin: 'https://untrusted.example' },
      body: JSON.stringify({ title: 'Blocked CSRF Event', slug: `${secSlug}-csrf`, description: 'Should be rejected by same-origin guard.', dateDisplay: 'Sunday', timeDisplay: '8 PM' }),
    });
    assert.strictEqual(csrfRes.status, 403);

    // 3. Optional sections + dateFrom / dateTo lead filtering
    const evRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        title: 'Security & Date Filter Test',
        slug: secSlug,
        status: 'published',
        description: 'Testing optional schema sections and registration date range filter.',
        dateDisplay: 'Sunday, 31 January 2027',
        timeDisplay: '7:30 PM',
        awarenessSection: { eyebrow: 'CONTEXT', heading: 'Custom Awareness Heading', paragraphs: ['Line one awareness.'] },
        relevanceSection: { eyebrow: 'AUDIENCE', heading: 'Audience Check', subheading: 'Sub', items: [{ title: 'Coaches & Healers', description: 'Seeking deeper clarity' }] },
        mentor: { name: 'Raagesh Ambattu', subtitle: 'The Inner Awakener', quote: 'Custom Mentor Quote' },
        zoom: { thankYouHeadline: 'Custom TY Confirmation', thankYouSubheading: 'See you inside!' },
      }),
    });
    assert.strictEqual(evRes.status, 201);
    secEvId = (await evRes.json()).event.id;

    const secHtml = await (await fetch(`${BASE_URL}/events/${secSlug}`)).text();
    assert.ok(secHtml.includes('Custom Awareness Heading'));
    assert.ok(secHtml.includes('Coaches &amp; Healers') || secHtml.includes('Coaches & Healers'));
    assert.ok(!secHtml.includes('Custom Mentor Quote'), 'Per-event mentor quote must not override Global Shared Speaker');
    assert.ok(secHtml.includes('id="about-speaker"'), 'Global Shared Speaker section must render');

    const leadRes = await fetch(`${BASE_URL}/api/events-admin/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        fullName: 'Date Filter Lead',
        email: `date.filter.${Date.now()}@example.com`,
        phone: '+919847556677',
        eventId: secEvId,
      }),
    });
    assert.strictEqual(leadRes.status, 201);
    secLeadId = (await leadRes.json()).lead.id;

    const todayStr = new Date().toISOString().slice(0, 10);
    const inRange = await (await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${secEvId}&dateFrom=${todayStr}&dateTo=${todayStr}`, {
      headers: { Cookie: sessionCookie },
    })).json();
    assert.strictEqual(inRange.leads.length, 1);

    const outRange = await (await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${secEvId}&dateFrom=2099-01-01`, {
      headers: { Cookie: sessionCookie },
    })).json();
    assert.strictEqual(outRange.leads.length, 0);

    // 4. Backups listing & 404 safety check
    const bkpRes = await fetch(`${BASE_URL}/api/events-admin/backups`, {
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(bkpRes.status, 200);
    const bkpData = await bkpRes.json();
    assert.ok(Array.isArray(bkpData.eventsBackups) && bkpData.eventsBackups.length >= 1);
    assert.ok(Array.isArray(bkpData.leadsBackups));

    const missingRestore = await fetch(`${BASE_URL}/api/events-admin/backups/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ kind: 'events', filename: 'does-not-exist.json' }),
    });
    assert.strictEqual(missingRestore.status, 404);
  } finally {
    if (secLeadId) {
      await fetch(`${BASE_URL}/api/events-admin/leads/${secLeadId}`, { method: 'DELETE', headers: { Cookie: sessionCookie } });
    }
    if (secEvId) {
      await fetch(`${BASE_URL}/api/events-admin/events/${secEvId}`, { method: 'DELETE', headers: { Cookie: sessionCookie } });
    }
    for (const rel of [badPngUploaded, goodPngUploaded]) {
      if (rel) {
        const abs = path.join(ROOT_DIR, rel.replace(/^\/+/, ''));
        if (fs.existsSync(abs)) fs.unlinkSync(abs);
      }
    }
  }
});

test('Events Schedule: Interactive Pickers UI, End >= Start Validation & IST Default', async () => {
  const adminHtml = await (await fetch(`${BASE_URL}/events/admin`)).text();
  assert.ok(adminHtml.includes('id="ev-start-date" type="date"'), 'Start Date must be calendar date picker');
  assert.ok(adminHtml.includes('id="ev-end-date" type="date"'), 'End Date must be calendar date picker');
  assert.ok(adminHtml.includes('id="ev-start-hour"') && adminHtml.includes('id="ev-start-ampm"'), 'Start Time must use AM/PM interactive picker');
  assert.ok(adminHtml.includes('id="ev-end-hour"') && adminHtml.includes('id="ev-end-ampm"'), 'End Time must use AM/PM interactive picker');
  assert.ok(adminHtml.includes('IST (Asia/Kolkata)'), 'Default timezone must show IST (Asia/Kolkata)');

  let schedEvId = '';
  const schedSlug = `sched-val-${Date.now().toString(36)}`;
  try {
    // Reject endDateISO earlier than startDateISO
    const invalidRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        title: 'Invalid Schedule Order Test',
        slug: schedSlug,
        description: 'Testing end time earlier than start time validation.',
        dateDisplay: 'Sunday, 20 December 2026',
        timeDisplay: '8:00 PM–7:00 PM',
        startDateISO: '2026-12-20T20:00:00+05:30',
        endDateISO: '2026-12-20T19:00:00+05:30',
      }),
    });
    assert.strictEqual(invalidRes.status, 422);
    const invJson = await invalidRes.json();
    assert.ok(invJson.errors?.endDateISO?.includes('cannot be earlier'));

    // Valid creation with default IST timezone + update consistency across listing, landing, thank-you
    const createRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        title: 'IST Schedule Consistency Event',
        slug: schedSlug,
        status: 'published',
        description: 'Testing schedule consistency across listing, event page, and thank you page.',
        dateDisplay: 'Sunday, 17 January 2027',
        timeDisplay: '10:30 AM–12:00 PM',
        duration: '90 Minutes',
        startDateISO: '2027-01-17T10:30:00+05:30',
        endDateISO: '2027-01-17T12:00:00+05:30',
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const created = (await createRes.json()).event;
    schedEvId = created.id;
    assert.strictEqual(created.timezone, 'IST');

    // Edit date/time & verify persistence
    const editRes = await fetch(`${BASE_URL}/api/events-admin/events/${schedEvId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        dateDisplay: 'Monday, 18 January 2027',
        dateShort: '18 Jan 2027',
        timeDisplay: '7:15 PM–8:45 PM',
        timeShort: '7:15–8:45 PM',
        startDateISO: '2027-01-18T19:15:00+05:30',
        endDateISO: '2027-01-18T20:45:00+05:30',
      }),
    });
    assert.strictEqual(editRes.status, 200);

    const [listingHtml, eventHtml, tyHtml] = await Promise.all([
      (await fetch(`${BASE_URL}/events`)).text(),
      (await fetch(`${BASE_URL}/events/${schedSlug}`)).text(),
      (await fetch(`${BASE_URL}/events/${schedSlug}/thank-you`)).text(),
    ]);
    assert.ok(listingHtml.includes('Monday, 18 January 2027') && listingHtml.includes('7:15–8:45 PM IST'));
    assert.ok(eventHtml.includes('Monday, 18 January 2027') && eventHtml.includes('7:15 PM–8:45 PM IST'));
    assert.ok(tyHtml.includes('Monday, 18 January 2027') && tyHtml.includes('7:15 PM–8:45 PM IST'));
  } finally {
    if (schedEvId) {
      await fetch(`${BASE_URL}/api/events-admin/events/${schedEvId}`, { method: 'DELETE', headers: { Cookie: sessionCookie } });
    }
  }
});

test('11. Redesigned Events CMS, 5 learning cards, shared speaker/testimonials, closed/capacity enforcement & E2E CRM', async () => {
  const adminHtml = await (await fetch(`${BASE_URL}/events/admin`)).text();
  for (const marker of [
    '1. Basic Event Information',
    '2. Date &amp; Time',
    '3. Event Details',
    '4. What You Will Learn (5 Key Cards)',
    '5. Registration &amp; Thank You Page Settings',
    '6. Publishing Settings',
    'Global / Shared Content',
    'id="ev-about-editor"',
    'id="ev-show-on-listing"',
    'id="ev-reg-status"',
  ]) {
    assert.ok(adminHtml.includes(marker), `Admin UI missing "${marker}"`);
  }
  assert.ok(!adminHtml.includes('ev-mentor-name'), 'Speaker fields must not appear inside individual event form');

  // Offline event requires Location
  const offlineBadRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
    body: JSON.stringify({
      title: 'Offline Missing Location Test',
      slug: `offline-noloc-${Date.now()}`,
      status: 'draft',
      mode: 'Offline',
      location: '',
      description: 'Offline event validation check without location.',
      dateDisplay: 'Saturday, 20 February 2027',
      timeDisplay: '10:00 AM–1:00 PM',
    }),
  });
  assert.strictEqual(offlineBadRes.status, 422);
  const offlineBadJson = await offlineBadRes.json();
  assert.ok(offlineBadJson.errors?.location);

  const testSlug = `redesign-e2e-${Date.now()}`;
  const secretZoomUrl = 'https://zoom.us/meeting/register/secret-token-xyz-999';
  const secretWaUrl = 'https://chat.whatsapp.com/SecretGroupInviteXYZ';
  let evId = null;
  let origShared = null;
  const regEmail = `redesign.e2e.${Date.now()}@example.com`;

  try {
    const sharedRes = await fetch(`${BASE_URL}/api/events-admin/shared-content`, {
      headers: { Cookie: sessionCookie },
    });
    assert.strictEqual(sharedRes.status, 200);
    origShared = (await sharedRes.json()).sharedContent;

    const createRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        title: 'Conscious Breakthrough Intensive',
        slug: testSlug,
        shortTagline: 'A 90-Minute Guided Reset for Emotional Freedom',
        eventType: 'Workshop',
        mode: 'Online',
        platform: 'Zoom',
        category: 'Mindfulness',
        description: 'Clear subconscious resistance and establish practical daily nervous-system habits.',
        aboutHtml: '<p>Deep <strong>subconscious</strong> alignment session.</p><script>alert(1)</script>',
        status: 'published',
        registrationStatus: 'open',
        maxParticipants: 1,
        showOnListing: false,
        dateDisplay: 'Saturday, 6 March 2027',
        timeDisplay: '7:30 PM–9:00 PM',
        startDateISO: '2027-03-06T19:30:00+05:30',
        endDateISO: '2027-03-06T21:00:00+05:30',
        price: { amount: 499, currency: 'INR', label: '₹499' },
        learningCards: [
          { title: 'Card One: Nervous System Calm', description: 'Desc 1' },
          { title: 'Card Two: Belief Audit', description: 'Desc 2' },
          { title: 'Card Three: EFT Tapping', description: 'Desc 3' },
          { title: 'Card Four: Forgiveness Practice', description: 'Desc 4' },
          { title: 'Card Five: 21-Day Routine', description: 'Desc 5' },
        ],
        registrationForm: {
          showCity: false,
          redirectAfterRegistration: true,
          submitButtonText: 'Register Now',
        },
        zoom: {
          registrationUrl: secretZoomUrl,
          whatsappCommunityUrl: secretWaUrl,
          meetingId: '777 8888 9999',
          passcode: '654321',
        },
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const created = (await createRes.json()).event;
    evId = created.id;

    // 1. showOnListing=false hides from /events & /api/events array, yet direct URL returns 200
    const [hiddenListHtml, hiddenApiJson, hiddenDirectRes] = await Promise.all([
      (await fetch(`${BASE_URL}/events`)).text(),
      (await fetch(`${BASE_URL}/api/events`)).json(),
      fetch(`${BASE_URL}/events/${testSlug}`),
    ]);
    assert.ok(!hiddenListHtml.includes(testSlug), 'showOnListing=false must exclude event from /events');
    assert.ok(!hiddenApiJson.events.some((e) => e.slug === testSlug), 'showOnListing=false must exclude from /api/events listing');
    assert.strictEqual(hiddenDirectRes.status, 200, 'Direct published URL must remain accessible');

    const landingHtml = await hiddenDirectRes.text();
    assert.ok(landingHtml.includes('id="register"'), 'Hero must contain top registration form');
    assert.ok(landingHtml.includes('hero-event-form'), 'Must render responsive top form layout');
    assert.ok(landingHtml.includes('Workshop'), 'Must display Event Type');
    assert.ok(landingHtml.includes('Online · Zoom'), 'Must display Online/Platform indicator');
    assert.ok(landingHtml.includes('<strong>subconscious</strong>') && !landingHtml.includes('<script>alert(1)</script>'), 'aboutHtml must sanitize scripts');
    assert.ok(landingHtml.includes('Card Five: 21-Day Routine'), 'All 5 learning cards must render');
    assert.ok(landingHtml.includes('id="about-speaker"') && landingHtml.includes('id="testimonials"'), 'Global Speaker & Testimonials must render');
    // Security: no pre-registration Zoom / WhatsApp / Passcode leakage on landing page
    assert.ok(!landingHtml.includes(secretZoomUrl), 'Zoom registration URL must NOT leak on landing page');
    assert.ok(!landingHtml.includes(secretWaUrl), 'WhatsApp Community URL must NOT leak on landing page');
    assert.ok(!landingHtml.includes('777 8888 9999') && !landingHtml.includes('654321'), 'Meeting credentials must NOT leak on landing page');

    // 2. Flip showOnListing = true -> visible on /events
    const visRes = await fetch(`${BASE_URL}/api/events-admin/events/${evId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ showOnListing: true }),
    });
    assert.strictEqual(visRes.status, 200);
    const visibleListHtml = await (await fetch(`${BASE_URL}/events`)).text();
    assert.ok(visibleListHtml.includes(testSlug) && visibleListHtml.includes('Workshop') && visibleListHtml.includes('₹499'));

    // 3. Submit registration without city (since showCity=false), verifies maxParticipants=1 opens Thank You & captures Lead
    const regRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Redesign E2E Participant',
        email: regEmail,
        whatsapp: '9895001122',
        countryCode: '+91',
        eventId: evId,
        eventSlug: testSlug,
        whatsappConsent: true,
      }),
    });
    assert.strictEqual(regRes.status, 201);
    const regData = await regRes.json();
    assert.strictEqual(regData.redirectAfterRegistration, true);

    const tyHtml = await (await fetch(`${BASE_URL}/events/${testSlug}/thank-you`)).text();
    assert.ok(tyHtml.includes(secretZoomUrl) && tyHtml.includes(secretWaUrl), 'Thank You page must contain event Zoom & WhatsApp links');

    // Verify CRM lead auto-captured & associated with evId
    const leadsRes = await (await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${evId}`, { headers: { Cookie: sessionCookie } })).json();
    assert.strictEqual(leadsRes.leads.length, 1);
    assert.strictEqual(leadsRes.leads[0].status, 'New Lead');

    // 4. Capacity reached (maxParticipants=1) must block 2nd new participant with 400 REGISTRATION_CLOSED
    const fullRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Second Overflow Attendee',
        email: `overflow.${Date.now()}@example.com`,
        whatsapp: '9895003344',
        countryCode: '+91',
        eventId: evId,
        eventSlug: testSlug,
      }),
    });
    assert.strictEqual(fullRes.status, 400);
    const fullData = await fullRes.json();
    assert.strictEqual(fullData.code, 'REGISTRATION_CLOSED');

    // 5. Explicitly set registrationStatus='closed' -> landing page hides active CTA & form
    await fetch(`${BASE_URL}/api/events-admin/events/${evId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ registrationStatus: 'closed', maxParticipants: null }),
    });
    const closedLandingHtml = await (await fetch(`${BASE_URL}/events/${testSlug}`)).text();
    assert.ok(closedLandingHtml.includes('Registration Closed') && !closedLandingHtml.includes('id="dynamic-event-form"'));

    // 6. Global Shared Content update syncs onto event landing page immediately
    const markerQuote = `Shared Speaker Quote ${Date.now()}`;
    const updSharedRes = await fetch(`${BASE_URL}/api/events-admin/shared-content`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        speaker: { ...(origShared.speaker || {}), quote: markerQuote },
        testimonials: origShared.testimonials || [],
      }),
    });
    assert.strictEqual(updSharedRes.status, 200);
    const syncedLandingHtml = await (await fetch(`${BASE_URL}/events/${testSlug}`)).text();
    assert.ok(syncedLandingHtml.includes(markerQuote), 'Updating Global Shared Content must auto-update published event pages');
  } finally {
    if (origShared) {
      await fetch(`${BASE_URL}/api/events-admin/shared-content`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify(origShared),
      });
    }
    if (evId) {
      const capLeadsRes = await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${encodeURIComponent(evId)}`, {
        headers: { Cookie: sessionCookie },
      });
      if (capLeadsRes.ok) {
        const capIds = ((await capLeadsRes.json()).leads || []).map((l) => l.id);
        if (capIds.length) {
          await fetch(`${BASE_URL}/api/events-admin/leads/bulk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
            body: JSON.stringify({ ids: capIds, action: 'delete' }),
          });
        }
      }
      await fetch(`${BASE_URL}/api/events-admin/events/${evId}`, { method: 'DELETE', headers: { Cookie: sessionCookie } });
    }
    saveRegistrations(getStoredRegistrations().filter((r) => r.email !== regEmail));
  }
});

test('Events CMS 12: Form Submission, Paid Event Redirect, Fallback, Existing Events & Failure Cases', async () => {
  if (!sessionCookie) {
    const creds = readAdminCredentials();
    const loginRes = await fetch(`${BASE_URL}/api/events-admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds),
    });
    assert.strictEqual(loginRes.status, 200);
    sessionCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
  }

  const ts = Date.now().toString(36);
  const freeSlug = `verify-free-${ts}`;
  const paidSlug = `verify-paid-${ts}`;
  const missingUrlSlug = `verify-missing-url-${ts}`;
  const createdIds = [];
  const testEmails = [
    `tc1.free.${ts}@example.com`,
    `tc2.paid.${ts}@example.com`,
    `tc3.fallback.${ts}@example.com`,
    `tc4.existing.${ts}@example.com`,
  ];

  const basePayload = {
    status: 'published',
    dateDisplay: 'Sunday, 27 December 2026',
    timeDisplay: '8:00 PM–9:30 PM',
    timezone: 'IST',
    language: 'English',
    format: 'Live Online Webinar',
    headline: 'Verification Session',
    description: 'Verification description for automated testing.',
    shortTagline: 'Automated verification flow',
    bannerImage: '/images/events/hooponopono-webinar-banner.png',
    cardImage: '/images/events/hooponopono-webinar-event.webp',
    zoom: {
      registrationUrl: 'https://zoom.us/webinar/register/WN_VerifyEventTest',
      whatsappCommunityUrl: 'https://chat.whatsapp.com/VerifyGroupTest',
      autoRedirectSeconds: 0,
    },
  };

  try {
    // 1. Test Case 1: Free Event -> Thank You redirect + Free lead status + eventSlug-only payload
    const freeRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        ...basePayload,
        title: `Free Verify Event ${ts}`,
        slug: freeSlug,
        price: { amount: 0, currency: 'INR', label: '100% Free' },
        payment: { type: 'free', gateway: 'none', pageUrl: '', redirectEnabled: false },
      }),
    });
    assert.strictEqual(freeRes.status, 201);
    const freeEv = (await freeRes.json()).event;
    createdIds.push(freeEv.id);

    const freePageHtml = await (await fetch(`${BASE_URL}/events/${freeSlug}`)).text();
    assert.ok(freePageHtml.includes('id="dynamic-event-form"'), 'Landing page must render canonical form ID');
    assert.ok(freePageHtml.includes('"isPaidEvent": false'), 'Free landing page config must mark isPaidEvent=false');

    const tc1RegRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Omit eventId intentionally to verify eventSlug resolution bugfix
      body: JSON.stringify({
        fullName: 'Free Case Attendee',
        email: testEmails[0],
        whatsapp: '9895110011',
        countryCode: '+91',
        city: 'Kochi',
        eventSlug: freeSlug,
        whatsappConsent: true,
      }),
    });
    assert.strictEqual(tc1RegRes.status, 201);
    const tc1Data = await tc1RegRes.json();
    assert.strictEqual(tc1Data.success, true);
    assert.strictEqual(tc1Data.isPaidEvent, false);
    assert.strictEqual(tc1Data.paymentStatus, 'free');
    assert.strictEqual(tc1Data.redirectTarget, 'thank_you');
    assert.strictEqual(tc1Data.redirectUrl, `/events/${freeSlug}/thank-you`);

    const freeLeads = await (
      await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${encodeURIComponent(freeEv.id)}`, {
        headers: { Cookie: sessionCookie },
      })
    ).json();
    assert.strictEqual(freeLeads.leads.length, 1);
    assert.strictEqual(freeLeads.leads[0].eventSlug, freeSlug);
    assert.strictEqual(freeLeads.leads[0].paymentStatus, 'free');

    // 2. Test Case 2: Paid Event + Razorpay Link -> Payment redirect + Pending status (never auto-Paid)
    const rzpUrl = 'https://rzp.io/l/verify-chakra-paid';
    const paidRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        ...basePayload,
        title: `Paid Verify Event ${ts}`,
        slug: paidSlug,
        price: { amount: 999, currency: 'INR', label: '₹999' },
        payment: { type: 'paid', gateway: 'razorpay', pageUrl: rzpUrl, redirectEnabled: true },
      }),
    });
    assert.strictEqual(paidRes.status, 201);
    const paidEv = (await paidRes.json()).event;
    createdIds.push(paidEv.id);
    assert.strictEqual(paidEv.payment.type, 'paid');
    assert.strictEqual(paidEv.payment.gateway, 'razorpay');
    assert.strictEqual(paidEv.payment.pageUrl, rzpUrl);
    assert.strictEqual(paidEv.payment.redirectEnabled, true);

    const invalidUrlEdit = await fetch(`${BASE_URL}/api/events-admin/events/${paidEv.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({ payment: { type: 'paid', gateway: 'razorpay', pageUrl: 'javascript:alert(1)', redirectEnabled: true } }),
    });
    assert.strictEqual(invalidUrlEdit.status, 422, 'Malformed payment URL must fail schema validation');

    const tc2RegRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Paid Case Attendee',
        email: testEmails[1],
        whatsapp: '9895110022',
        countryCode: '+91',
        city: 'Bengaluru',
        eventId: paidEv.id,
        eventSlug: paidSlug,
        whatsappConsent: true,
      }),
    });
    assert.strictEqual(tc2RegRes.status, 201);
    const tc2Data = await tc2RegRes.json();
    assert.strictEqual(tc2Data.success, true);
    assert.strictEqual(tc2Data.isPaidEvent, true);
    assert.strictEqual(tc2Data.paymentGateway, 'razorpay');
    assert.strictEqual(tc2Data.paymentPageUrl, rzpUrl);
    assert.strictEqual(tc2Data.redirectTarget, 'payment');
    assert.strictEqual(tc2Data.redirectUrl, rzpUrl);
    assert.strictEqual(tc2Data.paymentStatus, 'pending');
    assert.strictEqual(tc2Data.paymentVerificationRequired, true);

    const paidLeads = await (
      await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${encodeURIComponent(paidEv.id)}`, {
        headers: { Cookie: sessionCookie },
      })
    ).json();
    assert.strictEqual(paidLeads.leads.length, 1);
    assert.strictEqual(paidLeads.leads[0].paymentStatus, 'pending', 'Paid event lead must remain pending until gateway webhook confirms');
    assert.strictEqual(paidLeads.leads[0].paymentGateway, 'razorpay');

    // 3. Test Case 3: Paid Event with Missing Payment URL -> Safe Thank You fallback + admin warning
    const missingUrlRes = await fetch(`${BASE_URL}/api/events-admin/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        ...basePayload,
        title: `Paid Missing URL ${ts}`,
        slug: missingUrlSlug,
        price: { amount: 499, currency: 'INR', label: '₹499' },
        payment: { type: 'paid', gateway: 'other', pageUrl: '', redirectEnabled: true },
      }),
    });
    assert.strictEqual(missingUrlRes.status, 201);
    const missingEv = (await missingUrlRes.json()).event;
    createdIds.push(missingEv.id);

    const tc3RegRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Fallback Case Attendee',
        email: testEmails[2],
        whatsapp: '9895110033',
        countryCode: '+91',
        city: 'Thrissur',
        eventId: missingEv.id,
        eventSlug: missingUrlSlug,
      }),
    });
    assert.strictEqual(tc3RegRes.status, 201);
    const tc3Data = await tc3RegRes.json();
    assert.strictEqual(tc3Data.isPaidEvent, true);
    assert.strictEqual(tc3Data.paymentStatus, 'pending');
    assert.strictEqual(tc3Data.redirectTarget, 'thank_you');
    assert.strictEqual(tc3Data.redirectUrl, `/events/${missingUrlSlug}/thank-you`);
    assert.ok(tc3Data.paymentConfigWarning, 'Missing payment URL must report config warning while safely falling back');

    const fallbackTyHtml = await (await fetch(`${BASE_URL}/events/${missingUrlSlug}/thank-you`)).text();
    assert.ok(fallbackTyHtml.includes('id="payment-pending-banner"'), 'Paid Thank You page must show pending payment notice');

    // 4. Test Case 4: Existing Event Backward Compatibility (Chakra & Ho'oponopono)
    const publicEventsRes = await fetch(`${BASE_URL}/api/events`);
    assert.strictEqual(publicEventsRes.status, 200);
    const publicEventsData = await publicEventsRes.json();
    const existingFree = publicEventsData.events.find((e) => e.slug === 'awaken-your-7-chakras');
    assert.ok(existingFree, 'Existing Chakras event must remain available');
    assert.strictEqual(existingFree.isPaidEvent, false);

    const tc4RegRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Existing Event Tester',
        email: testEmails[3],
        whatsapp: '9895110044',
        countryCode: '+91',
        city: 'Mumbai',
        eventId: 'ev-chakras-01',
        eventSlug: 'awaken-your-7-chakras',
      }),
    });
    assert.strictEqual(tc4RegRes.status, 201);
    const tc4Data = await tc4RegRes.json();
    assert.strictEqual(tc4Data.redirectTarget, 'thank_you');
    assert.strictEqual(tc4Data.thankYouUrl, '/events/awaken-your-7-chakras/thank-you');

    // 5. Test Case 5: Submission Failure -> Error returned, no registrationId / redirectUrl
    const tc5RegRes = await fetch(`${BASE_URL}/api/register-webinar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'X',
        email: 'not-an-email',
        whatsapp: '12',
        city: '',
        eventSlug: paidSlug,
      }),
    });
    assert.strictEqual(tc5RegRes.status, 422);
    const tc5Data = await tc5RegRes.json();
    assert.strictEqual(tc5Data.success, false);
    assert.strictEqual(tc5Data.code, 'VALIDATION_ERROR');
    assert.strictEqual(tc5Data.registrationId, undefined);
    assert.strictEqual(tc5Data.redirectUrl, undefined);

    // 6. Verify PHP renderer & analytics UTM preservation parity
    const phpRendererSrc = fs.readFileSync(path.join(ROOT_DIR, 'api', 'events-renderer.php'), 'utf8');
    assert.ok(phpRendererSrc.includes('id="dynamic-event-form"'), 'PHP renderer must emit canonical #dynamic-event-form');
    assert.ok(phpRendererSrc.includes('id="city-error"'), 'PHP renderer must emit #city-error');
    const analyticsMod = await import('../js/analytics.js');
    const preserved = analyticsMod.appendUtmToUrl('https://rzp.io/l/test-xyz', { ref: '123' });
    assert.ok(preserved.startsWith('https://rzp.io/l/test-xyz'), 'External checkout URL must preserve full origin');
  } finally {
    for (const evId of createdIds) {
      const leadsResp = await fetch(`${BASE_URL}/api/events-admin/leads?eventId=${encodeURIComponent(evId)}`, {
        headers: { Cookie: sessionCookie },
      });
      if (leadsResp.ok) {
        const ids = ((await leadsResp.json()).leads || []).map((l) => l.id);
        if (ids.length) {
          await fetch(`${BASE_URL}/api/events-admin/leads/bulk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
            body: JSON.stringify({ ids, action: 'delete' }),
          });
        }
      }
      await fetch(`${BASE_URL}/api/events-admin/events/${evId}`, { method: 'DELETE', headers: { Cookie: sessionCookie } });
    }
    const existingLeadsResp = await fetch(`${BASE_URL}/api/events-admin/leads?q=${encodeURIComponent(testEmails[3])}`, {
      headers: { Cookie: sessionCookie },
    });
    if (existingLeadsResp.ok) {
      const exIds = ((await existingLeadsResp.json()).leads || []).map((l) => l.id);
      if (exIds.length) {
        await fetch(`${BASE_URL}/api/events-admin/leads/bulk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
          body: JSON.stringify({ ids: exIds, action: 'delete' }),
        });
      }
    }
    saveRegistrations(getStoredRegistrations().filter((r) => !testEmails.includes(r.email)));
  }
});
