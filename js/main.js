/**
 * Main Site Controller (Vanilla JavaScript)
 * Sticky Header, Mobile Drawer Navigation, Active State
 */
import { initRouteTracking } from './analytics.js';

export function initNavigation() {
  const header = document.querySelector('header');
  const mobileToggle = document.querySelector('[data-mobile-menu-toggle]');
  const mobileDrawer = document.querySelector('[data-mobile-drawer]');
  const mobileOverlay = document.querySelector('[data-mobile-overlay]');
  const mobileClose = document.querySelector('[data-mobile-close]');
  const mobileLinks = document.querySelectorAll('[data-mobile-drawer] a');

  // 1. Sticky header backdrop & shadow on scroll
  function updateHeader() {
    if (!header) return;
    if (window.scrollY > 20) {
      header.classList.remove('bg-[#F7FAFE]/80', 'backdrop-blur-sm', 'border-transparent', 'py-4', 'sm:py-5');
      header.classList.add('bg-[#F7FAFE]/95', 'backdrop-blur-md', 'border-[#D0E4FA]', 'py-3.5', 'shadow-[0_4px_20px_rgba(16,42,86,0.06)]');
    } else {
      header.classList.add('bg-[#F7FAFE]/80', 'backdrop-blur-sm', 'border-transparent', 'py-4', 'sm:py-5');
      header.classList.remove('bg-[#F7FAFE]/95', 'backdrop-blur-md', 'border-[#D0E4FA]', 'py-3.5', 'shadow-[0_4px_20px_rgba(16,42,86,0.06)]');
    }
  }

  window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();

  // 2. Mobile drawer open / close
  function openMobileMenu() {
    if (!mobileDrawer) return;
    mobileDrawer.classList.remove('opacity-0', 'pointer-events-none');
    mobileDrawer.classList.add('opacity-100', 'pointer-events-auto');
    const panel = mobileDrawer.querySelector('.mobile-panel');
    if (panel) {
      panel.classList.remove('translate-x-full');
      panel.classList.add('translate-x-0');
    }
    if (mobileToggle) mobileToggle.setAttribute('aria-expanded', 'true');
    mobileDrawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeMobileMenu() {
    if (!mobileDrawer) return;
    const panel = mobileDrawer.querySelector('.mobile-panel');
    if (panel) {
      panel.classList.remove('translate-x-0');
      panel.classList.add('translate-x-full');
    }
    mobileDrawer.classList.remove('opacity-100', 'pointer-events-auto');
    mobileDrawer.classList.add('opacity-0', 'pointer-events-none');
    if (mobileToggle) mobileToggle.setAttribute('aria-expanded', 'false');
    mobileDrawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  if (mobileToggle) {
    mobileToggle.addEventListener('click', (e) => {
      e.preventDefault();
      const isOpen = mobileToggle.getAttribute('aria-expanded') === 'true';
      if (isOpen) closeMobileMenu();
      else openMobileMenu();
    });
  }

  if (mobileClose) mobileClose.addEventListener('click', closeMobileMenu);
  if (mobileOverlay) mobileOverlay.addEventListener('click', closeMobileMenu);

  mobileLinks.forEach((link) => {
    link.addEventListener('click', closeMobileMenu);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mobileDrawer && !mobileDrawer.classList.contains('opacity-0')) {
      closeMobileMenu();
    }
  });

  // Initialize client-side route tracking for History API navigation
  initRouteTracking();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initNavigation);
} else {
  initNavigation();
}
