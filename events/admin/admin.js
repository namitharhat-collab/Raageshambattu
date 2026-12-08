/**
 * Centralized Main Admin Dashboard Studio (Events Management + Resource Management)
 */
import {
  initResourcesAdminModule,
  loadResourcesAndAssets,
  openResourceEditor,
  loadResourceLeads,
  loadResourceAnalytics,
  getResourceBackupsData,
  restoreResourceBackup,
} from '/events/admin/resources-admin.js';

const API_BASE = '/api/events-admin';

const state = {
  events: [],
  assets: [],
  leads: [],
  analytics: null,
  selectedLeadIds: new Set(),
  mainView: 'events',
  focusedEventId: '',
  trendGranularity: 'daily',
  editingId: null,
  activeTab: 'manual',
};

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

async function apiFetch(subpath, options = {}) {
  const res = await fetch(`${API_BASE}${subpath}`, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function showToast(msg, type = 'success') {
  const el = $('global-toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `alert alert-${type}`;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 5000);
}

function showEditorAlert(msg, type = 'error') {
  const el = $('editor-alert');
  if (!el) return;
  el.textContent = msg;
  el.className = `alert alert-${type}`;
  el.classList.remove('hidden');
}

function hideEditorAlert() {
  $('editor-alert')?.classList.add('hidden');
}

function renderStats() {
  const total = state.events.length;
  const published = state.events.filter((e) => e.status === 'published').length;
  const drafts = state.events.filter((e) => e.status === 'draft').length;
  const completed = state.events.filter((e) => e.status === 'completed').length;
  $('stats-grid').innerHTML = `
    <div class="stat-card"><div class="stat-label">Total Events</div><div class="stat-value">${total}</div></div>
    <div class="stat-card"><div class="stat-label">Published Live</div><div class="stat-value">${published}</div></div>
    <div class="stat-card"><div class="stat-label">Drafts</div><div class="stat-value">${drafts}</div></div>
    <div class="stat-card"><div class="stat-label">Completed</div><div class="stat-value">${completed}</div></div>
  `;
}

function renderEventsList() {
  const q = ($('search-input')?.value || '').trim().toLowerCase();
  const st = $('status-filter')?.value || '';
  const filtered = state.events.filter((ev) => {
    if (st && ev.status !== st) return false;
    if (q && !ev.title.toLowerCase().includes(q) && !ev.slug.toLowerCase().includes(q)) return false;
    return true;
  });

  const container = $('events-list');
  if (!filtered.length) {
    container.innerHTML = `<div class="card" style="text-align:center; padding: 40px;">No events match your filters.</div>`;
    return;
  }

  container.innerHTML = filtered
    .map((ev) => {
      const badgeCls =
        ev.status === 'published'
          ? 'badge-published'
          : ev.status === 'completed'
          ? 'badge-completed'
          : 'badge-draft';
      const isLive = ev.status === 'published' || ev.status === 'completed';
      const regClosedPill = ev.registrationStatus === 'closed'
        ? '<span class="badge" style="background:#FEE2E2; color:#991B1B;">Reg Closed</span>'
        : '';
      const hiddenListingPill = ev.showOnListing === false
        ? '<span class="badge" style="background:#F1F5F9; color:#475569;">Hidden from /events</span>'
        : '';
      const modeText = (ev.mode || 'Online') === 'Offline'
        ? `Offline${ev.location ? ` (${ev.location})` : ''}`
        : `Online (${ev.platform || 'Zoom'})`;
      const isPaidEv = ev.payment?.type === 'paid' || Number(ev.price?.amount || 0) > 0;
      const hasValidPayUrl = /^https?:\/\//i.test(String(ev.payment?.pageUrl || '').trim());
      const payRedirectOn = ev.payment?.redirectEnabled !== false;
      const paymentBadge = isPaidEv
        ? `<span class="badge" style="background:#FEF3C7; color:#92400E;">Paid · ${esc((ev.payment?.gateway || 'razorpay') === 'other' ? 'Other Gateway' : 'Razorpay')}</span>`
        : '<span class="badge" style="background:#DCFCE7; color:#166534;">Free</span>';
      const missingPayWarnPill = isPaidEv && payRedirectOn && !hasValidPayUrl
        ? '<span class="badge" style="background:#FEE2E2; color:#991B1B;">⚠ Missing Payment URL</span>'
        : '';
      return `
      <article class="event-row" data-event-id="${esc(ev.id)}">
        <img src="${esc(ev.cardImage || ev.bannerImage)}" alt="${esc(ev.title)}" class="event-thumb" loading="lazy" decoding="async" />
        <div style="min-width: 0;">
          <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:6px;">
            <span class="badge ${badgeCls}">${esc(ev.status)}</span>
            <span class="badge" style="background:#E6F2FF; color:#2459A9;">${esc(ev.eventType || 'Webinar')}</span>
            ${paymentBadge}
            ${missingPayWarnPill}
            ${ev.featured ? '<span class="badge badge-featured">Featured</span>' : ''}
            ${regClosedPill}
            ${hiddenListingPill}
            <span style="font-size:12px; color:#64748B;">/events/${esc(ev.slug)}</span>
          </div>
          <h3 style="font-size:17px; font-weight:700; color:#102A56; margin-bottom:4px;">${esc(ev.title)}</h3>
          <div style="font-size:12.5px; color:#64748B;">
            ${esc(ev.dateDisplay)} · ${esc(ev.timeDisplay)} ${esc(ev.timezone || 'IST')} · ${esc(modeText)} · ${esc(ev.language)} · <strong>${esc(ev.price?.label || '100% Free')}</strong>
          </div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="crm" data-id="${esc(ev.id)}">Leads &amp; Analytics</button>
          <a href="/events/preview/${encodeURIComponent(ev.slug)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Preview</a>
          ${isLive ? `<a href="/events/${esc(ev.slug)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Live Page</a>` : ''}
          <button type="button" class="btn btn-outline btn-sm" data-action="edit" data-id="${esc(ev.id)}">Edit</button>
          ${ev.status !== 'published' ? `<button type="button" class="btn btn-accent btn-sm" data-action="publish" data-id="${esc(ev.id)}">Publish</button>` : `<button type="button" class="btn btn-outline btn-sm" data-action="unpublish" data-id="${esc(ev.id)}">Unpublish</button>`}
          ${ev.status !== 'completed' ? `<button type="button" class="btn btn-outline btn-sm" data-action="complete" data-id="${esc(ev.id)}">Mark Completed</button>` : ''}
          <button type="button" class="btn btn-outline btn-sm" data-action="duplicate" data-id="${esc(ev.id)}">Duplicate</button>
          <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${esc(ev.id)}">Delete</button>
        </div>
      </article>`;
    })
    .join('');
}

function addBenefitRow(item = {}) {
  const wrap = $('benefits-list');
  const div = document.createElement('div');
  div.className = 'repeater-item';
  div.innerHTML = `
    <div class="grid-2">
      <div>
        <label class="field-label">Benefit Title</label>
        <input class="input b-title" value="${esc(item.title || '')}" placeholder="e.g., Inner Cleansing" />
      </div>
      <div>
        <label class="field-label">Description</label>
        <input class="input b-desc" value="${esc(item.description || '')}" placeholder="Short explanation" />
      </div>
    </div>
    <div style="margin-top:8px; text-align:right;">
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function addTopicRow(item = {}) {
  const wrap = $('topics-list');
  const div = document.createElement('div');
  div.className = 'repeater-item';
  const assetOpts = '<option value="">Pick existing asset...</option>' + state.assets.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
  div.innerHTML = `
    <div class="grid-2">
      <div>
        <label class="field-label">Topic Title</label>
        <input class="input t-title" value="${esc(item.title || '')}" placeholder="e.g., Root Beliefs & Emotional Patterns" />
      </div>
      <div>
        <label class="field-label">Topic Image Path / Upload</label>
        <input class="input t-image" value="${esc(item.image || '/images/events/chakra-curriculum-seven-chakras.webp')}" />
        <div class="upload-row" style="margin-top:6px;">
          <input type="file" class="t-upload" accept="image/png,image/jpeg,image/webp" style="font-size:11px;" />
          <select class="select t-pick" style="width:auto; font-size:11px; padding:4px 8px;">${assetOpts}</select>
        </div>
      </div>
    </div>
    <div style="margin-top:8px;">
      <label class="field-label">Topic Description</label>
      <textarea class="textarea t-desc" style="min-height:60px;">${esc(item.description || '')}</textarea>
    </div>
    <div style="margin-top:8px; text-align:right;">
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  const imgInput = div.querySelector('.t-image');
  div.querySelector('.t-pick').addEventListener('change', (e) => {
    if (e.target.value) imgInput.value = e.target.value;
  });
  div.querySelector('.t-upload').addEventListener('change', (e) => handleImageFileUpload(e.target, imgInput));
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function addRelevanceRow(item = {}) {
  const wrap = $('relevance-list');
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'repeater-item';
  div.innerHTML = `
    <div class="grid-2">
      <div>
        <label class="field-label">Audience / Eligibility Point</label>
        <input class="input r-title" value="${esc(item.title || '')}" placeholder="e.g., Individuals feeling emotionally drained" />
      </div>
      <div>
        <label class="field-label">Detail (Optional)</label>
        <input class="input r-desc" value="${esc(item.description || '')}" placeholder="Short explanation" />
      </div>
    </div>
    <div style="margin-top:8px; text-align:right;">
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function renderLearningCards(cards = []) {
  const wrap = $('learning-cards-container');
  if (!wrap) return;
  const normalized = [];
  for (let i = 0; i < 5; i++) {
    const src = cards[i] || {};
    normalized.push({
      number: String(i + 1).padStart(2, '0'),
      title: src.title || '',
      description: src.description || '',
    });
  }
  wrap.innerHTML = normalized.map((c, idx) => `
    <div class="learning-card-item" data-lcard-index="${idx}">
      <span class="learning-card-badge">Card ${c.number}</span>
      <div style="margin-bottom:8px;">
        <label class="field-label">Card Heading</label>
        <input class="input lc-title" value="${esc(c.title)}" placeholder="e.g., Emotional Pattern Clearing" />
      </div>
      <div>
        <label class="field-label">Short Description</label>
        <textarea class="textarea lc-desc" style="min-height:66px;" placeholder="Concise explanation of what participants gain...">${esc(c.description)}</textarea>
      </div>
    </div>
  `).join('');
}

function addSharedTestimonialRow(item = {}) {
  const wrap = $('shared-testimonials-list');
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'repeater-item';
  div.innerHTML = `
    <div class="grid-3">
      <div>
        <label class="field-label">Theme / Category</label>
        <input class="input st-theme" value="${esc(item.theme || '')}" placeholder="Emotional Freedom" />
      </div>
      <div>
        <label class="field-label">Headline Quote *</label>
        <input class="input st-headline" value="${esc(item.headline || '')}" placeholder="I Am Very Much Free" />
      </div>
      <div>
        <label class="field-label">Participant Name / Label</label>
        <input class="input st-participant" value="${esc(item.participant || 'Verified Participant')}" />
      </div>
    </div>
    <div style="margin-top:8px;">
      <label class="field-label">Testimonial Quote *</label>
      <textarea class="textarea st-quote" style="min-height:56px;">${esc(item.quote || '')}</textarea>
    </div>
    <div class="grid-2" style="margin-top:8px;">
      <div>
        <label class="field-label">Video URL (Optional)</label>
        <input class="input st-video" value="${esc(item.videoSrc || '')}" placeholder="/assets/Videos/..." />
      </div>
      <div>
        <label class="field-label">Video Poster Image URL (Optional)</label>
        <input class="input st-poster" value="${esc(item.videoPoster || '')}" placeholder="/assets/Videos/..." />
      </div>
    </div>
    <div style="margin-top:8px; text-align:right;">
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function updatePaymentConfigurationWarning() {
  const warnBox = $('ev-payment-warning');
  if (!warnBox) return;
  const feeType = $('ev-fee-type')?.value || 'free';
  if (feeType !== 'paid') {
    warnBox.classList.add('hidden');
    warnBox.textContent = '';
    return;
  }
  const urlVal = ($('ev-payment-page-url')?.value || '').trim();
  const redirectOn = ($('ev-payment-redirect')?.value || 'enabled') !== 'disabled';
  const hasValidUrl = /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(urlVal);
  if (!urlVal) {
    warnBox.innerHTML = redirectOn
      ? '<strong>Admin Configuration Warning:</strong> Payment Page URL is empty. Registrants will still have their lead saved as <em>Pending</em> and will safely fall back to the Thank You page instead of redirecting to an invalid URL.'
      : '<strong>Notice:</strong> Payment Redirect is disabled and no Payment Page URL is configured. Registrants will be directed to the Thank You page with Payment Status = <em>Pending</em>.';
    warnBox.classList.remove('hidden');
  } else if (!hasValidUrl) {
    warnBox.innerHTML = '<strong>Invalid Payment URL Warning:</strong> Please enter a valid checkout URL starting with <code>https://</code> (or <code>http://</code>). Invalid URLs are blocked from saving or redirecting.';
    warnBox.classList.remove('hidden');
  } else if (!redirectOn) {
    warnBox.innerHTML = '<strong>Notice:</strong> Payment Redirect is currently set to <em>Disable</em>. Registrants will land on the Thank You page instead of redirecting straight to your payment URL.';
    warnBox.classList.remove('hidden');
  } else {
    warnBox.classList.add('hidden');
    warnBox.textContent = '';
  }
}

function toggleEventDetailDependencies() {
  const mode = $('ev-mode')?.value || 'Online';
  $('ev-platform-wrap')?.classList.toggle('hidden', mode !== 'Online');
  $('ev-location-wrap')?.classList.toggle('hidden', mode !== 'Offline');

  const feeType = $('ev-fee-type')?.value || 'free';
  const isPaid = feeType === 'paid';
  $('ev-price-wrap')?.classList.toggle('hidden', !isPaid);
  $('ev-payment-config-wrap')?.classList.toggle('hidden', !isPaid);
  if (!isPaid) {
    if ($('ev-price-amount')) $('ev-price-amount').value = '0';
    if ($('ev-price-label')) $('ev-price-label').value = '100% Free';
  } else if ($('ev-price-amount') && Number($('ev-price-amount').value || 0) <= 0) {
    $('ev-price-amount').value = '499';
    if ($('ev-price-label') && $('ev-price-label').value === '100% Free') {
      $('ev-price-label').value = '₹499';
    }
  }
  updatePaymentConfigurationWarning();

  const slugVal = ($('ev-slug')?.value || '').trim() || 'your-slug';
  if ($('ev-thankyou-preview-url')) {
    $('ev-thankyou-preview-url').value = `/events/${slugVal}/thank-you`;
  }
  const tyLink = $('link-preview-thankyou');
  if (tyLink) {
    if (state.editingId && slugVal && slugVal !== 'your-slug') {
      tyLink.href = `/events/preview/${encodeURIComponent(slugVal)}/thank-you`;
      tyLink.classList.remove('hidden');
    } else {
      tyLink.classList.add('hidden');
    }
  }
}

function addFaqRow(item = {}) {
  const wrap = $('faqs-list');
  const div = document.createElement('div');
  div.className = 'repeater-item';
  div.innerHTML = `
    <div>
      <label class="field-label">Question</label>
      <input class="input f-q" value="${esc(item.question || '')}" placeholder="e.g., Is this session free?" />
    </div>
    <div style="margin-top:8px;">
      <label class="field-label">Answer</label>
      <textarea class="textarea f-a" style="min-height:56px;">${esc(item.answer || '')}</textarea>
    </div>
    <div style="margin-top:8px; text-align:right;">
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function addCustomFieldRow(item = {}) {
  const wrap = $('custom-fields-list');
  if (!wrap) return;
  const div = document.createElement('div');
  div.className = 'repeater-item';
  div.innerHTML = `
    <div class="grid-3">
      <div>
        <label class="field-label">Field Label</label>
        <input class="input cf-label" value="${esc(item.label || '')}" placeholder="e.g., Profession / Goal" />
      </div>
      <div>
        <label class="field-label">Field Type</label>
        <select class="select cf-type">
          <option value="text" ${item.type === 'text' ? 'selected' : ''}>Text</option>
          <option value="textarea" ${item.type === 'textarea' ? 'selected' : ''}>Textarea</option>
          <option value="select" ${item.type === 'select' ? 'selected' : ''}>Dropdown Select</option>
          <option value="number" ${item.type === 'number' ? 'selected' : ''}>Number</option>
        </select>
      </div>
      <div>
        <label class="field-label">Options (comma-separated for Select)</label>
        <input class="input cf-options" value="${esc(Array.isArray(item.options) ? item.options.join(', ') : '')}" placeholder="Option A, Option B" />
      </div>
    </div>
    <div style="margin-top:8px; display:flex; justify-content:space-between; align-items:center;">
      <label style="font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
        <input type="checkbox" class="cf-required" ${item.required ? 'checked' : ''} /> Required field
      </label>
      <button type="button" class="btn btn-danger btn-sm remove-row">Remove</button>
    </div>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  wrap.appendChild(div);
}

function switchEditorTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('[data-editor-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-editor-tab') === tab);
  });
  $('manual-event-form').classList.toggle('hidden', tab !== 'manual');
  $('json-upload-panel').classList.toggle('hidden', tab !== 'json');
}

function updateImagePreviews() {
  const b = $('ev-banner-image').value.trim();
  const c = $('ev-card-image').value.trim();
  if (b) {
    $('preview-banner-img').src = b;
    $('preview-banner-img').classList.remove('hidden');
  } else {
    $('preview-banner-img').classList.add('hidden');
  }
  if (c) {
    $('preview-card-img').src = c;
    $('preview-card-img').classList.remove('hidden');
  } else {
    $('preview-card-img').classList.add('hidden');
  }
}

const TZ_OFFSETS = {
  IST: { offsetStr: '+05:30', offsetMin: 330 },
  UTC: { offsetStr: '+00:00', offsetMin: 0 },
  GMT: { offsetStr: '+00:00', offsetMin: 0 },
  GST: { offsetStr: '+04:00', offsetMin: 240 },
  EST: { offsetStr: '-05:00', offsetMin: -300 },
  PST: { offsetStr: '-08:00', offsetMin: -480 },
};

const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function populateTimeSelects() {
  const hrs = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${pad2(i + 1)}</option>`).join('');
  const mins = Array.from({ length: 60 }, (_, i) => `<option value="${pad2(i)}">${pad2(i)}</option>`).join('');
  ['ev-start-hour', 'ev-end-hour'].forEach((id) => { if ($(id)) $(id).innerHTML = hrs; });
  ['ev-start-min', 'ev-end-min'].forEach((id) => { if ($(id)) $(id).innerHTML = mins; });
}

function getTzInfo(tzKey) {
  const key = String(tzKey || 'IST').trim().toUpperCase();
  return TZ_OFFSETS[key] || TZ_OFFSETS.IST;
}

function to24Hour(hour12, ampm) {
  let h = Number(hour12) || 12;
  if (h === 12) h = 0;
  if (String(ampm).toUpperCase() === 'PM') h += 12;
  return h;
}

function to12HourParts(hour24, min) {
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour: String(h12), min: pad2(min), ampm };
}

function isoToPickerParts(isoStr, tzKey) {
  const ms = isoStr ? Date.parse(isoStr) : NaN;
  if (Number.isNaN(ms)) return null;
  const { offsetMin } = getTzInfo(tzKey);
  const shifted = new Date(ms + offsetMin * 60000);
  const dateStr = `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
  const timeParts = to12HourParts(shifted.getUTCHours(), shifted.getUTCMinutes());
  return { date: dateStr, ...timeParts };
}

function parseLegacyDateTime(ev) {
  const tzKey = ev?.timezone || 'IST';
  let startParts = isoToPickerParts(ev?.startDateISO, tzKey);
  let endParts = isoToPickerParts(ev?.endDateISO, tzKey);

  if (!startParts) {
    // Parse legacy human date strings like "Sunday, 20 December 2026" or "sunday 6 october"
    let fallbackDate = '';
    const dStr = String(ev?.dateDisplay || '');
    const mMatch = dStr.match(/(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?/);
    if (mMatch) {
      const day = Number(mMatch[1]);
      const monName = mMatch[2].toLowerCase();
      const monIdx = MONTHS_LONG.findIndex((m) => m.toLowerCase().startsWith(monName.slice(0, 3)));
      const year = mMatch[3] ? Number(mMatch[3]) : new Date().getUTCFullYear();
      if (monIdx !== -1 && day >= 1 && day <= 31) {
        fallbackDate = `${year}-${pad2(monIdx + 1)}-${pad2(day)}`;
      }
    }
    if (!fallbackDate) {
      const tomorrow = new Date(Date.now() + 86400000 + getTzInfo('IST').offsetMin * 60000);
      fallbackDate = `${tomorrow.getUTCFullYear()}-${pad2(tomorrow.getUTCMonth() + 1)}-${pad2(tomorrow.getUTCDate())}`;
    }

    // Parse legacy time strings like "8:00 PM–9:30 PM" or "8:00–9:30 PM"
    const tStr = String(ev?.timeDisplay || '8:00 PM–9:30 PM');
    const times = [...tStr.matchAll(/(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/gi)];
    const t2AmPm = (times[1]?.[3] || times[0]?.[3] || 'PM').toUpperCase();
    const t1AmPm = (times[0]?.[3] || t2AmPm).toUpperCase();
    startParts = {
      date: fallbackDate,
      hour: times[0] ? String(Math.min(12, Math.max(1, Number(times[0][1])))) : '8',
      min: times[0] ? pad2(Math.min(59, Number(times[0][2]))) : '00',
      ampm: t1AmPm,
    };
    if (!endParts) {
      endParts = {
        date: fallbackDate,
        hour: times[1] ? String(Math.min(12, Math.max(1, Number(times[1][1])))) : '9',
        min: times[1] ? pad2(Math.min(59, Number(times[1][2]))) : '30',
        ampm: t2AmPm,
      };
    }
  } else if (!endParts) {
    endParts = { ...startParts };
  }

  return { startParts, endParts };
}

function formatYmdLong(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${WEEKDAYS_LONG[dt.getUTCDay()]}, ${d} ${MONTHS_LONG[m - 1]} ${y}`;
}

function formatYmdShort(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

function formatDurationMinutes(diffMins) {
  if (diffMins <= 0) return '0 Minutes';
  if (diffMins < 120 && diffMins % 60 !== 0) return `${diffMins} Minutes`;
  if (diffMins < 60) return `${diffMins} Minutes`;
  const days = Math.floor(diffMins / 1440);
  const remAfterDays = diffMins % 1440;
  const hrs = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;
  const parts = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? 'Day' : 'Days'}`);
  if (hrs > 0) parts.push(`${hrs} ${hrs === 1 ? 'Hour' : 'Hours'}`);
  if (mins > 0) parts.push(`${mins} ${mins === 1 ? 'Minute' : 'Minutes'}`);
  return parts.join(' ') || `${diffMins} Minutes`;
}

function computeScheduleFields() {
  const tzKey = ($('ev-timezone')?.value || 'IST').trim() || 'IST';
  const { offsetStr } = getTzInfo(tzKey);
  const sDate = $('ev-start-date')?.value || '';
  const eDate = $('ev-end-date')?.value || '';
  const sH = $('ev-start-hour')?.value || '8';
  const sM = $('ev-start-min')?.value || '00';
  const sAp = $('ev-start-ampm')?.value || 'PM';
  const eH = $('ev-end-hour')?.value || '9';
  const eM = $('ev-end-min')?.value || '30';
  const eAp = $('ev-end-ampm')?.value || 'PM';

  if (!sDate || !eDate) {
    return { valid: false, error: 'Start Date and End Date are required.' };
  }

  const s24 = to24Hour(sH, sAp);
  const e24 = to24Hour(eH, eAp);
  const startDateISO = `${sDate}T${pad2(s24)}:${pad2(sM)}:00${offsetStr}`;
  const endDateISO = `${eDate}T${pad2(e24)}:${pad2(eM)}:00${offsetStr}`;
  const startMs = Date.parse(startDateISO);
  const endMs = Date.parse(endDateISO);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { valid: false, error: 'Invalid start or end date/time selection.' };
  }
  if (endMs < startMs) {
    return { valid: false, error: 'End date and time cannot be earlier than the start date and time.', startDateISO, endDateISO };
  }

  const startTimeLabel = `${Number(sH)}:${pad2(sM)} ${sAp}`;
  const endTimeLabel = `${Number(eH)}:${pad2(eM)} ${eAp}`;
  const timeDisplay = `${startTimeLabel}–${endTimeLabel}`;
  const timeShort = sAp === eAp
    ? `${Number(sH)}:${pad2(sM)}–${Number(eH)}:${pad2(eM)} ${eAp}`
    : timeDisplay;

  let dateDisplay;
  let dateShort;
  if (sDate === eDate) {
    dateDisplay = formatYmdLong(sDate);
    dateShort = formatYmdShort(sDate);
  } else {
    const [sy, sm, sd] = sDate.split('-').map(Number);
    const [ey, em, ed] = eDate.split('-').map(Number);
    const sdt = new Date(Date.UTC(sy, sm - 1, sd));
    const edt = new Date(Date.UTC(ey, em - 1, ed));
    dateDisplay = `${WEEKDAYS_SHORT[sdt.getUTCDay()]}, ${sd} ${MONTHS_SHORT[sm - 1]} ${sy} – ${WEEKDAYS_SHORT[edt.getUTCDay()]}, ${ed} ${MONTHS_SHORT[em - 1]} ${ey}`;
    dateShort = `${sd} ${MONTHS_SHORT[sm - 1]} – ${ed} ${MONTHS_SHORT[em - 1]} ${ey}`;
  }

  const diffMins = Math.round((endMs - startMs) / 60000);
  const autoDuration = formatDurationMinutes(diffMins);

  return {
    valid: true,
    startDateISO,
    endDateISO,
    timezone: tzKey,
    dateDisplay,
    dateShort,
    timeDisplay,
    timeShort,
    autoDuration,
  };
}

function updateScheduleUiPreview(autoFillDuration = false) {
  const errEl = $('schedule-validation-error');
  const prevEl = $('schedule-preview-text');
  const sched = computeScheduleFields();
  if (!sched.valid) {
    if (errEl) {
      errEl.textContent = sched.error;
      errEl.classList.remove('hidden');
    }
    if (prevEl) prevEl.textContent = 'Fix end date/time to preview formatted schedule';
    return sched;
  }
  if (errEl) errEl.classList.add('hidden');
  if (autoFillDuration && $('ev-duration')) {
    $('ev-duration').value = sched.autoDuration;
  }
  const durLabel = ($('ev-duration')?.value || sched.autoDuration).trim();
  if (prevEl) {
    prevEl.textContent = `${sched.dateDisplay} · ${sched.timeDisplay} ${sched.timezone} (${durLabel})`;
  }
  return sched;
}

function setTimezoneSelectValue(tzVal) {
  const sel = $('ev-timezone');
  if (!sel) return;
  const val = String(tzVal || 'IST').trim() || 'IST';
  if (![...sel.options].some((o) => o.value === val)) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    sel.appendChild(opt);
  }
  sel.value = val;
}

function syncAboutEditorToInput() {
  const editor = $('ev-about-editor');
  const hidden = $('ev-about-html');
  if (editor && hidden) {
    hidden.value = editor.innerHTML;
  }
}

function populateForm(ev = null) {
  hideEditorAlert();
  state.editingId = ev ? ev.id : null;
  $('editor-heading').textContent = ev ? `Edit Event: ${ev.title}` : 'Create New Event';
  const prevBtn = $('btn-preview-saved');
  if (ev) {
    prevBtn.classList.remove('hidden');
    prevBtn.onclick = () => window.open(`/events/preview/${encodeURIComponent(ev.slug)}`, '_blank');
  } else {
    prevBtn.classList.add('hidden');
  }

  $('ev-id').value = ev?.id || '';
  $('ev-title').value = ev?.title || '';
  $('ev-slug').value = ev?.slug || '';
  if ($('ev-event-type')) $('ev-event-type').value = ev?.eventType || 'Webinar';
  if ($('ev-short-tagline')) $('ev-short-tagline').value = ev?.shortTagline || ev?.subtitle || '';
  $('ev-status').value = ev?.status || 'draft';
  if ($('ev-reg-status')) $('ev-reg-status').value = ev?.registrationStatus || 'open';
  if ($('ev-show-on-listing')) $('ev-show-on-listing').value = ev?.showOnListing === false ? 'false' : 'true';
  if ($('ev-max-participants')) $('ev-max-participants').value = ev?.maxParticipants ? String(ev.maxParticipants) : '';
  if ($('ev-reg-deadline')) {
    const dl = String(ev?.registrationDeadline || '');
    $('ev-reg-deadline').value = dl ? dl.slice(0, 16) : '';
  }
  $('ev-lang-code').value = ev?.htmlLang || 'en';
  $('ev-featured').checked = Boolean(ev?.featured);
  if ($('ev-badge')) $('ev-badge').value = ev?.badgeText || 'FREE LIVE WEBINAR · IN MALAYALAM';
  if ($('ev-headline')) $('ev-headline').value = ev?.headline || '';
  $('ev-description').value = ev?.shortDescription || ev?.description || '';
  $('ev-banner-image').value = ev?.bannerImage || '/images/events/hooponopono-webinar-banner.png';
  $('ev-card-image').value = ev?.cardImage || '/images/events/hooponopono-webinar-event.webp';

  const editor = $('ev-about-editor');
  if (editor) {
    let rawAbout = ev?.aboutHtml || '';
    if (!rawAbout && ev?.awarenessSection?.paragraphs?.length) {
      rawAbout = ev.awarenessSection.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('');
    } else if (!rawAbout && ev?.description) {
      rawAbout = `<p>${esc(ev.description)}</p>`;
    }
    editor.innerHTML = rawAbout;
    syncAboutEditorToInput();
  }

  setTimezoneSelectValue(ev?.timezone || 'IST');
  const { startParts, endParts } = parseLegacyDateTime(ev);
  $('ev-start-date').value = startParts.date;
  $('ev-start-hour').value = startParts.hour;
  $('ev-start-min').value = startParts.min;
  $('ev-start-ampm').value = startParts.ampm;
  $('ev-end-date').value = endParts.date;
  $('ev-end-hour').value = endParts.hour;
  $('ev-end-min').value = endParts.min;
  $('ev-end-ampm').value = endParts.ampm;

  $('ev-duration').value = ev?.duration || computeScheduleFields().autoDuration || '90 Minutes';
  if ($('ev-date-short')) $('ev-date-short').value = (ev?.dateShort && ev.dateShort !== ev.dateDisplay) ? ev.dateShort : '';
  if ($('ev-time-short')) $('ev-time-short').value = (ev?.timeShort && ev.timeShort !== ev.timeDisplay) ? ev.timeShort : '';
  if ($('ev-access-note')) $('ev-access-note').value = ev?.accessNote || '';
  if ($('ev-mode')) $('ev-mode').value = ev?.mode || 'Online';
  if ($('ev-platform')) $('ev-platform').value = ev?.platform || 'Zoom';
  if ($('ev-location')) $('ev-location').value = ev?.location || '';
  if ($('ev-category')) $('ev-category').value = ev?.category || '';
  $('ev-language').value = ev?.language || 'Malayalam';
  $('ev-format').value = ev?.format || 'Live Online Webinar';

  const priceAmt = Number(ev?.price?.amount ?? 0);
  const isPaidEv = ev?.payment?.type === 'paid' || priceAmt > 0;
  if ($('ev-fee-type')) $('ev-fee-type').value = isPaidEv ? 'paid' : 'free';
  $('ev-price-amount').value = priceAmt;
  if ($('ev-price-currency')) $('ev-price-currency').value = ev?.price?.currency || 'INR';
  $('ev-price-label').value = ev?.price?.label || (isPaidEv ? `₹${priceAmt}` : '100% Free');
  if ($('ev-payment-gateway')) {
    $('ev-payment-gateway').value = ev?.payment?.gateway === 'other' ? 'other' : 'razorpay';
  }
  if ($('ev-payment-page-url')) {
    $('ev-payment-page-url').value = ev?.payment?.pageUrl || '';
  }
  if ($('ev-payment-redirect')) {
    $('ev-payment-redirect').value = ev?.payment?.redirectEnabled === false ? 'disabled' : 'enabled';
  }
  updateScheduleUiPreview(false);

  $('ev-reg-heading').value = ev?.registrationForm?.heading || 'Reserve Your Spot';
  $('ev-reg-btn').value = ev?.registrationForm?.submitButtonText || 'Reserve My Spot';
  $('ev-reg-subheading').value = ev?.registrationForm?.subheading || '';
  $('ev-reg-sheet').value = ev?.registrationForm?.targetSheet || '';
  $('ev-reg-webhook').value = ev?.registrationForm?.webhookUrl || '';
  if ($('ev-reg-external')) $('ev-reg-external').value = ev?.registrationForm?.externalUrl || '';
  if ($('ev-reg-badge')) $('ev-reg-badge').value = ev?.registrationForm?.badgeText || '';
  if ($('ev-reg-schedule')) $('ev-reg-schedule').value = '';
  if ($('ev-reg-subnote')) $('ev-reg-subnote').value = ev?.registrationForm?.subNote || '';
  if ($('ev-reg-fullname-label')) $('ev-reg-fullname-label').value = ev?.registrationForm?.fullNameLabel || '';
  if ($('ev-reg-email-label')) $('ev-reg-email-label').value = ev?.registrationForm?.emailLabel || '';
  if ($('ev-reg-phone-label')) $('ev-reg-phone-label').value = ev?.registrationForm?.phoneLabel || ev?.registrationForm?.whatsappLabel || '';
  if ($('ev-reg-city-label')) $('ev-reg-city-label').value = ev?.registrationForm?.cityLabel || '';
  if ($('ev-reg-show-city')) $('ev-reg-show-city').checked = ev?.registrationForm?.showCity !== false;
  if ($('ev-reg-show-wa-consent')) $('ev-reg-show-wa-consent').checked = ev?.registrationForm?.showWhatsappConsent !== false;
  if ($('ev-reg-wa-consent-label')) $('ev-reg-wa-consent-label').value = ev?.registrationForm?.whatsappConsentLabel || '';
  if ($('ev-redirect-after-reg')) $('ev-redirect-after-reg').checked = ev?.registrationForm?.redirectAfterRegistration !== false;

  $('ev-zoom-url').value = ev?.zoom?.registrationUrl || '';
  $('ev-zoom-id').value = ev?.zoom?.meetingId || '';
  $('ev-zoom-passcode').value = ev?.zoom?.passcode || '';
  $('ev-whatsapp-url').value = ev?.zoom?.whatsappCommunityUrl || '';
  $('ev-zoom-redirect').value = ev?.zoom?.autoRedirectSeconds ?? 10;
  if ($('ev-zoom-ty-headline')) $('ev-zoom-ty-headline').value = ev?.zoom?.thankYouHeadline || '';
  if ($('ev-zoom-ty-subheading')) $('ev-zoom-ty-subheading').value = ev?.zoom?.thankYouSubheading || '';

  const seedCards = (ev?.learningCards && ev.learningCards.length)
    ? ev.learningCards
    : (ev?.topics || []).slice(0, 5).map((t, i) => ({
        number: String(i + 1).padStart(2, '0'),
        title: t.title || '',
        description: t.description || '',
      }));
  renderLearningCards(seedCards);

  if ($('ev-cta-final-title')) $('ev-cta-final-title').value = ev?.ctaSections?.finalTitle || '';
  if ($('ev-cta-final-btn')) $('ev-cta-final-btn').value = ev?.ctaSections?.finalButtonText || 'RESERVE MY SPOT';
  $('ev-seo-title').value = ev?.seo?.metaTitle || '';
  $('ev-seo-keywords').value = ev?.seo?.keywords || '';
  $('ev-seo-desc').value = ev?.seo?.metaDescription || '';

  if ($('faqs-list')) {
    $('faqs-list').innerHTML = '';
    (ev?.faqs || []).forEach(addFaqRow);
  }
  if ($('custom-fields-list')) {
    $('custom-fields-list').innerHTML = '';
    (ev?.registrationForm?.customFields || []).forEach(addCustomFieldRow);
  }

  $('json-textarea').value = ev ? JSON.stringify(ev, null, 2) : '';
  $('json-validation-output').classList.add('hidden');
  toggleEventDetailDependencies();
  updateImagePreviews();
}

function collectManualFormPayload() {
  syncAboutEditorToInput();
  const learningCards = [...($('learning-cards-container')?.querySelectorAll('.learning-card-item') || [])].map((cardEl, idx) => ({
    number: String(idx + 1).padStart(2, '0'),
    title: cardEl.querySelector('.lc-title')?.value.trim() || '',
    description: cardEl.querySelector('.lc-desc')?.value.trim() || '',
  })).filter((c) => c.title || c.description);

  const faqs = [...($('faqs-list')?.querySelectorAll('.repeater-item') || [])].map((row) => ({
    question: row.querySelector('.f-q').value.trim(),
    answer: row.querySelector('.f-a').value.trim(),
  })).filter((f) => f.question && f.answer);

  const customFields = [...($('custom-fields-list')?.querySelectorAll('.repeater-item') || [])].map((row) => ({
    label: row.querySelector('.cf-label').value.trim(),
    type: row.querySelector('.cf-type').value,
    options: row.querySelector('.cf-options').value.split(',').map((s) => s.trim()).filter(Boolean),
    required: row.querySelector('.cf-required').checked,
  })).filter((c) => c.label);

  const optVal = (id) => ($(id)?.value || '').trim();
  const isPaid = ($('ev-fee-type')?.value || 'free') === 'paid';
  const rawAmt = Number($('ev-price-amount')?.value || 0);
  const priceAmount = isPaid ? (Number.isNaN(rawAmt) ? 0 : rawAmt) : 0;
  const currency = optVal('ev-price-currency') || 'INR';
  const priceLabel = isPaid
    ? (optVal('ev-price-label') || `${currency} ${priceAmount}`)
    : '100% Free';

  const mode = optVal('ev-mode') || 'Online';
  const platform = mode === 'Online' ? (optVal('ev-platform') || 'Zoom') : '';
  const location = mode === 'Offline' ? optVal('ev-location') : '';
  const sched = computeScheduleFields();
  const maxPVal = optVal('ev-max-participants');
  const maxParticipants = maxPVal ? Number(maxPVal) : null;
  const dlRaw = optVal('ev-reg-deadline');
  const registrationDeadline = dlRaw ? `${dlRaw}:00+05:30` : '';
  const shortTagline = optVal('ev-short-tagline');
  const redirectAfterReg = $('ev-redirect-after-reg') ? $('ev-redirect-after-reg').checked : true;

  let customError = sched.valid ? '' : sched.error;
  if (!customError && mode === 'Offline' && !location) {
    customError = 'Location is required when Event Mode is set to Offline.';
  }

  return {
    _scheduleError: customError,
    title: optVal('ev-title'),
    slug: optVal('ev-slug'),
    eventType: optVal('ev-event-type') || 'Webinar',
    shortTagline,
    subtitle: shortTagline,
    headline: optVal('ev-headline'),
    shortDescription: optVal('ev-description'),
    description: optVal('ev-description'),
    aboutHtml: optVal('ev-about-html'),
    bannerImage: optVal('ev-banner-image'),
    cardImage: optVal('ev-card-image') || optVal('ev-banner-image'),
    status: optVal('ev-status') || 'draft',
    registrationStatus: optVal('ev-reg-status') || 'open',
    showOnListing: ($('ev-show-on-listing')?.value || 'true') !== 'false',
    maxParticipants,
    registrationDeadline,
    htmlLang: optVal('ev-lang-code') || 'en',
    featured: $('ev-featured') ? $('ev-featured').checked : false,
    mode,
    platform,
    location,
    category: optVal('ev-category'),
    dateDisplay: sched.dateDisplay || '',
    dateShort: optVal('ev-date-short') || sched.dateShort || '',
    timeDisplay: sched.timeDisplay || '',
    timeShort: optVal('ev-time-short') || sched.timeShort || '',
    accessNote: optVal('ev-access-note'),
    duration: optVal('ev-duration') || sched.autoDuration || '90 Minutes',
    timezone: sched.timezone || 'IST',
    language: optVal('ev-language') || 'Malayalam',
    format: optVal('ev-format') || (mode === 'Offline' ? 'In-Person Event' : `Live Online ${optVal('ev-event-type') || 'Webinar'}`),
    startDateISO: sched.startDateISO || '',
    endDateISO: sched.endDateISO || '',
    price: {
      amount: priceAmount,
      currency,
      label: priceLabel,
    },
    payment: {
      type: isPaid ? 'paid' : 'free',
      gateway: isPaid ? (optVal('ev-payment-gateway') === 'other' ? 'other' : 'razorpay') : 'none',
      pageUrl: isPaid ? optVal('ev-payment-page-url') : '',
      redirectEnabled: isPaid ? (($('ev-payment-redirect')?.value || 'enabled') !== 'disabled') : false,
    },
    learningCards,
    faqs,
    registrationForm: {
      enabled: true,
      heading: optVal('ev-reg-heading') || 'Reserve Your Spot',
      subheading: optVal('ev-reg-subheading'),
      submitButtonText: optVal('ev-reg-btn') || 'Reserve My Spot',
      badgeText: optVal('ev-reg-badge'),
      scheduleText: optVal('ev-reg-schedule'),
      subNote: optVal('ev-reg-subnote'),
      fullNameLabel: optVal('ev-reg-fullname-label'),
      emailLabel: optVal('ev-reg-email-label'),
      whatsappLabel: optVal('ev-reg-phone-label'),
      phoneLabel: optVal('ev-reg-phone-label'),
      cityLabel: optVal('ev-reg-city-label'),
      showCity: $('ev-reg-show-city') ? $('ev-reg-show-city').checked : true,
      showWhatsappConsent: $('ev-reg-show-wa-consent') ? $('ev-reg-show-wa-consent').checked : true,
      whatsappConsentLabel: optVal('ev-reg-wa-consent-label'),
      redirectAfterRegistration: redirectAfterReg,
      targetSheet: optVal('ev-reg-sheet'),
      webhookUrl: optVal('ev-reg-webhook'),
      externalUrl: optVal('ev-reg-external'),
      customFields,
    },
    zoom: {
      registrationUrl: optVal('ev-zoom-url'),
      meetingId: optVal('ev-zoom-id'),
      passcode: optVal('ev-zoom-passcode'),
      whatsappCommunityUrl: optVal('ev-whatsapp-url'),
      autoRedirectSeconds: Number($('ev-zoom-redirect')?.value || 0),
      thankYouHeadline: optVal('ev-zoom-ty-headline'),
      thankYouSubheading: optVal('ev-zoom-ty-subheading'),
    },
    ctaSections: {
      finalTitle: optVal('ev-cta-final-title'),
      finalButtonText: optVal('ev-cta-final-btn') || 'RESERVE MY SPOT',
    },
    seo: {
      metaTitle: optVal('ev-seo-title'),
      metaDescription: optVal('ev-seo-desc'),
      keywords: optVal('ev-seo-keywords'),
    },
  };
}

async function openEditor(ev = null, tab = 'manual') {
  switchMainView('events');
  $('list-panel').classList.add('hidden');
  $('editor-panel').classList.remove('hidden');
  await ensureEventAssetsLoaded();
  populateForm(ev);
  switchEditorTab(tab);
}

function closeEditor() {
  $('editor-panel').classList.add('hidden');
  $('list-panel').classList.remove('hidden');
  state.editingId = null;
}

let _eventAssetsLoaded = false;
async function ensureEventAssetsLoaded(force = false) {
  if (_eventAssetsLoaded && !force && state.assets.length) return;
  const assetRes = await apiFetch('/assets');
  if (assetRes.ok && assetRes.data?.images) {
    state.assets = assetRes.data.images;
    _eventAssetsLoaded = true;
    const opts = '<option value="">Or pick existing asset...</option>' + state.assets.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
    if ($('pick-banner-asset')) $('pick-banner-asset').innerHTML = opts;
    if ($('pick-card-asset')) $('pick-card-asset').innerHTML = opts;
    if ($('pick-shared-speaker-asset')) $('pick-shared-speaker-asset').innerHTML = opts;
  }
}

async function loadEventsAndAssets(options = {}) {
  const { includeAssets = false } = options;
  const tasks = [apiFetch('/events')];
  if (includeAssets) tasks.push(apiFetch('/assets'));
  const [evRes, assetRes] = await Promise.all(tasks);
  if (evRes.ok && evRes.data?.events) {
    state.events = evRes.data.events;
    renderStats();
    renderEventsList();
    populateEventFilterDropdowns();
  }
  if (assetRes?.ok && assetRes.data?.images) {
    state.assets = assetRes.data.images;
    _eventAssetsLoaded = true;
    const opts = '<option value="">Or pick existing asset...</option>' + state.assets.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
    if ($('pick-banner-asset')) $('pick-banner-asset').innerHTML = opts;
    if ($('pick-card-asset')) $('pick-card-asset').innerHTML = opts;
    if ($('pick-shared-speaker-asset')) $('pick-shared-speaker-asset').innerHTML = opts;
  }
}

async function handleImageFileUpload(fileInput, targetInputOrEl) {
  const file = fileInput.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const res = await apiFetch('/upload-image', {
      method: 'POST',
      body: JSON.stringify({ filename: file.name, dataUrl: reader.result }),
    });
    if (res.ok && res.data?.url) {
      const targetEl = typeof targetInputOrEl === 'string' ? $(targetInputOrEl) : targetInputOrEl;
      if (targetEl) targetEl.value = res.data.url;
      updateImagePreviews();
      showToast(`Uploaded ${res.data.filename}`);
    } else {
      showEditorAlert(res.data?.error || 'Image upload failed.');
    }
  };
  reader.readAsDataURL(file);
}

async function boot() {
  const session = await apiFetch('/session');
  if (!session.data?.configured) {
    $('login-view').classList.remove('hidden');
    $('login-alert').textContent = 'EVENTS_ADMIN_PASSWORD is not configured in .env on the server.';
    $('login-alert').classList.remove('hidden');
    return;
  }

  if (session.data?.authenticated) {
    $('login-view').classList.add('hidden');
    $('dashboard-view').classList.remove('hidden');
    $('topbar-actions').classList.remove('hidden');
    $('admin-user-label').textContent = `Signed in as ${session.data.user}`;
    initResourcesAdminModule({
      esc,
      slugify,
      showToast,
      leadStatuses: LEAD_STATUSES,
      leadStatusPills: LEAD_STATUS_PILLS,
      onSwitchView: (targetView) => switchMainView(targetView),
    });
    await Promise.all([loadEventsAndAssets({ includeAssets: false }), loadResourcesAndAssets({ includeAssets: false })]);
    const hashView = (window.location.hash || '').replace(/^#/, '').trim();
    const allowedViews = ['overview', 'events', 'leads', 'analytics', 'shared', 'resources', 'resource-leads', 'resource-analytics'];
    const initialView = allowedViews.includes(hashView) ? hashView : 'overview';
    await switchMainView(initialView);
  } else {
    $('login-view').classList.remove('hidden');
  }
}

// Event Listeners
$('login-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-alert').classList.add('hidden');
  const username = $('login-username').value.trim();
  const password = $('login-password').value;
  const res = await apiFetch('/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  if (res.ok) {
    window.location.reload();
  } else {
    $('login-alert').textContent = res.data?.error || 'Invalid credentials.';
    $('login-alert').classList.remove('hidden');
  }
});

$('btn-logout')?.addEventListener('click', async () => {
  await apiFetch('/logout', { method: 'POST' });
  window.location.reload();
});

$('search-input')?.addEventListener('input', renderEventsList);
$('status-filter')?.addEventListener('change', renderEventsList);
$('btn-new-manual')?.addEventListener('click', () => openEditor(null, 'manual'));
$('btn-new-json')?.addEventListener('click', () => openEditor(null, 'json'));
$('btn-back-list')?.addEventListener('click', closeEditor);
$('btn-cancel-edit')?.addEventListener('click', closeEditor);

document.querySelectorAll('[data-editor-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchEditorTab(btn.getAttribute('data-editor-tab')));
});

$('ev-title')?.addEventListener('input', () => {
  if (!state.editingId) {
    $('ev-slug').value = slugify($('ev-title').value);
    toggleEventDetailDependencies();
  }
});
$('ev-slug')?.addEventListener('input', toggleEventDetailDependencies);
$('ev-mode')?.addEventListener('change', toggleEventDetailDependencies);
$('ev-fee-type')?.addEventListener('change', toggleEventDetailDependencies);
$('ev-payment-gateway')?.addEventListener('change', updatePaymentConfigurationWarning);
$('ev-payment-redirect')?.addEventListener('change', updatePaymentConfigurationWarning);
$('ev-payment-page-url')?.addEventListener('input', updatePaymentConfigurationWarning);

$('about-rte-toolbar')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-rte-cmd]');
  if (!btn) return;
  const cmd = btn.getAttribute('data-rte-cmd');
  const val = btn.getAttribute('data-rte-val') || null;
  $('ev-about-editor')?.focus();
  document.execCommand(cmd, false, val);
  syncAboutEditorToInput();
});
$('ev-about-editor')?.addEventListener('input', syncAboutEditorToInput);

$('ev-banner-image')?.addEventListener('input', updateImagePreviews);
$('ev-card-image')?.addEventListener('input', updateImagePreviews);
$('pick-banner-asset')?.addEventListener('change', (e) => {
  if (e.target.value) {
    $('ev-banner-image').value = e.target.value;
    updateImagePreviews();
  }
});
$('pick-card-asset')?.addEventListener('change', (e) => {
  if (e.target.value) {
    $('ev-card-image').value = e.target.value;
    updateImagePreviews();
  }
});
$('upload-banner-file')?.addEventListener('change', (e) => handleImageFileUpload(e.target, 'ev-banner-image'));
$('upload-card-file')?.addEventListener('change', (e) => handleImageFileUpload(e.target, 'ev-card-image'));
$('upload-shared-speaker-file')?.addEventListener('change', async (e) => {
  await handleImageFileUpload(e.target, 'shared-speaker-image');
  const prev = $('preview-shared-speaker-img');
  const val = $('shared-speaker-image')?.value;
  if (prev && val) { prev.src = val; prev.classList.remove('hidden'); }
});
$('pick-shared-speaker-asset')?.addEventListener('change', (e) => {
  if (e.target.value && $('shared-speaker-image')) {
    $('shared-speaker-image').value = e.target.value;
    const prev = $('preview-shared-speaker-img');
    if (prev) { prev.src = e.target.value; prev.classList.remove('hidden'); }
  }
});
$('shared-speaker-image')?.addEventListener('input', (e) => {
  const prev = $('preview-shared-speaker-img');
  if (prev) {
    if (e.target.value.trim()) { prev.src = e.target.value.trim(); prev.classList.remove('hidden'); }
    else prev.classList.add('hidden');
  }
});

populateTimeSelects();

['ev-start-date', 'ev-start-hour', 'ev-start-min', 'ev-start-ampm', 'ev-end-date', 'ev-end-hour', 'ev-end-min', 'ev-end-ampm', 'ev-timezone'].forEach((id) => {
  $(id)?.addEventListener('change', () => updateScheduleUiPreview(true));
});
$('ev-duration')?.addEventListener('input', () => updateScheduleUiPreview(false));

$('btn-add-faq')?.addEventListener('click', () => addFaqRow());
$('btn-add-custom-field')?.addEventListener('click', () => addCustomFieldRow());
$('btn-add-shared-testimonial')?.addEventListener('click', () => addSharedTestimonialRow());

$('manual-event-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideEditorAlert();
  const payload = collectManualFormPayload();
  if (payload._scheduleError) {
    updateScheduleUiPreview(false);
    showEditorAlert(payload._scheduleError);
    $('schedule-validation-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  delete payload._scheduleError;
  const res = state.editingId
    ? await apiFetch(`/events/${encodeURIComponent(state.editingId)}`, { method: 'PUT', body: JSON.stringify(payload) })
    : await apiFetch('/events', { method: 'POST', body: JSON.stringify(payload) });

  if (!res.ok) {
    const errText = res.data?.errors
      ? Object.entries(res.data.errors).map(([k, v]) => `${k}: ${v}`).join(' | ')
      : (res.data?.error || 'Failed to save event.');
    showEditorAlert(errText);
    return;
  }

  await loadEventsAndAssets();
  closeEditor();
  showToast(`Saved "${res.data.event.title}" (${res.data.event.status}).`);
});

$('btn-load-sample')?.addEventListener('click', async () => {
  const res = await apiFetch('/sample-json');
  if (res.ok && res.data?.sample) {
    $('json-textarea').value = JSON.stringify(res.data.sample, null, 2);
    $('json-validation-output').classList.add('hidden');
  }
});

$('btn-download-sample')?.addEventListener('click', async () => {
  const res = await apiFetch('/sample-json');
  if (res.ok && res.data?.sample) {
    const blob = new Blob([JSON.stringify(res.data.sample, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sample-event-schema.json';
    a.click();
  }
});

$('json-file-input')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    $('json-textarea').value = String(reader.result || '');
  };
  reader.readAsText(file);
});

$('btn-validate-json')?.addEventListener('click', async () => {
  const out = $('json-validation-output');
  let parsed;
  try {
    parsed = JSON.parse($('json-textarea').value);
  } catch (err) {
    out.textContent = `JSON Syntax Error: ${err.message}`;
    out.className = 'alert alert-error';
    out.classList.remove('hidden');
    return;
  }

  const res = await apiFetch('/validate-json', {
    method: 'POST',
    body: JSON.stringify({ event: parsed, editingId: state.editingId }),
  });
  if (res.ok && res.data?.valid) {
    out.textContent = `Valid JSON! Ready to ${state.editingId ? 'update' : 'create'} event at /events/${res.data.normalized.slug}.`;
    out.className = 'alert alert-success';
  } else {
    const details = Object.entries(res.data?.errors || {}).map(([k, v]) => `${k}: ${v}`).join(' | ');
    out.textContent = `Validation failed: ${details || res.data?.error}`;
    out.className = 'alert alert-error';
  }
  out.classList.remove('hidden');
});

$('btn-save-json')?.addEventListener('click', async () => {
  const out = $('json-validation-output');
  let parsed;
  try {
    parsed = JSON.parse($('json-textarea').value);
  } catch (err) {
    out.textContent = `JSON Syntax Error: ${err.message}`;
    out.className = 'alert alert-error';
    out.classList.remove('hidden');
    return;
  }

  const res = state.editingId
    ? await apiFetch(`/events/${encodeURIComponent(state.editingId)}`, { method: 'PUT', body: JSON.stringify(parsed) })
    : await apiFetch('/events', { method: 'POST', body: JSON.stringify(parsed) });

  if (!res.ok) {
    const details = Object.entries(res.data?.errors || {}).map(([k, v]) => `${k}: ${v}`).join(' | ');
    out.textContent = details || res.data?.error || 'Failed to save event.';
    out.className = 'alert alert-error';
    out.classList.remove('hidden');
    return;
  }

  await loadEventsAndAssets();
  closeEditor();
  showToast(`Saved "${res.data.event.title}" from JSON.`);
});

$('events-list')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.getAttribute('data-action');
  const id = btn.getAttribute('data-id');
  const ev = state.events.find((item) => item.id === id);
  if (!ev) return;

  if (action === 'crm') {
    openEventCrmWorkspace(ev.id);
  } else if (action === 'edit') {
    openEditor(ev, 'manual');
  } else if (action === 'publish' || action === 'unpublish' || action === 'complete') {
    const nextStatus = action === 'publish' ? 'published' : action === 'complete' ? 'completed' : 'draft';
    const res = await apiFetch(`/events/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      await loadEventsAndAssets();
      showToast(`Updated "${ev.title}" status to ${nextStatus}.`);
    } else {
      showToast(res.data?.error || 'Failed to update status.', 'error');
    }
  } else if (action === 'duplicate') {
    const res = await apiFetch(`/events/${encodeURIComponent(id)}/duplicate`, { method: 'POST' });
    if (res.ok) {
      await loadEventsAndAssets();
      showToast(`Duplicated as "${res.data.event.title}" (Draft).`);
    } else {
      showToast(res.data?.error || 'Failed to duplicate event.', 'error');
    }
  } else if (action === 'delete') {
    if (!window.confirm(`Delete "${ev.title}" (/events/${ev.slug})? A backup will be saved in server/data/backups/events/.`)) {
      return;
    }
    const res = await apiFetch(`/events/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      await loadEventsAndAssets();
      showToast(`Deleted "${ev.title}".`);
    } else {
      showToast(res.data?.error || 'Failed to delete event.', 'error');
    }
  }
});

// ============================================================================
// INTEGRATED LEAD MANAGEMENT CRM & ANALYTICS DASHBOARD
// ============================================================================

const LEAD_STATUSES = [
  'New Lead',
  'Contacted',
  'Follow-up',
  'Interested',
  'Qualified',
  'Converted',
  'Not Interested',
  'Lost',
  'Invalid',
];

const LEAD_STATUS_PILLS = {
  'New Lead': 'pill-new-lead',
  'Contacted': 'pill-contacted',
  'Follow-up': 'pill-follow-up',
  'Interested': 'pill-interested',
  'Qualified': 'pill-qualified',
  'Converted': 'pill-converted',
  'Not Interested': 'pill-not-interested',
  'Lost': 'pill-lost',
  'Invalid': 'pill-invalid',
};

function normalizeLeadStatus(st) {
  const s = String(st || '').trim();
  if (LEAD_STATUSES.includes(s)) return s;
  const legacy = { 'New': 'New Lead', 'Converted/Paid': 'Converted', 'Payment Pending': 'Follow-up' };
  return legacy[s] || 'New Lead';
}

function populateEventFilterDropdowns() {
  const opts = state.events
    .map((ev) => `<option value="${esc(ev.id)}">${esc(ev.title)}</option>`)
    .join('');
  if ($('lead-event-filter')) {
    const cur = $('lead-event-filter').value;
    $('lead-event-filter').innerHTML = `<option value="">All Events</option>${opts}`;
    if (cur) $('lead-event-filter').value = cur;
  }
  if ($('analytics-event-filter')) {
    const cur = $('analytics-event-filter').value;
    $('analytics-event-filter').innerHTML = `<option value="">All Events (Global Analytics)</option>${opts}`;
    if (cur) $('analytics-event-filter').value = cur;
  }
  if ($('lm-event')) {
    $('lm-event').innerHTML = opts;
  }
}

async function loadOverviewPanel() {
  const [evAnalRes, evLeadsRes, resAnal, resLeadsRes] = await Promise.all([
    apiFetch('/analytics'),
    apiFetch('/leads?sort=newest'),
    loadResourceAnalytics(),
    fetch('/api/resources-admin/leads?sort=newest', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);

  const evSummary = evAnalRes.ok ? (evAnalRes.data?.summary || {}) : {};
  const evPub = state.events.filter((e) => e.status === 'published').length;
  if ($('overview-events-kpis')) {
    $('overview-events-kpis').innerHTML = `
      <div class="stat-card"><div class="stat-label">Total Events</div><div class="stat-value">${state.events.length}</div></div>
      <div class="stat-card"><div class="stat-label">Published Live</div><div class="stat-value">${evPub}</div></div>
      <div class="stat-card"><div class="stat-label">Event Leads</div><div class="stat-value">${evSummary.totalLeads ?? 0}</div></div>
    `;
  }

  const rAnal = resAnal || {};
  if ($('overview-resources-kpis')) {
    $('overview-resources-kpis').innerHTML = `
      <div class="stat-card"><div class="stat-label">Total Resources</div><div class="stat-value">${rAnal.totalResources ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Published</div><div class="stat-value">${rAnal.publishedResources ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Resource Leads</div><div class="stat-value">${rAnal.totalLeads ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Page Views</div><div class="stat-value">${rAnal.totalViews ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Conv. Rate</div><div class="stat-value">${rAnal.overallConversionRate ?? 0}%</div></div>
    `;
  }

  const evLeads = (evLeadsRes.ok ? evLeadsRes.data?.leads : []) || [];
  if ($('overview-recent-event-leads')) {
    $('overview-recent-event-leads').innerHTML = evLeads.length
      ? evLeads.slice(0, 5).map((l) => `
        <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #EEF4FC;">
          <div><strong style="color:#102A56;">${esc(l.fullName)}</strong><div style="font-size:11.5px;">${esc(l.eventTitle)}</div></div>
          <span class="pill ${LEAD_STATUS_PILLS[normalizeLeadStatus(l.status)] || 'pill-new-lead'}">${esc(normalizeLeadStatus(l.status))}</span>
        </div>`).join('')
      : '<div style="padding:12px 0;">No event leads yet.</div>';
  }

  const resLeads = Array.isArray(resLeadsRes?.leads) ? resLeadsRes.leads : [];
  if ($('overview-recent-resource-leads')) {
    $('overview-recent-resource-leads').innerHTML = resLeads.length
      ? resLeads.slice(0, 5).map((l) => `
        <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #EEF4FC;">
          <div><strong style="color:#102A56;">${esc(l.fullName)}</strong><div style="font-size:11.5px;">${esc(l.resourceTitle)}</div></div>
          <span class="pill ${LEAD_STATUS_PILLS[normalizeLeadStatus(l.status)] || 'pill-new-lead'}">${esc(normalizeLeadStatus(l.status))}</span>
        </div>`).join('')
      : '<div style="padding:12px 0;">No resource leads yet.</div>';
  }
}

async function switchMainView(view, eventId = '') {
  state.mainView = view;
  if (eventId !== undefined) state.focusedEventId = eventId;

  const activeNavKey = view === 'resources-editor' ? 'resources' : view;
  document.querySelectorAll('[data-main-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-main-view') === activeNavKey);
  });

  $('overview-panel')?.classList.toggle('hidden', view !== 'overview');
  $('list-panel')?.classList.toggle('hidden', view !== 'events');
  $('editor-panel')?.classList.add('hidden');
  $('leads-panel')?.classList.toggle('hidden', view !== 'leads');
  $('analytics-panel')?.classList.toggle('hidden', view !== 'analytics');
  $('shared-panel')?.classList.toggle('hidden', view !== 'shared');

  $('resources-panel')?.classList.toggle('hidden', view !== 'resources');
  $('res-editor-panel')?.classList.toggle('hidden', view !== 'resources-editor');
  $('resource-leads-panel')?.classList.toggle('hidden', view !== 'resource-leads');
  $('resource-analytics-panel')?.classList.toggle('hidden', view !== 'resource-analytics');

  if (view !== 'resources-editor') {
    try { history.replaceState(null, '', `#${view}`); } catch {}
  }

  if (view === 'overview') {
    await loadOverviewPanel();
  } else if (view === 'leads') {
    if ($('lead-event-filter')) $('lead-event-filter').value = state.focusedEventId || '';
    await loadLeadsAndKpis();
  } else if (view === 'analytics') {
    if ($('analytics-event-filter')) $('analytics-event-filter').value = state.focusedEventId || '';
    await loadAnalyticsDashboard();
  } else if (view === 'shared') {
    await Promise.all([ensureEventAssetsLoaded(), loadSharedContentPanel()]);
  } else if (view === 'resources') {
    await loadResourcesAndAssets({ skipIfRecentMs: 5000 });
  } else if (view === 'resource-leads') {
    await loadResourceLeads();
  } else if (view === 'resource-analytics') {
    await loadResourceAnalytics();
  }
}

async function loadSharedContentPanel() {
  const alertEl = $('shared-alert');
  if (alertEl) alertEl.classList.add('hidden');
  const res = await apiFetch('/shared-content');
  if (!res.ok || !res.data?.sharedContent) return;
  const sc = res.data.sharedContent;
  const sp = sc.speaker || {};
  if ($('shared-speaker-name')) $('shared-speaker-name').value = sp.name || '';
  if ($('shared-speaker-subtitle')) $('shared-speaker-subtitle').value = sp.subtitle || '';
  if ($('shared-speaker-role')) $('shared-speaker-role').value = sp.roleLine || '';
  if ($('shared-speaker-eyebrow')) $('shared-speaker-eyebrow').value = sp.eyebrow || 'About the Speaker';
  if ($('shared-speaker-prefix')) $('shared-speaker-prefix').value = sp.headingPrefix || '';
  if ($('shared-speaker-highlight')) $('shared-speaker-highlight').value = sp.headingHighlight || '';
  if ($('shared-speaker-image')) $('shared-speaker-image').value = sp.image || '';
  if ($('shared-speaker-avatar')) $('shared-speaker-avatar').value = sp.avatarImage || '';
  if ($('shared-speaker-quote')) $('shared-speaker-quote').value = sp.quote || '';
  if ($('shared-speaker-bio')) $('shared-speaker-bio').value = (sp.bioParagraphs || []).join('\n');
  const prev = $('preview-shared-speaker-img');
  if (prev) {
    if (sp.image) { prev.src = sp.image; prev.classList.remove('hidden'); }
    else prev.classList.add('hidden');
  }
  if ($('shared-testimonials-list')) {
    $('shared-testimonials-list').innerHTML = '';
    (sc.testimonials || []).forEach(addSharedTestimonialRow);
  }
}

$('btn-save-shared')?.addEventListener('click', async () => {
  const alertEl = $('shared-alert');
  if (alertEl) alertEl.classList.add('hidden');
  const bioLines = ($('shared-speaker-bio')?.value || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const testimonials = [...($('shared-testimonials-list')?.querySelectorAll('.repeater-item') || [])].map((row) => ({
    theme: row.querySelector('.st-theme')?.value.trim() || '',
    headline: row.querySelector('.st-headline')?.value.trim() || '',
    participant: row.querySelector('.st-participant')?.value.trim() || '',
    quote: row.querySelector('.st-quote')?.value.trim() || '',
    videoSrc: row.querySelector('.st-video')?.value.trim() || '',
    videoPoster: row.querySelector('.st-poster')?.value.trim() || '',
  })).filter((t) => t.headline || t.quote);

  const payload = {
    speaker: {
      name: $('shared-speaker-name')?.value.trim() || 'Raagesh Ambattu',
      subtitle: $('shared-speaker-subtitle')?.value.trim() || 'The Inner Awakener',
      roleLine: $('shared-speaker-role')?.value.trim() || '',
      eyebrow: $('shared-speaker-eyebrow')?.value.trim() || 'About the Speaker',
      headingPrefix: $('shared-speaker-prefix')?.value || 'Meet Raagesh Ambattu — ',
      headingHighlight: $('shared-speaker-highlight')?.value.trim() || 'The Inner Awakener',
      image: $('shared-speaker-image')?.value.trim() || '/assets/Images/raagesh-story-portrait.png',
      avatarImage: $('shared-speaker-avatar')?.value.trim() || '/assets/Images/RAAGESH-AMBATTU-24-1.png',
      quote: $('shared-speaker-quote')?.value.trim() || '',
      bioParagraphs: bioLines,
    },
    testimonials,
  };

  const res = await apiFetch('/shared-content', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    showToast('Global speaker & testimonials saved and synced across all event pages!');
    if (alertEl) {
      alertEl.textContent = 'Global speaker profile & testimonials saved and automatically synced to all published event pages.';
      alertEl.className = 'alert alert-success';
      alertEl.classList.remove('hidden');
    }
  } else if (alertEl) {
    alertEl.textContent = res.data?.error || 'Failed to save global content.';
    alertEl.className = 'alert alert-error';
    alertEl.classList.remove('hidden');
  }
});

function openEventCrmWorkspace(eventId) {
  switchMainView('leads', eventId);
}

function getLeadQueryString() {
  const p = new URLSearchParams();
  const ev = $('lead-event-filter')?.value || '';
  const st = $('lead-status-filter')?.value || '';
  const pay = $('lead-payment-filter')?.value || '';
  const att = $('lead-attendance-filter')?.value || '';
  const fu = $('lead-followup-filter')?.value || '';
  const dFrom = $('lead-date-from')?.value || '';
  const dTo = $('lead-date-to')?.value || '';
  const q = ($('lead-search')?.value || '').trim();
  const sort = $('lead-sort')?.value || 'newest';
  const dupOnly = $('lead-dup-only')?.checked;

  if (ev) p.set('eventId', ev);
  if (st) p.set('status', st);
  if (pay) p.set('paymentStatus', pay);
  if (att) p.set('attendanceStatus', att);
  if (fu) p.set('followUpStatus', fu);
  if (dFrom) p.set('dateFrom', dFrom);
  if (dTo) p.set('dateTo', dTo);
  if (q) p.set('q', q);
  if (sort) p.set('sort', sort);
  if (dupOnly) p.set('duplicatesOnly', 'true');
  return p.toString();
}

function renderEventCrmBanner(eventId, analytics) {
  const banner = $('event-crm-banner');
  if (!banner) return;
  const ev = state.events.find((e) => e.id === eventId);
  if (!ev) {
    banner.classList.add('hidden');
    return;
  }
  const s = analytics?.summary || {};
  banner.classList.remove('hidden');
  banner.innerHTML = `
    <div>
      <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#70BDFF; font-weight:700;">Individual Event CRM &amp; Analytics</div>
      <h2 style="font-size:20px; font-weight:700; margin-top:2px;">${esc(ev.title)}</h2>
      <div style="font-size:12px; color:#E6F2FF; margin-top:2px;">
        ${esc(ev.dateDisplay)} · ${esc(ev.timeDisplay)} ${esc(ev.timezone || 'IST')} · Conversion: <strong>${s.conversionRate ?? 0}%</strong> · Attended: <strong>${s.attendedCount ?? 0}</strong>
      </div>
    </div>
    <div class="toolbar-group">
      <button type="button" class="btn btn-accent btn-sm" id="btn-banner-analytics">View Charts &amp; Trends</button>
      <a href="/events/preview/${encodeURIComponent(ev.slug)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Preview Page</a>
      <button type="button" class="btn btn-outline btn-sm" id="btn-banner-all-leads">Show All Events</button>
    </div>
  `;
  $('btn-banner-analytics')?.addEventListener('click', () => switchMainView('analytics', ev.id));
  $('btn-banner-all-leads')?.addEventListener('click', () => {
    state.focusedEventId = '';
    $('lead-event-filter').value = '';
    loadLeadsAndKpis();
  });
}

function renderLeadsKpis(analytics) {
  const s = analytics?.summary || {};
  $('leads-kpi-grid').innerHTML = `
    <div class="stat-card"><div class="stat-label">Total Leads</div><div class="stat-value">${s.totalLeads ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Converted</div><div class="stat-value">${s.convertedCount ?? 0} <span style="font-size:13px; color:#64748B;">(${s.conversionRate ?? 0}%)</span></div></div>
    <div class="stat-card"><div class="stat-label">Paid / Unpaid / Free</div><div class="stat-value" style="font-size:20px;">${s.paidCount ?? 0} / ${(s.unpaidCount ?? 0) + (s.paymentPendingCount ?? 0)} / ${s.freeCount ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Attended / Absent</div><div class="stat-value" style="font-size:20px;">${s.attendedCount ?? 0} / ${s.absentCount ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Follow-ups Due</div><div class="stat-value">${s.followUpsDueCount ?? 0}</div></div>
  `;
}

function renderLeadsStatusBreakdown(analytics) {
  const wrap = $('leads-status-breakdown');
  if (!wrap) return;
  const bySt = analytics?.byStatus || {};
  const activeFilter = $('lead-status-filter')?.value || '';
  wrap.innerHTML = LEAD_STATUSES.map((st) => {
    const cnt = bySt[st] ?? 0;
    const pillCls = LEAD_STATUS_PILLS[st] || 'pill-new-lead';
    const isActive = activeFilter === st;
    return `
      <button type="button" class="status-stat-chip ${isActive ? 'active' : ''}" data-filter-status="${esc(st)}" title="Filter leads by ${esc(st)}">
        <span class="pill ${pillCls}">${esc(st)}</span>
        <span class="status-stat-count">${cnt}</span>
      </button>`;
  }).join('');
}

function updateBulkBar() {
  const count = state.selectedLeadIds.size;
  $('bulk-count').textContent = String(count);
  $('bulk-bar').classList.toggle('hidden', count === 0);
}

function renderLeadsTable() {
  const tbody = $('leads-tbody');
  if (!state.leads.length) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:36px; color:#64748B;">No leads match the selected filters.</td></tr>`;
    updateBulkBar();
    return;
  }

  tbody.innerHTML = state.leads
    .map((l) => {
      const checked = state.selectedLeadIds.has(l.id) ? 'checked' : '';
      const curStatus = normalizeLeadStatus(l.status);
      const pillCls = LEAD_STATUS_PILLS[curStatus] || 'pill-new-lead';
      const statusOptions = LEAD_STATUSES
        .map((st) => `<option value="${esc(st)}" ${st === curStatus ? 'selected' : ''}>${esc(st)}</option>`)
        .join('');
      const dupBadge = l.duplicateCount > 0
        ? `<span class="pill pill-dup" title="Duplicate email/phone detected (${esc(l.duplicateScope)})">Duplicate ×${l.duplicateCount + 1}</span>`
        : '';
      const regDate = l.registeredAt ? new Date(l.registeredAt).toLocaleString() : '';
      const fuText = l.followUp?.status && l.followUp.status !== 'none'
        ? `${esc(l.followUp.status)}${l.followUp.dateISO ? `<br><span style="font-size:11px; color:#64748B;">${esc(l.followUp.dateISO.slice(0, 16).replace('T', ' '))}</span>` : ''}`
        : '<span style="color:#94A3B8;">—</span>';
      const utmCamp = l.utm?.campaign ? `<div style="font-size:11px; color:#64748B;">Camp: ${esc(l.utm.campaign)}</div>` : '';
      return `
        <tr data-lead-id="${esc(l.id)}">
          <td><input type="checkbox" class="lead-row-check" data-id="${esc(l.id)}" ${checked} /></td>
          <td>
            <div style="font-weight:700; color:#102A56;">${esc(l.fullName)} ${dupBadge}</div>
            <div style="font-size:12px; color:#475569;">${esc(l.email)}</div>
            <div style="font-size:12px; color:#2459A9;">${esc(l.phone)} ${l.city ? `· ${esc(l.city)}` : ''}</div>
          </td>
          <td style="max-width:190px;">
            <div style="font-weight:600; color:#102A56;">${esc(l.eventTitle)}</div>
            <div style="font-size:11px; color:#64748B;">${esc(l.registrationId)}</div>
          </td>
          <td>
            <div class="status-cell">
              <span class="pill ${pillCls}" data-status-badge="${esc(l.id)}">${esc(curStatus)}</span>
              <select class="select inline-status-select" data-lead-status-select data-id="${esc(l.id)}" aria-label="Change status for ${esc(l.fullName)}">${statusOptions}</select>
            </div>
          </td>
          <td>
            <div style="font-weight:600; text-transform:capitalize;">${esc(l.paymentStatus)}</div>
            ${l.paymentAmount > 0 ? `<div style="font-size:11px; color:#64748B;">${esc(l.paymentCurrency || 'INR')} ${esc(l.paymentAmount)}</div>` : ''}
          </td>
          <td style="text-transform:capitalize;">${esc(l.attendanceStatus)}</td>
          <td>
            <div style="font-size:12px;">${esc(l.source || 'Direct')}</div>
            ${utmCamp}
          </td>
          <td style="font-size:12px;">${fuText}</td>
          <td style="font-size:11.5px; color:#64748B; white-space:nowrap;">${esc(regDate)}</td>
          <td>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-outline btn-sm" data-lead-action="edit" data-id="${esc(l.id)}">Manage</button>
              <button type="button" class="btn btn-danger btn-sm" data-lead-action="delete" data-id="${esc(l.id)}">Del</button>
            </div>
          </td>
        </tr>`;
    })
    .join('');

  updateBulkBar();
}

async function loadLeadsAndKpis() {
  const qs = getLeadQueryString();
  const evId = $('lead-event-filter')?.value || '';
  const [leadsRes, analyticsRes] = await Promise.all([
    apiFetch(`/leads${qs ? `?${qs}` : ''}`),
    apiFetch(`/analytics${evId ? `?eventId=${encodeURIComponent(evId)}` : ''}`),
  ]);

  if (leadsRes.ok && leadsRes.data?.leads) {
    state.leads = leadsRes.data.leads;
    const validIds = new Set(state.leads.map((l) => l.id));
    state.selectedLeadIds.forEach((id) => {
      if (!validIds.has(id)) state.selectedLeadIds.delete(id);
    });
    renderLeadsTable();
  }
  if (analyticsRes.ok) {
    state.analytics = analyticsRes.data;
    renderEventCrmBanner(evId, analyticsRes.data);
    renderLeadsKpis(analyticsRes.data);
    renderLeadsStatusBreakdown(analyticsRes.data);
    renderEventInlineAnalytics(evId, analyticsRes.data);
  }
}

function renderEventInlineAnalytics(eventId, a) {
  const wrap = $('event-inline-analytics');
  if (!wrap) return;
  if (!eventId || !a) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  const series = a.trends?.daily || [];
  const chart = $('inline-trend-chart');
  if (chart) {
    if (!series.length) {
      chart.innerHTML = '<div style="color:#64748B; font-size:13px; margin:auto;">No registration trend data for this event yet.</div>';
    } else {
      const maxVal = Math.max(1, ...series.map((d) => d.count));
      chart.innerHTML = series.map((d) => {
        const h = Math.max(6, Math.round((d.count / maxVal) * 100));
        return `<div class="trend-col" title="${esc(d.label)}: ${d.count} leads"><div style="font-size:11px; font-weight:700; color:#102A56;">${d.count}</div><div class="trend-bar-box"><div class="trend-bar" style="height:${h}%;"></div></div><div class="trend-label">${esc(d.label.slice(-5))}</div></div>`;
      }).join('');
    }
  }
  const srcWrap = $('inline-source-list');
  if (srcWrap) {
    srcWrap.innerHTML = (a.bySource || []).length
      ? a.bySource.map((item) => `<div><div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;"><span style="font-weight:600;">${esc(item.source)}</span><span style="color:#64748B;">${item.count} (${item.percentage}%)</span></div><div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, item.percentage)}%;"></div></div></div>`).join('')
      : '<div style="color:#64748B; font-size:13px;">No lead source records for this event yet.</div>';
  }
}

function openLeadModal(lead = null) {
  $('lead-modal-alert').classList.add('hidden');
  $('lead-modal-title').textContent = lead ? `Manage Lead: ${lead.fullName}` : 'Add Manual Lead';
  $('lm-id').value = lead?.id || '';
  $('lm-name').value = lead?.fullName || '';
  $('lm-email').value = lead?.email || '';
  $('lm-phone').value = lead?.phone || '';
  $('lm-city').value = lead?.city || '';
  $('lm-event').value = lead?.eventId || ($('lead-event-filter')?.value || state.events[0]?.id || '');
  $('lm-status').value = normalizeLeadStatus(lead?.status || 'New Lead');
  $('lm-payment-status').value = lead?.paymentStatus || 'free';
  $('lm-payment-amount').value = lead?.paymentAmount ?? 0;
  $('lm-attendance').value = lead?.attendanceStatus || 'pending';
  $('lm-source').value = lead?.source || (lead ? 'Direct' : 'Manual Admin Entry');
  $('lm-fu-status').value = lead?.followUp?.status || 'none';
  $('lm-fu-date').value = lead?.followUp?.dateISO ? lead.followUp.dateISO.slice(0, 16) : '';
  $('lm-fu-note').value = lead?.followUp?.note || '';
  $('lm-notes').value = lead?.notes || '';

  if (lead) {
    const cf = lead.customFields && Object.keys(lead.customFields).length
      ? `<div><strong>Custom Fields:</strong> ${esc(JSON.stringify(lead.customFields))}</div>`
      : '';
    const utmParts = Object.entries(lead.utm || {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(', ');
    const dupText = lead.duplicateCount > 0 ? `<div style="color:#92400E;"><strong>Duplicate Alert:</strong> Matches ${lead.duplicateCount} other lead(s) (${esc(lead.duplicateScope)}).</div>` : '';
    const payStatus = String(lead.paymentStatus || 'free').toLowerCase();
    const isPendingPaid = lead.isPaidEvent && payStatus !== 'paid' && payStatus !== 'free';
    const payVerifyNote = isPendingPaid
      ? `<div style="color:#92400E; margin-top:4px;"><strong>Payment Verification Required (${esc(lead.paymentGateway || 'razorpay')}):</strong> Marked <em>${esc(payStatus)}</em>. Automatic Paid confirmation requires Razorpay webhook or verified payment callback integration.</div>`
      : '';
    $('lm-meta-details').innerHTML = `
      <div><strong>Registration ID:</strong> ${esc(lead.registrationId)} · <strong>Registered:</strong> ${esc(lead.registeredAt)}</div>
      ${utmParts ? `<div><strong>UTM / Attribution:</strong> ${esc(utmParts)}</div>` : ''}
      ${cf}
      ${dupText}
      ${payVerifyNote}
    `;
    $('lm-meta-details').classList.remove('hidden');
  } else {
    $('lm-meta-details').classList.add('hidden');
  }

  $('lead-modal').classList.remove('hidden');
}

function closeLeadModal() {
  $('lead-modal').classList.add('hidden');
}

async function loadAnalyticsDashboard() {
  const evId = $('analytics-event-filter')?.value || '';
  const res = await apiFetch(`/analytics${evId ? `?eventId=${encodeURIComponent(evId)}` : ''}`);
  if (!res.ok) return;
  const a = res.data;
  state.analytics = a;
  const s = a.summary || {};

  $('analytics-kpi-grid').innerHTML = `
    <div class="stat-card"><div class="stat-label">Total Registrations / Leads</div><div class="stat-value">${s.totalLeads ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Conversion Rate</div><div class="stat-value">${s.conversionRate ?? 0}%</div></div>
    <div class="stat-card"><div class="stat-label">Paid / Unpaid / Free</div><div class="stat-value" style="font-size:20px;">${s.paidCount ?? 0} / ${(s.unpaidCount ?? 0) + (s.paymentPendingCount ?? 0)} / ${s.freeCount ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Revenue (Paid)</div><div class="stat-value">₹${s.totalRevenue ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Attended / Absent</div><div class="stat-value" style="font-size:20px;">${s.attendedCount ?? 0} / ${s.absentCount ?? 0}</div></div>
    <div class="stat-card"><div class="stat-label">Duplicates Flagged</div><div class="stat-value">${s.duplicateLeadsCount ?? 0}</div></div>
  `;

  renderAnalyticsTrendChart();

  const srcWrap = $('analytics-source-list');
  srcWrap.innerHTML = (a.bySource || []).length
    ? a.bySource.map((item) => `
      <div>
        <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;">
          <span style="font-weight:600;">${esc(item.source)}</span>
          <span style="color:#64748B;">${item.count} (${item.percentage}%)</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, item.percentage)}%;"></div></div>
      </div>`).join('')
    : '<div style="color:#64748B; font-size:13px;">No lead source data yet.</div>';

  const stEntries = Object.entries(a.byStatus || {});
  const total = Math.max(1, s.totalLeads || 0);
  $('analytics-status-list').innerHTML = stEntries.map(([st, cnt]) => {
    const pct = Math.round((cnt / total) * 100);
    return `
      <div>
        <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;">
          <span style="font-weight:600;">${esc(st)}</span>
          <span style="color:#64748B;">${cnt} (${pct}%)</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${cnt > 0 ? Math.max(4, pct) : 0}%;"></div></div>
      </div>`;
  }).join('');

  $('analytics-event-tbody').innerHTML = (a.byEvent || []).map((row) => `
    <tr>
      <td>
        <button type="button" class="btn btn-outline btn-sm" data-jump-event="${esc(row.eventId)}" style="text-align:left; font-weight:700;">${esc(row.eventTitle)}</button>
      </td>
      <td><strong>${row.totalLeads}</strong></td>
      <td>${row.paidCount} paid / ${row.unpaidCount} unpaid / ${row.freeCount} free</td>
      <td>${row.attendedCount} attended / ${row.absentCount} absent</td>
      <td><strong>${row.conversionRate}%</strong></td>
    </tr>`).join('');
}

function renderAnalyticsTrendChart() {
  const gran = state.trendGranularity || 'daily';
  $('trend-subtitle').textContent = gran.charAt(0).toUpperCase() + gran.slice(1);
  const series = state.analytics?.trends?.[gran] || [];
  const wrap = $('analytics-trend-chart');
  if (!series.length) {
    wrap.innerHTML = '<div style="color:#64748B; font-size:13px; margin:auto;">No registration trend data yet.</div>';
    return;
  }
  const maxVal = Math.max(1, ...series.map((d) => d.count));
  wrap.innerHTML = series
    .map((d) => {
      const h = Math.max(6, Math.round((d.count / maxVal) * 100));
      return `
        <div class="trend-col" title="${esc(d.label)}: ${d.count} leads (${d.converted} converted)">
          <div style="font-size:11px; font-weight:700; color:#102A56;">${d.count}</div>
          <div class="trend-bar-box"><div class="trend-bar" style="height:${h}%;"></div></div>
          <div class="trend-label">${esc(d.label.slice(-5))}</div>
        </div>`;
    })
    .join('');
}

// CRM & Analytics Event Listeners
document.querySelectorAll('[data-main-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.getAttribute('data-main-view');
    switchMainView(view, view === 'leads' ? '' : state.focusedEventId);
  });
});

document.querySelectorAll('[data-sidebar-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.getAttribute('data-sidebar-action');
    if (action === 'add-event') openEditor(null, 'manual');
    else if (action === 'add-resource') openResourceEditor(null);
  });
});

$('ov-btn-new-event')?.addEventListener('click', () => openEditor(null, 'manual'));
$('ov-btn-new-resource')?.addEventListener('click', () => openResourceEditor(null));

['lead-search', 'lead-event-filter', 'lead-status-filter', 'lead-payment-filter', 'lead-attendance-filter', 'lead-followup-filter', 'lead-date-from', 'lead-date-to', 'lead-sort', 'lead-dup-only'].forEach((id) => {
  $(id)?.addEventListener(id === 'lead-search' ? 'input' : 'change', () => loadLeadsAndKpis());
});

$('analytics-event-filter')?.addEventListener('change', () => loadAnalyticsDashboard());

document.querySelectorAll('.trend-granularity').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.trendGranularity = btn.getAttribute('data-granularity') || 'daily';
    document.querySelectorAll('.trend-granularity').forEach((b) => b.classList.toggle('active', b === btn));
    renderAnalyticsTrendChart();
  });
});

$('analytics-event-tbody')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-jump-event]');
  if (!btn) return;
  openEventCrmWorkspace(btn.getAttribute('data-jump-event'));
});

$('lead-select-all')?.addEventListener('change', (e) => {
  const checked = e.target.checked;
  state.leads.forEach((l) => {
    if (checked) state.selectedLeadIds.add(l.id);
    else state.selectedLeadIds.delete(l.id);
  });
  renderLeadsTable();
});

$('leads-status-breakdown')?.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-filter-status]');
  if (!chip || !$('lead-status-filter')) return;
  const target = chip.getAttribute('data-filter-status') || '';
  $('lead-status-filter').value = $('lead-status-filter').value === target ? '' : target;
  loadLeadsAndKpis();
});

$('leads-tbody')?.addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-lead-status-select]');
  if (sel) {
    const id = sel.getAttribute('data-id');
    const nextStatus = sel.value;
    const lead = state.leads.find((l) => l.id === id);
    if (!lead) return;
    const prevStatus = normalizeLeadStatus(lead.status);

    // Instant in-place badge update without full page refresh
    lead.status = nextStatus;
    const badge = document.querySelector(`[data-status-badge="${CSS.escape(id)}"]`);
    if (badge) {
      badge.className = `pill ${LEAD_STATUS_PILLS[nextStatus] || 'pill-new-lead'}`;
      badge.textContent = nextStatus;
    }
    sel.disabled = true;

    const res = await apiFetch(`/leads/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    });
    sel.disabled = false;

    if (!res.ok) {
      lead.status = prevStatus;
      sel.value = prevStatus;
      if (badge) {
        badge.className = `pill ${LEAD_STATUS_PILLS[prevStatus] || 'pill-new-lead'}`;
        badge.textContent = prevStatus;
      }
      showToast(res.data?.error || 'Failed to update lead status.', 'error');
      return;
    }

    const activeFilter = $('lead-status-filter')?.value || '';
    if (activeFilter && activeFilter !== nextStatus) {
      await loadLeadsAndKpis();
    } else {
      const evId = $('lead-event-filter')?.value || '';
      const analyticsRes = await apiFetch(`/analytics${evId ? `?eventId=${encodeURIComponent(evId)}` : ''}`);
      if (analyticsRes.ok) {
        state.analytics = analyticsRes.data;
        renderLeadsKpis(analyticsRes.data);
        renderLeadsStatusBreakdown(analyticsRes.data);
        renderEventInlineAnalytics(evId, analyticsRes.data);
      }
    }
    showToast(`Status updated to "${nextStatus}".`);
    return;
  }

  const cb = e.target.closest('.lead-row-check');
  if (!cb) return;
  const id = cb.getAttribute('data-id');
  if (cb.checked) state.selectedLeadIds.add(id);
  else state.selectedLeadIds.delete(id);
  updateBulkBar();
});

$('leads-tbody')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-lead-action]');
  if (!btn) return;
  const action = btn.getAttribute('data-lead-action');
  const id = btn.getAttribute('data-id');
  const lead = state.leads.find((l) => l.id === id);
  if (!lead) return;

  if (action === 'edit') {
    openLeadModal(lead);
  } else if (action === 'delete') {
    if (!window.confirm(`Delete lead "${lead.fullName}"? Backup will be saved in server/data/backups/leads/.`)) return;
    const res = await apiFetch(`/leads/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      state.selectedLeadIds.delete(id);
      await loadLeadsAndKpis();
      showToast(`Deleted lead "${lead.fullName}".`);
    }
  }
});

$('btn-add-lead')?.addEventListener('click', () => openLeadModal(null));
$('btn-close-lead-modal')?.addEventListener('click', closeLeadModal);
$('btn-cancel-lead-modal')?.addEventListener('click', closeLeadModal);

$('lead-modal-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('lead-modal-alert').classList.add('hidden');
  const id = $('lm-id').value;
  const payload = {
    fullName: $('lm-name').value.trim(),
    email: $('lm-email').value.trim(),
    phone: $('lm-phone').value.trim(),
    city: $('lm-city').value.trim(),
    eventId: $('lm-event').value,
    status: $('lm-status').value,
    paymentStatus: $('lm-payment-status').value,
    paymentAmount: Number($('lm-payment-amount').value || 0),
    attendanceStatus: $('lm-attendance').value,
    source: $('lm-source').value.trim(),
    notes: $('lm-notes').value.trim(),
    followUp: {
      status: $('lm-fu-status').value,
      dateISO: $('lm-fu-date').value ? new Date($('lm-fu-date').value).toISOString() : '',
      note: $('lm-fu-note').value.trim(),
    },
  };

  const res = id
    ? await apiFetch(`/leads/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) })
    : await apiFetch('/leads', { method: 'POST', body: JSON.stringify(payload) });

  if (!res.ok) {
    $('lead-modal-alert').textContent = res.data?.error || 'Failed to save lead.';
    $('lead-modal-alert').classList.remove('hidden');
    return;
  }

  closeLeadModal();
  await loadLeadsAndKpis();
  showToast(id ? 'Lead updated.' : 'Manual lead added.');
});

async function runBulkAction(action, value = '') {
  const ids = Array.from(state.selectedLeadIds);
  if (!ids.length) return;
  if (action !== 'delete' && !value) {
    showToast('Please select a value to apply.', 'error');
    return;
  }
  if (action === 'delete' && !window.confirm(`Delete ${ids.length} selected leads?`)) return;

  const res = await apiFetch('/leads/bulk', {
    method: 'POST',
    body: JSON.stringify({ ids, action, value }),
  });
  if (res.ok) {
    if (action === 'delete') state.selectedLeadIds.clear();
    await loadLeadsAndKpis();
    showToast(`Bulk update applied to ${res.data.affected} lead(s).`);
  } else {
    showToast(res.data?.error || 'Bulk action failed.', 'error');
  }
}

$('btn-bulk-status')?.addEventListener('click', () => runBulkAction('status', $('bulk-status-val').value));
$('btn-bulk-payment')?.addEventListener('click', () => runBulkAction('paymentStatus', $('bulk-payment-val').value));
$('btn-bulk-attendance')?.addEventListener('click', () => runBulkAction('attendanceStatus', $('bulk-attendance-val').value));
$('btn-bulk-delete')?.addEventListener('click', () => runBulkAction('delete'));

$('btn-export-csv')?.addEventListener('click', () => {
  const qs = getLeadQueryString();
  const selected = Array.from(state.selectedLeadIds);
  const extra = selected.length ? `${qs ? '&' : ''}ids=${encodeURIComponent(selected.join(','))}` : '';
  window.location.href = `${API_BASE}/leads/export${qs || extra ? `?${qs}${extra}` : ''}`;
});

async function loadBackupsModal() {
  const alertEl = $('backups-modal-alert');
  if (alertEl) alertEl.classList.add('hidden');
  $('backups-modal')?.classList.remove('hidden');
  const [res, resBackups] = await Promise.all([apiFetch('/backups'), getResourceBackupsData()]);
  if (!res.ok) {
    if (alertEl) {
      alertEl.textContent = res.data?.error || 'Failed to load backups.';
      alertEl.className = 'alert alert-error';
      alertEl.classList.remove('hidden');
    }
    return;
  }
  const renderRows = (items, kind) => items.length
    ? items.map((b) => `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border:1px solid #D0E4FA; border-radius:10px; background:#F7FAFE;">
        <div style="min-width:0;">
          <div style="font-size:12px; font-weight:700; color:#102A56; overflow:hidden; text-overflow:ellipsis;">${esc(b.filename)}</div>
          <div style="font-size:11px; color:#64748B;">${Math.max(1, Math.round(((b.bytes ?? b.sizeBytes) || 0) / 1024))} KB · ${esc(((b.modifiedAt ?? b.createdAt) || '').slice(0, 19).replace('T', ' '))}</div>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-restore-kind="${kind}" data-restore-file="${esc(b.filename)}">Restore</button>
      </div>`).join('')
    : '<div style="font-size:12.5px; color:#64748B;">No backups recorded yet.</div>';

  if ($('event-backups-list')) $('event-backups-list').innerHTML = renderRows(res.data.eventsBackups || res.data.eventBackups || [], 'events');
  if ($('lead-backups-list')) $('lead-backups-list').innerHTML = renderRows(res.data.leadsBackups || res.data.leadBackups || [], 'leads');
  if ($('resource-backups-list')) $('resource-backups-list').innerHTML = renderRows(resBackups.resourcesBackups || [], 'resources');
  if ($('resource-lead-backups-list')) $('resource-lead-backups-list').innerHTML = renderRows(resBackups.resourceLeadsBackups || [], 'resource_leads');
}

$('btn-open-backups')?.addEventListener('click', loadBackupsModal);
$('btn-close-backups-modal')?.addEventListener('click', () => $('backups-modal')?.classList.add('hidden'));
$('backups-modal')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-restore-file]');
  if (!btn) return;
  const kind = btn.getAttribute('data-restore-kind');
  const filename = btn.getAttribute('data-restore-file');
  if (!window.confirm(`Restore ${kind} database from "${filename}"? A pre-restore snapshot of current data will be saved automatically.`)) return;
  const res = (kind === 'resources' || kind === 'resource_leads')
    ? await restoreResourceBackup(kind, filename)
    : await apiFetch('/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ kind, filename }),
      });
  const alertEl = $('backups-modal-alert');
  if (res.ok) {
    if (alertEl) {
      alertEl.textContent = `Restored ${kind} backup "${filename}" (${res.data.count} record(s)).`;
      alertEl.className = 'alert alert-success';
      alertEl.classList.remove('hidden');
    }
    await Promise.all([loadEventsAndAssets(), loadResourcesAndAssets()]);
    if (state.mainView === 'leads') await loadLeadsAndKpis();
    if (state.mainView === 'analytics') await loadAnalyticsDashboard();
    if (state.mainView === 'resource-leads') await loadResourceLeads();
    if (state.mainView === 'resource-analytics') await loadResourceAnalytics();
  } else if (alertEl) {
    alertEl.textContent = res.data?.error || 'Restore failed.';
    alertEl.className = 'alert alert-error';
    alertEl.classList.remove('hidden');
  }
});

boot();
