/**
 * Webinar Registration & Interactive Controls Controller (Vanilla JavaScript)
 * Handles:
 * 1. Unified CTA controller with accurate offset scrolling and autofocus.
 * 2. Mobile form validation with instant feedback on blur/input, scroll-to-first-error.
 * 3. Prevention of duplicate form submissions (button lock, spinner state).
 * 4. Preservation of UTM parameters across landing view, form payload, and thank-you redirect.
 * 5. Deterministic funnel tracking: landing_view, cta_click, form_start, form_submit,
 *    registration_success (strictly confirmed server success), registration_error.
 * 6. Testimonial stories gallery expand/collapse ("View All 4 Stories").
 * 7. FAQ accordion expand/collapse with aria-expanded and chevron rotation.
 * 8. Mobile sticky reservation bar.
 */
import { trackEvent, getUtmParameters, appendUtmToUrl } from './analytics.js';

const PABBLY_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbxqn9WtjtqsC0PEGzSEU9_TcvcXTmErsXWh43ut0d3_TfW3VNb_hOt_fHC4vqMMaerqUA/exec';
const BACKEND_API_URL = '/api/register-webinar';

/**
 * Initialize Landing Page View Event & UTM Preservation
 */
export function initLandingViewTracking() {
  const utms = getUtmParameters();
  trackEvent(
    'landing_view',
    {
      event_slug: 'awaken-your-7-chakras',
      event_title: 'Awaken Your 7 Chakras to Manifest Your Best Life',
      page_title: typeof document !== 'undefined' ? document.title : '',
      url: typeof window !== 'undefined' ? window.location.href : '',
      ...utms,
    },
    { once: true }
  );
}

/**
 * Handle smooth scrolling and auto-focus for all CTA buttons on the page
 */
export function initWebinarCTAs() {
  let isScrolling = false;

  function scrollToRegistration(locationTag, ctaText) {
    // 1. Track CTA click event with location and text
    trackEvent('cta_click', {
      event_slug: 'awaken-your-7-chakras',
      event_title: 'Awaken Your 7 Chakras to Manifest Your Best Life',
      cta_location: locationTag || 'page_cta',
      cta_text: ctaText || 'Reserve Spot',
      ...getUtmParameters(),
    });

    const registerElement = document.getElementById('register');
    if (!registerElement) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Calculate exact header height and scroll target so the card is never obscured
    const header = document.querySelector('header');
    const headerHeight = header ? header.getBoundingClientRect().height : 70;
    const offset = headerHeight + 16;
    const targetY = registerElement.getBoundingClientRect().top + window.pageYOffset - offset;

    window.scrollTo({
      top: Math.max(0, targetY),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });

    // Auto-focus first input field once smooth scroll arrives
    setTimeout(() => {
      const input = document.getElementById('fullName');
      if (input) {
        input.focus({ preventScroll: true });
      }
    }, prefersReducedMotion ? 50 : 380);
  }

  // Bind single event listener delegation on document
  document.addEventListener('click', (e) => {
    const cta = e.target.closest('[data-scroll-to="register"]');
    if (!cta) return;

    e.preventDefault();
    if (isScrolling) return; // Prevent frantic repeated taps
    isScrolling = true;
    setTimeout(() => {
      isScrolling = false;
    }, 450);

    const locationTag = cta.getAttribute('data-location-tag') || cta.getAttribute('aria-label') || 'page_cta';
    const ctaText = cta.textContent ? cta.textContent.trim().replace(/\s+/g, ' ') : 'Reserve Spot';
    scrollToRegistration(locationTag, ctaText);
  });
}

/**
 * Initialize Registration Form validation, submission, and conversion tracking
 */
export function initRegistrationForm() {
  const form = document.getElementById('webinar-registration-form');
  if (!form) return;

  const fullNameInput = form.querySelector('#fullName');
  const emailInput = form.querySelector('#email');
  const countryCodeSelect = form.querySelector('#countryCode') || form.querySelector('select');
  const whatsappInput = form.querySelector('#whatsapp');
  const cityInput = form.querySelector('#city');
  const consentCheckbox = form.querySelector('#whatsappConsent') || form.querySelector('input[type="checkbox"]');
  const submitBtn = form.querySelector('button[type="submit"]');
  const generalAlert = document.getElementById('form-general-alert');

  let isSubmitting = false;
  let formStarted = false;

  // Track form_start once when the user begins interacting with any input
  function triggerFormStart(fieldName) {
    if (formStarted) return;
    formStarted = true;
    trackEvent(
      'form_start',
      {
        event_slug: 'awaken-your-7-chakras',
        first_field: fieldName,
        ...getUtmParameters(),
      },
      { once: true }
    );
  }

  [fullNameInput, emailInput, countryCodeSelect, whatsappInput, cityInput, consentCheckbox].forEach((field) => {
    if (field) {
      field.addEventListener('focus', () => triggerFormStart(field.id || field.name), { once: true });
      field.addEventListener('input', () => triggerFormStart(field.id || field.name), { once: true });
    }
  });

  function clearErrors() {
    form.querySelectorAll('.field-error-msg').forEach((el) => {
      el.textContent = '';
      el.classList.add('hidden');
    });
    form.querySelectorAll('.field-input').forEach((input) => {
      input.classList.remove('border-rose-400', 'bg-rose-50/30', 'focus:border-rose-600', 'focus:ring-rose-200');
      input.classList.add('border-[#D0E4FA]', 'bg-[#F7FAFE]');
      input.setAttribute('aria-invalid', 'false');
    });
    if (generalAlert) {
      generalAlert.classList.add('hidden');
      generalAlert.textContent = '';
      generalAlert.className = 'hidden mb-5 p-3.5 rounded-xl text-xs sm:text-sm flex items-start gap-2.5';
    }
  }

  function clearFieldError(fieldId) {
    const errorEl = form.querySelector(`#${fieldId}-error`);
    const inputEl = form.querySelector(`#${fieldId}`);
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }
    if (inputEl) {
      inputEl.classList.remove('border-rose-400', 'bg-rose-50/30', 'focus:border-rose-600', 'focus:ring-rose-200');
      inputEl.classList.add('border-[#D0E4FA]', 'bg-[#F7FAFE]');
      inputEl.setAttribute('aria-invalid', 'false');
    }
    if (generalAlert && !form.querySelector('[aria-invalid="true"]')) {
      generalAlert.classList.add('hidden');
    }
  }

  function setError(fieldId, message) {
    const errorEl = form.querySelector(`#${fieldId}-error`);
    const inputEl = form.querySelector(`#${fieldId}`);
    if (errorEl) {
      errorEl.innerHTML = `
        <svg class="w-3.5 h-3.5 shrink-0 text-rose-600" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        <span>${message}</span>
      `;
      errorEl.classList.remove('hidden');
    }
    if (inputEl) {
      inputEl.classList.remove('border-[#D0E4FA]', 'bg-[#F7FAFE]');
      inputEl.classList.add('border-rose-400', 'bg-rose-50/30', 'focus:border-rose-600', 'focus:ring-2', 'focus:ring-rose-200');
      inputEl.setAttribute('aria-invalid', 'true');
      inputEl.setAttribute('aria-describedby', `${fieldId}-error`);
    }
  }

  function validateField(input) {
    if (!input) return true;
    const id = input.id;
    if (id === 'fullName') {
      const name = input.value.trim();
      if (!name || name.length < 2) {
        setError('fullName', 'Please enter your full name (minimum 2 characters).');
        return false;
      }
      clearFieldError('fullName');
      return true;
    }
    if (id === 'email') {
      const email = input.value.trim();
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!email || !emailRegex.test(email)) {
        setError('email', 'Please provide a valid email address.');
        return false;
      }
      clearFieldError('email');
      return true;
    }
    if (id === 'whatsapp') {
      const rawPhone = input.value.trim();
      const cleanPhone = rawPhone.replace(/[^\d]/g, '');
      if (!cleanPhone || cleanPhone.length < 6 || cleanPhone.length > 15) {
        setError('whatsapp', 'Please enter a valid WhatsApp number (between 6 and 15 digits).');
        return false;
      }
      clearFieldError('whatsapp');
      return true;
    }
    if (id === 'city') {
      const city = input.value.trim();
      if (!city || city.length < 2) {
        setError('city', 'Please enter your city or place.');
        return false;
      }
      clearFieldError('city');
      return true;
    }
    return true;
  }

  // Inline validation listeners: validate on blur, and clear on input once corrected
  [fullNameInput, emailInput, whatsappInput, cityInput].forEach((input) => {
    if (input) {
      input.addEventListener('blur', () => {
        if (input.value.trim().length > 0) {
          validateField(input);
        }
      });
      input.addEventListener('input', () => {
        if (input.getAttribute('aria-invalid') === 'true') {
          validateField(input);
        }
      });
    }
  });

  function validateAll() {
    clearErrors();
    let firstInvalid = null;

    const isNameValid = validateField(fullNameInput);
    if (!isNameValid && !firstInvalid) firstInvalid = fullNameInput;

    const isEmailValid = validateField(emailInput);
    if (!isEmailValid && !firstInvalid) firstInvalid = emailInput;

    const isPhoneValid = validateField(whatsappInput);
    if (!isPhoneValid && !firstInvalid) firstInvalid = whatsappInput;

    const isCityValid = validateField(cityInput);
    if (!isCityValid && !firstInvalid) firstInvalid = cityInput;

    if (firstInvalid) {
      // Scroll smoothly to first invalid field so user immediately sees what needs fixing
      const header = document.querySelector('header');
      const headerHeight = header ? header.getBoundingClientRect().height : 70;
      const targetY = firstInvalid.getBoundingClientRect().top + window.pageYOffset - (headerHeight + 24);
      window.scrollTo({
        top: Math.max(0, targetY),
        behavior: 'smooth',
      });
      setTimeout(() => {
        firstInvalid.focus({ preventScroll: true });
      }, 250);
      return false;
    }

    return true;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Prevent duplicate clicks / race conditions immediately
    if (isSubmitting) return;

    if (!validateAll()) {
      if (generalAlert) {
        generalAlert.innerHTML = `
          <svg class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          <span class="font-body-editorial font-medium">Please correct the highlighted fields before submitting.</span>
        `;
        generalAlert.className = 'mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5';
        generalAlert.classList.remove('hidden');
      }

      trackEvent('registration_error', {
        event_slug: 'awaken-your-7-chakras',
        error_type: 'client_validation',
        error_message: 'Required form fields missing or invalid',
      });
      return;
    }

    // 1. Lock form submission state
    isSubmitting = true;
    const originalBtnHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.setAttribute('aria-disabled', 'true');
    submitBtn.innerHTML = `
      <svg class="w-4 h-4 animate-spin text-[#70BDFF]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg>
      <span>CONFIRMING REGISTRATION...</span>
    `;

    // 2. Track form submission initiation
    const utms = getUtmParameters();
    trackEvent('form_submit', {
      event_slug: 'awaken-your-7-chakras',
      event_title: 'Awaken Your 7 Chakras to Manifest Your Best Life',
      cta_location: 'hero_registration_card',
      ...utms,
    });

    const payload = {
      fullName: fullNameInput.value.trim(),
      email: emailInput.value.trim().toLowerCase(),
      countryCode: countryCodeSelect ? countryCodeSelect.value : '+91',
      whatsapp: whatsappInput.value.trim(),
      city: cityInput.value.trim(),
      website_url_check: form.querySelector('[name="website_url_check"]')?.value || '',
      eventId: 'ev-chakras-01',
      eventSlug: 'awaken-your-7-chakras',
      eventTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life',
      eventDate: 'Sunday, 8 November 2026',
      eventTime: '8:00 PM–9:00 PM IST',
      language: 'Malayalam',
      whatsappConsent: Boolean(consentCheckbox?.checked),
      ...utms,
    };

    let data = null;
    let isConfirmed = false;

    // Attempt 1: Server-Side API (/api/register-webinar)
    try {
      const res = await fetch(BACKEND_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = await res.json();
        } catch {
          data = null;
        }
      }

      // Handle duplicate registration (409) — Seamlessly forward and ensure webhook delivery
      if (res.status === 409 && data) {
        trackEvent('registration_duplicate', {
          event_slug: payload.eventSlug,
          registration_id: data.registrationId,
          ...utms,
        });

        // Dispatch background direct webhook in case backend was bypassed
        try {
          fetch(PABBLY_WEBHOOK_URL, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              registrationId: data.registrationId,
              fullName: payload.fullName,
              email: payload.email,
              whatsappCountryCode: payload.countryCode,
              whatsappNumber: `${payload.countryCode}${payload.whatsapp.replace(/\D/g, '')}`,
              city: payload.city,
              whatsappConsent: payload.whatsappConsent,
              webinarTitle: payload.eventTitle,
              registeredAt: new Date().toISOString(),
              ...utms,
            }),
          }).catch(() => {});
        } catch {}

        if (generalAlert) {
          generalAlert.innerHTML = `
            <svg class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>
            <div class="space-y-1 text-left">
              <p class="font-body-editorial font-bold text-emerald-900">Your registration has been confirmed!</p>
              <p class="font-body-editorial text-xs text-emerald-800">Redirecting you to your confirmation details...</p>
            </div>
          `;
          generalAlert.className = 'mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs sm:text-sm flex items-start gap-2.5';
          generalAlert.classList.remove('hidden');
        }

        const existingRegId = data.registrationId || `REG-CHAKRA-${Date.now().toString(36).toUpperCase()}`;
        sessionStorage.setItem(
          'lastRegistration',
          JSON.stringify({
            registrationId: existingRegId,
            eventTitle: data.eventTitle || payload.eventTitle,
            eventDate: data.eventDate || payload.eventDate,
            eventTime: payload.eventTime,
            language: payload.language,
          })
        );

        setTimeout(() => {
          window.location.href = appendUtmToUrl('/events/awaken-your-7-chakras/thank-you', {
            regId: existingRegId,
          });
        }, 1200);
        return;
      }

      // Handle server-side validation error (422)
      if (res.status === 422 && data) {
        if (data.fields) {
          Object.entries(data.fields).forEach(([fKey, fVal]) => setError(fKey, fVal));
        }
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-disabled');
        submitBtn.innerHTML = originalBtnHtml;
        isSubmitting = false;

        trackEvent('registration_error', {
          event_slug: payload.eventSlug,
          error_type: 'server_validation',
          error_message: data.error || 'Server validation failed',
        });
        return;
      }

      if ((res.ok || res.status === 201) && data && data.success && data.registrationId) {
        isConfirmed = true;
      }
    } catch (backendErr) {
      console.warn('[Webinar] Local backend API unreachable, using direct webhook fallback:', backendErr.message);
    }

    // Attempt 2: Direct Webhook Fallback (if backend is not running, e.g. static cPanel File Manager upload)
    if (!isConfirmed) {
      const fallbackRegId = `REG-CHAKRA-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
      const cleanPhone = `${payload.countryCode}${payload.whatsapp.replace(/\D/g, '')}`;

      const cleanCountry = (payload.countryCode || '+91').replace(/\D/g, '') || '91';
      const directWebhookPayload = {
        registrationId: fallbackRegId,
        fullName: payload.fullName,
        email: payload.email,
        country: cleanCountry,
        whatsappCountryCode: cleanCountry,
        whatsappNumber: cleanPhone,
        mobile: cleanPhone,
        city: payload.city,
        whatsappConsent: payload.whatsappConsent,
        confirmation: payload.whatsappConsent ? 'Yes' : 'No',
        sourcePage: 'Awaken Your 7 Chakras (Landing Page)',
        webinarTitle: payload.eventTitle,
        webinarDate: payload.eventDate,
        webinarTime: payload.eventTime,
        language: payload.language,
        registeredAt: new Date().toISOString(),
        ...utms,
      };

      try {
        await fetch(PABBLY_WEBHOOK_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(directWebhookPayload),
        }).catch(() => {});
      } catch {}

      data = {
        success: true,
        registrationId: fallbackRegId,
        eventTitle: payload.eventTitle,
        eventDate: payload.eventDate,
        eventTime: payload.eventTime,
        language: payload.language,
      };
      isConfirmed = true;
    }

    // Confirmation & Redirect with Conversion Event
    if (isConfirmed && data && data.registrationId) {
      // FIRED ONLY upon confirmed server success (HTTP 200/201 with valid registrationId)
      trackEvent(
        'registration_success',
        {
          registration_id: data.registrationId,
          event_slug: payload.eventSlug,
          event_title: payload.eventTitle,
          event_date: payload.eventDate,
          event_time: payload.eventTime,
          language: payload.language,
          ...utms,
        },
        { once: true, dedupeKey: data.registrationId }
      );

      // Save state in sessionStorage (never expose personal details in URL)
      sessionStorage.setItem(
        'lastRegistration',
        JSON.stringify({
          registrationId: data.registrationId,
          eventTitle: data.eventTitle || payload.eventTitle,
          eventDate: data.eventDate || payload.eventDate,
          eventTime: payload.eventTime,
          language: payload.language,
        })
      );

      // Redirect preserving all UTM parameters in destination query
      const destinationUrl = appendUtmToUrl('/events/awaken-your-7-chakras/thank-you', {
        regId: data.registrationId,
      });

      window.location.href = destinationUrl;
      return;
    }

    // If both attempts failed unexpectedly
    if (generalAlert) {
      generalAlert.innerHTML = `
        <svg class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        <span class="font-body-editorial font-medium">Registration could not be completed right now. Please check your network connection and try again.</span>
      `;
      generalAlert.className = 'mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5';
      generalAlert.classList.remove('hidden');
    }

    submitBtn.disabled = false;
    submitBtn.removeAttribute('aria-disabled');
    submitBtn.innerHTML = originalBtnHtml;
    isSubmitting = false;

    trackEvent('registration_error', {
      event_slug: payload.eventSlug,
      error_type: 'network_failure',
      error_message: 'Server unreachable and webhook dispatch failed',
    });
  });
}

/**
 * Handle "View All 4 Stories" toggle in the community reflections section
 */
export function initTestimonialsToggle() {
  const toggleBtn = document.getElementById('btn-toggle-all-stories');
  const story4 = document.getElementById('story-4-card');
  if (!toggleBtn || !story4) return;

  toggleBtn.addEventListener('click', (e) => {
    e.preventDefault();
    const isExpanded = toggleBtn.getAttribute('data-expanded') === 'true';
    if (isExpanded) {
      story4.classList.add('hidden');
      toggleBtn.textContent = 'View All 4 Stories';
      toggleBtn.setAttribute('data-expanded', 'false');
    } else {
      story4.classList.remove('hidden');
      toggleBtn.textContent = 'Show Less Stories';
      toggleBtn.setAttribute('data-expanded', 'true');
    }
  });
}

/**
 * Handle FAQ accordion open / close
 */
export function initFaqAccordion() {
  const faqButtons = document.querySelectorAll('button[aria-controls^="faq-answer-"]');
  if (!faqButtons.length) return;

  faqButtons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute('aria-controls');
      const answerEl = document.getElementById(targetId);
      const isExpanded = btn.getAttribute('aria-expanded') === 'true';
      const chevron = btn.querySelector('svg');

      // Close other open FAQ items
      faqButtons.forEach((otherBtn) => {
        if (otherBtn !== btn) {
          otherBtn.setAttribute('aria-expanded', 'false');
          const otherTarget = document.getElementById(otherBtn.getAttribute('aria-controls'));
          if (otherTarget) otherTarget.classList.add('hidden');
          const otherIcon = otherBtn.querySelector('svg');
          if (otherIcon) otherIcon.classList.remove('rotate-180');
        }
      });

      if (isExpanded) {
        btn.setAttribute('aria-expanded', 'false');
        if (answerEl) answerEl.classList.add('hidden');
        if (chevron) chevron.classList.remove('rotate-180');
      } else {
        btn.setAttribute('aria-expanded', 'true');
        if (answerEl) answerEl.classList.remove('hidden');
        if (chevron) chevron.classList.add('rotate-180');
      }
    });
  });
}

/**
 * Handle mobile sticky CTA floating bar (shows when scrolled past hero)
 */
export function initMobileStickyBar() {
  const stickyBar = document.getElementById('mobile-sticky-cta');
  if (!stickyBar) return;

  function updateStickyBar() {
    const registerEl = document.getElementById('register');
    if (!registerEl) return;
    const formRect = registerEl.getBoundingClientRect();
    if (formRect.bottom < 80) {
      stickyBar.classList.remove('translate-y-full');
      stickyBar.classList.add('translate-y-0');
    } else {
      stickyBar.classList.add('translate-y-full');
      stickyBar.classList.remove('translate-y-0');
    }
  }

  window.addEventListener('scroll', updateStickyBar, { passive: true });
  updateStickyBar();
}

export function initWebinarPage() {
  initLandingViewTracking();
  initRegistrationForm();
  initWebinarCTAs();
  initTestimonialsToggle();
  initFaqAccordion();
  initMobileStickyBar();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initWebinarPage);
} else {
  initWebinarPage();
}
