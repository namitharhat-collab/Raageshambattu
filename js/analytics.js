/**
 * Minimal DataLayer & Pixel Analytics Tracker
 * Preserves Google Tag Manager & custom dataLayer events without third-party frameworks.
 * Integrates client-side route tracking for Meta Pixel without sending PII.
 * Provides unified conversion & funnel tracking for webinar landing sprint.
 */

let lastTrackedPath = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '';
const trackedOneTimeEvents = new Set();

/**
 * Extract UTM and ad click identifier parameters from the current URL or session storage
 */
export function getUtmParameters() {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'];
  const extracted = {};
  let hasAny = false;

  utmKeys.forEach((key) => {
    const val = params.get(key);
    if (val) {
      extracted[key] = val.trim();
      hasAny = true;
    }
  });

  // If URL has UTMs, save to sessionStorage for this session
  if (hasAny) {
    try {
      sessionStorage.setItem('webinar_utm_params', JSON.stringify(extracted));
    } catch {}
    return extracted;
  }

  // Fallback to previously stored UTM parameters in sessionStorage
  try {
    const stored = sessionStorage.getItem('webinar_utm_params');
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {}

  return {};
}

/**
 * Append preserved UTM parameters and optional extra query parameters to a destination URL
 */
export function appendUtmToUrl(url, extraParams = {}) {
  try {
    const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://raageshambattu.com';
    const isExternal = /^https?:\/\//i.test(String(url || '').trim());
    const parsed = new URL(url, baseOrigin);
    const utms = getUtmParameters();
    const combined = { ...utms, ...extraParams };
    Object.entries(combined).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        parsed.searchParams.set(k, v);
      }
    });
    if (isExternal && parsed.origin !== baseOrigin) {
      return parsed.toString();
    }
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return url;
  }
}

/**
 * Central event tracking function
 * Dispatches to dataLayer (GA4/GTM) and Meta Pixel (fbq) with deduplication safeguards
 */
export function trackEvent(eventName, payload = {}, options = {}) {
  try {
    // 1. One-time event deduplication check
    if (options.once) {
      const dedupeKey = options.dedupeKey || eventName;
      if (trackedOneTimeEvents.has(dedupeKey)) {
        return;
      }
      trackedOneTimeEvents.add(dedupeKey);
    }

    const eventPayload = {
      event: eventName,
      ...payload,
      timestamp: new Date().toISOString(),
    };

    // 2. DataLayer push
    if (typeof window !== 'undefined') {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(eventPayload);
    }

    // 3. Meta Pixel tracking dispatch
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      try {
        if (eventName === 'registration_success') {
          // Standard Meta CompleteRegistration conversion event
          window.fbq('track', 'CompleteRegistration', {
            content_name: payload.event_title || 'Awaken Your 7 Chakras to Manifest Your Best Life',
            status: 'confirmed',
            currency: 'INR',
            value: 0,
          });
          window.fbq('trackCustom', 'registration_success', payload);
        } else if (eventName === 'landing_view') {
          window.fbq('trackCustom', 'landing_view', payload);
        } else if (eventName === 'cta_click') {
          window.fbq('trackCustom', 'cta_click', {
            cta_location: payload.cta_location,
            cta_text: payload.cta_text,
            event_slug: payload.event_slug,
          });
        } else if (eventName === 'form_start') {
          window.fbq('trackCustom', 'form_start', payload);
        } else if (eventName === 'form_submit') {
          window.fbq('trackCustom', 'form_submit', payload);
        } else if (eventName === 'thankyou_view') {
          window.fbq('trackCustom', 'thankyou_view', payload);
        } else if (eventName === 'whatsapp_click') {
          window.fbq('trackCustom', 'whatsapp_click', payload);
        } else {
          window.fbq('trackCustom', eventName, payload);
        }
      } catch (fbqErr) {
        // Fail silently
      }
    }
  } catch (err) {
    // Fail silently in development/offline
  }
}

/**
 * Client-side route-change tracking for SPA navigation
 * Deduplicates calls so the same path is never tracked twice consecutively.
 * Never sends form inputs or personally identifiable information (PII).
 */
export function trackPageView(customPath) {
  try {
    if (typeof window === 'undefined') return;
    const currentPath = customPath || (window.location.pathname + window.location.search);
    if (currentPath === lastTrackedPath) {
      return; // Duplicate prevention
    }
    lastTrackedPath = currentPath;

    // Track Meta Pixel PageView on client-side route change
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'PageView');
    }

    // Push to dataLayer
    trackEvent('page_view', { page_path: currentPath });
  } catch (err) {
    // Fail silently
  }
}

/**
 * Initializes automatic client-side route tracking for History API and browser back/forward buttons
 */
export function initRouteTracking() {
  if (typeof window === 'undefined' || window.__routeTrackingInitialized) return;
  window.__routeTrackingInitialized = true;

  // Track browser back/forward navigation
  window.addEventListener('popstate', () => {
    const currentPath = window.location.pathname + window.location.search;
    if (currentPath !== lastTrackedPath) {
      trackPageView(currentPath);
    }
  });

  // Intercept history.pushState if invoked
  const originalPushState = window.history.pushState;
  if (typeof originalPushState === 'function') {
    window.history.pushState = function (...args) {
      const result = originalPushState.apply(this, args);
      const currentPath = window.location.pathname + window.location.search;
      if (currentPath !== lastTrackedPath) {
        trackPageView(currentPath);
      }
      return result;
    };
  }

  // Intercept history.replaceState if invoked
  const originalReplaceState = window.history.replaceState;
  if (typeof originalReplaceState === 'function') {
    window.history.replaceState = function (...args) {
      const result = originalReplaceState.apply(this, args);
      const currentPath = window.location.pathname + window.location.search;
      if (currentPath !== lastTrackedPath) {
        trackPageView(currentPath);
      }
      return result;
    };
  }
}
