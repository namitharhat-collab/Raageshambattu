/**
 * Programs Page Category Filter Controller (Vanilla JavaScript)
 * Handles interactive category filtering, tab active styling, card visibility,
 * count indicator, and featured program section toggle.
 */

export function initProgramFilters() {
  const tabs = document.querySelectorAll('[data-category-tab]');
  const countEl = document.getElementById('programs-count');
  const cards = document.querySelectorAll('[data-program-card]');
  const featuredSection = document.getElementById('featured-program-section');

  if (!tabs.length || !cards.length) return;

  function filterCategory(selectedCat) {
    let visibleCount = 0;
    const gridEl = document.getElementById('programs-grid');
    if (gridEl) gridEl.classList.add('is-revealed');

    cards.forEach((card) => {
      const cats = (card.getAttribute('data-categories') || '').split(',').map((c) => c.trim());
      const shouldShow = selectedCat === 'All Programs' || cats.includes(selectedCat);

      if (shouldShow) {
        card.style.display = '';
        visibleCount++;
      } else {
        card.style.display = 'none';
      }
    });

    // Update count display
    if (countEl) {
      countEl.textContent = `Showing ${visibleCount} of ${cards.length} programs`;
    }

    // Toggle featured section: only show if All Programs or Manifestation
    if (featuredSection) {
      if (selectedCat === 'All Programs' || selectedCat === 'Manifestation') {
        featuredSection.style.display = '';
      } else {
        featuredSection.style.display = 'none';
      }
    }

    // Update active tab styles
    tabs.forEach((tab) => {
      const tabCat = tab.getAttribute('data-category-tab');
      const badge = tab.querySelector('.cat-badge');

      if (tabCat === selectedCat) {
        tab.className =
          'font-anek text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl transition-all duration-200 whitespace-nowrap cursor-pointer flex items-center gap-2 bg-[#102A56] text-white shadow-md shadow-[#102A56]/15';
        if (badge) {
          badge.className = 'cat-badge text-[11px] px-1.5 py-0.5 rounded-md font-mono bg-[#70BDFF]/30 text-[#70BDFF]';
        }
      } else {
        tab.className =
          'font-anek text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl transition-all duration-200 whitespace-nowrap cursor-pointer flex items-center gap-2 bg-white text-[#64748B] hover:text-[#102A56] hover:bg-[#E6F2FF] border border-[#D0E4FA]';
        if (badge) {
          badge.className = 'cat-badge text-[11px] px-1.5 py-0.5 rounded-md font-mono bg-[#E6F2FF] text-[#2459A9]';
        }
      }
    });
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      const cat = tab.getAttribute('data-category-tab');
      if (cat) filterCategory(cat);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initProgramFilters);
} else {
  initProgramFilters();
}
