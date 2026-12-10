// =========================================================
// YORKIDE — admin-stock.js
// Onglet « Stock » : quantités et alertes. Tout est dans Supabase (products.stock_qty).
// La baisse automatique à la validation d'une commande est faite par le serveur.
// =========================================================
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function toast(msg) {
    var el = $("adminToast"); if (!el) return;
    el.textContent = msg; el.classList.add("show");
    clearTimeout(window.__ykAdmToast);
    window.__ykAdmToast = setTimeout(function () { el.classList.remove("show"); }, 3000);
  }
  var sb = window.YORKIDE_SUPABASE || {};

  function allProducts() {
    return typeof window.__ykAllProducts === "function" ? window.__ykAllProducts() : [];
  }
  function lowLimit() { return Math.max(0, Number($("stockLowLimit") && $("stockLowLimit").value) || 0); }

  // ---------- Écriture du stock : UNIQUEMENT dans Supabase ----------
  async function writeStock(id, qty) {
    qty = Math.max(0, Math.floor(Number(qty) || 0));
    var token = sessionStorage.getItem("yorkideAdminJwt") || "";
    try {
      var res = await fetch(sb.url + "/rest/v1/products?sku=eq." + encodeURIComponent(id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", apikey: sb.anonKey, Authorization: "Bearer " + token, Prefer: "return=representation" },
        body: JSON.stringify({ stock_qty: qty, stock_tracked: true, sold_out_at: qty === 0 ? new Date().toISOString() : null })
      });
      var rows = res.ok ? await res.json() : [];
      if (!Array.isArray(rows) || !rows.length) { toast("Stock refusé : produit absent de la base ou session admin expirée"); return null; }
    } catch (_) { toast("Connexion impossible"); return null; }
    if (typeof window.__ykReloadProducts === "function") await window.__ykReloadProducts();
    return qty;
  }
  function currentQty(p) { return p && p.stockTracked ? Math.max(0, Number(p.stock) || 0) : null; }

  window.setProductStock = async function (id) {
    var inp = $("stk_" + id); if (!inp || inp.value === "") return toast("Entrez une quantité");
    var q = await writeStock(id, inp.value);
    if (q !== null) toast("Stock mis à jour : " + q);
    renderStock();
  };
  window.adjustProductStock = async function (id, delta) {
    var p = allProducts().filter(function (x) { return String(x.id) === String(id); })[0];
    var cur = p ? currentQty(p) : null;
    await writeStock(id, Math.max(0, (cur === null ? 0 : cur) + delta));
    renderStock();
  };

  // ---------- Affichage ----------
  function renderStock() {
    var box = $("stockList"); if (!box) return;
    var q = ($("stockSearch") && $("stockSearch").value || "").toLowerCase();
    var filter = $("stockFilter") ? $("stockFilter").value : "all", low = lowLimit();
    var prods = allProducts(), alerts = [];
    var rows = prods.filter(function (p) {
      var st = currentQty(p);
      if (st !== null && st <= low) alerts.push(p);
      if (q && String(p.title).toLowerCase().indexOf(q) < 0) return false;
      if (filter === "low") return st !== null && st <= low;
      if (filter === "untracked") return st === null;
      return true;
    });
    if ($("stockAlerts")) {
      $("stockAlerts").innerHTML = alerts.length
        ? '<div class="row-item" style="border-left:4px solid #dc2626;display:block"><strong>⚠️ ' + alerts.length + ' produit(s) à réapprovisionner :</strong> ' +
          alerts.slice(0, 8).map(function (p) { return esc(p.title) + " (" + currentQty(p) + ")"; }).join(", ") + (alerts.length > 8 ? "…" : "") + '</div>' : "";
    }
    box.innerHTML = rows.map(function (p) {
      var st = currentQty(p), id = esc(p.id);
      var badge = st === null ? '<span class="badge-pill">Non suivi</span>'
        : st <= 0 ? '<span class="badge-pill" style="background:#dc2626;color:#fff">Épuisé</span>'
        : st <= low ? '<span class="badge-pill" style="background:#d97706;color:#fff">Bas : ' + st + '</span>'
        : '<span class="badge-pill" style="background:#16a34a;color:#fff">' + st + ' en stock</span>';
      return '<div class="row-item"><div style="flex:1"><strong>' + esc(p.title) + '</strong> ' + badge + '</div>' +
        '<div class="pts-controls"><button type="button" class="mini-btn danger" onclick="adjustProductStock(\'' + id + '\',-1)">−1</button>' +
        '<input type="number" min="0" id="stk_' + id + '" placeholder="' + (st === null ? "Qté" : st) + '" style="width:80px">' +
        '<button type="button" class="mini-btn" onclick="setProductStock(\'' + id + '\')">OK</button>' +
        '<button type="button" class="mini-btn" onclick="adjustProductStock(\'' + id + '\',1)">+1</button></div></div>';
    }).join("") || '<div class="row-item">Aucun produit.</div>';
  }
  window.renderStock = renderStock;

  // La baisse / remontée du stock à la validation / au rejet d'une commande est faite par le SERVEUR (migration-final.sql)
  var prevSwitch = window.switchAdminTab;
  window.switchAdminTab = function (id, btn) {
    if (prevSwitch) prevSwitch(id, btn);
    if (id === "tab-stock") renderStock();
  };

  function init() { renderStock(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
