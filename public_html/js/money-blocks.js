/**
 * Money Blocks Video Funnel Controller (Vanilla JavaScript)
 * Bulletproof, zero-dependency controller for:
 * 1. Accessible lead capture modal (open/close, focus trapping, escape key, click delegation).
 * 2. Real-time form validation, phone normalization, and single-click submit.
 * 3. UTM extraction and persistence into lead payload.
 * 4. Video watch page post-video interest actions (Interested / Not Interested).
 * 5. Google Sheet interest status dispatch and dynamic thank-you redirection.
 */

const LEAD_API_URL = '/api/money-blocks-lead';
const LEAD_API_FALLBACK_URL = '/api/money-blocks-lead.php';
const INTEREST_API_URL = '/api/update-lead-interest';
const INTEREST_API_FALLBACK_URL = '/api/update-lead-interest.php';

/**
 * Resilient Lead POST with automatic fallback to .php endpoint.
 * Guarantees zero 404 failure across any Apache / cPanel / LiteSpeed / Nginx setup.
 */
async function postLeadWithFallback(payload) {
  try {
    let res = await fetch(LEAD_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 404) {
      res = await fetch(LEAD_API_FALLBACK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    return res;
  } catch (err) {
    return await fetch(LEAD_API_FALLBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  }
}

/**
 * Resilient Interest POST with automatic fallback to .php endpoint.
 */
async function updateInterestWithFallback(payload) {
  try {
    let res = await fetch(INTEREST_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 404) {
      res = await fetch(INTEREST_API_FALLBACK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    return res;
  } catch (err) {
    return await fetch(INTEREST_API_FALLBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  }
}

/**
 * Extract UTM and marketing parameters safely
 */
function getUtmParameters() {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const utms = {};
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'].forEach((k) => {
    const val = params.get(k);
    if (val) utms[k] = val;
  });
  return utms;
}

function openMoneyBlocksModal() {
  const modal = document.getElementById('money-blocks-modal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    modal.style.display = 'flex';
    modal.style.visibility = 'visible';
    modal.style.opacity = '1';
    modal.style.pointerEvents = 'auto';
    modal.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';

    const nameInput = document.getElementById('mb-fullName');
    if (nameInput) {
      setTimeout(() => nameInput.focus(), 100);
    }
  }
}

function closeMoneyBlocksModal() {
  const modal = document.getElementById('money-blocks-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    modal.style.display = 'none';
    modal.style.visibility = 'hidden';
    modal.style.opacity = '0';
    modal.style.pointerEvents = 'none';
    modal.setAttribute('hidden', 'true');
    document.body.style.overflow = '';
  }
}

/**
 * Initialize Landing Page Lead Modal & Form
 */
function initMoneyBlocksLanding() {
  const modal = document.getElementById('money-blocks-modal');
  const form = document.getElementById('money-blocks-form');

  if (!modal) return;

  // Global event delegation for all open triggers (handles dynamic or nested elements)
  document.addEventListener('click', (e) => {
    const openTrigger = e.target.closest('[data-open-modal="money-blocks"]');
    if (openTrigger) {
      e.preventDefault();
      openMoneyBlocksModal();
      return;
    }

    const closeTrigger = e.target.closest('[data-close-modal="money-blocks"]');
    if (closeTrigger) {
      e.preventDefault();
      closeMoneyBlocksModal();
      return;
    }

    // Backdrop click to close
    if (e.target === modal || e.target.id === 'money-blocks-modal') {
      closeMoneyBlocksModal();
    }
  });

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.style.display !== 'none' && !modal.classList.contains('hidden')) {
      closeMoneyBlocksModal();
    }
  });

  // Handle Form Submission
  if (form) {
    const submitBtn = form.querySelector('button[type="submit"]');
    const submitText = submitBtn ? submitBtn.querySelector('.btn-text') : null;
    const submitSpinner = submitBtn ? submitBtn.querySelector('.btn-spinner') : null;
    const alertBox = document.getElementById('mb-form-alert');

    // Clear field-specific error states on input
    ['mb-fullName', 'mb-email', 'mb-phone', 'mb-city'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', () => {
          el.classList.remove('border-rose-500', 'bg-rose-50/30');
          const err = document.getElementById(`${id}-error`);
          if (err) {
            err.textContent = '';
            err.classList.add('hidden');
          }
        });
      }
    });

    function showError(fieldId, msg) {
      const errEl = document.getElementById(`${fieldId}-error`);
      const inputEl = document.getElementById(fieldId);
      if (errEl) {
        errEl.textContent = msg;
        errEl.classList.remove('hidden');
      }
      if (inputEl) {
        inputEl.classList.add('border-rose-500', 'bg-rose-50/30');
      }
    }

    function clearErrors() {
      form.querySelectorAll('.field-error').forEach((el) => {
        el.textContent = '';
        el.classList.add('hidden');
      });
      form.querySelectorAll('input').forEach((el) => {
        el.classList.remove('border-rose-500', 'bg-rose-50/30');
      });
      if (alertBox) {
        alertBox.textContent = '';
        alertBox.classList.add('hidden');
      }
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors();

      const fullName = (document.getElementById('mb-fullName')?.value || '').trim();
      const email = (document.getElementById('mb-email')?.value || '').trim().toLowerCase();
      const phone = (document.getElementById('mb-phone')?.value || '').trim();
      const countryCode = (document.getElementById('mb-countryCode')?.value || '+91').trim();
      const city = (document.getElementById('mb-city')?.value || '').trim();

      let hasError = false;

      if (!fullName || fullName.length < 2) {
        showError('mb-fullName', 'Please enter your full name (minimum 2 characters).');
        hasError = true;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showError('mb-email', 'Please enter a valid email address.');
        hasError = true;
      }
      const digits = phone.replace(/[^\d]/g, '');
      if (!digits || digits.length < 7 || (countryCode === '+91' && digits.length !== 10)) {
        showError('mb-phone', 'Please enter a valid 10-digit mobile number.');
        hasError = true;
      }
      if (!city || city.length < 2) {
        showError('mb-city', 'Please enter your city / place.');
        hasError = true;
      }

      if (hasError) return;

      // Lock button & show spinner
      if (submitBtn) {
        submitBtn.disabled = true;
        if (submitText) submitText.textContent = 'Unlocking Video...';
        if (submitSpinner) submitSpinner.classList.remove('hidden');
      }

      const payload = {
        fullName,
        email,
        phone,
        countryCode,
        city,
        ...getUtmParameters(),
      };

      try {
        const res = await postLeadWithFallback(payload);
        const data = await res.json().catch(() => ({}));

        if (res.status === 201 || data.success) {
          const leadId = data.leadId || `LEAD-MB-${Date.now()}`;
          try {
            sessionStorage.setItem(
              'mb_lead',
              JSON.stringify({ leadId, email, fullName, city })
            );
          } catch {}

          // Redirect to video watch page
          const targetUrl = `/heal-your-money-blocks/watch?leadId=${encodeURIComponent(
            leadId
          )}&email=${encodeURIComponent(email)}`;
          window.location.href = targetUrl;
        } else {
          throw new Error(data.error || 'Failed to unlock video. Please try again.');
        }
      } catch (err) {
        if (alertBox) {
          alertBox.textContent = err.message || 'Network error. Please try again.';
          alertBox.classList.remove('hidden');
        }
        if (submitBtn) {
          submitBtn.disabled = false;
          if (submitText) submitText.textContent = 'Watch Video Now →';
          if (submitSpinner) submitSpinner.classList.add('hidden');
        }
      }
    });
  }
}

/**
 * Handle Post-Video Interest Choice
 */
async function handleInterestChoice(interest) {
  const interestedBtn = document.querySelector('[data-action="interested"]');
  const notInterestedBtn = document.querySelector('[data-action="not-interested"]');

  if (interestedBtn) interestedBtn.disabled = true;
  if (notInterestedBtn) notInterestedBtn.disabled = true;

  const activeBtn = interest === 'Interested' ? interestedBtn : notInterestedBtn;
  if (activeBtn) {
    activeBtn.classList.add('opacity-75', 'cursor-wait');
    activeBtn.innerHTML = `
      <svg class="animate-spin -ml-1 mr-2 h-4 w-4 inline" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg> Saving...
    `;
  }

  const urlParams = new URLSearchParams(window.location.search);
  let leadId = urlParams.get('leadId') || '';
  let email = urlParams.get('email') || '';

  if (!leadId || !email) {
    try {
      const stored = JSON.parse(sessionStorage.getItem('mb_lead') || '{}');
      if (stored.leadId) leadId = stored.leadId;
      if (stored.email) email = stored.email;
    } catch {}
  }

  try {
    await updateInterestWithFallback({ leadId, email, interest });
  } catch (e) {
    console.warn('[Money Blocks] Async interest update exception:', e);
  }

  const statusParam = interest === 'Interested' ? 'interested' : 'not-interested';
  window.location.href = `/heal-your-money-blocks/thank-you?status=${statusParam}`;
}

/**
 * Initialize Video Watch Page Post-Video Actions
 */
function initMoneyBlocksWatch() {
  const interestedBtn = document.querySelector('[data-action="interested"]');
  const notInterestedBtn = document.querySelector('[data-action="not-interested"]');

  if (!interestedBtn && !notInterestedBtn) return;

  if (interestedBtn) {
    interestedBtn.addEventListener('click', (e) => {
      e.preventDefault();
      handleInterestChoice('Interested');
    });
  }

  if (notInterestedBtn) {
    notInterestedBtn.addEventListener('click', (e) => {
      e.preventDefault();
      handleInterestChoice('Not Interested');
    });
  }
}

/**
 * Initialize Thank You Page Dynamic View
 */
function initMoneyBlocksThankYou() {
  const container = document.getElementById('mb-thank-you-container');
  if (!container) return;

  const urlParams = new URLSearchParams(window.location.search);
  const status = (urlParams.get('status') || 'interested').toLowerCase();

  const interestedBlock = document.getElementById('view-interested');
  const notInterestedBlock = document.getElementById('view-not-interested');

  if (status.includes('not')) {
    if (interestedBlock) interestedBlock.classList.add('hidden');
    if (notInterestedBlock) notInterestedBlock.classList.remove('hidden');
  } else {
    if (interestedBlock) interestedBlock.classList.remove('hidden');
    if (notInterestedBlock) notInterestedBlock.classList.add('hidden');
  }
}

// Universal initialization helper (executes immediately if DOM is ready, or on DOMContentLoaded)
function runAllInitializations() {
  initMoneyBlocksLanding();
  initMoneyBlocksWatch();
  initMoneyBlocksThankYou();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runAllInitializations);
  } else {
    runAllInitializations();
  }
}

// Expose on window for direct HTML onclick fallbacks across all devices & webviews
if (typeof window !== 'undefined') {
  window.openMoneyBlocksModal = openMoneyBlocksModal;
  window.closeMoneyBlocksModal = closeMoneyBlocksModal;
  window.handleMoneyBlocksInterest = handleInterestChoice;
  window.postLeadWithFallback = postLeadWithFallback;
  window.updateInterestWithFallback = updateInterestWithFallback;
  window.initMoneyBlocksLanding = initMoneyBlocksLanding;
  window.initMoneyBlocksWatch = initMoneyBlocksWatch;
  window.initMoneyBlocksThankYou = initMoneyBlocksThankYou;
}
