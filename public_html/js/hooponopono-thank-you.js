/**
 * Ho'oponopono & EFT Healing Webinar Thank You Page Controller (Vanilla JavaScript)
 * Renders registration reference ID, Google Calendar URL, iCal (.ics) download,
 * 1-click clipboard copy for Zoom Meeting ID and Passcode, WhatsApp VIP community
 * interaction tracking, celebratory confetti animation, and 10-second automatic
 * redirect to Zoom registration with countdown and cancel option.
 */
import { fireConfetti } from './confetti.js';
import { trackEvent, getUtmParameters } from './analytics.js';

const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/LHddIgUiTxlAWpZvc7lr1l';
const ZOOM_REGISTRATION_URL = 'https://zoom.us/meeting/register/v_kvzLfUR3qodutZTcVhrQ';
const ZOOM_MEETING_ID = '939 7419 2273';
const ZOOM_PASSCODE = '442293';

export function initHooponoponoThankYouPage() {
  const urlParams = new URLSearchParams(window.location.search);
  const regIdFromUrl = urlParams.get('regId');
  const utmParams = getUtmParameters();

  let savedData = {};
  try {
    const raw = sessionStorage.getItem('hooponopono_reg') || sessionStorage.getItem('lastRegistration');
    if (raw) savedData = JSON.parse(raw);
  } catch (e) {}

  const registrationId = regIdFromUrl || savedData.registrationId;
  const eventTitle = savedData.eventTitle || "Heal Your Life with Ho'oponopono & EFT";

  // Fire Meta Pixel Standard Conversion Events (CompleteRegistration & Lead)
  if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
    window.fbq('track', 'CompleteRegistration', {
      content_name: eventTitle,
      status: true,
      value: 0.0,
      currency: 'INR',
    });
    window.fbq('track', 'Lead', {
      content_name: eventTitle,
      value: 0.0,
      currency: 'INR',
    });
  }

  trackEvent(
    'registration_success',
    {
      registration_id: registrationId,
      event_title: eventTitle,
      event_slug: 'hooponopono-eft-healing',
      ...utmParams,
    },
    { once: true, dedupeKey: `reg_success_${registrationId || 'default'}` }
  );

  trackEvent(
    'thankyou_view',
    {
      registration_id: registrationId,
      event_title: eventTitle,
      event_slug: 'hooponopono-eft-healing',
      ...utmParams,
    },
    { once: true, dedupeKey: `thankyou_${registrationId || 'default'}` }
  );

  // 1. Update registration badge
  const badgeContainer = document.getElementById('registration-id-badge-container');
  const badgeText = document.getElementById('registration-id-badge');
  if (registrationId && badgeContainer && badgeText) {
    badgeText.textContent = `Registration Ref: ${registrationId}`;
    badgeContainer.classList.remove('hidden');
  }

  // 2. Trigger gentle confetti
  try {
    fireConfetti({
      particleCount: 65,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#0D9488', '#059669', '#14B8A6', '#25D366'],
    });
  } catch (e) {}

  // 3. Google Calendar generator with complete Zoom & WhatsApp details
  const googleCalBtn = document.getElementById('btn-google-calendar');
  if (googleCalBtn) {
    const calendarDescription = [
      "Heal Your Life with Ho'oponopono & EFT — Free Live Healing Webinar with Raagesh Ambattu.",
      '',
      `Zoom Registration: ${ZOOM_REGISTRATION_URL}`,
      `Meeting ID: ${ZOOM_MEETING_ID}`,
      `Passcode: ${ZOOM_PASSCODE}`,
      '',
      `WhatsApp VIP Community: ${WHATSAPP_COMMUNITY_URL}`,
    ].join('\n');

    const calendarLocation = `Zoom Live Webinar (Meeting ID: ${ZOOM_MEETING_ID})`;

    const googleCalendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
      eventTitle
    )}&dates=20261118T143000Z/20261118T160000Z&details=${encodeURIComponent(
      calendarDescription
    )}&location=${encodeURIComponent(calendarLocation)}`;
    googleCalBtn.setAttribute('href', googleCalendarUrl);
  }

  // 4. iCal download handler
  const icsBtn = document.getElementById('btn-download-ics');
  if (icsBtn) {
    icsBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const icsDescription = [
        "Heal Your Life with Ho'oponopono & EFT — Free Live Healing Webinar with Raagesh Ambattu.",
        `Zoom Registration: ${ZOOM_REGISTRATION_URL}`,
        `Meeting ID: ${ZOOM_MEETING_ID}`,
        `Passcode: ${ZOOM_PASSCODE}`,
        `WhatsApp VIP Community: ${WHATSAPP_COMMUNITY_URL}`,
      ].join('\\n');

      const icsData = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Raagesh Ambattu//Hooponopono Webinar//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        'UID:hooponopono-webinar-20261118@raageshambattu.com',
        'DTSTAMP:20261111T000000Z',
        'DTSTART:20261118T143000Z',
        'DTEND:20261118T160000Z',
        `SUMMARY:${eventTitle}`,
        `DESCRIPTION:${icsDescription}`,
        `LOCATION:Zoom Live Webinar (Meeting ID: ${ZOOM_MEETING_ID})`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');

      const blob = new Blob([icsData], { type: 'text/calendar;charset=utf-8' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(blob);
      link.setAttribute('download', 'hooponopono-webinar-reminder.ics');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      trackEvent('calendar_add', {
        event_slug: 'hooponopono-eft-healing',
        calendar_type: 'ical',
        ...utmParams,
      });
    });
  }

  // 5. One-Click Copy functionality for Zoom Meeting ID and Passcode
  const copyBtns = document.querySelectorAll('[data-copy-target]');
  copyBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetText = btn.getAttribute('data-copy-target');
      const labelSpan = btn.querySelector('.copy-label');
      const originalText = labelSpan ? labelSpan.textContent : 'Copy';

      try {
        await navigator.clipboard.writeText(targetText);
        if (labelSpan) labelSpan.textContent = 'Copied!';
        btn.classList.add('bg-emerald-50', 'text-emerald-700', 'border-emerald-300');
        setTimeout(() => {
          if (labelSpan) labelSpan.textContent = originalText;
          btn.classList.remove('bg-emerald-50', 'text-emerald-700', 'border-emerald-300');
        }, 2200);
      } catch (err) {
        // Fallback for non-secure contexts
        const textarea = document.createElement('textarea');
        textarea.value = targetText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);

        if (labelSpan) labelSpan.textContent = 'Copied!';
        setTimeout(() => {
          if (labelSpan) labelSpan.textContent = originalText;
        }, 2200);
      }
    });
  });

  // 6. WhatsApp VIP Community CTA Click Tracking
  const whatsappBtns = document.querySelectorAll('.btn-whatsapp');
  whatsappBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      trackEvent('cta_click', {
        event_slug: 'hooponopono-eft-healing',
        cta_location: 'thank_you_whatsapp_vip',
        cta_text: 'Join WhatsApp VIP Group',
        destination: 'whatsapp_group',
        ...utmParams,
      });
    });
  });

  // 7. Zoom CTA Click Tracking
  const zoomBtns = document.querySelectorAll('.btn-zoom');
  zoomBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      trackEvent('cta_click', {
        event_slug: 'hooponopono-eft-healing',
        cta_location: 'thank_you_zoom_pass',
        cta_text: 'Complete Zoom Pre-Registration',
        destination: 'zoom_registration',
        ...utmParams,
      });
    });
  });

  // 8. 10-Second Auto-Redirect to Zoom with Countdown & Pause Control
  const redirectBar = document.getElementById('zoom-redirect-bar') || document.getElementById('zoom-redirect-banner');
  const countdownEl = document.getElementById('zoom-redirect-countdown');
  const cancelBtn = document.getElementById('btn-cancel-zoom-redirect') || document.getElementById('btn-cancel-redirect');

  if (redirectBar && countdownEl) {
    let timeLeft = 10;
    let isCancelled = false;

    const interval = setInterval(() => {
      if (isCancelled) {
        clearInterval(interval);
        return;
      }
      timeLeft -= 1;
      if (countdownEl) {
        countdownEl.textContent = timeLeft;
      }
      if (timeLeft <= 0) {
        clearInterval(interval);
        trackEvent('auto_redirect_triggered', {
          destination: 'zoom_registration',
          event_slug: 'hooponopono-eft-healing',
          ...utmParams,
        });
        window.location.href = ZOOM_REGISTRATION_URL;
      }
    }, 1000);

    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e) => {
        e.preventDefault();
        isCancelled = true;
        clearInterval(interval);
        redirectBar.classList.add('hidden');
        trackEvent('auto_redirect_cancelled', {
          event_slug: 'hooponopono-eft-healing',
          ...utmParams,
        });
      });
    }
  }
}

// Auto-boot if running in browser
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHooponoponoThankYouPage);
  } else {
    initHooponoponoThankYouPage();
  }
}
