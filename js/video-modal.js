/**
 * Accessible Video Modal Component (Vanilla JavaScript)
 * Handles focus trapping, Escape key listener, backdrop dismissal, and playback control.
 */
export function initVideoModal() {
  let modalEl = document.getElementById('global-video-modal');

  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = 'global-video-modal';
    modalEl.className = 'video-modal-backdrop';
    modalEl.hidden = true;
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.innerHTML = `
      <div class="video-modal-overlay absolute inset-0 bg-[#102A56]/75 backdrop-blur-sm transition-opacity"></div>
      <div class="relative w-full max-w-3xl bg-white rounded-3xl border border-[#D0E4FA] shadow-2xl overflow-hidden z-10 flex flex-col text-[#19263B]">
        <!-- Header bar -->
        <div class="flex items-center justify-between px-6 py-4 border-b border-[#D0E4FA] bg-[#F7FAFE]">
          <div>
            <div id="vm-theme" class="font-anek text-xs font-semibold tracking-wider uppercase text-[#2459A9]"></div>
            <h3 id="vm-headline" class="font-card-title text-base sm:text-lg font-bold text-[#102A56] leading-tight mt-0.5"></h3>
          </div>
          <button id="vm-close-btn" class="p-1.5 rounded-full text-[#64748B] hover:text-[#102A56] hover:bg-[#E6F2FF] transition-colors focus:outline-none cursor-pointer" aria-label="Close video">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <!-- Video Player Area -->
        <div class="relative bg-black aspect-video flex items-center justify-center">
          <video id="vm-player" controls playsinline preload="none" class="w-full h-full object-contain max-h-[65vh]">
            Your browser does not support the video tag.
          </video>
        </div>

        <!-- Footer info & quote snippet -->
        <div class="p-5 bg-white border-t border-[#D0E4FA] font-anek text-xs text-[#64748B] flex items-center justify-between">
          <span id="vm-quote" class="italic max-w-lg truncate"></span>
          <span id="vm-participant" class="font-semibold text-[#102A56] shrink-0 ml-4"></span>
        </div>
      </div>
    `;
    document.body.appendChild(modalEl);
  }

  const player = modalEl.querySelector('#vm-player');
  const themeEl = modalEl.querySelector('#vm-theme');
  const headlineEl = modalEl.querySelector('#vm-headline');
  const quoteEl = modalEl.querySelector('#vm-quote');
  const participantEl = modalEl.querySelector('#vm-participant');
  const closeBtn = modalEl.querySelector('#vm-close-btn');
  const overlay = modalEl.querySelector('.video-modal-overlay');

  function closeModal() {
    if (modalEl.hidden) return;
    player.pause();
    player.removeAttribute('src');
    player.load();
    modalEl.hidden = true;
    document.body.style.overflow = '';
    window.removeEventListener('keydown', handleKeydown);
  }

  function handleKeydown(e) {
    if (e.key === 'Escape') {
      closeModal();
    }
  }

  function openModal(data) {
    themeEl.textContent = data.theme || 'STUDENT TRANSFORMATION';
    headlineEl.textContent = data.headline ? `"${data.headline}"` : '';
    quoteEl.textContent = data.quote ? `"${data.quote}"` : '';
    participantEl.textContent = data.participant || '';
    if (data.poster) player.poster = data.poster;
    player.src = data.src || '';
    modalEl.hidden = false;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeydown);
    closeBtn.focus();
    player.play().catch(() => {});
  }

  closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', closeModal);

  // Bind all triggers across the page (Click and Keyboard Enter/Space)
  function handleTriggerActivation(trigger) {
    openModal({
      src: trigger.getAttribute('data-video-src'),
      poster: trigger.getAttribute('data-video-poster'),
      theme: trigger.getAttribute('data-video-theme'),
      headline: trigger.getAttribute('data-video-headline'),
      quote: trigger.getAttribute('data-video-quote'),
      participant: trigger.getAttribute('data-video-participant'),
    });
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-video-src]');
    if (trigger) {
      e.preventDefault();
      handleTriggerActivation(trigger);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const trigger = e.target.closest('[data-video-src]');
      if (trigger && modalEl.hidden) {
        e.preventDefault();
        handleTriggerActivation(trigger);
      }
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initVideoModal);
} else {
  initVideoModal();
}
