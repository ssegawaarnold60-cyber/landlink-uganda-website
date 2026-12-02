const sb = window.landlink;
const { esc, money, image } = window.landlinkHelpers;
let propertyCards = [];
const grid = document.getElementById("propertyGrid");
const resultsCount = document.getElementById("resultsCount");
const emptyState = document.getElementById("emptyState");
const modal = document.getElementById("detailsModal");

async function loadLiveProperties() {
  try {
    const { data, error } = await sb.from("properties")
      .select("id,title,description,district,location,price_ugx,plot_size,property_type,land_type,land_size_sqm,photo_urls,broker_id,brokers!inner(business_name,status,contact_phone,public_email)")
      .eq("status", "approved").eq("brokers.status", "approved").order("created_at", { ascending: false });
    if (error) throw error;
    const properties = data || [];
    grid.innerHTML = properties.map(p => {
      const type = p.property_type || p.land_type || "Land";
      const size = p.plot_size || (p.land_size_sqm ? p.land_size_sqm + " m²" : "Contact broker");
      const firstImage = image(p.photo_urls?.[0]);
      return `<article class="property-card" data-id="${esc(p.id)}" data-location="${esc(p.district)}" data-type="${esc(type)}" data-price="${Number(p.price_ugx)}" data-size="${esc(size)}" data-title="${esc(p.title)}" data-description="${esc(p.description || "")}" data-image="${esc(firstImage)}">
        <div class="property-image"><img src="${esc(firstImage)}" alt="${esc(p.title)}"><span class="property-tag">${esc(type)}</span></div>
        <div class="property-info"><div class="property-location">⌖ ${esc(p.location)}, ${esc(p.district)}</div><h3>${esc(p.title)}</h3>
        <div class="property-meta"><span>▦ ${esc(size)}</span><span>◇ Land</span></div>
        <div class="property-bottom"><strong>${money(p.price_ugx)}</strong><button class="details-button" data-details>View details →</button></div></div></article>`;
    }).join("");
    propertyCards = [...grid.querySelectorAll(".property-card")];
    resultsCount.textContent = `Showing ${propertyCards.length} approved properties`;
    emptyState.hidden = propertyCards.length > 0;
    document.querySelector(".demo-label")?.remove();
    document.querySelector(".demo-disclaimer")?.remove();
    bindPropertyActions();
    applyFilters();
  } catch (error) {
    console.error("Could not load LANDLINK properties:", error);
    resultsCount.textContent = "Property listings are temporarily unavailable.";
    emptyState.hidden = false;
  }
}
function bindPropertyActions() {
  document.querySelectorAll("[data-details]").forEach(button => button.addEventListener("click", () => {
    const card = button.closest(".property-card");
    document.getElementById("modalImage").src = card.dataset.image;
    document.getElementById("modalTitle").textContent = card.dataset.title;
    document.getElementById("modalLocation").textContent = `⌖ ${card.dataset.location}, Uganda`;
    document.getElementById("modalPrice").textContent = money(card.dataset.price);
    document.getElementById("modalDescription").textContent = card.dataset.description;
    document.getElementById("modalSize").textContent = `Plot size: ${card.dataset.size} · Type: ${card.dataset.type}`;
    const content = document.querySelector(".modal-content");
    let form = document.getElementById("propertyInquiryForm");
    if (form) form.remove();
    form = document.createElement("form"); form.id = "propertyInquiryForm";
    form.innerHTML = `<h3>Enquire about this property</h3>
      <label>Your name<input name="customer_name" required maxlength="120"></label>
      <label>Email (optional)<input name="customer_email" type="email" maxlength="254"></label>
      <label>Phone number<input name="customer_phone" required maxlength="40"></label>
      <label>Message<textarea name="message" required minlength="5" maxlength="2000">I would like more information about this property.</textarea></label>
      <button class="button" type="submit">Send enquiry</button><p id="inquiryStatus" role="status"></p>`;
    content.append(form);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const submit = form.querySelector("button"); submit.disabled = true;
      try {
        const v = Object.fromEntries(new FormData(form));
        const { error } = await sb.from("inquiries").insert({
          property_id: card.dataset.id, customer_name: v.customer_name.trim(),
          customer_phone: v.customer_phone.trim(), customer_email: v.customer_email.trim() || null,
          message: v.message.trim(), status: "new"
        });
        if (error) throw error;
        form.querySelector("#inquiryStatus").textContent = "Your enquiry has been sent to the responsible broker.";
        form.reset();
      } catch (error) { form.querySelector("#inquiryStatus").textContent = error.message || "Could not send your enquiry."; }
      finally { submit.disabled = false; }
    });
    modal.showModal();
  }));
}
const searchForm = document.getElementById("searchForm");
const locationFilter = document.getElementById("locationFilter");
const typeFilter = document.getElementById("typeFilter");
const priceFilter = document.getElementById("priceFilter");
function applyFilters(event) {
  if (event) event.preventDefault();
  const location = locationFilter.value, type = typeFilter.value, maxPrice = Number(priceFilter.value || 0);
  let visible = 0;
  propertyCards.forEach(card => {
    const matches = (!location || card.dataset.location.toLowerCase() === location.toLowerCase())
      && (!type || card.dataset.type.toLowerCase() === type.toLowerCase())
      && (!maxPrice || Number(card.dataset.price) <= maxPrice);
    card.hidden = !matches; if (matches) visible++;
  });
  resultsCount.textContent = `Showing ${visible} of ${propertyCards.length} approved properties`;
  emptyState.hidden = visible !== 0;
}
searchForm.addEventListener("submit", applyFilters);
[locationFilter,typeFilter,priceFilter].forEach(select => select.addEventListener("change", applyFilters));
document.getElementById("resetFilters").addEventListener("click", () => {
  locationFilter.value = ""; typeFilter.value = ""; priceFilter.value = ""; applyFilters();
});
const menuToggle = document.getElementById("menuToggle"), mainNav = document.getElementById("mainNav");
menuToggle.addEventListener("click", () => {
  const open = mainNav.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(open)); menuToggle.textContent = open ? "×" : "☰";
});
mainNav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  mainNav.classList.remove("open"); menuToggle.setAttribute("aria-expanded", "false"); menuToggle.textContent = "☰";
}));
document.getElementById("modalClose").addEventListener("click", () => modal.close());
modal.addEventListener("click", event => { if (event.target === modal) modal.close(); });
document.getElementById("year").textContent = new Date().getFullYear();
loadLiveProperties();