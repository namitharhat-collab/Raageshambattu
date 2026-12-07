import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = process.env.PORT || 3020;
const BASE_URL = `http://localhost:${PORT}`;
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const ADMIN_USER = process.env.EVENTS_ADMIN_USER || 'hariprasad90jr@gmail.com';
const ADMIN_PASS = process.env.EVENTS_ADMIN_PASSWORD || 'Admin@123';

let authCookie = '';
const createdResourceIds = [];
const createdLeadIds = [];

async function loginAsAdmin() {
  const res = await fetch(`${BASE_URL}/api/events-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: ADMIN_USER, password: ADMIN_PASS }),
  });
  assert.strictEqual(res.status, 200, 'Centralized admin login must succeed');
  const setCookie = res.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('ra_events_admin_session='), 'Session cookie must be issued');
  authCookie = setCookie.split(';')[0];
  return authCookie;
}

test('1. Centralized Main Admin Dashboard Accessibility, Security Shielding & Common Auth', async () => {
  for (const route of ['/admin', '/events/admin']) {
    const res = await fetch(`${BASE_URL}${route}`);
    assert.strictEqual(res.status, 200, `${route} must return HTTP 200`);
    const html = await res.text();
    assert.ok(html.includes('data-main-view="overview"'), `${route} must render Dashboard Overview nav`);
    assert.ok(html.includes('data-main-view="events"'), `${route} must preserve Event Management nav`);
    assert.ok(html.includes('data-main-view="resources"'), `${route} must render Resource Management nav`);
    assert.ok(html.includes('data-main-view="resource-leads"'), `${route} must render Resource Leads nav`);
    assert.ok(html.includes('id="res-editor-panel"'), `${route} must contain Resource Builder panel`);
    assert.ok(html.includes('id="ev-start-date"'), `${route} must preserve Event Management form`);
  }

  for (const blocked of ['/server/data/resources.json', '/server/data/resource_leads.json', '/server/data/resource_views.json']) {
    const r = await fetch(`${BASE_URL}${blocked}`);
    assert.strictEqual(r.status, 404, `Sensitive store ${blocked} must return 404`);
  }

  const unauthAdmin = await fetch(`${BASE_URL}/api/resources-admin/resources`);
  assert.strictEqual(unauthAdmin.status, 401, 'Unauthenticated /api/resources-admin must be blocked with 401');

  const unauthPreview = await fetch(`${BASE_URL}/resources/preview/any-slug`);
  assert.strictEqual(unauthPreview.status, 401, 'Unauthenticated preview must return 401');

  await loginAsAdmin();

  const authResources = await fetch(`${BASE_URL}/api/resources-admin/resources`, {
    headers: { Cookie: authCookie },
  });
  assert.strictEqual(authResources.status, 200, 'Authenticated session from shared login must unlock Resources Admin');
});

test('2. Public Resource Homepage (/resources) Listing & Empty State', async () => {
  const res = await fetch(`${BASE_URL}/resources`);
  assert.strictEqual(res.status, 200, '/resources must return HTTP 200');
  const html = await res.text();
  assert.ok(html.includes('Practical Guides for'), 'Hero intro must be rendered on /resources');
  assert.ok(html.includes('Available Resources'), 'Resource listing heading must be rendered on /resources');
  assert.ok(html.includes('1420805400120525'), 'Dual Meta Pixel must be included');
  assert.ok(html.includes('yxjyf7fekj'), 'Microsoft Clarity must be included');
});

test('3. Resource Builder End-to-End: Upload Validation, Draft, Preview, Publish, Public Capture, Download, CRM, Analytics & Cleanup', async (t) => {
  if (!authCookie) await loginAsAdmin();

  // A. Reject unsafe / malformed file uploads
  const badExtRes = await fetch(`${BASE_URL}/api/resources-admin/upload-file?filename=malware.exe`, {
    method: 'POST',
    headers: { Cookie: authCookie, 'Content-Type': 'application/octet-stream' },
    body: Buffer.from('MZbadbinary'),
  });
  assert.strictEqual(badExtRes.status, 422, 'Disallowed executable extension must return 422');

  const badPdfMagicRes = await fetch(`${BASE_URL}/api/resources-admin/upload-file?filename=fake.pdf`, {
    method: 'POST',
    headers: { Cookie: authCookie, 'Content-Type': 'application/pdf' },
    body: Buffer.from('NOT_A_REAL_PDF_HEADER'),
  });
  assert.strictEqual(badPdfMagicRes.status, 422, 'Fake PDF without %PDF- magic bytes must be rejected');

  // B. Upload genuine minimal PDF document
  const pdfContent = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
  const goodUpload = await fetch(`${BASE_URL}/api/resources-admin/upload-file?filename=clarity-guide.pdf`, {
    method: 'POST',
    headers: { Cookie: authCookie, 'Content-Type': 'application/pdf' },
    body: pdfContent,
  });
  assert.strictEqual(goodUpload.status, 201, 'Valid PDF upload must succeed');
  const uploadedFile = await goodUpload.json();
  assert.ok(uploadedFile.storedFileName, 'storedFileName must be returned');
  assert.strictEqual(uploadedFile.fileName, 'clarity-guide.pdf');

  // Ensure uploaded file is stored privately inside server/data/resource_files and NOT directly served via HTTP
  const directPrivateProbe = await fetch(`${BASE_URL}/server/data/resource_files/${uploadedFile.storedFileName}`);
  assert.strictEqual(directPrivateProbe.status, 404, 'Internal PDF storage path must never be exposed directly');

  // C. Reject publishing without an attached file
  const slug = `test-ebook-${Date.now().toString(36)}`;
  const noFilePub = await fetch(`${BASE_URL}/api/resources-admin/resources`, {
    method: 'POST',
    headers: { Cookie: authCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Missing File Book',
      slug: `${slug}-nofile`,
      shortDescription: 'Should not publish without an uploaded PDF file.',
      status: 'published',
    }),
  });
  assert.strictEqual(noFilePub.status, 422, 'Publishing without an attached file must return 422');

  // D. Create draft resource first (without publishing)
  const createDraft = await fetch(`${BASE_URL}/api/resources-admin/resources`, {
    method: 'POST',
    headers: { Cookie: authCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Subconscious Abundance Guide',
      slug,
      shortTagline: 'Practical inner clarity workbook',
      shortDescription: 'A concise step-by-step PDF guide for clearing emotional and financial blocks calmly.',
      fullDescription: 'Explore subconscious clarity practices crafted for daily integration.',
      category: 'Abundance',
      resourceType: 'eBook',
      author: 'Raagesh Ambattu',
      status: 'draft',
      landingContent: {
        mainHeading: 'Subconscious Abundance Guide',
        subheading: 'Transform daily clarity with structured reflection',
        introduction: 'Download this structured eBook to practice subconscious alignment.',
        aboutHeading: 'About This eBook',
        aboutContent: '<p>Learn foundational emotional clearing techniques.</p>',
        benefitsHeading: 'What You Will Discover',
        benefitsDescription: 'Three focused pillars inside this eBook.',
        benefitsList: [
          { number: '01', title: 'Clarity Mapping', description: 'Spot recurring limiting beliefs.' },
          { number: '02', title: 'Emotional Reset', description: 'Release daily stress calmly.' },
        ],
        bottomCtaHeading: 'Ready to Read Your Copy?',
        bottomCtaDescription: 'Complete the quick form at the top to unlock instant PDF access.',
        ctaButtonText: 'Download eBook Now',
      },
      downloadConfig: {
        storedFileName: uploadedFile.storedFileName,
        fileName: uploadedFile.fileName,
        fileMime: uploadedFile.fileMime,
        fileSizeBytes: uploadedFile.fileSizeBytes,
        downloadButtonText: 'Download eBook Now',
        thankYouHeading: 'Thank You! Your Guide Is Ready',
        thankYouDescription: 'Click the button below to save your PDF.',
        thankYouButtonText: 'Save PDF Now',
      },
      leadForm: {
        heading: 'Unlock Free eBook',
        description: 'Enter your details below for immediate access.',
        submitButtonText: 'Download Now',
        fields: {
          name: { enabled: true, required: true, label: 'Full Name' },
          email: { enabled: true, required: true, label: 'Email Address' },
          whatsapp: { enabled: true, required: true, label: 'WhatsApp Number' },
          location: { enabled: true, required: true, label: 'City / Location' },
        },
      },
    }),
  });
  assert.strictEqual(createDraft.status, 201, 'Creating draft resource must succeed');
  const createdJson = await createDraft.json();
  const resource = createdJson.resource;
  createdResourceIds.push(resource.id);

  // Draft must NOT be accessible publicly
  const draftPublic = await fetch(`${BASE_URL}/resources/${slug}`);
  assert.strictEqual(draftPublic.status, 404, 'Draft resource must return 404 publicly');

  // Authenticated admin CAN preview draft
  const draftPreview = await fetch(`${BASE_URL}/resources/preview/${slug}`, {
    headers: { Cookie: authCookie },
  });
  assert.strictEqual(draftPreview.status, 200, 'Authenticated admin preview must return 200');
  const previewHtml = await draftPreview.text();
  assert.ok(previewHtml.includes('PREVIEW MODE (DRAFT)'), 'Preview banner must indicate DRAFT mode');

  // E. Publish resource and verify public /resources listing + individual page
  const pubRes = await fetch(`${BASE_URL}/api/resources-admin/resources/${resource.id}/status`, {
    method: 'POST',
    headers: { Cookie: authCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'published' }),
  });
  assert.strictEqual(pubRes.status, 200, 'Publishing resource with attached file must succeed');

  const listingHtml = await (await fetch(`${BASE_URL}/resources`)).text();
  assert.ok(listingHtml.includes(resource.title), 'Published resource must appear on /resources listing');
  assert.ok(listingHtml.includes(`/resources/${slug}`), 'Listing card must link to /resources/<slug>');

  const landingRes = await fetch(`${BASE_URL}/resources/${slug}`);
  assert.strictEqual(landingRes.status, 200, 'Published /resources/<slug> must return 200');
  const landingHtml = await landingRes.text();
  assert.ok(landingHtml.includes('id="resource-lead-form"'), 'Hero form must be present');
  assert.ok(landingHtml.includes('What You Will Discover'), 'Benefits section must be rendered');
  assert.ok(landingHtml.includes('data-scroll-to="resource-form"'), 'Bottom CTA must smooth scroll to hero form');

  // F. Track page view & test lead validation + capture
  const viewRes = await fetch(`${BASE_URL}/api/resources/track-view`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug }),
  });
  assert.strictEqual(viewRes.status, 200, 'View tracking beacon must succeed');

  const invalidSubmit = await fetch(`${BASE_URL}/api/resources/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resourceSlug: slug, fullName: '', email: 'bad', whatsapp: '12', location: '' }),
  });
  assert.strictEqual(invalidSubmit.status, 422, 'Missing/invalid required fields must return 422');
  const invalidJson = await invalidSubmit.json();
  assert.ok(invalidJson.fields.fullName && invalidJson.fields.email && invalidJson.fields.whatsapp && invalidJson.fields.location, 'Configured required fields must be enforced');

  const validSubmit = await fetch(`${BASE_URL}/api/resources/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      resourceSlug: slug,
      fullName: 'Ananya Nair',
      email: 'ananya.nair.test@example.com',
      countryCode: '+91',
      whatsapp: '9876543210',
      location: 'Kochi',
      utm_source: 'test_suite',
    }),
  });
  assert.strictEqual(validSubmit.status, 201, 'Valid lead submission must return 201');
  const leadData = await validSubmit.json();
  createdLeadIds.push(leadData.leadId);
  assert.ok(leadData.referenceId.startsWith('RES-'), 'Lead referenceId must use RES- prefix');
  assert.ok(leadData.thankYouUrl.includes(`/resources/${slug}/thank-you`), 'Must return thank-you redirect URL');

  // G. Thank You Page & Actual File Download Verification
  const tyRes = await fetch(`${BASE_URL}/resources/${slug}/thank-you`);
  assert.strictEqual(tyRes.status, 200, 'Thank-you page must return 200');
  const tyHtml = await tyRes.text();
  assert.ok(tyHtml.includes('Thank You! Your Guide Is Ready'), 'Custom Thank You heading must render');
  assert.ok(tyHtml.includes('Save PDF Now'), 'Custom Thank You download button text must render');

  const dlRes = await fetch(`${BASE_URL}/api/resources/download?slug=${encodeURIComponent(slug)}&ref=${encodeURIComponent(leadData.referenceId)}`);
  assert.strictEqual(dlRes.status, 200, 'Download endpoint must serve uploaded file');
  assert.ok((dlRes.headers.get('content-disposition') || '').includes('clarity-guide.pdf'), 'Attachment filename must match uploaded file');
  const downloadedBuf = Buffer.from(await dlRes.arrayBuffer());
  assert.strictEqual(downloadedBuf.toString('utf8'), pdfContent.toString('utf8'), 'Downloaded bytes must match uploaded PDF verbatim');

  // H. Resource Leads CRM, Status Update, Analytics & CSV Export
  const crmListRes = await fetch(`${BASE_URL}/api/resources-admin/leads?resourceId=${encodeURIComponent(resource.id)}`, {
    headers: { Cookie: authCookie },
  });
  assert.strictEqual(crmListRes.status, 200);
  const crmList = await crmListRes.json();
  assert.strictEqual(crmList.leads.length, 1, 'Resource must have 1 associated lead');
  assert.strictEqual(crmList.leads[0].leadType, 'resource');
  assert.strictEqual(crmList.leads[0].downloadedCount, 1, 'Download hit must be recorded on lead');

  const csvRes = await fetch(`${BASE_URL}/api/resources-admin/leads/export?resourceId=${encodeURIComponent(resource.id)}`, {
    headers: { Cookie: authCookie },
  });
  assert.strictEqual(csvRes.status, 200);
  assert.ok((csvRes.headers.get('content-type') || '').includes('text/csv'));
  const csvBody = await csvRes.text();
  assert.ok(csvBody.includes('Ananya Nair') && csvBody.includes('Resource Lead'), 'Exported CSV must contain resource lead details');

  const analyticsRes = await fetch(`${BASE_URL}/api/resources-admin/analytics`, {
    headers: { Cookie: authCookie },
  });
  assert.strictEqual(analyticsRes.status, 200);
  const analyticsData = await analyticsRes.json();
  const perfRow = analyticsData.byResource.find((r) => r.resourceId === resource.id);
  assert.ok(perfRow, 'Analytics must include created resource row');
  assert.ok(perfRow.views >= 1 && perfRow.totalLeads >= 1 && perfRow.downloads >= 1, 'Analytics must report real tracked views, leads & downloads');

  // I. Unpublish & Verify Public Route Blocked
  const unpubRes = await fetch(`${BASE_URL}/api/resources-admin/resources/${resource.id}/status`, {
    method: 'POST',
    headers: { Cookie: authCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'unpublished' }),
  });
  assert.strictEqual(unpubRes.status, 200);
  const unpubCheck = await fetch(`${BASE_URL}/resources/${slug}`);
  assert.strictEqual(unpubCheck.status, 404, 'Unpublished resource must immediately return 404 publicly');

  // Cleanup test lead & test resource so workspace stays pristine
  for (const lid of createdLeadIds) {
    await fetch(`${BASE_URL}/api/resources-admin/leads/${encodeURIComponent(lid)}`, {
      method: 'DELETE',
      headers: { Cookie: authCookie },
    });
  }
  for (const rid of createdResourceIds) {
    await fetch(`${BASE_URL}/api/resources-admin/resources/${encodeURIComponent(rid)}`, {
      method: 'DELETE',
      headers: { Cookie: authCookie },
    });
  }

  // Assert static slug folder and stored PDF were cleanly removed on delete
  assert.ok(!fs.existsSync(path.join(ROOT_DIR, 'resources', slug)), 'Deleted resource directory must be removed');
  assert.ok(!fs.existsSync(path.join(ROOT_DIR, 'server', 'data', 'resource_files', uploadedFile.storedFileName)), 'Deleted resource PDF must be cleaned up');
});
