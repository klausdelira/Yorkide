// =========================================================
// YORKIDE — tracker.js (Trafic visiteurs/entrées/sorties + Pop-up & Coupon)
// =========================================================

(function () {
  const VISITOR_KEY = "yorkideVisitorId";
  const SEEN_POPUPS_KEY = "yorkideSeenPopups";

  // Optionnel : si vous configurez Supabase sur la page via window.YORKIDE_SUPABASE = { url, anonKey }
  const sbConfig = window.YORKIDE_SUPABASE || null;

  function getVisitorId() {
    let vid = localStorage.getItem(VISITOR_KEY);
    if (!vid) {
      vid = "ykv_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(VISITOR_KEY, vid);
    }
    return vid;
  }

  function getCurrentUser() {
    try {
      return JSON.parse(localStorage.getItem("yorkideCurrentUser")) || null;
    } catch (_) {
      return null;
    }
  }

  function incrementLocalCounter(key, amount = 1) {
    const prev = Number(localStorage.getItem(key)) || 0;
    localStorage.setItem(key, String(prev + amount));
  }

  async function sendToSupabaseTable(table, payload) {
    if (!sbConfig || !sbConfig.url || !sbConfig.anonKey) return null;
    try {
      const res = await fetch(`${sbConfig.url}/rest/v1/${table}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: sbConfig.anonKey,
          Authorization: `Bearer ${sbConfig.anonKey}`,
          Prefer: "return=representation"
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  async function fetchActiveMessagesFromSupabase() {
    if (!sbConfig || !sbConfig.url || !sbConfig.anonKey) return null;
    try {
      const url = `${sbConfig.url}/rest/v1/screen_messages?is_active=eq.true&order=created_at.desc&limit=5`;
      const res = await fetch(url, {
        headers: {
          apikey: sbConfig.anonKey,
          Authorization: `Bearer ${sbConfig.anonKey}`
        }
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  function logTrafficEvent(eventType, extraMeta = {}) {
    const visitorId = getVisitorId();
    const user = getCurrentUser();
    const isMember = Boolean(user && (user.name || user.email || user.phone));
    const pagePath = window.location.pathname.split("/").pop() || "index.html";

    // Compteurs locaux pour aperçu immédiat dans l'admin
    if (eventType === "visit") {
      incrementLocalCounter("yorkideTotalVisits", 1);
      if (!isMember) {
        incrementLocalCounter("yorkideGuestVisits", 1);
      }
    } else if (eventType === "entry") {
      incrementLocalCounter("yorkideEntriesCount", 1);
    } else if (eventType === "exit") {
      incrementLocalCounter("yorkideExitsCount", 1);
    } else if (eventType === "spin") {
      incrementLocalCounter("yorkideSpinsCount", 1);
    }

    const eventRow = {
      visitor_id: visitorId,
      event_type: eventType,
      page_path: pagePath,
      meta: {
        is_member: isMember,
        user_id: user && user.id ? user.id : null,
        ...extraMeta
      }
    };

    // Enregistrement journal local récent
    try {
      const logs = JSON.parse(localStorage.getItem("yorkideTrafficLogs")) || [];
      logs.unshift({ ...eventRow, created_at: new Date().toISOString() });
      localStorage.setItem("yorkideTrafficLogs", JSON.stringify(logs.slice(0, 100)));
    } catch (_) {}

    sendToSupabaseTable("traffic_events", eventRow);
  }

  function getEligibleMessage(messages) {
    if (!Array.isArray(messages) || messages.length === 0) return null;
    const seenIds = new Set(JSON.parse(localStorage.getItem(SEEN_POPUPS_KEY) || "[]"));
    const user = getCurrentUser();
    const isMember = Boolean(user && (user.name || user.email || user.phone));

    return (
      messages.find((msg) => {
        if (!msg || msg.is_active === false) return false;
        if (seenIds.has(String(msg.id))) return false;
        if (msg.audience === "guests" && isMember) return false;
        if (msg.audience === "members" && !isMember) return false;
        if (msg.audience === "specific_user") {
          return Boolean(user && msg.target_profile_id && [user.id, user.phone].some((v) => v && String(v) === String(msg.target_profile_id)));
        }
        return true;
      }) || null
    );
  }

  function closePopup(msgId) {
    const backdrop = document.getElementById("ykPopupBackdrop");
    if (backdrop) backdrop.classList.remove("show");
    if (msgId) {
      const seen = new Set(JSON.parse(localStorage.getItem(SEEN_POPUPS_KEY) || "[]"));
      seen.add(String(msgId));
      localStorage.setItem(SEEN_POPUPS_KEY, JSON.stringify(Array.from(seen)));
    }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderPopup(msg) {
    if (!msg) return;
    document.getElementById("ykPopupBackdrop")?.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "ykPopupBackdrop";
    backdrop.className = "yk-popup-backdrop show";

    const imgHtml = msg.image_url
      ? `<img src="${esc(msg.image_url)}" alt="${esc(msg.title || "Yorkide")}" class="yk-popup-img">`
      : "";

    const couponHtml = msg.coupon_code
      ? `
        <div class="yk-coupon-box">
          <span class="yk-coupon-code" id="ykCouponValue">${esc(msg.coupon_code)}</span>
          <button type="button" class="yk-coupon-btn" id="ykCopyCouponBtn">Utiliser le coupon</button>
        </div>`
      : "";

    backdrop.innerHTML = `
      <div class="yk-popup-card" role="dialog" aria-modal="true">
        <div class="yk-popup-head">
          <span class="yk-popup-tag">${msg.audience === "specific_user" ? "🎁 CADEAU REÇU" : "YORKIDE · OFFRE"}</span>
          <button type="button" class="yk-popup-close" id="ykClosePopupBtn" aria-label="Fermer">&times;</button>
        </div>
        ${imgHtml}
        <div class="yk-popup-body">
          <h3>${esc(msg.title || "Cadeau & Promotion")}</h3>
          <p>${esc(msg.body_text || "")}</p>
          ${couponHtml}
          <button type="button" class="yk-popup-cta" id="ykOkPopupBtn">Continuer</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    document.getElementById("ykClosePopupBtn").addEventListener("click", () => closePopup(msg.id));
    document.getElementById("ykOkPopupBtn").addEventListener("click", () => closePopup(msg.id));

    const copyBtn = document.getElementById("ykCopyCouponBtn");
    if (copyBtn && msg.coupon_code) {
      copyBtn.addEventListener("click", () => {
        localStorage.setItem("yorkideAppliedCoupon", msg.coupon_code);
        try {
          const avail = JSON.parse(localStorage.getItem("yorkide_available_coupons") || "[]");
          if (!avail.some((c) => c.code === msg.coupon_code)) {
            avail.unshift({ code: msg.coupon_code, discountLabel: "Cadeau", tag: "Cadeau", description: msg.title || "Cadeau Yorkide" });
            localStorage.setItem("yorkide_available_coupons", JSON.stringify(avail));
            window.dispatchEvent(new CustomEvent("yorkide:coupons-updated"));
          }
        } catch (_) {}
        navigator.clipboard?.writeText(msg.coupon_code);
        copyBtn.textContent = "Coupon appliqué ✓";
      });
    }
  }

  async function initScreenMessages() {
    let messages = await fetchActiveMessagesFromSupabase();
    if (!messages) {
      try {
        messages = JSON.parse(localStorage.getItem("yorkideScreenMessages")) || [];
      } catch (_) {
        messages = [];
      }
    }
    const chosen = getEligibleMessage(messages);
    if (chosen) {
      setTimeout(() => renderPopup(chosen), 600);
    }
  }

  // Exposition utilitaire pour l'admin ou d'autres scripts (ex: tirage / commande)
  window.YorkideTracker = {
    trackEvent: logTrafficEvent,
    getVisitorId: getVisitorId
  };

  // Suivi automatique : visite + entrée à l'ouverture, sortie à la fermeture/changement d'onglet
  logTrafficEvent("visit");
  logTrafficEvent("entry");

  let exitLogged = false;
  function handleExitOnce() {
    if (exitLogged) return;
    exitLogged = true;
    logTrafficEvent("exit");
  }

  window.addEventListener("pagehide", handleExitOnce);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      handleExitOnce();
    } else if (document.visibilityState === "visible") {
      exitLogged = false;
      logTrafficEvent("entry");
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initScreenMessages);
  } else {
    initScreenMessages();
  }
})();