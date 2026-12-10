// =========================================================
// YORKIDE — admin-events.js
// Onglet « Événements » (admin) + envoi cadeau / message à un compte précis.
// Chargé APRÈS admin.js et yorkide-events.js dans admin.html.
// =========================================================
(function () {
  "use strict";
  var L = window.localStorage;
  var YE = window.YorkideEvents;
  if (!YE) return;

  function J(k, d) { try { var v = JSON.parse(L.getItem(k)); return v == null ? d : v; } catch (_) { return d; } }
  function S(k, v) { try { L.setItem(k, JSON.stringify(v)); } catch (_) {} }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function toast(msg) {
    var el = $("adminToast"); if (!el) return;
    el.textContent = msg; el.classList.add("show");
    clearTimeout(window.__ykAdmToast);
    window.__ykAdmToast = setTimeout(function () { el.classList.remove("show"); }, 3200);
  }

  var sb = window.YORKIDE_SUPABASE || {};
  var sbOn = Boolean(sb.url && sb.anonKey);
  function sbReq(path, method, body, extra) {
    var token = sessionStorage.getItem("yorkideAdminJwt") || sb.anonKey;
    return fetch(sb.url + "/rest/v1/" + path, {
      method: method,
      headers: Object.assign({ "Content-Type": "application/json", apikey: sb.anonKey, Authorization: "Bearer " + token }, extra || {}),
      body: body ? JSON.stringify(body) : undefined
    });
  }
  function pushEvent(ev) {
    if (!sbOn) return;
    sbReq("site_events", "POST", { id: ev.id, data: ev, updated_at: new Date().toISOString() }, { Prefer: "resolution=merge-duplicates,return=minimal" })
      .then(function (r) { if (!r.ok) toast("Événement enregistré ici, mais pas sur Supabase (migration-evenements.sql lancée ?)"); })
      .catch(function () {});
  }
  function dropEvent(id) {
    if (!sbOn) return;
    sbReq("site_events?id=eq." + encodeURIComponent(id), "DELETE").catch(function () {});
  }

  // ---------- Produits disponibles ----------
  function allProducts() {
    // Catalogue + produits de Supabase (fournis par admin.js)
    return typeof window.__ykAllProducts === "function" ? window.__ykAllProducts() : [];
  }

  // ---------- Formulaire ----------
  function toLocalInput(d) {
    var p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  window.evTypeChanged = function () {
    var t = $("evType").value;
    $("evDiscountBox").style.display = t === "discount" ? "block" : "none";
    $("evPointsBox").style.display = t === "points_buy" ? "block" : "none";
  };
  window.evPresetChanged = function () {
    var p = YE.PRESETS[$("evPreset").value];
    if (p && $("evPreset").value !== "custom") { $("evAccent").value = p.accent; $("evEmoji").value = p.emoji; }
  };
  function renderProductPicker() {
    var box = $("evProductList"); if (!box) return;
    var q = ($("evProductSearch") && $("evProductSearch").value || "").toLowerCase();
    var checked = {}, prices = {};
    box.querySelectorAll("input[type=checkbox]").forEach(function (c) { if (c.checked) checked[c.value] = 1; });
    box.querySelectorAll("input[type=number]").forEach(function (n) { if (n.value) prices[n.dataset.pid] = n.value; });
    box.innerHTML = allProducts().filter(function (p) { return !q || String(p.title).toLowerCase().indexOf(q) >= 0; }).map(function (p) {
      var htg = Math.round((Number(p.priceUsd) || 0) * YE.HTG_PER_USD), auto = YE.htgToPts(htg), id = esc(p.id);
      return '<div class="row-item"><label style="display:flex;gap:8px;align-items:center;flex:1">' +
        '<input type="checkbox" value="' + id + '"' + (checked[p.id] ? " checked" : "") + '> <span>' + esc(p.title) + ' <small>(' + YE.fmtHtg(htg) + ')</small></span></label>' +
        '<input type="number" min="1" data-pid="' + id + '" placeholder="' + auto + ' pts" value="' + esc(prices[p.id] || "") + '" style="width:92px" title="Prix en points (vide = ' + auto + ' pts automatique)"></div>';
    }).join("") || '<div class="row-item">Aucun produit.</div>';
  }
  window.renderEvProductPicker = renderProductPicker;

  window.handleCreateEvent = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    var name = ($("evName").value || "").trim(), type = $("evType").value;
    var s = new Date($("evStart").value), en = new Date($("evEnd").value);
    if (!name) return toast("Donnez un nom à l'événement");
    if (isNaN(s) || isNaN(en)) return toast("Choisissez la date de début et de fin");
    if (en <= s) return toast("La fin doit être après le début");
    var ev = {
      id: "ev_" + Date.now(), name: name, type: type, enabled: true,
      start: s.toISOString(), end: en.toISOString(), message: ($("evMessage").value || "").trim(),
      theme: { preset: $("evPreset").value, accent: $("evAccent").value, emoji: ($("evEmoji").value || "").trim() },
      created_at: new Date().toISOString()
    };
    if (type === "discount") {
      var pct = Number($("evPercent").value);
      if (!(pct > 0 && pct <= 90)) return toast("Pourcentage de réduction : entre 1 et 90");
      ev.discountPercent = pct; ev.blockPointsEarn = $("evBlockEarn").checked; ev.blockPointsUse = $("evBlockUse").checked;
    } else {
      ev.productIds = []; ev.pointsPrices = {}; ev.pointsOnly = true;
      ev.maxPointsPerCustomer = Math.max(0, Math.floor(Number($("evMaxPts").value) || 0));
      $("evProductList").querySelectorAll("input[type=checkbox]").forEach(function (c) { if (c.checked) ev.productIds.push(c.value); });
      $("evProductList").querySelectorAll("input[type=number]").forEach(function (n) { if (n.value && ev.productIds.indexOf(n.dataset.pid) >= 0) ev.pointsPrices[n.dataset.pid] = Number(n.value); });
      if (!ev.productIds.length) return toast("Choisissez au moins un produit");
    }
    var list = YE.allEvents(); list.push(ev); S("yorkideEvents", list);
    pushEvent(ev);
    $("evForm").reset(); $("evMaxPts").value = $("evDefaultLimit").value; window.evTypeChanged(); renderProductPicker(); presetDates();
    renderEvents();
    toast("Événement « " + name + " » programmé" + (sbOn ? "" : " (mode local)"));
  };

  window.setEventLimit = function (id) {
    var v = Math.max(0, Math.floor(Number($("lim_" + id).value) || 0)), list = YE.allEvents(), ev = null;
    list.forEach(function (x) { if (x.id === id) { x.maxPointsPerCustomer = v; ev = x; } });
    if (!ev) return;
    S("yorkideEvents", list); pushEvent(ev); renderEvents();
    toast("Limite : " + (v > 0 ? v.toLocaleString("fr-FR") + " pts par client" : "illimitée"));
  };
  window.saveDefaultPointsLimit = function () {
    var v = Math.max(0, Math.floor(Number($("evDefaultLimit").value) || 0));
    L.setItem("yorkidePointsLimitDefault", String(v));
    $("evMaxPts").value = v;
    renderEvents();
    toast("Limite par défaut : " + (v > 0 ? v.toLocaleString("fr-FR") + " pts" : "illimitée"));
  };

  window.endEventNow = function (id) {
    var list = YE.allEvents(), ev = null;
    list.forEach(function (x) { if (x.id === id) { ev = x; x.end = new Date().toISOString(); } });
    if (!ev) return;
    S("yorkideEvents", list); pushEvent(ev); renderEvents(); toast("Événement terminé");
  };
  window.deleteEvent = function (id) {
    if (!window.confirm("Supprimer cet événement ?")) return;
    S("yorkideEvents", YE.allEvents().filter(function (x) { return x.id !== id; }));
    dropEvent(id); renderEvents(); toast("Événement supprimé");
  };

  var STATE_LABEL = { active: ["🟢 En cours", "#16a34a"], upcoming: ["🕒 À venir", "#2563eb"], ended: ["⚪ Terminé", "#6b7280"], off: ["⛔ Désactivé", "#6b7280"] };
  function describe(ev) {
    if (ev.type === "discount") {
      return "-" + ev.discountPercent + " % sur toutes les commandes" +
        (ev.blockPointsEarn ? " · pas de points gagnés" : "") + (ev.blockPointsUse ? " · points non utilisables" : "");
    }
    var lim = YE.limitOf(ev);
    return (ev.productIds || []).length + " produit(s) achetables avec des points · limite " + (lim > 0 ? lim.toLocaleString("fr-FR") + " pts par client (≈ " + YE.fmtHtg(YE.ptsToHtg(lim)) + ")" : "illimitée");
  }
  function renderEvents() {
    var box = $("adminEventsList"), agenda = $("adminEventsAgenda");
    if (!box) return;
    var list = YE.allEvents().slice().sort(function (a, b) { return Date.parse(a.start) - Date.parse(b.start); });
    if (!list.length) { box.innerHTML = '<div class="row-item">Aucun événement programmé.</div>'; if (agenda) agenda.innerHTML = ""; return; }
    box.innerHTML = list.map(function (ev) {
      var st = STATE_LABEL[YE.eventState(ev)] || STATE_LABEL.off;
      return '<div class="row-item"><div><strong>' + esc(ev.name) + '</strong> <span class="badge-pill" style="background:' + st[1] + ';color:#fff">' + st[0] + '</span>' +
        '<div><small>' + esc(describe(ev)) + '</small></div><div><small>Du ' + esc(YE.fmtDate(ev.start)) + ' au ' + esc(YE.fmtDate(ev.end)) + '</small></div></div>' +
        (ev.type === "points_buy" ? '<div style="margin-top:4px"><small>Limite pts/client : </small><input type="number" min="0" step="100" id="lim_' + esc(ev.id) + '" value="' + YE.limitOf(ev) + '" style="width:90px"> <button type="button" class="mini-btn" onclick="setEventLimit(\'' + esc(ev.id) + '\')">OK</button></div>' : '') +
        '<div>' + (YE.eventState(ev) === "active" ? '<button type="button" class="mini-btn" onclick="endEventNow(\'' + esc(ev.id) + '\')">Terminer</button> ' : '') +
        '<button type="button" class="mini-btn danger" onclick="deleteEvent(\'' + esc(ev.id) + '\')">Suppr.</button></div></div>';
    }).join("");
    // Colonne agenda par mois
    if (agenda) {
      var months = {};
      list.forEach(function (ev) {
        var d = new Date(ev.start), k = d.toLocaleString("fr-FR", { month: "long", year: "numeric" });
        (months[k] = months[k] || []).push(ev);
      });
      agenda.innerHTML = Object.keys(months).map(function (k) {
        return '<div style="margin-bottom:10px"><strong style="text-transform:capitalize">' + esc(k) + '</strong>' +
          months[k].map(function (ev) {
            var t = YE.themeOf(ev);
            return '<div style="border-left:4px solid ' + esc(t.accent) + ';padding:4px 8px;margin:4px 0;font-size:13px">' + esc(t.emoji) + ' ' + esc(ev.name) +
              ' — ' + esc(YE.fmtDate(ev.start)) + ' → ' + esc(YE.fmtDate(ev.end)) + '</div>';
          }).join("") + '</div>';
      }).join("");
    }
  }
  window.renderAdminEvents = renderEvents;

  function presetDates() {
    var s = new Date(); s.setMinutes(0, 0, 0); s.setHours(s.getHours() + 1);
    var e = new Date(s.getTime() + 24 * 3600 * 1000);
    if ($("evStart")) { $("evStart").value = toLocalInput(s); $("evEnd").value = toLocalInput(e); }
  }

  // ---------- Alerte admin : début / fin d'un événement ----------
  function adminAlerts() {
    var seen = J("yorkideAdminEventSeen", {}), changed = false;
    YE.allEvents().forEach(function (ev) {
      var st = YE.eventState(ev), s = seen[ev.id] || {};
      if (st === "active" && !s.start) {
        s.start = 1; changed = true;
        notify("🎉 Événement commencé", ev.name + " est maintenant actif sur le site.");
      } else if (st === "ended" && s.start && !s.end) {
        s.end = 1; changed = true;
        notify("⏰ Événement terminé", ev.name + " est terminé.");
      } else if (st === "ended" && !s.start) { s.start = 1; s.end = 1; changed = true; }
      seen[ev.id] = s;
    });
    if (changed) { S("yorkideAdminEventSeen", seen); renderEvents(); }
  }
  function notify(title, body) {
    toast(title + " — " + body);
    try {
      if ("Notification" in window) {
        if (Notification.permission === "granted") new Notification(title, { body: body });
        else if (Notification.permission === "default") Notification.requestPermission();
      }
    } catch (_) {}
  }

  // ---------- Cadeau / message pour un compte précis ----------
  function fillGiftTargets() {
    var sel = $("giftTarget"); if (!sel) return;
    var accs = J("yorkideAccounts", []), prev = sel.value;
    sel.innerHTML = accs.map(function (a, i) {
      return '<option value="' + esc(a.id || a.phone || i) + '">' + esc(a.name || "Sans nom") + " (" + esc(a.phone || "") + ") — " + (Number(a.points) || 0) + " pts</option>";
    }).join("") || '<option value="">Aucun compte inscrit</option>';
    if (prev) sel.value = prev;
  }
  window.handleSendGift = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    var accs = J("yorkideAccounts", []), val = $("giftTarget").value, idx = -1;
    accs.forEach(function (a, i) { if (String(a.id || a.phone || i) === String(val)) idx = i; });
    if (idx < 0) return toast("Choisissez un compte");
    var acc = accs[idx];
    var pts = Math.floor(Number($("giftPoints").value) || 0);
    var title = ($("giftTitle").value || "").trim(), body = ($("giftBody").value || "").trim();
    var coupon = ($("giftCoupon").value || "").trim().toUpperCase();
    if (!pts && !body && !coupon) return toast("Mettez des points, un message ou un code coupon");
    if (pts) {
      acc.points = Math.max(0, (Number(acc.points) || 0) + pts);
      accs[idx] = acc; S("yorkideAccounts", accs);
      var logs = J("yorkidePointLogs", []);
      logs.unshift({ member: acc.name, delta: pts, reason: "Cadeau admin" + (title ? " : " + title : ""), created_at: new Date().toISOString() });
      S("yorkidePointLogs", logs.slice(0, 50));
      var cur = J("yorkideCurrentUser", null);
      if (cur && cur.phone === acc.phone) { cur.points = acc.points; S("yorkideCurrentUser", cur); }
    }
    // Le message s'affiche seulement chez ce compte (le client reçoit aussi « +X points » via la synchro)
    var text = body || (pts > 0 ? "Vous recevez un cadeau de " + pts + " points (≈ " + YE.fmtHtg(YE.ptsToHtg(pts)) + ")." : "");
    if (body || coupon || title) {
      var msgs = J("yorkideScreenMessages", []);
      msgs.unshift({
        id: "msg_" + Date.now(), title: title || (pts > 0 ? "Un cadeau pour vous !" : "Message de Yorkide"), body_text: text || "Message de Yorkide",
        image_url: null, coupon_code: coupon || null, audience: "specific_user", target_profile_id: String(acc.id || acc.phone),
        is_active: true, created_at: new Date().toISOString()
      });
      S("yorkideScreenMessages", msgs);
    }
    if ($("giftWa").checked) {
      var d = String(acc.phone || "").replace(/\D/g, "");
      if (d.length === 8) d = "509" + d;
      if (d.length >= 10) {
        var waText = (title ? title + "\n" : "") + (text || "") + (coupon ? "\nCode : " + coupon : "");
        window.open("https://wa.me/" + d + "?text=" + encodeURIComponent(waText), "_blank");
      } else toast("Numéro invalide pour WhatsApp");
    }
    $("giftForm").reset(); fillGiftTargets();
    if (window.renderMembersList) window.renderMembersList();
    if (window.renderPointLogs) window.renderPointLogs();
    toast("Envoyé à " + (acc.name || acc.phone) + (pts ? " (" + (pts > 0 ? "+" : "") + pts + " pts)" : ""));
  };

  // ---------- Branchement ----------
  var origSwitch = window.switchAdminTab;
  window.switchAdminTab = function (id, btn) {
    if (origSwitch) origSwitch(id, btn);
    if (id === "tab-events") { renderEvents(); renderProductPicker(); }
    if (id === "tab-members") fillGiftTargets();
  };

  function init() {
    var dl = L.getItem("yorkidePointsLimitDefault"), dv = dl === null ? YE.DEFAULT_POINTS_LIMIT : Number(dl) || 0;
    if ($("evDefaultLimit")) { $("evDefaultLimit").value = dv; $("evMaxPts").value = dv; }
    window.evTypeChanged(); presetDates(); renderProductPicker(); renderEvents(); fillGiftTargets();
    adminAlerts(); setInterval(adminAlerts, 15000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
