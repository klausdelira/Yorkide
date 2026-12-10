const SUPABASE_URL = window.YORKIDE_SUPABASE_URL || "https://VOTRE-PROJET.supabase.co";
const SUPABASE_ANON_KEY = window.YORKIDE_SUPABASE_ANON_KEY || "VOTRE_CLE_ANON_PUBLIQUE";

const sbClient =
  window.supabaseClient ||
  (window.supabase && !SUPABASE_URL.includes("VOTRE-PROJET") && !SUPABASE_ANON_KEY.includes("VOTRE_CLE")
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null);

const SUIVI_KEYS = {
  orders: "yorkide_orders",
  user: "yorkide_current_user",
  cart: "yorkide_cart"
};

let activeStatusFilter = "all";
let cachedOrders = [];

function showToast(message) {
  const toast = document.getElementById("suiviToast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function getLocalOrders() {
  try {
    const stored = JSON.parse(localStorage.getItem(SUIVI_KEYS.orders) || "null");
    if (Array.isArray(stored)) return stored;
  } catch (_) {}
  return [];
}

function getCurrentLocalUser() {
  try {
    return JSON.parse(localStorage.getItem(SUIVI_KEYS.user) || "null");
  } catch (_) {
    return null;
  }
}

function formatOrderDate(rawDate) {
  if (!rawDate) return "Date non précisée";
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return String(rawDate);
  return d.toLocaleDateString("fr-HT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatPriceHTG(amount) {
  if (amount === null || amount === undefined || amount === "") return "—";
  if (typeof amount === "string" && amount.includes("HTG")) return amount;
  const num = Number(amount);
  if (!Number.isFinite(num)) return String(amount);
  return `${num.toLocaleString("fr-FR")} HTG`;
}

function normalizeDbOrder(row) {
  const itemsArray = Array.isArray(row.items) ? row.items : [];
  const computedCount =
    row.items_count ??
    row.itemsCount ??
    (itemsArray.length > 0
      ? itemsArray.reduce((sum, it) => sum + (Number(it.qty || it.quantity) || 1), 0)
      : 1);

  return {
    id: row.order_code || row.code || row.id,
    rawId: row.id,
    dateLabel: formatOrderDate(row.updated_at || row.created_at || row.date),
    status: row.status || row.statut || "En attente",
    mode: row.delivery_mode || row.mode_livraison || row.mode || "Livraison locale",
    payment: row.payment_method || row.mode_paiement || row.payment || "MonCash",
    itemsCount: computedCount,
    total: formatPriceHTG(row.total_amount ?? row.total_htg ?? row.total),
    updatedAt: row.updated_at || row.created_at || Date.now()
  };
}

function normalizeLocalOrder(o) {
  const items = Array.isArray(o.items) ? o.items : [];
  const count = items.length ? items.reduce((n, it) => n + (Number(it.qty || it.quantity) || 1), 0) : (o.itemsCount || 1);
  return {
    ...o,
    id: o.ref || o.code || o.id,
    dateLabel: o.createdAt ? formatOrderDate(o.updatedAt || o.createdAt) : (o.dateLabel || o.date),
    mode: o.mode || (o.zone && /retrait/i.test(o.zone) ? "Retrait sur place" : "Livraison locale"),
    payment: o.payMethod || o.payment || "—",
    itemsCount: count,
    total: formatPriceHTG(o.totalHtg ?? o.total)
  };
}

// Les statuts réels sont récupérés par yorkide-sync.js (fonction track_orders) puis lus ici.
async function fetchOrdersFromSupabase() {
  if (window.YorkideSync && window.YorkideSync.refreshStatuses) {
    try { await window.YorkideSync.refreshStatuses(); } catch (_) {}
  }
  cachedOrders = getLocalOrders().map(normalizeLocalOrder);
  renderOrdersList();
}

function subscribeToOrderUpdates() {
  window.addEventListener("yorkide:orders-updated", () => {
    cachedOrders = getLocalOrders().map(normalizeLocalOrder);
    renderOrdersList();
  });
  setInterval(() => { if (document.visibilityState === "visible") fetchOrdersFromSupabase(); }, 30000);
}

function getStatusBadgeClass(status = "") {
  const s = status.toLowerCase();
  if (s.includes("rejet")) return "order-badge badge-rejected";
  if (s.startsWith("livré") || s.startsWith("livre")) return "order-badge badge-delivered";
  if (s.includes("expéd") || s.includes("exped") || s.includes("livraison")) return "order-badge badge-shipping";
  if (s.includes("valid") || s.includes("prépar") || s.includes("prepar")) return "order-badge badge-validated";
  return "order-badge badge-pending";
}

function updateSummaryCounters(orders) {
  const totalEl = document.getElementById("totalOrdersCount");
  const activeEl = document.getElementById("activeOrdersCount");
  const deliveredEl = document.getElementById("deliveredOrdersCount");

  const isDone = (o) => /^livré/i.test(o.status || "");
  const delivered = orders.filter(isDone).length;
  const active = orders.filter((o) => !isDone(o) && !/rejet/i.test(o.status || "")).length;

  if (totalEl) totalEl.textContent = String(orders.length);
  if (activeEl) activeEl.textContent = String(Math.max(0, active));
  if (deliveredEl) deliveredEl.textContent = String(delivered);
}

function renderOrdersList() {
  const container = document.getElementById("allOrdersContainer");
  if (!container) return;

  const sortedOrders = [...cachedOrders].sort(
    (a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)
  );

  updateSummaryCounters(sortedOrders);

  const filtered =
    activeStatusFilter === "all"
      ? sortedOrders
      : sortedOrders.filter(
          (o) => (o.status || "").toLowerCase() === activeStatusFilter.toLowerCase()
        );

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-orders-card">
        ${
          activeStatusFilter === "all"
            ? "Aucune commande trouvée pour ce compte."
            : `Aucune commande avec le statut « ${activeStatusFilter} ».`
        }
      </div>
    `;
    return;
  }

  container.innerHTML = filtered
    .map((order) => {
      const code = String(order.code || order.id || "COMMANDE").replace(/^#/, "");
      const status = order.status || "En attente";
      const dateLabel = order.dateLabel || order.date || "Date non précisée";
      const mode = order.mode || "Livraison locale";
      const payment = order.payment || "MonCash";
      const itemsCount = order.itemsCount || 1;
      const total = order.total || "—";
      const waText = encodeURIComponent(
        `Bonjour Yorkide, je souhaite des infos sur ma commande #${code} (${status}).`
      );

      return `
        <article class="order-card">
          <div class="order-card-top">
            <div class="order-code-wrap">
              <strong>#${ykEsc(code)}</strong>
              <span class="order-date-text">${ykEsc(dateLabel)}</span>
            </div>
            <span class="${getStatusBadgeClass(status)}">${ykEsc(status)}</span>
          </div>

          <div class="order-meta-grid">
            <div class="order-meta-item">
              <span>Mode</span>
              <strong>${mode}</strong>
            </div>
            <div class="order-meta-item">
              <span>Paiement</span>
              <strong>${payment}</strong>
            </div>
            <div class="order-meta-item">
              <span>Articles</span>
              <strong>${itemsCount} article(s)</strong>
            </div>
            <div class="order-meta-item">
              <span>Statut actuel</span>
              <strong>${status}</strong>
            </div>
          </div>

          <div class="order-card-footer">
            <span class="order-total-price">${total}</span>
            <a href="https://wa.me/${window.YORKIDE_WHATSAPP || "50939371903"}?text=${waText}" target="_blank" rel="noopener" class="order-wa-btn">
              <i class="fa-brands fa-whatsapp"></i>
              <span>Question</span>
            </a>
          </div>
        </article>
      `;
    })
    .join("");
}

function initFilterTabs() {
  const buttons = document.querySelectorAll("#statusFilterBar .st-tab");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeStatusFilter = btn.dataset.status || "all";
      buttons.forEach((b) => b.classList.toggle("active", b === btn));
      renderOrdersList();
    });
  });
}

function updateCartBadge() {
  const badge = document.getElementById("navCartCount");
  if (!badge) return;
  try {
    const cart = JSON.parse(localStorage.getItem(SUIVI_KEYS.cart) || "[]");
    const totalQty = Array.isArray(cart)
      ? cart.reduce((sum, item) => sum + (Number(item.qty || item.quantity) || 1), 0)
      : 0;
    badge.textContent = String(totalQty);
  } catch (_) {
    badge.textContent = "0";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initFilterTabs();
  updateCartBadge();
  fetchOrdersFromSupabase();
  subscribeToOrderUpdates();
});