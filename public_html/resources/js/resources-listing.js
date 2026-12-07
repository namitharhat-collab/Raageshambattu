/**
 * Public Resource Listing Filter Controller
 */
function initResourcesListingFilters() {
  const bar = document.getElementById('resources-filter-bar');
  const cards = Array.from(document.querySelectorAll('.resource-card'));
  if (!bar || !cards.length) return;

  bar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-res-filter]');
    if (!btn) return;
    const filter = btn.getAttribute('data-res-filter') || 'all';

    bar.querySelectorAll('[data-res-filter]').forEach((b) => {
      const isActive = b === btn;
      b.classList.toggle('bg-[#102A56]', isActive);
      b.classList.toggle('text-white', isActive);
      b.classList.toggle('border-[#102A56]', isActive);
      b.classList.toggle('bg-white', !isActive);
      b.classList.toggle('text-[#102A56]', !isActive);
    });

    cards.forEach((card) => {
      if (filter === 'all') {
        card.classList.remove('hidden');
        return;
      }
      const [kind, val] = filter.split(':');
      const cardCat = card.getAttribute('data-category') || '';
      const cardType = card.getAttribute('data-type') || '';
      const match = kind === 'type' ? cardType === val : cardCat === val;
      card.classList.toggle('hidden', !match);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initResourcesListingFilters);
} else {
  initResourcesListingFilters();
}
