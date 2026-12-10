(function () {
  const WHATSAPP_NUMBER = window.YORKIDE_WHATSAPP || "50939371903";
  const HTG_PER_POINT = 0.5; // 1 pwen = 0,50 HTG
  const HTG_PER_USD = 132;

  const ZONE_FEES = {
    "Pétion-Ville — Bois Moquette": 100,
    "Pétion-Ville — Centre": 150,
    "Delma (1 à 75)": 150,
    "Tabarre / Croix-des-Bouquets": 250,
    "Retrait sur place — Yorkide": 0
  };

  let state = {
    source: "cart", // "cart" (pa gen aksè koupon/pwen isit la) | "buy_now" (gen aksè koupon/pwen)
    items: [],
    subtotalHtg: 0,
    couponCode: null,
    couponDiscountHtg: 0,
    pointsUsed: 0,
    pointsDiscountHtg: 0,
    deliveryZone: "Pétion-Ville — Bois Moquette",
    deliveryFeeHtg: 100,
    grandTotalHtg: 0,
    customer: {
      name: "Client Yorkide",
      phone: "",
      street: "Pétion-Ville — Bois Moquette",
      country: "Haïti"
    }
  };

  let reservedDirectPoints = 0;
  let orderCompleted = false;

  function showToast(msg) {
    const el = document.getElementById("ycToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__ycToastTimer);
    window.__ycToastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function readPointsPool() {
    const keys = ["yorkide_loyalty_points", "yorkide_user_points", "yorkidePoints"];
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (raw !== null && raw !== "" && !Number.isNaN(Number(raw))) {
        return Math.max(0, Math.floor(Number(raw)));
      }
    }
    return 0;
  }

  function writePointsPool(nextPts) {
    const clean = Math.max(0, Math.floor(Number(nextPts) || 0));
    localStorage.setItem("yorkide_loyalty_points", String(clean));
    localStorage.setItem("yorkide_user_points", String(clean));
    localStorage.setItem("yorkidePoints", String(clean));
    window.dispatchEvent(new CustomEvent("yorkide:pointsUpdated", { detail: { points: clean } }));
    window.dispatchEvent(new CustomEvent("yorkide:points-updated", { detail: { points: clean } }));
    return clean;
  }

  // Chaje adrès livrezon ki soti nan enskripsyon ak paramèt itilizatè a
  function loadProfileAndSettingsAddress() {
    let user = {};
    let settings = {};
    try {
      user = JSON.parse(localStorage.getItem("yorkide_current_user") || localStorage.getItem("yorkideCurrentUser") || "{}");
    } catch (_) {}
    try {
      settings = JSON.parse(localStorage.getItem("yorkide_settings") || localStorage.getItem("yorkideSettings") || "{}");
    } catch (_) {}

    const name =
      user.fullName ||
      user.name ||
      [user.prenom, user.nom].filter(Boolean).join(" ") ||
      settings.fullName ||
      "Client Yorkide";

    const phone =
      user.phone ||
      user.telephone ||
      user.whatsapp ||
      settings.phone ||
      localStorage.getItem("yorkideUserPhone") ||
      "+509 —";

    const zone =
      localStorage.getItem("yorkideDeliveryZone") ||
      settings.deliveryZone ||
      user.zone ||
      "Pétion-Ville — Bois Moquette";

    const street =
      localStorage.getItem("yorkideStreetAddress") ||
      localStorage.getItem("yorkideUserAddress") ||
      settings.address ||
      user.address ||
      user.adresse ||
      zone;

    const country =
      settings.country ||
      user.country ||
      user.pays ||
      localStorage.getItem("yorkideUserCountry") ||
      "Haïti";

    state.deliveryZone = zone;
    state.deliveryFeeHtg =
      ZONE_FEES[zone] !== undefined
        ? ZONE_FEES[zone]
        : Number(localStorage.getItem("yorkideDeliveryFeeHtg")) || 100;

    state.customer = { name, phone, street, country };
    renderAddressCard();
  }

  function renderAddressCard() {
    document.getElementById("ycAddrName").textContent = state.customer.name;
    document.getElementById("ycAddrPhone").textContent = state.customer.phone;
    document.getElementById("ycAddrStreet").textContent = state.customer.street;
    document.getElementById("ycAddrCountry").textContent = `${state.deliveryZone}, ${state.customer.country}`;
    document.getElementById("ycShipZoneInline").textContent = `· ${state.deliveryZone}`;
    document.getElementById("ycShipFeeInline").textContent = `${state.deliveryFeeHtg.toLocaleString("fr-FR")} HTG`;
  }

  // Detekte si kòmand lan soti nan Paj Pwodwi (Acheter maintenant) oswa nan Panier
  function detectOrderOrigin() {
    const params = new URLSearchParams(window.location.search);
    const urlSource = params.get("source");
    const buyNowRaw = localStorage.getItem("yorkideBuyNowItem");
    const pendingCartRaw = localStorage.getItem("yorkidePendingCheckout");
    const promoRow = document.getElementById("ycDirectPromoRow");
    const backLink = document.getElementById("ycBackLink");

    // 1. Soti dirèkteman nan Paj Pwodwi -> bay aksè pou mete coupon ak pwen
    if (urlSource === "product" || urlSource === "buy_now" || buyNowRaw) {
      let item = null;
      try {
        const parsed = JSON.parse(buyNowRaw || "null");
        item = Array.isArray(parsed) ? parsed[0] : parsed;
      } catch (_) {}

      if (!item) {
        item = {
          id: params.get("id") || "prod-direct",
          title: params.get("title") || "Produit Yorkide",
          priceHtg: Number(params.get("priceHtg")) || 2000,
          qty: Math.max(1, Number(params.get("qty")) || 1),
          size: params.get("size") || "",
          color: params.get("color") || "",
          img: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200&q=80"
        };
      }

      state.source = "buy_now";
      state.items = [{ ...item, qty: Math.max(1, Number(item.qty) || 1) }];
      if (promoRow) promoRow.style.display = "flex";
      if (backLink) backLink.href = "index.html";
      return;
    }

    // 2. Soti dirèkteman nan Panier -> pa bay aksè pou mete coupon ni pwen ankò
    if (pendingCartRaw) {
      try {
        const p = JSON.parse(pendingCartRaw);
        state.source = "cart";
        state.items = Array.isArray(p.items) ? p.items : [];
        state.couponCode = p.couponCode || null;
        state.couponDiscountHtg = Number(p.couponDiscountHtg) || 0;
        state.pointsUsed = Number(p.pointsUsed) || 0;
        state.pointsDiscountHtg = Number(p.pointsDiscountHtg) || 0;
        if (p.deliveryZone) {
          state.deliveryZone = p.deliveryZone;
          state.deliveryFeeHtg = Number(p.deliveryFeeHtg) ?? 100;
        }
        if (promoRow) promoRow.style.display = "none";
        if (backLink) backLink.href = "panier.html";
        return;
      } catch (_) {}
    }

    // Fallback si paj la ouvri poukont li
    state.source = "buy_now";
    state.items = [
      {
        id: "prod-1",
        title: "Produit Yorkide",
        priceHtg: 2000,
        qty: 1,
        img: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200&q=80"
      }
    ];
    if (promoRow) promoRow.style.display = "flex";
  }

  function renderItems() {
    const listEl = document.getElementById("ycItemsList");
    if (!listEl) return;

    const totalQty = state.items.reduce((acc, it) => acc + Math.max(1, Number(it.qty) || 1), 0);
    document.getElementById("ycHeaderCount").textContent = String(totalQty);
    document.getElementById("ycBtnCount").textContent = String(totalQty);

    listEl.innerHTML = state.items
      .map((item, idx) => {
        const unitHtg = Number(item.priceHtg) || Math.round((Number(item.priceUsd) || 10) * HTG_PER_USD);
        const qty = Math.max(1, Number(item.qty) || 1);
        const thumb = item.img || "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200&q=80";
        const variantStr = [
          item.size ? `Taille : ${item.size}` : "",
          item.color ? `Couleur : ${item.color}` : "",
          item.number ? `N° : ${item.number}` : ""
        ]
          .filter(Boolean)
          .join(" · ");

        const qtyOptions = [1, 2, 3, 4, 5, 6, 8, 10]
          .map((n) => `<option value="${n}" ${n === qty ? "selected" : ""}>${n}</option>`)
          .join("");

        return `
          <div class="yc-item-row">
            <img src="${ykEsc(thumb)}" alt="${ykEsc(item.title || "Produit")}" class="yc-item-thumb" />
            <div class="yc-item-body">
              <div class="yc-item-title">${ykEsc(item.title || "Produit Yorkide")}</div>
              ${variantStr ? `<div class="yc-item-variant">${ykEsc(variantStr)}</div>` : ""}
              <div class="yc-item-bottom">
                <span class="yc-item-price">${(unitHtg * qty).toLocaleString("fr-FR")} HTG</span>
                <select class="yc-qty-select" onchange="updateCheckoutItemQty(${idx}, this.value)">
                  ${qtyOptions}
                </select>
              </div>
            </div>
          </div>`;
      })
      .join("");
  }

  window.updateCheckoutItemQty = function (idx, newQty) {
    if (!state.items[idx]) return;
    state.items[idx].qty = Math.max(1, Number(newQty) || 1);
    renderItems();
    recalculateTotals();
  };

  function evaluateDirectCoupon(subtotal) {
    const code = (localStorage.getItem("yorkideDirectCoupon") || "").trim().toUpperCase();
    const hintEl = document.getElementById("ycModalCouponHint");
    if (!code) {
      if (hintEl) hintEl.textContent = "Limite de 1 coupon par achat. Le coupon ne s'applique pas aux frais de livraison.";
      return { code: null, discountHtg: 0 };
    }

    let discount = 0;
    let sbPending = false;
    if (window.YorkideSync && window.YorkideSync.enabled) {
      // Avec Supabase : seul un coupon validé par le SERVEUR compte (voir fetchCheckoutQuote)
      let sc = null;
      try { sc = JSON.parse(localStorage.getItem("yorkideServerCoupon") || "null"); } catch (_) {}
      if (!sc || String(sc.code).toUpperCase() !== code) {
        sbPending = true;
      } else if (subtotal >= (Number(sc.minSubtotalHtg) || 0)) {
        const val = Number(sc.discount_value) || 0;
        if (sc.discount_type === "percent") discount = Math.round((subtotal * val) / 100);
        else if (sc.discount_type === "fixed_htg") discount = val;
        else if (sc.discount_type === "fixed_usd") discount = Math.round(val * HTG_PER_USD);
      }
    } else if (code === "YORKIDE300") {
      discount = subtotal >= 3000 ? 300 : 0;
    } else if (code === "YORKIDE10" || code === "YORK10") {
      discount = Math.round(subtotal * 0.1);
    }

    if (hintEl) {
      hintEl.textContent =
        discount > 0
          ? `Coupon ${code} appliqué : -${discount.toLocaleString("fr-FR")} HTG.`
          : (sbPending ? `Vérification du coupon ${code}…` : `Coupon ${code} : montant minimum non atteint ou code invalide.`);
    }
    return { code, discountHtg: Math.min(subtotal, discount) };
  }

  // ---------- Vérification par le SERVEUR (quote_order) ----------
  let svTimer = null;
  function rawCouponCode() {
    return state.source === "buy_now"
      ? (localStorage.getItem("yorkideDirectCoupon") || "").trim().toUpperCase()
      : String(state.couponCode || "").trim().toUpperCase();
  }
  function checkoutVerifyKey() {
    return JSON.stringify([state.items.map((i) => [i.id, i.pid || "", Math.max(1, Number(i.qty) || 1)]), rawCouponCode(), Number(state.pointsUsed) || 0, state.deliveryZone]);
  }
  // Retourne "ok" (chiffres du serveur enregistrés), "retry" (un coupon ou un prix a été corrigé : recalculer) ou "error"
  async function fetchCheckoutQuote(key) {
    const code = rawCouponCode();
    const r = await window.YorkideSync.quote({ items: state.items, coupon: code || null, points: state.pointsUsed, zone: state.deliveryZone, pay: "MonCash" });
    if (!r.ok) { state.verifyError = r.error || "Impossible de vérifier les prix."; return "error"; }
    state.verifyError = "";
    const d = r.data;
    if (code && d.couponStatus === "invalid") {
      if (state.source === "buy_now") { localStorage.removeItem("yorkideDirectCoupon"); localStorage.removeItem("yorkideServerCoupon"); }
      else { state.couponCode = null; state.couponDiscountHtg = 0; }
      showToast(`Coupon ${code} invalide, expiré ou déjà utilisé`);
      return "retry";
    }
    if (state.source === "buy_now" && code && d.coupon) {
      const nxt = JSON.stringify(d.coupon);
      if (localStorage.getItem("yorkideServerCoupon") !== nxt) { localStorage.setItem("yorkideServerCoupon", nxt); return "retry"; }
    }
    let healed = false;
    state.items.forEach((it, i) => {
      const l = d.lines && d.lines[i];
      if (!l || l.unitHtg === undefined) return;
      const local = Number(it.priceHtg) || Math.round((Number(it.priceUsd) || 0) * HTG_PER_USD);
      if (local !== Number(l.unitHtg)) { it.priceHtg = Number(l.unitHtg); healed = true; }
    });
    if (healed) { renderItems(); return "retry"; }
    state.sv = d;
    state.svKey = key;
    return "ok";
  }
  function scheduleCheckoutVerify(key) {
    clearTimeout(svTimer);
    svTimer = setTimeout(async () => {
      const res = await fetchCheckoutQuote(key);
      if (res === "error") { if (state.verifyError) showToast(state.verifyError); return; }
      recalculateTotals();
    }, 300);
  }
  async function verifyCheckoutNow() {
    for (let n = 0; n < 4; n++) {
      recalculateTotals();
      clearTimeout(svTimer);
      const res = await fetchCheckoutQuote(checkoutVerifyKey());
      if (res === "error") return false;
      if (res === "ok") { recalculateTotals(); return state.verified; }
    }
    return false;
  }

  function recalculateTotals() {
    let articlesTotal = state.items.reduce((sum, item) => {
      const unitHtg = Number(item.priceHtg) || Math.round((Number(item.priceUsd) || 10) * HTG_PER_USD);
      return sum + unitHtg * Math.max(1, Number(item.qty) || 1);
    }, 0);

    state.subtotalHtg = articlesTotal;

    // Evènman admin : rediksyon sou tout komand + (opsyonèl) pwen dezaktive
    const YE = window.YorkideEvents;
    const evRes = YE ? YE.discountFor(articlesTotal) : { event: null, amount: 0 };
    const pointsBlockedNow = Boolean(YE && YE.pointsUseBlocked());

    // Si achat direct depuis page produit -> calcul coupon + points (3-5% avec coupon, 10-15% sans coupon)
    if (state.source === "buy_now") {
      const cRes = evaluateDirectCoupon(articlesTotal);
      state.couponCode = cRes.discountHtg > 0 ? cRes.code : null;
      state.couponDiscountHtg = cRes.discountHtg;

      const hasCoupon = state.couponDiscountHtg > 0;
      const range = document.getElementById("ycModalPtsRange");
      const ruleEl = document.getElementById("ycModalPtsRule");
      const pctTag = document.getElementById("ycModalPtsPctTag");
      const useCheck = document.getElementById("ycModalUsePtsCheck");

      if (range) {
        if (hasCoupon) {
          range.min = 3;
          range.max = 5;
          if (Number(range.value) < 3) range.value = 3;
          if (Number(range.value) > 5) range.value = 5;
          if (ruleEl) ruleEl.textContent = "Avec coupon : limite de 3% à 5% de vos points.";
        } else {
          range.min = 10;
          range.max = 15;
          if (Number(range.value) < 10) range.value = 10;
          if (Number(range.value) > 15) range.value = 15;
          if (ruleEl) ruleEl.textContent = "Sans coupon : limite de 10% à 15% de vos points.";
        }
      }

      const pct = Number(range?.value || (hasCoupon ? 3 : 10));
      if (pctTag) pctTag.textContent = `${pct}%`;

      const poolPts = readPointsPool() + reservedDirectPoints;
      if (useCheck) {
        if (pointsBlockedNow) useCheck.checked = false;
        useCheck.disabled = pointsBlockedNow;
      }
      const usePts = Boolean(useCheck?.checked) && !pointsBlockedNow;
      let usablePts = 0;
      let ptsDiscount = 0;

      if (usePts && poolPts > 0 && articlesTotal > 0) {
        usablePts = Math.min(poolPts, Math.max(1, Math.floor((poolPts * pct) / 100)));
        const maxEvt = Math.min(evRes.amount, Math.max(0, articlesTotal - state.couponDiscountHtg));
        ptsDiscount = Math.floor(Math.min(Math.max(0, articlesTotal - state.couponDiscountHtg - maxEvt), usablePts * HTG_PER_POINT));
        usablePts = Math.round(ptsDiscount / HTG_PER_POINT);
      }

      if (usablePts !== reservedDirectPoints) {
        writePointsPool(Math.max(0, poolPts - usablePts));
        reservedDirectPoints = usablePts;
      }

      state.pointsUsed = usablePts;
      state.pointsDiscountHtg = ptsDiscount;

      const poolLabel = document.getElementById("ycModalPtsPool");
      if (poolLabel) poolLabel.textContent = `${readPointsPool()} pts`;

      const promoSub = document.getElementById("ycPromoRowSub");
      if (promoSub) {
        const parts = [];
        if (state.couponCode) parts.push(`Coupon ${state.couponCode}`);
        if (state.pointsUsed > 0) parts.push(`${state.pointsUsed} pts utilisés`);
        promoSub.textContent = parts.length ? parts.join(" + ") : "Appuyez pour ajouter un coupon ou vos points";
      }
    }

    let eventDiscount = Math.min(evRes.amount, Math.max(0, articlesTotal - state.couponDiscountHtg));
    state.eventDiscountHtg = eventDiscount;
    state.eventId = evRes.event ? evRes.event.id : null;
    state.eventName = evRes.event ? evRes.event.name : null;
    state.noCashback = Boolean(YE && YE.pointsEarnBlocked());
    let afterDiscounts = Math.max(0, articlesTotal - eventDiscount - state.couponDiscountHtg - state.pointsDiscountHtg);
    state.grandTotalHtg = afterDiscounts + state.deliveryFeeHtg;

    // Avec Supabase : les chiffres du SERVEUR remplacent ceux du navigateur (et sont affichés AVANT le paiement)
    state.verified = false;
    if (window.YorkideSync && window.YorkideSync.enabled) {
      const svKey = checkoutVerifyKey();
      if (state.sv && state.svKey === svKey) {
        const d = state.sv;
        articlesTotal = Number(d.subtotal) || 0;
        state.subtotalHtg = articlesTotal;
        eventDiscount = Number(d.eventDiscount) || 0;
        state.eventDiscountHtg = eventDiscount;
        state.couponDiscountHtg = Number(d.couponDiscount) || 0;
        state.pointsDiscountHtg = Number(d.pointsDiscount) || 0;
        state.pointsUsed = Number(d.pointsUsed) || 0;
        state.deliveryFeeHtg = Number(d.deliveryFee) || 0;
        state.grandTotalHtg = Number(d.total) || 0;
        afterDiscounts = state.grandTotalHtg - state.deliveryFeeHtg;
        state.verified = true;
        try { renderAddressCard(); } catch (_) {}
      } else {
        scheduleCheckoutVerify(svKey);
      }
    }

    document.getElementById("ycTotalArticles").textContent = `${articlesTotal.toLocaleString("fr-FR")} HTG`;

    // Ligne "Evènman" (créée dynamiquement)
    let eRow = document.getElementById("ycEventDiscountRow");
    if (!eRow) {
      const srcRow = document.getElementById("ycCouponDiscountRow");
      if (srcRow) {
        eRow = srcRow.cloneNode(true);
        eRow.id = "ycEventDiscountRow";
        eRow.querySelectorAll("[id]").forEach((n) => { n.id = n.id.replace("Coupon", "Event"); });
        srcRow.parentNode.insertBefore(eRow, srcRow);
      }
    }
    if (eRow) {
      eRow.style.display = eventDiscount > 0 ? "flex" : "none";
      const first = eRow.querySelector("span");
      if (first) first.textContent = `${state.eventName || "Évènement"} (-${evRes.event ? evRes.event.discountPercent : 0}%) :`;
      const val = eRow.querySelector("strong");
      if (val) val.textContent = `-${eventDiscount.toLocaleString("fr-FR")} HTG`;
    }

    const cRow = document.getElementById("ycCouponDiscountRow");
    if (state.couponDiscountHtg > 0) {
      cRow.style.display = "flex";
      document.getElementById("ycAppliedCouponLabel").textContent = state.couponCode || "Promo";
      document.getElementById("ycCouponDiscountVal").textContent = `-${state.couponDiscountHtg.toLocaleString("fr-FR")} HTG`;
    } else {
      cRow.style.display = "none";
    }

    const pRow = document.getElementById("ycPointsDiscountRow");
    if (state.pointsDiscountHtg > 0) {
      pRow.style.display = "flex";
      document.getElementById("ycAppliedPointsLabel").textContent = `${state.pointsUsed} pts`;
      document.getElementById("ycPointsDiscountVal").textContent = `-${state.pointsDiscountHtg.toLocaleString("fr-FR")} HTG`;
    } else {
      pRow.style.display = "none";
    }

    document.getElementById("ycSubtotal").textContent = `${afterDiscounts.toLocaleString("fr-FR")} HTG`;
    document.getElementById("ycDeliveryFee").textContent = `${state.deliveryFeeHtg.toLocaleString("fr-FR")} HTG`;
    document.getElementById("ycGrandTotalTop").textContent = `${state.grandTotalHtg.toLocaleString("fr-FR")} HTG`;
    renderPay();
    document.getElementById("ycBottomGrandTotal").textContent = `${state.grandTotalHtg.toLocaleString("fr-FR")} HTG`;

    const totalSaved = eventDiscount + state.couponDiscountHtg + state.pointsDiscountHtg;
    document.getElementById("ycBottomSavedNote").textContent =
      totalSaved > 0
        ? `Économie appliquée : ${totalSaved.toLocaleString("fr-FR")} HTG`
        : `Livraison : ${state.deliveryZone}`;
  }

  // Modale Code de réduction & Points (uniquement si source === "buy_now")
  window.openPromoModal = function () {
    if (state.source !== "buy_now") return;
    const savedCode = localStorage.getItem("yorkideDirectCoupon") || "";
    const inp = document.getElementById("ycModalCouponInput");
    if (inp && !inp.value && savedCode) inp.value = savedCode;
    recalculateTotals();
    document.getElementById("ycPromoModal").classList.add("open");
  };

  window.closePromoModal = function () {
    document.getElementById("ycPromoModal").classList.remove("open");
    recalculateTotals();
  };

  window.applyModalCoupon = function () {
    const inp = document.getElementById("ycModalCouponInput");
    const code = (inp?.value || "").trim().toUpperCase();
    if (!code) {
      localStorage.removeItem("yorkideDirectCoupon");
      showToast("Coupon retiré");
    } else {
      localStorage.setItem("yorkideDirectCoupon", code);
      showToast(`Coupon ${code} appliqué`);
    }
    recalculateTotals();
  };

  window.onModalPointsToggle = function () {
    recalculateTotals();
  };

  window.onModalPointsSlider = function () {
    recalculateTotals();
  };

  // Modale Adresse (synchronisée avec les paramètres)
  window.openAddressModal = function () {
    document.getElementById("ycEditName").value = state.customer.name;
    document.getElementById("ycEditPhone").value = state.customer.phone === "+509 —" ? "" : state.customer.phone;
    document.getElementById("ycEditStreet").value = state.customer.street;
    document.getElementById("ycEditCountry").value = state.customer.country;

    const sel = document.getElementById("ycEditZone");
    if (sel) {
      Array.from(sel.options).forEach((opt) => {
        if (opt.value === state.deliveryZone) opt.selected = true;
      });
    }
    document.getElementById("ycAddressModal").classList.add("open");
  };

  window.closeAddressModal = function () {
    document.getElementById("ycAddressModal").classList.remove("open");
  };

  window.saveAddressFromModal = function () {
    const name = (document.getElementById("ycEditName").value || "").trim() || "Client Yorkide";
    const phone = (document.getElementById("ycEditPhone").value || "").trim() || "+509 —";
    const street = (document.getElementById("ycEditStreet").value || "").trim() || state.deliveryZone;
    const country = (document.getElementById("ycEditCountry").value || "").trim() || "Haïti";
    const sel = document.getElementById("ycEditZone");
    const zone = sel?.value || state.deliveryZone;
    const fee = Number(sel?.options[sel.selectedIndex]?.dataset?.fee ?? 100);

    state.customer = { name, phone, street, country };
    state.deliveryZone = zone;
    state.deliveryFeeHtg = fee;

    // Sauvegarde dans les paramètres pour les prochaines commandes
    localStorage.setItem("yorkideDeliveryZone", zone);
    localStorage.setItem("yorkideDeliveryFeeHtg", String(fee));
    localStorage.setItem("yorkideUserPhone", phone);
    localStorage.setItem("yorkideUserAddress", street);
    localStorage.setItem("yorkideUserCountry", country);
    if (window.YorkideSync) window.YorkideSync.saveAddress({ name, phone, street, zone, fee, country });

    renderAddressCard();
    recalculateTotals();
    closeAddressModal();
    showToast("Adresse mise à jour");
  };

  window.addEventListener("beforeunload", () => {
    if (!orderCompleted && reservedDirectPoints > 0) {
      const restored = readPointsPool() + reservedDirectPoints;
      reservedDirectPoints = 0;
      writePointsPool(restored);
    }
  });

  // ---------- Mode de paiement (MonCash / Natcash / WhatsApp ; Carte bientôt) ----------
  const PAY_NUMBERS = Object.assign({ moncash: "", natcash: "" }, window.YORKIDE_PAY || {});
  let payMethod = localStorage.getItem("yorkidePaymentMethod");
  if (!["MonCash", "Natcash", "WhatsApp"].includes(payMethod)) payMethod = "MonCash";

  function renderPay() {
    const info = document.getElementById("ycPayInfo");
    if (!info) return;
    document.querySelectorAll(".yc-pay-opt[data-method]").forEach((b) => b.classList.toggle("active", b.dataset.method === payMethod));
    const total = `${(state.grandTotalHtg || 0).toLocaleString("fr-FR")} HTG`;
    const digital = payMethod !== "WhatsApp";
    const box = document.getElementById("ycProofBox");
    if (box) box.style.display = digital ? "block" : "none";
    if (digital) {
      const num = PAY_NUMBERS[payMethod.toLowerCase()];
      info.innerHTML = `Envoyez exactement <strong>${total}</strong> (produits + livraison)${num ? ` au <strong>${num}</strong>` : ""} via ${payMethod}, puis importez la capture d'écran du paiement depuis votre galerie. Notre équipe vérifie votre paiement et valide votre commande : vous serez prévenu dès que c'est fait. Un montant différent du total sera refusé.`;
    } else {
      info.innerHTML = `Total de la commande : <strong>${total}</strong>. En appuyant sur « Envoyer sur WhatsApp », vous serez redirigé uniquement vers WhatsApp pour confirmer avec nous (livraison, prix, détails). Votre commande reste <strong>En attente de validation</strong> jusqu'à confirmation par Yorkide.`;
    }
    const lbl = document.getElementById("ycBtnLabel");
    if (lbl) lbl.textContent = digital ? "Validation de la commande" : "Envoyer sur WhatsApp";
  }
  window.selectPayMethod = function (m) {
    payMethod = m;
    localStorage.setItem("yorkidePaymentMethod", m);
    const err = document.getElementById("ycPayError"); if (err) err.textContent = "";
    renderPay();
  };

  // DERNIER BOUTON : Validation de la commande -> En attente dans Vous + WhatsApp
  function newRef() {
    return (window.YorkideSync && window.YorkideSync.newOrderRef) ? window.YorkideSync.newOrderRef() : "YK-" + Math.floor(10000000 + Math.random() * 90000000);
  }

  async function finalizeOrder() {
    // Dernier verrou : sans compte connecté, aucune commande n'est enregistrée ni envoyée sur WhatsApp
    if (window.YorkideSync && !window.YorkideSync.requireAccount()) return;
    const digital = payMethod !== "WhatsApp";
    const txId = "";
    const prevReserved = reservedDirectPoints;
    orderCompleted = true;
    reservedDirectPoints = 0;

    const orderRef = (window.__ykPay && window.__ykPay.ref) || newRef();
    const nowIso = new Date().toISOString();
    const waitLabel = digital ? "En attente" : "En attente de validation";

    const orderRecord = {
      id: orderRef,
      code: orderRef,
      ref: orderRef,
      status: waitLabel,
      date: "Aujourd'hui · " + waitLabel,
      dateLabel: "Aujourd'hui · " + waitLabel,
      client: state.customer.name,
      payMethod: payMethod,
      paymentStatus: digital ? "pending_verification" : "unpaid",
      expectedTotalHtg: state.grandTotalHtg,
      paymentTxId: "",
      customerName: state.customer.name,
      customerPhone: state.customer.phone,
      customerAddress: state.customer.street,
      customerCountry: state.customer.country,
      zone: state.deliveryZone,
      deliveryFeeHtg: state.deliveryFeeHtg,
      couponCode: state.couponCode,
      couponDiscountHtg: state.couponDiscountHtg,
      pointsUsed: state.pointsUsed,
      pointsDiscountHtg: state.pointsDiscountHtg,
      eventDiscountHtg: state.eventDiscountHtg || 0,
      eventId: state.eventId || null,
      eventName: state.eventName || null,
      noCashback: Boolean(state.noCashback),
      cashbackEligible: true,
      totalHtg: state.grandTotalHtg,
      items: state.items,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    // Avec Supabase, le SERVEUR enregistre la commande et vérifie / retire les points AVANT d'ouvrir WhatsApp
    if (!digital && window.YorkideAuth && window.YorkideAuth.enabled && window.YorkideSync && window.YorkideSync.pushOrder) {
      const sent = await window.YorkideSync.pushOrder(orderRecord);
      if (!sent || !sent.ok) {
        orderCompleted = false;
        reservedDirectPoints = prevReserved;
        showToast((sent && sent.error) || "Commande non enregistrée. Réessayez.");
        return;
      }
    }

    // Enregistre la commande "En attente" dans Vous
    const listA = JSON.parse(localStorage.getItem("yorkide_orders") || "[]");
    listA.unshift(orderRecord);
    localStorage.setItem("yorkide_orders", JSON.stringify(listA));

    const listB = JSON.parse(localStorage.getItem("yorkideOrders") || "[]");
    listB.unshift(orderRecord);
    localStorage.setItem("yorkideOrders", JSON.stringify(listB));

    localStorage.removeItem("yorkidePendingCheckout");
    localStorage.removeItem("yorkideBuyNowItem");
    localStorage.removeItem("yorkideBuyNowItem");
    localStorage.removeItem("yorkideDirectCoupon");

  // Statistiques de vente lues par l'admin (graphiques / produit le plus vendu)
    const salesList = JSON.parse(localStorage.getItem("yorkideSalesOrders") || "[]");
    (state.items || []).forEach((it) => {
      const u = Number(it.priceHtg) || Math.round((Number(it.priceUsd) || 10) * HTG_PER_USD);
      const q = Math.max(1, Number(it.qty) || 1);
      salesList.unshift({ product_title: it.title || "Produit", quantity: q, total_amount: u * q, time_to_sell_hours: null, created_at: nowIso, order_ref: orderRef });
    });
    localStorage.setItem("yorkideSalesOrders", JSON.stringify(salesList));
    if (window.YorkideTracker) window.YorkideTracker.trackEvent("purchase", { ref: orderRef, total_htg: state.grandTotalHtg });
    if (!digital && !(window.YorkideAuth && window.YorkideAuth.enabled) && window.YorkideSync && window.YorkideSync.pushOrder) window.YorkideSync.pushOrder(orderRecord);

  window.dispatchEvent(new CustomEvent("yorkide:orders-updated", { detail: orderRecord }));

    const lines = state.items
      .map((it) => {
        const u = Number(it.priceHtg) || Math.round((Number(it.priceUsd) || 10) * HTG_PER_USD);
        const q = Math.max(1, Number(it.qty) || 1);
        const opts = [it.size, it.color, it.number].filter(Boolean).join(" / ");
        return `• ${it.title || "Produit"}${opts ? ` (${opts})` : ""} x${q} = ${(u * q).toLocaleString("fr-FR")} HTG`;
      })
      .join("\n");

    const message = [
      `Bonjour Yorkide, validation de commande *${orderRef}* (Statut : ${waitLabel}) :`,
      `Client : ${state.customer.name} (${state.customer.phone})`,
      `Adresse : ${state.customer.street}, ${state.deliveryZone}, ${state.customer.country}`,
      `Articles :\n${lines}`,
      state.couponCode ? `Coupon : ${state.couponCode} (-${state.couponDiscountHtg.toLocaleString("fr-FR")} HTG)` : null,
      state.eventDiscountHtg > 0 ? `Événement ${state.eventName} : -${state.eventDiscountHtg.toLocaleString("fr-FR")} HTG` : null,
      state.pointsUsed > 0 ? `Points : ${state.pointsUsed} pts (-${state.pointsDiscountHtg.toLocaleString("fr-FR")} HTG)` : null,
      `Livraison : ${state.deliveryFeeHtg.toLocaleString("fr-FR")} HTG`,
      `*Total de la commande : ${state.grandTotalHtg.toLocaleString("fr-FR")} HTG*`
    ]
      .filter(Boolean)
      .join("\n");

    const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
    showToast("Commande enregistrée");

    setTimeout(() => {
      window.location.href = digital ? "vous.html" : waUrl;
    }, 350);
  }

  document.addEventListener("change", (e) => {
    if (e.target && e.target.id === "ycProofFile") {
      const f = e.target.files && e.target.files[0];
      const img = document.getElementById("ycProofPreview");
      if (f && img) { img.src = URL.createObjectURL(f); img.style.display = "block"; }
    }
  });

  window.validateOrderNow = async function () {
    // Compte actif ET connecté obligatoire (le jeton est vraiment vérifié/renouvelé)
    if (window.YorkideSync && window.YorkideSync.requireAccountAsync) {
      if (!(await window.YorkideSync.requireAccountAsync())) return;
    } else if (window.YorkideSync && !window.YorkideSync.requireAccount()) return;
    const stockProblem = window.YorkideEvents && window.YorkideEvents.checkStock(state.items);
    if (stockProblem) { showToast(stockProblem); return; }
    // Avec Supabase : le serveur recalcule le total AVANT que le client envoie sa capture de paiement
    if (window.YorkideSync && window.YorkideSync.enabled) {
      const before = state.grandTotalHtg;
      const okv = await verifyCheckoutNow();
      if (!okv) { showToast(state.verifyError || "Impossible de vérifier les prix. Réessayez."); return; }
      if (state.grandTotalHtg !== before) {
        showToast(`Le total a été mis à jour : ${state.grandTotalHtg.toLocaleString("fr-FR")} HTG. Vérifiez avant de payer.`);
        return;
      }
    }
    window.__ykPay = null;
    if (payMethod !== "WhatsApp") {
      const err = document.getElementById("ycPayError");
      const file = document.getElementById("ycProofFile")?.files?.[0];
      if (!file) { err.textContent = "Importez la capture d'écran de votre paiement " + payMethod + "."; document.getElementById("ycPaySection")?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
      if (!/^image\//.test(file.type) || file.size > 6 * 1024 * 1024) { err.textContent = "Image invalide (JPG/PNG, 6 Mo maximum)."; return; }
      const btn = document.getElementById("btnValidationCommande");
      const oldHtml = btn.innerHTML;
      btn.disabled = true; btn.textContent = "Envoi de la commande…"; err.textContent = "";
      const ref = newRef();
      let res = { status: "pending_verification" };
      if (window.YorkideSync && window.YorkideSync.submitPayment) {
        res = await window.YorkideSync.submitPayment({ ref, file, method: payMethod, expected: state.grandTotalHtg, pointsUsed: state.pointsUsed, coupon: state.couponCode || null, customer: state.customer, zone: state.deliveryZone, fee: state.deliveryFeeHtg, items: state.items });
      }
      btn.disabled = false; btn.innerHTML = oldHtml;
      if (res.status === "rejected") { err.textContent = res.message || "Commande refusée."; return; }
      if (res.status === "error") { err.textContent = res.message || "Erreur. Réessayez."; return; }
      window.__ykPay = { ref, status: res.status };
    }
    await finalizeOrder();
  };

  document.addEventListener("DOMContentLoaded", () => {
    loadProfileAndSettingsAddress();
    detectOrderOrigin();
    renderItems();
    recalculateTotals();
  });
})();