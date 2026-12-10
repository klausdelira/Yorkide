// =========================================================
// YORKIDE — parametres.js (Adresse -> Frais, Haïti/USA & Déconnexion)
// =========================================================

(function () {
  const HTG_RATE = 132;
  const countries = ["Haïti", "États-Unis", "République dominicaine"];
  const languages = ["Français", "Créole haïtien", "English"];

  function getCurrency() {
    return localStorage.getItem("yorkideCurrency") || "Gourdes";
  }

  function formatFee(feeHtg) {
    const numHtg = Number(feeHtg) || 100;
    if (getCurrency() === "$ US") {
      return `$${(numHtg / HTG_RATE).toFixed(2)}`;
    }
    return `${numHtg} HTG`;
  }

  function showToast(msg) {
    const el = document.getElementById("paramToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__prToast);
    window.__prToast = setTimeout(() => el.classList.remove("show"), 2000);
  }

  function refreshAccountUI() {
    const rawUser = localStorage.getItem("yorkideCurrentUser");
    let userObj = null;
    try {
      userObj = rawUser ? JSON.parse(rawUser) : null;
    } catch (_) {
      userObj = null;
    }

    const statusEl = document.getElementById("accountStatusText");
    const logoutBtn = document.getElementById("logoutBtn");

    if (userObj && (userObj.name || userObj.email || userObj.phone)) {
      statusEl.textContent = userObj.name || userObj.email || userObj.phone;
      logoutBtn.disabled = false;
      logoutBtn.classList.remove("disabled-state");
    } else {
      statusEl.textContent = "Non connecté";
      logoutBtn.disabled = true;
      logoutBtn.classList.add("disabled-state");
    }
  }

  function refreshUI() {
    const country = localStorage.getItem("yorkideCountry") || "Haïti";
    const language = localStorage.getItem("yorkideLanguage") || "Français";
    const currency = getCurrency();
    const payment = localStorage.getItem("yorkidePaymentMethod") || "MonCash";
    const address =
      localStorage.getItem("yorkideFullAddress") ||
      localStorage.getItem("yorkideDeliveryZone") ||
      "Pétion-Ville — Bois Moquette";
    const baseZone = localStorage.getItem("yorkideDeliveryZone") || "Pétion-Ville — Bois Moquette";
    const feeHtg = Number(localStorage.getItem("yorkideDeliveryFeeHtg")) || 100;

    document.getElementById("countryValText").textContent = country;
    document.getElementById("languageValText").textContent = language;
    document.getElementById("currencyValText").textContent = currency;
    document.getElementById("paymentValText").textContent = payment;
    document.getElementById("addressValText").textContent = address;
    document.getElementById("deliveryFeeDisplay").textContent = formatFee(feeHtg);

    document.querySelectorAll(".zone-choice").forEach((btn) => {
      if (btn.dataset.addr) {
        btn.classList.toggle("selected", btn.dataset.addr === baseZone);
      }
    });

    refreshAccountUI();
  }

  window.cycleCountry = function () {
    const current = localStorage.getItem("yorkideCountry") || "Haïti";
    const next = countries[(countries.indexOf(current) + 1) % countries.length];
    localStorage.setItem("yorkideCountry", next);

    if (next === "Haïti") {
      localStorage.setItem("yorkideLanguage", "Français");
      localStorage.setItem("yorkideCurrency", "Gourdes");
    } else if (next === "États-Unis") {
      localStorage.setItem("yorkideLanguage", "Français");
      localStorage.setItem("yorkideCurrency", "Gourdes");
    }

    refreshUI();
    showToast(`Pays : ${next}`);
  };

  window.cycleLanguage = function () {
    const current = localStorage.getItem("yorkideLanguage") || "Français";
    const next = languages[(languages.indexOf(current) + 1) % languages.length];
    localStorage.setItem("yorkideLanguage", next);
    refreshUI();
    showToast(`Langue : ${next}`);
  };

  window.cycleCurrency = function () {
    localStorage.setItem("yorkideCurrency", "Gourdes");
    refreshUI();
    showToast("Devise : Gourdes (fixe)");
  };

  window.openAddressModal = function () {
    document.getElementById("customStreetInput").value =
      localStorage.getItem("yorkideStreetAddress") || "";
    document.getElementById("addressModal").classList.add("show");
  };

  window.closeAddressModal = function () {
    document.getElementById("addressModal").classList.remove("show");
  };

  window.pickAddressZone = function (btnEl) {
    const addr = btnEl.dataset.addr;
    const fee = Number(btnEl.dataset.fee) || 100;
    localStorage.setItem("yorkideDeliveryZone", addr);
    localStorage.setItem("yorkideDeliveryFeeHtg", String(fee));
    localStorage.removeItem("yorkideFullAddress");
    if (window.YorkideSync) window.YorkideSync.saveAddress({ zone: addr, fee });
    refreshUI();
    showToast(`${addr} (${fee} HTG)`);
  };

  window.saveCustomAddress = function () {
    const street = (document.getElementById("customStreetInput").value || "").trim();
    const baseZone = localStorage.getItem("yorkideDeliveryZone") || "Pétion-Ville — Bois Moquette";
    const fullLabel = street ? `${baseZone} — ${street}` : baseZone;

    localStorage.setItem("yorkideStreetAddress", street);
    localStorage.setItem("yorkideFullAddress", fullLabel);
    if (window.YorkideSync) window.YorkideSync.saveAddress({ street, zone: baseZone });
    closeAddressModal();
    refreshUI();
    showToast("Adresse enregistrée");
  };

  window.openPaymentModal = function () {
    document.getElementById("paymentModal").classList.add("show");
  };

  window.closePaymentModal = function () {
    document.getElementById("paymentModal").classList.remove("show");
  };

  window.pickPaymentMethod = function (method) {
    localStorage.setItem("yorkidePaymentMethod", method);
    closePaymentModal();
    refreshUI();
    showToast(`Paiement : ${method}`);
  };

  window.shareYorkide = function () {
    window.open(
      `https://wa.me/?text=${encodeURIComponent("Découvrez Yorkide : " + window.location.origin)}`,
      "_blank"
    );
  };

  window.signOutAccount = function () {
    if (!localStorage.getItem("yorkideCurrentUser")) {
      showToast("Aucun compte connecté");
      return;
    }
    if (window.YorkideAuth && window.YorkideAuth.enabled) window.YorkideAuth.signOut();
    localStorage.removeItem("yorkideCurrentUser");
    localStorage.removeItem("yorkide_current_user");
    refreshAccountUI();
    showToast("Déconnecté");
  };

  refreshUI();
})();