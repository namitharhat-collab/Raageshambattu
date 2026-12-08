/**
 * Isolated Dynamic Event Thank You Page Controller (Vanilla JS)
 * Mirrors the Ho'oponopono & EFT Thank You experience using window.__EVENT_CONFIG__.
 */
import { fireConfetti } from '../../js/confetti.js';
import { trackEvent, getUtmParameters } from '../../js/analytics.js';

function toIcsUtc(isoStr, fallbackOffsetHours = 0) {
  let d = isoStr ? new Date(isoStr) : null;
  if (!d || Number.isNaN(d.getTime())) {
    d = new Date(Date.now() + fallbackOffsetHours * 3600 * 1000);
  }
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function initDynamicEventThankYou() {
  const cfg = (typeof window !== 'undefined' && window.__EVENT_CONFIG__) || {};
  const urlParams = new URLSearchParams(window.location.search);
  const regIdFromUrl = urlParams.get('regId');
  const utmParams = getUtmParameters();

  let savedData = {};
  try {
    const raw =
      sessionStorage.getItem(`event_reg_${cfg.eventSlug || ''}`) ||
      sessionStorage.getItem('lastRegistration');
    if (raw) savedData = JSON.parse(raw);
  } catch {}

  const registrationId = regIdFromUrl || savedData.registrationId || '';
  const eventTitle = savedData.eventTitle || cfg.eventTitle || 'Live Event';
  const eventSlug = cfg.eventSlug || 'event';
  const meetingId = cfg.meetingId || cfg.zoomMeetingId || '';
  const passcode = cfg.passcode || cfg.zoomPasscode || '';
  const zoomUrl = cfg.zoomRegistrationUrl || '';
  const whatsappUrl = cfg.whatsappCommunityUrl || '';

  // Fire Meta Pixel Standard Conversion Events (CompleteRegistration & Lead)
  if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
    const val = Number(cfg.priceAmount || 0);
    const cur = cfg.priceCurrency || 'INR';
    window.fbq('track', 'CompleteRegistration', {
      content_name: eventTitle,
      status: true,
      value: val,
      currency: cur,
    });
    window.fbq('track', 'Lead', {
      content_name: eventTitle,
      value: val,
      currency: cur,
    });
  }

  trackEvent(
    'registration_success',
    {
      registration_id: registrationId,
      event_title: eventTitle,
      event_slug: eventSlug,
      ...utmParams,
    },
    { once: true, dedupeKey: `reg_success_${registrationId || eventSlug}` }
  );

  trackEvent(
    'thankyou_view',
    {
      registration_id: registrationId,
      event_title: eventTitle,
      event_slug: eventSlug,
      ...utmParams,
    },
    { once: true, dedupeKey: `thankyou_${registrationId || eventSlug}` }
  );

  // 1. Update registration reference badge & payment pending indicator
  const badgeContainer = document.getElementById('registration-id-badge-container');
  const badgeText = document.getElementById('registration-id-badge');
  if (registrationId && badgeText) {
    badgeText.textContent = `Registration Ref: ${registrationId}`;
    if (badgeContainer) badgeContainer.classList.remove('hidden');
  }
  const paymentBadge = document.getElementById('payment-status-badge');
  if (paymentBadge && (cfg.isPaidEvent || savedData.isPaidEvent)) {
    const statusLabel = savedData.paymentStatus === 'paid' ? 'Paid (Verified)' : 'Pending Verification';
    paymentBadge.textContent = `Payment Status: ${statusLabel}`;
  }

  // 2. Celebratory confetti
  try {
    fireConfetti({
      particleCount: 65,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#0D9488', '#059669', '#14B8A6', '#25D366'],
    });
  } catch {}

  // 3. Google Calendar & iCal (.ics) links with live Zoom & WhatsApp details
  const startUtc = toIcsUtc(cfg.startDateISO, 24);
  const endUtc = toIcsUtc(cfg.endDateISO, 25.5);
  const calDetails = [
    `${eventTitle} — ${cfg.format || 'Live Online Session'} with Raagesh Ambattu`,
    '',
    zoomUrl ? `Zoom Registration: ${zoomUrl}` : '',
    meetingId ? `Meeting ID: ${meetingId}` : '',
    passcode ? `Passcode: ${passcode}` : '',
    '',
    whatsappUrl ? `WhatsApp Community: ${whatsappUrl}` : '',
  ]
    .filter((line, i, arr) => line !== '' || (arr[i - 1] !== '' && i < arr.length - 1))
    .join('\n');

  const calLocation = meetingId
    ? `Zoom Live Webinar (Meeting ID: ${meetingId})`
    : cfg.format || 'Live Online Webinar';

  const gcalBtn = document.getElementById('btn-google-calendar');
  if (gcalBtn) {
    const gcalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
      eventTitle
    )}&dates=${startUtc}/${endUtc}&details=${encodeURIComponent(calDetails)}&location=${encodeURIComponent(calLocation)}`;
    gcalBtn.setAttribute('href', gcalUrl);
    gcalBtn.addEventListener('click', () => {
      trackEvent('calendar_add', {
        event_slug: eventSlug,
        calendar_type: 'google',
        ...utmParams,
      });
    });
  }

  const icsBtn = document.getElementById('btn-download-ics');
  if (icsBtn) {
    icsBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const icsLines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Raagesh Ambattu//Events CMS//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        `UID:${eventSlug}-${startUtc}@raageshambattu.com`,
        `DTSTAMP:${toIcsUtc(null, 0)}`,
        `DTSTART:${startUtc}`,
        `DTEND:${endUtc}`,
        `SUMMARY:${eventTitle}`,
        `DESCRIPTION:${calDetails.replace(/\n/g, '\\n')}`,
        `LOCATION:${calLocation}`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');
      const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(blob);
      link.setAttribute('download', `${eventSlug}-reminder.ics`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      trackEvent('calendar_add', {
        event_slug: eventSlug,
        calendar_type: 'ical',
        ...utmParams,
      });
    });
  }

  // 4. One-click copy for Meeting ID and Passcode (with non-HTTPS fallback)
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetText = btn.getAttribute('data-copy-target') || '';
      const label = btn.querySelector('.copy-label');
      const orig = label ? label.textContent : 'Copy';
      const showCopied = () => {
        if (label) label.textContent = 'Copied!';
        btn.classList.add('bg-emerald-50', 'text-emerald-700', 'border-emerald-300');
        setTimeout(() => {
          if (label) label.textContent = orig;
          btn.classList.remove('bg-emerald-50', 'text-emerald-700', 'border-emerald-300');
        }, 2200);
      };
      try {
        await navigator.clipboard.writeText(targetText);
        showCopied();
      } catch {
        const ta = document.createElement('textarea');
        ta.value = targetText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch {}
        document.body.removeChild(ta);
        showCopied();
      }
    });
  });

  // 5. WhatsApp & Zoom CTA tracking
  document.querySelectorAll('.btn-whatsapp').forEach((btn) => {
    btn.addEventListener('click', () => {
      trackEvent('cta_click', {
        event_slug: eventSlug,
        cta_location: 'thank_you_whatsapp_vip',
        cta_text: 'Join WhatsApp Community',
        destination: 'whatsapp_group',
        ...utmParams,
      });
    });
  });

  document.querySelectorAll('.btn-zoom').forEach((btn) => {
    btn.addEventListener('click', () => {
      trackEvent('cta_click', {
        event_slug: eventSlug,
        cta_location: 'thank_you_zoom_pass',
        cta_text: 'Complete Zoom Registration',
        destination: 'zoom_registration',
        ...utmParams,
      });
    });
  });

  // 6. Configurable Auto-Redirect to Zoom with Countdown & Stay-on-Page Control
  const redirectBar = document.getElementById('zoom-redirect-bar');
  const countdownEl = document.getElementById('zoom-redirect-countdown');
  const cancelBtn = document.getElementById('btn-cancel-zoom-redirect');
  if (redirectBar && countdownEl && zoomUrl) {
    let timeLeft = Number(cfg.autoRedirectSeconds ?? 10);
    let cancelled = false;
    const timer = setInterval(() => {
      if (cancelled) {
        clearInterval(timer);
        return;
      }
      timeLeft -= 1;
      countdownEl.textContent = String(Math.max(0, timeLeft));
      if (timeLeft <= 0) {
        clearInterval(timer);
        trackEvent('auto_redirect_triggered', {
          destination: 'zoom_registration',
          event_slug: eventSlug,
          ...utmParams,
        });
        window.location.href = zoomUrl;
      }
    }, 1000);

    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e) => {
        e.preventDefault();
        cancelled = true;
        clearInterval(timer);
        redirectBar.classList.add('hidden');
        trackEvent('auto_redirect_cancelled', {
          event_slug: eventSlug,
          ...utmParams,
        });
      });
    }
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDynamicEventThankYou);
  } else {
    initDynamicEventThankYou();
  }
}
