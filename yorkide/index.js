// =========================================================
// YORKIDE — index.js (Style vidéo + Bleu Navy + Détail & Gros)
// =========================================================

(function () {
  const HTG_RATE = 132;
  const products = typeof YORKIDE_PRODUCTS !== "undefined" ? YORKIDE_PRODUCTS : [];
  const categories = typeof YORKIDE_CATEGORIES !== "undefined" ? YORKIDE_CATEGORIES : [];

  localStorage.setItem("yorkideCatalog", JSON.stringify(products));

  const params = new URLSearchParams(window.location.search);
  let activeCat = params.get("cat") || "Tout";
  let activeSub = params.get("sub") || "";
  let displayMode = localStorage.getItem("yorkideMarketMode") || "retail";

  function formatMoney(usdVal) {
    const currency = localStorage.getItem("yorkideCurrency") || "Gourdes";
    const num = Number(usdVal) || 0;
    if (currency === "Gourdes") {
      return `${Math.round(num * HTG_RATE).toLocaleString("fr-FR")} HTG`;
    }
    return `$${num.toFixed(2)}`;
  }

  function hasVariants(prod) {
    const cLen = Array.isArray(prod.colors) ? prod.colors.length : 0;
    const sLen = Array.isArray(prod.sizes) ? prod.sizes.length : 0;
    const fLen = Array.isArray(prod.formats) ? prod.formats.length : 0;
    return Boolean(prod.hasVariants) || cLen > 1 || sLen > 1 || fLen > 1;
  }

  function getFirstWholesaleTier(prod) {
    if (Array.isArray(prod.wholesaleTiers) && prod.wholesaleTiers.length > 0) {
      return prod.wholesaleTiers[0];
    }
    return {
      minQty: prod.wholesaleThreshold || 4,
      unitUsd: Number(((Number(prod.priceUsd) || 0) * 0.78).toFixed(2)),
      name: "Gros"
    };
  }

  window.setDisplayMode = function (mode) {
    displayMode = mode === "wholesale" ? "wholesale" : "retail";
    localStorage.setItem("yorkideMarketMode", displayMode);
    document.getElementById("btnRetailMode").classList.toggle("active", displayMode === "retail");
    document.getElementById("btnWholesaleMode").classList.toggle("active", displayMode === "wholesale");
    renderProducts(document.getElementById("searchInput").value || "");
  };

  window.selectMainTab = function (catName, btnEl) {
    activeCat = catName;
    activeSub = "";
    document.querySelectorAll(".main-cat-tab").forEach((b) => b.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    renderSubStrip();
    renderProducts(document.getElementById("searchInput").value || "");
  };

  window.selectSubItem = function (subName) {
    activeSub = activeSub === subName ? "" : subName;
    renderSubStrip();
    renderProducts(document.getElementById("searchInput").value || "");
  };

  window.openProductPage = function (prodId) {
    window.location.href = `produit.html?id=${encodeURIComponent(prodId)}&mode=${encodeURIComponent(displayMode)}`;
  };

  window.handleQuickAdd = function (event, prodId) {
    if (event) event.stopPropagation();
    const prod = products.find((p) => String(p.id) === String(prodId));
    if (!prod) return;

    // Si pwodwi a gen plizyè varyant -> voye sou produit.html pou l chwazi
    if (hasVariants(prod)) {
      window.location.href = `produit.html?id=${encodeURIComponent(prod.id)}&mode=${encodeURIComponent(displayMode)}&requireVariant=1`;
      return;
    }

    const isWholesale = displayMode === "wholesale";
    const tier = getFirstWholesaleTier(prod);
    const unitUsd = isWholesale ? Number(tier.unitUsd) : Number(prod.priceUsd) || 0;
    const qty = isWholesale ? Number(tier.minQty) || 1 : 1;

    const cart = JSON.parse(localStorage.getItem("yorkideCart")) || [];
    const titleLabel = isWholesale ? `${ykEsc(prod.title)} [${ykEsc(tier.name)}]` : prod.title;
    const existing = cart.findIndex((i) => i.title === titleLabel);

    if (existing >= 0) {
      cart[existing].qty += qty;
      cart[existing].selected = true;
      cart[existing].pid = prod.id;
      delete cart[existing].priceHtg;
    } else {
      cart.unshift({
        id: `${prod.id}-${displayMode}`,
        pid: prod.id,
        title: titleLabel,
        priceUsd: unitUsd,
        wasPriceUsd: !isWholesale ? Number(prod.oldPriceUsd) || 0 : 0,
        discount: isWholesale ? "GROS" : "",
        stockBadge: "",
        localWarehouse: true,
        qty,
        selected: true,
        img: prod.img,
        url: `produit.html?id=${encodeURIComponent(prod.id)}`
      });
    }

    localStorage.setItem("yorkideCart", JSON.stringify(cart));
    updateCartBadge();
    showToast("Ajouté au panier");
  };

  function updateCartBadge() {
    const cart = JSON.parse(localStorage.getItem("yorkideCart")) || [];
    const total = cart.reduce((s, i) => s + (Number(i.qty) || 1), 0);
    const badge = document.getElementById("navCartCount");
    if (badge) badge.textContent = total;
  }

  function renderMainTabs() {
    const wrap = document.getElementById("categoryTabs");
    if (!wrap) return;

    const baseTabs = ["Tout"];
    categories.forEach((c) => {
      if (c.name !== "Tout" && !baseTabs.includes(c.name)) {
        baseTabs.push(c.name);
      }
    });

    wrap.innerHTML = baseTabs
      .map(
        (name) =>
          `<button type="button" class="main-cat-tab ${activeCat === name ? "active" : ""}" onclick="selectMainTab('${name.replace(/'/g, "\\'")}', this)">${ykEsc(name)}</button>`
      )
      .join("");
  }

  function renderSubStrip() {
    const strip = document.getElementById("subCategoriesStrip");
    if (!strip) return;

    const catObj = categories.find((c) => c.name === activeCat);
    const subs = catObj && Array.isArray(catObj.subCategories) ? catObj.subCategories : [];

    if (subs.length === 0) {
      strip.innerHTML = "";
      return;
    }

    const allChip = `
      <div class="circle-sub-item ${!activeSub ? "active" : ""}" onclick="selectSubItem('')">
        <div class="circle-all-box"><span></span><span></span><span></span><span></span></div>
        <span class="circle-sub-name">Tout</span>
      </div>`;

    const subChips = subs
      .map(
        (sub) => `
        <div class="circle-sub-item ${activeSub === sub.name ? "active" : ""}" onclick="selectSubItem('${sub.name.replace(/'/g, "\\'")}')">
          <img src="${ykEsc(sub.img)}" alt="${ykEsc(sub.name)}" class="circle-sub-thumb">
          <span class="circle-sub-name">${ykEsc(sub.name)}</span>
        </div>`
      )
      .join("");

    strip.innerHTML = allChip + subChips;
  }

  function renderProducts(searchTerm = "") {
    const grid = document.getElementById("productsGrid");
    if (!grid) return;

    const q = searchTerm.trim().toLowerCase();
    const isWholesale = displayMode === "wholesale";

    const filtered = products.filter((p) => {
      const okCat = activeCat === "Tout" || activeCat === "En vedette" || p.category === activeCat;
      const okSub = !activeSub || p.subCategory === activeSub;
      const okSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.subCategory && p.subCategory.toLowerCase().includes(q));
      return okCat && okSub && okSearch;
    });

    if (filtered.length === 0) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:#64748b;font-size:13px;">Aucun produit trouvé.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((p) => {
        const tier = getFirstWholesaleTier(p);
        const shownUsd = isWholesale ? Number(tier.unitUsd) : Number(p.priceUsd) || 0;
        const oldUsd = Number(p.oldPriceUsd) || 0;

        return `
          <article class="product-card">
            <img src="${ykEsc(p.img)}" alt="${ykEsc(p.title)}" class="product-img" onclick="openProductPage('${p.id}')">
            <div class="product-body">
              ${isWholesale ? `<span class="tier-tag">Dès ${tier.minQty} pcs · ${ykEsc(tier.name)}</span>` : ""}
              <h2 class="product-title" onclick="openProductPage('${p.id}')">${ykEsc(p.title)}</h2>
              <div class="price-cart-row">
                <div class="price-group">
                  <strong class="price-main">${formatMoney(shownUsd)}</strong>
                  ${!isWholesale && oldUsd > 0 ? `<span class="price-strike">${formatMoney(oldUsd)}</span>` : ""}
                </div>
                <button type="button" class="quick-cart-btn" title="Ajouter au panier" onclick="handleQuickAdd(event, '${p.id}')">
                  <i class="fa-solid fa-cart-plus"></i>
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function showToast(msg) {
    const el = document.getElementById("toastBox");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__idxToast);
    window.__idxToast = setTimeout(() => el.classList.remove("show"), 2000);
  }

  document.getElementById("searchInput").addEventListener("input", (e) => renderProducts(e.target.value));
  document.getElementById("btnRetailMode").classList.toggle("active", displayMode === "retail");
  document.getElementById("btnWholesaleMode").classList.toggle("active", displayMode === "wholesale");

  renderMainTabs();
  renderSubStrip();
  updateCartBadge();
  renderProducts();
})();