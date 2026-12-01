const propertyCards = [...document.querySelectorAll('.property-card')];
const searchForm = document.getElementById('searchForm');
const locationFilter = document.getElementById('locationFilter');
const typeFilter = document.getElementById('typeFilter');
const priceFilter = document.getElementById('priceFilter');
const resultsCount = document.getElementById('resultsCount');
const emptyState = document.getElementById('emptyState');

function applyFilters(event) {
  if (event) event.preventDefault();
  const location = locationFilter.value;
  const type = typeFilter.value;
  const maxPrice = Number(priceFilter.value || 0);
  let visible = 0;
  propertyCards.forEach(card => {
    const matches = (!location || card.dataset.location === location)
      && (!type || card.dataset.type === type)
      && (!maxPrice || Number(card.dataset.price) <= maxPrice);
    card.hidden = !matches;
    if (matches) visible++;
  });
  resultsCount.textContent = `Showing ${visible} of ${propertyCards.length} sample listings`;
  emptyState.hidden = visible !== 0;
}
searchForm.addEventListener('submit', applyFilters);
[locationFilter, typeFilter, priceFilter].forEach(select => select.addEventListener('change', applyFilters));
document.getElementById('resetFilters').addEventListener('click', () => {
  locationFilter.value = '';
  typeFilter.value = '';
  priceFilter.value = '';
  applyFilters();
});

document.querySelectorAll('.save-button').forEach(button => {
  button.addEventListener('click', () => {
    button.classList.toggle('saved');
    button.textContent = button.classList.contains('saved') ? '♥' : '♡';
  });
});

const modal = document.getElementById('detailsModal');
const money = amount => `UGX ${Number(amount).toLocaleString('en-US')}`;
document.querySelectorAll('[data-details]').forEach(button => {
  button.addEventListener('click', () => {
    const card = button.closest('.property-card');
    document.getElementById('modalImage').src = card.dataset.image;
    document.getElementById('modalTitle').textContent = card.dataset.title;
    document.getElementById('modalLocation').textContent = `⌖ ${card.dataset.location}, Uganda`;
    document.getElementById('modalPrice').textContent = money(card.dataset.price);
    document.getElementById('modalDescription').textContent = card.dataset.description;
    document.getElementById('modalSize').textContent = `Plot size: ${card.dataset.size} · Type: ${card.dataset.type}`;
    modal.showModal();
  });
});
document.getElementById('modalClose').addEventListener('click', () => modal.close());
modal.addEventListener('click', event => { if (event.target === modal) modal.close(); });

const menuToggle = document.getElementById('menuToggle');
const mainNav = document.getElementById('mainNav');
menuToggle.addEventListener('click', () => {
  const open = mainNav.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.textContent = open ? '×' : '☰';
});
mainNav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
  mainNav.classList.remove('open');
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.textContent = '☰';
}));
document.getElementById('year').textContent = new Date().getFullYear();
