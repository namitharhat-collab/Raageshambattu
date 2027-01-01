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
    eventDate: 'Wednesday, January 6, 2027',
    eventTime: '8:00 PM–9:30 PM IST',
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

  // 4. Testimonials 5-Card Horizontal Carousel (Desktop arrows + Mobile swipe + Dots)
  const carouselTrack = document.getElementById('mbb-testimonials-track');
  const prevBtn = document.getElementById('mbb-carousel-prev');
  const nextBtn = document.getElementById('mbb-carousel-next');
  const dots = Array.from(document.querySelectorAll('[data-mbb-carousel-dot]'));
  const slides = carouselTrack ? Array.from(carouselTrack.querySelectorAll('.mbb-carousel-slide')) : [];

  if (carouselTrack && slides.length > 0) {
    let activeIndex = 0;
    let rafId = 0;
    let lockUntil = 0;

    const getMaxScroll = () => Math.max(0, carouselTrack.scrollWidth - carouselTrack.clientWidth);

    const getSlideLeft = (index) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, index));
      const rawLeft = slides[clamped].offsetLeft;
      return Math.min(getMaxScroll(), Math.max(0, rawLeft));
    };

    const getReachablePositions = () => {
      const maxScroll = getMaxScroll();
      const positions = [];
      slides.forEach((slide, i) => {
        const left = Math.min(maxScroll, Math.max(0, slide.offsetLeft));
        if (positions.length === 0 || left - positions[positions.length - 1].left > 8) {
          positions.push({ index: i, left });
        }
      });
      return positions;
    };

    const getCurrentPositionIdx = () => {
      const positions = getReachablePositions();
      const currentLeft = carouselTrack.scrollLeft;
      let best = 0;
      let bestDist = Infinity;
      positions.forEach((p, i) => {
        const dist = Math.abs(p.left - currentLeft);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      return { best, positions };
    };

    const updateUI = (index) => {
      const positions = getReachablePositions();
      const maxSlideIdx = positions.length ? positions[positions.length - 1].index : slides.length - 1;
      activeIndex = Math.max(0, Math.min(maxSlideIdx, index));
      dots.forEach((dot, i) => {
        const isCurrent = i === activeIndex;
        dot.classList.toggle('is-active', isCurrent);
        dot.setAttribute('aria-current', isCurrent ? 'true' : 'false');
      });
      if (prevBtn) {
        prevBtn.disabled = activeIndex <= 0;
      }
      if (nextBtn) {
        nextBtn.disabled = activeIndex >= maxSlideIdx;
      }
    };

    const scrollToPosition = (posIdx) => {
      const positions = getReachablePositions();
      if (!positions.length) return;
      const clampedPos = Math.max(0, Math.min(positions.length - 1, posIdx));
      const target = positions[clampedPos];
      lockUntil = Date.now() + 500;
      activeIndex = target.index;
      updateUI(activeIndex);
      carouselTrack.scrollTo({ left: target.left, behavior: 'smooth' });
    };

    const scrollToSlide = (index) => {
      const targetLeft = getSlideLeft(index);
      const positions = getReachablePositions();
      let bestPos = 0;
      let bestDist = Infinity;
      positions.forEach((p, i) => {
        const dist = Math.abs(p.left - targetLeft);
        if (dist < bestDist) {
          bestDist = dist;
          bestPos = i;
        }
      });
      scrollToPosition(bestPos);
    };

    const syncFromScroll = () => {
      if (Date.now() < lockUntil) return;
      const { best, positions } = getCurrentPositionIdx();
      if (positions[best]) {
        updateUI(positions[best].index);
      }
    };

    carouselTrack.addEventListener(
      'scroll',
      () => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(syncFromScroll);
      },
      { passive: true }
    );

    if (prevBtn) {
      prevBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const { best } = getCurrentPositionIdx();
        scrollToPosition(best - 1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const { best } = getCurrentPositionIdx();
        scrollToPosition(best + 1);
      });
    }

    dots.forEach((dot) => {
      dot.addEventListener('click', () => {
        const idx = Number(dot.getAttribute('data-mbb-carousel-dot') || 0);
        scrollToSlide(idx);
      });
    });

    carouselTrack.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const { best } = getCurrentPositionIdx();
        scrollToPosition(best - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const { best } = getCurrentPositionIdx();
        scrollToPosition(best + 1);
      }
    });

    window.addEventListener('resize', () => {
      const { best, positions } = getCurrentPositionIdx();
      updateUI(positions[best] ? positions[best].index : 0);
    }, { passive: true });
    updateUI(0);
  }

  // 4b. WhatsApp Client Testimonials Mobile Slider Controls + Lightbox Viewer
  const waTrack = document.getElementById('mbb-wa-track');
  const waDots = Array.from(document.querySelectorAll('[data-mbb-wa-dot]'));
  const waCards = waTrack ? Array.from(waTrack.querySelectorAll('.mbb-wa-card')) : [];
  const waPrevBtn = document.getElementById('mbb-wa-prev');
  const waNextBtn = document.getElementById('mbb-wa-next');
  const waCounter = document.getElementById('mbb-wa-counter');

  if (waTrack && waCards.length > 0) {
    let waRafId = 0;
    let waActiveIdx = 0;

    const setWaActiveDot = (idx) => {
      const clamped = Math.max(0, Math.min(waCards.length - 1, idx));
      waActiveIdx = clamped;
      waDots.forEach((dot, i) => {
        const isCurrent = i === clamped;
        dot.classList.toggle('is-active', isCurrent);
        dot.setAttribute('aria-current', isCurrent ? 'true' : 'false');
      });
      if (waCounter) {
        waCounter.textContent = `${clamped + 1} / ${waCards.length}`;
      }
      if (waPrevBtn) waPrevBtn.disabled = clamped <= 0;
      if (waNextBtn) waNextBtn.disabled = clamped >= waCards.length - 1;
    };

    const scrollToWaCard = (idx) => {
      const clamped = Math.max(0, Math.min(waCards.length - 1, idx));
      if (waCards[clamped]) {
        waTrack.scrollTo({ left: waCards[clamped].offsetLeft, behavior: 'smooth' });
        setWaActiveDot(clamped);
      }
    };

    const syncWaDots = () => {
      if (window.innerWidth >= 768) return;
      const currentLeft = waTrack.scrollLeft;
      let best = 0;
      let bestDist = Infinity;
      waCards.forEach((card, i) => {
        const dist = Math.abs(card.offsetLeft - currentLeft);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      setWaActiveDot(best);
    };

    waTrack.addEventListener(
      'scroll',
      () => {
        if (waRafId) cancelAnimationFrame(waRafId);
        waRafId = requestAnimationFrame(syncWaDots);
      },
      { passive: true }
    );

    if (waPrevBtn) {
      waPrevBtn.addEventListener('click', (e) => {
        e.preventDefault();
        scrollToWaCard(waActiveIdx - 1);
      });
    }

    if (waNextBtn) {
      waNextBtn.addEventListener('click', (e) => {
        e.preventDefault();
        scrollToWaCard(waActiveIdx + 1);
      });
    }

    waDots.forEach((dot) => {
      dot.addEventListener('click', () => {
        const idx = Number(dot.getAttribute('data-mbb-wa-dot') || 0);
        scrollToWaCard(idx);
      });
    });

    setWaActiveDot(0);
  }

  // Lightbox viewer for full-size reading of WhatsApp feedback screenshots
  const waLightbox = document.getElementById('mbb-wa-lightbox');
  const waLightboxImg = document.getElementById('mbb-wa-lightbox-img');
  const waLightboxCaption = document.getElementById('mbb-wa-lightbox-caption');
  const waLightboxClose = document.getElementById('mbb-wa-lightbox-close');
  const waLightboxPrev = document.getElementById('mbb-wa-lightbox-prev');
  const waLightboxNext = document.getElementById('mbb-wa-lightbox-next');
  const waZoomTriggers = Array.from(document.querySelectorAll('[data-wa-zoom-index]'));

  if (waLightbox && waLightboxImg && waZoomTriggers.length > 0) {
    const waItems = waCards
      .map((card, i) => {
        const img = card.querySelector('.mbb-wa-img-frame img');
        return img
          ? {
              src: img.getAttribute('src') || '',
              alt: img.getAttribute('alt') || `Verified client WhatsApp feedback ${i + 1}`,
              label: `Verified Client Feedback · Message ${i + 1} of ${waCards.length}`,
            }
          : null;
      })
      .filter(Boolean);

    let lbIndex = 0;
    let lastTriggerEl = null;

    const renderLightbox = (idx) => {
      if (!waItems.length) return;
      lbIndex = (idx + waItems.length) % waItems.length;
      const item = waItems[lbIndex];
      waLightboxImg.src = item.src;
      waLightboxImg.alt = item.alt;
      if (waLightboxCaption) waLightboxCaption.textContent = item.label;
    };

    const openLightbox = (idx, triggerEl) => {
      lastTriggerEl = triggerEl || null;
      renderLightbox(idx);
      waLightbox.classList.add('is-open');
      waLightbox.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      if (waLightboxClose) waLightboxClose.focus();
    };

    const closeLightbox = () => {
      waLightbox.classList.remove('is-open');
      waLightbox.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
        lastTriggerEl.focus();
      }
    };

    waZoomTriggers.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-wa-zoom-index') || 0);
        openLightbox(idx, btn);
      });
    });

    if (waLightboxClose) waLightboxClose.addEventListener('click', closeLightbox);
    if (waLightboxPrev) waLightboxPrev.addEventListener('click', () => renderLightbox(lbIndex - 1));
    if (waLightboxNext) waLightboxNext.addEventListener('click', () => renderLightbox(lbIndex + 1));

    waLightbox.addEventListener('click', (e) => {
      if (e.target === waLightbox || e.target.hasAttribute('data-wa-lightbox-backdrop')) {
        closeLightbox();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!waLightbox.classList.contains('is-open')) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') renderLightbox(lbIndex - 1);
      else if (e.key === 'ArrowRight') renderLightbox(lbIndex + 1);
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
