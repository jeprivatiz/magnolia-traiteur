/* Voix de femme pour tout ce que Magnolia lit à voix haute (Jean-Luc, 2026-12-06) :
   Gestion des stocks, appli des heures, assistant vocal du site.
   1) voix naturelle Google (serveur, /api/voix) si la clé GOOGLE_TTS_KEY est posée ;
   2) sinon la plus belle voix de femme française du téléphone (Audrey, Amélie… jamais « Thomas »).
   window.MGVoix = { parler(texte, fin), stop(), debloquer(), femme(), verifier() } */
(function () {
  'use strict';
  if (window.MGVoix) return;
  var SILENCE = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//NwwAAAAAAAAAAAAEluZm8AAAAPAAAABgAAAykAWlpaWlpaWlpaWlpaWlpaWnt7e3t7e3t7e3t7e3t7e3t7nJycnJycnJycnJycnJycnL29vb29vb29vb29vb29vb293t7e3t7e3t7e3t7e3t7e3t7/////////////////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQCowAAAAAAAAMpso+sIAAAAAAAAAAAAAAAAAD/80DEAAAAA0gAAAAATEFNRTMuMTAwVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsRbAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQMSkAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxKMAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=';
  var pro = null, ecoute = false, attente = null, audio = null, debloque = false, liste = [];
  /* enCours / finA : lus par public/js/ecoute.js pour ne pas s'écouter soi-même */
  var etat = { enCours: false, finA: 0 };
  var FEMMES = /audrey|aur[ée]lie|am[ée]lie|marie|julie|denise|hortense|c[ée]line|l[ée]a|virginie|chantal|sylvie|eloise|[ée]lo[iï]se|vivienne|brigitte|coralie|jacqueline|yvette|female|femme/i;
  var HOMMES = /thomas|nicolas|daniel|henri|paul|jacques|claude|antoine|jean|fred|eddy|reed|rocko|grandpa|male(?!.*female)/i;
  var BONNE = /premium|enhanced|am[ée]lior|natural|neural|online/i;
  function chargerListe() { try { liste = window.speechSynthesis ? speechSynthesis.getVoices() : []; } catch (e) { liste = []; } }
  /* vitesse (2026-12-11) : la liste des voix du téléphone est lue après le chargement de la page, pas pendant */
  var initVoix = function () { chargerListe(); try { window.speechSynthesis && speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', chargerListe); } catch (e) { /* */ } };
  if (document.readyState === 'complete') setTimeout(initVoix, 500); else addEventListener('load', function () { setTimeout(initVoix, 500); }, { once: true });
  function femme() {
    if (!window.speechSynthesis) return null;
    if (!liste.length) chargerListe();
    var v = liste.filter(function (x) { return /^fr/i.test(x.lang); });
    if (!v.length) return null;
    var note = function (x) { var n = x.name || '', s = 0; if (FEMMES.test(n)) s += 10; else if (HOMMES.test(n)) s -= 20; if (BONNE.test(n) || x.localService === false) s += 5; if (/fr[-_]FR/i.test(x.lang)) s += 3; if (/google/i.test(n)) s += 2; return s; };
    return v.slice().sort(function (a, b) { return note(b) - note(a); })[0];
  }
  function verifier() {
    if (pro !== null) return Promise.resolve(pro);
    if (!attente) attente = fetch('/api/voix/etat', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) { pro = !!d.pro; ecoute = !!d.ecoute; if (d.mots) window.MGVoix.mots = d.mots; return pro; }).catch(function () { pro = false; return false; });
    return attente;
  }
  function lecteur() { if (!audio) { audio = new Audio(); audio.preload = 'auto'; } return audio; }
  /* iPhone : le son ne peut partir qu'après un appui ; on « débloque » le lecteur au premier geste */
  function debloquer() {
    if (debloque) return; debloque = true;
    try { var a = lecteur(); a.src = SILENCE; var p = a.play(); if (p && p.catch) p.catch(function () { debloque = false; }); } catch (e) { debloque = false; }
    try { if (window.speechSynthesis && window.SpeechSynthesisUtterance) { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) { /* */ }
  }
  ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) { document.addEventListener(ev, debloquer, { capture: true, passive: true }); });
  function stop() {
    if (etat.enCours) { etat.enCours = false; etat.finA = Date.now(); }
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { /* */ }
    try { if (audio) audio.pause(); } catch (e) { /* */ }
  }
  function tel(t, fin) {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return fin();
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; u.rate = 1.03;
      var v = femme(); if (v) { u.voice = v; u.lang = v.lang; }
      u.onend = fin; u.onerror = fin;
      speechSynthesis.speak(u);
      setTimeout(fin, 1500 + t.length * 90); /* filet : certains téléphones ne signalent jamais la fin */
    } catch (e) { fin(); }
  }
  /* phrases regroupées : un 1er morceau court (on entend Barbara tout de suite), puis des morceaux d'environ 300 caractères */
  function decouper(t) {
    var P = String(t).match(/[^.!?…\n]+[.!?…]*[\s\n]*/g) || [t], out = [], cur = '';
    P.forEach(function (p) { var lim = out.length ? 300 : 120; if (cur && (cur + p).length > lim) { out.push(cur.trim()); cur = ''; } cur += p; });
    if (cur.trim()) out.push(cur.trim());
    return out.length ? out : [t];
  }
  var tour = 0;
  function parler(texte, puis) {
    var t = String(texte || '').trim(), n = ++tour, fini = false;
    var fin = function () { if (fini) return; fini = true; if (n === tour) { etat.enCours = false; etat.finA = Date.now(); } if (puis) puis(); };
    if (!t) { fin(); return; }
    stop(); etat.enCours = true;
    try { if (window.MGEcoute) window.MGEcoute.couper(); } catch (e) { /* micro coupé avant de parler (iPhone : sinon voix très faible) */ }
    setTimeout(fin, Math.min(60000, 6000 + t.length * 120)); /* filet : la voix ne bloque jamais l'écoute */
    verifier().then(function (ok) {
      if (n !== tour) return;
      if (!ok) return tel(t, fin);
      /* vitesse (2026-12-11) : la réponse est découpée en phrases ; la 1re est lue pendant que les suivantes se préparent */
      var morceaux = decouper(t), sons = morceaux.map(function (m) {
        return fetch('/api/voix', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-mg': '1' }, body: JSON.stringify({ texte: m }) })
          .then(function (r) { if (!r.ok) throw new Error('voix'); return r.blob(); });
      });
      var suivant = function (i) {
        if (n !== tour) return;
        if (i >= morceaux.length) return fin();
        var reste = function () { if (n === tour) tel(morceaux.slice(i).join(' '), fin); };
        sons[i].then(function (b) {
          if (n !== tour) return;
          var a = lecteur(), ancien = a.src, url = URL.createObjectURL(b);
          a.src = url; if (ancien && ancien.indexOf('blob:') === 0) URL.revokeObjectURL(ancien);
          a.onended = function () { suivant(i + 1); }; a.onerror = reste;
          var p = a.play(); if (p && p.catch) p.catch(reste);
        }).catch(reste);
      };
      suivant(0);
    });
  }
  window.MGVoix = { mots: {}, parler: parler, stop: stop, debloquer: debloquer, femme: femme, verifier: verifier, etat: etat, ecouteDispo: function () { return verifier().then(function () { return ecoute; }); } };
})();
