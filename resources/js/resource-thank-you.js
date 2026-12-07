/**
 * Dynamic Resource Thank You & Download Verification Controller
 */
function initResourceThankYou() {
  const cfg = (typeof window !== 'undefined' && window.__RESOURCE_THANKYOU__) || {};
  const params = new URLSearchParams(window.location.search);
  let ref = params.get('ref') || '';
  let visitorName = '';

  try {
    const stored =
      sessionStorage.getItem(`res_lead_${cfg.resourceSlug}`) ||
      sessionStorage.getItem('lastResourceLead');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.fullName) visitorName = parsed.fullName;
      if (!ref && parsed?.referenceId) ref = parsed.referenceId;
    }
  } catch {}

  const greetEl = document.getElementById('ty-personal-greeting');
  if (greetEl && (visitorName || ref)) {
    const parts = [];
    if (visitorName) parts.push(`Prepared for ${visitorName}`);
    if (ref && ref !== 'PREVIEW') parts.push(`Ref: ${ref}`);
    if (parts.length) {
      greetEl.textContent = parts.join(' · ');
      greetEl.classList.remove('hidden');
    }
  }

  const dlBtn = document.getElementById('btn-download-resource');
  const errBox = document.getElementById('ty-download-error');
  if (dlBtn && cfg.baseDownloadUrl) {
    const url = ref && ref !== 'PREVIEW' && !cfg.isPreview
      ? `${cfg.baseDownloadUrl}${cfg.baseDownloadUrl.includes('?') ? '&' : '?'}ref=${encodeURIComponent(ref)}`
      : cfg.baseDownloadUrl;
    dlBtn.setAttribute('href', url);

    dlBtn.addEventListener('click', async (e) => {
      // Pre-check file availability before letting browser navigate to download stream
      e.preventDefault();
      if (errBox) errBox.classList.add('hidden');
      const labelSpan = dlBtn.querySelector('span');
      const prevText = labelSpan ? labelSpan.textContent : '';
      if (labelSpan) labelSpan.textContent = 'Preparing download...';

      try {
        const probe = await fetch(url, { method: 'HEAD' });
        if (!probe.ok) {
          const msg = probe.status === 404
            ? 'The resource file is currently missing or unavailable. Please contact support.'
            : 'Unable to start download right now. Please try again.';
          if (errBox) {
            errBox.textContent = msg;
            errBox.classList.remove('hidden');
          }
          if (labelSpan) labelSpan.textContent = prevText;
          return;
        }
        window.location.assign(url);
        setTimeout(() => {
          if (labelSpan) labelSpan.textContent = prevText;
        }, 1500);
      } catch {
        window.location.assign(url);
        setTimeout(() => {
          if (labelSpan) labelSpan.textContent = prevText;
        }, 1500);
      }
    });
  }

  // Fire Meta Pixel Lead conversion on genuine visit
  if (!cfg.isPreview && typeof window.fbq === 'function') {
    try {
      const firedKey = `res_pixel_${cfg.resourceSlug}_${ref || 'default'}`;
      if (!sessionStorage.getItem(firedKey)) {
        sessionStorage.setItem(firedKey, '1');
        window.fbq('track', 'Lead', {
          content_name: cfg.resourceTitle || 'Digital Resource',
          content_category: 'Resource Portal',
        });
      }
    } catch {}
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initResourceThankYou);
} else {
  initResourceThankYou();
}
