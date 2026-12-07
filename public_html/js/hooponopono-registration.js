/**
 * Ho'oponopono & EFT Healing Webinar Registration Controller (Vanilla JavaScript)
 * Handles:
 * 1. Unified CTA controller with smooth scroll & autofocus to #register.
 * 2. Modal reservation form management (open/close, focus, ESC, backdrop click).
 * 3. Mobile-first form validation with real-time feedback and clear error states.
 * 4. Duplicate submission prevention (spinner, button disabled state).
 * 5. Dual-protocol POST (/api/register-webinar -> /api/register-webinar.php -> direct webhook).
 * 6. UTM parameter preservation and funnel tracking.
 * 7. FAQ accordion collapse/expand.
 * 8. Mobile sticky reservation bar.
 */
import { trackEvent, getUtmParameters, appendUtmToUrl } from './analytics.js';

const PRIMARY_GOOGLE_SHEET_URL =
  'https://script.google.com/macros/s/AKfycbwzYJqmOXl3Ub8fbQo3ywmKF5w2tzz01CsWSUTxs4GUafwVXIK5rAmHcDpPtoknWl-3/exec';
const BACKEND_API_URL = '/api/register-webinar';
const BACKEND_PHP_URL = '/api/register-webinar.php';

const EVENT_CONFIG = {
  eventId: 'ev-hooponopono-01',
  eventSlug: 'hooponopono-eft-healing',
  eventTitle: "Heal Your Life with Ho'oponopono & EFT",
  eventTitleMalayalam: "ഹോ'ഓപോനോപോനോ & EFT എനർജി ഹീലിംഗ് ലൈവ് വെബിനാർ",
  eventDate: 'Wednesday, 18 November 2026',
  eventDateMalayalam: '2026 നവംബർ 18, ബുധനാഴ്ച',
  eventTime: '8:00 PM–9:30 PM IST',
  language: 'Malayalam',
  targetSheet: 'Hooponopono Leads',
  thankYouUrl: '/events/hooponopono-eft-healing/thank-you',
};

/**
 * Initialize Landing Page View Event & UTM Preservation
 */
export function initLandingViewTracking() {
  const utms = getUtmParameters();
  trackEvent(
    'landing_view',
    {
      event_slug: EVENT_CONFIG.eventSlug,
      event_title: EVENT_CONFIG.eventTitle,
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
    trackEvent('cta_click', {
      event_slug: EVENT_CONFIG.eventSlug,
      event_title: EVENT_CONFIG.eventTitle,
      cta_location: locationTag || 'page_cta',
      cta_text: ctaText || 'Reserve Spot',
      ...getUtmParameters(),
    });

    // Check if modal mode is requested
    const modal = document.getElementById('hooponopono-modal');
    if (modal && locationTag.includes('modal')) {
      openModal();
      return;
    }

    const registerElement = document.getElementById('register');
    if (!registerElement) {
      if (modal) openModal();
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const header = document.querySelector('header');
    const headerHeight = header ? header.getBoundingClientRect().height : 70;
    const offset = headerHeight + 16;
    const targetY = registerElement.getBoundingClientRect().top + window.pageYOffset - offset;

    window.scrollTo({
      top: Math.max(0, targetY),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });

    setTimeout(() => {
      const input = document.getElementById('fullName');
      if (input) {
        input.focus({ preventScroll: true });
      }
    }, prefersReducedMotion ? 50 : 380);
  }

  document.addEventListener('click', (e) => {
    const cta = e.target.closest('[data-scroll-to="register"]');
    if (!cta) return;

    e.preventDefault();
    if (isScrolling) return;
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
 * Modal Reservation Dialog Management
 */
export function initModalManager() {
  const modal = document.getElementById('hooponopono-modal');
  if (!modal) return;

  const closeBtns = modal.querySelectorAll('[data-close-modal]');
  const openBtns = document.querySelectorAll('[data-open-modal]');

  function openModal() {
    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    const firstInput = modal.querySelector('input');
    if (firstInput) setTimeout(() => firstInput.focus(), 100);
  }

  function closeModal() {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }

  openBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      openModal();
    });
  });

  closeBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      closeModal();
    });
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.classList.contains('modal-backdrop')) {
      closeModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      closeModal();
    }
  });

  window.openHooponoponoModal = openModal;
  window.closeHooponoponoModal = closeModal;
}

/**
 * Unified Registration Form Handler
 * Works on any form matching the selector (e.g. #hooponopono-form or #hooponopono-modal-form)
 */
export function initRegistrationForm(formSelector = '#hooponopono-form') {
  const form = document.querySelector(formSelector);
  if (!form) return;

  const fullNameInput = form.querySelector('[name="fullName"]') || form.querySelector('#fullName');
  const emailInput = form.querySelector('[name="email"]') || form.querySelector('#email');
  const countryCodeSelect = form.querySelector('[name="countryCode"]') || form.querySelector('#countryCode');
  const whatsappInput = form.querySelector('[name="whatsapp"]') || form.querySelector('#whatsapp');
  const cityInput = form.querySelector('[name="city"]') || form.querySelector('#city');
  const consentCheckbox = form.querySelector('[name="whatsappConsent"]') || form.querySelector('#whatsappConsent');
  const submitBtn = form.querySelector('button[type="submit"]');
  const generalAlert = form.querySelector('[data-general-alert]') || form.querySelector('#generalAlert');

  if (!fullNameInput || !emailInput || !whatsappInput || !submitBtn) return;

  let isSubmitting = false;

  function clearErrors() {
    form.querySelectorAll('.input-error-msg, .field-error-msg').forEach((el) => {
      el.textContent = '';
      el.classList.add('hidden');
    });
    form.querySelectorAll('.input-field-error').forEach((el) => {
      el.classList.remove('border-rose-500', 'bg-rose-50/50', 'text-rose-900', 'input-field-error');
    });
    const alerts = [generalAlert, form.querySelector('#form-general-alert')].filter(Boolean);
    alerts.forEach((alert) => {
      alert.classList.add('hidden');
      alert.innerHTML = '';
    });
  }

  function setError(fieldName, message) {
    const fieldInput = form.querySelector(`[name="${fieldName}"]`) || form.querySelector(`#${fieldName}`);
    const errorEl = form.querySelector(`#${fieldName}-error`) || form.querySelector(`[data-error-for="${fieldName}"]`);

    if (fieldInput) {
      fieldInput.classList.add('border-rose-500', 'bg-rose-50/50', 'text-rose-900', 'input-field-error');
      fieldInput.setAttribute('aria-invalid', 'true');
    }
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.remove('hidden');
    }
  }

  function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function validatePhone(phone) {
    const digits = phone.replace(/\D/g, '');
    return digits.length >= 6 && digits.length <= 15;
  }

  function validateAll() {
    clearErrors();
    let hasError = false;

    if (!fullNameInput.value.trim() || fullNameInput.value.trim().length < 2) {
      setError('fullName', 'ദയവായി താങ്കളുടെ പേര് നൽകുക (കുറഞ്ഞത് 2 അക്ഷരം).');
      hasError = true;
    }

    if (!emailInput.value.trim() || !validateEmail(emailInput.value.trim())) {
      setError('email', 'ശരിയായ ഇമെയിൽ വിലാസം നൽകുക.');
      hasError = true;
    }

    if (!whatsappInput.value.trim() || !validatePhone(whatsappInput.value.trim())) {
      setError('whatsapp', 'ശരിയായ വാട്സാപ്പ് നമ്പർ നൽകുക (കുറഞ്ഞത് 6 അക്കങ്ങൾ).');
      hasError = true;
    }

    if (cityInput && (!cityInput.value.trim() || cityInput.value.trim().length < 2)) {
      setError('city', 'താങ്കളുടെ സ്ഥലം / ജില്ല നൽകുക.');
      hasError = true;
    }

    return !hasError;
  }

  // Real-time blur feedback
  [fullNameInput, emailInput, whatsappInput, cityInput].filter(Boolean).forEach((inp) => {
    inp.addEventListener('input', () => {
      inp.classList.remove('border-rose-500', 'bg-rose-50/50', 'text-rose-900', 'input-field-error');
      const errEl = form.querySelector(`#${inp.name || inp.id}-error`);
      if (errEl) errEl.classList.add('hidden');
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!validateAll()) {
      const alertEl = generalAlert || form.querySelector('#form-general-alert');
      if (alertEl) {
        alertEl.innerHTML = `
          <svg class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          <span class="font-medium">ചുവപ്പ് അടയാളപ്പെടുത്തിയ ഫീൽഡുകൾ തിരുത്തുക.</span>
        `;
        alertEl.className = 'mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5';
        alertEl.classList.remove('hidden');
      }

      trackEvent('registration_error', {
        event_slug: EVENT_CONFIG.eventSlug,
        error_type: 'client_validation',
        error_message: 'Required form fields missing or invalid',
      });
      return;
    }

    isSubmitting = true;
    const originalBtnHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.setAttribute('aria-disabled', 'true');
    submitBtn.innerHTML = `
      <svg class="w-4 h-4 animate-spin text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg>
      <span>രജിസ്ട്രേഷൻ ഉറപ്പാക്കുന്നു...</span>
    `;

    const utms = getUtmParameters();
    trackEvent('form_submit', {
      event_slug: EVENT_CONFIG.eventSlug,
      event_title: EVENT_CONFIG.eventTitle,
      cta_location: form.getAttribute('data-location-tag') || 'hooponopono_form',
      ...utms,
    });

    const payload = {
      fullName: fullNameInput.value.trim(),
      email: emailInput.value.trim().toLowerCase(),
      countryCode: countryCodeSelect ? countryCodeSelect.value : '+91',
      whatsapp: whatsappInput.value.trim(),
      city: cityInput ? cityInput.value.trim() : 'Kerala',
      website_url_check: form.querySelector('[name="website_url_check"]')?.value || '',
      eventId: EVENT_CONFIG.eventId,
      eventSlug: EVENT_CONFIG.eventSlug,
      eventTitle: EVENT_CONFIG.eventTitle,
      eventDate: EVENT_CONFIG.eventDate,
      eventTime: EVENT_CONFIG.eventTime,
      language: EVENT_CONFIG.language,
      targetSheet: EVENT_CONFIG.targetSheet,
      sheetName: EVENT_CONFIG.targetSheet,
      whatsappConsent: Boolean(consentCheckbox?.checked),
      ...utms,
    };

    let data = null;
    let isConfirmed = false;

    // Attempt 1: Node.js API (/api/register-webinar)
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

      if (res.status === 422 && data && data.fields) {
        Object.entries(data.fields).forEach(([fKey, fVal]) => setError(fKey, fVal));
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-disabled');
        submitBtn.innerHTML = originalBtnHtml;
        isSubmitting = false;
        return;
      }

      if ((res.ok || res.status === 201) && data && data.success && data.registrationId) {
        isConfirmed = true;
      }
    } catch (err) {
      console.warn('[Hooponopono] Node backend unreachable, testing PHP fallback:', err.message);
    }

    // Attempt 2: PHP API (/api/register-webinar.php)
    if (!isConfirmed) {
      try {
        const phpRes = await fetch(BACKEND_PHP_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const phpData = await phpRes.json().catch(() => null);
        if ((phpRes.ok || phpRes.status === 201) && phpData && phpData.success && phpData.registrationId) {
          data = phpData;
          isConfirmed = true;
        }
      } catch (err) {
        console.warn('[Hooponopono] PHP fallback unreachable, using direct webhook fallback:', err.message);
      }
    }

    // Attempt 3: Direct Google Script Webhook fallback (cPanel / static environments)
    if (!isConfirmed) {
      const fallbackRegId = `REG-HOOPONOPONO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
      const cleanPhone = `${payload.countryCode}${payload.whatsapp.replace(/\D/g, '')}`;
      const cleanCountry = (payload.countryCode || '+91').replace(/\D/g, '') || '91';

      const directPayload = {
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
        sourcePage: "Ho'oponopono & EFT (Landing Page)",
        webinarTitle: payload.eventTitle,
        webinarDate: payload.eventDate,
        webinarTime: payload.eventTime,
        language: payload.language,
        targetSheet: EVENT_CONFIG.targetSheet,
        sheetName: EVENT_CONFIG.targetSheet,
        registeredAt: new Date().toISOString(),
        ...utms,
      };

      try {
        await fetch(PRIMARY_GOOGLE_SHEET_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(directPayload),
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

    if (isConfirmed && data && data.registrationId) {
      trackEvent(
        'registration_success',
        {
          registration_id: data.registrationId,
          event_slug: EVENT_CONFIG.eventSlug,
          event_title: EVENT_CONFIG.eventTitle,
          event_date: EVENT_CONFIG.eventDate,
          event_time: EVENT_CONFIG.eventTime,
          language: EVENT_CONFIG.language,
          ...utms,
        },
        { once: true, dedupeKey: data.registrationId }
      );

      const regPayloadToStore = {
        registrationId: data.registrationId,
        fullName: payload.fullName,
        email: payload.email,
        whatsapp: payload.whatsapp,
        eventTitle: data.eventTitle || EVENT_CONFIG.eventTitle,
        eventDate: data.eventDate || EVENT_CONFIG.eventDate,
        eventTime: EVENT_CONFIG.eventTime,
        language: EVENT_CONFIG.language,
      };

      try {
        sessionStorage.setItem('hooponopono_reg', JSON.stringify(regPayloadToStore));
        sessionStorage.setItem('lastRegistration', JSON.stringify(regPayloadToStore));
      } catch {}

      if (generalAlert) {
        generalAlert.innerHTML = `
          <svg class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>
          <div class="space-y-1 text-left">
            <p class="font-bold text-emerald-900">രജിസ്ട്രേഷൻ വിജയകരമായി പൂർത്തിയായി!</p>
            <p class="text-xs text-emerald-800">താങ്കളുടെ കൺഫർമേഷൻ പേജിലേക്ക് റീഡയറക്റ്റ് ചെയ്യുന്നു...</p>
          </div>
        `;
        generalAlert.className = 'mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs sm:text-sm flex items-start gap-2.5';
        generalAlert.classList.remove('hidden');
      }

      setTimeout(() => {
        window.location.href = appendUtmToUrl(EVENT_CONFIG.thankYouUrl, {
          regId: data.registrationId,
        });
      }, 900);
    } else {
      submitBtn.disabled = false;
      submitBtn.removeAttribute('aria-disabled');
      submitBtn.innerHTML = originalBtnHtml;
      isSubmitting = false;

      if (generalAlert) {
        generalAlert.innerHTML = `
          <svg class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
          <span class="font-medium">ക്ഷമിക്കണം, ഒരു താൽക്കാലിക തടസ്സം നേരിട്ടു. വീണ്ടും ശ്രമിക്കുക.</span>
        `;
        generalAlert.className = 'mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5';
        generalAlert.classList.remove('hidden');
      }
    }
  });
}

/**
 * FAQ Accordion controller with aria-expanded toggles & smooth transition
 */
export function initFAQAccordion() {
  const faqItems = document.querySelectorAll('[data-faq-item]');
  if (!faqItems.length) return;

  faqItems.forEach((item) => {
    const trigger = item.querySelector('[data-faq-trigger]');
    const content = item.querySelector('[data-faq-content]');
    const icon = item.querySelector('[data-faq-icon]');

    if (!trigger || !content) return;

    trigger.addEventListener('click', () => {
      const isExpanded = trigger.getAttribute('aria-expanded') === 'true';

      // Close other opened FAQs
      faqItems.forEach((other) => {
        if (other !== item) {
          const oTrig = other.querySelector('[data-faq-trigger]');
          const oCont = other.querySelector('[data-faq-content]');
          const oIcon = other.querySelector('[data-faq-icon]');
          if (oTrig && oCont) {
            oTrig.setAttribute('aria-expanded', 'false');
            oCont.classList.add('hidden');
            if (oIcon) oIcon.classList.remove('rotate-180');
          }
        }
      });

      // Toggle current
      if (isExpanded) {
        trigger.setAttribute('aria-expanded', 'false');
        content.classList.add('hidden');
        if (icon) icon.classList.remove('rotate-180');
      } else {
        trigger.setAttribute('aria-expanded', 'true');
        content.classList.remove('hidden');
        if (icon) icon.classList.add('rotate-180');
      }
    });
  });
}

/**
 * Mobile Sticky Reservation Bar
 */
export function initMobileStickyBar() {
  const bar = document.getElementById('mobile-sticky-bar') || document.getElementById('mobile-sticky-cta');
  const heroSection = document.getElementById('hero');
  const registerCard = document.getElementById('register');
  if (!bar) return;

  function updateVisibility() {
    if (window.innerWidth >= 1024) {
      bar.classList.add('hidden', 'translate-y-full');
      bar.classList.remove('translate-y-0');
      return;
    }

    const scrollY = window.pageYOffset || document.documentElement.scrollTop;
    const heroHeight = heroSection ? heroSection.offsetHeight : 400;

    let isRegisterInView = false;
    if (registerCard) {
      const rect = registerCard.getBoundingClientRect();
      isRegisterInView = rect.top < window.innerHeight && rect.bottom > 80;
    }

    if (scrollY > heroHeight && !isRegisterInView) {
      bar.classList.remove('hidden', 'translate-y-full');
      bar.classList.add('translate-y-0');
    } else {
      bar.classList.add('translate-y-full');
      bar.classList.remove('translate-y-0');
    }
  }

  window.addEventListener('scroll', updateVisibility, { passive: true });
  window.addEventListener('resize', updateVisibility, { passive: true });
  updateVisibility();
}

// Auto-boot if running in browser
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initLandingViewTracking();
      initWebinarCTAs();
      initModalManager();
      initRegistrationForm('#hooponopono-form');
      initRegistrationForm('#hooponopono-modal-form');
      initFAQAccordion();
      initMobileStickyBar();
    });
  } else {
    initLandingViewTracking();
    initWebinarCTAs();
    initModalManager();
    initRegistrationForm('#hooponopono-form');
    initRegistrationForm('#hooponopono-modal-form');
    initFAQAccordion();
    initMobileStickyBar();
  }
}
