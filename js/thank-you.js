/**
 * Webinar Thank You Page Controller (Vanilla JavaScript)
 * Renders registration reference ID, Google Calendar URL, iCal (.ics) download,
 * 1-click clipboard copy for Zoom Meeting ID and Passcode, WhatsApp community
 * interaction tracking, celebratory confetti animation, and 10-second automatic
 * redirect to Zoom registration with interactive countdown and cancel option.
 */
import { fireConfetti } from './confetti.js';
import { trackEvent, getUtmParameters } from './analytics.js';

const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/IpsJgTRPyHwJo3NLryG04L';
const ZOOM_REGISTRATION_URL = 'https://zoom.us/meeting/register/v_kvzLfUR3qodutZTcVhrQ';
const ZOOM_MEETING_ID = '939 7419 2273';
const ZOOM_PASSCODE = '442293';

export function initThankYouPage() {
  const urlParams = new URLSearchParams(window.location.search);
  const regIdFromUrl = urlParams.get('regId');
  const utmParams = getUtmParameters();

  let savedData = {};
  try {
    const raw = sessionStorage.getItem('lastRegistration');
    if (raw) savedData = JSON.parse(raw);
  } catch (e) {}

  const registrationId = regIdFromUrl || savedData.registrationId;
  const eventTitle = savedData.eventTitle || 'Awaken Your 7 Chakras to Manifest Your Best Life';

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
      event_slug: 'awaken-your-7-chakras',
      ...utmParams,
    },
    { once: true, dedupeKey: `reg_success_${registrationId || 'default'}` }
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
      particleCount: 60,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#70BDFF', '#2459A9', '#102A56', '#25D366'],
    });
  } catch (e) {}

  // 3. Google Calendar generator with complete Zoom & WhatsApp details
  const googleCalBtn = document.getElementById('btn-google-calendar');
  if (googleCalBtn) {
    const calendarDescription = [
      'Free live webinar with Raagesh Ambattu — The Inner Awakener (in Malayalam).',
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
    )}&dates=20261108T143000Z/20261108T153000Z&details=${encodeURIComponent(
      calendarDescription
    )}&location=${encodeURIComponent(calendarLocation)}`;
    googleCalBtn.setAttribute('href', googleCalendarUrl);
  }

  // 4. iCal download handler with complete Zoom & WhatsApp details
  const icsBtn = document.getElementById('btn-download-ics');
  if (icsBtn) {
    icsBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const icsDescription = [
        'Free live webinar with Raagesh Ambattu — The Inner Awakener (in Malayalam).',
        `Zoom Registration: ${ZOOM_REGISTRATION_URL}`,
        `Meeting ID: ${ZOOM_MEETING_ID}`,
        `Passcode: ${ZOOM_PASSCODE}`,
        `WhatsApp VIP Community: ${WHATSAPP_COMMUNITY_URL}`,
      ].join('\\n');

      const icsData = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Raagesh Ambattu//Webinar//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        'UID:chakra-webinar-20261108@raageshambattu.com',
        'DTSTAMP:20261014T000000Z',
        'DTSTART:20261108T143000Z',
        'DTEND:20261108T153000Z',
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
      link.setAttribute('download', 'awaken-your-7-chakras-webinar.ics');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    });
  }

  // 5. One-Click Copy functionality for Zoom Meeting ID and Passcode
  function setupCopyButton(btnId, valueToCopy, credentialName) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const originalHtml = btn.innerHTML;

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      let copied = false;

      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(valueToCopy);
          copied = true;
        }
      } catch (err) {}

      if (!copied) {
        try {
          const tempInput = document.createElement('input');
          tempInput.value = valueToCopy;
          tempInput.style.position = 'fixed';
          tempInput.style.opacity = '0';
          document.body.appendChild(tempInput);
          tempInput.select();
          document.execCommand('copy');
          document.body.removeChild(tempInput);
          copied = true;
        } catch (err) {
          console.warn('Clipboard copy fallback failed:', err);
        }
      }

      if (copied) {
        btn.classList.add('is-copied');
        btn.innerHTML = `
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 text-emerald-600"><polyline points="20 6 9 17 4 12"></polyline></svg>
          <span class="copy-text">Copied!</span>
        `;

        trackEvent('copy_credential', {
          credential: credentialName,
          value: valueToCopy,
        });

        setTimeout(() => {
          btn.innerHTML = originalHtml;
          btn.classList.remove('is-copied');
        }, 2000);
      }
    });
  }

  setupCopyButton('btn-copy-meeting-id', ZOOM_MEETING_ID, 'Meeting ID');
  setupCopyButton('btn-copy-passcode', ZOOM_PASSCODE, 'Passcode');

  // 6. 10-Second Auto-Redirect to Zoom Registration
  let redirectSecondsRemaining = 10;
  let redirectTimer = null;
  let countdownInterval = null;

  const countdownDisplay = document.getElementById('zoom-redirect-countdown');
  const cancelRedirectBtn = document.getElementById('btn-cancel-redirect');
  const redirectNowBtn = document.getElementById('btn-redirect-now');

  function cancelAutoRedirect() {
    if (redirectTimer) {
      clearTimeout(redirectTimer);
      redirectTimer = null;
    }
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
    const banner = document.getElementById('zoom-redirect-banner');
    if (banner) {
      banner.innerHTML = `
        <div class="flex items-center gap-2 text-left font-anek text-xs text-[#2459A9] py-0.5">
          <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"></path></svg>
          <span class="font-medium">Automatic redirect paused. You can complete Zoom registration and WhatsApp community join using the buttons above.</span>
        </div>
      `;
    }
  }

  countdownInterval = setInterval(() => {
    redirectSecondsRemaining -= 1;
    if (countdownDisplay) {
      countdownDisplay.textContent = Math.max(0, redirectSecondsRemaining);
    }
    if (redirectSecondsRemaining <= 0) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }, 1000);

  redirectTimer = setTimeout(() => {
    trackEvent('zoom_auto_redirect', {
      link: ZOOM_REGISTRATION_URL,
      registrationId,
      ...utmParams,
    });
    window.location.href = ZOOM_REGISTRATION_URL;
  }, 10000);

  if (cancelRedirectBtn) {
    cancelRedirectBtn.addEventListener('click', (e) => {
      e.preventDefault();
      cancelAutoRedirect();
    });
  }

  if (redirectNowBtn) {
    redirectNowBtn.addEventListener('click', () => {
      cancelAutoRedirect();
      trackEvent('zoom_register_click', {
        link: ZOOM_REGISTRATION_URL,
        registration_id: registrationId,
        cta_location: 'thank_you_auto_redirect_banner_now',
        ...utmParams,
      });
    });
  }

  // 7. Interaction tracking for WhatsApp and Zoom clicks (both top bar and cards)
  ['btn-join-whatsapp', 'btn-join-whatsapp-top'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', () => {
        trackEvent('whatsapp_click', {
          link: WHATSAPP_COMMUNITY_URL,
          registration_id: registrationId,
          cta_location: id === 'btn-join-whatsapp-top' ? 'thank_you_first_screen_top' : 'thank_you_step_1_whatsapp_vip',
          ...utmParams,
        });
        trackEvent('whatsapp_community_click', {
          link: WHATSAPP_COMMUNITY_URL,
          registrationId,
          ...utmParams,
        });
      });
    }
  });

  ['btn-register-zoom', 'btn-register-zoom-top'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', () => {
        cancelAutoRedirect();
        trackEvent('zoom_register_click', {
          link: ZOOM_REGISTRATION_URL,
          registration_id: registrationId,
          cta_location: id === 'btn-register-zoom-top' ? 'thank_you_first_screen_top' : 'thank_you_step_2_zoom_pre_reg',
          ...utmParams,
        });
      });
    }
  });

  // 8. Page view tracking (deduplicated)
  trackEvent(
    'thankyou_view',
    {
      registration_id: registrationId,
      event_title: eventTitle,
      ...utmParams,
    },
    { once: true, dedupeKey: `thankyou_${registrationId || 'default'}` }
  );

  trackEvent('webinar_thank_you_view', {
    registrationId,
    eventTitle,
    ...utmParams,
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initThankYouPage);
} else {
  initThankYouPage();
}
