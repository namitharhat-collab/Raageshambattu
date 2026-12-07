/**
 * Contact Page Controller (Vanilla JavaScript)
 * Handles query parameter subject auto-fill, client validation,
 * Pabbly Connect webhook integration with server-side proxy fallback,
 * loading spinner, duplicate submission prevention, and success/error states.
 */

const PABBLY_WEBHOOK_URL =
  'https://connect.pabbly.com/webhook-listener/webhook/IjU3NjYwNTZjMDYzMzA0MzA1MjZlNTUzNyI_3D_pc/IjU3NjcwNTY4MDYzZjA0MzE1MjY0NTUzYzUxMzEi_pc';
const BACKEND_PROXY_URL = '/api/contact';

export function initContactPage() {
  const formContainer = document.getElementById('contact-form-container');
  const successContainer = document.getElementById('contact-success-container');
  const form = document.getElementById('contact-form');
  const resetBtn = document.getElementById('contact-reset-btn');
  const recipientEmailSpan = document.getElementById('contact-success-email');
  const submitBtn = document.getElementById('contact-submit-btn') || form?.querySelector('button[type="submit"]');

  if (!form) return;

  // Auto-fill subject from URL parameter
  const urlParams = new URLSearchParams(window.location.search);
  const paramSubject = urlParams.get('subject');
  const subjectSelect = form.querySelector('#contact-subject');

  if (paramSubject && subjectSelect) {
    const decoded = decodeURIComponent(paramSubject).replace(/-/g, ' ').toLowerCase();
    for (const option of subjectSelect.options) {
      if (option.value.toLowerCase().includes(decoded) || decoded.includes(option.value.toLowerCase())) {
        subjectSelect.value = option.value;
        break;
      }
    }
  }

  const nameInput = form.querySelector('#contact-name');
  const emailInput = form.querySelector('#contact-email');
  const messageInput = form.querySelector('#contact-message');
  const errorAlert = document.getElementById('contact-error-alert');

  let isSubmitting = false;

  function showError(msg) {
    if (errorAlert) {
      errorAlert.textContent = msg;
      errorAlert.classList.remove('hidden');
      errorAlert.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function hideError() {
    if (errorAlert) {
      errorAlert.textContent = '';
      errorAlert.classList.add('hidden');
    }
  }

  const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '<span>Send Message</span>';

  function setSubmittingState(submitting) {
    isSubmitting = submitting;
    if (!submitBtn) return;

    if (submitting) {
      submitBtn.disabled = true;
      submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
      submitBtn.innerHTML = `
        <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white inline-block" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <span>Sending Message...</span>
      `;
      if (nameInput) nameInput.disabled = true;
      if (emailInput) emailInput.disabled = true;
      if (subjectSelect) subjectSelect.disabled = true;
      if (messageInput) messageInput.disabled = true;
    } else {
      submitBtn.disabled = false;
      submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
      submitBtn.innerHTML = originalBtnHtml;
      if (nameInput) nameInput.disabled = false;
      if (emailInput) emailInput.disabled = false;
      if (subjectSelect) subjectSelect.disabled = false;
      if (messageInput) messageInput.disabled = false;
    }
  }

  async function sendPayload(payload) {
    // Attempt 1: Direct Pabbly Webhook (verified CORS enabled on Pabbly endpoint)
    try {
      const directRes = await fetch(PABBLY_WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (directRes.ok) {
        const data = await directRes.json().catch(() => ({ status: 'success' }));
        return { success: true, data };
      }
    } catch (err) {
      console.warn('[Contact] Direct webhook fetch failed, falling back to server proxy:', err.message);
    }

    // Attempt 2: Server-side proxy fallback (/api/contact)
    try {
      const proxyRes = await fetch(BACKEND_PROXY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (proxyRes.ok) {
        const data = await proxyRes.json().catch(() => ({ status: 'success' }));
        return { success: true, data };
      }
      const errData = await proxyRes.json().catch(() => ({}));
      return { success: false, message: errData.message };
    } catch (err) {
      console.error('[Contact] Server proxy fallback also failed:', err.message);
      return { success: false, message: 'Network connection error.' };
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    hideError();

    const nameVal = nameInput ? nameInput.value.trim() : '';
    const emailVal = emailInput ? emailInput.value.trim() : '';
    const subjectVal = subjectSelect ? subjectSelect.value : 'General Enquiry';
    const messageVal = messageInput ? messageInput.value.trim() : '';

    // Validation
    if (!nameVal) {
      showError('Please provide your name.');
      nameInput?.focus();
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailVal || !emailRegex.test(emailVal)) {
      showError('Please provide a valid email address.');
      emailInput?.focus();
      return;
    }

    if (!messageVal) {
      showError('Please share a brief message.');
      messageInput?.focus();
      return;
    }

    setSubmittingState(true);

    const payload = {
      name: nameVal,
      email: emailVal,
      subject: subjectVal,
      message: messageVal,
      website_url_check: form.querySelector('[name="website_url_check"]')?.value || '',
      submittedAt: new Date().toISOString(),
    };

    const result = await sendPayload(payload);

    if (result.success) {
      if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
        window.fbq('track', 'Contact');
        window.fbq('track', 'Lead', {
          content_name: 'Contact Form Submission',
          value: 0.0,
          currency: 'INR',
        });
      }
      if (recipientEmailSpan) {
        recipientEmailSpan.textContent = emailVal;
      }
      setSubmittingState(false);
      if (formContainer && successContainer) {
        formContainer.classList.add('hidden');
        successContainer.classList.remove('hidden');
        successContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } else {
      setSubmittingState(false);
      showError(
        result.message ||
          'Unable to send your message right now. Please check your internet connection and try again shortly, or email contact@raageshambattu.com directly.'
      );
    }
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      form.reset();
      hideError();
      setSubmittingState(false);
      if (formContainer && successContainer) {
        successContainer.classList.add('hidden');
        formContainer.classList.remove('hidden');
      }
      nameInput?.focus();
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initContactPage);
} else {
  initContactPage();
}
