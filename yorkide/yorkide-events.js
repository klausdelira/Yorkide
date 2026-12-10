// =========================================================
// YORKIDE — yorkide-events.js
// Pwen (1 pwen = 0,50 HTG), cashback 5 % an pwen, evènman admin
// (rediksyon, achte ak pwen), tèm evènman, mesaj/kado pou yon kont.
// Chaje APRÈ yorkide-sync.js sou chak paj kliyan (ak sou admin.html pou helper yo).
// =========================================================
(function () {
  "use strict";

  var L = window.localStorage;
  var IS_ADMIN = /admin\.html$/.test(location.pathname);

  var POINT_VALUE_HTG = 0.5;   // 1 pwen = 0,50 HTG
  var CASHBACK_RATE = 0.05;    // 5 % an pwen sou chak acha
  var HTG_PER_USD = 132;
  var CASHBACK_OK_STATUS = ["Validée", "En préparation", "En livraison", "Livré"];

  var sb = window.YORKIDE_SUPABASE || {};
  var sbOn = Boolean(sb.url && sb.anonKey);

  function J(k, d) { try { var v = JSON.parse(L.getItem(k)); return v == null ? d : v; } catch (_) { return d; } }
  function S(k, v) { try { L.setItem(k, JSON.stringify(v)); } catch (_) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  // ---------- Pwen <-> Gourdes (HTG) ----------
  function ptsToHtg(p) { return (Number(p) || 0) * POINT_VALUE_HTG; }
  function htgToPts(h) { return Math.ceil((Number(h) || 0) / POINT_VALUE_HTG); }
  function fmtHtg(n) { return (Number(n) || 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " HTG"; }

  // ---------- Evènman ----------
  function allEvents() { var l = J("yorkideEvents", []); return Array.isArray(l) ? l : []; }
  function eventState(e, t) {
    if (!e || e.enabled === false) return "off";
    var s = Date.parse(e.start), en = Date.parse(e.end);
    if (isNaN(s) || isNaN(en)) return "off";
    t = t || Date.now();
    if (t < s) return "upcoming";
    if (t >= en) return "ended";
    return "active";
  }
  function activeEvents() { return allEvents().filter(function (e) { return eventState(e) === "active"; }); }
  function discountEvent() {
    var best = null;
    activeEvents().forEach(function (e) {
      if (e.type === "discount" && Number(e.discountPercent) > 0 && (!best || e.discountPercent > best.discountPercent)) best = e;
    });
    return best;
  }
  function discountFor(subtotal) {
    var e = discountEvent();
    if (!e) return { event: null, amount: 0 };
    return { event: e, amount: Math.round((Number(subtotal) || 0) * Number(e.discountPercent) / 100) };
  }
  function pointsUseBlocked() { return activeEvents().some(function (e) { return e.type === "discount" && e.blockPointsUse; }); }
  function pointsEarnBlocked() { return activeEvents().some(function (e) { return e.type === "discount" && e.blockPointsEarn; }); }

  // Pwodwi ki disponib ak pwen pandan yon evènman "achte ak pwen"
  function pointsOffer(prod) {
    if (!prod) return null;
    var id = String(prod.id), found = null;
    activeEvents().forEach(function (e) {
      if (found || e.type !== "points_buy") return;
      if ((e.productIds || []).map(String).indexOf(id) < 0) return;
      var custom = e.pointsPrices && Number(e.pointsPrices[id]);
      var unitHtg = Math.round((Number(prod.priceUsd) || 0) * HTG_PER_USD);
      found = { event: e, points: custom > 0 ? custom : htgToPts(unitHtg) };
    });
    return found;
  }

  // ---------- Kont / pwen kliyan ----------
  function currentUser() { return J("yorkide_current_user", null) || J("yorkideCurrentUser", null); }
  function currentAccount() {
    var cur = currentUser(); if (!cur) return null;
    var accs = J("yorkideAccounts", []);
    for (var i = 0; i < accs.length; i++) {
      var a = accs[i];
      if (a && ((cur.phone && a.phone === cur.phone) || (cur.email && a.email && String(a.email).toLowerCase() === String(cur.email).toLowerCase()))) return a;
    }
    return null;
  }
  function getPts() {
    return parseInt(L.getItem("yorkide_loyalty_points") || L.getItem("yorkide_user_points") || L.getItem("yorkidePoints") || "0", 10) || 0;
  }
  // Ajoute/retire pwen (delta) nan tout kote ke sit la li pwen yo, san double-konte ak syncAdminPoints
  function applyDelta(delta, reason) {
    delta = Math.round(Number(delta) || 0);
    if (!delta) return getPts();
    var next = Math.max(0, getPts() + delta);
    ["yorkide_loyalty_points", "yorkide_user_points", "yorkidePoints"].forEach(function (k) { L.setItem(k, String(next)); });
    var cur = currentUser();
    if (cur) { cur.points = next; S("yorkide_current_user", cur); S("yorkideCurrentUser", cur); }
    var accs = J("yorkideAccounts", []), acc = currentAccount();
    if (acc) {
      accs.forEach(function (a) {
        if (a && a.phone === acc.phone) {
          a.points = Math.max(0, (Number(a.points) || 0) + delta);
          var key = "yorkideAdminPtsSeen:" + a.phone, seen = L.getItem(key);
          if (seen !== null) L.setItem(key, String(Math.max(0, (Number(seen) || 0) + delta)));
        }
      });
      S("yorkideAccounts", accs);
      var logs = J("yorkidePointLogs", []);
      logs.unshift({ member: acc.name || acc.phone, delta: delta, reason: reason || "Mouvement de points", created_at: new Date().toISOString() });
      S("yorkidePointLogs", logs.slice(0, 50));
    }
    window.dispatchEvent(new CustomEvent("yorkide:pointsUpdated", { detail: { points: next } }));
    window.dispatchEvent(new CustomEvent("yorkide:points-updated", { detail: { points: next } }));
    return next;
  }

  function popup(icon, title, text) {
    if (IS_ADMIN) return;
    if (window.YorkideSync && window.YorkideSync.popup) window.YorkideSync.popup(icon, title, text);
  }

  // ---------- Cashback 5 % an pwen (kredite lè admin valide kòmand lan) ----------
  function processOrderPoints() {
    if (IS_ADMIN || sbOn) return;   // avec Supabase : cashback et remboursement sont faits par le SERVEUR
    var cust = J("yorkide_orders", []), adm = J("yorkideOrders", []);
    if (!Array.isArray(cust)) return;
    var admBy = {};
    (Array.isArray(adm) ? adm : []).forEach(function (o) { if (o) admBy[String(o.id || o.ref)] = o; });
    var changed = false;
    cust.forEach(function (o) {
      if (!o) return;
      var a = admBy[String(o.id || o.ref)];
      var st = (a && a.status) || o.status;
      // Ranbouse pwen si kòmand lan rejte (kòmand "Points" oswa lòt)
      if (st === "Rejetée" && o.pointsUsed > 0 && !o.pointsRefunded) {
        o.pointsRefunded = true; changed = true;
        applyDelta(o.pointsUsed, "Remboursement commande " + (o.ref || o.id));
        popup("↩️", "Points remboursés", o.pointsUsed + " points ont été rendus à votre compte.");
      }
      // Cashback
      if (o.cashbackEligible && !o.noCashback && !o.cashbackCredited && CASHBACK_OK_STATUS.indexOf(st) >= 0) {
        var base = Math.max(0, (Number(o.totalHtg) || 0) - (Number(o.deliveryFeeHtg) || 0));
        var pts = Math.floor(base * CASHBACK_RATE / POINT_VALUE_HTG);
        o.cashbackCredited = true; o.cashbackPoints = pts; changed = true;
        if (pts > 0) {
          applyDelta(pts, "Cashback 5% commande " + (o.ref || o.id));
          popup("🪙", "+" + pts + " points offerts !", "5 % de votre achat vous est rendu en points (≈ " + fmtHtg(ptsToHtg(pts)) + ").");
        }
      }
    });
    if (changed) {
      S("yorkide_orders", cust);
      var flags = {}; cust.forEach(function (o) { if (o) flags[String(o.id || o.ref)] = o; });
      if (Array.isArray(adm)) {
        adm.forEach(function (m) {
          var o = m && flags[String(m.id || m.ref)];
          if (o) { m.cashbackCredited = o.cashbackCredited; m.cashbackPoints = o.cashbackPoints; m.pointsRefunded = o.pointsRefunded; }
        });
        S("yorkideOrders", adm);
      }
      window.dispatchEvent(new Event("yorkide:orders-updated"));
    }
  }


  // ---------- Limit pwen pa kliyan (admin kapab chanje l) ----------
  var DEFAULT_POINTS_LIMIT = 10000;
  function limitOf(ev) {
    if (ev && ev.maxPointsPerCustomer != null && ev.maxPointsPerCustomer !== "") return Number(ev.maxPointsPerCustomer) || 0; // 0 = san limit
    var d = L.getItem("yorkidePointsLimitDefault");
    return d === null ? DEFAULT_POINTS_LIMIT : (Number(d) || 0);
  }
  function pointsSpentInEvent(evId) {
    var spent = 0;
    J("yorkide_orders", []).forEach(function (o) {
      if (o && o.eventId === evId && o.payMethod === "Points" && o.status !== "Rejetée") spent += Number(o.pointsUsed) || 0;
    });
    return spent;
  }
  function pointsRemaining(ev) {
    var lim = limitOf(ev);
    return lim > 0 ? Math.max(0, lim - pointsSpentInEvent(ev.id)) : Infinity;
  }

  // ---------- Stok ----------
  // null = pwodwi pa swiv ; nonb = kantite ki rete
  function stockOf(prod) {
    if (!prod) return null;
    // Le stock vient de Supabase (products.stock_qty), pas du navigateur
    return prod.stockTracked ? Math.max(0, Number(prod.stock) || 0) : null;
  }
  function findProduct(id) {
    var list = (typeof YORKIDE_PRODUCTS !== "undefined" && Array.isArray(YORKIDE_PRODUCTS)) ? YORKIDE_PRODUCTS : [];
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    return null;
  }
  function checkStock(items) {
    var need = {};
    (items || []).forEach(function (it) { if (it && it.id != null) need[it.id] = (need[it.id] || 0) + (Number(it.qty) || 1); });
    for (var id in need) {
      var p = findProduct(id), st = p ? stockOf(p) : null;
      if (st !== null && need[id] > st) return st <= 0 ? "« " + p.title + " » est épuisé." : "« " + p.title + " » : il ne reste que " + st + " en stock.";
    }
    return null;
  }

  // ---------- Achte pwodwi ak pwen (evènman "points_buy") ----------
  function buyWithPoints(o) {
    if (window.YorkideSync && window.YorkideSync.requireAccount && !window.YorkideSync.requireAccount()) return false;
    var offer = pointsOffer(o.prod);
    if (!offer) { popup("⏰", "Offre terminée", "Cet achat par points n'est plus disponible."); return false; }
    var qty = Math.max(1, Number(o.qty) || 1);
    var cost = offer.points * qty, bal = getPts();
    var stockMsg = checkStock([{ id: o.prod.id, qty: qty }]);
    if (stockMsg) { popup("📦", "Stock insuffisant", stockMsg); return false; }
    var remaining = pointsRemaining(offer.event);
    if (cost > remaining) {
      popup("🚫", "Limite de points atteinte", "Cet événement limite les achats à " + limitOf(offer.event).toLocaleString("fr-FR") + " pts par client. Il vous reste " + remaining.toLocaleString("fr-FR") + " pts à dépenser.");
      return false;
    }
    if (bal < cost) {
      popup("🪙", "Points insuffisants", "Il faut " + cost + " pts (≈ " + fmtHtg(ptsToHtg(cost)) + "). Votre solde : " + bal + " pts.");
      return false;
    }
    if (!window.confirm("Payer " + cost + " pts (≈ " + fmtHtg(ptsToHtg(cost)) + ") pour « " + o.title + " » x" + qty + " ?\nIl vous restera " + (bal - cost) + " pts.")) return false;

    var cur = currentUser() || {};
    var ref = (window.YorkideSync && window.YorkideSync.newOrderRef) ? window.YorkideSync.newOrderRef() : "YK-" + Math.floor(10000000 + Math.random() * 90000000);
    var nowIso = new Date().toISOString();
    var rawFee = L.getItem("yorkideDeliveryFeeHtg"), fee = rawFee === null ? 100 : Number(rawFee); if (isNaN(fee)) fee = 100;
    var unitValue = ptsToHtg(offer.points);
    var rec = {
      id: ref, code: ref, ref: ref, status: "En attente de validation",
      date: "Aujourd'hui · En attente de validation", dateLabel: "Aujourd'hui · En attente de validation",
      client: cur.name || "Client Yorkide", payMethod: "Points", paymentStatus: "paid_points",
      expectedTotalHtg: fee, paymentTxId: "",
      customerName: cur.name || "Client Yorkide", customerPhone: cur.phone || L.getItem("yorkideUserPhone") || "",
      customerAddress: L.getItem("yorkideStreetAddress") || "", customerCountry: L.getItem("yorkideUserCountry") || "Haïti",
      zone: L.getItem("yorkideDeliveryZone") || "", deliveryFeeHtg: fee,
      couponCode: null, couponDiscountHtg: 0, pointsUsed: cost, pointsDiscountHtg: ptsToHtg(cost),
      totalHtg: fee, eventId: offer.event.id, eventName: offer.event.name, noCashback: true, cashbackEligible: false,
      items: [{ id: o.prod.id, title: o.title, priceHtg: unitValue, qty: qty, size: o.size || "", color: o.color || "", img: o.prod.img }],
      createdAt: nowIso, updatedAt: nowIso
    };
    function finish() {
      ["yorkide_orders", "yorkideOrders"].forEach(function (k) { var l = J(k, []); l.unshift(rec); S(k, l); });
      var sales = J("yorkideSalesOrders", []);
      sales.unshift({ product_title: o.title, quantity: qty, total_amount: ptsToHtg(cost), time_to_sell_hours: null, created_at: nowIso, order_ref: ref });
      S("yorkideSalesOrders", sales);
      if (window.YorkideTracker) window.YorkideTracker.trackEvent("purchase", { ref: ref, points: cost, event: offer.event.id });
      window.dispatchEvent(new CustomEvent("yorkide:orders-updated", { detail: rec }));
      popup("✅", "Commande enregistrée", cost + " pts utilisés. Il vous reste " + getPts() + " pts. Frais de livraison (" + fmtHtg(fee) + ") à régler à la livraison.");
      setTimeout(function () { location.href = "vous.html"; }, 2600);
    }
    if (sbOn && window.YorkideSync && window.YorkideSync.pushOrder) {
      // Le SERVEUR vérifie le solde, la limite et l'événement, puis retire les points. Rien n'est débité côté navigateur.
      window.YorkideSync.pushOrder(rec).then(function (r) {
        if (!r || !r.ok) { popup("🚫", "Achat refusé", (r && r.error) || "Commande non enregistrée. Réessayez."); return; }
        finish();
      });
      return true;
    }
    applyDelta(-cost, "Achat par points : " + o.title);   // mode local (sans Supabase)
    finish();
    return true;
  }

  // ---------- Tèm evènman ----------
  var PRESETS = {
    nouvel_an:    { label: "Nouvel An",       accent: "#d4a017", bg: "linear-gradient(90deg,#1e3a8a,#d4a017)", emoji: "🎆" },
    noel:         { label: "Noël",            accent: "#c0392b", bg: "linear-gradient(90deg,#166534,#c0392b)", emoji: "🎄" },
    carnaval:     { label: "Carnaval",        accent: "#9333ea", bg: "linear-gradient(90deg,#9333ea,#f97316,#16a34a)", emoji: "🎭" },
    fete_meres:   { label: "Fête des mères",  accent: "#db2777", bg: "linear-gradient(90deg,#db2777,#f472b6)", emoji: "💐" },
    drapeau:      { label: "Fête du drapeau", accent: "#1d4ed8", bg: "linear-gradient(90deg,#1d4ed8,#dc2626)", emoji: "🇭🇹" },
    black_friday: { label: "Black Friday",    accent: "#111827", bg: "linear-gradient(90deg,#111827,#4b5563)", emoji: "🛍️" },
    custom:       { label: "Personnalisé",    accent: "#1e3a8a", bg: null, emoji: "🎉" }
  };
  function themeOf(e) {
    var p = PRESETS[(e.theme && e.theme.preset) || "custom"] || PRESETS.custom;
    var accent = (e.theme && e.theme.accent) || p.accent;
    return { accent: accent, bg: p.bg || ("linear-gradient(90deg," + accent + ",#0f172a)"), emoji: (e.theme && e.theme.emoji) || p.emoji };
  }
  function fmtDate(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    return d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
  function applyTheme() {
    if (IS_ADMIN || !document.body) return;
    var act = activeEvents();
    var ev = act.filter(function (e) { return e.type === "discount"; })[0] || act[0];
    var banner = document.getElementById("ykEventBanner"), deco = document.getElementById("ykEventDeco");
    if (!ev) {
      if (banner) banner.remove();
      if (deco) deco.remove();
      document.body.classList.remove("yk-event");
      document.documentElement.style.removeProperty("--yk-event-accent");
      return;
    }
    var t = themeOf(ev);
    document.documentElement.style.setProperty("--yk-event-accent", t.accent);
    document.body.classList.add("yk-event");
    if (!document.getElementById("ykEventStyle")) {
      var st = document.createElement("style"); st.id = "ykEventStyle";
      st.textContent = "body.yk-event .btn-buy-now,body.yk-event .bubble-count{background:var(--yk-event-accent)!important;border-color:var(--yk-event-accent)!important}" +
        "@keyframes ykFall{0%{transform:translateY(-8vh) rotate(0);opacity:0}10%{opacity:.9}100%{transform:translateY(105vh) rotate(360deg);opacity:0}}" +
        "#ykEventDeco{position:fixed;inset:0;pointer-events:none;z-index:50;overflow:hidden}#ykEventDeco span{position:absolute;top:-8vh;animation:ykFall linear infinite;font-size:20px}";
      document.head.appendChild(st);
    }
    var line = esc(t.emoji) + " <strong>" + esc(ev.name) + "</strong>";
    if (ev.type === "discount") line += " — -" + Number(ev.discountPercent) + " % sur toutes les commandes";
    if (ev.type === "points_buy") line += " — achetez avec vos points";
    if (ev.message) line += " · " + esc(ev.message);
    line += " <small style=\"opacity:.9\">(jusqu'au " + esc(fmtDate(ev.end)) + ")</small>";
    if (ev.type === "discount" && (ev.blockPointsEarn || ev.blockPointsUse)) line += " <small style=\"opacity:.9\">· points " + (ev.blockPointsEarn && ev.blockPointsUse ? "désactivés" : ev.blockPointsUse ? "non utilisables" : "non cumulés") + " ce jour</small>";
    if (!banner) {
      banner = document.createElement("div"); banner.id = "ykEventBanner";
      document.body.insertBefore(banner, document.body.firstChild);
    }
    banner.style.cssText = "background:" + t.bg + ";color:#fff;text-align:center;font:600 13px/1.4 sans-serif;padding:8px 12px;position:relative;z-index:60";
    banner.innerHTML = line;
    if (!deco) {
      deco = document.createElement("div"); deco.id = "ykEventDeco";
      var h = ""; for (var i = 0; i < 9; i++) h += "<span style=\"left:" + (i * 11 + 3) + "%;animation-duration:" + (9 + (i % 4) * 3) + "s;animation-delay:" + (i * 1.1) + "s\">" + esc(t.emoji) + "</span>";
      deco.innerHTML = h; document.body.appendChild(deco);
    }
  }

  // ---------- Notifikasyon kòmansman / fen evènman (kliyan) ----------
  function notifyEvents() {
    if (IS_ADMIN) return;
    var seen = J("yorkideEventsSeen", {}), changed = false;
    allEvents().forEach(function (e) {
      var st = eventState(e), s = seen[e.id] || {};
      if (st === "active" && !s.start) {
        s.start = 1; changed = true;
        var d = e.type === "discount" ? "-" + Number(e.discountPercent) + " % sur toutes les commandes" : "achetez des produits avec vos points";
        popup("🎉", e.name + " commence !", d + ". Jusqu'au " + fmtDate(e.end) + (e.message ? " — " + e.message : ""));
      } else if (st === "ended" && s.start && !s.end) {
        s.end = 1; changed = true;
        popup("⏰", e.name + " est terminé", "Merci d'avoir participé. À bientôt pour le prochain événement !");
      } else if (st === "ended" && !s.start) { s.start = 1; s.end = 1; changed = true; }
      seen[e.id] = s;
    });
    if (changed) S("yorkideEventsSeen", seen);
  }

  // ---------- Mesaj / kado admin pou yon kont presi (oswa tout moun) ----------
  function notifyScreenMessages() {
    if (IS_ADMIN) return;
    var msgs = J("yorkideScreenMessages", []), seen = J("yorkideMsgSeen", []);
    if (!Array.isArray(msgs) || !msgs.length) return;
    var acc = currentAccount(), changed = false;
    msgs.slice().reverse().forEach(function (m) {
      if (!m || m.is_active === false || seen.indexOf(m.id) >= 0) return;
      var ok = false;
      if (m.audience === "all") ok = true;
      else if (m.audience === "guests") ok = !acc;
      else if (m.audience === "members") ok = !!acc;
      else if (m.audience === "specific_user") ok = !!acc && m.target_profile_id != null &&
        (String(m.target_profile_id) === String(acc.id) || String(m.target_profile_id) === String(acc.phone));
      if (!ok) return;
      seen.push(m.id); changed = true;
      popup("🎁", m.title || "Message Yorkide", (m.body_text || "") + (m.coupon_code ? " — Code : " + m.coupon_code : ""));
    });
    if (changed) S("yorkideMsgSeen", seen.slice(-200));
  }

  // ---------- Sync Supabase (opsyonèl) : evènman admin -> tout kliyan ----------

  // ---------- Kontak kliyan pou notifikasyon WhatsApp / SMS / push (sèvè Supabase) ----------
  function b64ToU8(b64) {
    var pad = "=".repeat((4 - b64.length % 4) % 4), raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    var out = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out;
  }
  function getPushSub() {
    var key = window.YORKIDE_PUSH && window.YORKIDE_PUSH.vapidPublicKey;
    if (!key || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return Promise.resolve(null);
    return navigator.serviceWorker.register("sw.js").then(function (reg) {
      if (Notification.permission !== "granted") return null;
      return reg.pushManager.getSubscription().then(function (sub) {
        return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
      });
    }).then(function (sub) { return sub ? sub.toJSON() : null; }).catch(function () { return null; });
  }
  function registerContact(force) {
    if (!sbOn || IS_ADMIN) return;
    var cur = currentUser(); if (!cur || !cur.phone) return;
    var day = new Date().toISOString().slice(0, 10), mark = cur.phone + "|" + day + "|" + ("Notification" in window ? Notification.permission : "na");
    if (!force && L.getItem("yorkideContactSent") === mark) return;
    if (!window.YorkideAuth || !window.YorkideAuth.isLoggedIn()) return;
    getPushSub().then(function (sub) {
      return window.YorkideAuth.rpc("register_contact", { p_phone: cur.phone, p_name: cur.name || null, p_sub: sub, p_opt_in: L.getItem("yorkideNotifOptOut") !== "1" });
    }).then(function (r) { if (r && r.ok) L.setItem("yorkideContactSent", mark); }).catch(function () {});
  }
  // Demann pèmisyon notifikasyon apre yon premye klik (navigatè a egzije yon jès)
  function askPushOnce() {
    if (IS_ADMIN || !window.YORKIDE_PUSH || !window.YORKIDE_PUSH.vapidPublicKey || !("Notification" in window)) return;
    if (Notification.permission !== "default" || L.getItem("yorkidePushAsked") === "1") return;
    document.addEventListener("click", function once() {
      document.removeEventListener("click", once, true);
      if (!currentUser()) return;
      L.setItem("yorkidePushAsked", "1");
      Notification.requestPermission().then(function () { registerContact(true); });
    }, true);
  }

  var remoteBusy = false;
  function pullRemoteEvents() {
    if (!sbOn || IS_ADMIN || remoteBusy) return;
    remoteBusy = true;
    fetch(sb.url + "/rest/v1/site_events?select=data", { headers: { apikey: sb.anonKey, Authorization: "Bearer " + sb.anonKey } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (!Array.isArray(rows)) return;
        var list = rows.map(function (r) { return r.data; }).filter(Boolean);
        if (JSON.stringify(list) !== JSON.stringify(allEvents())) { S("yorkideEvents", list); runAll(); }
      }).catch(function () {}).then(function () { remoteBusy = false; });
  }

  function runAll() {
    applyTheme(); notifyEvents(); notifyScreenMessages(); processOrderPoints(); registerContact(false);
  }

  window.YorkideEvents = {
    POINT_VALUE_HTG: POINT_VALUE_HTG, CASHBACK_RATE: CASHBACK_RATE, PRESETS: PRESETS, HTG_PER_USD: HTG_PER_USD,
    ptsToHtg: ptsToHtg, htgToPts: htgToPts, fmtHtg: fmtHtg,
    allEvents: allEvents, eventState: eventState, activeEvents: activeEvents,
    discountEvent: discountEvent, discountFor: discountFor,
    pointsUseBlocked: pointsUseBlocked, pointsEarnBlocked: pointsEarnBlocked,
    pointsOffer: pointsOffer, buyWithPoints: buyWithPoints,
    limitOf: limitOf, pointsRemaining: pointsRemaining, pointsSpentInEvent: pointsSpentInEvent,
    stockOf: stockOf, checkStock: checkStock, findProduct: findProduct, DEFAULT_POINTS_LIMIT: DEFAULT_POINTS_LIMIT,
    getPoints: getPts, applyDelta: applyDelta, themeOf: themeOf, fmtDate: fmtDate, refresh: runAll
  };

  if (IS_ADMIN) return;
  function start() { runAll(); pullRemoteEvents(); askPushOnce(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  setInterval(function () { if (document.visibilityState === "visible") { runAll(); pullRemoteEvents(); } }, 20000);
  window.addEventListener("storage", runAll);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") runAll(); });
})();
