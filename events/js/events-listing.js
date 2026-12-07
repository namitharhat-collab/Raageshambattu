/**
 * Isolated Events Listing Page Controller (FAQ Accordion)
 */
function initEventsListingFaq() {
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
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEventsListingFaq);
} else {
  initEventsListingFaq();
}
