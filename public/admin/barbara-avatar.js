/* Avatar réaliste de Barbara (Jean-Luc, 2026-12-12) : vidéo Simli aux lèvres synchronisées sur sa voix (ElevenLabs ou Google).
   Le serveur garde les clés (server/avatar.js) : ici on reçoit un jeton de séance, on ouvre la vidéo dans la fenêtre de Barbara
   et on envoie sa voix (PCM 16 bits 16 kHz) phrase par phrase. Si Simli ne répond pas, Barbara reprend sa voix habituelle
   et son visage animé gratuit (public/admin/barbara-visage.js) : rien n'est bloqué.
   window.MGAvatar = { pret(), prechauffer(scene), parler(texte, fin, sinon), stop(), arreter(), actif() } */
(function () {
  'use strict';
  if (window.MGAvatar) return;
  var H = { 'content-type': 'application/json', 'x-mg': '1', 'x-mg-app': 'admin' };
  var SDK = '/admin/vendor/simli-client.min.js?v=3.2.0';
  var VEILLE = 140000; /* sans parler pendant 2 min 20 : on ferme la séance (Simli compte les minutes ouvertes) */
  var A = { cours: null, portraitEssai: false, etat: null, etatP: null, sdkP: null, client: null, ok: false, demarrage: null, video: null, audio: null, scene: null, tour: 0, fin: null, filet: 0, veille: 0, echecs: 0, envoyeTout: false };

  function api(u, o) {
    o = o || {};
    return fetch(u, { method: o.method || 'GET', headers: H, credentials: 'same-origin', body: o.body !== undefined ? JSON.stringify(o.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Erreur ' + r.status); return j; }); });
  }
  function etat(force) {
    if (force) A.etatP = null;
    if (!A.etatP) A.etatP = api('/api/admin/barbara/avatar').then(function (d) { A.etat = d; return d; }).catch(function () { A.etat = null; return null; });
    return A.etatP;
  }
  function sdk() {
    if (!A.sdkP) A.sdkP = new Promise(function (ok, ko) {
      if (window.SimliSDK) return ok(window.SimliSDK);
      var s = document.createElement('script'); s.src = SDK; s.async = true;
      s.onload = function () { window.SimliSDK ? ok(window.SimliSDK) : ko(new Error('SDK')); };
      s.onerror = function () { A.sdkP = null; ko(new Error('SDK')); };
      document.head.appendChild(s);
    });
    return A.sdkP;
  }
  function elements() {
    if (!A.video) {
      A.video = document.createElement('video'); A.video.className = 'bb-avatar-video';
      A.video.setAttribute('playsinline', ''); A.video.setAttribute('webkit-playsinline', ''); A.video.muted = true; A.video.autoplay = true;
      A.audio = document.createElement('audio'); A.audio.autoplay = true; A.audio.className = 'bb-avatar-audio';
    }
    if (A.scene && A.video.parentNode !== A.scene) { A.scene.appendChild(A.video); A.scene.appendChild(A.audio); }
  }
  /* iPhone : le son de la vidéo ne part qu'après un geste ; on relance la lecture à chaque appui */
  function relancer() { try { if (A.audio && A.audio.srcObject && A.audio.paused) { var p = A.audio.play(); if (p && p.catch) p.catch(function () { /* */ }); } if (A.video && A.video.srcObject && A.video.paused) { var q = A.video.play(); if (q && q.catch) q.catch(function () { /* */ }); } } catch (e) { /* */ } }
  ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) { document.addEventListener(ev, relancer, { capture: true, passive: true }); });

  /* fiabilité (2026-12-13, toute l'équipe) : une vidéo qui lâche est mise de côté 30 min sur cet appareil, sans message à l'écran ;
     la raison va au propriétaire (Mon espace › Santé de Barbara). Les minutes de séance sont comptées (quota Simli). */
  function panne(raison) {
    A.panneJusqua = Date.now() + 30 * 60e3;
    try { api('/api/admin/barbara/avatar/panne', { method: 'POST', body: { raison: String(raison || 'vidéo coupée').slice(0, 180) } }).catch(function () { /* */ }); } catch (e) { /* */ }
  }
  function compterSeance() {
    if (!A.debutSeance) return; var sec = Math.round((Date.now() - A.debutSeance) / 1000); A.debutSeance = 0;
    try { fetch('/api/admin/barbara/avatar/minutes', { method: 'POST', headers: H, credentials: 'same-origin', keepalive: true, body: JSON.stringify({ sec: sec }) }).catch(function () { /* */ }); } catch (e) { /* */ }
  }
  if (window.addEventListener) window.addEventListener('pagehide', function () { compterSeance(); });
  function montrer(on) { if (A.scene) A.scene.classList.toggle('avatar', !!on); }
  function veiller() { clearTimeout(A.veille); A.veille = setTimeout(function () { arreter(); }, VEILLE); }
  function demarrer(scene) {
    if (scene) { A.scene = scene; elements(); }
    if (A.ok && A.client) { montrer(true); return Promise.resolve(true); }
    if (A.demarrage) return A.demarrage;
    if (A.echecs >= 3) return Promise.resolve(false); /* Simli refuse trois fois : on n'insiste plus jusqu'au rechargement */
    A.demarrage = etat().then(function (e) {
      if (!e || !e.pret || !A.scene) throw new Error('pas prêt');
      return Promise.all([sdk(), api('/api/admin/barbara/avatar/jeton', { method: 'POST' })]);
    }).then(function (r) {
      elements();
      var c = new r[0].SimliClient(r[1].jeton, A.video, A.audio, null);
      A.client = c;
      c.on('stop', function () { if (A.client === c) arreter(true); });
      c.on('error', function (d) { try { console.warn('[barbara] avatar', d); } catch (e) { /* */ } A.raison = 'Simli : ' + String((d && (d.message || d.detail)) || d || 'erreur').slice(0, 120); if (A.client === c) { A.echecs++; arreter(true); } });
      c.on('silent', function () { if (A.client === c && A.envoyeTout && A.fin) setTimeout(finir, 250); });
      /* la séance ne s'ouvre pas en 15 s : on lâche (avant, une séance bloquée retenait toutes les réponses suivantes) */
      return Promise.race([c.start().then(function () { return c; }), new Promise(function (ok, ko) { setTimeout(function () { ko(new Error('délai')); }, 15000); })]);
    }).then(function (c) {
      if (A.client !== c) return false;
      A.ok = true; A.echecs = 0; A.debutSeance = Date.now(); montrer(true); relancer(); veiller();
      if (A.etat && A.etat.portraitAJour === false && !A.portraitEssai) { A.portraitEssai = true; setTimeout(portraitDuVisage, 1500); }
      return true;
    }).catch(function (e) {
      if (e && e.message !== 'pas prêt') { panne(e.message === 'délai' ? 'pas de réponse de Simli en 15 s' : e.message); A.echecs++; A.raison = e.message === 'délai' ? 'pas de réponse de Simli en 15 s' : String(e.message || '').slice(0, 140); try { console.warn('[barbara] avatar indisponible', e); } catch (x) { /* */ } }
      var c0 = A.client; A.client = null; A.ok = false; montrer(false); if (c0) { try { c0.stop(); } catch (x) { /* */ } }
      return false;
    }).then(function (v) { A.demarrage = null; return v; });
    return A.demarrage;
  }
  /* Le portrait de Barbara suit le visage Simli choisi : à la 1re vidéo d'un nouveau visage, on prend une image de la vidéo
     → portrait carré + icônes de l'appli (même dessin que public/barbara-icon-*.png : rond doré sur vert, BARBARA dessous) */
  function portraitDuVisage(essai) {
    essai = essai || 0;
    var v = A.video;
    if (!A.ok || !v) return;
    if (!v.videoWidth || v.readyState < 2) { if (essai < 20) setTimeout(function () { portraitDuVisage(essai + 1); }, 500); return; }
    try {
      var w = v.videoWidth, h = v.videoHeight, c = Math.min(w, h);
      var sx = (w - c) / 2, sy = h > w ? Math.max(0, (h - c) * 0.2) : 0;
      var toile = function (n) { var k = document.createElement('canvas'); k.width = k.height = n; return k; };
      var T = Math.min(1024, Math.max(256, c)), p = toile(T); p.getContext('2d').drawImage(v, sx, sy, c, c, 0, 0, T, T);
      /* une image toute noire (vidéo pas encore peinte) ne compte pas */
      var px = p.getContext('2d').getImageData(0, 0, T, T).data, som = 0;
      for (var i = 0; i < px.length; i += 400) som += px[i] + px[i + 1] + px[i + 2];
      if (som / (px.length / 400) < 30) { if (essai < 20) setTimeout(function () { portraitDuVisage(essai + 1); }, 500); return; }
      var icones = {};
      [180, 192, 512].forEach(function (n) {
        var k = toile(n), g = k.getContext('2d'), u = n / 512;
        g.fillStyle = '#1f3b2d'; g.fillRect(0, 0, n, n);
        g.save(); g.beginPath(); g.arc(256 * u, 215 * u, 186 * u, 0, Math.PI * 2); g.clip();
        g.drawImage(p, 70 * u, 29 * u, 372 * u, 372 * u); g.restore();
        g.beginPath(); g.arc(256 * u, 215 * u, 189 * u, 0, Math.PI * 2); g.lineWidth = 7 * u; g.strokeStyle = '#c9a56b'; g.stroke();
        g.fillStyle = '#c9a56b'; g.textBaseline = 'alphabetic';
        g.font = '600 ' + Math.round(58 * u) + 'px Jost, Poppins, "Helvetica Neue", Arial, sans-serif';
        var L = 'BARBARA'.split(''), lw = L.map(function (ch) { return g.measureText(ch).width; }), tot = lw.reduce(function (a, b) { return a + b; }, 0);
        var esp = Math.max(0, (376 * u - tot) / (L.length - 1)), x = 70 * u;
        L.forEach(function (ch, j) { g.fillText(ch, x, 476 * u); x += lw[j] + esp; });
        icones[n] = k.toDataURL('image/png');
      });
      api('/api/admin/barbara/avatar/portrait', { method: 'POST', body: { portrait: p.toDataURL('image/jpeg', 0.9), icones: icones } }).then(function (r) {
        if (A.etat) { A.etat.portraitAJour = true; A.etat.portrait = r.portrait; }
        if (r.portrait && window.MGBarbara && window.MGBarbara.photo) window.MGBarbara.photo(r.portrait);
      }).catch(function (e) { try { console.warn('[barbara] portrait', e); } catch (x) { /* */ } });
    } catch (e) { try { console.warn('[barbara] portrait', e); } catch (x) { /* */ } }
  }
  function finir() { var f = A.fin; A.fin = null; A.cours = null; clearTimeout(A.filet); A.envoyeTout = false; if (f) f(); }
  function decouper(t) {
    if (window.MGVoix && window.MGVoix.decouper) return window.MGVoix.decouper(t, 110, 280);
    var P = String(t).match(/[^.!?…\n]+[.!?…]*[\s\n]*/g) || [t], out = [], cur = '';
    P.forEach(function (p) { var lim = out.length ? 280 : 110; if (cur && (cur + p).length > lim) { out.push(cur.trim()); cur = ''; } cur += p; });
    if (cur.trim()) out.push(cur.trim());
    return out.length ? out : [t];
  }
  /* parler : la voix part dans la vidéo de Simli (lèvres synchronisées).
     sinon(reste, raison) : la vidéo ou la voix ElevenLabs lâche → Barbara dit le reste (ou tout) avec sa voix habituelle,
     au lieu de s'arrêter en pleine phrase (Jean-Luc, 2026-12-12). */
  function parler(texte, fin, sinon) {
    var n = ++A.tour; stop(true); A.tour = n;
    var t = String(texte || '').trim();
    if (!t) { if (fin) fin(); return; }
    clearTimeout(A.veille);
    var morceaux = decouper(t), durees = [], repliFait = false;
    var C = window.MGVoix && window.MGVoix.chercheur ? window.MGVoix.chercheur('/api/admin/barbara/voix', morceaux, 'pcm') : null;
    var repli = function (i, raison) {
      if (repliFait || n !== A.tour) return; repliFait = true;
      A.tour++; A.fin = null; A.cours = null; clearTimeout(A.filet); A.envoyeTout = false;
      if (C) C.arreter();
      if (A.client && A.ok) { try { A.client.ClearBuffer(); } catch (e) { /* */ } }
      var reste = morceaux.slice(Math.max(0, i)).join(' ');
      if (sinon && reste) sinon(reste, raison || ''); else if (fin) fin();
    };
    A.cours = { n: n, durees: durees, debut: 0, repli: repli };
    if (!C) return repli(0, '');
    /* vidéo pas encore ouverte : on n'attend JAMAIS (avant : jusqu'à 9 s) ; Barbara parle tout de suite avec sa voix et son visage animé,
       et la vidéo s'ouvre en fond pour la réponse suivante */
    if (!A.ok || !A.client) { if (C) C.arreter(); repli(0, ''); if (!A.demarrage && window.MGAvatar.pret()) demarrer().catch(function () { /* */ }); return; }
    demarrer().then(function (ok) {
      if (n !== A.tour) return;
      if (!ok) return repli(0, '');
      A.fin = fin; A.envoyeTout = false;
      var total = 0;
      var envoyer = function (i) {
        if (n !== A.tour) return;
        if (i >= morceaux.length) {
          A.envoyeTout = true;
          var reste = Math.max(0, A.cours.debut + total / 32 - Date.now()); /* 32 octets par milliseconde à 16 kHz, 16 bits */
          A.filet = setTimeout(function () { if (n === A.tour) finir(); }, reste + 2500);
          veiller();
          return;
        }
        C.get(i).then(function (x) {
          if (n !== A.tour || !A.client) return;
          var b = new Uint8Array(x.data); if (b.length % 2) b = b.subarray(0, b.length - 1);
          if (!A.cours.debut) A.cours.debut = Date.now();
          /* le son part en avance de la vidéo : si la lecture a pris du retard (morceau lent), on repart de maintenant */
          if (A.cours.debut + total / 32 < Date.now()) A.cours.debut = Date.now() - total / 32;
          for (var k = 0; k < b.length; k += 6000) A.client.sendAudioData(b.subarray(k, Math.min(b.length, k + 6000)));
          total += b.length; durees.push(b.length / 32);
          envoyer(i + 1);
        }, function (e) {
          if (n !== A.tour) return;
          var raison = (e && e.message) || 'La voix ne répond pas.';
          if (!total) return repli(0, raison);
          /* on laisse finir ce qui est déjà parti dans la vidéo, puis la suite avec la voix habituelle */
          var reste = Math.max(0, A.cours.debut + total / 32 - Date.now());
          A.filet = setTimeout(function () { repli(i, raison); }, reste + 300);
        });
      };
      envoyer(0);
    });
  }
  /* la vidéo s'est coupée pendant qu'elle parlait : où en était-elle ? (morceau en cours d'écoute) */
  function morceauEnCours(c) {
    if (!c.debut) return 0;
    var ecoule = Date.now() - c.debut, cumul = 0;
    for (var i = 0; i < c.durees.length; i++) { cumul += c.durees[i]; if (ecoule < cumul) return i; }
    return c.durees.length;
  }
  /* couper la parole */
  function stop(silencieux) {
    A.tour++; clearTimeout(A.filet); A.envoyeTout = false; A.cours = null;
    if (A.client && A.ok) { try { A.client.ClearBuffer(); } catch (e) { /* */ } }
    var f = A.fin; A.fin = null; if (f && !silencieux) f();
  }
  /* fermer la séance (fenêtre fermée, veille, erreur) : le visage animé gratuit reprend sa place.
     enPanne : la vidéo a lâché toute seule → si Barbara parlait, elle finit sa réponse avec sa voix habituelle */
  function arreter(enPanne) {
    clearTimeout(A.veille);
    var c = A.client; A.client = null; A.ok = false; montrer(false); compterSeance();
    if (c) { try { c.stop(); } catch (e) { /* */ } }
    if (enPanne) panne(A.raison || 'la vidéo s’est coupée');
    var cours = A.cours;
    if (enPanne && cours && cours.n === A.tour) { cours.repli(morceauEnCours(cours), 'La vidéo de Barbara s’est coupée.'); return; }
    clearTimeout(A.filet); A.cours = null;
    var f = A.fin; A.fin = null; A.envoyeTout = false; if (f) f();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) arreter(); });

  window.MGAvatar = {
    etat: etat,
    pret: function () { return !!(A.etat && A.etat.pret && A.echecs < 3 && !(A.panneJusqua > Date.now())); },
    actif: function () { return A.ok; },
    prechauffer: function (scene) { A.scene = scene; return etat().then(function (e) { if (e && e.pret && !(A.panneJusqua > Date.now())) { elements(); return demarrer(scene); } return false; }); },
    parler: parler, stop: function () { stop(false); }, arreter: function () { arreter(); }
  };
})();
