// =========================================================
// YORKIDE — yorkide-guard.js
// Le site fonctionne UNIQUEMENT avec Supabase (plus de mode local/démo).
// Si yorkide-config.js n'est pas rempli correctement, on bloque la page
// avec un message clair au lieu de travailler en silence dans le navigateur.
// Chargé juste après yorkide-config.js sur toutes les pages.
// =========================================================
(function () {
  "use strict";
  // Outils communs à toutes les pages
  window.ykEsc = function (v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  };
  // Numéro WhatsApp de la boutique : UN SEUL endroit (modifiable dans yorkide-config.js)
  window.YORKIDE_WHATSAPP = String(window.YORKIDE_WHATSAPP || "50939371903").replace(/\D/g, "");

  var c = window.YORKIDE_SUPABASE || {};
  var url = String(c.url || "").trim().replace(/\/+$/, "");
  var key = String(c.anonKey || "").trim();
  // On nettoie les valeurs (espaces, "/" final) pour toutes les pages
  c.url = url; c.anonKey = key;
  window.YORKIDE_SUPABASE = c;
  window.YORKIDE_SUPABASE_URL = url;
  window.YORKIDE_SUPABASE_ANON_KEY = key;

  var problem = "";
  if (!url || !key) problem = "L'adresse (url) ou la clé (anonKey) Supabase est vide dans yorkide-config.js.";
  else if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(url)) problem = "L'url Supabase est incorrecte. Format attendu : https://xxxx.supabase.co (sans « / » à la fin, sans /rest/v1).";
  else if (/service_role/i.test(key)) problem = "Ne mettez jamais la clé service_role dans le site. Utilisez la clé « anon public ».";
  window.YORKIDE_BLOCKED = Boolean(problem);
  if (!problem) return;

  function show() {
    document.body.innerHTML =
      '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f1f5f9;font-family:sans-serif">' +
      '<div style="max-width:420px;background:#fff;border-radius:16px;padding:28px 22px;box-shadow:0 10px 30px rgba(0,0,0,.12);text-align:center">' +
      '<div style="font-size:40px">⚙️</div>' +
      '<h2 style="margin:8px 0;color:#0f172a;font-size:20px">Site en cours de configuration</h2>' +
      '<p style="color:#475569;font-size:14px;line-height:1.5;margin:0">Revenez dans quelques instants.</p>' +
      '<p style="color:#b91c1c;font-size:12px;line-height:1.5;margin:16px 0 0">Administrateur : ' + problem.replace(/</g, "&lt;") + '</p>' +
      '</div></div>';
  }
  if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
})();
