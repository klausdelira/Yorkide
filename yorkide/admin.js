// =========================================================
// YORKIDE — admin-yorkide.js (Complet + Statuts de Livraison)
// =========================================================

(function () {
  const SESSION_KEY = "yorkideAdminUnlocked";
  const ORDER_STATUSES = [
    "En attente",
    "En attente de validation",
    "Validée",
    "En préparation",
    "En livraison",
    "Livré",
    "Rejetée"
  ];

  const sbConfig = window.YORKIDE_SUPABASE || null;
  const baseCategories = typeof YORKIDE_CATEGORIES !== "undefined" ? YORKIDE_CATEGORIES : [];
  const baseProducts = typeof YORKIDE_PRODUCTS !== "undefined" ? YORKIDE_PRODUCTS : [];

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    const el = document.getElementById("adminToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__ykAdmToast);
    window.__ykAdmToast = setTimeout(() => el.classList.remove("show"), 2200);
  }

  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  async function supabaseRequest(path, method = "GET", body = null) {
    if (!sbConfig || !sbConfig.url || !sbConfig.anonKey) return null;
    const token = sessionStorage.getItem("yorkideAdminJwt") || sbConfig.anonKey;
    try {
      const res = await fetch(`${sbConfig.url}/rest/v1/${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          apikey: sbConfig.anonKey,
          Authorization: `Bearer ${token}`,
          Prefer: "return=representation"
        },
        body: body ? JSON.stringify(body) : null
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  // =========================================================
  // 1. AUTHENTIFICATION ADMIN
  // =========================================================
  window.unlockAdminPanel = async function (event) {
    event.preventDefault();
    const email = (document.getElementById("adminEmailInput")?.value || "").trim();
    const password = document.getElementById("adminPassInput")?.value || "";

    // Notifications du navigateur + son (autorisés par ce clic)
    try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch (_) {}
    try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {}

    // Supabase configuré : SEUL un vrai compte admin Supabase peut entrer (aucun code local de secours)
    if (sbConfig && sbConfig.url && sbConfig.anonKey) {
      if (!email) { showToast("Entrez l'e-mail du compte administrateur"); return; }
      let diag = "";
      try {
        const res = await fetch(`${String(sbConfig.url).trim().replace(/\/+$/, "")}/auth/v1/token?grant_type=password`, {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: String(sbConfig.anonKey).trim() },
          body: JSON.stringify({ email, password })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.access_token) {
          sessionStorage.setItem("yorkideAdminJwt", data.access_token);
          if (data.refresh_token) sessionStorage.setItem("yorkideAdminRefresh", data.refresh_token);
          sessionStorage.setItem(SESSION_KEY, "1");
          const badge = document.getElementById("dbSyncBadge");
          if (badge) badge.textContent = "Connecté à Supabase";
          openDashboard();
          return;
        }
        diag = `[${res.status}] ` + (data.error_description || data.msg || data.message || data.error || "réponse inconnue");
      } catch (e) {
        diag = "Impossible de joindre Supabase (URL incorrecte ou pas d'Internet) : " + (e && e.message || e);
      }
      // DIAGNOSTIC : affiche la vraie raison (utile sur téléphone, sans console)
      alert("Connexion refusée.\n" + diag);
      showToast("Connexion refusée : " + diag);
      return;
    }

    // Supabase obligatoire : pas de mode local
    showToast("Supabase non configuré (voir yorkide-config.js)");
  };

  function openDashboard() {
    document.getElementById("adminGate").style.display = "none";
    document.getElementById("adminShell").style.display = "block";
    const jan2 = `${new Date().getFullYear()}-01-02`;
    const dateInput = document.getElementById("seasonStartDate");
    if (dateInput && !dateInput.value) dateInput.value = jan2;
    refreshAllAdmin();
    startOrdersWatch();
  }

  window.lockAdminPanel = function () {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem("yorkideAdminJwt");
    sessionStorage.removeItem("yorkideAdminRefresh");
    stopOrdersWatch();
    const passInput = document.getElementById("adminPassInput");
    if (passInput) passInput.value = "";
    document.getElementById("adminShell").style.display = "none";
    document.getElementById("adminGate").style.display = "flex";
  };

  window.switchAdminTab = function (tabId, btnEl) {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    const panel = document.getElementById(tabId);
    if (panel) panel.classList.add("active");
    if (tabId === "tab-overview") renderAnalyticsCharts();
    if (tabId === "tab-orders") renderAdminOrders();
  };

  // =========================================================
  // 2. STATISTIQUES, TRAFIC & GRAPHIQUES DE VENTE / SAISON
  // =========================================================
  // Ventes = commandes réelles de Supabase déjà validées (pas de données de démonstration)
  const SOLD_STATUSES = ["Validée", "En préparation", "En livraison", "Livré"];
  function getSalesOrders() {
    return (Array.isArray(remoteRows) ? remoteRows : []).filter((r) => SOLD_STATUSES.includes(r.status));
  }

  // Compteurs réels depuis Supabase (trafic + inscrits), jamais depuis ce navigateur
  let serverStats = { members: 0, visits: 0, entries: 0, exits: 0, spins: 0 };
  async function countRows(table, filter) {
    try {
      const res = await adminFetch(`${sbConfig.url}/rest/v1/${table}?select=id${filter ? "&" + filter : ""}&limit=1`, {
        method: "HEAD",
        headers: { Prefer: "count=exact" }
      });
      const range = res.headers.get("content-range") || "";
      const n = Number(range.split("/")[1]);
      return Number.isFinite(n) ? n : 0;
    } catch (_) { return 0; }
  }
  async function loadServerStats() {
    if (!sessionStorage.getItem("yorkideAdminJwt")) return;
    const [members, visits, entries, exits, spins] = await Promise.all([
      countRows("profiles"),
      countRows("traffic_events", "event_type=eq.visit"),
      countRows("traffic_events", "event_type=eq.entry"),
      countRows("traffic_events", "event_type=eq.exit"),
      countRows("traffic_events", "event_type=eq.spin")
    ]);
    serverStats = { members, visits, entries, exits, spins };
    renderStatsCards();
  }

  function renderStatsCards() {
    const accounts = { length: serverStats.members };
    const guests = serverStats.visits;
    const totalVisits = serverStats.visits;
    const entries = serverStats.entries;
    const exits = serverStats.exits;
    const spins = serverStats.spins;
    const orders = getSalesOrders();
    const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

    document.getElementById("adminStatsGrid").innerHTML = `
      <div class="stat-card">
        <span>Inscrits</span>
        <strong>${accounts.length}</strong>
        <small>Comptes actifs</small>
      </div>
      <div class="stat-card">
        <span>Visiteurs non inscrits</span>
        <strong>${guests}</strong>
        <small>Total visites : ${totalVisits}</small>
      </div>
      <div class="stat-card">
        <span>Entrées / Sorties</span>
        <strong>${entries} / ${exits}</strong>
        <small>Trafic en direct</small>
      </div>
      <div class="stat-card">
        <span>Tirages &amp; Roulette</span>
        <strong>${spins}</strong>
        <small>Participations</small>
      </div>
      <div class="stat-card">
        <span>Ventes cumulées</span>
        <strong>${totalRevenue.toLocaleString("fr-FR")} HTG</strong>
        <small>${orders.length} commande(s)</small>
      </div>
    `;
  }

  window.renderAnalyticsCharts = function () {
    const mode = document.getElementById("chartPeriodMode")?.value || "monthly";
    const startStr = document.getElementById("seasonStartDate")?.value || "";
    const startTs = startStr ? new Date(startStr).getTime() : 0;

    const allOrders = getSalesOrders().filter((o) => {
      if (!startTs) return true;
      return new Date(o.created_at).getTime() >= startTs;
    });

    const buckets = new Map();
    const monthNames = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];

    if (mode === "monthly") {
      monthNames.forEach((m) => buckets.set(m, 0));
      allOrders.forEach((o) => {
        const d = new Date(o.created_at);
        const label = monthNames[d.getMonth()] || "Jan";
        buckets.set(label, (buckets.get(label) || 0) + (Number(o.total_amount) || 0));
      });
    } else {
      allOrders.forEach((o) => {
        const yr = String(new Date(o.created_at).getFullYear());
        buckets.set(yr, (buckets.get(yr) || 0) + (Number(o.total_amount) || 0));
      });
      if (buckets.size === 0) buckets.set(String(new Date().getFullYear()), 0);
    }

    drawBarChart(
      document.getElementById("salesChartCanvas"),
      Array.from(buckets.keys()),
      Array.from(buckets.values()),
      "#1e3a8a"
    );

    const prodTotals = new Map();
    let totalHours = 0;
    let timedCount = 0;

    allOrders.forEach((o) => {
      const name = o.product_title || "Produit";
      prodTotals.set(name, (prodTotals.get(name) || 0) + (Number(o.quantity) || 1));
      if (o.time_to_sell_hours) {
        totalHours += Number(o.time_to_sell_hours);
        timedCount += 1;
      }
    });

    const sortedTop = Array.from(prodTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    drawBarChart(
      document.getElementById("topProductsCanvas"),
      sortedTop.map((x) => x[0].slice(0, 14)),
      sortedTop.map((x) => x[1]),
      "#0284c7"
    );

    const avgHours = timedCount > 0 ? (totalHours / timedCount).toFixed(1) : "—";
    const bestProd = sortedTop[0] ? `${sortedTop[0][0]} (${sortedTop[0][1]} pcs)` : "Aucune vente";
    document.getElementById("seasonSummaryBox").innerHTML = `
      Période analysée depuis le <strong>${escHtml(startStr || "début")}</strong> :
      Produit le plus vendu : <strong>${escHtml(bestProd)}</strong> ·
      Temps moyen pour écouler un lot : <strong>${avgHours} h</strong>
    `;
  };

  function drawBarChart(canvas, labels, values, barColor) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const width = (canvas.width = canvas.parentElement.clientWidth - 20);
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    const padLeft = 36;
    const padBottom = 28;
    const padTop = 16;
    const chartW = width - padLeft - 12;
    const chartH = height - padBottom - padTop;
    const maxVal = Math.max(...values, 1);

    ctx.strokeStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(padLeft, padTop);
    ctx.lineTo(padLeft, padTop + chartH);
    ctx.lineTo(padLeft + chartW, padTop + chartH);
    ctx.stroke();

    const step = chartW / Math.max(labels.length, 1);
    const barW = Math.min(34, step * 0.58);

    labels.forEach((lbl, idx) => {
      const val = values[idx] || 0;
      const barH = (val / maxVal) * (chartH - 8);
      const x = padLeft + idx * step + (step - barW) / 2;
      const y = padTop + chartH - barH;

      ctx.fillStyle = barColor;
      ctx.fillRect(x, y, barW, barH);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(val), x + barW / 2, y - 4);

      ctx.fillStyle = "#475569";
      ctx.font = "10px sans-serif";
      ctx.fillText(lbl, x + barW / 2, padTop + chartH + 15);
    });
  }

  async function renderRecentTraffic() {
    const box = document.getElementById("recentTrafficTable");
    if (!box) return;
    let logs = [];
    try {
      const res = await adminFetch(`${sbConfig.url}/rest/v1/traffic_events?select=event_type,page_path,meta,created_at&order=created_at.desc&limit=12`);
      if (res.ok) logs = await res.json();
    } catch (_) {}
    if (!Array.isArray(logs) || logs.length === 0) {
      box.innerHTML = `<div class="row-item">Aucune activité enregistrée pour l'instant.</div>`;
      return;
    }
    box.innerHTML = logs
      .map(
        (l) => `
        <div class="row-item">
          <div>
            <strong>${escHtml(String(l.event_type || "").toUpperCase())}</strong> · Page : <code>${escHtml(l.page_path)}</code>
            <span class="badge-pill">${l.meta && l.meta.is_member ? "Membre" : "Visiteur"}</span>
          </div>
          <small>${new Date(l.created_at).toLocaleString("fr-FR")}</small>
        </div>`
      )
      .join("");
  }

  // =========================================================
  // 3. CATALOGUE PRODUITS, RABAIS & DÉCLENCHEUR WHATSAPP
  // =========================================================
  // Produits ajoutés par l'admin : lus depuis Supabase (table products), jamais depuis ce navigateur
  let serverProducts = [];
  function remoteToAdminProduct(r) {
    const tiers = Array.isArray(r.wholesale_tiers) && r.wholesale_tiers.length ? r.wholesale_tiers : r.wholesale_unit_usd ? [{
      minQty: r.wholesale_min_qty || 4, label: (r.wholesale_min_qty || 4) + "+ pcs", name: "Gros",
      unitUsd: Number(r.wholesale_unit_usd),
      advantage: r.whatsapp_trigger_qty ? `Commande WhatsApp directe dès ${r.whatsapp_trigger_qty} pcs` : "Tarif de gros Yorkide"
    }] : [];
    return {
      id: r.sku || r.id, title: r.title, category: r.category, subCategory: r.sub_category,
      oldPriceUsd: Number(r.old_price_usd) || 0, priceUsd: Number(r.price_usd) || 0,
      discountPercent: r.discount_percent || 0, wholesaleThreshold: r.wholesale_min_qty || 4,
      whatsappTriggerQty: r.whatsapp_trigger_qty || null, stock: r.stock_qty || 0, stockTracked: Boolean(r.stock_tracked),
      wholesaleTiers: tiers, img: r.image_url, desc: r.description || "",
      gallery: r.gallery && r.gallery.length ? r.gallery : [r.image_url],
      colors: r.colors || [], sizes: r.sizes || [], formats: r.formats || [],
      hasVariants: (r.colors || []).length > 1 || (r.sizes || []).length > 1 || (r.formats || []).length > 1
    };
  }
  async function loadServerProducts() {
    const rows = await supabaseRequest("products?select=*&is_active=eq.true&order=listed_at.desc", "GET");
    serverProducts = Array.isArray(rows) ? rows.map(remoteToAdminProduct) : [];
    renderProductsTable();
    if (typeof window.renderStock === "function") window.renderStock();
  }
  window.__ykReloadProducts = loadServerProducts;
  window.__ykAllProducts = () => getAllProducts();
  function getAllProducts() {
    const map = new Map();
    baseProducts.forEach((p) => map.set(String(p.id), p));
    serverProducts.forEach((p) => map.set(String(p.id), p));
    return Array.from(map.values());
  }

  function populateCategoryDropdowns() {
    const catSel = document.getElementById("pCategory");
    if (!catSel) return;
    const valid = baseCategories.filter((c) => c.name !== "Tout");
    if (valid.length === 0) {
      catSel.innerHTML = `<option value="Beauté & Parfums">Beauté &amp; Parfums</option>`;
    } else {
      catSel.innerHTML = valid.map((c) => `<option value="${escHtml(c.name)}">${escHtml(c.name)}</option>`).join("");
    }
    syncSubCategoriesDropdown();
  }

  window.syncSubCategoriesDropdown = function () {
    const catName = document.getElementById("pCategory")?.value;
    const subSel = document.getElementById("pSubCategory");
    if (!subSel) return;
    const found = baseCategories.find((c) => c.name === catName);
    const subs = found && Array.isArray(found.subCategories) ? found.subCategories : [];
    subSel.innerHTML =
      subs.length > 0
        ? subs.map((s) => `<option value="${escHtml(s.name)}">${escHtml(s.name)}</option>`).join("")
        : `<option value="Général">Général</option>`;
  };

  window.previewDiscountBadge = function () {
    const oldP = Number(document.getElementById("pOldPriceUsd")?.value) || 0;
    const newP = Number(document.getElementById("pPriceUsd")?.value) || 0;
    const pct = oldP > newP && oldP > 0 ? Math.round(((oldP - newP) / oldP) * 100) : 0;
    const pctEl = document.getElementById("pDiscountPct");
    if (pctEl) pctEl.value = pct;
  };

  window.handleCreateProduct = async function (event) {
    event.preventDefault();

    const title = (document.getElementById("pTitle").value || "").trim();
    const category = document.getElementById("pCategory").value;
    const subCategory = document.getElementById("pSubCategory").value;
    const oldPriceUsd = Number(document.getElementById("pOldPriceUsd").value) || 0;
    const priceUsd = Number(document.getElementById("pPriceUsd").value) || 0;
    const discountPercent = Number(document.getElementById("pDiscountPct").value) || 0;
    const wholesaleUsd =
      Number(document.getElementById("pWholesaleUsd").value) || Number((priceUsd * 0.8).toFixed(2));
    const threshold = Math.max(1, Number(document.getElementById("pThreshold").value) || 6);
    const whatsappQty = Number(document.getElementById("pWhatsappQty").value) || null;
    const stockQty = Math.max(0, Number(document.getElementById("pStockQty").value) || 0);
    const img = (document.getElementById("pImg").value || "").trim();
    const desc = (document.getElementById("pDesc").value || "").trim() || `${title} — Disponible sur Yorkide.`;
    const listOf = (id) => (document.getElementById(id)?.value || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    const sizes = listOf("pSizes");
    const formats = listOf("pFormats");
    const colors = listOf("pColors").map((c) => {
      const m = c.match(/^(.*?)[:\s]+(#[0-9a-fA-F]{3,8})$/);
      return m ? { name: m[1].trim(), hex: m[2] } : { name: c, hex: "#94a3b8" };
    });
    const gallery = [img, ...(document.getElementById("pExtraImgs")?.value || "").split(/\n/).map((x) => x.trim()).filter(Boolean)];

    if (!title || !img || priceUsd <= 0) return;

    const newProduct = {
      id: `prd-${Date.now().toString().slice(-6)}`,
      title,
      category,
      subCategory,
      oldPriceUsd: oldPriceUsd > 0 ? oldPriceUsd : Number((priceUsd * 1.15).toFixed(2)),
      priceUsd,
      discountPercent,
      wholesaleThreshold: threshold,
      whatsappTriggerQty: whatsappQty,
      stock: stockQty,
      wholesaleTiers: [
        {
          minQty: threshold,
          label: `${threshold}+ pcs`,
          name: "Gros",
          unitUsd: wholesaleUsd,
          advantage: whatsappQty
            ? `Commande WhatsApp directe dès ${whatsappQty} pcs`
            : "Tarif de gros Yorkide"
        }
      ],
      img,
      gallery,
      hasVariants: colors.length > 1 || sizes.length > 1 || formats.length > 1,
      colors,
      sizes,
      formats,
      desc
    };

    const saved = await supabaseRequest("products", "POST", {
      sku: newProduct.id,
      title,
      category,
      sub_category: subCategory,
      old_price_usd: newProduct.oldPriceUsd,
      price_usd: priceUsd,
      discount_percent: discountPercent,
      wholesale_min_qty: threshold,
      wholesale_unit_usd: wholesaleUsd,
      whatsapp_trigger_qty: whatsappQty,
      stock_qty: stockQty,
      stock_tracked: stockQty > 0,
      image_url: img,
      description: desc,
      colors,
      sizes,
      formats,
      gallery
    });
    if (!saved) { showToast("Produit refusé par le serveur (session admin expirée ou données invalides)"); return; }
    await loadServerProducts();

    document.getElementById("addProductForm").reset();
    populateCategoryDropdowns();
    showToast("Produit publié et synchronisé sur tout le site");
  };

  window.deleteCustomProduct = async function (prodId) {
    // Désactivé dans Supabase : le serveur ne vend plus ce produit
    const ok = await supabaseRequest(`products?sku=eq.${encodeURIComponent(prodId)}`, "PATCH", { is_active: false });
    if (!ok) { showToast("Suppression refusée par le serveur"); return; }
    await loadServerProducts();
    showToast("Produit supprimé");
  };

  function renderProductsTable() {
    const box = document.getElementById("adminProductsList");
    if (!box) return;
    const all = getAllProducts();
    const customIds = new Set(serverProducts.map((p) => String(p.id)));
    const countEl = document.getElementById("prodCountLabel");
    if (countEl) countEl.textContent = all.length;

    box.innerHTML = all
      .map((p) => {
        const waTag = p.whatsappTriggerQty
          ? `<span class="badge-pill">WhatsApp ≥ ${p.whatsappTriggerQty} pcs</span>`
          : "";
        return `
          <div class="row-item">
            <div class="prod-left">
              <img src="${escHtml(p.img)}" alt="${escHtml(p.title)}" class="prod-thumb">
              <div>
                <strong>${escHtml(p.title)}</strong> ${waTag}
                <div><small>${escHtml(p.category)} · ${escHtml(p.subCategory)} · $${Number(p.priceUsd).toFixed(2)}</small></div>
              </div>
            </div>
            <div>
              ${
                customIds.has(String(p.id))
                  ? `<button type="button" class="mini-btn danger" onclick="deleteCustomProduct('${escHtml(p.id)}')">Suppr.</button>`
                  : `<small>Fichier catalogue</small>`
              }
            </div>
          </div>`;
      })
      .join("");
  }

  window.downloadCatalogueDataJs = function () {
    const all = getAllProducts();
    const content =
      `// Généré automatiquement par Yorkide Admin\n` +
      `const YORKIDE_CATEGORIES = ${JSON.stringify(baseCategories, null, 2)};\n\n` +
      `const YORKIDE_PRODUCTS = ${JSON.stringify(all, null, 2)};\n`;

    const blob = new Blob([content], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "catalogue-data.js";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Fichier catalogue-data.js téléchargé");
  };

  // =========================================================
  // 4. MEMBRES INSCRITS, POINTS & CADEAUX
  // =========================================================
  window.renderMembersList = function () {
    const query = (document.getElementById("memberSearchInput")?.value || "").toLowerCase();
    const accounts = JSON.parse(localStorage.getItem("yorkideAccounts")) || [];
    const filtered = accounts.filter(
      (a) =>
        (a.name || "").toLowerCase().includes(query) ||
        (a.phone || "").toLowerCase().includes(query)
    );

    const box = document.getElementById("adminMembersList");
    if (box) {
      if (filtered.length === 0) {
        box.innerHTML = `<div class="row-item">Aucun membre trouvé.</div>`;
      } else {
        box.innerHTML = filtered
          .map((acc, idx) => {
            const pts = Number(acc.points) || 0;
            return `
             <div class="row-item">
                <div>
                  <strong>${escHtml(acc.name)}</strong>
                  <span class="badge-pill">${pts} pts</span>
                  <div><small>${escHtml(acc.phone || "")} · ${escHtml(acc.address || acc.zone || "")}</small></div>
                </div>
                <div class="pts-controls">
                  <input type="number" id="ptsDelta_${idx}" value="50" step="10">
                  <button type="button" class="mini-btn" onclick="adjustMemberPoints(${idx}, 1)">+ Cadeau</button>
                  <button type="button" class="mini-btn danger" onclick="adjustMemberPoints(${idx}, -1)">- Retirer</button>
                </div>
              </div>`;
          })
          .join("");
      }
    }

    const targetSel = document.getElementById("msgTargetMember");
    if (targetSel) {
      targetSel.innerHTML = accounts
        .map((a, i) => `<option value="${escHtml(a.id || a.phone || i)}">${escHtml(a.name)} (${escHtml(a.phone || "")})</option>`)
        .join("");
    }
  };

  window.adjustMemberPoints = function (index, sign) {
    const accounts = JSON.parse(localStorage.getItem("yorkideAccounts")) || [];
    const acc = accounts[index];
    if (!acc) return;

    const rawDelta = Math.abs(Number(document.getElementById(`ptsDelta_${index}`)?.value) || 0);
    if (rawDelta <= 0) return;

    const delta = sign * rawDelta;
    acc.points = Math.max(0, (Number(acc.points) || 0) + delta);
    accounts[index] = acc;
    localStorage.setItem("yorkideAccounts", JSON.stringify(accounts));

    const current = JSON.parse(localStorage.getItem("yorkideCurrentUser") || "null");
    if (current && current.phone === acc.phone) {
      current.points = acc.points;
      localStorage.setItem("yorkideCurrentUser", JSON.stringify(current));
    }

    const logs = JSON.parse(localStorage.getItem("yorkidePointLogs")) || [];
    logs.unshift({
      member: acc.name,
      delta,
      reason: sign > 0 ? "Cadeau / Bonus administrateur" : "Ajustement administrateur",
      created_at: new Date().toISOString()
    });
    localStorage.setItem("yorkidePointLogs", JSON.stringify(logs.slice(0, 50)));

    renderMembersList();
    renderPointLogs();
    showToast(`${delta > 0 ? "+" : ""}${delta} pts appliqués à ${acc.name}`);
  };

  function renderPointLogs() {
    const logs = JSON.parse(localStorage.getItem("yorkidePointLogs")) || [];
    const box = document.getElementById("pointLogsList");
    if (!box) return;
    if (logs.length === 0) {
      box.innerHTML = `<div class="row-item">Aucun mouvement de points enregistré.</div>`;
      return;
    }
    box.innerHTML = logs
      .slice(0, 10)
      .map(
        (l) => `
        <div class="row-item">
          <div><strong>${escHtml(l.member)}</strong> : ${l.delta > 0 ? "+" : ""}${l.delta} pts (${escHtml(l.reason)})</div>
          <small>${new Date(l.created_at).toLocaleString("fr-FR")}</small>
        </div>`
      )
      .join("");
  }

  // =========================================================
  // 5. COUPONS & MESSAGES POP-UP SUR ÉCRAN
  // =========================================================
  // Coupons : tout vit dans Supabase (aucune copie dans ce navigateur)
  let serverCoupons = [];
  async function loadCoupons() {
    const rows = await supabaseRequest("coupons?select=id,code,discount_type,discount_value,max_uses,used_count,is_active&is_active=eq.true&order=created_at.desc", "GET");
    serverCoupons = Array.isArray(rows) ? rows : [];
    renderCouponsList();
  }

  window.handleCreateCoupon = async function (event) {
    event.preventDefault();
    const form = event.target;
    const code = (document.getElementById("cpCode").value || "").trim().toUpperCase();
    const discount_type = document.getElementById("cpType").value;
    const discount_value = Number(document.getElementById("cpValue").value) || 0;
    const max_uses = Math.max(1, Number(document.getElementById("cpMaxUses").value) || 50);

    if (!code || discount_value <= 0) return;

    const saved = await supabaseRequest("coupons", "POST", { code, discount_type, discount_value, max_uses, is_active: true });
    if (!saved) { showToast("Coupon refusé par le serveur (code déjà utilisé ou session admin expirée)"); return; }

    form.reset();
    await loadCoupons();
    showToast(`Coupon ${code} activé`);
  };

  window.deleteCoupon = async function (id) {
    const ok = await supabaseRequest(`coupons?id=eq.${encodeURIComponent(id)}`, "PATCH", { is_active: false });
    if (!ok) { showToast("Suppression refusée par le serveur"); return; }
    await loadCoupons();
    showToast("Coupon supprimé");
  };

  function renderCouponsList() {
    const coupons = serverCoupons;
    const box = document.getElementById("activeCouponsList");
    if (!box) return;
    box.innerHTML =
      coupons.length === 0
        ? `<div class="row-item">Aucun coupon actif.</div>`
        : coupons
            .map(
              (c) => `
              <div class="row-item">
                <div><strong>${escHtml(c.code)}</strong> · ${escHtml(String(c.discount_value))} (${escHtml(c.discount_type)}) · ${Number(c.used_count) || 0}/${Number(c.max_uses) || 0} utilisés</div>
                <button type="button" class="mini-btn danger" onclick="deleteCoupon('${escHtml(c.id)}')">Retirer</button>
              </div>`
            )
            .join("");
  }

  window.toggleSpecificMemberSelect = function () {
    const aud = document.getElementById("msgAudience")?.value;
    const grp = document.getElementById("specificMemberGroup");
    if (grp) grp.style.display = aud === "specific_user" ? "block" : "none";
  };

  // Messages pop-up : tout vit dans Supabase
  let serverMessages = [];
  async function loadScreenMessages() {
    const rows = await supabaseRequest("screen_messages?select=id,title,body_text,audience&is_active=eq.true&order=created_at.desc", "GET");
    serverMessages = Array.isArray(rows) ? rows : [];
    renderScreenMessagesList();
  }

  window.handleCreateScreenMessage = async function (event) {
    event.preventDefault();
    const form = event.target;
    const title = (document.getElementById("msgTitle").value || "").trim();
    const body_text = (document.getElementById("msgBody").value || "").trim();
    const image_url = (document.getElementById("msgImage").value || "").trim() || null;
    const coupon_code = (document.getElementById("msgCouponCode").value || "").trim().toUpperCase() || null;
    const audience = document.getElementById("msgAudience").value;
    const target_profile_id =
      audience === "specific_user" ? document.getElementById("msgTargetMember")?.value || null : null;

    if (!title || !body_text) return;
    if (audience === "specific_user" && !target_profile_id) { showToast("Choisissez le membre destinataire"); return; }

    const saved = await supabaseRequest("screen_messages", "POST", {
      title, body_text, image_url, coupon_code, audience, target_profile_id, is_active: true
    });
    if (!saved) { showToast("Message refusé par le serveur (session admin expirée ?)"); return; }

    form.reset();
    toggleSpecificMemberSelect();
    await loadScreenMessages();
    showToast("Message pop-up diffusé sur le site");
  };

  window.deleteScreenMessage = async function (id) {
    const ok = await supabaseRequest(`screen_messages?id=eq.${encodeURIComponent(id)}`, "PATCH", { is_active: false });
    if (!ok) { showToast("Suppression refusée par le serveur"); return; }
    await loadScreenMessages();
    showToast("Message retiré");
  };

  function renderScreenMessagesList() {
    const list = serverMessages;
    const box = document.getElementById("activeMessagesList");
    if (!box) return;
    box.innerHTML =
      list.length === 0
        ? `<div class="row-item">Aucun message écran actif.</div>`
        : list
            .map(
              (m) => `
              <div class="row-item">
                <div>
                  <strong>${escHtml(m.title)}</strong>
                  <span class="badge-pill">${escHtml(m.audience)}</span>
                  <div><small>${escHtml(m.body_text)}</small></div>
                </div>
                <button type="button" class="mini-btn danger" onclick="deleteScreenMessage('${escHtml(m.id)}')">Retirer</button>
              </div>`
            )
            .join("");
  }

  // =========================================================
  // 6. COMMANDES : VÉRIFICATION DE LA CAPTURE + STATUTS DE LIVRAISON
  //    Flux : En attente -> (admin regarde la capture) -> Validée ou Rejetée
  //           -> En préparation -> En livraison -> Livré
  // =========================================================
  const sbOn = () => Boolean(sbConfig && sbConfig.url && sbConfig.anonKey);
  let remoteRows = [];
  let knownCodes = null;      // null = première lecture (pas d'alerte pour l'existant)
  let ordersTimer = null;
  let audioCtx = null;
  const BASE_TITLE = document.title;

  function fmtHtg(n) { return `${Number(n || 0).toLocaleString("fr-FR")} HTG`; }
  function fmtDate(d) {
    const t = new Date(d);
    return Number.isNaN(t.getTime()) ? "" : t.toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  // Appel Supabase avec le JWT admin (renouvelé automatiquement s'il expire)
  async function refreshAdminJwt() {
    const rt = sessionStorage.getItem("yorkideAdminRefresh");
    if (!rt) return false;
    try {
      const res = await fetch(`${sbConfig.url}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: sbConfig.anonKey },
        body: JSON.stringify({ refresh_token: rt })
      });
      const d = await res.json();
      if (!res.ok || !d.access_token) return false;
      sessionStorage.setItem("yorkideAdminJwt", d.access_token);
      if (d.refresh_token) sessionStorage.setItem("yorkideAdminRefresh", d.refresh_token);
      return true;
    } catch (_) { return false; }
  }

  async function adminFetch(url, opts = {}, retried = false) {
    const token = sessionStorage.getItem("yorkideAdminJwt") || "";
    const res = await fetch(url, {
      ...opts,
      headers: { apikey: sbConfig.anonKey, Authorization: `Bearer ${token}`, ...(opts.headers || {}) }
    });
    if (res.status === 401 && !retried && (await refreshAdminJwt())) return adminFetch(url, opts, true);
    if (res.status === 401) { showToast("Session expirée : reconnectez-vous"); window.lockAdminPanel(); }
    return res;
  }

  function fromRemote(r) {
    return {
      code: r.order_code || r.id, status: r.status || "En attente", paymentStatus: r.payment_status || "unpaid",
      method: r.payment_method || "—", name: r.customer_name || "Client", phone: r.customer_phone || "",
      zone: r.delivery_zone || "", address: r.customer_address || "", items: Array.isArray(r.items) ? r.items : [],
      expected: r.expected_total_htg ?? r.total_amount, fee: r.delivery_fee_htg, createdAt: r.created_at,
      proofPath: r.payment_proof_path, proofHash: r.proof_hash
    };
  }
  function fromLocal(o) {
    return {
      code: o.ref || o.id, status: o.status || "En attente", paymentStatus: o.paymentStatus || "unpaid",
      method: o.payMethod || "—", name: o.customerName || o.client || "Client", phone: o.customerPhone || "",
      zone: o.zone || o.deliveryZone || "", address: o.customerAddress || "", items: Array.isArray(o.items) ? o.items : [],
      expected: o.expectedTotalHtg ?? o.totalHtg, fee: o.deliveryFeeHtg, createdAt: o.createdAt, proofPath: null, proofHash: null, local: true
    };
  }

  function currentOrders() {
    if (sbOn()) return remoteRows.map(fromRemote);
    return (JSON.parse(localStorage.getItem("yorkideOrders")) || []).map(fromLocal);
  }
  window.__ykCurrentOrders = currentOrders;
  const needsCheck = (o) => o.paymentStatus === "pending_verification" && o.status === "En attente";
  // Commande WhatsApp : statut "En attente de validation" jusqu'à ce que l'admin la valide
  const isWaiting = (s) => s === "En attente" || s === "En attente de validation";
  const toProcess = (o) => needsCheck(o) || (o.paymentStatus === "unpaid" && isWaiting(o.status));

  // ----- Alertes "nouvelle commande" -----
  function beep() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25].forEach((t) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
        g.gain.setValueAtTime(0.25, audioCtx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.2);
        o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.2);
      });
    } catch (_) {}
  }

  function updateOrdersAlert(list) {
    const n = list.filter(toProcess).length;
    const tabBtn = document.querySelector('.tab-btn[data-tab="tab-orders"]');
    let badge = document.getElementById("ordersBadge");
    if (tabBtn && !badge) {
      badge = document.createElement("span");
      badge.id = "ordersBadge";
      badge.style.cssText = "background:#dc2626;color:#fff;border-radius:999px;padding:1px 7px;font-size:11px;font-weight:800;margin-left:6px";
      tabBtn.appendChild(badge);
    }
    if (badge) { badge.textContent = String(n); badge.style.display = n ? "inline-block" : "none"; }

    let banner = document.getElementById("ordersBanner");
    if (!banner) {
      banner = document.createElement("button");
      banner.id = "ordersBanner";
      banner.type = "button";
      banner.style.cssText = "display:none;width:100%;border:0;background:#dc2626;color:#fff;font-weight:800;font-size:14px;padding:10px 14px;cursor:pointer;text-align:center";
      banner.onclick = () => window.switchAdminTab("tab-orders", document.querySelector('.tab-btn[data-tab="tab-orders"]'));
      const shell = document.getElementById("adminShell");
      const header = shell && shell.querySelector(".admin-topbar");
      if (header) header.insertAdjacentElement("afterend", banner);
    }
    banner.style.display = n ? "block" : "none";
    banner.textContent = `🔔 ${n} commande(s) à vérifier — touchez ici`;
    document.title = n ? `(${n}) ${BASE_TITLE}` : BASE_TITLE;
  }

  function announceNew(fresh) {
    if (!fresh.length) return;
    beep();
    const f = fresh[0];
    showToast(`🔔 Nouvelle commande ${f.code} · ${fmtHtg(f.expected)}`);
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Yorkide — nouvelle commande", {
          body: `${f.code} · ${f.name} · ${fmtHtg(f.expected)} (${f.method}) : à vérifier`
        });
      }
    } catch (_) {}
  }

  async function loadRemoteOrders() {
    if (!sbOn() || !sessionStorage.getItem("yorkideAdminJwt")) return;
    try {
      const res = await adminFetch(`${sbConfig.url}/rest/v1/sales_orders?select=*&order=created_at.desc&limit=300`);
      if (!res.ok) return;
      remoteRows = await res.json();
    } catch (_) { return; }
    const list = remoteRows.map(fromRemote);
    if (knownCodes === null) knownCodes = new Set(list.map((o) => o.code));
    else {
      const fresh = list.filter((o) => !knownCodes.has(o.code) && isWaiting(o.status));
      list.forEach((o) => knownCodes.add(o.code));
      announceNew(fresh);
    }
    updateOrdersAlert(list);
    renderStatsCards();
    if (document.getElementById("tab-overview")?.classList.contains("active")) window.renderAnalyticsCharts();
    if (document.getElementById("tab-orders")?.classList.contains("active")) window.renderAdminOrders();
  }

  function startOrdersWatch() {
    if (ordersTimer) clearInterval(ordersTimer);
    if (!sbOn()) { updateOrdersAlert(currentOrders()); return; }
    loadRemoteOrders();
    ordersTimer = setInterval(loadRemoteOrders, 15000);
  }
  function stopOrdersWatch() { if (ordersTimer) clearInterval(ordersTimer); ordersTimer = null; knownCodes = null; remoteRows = []; }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && ordersTimer) loadRemoteOrders(); });

  // ----- Modification d'une commande (serveur ou local) -----
  async function patchOrder(code, patch) {
    if (sbOn()) {
      const res = await adminFetch(`${sbConfig.url}/rest/v1/sales_orders?order_code=eq.${encodeURIComponent(code)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(patch.remote)
      });
      const rows = res.ok ? await res.json() : [];
      if (!res.ok || !rows.length) { showToast("Modification refusée : ce compte n'a pas le rôle admin"); return false; }
      await loadRemoteOrders();
      return true;
    }
    const orders = JSON.parse(localStorage.getItem("yorkideOrders")) || [];
    const t = orders.find((o) => String(o.ref || o.id) === String(code));
    if (!t) return false;
    Object.assign(t, patch.local, { updatedAt: new Date().toISOString() });
    localStorage.setItem("yorkideOrders", JSON.stringify(orders));
    window.renderAdminOrders();
    updateOrdersAlert(currentOrders());
    return true;
  }

  window.updateOrderDeliveryStatus = async function (code, newStatus) {
    if (!ORDER_STATUSES.includes(newStatus)) return;
    if (await patchOrder(code, { remote: { status: newStatus }, local: { status: newStatus } })) {
      showToast(`Commande ${code} → ${newStatus}`);
    } else window.renderAdminOrders();
  };

  window.approveOrderPayment = async function (code) {
    const o = currentOrders().find((x) => x.code === code);
    if (!o) return;
    if (!confirm(`Confirmez-vous avoir reçu ${fmtHtg(o.expected)} sur votre ${o.method} pour la commande ${code} ?`)) return;
    if (await patchOrder(code, {
      remote: { payment_status: "paid", status: "Validée" },
      local: { paymentStatus: "paid", status: "Validée" }
    })) { closeProofModal(); showToast(`Commande ${code} validée ✅`); }
  };

  window.rejectOrderPayment = async function (code) {
    if (!confirm(`Refuser le paiement de la commande ${code} ? Le client sera prévenu.`)) return;
    if (await patchOrder(code, {
      remote: { payment_status: "rejected", status: "Rejetée" },
      local: { paymentStatus: "rejected", status: "Rejetée" }
    })) { closeProofModal(); showToast(`Commande ${code} refusée`); }
  };

  // ----- Capture d'écran du paiement (bucket privé, visible seulement par l'admin) -----
  function closeProofModal() { document.getElementById("proofModal")?.remove(); }
  window.closeProofModal = closeProofModal;

  window.viewOrderProof = async function (code) {
    const o = currentOrders().find((x) => x.code === code);
    if (!o || !o.proofPath) { showToast("Pas de capture pour cette commande"); return; }
    showToast("Chargement de la capture…");
    try {
      const res = await adminFetch(`${sbConfig.url}/storage/v1/object/authenticated/payment-proofs/${o.proofPath.split("/").map(encodeURIComponent).join("/")}`);
      if (!res.ok) { showToast("Capture introuvable"); return; }
      const url = URL.createObjectURL(await res.blob());
      closeProofModal();
      const m = document.createElement("div");
      m.id = "proofModal";
      m.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,.88);display:flex;flex-direction:column;align-items:center;padding:14px;overflow:auto";
      const decide = needsCheck(o)
        ? `<div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap;justify-content:center">
             <button type="button" class="mini-btn" style="background:#16a34a;color:#fff;padding:12px 18px;font-size:15px" onclick="approveOrderPayment('${escHtml(code)}')">✅ Valider le paiement</button>
             <button type="button" class="mini-btn danger" style="padding:12px 18px;font-size:15px" onclick="rejectOrderPayment('${escHtml(code)}')">❌ Refuser</button>
           </div>` : "";
      m.innerHTML = `
        <div style="color:#fff;text-align:center;font-family:sans-serif;margin-bottom:10px">
          <div style="font-size:13px;opacity:.8">${escHtml(code)} · ${escHtml(o.method)} · ${escHtml(o.name)}</div>
          <div style="font-size:20px;font-weight:800">Montant attendu : ${escHtml(fmtHtg(o.expected))}</div>
          <div style="font-size:12px;opacity:.8">Vérifiez : montant exact, numéro marchand, date du jour, numéro de transaction.</div>
        </div>
        <img src="${url}" alt="Capture de paiement" style="max-width:100%;max-height:68vh;border-radius:10px;background:#fff" />
        ${decide}
        <button type="button" class="mini-btn" style="margin-top:12px" onclick="closeProofModal()">Fermer</button>`;
      document.body.appendChild(m);
    } catch (_) { showToast("Impossible de charger la capture"); }
  };

  // ----- Affichage de la liste -----
  window.renderAdminOrders = function () {
    const box = document.getElementById("adminOrdersList");
    if (!box) return;

    const filterVal = document.getElementById("adminOrderStatusFilter")?.value || "all";
    let orders = currentOrders();
    // Les commandes à vérifier passent en premier
    orders.sort((a, b) => (toProcess(b) ? 1 : 0) - (toProcess(a) ? 1 : 0) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    if (filterVal === "verify") orders = orders.filter(toProcess);
    else if (filterVal !== "all") orders = orders.filter((o) => o.status === filterVal);

    if (orders.length === 0) {
      box.innerHTML = `<div class="row-item">Aucune commande dans cette catégorie.</div>`;
      return;
    }

    const hashCount = {};
    currentOrders().forEach((o) => { if (o.proofHash) (hashCount[o.proofHash] = hashCount[o.proofHash] || []).push(o.code); });

    box.innerHTML = orders.map((o) => {
      const c = escHtml(o.code);
      const cj = String(o.code == null ? "" : o.code).replace(/[^A-Za-z0-9_-]/g, ""); // sûr dans onclick (un code forgé ne peut plus injecter de JS)
      const digits = String(o.phone).replace(/\D/g, "");
      const contact = digits.length >= 8
        ? `<a href="tel:+${digits}">${escHtml(o.phone)}</a> · <a href="https://wa.me/${digits}" target="_blank" rel="noopener">WhatsApp</a>`
        : escHtml(o.phone || "téléphone non précisé");
      const items = o.items.map((it) => {
        const opts = [it.size, it.color, it.number].filter(Boolean).join(" / ");
        return `<li>${escHtml(it.title || "Produit")}${opts ? ` (${escHtml(opts)})` : ""} × ${Number(it.qty) || 1}</li>`;
      }).join("");
      const dup = o.proofHash && hashCount[o.proofHash].length > 1
        ? `<div style="color:#b91c1c;font-weight:700;margin-top:6px">⚠️ Cette même capture a été envoyée pour : ${escHtml(hashCount[o.proofHash].filter((x) => x !== o.code).join(", "))}</div>` : "";

      let actions;
      if (needsCheck(o)) {
        actions = `
          ${o.proofPath ? `<button type="button" class="mini-btn" onclick="viewOrderProof('${cj}')">🖼️ Voir la capture</button>` : ""}
          <button type="button" class="mini-btn" style="background:#16a34a;color:#fff" onclick="approveOrderPayment('${cj}')">✅ Valider</button>
          <button type="button" class="mini-btn danger" onclick="rejectOrderPayment('${cj}')">❌ Refuser</button>`;
      } else {
        const opts = ORDER_STATUSES.map((st) => `<option value="${escHtml(st)}" ${o.status === st ? "selected" : ""}>${escHtml(st)}</option>`).join("");
        actions = `
          ${o.proofPath ? `<button type="button" class="mini-btn" onclick="viewOrderProof('${cj}')">🖼️ Capture</button>` : ""}
          <select class="order-status-select" onchange="updateOrderDeliveryStatus('${cj}', this.value)">${opts}</select>`;
      }

      const payBadge = o.paymentStatus === "paid" ? "Payé ✅" : o.paymentStatus === "rejected" ? "Paiement refusé ❌"
        : o.paymentStatus === "pending_verification" ? "Paiement à vérifier ⏳" : "À confirmer (WhatsApp)";

      return `
        <div class="row-item" style="display:block;${toProcess(o) ? "border-left:4px solid #dc2626;" : ""}">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <div><strong>${c}</strong> <span class="badge-pill">${escHtml(o.status)}</span> <span class="badge-pill">${payBadge}</span></div>
            <small>${escHtml(fmtDate(o.createdAt))}</small>
          </div>
          <div style="margin-top:6px;font-size:13px;line-height:1.5">
            <div><strong>${escHtml(o.name)}</strong> · ${contact}</div>
            <div>📍 ${escHtml([o.zone, o.address].filter(Boolean).join(" — ") || "Adresse non précisée")}</div>
            <ul style="margin:6px 0 6px 18px;padding:0">${items}</ul>
            <div style="font-size:15px"><strong>À recevoir : ${escHtml(fmtHtg(o.expected))}</strong> via ${escHtml(o.method)}</div>
            ${dup}
          </div>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">${actions}</div>
        </div>`;
    }).join("");
  };

  // =========================================================
  // 7. TIRAGE DU SAMEDI — cadeaux de la roue
  // =========================================================
  const WHEEL_PALETTE = [
    ["#0f294a", "#38bdf8"], ["#f8fafc", "#0f294a"], ["#134e4a", "#ffffff"], ["#fef3c7", "#78350f"],
    ["#1e3a8a", "#fde047"], ["#ffffff", "#0f294a"], ["#065f46", "#a7f3d0"], ["#e0f2fe", "#07172e"]
  ];
  const WHEEL_DEFAULTS = {
    points: ["🪙", "Bonus Fidélité"], coupon: ["🏷️", "Réduction Commande"], product: ["🎁", "Produit Catalogue"],
    jackpot: ["👑", "Produit Premium"], extra_spin: ["🔄", "Tour Gratuit"]
  };
  const wheelJson = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch (_) { return []; } };

  function nextSaturdayYmd() {
    const d = new Date();
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  window.toggleWheelDiscount = function () {
    const t = document.getElementById("wkType")?.value;
    const g = document.getElementById("wkDiscountGroup");
    if (g) g.style.display = t === "coupon" ? "block" : "none";
  };

  window.addWheelGift = function (event) {
    event.preventDefault();
    const type = document.getElementById("wkType").value;
    const raw = (document.getElementById("wkValue").value || "").trim();
    const discount = (document.getElementById("wkDiscount").value || "-10%").trim();
    const icon = (document.getElementById("wkIcon").value || "").trim() || WHEEL_DEFAULTS[type][0];
    if (type !== "extra_spin" && !raw) { showToast("Entrez la valeur du cadeau"); return; }
    if (type === "points" && !(Number(raw) > 0)) { showToast("Le nombre de points doit être positif"); return; }

    const chanceRaw = (document.getElementById("wkChance").value || "").trim();
    const chance = chanceRaw === "" ? 0 : Number(chanceRaw);
    if (!(chance >= 0 && chance <= 100)) { showToast("Le pourcentage doit être entre 0 et 100"); return; }

    const seg = { type, icon, sublabel: WHEEL_DEFAULTS[type][1], chance };
    if (type === "points") { seg.value = Number(raw); seg.label = `${Number(raw)} POINTS`; }
    else if (type === "coupon") { seg.value = raw.toUpperCase(); seg.discount = discount; seg.label = `Bon ${discount}`; }
    else if (type === "jackpot") { seg.value = raw; seg.label = `JACKPOT : ${raw}`; }
    else if (type === "extra_spin") { seg.value = 1; seg.label = "+1 Lancer"; }
    else { seg.value = raw; seg.label = raw; }

    const draft = wheelJson("yorkideWheelDraft");
    if (draft.length >= 8) { showToast("La roue a exactement 8 cadeaux : retirez-en un d'abord"); return; }
    draft.push(seg);
    localStorage.setItem("yorkideWheelDraft", JSON.stringify(draft));
    event.target.reset();
    toggleWheelDiscount();
    renderWheelAdmin();
  };

  window.removeWheelGift = function (i) {
    const draft = wheelJson("yorkideWheelDraft");
    draft.splice(i, 1);
    localStorage.setItem("yorkideWheelDraft", JSON.stringify(draft));
    renderWheelAdmin();
  };

  window.setWheelChance = function (i, val) {
    const draft = wheelJson("yorkideWheelDraft");
    if (!draft[i]) return;
    const n = Number(val);
    draft[i].chance = n >= 0 && n <= 100 ? n : 0;
    localStorage.setItem("yorkideWheelDraft", JSON.stringify(draft));
    renderWheelAdmin();
  };

  window.equalizeWheelChances = function () {
    const draft = wheelJson("yorkideWheelDraft");
    if (!draft.length) { showToast("Ajoutez d'abord des cadeaux"); return; }
    const each = Math.floor((100 / draft.length) * 100) / 100;
    draft.forEach((s, i) => { s.chance = each; });
    draft[draft.length - 1].chance = Math.round((100 - each * (draft.length - 1)) * 100) / 100;
    localStorage.setItem("yorkideWheelDraft", JSON.stringify(draft));
    renderWheelAdmin();
  };

  window.clearWheelDraft = function () {
    localStorage.setItem("yorkideWheelDraft", "[]");
    renderWheelAdmin();
  };

  window.publishWheelWeek = async function () {
    const saturday = document.getElementById("wkSaturday")?.value || "";
    const draft = wheelJson("yorkideWheelDraft");
    if (!saturday) { showToast("Choisissez la date du samedi"); return; }
    if (draft.length !== 8) { showToast("La roue doit avoir exactement 8 cadeaux (" + draft.length + " actuellement)"); return; }
    const totalChance = draft.reduce((s, g) => s + (Number(g.chance) || 0), 0);
    if (Math.abs(totalChance - 100) > 0.01) { showToast("Le total des chances fait " + (Math.round(totalChance * 100) / 100) + " % : il doit faire 100 %"); return; }

    const segments = draft.map((s, i) => ({ ...s, bgColor: WHEEL_PALETTE[i % 8][0], textColor: WHEEL_PALETTE[i % 8][1] }));
    const weeks = wheelJson("yorkideWheelWeeks").filter((w) => w.saturday !== saturday);
    weeks.push({ saturday, segments });
    weeks.sort((a, b) => (a.saturday < b.saturday ? 1 : -1));
    localStorage.setItem("yorkideWheelWeeks", JSON.stringify(weeks));

    if (sbConfig && sbConfig.url && sbConfig.anonKey) {
      const token = sessionStorage.getItem("yorkideAdminJwt") || sbConfig.anonKey;
      try {
        await fetch(`${sbConfig.url}/rest/v1/wheel_weeks?on_conflict=saturday`, {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: sbConfig.anonKey, Authorization: `Bearer ${token}`, Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({ saturday, segments })
        });
      } catch (_) {}
    }
    renderWheelAdmin();
    showToast(`Roue publiée pour le samedi ${saturday}`);
  };

  window.editWheelWeek = function (saturday) {
    const w = wheelJson("yorkideWheelWeeks").find((x) => x.saturday === saturday);
    if (!w) return;
    localStorage.setItem("yorkideWheelDraft", JSON.stringify(w.segments));
    const d = document.getElementById("wkSaturday");
    if (d) d.value = saturday;
    renderWheelAdmin();
    showToast("Roue chargée : modifiez puis republiez");
  };

  window.deleteWheelWeek = async function (saturday) {
    localStorage.setItem("yorkideWheelWeeks", JSON.stringify(wheelJson("yorkideWheelWeeks").filter((w) => w.saturday !== saturday)));
    if (sbConfig && sbConfig.url && sbConfig.anonKey) {
      const token = sessionStorage.getItem("yorkideAdminJwt") || sbConfig.anonKey;
      try {
        await fetch(`${sbConfig.url}/rest/v1/wheel_weeks?saturday=eq.${encodeURIComponent(saturday)}`, {
          method: "DELETE",
          headers: { apikey: sbConfig.anonKey, Authorization: `Bearer ${token}` }
        });
      } catch (_) {}
    }
    renderWheelAdmin();
    showToast("Roue supprimée");
  };

  function renderWheelAdmin() {
    const dateEl = document.getElementById("wkSaturday");
    if (dateEl && !dateEl.value) dateEl.value = nextSaturdayYmd();

    const draftBox = document.getElementById("wheelDraftList");
    if (draftBox) {
      const draft = wheelJson("yorkideWheelDraft");
      draftBox.innerHTML = draft.length === 0
        ? `<div class="row-item">Aucun cadeau dans la roue (ajoutez-en 8).</div>`
        : draft.map((s, i) => `
          <div class="row-item">
            <div>${escHtml(s.icon)} <strong>${escHtml(s.label)}</strong> <span class="badge-pill">${escHtml(s.type)}</span></div>
            <div>
              <input type="number" min="0" max="100" step="0.1" value="${Number(s.chance) || 0}" onchange="setWheelChance(${i}, this.value)" style="width:70px" aria-label="Chance en pourcentage"> %
              <button type="button" class="mini-btn danger" onclick="removeWheelGift(${i})">Retirer</button>
            </div>
          </div>`).join("") + (() => {
            const tot = Math.round(draft.reduce((a, g) => a + (Number(g.chance) || 0), 0) * 100) / 100;
            const ok = draft.length === 8 && Math.abs(tot - 100) <= 0.01;
            return `<div class="row-item"><small>${draft.length} / 8 cadeaux · total des chances : <strong style="color:${ok ? "#15803d" : "#b91c1c"}">${tot} %</strong> (doit faire 100 %)</small></div>`;
          })();
    }

    const weeksBox = document.getElementById("wheelWeeksList");
    if (weeksBox) {
      const weeks = wheelJson("yorkideWheelWeeks");
      weeksBox.innerHTML = weeks.length === 0
        ? `<div class="row-item">Aucune roue publiée : la roue par défaut est utilisée.</div>`
        : weeks.map((w) => `
          <div class="row-item">
            <div><strong>Samedi ${escHtml(w.saturday)}</strong> <span class="badge-pill">${w.segments.length} cadeaux</span></div>
            <div>
              <button type="button" class="mini-btn" onclick="editWheelWeek('${escHtml(w.saturday)}')">Modifier</button>
              <button type="button" class="mini-btn danger" onclick="deleteWheelWeek('${escHtml(w.saturday)}')">Suppr.</button>
            </div>
          </div>`).join("");
    }
  }

  window.renderPointLogs = renderPointLogs;

  function refreshAllAdmin() {
    loadServerStats();
    renderWheelAdmin();
    renderStatsCards();
    renderAnalyticsCharts();
    renderRecentTraffic();
    populateCategoryDropdowns();
    loadServerProducts();
    renderMembersList();
    renderPointLogs();
    loadCoupons();
    loadScreenMessages();
    renderAdminOrders();
  }

  if (sessionStorage.getItem(SESSION_KEY) === "1" && (!sbOn() || sessionStorage.getItem("yorkideAdminJwt"))) {
    openDashboard();
  }
})();