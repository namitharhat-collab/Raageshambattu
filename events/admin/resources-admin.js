/**
 * Centralized Resource Management, Builder, Resource Leads CRM & Analytics Controller
 * Shares session cookie authentication with Events Management via /api/resources-admin.
 */

const RES_API = '/api/resources-admin';

const resState = {
  resources: [],
  assets: [],
  leads: [],
  analytics: null,
  editingId: null,
  slugTouched: false,
  selectedLeadIds: new Set(),
  focusedResourceId: '',
  resourcesLoadedAt: 0,
  assetsLoaded: false,
  lastLoadError: '',
};

let helpersRef = {
  esc: (s) => String(s ?? ''),
  slugify: (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  showToast: () => {},
  leadStatuses: ['New Lead', 'Contacted', 'Follow-up', 'Interested', 'Qualified', 'Converted', 'Not Interested', 'Lost', 'Invalid'],
  leadStatusPills: {},
  onSwitchView: () => {},
};

const $ = (id) => document.getElementById(id);

async function resFetch(subpath, options = {}) {
  const isRaw = options.rawBody === true;
  const fetchOpts = {
    credentials: 'same-origin',
    method: options.method || 'GET',
    headers: isRaw ? (options.headers || {}) : { 'Content-Type': 'application/json', ...(options.headers || {}) },
    body: options.body,
  };
  const res = await fetch(`${RES_API}${subpath}`, fetchOpts);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '0 KB';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

function showResEditorAlert(msg, type = 'error') {
  const el = $('res-editor-alert');
  if (!el) return;
  el.textContent = msg;
  el.className = `alert alert-${type}`;
  el.classList.remove('hidden');
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideResEditorAlert() {
  $('res-editor-alert')?.classList.add('hidden');
}

export async function ensureResourceAssetsLoaded(force = false) {
  if (resState.assetsLoaded && !force && resState.assets.length) return;
  const assetsRes = await resFetch('/assets');
  if (assetsRes.ok && Array.isArray(assetsRes.data?.images)) {
    resState.assets = assetsRes.data.images;
    resState.assetsLoaded = true;
    const opts = '<option value="">Or pick existing image...</option>' +
      resState.assets.map((u) => `<option value="${helpersRef.esc(u)}">${helpersRef.esc(u)}</option>`).join('');
    if ($('res-pick-cover-asset')) $('res-pick-cover-asset').innerHTML = opts;
    if ($('res-pick-og-asset')) $('res-pick-og-asset').innerHTML = opts;
  }
}

export async function loadResourcesAndAssets(options = {}) {
  const { includeAssets = false, skipIfRecentMs = 0 } = options;
  if (
    skipIfRecentMs > 0 &&
    resState.resourcesLoadedAt &&
    Date.now() - resState.resourcesLoadedAt < skipIfRecentMs &&
    !resState.lastLoadError
  ) {
    populateResourceFilterDropdowns();
    renderResourceStats();
    renderResourcesList();
    return resState.resources;
  }

  const tasks = [resFetch('/resources')];
  if (includeAssets) tasks.push(resFetch('/assets'));
  const [listRes, assetsRes] = await Promise.all(tasks);

  if (listRes.ok && Array.isArray(listRes.data?.resources)) {
    resState.resources = listRes.data.resources;
    resState.resourcesLoadedAt = Date.now();
    resState.lastLoadError = '';
  } else {
    resState.lastLoadError = listRes.data?.error || `Failed to load resources (HTTP ${listRes.status || 0}).`;
  }

  if (assetsRes?.ok && Array.isArray(assetsRes.data?.images)) {
    resState.assets = assetsRes.data.images;
    resState.assetsLoaded = true;
    const opts = '<option value="">Or pick existing image...</option>' +
      resState.assets.map((u) => `<option value="${helpersRef.esc(u)}">${helpersRef.esc(u)}</option>`).join('');
    if ($('res-pick-cover-asset')) $('res-pick-cover-asset').innerHTML = opts;
    if ($('res-pick-og-asset')) $('res-pick-og-asset').innerHTML = opts;
  }
  populateResourceFilterDropdowns();
  renderResourceStats();
  renderResourcesList();
  return resState.resources;
}

function populateResourceFilterDropdowns() {
  const opts = resState.resources
    .map((r) => `<option value="${helpersRef.esc(r.id)}">${helpersRef.esc(r.title)}</option>`)
    .join('');
  if ($('res-lead-resource-filter')) {
    const cur = $('res-lead-resource-filter').value;
    $('res-lead-resource-filter').innerHTML = `<option value="">All Resources</option>${opts}`;
    if (cur) $('res-lead-resource-filter').value = cur;
  }
}

function renderResourceStats() {
  const wrap = $('resources-stats-grid');
  if (!wrap) return;
  const normStatus = (r) => String(r?.status || 'draft').trim().toLowerCase();
  const total = resState.resources.length;
  const pub = resState.resources.filter((r) => normStatus(r) === 'published').length;
  const drafts = resState.resources.filter((r) => normStatus(r) === 'draft').length;
  const totalLeads = resState.resources.reduce((acc, r) => acc + Number(r.leadCount || 0), 0);
  const totalDownloads = resState.resources.reduce((acc, r) => acc + Number(r.downloadCount || 0), 0);

  wrap.innerHTML = `
    <div class="stat-card"><div class="stat-label">Total Resources</div><div class="stat-value">${total}</div></div>
    <div class="stat-card"><div class="stat-label">Published Live</div><div class="stat-value">${pub}</div></div>
    <div class="stat-card"><div class="stat-label">Drafts / Unpublished</div><div class="stat-value">${total - pub} <span style="font-size:12px; color:#64748B;">(${drafts} drafts)</span></div></div>
    <div class="stat-card"><div class="stat-label">Resource Leads</div><div class="stat-value">${totalLeads}</div></div>
    <div class="stat-card"><div class="stat-label">File Downloads</div><div class="stat-value">${totalDownloads}</div></div>
  `;
}

function renderResourcesList() {
  const container = $('resources-list');
  if (!container) return;
  const esc = helpersRef.esc;
  const q = ($('res-search-input')?.value || '').trim().toLowerCase();
  const st = ($('res-status-filter')?.value || '').trim().toLowerCase();
  const ty = ($('res-type-filter')?.value || '').trim().toLowerCase();

  if (resState.lastLoadError && !resState.resources.length) {
    container.innerHTML = `<div class="alert alert-error" role="alert" style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
      <span>Could not load resources: ${esc(resState.lastLoadError)}</span>
      <button type="button" class="btn btn-outline btn-sm" id="btn-retry-load-res">Retry</button>
    </div>`;
    $('btn-retry-load-res')?.addEventListener('click', () => loadResourcesAndAssets({ includeAssets: false }));
    return;
  }

  const filtered = resState.resources.filter((r) => {
    const rStatus = String(r?.status || 'draft').trim().toLowerCase();
    if (st && rStatus !== st) return false;
    if (ty && (r.resourceType || '').toLowerCase() !== ty) return false;
    if (
      q &&
      !(r.title || '').toLowerCase().includes(q) &&
      !(r.slug || '').toLowerCase().includes(q) &&
      !(r.category || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `<div class="card" style="text-align:center; padding:42px; color:#64748B;">
      <div style="font-size:16px; font-weight:700; color:#102A56; margin-bottom:6px;">No resources found</div>
      <div style="font-size:13px; margin-bottom:14px;">Create a downloadable eBook, PDF guide, or workbook using the Resource Builder.</div>
      <button type="button" class="btn btn-primary btn-sm" id="btn-empty-create-res">+ Add New Resource</button>
    </div>`;
    $('btn-empty-create-res')?.addEventListener('click', () => openResourceEditor(null));
    return;
  }

  container.innerHTML = filtered
    .map((r) => {
      const statusNorm = String(r?.status || 'draft').trim().toLowerCase();
      const badgeCls =
        statusNorm === 'published'
          ? 'badge-published'
          : statusNorm === 'unpublished'
          ? 'badge-unpublished'
          : 'badge-draft';
      const statusLabel = statusNorm === 'published' ? 'Published' : statusNorm === 'unpublished' ? 'Unpublished' : 'Draft';
      const hasFile = Boolean(r.downloadConfig?.storedFileName);
      const fileBadge = hasFile
        ? `<span class="badge" style="background:#ECFDF5; color:#065F46; border:1px solid #A7F3D0;">File: ${esc(r.downloadConfig.fileName)} (${formatBytes(r.downloadConfig.fileSizeBytes)})</span>`
        : `<span class="badge" style="background:#FFF1F2; color:#9F1239; border:1px solid #FECDD3;">No File Attached</span>`;

      return `
        <article class="event-row" data-resource-id="${esc(r.id)}">
          <img src="${esc(r.coverImage || '/assets/Logo/raagesh-ambattu.png')}" alt="${esc(r.title)}" class="event-thumb" loading="lazy" decoding="async" />
          <div style="min-width:0;">
            <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-bottom:6px;">
              <span class="badge ${badgeCls}">${esc(statusLabel)}</span>
              <span class="badge badge-resource-type">${esc(r.resourceType || 'eBook')}</span>
              ${r.category ? `<span class="badge" style="background:#F1F5F9; color:#334155;">${esc(r.category)}</span>` : ''}
              ${fileBadge}
              <span style="font-size:12px; color:#64748B;">/resources/${esc(r.slug)}</span>
            </div>
            <h3 style="font-size:17px; font-weight:700; color:#102A56; margin-bottom:4px;">${esc(r.title)}</h3>
            <div style="font-size:12.5px; color:#64748B;">
              Leads: <strong>${r.leadCount ?? 0}</strong> · Views: <strong>${r.viewCount ?? 0}</strong> · Downloads: <strong>${r.downloadCount ?? 0}</strong> · Conv: <strong>${r.conversionRate ?? 0}%</strong>
            </div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-primary btn-sm" data-res-action="leads" data-id="${esc(r.id)}">Leads</button>
            <a href="/resources/preview/${encodeURIComponent(r.slug)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Preview</a>
            ${statusNorm === 'published' ? `<a href="/resources/${esc(r.slug)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Live Page</a>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-res-action="edit" data-id="${esc(r.id)}">Edit</button>
            ${statusNorm !== 'published'
              ? `<button type="button" class="btn btn-accent btn-sm" data-res-action="publish" data-id="${esc(r.id)}">Publish</button>`
              : `<button type="button" class="btn btn-outline btn-sm" data-res-action="unpublish" data-id="${esc(r.id)}">Unpublish</button>`}
            <button type="button" class="btn btn-outline btn-sm" data-res-action="duplicate" data-id="${esc(r.id)}">Duplicate</button>
            <button type="button" class="btn btn-danger btn-sm" data-res-action="delete" data-id="${esc(r.id)}">Delete</button>
          </div>
        </article>`;
    })
    .join('');
}

function addResBenefitRow(item = {}) {
  const wrap = $('res-benefits-list');
  if (!wrap) return;
  const esc = helpersRef.esc;
  const div = document.createElement('div');
  div.className = 'repeater-item';
  div.innerHTML = `
    <div class="grid-2">
      <div>
        <label class="field-label">Benefit Heading *</label>
        <input class="input rb-title" value="${esc(item.title || '')}" placeholder="e.g., Release Subconscious Blocks" />
      </div>
      <div>
        <label class="field-label">Benefit Description</label>
        <input class="input rb-desc" value="${esc(item.description || '')}" placeholder="Concise explanation of benefit" />
      </div>
    </div>
    <div style="margin-top:8px; text-align:right;">
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function addResCustomFieldRow(item = {}) {
  const wrap = $('res-custom-fields-list');
  if (!wrap) return;
  const esc = helpersRef.esc;
  const div = document.createElement('div');
  div.className = 'repeater-item';
  div.innerHTML = `
    <div class="grid-3">
      <div>
        <label class="field-label">Field Label</label>
        <input class="input rcf-label" value="${esc(item.label || '')}" placeholder="e.g., Current Focus Area" />
      </div>
      <div>
        <label class="field-label">Field Type</label>
        <select class="select rcf-type">
          <option value="text" ${item.type === 'text' ? 'selected' : ''}>Text</option>
          <option value="textarea" ${item.type === 'textarea' ? 'selected' : ''}>Textarea</option>
          <option value="select" ${item.type === 'select' ? 'selected' : ''}>Dropdown Select</option>
          <option value="number" ${item.type === 'number' ? 'selected' : ''}>Number</option>
        </select>
      </div>
      <div>
        <label class="field-label">Options (comma-separated for Select)</label>
        <input class="input rcf-options" value="${esc(Array.isArray(item.options) ? item.options.join(', ') : '')}" placeholder="Health, Abundance, Clarity" />
      </div>
    </div>
    <div style="margin-top:8px; display:flex; justify-content:space-between; align-items:center;">
      <label style="font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
        <input type="checkbox" class="rcf-required" ${item.required ? 'checked' : ''} /> Required field
      </label>
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function updateResCoverPreviews() {
  const cover = $('res-cover-image')?.value.trim() || '';
  const prev = $('res-preview-cover-img');
  if (prev) {
    if (cover) {
      prev.src = cover;
      prev.classList.remove('hidden');
    } else {
      prev.classList.add('hidden');
    }
  }
  const slugVal = ($('res-slug')?.value || '').trim() || 'your-slug';
  if ($('res-ty-preview-url')) {
    $('res-ty-preview-url').value = `/resources/${slugVal}/thank-you`;
  }
  const tyPreviewBtn = $('res-link-preview-ty');
  if (tyPreviewBtn) {
    if (resState.editingId && slugVal && slugVal !== 'your-slug') {
      tyPreviewBtn.href = `/resources/preview/${encodeURIComponent(slugVal)}/thank-you`;
      tyPreviewBtn.classList.remove('hidden');
    } else {
      tyPreviewBtn.classList.add('hidden');
    }
  }
}

function updateUploadedFileDisplay() {
  const stored = $('res-dl-stored-file')?.value.trim() || '';
  const name = $('res-dl-file-name')?.value.trim() || '';
  const bytes = Number($('res-dl-file-bytes')?.value || 0);
  const badge = $('res-uploaded-file-status');
  const dlLink = $('res-admin-test-download');

  if (!badge) return;
  if (stored && name) {
    badge.innerHTML = `<span style="color:#065F46; font-weight:700;">Attached File:</span> ${helpersRef.esc(name)} (${formatBytes(bytes)})`;
    badge.className = 'alert alert-success';
    badge.style.marginBottom = '0';
    if (dlLink && resState.editingId) {
      dlLink.href = `${RES_API}/resources/${encodeURIComponent(resState.editingId)}/download`;
      dlLink.classList.remove('hidden');
    } else if (dlLink) {
      dlLink.classList.add('hidden');
    }
  } else {
    badge.textContent = 'No downloadable file uploaded yet (PDF, EPUB, DOCX, ZIP, TXT, or MP3 up to 25 MB). Required before publishing.';
    badge.className = 'alert alert-info';
    badge.style.marginBottom = '0';
    dlLink?.classList.add('hidden');
  }
}

export async function openResourceEditor(resource = null) {
  hideResEditorAlert();
  resState.editingId = resource ? resource.id : null;
  resState.slugTouched = Boolean(resource);

  helpersRef.onSwitchView('resources-editor');
  ensureResourceAssetsLoaded();

  $('res-editor-heading').textContent = resource ? `Edit Resource: ${resource.title}` : 'Create New Resource';
  const prevBtn = $('res-btn-preview-saved');
  if (resource) {
    prevBtn.classList.remove('hidden');
    prevBtn.onclick = () => window.open(`/resources/preview/${encodeURIComponent(resource.slug)}`, '_blank', 'noopener,noreferrer');
  } else {
    prevBtn.classList.add('hidden');
  }

  $('res-id').value = resource?.id || '';
  $('res-title').value = resource?.title || '';
  $('res-slug').value = resource?.slug || '';
  $('res-type').value = resource?.resourceType || 'eBook';
  $('res-category').value = resource?.category || 'Inner Transformation';
  $('res-author').value = resource?.author || 'Raagesh Ambattu';
  $('res-cover-image').value = resource?.coverImage || '/assets/Logo/raagesh-ambattu.png';
  $('res-short-tagline').value = resource?.shortTagline || '';
  $('res-short-description').value = resource?.shortDescription || '';
  $('res-full-description').value = resource?.fullDescription || '';

  const lc = resource?.landingContent || {};
  $('res-lc-main-heading').value = lc.mainHeading || '';
  $('res-lc-subheading').value = lc.subheading || '';
  $('res-lc-intro').value = lc.introduction || '';
  $('res-lc-about-heading').value = lc.aboutHeading || 'About the Resource';
  const aboutHtml = lc.aboutContent || (resource?.fullDescription ? `<p>${helpersRef.esc(resource.fullDescription)}</p>` : '');
  if ($('res-lc-about-editor')) $('res-lc-about-editor').innerHTML = aboutHtml;
  if ($('res-lc-about-html')) $('res-lc-about-html').value = aboutHtml;
  $('res-lc-benefits-heading').value = lc.benefitsHeading || 'Key Benefits & Takeaways';
  $('res-lc-benefits-desc').value = lc.benefitsDescription || '';
  $('res-lc-bottom-heading').value = lc.bottomCtaHeading || '';
  $('res-lc-bottom-desc').value = lc.bottomCtaDescription || '';
  $('res-lc-cta-btn').value = lc.ctaButtonText || 'Download Now';

  $('res-benefits-list').innerHTML = '';
  if (Array.isArray(lc.benefitsList) && lc.benefitsList.length) {
    lc.benefitsList.forEach(addResBenefitRow);
  } else if (!resource) {
    addResBenefitRow({ title: 'Practical Clarity Framework', description: 'Step-by-step inner alignment exercises you can apply immediately.' });
    addResBenefitRow({ title: 'Subconscious Pattern Awareness', description: 'Identify and shift repetitive blocks calmly at your own pace.' });
  }

  const dl = resource?.downloadConfig || {};
  $('res-dl-stored-file').value = dl.storedFileName || '';
  $('res-dl-file-name').value = dl.fileName || '';
  $('res-dl-file-mime').value = dl.fileMime || '';
  $('res-dl-file-bytes').value = dl.fileSizeBytes ? String(dl.fileSizeBytes) : '0';
  $('res-dl-btn-text').value = dl.downloadButtonText || 'Download Now';
  $('res-dl-ty-heading').value = dl.thankYouHeading || 'Thank You! Your Resource Is Ready';
  $('res-dl-ty-desc').value = dl.thankYouDescription || '';
  $('res-dl-ty-btn-text').value = dl.thankYouButtonText || 'Download Resource Now';

  const lf = resource?.leadForm || {};
  const f = lf.fields || {};
  $('res-lf-heading').value = lf.heading || 'Get Instant Free Access';
  $('res-lf-desc').value = lf.description || 'Enter your details below to unlock immediate download access.';
  $('res-lf-submit-text').value = lf.submitButtonText || 'Download Now';
  $('res-lf-subnote').value = lf.subNote || '100% Free Digital Download · Instant Access';

  $('res-lf-name-label').value = f.name?.label || 'Full Name';
  $('res-lf-name-req').checked = f.name?.required !== false;
  $('res-lf-email-label').value = f.email?.label || 'Email Address';
  $('res-lf-email-req').checked = f.email?.required !== false;
  $('res-lf-wa-label').value = f.whatsapp?.label || 'WhatsApp Number';
  $('res-lf-wa-enabled').checked = f.whatsapp?.enabled !== false;
  $('res-lf-wa-req').checked = f.whatsapp?.required !== false;
  $('res-lf-loc-label').value = f.location?.label || 'Location / City';
  $('res-lf-loc-enabled').checked = f.location?.enabled !== false;
  $('res-lf-loc-req').checked = Boolean(f.location?.required);

  $('res-custom-fields-list').innerHTML = '';
  (lf.customFields || []).forEach(addResCustomFieldRow);

  const seo = resource?.seo || {};
  $('res-seo-title').value = seo.seoTitle || '';
  $('res-seo-desc').value = seo.metaDescription || '';
  $('res-seo-og-image').value = seo.ogImage || '';

  $('res-status').value = resource?.status || 'draft';
  $('res-show-listing').value = resource?.showOnListing === false ? 'false' : 'true';
  $('res-lf-sheet').value = lf.targetSheet || '';
  $('res-lf-webhook').value = lf.webhookUrl || '';

  updateUploadedFileDisplay();
  updateResCoverPreviews();
}

function collectResourcePayload(overrideStatus = null) {
  if ($('res-lc-about-editor') && $('res-lc-about-html')) {
    $('res-lc-about-html').value = $('res-lc-about-editor').innerHTML.trim();
  }
  const v = (id) => ($(id)?.value || '').trim();
  const benefitsList = [...($('res-benefits-list')?.querySelectorAll('.repeater-item') || [])].map((row, idx) => ({
    number: String(idx + 1).padStart(2, '0'),
    title: row.querySelector('.rb-title')?.value.trim() || '',
    description: row.querySelector('.rb-desc')?.value.trim() || '',
  })).filter((b) => b.title || b.description);

  const customFields = [...($('res-custom-fields-list')?.querySelectorAll('.repeater-item') || [])].map((row) => ({
    label: row.querySelector('.rcf-label')?.value.trim() || '',
    type: row.querySelector('.rcf-type')?.value || 'text',
    options: (row.querySelector('.rcf-options')?.value || '').split(',').map((s) => s.trim()).filter(Boolean),
    required: Boolean(row.querySelector('.rcf-required')?.checked),
  })).filter((c) => c.label);

  return {
    title: v('res-title'),
    slug: v('res-slug'),
    resourceType: v('res-type') || 'eBook',
    category: v('res-category') || 'Inner Transformation',
    author: v('res-author'),
    coverImage: v('res-cover-image') || '/assets/Logo/raagesh-ambattu.png',
    shortTagline: v('res-short-tagline'),
    shortDescription: v('res-short-description'),
    fullDescription: v('res-full-description') || v('res-short-description'),
    status: overrideStatus || v('res-status') || 'draft',
    showOnListing: ($('res-show-listing')?.value || 'true') !== 'false',
    landingContent: {
      mainHeading: v('res-lc-main-heading') || v('res-title'),
      subheading: v('res-lc-subheading') || v('res-short-tagline'),
      introduction: v('res-lc-intro') || v('res-short-description'),
      aboutHeading: v('res-lc-about-heading') || 'About the Resource',
      aboutContent: $('res-lc-about-html')?.value.trim() || '',
      benefitsHeading: v('res-lc-benefits-heading') || 'Key Benefits & Takeaways',
      benefitsDescription: v('res-lc-benefits-desc'),
      benefitsList,
      bottomCtaHeading: v('res-lc-bottom-heading') || `Download ${v('res-title')}`,
      bottomCtaDescription: v('res-lc-bottom-desc'),
      ctaButtonText: v('res-lc-cta-btn') || v('res-dl-btn-text') || 'Download Now',
    },
    downloadConfig: {
      storedFileName: v('res-dl-stored-file'),
      fileName: v('res-dl-file-name'),
      fileMime: v('res-dl-file-mime'),
      fileSizeBytes: Number($('res-dl-file-bytes')?.value || 0),
      downloadButtonText: v('res-dl-btn-text') || 'Download Now',
      thankYouHeading: v('res-dl-ty-heading') || 'Thank You! Your Resource Is Ready',
      thankYouDescription: v('res-dl-ty-desc'),
      thankYouButtonText: v('res-dl-ty-btn-text') || 'Download Resource Now',
    },
    leadForm: {
      heading: v('res-lf-heading') || 'Get Instant Free Access',
      description: v('res-lf-desc'),
      submitButtonText: v('res-lf-submit-text') || 'Download Now',
      subNote: v('res-lf-subnote'),
      fields: {
        name: { enabled: true, required: Boolean($('res-lf-name-req')?.checked), label: v('res-lf-name-label') || 'Full Name' },
        email: { enabled: true, required: Boolean($('res-lf-email-req')?.checked), label: v('res-lf-email-label') || 'Email Address' },
        whatsapp: { enabled: Boolean($('res-lf-wa-enabled')?.checked), required: Boolean($('res-lf-wa-req')?.checked), label: v('res-lf-wa-label') || 'WhatsApp Number' },
        location: { enabled: Boolean($('res-lf-loc-enabled')?.checked), required: Boolean($('res-lf-loc-req')?.checked), label: v('res-lf-loc-label') || 'Location / City' },
      },
      customFields,
      targetSheet: v('res-lf-sheet'),
      webhookUrl: v('res-lf-webhook'),
    },
    seo: {
      seoTitle: v('res-seo-title'),
      metaDescription: v('res-seo-desc'),
      ogImage: v('res-seo-og-image') || v('res-cover-image'),
    },
  };
}

async function saveResourceForm(overrideStatus = null) {
  hideResEditorAlert();
  const payload = collectResourcePayload(overrideStatus);
  const res = resState.editingId
    ? await resFetch(`/resources/${encodeURIComponent(resState.editingId)}`, { method: 'PUT', body: JSON.stringify(payload) })
    : await resFetch('/resources', { method: 'POST', body: JSON.stringify(payload) });

  if (!res.ok) {
    showResEditorAlert(res.data?.error || 'Could not save resource. Check highlighted fields.');
    return;
  }

  await loadResourcesAndAssets();
  helpersRef.showToast(`Resource "${res.data.resource.title}" saved (${res.data.resource.status}).`);
  helpersRef.onSwitchView('resources');
}

// --- RESOURCE LEADS CRM ---
function getResLeadQuery() {
  const p = new URLSearchParams();
  const rId = $('res-lead-resource-filter')?.value || '';
  const st = $('res-lead-status-filter')?.value || '';
  const dFrom = $('res-lead-date-from')?.value || '';
  const dTo = $('res-lead-date-to')?.value || '';
  const q = ($('res-lead-search')?.value || '').trim();
  const sort = $('res-lead-sort')?.value || 'newest';
  if (rId) p.set('resourceId', rId);
  if (st) p.set('status', st);
  if (dFrom) p.set('dateFrom', dFrom);
  if (dTo) p.set('dateTo', dTo);
  if (q) p.set('q', q);
  if (sort) p.set('sort', sort);
  return p.toString();
}

export async function loadResourceLeads() {
  const qs = getResLeadQuery();
  const [leadsRes, analyticsRes] = await Promise.all([
    resFetch(`/leads${qs ? `?${qs}` : ''}`),
    resFetch('/analytics'),
  ]);
  if (leadsRes.ok) resState.leads = leadsRes.data.leads || [];
  if (analyticsRes.ok) resState.analytics = analyticsRes.data;

  renderResourceLeadsKpis();
  renderResourceLeadsTable();
}

function renderResourceLeadsKpis() {
  const wrap = $('res-leads-kpi-grid');
  if (!wrap) return;
  const a = resState.analytics || {};
  const list = resState.leads || [];
  const newCount = list.filter((l) => l.status === 'New Lead').length;
  const dlSum = list.reduce((s, l) => s + Number(l.downloadedCount || 0), 0);
  const uniqRes = new Set(list.map((l) => l.resourceId).filter(Boolean)).size;
  wrap.innerHTML = `
    <div class="stat-card"><div class="stat-label">Filtered Resource Leads</div><div class="stat-value">${list.length}</div></div>
    <div class="stat-card"><div class="stat-label">Total All-Time Leads</div><div class="stat-value">${a.totalLeads ?? list.length}</div></div>
    <div class="stat-card"><div class="stat-label">New Leads</div><div class="stat-value">${newCount}</div></div>
    <div class="stat-card"><div class="stat-label">File Downloads</div><div class="stat-value">${dlSum}</div></div>
    <div class="stat-card"><div class="stat-label">Active Resources</div><div class="stat-value">${uniqRes}</div></div>
  `;
}

function renderResourceLeadsTable() {
  const tbody = $('res-leads-tbody');
  if (!tbody) return;
  const esc = helpersRef.esc;
  if (!resState.leads.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:36px; color:#64748B;">No resource leads match your filters yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = resState.leads
    .map((l) => {
      const dt = new Date(l.submittedAt || l.createdAt || Date.now());
      const dateStr = dt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'short', day: '2-digit' });
      const timeStr = dt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true });
      const pillCls = helpersRef.leadStatusPills[l.status] || 'pill-new-lead';
      const statusOpts = helpersRef.leadStatuses
        .map((st) => `<option value="${esc(st)}" ${st === l.status ? 'selected' : ''}>${esc(st)}</option>`)
        .join('');
      return `
        <tr data-res-lead-id="${esc(l.id)}">
          <td>
            <div style="font-weight:700; color:#102A56;">${esc(l.fullName)}</div>
            <div style="font-size:11px; color:#64748B;">${esc(l.referenceId || l.id)} · <span class="badge badge-resource-type" style="font-size:9.5px; padding:1px 6px;">Resource Lead</span></div>
          </td>
          <td>
            <div style="font-size:12.5px; color:#334155;">${esc(l.email)}</div>
            <div style="font-size:12px; color:#2459A9;">${esc(l.whatsapp || '—')}</div>
          </td>
          <td style="font-size:12.5px;">${esc(l.location || '—')}</td>
          <td>
            <div style="font-weight:600; color:#102A56;">${esc(l.resourceTitle)}</div>
            <div style="font-size:11px; color:#64748B;">${esc(l.resourceType || 'eBook')} · Downloads: ${l.downloadedCount ?? 0}</div>
          </td>
          <td style="font-size:12px; white-space:nowrap;">
            <div>${esc(dateStr)}</div>
            <div style="color:#64748B; font-size:11px;">${esc(timeStr)} IST</div>
          </td>
          <td>
            <div class="status-cell">
              <span class="pill ${pillCls}" data-res-status-badge="${esc(l.id)}">${esc(l.status)}</span>
              <select class="select inline-status-select" data-res-lead-status data-id="${esc(l.id)}">${statusOpts}</select>
            </div>
          </td>
          <td>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-outline btn-sm" data-res-lead-action="view" data-id="${esc(l.id)}">View</button>
              <button type="button" class="btn btn-danger btn-sm" data-res-lead-action="delete" data-id="${esc(l.id)}">Del</button>
            </div>
          </td>
        </tr>`;
    })
    .join('');
}

function openResLeadModal(lead) {
  $('rlm-id').value = lead.id;
  $('rlm-name').value = lead.fullName || '';
  $('rlm-email').value = lead.email || '';
  $('rlm-whatsapp').value = lead.whatsapp || '';
  $('rlm-location').value = lead.location || '';
  $('rlm-status').value = lead.status || 'New Lead';
  $('rlm-notes').value = lead.notes || '';
  $('rlm-meta').innerHTML = `
    <strong>Reference:</strong> ${helpersRef.esc(lead.referenceId || lead.id)} ·
    <strong>Resource:</strong> ${helpersRef.esc(lead.resourceTitle)} (${helpersRef.esc(lead.resourceType || '')}) ·
    <strong>Submitted:</strong> ${helpersRef.esc(lead.submittedAt)} ·
    <strong>Downloads:</strong> ${lead.downloadedCount ?? 0}
    ${Object.keys(lead.customFields || {}).length ? `<div style="margin-top:6px;"><strong>Custom Fields:</strong> ${helpersRef.esc(JSON.stringify(lead.customFields))}</div>` : ''}
  `;
  $('res-lead-modal-alert').classList.add('hidden');
  $('res-lead-modal').classList.remove('hidden');
}

// --- RESOURCE ANALYTICS ---
export async function loadResourceAnalytics() {
  const res = await resFetch('/analytics');
  if (!res.ok) return null;
  resState.analytics = res.data;
  const a = res.data;
  const esc = helpersRef.esc;

  if ($('res-analytics-kpi-grid')) {
    $('res-analytics-kpi-grid').innerHTML = `
      <div class="stat-card"><div class="stat-label">Total Resources</div><div class="stat-value">${a.totalResources ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Published Resources</div><div class="stat-value">${a.publishedResources ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Draft Resources</div><div class="stat-value">${a.draftResources ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Total Resource Leads</div><div class="stat-value">${a.totalLeads ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Resource Page Views</div><div class="stat-value">${a.totalViews ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Form Submissions</div><div class="stat-value">${a.totalSubmissions ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Conversion Rate</div><div class="stat-value">${a.overallConversionRate ?? 0}%</div></div>
      <div class="stat-card"><div class="stat-label">Total File Downloads</div><div class="stat-value">${a.totalDownloads ?? 0}</div></div>
    `;
  }

  if ($('res-analytics-tbody')) {
    const rows = a.byResource || [];
    $('res-analytics-tbody').innerHTML = rows.length
      ? rows
          .map(
            (r) => `
          <tr>
            <td><button type="button" class="btn btn-outline btn-sm" data-jump-res-leads="${esc(r.resourceId)}" style="font-weight:700;">${esc(r.resourceTitle)}</button></td>
            <td>${esc(r.resourceType)}</td>
            <td><span class="badge ${r.status === 'published' ? 'badge-published' : r.status === 'unpublished' ? 'badge-unpublished' : 'badge-draft'}">${esc(r.status)}</span></td>
            <td><strong>${r.views}</strong></td>
            <td><strong>${r.totalLeads}</strong></td>
            <td>${r.downloads}</td>
            <td><strong>${r.conversionRate}%</strong></td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="7" style="text-align:center; padding:28px; color:#64748B;">No resource analytics recorded yet.</td></tr>`;
  }

  return a;
}

export async function getResourceBackupsData() {
  const res = await resFetch('/backups');
  return res.ok ? res.data : { resourcesBackups: [], resourceLeadsBackups: [] };
}

export async function restoreResourceBackup(kind, filename) {
  return resFetch('/backups/restore', {
    method: 'POST',
    body: JSON.stringify({ kind, filename }),
  });
}

export function initResourcesAdminModule(helpers) {
  helpersRef = { ...helpersRef, ...helpers };

  $('res-search-input')?.addEventListener('input', renderResourcesList);
  $('res-status-filter')?.addEventListener('change', renderResourcesList);
  $('res-type-filter')?.addEventListener('change', renderResourcesList);
  $('btn-new-resource')?.addEventListener('click', () => openResourceEditor(null));
  $('btn-res-back-list')?.addEventListener('click', () => helpersRef.onSwitchView('resources'));
  $('btn-res-cancel-edit')?.addEventListener('click', () => helpersRef.onSwitchView('resources'));
  $('btn-res-add-benefit')?.addEventListener('click', () => addResBenefitRow({}));
  $('btn-res-add-custom-field')?.addEventListener('click', () => addResCustomFieldRow({}));

  $('btn-res-load-sample')?.addEventListener('click', async () => {
    const res = await resFetch('/sample-template');
    if (res.ok && res.data?.sample) {
      openResourceEditor(null);
      const s = res.data.sample;
      $('res-title').value = s.title;
      $('res-slug').value = s.slug;
      $('res-type').value = s.resourceType;
      $('res-category').value = s.category;
      $('res-author').value = s.author;
      $('res-short-tagline').value = s.shortTagline;
      $('res-short-description').value = s.shortDescription;
      $('res-full-description').value = s.fullDescription;
      $('res-lc-main-heading').value = s.landingContent.mainHeading;
      $('res-lc-subheading').value = s.landingContent.subheading;
      $('res-lc-intro').value = s.landingContent.introduction;
      $('res-lc-about-heading').value = s.landingContent.aboutHeading;
      if ($('res-lc-about-editor')) $('res-lc-about-editor').innerHTML = s.landingContent.aboutContent;
      $('res-lc-benefits-heading').value = s.landingContent.benefitsHeading;
      $('res-lc-benefits-desc').value = s.landingContent.benefitsDescription;
      $('res-lc-bottom-heading').value = s.landingContent.bottomCtaHeading;
      $('res-lc-bottom-desc').value = s.landingContent.bottomCtaDescription;
      $('res-lc-cta-btn').value = s.landingContent.ctaButtonText;
      $('res-benefits-list').innerHTML = '';
      s.landingContent.benefitsList.forEach(addResBenefitRow);
      $('res-dl-ty-heading').value = s.downloadConfig.thankYouHeading;
      $('res-dl-ty-desc').value = s.downloadConfig.thankYouDescription;
      $('res-dl-ty-btn-text').value = s.downloadConfig.thankYouButtonText;
      updateResCoverPreviews();
      helpersRef.showToast('Sample workbook template loaded into builder.');
    }
  });

  $('res-title')?.addEventListener('input', () => {
    if (!resState.editingId && !resState.slugTouched) {
      $('res-slug').value = helpersRef.slugify($('res-title').value);
      updateResCoverPreviews();
    }
  });
  $('res-slug')?.addEventListener('input', () => {
    resState.slugTouched = true;
    updateResCoverPreviews();
  });
  $('res-cover-image')?.addEventListener('input', updateResCoverPreviews);

  $('res-pick-cover-asset')?.addEventListener('change', (e) => {
    if (e.target.value) {
      $('res-cover-image').value = e.target.value;
      updateResCoverPreviews();
    }
  });
  $('res-pick-og-asset')?.addEventListener('change', (e) => {
    if (e.target.value) $('res-seo-og-image').value = e.target.value;
  });

  const handleCoverUpload = (fileInput, targetInputId) => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showResEditorAlert('Cover image must be under 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await resFetch('/upload-image', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl: reader.result }),
      });
      if (res.ok && res.data?.url) {
        $(targetInputId).value = res.data.url;
        updateResCoverPreviews();
        helpersRef.showToast('Cover image uploaded.');
      } else {
        showResEditorAlert(res.data?.error || 'Cover image upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  $('res-upload-cover-file')?.addEventListener('change', (e) => handleCoverUpload(e.target, 'res-cover-image'));
  $('res-upload-og-file')?.addEventListener('change', (e) => handleCoverUpload(e.target, 'res-seo-og-image'));

  // Resource downloadable file upload (PDF, EPUB, DOCX, ZIP, etc.)
  $('res-upload-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      showResEditorAlert('Downloadable resource file exceeds 25 MB limit.');
      return;
    }
    const badge = $('res-uploaded-file-status');
    if (badge) {
      badge.textContent = `Uploading "${file.name}" (${formatBytes(file.size)})...`;
      badge.className = 'alert alert-info';
    }
    const res = await resFetch(`/upload-file?filename=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      rawBody: true,
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': file.name,
        'X-File-Mime': file.type || '',
      },
      body: file,
    });
    if (res.ok && res.data?.storedFileName) {
      $('res-dl-stored-file').value = res.data.storedFileName;
      $('res-dl-file-name').value = res.data.fileName;
      $('res-dl-file-mime').value = res.data.fileMime;
      $('res-dl-file-bytes').value = String(res.data.fileSizeBytes);
      updateUploadedFileDisplay();
      helpersRef.showToast(`Uploaded "${res.data.fileName}" securely.`);
    } else {
      updateUploadedFileDisplay();
      showResEditorAlert(res.data?.error || 'Failed uploading downloadable resource file.');
    }
  });

  // Rich Text Toolbar for About the Resource
  $('res-about-rte-toolbar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rte-cmd]');
    if (!btn) return;
    const cmd = btn.getAttribute('data-rte-cmd');
    const val = btn.getAttribute('data-rte-val') || null;
    $('res-lc-about-editor')?.focus();
    document.execCommand(cmd, false, val);
  });

  $('resource-builder-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveResourceForm();
  });
  $('btn-res-save-draft')?.addEventListener('click', async () => {
    await saveResourceForm('draft');
  });
  $('btn-res-save-publish')?.addEventListener('click', async () => {
    await saveResourceForm('published');
  });

  // Resources list actions
  $('resources-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-res-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-res-action');
    const id = btn.getAttribute('data-id');
    const r = resState.resources.find((item) => item.id === id);
    if (!r) return;

    if (action === 'edit') {
      openResourceEditor(r);
    } else if (action === 'leads') {
      if ($('res-lead-resource-filter')) $('res-lead-resource-filter').value = r.id;
      helpersRef.onSwitchView('resource-leads', { resourceId: r.id });
    } else if (action === 'publish' || action === 'unpublish') {
      const nextSt = action === 'publish' ? 'published' : 'unpublished';
      const res = await resFetch(`/resources/${encodeURIComponent(id)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: nextSt }),
      });
      if (res.ok) {
        await loadResourcesAndAssets();
        helpersRef.showToast(`Resource "${r.title}" is now ${nextSt}.`);
      } else {
        helpersRef.showToast(res.data?.error || 'Failed to update status.', 'error');
      }
    } else if (action === 'duplicate') {
      const res = await resFetch(`/resources/${encodeURIComponent(id)}/duplicate`, { method: 'POST' });
      if (res.ok) {
        await loadResourcesAndAssets();
        helpersRef.showToast(`Duplicated as "${res.data.resource.title}" (Draft).`);
      } else {
        helpersRef.showToast(res.data?.error || 'Duplicate failed.', 'error');
      }
    } else if (action === 'delete') {
      if (!window.confirm(`Delete resource "${r.title}" (/resources/${r.slug})? A backup will be kept in server/data/backups/resources/.`)) return;
      const res = await resFetch(`/resources/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        await loadResourcesAndAssets();
        helpersRef.showToast(`Deleted "${r.title}".`);
      } else {
        helpersRef.showToast(res.data?.error || 'Delete failed.', 'error');
      }
    }
  });

  // Resource leads filters
  ['res-lead-search', 'res-lead-resource-filter', 'res-lead-status-filter', 'res-lead-date-from', 'res-lead-date-to', 'res-lead-sort'].forEach((id) => {
    $(id)?.addEventListener(id === 'res-lead-search' ? 'input' : 'change', () => loadResourceLeads());
  });

  $('btn-res-export-csv')?.addEventListener('click', () => {
    const qs = getResLeadQuery();
    window.location.href = `${RES_API}/leads/export${qs ? `?${qs}` : ''}`;
  });

  $('res-leads-tbody')?.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-res-lead-status]');
    if (!sel) return;
    const id = sel.getAttribute('data-id');
    const nextStatus = sel.value;
    const badge = document.querySelector(`[data-res-status-badge="${CSS.escape(id)}"]`);
    if (badge) {
      badge.className = `pill ${helpersRef.leadStatusPills[nextStatus] || 'pill-new-lead'}`;
      badge.textContent = nextStatus;
    }
    const res = await resFetch(`/leads/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      helpersRef.showToast(`Resource lead status updated to "${nextStatus}".`);
    } else {
      helpersRef.showToast(res.data?.error || 'Status update failed.', 'error');
      await loadResourceLeads();
    }
  });

  $('res-leads-tbody')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-res-lead-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-res-lead-action');
    const id = btn.getAttribute('data-id');
    const lead = resState.leads.find((l) => l.id === id);
    if (!lead) return;
    if (action === 'view') {
      openResLeadModal(lead);
    } else if (action === 'delete') {
      if (!window.confirm(`Delete resource lead "${lead.fullName}"?`)) return;
      const res = await resFetch(`/leads/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        await loadResourceLeads();
        helpersRef.showToast(`Deleted resource lead "${lead.fullName}".`);
      }
    }
  });

  $('btn-close-res-lead-modal')?.addEventListener('click', () => $('res-lead-modal')?.classList.add('hidden'));
  $('btn-cancel-res-lead-modal')?.addEventListener('click', () => $('res-lead-modal')?.classList.add('hidden'));

  $('res-lead-modal-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('rlm-id').value;
    const payload = {
      fullName: $('rlm-name').value.trim(),
      email: $('rlm-email').value.trim(),
      whatsapp: $('rlm-whatsapp').value.trim(),
      location: $('rlm-location').value.trim(),
      status: $('rlm-status').value,
      notes: $('rlm-notes').value.trim(),
    };
    const res = await resFetch(`/leads/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      $('res-lead-modal-alert').textContent = res.data?.error || 'Failed to update lead.';
      $('res-lead-modal-alert').classList.remove('hidden');
      return;
    }
    $('res-lead-modal').classList.add('hidden');
    await loadResourceLeads();
    helpersRef.showToast('Resource lead updated.');
  });

  $('res-analytics-tbody')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-jump-res-leads]');
    if (!btn) return;
    const rId = btn.getAttribute('data-jump-res-leads');
    if ($('res-lead-resource-filter')) $('res-lead-resource-filter').value = rId;
    helpersRef.onSwitchView('resource-leads', { resourceId: rId });
  });
}
