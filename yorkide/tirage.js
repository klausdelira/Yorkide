// =========================================================
// YORKIDE — tirage.js  (Roue du samedi)
// • Avec Supabase : TOUT est décidé par le serveur (fonctions wheel_status / spin_wheel) :
//   samedi seulement, 1 tirage par compte et par samedi, cadeau tiré et crédité côté serveur.
//   Le navigateur ne fait que l'animation.
// • Sans Supabase : mode démonstration local (même règle samedi / 1 fois, mais contournable).
// =========================================================
document.addEventListener('DOMContentLoaded', () => {
  const VOUS_PAGE_URL = 'vous.html';
  const AUTH = window.YorkideAuth;
  const SERVER = Boolean(AUTH && AUTH.enabled);

  const overlay = document.getElementById('yorkideTirajOverlay');
  const btnOuvrir = document.getElementById('btnOuvrirTiraj');
  const btnFermer = document.getElementById('btnFermerTiraj');
  const btnTourner = document.getElementById('btnTourner');
  const btnReclamer = document.getElementById('btnReclamer');
  const wheelWrapper = document.getElementById('wheelWrapper');
  const rewardCard = document.getElementById('rewardRevealCard');
  const essaisCountEl = document.getElementById('essaisCount');
  const semaineBadgeEl = document.getElementById('semaineBadge');

  const rewardTagEl = document.getElementById('rewardTag');
  const rewardIconEl = document.getElementById('rewardIcon');
  const rewardTitleEl = document.getElementById('rewardTitle');
  const rewardDescEl = document.getElementById('rewardDesc');
  const newPointsBalanceEl = document.getElementById('newPointsBalance');

  const canvas = document.getElementById('wheelCanvas');
  const ctx = canvas.getContext('2d');

  if (btnReclamer) btnReclamer.textContent = 'Voir dans Vous';

  // Roue de démonstration (mode local seulement ; en mode serveur la roue vient de Supabase)
  const defaultSegments = [
    { label: 'Baskets Sport', sublabel: 'Produit Catalogue', type: 'product', value: 'Baskets Sport', icon: '👟', bgColor: '#0f294a', textColor: '#38bdf8', chance: 8 },
    { label: '150 POINTS', sublabel: 'Bonus Fidélité', type: 'points', value: 150, icon: '🪙', bgColor: '#f8fafc', textColor: '#0f294a', chance: 22 },
    { label: 'Bon -10%', sublabel: 'Réduction Commande', type: 'coupon', value: 'YORKIDE10', discount: '-10%', icon: '🏷️', bgColor: '#134e4a', textColor: '#ffffff', chance: 20 },
    { label: 'Parfum Yorkide', sublabel: 'Produit Catalogue', type: 'product', value: 'Parfum Yorkide', icon: '🧴', bgColor: '#fef3c7', textColor: '#78350f', chance: 8 },
    { label: '200 POINTS', sublabel: 'Super Bonus', type: 'points', value: 200, icon: '⭐', bgColor: '#1e3a8a', textColor: '#fde047', chance: 15 },
    { label: '+1 Lancer', sublabel: 'Tour Gratuit', type: 'extra_spin', value: 1, icon: '🔄', bgColor: '#ffffff', textColor: '#0f294a', chance: 10 },
    { label: '300 POINTS', sublabel: 'Grand Bonus', type: 'points', value: 300, icon: '🔥', bgColor: '#065f46', textColor: '#a7f3d0', chance: 16 },
    { label: 'JACKPOT : Montre Connectée', sublabel: 'Produit Premium', type: 'jackpot', value: 'Montre Connectée', icon: '👑', bgColor: '#e0f2fe', textColor: '#07172e', chance: 1 }
  ];

  let segments = defaultSegments;
  let numSegments = segments.length;
  let arcSize = (2 * Math.PI) / numSegments;
  let currentRotation = 0;
  let isSpinning = false;
  let spinsLeft = 0;
  let canPlay = false;
  let lastPoints = 0;
  let localPoints = null;

  function ymdLocal() {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }
  function nextSaturdayLabel() {
    const t = new Date();
    t.setDate(t.getDate() + ((13 - t.getDay()) % 7));
    return t.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function fmtDateFr(iso) {
    const d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  // ---------- Mode local : roue publiée dans l'admin (sinon roue par défaut) ----------
  function getLocalWeekSegments() {
    const ymd = ymdLocal();
    let weeks = [];
    try {
      weeks = (JSON.parse(localStorage.getItem('yorkideWheelWeeks') || '[]') || []);
    } catch (_) {}
    const ok = weeks
      .filter((w) => w && w.saturday <= ymd && Array.isArray(w.segments) && w.segments.length >= 4)
      .sort((a, b) => (a.saturday < b.saturday ? 1 : -1));
    return ok.length ? ok[0].segments : null;
  }
  function getLocalPoints() {
    const p1 = parseInt(localStorage.getItem('yorkide_loyalty_points') || '0', 10) || 0;
    const p2 = parseInt(localStorage.getItem('yorkide_user_points') || '0', 10) || 0;
    return Math.max(p1, p2);
  }
  function localSpinsKey() { return 'yorkideLocalSpins:' + ymdLocal(); }

  function drawWheel(rotationAngle = 0) {
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = canvas.width / 2 - 4;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < numSegments; i++) {
      const startAngle = rotationAngle + i * arcSize;
      const endAngle = startAngle + arcSize;
      const seg = segments[i];

      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = seg.bgColor;
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(startAngle + arcSize / 2);
      ctx.textAlign = 'right';

      ctx.font = '20px Arial';
      ctx.fillText(seg.icon, radius - 14, 6);

      ctx.fillStyle = seg.textColor;
      ctx.font = 'bold 12px Segoe UI, sans-serif';
      const shortLabel = seg.label.length > 16 ? seg.label.slice(0, 15) + '…' : seg.label;
      ctx.fillText(shortLabel, radius - 40, 1);

      ctx.font = '600 9px Segoe UI, sans-serif';
      ctx.globalAlpha = 0.85;
      ctx.fillText(seg.sublabel, radius - 40, 13);
      ctx.globalAlpha = 1;

      ctx.restore();
    }

    for (let i = 0; i < numSegments; i++) {
      const dotAngle = rotationAngle + i * arcSize;
      const dotX = centerX + (radius - 7) * Math.cos(dotAngle);
      const dotY = centerY + (radius - 7) * Math.sin(dotAngle);
      ctx.beginPath();
      ctx.arc(dotX, dotY, 4, 0, 2 * Math.PI);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#07172e';
      ctx.stroke();
    }
  }

  drawWheel(currentRotation);

  if (newPointsBalanceEl) newPointsBalanceEl.textContent = lastPoints;

  function setSegments(list) {
    segments = list;
    numSegments = segments.length;
    arcSize = (2 * Math.PI) / numSegments;
    drawWheel(currentRotation);
  }

  function updateStatusUI(info) {
    if (essaisCountEl) essaisCountEl.textContent = String(spinsLeft);
    if (btnTourner) btnTourner.disabled = !canPlay || spinsLeft <= 0 || isSpinning;
    const label = btnTourner && btnTourner.querySelector('.btn-text');
    if (semaineBadgeEl) {
      semaineBadgeEl.textContent = info.isSaturday
        ? '🎡 TIRAGE DU SAMEDI • YORKIDE 🎡'
        : '🔒 PROCHAIN TIRAGE : ' + (info.next || 'samedi').toUpperCase();
    }
    if (label) {
      if (!info.isSaturday) label.textContent = 'Samedi';
      else if (spinsLeft <= 0) label.textContent = 'Déjà joué';
      else label.textContent = 'Tourner';
    }
    const note = document.querySelector('.tiraj-subtitle');
    if (note) {
      note.textContent = info.isSaturday
        ? '1 lancer par compte chaque samedi • Retour direct vers votre compte Vous'
        : 'Le tirage est ouvert uniquement le samedi. Revenez ' + (info.next || 'samedi') + ' !';
    }
  }

  async function loadStatus() {
    if (SERVER) {
      const r = await AUTH.rpc('wheel_status');
      if (r.ok && r.data) {
        const d = r.data;
        if (Array.isArray(d.segments) && d.segments.length >= 4) setSegments(d.segments);
        lastPoints = Number(d.points) || 0;
        if (newPointsBalanceEl) newPointsBalanceEl.textContent = lastPoints;
        canPlay = Boolean(d.is_saturday && d.signed_in);
        spinsLeft = canPlay ? Number(d.spins_left) || 0 : 0;
        updateStatusUI({ isSaturday: Boolean(d.is_saturday), next: fmtDateFr(d.next_saturday) });
        return;
      }
      canPlay = false; spinsLeft = 0;
      updateStatusUI({ isSaturday: false, next: nextSaturdayLabel() });
      if (semaineBadgeEl) semaineBadgeEl.textContent = '⚠️ CONNEXION IMPOSSIBLE';
      return;
    }
    // Mode local (démonstration)
    setSegments(getLocalWeekSegments() || defaultSegments);
    lastPoints = getLocalPoints();
    if (newPointsBalanceEl) newPointsBalanceEl.textContent = lastPoints;
    const isSat = new Date().getDay() === 6;
    const used = parseInt(localStorage.getItem(localSpinsKey()) || '0', 10) || 0;
    const extra = parseInt(localStorage.getItem(localSpinsKey() + ':extra') || '0', 10) || 0;
    canPlay = isSat;
    spinsLeft = isSat ? Math.max(1 + extra - used, 0) : 0;
    updateStatusUI({ isSaturday: isSat, next: nextSaturdayLabel() });
  }

  function resetWheelToReady() {
    stopConfetti();
    if (rewardCard) rewardCard.classList.remove('show');
    if (wheelWrapper) wheelWrapper.classList.remove('push-back');
    if (btnTourner) btnTourner.disabled = !canPlay || spinsLeft <= 0;
  }

  // ---------- Résultat local (démo) : tirage pondéré dans le navigateur ----------
  function localSpin() {
    const w = segments.map((s) => (Number(s.chance) > 0 ? Number(s.chance) : 0));
    const total = w.reduce((a, b) => a + b, 0);
    let idx = Math.floor(Math.random() * segments.length);
    if (total > 0) {
      let r = Math.random() * total;
      for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) { idx = i; break; } }
    }
    const seg = segments[idx];
    const res = { segment_index: idx, type: seg.type };
    const used = (parseInt(localStorage.getItem(localSpinsKey()) || '0', 10) || 0) + 1;
    localStorage.setItem(localSpinsKey(), String(used));
    if (seg.type === 'points') {
      const v = Number(seg.value) || 0;
      localPoints = getLocalPoints() + v;
      localStorage.setItem('yorkide_loyalty_points', String(localPoints));
      localStorage.setItem('yorkide_user_points', String(localPoints));
      res.points_won = v; res.points = localPoints;
    } else if (seg.type === 'coupon') {
      res.coupon_code = String(seg.value || 'YORKIDE10').toUpperCase();
      res.discount_percent = parseInt(String(seg.discount || '-10%').replace(/\D/g, ''), 10) || 10;
      const avail = JSON.parse(localStorage.getItem('yorkide_available_coupons') || '[]');
      avail.unshift({ code: res.coupon_code, discountLabel: '-' + res.discount_percent + '%', tag: 'Tirage', description: 'Coupon gagné sur la Roue Yorkide' });
      localStorage.setItem('yorkide_available_coupons', JSON.stringify(avail));
    } else if (seg.type === 'product' || seg.type === 'jackpot') {
      const gifts = JSON.parse(localStorage.getItem('yorkide_won_gifts') || '[]');
      res.gift_name = seg.value; res.claim_code = 'YK-GIFT-' + Math.floor(100000 + Math.random() * 900000);
      gifts.unshift({ id: res.claim_code, name: seg.value, isJackpot: seg.type === 'jackpot', status: 'À réclamer', wonAt: new Date().toISOString() });
      localStorage.setItem('yorkide_won_gifts', JSON.stringify(gifts));
    } else if (seg.type === 'extra_spin') {
      localStorage.setItem(localSpinsKey() + ':extra', String((parseInt(localStorage.getItem(localSpinsKey() + ':extra') || '0', 10) || 0) + 1));
    }
    const extra = parseInt(localStorage.getItem(localSpinsKey() + ':extra') || '0', 10) || 0;
    res.spins_left = Math.max(1 + extra - used, 0);
    if (res.points == null) res.points = getLocalPoints();
    return res;
  }

  const ERRORS = {
    not_saturday: 'Le tirage est ouvert seulement le samedi.',
    already_played: 'Vous avez déjà joué ce samedi. Revenez samedi prochain !',
    not_authenticated: 'Connectez-vous pour jouer.',
    no_profile: 'Compte introuvable. Reconnectez-vous.'
  };
  function errorText(r) {
    const t = JSON.stringify((r && r.data) || '');
    for (const k in ERRORS) if (t.indexOf(k) >= 0) return ERRORS[k];
    return 'Tirage impossible pour le moment. Réessayez.';
  }

  function showMessageCard(tag, icon, title, desc) {
    rewardTagEl.textContent = tag;
    rewardIconEl.textContent = icon;
    rewardTitleEl.textContent = title;
    rewardDescEl.textContent = desc;
    if (newPointsBalanceEl) newPointsBalanceEl.textContent = lastPoints;
    setTimeout(() => {
      if (wheelWrapper) wheelWrapper.classList.add('push-back');
      if (rewardCard) rewardCard.classList.add('show');
    }, 150);
  }

  btnTourner.addEventListener('click', async () => {
    if (isSpinning || !canPlay || spinsLeft <= 0) return;
    isSpinning = true;
    btnTourner.disabled = true;
    if (rewardCard) rewardCard.classList.remove('show');
    if (wheelWrapper) wheelWrapper.classList.remove('push-back');
    stopConfetti();

    // Le résultat est connu AVANT l'animation (décidé par le serveur) ; la roue s'arrête simplement dessus
    let result;
    if (SERVER) {
      const r = await AUTH.rpc('spin_wheel');
      if (!r.ok || !r.data || r.data.segment_index == null) {
        isSpinning = false;
        await loadStatus();
        showMessageCard('TIRAGE', '🔒', 'Tirage impossible', errorText(r));
        return;
      }
      result = r.data;
    } else {
      result = localSpin();
    }

    const winIndex = Math.min(Math.max(Number(result.segment_index) || 0, 0), numSegments - 1);
    const landInside = (0.12 + Math.random() * 0.76) * arcSize;
    const desiredAngle = (3 * Math.PI) / 2 - (winIndex * arcSize + landInside);
    const twoPi = 2 * Math.PI;
    const delta = (((desiredAngle - currentRotation) % twoPi) + twoPi) % twoPi;
    const fullTurns = 5 + Math.floor(Math.random() * 3);
    const targetRotation = currentRotation + fullTurns * twoPi + delta;

    const duration = 3500;
    const startTime = performance.now();
    const initialRotation = currentRotation;

    function animateSpin(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const easeOut = 1 - Math.pow(1 - progress, 4);
      currentRotation = initialRotation + (targetRotation - initialRotation) * easeOut;
      drawWheel(currentRotation);
      if (progress < 1) {
        requestAnimationFrame(animateSpin);
      } else {
        isSpinning = false;
        handleResult(result, segments[winIndex]);
      }
    }
    requestAnimationFrame(animateSpin);
  });

  function handleResult(res, seg) {
    spinsLeft = Number(res.spins_left) || 0;
    if (res.points != null) lastPoints = Number(res.points) || 0;
    if (essaisCountEl) essaisCountEl.textContent = String(spinsLeft);
    if (newPointsBalanceEl) newPointsBalanceEl.textContent = lastPoints;
    if (SERVER) AUTH.refreshProfile(true);   // met à jour Vous (points, cadeaux, coupons) depuis le serveur

    const icon = (seg && seg.icon) || '🎁';
    if (res.type === 'extra_spin') {
      rewardTagEl.textContent = 'TOUR GRATUIT !';
      rewardTitleEl.textContent = '+1 Lancer';
      rewardDescEl.textContent = 'Vous avez un lancer gratuit ! Vous pouvez relancer tout de suite.';
    } else if (res.type === 'points') {
      rewardTagEl.textContent = 'POINTS GAGNÉS';
      rewardTitleEl.textContent = `+${res.points_won || 0} Points`;
      rewardDescEl.textContent = 'Les points sont déjà ajoutés à votre compte Vous.';
    } else if (res.type === 'coupon') {
      rewardTagEl.textContent = 'COUPON GAGNÉ';
      rewardTitleEl.textContent = `Code ${res.coupon_code} (-${res.discount_percent}%)`;
      rewardDescEl.textContent = 'Ce code personnel est dans Coupons de votre compte Vous (valable 30 jours).';
    } else {
      rewardTagEl.textContent = res.type === 'jackpot' ? '👑 GRAND JACKPOT' : 'CADEAU GAGNÉ';
      rewardTitleEl.textContent = res.gift_name || (seg && seg.value) || 'Cadeau';
      rewardDescEl.textContent = 'Votre cadeau est dans Cadeaux de votre compte Vous. Code : ' + (res.claim_code || '');
    }
    rewardIconEl.textContent = icon;

    setTimeout(() => {
      if (wheelWrapper) wheelWrapper.classList.add('push-back');
      if (rewardCard) rewardCard.classList.add('show');
      launchConfetti();
      if (res.type === 'extra_spin' || spinsLeft > 0) {
        // lancer gratuit : on peut rejouer tout de suite
        setTimeout(() => { resetWheelToReady(); updateStatusUI({ isSaturday: true, next: '' }); }, 1500);
      } else {
        updateStatusUI({ isSaturday: true, next: '' });
        if (btnTourner) btnTourner.disabled = true;
      }
    }, 300);
  }

  btnReclamer.addEventListener('click', () => {
    stopConfetti();
    window.location.href = VOUS_PAGE_URL;
  });

  if (btnOuvrir) {
    btnOuvrir.addEventListener('click', () => {
      if (newPointsBalanceEl) newPointsBalanceEl.textContent = lastPoints;
      resetWheelToReady();
      if (overlay) overlay.classList.add('active');
    });
  }

  if (btnFermer) {
    btnFermer.addEventListener('click', () => {
      stopConfetti();
      window.location.href = VOUS_PAGE_URL;
    });
  }

  // ==========================================
  // CONFETTIS SUR TOUT L'ÉCRAN
  // ==========================================
  const confettiCanvas = document.getElementById('confettiCanvas');
  const cCtx = confettiCanvas ? confettiCanvas.getContext('2d') : null;
  let confettiPieces = [];
  let confettiAnimId = null;

  function resizeConfetti() {
    if (!confettiCanvas) return;
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resizeConfetti);
  resizeConfetti();

  function launchConfetti() {
    if (!confettiCanvas || !cCtx) return;
    confettiPieces = [];
    const colors = ['#38bdf8', '#fde047', '#10b981', '#60a5fa', '#f43f5e', '#ffffff'];

    for (let i = 0; i < 170; i++) {
      confettiPieces.push({
        x: Math.random() * confettiCanvas.width,
        y: Math.random() * confettiCanvas.height - confettiCanvas.height,
        w: Math.random() * 10 + 6,
        h: Math.random() * 6 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        speedY: Math.random() * 3.6 + 2,
        speedX: Math.random() * 2.2 - 1.1,
        rotation: Math.random() * 360,
        rotationSpeed: Math.random() * 8 - 4
      });
    }

    function updateConfetti() {
      cCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

      confettiPieces.forEach((p) => {
        p.y += p.speedY;
        p.x += p.speedX;
        p.rotation += p.rotationSpeed;

        if (p.y > confettiCanvas.height) {
          p.y = -15;
          p.x = Math.random() * confettiCanvas.width;
        }

        cCtx.save();
        cCtx.translate(p.x, p.y);
        cCtx.rotate((p.rotation * Math.PI) / 180);
        cCtx.fillStyle = p.color;
        cCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        cCtx.restore();
      });

      confettiAnimId = requestAnimationFrame(updateConfetti);
    }

    updateConfetti();
  }

  function stopConfetti() {
    if (confettiAnimId) {
      cancelAnimationFrame(confettiAnimId);
      confettiAnimId = null;
    }
    if (cCtx && confettiCanvas) {
      cCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }
  }

  loadStatus();
});
