const YORKIDE_KEYS = {
  points: "yorkide_loyalty_points",
  legacyPoints: "yorkide_user_points",
  orders: "yorkide_orders",
  coupons: "yorkide_available_coupons",
  legacyCoupons: "yorkide_coupons",
  selectedCoupon: "yorkide_selected_coupon",
  gifts: "yorkide_won_gifts",
  user: "yorkide_current_user",
  cart: "yorkide_cart"
};

const YORKIDE_WHATSAPP_NUMBER = window.YORKIDE_WHATSAPP || "50939371903";

// 1 pwen = 0,50 HTG (gourde)
const GOURDES_PER_POINT = 0.5;

function showToast(message) {
  const toast = document.getElementById("vousToast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2200);
}

function formatGourdes(points) {
  const safePts = Math.max(0, Number(points) || 0);
  const htg = (safePts * GOURDES_PER_POINT).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return `≈ ${htg} HTG`;
}

function getStoredPoints() {
  const rawMain = localStorage.getItem(YORKIDE_KEYS.points);
  const rawLegacy = localStorage.getItem(YORKIDE_KEYS.legacyPoints);

  if (rawMain === null && rawLegacy === null) {
    // Avec Supabase le solde vient du serveur : aucun point offert par le navigateur
    if (window.YorkideAuth && window.YorkideAuth.enabled) return 0;
    localStorage.setItem(YORKIDE_KEYS.points, "50");
    return 50;
  }

  const mainVal = rawMain !== null ? Number(rawMain) : 0;
  const legacyVal = rawLegacy !== null ? Number(rawLegacy) : 0;
  const bestVal = Math.max(
    Number.isFinite(mainVal) ? mainVal : 0,
    Number.isFinite(legacyVal) ? legacyVal : 0
  );

  const cleanPts = Math.max(0, Math.round(bestVal));
  localStorage.setItem(YORKIDE_KEYS.points, String(cleanPts));
  return cleanPts;
}

function renderLoyaltyPoints(animate = false) {
  const pts = getStoredPoints();
  const ptsEl = document.getElementById("pointsCountText");
  const gdsEl = document.getElementById("pointsGourdesText");
  const boxEl = document.getElementById("loyaltyPointsBox");

  if (ptsEl) ptsEl.textContent = `${pts} pts`;
  if (gdsEl) gdsEl.textContent = formatGourdes(pts);

  if (animate && boxEl) {
    boxEl.classList.remove("points-flash");
    void boxEl.offsetWidth;
    boxEl.classList.add("points-flash");
  }
}

function renderAuthZone() {
  const guestZone = document.getElementById("guestAuthZone");
  const memberZone = document.getElementById("memberAuthZone");
  const nameEl = document.getElementById("memberNameText");
  const roleEl = document.getElementById("memberRoleText");

  let currentUser = null;
  try {
    currentUser = JSON.parse(localStorage.getItem(YORKIDE_KEYS.user) || "null");
  } catch (_) {
    currentUser = null;
  }

  if (currentUser && (currentUser.name || currentUser.fullName)) {
    if (guestZone) guestZone.style.display = "none";
    if (memberZone) memberZone.style.display = "flex";
    if (nameEl) nameEl.textContent = currentUser.name || currentUser.fullName;
    if (roleEl) roleEl.textContent = `${currentUser.accountType || "Membre"} · Haïti`;
  } else {
    if (guestZone) guestZone.style.display = "flex";
    if (memberZone) memberZone.style.display = "none";
  }
}

function getStatusBadgeClass(status = "") {
  const s = status.toLowerCase();
  if (s.includes("rejet")) return "compact-order-status status-pending";
  if (s.includes("livraison")) return "compact-order-status";
  if (s.startsWith("livr") || s.includes("remis")) return "compact-order-status status-delivered";
  if (s.includes("attente") || s.includes("réclam")) return "compact-order-status status-pending";
  return "compact-order-status";
}

function getOrdersFromStorage() {
  try {
    const parsed = JSON.parse(localStorage.getItem(YORKIDE_KEYS.orders) || "null");
    if (Array.isArray(parsed)) return parsed;
  } catch (_) {}

  return [];
}

function renderRecentOrdersPreview() {
  const container = document.getElementById("suiviOrdersList");
  if (!container) return;

  const maxOrders = Number(container.dataset.maxOrders) || 2;
  const orders = getOrdersFromStorage();

  const recentTwo = [...orders]
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    .slice(0, maxOrders);

  if (recentTwo.length === 0) {
    container.innerHTML = `<div class="empty-state-box">Aucune commande récente.</div>`;
    return;
  }

  container.innerHTML = recentTwo.map((order) => {
    const code = order.code || order.id || "COMMANDE";
    const metaText = order.dateLabel || order.date || "Mise à jour récente";
    const statusText = order.status || "En attente";
    return `
      <div class="compact-order-row">
        <div class="compact-order-meta">
          <strong>#${ykEsc(String(code).replace(/^#/, ""))}</strong>
          <span class="compact-order-date">${ykEsc(metaText)}</span>
        </div>
        <span class="${getStatusBadgeClass(statusText)}">${ykEsc(statusText)}</span>
      </div>
    `;
  }).join("");
}

function getAvailableCoupons() {
  const defaultCoupons = [
    {
      code: "YORK10",
      discountLabel: "-10%",
      tag: "Promo",
      description: "Valable sur votre prochaine commande"
    },
    {
      code: "BIENVENUE500",
      discountLabel: "500 HTG",
      tag: "Compte",
      description: "Sur panier éligible · Entrepôt local"
    }
  ];

  let mainList = [];
  let wheelList = [];

  try {
    const parsedMain = JSON.parse(localStorage.getItem(YORKIDE_KEYS.coupons) || "null");
    if (Array.isArray(parsedMain)) mainList = parsedMain;
  } catch (_) {}

  try {
    const parsedLegacy = JSON.parse(localStorage.getItem(YORKIDE_KEYS.legacyCoupons) || "null");
    if (Array.isArray(parsedLegacy)) {
      wheelList = parsedLegacy.map((c) => ({
        code: c.code || "YORKIDE10",
        discountLabel: c.discount || c.discountLabel || "-10%",
        tag: "Tirage",
        description: "Coupon gagné sur la Roue Yorkide"
      }));
    }
  } catch (_) {}

  const combined = [...wheelList, ...mainList];
  if (combined.length === 0) {
    return defaultCoupons;
  }

  const seen = new Map();
  combined.forEach((item) => {
    if (!item || !item.code) return;
    seen.set(String(item.code).toUpperCase(), {
      code: String(item.code).toUpperCase(),
      discountLabel: item.discountLabel || item.discount || "-10%",
      tag: item.tag || "Tirage",
      description: item.description || "Coupon disponible sur votre compte"
    });
  });

  return Array.from(seen.values());
}

function renderCouponsTab() {
  const listEl = document.getElementById("availableCouponsList");
  const countPill = document.getElementById("couponsBadgeCount");
  const hintEl = document.getElementById("selectedCouponHint");
  const coupons = getAvailableCoupons();
  const activeCode = localStorage.getItem(YORKIDE_KEYS.selectedCoupon) || "";

  if (countPill) {
    countPill.textContent = String(coupons.length);
  }

  if (hintEl) {
    hintEl.textContent = activeCode ? `Sélectionné : ${activeCode}` : "Choisissez un coupon";
  }

  if (!listEl) return;

  if (coupons.length === 0) {
    listEl.innerHTML = `<div class="empty-state-box">Aucun coupon disponible pour le moment.</div>`;
    return;
  }

  listEl.innerHTML = coupons.map((c) => {
    const isSelected = activeCode === c.code;
    return `
      <div class="coupon-ticket ${isSelected ? "is-selected" : ""}">
        <div class="coupon-left">
          <span class="coupon-discount">${c.discountLabel}</span>
          <span class="coupon-tag">${c.tag}</span>
        </div>
        <div class="coupon-right">
          <div class="coupon-info">
            <span class="coupon-code-badge">${ykEsc(c.code)}</span>
            <span class="coupon-desc">${ykEsc(c.description)}</span>
          </div>
          <div class="coupon-actions">
            <button type="button" class="select-coupon-btn ${isSelected ? "selected" : ""}" data-code="${ykEsc(c.code)}">
              ${isSelected ? "Choisi ✓" : "Choisir"}
            </button>
            <button type="button" class="copy-coupon-btn" data-code="${ykEsc(c.code)}">Copier</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  listEl.querySelectorAll(".select-coupon-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-code") || "";
      localStorage.setItem(YORKIDE_KEYS.selectedCoupon, code);
      renderCouponsTab();
      showToast(`Coupon ${code} sélectionné`);
    });
  });

  listEl.querySelectorAll(".copy-coupon-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-code") || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      showToast(`Coupon ${code} copié`);
    });
  });
}

function getWonGifts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(YORKIDE_KEYS.gifts) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function renderGiftsTab() {
  const listEl = document.getElementById("wonGiftsList");
  const countPill = document.getElementById("giftsBadgeCount");
  const gifts = getWonGifts();

  if (countPill) {
    countPill.textContent = String(gifts.length);
  }

  if (!listEl) return;

  if (gifts.length === 0) {
    listEl.innerHTML = `<div class="empty-state-box">Aucun cadeau gagné pour le moment.</div>`;
    return;
  }

  listEl.innerHTML = gifts.map((gift, index) => {
    const giftName = gift.name || gift.title || "Cadeau Yorkide";
    const giftCode = gift.id || `YK-GIFT-${1000 + index}`;
    const status = gift.status || "À réclamer";
    const waText = encodeURIComponent(
      `Bonjour Yorkide, j'ai gagné le cadeau "${giftName}" sur la roue de tirage (Code : ${giftCode}). Je souhaite le réclamer.`
    );
    const waUrl = `https://wa.me/${YORKIDE_WHATSAPP_NUMBER}?text=${waText}`;

    return `
      <div class="gift-item-card ${gift.isJackpot ? "is-jackpot" : ""}">
        <div class="gift-item-top">
          <div class="gift-item-main">
            <div class="gift-icon-badge">
              <i class="fa-solid ${gift.isJackpot ? "fa-crown" : "fa-gift"}"></i>
            </div>
            <div class="gift-item-texts">
              <strong>${giftName}</strong>
              <span class="gift-code-line">Code : <code>${giftCode}</code></span>
            </div>
          </div>
          <span class="${getStatusBadgeClass(status)}">${ykEsc(status)}</span>
        </div>
        <div class="gift-item-actions">
          <a href="${waUrl}" target="_blank" rel="noopener" class="claim-gift-wa-btn">
            <i class="fa-brands fa-whatsapp"></i>
            <span>Réclamer le cadeau</span>
          </a>
        </div>
      </div>
    `;
  }).join("");
}

function initActivityTabs() {
  const tabButtons = document.querySelectorAll(".vous-tab-btn");
  const panels = {
    orders: document.getElementById("panelOrders"),
    coupons: document.getElementById("panelCoupons"),
    gifts: document.getElementById("panelGifts")
  };

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetTab = btn.getAttribute("data-tab");
      tabButtons.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", String(isActive));
      });

      Object.entries(panels).forEach(([key, panel]) => {
        if (!panel) return;
        const isMatch = key === targetTab;
        panel.classList.toggle("active", isMatch);
        panel.hidden = !isMatch;
      });
    });
  });
}

function updateCartBadge() {
  const badge = document.getElementById("navCartCount");
  if (!badge) return;
  try {
    const cart = JSON.parse(localStorage.getItem(YORKIDE_KEYS.cart) || "[]");
    const totalQty = Array.isArray(cart)
      ? cart.reduce((sum, item) => sum + (Number(item.qty || item.quantity) || 1), 0)
      : 0;
    badge.textContent = String(totalQty);
  } catch (_) {
    badge.textContent = "0";
  }
}

function renderSuggestedFeed() {
  const grid = document.getElementById("vousProductFeed");
  if (!grid) return;

  const catalog = Array.isArray(window.CATALOGUE_DATA)
    ? window.CATALOGUE_DATA
    : (Array.isArray(window.catalogueData) ? window.catalogueData : []);

  if (!catalog.length) return;

  const sampleItems = catalog.slice(0, 4);
  grid.innerHTML = sampleItems.map((item, idx) => {
    const id = item.id || idx;
    const title = item.name || item.title || "Produit Yorkide";
    const price = item.price || item.prix || "—";
    const img = item.image || item.img || "https://via.placeholder.com/200x130?text=Yorkide";
    return `
      <article class="feed-product-card">
        <img src="${img}" alt="${title}">
        <div class="feed-product-title">${title}</div>
        <div class="feed-product-bottom">
          <span class="feed-product-price">${price}</span>
          <button type="button" class="feed-add-btn" data-id="${id}">+ Panier</button>
        </div>
      </article>
    `;
  }).join("");

  grid.querySelectorAll(".feed-add-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      try {
        const cart = JSON.parse(localStorage.getItem(YORKIDE_KEYS.cart) || "[]");
        cart.push({ id: btn.dataset.id, qty: 1 });
        localStorage.setItem(YORKIDE_KEYS.cart, JSON.stringify(cart));
        updateCartBadge();
        showToast("Ajouté au panier");
      } catch (_) {}
    });
  });
}

window.addEventListener("storage", (event) => {
  if (event.key === YORKIDE_KEYS.points || event.key === YORKIDE_KEYS.legacyPoints) {
    renderLoyaltyPoints(true);
  } else if (event.key === YORKIDE_KEYS.orders) {
    renderRecentOrdersPreview();
  } else if (event.key === YORKIDE_KEYS.coupons || event.key === YORKIDE_KEYS.legacyCoupons) {
    renderCouponsTab();
  } else if (event.key === YORKIDE_KEYS.gifts) {
    renderGiftsTab();
  } else if (event.key === YORKIDE_KEYS.cart) {
    updateCartBadge();
  }
});

window.addEventListener("yorkide:points-updated", () => renderLoyaltyPoints(true));
window.addEventListener("yorkide:pointsUpdated", () => renderLoyaltyPoints(true));
window.addEventListener("yorkide:orders-updated", () => renderRecentOrdersPreview());
window.addEventListener("yorkide:coupons-updated", () => renderCouponsTab());
window.addEventListener("yorkide:giftUpdated", () => renderGiftsTab());

window.addEventListener("pageshow", () => {
  renderLoyaltyPoints(true);
  renderRecentOrdersPreview();
  renderCouponsTab();
  renderGiftsTab();
  updateCartBadge();
});

document.addEventListener("DOMContentLoaded", () => {
  renderAuthZone();
  renderLoyaltyPoints(false);
  initActivityTabs();
  renderRecentOrdersPreview();
  renderCouponsTab();
  renderGiftsTab();
  renderSuggestedFeed();
  updateCartBadge();
});
// Profil serveur : recharge le nom et les points à l'ouverture de Vous
window.addEventListener("yorkide:profile-updated", () => { renderAuthZone(); renderLoyaltyPoints(true); });
document.addEventListener("DOMContentLoaded", () => {
  if (window.YorkideAuth && window.YorkideAuth.enabled && window.YorkideAuth.isLoggedIn()) {
    window.YorkideAuth.refreshProfile(true).then(() => { renderAuthZone(); renderLoyaltyPoints(true); });
  }
});
