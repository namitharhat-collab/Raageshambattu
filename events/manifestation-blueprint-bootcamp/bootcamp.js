/**
 * Manifestation Blueprint Bootcamp — Scoped Event Controller
 * Reuses /api/register-webinar (+ PHP fallback) and /js/analytics.js.
 * Redirects directly to the existing Thank You page after registration validation & persistence.
 */
import { trackEvent, getUtmParameters, appendUtmToUrl } from '../../js/analytics.js';

const THANK_YOU_URL = '/events/manifestation-blueprint-bootcamp/thank-you';
const BACKEND_API_URL = '/api/register-webinar';
const BACKEND_PHP_URL = '/api/register-webinar.php';

function getEventConfig() {
  if (typeof window !== 'undefined' && window.__EVENT_CONFIG__) {
    return window.__EVENT_CONFIG__;
  }
  return {
    eventId: 'ev-manifestat-5f4aa4',
    eventSlug: 'manifestation-blueprint-bootcamp',
    eventTitle: 'Manifestation Blueprint Bootcamp',
    eventDate: 'Sunday, January 3, 2027',
    eventTime: '7:00 PM–9:00 PM IST',
    language: 'Malayalam',
    thankYouUrl: THANK_YOU_URL,
  };
}

async function postRegistrationWithTimeout(url, payload, timeoutMs = 10000) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const isJson = res.headers.get('content-type')?.includes('application/json');
    const json = isJson ? await res.json().catch(() => null) : null;
    return { res, isJson, json };
  } finally {
    clearTimeout(timerId);
  }
}

export function initBootcampPage() {
  const cfg = getEventConfig();
  const utms = getUtmParameters();

  trackEvent(
    'landing_view',
    {
      event_slug: cfg.eventSlug,
      event_title: cfg.eventTitle,
      page_title: typeof document !== 'undefined' ? document.title : '',
      url: typeof window !== 'undefined' ? window.location.href : '',
      ...utms,
    },
    { once: true }
  );

  // 1. Track explainer video play (never autoplayed)
  const videoEl = document.getElementById('mbb-explainer-video');
  if (videoEl) {
    videoEl.addEventListener(
      'play',
      () => {
        trackEvent(
          'video_play',
          {
            event_slug: cfg.eventSlug,
            video_name: 'bootcamp explainer video',
            ...getUtmParameters(),
          },
          { once: true, dedupeKey: 'mbb_video_play' }
        );
      },
      { once: true }
    );
  }

  // 2. Track registration CTA clicks redirecting to the on-page registration form
  document.addEventListener('click', (e) => {
    const cta = e.target.closest('[data-register-cta]');
    if (!cta) return;
    const locationTag = cta.getAttribute('data-location-tag') || 'page_cta';
    const ctaText = cta.textContent ? cta.textContent.trim().replace(/\s+/g, ' ') : 'Register for FREE';
    trackEvent('cta_click', {
      event_slug: cfg.eventSlug,
      event_title: cfg.eventTitle,
      cta_location: locationTag,
      cta_text: ctaText,
      destination: 'registration_form',
      ...getUtmParameters(),
    });
  });

  // 3. FAQ Accordion
  const faqItems = document.querySelectorAll('[data-mbb-faq-item]');
  faqItems.forEach((item) => {
    const trigger = item.querySelector('[data-mbb-faq-trigger]');
    const content = item.querySelector('[data-mbb-faq-content]');
    const icon = item.querySelector('[data-mbb-faq-icon]');
    if (!trigger || !content) return;

    trigger.addEventListener('click', () => {
      const isExpanded = trigger.getAttribute('aria-expanded') === 'true';

      faqItems.forEach((other) => {
        if (other !== item) {
          const ot = other.querySelector('[data-mbb-faq-trigger]');
          const oc = other.querySelector('[data-mbb-faq-content]');
          const oi = other.querySelector('[data-mbb-faq-icon]');
          other.setAttribute('data-open', 'false');
          if (ot) ot.setAttribute('aria-expanded', 'false');
          if (oc) oc.classList.add('hidden');
          if (oi) oi.classList.remove('rotate-180');
        }
      });

      const nextExpanded = !isExpanded;
      item.setAttribute('data-open', nextExpanded ? 'true' : 'false');
      trigger.setAttribute('aria-expanded', nextExpanded ? 'true' : 'false');
      content.classList.toggle('hidden', !nextExpanded);
      if (icon) icon.classList.toggle('rotate-180', nextExpanded);
    });
  });

  // 4. Testimonials Gallery Expand/Collapse ("View All 4 Stories")
  const storiesToggleBtn = document.getElementById('btn-toggle-all-stories');
  const story4Card = document.getElementById('story-4-card');
  if (storiesToggleBtn && story4Card) {
    storiesToggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const isExpanded = storiesToggleBtn.getAttribute('data-expanded') === 'true';
      if (isExpanded) {
        story4Card.classList.add('hidden');
        storiesToggleBtn.textContent = 'View All 4 Stories';
        storiesToggleBtn.setAttribute('data-expanded', 'false');
      } else {
        story4Card.classList.remove('hidden');
        storiesToggleBtn.textContent = 'Show Less Stories';
        storiesToggleBtn.setAttribute('data-expanded', 'true');
      }
    });
  }

  // 5. Mobile Sticky Registration Bar (shows after scrolling past hero)
  const stickyBar = document.getElementById('mbb-mobile-sticky-bar');
  const heroSection = document.getElementById('hero');
  const regCard = document.getElementById('register');
  if (stickyBar && heroSection) {
    const updateStickyBar = () => {
      if (window.innerWidth >= 1024) {
        stickyBar.classList.remove('is-visible');
        stickyBar.setAttribute('aria-hidden', 'true');
        return;
      }

      const heroRect = heroSection.getBoundingClientRect();
      const scrolledPastHero = heroRect.bottom <= 72;

      let formInView = false;
      if (regCard) {
        const regRect = regCard.getBoundingClientRect();
        formInView = regRect.top < window.innerHeight - 40 && regRect.bottom > 70;
      }

      const shouldShow = scrolledPastHero && !formInView;
      stickyBar.classList.toggle('is-visible', shouldShow);
      stickyBar.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
    };

    window.addEventListener('scroll', updateStickyBar, { passive: true });
    window.addEventListener('resize', updateStickyBar, { passive: true });
    updateStickyBar();
  }

  // 5. Hero Registration Form Validation, Persistence & Thank You Redirect
  const form = document.getElementById('mbb-registration-form');
  if (!form) return;

  const fullNameInput = form.querySelector('[name="fullName"]');
  const countryCodeSelect = form.querySelector('[name="countryCode"]');
  const whatsappInput = form.querySelector('[name="whatsapp"]');
  const emailInput = form.querySelector('[name="email"]');
  const cityInput = form.querySelector('[name="city"]');
  const consentCheckbox = form.querySelector('[name="whatsappConsent"]');
  const honeypotInput = form.querySelector('[name="website_url_check"]');
  const submitBtn = form.querySelector('button[type="submit"]');
  const generalAlert = document.getElementById('mbb-form-general-alert');

  const origBtnHtml = submitBtn ? submitBtn.innerHTML : '';
  let isSubmitting = false;

  const resetSubmitState = () => {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.removeAttribute('aria-busy');
      submitBtn.innerHTML = origBtnHtml;
    }
    isSubmitting = false;
  };

  // Restore button cleanly if user returns via browser back button (bfcache)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted || isSubmitting) {
      resetSubmitState();
    }
  });

  const showGeneralError = (message) => {
    if (!generalAlert) return;
    generalAlert.textContent = message;
    generalAlert.classList.remove('hidden');
  };

  const clearErrors = () => {
    form.querySelectorAll('.mbb-field-error').forEach((el) => {
      el.textContent = '';
      el.classList.add('hidden');
    });
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
      el.removeAttribute('aria-invalid');
    });
    if (generalAlert) {
      generalAlert.textContent = '';
      generalAlert.classList.add('hidden');
    }
  };

  const setFieldError = (fieldName, message) => {
    const errEl = form.querySelector(`#${fieldName}-error`);
    const inputEl = form.querySelector(`[name="${fieldName}"]`);
    if (inputEl) inputEl.setAttribute('aria-invalid', 'true');
    if (errEl) {
      errEl.textContent = message;
      errEl.classList.remove('hidden');
    }
  };

  form.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('input', () => {
      el.removeAttribute('aria-invalid');
      const name = el.getAttribute('name') || '';
      const errEl = name ? form.querySelector(`#${name}-error`) : null;
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.add('hidden');
      }
      if (generalAlert && !generalAlert.classList.contains('hidden')) {
        generalAlert.classList.add('hidden');
      }
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearErrors();

    const fullName = fullNameInput ? fullNameInput.value.trim() : '';
    const whatsapp = whatsappInput ? whatsappInput.value.trim() : '';
    const email = emailInput ? emailInput.value.trim().toLowerCase() : '';
    const city = cityInput ? cityInput.value.trim() : '';
    const countryCode = countryCodeSelect ? countryCodeSelect.value : '+91';

    let hasErr = false;

    if (fullName.length < 2 || !/[a-zA-Z\u0D00-\u0D7F]/.test(fullName)) {
      setFieldError('fullName', 'Please enter your full name (minimum 2 characters).');
      hasErr = true;
    }

    const digits = whatsapp.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setFieldError('whatsapp', 'Please enter a valid WhatsApp number (7–15 digits).');
      hasErr = true;
    }

    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
      setFieldError('email', 'Please enter a valid email address.');
      hasErr = true;
    }

    if (city.length < 2) {
      setFieldError('city', 'Please enter your city.');
      hasErr = true;
    }

    if (hasErr) {
      showGeneralError('Please fill in all required fields accurately to complete your registration.');
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      if (firstInvalid && typeof firstInvalid.focus === 'function') {
        firstInvalid.focus();
      }
      return;
    }

    isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      submitBtn.innerHTML =
        '<svg class="animate-spin h-4 w-4 shrink-0" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg><span>Registering...</span>';
    }

    const curUtms = getUtmParameters();
    trackEvent('form_submit', {
      event_slug: cfg.eventSlug,
      event_title: cfg.eventTitle,
      ...curUtms,
    });

    const payload = {
      fullName,
      email,
      countryCode,
      whatsapp,
      city,
      website_url_check: honeypotInput ? honeypotInput.value : '',
      eventId: cfg.eventId,
      eventSlug: cfg.eventSlug,
      eventTitle: cfg.eventTitle,
      eventDate: cfg.eventDate,
      eventTime: cfg.eventTime,
      language: cfg.language,
      whatsappConsent: consentCheckbox ? Boolean(consentCheckbox.checked) : true,
      ...curUtms,
    };

    let data = null;
    let saved = false;
    let tryPhpFallback = false;

    try {
      const primary = await postRegistrationWithTimeout(BACKEND_API_URL, payload);
      data = primary.json;
      if (primary.res.status === 422 && data?.fields) {
        Object.entries(data.fields).forEach(([k, v]) => setFieldError(k, v));
        showGeneralError(data.error || 'Please correct the highlighted fields.');
        resetSubmitState();
        return;
      }
      if ((primary.res.ok || primary.res.status === 201) && data?.success && data?.registrationId) {
        saved = true;
      } else if (primary.res.status === 404 || primary.res.status === 405 || !primary.isJson) {
        tryPhpFallback = true;
      }
    } catch {
      tryPhpFallback = true;
    }

    if (!saved && tryPhpFallback) {
      try {
        const secondary = await postRegistrationWithTimeout(BACKEND_PHP_URL, payload);
        if (secondary.isJson && secondary.json) {
          data = secondary.json;
        }
        if (secondary.res.status === 422 && data?.fields) {
          Object.entries(data.fields).forEach(([k, v]) => setFieldError(k, v));
          showGeneralError(data.error || 'Please correct the highlighted fields.');
          resetSubmitState();
          return;
        }
        if ((secondary.res.ok || secondary.res.status === 201) && data?.success && data?.registrationId) {
          saved = true;
        }
      } catch {
        // Fall through to error handling below
      }
    }

    if (saved && data?.registrationId) {
      const regRecord = {
        registrationId: data.registrationId,
        fullName: payload.fullName,
        email: payload.email,
        whatsapp: payload.whatsapp,
        city: payload.city,
        eventTitle: data.eventTitle || cfg.eventTitle,
        eventDate: data.eventDate || cfg.eventDate,
        eventTime: data.eventTime || cfg.eventTime,
        language: cfg.language,
        isPaidEvent: false,
        paymentStatus: 'free',
        paymentGateway: 'none',
      };
      try {
        sessionStorage.setItem('lastRegistration', JSON.stringify(regRecord));
        sessionStorage.setItem(`event_reg_${cfg.eventSlug}`, JSON.stringify(regRecord));
      } catch {}

      trackEvent(
        'registration_success',
        {
          registration_id: data.registrationId,
          event_slug: cfg.eventSlug,
          event_title: cfg.eventTitle,
          payment_status: 'free',
          ...curUtms,
        },
        { once: true, dedupeKey: data.registrationId }
      );

      const fallbackThankYou =
        (typeof data.thankYouUrl === 'string' && data.thankYouUrl.startsWith('/') ? data.thankYouUrl : '') ||
        (cfg.thankYouUrl && cfg.thankYouUrl.startsWith('/') ? cfg.thankYouUrl : THANK_YOU_URL);
      const targetThankYouUrl = appendUtmToUrl(fallbackThankYou, { regId: data.registrationId });

      if (submitBtn) {
        submitBtn.innerHTML = '<span>Redirecting...</span>';
      }

      window.location.href = targetThankYouUrl;
      return;
    }

    resetSubmitState();
    showGeneralError(
      (data && data.error) ||
        'We could not save your details right now. Please check your connection and try again.'
    );
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBootcampPage);
  } else {
    initBootcampPage();
  }
}
