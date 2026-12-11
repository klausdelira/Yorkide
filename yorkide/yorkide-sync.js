// =========================================================
// YORKIDE — yorkide-sync.js  (pont Admin <-> toutes les pages)
// Chargé sur toutes les pages clients. Ne modifie PAS admin.js.
// =========================================================
(function () {
  "use strict";
  if (/admin\.html$/.test(location.pathname)) return;

  var L = window.localStorage;
  try { L.setItem("yorkideCurrency", "Gourdes"); } catch (_) {} // tous les prix en gourdes
  var sb = window.YORKIDE_SUPABASE || {};
  var sbOn = Boolean(sb.url && sb.anonKey);

  function J(k, d) { try { var v = JSON.parse(L.getItem(k)); return v == null ? d : v; } catch (_) { return d; } }
  function S(k, v) { try { L.setItem(k, JSON.stringify(v)); } catch (_) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }

  // =========================================================
  // Compte client RÉEL (Supabase Auth). Les points, cadeaux et coupons vivent
  // sur le serveur : le navigateur n'en garde qu'une copie d'affichage.
  // =========================================================
  var SKEY = "yorkideSbSession";
  function authHeaders(tok) { return { "Content-Type": "application/json", apikey: sb.anonKey, Authorization: "Bearer " + (tok || sb.anonKey) }; }
  function normPhone(p) { var d = String(p || "").replace(/\D/g, ""); if (d.length === 8) d = "509" + d; return d; }
  function phoneEmail(p) { return String(p || "").trim().toLowerCase(); }
  function getSession() { var s = J(SKEY, null); return s && s.access_token ? s : null; }
  function saveSession(d) {
    if (!d || !d.access_token) return null;
    var old = getSession() || {};
    var s = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at || (Math.floor(Date.now() / 1000) + (d.expires_in || 3600)),
      email: (d.user && d.user.email) || old.email || "" };
    S(SKEY, s); return s;
  }
  function clearSession() { try { L.removeItem(SKEY); } catch (_) {} }
  var refreshing = null;
  function token() {
    var s = getSession(); if (!s) return Promise.resolve(null);
    if (s.expires_at - 60 > Math.floor(Date.now() / 1000)) return Promise.resolve(s.access_token);
    if (refreshing) return refreshing;
    refreshing = fetch(sb.url + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: authHeaders(), body: JSON.stringify({ refresh_token: s.refresh_token }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { var n = saveSession(d); if (!n) { clearSession(); return null; } return n.access_token; })
      .catch(function () { return s.access_token; })
      .then(function (t) { refreshing = null; return t; });
    return refreshing;
  }
  // Appel d'une fonction serveur (RPC) avec le jeton du client connecté
  function rpc(name, args) {
    return token().then(function (t) {
      return fetch(sb.url + "/rest/v1/rpc/" + name, { method: "POST", headers: authHeaders(t), body: JSON.stringify(args || {}) });
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
    }).catch(function () { return { ok: false, status: 0, data: null }; });
  }
  function authError(d) {
    var raw = String((d && (d.msg || d.message || d.error_description || d.error)) || "");
    var m = raw.toLowerCase();
    if (m.indexOf("email not confirmed") >= 0) return "Adresse e-mail non confirmée. Vérifiez votre boîte de réception.";
    if (m.indexOf("invalid api key") >= 0) return "Clé API invalide. Contactez le support Yorkide.";
    if (m.indexOf("invalid email") >= 0 || (m.indexOf("email") >= 0 && m.indexOf("invalid") >= 0 && m.indexOf("invalid login") < 0)) return "Adresse e-mail invalide.";
    if (m.indexOf("database error") >= 0) return "Ce numéro de téléphone est déjà utilisé.";
    if (m.indexOf("already") >= 0 || m.indexOf("registered") >= 0) return "Ce numéro a déjà un compte. Connectez-vous.";
    if (m.indexOf("invalid login") >= 0 || m.indexOf("invalid_credentials") >= 0) return "Numéro ou mot de passe incorrect.";
    if (m.indexOf("rate") >= 0 || m.indexOf("too many") >= 0) return "Trop d'essais. Patientez quelques minutes.";
    if (m.indexOf("password") >= 0) return "Mot de passe trop faible (6 caractères minimum).";
    return raw || "Connexion impossible. Réessayez.";
  }
  function mapProfile(r) {
    return { id: r.id, name: r.full_name, fullName: r.full_name, phone: r.phone, address: r.street_address || "", zone: r.delivery_zone || "",
      city: r.delivery_zone || "", deliveryFeeHtg: r.delivery_fee_htg, points: Number(r.points) || 0, country: "Haïti", createdAt: r.created_at };
  }
  function setPointsCache(n, force) {
    // Panier / checkout réservent des points localement pendant la session : on ne les écrase pas ici
    if (!force && /(checkout|panier)\.html$/.test(location.pathname)) return;
    var prev = parseInt(L.getItem("yorkide_loyalty_points") || "-1", 10);
    ["yorkide_loyalty_points", "yorkide_user_points", "yorkidePoints"].forEach(function (k) { L.setItem(k, String(n)); });
    if (prev !== n) {
      window.dispatchEvent(new CustomEvent("yorkide:pointsUpdated", { detail: { points: n } }));
      window.dispatchEvent(new CustomEvent("yorkide:points-updated", { detail: { points: n } }));
    }
  }
  function jwtSub(t) {
    try { var p = String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).sub || ""; } catch (_) { return ""; }
  }
  // Si le profil serveur ne répond pas, on garde au moins le nom / téléphone du compte (métadonnées de l'inscription)
  function fallbackUser(d) {
    var m = (d && d.user && d.user.user_metadata) || {};
    if (!m.name || (J("yorkide_current_user", null) || {}).name) return;
    var u = { name: m.name, fullName: m.name, phone: m.phone || "", email: (d.user && d.user.email) || "", address: m.street || "", zone: m.zone || "",
      city: m.zone || "", deliveryFeeHtg: m.fee, country: "Haïti" };
    S("yorkide_current_user", u); S("yorkideCurrentUser", u);
  }
  var profBusy = null, profLast = 0;
  function refreshProfile(force) {
    if (!sbOn || !getSession()) return Promise.resolve(null);
    if (profBusy) return profBusy;   // requête déjà en cours : on attend son résultat au lieu de renvoyer null
    if (!force && Date.now() - profLast < 8000) return Promise.resolve(null);
    profLast = Date.now();
    profBusy = token().then(function (t) {
      if (!t) return null;
      var uid = jwtSub(t);
      var q = "select=id,full_name,phone,street_address,delivery_zone,delivery_fee_htg,points,created_at" + (uid ? "&auth_user_id=eq." + encodeURIComponent(uid) : "") + "&limit=1";
      return fetch(sb.url + "/rest/v1/profiles?" + q, { headers: authHeaders(t) })
        .then(function (r) {
          if (!r.ok) { try { L.setItem("yorkideProfileErr", String(r.status)); } catch (_) {} }
          if (r.status === 401) { clearSession(); return null; }
          return r.ok ? r.json() : null;
        })
        .then(function (rows) {
          if (Array.isArray(rows) && !rows[0]) { try { L.setItem("yorkideProfileErr", "200 (aucun profil)"); } catch (_) {} }
          if (!Array.isArray(rows) || !rows[0]) return null;
          try { L.removeItem("yorkideProfileErr"); } catch (_) {}
          var u = mapProfile(rows[0]);
          u.email = u.email || (getSession() || {}).email || "";
          S("yorkide_current_user", u); S("yorkideCurrentUser", u);
          setPointsCache(u.points, Boolean(force));
          if (window.YorkideSync && window.YorkideSync.loadAddressFromAccount) window.YorkideSync.loadAddressFromAccount(u);
          // Copies d'affichage des cadeaux / coupons / messages (la source reste le serveur)
          rpc("my_rewards").then(function (x) {
            if (!x.ok || !x.data) return;
            S("yorkide_won_gifts", x.data.gifts || []);
            S("yorkide_available_coupons", (x.data.coupons || []).map(function (c) { return { code: c.code, discountLabel: c.discountLabel, tag: "Tirage", description: "Coupon personnel (valable 30 jours)" }; }));
            window.dispatchEvent(new CustomEvent("yorkide:coupons-updated"));
            window.dispatchEvent(new CustomEvent("yorkide:giftUpdated", { detail: x.data.gifts || [] }));
          });
          rpc("my_screen_messages").then(function (x) {
            if (!x.ok || !Array.isArray(x.data)) return;
            S("yorkideScreenMessages", x.data.map(function (m) { m.audience = "all"; return m; })); // déjà filtrés par le serveur
          });
          window.dispatchEvent(new CustomEvent("yorkide:profile-updated", { detail: u }));
          return u;
        });
    }).catch(function () { try { L.setItem("yorkideProfileErr", "0"); } catch (_) {} return null; })
      .then(function (u) { profBusy = null; return u; });
    return profBusy;
  }
  window.YorkideAuth = {
    enabled: sbOn,
    isLoggedIn: function () { return Boolean(getSession()); },
    token: token, rpc: rpc, headers: authHeaders, refreshProfile: refreshProfile, normPhone: normPhone,
    signUp: function (p) {
      var meta = { name: p.name, phone: normPhone(p.phone), email: p.email, zone: p.zone, fee: p.fee, street: p.street };
      return fetch(sb.url + "/auth/v1/signup", { method: "POST", headers: authHeaders(), body: JSON.stringify({ email: phoneEmail(p.email), password: p.password, data: meta }) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok) return { ok: false, message: authError(x.d) };
          if (x.d && x.d.access_token) { saveSession(x.d); return refreshProfile(true).then(function (u) { if (!u) fallbackUser(x.d); return { ok: true }; }); }
          return window.YorkideAuth.signIn(p.email, p.password);
        }).catch(function () { return { ok: false, message: "Connexion impossible. Vérifiez votre internet." }; });
    },
    signIn: function (phone, password) {
      return fetch(sb.url + "/auth/v1/token?grant_type=password", { method: "POST", headers: authHeaders(), body: JSON.stringify({ email: phoneEmail(phone), password: password }) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok || !x.d.access_token) return { ok: false, message: authError(x.d) };
          saveSession(x.d); return refreshProfile(true).then(function (u) { if (!u) fallbackUser(x.d); return { ok: true }; });
        }).catch(function () { return { ok: false, message: "Connexion impossible. Vérifiez votre internet." }; });
    },
    signOut: function () {
      var s = getSession(); clearSession();
      ["yorkide_current_user", "yorkideCurrentUser", "yorkide_loyalty_points", "yorkide_user_points", "yorkidePoints", "yorkide_won_gifts", "yorkide_available_coupons", "yorkide_coupons", "yorkideScreenMessages", "yorkide_orders", "yorkideOrders"].forEach(function (k) { L.removeItem(k); });
      if (s) fetch(sb.url + "/auth/v1/logout", { method: "POST", headers: authHeaders(s.access_token) }).catch(function () {});
    }
  };
  // Numéro de commande : aléatoire cryptographique (plus de Math.random prévisible)
  window.YorkideSync = window.YorkideSync || {};
  window.YorkideSync.newOrderRef = function () {
    var n;
    try { var a = new Uint32Array(1); do { crypto.getRandomValues(a); } while (a[0] >= 4000000000); n = 10000000 + (a[0] % 90000000); }
    catch (_) { n = Math.floor(10000000 + Math.random() * 90000000); }
    return "YK-" + n;
  };

  // ---------- Petite fenêtre "Cadeau reçu" ----------
  var queue = [], showing = false;
  function popup(icon, title, text) {
    queue.push({ icon: icon, title: title, text: text });
    if (!showing) next();
  }
  function next() {
    var m = queue.shift();
    if (!m) { showing = false; return; }
    showing = true;
    function draw() {
      var el = document.createElement("div");
      el.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:20px";
      el.innerHTML = '<div style="background:#fff;color:#0f172a;max-width:340px;width:100%;border-radius:18px;padding:24px 20px;text-align:center;font-family:sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.35)">' +
        '<div style="font-size:42px">' + m.icon + '</div>' +
        '<h3 style="margin:8px 0 6px;font-size:19px">' + esc(m.title) + '</h3>' +
        '<p style="margin:0 0 16px;font-size:14px;color:#475569">' + esc(m.text) + '</p>' +
        '<button type="button" style="background:#1e3a8a;color:#fff;border:0;border-radius:12px;padding:11px 26px;font-size:14px;font-weight:700;cursor:pointer">OK</button></div>';
      el.querySelector("button").onclick = function () { el.remove(); next(); };
      document.body.appendChild(el);
    }
    if (document.body) draw(); else document.addEventListener("DOMContentLoaded", draw);
  }
  window.YorkideSync = window.YorkideSync || {};
  window.YorkideSync.popup = popup;

  // ---------- Adresse : une seule source pour Inscription, Paramètres et Checkout ----------
  window.YorkideSync.saveAddress = function (a) {
    a = a || {};
    var cur = J("yorkide_current_user", null) || J("yorkideCurrentUser", null);
    if (a.street != null) { L.setItem("yorkideStreetAddress", a.street); L.setItem("yorkideUserAddress", a.street); }
    if (a.zone) L.setItem("yorkideDeliveryZone", a.zone);
    if (a.fee != null && !isNaN(a.fee)) L.setItem("yorkideDeliveryFeeHtg", String(a.fee));
    if (a.country) L.setItem("yorkideUserCountry", a.country);
    if (a.phone) L.setItem("yorkideUserPhone", a.phone);
    var zone = a.zone || L.getItem("yorkideDeliveryZone") || "";
    var street = a.street != null ? a.street : (L.getItem("yorkideStreetAddress") || "");
    L.setItem("yorkideFullAddress", street ? (zone ? zone + " — " + street : street) : zone);
    if (!cur) return;
    var patch = { address: street, zone: zone };
    if (a.fee != null && !isNaN(a.fee)) patch.deliveryFeeHtg = a.fee;
    if (a.country) patch.country = a.country;
    if (a.phone) patch.phone = a.phone;
    if (a.name) patch.name = a.name;
    var oldPhone = cur.phone;
    Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
    S("yorkide_current_user", cur); S("yorkideCurrentUser", cur);
    var accs = J("yorkideAccounts", []);
    accs.forEach(function (acc) { if (acc && acc.phone === oldPhone) Object.keys(patch).forEach(function (k) { acc[k] = patch[k]; }); });
    S("yorkideAccounts", accs);
  };
  // Charge l'adresse du compte connecté (appelé à la connexion)
  window.YorkideSync.loadAddressFromAccount = function (acc) {
    if (!acc) return;
    var street = acc.address || acc.street || "";
    if (street) { L.setItem("yorkideStreetAddress", street); L.setItem("yorkideUserAddress", street); }
    if (acc.zone || acc.city) L.setItem("yorkideDeliveryZone", acc.zone || acc.city);
    if (acc.deliveryFeeHtg != null) L.setItem("yorkideDeliveryFeeHtg", String(acc.deliveryFeeHtg));
    if (acc.phone) L.setItem("yorkideUserPhone", acc.phone);
    if (acc.fullAddress) L.setItem("yorkideFullAddress", acc.fullAddress);
  };

  // ---------- Compte actif obligatoire pour commander ----------
  function hasActiveAccount() {
    if (sbOn) {                               // vrai compte serveur obligatoire
      var ss = getSession();
      if (!ss) return false;
      // Jeton expiré ET impossible à renouveler = pas de compte actif
      return ss.expires_at > Math.floor(Date.now() / 1000) || Boolean(ss.refresh_token);
    }
    var cur = J("yorkide_current_user", null) || J("yorkideCurrentUser", null);
    if (!cur) return false;
    return J("yorkideAccounts", []).some(function (a) {
      return a && ((cur.phone && a.phone === cur.phone) ||
        (cur.email && a.email && String(a.email).toLowerCase() === String(cur.email).toLowerCase()));
    });
  }
  window.YorkideSync.hasActiveAccount = hasActiveAccount;
  window.YorkideSync.requireAccount = function () {
    if (hasActiveAccount()) return true;
    popup("🔒", "Compte requis", "Créez un compte ou connectez-vous pour passer une commande.");
    setTimeout(function () { location.href = "inscription.html"; }, 2200);
    return false;
  };
  // Version stricte (avant d'envoyer une commande) : renouvelle le jeton ; s'il est refusé, le compte n'est plus connecté
  window.YorkideSync.requireAccountAsync = function () {
    if (!sbOn) return Promise.resolve(window.YorkideSync.requireAccount());
    if (!hasActiveAccount()) return Promise.resolve(window.YorkideSync.requireAccount());
    return token().then(function (t) {
      if (t) return true;
      return window.YorkideSync.requireAccount();   // session morte -> « Compte requis »
    });
  };
  // Checkout et Tirage : accès réservé aux comptes actifs
  if (/(checkout|tirage)\.html$/.test(location.pathname)) window.YorkideSync.requireAccount();
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href*="tirage.html"]');
    if (a && !hasActiveAccount()) { e.preventDefault(); window.YorkideSync.requireAccount(); }
  }, true);

  // ---------- 1. Produits créés dans l'admin -> visibles partout ----------
  function remoteToProduct(r) {
    var tiers = (Array.isArray(r.wholesale_tiers) && r.wholesale_tiers.length) ? r.wholesale_tiers : r.wholesale_unit_usd ? [{
      minQty: r.wholesale_min_qty || 4, label: (r.wholesale_min_qty || 4) + "+ pcs", name: "Gros",
      unitUsd: Number(r.wholesale_unit_usd),
      advantage: r.whatsapp_trigger_qty ? "Commande WhatsApp directe dès " + r.whatsapp_trigger_qty + " pcs" : "Tarif de gros Yorkide"
    }] : [];
    return {
      id: r.sku || r.id, title: r.title, category: r.category, subCategory: r.sub_category,
      oldPriceUsd: Number(r.old_price_usd) || 0, priceUsd: Number(r.price_usd) || 0,
      discountPercent: r.discount_percent || 0, wholesaleThreshold: r.wholesale_min_qty || 4,
      whatsappTriggerQty: r.whatsapp_trigger_qty || null, stock: Number(r.stock_qty) || 0, stockTracked: Boolean(r.stock_tracked),
      wholesaleTiers: tiers, img: r.image_url, desc: r.description || "",
      gallery: (r.gallery && r.gallery.length) ? r.gallery : [r.image_url],
      colors: r.colors || [], sizes: r.sizes || [], formats: r.formats || [],
      hasVariants: ((r.colors || []).length > 1 || (r.sizes || []).length > 1 || (r.formats || []).length > 1)
    };
  }
  if (typeof YORKIDE_PRODUCTS !== "undefined" && Array.isArray(YORKIDE_PRODUCTS)) {
    var have = {};
    YORKIDE_PRODUCTS.forEach(function (p) { have[String(p.id)] = 1; });
    // Avec Supabase, les PRIX de la base (ceux que le serveur vérifie) remplacent ceux du fichier catalogue-data.js
    if (sbOn) {
      J("yorkideRemoteProducts", []).forEach(function (r) {
        if (!r) return;
        for (var i = 0; i < YORKIDE_PRODUCTS.length; i++) {
          var sp = YORKIDE_PRODUCTS[i];
          if (String(sp.id) !== String(r.id)) continue;
          sp.stock = r.stock; sp.stockTracked = r.stockTracked;
          if (r.priceUsd > 0) sp.priceUsd = r.priceUsd;
          if (r.oldPriceUsd > 0) sp.oldPriceUsd = r.oldPriceUsd;
          if (r.wholesaleTiers && r.wholesaleTiers.length) { sp.wholesaleTiers = r.wholesaleTiers; sp.wholesaleThreshold = r.wholesaleThreshold || sp.wholesaleThreshold; }
        }
      });
    }
    var extra = J("yorkideRemoteProducts", []).concat(J("yorkideCustomProducts", []));
    extra.reverse().forEach(function (p) {
      if (p && !have[String(p.id)]) { have[String(p.id)] = 1; YORKIDE_PRODUCTS.unshift(p); }
    });
  }
  if (sbOn) {
    fetch(sb.url + "/rest/v1/products?is_active=eq.true&order=listed_at.desc", {
      headers: { apikey: sb.anonKey, Authorization: "Bearer " + sb.anonKey }
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (rows) {
      if (!Array.isArray(rows)) return;
      var mapped = rows.map(remoteToProduct);
      var before = L.getItem("yorkideRemoteProducts");
      var after = JSON.stringify(mapped);
      if (before !== after) {
        L.setItem("yorkideRemoteProducts", after);
        if (!sessionStorage.getItem("ykProdReloaded")) { sessionStorage.setItem("ykProdReloaded", "1"); location.reload(); }
      }
    }).catch(function () {});
  }

  // ---------- 2. Statut des commandes (admin -> client) ----------
  function syncOrderStatuses() {
    var admin = J("yorkideOrders", []), cust = J("yorkide_orders", []);
    if (!Array.isArray(admin) || !Array.isArray(cust)) return;
    var by = {};
    admin.forEach(function (o) { if (o) by[String(o.id || o.ref)] = o; });
    var changed = false;
    cust.forEach(function (o) {
      var a = o && by[String(o.id || o.ref)];
      if (a && a.status && a.status !== o.status) {
        o.status = a.status; o.updatedAt = a.updatedAt || o.updatedAt; changed = true;
        popup("📦", "Commande " + (o.ref || o.id), "Nouveau statut : " + a.status);
      }
    });
    if (changed) { S("yorkide_orders", cust); window.dispatchEvent(new Event("yorkide:orders-updated")); }
  }

  // ---------- 3. Points / cadeaux donnés par l'admin ----------
  function syncAdminPoints() {
    if (sbOn) return;   // avec Supabase, les points viennent du serveur (refreshProfile)
    var cur = J("yorkide_current_user", null) || J("yorkideCurrentUser", null);
    if (!cur || !cur.phone) return;
    var acc = J("yorkideAccounts", []).filter(function (a) { return a && a.phone === cur.phone; })[0];
    if (!acc) return;
    var key = "yorkideAdminPtsSeen:" + acc.phone;
    var now = Number(acc.points) || 0;
    var seen = L.getItem(key);
    if (seen === null) { L.setItem(key, String(now)); return; }
    var delta = now - (Number(seen) || 0);
    if (!delta) return;
    L.setItem(key, String(now));
    var base = parseInt(L.getItem("yorkide_loyalty_points") || L.getItem("yorkide_user_points") || L.getItem("yorkidePoints") || "0", 10) || 0;
    var next = Math.max(0, base + delta);
    ["yorkide_loyalty_points", "yorkide_user_points", "yorkidePoints"].forEach(function (k) { L.setItem(k, String(next)); });
    cur.points = next; S("yorkide_current_user", cur); S("yorkideCurrentUser", cur);
    window.dispatchEvent(new CustomEvent("yorkide:pointsUpdated", { detail: { points: next } }));
    window.dispatchEvent(new CustomEvent("yorkide:points-updated", { detail: { points: next } }));
    if (delta > 0) popup("🎁", "Cadeau reçu !", "+" + delta + " points ont été ajoutés à votre compte Yorkide.");
    else popup("ℹ️", "Ajustement de points", delta + " points (ajustement Yorkide).");
  }

  // ---------- 4. Envoi d'une commande vers Supabase (si configuré) ----------
  // Les points dépensés sont vérifiés et retirés PAR LE SERVEUR (trigger SQL). Renvoie une promesse {ok, error}.
  function orderError(res) {
    var t = JSON.stringify(res && res.data || "");
    if (t.indexOf("price_mismatch") >= 0) return "Les prix ont été mis à jour par le serveur. Vérifiez le total puis réessayez.";
    if (t.indexOf("coupon_invalid") >= 0) return "Ce coupon n'est plus valide.";
    if (t.indexOf("coupon_min") >= 0) return "Achat minimum du coupon non atteint.";
    if (t.indexOf("unknown_product") >= 0) return "Un produit de votre panier n'est plus disponible. Supprimez-le du panier.";
    if (t.indexOf("unknown_zone") >= 0) return "Zone de livraison non reconnue. Choisissez votre zone dans Paramètres.";
    if (t.indexOf("empty_cart") >= 0) return "Votre panier est vide.";
    if (t.indexOf("out_of_stock") >= 0) return "Stock insuffisant pour un produit de votre panier. Réduisez la quantité.";
    if (t.indexOf("insufficient_points") >= 0) return "Points insuffisants.";
    if (t.indexOf("points_limit") >= 0) return "Limite de points atteinte pour cet événement.";
    if (t.indexOf("points_blocked") >= 0) return "Les points ne sont pas utilisables pendant cet événement.";
    if (t.indexOf("event_not_active") >= 0) return "Cette offre par points est terminée.";
    if (t.indexOf("login_required_for_points") >= 0) return "Connectez-vous pour utiliser vos points.";
    if (t.indexOf("account_required") >= 0) return "Compte requis : connectez-vous pour commander.";
    var d = res && res.data, det = "";
    if (d && typeof d === "object") det = [d.message, d.details, d.hint, d.code].filter(Boolean).join(" · ");
    else if (d) det = String(d);
    if (!det) det = "HTTP " + ((res && res.status) || 0);
    return ("Commande non enregistrée : " + det).slice(0, 140);
  }
  function insertOrder(body) {
    return token().then(function (t) {
      if (!t) return null;   // pas de client connecté : aucune commande n'est envoyée
      return fetch(sb.url + "/rest/v1/sales_orders", { method: "POST", headers: Object.assign(authHeaders(t), { Prefer: "return=minimal" }), body: JSON.stringify(body) });
    }).then(function (r) {
      if (!r) return { ok: false, status: 401, error: "Compte requis : connectez-vous pour commander." };
      if (r.ok) { refreshProfile(true); return { ok: true }; }
      return r.json().catch(function () { return null; }).then(function (d) { return { ok: false, status: r.status, data: d, error: orderError({ data: d, status: r.status }) }; });
    }).catch(function () { return { ok: false, error: "Connexion impossible. Vérifiez votre internet." }; });
  }
  window.YorkideSync.pushOrder = function (o) {
    if (!sbOn || !o) return Promise.resolve({ ok: true, local: true });
    var qty = (o.items || []).reduce(function (s, it) { return s + (Number(it.qty) || 1); }, 0) || 1;
    var first = (o.items && o.items[0] && o.items[0].title) || "Commande";
    var viaPoints = o.payMethod === "Points";
    var acc = J("yorkide_current_user", null) || {};
    var hasDigits = function (p) { return /\d{6,}/.test(String(p || "").replace(/\D/g, "")); };
    var phone = hasDigits(o.customerPhone) ? o.customerPhone : (hasDigits(acc.phone) ? acc.phone : (L.getItem("yorkideUserPhone") || ""));
    var name = (o.customerName && o.customerName !== "Client Yorkide") ? o.customerName : (acc.name || acc.fullName || o.customerName || "Client Yorkide");
    if (!/^YK-[0-9]{8}$/.test(String(o.ref || ""))) o.ref = window.YorkideSync.newOrderRef();
    var cut = function (v, n) { return v == null ? v : String(v).slice(0, n); };
    function build(status) {
      return {
        order_code: o.ref, product_title: cut((o.items && o.items.length > 1) ? first + " +" + (o.items.length - 1) : first, 120),
        quantity: qty, unit_amount: Math.round((o.totalHtg || 0) / qty), total_amount: o.totalHtg || 0, currency: "HTG",
        delivery_fee_htg: o.deliveryFeeHtg || 0, payment_method: o.payMethod || "WhatsApp",
        payment_status: viaPoints ? "pending_verification" : (o.paymentStatus || "unpaid"),
        expected_total_htg: o.expectedTotalHtg || o.totalHtg || 0, payment_tx_id: o.paymentTxId || null, status: status,
        points_used: Number(o.pointsUsed) || 0, event_id: o.eventId || null, coupon_code: o.couponCode || null,
        customer_name: cut(name, 100), customer_phone: cut(phone, 30) || null, customer_address: cut(o.customerAddress, 300) || null, delivery_zone: cut(o.zone, 100), items: o.items || []
      };
    }
    // Statut réel (WhatsApp = "En attente de validation"). Repli sur "En attente" si migration-whatsapp-validation.sql manque.
    var want = o.status === "En attente de validation" ? "En attente de validation" : "En attente";
    return insertOrder(build(want)).then(function (r) {
      if (!r.ok && want !== "En attente" && r.status === 400 && JSON.stringify(r.data || "").indexOf("status") >= 0) return insertOrder(build("En attente"));
      return r;
    });
  };

  // ---------- 4b. Prix, coupon, points et livraison CALCULÉS PAR LE SERVEUR (fonction SQL quote_order) ----------
  // Le panier et le checkout affichent ce total ; à l'enregistrement, un total différent est refusé.
  window.YorkideSync.enabled = sbOn;
  window.YorkideSync.quote = function (o) {
    if (!sbOn) return Promise.resolve({ ok: true, local: true });
    var items = (o.items || []).map(function (it) {
      return { id: String(it.id || ""), pid: it.pid ? String(it.pid) : "", qty: Math.max(1, Number(it.qty) || 1) };
    });
    return token().then(function (t) {
      return fetch(sb.url + "/rest/v1/rpc/quote_order", { method: "POST", headers: authHeaders(t), body: JSON.stringify({
        p_items: items, p_coupon: o.coupon || null, p_points: Math.max(0, Math.floor(Number(o.points) || 0)),
        p_zone: o.zone || "", p_pay: o.pay || "MonCash", p_event_id: o.eventId || null }) });
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) {
        if (r.ok && d && d.total !== undefined) return { ok: true, data: d };
        return { ok: false, error: orderError({ data: d }) };
      });
    }).catch(function () { return { ok: false, error: "Connexion impossible. Vérifiez votre internet." }; });
  };

  async function sha256File(file) {
    try {
      var buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    } catch (_) { return null; }
  }

  window.YorkideSync.submitPayment = async function (p) {
    if (!sbOn) return { status: "pending_verification", local: true };
    try {
      var t = await token();
      if (!t) return { status: "error", message: "Compte requis : connectez-vous pour commander." };
      var H = { apikey: sb.anonKey, Authorization: "Bearer " + t };
      var ext = (p.file.type.split("/")[1] || "jpg").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "jpg";
      var path = p.ref + "/proof." + ext;
      var up = await fetch(sb.url + "/storage/v1/object/payment-proofs/" + path, {
        method: "POST", headers: Object.assign({ "Content-Type": p.file.type }, H), body: p.file });
      if (!up.ok) return { status: "error", message: "Impossible d'envoyer l'image. Réessayez." };
      var items = p.items || [];
      var qty = items.reduce(function (s, it) { return s + (Number(it.qty) || 1); }, 0) || 1;
      var first = (items[0] && items[0].title) || "Commande";
      var hash = await sha256File(p.file);
      var r = await insertOrder({
        order_code: p.ref, product_title: items.length > 1 ? first + " +" + (items.length - 1) : first,
        quantity: qty, unit_amount: Math.round(p.expected / qty), total_amount: p.expected, currency: "HTG",
        delivery_fee_htg: p.fee || 0, payment_method: p.method, payment_status: "pending_verification",
        expected_total_htg: p.expected, payment_proof_path: path, proof_hash: hash, status: "En attente",
        points_used: Number(p.pointsUsed) || 0, coupon_code: p.coupon || null,
        customer_name: p.customer && p.customer.name, customer_phone: p.customer && p.customer.phone,
        customer_address: p.customer && p.customer.street, delivery_zone: p.zone, items: items });
      if (!r.ok) return { status: "error", message: r.error };
      // L'admin vérifie la capture lui-même : la commande reste "En attente" jusqu'à sa décision.
      return { status: "pending_verification" };
    } catch (e) { return { status: "error", message: "Connexion impossible. Vérifiez votre internet." }; }
  };

  // ---------- 5. Notifications : nouveaux coupons + tirage du samedi ----------
  function notifyCoupons() {
    var list = J("yorkideCoupons", []);
    if (!Array.isArray(list) || !hasActiveAccount()) return;
    var codes = list.filter(function (c) { return c && c.code && c.is_active !== false; }).map(function (c) { return String(c.code); });
    var seen = J("yorkideCouponsSeen", null);
    if (seen === null) { S("yorkideCouponsSeen", codes); return; }
    var fresh = codes.filter(function (c) { return seen.indexOf(c) < 0; });
    if (!fresh.length) return;
    S("yorkideCouponsSeen", seen.concat(fresh));
    popup("🎟️", "Nouveau coupon !", "Code " + fresh.join(", ") + " disponible. Utilisez-le dans votre panier.");
  }
  function notifyTirage() {
    var d = new Date();
    if (d.getDay() !== 6 || !hasActiveAccount()) return;
    var key = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    if (L.getItem("yorkideTirageSeen") === key) return;
    L.setItem("yorkideTirageSeen", key);
    popup("🎡", "Tirage du samedi !", "Le tirage de cette semaine est ouvert. Tentez votre chance et gagnez un cadeau !");
  }

  // Statuts réels venant de Supabase (l'admin change le statut -> le client le voit)
  var statusBusy = false;
  async function syncRemoteStatuses() {
    if (!sbOn || statusBusy) return;
    var cust = J("yorkide_orders", []);
    if (!Array.isArray(cust) || !cust.length) return;
    var codes = cust.map(function (o) { return o && (o.ref || o.id); }).filter(function (c) { return /^YK-/.test(c || ""); }).slice(0, 30);
    if (!codes.length) return;
    statusBusy = true;
    try {
      var r = await fetch(sb.url + "/rest/v1/rpc/track_orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: sb.anonKey, Authorization: "Bearer " + sb.anonKey },
        body: JSON.stringify({ p_codes: codes })
      });
      if (!r.ok) return;
      var rows = await r.json();
      var by = {}; rows.forEach(function (x) { by[x.order_code] = x; });
      var changed = false;
      cust.forEach(function (o) {
        var x = o && by[o.ref || o.id];
        if (!x) return;
        if (x.status !== o.status || x.payment_status !== o.paymentStatus) {
          var oldStatus = o.status;
          o.status = x.status; o.paymentStatus = x.payment_status; o.updatedAt = x.updated_at; o.dateLabel = x.status;
          changed = true;
          if (x.status === "Rejetée") {
            popup("❌", "Paiement refusé", "Commande " + (o.ref || o.id) + " : le paiement n'a pas pu être validé. Contactez-nous sur WhatsApp avec votre capture.");
            // Les points réservés sont rendus par le SERVEUR ; on rafraîchit juste l'affichage
            refreshProfile(true);
          } else if (x.status === "Validée") popup("✅", "Paiement confirmé", "Commande " + (o.ref || o.id) + " validée. Nous la préparons.");
          else if (x.status === "En préparation") popup("🧰", "Commande en préparation", "Commande " + (o.ref || o.id) + " : nous la préparons.");
          else if (x.status === "En livraison") popup("🚚", "Commande en livraison", "Commande " + (o.ref || o.id) + " est en route vers vous.");
          else if (x.status === "Livré") popup("📦", "Commande livrée", "Commande " + (o.ref || o.id) + " livrée. Merci de votre confiance !");
        }
      });
      if (changed) {
        refreshProfile(true);   // cashback / remboursement faits par le serveur
        S("yorkide_orders", cust);
        var mine = J("yorkideOrders", []);
        if (Array.isArray(mine)) { mine.forEach(function (m) { var o = by[m && (m.ref || m.id)]; if (o) { m.status = o.status; m.paymentStatus = o.payment_status; } }); S("yorkideOrders", mine); }
        window.dispatchEvent(new Event("yorkide:orders-updated"));
      }
    } catch (_) {} finally { statusBusy = false; }
  }
  // Historique des commandes : la SOURCE est Supabase (le navigateur n'en garde qu'une copie d'affichage).
  // Ainsi le client retrouve ses commandes sur n'importe quel téléphone.
  var ordersBusy = false;
  function pullMyOrders() {
    if (!sbOn || !getSession() || ordersBusy) return Promise.resolve();
    ordersBusy = true;
    return token().then(function (t) {
      if (!t) return;
      return fetch(sb.url + "/rest/v1/sales_orders?select=order_code,status,payment_status,payment_method,total_amount,delivery_fee_htg,delivery_zone,items,created_at,updated_at&order=created_at.desc&limit=100", { headers: authHeaders(t) })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (rows) {
          if (!Array.isArray(rows)) return;
          var list = rows.map(function (r) {
            var items = Array.isArray(r.items) ? r.items : [];
            var n = items.reduce(function (s, it) { return s + (Number(it.qty) || 1); }, 0) || 1;
            return {
              id: r.order_code, ref: r.order_code, code: r.order_code, status: r.status, paymentStatus: r.payment_status,
              payMethod: r.payment_method, payment: r.payment_method, zone: r.delivery_zone, deliveryFeeHtg: r.delivery_fee_htg,
              totalHtg: Number(r.total_amount) || 0, total: (Number(r.total_amount) || 0).toLocaleString("fr-FR") + " HTG",
              items: items, itemsCount: n, createdAt: r.created_at, updatedAt: r.updated_at || r.created_at,
              dateLabel: new Date(r.created_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
            };
          });
          var nxt = JSON.stringify(list);
          if (L.getItem("yorkide_orders") !== nxt) { L.setItem("yorkide_orders", nxt); window.dispatchEvent(new Event("yorkide:orders-updated")); }
        });
    }).catch(function () {}).then(function () { ordersBusy = false; });
  }
  window.YorkideSync.pullMyOrders = pullMyOrders;
  function refreshOrders() { return Promise.resolve(syncRemoteStatuses()).then(pullMyOrders); }
  window.YorkideSync.refreshStatuses = refreshOrders;
  setInterval(function () { if (document.visibilityState === "visible") refreshOrders(); }, 30000);

  function runAll() { refreshProfile(false); refreshOrders(); syncOrderStatuses(); syncAdminPoints(); notifyCoupons(); notifyTirage(); }
  runAll();
  window.addEventListener("storage", runAll);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") runAll(); });
})();
