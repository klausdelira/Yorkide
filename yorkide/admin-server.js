// =========================================================
// YORKIDE — admin-server.js
// Avec Supabase : membres, points et cadeaux passent par des FONCTIONS SERVEUR
// (admin_members / admin_adjust_points / admin_send_gift) qui refusent tout compte non-admin.
// Chargé APRÈS admin.js et admin-events.js. Sans Supabase : ne fait rien (mode local inchangé).
// =========================================================
(function () {
  "use strict";
  var sb = window.YORKIDE_SUPABASE || {};
  if (!(sb.url && sb.anonKey)) return;

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function toast(m) { var el = $("adminToast"); if (!el) return; el.textContent = m; el.classList.add("show"); clearTimeout(window.__ykAdmToast2); window.__ykAdmToast2 = setTimeout(function () { el.classList.remove("show"); }, 2400); }
  function jwt() { return sessionStorage.getItem("yorkideAdminJwt"); }
  function req(path, method, body) {
    var t = jwt(); if (!t) return Promise.resolve({ ok: false, data: null });
    return fetch(sb.url + "/rest/v1/" + path, {
      method: method || "GET",
      headers: { "Content-Type": "application/json", apikey: sb.anonKey, Authorization: "Bearer " + t },
      body: body ? JSON.stringify(body) : null
    }).then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, data: d }; }); })
      .catch(function () { return { ok: false, data: null }; });
  }

  var members = [];
  function load() { return req("rpc/admin_members", "POST", {}).then(function (r) { if (r.ok && Array.isArray(r.data)) members = r.data; return members; }); }

  function renderMembers() {
    var q = (($("memberSearchInput") || {}).value || "").toLowerCase();
    var list = members.filter(function (m) { return (m.full_name || "").toLowerCase().indexOf(q) >= 0 || (m.phone || "").toLowerCase().indexOf(q) >= 0; });
    var box = $("adminMembersList");
    if (box) {
      box.innerHTML = list.length ? list.map(function (m) {
        return '<div class="row-item"><div><strong>' + esc(m.full_name) + '</strong> <span class="badge-pill">' + (Number(m.points) || 0) + ' pts</span>' +
          '<div><small>' + esc(m.phone || "") + " · " + esc(m.street_address || m.delivery_zone || "") + '</small></div></div>' +
          '<div class="pts-controls"><input type="number" id="ptsDelta_' + esc(m.id) + '" value="50" step="10">' +
          '<button type="button" class="mini-btn" onclick="adjustMemberPoints(\'' + esc(m.id) + '\',1)">+ Cadeau</button>' +
          '<button type="button" class="mini-btn danger" onclick="adjustMemberPoints(\'' + esc(m.id) + '\',-1)">- Retirer</button></div></div>';
      }).join("") : '<div class="row-item">Aucun membre trouvé.</div>';
    }
    var opts = members.map(function (m) { return '<option value="' + esc(m.id) + '">' + esc(m.full_name) + " (" + esc(m.phone || "") + ") — " + (Number(m.points) || 0) + " pts</option>"; }).join("") || '<option value="">Aucun compte inscrit</option>';
    ["giftTarget", "msgTargetMember"].forEach(function (id) { var el = $(id); if (el) { var prev = el.value; el.innerHTML = opts; if (prev) el.value = prev; } });
  }

  function renderLogs() {
    var box = $("pointLogsList"); if (!box) return;
    req("point_logs?select=delta_points,reason,created_at,profiles(full_name)&order=created_at.desc&limit=15").then(function (r) {
      if (!r.ok || !Array.isArray(r.data) || !r.data.length) { box.innerHTML = '<div class="row-item">Aucun mouvement de points enregistré.</div>'; return; }
      box.innerHTML = r.data.map(function (l) {
        return '<div class="row-item"><div><strong>' + esc(l.profiles && l.profiles.full_name) + "</strong> : " + (l.delta_points > 0 ? "+" : "") + l.delta_points + " pts (" + esc(l.reason) + ")</div><small>" + new Date(l.created_at).toLocaleString("fr-FR") + "</small></div>";
      }).join("");
    });
  }

  function refresh() { return load().then(function () { renderMembers(); renderLogs(); }); }

  window.renderMembersList = function () { if (members.length) renderMembers(); else refresh(); };
  window.adjustMemberPoints = function (id, sign) {
    var raw = Math.abs(Number(($("ptsDelta_" + id) || {}).value) || 0);
    if (raw <= 0) return;
    var delta = sign * raw;
    req("rpc/admin_adjust_points", "POST", { p_profile: id, p_delta: delta, p_reason: sign > 0 ? "Cadeau / Bonus administrateur" : "Ajustement administrateur" }).then(function (r) {
      if (!r.ok) { toast("Refusé par le serveur (êtes-vous connecté en admin ?)"); return; }
      toast((delta > 0 ? "+" : "") + delta + " pts appliqués"); refresh();
    });
  };
  window.handleSendGift = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    var id = ($("giftTarget") || {}).value; if (!id) return toast("Choisissez un compte");
    var pts = Math.floor(Number($("giftPoints").value) || 0);
    var title = ($("giftTitle").value || "").trim(), body = ($("giftBody").value || "").trim(), coupon = ($("giftCoupon").value || "").trim().toUpperCase();
    if (!pts && !body && !coupon) return toast("Mettez des points, un message ou un code coupon");
    var m = members.filter(function (x) { return x.id === id; })[0] || {};
    req("rpc/admin_send_gift", "POST", { p_profile: id, p_points: pts, p_title: title, p_body: body, p_coupon: coupon }).then(function (r) {
      if (!r.ok) { toast("Refusé par le serveur"); return; }
      if ($("giftWa") && $("giftWa").checked) {
        var d = String(m.phone || "").replace(/\D/g, ""); if (d.length === 8) d = "509" + d;
        if (d.length >= 10) window.open("https://wa.me/" + d + "?text=" + encodeURIComponent((title ? title + "\n" : "") + (body || "") + (coupon ? "\nCode : " + coupon : "")), "_blank");
      }
      $("giftForm").reset(); toast("Envoyé à " + (m.full_name || "ce compte") + (pts ? " (" + (pts > 0 ? "+" : "") + pts + " pts)" : "")); refresh();
    });
  };

  var origSwitch = window.switchAdminTab;
  window.switchAdminTab = function (id, btn) {
    if (origSwitch) origSwitch(id, btn);
    if (id === "tab-members") setTimeout(refresh, 60);
  };
})();
