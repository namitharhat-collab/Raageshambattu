/**
 * Native IntersectionObserver Scroll Reveal & Stagger Animation System
 * Zero framework dependencies, full prefers-reduced-motion support,
 * and progressive enhancement safe (content is visible by default).
 */
export function initScrollReveal() {
  if (typeof window === 'undefined') return;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const elements = document.querySelectorAll('[data-reveal], [data-stagger]');

  function revealElement(el) {
    if (!el || el.classList.contains('is-revealed')) return;
    if (el.hasAttribute('data-stagger')) {
      const interval = parseInt(el.getAttribute('data-stagger'), 10) || 90;
      const baseDelay = parseInt(el.getAttribute('data-base-delay'), 10) || 0;
      Array.from(el.children).forEach((child, index) => {
        child.style.transitionDelay = `${baseDelay + index * interval}ms`;
      });
    } else if (el.hasAttribute('data-delay')) {
      el.style.transitionDelay = `${el.getAttribute('data-delay')}ms`;
    }
    el.classList.add('is-revealed');
  }

  if (prefersReducedMotion || !('IntersectionObserver' in window)) {
    elements.forEach(revealElement);
    return;
  }

  // Activate CSS animations only after verifying JS and IntersectionObserver
  document.documentElement.classList.add('js-reveal-active');

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          revealElement(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.05, rootMargin: '0px 0px 250px 0px' }
  );

  function checkInViewport() {
    elements.forEach((el) => {
      if (el.classList.contains('is-revealed')) return;
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight + 250 && rect.bottom > -50) {
        revealElement(el);
      }
    });
  }

  elements.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight + 250 && rect.bottom > -50) {
      revealElement(el);
    } else {
      observer.observe(el);
    }
  });

  window.addEventListener('scroll', checkInViewport, { passive: true });
  window.addEventListener('resize', checkInViewport, { passive: true });
}

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initScrollReveal);
} else {
  initScrollReveal();
}

