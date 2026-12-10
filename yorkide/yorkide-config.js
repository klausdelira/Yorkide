// =========================================================
// YORKIDE — yorkide-config.js  (UN SEUL ENDROIT pour Supabase)
// Remplissez url + anonKey (Supabase > Project Settings > API).
// Laissez vide = mode local (rien n'est envoyé à Supabase).
// =========================================================
window.YORKIDE_SUPABASE = {
  url: "https://argwlnteuhiizqfzyyih.supabase.co",      // ex: "https://abcdxyz.supabase.co"
  anonKey: "sb_publishable_zIkFCZvSjBuzeSf7fzo8sA_aZGvqlxi"   // clé "anon public"
};
// Alias pour suivi.js (ancien nom de variables)
window.YORKIDE_SUPABASE_URL = window.YORKIDE_SUPABASE.url;
window.YORKIDE_SUPABASE_ANON_KEY = window.YORKIDE_SUPABASE.anonKey;

// Numéro WhatsApp de la boutique (utilisé par tous les boutons « envoyer sur WhatsApp »)
window.YORKIDE_WHATSAPP = "50939371903";

// Numéros MonCash / Natcash affichés au client (laissez vide pour ne pas les afficher)
window.YORKIDE_PAY = { moncash: "+50939371903", natcash: "+50955460832" };

// Notifications push (optionnel) : clé PUBLIQUE VAPID (voir INSTALLATION-VERIFICATION.md). Vide = push désactivé.
window.YORKIDE_PUSH = { vapidPublicKey: "" };
