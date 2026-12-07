/**
 * Dynamic Individual Resource Landing Page Controller
 * Handles smooth CTA scrolling, view telemetry beacon, configurable validation, and lead capture.
 */
import { trackEvent, getUtmParameters, appendUtmToUrl } from '../../js/analytics.js';

function getConfig() {
  return (typeof window !== 'undefined' && window.__RESOURCE_CONFIG__) || {
    resourceId: '',
    resourceSlug: '',
    resourceTitle: 'Digital Resource',
    isPreview: false,
    fields: {},
    thankYouUrl: window.location.pathname.replace(/\/+$/, '') + '/thank-you',
  };
}

export function initResourceLanding() {
  const cfg = getConfig();
  const utms = getUtmParameters();

  // Reliable page view tracking (skip admin preview)
  if (!cfg.isPreview && cfg.resourceSlug) {
    try {
      const viewKey = `res_viewed_${cfg.resourceSlug}`;
      if (!sessionStorage.getItem(viewKey)) {
        sessionStorage.setItem(viewKey, '1');
        fetch('/api/resources/track-view', {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: cfg.resourceSlug, resourceId: cfg.resourceId }),
        }).catch(() => {});
      }
    } catch {}
  }

  trackEvent(
    'resource_landing_view',
    {
      resource_slug: cfg.resourceSlug,
      resource_title: cfg.resourceTitle,
      resource_type: cfg.resourceType || 'eBook',
      ...utms,
    },
    { once: true }
  );

  // Smooth scroll from Hero CTA or Bottom CTA directly to hero lead capture form
  document.addEventListener('click', (e) => {
    const cta = e.target.closest('[data-scroll-to="resource-form"]');
    if (!cta) return;
    e.preventDefault();
    const target = document.getElementById('resource-form-card');
    if (!target) return;
    const header = document.querySelector('header');
    const offset = (header ? header.getBoundingClientRect().height : 70) + 16;
    const targetY = target.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
    setTimeout(() => {
      const firstInput = target.querySelector('input:not([type="hidden"]), select, textarea');
      if (firstInput) firstInput.focus({ preventScroll: true });
    }, 350);
  });

  const form = document.getElementById('resource-lead-form');
  if (!form) return;

  const fullNameInp = form.querySelector('[name="fullName"]');
  const emailInp = form.querySelector('[name="email"]');
  const ccSelect = form.querySelector('[name="countryCode"]');
  const waInp = form.querySelector('[name="whatsapp"]');
  const locInp = form.querySelector('[name="location"]');
  const submitBtn = form.querySelector('button[type="submit"]');
  const generalAlert = document.getElementById('res-form-alert');
  let isSubmitting = false;

  const clearErrors = () => {
    form.querySelectorAll('.field-error-msg').forEach((el) => {
      el.textContent = '';
      el.classList.add('hidden');
    });
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.setAttribute('aria-invalid', 'false'));
    if (generalAlert) {
      generalAlert.classList.add('hidden');
      generalAlert.textContent = '';
    }
  };

  const setFieldError = (name, msg) => {
    const errEl = form.querySelector(`#${name}-error`);
    const inp = form.querySelector(`[name="${name}"]`);
    if (inp) inp.setAttribute('aria-invalid', 'true');
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
  };

  const showGeneralError = (msg) => {
    if (!generalAlert) return;
    generalAlert.textContent = msg;
    generalAlert.classList.remove('hidden');
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearErrors();

    const fCfg = cfg.fields || {};
    const nameReq = fCfg.name?.required !== false;
    const emailReq = fCfg.email?.required !== false;
    const waReq = waInp && fCfg.whatsapp?.required !== false;
    const locReq = locInp && Boolean(fCfg.location?.required);

    const fullName = fullNameInp?.value.trim() || '';
    const email = emailInp?.value.trim().toLowerCase() || '';
    const whatsapp = waInp ? waInp.value.trim() : '';
    const location = locInp ? locInp.value.trim() : '';

    let hasErr = false;
    if (nameReq && fullName.length < 2) {
      setFieldError('fullName', `Please enter your ${fCfg.name?.label || 'full name'} (minimum 2 characters).`);
      hasErr = true;
    }
    if ((emailReq || email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError('email', `Please enter a valid ${fCfg.email?.label || 'email address'}.`);
      hasErr = true;
    }
    if (waInp) {
      const digits = whatsapp.replace(/\D/g, '');
      if (waReq && (digits.length < 6 || digits.length > 15)) {
        setFieldError('whatsapp', `Please enter a valid ${fCfg.whatsapp?.label || 'WhatsApp number'} (6–15 digits).`);
        hasErr = true;
      } else if (!waReq && whatsapp && (digits.length < 6 || digits.length > 15)) {
        setFieldError('whatsapp', 'Please enter a valid WhatsApp number (6–15 digits).');
        hasErr = true;
      }
    }
    if (locReq && location.length < 2) {
      setFieldError('location', `Please enter your ${fCfg.location?.label || 'location'}.`);
      hasErr = true;
    }

    const customFields = {};
    form.querySelectorAll('[data-custom-field]').forEach((el) => {
      const key = el.getAttribute('data-custom-field');
      const val = String(el.value || '').trim();
      if (el.getAttribute('aria-required') === 'true' && !val) {
        setFieldError(`cf_${key}`, 'This field is required.');
        hasErr = true;
      }
      if (key && val) customFields[key] = val;
    });

    if (hasErr) return;

    if (cfg.isPreview) {
      try {
        sessionStorage.setItem(
          `res_lead_${cfg.resourceSlug}`,
          JSON.stringify({ fullName: fullName || 'Preview Visitor', email, resourceTitle: cfg.resourceTitle, referenceId: 'PREVIEW' })
        );
      } catch {}
      window.location.href = cfg.thankYouUrl;
      return;
    }

    isSubmitting = true;
    const origHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>Unlocking your download...</span>';

    const curUtms = getUtmParameters();
    const payload = {
      resourceId: cfg.resourceId,
      resourceSlug: cfg.resourceSlug,
      fullName,
      email,
      countryCode: ccSelect ? ccSelect.value : '+91',
      whatsapp,
      location,
      customFields,
      website_url_check: form.querySelector('[name="website_url_check"]')?.value || '',
      sourcePage: window.location.pathname,
      ...curUtms,
    };

    let resData = null;
    let confirmed = false;

    const tryEndpoint = async (url) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 422 && json?.fields) {
        Object.entries(json.fields).forEach(([k, v]) => setFieldError(k, v));
        return { stop: true, json };
      }
      if (!res.ok) {
        return { stop: res.status === 400 || res.status === 404, json };
      }
      return { ok: Boolean(json?.success), json };
    };

    try {
      const primary = await tryEndpoint('/api/resources/submit');
      resData = primary.json;
      if (primary.stop) {
        if (!primary.json?.fields) showGeneralError(primary.json?.error || 'Could not submit form.');
        submitBtn.disabled = false;
        submitBtn.innerHTML = origHtml;
        isSubmitting = false;
        return;
      }
      if (primary.ok) {
        confirmed = true;
      }
    } catch {}

    if (!confirmed) {
      try {
        const phpRes = await tryEndpoint('/api/resources.php?action=submit');
        resData = phpRes.json || resData;
        if (phpRes.stop) {
          if (!phpRes.json?.fields) showGeneralError(phpRes.json?.error || 'Could not submit form.');
          submitBtn.disabled = false;
          submitBtn.innerHTML = origHtml;
          isSubmitting = false;
          return;
        }
        if (phpRes.ok) confirmed = true;
      } catch {}
    }

    if (!confirmed || !resData?.success) {
      showGeneralError(resData?.error || 'Unable to process your request right now. Please try again.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = origHtml;
      isSubmitting = false;
      return;
    }

    if (cfg.webhookUrl) {
      fetch(cfg.webhookUrl, {
        method: 'POST',
        mode: 'no-cors',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, referenceId: resData.referenceId }),
      }).catch(() => {});
    }

    try {
      const leadSummary = {
        leadId: resData.leadId,
        referenceId: resData.referenceId,
        fullName,
        email,
        resourceTitle: resData.resourceTitle || cfg.resourceTitle,
        resourceSlug: cfg.resourceSlug,
      };
      sessionStorage.setItem('lastResourceLead', JSON.stringify(leadSummary));
      sessionStorage.setItem(`res_lead_${cfg.resourceSlug}`, JSON.stringify(leadSummary));
    } catch {}

    trackEvent('resource_lead_submitted', {
      resource_slug: cfg.resourceSlug,
      resource_title: cfg.resourceTitle,
      reference_id: resData.referenceId,
      ...curUtms,
    });

    const nextUrl = appendUtmToUrl(resData.thankYouUrl || cfg.thankYouUrl);
    window.location.href = nextUrl;
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initResourceLanding);
} else {
  initResourceLanding();
}
