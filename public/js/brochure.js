/* La brochure en ligne, en mode catalogue (Jean-Luc, 2026-12-23) : une page à la fois sur téléphone, deux pages face à face
   sur ordinateur, que l'on tourne avec les flèches, le clavier ou en faisant glisser la page.
   Les pages sont celles de server/brochure.js (textes nets, liens et QR codes cliquables, toujours à jour) : seules les photos
   de la page affichée et de ses voisines sont chargées, pour rester rapide sur iPhone. */
(function () {
  'use strict';
  var cat = document.getElementById('cat');
  var pages = [].slice.call(document.querySelectorAll('.pg'));
  if (!cat || !pages.length) return;
  var N = pages.length, L = 210 * 96 / 25.4, H = 297 * 96 / 25.4; /* page A4 en pixels */
  var $ = function (id) { return document.getElementById(id); };
  var zone = $('cat-zone'), cale = $('cat-cale'), livre = $('cat-livre'), champ = $('cat-n'), reste = $('cat-reste');
  var calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var courante = 1, double = false, agrandi = false, echelle = 1, tour = null, boucle = 0;

  pages.forEach(function (p) { livre.appendChild(p); var o = document.createElement('i'); o.className = 'ombre'; p.appendChild(o); });
  cat.hidden = false;

  /* ---------- quelles pages sont visibles ---------- */
  function borne(n) { return Math.max(1, Math.min(N, Math.round(n) || 1)); }
  /* la vue qui contient la page n : [gauche, droite] sur ordinateur (couverture seule à droite), [page] sur téléphone */
  function vue(n) {
    if (!double) return [0, n];
    var g = n - (n % 2);
    return [g, g + 1 <= N ? g + 1 : 0];
  }
  function voisine(sens) {
    var v = vue(courante), n = double ? v[0] + 2 * sens : courante + sens;
    if (double && n === 0) return 1;
    return n < 1 || n > N ? 0 : n;
  }
  function charge(n) {
    if (n < 1 || n > N) return;
    pages[n - 1].querySelectorAll('img[loading=lazy]').forEach(function (i) { i.loading = 'eager'; });
  }
  function chargeAutour() {
    var pas = double ? 3 : 2;
    for (var i = -pas + 1; i <= pas + 1; i++) charge(courante + i);
  }

  /* ---------- mise en place ---------- */
  function decalage(v) { return !double ? 0 : !v[0] ? -L / 2 : !v[1] ? L / 2 : 0; } /* couverture et dos : centrés */
  function place(n, cote, z) {
    var p = pages[n - 1];
    p.classList.add('vue');
    p.style.left = (double && cote ? L : 0) + 'px';
    p.style.zIndex = z;
    p.style.transform = '';
    p.lastElementChild.style.opacity = 0;
  }
  function range() {
    livre.querySelectorAll('.pg.vue').forEach(function (p) { p.classList.remove('vue', 'tourne'); p.style.transform = ''; });
  }
  function affiche() {
    range();
    var v = vue(courante);
    if (v[0]) place(v[0], 0, 1);
    if (v[1]) place(v[1], 1, 1);
    livre.style.transform = 'scale(' + echelle + ') translateX(' + decalage(v) + 'px)';
    champ.value = v[0] || v[1];
    reste.textContent = (v[0] && v[1] ? '– ' + v[1] + ' ' : '') + 'sur ' + N;
    $('cat-prec').disabled = !voisine(-1);
    $('cat-suiv').disabled = !voisine(1);
    chargeAutour();
    var h = '#page=' + (v[0] || v[1]);
    if (location.hash !== h) try { history.replaceState(null, '', location.pathname + h); } catch (e) {}
  }
  function mesure() {
    var l = zone.clientWidth, h = zone.clientHeight, avant = double;
    double = l >= 700 && l > h;
    var larg = double ? 2 * L : L, marge = l < 700 ? 0 : 150;
    var enLargeur = (l - marge) / larg, enHauteur = (h - (l < 700 ? 8 : 28)) / H;
    echelle = h < 430 ? enLargeur : Math.min(enLargeur, enHauteur); /* téléphone couché : toute la largeur, on descend dans la page */
    if (agrandi) echelle = Math.max(echelle * 1.6, l < 700 ? 1.05 : 0);
    cale.style.width = larg * echelle + 'px';
    cale.style.height = H * echelle + 'px';
    livre.style.width = larg + 'px';
    if (avant !== double) finit();
    affiche();
  }

  /* ---------- tourner la page ----------
     p va de 0 (page à plat) à 1 (page tournée). Sur ordinateur, la page de droite se lève et montre à son dos la page suivante. */
  function prepare(cible) {
    finit();
    var sens = cible > courante ? 1 : -1, a = vue(courante), b = vue(cible);
    if (a[0] === b[0] && a[1] === b[1]) return false;
    charge(b[0]); charge(b[1]);
    range();
    var t = { cible: cible, sens: sens, a: a, b: b, p: 0 };
    if (!double) {
      place(sens > 0 ? cible : courante, 1, 1);
      place(sens > 0 ? courante : cible, 1, 3);
      t.recto = sens > 0 ? courante : cible;
    } else {
      var bas = sens > 0 ? a : b, haut = sens > 0 ? b : a; /* bas = vue de gauche dans le livre */
      if (bas[0]) place(bas[0], 0, 1);
      if (haut[1]) place(haut[1], 1, 1);
      if (bas[1]) { place(bas[1], 1, 3); t.recto = bas[1]; }
      if (haut[0]) { place(haut[0], 0, 3); t.verso = haut[0]; }
    }
    [t.recto, t.verso].forEach(function (n) { if (n) pages[n - 1].classList.add('tourne'); });
    tour = t;
    pose(0);
    return true;
  }
  function pose(p) {
    var t = tour; if (!t) return;
    t.p = p = Math.max(0, Math.min(1, p));
    var q = t.sens > 0 ? p : 1 - p, max = double ? 180 : 100;
    var persp = 'perspective(' + 5 * L + 'px) ';
    var ombre = Math.sin(q * Math.PI) * .38;
    if (t.recto) { var r = pages[t.recto - 1]; r.style.transformOrigin = '0 50%'; r.style.transform = persp + 'rotateY(' + -q * max + 'deg)'; r.lastElementChild.style.opacity = ombre; }
    if (t.verso) { var w = pages[t.verso - 1]; w.style.transformOrigin = '100% 50%'; w.style.transform = persp + 'rotateY(' + (1 - q) * 180 + 'deg)'; w.lastElementChild.style.opacity = ombre; }
    livre.style.transform = 'scale(' + echelle + ') translateX(' + (decalage(t.a) + (decalage(t.b) - decalage(t.a)) * p) + 'px)';
  }
  function finit(annule) {
    if (!tour) return;
    cancelAnimationFrame(boucle);
    if (!annule) courante = tour.cible;
    tour = null;
    affiche();
  }
  function anime(but) {
    var de = tour.p, t0 = 0, duree = calme ? 0 : Math.max(160, (double ? 720 : 460) * Math.abs(but - de));
    cancelAnimationFrame(boucle);
    boucle = requestAnimationFrame(function pas(t) {
      t0 = t0 || t;
      var x = duree ? Math.min(1, (t - t0) / duree) : 1, e = x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
      pose(de + (but - de) * e);
      if (x < 1) boucle = requestAnimationFrame(pas); else finit(but === 0);
    });
  }
  function va(n) {
    finit();
    n = borne(n);
    if (prepare(n)) { zone.scrollTop = 0; anime(1); } else { courante = n; affiche(); }
  }
  function tourne(sens) { finit(); var n = voisine(sens); if (n) va(n); }

  /* ---------- glisser la page (doigt ou souris) ---------- */
  var g = null, glisse = false;
  function zoomDoigts() { return window.visualViewport ? visualViewport.scale > 1.05 : false; }
  function gestes() { zone.style.touchAction = agrandi || zoomDoigts() ? 'auto' : 'pan-y pinch-zoom'; }
  if (window.visualViewport) visualViewport.addEventListener('resize', gestes);
  zone.addEventListener('dragstart', function (e) { e.preventDefault(); });
  zone.addEventListener('pointerdown', function (e) {
    glisse = false;
    if (g) { lache(true); g = null; return; } /* un 2e doigt : on agrandit, on ne tourne pas */
    if (!e.isPrimary || e.button || agrandi || zoomDoigts() || e.target.closest('button')) return;
    g = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, sens: 0 };
  });
  window.addEventListener('pointermove', function (e) {
    if (!g || e.pointerId !== g.id) return;
    var dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.sens) {
      if (Math.abs(dx) < 10) return;
      if (Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      finit();
      var s = dx < 0 ? 1 : -1, n = voisine(s);
      if (!n) { g = null; return; }
      glisse = true;
      g.sens = s; prepare(n);
      try { zone.setPointerCapture(e.pointerId); } catch (x) {}
    }
    pose(-dx * g.sens / (L * echelle * (double ? 1.7 : .95)));
  });
  function lache(annule, e) {
    if (!g || !g.sens || !tour) return;
    var vite = e && (g.x - e.clientX) * g.sens / Math.max(1, e.timeStamp - g.t) > .35;
    anime(!annule && (tour.p > .3 || vite) ? 1 : 0);
  }
  window.addEventListener('pointerup', function (e) { if (g && e.pointerId === g.id) { lache(false, e); g = null; } });
  window.addEventListener('pointercancel', function (e) { if (g && e.pointerId === g.id) { lache(true); g = null; } });

  /* ---------- liens dans les pages ---------- */
  document.addEventListener('click', function (e) {
    if (glisse) { glisse = false; if (zone.contains(e.target)) { e.preventDefault(); e.stopPropagation(); return; } }
    var a = e.target.closest && e.target.closest('a'); if (!a) return;
    var h = a.getAttribute('href') || '', m = /^#p(\d+)$/.exec(h);
    if (m) { e.preventDefault(); va(+m[1]); }
    else if (/\/b\/envoyer$/.test(h)) { e.preventDefault(); ouvre(); }
  }, true);

  /* ---------- commandes ---------- */
  $('cat-prec').addEventListener('click', function () { tourne(-1); });
  $('cat-suiv').addEventListener('click', function () { tourne(1); });
  $('cat-som').addEventListener('click', function () { va(+cat.getAttribute('data-sommaire') || 1); });
  champ.addEventListener('focus', function () { champ.select(); });
  champ.addEventListener('change', function () { va(champ.value); champ.blur(); });
  champ.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); champ.blur(); } });
  var loupe = $('cat-loupe');
  loupe.addEventListener('click', function () {
    finit();
    agrandi = !agrandi;
    loupe.setAttribute('aria-pressed', agrandi);
    loupe.querySelector('span').textContent = agrandi ? 'Réduire' : 'Agrandir';
    cat.classList.toggle('agrandi', agrandi);
    gestes(); mesure();
    zone.scrollTop = 0; zone.scrollLeft = zone.clientWidth < 700 ? 0 : (zone.scrollWidth - zone.clientWidth) / 2;
  });
  document.addEventListener('keydown', function (e) {
    if (fen.open || e.target === champ || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); tourne(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); tourne(-1); }
    else if (e.key === 'Home') va(1);
    else if (e.key === 'End') va(N);
    else if (e.key === 'Escape' && agrandi) loupe.click();
  });

  /* ---------- envoyer la brochure à qui l'on veut ---------- */
  var fen = $('cat-env'), titre = 'La brochure Magnolia Traiteur';
  function lien() {
    var seule = $('cat-cette').checked, v = vue(courante);
    return location.origin + '/brochure' + (seule ? '?page=' + (v[0] || v[1]) : '');
  }
  function texte() { return ($('cat-cette').checked ? 'Regardez cette page de la brochure de Magnolia Traiteur, traiteur et événementiel : ' : 'Voici la brochure de Magnolia Traiteur, traiteur et événementiel, à feuilleter en ligne : '); }
  function liens() {
    var u = encodeURIComponent, t = u(texte() + lien());
    $('cat-mail').href = 'mailto:?subject=' + u(titre) + '&body=' + t;
    $('cat-sms').href = 'sms:?&body=' + t;
    $('cat-wa').href = 'https://wa.me/?text=' + t;
    $('cat-lien').value = lien();
  }
  function ouvre() {
    finit();
    var v = vue(courante);
    $('cat-tout').checked = true;
    $('cat-cette-t').textContent = v[0] && v[1] ? 'Ouverte aux pages ' + v[0] + ' et ' + v[1] : 'Ouverte à la page ' + (v[0] || v[1]);
    $('cat-copie').textContent = 'Copier le lien';
    liens();
    if (fen.showModal) fen.showModal(); else fen.setAttribute('open', '');
  }
  $('cat-envoyer').addEventListener('click', ouvre);
  $('cat-ferme').addEventListener('click', function () { if (fen.close) fen.close(); else fen.removeAttribute('open'); });
  fen.addEventListener('click', function (e) { if (e.target === fen && fen.close) fen.close(); });
  fen.addEventListener('change', liens);
  var part = $('cat-part');
  if (navigator.share) {
    part.hidden = false;
    part.addEventListener('click', function () { navigator.share({ title: titre, text: texte(), url: lien() }).catch(function () {}); });
  }
  $('cat-copie').addEventListener('click', function () {
    var b = this, ok = function () { b.textContent = 'Lien copié ✓'; };
    var secours = function () { var c = $('cat-lien'); c.focus(); c.select(); try { if (document.execCommand('copy')) ok(); } catch (e) {} };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lien()).then(ok, secours); else secours();
  });

  /* ---------- départ : ?page=12 (lien envoyé), #page=12 (retour d'une fiche) ou #p12 ---------- */
  function demandee() {
    var h = /^#p(?:age=)?(\d+)$/.exec(location.hash), q = /[?&]page=(\d+)/.exec(location.search);
    return h ? +h[1] : q ? +q[1] : 0;
  }
  window.addEventListener('hashchange', function () { var n = demandee(); if (n && n !== courante) va(n); });
  window.addEventListener('resize', mesure);
  courante = borne(demandee() || 1);
  gestes(); mesure();
})();
