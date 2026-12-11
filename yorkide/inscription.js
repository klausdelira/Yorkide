// =========================================================
// YORKIDE — inscription.js (Connexion & Inscription)
// - Pays : Haïti + drapeau 🇭🇹
// - Département + Ville + Téléphone + Adresse obligatoire
// - "Autre ville" -> frais de livraison : "à déterminer"
// - Confirmation du mot de passe obligatoire
// - +500 points offerts directement dans Vous
// - Synchronisation automatique avec Checkout & Paramètres
// =========================================================

(function () {
  const WELCOME_BONUS_POINTS = 500;

  function showToast(msg) {
    const el = document.getElementById("authToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__ciToast);
    window.__ciToast = setTimeout(() => el.classList.remove("show"), 2200);
  }

  window.onDepartmentChange = function () {
    const dept = document.getElementById("regDepartment")?.value || "Ouest";
    const zoneSelect = document.getElementById("regZone");
    if (!zoneSelect) return;

    // Si le département n'est pas l'Ouest, sélectionne "Autre ville" par défaut
    if (dept !== "Ouest") {
      zoneSelect.value = "Autre ville|TBD";
    }
    syncFeePreview();
  };

  window.syncFeePreview = function () {
    const zoneSelect = document.getElementById("regZone");
    const feeValEl = document.getElementById("singlePageFeeVal");
    const customCityField = document.getElementById("customCityField");
    const customCityInput = document.getElementById("regCustomCity");

    if (!zoneSelect || !feeValEl) return;

    const [, feeToken] = zoneSelect.value.split("|");
    const isOtherCity = feeToken === "TBD";

    if (customCityField) {
      customCityField.style.display = isOtherCity ? "block" : "none";
    }
    if (customCityInput) {
      customCityInput.required = isOtherCity;
    }

    if (isOtherCity) {
      feeValEl.textContent = "à déterminer";
    } else {
      feeValEl.textContent = `${Number(feeToken) || 100} HTG`;
    }
  };

  // Bascule animée entre Connexion et Inscription sur la même page
  window.switchAuthMode = function (targetMode) {
    const loginCard = document.getElementById("loginPanel");
    const signupCard = document.getElementById("signupPanel");
    const headerTitle = document.getElementById("pageHeaderTitle");

    const currentCard = targetMode === "signup" ? loginCard : signupCard;
    const nextCard = targetMode === "signup" ? signupCard : loginCard;

    currentCard.classList.add("slide-out");

    setTimeout(() => {
      currentCard.classList.add("hidden-card");
      currentCard.classList.remove("slide-out");

      nextCard.classList.remove("hidden-card");
      nextCard.classList.add("slide-in-prep");

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          nextCard.classList.remove("slide-in-prep");
        });
      });

      headerTitle.textContent =
        targetMode === "signup" ? "Inscription — Yorkide" : "Connexion — Yorkide";
    }, 520);
  };

  window.submitLogin = async function (event) {
    event.preventDefault();
    const idVal = (document.getElementById("loginId").value || "").trim();
    const passVal = document.getElementById("loginPass").value || "";
    if (!idVal || !passVal) { showToast("Entrez votre numéro et votre mot de passe"); return; }

    // Vrai compte serveur (Supabase Auth)
    if (window.YorkideAuth && window.YorkideAuth.enabled) {
      if (idVal.indexOf("@") < 0) { showToast("Entrez votre adresse e-mail"); return; }
      const r = await window.YorkideAuth.signIn(idVal, passVal);
      if (!r.ok) { showToast(r.message || "Connexion impossible"); return; }
      showToast("Connexion réussie");
      setTimeout(() => { window.location.href = "vous.html"; }, 600);
      return;
    }

    showToast("Service indisponible. Réessayez dans un instant.");
  };


  window.submitSignup = async function (event) {
    event.preventDefault();

    const name = (document.getElementById("regName").value || "").trim();
    const phone = (document.getElementById("regPhone").value || "").trim();
    const email = (document.getElementById("regEmail").value || "").trim().toLowerCase();
    const department = (document.getElementById("regDepartment").value || "Ouest").trim();
    const rawZone = document.getElementById("regZone").value;
    const [zoneOption, feeToken] = rawZone.split("|");
    const isOtherCity = feeToken === "TBD";
    const customCity = (document.getElementById("regCustomCity")?.value || "").trim();
    const street = (document.getElementById("regAddress").value || "").trim();
    const pass = document.getElementById("regPass").value || "";
    const passConfirm = document.getElementById("regPassConfirm").value || "";

    if (!name || !phone || !email || !department || !street) {
      showToast("Veuillez remplir tous les champs obligatoires");
      return;
    }

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      showToast("Adresse e-mail invalide");
      return;
    }

    if (isOtherCity && !customCity) {
      showToast("Veuillez préciser votre ville");
      return;
    }

    if (pass.length < 6) {
      showToast("Le mot de passe doit contenir au moins 6 caractères");
      return;
    }

    if (pass !== passConfirm) {
      showToast("Les deux mots de passe ne correspondent pas");
      return;
    }

    const cityLabel = isOtherCity ? customCity : zoneOption;
    const deliveryFeeLabel = isOtherCity ? "à déterminer" : `${Number(feeToken) || 100} HTG`;
    const deliveryFeeNum = isOtherCity ? null : (Number(feeToken) || 100);
    const fullAddress = `${street}, ${cityLabel}, ${department}, Haïti`;

    // Vrai compte serveur : le bonus de 500 points est donné UNE SEULE FOIS par le serveur
    if (window.YorkideAuth && window.YorkideAuth.enabled) {
      if (!/^\+?[0-9 ()-]{8,16}$/.test(phone)) { showToast("Numéro de téléphone invalide"); return; }
      const res = await window.YorkideAuth.signUp({
        name, phone, email, password: pass, zone: cityLabel, fee: deliveryFeeNum, street: `${street}, ${department}`
      });
      if (!res.ok) { showToast(res.message || "Inscription impossible"); return; }
      if (window.YorkideTracker) window.YorkideTracker.trackEvent("signup");
      showToast("Compte créé ! +500 points ajoutés à Vous");
      setTimeout(() => { window.location.href = "vous.html"; }, 950);
      return;
    }

    showToast("Service indisponible. Réessayez dans un instant.");
  };

  syncFeePreview();
})();