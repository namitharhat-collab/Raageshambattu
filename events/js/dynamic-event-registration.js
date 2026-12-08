/**
 * Isolated Dynamic Event Registration Controller (Vanilla JS)
 * Reads window.__EVENT_CONFIG__ injected into generated /events/<slug>/index.html pages.
 */
import { trackEvent, getUtmParameters, appendUtmToUrl } from '../../js/analytics.js';

const BACKEND_API_URL = '/api/register-webinar';
const BACKEND_PHP_URL = '/api/register-webinar.php';

function getConfig() {
  if (typeof window !== 'undefined' && window.__EVENT_CONFIG__) {
    return window.__EVENT_CONFIG__;
  }
  return {
    eventId: 'ev-dynamic',
    eventSlug: 'event',
    eventTitle: 'Live Event',
    eventDate: '',
    eventTime: '',
    language: 'Malayalam',
    targetSheet: '',
    webhookUrl: '',
    thankYouUrl: window.location.pathname.replace(/\/+$/, '') + '/thank-you',
  };
}

export function initDynamicEventLanding() {
  const cfg = getConfig();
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

  // Smooth scroll CTAs
  let isScrolling = false;
  document.addEventListener('click', (e) => {
    const cta = e.target.closest('[data-scroll-to="register"]');
    if (!cta) return;
    e.preventDefault();
    if (isScrolling) return;
    isScrolling = true;
    setTimeout(() => { isScrolling = false; }, 450);

    const locationTag = cta.getAttribute('data-location-tag') || 'page_cta';
    const ctaText = cta.textContent ? cta.textContent.trim().replace(/\s+/g, ' ') : 'Reserve Spot';
    trackEvent('cta_click', {
      event_slug: cfg.eventSlug,
      event_title: cfg.eventTitle,
      cta_location: locationTag,
      cta_text: ctaText,
      ...getUtmParameters(),
    });

    const registerEl = document.getElementById('register');
    if (!registerEl) return;
    const header = document.querySelector('header');
    const offset = (header ? header.getBoundingClientRect().height : 70) + 16;
    const targetY = registerEl.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
    setTimeout(() => {
      const inp = document.getElementById('fullName');
      if (inp) inp.focus({ preventScroll: true });
    }, 350);
  });

  // FAQ Accordion
  const faqItems = document.querySelectorAll('[data-faq-item]');
  faqItems.forEach((item) => {
    const trigger = item.querySelector('[data-faq-trigger]');
    const content = item.querySelector('[data-faq-content]');
    const icon = item.querySelector('[data-faq-icon]');
    if (!trigger || !content) return;

    trigger.addEventListener('click', () => {
      const isExpanded = trigger.getAttribute('aria-expanded') === 'true';
      faqItems.forEach((other) => {
        if (other !== item) {
          const ot = other.querySelector('[data-faq-trigger]');
          const oc = other.querySelector('[data-faq-content]');
          const oi = other.querySelector('[data-faq-icon]');
          if (ot && oc) {
            ot.setAttribute('aria-expanded', 'false');
            oc.classList.add('hidden');
            if (oi) oi.classList.remove('rotate-180');
          }
        }
      });
      trigger.setAttribute('aria-expanded', isExpanded ? 'false' : 'true');
      content.classList.toggle('hidden', isExpanded);
      if (icon) icon.classList.toggle('rotate-180', !isExpanded);
    });
  });

  // Mobile sticky bar
  const bar = document.getElementById('mobile-sticky-bar');
  const hero = document.getElementById('hero');
  const regCard = document.getElementById('register');
  if (bar) {
    const updateBar = () => {
      if (window.innerWidth >= 1024) {
        bar.classList.add('hidden', 'translate-y-full');
        bar.classList.remove('translate-y-0');
        return;
      }
      const scrollY = window.pageYOffset || document.documentElement.scrollTop;
      const heroH = hero ? hero.offsetHeight : 400;
      let regVisible = false;
      if (regCard) {
        const r = regCard.getBoundingClientRect();
        regVisible = r.top < window.innerHeight && r.bottom > 80;
      }
      if (scrollY > heroH && !regVisible) {
        bar.classList.remove('hidden', 'translate-y-full');
        bar.classList.add('translate-y-0');
      } else {
        bar.classList.add('translate-y-full');
        bar.classList.remove('translate-y-0');
      }
    };
    window.addEventListener('scroll', updateBar, { passive: true });
    window.addEventListener('resize', updateBar, { passive: true });
    updateBar();
  }

  // Registration Form (support canonical and legacy PHP form IDs)
  const form =
    document.getElementById('dynamic-event-form') ||
    document.getElementById('dynamic-event-registration-form');
  if (!form) return;

  // Verify live registration availability only when capacity/deadline can change between static rebuilds,
  // and schedule off the critical initial paint path.
  if (cfg.eventSlug && cfg.registrationOpen !== false && (cfg.hasCapacityLimit || cfg.hasDeadline || cfg.maxParticipants || cfg.registrationDeadline)) {
    const checkLiveAvailability = () => {
      fetch(`/api/events?slug=${encodeURIComponent(cfg.eventSlug)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((resData) => {
          const liveEv = resData?.event;
          if (liveEv && liveEv.registrationOpen === false) {
            const registerBox = document.getElementById('register');
            if (registerBox) {
              const notice = document.createElement('div');
              notice.className = 'mb-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm space-y-2';
              const heading = document.createElement('strong');
              heading.className = 'block font-anek uppercase tracking-wider';
              heading.textContent = 'Registration Closed';
              const msgP = document.createElement('p');
              msgP.textContent = liveEv.registrationClosedReason || 'Registration is closed for this event.';
              notice.appendChild(heading);
              notice.appendChild(msgP);
              form.replaceWith(notice);
            }
          }
        })
        .catch(() => {});
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(checkLiveAvailability, { timeout: 1500 });
    } else {
      setTimeout(checkLiveAvailability, 150);
    }
  }

  const fullNameInput = form.querySelector('[name="fullName"]');
  const emailInput = form.querySelector('[name="email"]');
  const countryCodeSelect = form.querySelector('[name="countryCode"]');
  const whatsappInput = form.querySelector('[name="whatsapp"]') || form.querySelector('[name="phone"]');
  const cityInput = form.querySelector('[name="city"]');
  const consentCheckbox = form.querySelector('[name="whatsappConsent"]');
  const honeypotInput = form.querySelector('[name="website_url_check"]') || form.querySelector('[name="website"]');
  const submitBtn = form.querySelector('button[type="submit"]');
  const generalAlert =
    document.getElementById('form-general-alert') ||
    document.getElementById('form-error-banner') ||
    document.getElementById('generalAlert');
  let isSubmitting = false;

  const showGeneralError = (message) => {
    if (!generalAlert) return;
    generalAlert.textContent = message;
    generalAlert.className = 'mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium';
    generalAlert.classList.remove('hidden');
  };

  const clearErrors = () => {
    form.querySelectorAll('.field-error-msg').forEach((el) => {
      el.textContent = '';
      el.classList.add('hidden');
    });
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
      el.removeAttribute('aria-invalid');
    });
    if (generalAlert) {
      generalAlert.classList.add('hidden');
      generalAlert.textContent = '';
    }
  };

  const setError = (fieldName, msg) => {
    const altField = fieldName === 'whatsapp' ? 'phone' : fieldName;
    const errEl =
      form.querySelector(`#${fieldName}-error`) ||
      form.querySelector(`#${altField}-error`);
    const inp =
      form.querySelector(`[name="${fieldName}"]`) ||
      form.querySelector(`[name="${altField}"]`);
    if (inp) inp.setAttribute('aria-invalid', 'true');
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
  };

  form.querySelectorAll('input, select, textarea').forEach((el) => {
    el.addEventListener('input', () => {
      el.removeAttribute('aria-invalid');
      const name = el.getAttribute('name') || '';
      const errEl = name ? form.querySelector(`#${name}-error`) : null;
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.add('hidden');
      }
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearErrors();

    let hasErr = false;
    const fullName = fullNameInput?.value.trim() || '';
    const email = emailInput?.value.trim().toLowerCase() || '';
    const whatsapp = whatsappInput?.value.trim() || '';
    const city = cityInput ? cityInput.value.trim() : 'Online';

    if (fullName.length < 2) {
      setError('fullName', 'Please enter your full name (minimum 2 characters).');
      hasErr = true;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('email', 'Please enter a valid email address.');
      hasErr = true;
    }
    const digits = whatsapp.replace(/\D/g, '');
    if (digits.length < 6 || digits.length > 15) {
      setError('whatsapp', 'Please enter a valid WhatsApp number (6–15 digits).');
      hasErr = true;
    }
    if (cityInput && city.length < 2) {
      setError('city', 'Please enter your city or place.');
      hasErr = true;
    }

    const customFields = {};
    form.querySelectorAll('[data-custom-field]').forEach((el) => {
      const key = el.getAttribute('data-custom-field');
      const val = String(el.value || '').trim();
      if (el.getAttribute('aria-required') === 'true' && !val) {
        setError(`cf_${key}`, 'This field is required.');
        hasErr = true;
      }
      if (key && val) customFields[key] = val;
    });

    if (hasErr) {
      showGeneralError('Please correct the highlighted fields below and try again.');
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      if (firstInvalid && typeof firstInvalid.focus === 'function') {
        firstInvalid.focus();
      }
      return;
    }

    isSubmitting = true;
    const origHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      submitBtn.innerHTML =
        '<svg class="animate-spin -ml-1 mr-2 h-4 w-4 inline-block" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg><span>Confirming registration...</span>';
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
      countryCode: countryCodeSelect ? countryCodeSelect.value : '+91',
      whatsapp,
      city,
      website_url_check: honeypotInput ? honeypotInput.value : '',
      eventId: cfg.eventId,
      eventSlug: cfg.eventSlug,
      eventTitle: cfg.eventTitle,
      eventDate: cfg.eventDate,
      eventTime: cfg.eventTime,
      language: cfg.language,
      targetSheet: cfg.targetSheet || '',
      sheetName: cfg.targetSheet || '',
      whatsappConsent: consentCheckbox ? Boolean(consentCheckbox.checked) : true,
      customFields,
      ...curUtms,
    };

    const submitToEndpoint = async (url) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const isJson = res.headers.get('content-type')?.includes('application/json');
      const json = isJson ? await res.json().catch(() => null) : null;
      return { res, isJson, json };
    };

    let data = null;
    let confirmed = false;
    let shouldTryPhpFallback = false;

    const resetSubmitState = () => {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
        submitBtn.innerHTML = origHtml;
      }
      isSubmitting = false;
    };

    try {
      const primary = await submitToEndpoint(BACKEND_API_URL);
      data = primary.json;
      if (primary.res.status === 422 && data?.fields) {
        Object.entries(data.fields).forEach(([k, v]) => setError(k, v));
        showGeneralError(data.error || 'Please correct the highlighted errors.');
        resetSubmitState();
        return;
      }
      if ((primary.res.ok || primary.res.status === 201) && data?.success && data?.registrationId) {
        confirmed = true;
      } else if (primary.res.status === 404 || primary.res.status === 405 || !primary.isJson) {
        shouldTryPhpFallback = true;
      }
    } catch {
      shouldTryPhpFallback = true;
    }

    if (!confirmed && shouldTryPhpFallback) {
      try {
        const secondary = await submitToEndpoint(BACKEND_PHP_URL);
        if (secondary.isJson && secondary.json) {
          data = secondary.json;
        }
        if (secondary.res.status === 422 && data?.fields) {
          Object.entries(data.fields).forEach(([k, v]) => setError(k, v));
          showGeneralError(data.error || 'Please correct the highlighted errors.');
          resetSubmitState();
          return;
        }
        if ((secondary.res.ok || secondary.res.status === 201) && data?.success && data?.registrationId) {
          confirmed = true;
        }
      } catch {}
    }

    if (confirmed && data?.registrationId) {
      if (cfg.webhookUrl) {
        fetch(cfg.webhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, registrationId: data.registrationId }),
        }).catch(() => {});
      }

      const isPaidEvent = Boolean(data.isPaidEvent ?? cfg.isPaidEvent);
      const paymentStatus = data.paymentStatus || (isPaidEvent ? 'pending' : 'free');
      const paymentUrl =
        (data.paymentPageUrl && /^https?:\/\//i.test(data.paymentPageUrl) ? data.paymentPageUrl : '') ||
        (cfg.paymentPageUrl && /^https?:\/\//i.test(cfg.paymentPageUrl) ? cfg.paymentPageUrl : '');
      const paymentRedirectEnabled =
        data.paymentRedirectEnabled !== undefined ? Boolean(data.paymentRedirectEnabled) : cfg.paymentRedirectEnabled !== false;

      const regRecord = {
        registrationId: data.registrationId,
        fullName: payload.fullName,
        email: payload.email,
        whatsapp: payload.whatsapp,
        eventTitle: data.eventTitle || cfg.eventTitle,
        eventDate: data.eventDate || cfg.eventDate,
        eventTime: data.eventTime || cfg.eventTime,
        language: cfg.language,
        isPaidEvent,
        paymentStatus,
        paymentGateway: data.paymentGateway || cfg.paymentGateway || (isPaidEvent ? 'razorpay' : 'none'),
      };
      try {
        sessionStorage.setItem('lastRegistration', JSON.stringify(regRecord));
        sessionStorage.setItem(`event_reg_${cfg.eventSlug}`, JSON.stringify(regRecord));
      } catch {}

      trackEvent('registration_success', {
        registration_id: data.registrationId,
        event_slug: cfg.eventSlug,
        event_title: cfg.eventTitle,
        payment_status: paymentStatus,
        ...curUtms,
      }, { once: true, dedupeKey: data.registrationId });

      const redirectToPayment =
        (data.redirectTarget === 'payment' || (isPaidEvent && paymentRedirectEnabled)) &&
        Boolean(paymentUrl);
      const fallbackThankYou = data.thankYouUrl || cfg.thankYouUrl || (cfg.eventSlug ? `/events/${cfg.eventSlug}/thank-you` : '/events');
      const targetThankYouUrl = appendUtmToUrl(fallbackThankYou, { regId: data.registrationId });
      const finalRedirectUrl = redirectToPayment ? paymentUrl : targetThankYouUrl;
      const shouldRedirect = redirectToPayment || (data.redirectAfterRegistration !== false && cfg.redirectAfterRegistration !== false);

      if (shouldRedirect && finalRedirectUrl) {
        if (submitBtn) {
          submitBtn.innerHTML = redirectToPayment
            ? '<span>Redirecting to payment...</span>'
            : '<span>Confirmed! Redirecting...</span>';
        }
        setTimeout(() => {
          window.location.href = finalRedirectUrl;
        }, 450);
      } else {
        isSubmitting = false;
        const okBox = document.createElement('div');
        okBox.className = 'p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-3 text-left';
        const titleEl = document.createElement('h3');
        titleEl.className = 'font-editorial-heading text-xl font-bold text-[#102A56]';
        titleEl.textContent = isPaidEvent ? 'Registration Saved — Payment Pending' : 'Registration Confirmed!';
        const descEl = document.createElement('p');
        descEl.className = 'font-body-editorial text-xs sm:text-sm text-[#475569]';
        descEl.textContent = isPaidEvent
          ? `Your details are saved (Ref: ${data.registrationId}). Complete payment to finish confirmation (status stays pending until verified).`
          : `Your spot is reserved (Ref: ${data.registrationId}). Joining details have been saved for ${payload.email}.`;
        const actionLink = document.createElement('a');
        actionLink.href = paymentUrl || targetThankYouUrl;
        actionLink.className = 'font-anek inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white text-xs font-bold uppercase tracking-wider';
        actionLink.textContent = paymentUrl ? 'Proceed to Payment' : 'View Access Details & Calendar';
        okBox.appendChild(titleEl);
        okBox.appendChild(descEl);
        okBox.appendChild(actionLink);
        form.replaceWith(okBox);
      }
    } else {
      resetSubmitState();
      showGeneralError((data && data.error) ? data.error : 'Unable to complete registration right now. Please try again.');
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDynamicEventLanding);
  } else {
    initDynamicEventLanding();
  }
}
