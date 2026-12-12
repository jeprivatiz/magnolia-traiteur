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
  var A = { etat: null, etatP: null, sdkP: null, client: null, ok: false, demarrage: null, video: null, audio: null, scene: null, tour: 0, fin: null, filet: 0, veille: 0, echecs: 0, envoyeTout: false };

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
      c.on('error', function (d) { try { console.warn('[barbara] avatar', d); } catch (e) { /* */ } if (A.client === c) { A.echecs++; arreter(true); } });
      c.on('silent', function () { if (A.client === c && A.envoyeTout && A.fin) setTimeout(finir, 250); });
      return c.start().then(function () { return c; });
    }).then(function (c) {
      if (A.client !== c) return false;
      A.ok = true; A.echecs = 0; montrer(true); relancer(); veiller();
      return true;
    }).catch(function (e) {
      if (e && e.message !== 'pas prêt') { A.echecs++; try { console.warn('[barbara] avatar indisponible', e); } catch (x) { /* */ } }
      arreter(true); return false;
    }).then(function (v) { A.demarrage = null; return v; });
    return A.demarrage;
  }
  function finir() { var f = A.fin; A.fin = null; clearTimeout(A.filet); A.envoyeTout = false; if (f) f(); }
  function decouper(t) {
    var P = String(t).match(/[^.!?…\n]+[.!?…]*[\s\n]*/g) || [t], out = [], cur = '';
    P.forEach(function (p) { var lim = out.length ? 280 : 110; if (cur && (cur + p).length > lim) { out.push(cur.trim()); cur = ''; } cur += p; });
    if (cur.trim()) out.push(cur.trim());
    return out.length ? out : [t];
  }
  function pcm(m) {
    return fetch('/api/admin/barbara/voix', { method: 'POST', headers: H, credentials: 'same-origin', body: JSON.stringify({ texte: m, format: 'pcm' }) })
      .then(function (r) { if (!r.ok) throw new Error('voix'); return r.arrayBuffer(); });
  }
  /* parler : la voix part dans la vidéo de Simli (lèvres synchronisées). sinon() : on n'a pas pu, Barbara parle comme avant */
  function parler(texte, fin, sinon) {
    var n = ++A.tour; stop(true); A.tour = n;
    var t = String(texte || '').trim();
    if (!t) { if (fin) fin(); return; }
    clearTimeout(A.veille);
    var abandon = function () { if (n !== A.tour) return; A.fin = null; if (sinon) sinon(); else if (fin) fin(); };
    var delai = setTimeout(function () { if (!A.ok && n === A.tour) { abandon(); A.tour++; } }, 9000); /* la vidéo tarde : on n'attend pas plus */
    var morceaux = decouper(t), sons = morceaux.map(pcm);
    demarrer().then(function (ok) {
      clearTimeout(delai);
      if (n !== A.tour) return;
      if (!ok) return abandon();
      A.fin = fin; A.envoyeTout = false;
      var debut = 0, total = 0;
      var envoyer = function (i) {
        if (n !== A.tour) return;
        if (i >= morceaux.length) {
          A.envoyeTout = true;
          var reste = Math.max(0, debut + total / 32 - Date.now()); /* 32 octets par milliseconde à 16 kHz, 16 bits */
          A.filet = setTimeout(function () { if (n === A.tour) finir(); }, reste + 2500);
          veiller();
          return;
        }
        sons[i].then(function (buf) {
          if (n !== A.tour || !A.client) return;
          var b = new Uint8Array(buf); if (b.length % 2) b = b.subarray(0, b.length - 1);
          if (!debut) debut = Date.now();
          for (var k = 0; k < b.length; k += 6000) A.client.sendAudioData(b.subarray(k, Math.min(b.length, k + 6000)));
          total += b.length;
          envoyer(i + 1);
        }).catch(function () {
          if (n !== A.tour) return;
          if (!total) return abandon(); /* la voix ne vient pas : Barbara parle comme avant */
          envoyer(i + 1);
        });
      };
      envoyer(0);
    });
  }
  /* couper la parole */
  function stop(silencieux) {
    A.tour++; clearTimeout(A.filet); A.envoyeTout = false;
    if (A.client && A.ok) { try { A.client.ClearBuffer(); } catch (e) { /* */ } }
    var f = A.fin; A.fin = null; if (f && !silencieux) f();
  }
  /* fermer la séance (fenêtre fermée, veille, erreur) : le visage animé gratuit reprend sa place */
  function arreter(deja) {
    clearTimeout(A.veille); clearTimeout(A.filet);
    var c = A.client; A.client = null; A.ok = false; montrer(false);
    if (c && !deja) { try { c.stop(); } catch (e) { /* */ } }
    else if (c) { try { c.stop(); } catch (e) { /* */ } }
    var f = A.fin; A.fin = null; A.envoyeTout = false; if (f) f();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) arreter(); });

  window.MGAvatar = {
    etat: etat,
    pret: function () { return !!(A.etat && A.etat.pret && A.echecs < 3); },
    actif: function () { return A.ok; },
    prechauffer: function (scene) { A.scene = scene; return etat().then(function (e) { if (e && e.pret) { elements(); return demarrer(scene); } return false; }); },
    parler: parler, stop: function () { stop(false); }, arreter: function () { arreter(); }
  };
})();
