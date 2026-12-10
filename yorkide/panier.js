// =========================================================
// YORKIDE — panier.js
// - Li & retire pwen dirèkteman nan kont "Vous" la an tan reyèl
// - Règ pwen : 3-5% lè gen koupon / 10-15% lè pa gen koupon
// - Sipòte koupon ki soti nan Tiraj / Vous (ex: YORKIDE10 -10%)
// - Peze "Valider la commande" -> voye dirèkteman nan checkout.html
// =========================================================

(function () {
  const CHECKOUT_PAGE_URL = "checkout.html";
  const HTG_PER_POINT = 0.5; // 1 pwen = 0,50 HTG
  const HTG_PER_USD = 132;
  let activeCategoryFilter = "Toutes";

  // Eta ti onglet (chwa fèt pa kliyan an, pa gen chwa otomatik)
  let pendingSheetProduct = null;
  let chosenSize = null;
  let chosenColor = null;
  let chosenNumber = null;

  // Sesyon pwen ki retire nan kont Vous la pandan kliyan an sou panye a
  let reservedPointsInSession = 0;

  const DEFAULT_COUPONS = [
    {
      code: "YORKIDE300",
      minSubtotalHtg: 3000,
      discountHtg: 300,
      label: "300 HTG de réduction dès 3 000 HTG d'achat"
    },
    {
      code: "YORKIDE10",
      minSubtotalHtg: 0,
      discount_type: "percent",
      discount_value: 10,
      label: "10% de réduction (Tirage Yorkide)"
    }
  ];

  function showToast(msg) {
    const el = document.getElementById("cartToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__crtToast);
    window.__crtToast = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function getCart() {
    const raw = JSON.parse(localStorage.getItem("yorkideCart") || localStorage.getItem("yorkide_cart") || "null");
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((it, i) => ({
        ...it,
        id: it.id || `item-${i}`,
        category: it.category || "Général",
        qty: Math.max(1, Number(it.qty) || 1),
        selected: it.selected !== false
      }));
    }
    return [];
  }

  function saveCart(items) {
    localStorage.setItem("yorkideCart", JSON.stringify(items));
    localStorage.setItem("yorkide_cart", JSON.stringify(items));
  }

  // Li pwen reyèl ki nan kont "Vous" la (senkronize ak tiraj.js & vous.js)
  function readStoredVousPoints() {
    const keys = ["yorkide_loyalty_points", "yorkide_user_points", "yorkidePoints"];
    const values = [];

    keys.forEach((k) => {
      const raw = localStorage.getItem(k);
      if (raw !== null && raw !== "") {
        const num = Number(raw);
        if (!Number.isNaN(num) && num >= 0) values.push(Math.floor(num));
      }
    });

    try {
      const u = JSON.parse(localStorage.getItem("yorkide_current_user") || localStorage.getItem("yorkideCurrentUser") || "null");
      if (u && typeof u.points === "number" && u.points >= 0) {
        values.push(Math.floor(u.points));
      }
    } catch (_) {}

    if (values.length === 0) return 0;
    // Si tout kle yo deja senkronize, yo gen menm valè ; sinon pran premye kle aktif la
    const primary = localStorage.getItem("yorkide_loyalty_points");
    if (primary !== null && !Number.isNaN(Number(primary))) {
      return Math.max(0, Math.floor(Number(primary)));
    }
    return Math.max(0, values[0]);
  }

  // Ekri nouvo balans pwen an nan kont "Vous" la pou li diminye/ogmante dirèkteman
  function writeStoredVousPoints(nextPts) {
    const clean = Math.max(0, Math.floor(Number(nextPts) || 0));
    localStorage.setItem("yorkide_loyalty_points", String(clean));
    localStorage.setItem("yorkide_user_points", String(clean));
    localStorage.setItem("yorkidePoints", String(clean));

    try {
      const u1 = JSON.parse(localStorage.getItem("yorkide_current_user") || "null");
      if (u1) {
        u1.points = clean;
        localStorage.setItem("yorkide_current_user", JSON.stringify(u1));
      }
      const u2 = JSON.parse(localStorage.getItem("yorkideCurrentUser") || "null");
      if (u2) {
        u2.points = clean;
        localStorage.setItem("yorkideCurrentUser", JSON.stringify(u2));
      }
    } catch (_) {}

    window.dispatchEvent(new CustomEvent("yorkide:pointsUpdated", { detail: { points: clean } }));
    window.dispatchEvent(new CustomEvent("yorkide:points-updated", { detail: { points: clean } }));
    return clean;
  }

  // Balans total disponib (sa ki rete nan Vous + sa ki deja rezève nan panye a)
  function getTotalAvailableVousPoints() {
    return readStoredVousPoints() + reservedPointsInSession;
  }

  // Pataje panye a
  window.shareEntireCart = function () {
    const cart = getCart();
    const summary = window.__yorkideCartSummary;
    const sel = summary?.selectedItems?.length ? summary.selectedItems : cart;
    const lines = sel.map((it) => {
      const q = Math.max(1, Number(it.qty) || 1);
      const u = Number(it.priceHtg) || Math.round((Number(it.priceUsd) || 0) * HTG_PER_USD);
      const price = u ? ` = ${(u * q).toLocaleString("fr-FR")} HTG` : "";
      let link = "";
      try { link = it.url ? `\n  ${new URL(it.url, window.location.href).href}` : ""; } catch (_) {}
      return `• ${it.title || "Produit"} x${q}${price}${link}`;
    });
    const totalText = summary ? `${summary.grandTotal.toLocaleString("fr-FR")} HTG` : "";
    const text = [
      `🛒 Mon panier Yorkide (${sel.length} article(s))`,
      ...lines,
      totalText ? `*Total : ${totalText}*` : null
    ].filter(Boolean).join("\n");

    // WhatsApp sans numéro : l'utilisateur choisit lui-même le contact
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const w = window.open(waUrl, "_blank", "noopener");
    if (!w) window.location.href = waUrl;
  };

  function findCoupon(codeStr) {
    const normalized = (codeStr || "").trim().toUpperCase();
    if (!normalized) return null;

    // Avec Supabase : seul un coupon validé par le SERVEUR est utilisé (jamais une liste du navigateur)
    if (window.YorkideSync && window.YorkideSync.enabled) {
      try {
        const sc = JSON.parse(localStorage.getItem("yorkideServerCoupon") || "null");
        if (sc && String(sc.code).toUpperCase() === normalized) return sc;
      } catch (_) {}
      return null;
    }

    const adminCoupons = JSON.parse(localStorage.getItem("yorkideCoupons") || "[]");
    const wheelCoupons = JSON.parse(localStorage.getItem("yorkide_coupons") || "[]").map((c) => ({
      code: c.code,
      minSubtotalHtg: 0,
      discount_type: "percent",
      discount_value: parseFloat(String(c.discount || "10").replace(/[^\d.]/g, "")) || 10,
      label: `Coupon Tirage ${c.code}`
    }));
    const vousCoupons = JSON.parse(localStorage.getItem("yorkide_available_coupons") || "[]").map((c) => {
      const raw = String(c.discountLabel || "-10%");
      const isPct = raw.includes("%");
      const num = parseFloat(raw.replace(/[^\d.]/g, "")) || 10;
      return {
        code: c.code,
        minSubtotalHtg: 0,
        discount_type: isPct ? "percent" : "fixed_htg",
        discount_value: num,
        label: c.description || `Coupon ${c.code}`
      };
    });

    const merged = [...wheelCoupons, ...vousCoupons, ...adminCoupons, ...DEFAULT_COUPONS];
    return merged.find((c) => String(c.code || "").toUpperCase() === normalized) || null;
  }

  function getActiveCouponObj() {
    const code = (
      localStorage.getItem("yorkideAppliedCoupon") ||
      localStorage.getItem("yorkide_selected_coupon") ||
      ""
    ).trim().toUpperCase();

    if (!code) return null;
    const found = findCoupon(code);
    return found || null;
  }

  function computeCouponDiscount(subtotalHtg, couponObj) {
    if (!couponObj || subtotalHtg <= 0) return 0;
    const minReq = Number(couponObj.minSubtotalHtg ?? couponObj.min_subtotal_htg ?? 0) || 0;
    if (subtotalHtg < minReq) return 0;

    if (couponObj.discountHtg !== undefined) {
      return Math.min(subtotalHtg, Number(couponObj.discountHtg) || 0);
    }
    if (couponObj.discount_type === "percent") {
      return Math.min(subtotalHtg, Math.round((subtotalHtg * (Number(couponObj.discount_value) || 0)) / 100));
    }
    if (couponObj.discount_type === "fixed_htg") {
      return Math.min(subtotalHtg, Number(couponObj.discount_value) || 0);
    }
    if (couponObj.discount_type === "fixed_usd") {
      return Math.min(subtotalHtg, Math.round((Number(couponObj.discount_value) || 0) * HTG_PER_USD));
    }
    return 0;
  }

  window.filterCartByCategory = function (catName) {
    activeCategoryFilter = catName;
    renderCategoryPills();
    renderCartItems();
  };

  window.toggleItemSelection = function (idx) {
    const items = getCart();
    if (!items[idx]) return;
    items[idx].selected = items[idx].selected === false ? true : false;
    saveCart(items);
    renderCartItems();
    recalculateCart();
  };

  window.setAllItemsSelected = function (isSelected) {
    const items = getCart().map((it) => ({ ...it, selected: Boolean(isSelected) }));
    saveCart(items);
    renderCartItems();
    recalculateCart();
    showToast(isSelected ? "Tous les articles sélectionnés" : "Tous les articles désélectionnés");
  };

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  window.removeCartItem = function (idx) {
    const items = getCart();
    if (!items[idx]) return;
    if (!window.confirm("Supprimer « " + (items[idx].title || "ce produit") + " » du panier ?")) return;
    items.splice(idx, 1);
    saveCart(items);
    const cats = new Set(items.map((it) => it.category || "Général"));
    if (activeCategoryFilter !== "Toutes" && !cats.has(activeCategoryFilter)) activeCategoryFilter = "Toutes";
    renderCategoryPills();
    renderCartItems();
    renderSuggestedProducts();
    recalculateCart();
    showToast("Produit supprimé du panier");
  };

  window.changeItemQty = function (idx, delta) {
    const items = getCart();
    if (!items[idx]) return;
    items[idx].qty = Math.max(1, (Number(items[idx].qty) || 1) + delta);
    saveCart(items);
    renderCartItems();
    renderSuggestedProducts();
    recalculateCart();
  };

  window.applyCouponCode = function () {
    const input = document.getElementById("couponCodeInput");
    const code = (input.value || "").trim().toUpperCase();
    if (!code) {
      showToast("Entrez un code coupon");
      return;
    }
    localStorage.setItem("yorkideAppliedCoupon", code);
    if (window.YorkideSync && window.YorkideSync.enabled) {
      // Le serveur confirme le code (valide, pas expiré, pas déjà utilisé, bien à vous) pendant la vérification du panier
      showToast(`Vérification du coupon ${code}…`);
    } else {
      showToast(`Coupon ${code} appliqué`);
    }
    recalculateCart();
  };

  window.clearCouponCode = function () {
    localStorage.removeItem("yorkideAppliedCoupon");
    localStorage.removeItem("yorkide_selected_coupon");
    localStorage.removeItem("yorkideServerCoupon");
    const input = document.getElementById("couponCodeInput");
    if (input) input.value = "";
    showToast("Coupon retiré");
    recalculateCart();
  };

  function syncPointsRangeBounds(hasCoupon) {
    const range = document.getElementById("pointsPercentRange");
    const ruleText = document.getElementById("pointsRuleText");
    if (!range || !ruleText) return;

    if (hasCoupon) {
      range.min = 3;
      range.max = 5;
      const val = Number(range.value);
      if (val < 3) range.value = 3;
      if (val > 5) range.value = 5;
      ruleText.textContent = "Coupon actif : limite stricte de 3% à 5% de vos points.";
    } else {
      range.min = 10;
      range.max = 15;
      const val = Number(range.value);
      if (val < 10) range.value = 10;
      if (val > 15) range.value = 15;
      ruleText.textContent = "Sans coupon : vous pouvez utiliser de 10% à 15% de vos points.";
    }

    const lbl = document.getElementById("pointsPercentLabel");
    if (lbl) lbl.textContent = `${range.value}%`;
  }

  window.onPointsRangeChange = function () {
    const range = document.getElementById("pointsPercentRange");
    const couponObj = getActiveCouponObj();
    const items = getCart().filter((it) => it.selected !== false);
    const subtotal = items.reduce((sum, item) => {
      const unitHtg = Number(item.priceHtg) || Math.round((Number(item.priceUsd) || 10) * HTG_PER_USD);
      return sum + unitHtg * (Number(item.qty) || 1);
    }, 0);
    const hasCoupon = computeCouponDiscount(subtotal, couponObj) > 0;

    // Bloque nenpòt tantativ pou depase 3-5% lè gen koupon oswa 10-15% san koupon
    let rawVal = Number(range.value);
    if (hasCoupon) {
      rawVal = Math.min(5, Math.max(3, rawVal));
    } else {
      rawVal = Math.min(15, Math.max(10, rawVal));
    }
    range.value = rawVal;

    document.getElementById("pointsPercentLabel").textContent = `${rawVal}%`;
    recalculateCart();
  };

  function renderCategoryPills() {
    const pillsBox = document.getElementById("cartCategoryPills");
    if (!pillsBox) return;

    const fromCatalog =
      typeof YORKIDE_CATEGORIES !== "undefined"
        ? YORKIDE_CATEGORIES.map((c) => c.name).filter((n) => n && n !== "Tout")
        : [];
    const fromCart = getCart().map((it) => it.category).filter(Boolean);
    const allCats = Array.from(new Set(["Toutes", ...fromCatalog, ...fromCart]));

    pillsBox.innerHTML = allCats
      .map(
        (cat) => `
        <button type="button" class="cat-pill-btn ${activeCategoryFilter === cat ? "active" : ""}" onclick="filterCartByCategory('${cat.replace(/'/g, "\\'")}')">
          ${cat}
        </button>`
      )
      .join("");
  }

  function renderCartItems() {
    const items = getCart();
    const container = document.getElementById("cartItemsContainer");
    const visible = items
      .map((item, realIdx) => ({ item, realIdx }))
      .filter(({ item }) => activeCategoryFilter === "Toutes" || item.category === activeCategoryFilter);

    if (visible.length === 0) {
      container.innerHTML = `<div class="cart-item-row">${items.length === 0 ? "Votre panier est vide." : "Aucun article dans cette catégorie."}</div>`;
      return;
    }

    container.innerHTML = visible
      .map(({ item, realIdx }) => {
        const unitHtg = Number(item.priceHtg) || Math.round((Number(item.priceUsd) || 10) * HTG_PER_USD);
        const qty = Number(item.qty) || 1;
        const isSel = item.selected !== false;
        const thumb = item.img || "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200&q=80";
        const productUrl = `produit.html?id=${encodeURIComponent(item.id)}`;

        const variantParts = [
          item.size ? `Taille : ${item.size}` : "",
          item.color ? `Couleur : ${item.color}` : "",
          item.number ? `N° : ${item.number}` : ""
        ].filter(Boolean);

        return `
          <div class="cart-item-row ${isSel ? "" : "unselected"}">
            <div class="item-left-group">
              <input type="checkbox" class="item-checkbox" ${isSel ? "checked" : ""} onchange="toggleItemSelection(${realIdx})" title="Sélectionner ou désélectionner">
              <a href="${productUrl}" class="item-link-trigger" title="Voir la description du produit">
                <img src="${esc(thumb)}" alt="${esc(item.title)}" class="item-thumb">
                <div class="item-main-info">
                  <span class="item-cat-tag">${esc(item.category || "Général")}</span>
                  <span class="item-title">${esc(item.title || "Produit Yorkide")}</span>
                  ${variantParts.length ? `<span class="item-variant-sub">${esc(variantParts.join(" · "))}</span>` : ""}
                  <div class="item-price-line">
                    ${(unitHtg * qty).toLocaleString("fr-FR")} HTG (${unitHtg.toLocaleString("fr-FR")} HTG / u)
                  </div>
                </div>
              </a>
            </div>

            <div class="qty-box">
              <button type="button" class="qty-btn" onclick="changeItemQty(${realIdx}, -1)">-</button>
              <span>${qty}</span>
              <button type="button" class="qty-btn" onclick="changeItemQty(${realIdx}, 1)">+</button>
              <button type="button" class="qty-btn remove-item-btn" onclick="removeCartItem(${realIdx})" title="Supprimer ce produit" aria-label="Supprimer ce produit"><i class="fa-solid fa-xmark"></i></button>
            </div>
          </div>`;
      })
      .join("");
  }

  function getCatalogForSuggestions() {
    const base = typeof YORKIDE_PRODUCTS !== "undefined" ? YORKIDE_PRODUCTS : [];
    const custom = JSON.parse(localStorage.getItem("yorkideCustomProducts") || "[]");
    const map = new Map();
    base.forEach((p) => map.set(String(p.id), p));
    custom.forEach((p) => map.set(String(p.id), p));

    const merged = Array.from(map.values());
    if (merged.length > 0) return merged;

    return [
      {
        id: "sug-sandale",
        title: "Sandale Confort Yorkide",
        category: "Chaussures",
        priceUsd: 18,
        sizes: ["38", "39", "40", "41", "42"],
        colors: ["Bleu", "Rouge", "Noir"],
        numbers: ["01", "02", "03"],
        img: "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=400&q=80"
      },
      {
        id: "sug-montre",
        title: "Montre Classique Navy",
        category: "Montres & Accessoires",
        priceUsd: 16,
        sizes: ["S", "M", "L"],
        colors: ["Bleu", "Noir"],
        numbers: [],
        img: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400&q=80"
      },
      {
        id: "sug-sac",
        title: "Sacoche Urbaine Yorkide",
        category: "Sacs & Maroquinerie",
        priceUsd: 22,
        sizes: ["M", "L"],
        colors: ["Noir", "Bleu"],
        numbers: ["10", "20"],
        img: "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=400&q=80"
      },
      {
        id: "sug-parfum",
        title: "Coffret Parfum Élégance",
        category: "Beauté & Parfums",
        priceUsd: 25,
        sizes: ["50 ml", "100 ml"],
        colors: [],
        numbers: [],
        img: "https://images.unsplash.com/photo-1541643600914-78b084683601?w=400&q=80"
      }
    ];
  }

  function renderOptionChips(containerId, list, currentVal, onSelectFnName) {
    const grp = document.getElementById(containerId).parentElement;
    const box = document.getElementById(containerId);
    if (!Array.isArray(list) || list.length === 0) {
      grp.style.display = "none";
      box.innerHTML = "";
      return;
    }
    grp.style.display = "block";
    box.innerHTML = list
      .map(
        (opt) => `
        <button type="button" class="var-chip-btn ${currentVal === opt ? "selected" : ""}" onclick="${onSelectFnName}('${String(opt).replace(/'/g, "\\'")}')">
          ${opt}
        </button>`
      )
      .join("");
  }

  window.selectSheetSize = function (val) {
    chosenSize = val;
    renderOptionChips("vsSizeOptions", pendingSheetProduct?.sizes || [], chosenSize, "selectSheetSize");
  };

  window.selectSheetColor = function (val) {
    chosenColor = val;
    renderOptionChips("vsColorOptions", pendingSheetProduct?.colors || [], chosenColor, "selectSheetColor");
  };

  window.selectSheetNumber = function (val) {
    chosenNumber = val;
    renderOptionChips("vsNumberOptions", pendingSheetProduct?.numbers || [], chosenNumber, "selectSheetNumber");
  };

  window.openVariantSheetForProduct = function (prodId) {
    const catalog = getCatalogForSuggestions();
    const prod = catalog.find((p) => String(p.id) === String(prodId));
    if (!prod) return;

    const sizes =
      Array.isArray(prod.sizes) && prod.sizes.length > 0
        ? prod.sizes
        : Array.isArray(prod.variants) && prod.variants.length > 0
        ? prod.variants.map((v) => v.name || v)
        : ["Standard"];

    const colors = Array.isArray(prod.colors) ? prod.colors : [];
    const numbers = Array.isArray(prod.numbers) ? prod.numbers : [];

    pendingSheetProduct = { ...prod, sizes, colors, numbers };
    chosenSize = null;
    chosenColor = null;
    chosenNumber = null;

    const priceHtg =
      Number(prod.priceHtg) || Math.round((Number(prod.priceUsd) || 10) * HTG_PER_USD);

    document.getElementById("vsImg").src =
      prod.img || "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=200&q=80";
    document.getElementById("vsTitle").textContent = prod.title;
    document.getElementById("vsPrice").textContent = `${priceHtg.toLocaleString("fr-FR")} HTG`;

    renderOptionChips("vsSizeOptions", sizes, chosenSize, "selectSheetSize");
    renderOptionChips("vsColorOptions", colors, chosenColor, "selectSheetColor");
    renderOptionChips("vsNumberOptions", numbers, chosenNumber, "selectSheetNumber");

    document.getElementById("variantSheetBackdrop").classList.add("open");
  };

  window.closeVariantSheet = function () {
    document.getElementById("variantSheetBackdrop").classList.remove("open");
    pendingSheetProduct = null;
  };

  window.confirmVariantToCart = function () {
    if (!pendingSheetProduct) return;

    if (pendingSheetProduct.sizes.length > 0 && !chosenSize) {
      showToast("Veuillez choisir la taille / pointure");
      return;
    }
    if (pendingSheetProduct.colors.length > 0 && !chosenColor) {
      showToast("Veuillez choisir la couleur");
      return;
    }
    if (pendingSheetProduct.numbers.length > 0 && !chosenNumber) {
      showToast("Veuillez choisir le numéro");
      return;
    }

    const unitHtg =
      Number(pendingSheetProduct.priceHtg) ||
      Math.round((Number(pendingSheetProduct.priceUsd) || 10) * HTG_PER_USD);

   const uniqueKey = `${pendingSheetProduct.id}__${chosenSize || ""}__${chosenColor || ""}__${chosenNumber || ""}`;
    const items = getCart();
    const existing = items.find(
      (it) =>
        `${it.id}__${it.size || ""}__${it.color || ""}__${it.number || ""}` === uniqueKey
    );

    if (existing) {
      existing.qty = (Number(existing.qty) || 1) + 1;
      existing.selected = true;
    } else {
      items.push({
        id: pendingSheetProduct.id,
        title: pendingSheetProduct.title,
        category: pendingSheetProduct.category || "Général",
        priceHtg: unitHtg,
        qty: 1,
        selected: true,
        size: chosenSize,
        color: chosenColor,
        number: chosenNumber,
        img: pendingSheetProduct.img
      });
    }

    saveCart(items);
    closeVariantSheet();
    renderCategoryPills();
    renderCartItems();
    renderSuggestedProducts();
    recalculateCart();
    showToast(`${pendingSheetProduct.title} ajouté au panier`);
  };

  function renderSuggestedProducts() {
    const grid = document.getElementById("cartSuggestionsGrid");
    if (!grid) return;

    const catalog = getCatalogForSuggestions().slice(0, 8);

    grid.innerHTML = catalog
      .map((prod) => {
        const priceHtg =
          Number(prod.priceHtg) || Math.round((Number(prod.priceUsd) || 10) * HTG_PER_USD);
        const detailUrl = `produit.html?id=${encodeURIComponent(prod.id)}`;

        return `
          <div class="suggestion-item">
            <a href="${detailUrl}" class="suggestion-detail-link" title="Voir la description du produit">
              <img src="${ykEsc(prod.img || "")}" alt="${ykEsc(prod.title)}" class="suggestion-thumb">
              <div class="suggestion-title">${ykEsc(prod.title)}</div>
            </a>
            <div class="suggestion-price">${priceHtg.toLocaleString("fr-FR")} HTG</div>
            <button type="button" class="suggestion-add-btn" onclick="openVariantSheetForProduct('${prod.id}')">
              + Ajouter
            </button>
          </div>`;
      })
      .join("");
  }

  // ---------- Vérification du panier par le SERVEUR (prix, coupon, événement, points, livraison) ----------
  let __cartVerifyTimer = null;
  let __cartErrShown = "";
  function cartRawCoupon() {
    return (localStorage.getItem("yorkideAppliedCoupon") || localStorage.getItem("yorkide_selected_coupon") || "").trim().toUpperCase();
  }
  function cartVerifyKey(items, points, zone) {
    return JSON.stringify([items.map((i) => [i.id, i.pid || "", Math.max(1, Number(i.qty) || 1)]), cartRawCoupon(), Number(points) || 0, zone]);
  }
  function scheduleCartVerify(items, points, zone, localTotal) {
    if (!(window.YorkideSync && window.YorkideSync.enabled) || !items.length) return;
    clearTimeout(__cartVerifyTimer);
    const snap = { key: cartVerifyKey(items, points, zone), items: items.map((i) => ({ ...i })), code: cartRawCoupon(), points, zone, localTotal };
    __cartVerifyTimer = setTimeout(() => runCartVerify(snap), 350);
  }
  async function runCartVerify(snap) {
    const r = await window.YorkideSync.quote({ items: snap.items, coupon: snap.code || null, points: snap.points, zone: snap.zone, pay: "MonCash" });
    if (!r.ok) {
      if (r.error && r.error !== __cartErrShown) { __cartErrShown = r.error; showToast(r.error); }
      return;
    }
    __cartErrShown = "";
    const d = r.data;

    // 1. Coupon refusé par le serveur -> on le retire
    if (snap.code && d.couponStatus === "invalid") {
      localStorage.removeItem("yorkideAppliedCoupon");
      localStorage.removeItem("yorkide_selected_coupon");
      localStorage.removeItem("yorkideServerCoupon");
      const input = document.getElementById("couponCodeInput");
      if (input) input.value = "";
      showToast(`Coupon ${snap.code} invalide, expiré ou déjà utilisé`);
      recalculateCart();
      return;
    }
    // 2. Coupon confirmé -> on garde la version du serveur pour l'affichage
    if (snap.code && d.coupon) {
      const nxt = JSON.stringify(d.coupon);
      if (localStorage.getItem("yorkideServerCoupon") !== nxt) {
        localStorage.setItem("yorkideServerCoupon", nxt);
        recalculateCart();
        return;
      }
    }
    // 3. Prix des lignes : le prix du serveur remplace un prix périmé du panier
    const cart = getCart();
    let healed = false;
    snap.items.forEach((it, i) => {
      const l = d.lines && d.lines[i];
      if (!l || l.unitHtg === undefined) return;
      const local = Number(it.priceHtg) || Math.round((Number(it.priceUsd) || 0) * HTG_PER_USD);
      if (local !== Number(l.unitHtg)) {
        const ci = cart.findIndex((c) => c.id === it.id);
        if (ci >= 0) { cart[ci].priceHtg = Number(l.unitHtg); healed = true; }
      }
    });
    if (healed) {
      saveCart(cart);
      renderCartItems();
      showToast("Prix mis à jour par le serveur");
      recalculateCart();
      return;
    }
    // 4. Totaux du serveur
    window.__ykSv = { key: snap.key, d };
    if (Number(d.total) !== Number(snap.localTotal)) showToast(`Total vérifié par le serveur : ${Number(d.total).toLocaleString("fr-FR")} HTG`);
    recalculateCart();
  }

  window.recalculateCart = function () {
    const items = getCart();
    const selectedItems = items.filter((it) => it.selected !== false);

    const badgeSel = document.getElementById("selectedCountBadge");
    if (badgeSel) {
      badgeSel.textContent = `${selectedItems.length} / ${items.length} sélectionné(s)`;
    }

    let subtotal = selectedItems.reduce((sum, item) => {
      const unitHtg = Number(item.priceHtg) || Math.round((Number(item.priceUsd) || 10) * HTG_PER_USD);
      return sum + unitHtg * (Number(item.qty) || 1);
    }, 0);

    const savedCode =
      localStorage.getItem("yorkideAppliedCoupon") ||
      localStorage.getItem("yorkide_selected_coupon") ||
      "";
    const couponInput = document.getElementById("couponCodeInput");
    if (couponInput && !couponInput.value && savedCode) {
      couponInput.value = savedCode;
    }

    const couponObj = getActiveCouponObj();
    let couponDiscount = computeCouponDiscount(subtotal, couponObj);
    const hasCoupon = couponDiscount > 0;

    // Evènman admin : rediksyon sou tout komand + (opsyonèl) pwen dezaktive
    const YE = window.YorkideEvents;
    const evRes = YE ? YE.discountFor(subtotal) : { event: null, amount: 0 };
    let eventDiscount = Math.min(evRes.amount, Math.max(0, subtotal - couponDiscount));
    const pointsBlocked = Boolean(YE && YE.pointsUseBlocked());

    const fb = document.getElementById("couponFeedback");
    if (!couponObj) {
      fb.textContent = "Exemple : 300 HTG de réduction dès 3 000 HTG d'achat.";
    } else if (hasCoupon) {
      fb.textContent = `Coupon ${couponObj.code} actif : -${couponDiscount.toLocaleString("fr-FR")} HTG.`;
    } else {
      const minReq = Number(couponObj.minSubtotalHtg ?? couponObj.min_subtotal_htg ?? 3000);
      fb.textContent = `Coupon ${couponObj.code} : achat minimum de ${minReq.toLocaleString("fr-FR")} HTG requis.`;
    }

    syncPointsRangeBounds(hasCoupon);

    const totalPoolPts = getTotalAvailableVousPoints();
    const usePtsCheckbox = document.getElementById("usePointsCheckbox");
    if (usePtsCheckbox) {
      if (pointsBlocked) usePtsCheckbox.checked = false;
      usePtsCheckbox.disabled = pointsBlocked;
    }
    const usePts = Boolean(usePtsCheckbox && usePtsCheckbox.checked) && !pointsBlocked;

    let pct = Number(document.getElementById("pointsPercentRange").value) || (hasCoupon ? 3 : 10);
    pct = hasCoupon ? Math.min(5, Math.max(3, pct)) : Math.min(15, Math.max(10, pct));

    let usablePoints = 0;
    let pointsDiscount = 0;

    if (usePts && totalPoolPts > 0 && subtotal > 0) {
      usablePoints = Math.max(1, Math.floor((totalPoolPts * pct) / 100));
      usablePoints = Math.min(totalPoolPts, usablePoints);
      pointsDiscount = Math.floor(Math.min(Math.max(0, subtotal - couponDiscount - eventDiscount), usablePoints * HTG_PER_POINT));
      usablePoints = Math.round(pointsDiscount / HTG_PER_POINT);
    }

    // Retire pwen yo dirèkteman nan kont "Vous" la lè kliyan an aktive "Appliquer les points",
    // epi remèt yo si l dekoche l.
    if (usablePoints !== reservedPointsInSession) {
      const remainingInVous = Math.max(0, totalPoolPts - usablePoints);
      writeStoredVousPoints(remainingInVous);
      reservedPointsInSession = usablePoints;
    }

    const remainingVousNow = readStoredVousPoints();
    const totalValueHtg = (totalPoolPts * HTG_PER_POINT).toLocaleString("fr-FR");
    const ptsBadge = document.getElementById("availablePointsBadge");
    if (ptsBadge) {
      ptsBadge.textContent = usePts
        ? `${remainingVousNow} pts restants (≈ ${(remainingVousNow * HTG_PER_POINT).toLocaleString("fr-FR")} HTG)`
        : `${totalPoolPts} pts (≈ ${totalValueHtg} HTG)`;
    }

    let deliveryFee =
      selectedItems.length > 0 ? Number(localStorage.getItem("yorkideDeliveryFeeHtg")) || 100 : 0;
    const deliveryZone = localStorage.getItem("yorkideDeliveryZone") || "Pétion-Ville — Bois Moquette";
    let grandTotal =
      selectedItems.length > 0
        ? Math.max(0, subtotal - eventDiscount - couponDiscount - pointsDiscount) + deliveryFee
        : 0;

    // Avec Supabase : les chiffres du SERVEUR remplacent ceux calculés dans le navigateur
    const svKey = cartVerifyKey(selectedItems, usablePoints, deliveryZone);
    const sv = (window.YorkideSync && window.YorkideSync.enabled && window.__ykSv && window.__ykSv.key === svKey && selectedItems.length > 0) ? window.__ykSv.d : null;
    const localGrandTotal = grandTotal;
    if (sv) {
      subtotal = Number(sv.subtotal) || 0;
      couponDiscount = Number(sv.couponDiscount) || 0;
      eventDiscount = Number(sv.eventDiscount) || 0;
      pointsDiscount = Number(sv.pointsDiscount) || 0;
      usablePoints = Number(sv.pointsUsed) || 0;
      deliveryFee = Number(sv.deliveryFee) || 0;
      grandTotal = Number(sv.total) || 0;
    }

    document.getElementById("sumSubtotal").textContent = `${subtotal.toLocaleString("fr-FR")} HTG`;
    document.getElementById("sumCouponDiscount").textContent = `-${couponDiscount.toLocaleString("fr-FR")} HTG`;
    document.getElementById("sumPointsUsed").textContent = `${usablePoints} pts (${pct}%)`;
    document.getElementById("sumPointsDiscount").textContent = `-${pointsDiscount.toLocaleString("fr-FR")} HTG`;
    document.getElementById("sumDeliveryZone").textContent = deliveryZone;
    document.getElementById("sumDeliveryFee").textContent = `${deliveryFee.toLocaleString("fr-FR")} HTG`;
    document.getElementById("sumGrandTotal").textContent = `${grandTotal.toLocaleString("fr-FR")} HTG`;

    // Ligne "Evènman" (créée dynamiquement)
    (function () {
      const ref = document.getElementById("sumCouponDiscount");
      const src = ref && ref.parentElement;
      if (!src) return;
      let row = document.getElementById("sumEventRow");
      if (!row) {
        row = src.cloneNode(true);
        row.id = "sumEventRow";
        row.querySelector("strong").id = "sumEventDiscount";
        src.parentNode.insertBefore(row, src);
      }
      row.style.display = eventDiscount > 0 ? "" : "none";
      const lbl = row.querySelector("span");
      if (lbl && evRes.event) lbl.textContent = `${evRes.event.name} (-${evRes.event.discountPercent}%)`;
      document.getElementById("sumEventDiscount").textContent = `-${eventDiscount.toLocaleString("fr-FR")} HTG`;
    })();

    window.__yorkideCartSummary = {
      selectedItems,
      subtotal,
      couponCode: hasCoupon ? couponObj.code : null,
      couponDiscount,
      eventDiscount,
      eventId: evRes.event ? evRes.event.id : null,
      eventName: evRes.event ? evRes.event.name : null,
      noCashback: Boolean(YE && YE.pointsEarnBlocked()),
      usablePoints,
      pointsDiscount,
      remainingVousPoints: remainingVousNow,
      deliveryFee,
      deliveryZone,
      grandTotal,
      verified: Boolean(sv)
    };
    if (!sv) scheduleCartVerify(selectedItems, usablePoints, deliveryZone, localGrandTotal);
  };

  // Si kliyan an kite paj la san l pa peze Valider la commande, remèt pwen rezève yo nan Vous
  window.addEventListener("beforeunload", () => {
    if (!window.__yorkideOrderConfirmed && reservedPointsInSession > 0) {
      const restored = readStoredVousPoints() + reservedPointsInSession;
      reservedPointsInSession = 0;
      writeStoredVousPoints(restored);
    }
  });

  window.confirmOrder = function () {
    const s = window.__yorkideCartSummary;
    if (!s || !s.selectedItems || s.selectedItems.length === 0) {
      showToast("Sélectionnez au moins un article pour commander");
      return;
    }

    // Kont aktif obligatwa AVAN nou manyen panye a (sinon atik yo ta disparèt)
    if (window.YorkideSync && !window.YorkideSync.requireAccount()) return;

    // Avec Supabase : on n'envoie vers le checkout que des prix déjà vérifiés par le serveur
    if (window.YorkideSync && window.YorkideSync.enabled && !s.verified) {
      showToast("Vérification des prix en cours… réessayez dans un instant.");
      return;
    }

    // Konfime dediksyon pwen an nèt (pa remèt li nan beforeunload)
    window.__yorkideOrderConfirmed = true;
    reservedPointsInSession = 0;

    const orderRef = "YK-" + Math.floor(100000 + Math.random() * 900000);
    const checkoutPayload = {
      id: "ord_" + Date.now(),
      ref: orderRef,
      status: "En attente",
      items: s.selectedItems,
      subtotalHtg: s.subtotal,
      couponCode: s.couponCode,
      couponDiscountHtg: s.couponDiscount,
      eventDiscountHtg: s.eventDiscount || 0,
      eventId: s.eventId || null,
      eventName: s.eventName || null,
      noCashback: Boolean(s.noCashback),
      cashbackEligible: true,
      pointsUsed: s.usablePoints,
      pointsDiscountHtg: s.pointsDiscount,
      deliveryZone: s.deliveryZone,
      deliveryFeeHtg: s.deliveryFee,
      totalHtg: s.grandTotal,
      createdAt: new Date().toISOString()
    };

    // Sove pou paj checkout.html li l dirèkteman
    localStorage.setItem("yorkidePendingCheckout", JSON.stringify(checkoutPayload));

    if (s.couponCode) {
      localStorage.removeItem("yorkideServerCoupon");
      localStorage.removeItem("yorkideAppliedCoupon");
      localStorage.removeItem("yorkide_selected_coupon");
    }

    // Retire atik ki kòmande yo nan panye a
    const remainingCart = getCart().filter((it) => it.selected === false);
    saveCart(remainingCart);

    // Voye kliyan an dirèkteman nan paj checkout la
    localStorage.removeItem("yorkideBuyNowItem");
    window.location.href = CHECKOUT_PAGE_URL;
  };

  renderCategoryPills();
  renderCartItems();
  renderSuggestedProducts();
  recalculateCart();
})();