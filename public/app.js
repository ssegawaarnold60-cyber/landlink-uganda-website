let propertyCards = [...document.querySelectorAll('.property-card')];
const originalDemoCards = propertyCards.map(card => card.outerHTML);
const api = async (path, options = {}) => {
  const response = await fetch(path, { credentials: 'same-origin', ...options, headers: { ...(options.body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
};
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function loadLiveProperties() {
  try {
    const data = await api('/api/properties');
    const grid = document.getElementById('propertyGrid');
    if (!data.properties.length) return;
    grid.innerHTML = data.properties.map(p => {
      const image = p.images?.[0] || 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=900&q=80';
      return `<article class="property-card" data-location="${escapeHtml(p.district)}" data-type="${escapeHtml(p.property_type)}" data-price="${p.price_ugx}" data-size="${escapeHtml(p.plot_size)}" data-title="${escapeHtml(p.title)}" data-description="${escapeHtml(p.description)}" data-image="${image}" data-id="${p.id}">
        <div class="property-image"><img src="${image}" alt="${escapeHtml(p.title)}"><span class="property-tag">${escapeHtml(p.property_type)}</span><button class="save-button" aria-label="Save property">♡</button></div>
        <div class="property-info"><div class="property-location">⌖ ${escapeHtml(p.location)}, ${escapeHtml(p.district)}</div><h3>${escapeHtml(p.title)}</h3><div class="property-meta"><span>▦ ${escapeHtml(p.plot_size)}</span><span>◇ Land</span></div><div class="property-bottom"><strong>UGX ${Number(p.price_ugx).toLocaleString('en-US')}</strong><button class="details-button" data-details>View details →</button></div></div></article>`;
    }).join('');
    propertyCards = [...grid.querySelectorAll('.property-card')];
    document.querySelector('.demo-label')?.remove();
    document.querySelector('.demo-disclaimer')?.remove();
    resultsCount.textContent = `Showing ${propertyCards.length} approved properties`;
    bindPropertyActions();
    applyFilters();
  } catch (error) { console.info('Live listings are not configured yet; showing preview listings.', error.message); }
}
function bindPropertyActions() {
  document.querySelectorAll('.save-button').forEach(button => button.addEventListener('click', () => {
    button.classList.toggle('saved'); button.textContent = button.classList.contains('saved') ? '♥' : '♡';
  }));
  document.querySelectorAll('[data-details]').forEach(button => button.addEventListener('click', () => {
    const card = button.closest('.property-card');
    document.getElementById('modalImage').src = card.dataset.image;
    document.getElementById('modalTitle').textContent = card.dataset.title;
    document.getElementById('modalLocation').textContent = `⌖ ${card.dataset.location}, Uganda`;
    document.getElementById('modalPrice').textContent = money(card.dataset.price);
    document.getElementById('modalDescription').textContent = card.dataset.description;
    document.getElementById('modalSize').textContent = `Plot size: ${card.dataset.size} · Type: ${card.dataset.type}`;
    const content = document.querySelector('.modal-content');
    let form = document.getElementById('propertyInquiryForm');
    if (form) form.remove();
    form = document.createElement('form'); form.id = 'propertyInquiryForm';
    form.innerHTML = `<h3>Enquire about this property</h3><label>Your name<input name="customer_name" required maxlength="120"></label><label>Email (optional)<input name="email" type="email"></label><label>Phone number<input name="phone" required maxlength="40"></label><label>Message<textarea name="message" required minlength="5" maxlength="2000">I would like more information about this property.</textarea></label><button class="button" type="submit">Send enquiry</button><p id="inquiryStatus" role="status"></p>`;
    content.append(form);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const submit = form.querySelector('button'); submit.disabled = true;
      try {
        await api('/api/inquiries', { method:'POST', body: JSON.stringify({ property_id: card.dataset.id, ...Object.fromEntries(new FormData(form)) }) });
        form.querySelector('#inquiryStatus').textContent = 'Your enquiry has been sent to LANDLINK. The broker will follow up.';
        form.reset();
      } catch (error) { form.querySelector('#inquiryStatus').textContent = error.message; }
      finally { submit.disabled = false; }
    });
    modal.showModal();
  }));
}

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

bindPropertyActions();
loadLiveProperties();
