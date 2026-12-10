// =========================================================
// YORKIDE — categories.js (Layout style référence + Bleu Navy)
// =========================================================

(function () {
  const rawCats = typeof YORKIDE_CATEGORIES !== "undefined" ? YORKIDE_CATEGORIES : [];
  const allProds = typeof YORKIDE_PRODUCTS !== "undefined" ? YORKIDE_PRODUCTS : [];

  const sidebarCats = rawCats.filter((c) => c.name !== "Tout");
  let activeCatName = sidebarCats[0] ? sidebarCats[0].name : "En vedette";
  window.activeCatName = activeCatName;

  function updateCartBadge() {
    const cart = JSON.parse(localStorage.getItem("yorkideCart")) || [];
    const total = cart.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
    const badge = document.getElementById("navCartCount");
    if (badge) badge.textContent = total;
  }

  window.selectMainCategory = function (catName) {
    activeCatName = catName;
    window.activeCatName = activeCatName;
    renderSidebar();
    renderCircleSubCategories();
  };

  window.goToFilteredHome = function (catName, subName = "") {
    const query = new URLSearchParams();
    if (catName && catName !== "En vedette") query.set("cat", catName);
    if (subName) query.set("sub", subName);
    const qs = query.toString();
    window.location.href = qs ? `index.html?${qs}` : "index.html";
  };

  function renderSidebar() {
    const sidebar = document.getElementById("categorySidebar");
    if (!sidebar) return;

    sidebar.innerHTML = sidebarCats
      .map(
        (cat) => `
        <button
          type="button"
          class="cat-side-btn ${cat.name === activeCatName ? "active" : ""}"
          onclick="selectMainCategory('${cat.name.replace(/'/g, "\\'")}')"
        >
          ${ykEsc(cat.name)}
        </button>`
      )
      .join("");
  }

  function buildSubCardsForCategory(catObj) {
    const subs = catObj && Array.isArray(catObj.subCategories) ? catObj.subCategories : [];

    const voirToutCard = `
      <div class="circle-sub-card" onclick="goToFilteredHome('${catObj.name.replace(/'/g, "\\'")}', '')">
        <div class="circle-img-wrap">
          <div class="circle-all-icon">
            <span></span><span></span><span></span><span></span>
          </div>
        </div>
        <span class="circle-sub-label">Voir tout</span>
      </div>`;

    const subCards = subs
      .map((sub, idx) => {
        let badgeHtml = "";
        if (idx === 1) {
          badgeHtml = `<span class="sub-pill-tag offres"><i class="fa-solid fa-bolt"></i> Offres</span>`;
        } else if (idx === 2 || idx === 3) {
          badgeHtml = `<span class="sub-pill-tag hot"><i class="fa-solid fa-fire"></i> HOT</span>`;
        }

        return `
          <div class="circle-sub-card" onclick="goToFilteredHome('${catObj.name.replace(/'/g, "\\'")}', '${sub.name.replace(/'/g, "\\'")}')">
            <div class="circle-img-wrap">
              <img src="${ykEsc(sub.img)}" alt="${ykEsc(sub.name)}" class="circle-sub-img">
              ${badgeHtml}
            </div>
            <span class="circle-sub-label">${ykEsc(sub.name)}</span>
          </div>`;
      })
      .join("");

    return voirToutCard + subCards;
  }

  function renderCircleSubCategories() {
    const grid = document.getElementById("subCategoriesGrid");
    const heading = document.getElementById("activeCategoryTitle");
    if (!grid) return;

    const catObj = sidebarCats.find((c) => c.name === activeCatName) || sidebarCats[0];
    if (!catObj) return;

    if (heading) {
      heading.textContent =
        catObj.name === "En vedette" ? "Acheter par catégorie" : catObj.name;
    }

    grid.innerHTML = buildSubCardsForCategory(catObj);
  }

  const searchInput = document.getElementById("categorySearchInput");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      const term = e.target.value.trim().toLowerCase();
      const grid = document.getElementById("subCategoriesGrid");
      const heading = document.getElementById("activeCategoryTitle");
      if (!grid) return;

      if (!term) {
        renderCircleSubCategories();
        return;
      }

      if (heading) heading.textContent = "Résultats de recherche";

      const matchedProds = allProds.filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          (p.category && p.category.toLowerCase().includes(term)) ||
          (p.subCategory && p.subCategory.toLowerCase().includes(term))
      );

      if (matchedProds.length === 0) {
        grid.innerHTML = `<div style="grid-column:1/-1;font-size:12px;color:#64748b;padding:12px 4px;">Aucun résultat trouvé.</div>`;
        return;
      }

      grid.innerHTML = matchedProds
        .map(
          (p) => `
          <div class="circle-sub-card" onclick="window.location.href='produit.html?id=${encodeURIComponent(p.id)}'">
            <div class="circle-img-wrap">
              <img src="${ykEsc(p.img)}" alt="${ykEsc(p.title)}" class="circle-sub-img">
            </div>
            <span class="circle-sub-label">${ykEsc(p.title)}</span>
          </div>`
        )
        .join("");
    });
  }

  updateCartBadge();
  renderSidebar();
  renderCircleSubCategories();
})();