/* Voix de femme pour tout ce que Magnolia lit à voix haute (Jean-Luc, 2026-12-06) :
   Gestion des stocks, appli des heures, assistant vocal du site.
   1) voix naturelle Google (serveur, /api/voix) si la clé GOOGLE_TTS_KEY est posée ;
   2) sinon la plus belle voix de femme française du téléphone (Audrey, Amélie… jamais « Thomas »).
   window.MGVoix = { parler(texte, fin), stop(), debloquer(), femme(), verifier(), niveau() } 
   niveau() (2026-12-12) : 0 → 1, « ouverture de la bouche » du moment, lue par le visage animé de Barbara
   (public/admin/barbara-visage.js) : volume réel du son de la voix Google (décodé à part, sans toucher à la lecture),
   sinon un rythme de syllabes imité pendant que la voix du téléphone parle. */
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
  /* ---------- volume de la voix, pour faire bouger la bouche de Barbara ---------- */
  var envs = {}, FPS = 60;
  function enveloppe(blob, url) {
    try {
      var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC || !blob.arrayBuffer) return;
      blob.arrayBuffer().then(function (buf) {
        var ctx = new OAC(1, 44100, 44100);
        var ok = function (ab) {
          var d = ab.getChannelData(0), pas = Math.max(1, Math.round(ab.sampleRate / FPS)), n = Math.ceil(d.length / pas), e = new Float32Array(n), tri = [];
          for (var i = 0; i < n; i++) { var s0 = 0, deb = i * pas, fin = Math.min(d.length, deb + pas); for (var j = deb; j < fin; j += 2) s0 += d[j] * d[j]; e[i] = Math.sqrt(s0 / Math.max(1, (fin - deb) / 2)); if (e[i] > 0.004) tri.push(e[i]); }
          tri.sort(function (a, b) { return a - b; });
          var haut = tri.length ? tri[Math.floor(tri.length * 0.92)] : 1, bas = haut * 0.12;
          for (var k = 0; k < n; k++) { var v = (e[k] - bas) / Math.max(1e-6, haut - bas); e[k] = v <= 0 ? 0 : Math.pow(Math.min(1, v), 0.75); }
          envs[url] = e;
        };
        var p = ctx.decodeAudioData(buf, ok, function () { /* pas de volume : rythme imité */ });
        if (p && p.catch) p.catch(function () { /* */ });
      }).catch(function () { /* */ });
    } catch (e) { /* */ }
  }
  /* rythme de syllabes imité (voix du téléphone : on n'a pas son volume) : 4 à 5 syllabes par seconde, petites pauses */
  function imite() {
    var s = Date.now() / 1000;
    var syl = Math.max(0, Math.sin(s * 27.5) * 0.55 + Math.sin(s * 17.3 + 1.1) * 0.45);
    var phrase = Math.sin(s * 1.3) + Math.sin(s * 0.71 + 2) * 0.6 > -0.9 ? 1 : 0.1;
    return Math.min(1, syl * (0.55 + 0.45 * Math.abs(Math.sin(s * 3.1))) * phrase * 1.15);
  }
  function niveau() {
    if (!etat.enCours) return 0;
    if (audio && !audio.paused && !audio.ended && audio.src && audio.src.indexOf('blob:') === 0) {
      var e = envs[audio.src];
      if (e) { var i = Math.floor(audio.currentTime * FPS); return i < e.length ? e[i] : 0; }
      return imite();
    }
    try { if (window.speechSynthesis && speechSynthesis.speaking && !speechSynthesis.paused) return imite(); } catch (e) { /* */ }
    return 0;
  }
  function lecteur() { if (!audio) { audio = new Audio(); audio.preload = 'auto'; } return audio; }
  /* iPhone : le son ne peut partir qu'après un appui ; on « débloque » le lecteur au premier geste */
  function debloquer() {
    if (debloque) return; debloque = true;
    try { var a = lecteur(); a.src = SILENCE; var p = a.play(); if (p && p.catch) p.catch(function () { debloque = false; }); } catch (e) { debloque = false; }
    try { if (window.speechSynthesis && window.SpeechSynthesisUtterance) { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) { /* */ }
  }
  ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) { document.addEventListener(ev, debloquer, { capture: true, passive: true }); });
  var annuler = null;
  function stop() {
    tour++; /* les morceaux encore en route ne seront pas lus (avant, Barbara pouvait reprendre après « Couper la parole ») */
    if (annuler) { var f = annuler; annuler = null; f(); }
    if (etat.enCours) { etat.enCours = false; etat.finA = Date.now(); }
    couperSons();
  }
  function couperSons() {
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { /* */ }
    try { if (audio) audio.pause(); } catch (e) { /* */ }
  }
  /* voix du téléphone, phrase par phrase : Chrome coupe une longue phrase au bout d'une quinzaine de secondes
     et reste parfois bloqué ensuite (Jean-Luc, 2026-12-12 : « elle se coupe et on n'arrive pas à la relancer ») */
  function tel(t, fin, n) {
    var finie = false, fil = 0;
    var termine = function () { if (finie) return; finie = true; clearTimeout(fil); fin(); };
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return termine();
      speechSynthesis.cancel();
      try { speechSynthesis.resume(); } catch (e) { /* Chrome : synthèse restée en pause */ }
      var bouts = [];
      (String(t).match(/[^.!?…;:\n]+[.!?…;:]*[\s\n]*/g) || [t]).forEach(function (p) {
        p = p.trim(); if (!p) return;
        while (p.length > 220) { var k = p.lastIndexOf(' ', 200); if (k < 60) k = 200; bouts.push(p.slice(0, k)); p = p.slice(k).trim(); }
        var d = bouts.length - 1;
        if (d >= 0 && bouts[d].length + p.length < 160) bouts[d] += ' ' + p; else bouts.push(p);
      });
      var v = femme(), i = 0;
      var dire = function () {
        clearTimeout(fil);
        if (finie || (n !== undefined && n !== tour)) return;
        if (i >= bouts.length) return termine();
        var b = bouts[i++], u = new SpeechSynthesisUtterance(b), suite = false;
        var apres = function () { if (suite) return; suite = true; dire(); };
        u.lang = 'fr-FR'; u.rate = 1.03; if (v) { u.voice = v; u.lang = v.lang; }
        u.onend = apres; u.onerror = apres;
        speechSynthesis.speak(u);
        fil = setTimeout(apres, 2500 + b.length * 95); /* filet : certains téléphones ne signalent jamais la fin */
      };
      dire();
    } catch (e) { termine(); }
  }
  /* phrases regroupées : un 1er morceau court (on entend Barbara tout de suite), puis des morceaux d'environ 300 caractères */
  function decouper(t, l1, l2) {
    var P = String(t).match(/[^.!?…\n]+[.!?…]*[\s\n]*/g) || [t], out = [], cur = '';
    P.forEach(function (p) { var lim = out.length ? (l2 || 300) : (l1 || 120); if (cur && (cur + p).length > lim) { out.push(cur.trim()); cur = ''; } cur += p; });
    if (cur.trim()) out.push(cur.trim());
    return out.length ? out : [t];
  }
  /* voix du serveur pour une réponse découpée : UNE seule voix pour toute la réponse (Jean-Luc, 2026-12-12).
     Le 1er morceau dit qui parle (en-tête X-Voix : eleven ou google) ; les suivants sont demandés avec cette voix-là,
     2 à la fois, avec un nouvel essai si un morceau échoue. get(i) → Promise { data, par, raison } */
  var ATTENTE_MS = 15000; /* 2026-12-13 : une phrase qui ne vient pas en 15 s → voix de secours (avant 45 s de silence) */
  function chercheur(url, morceaux, format, voixForcee) {
    var verrou = voixForcee || '', P = [], arret = false;
    var pause = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };
    var calme = function (p) { return p ? p.then(function () { /* */ }, function () { /* */ }) : Promise.resolve(); };
    var demande = function (m, voix) {
      var ctl = typeof AbortController === 'function' ? new AbortController() : null, h = ctl ? setTimeout(function () { ctl.abort(); }, ATTENTE_MS) : 0;
      var corps = { texte: m }; if (format) corps.format = format; if (voix) corps.voix = voix;
      return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-mg': '1' }, body: JSON.stringify(corps), signal: ctl ? ctl.signal : undefined })
        .then(function (r) {
          if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { var e = new Error(j.error || 'La voix ne répond pas (erreur ' + r.status + ').'); e.status = r.status; throw e; });
          var par = r.headers.get('X-Voix') || '', raison = '';
          try { raison = decodeURIComponent(r.headers.get('X-Voix-Raison') || ''); } catch (e) { /* */ }
          return (format === 'pcm' ? r.arrayBuffer() : r.blob()).then(function (d) { return { data: d, par: par, raison: raison }; });
        }, function (e) { throw new Error(e && e.name === 'AbortError' ? 'La voix n’a pas répondu à temps.' : 'La voix ne répond pas (réseau).'); })
        .then(function (x) { clearTimeout(h); return x; }, function (e) { clearTimeout(h); throw e; });
    };
    var essai = function (m, voix, reste) {
      return demande(m, voix).catch(function (e) {
        if (arret || reste <= 0 || e.status === 400 || e.status === 403 || e.status === 404) throw e;
        return pause(chercheur.pauseMs).then(function () { return essai(m, voix, reste - 1); });
      });
    };
    var get = function (i) {
      if (P[i]) return P[i];
      if (i === 0) P[0] = essai(morceaux[0], verrou, 1).then(function (x) { if (!verrou && x.par) verrou = x.par; return x; });
      else P[i] = Promise.all([get(0), calme(i >= 2 ? get(i - 2) : null)]).then(function () { if (arret) throw new Error('arrêt'); return essai(morceaux[i], verrou, 1); });
      return P[i];
    };
    return { get: get, voix: function () { return verrou; }, arreter: function () { arret = true; } };
  }
  chercheur.pauseMs = 1200;
  var tour = 0;
  /* o.url : autre adresse de voix (Barbara : /api/admin/barbara/voix = ElevenLabs, sinon Google)
     o.repli(raison) : appelé quand la réponse ne peut pas garder sa voix (petit message sous Barbara) */
  function parler(texte, puis, o) {
    o = o || {};
    stop();
    var t = String(texte || '').trim(), n = ++tour, fini = false, garde = 0;
    annuler = function () { fini = true; clearTimeout(garde); };
    var fin = function () { if (fini) return; fini = true; clearTimeout(garde); if (n === tour) annuler = null; if (n === tour) { etat.enCours = false; etat.finA = Date.now(); } if (puis) puis(); };
    /* filet qui suit la lecture (et non un délai fixe pour toute la réponse : une longue réponse n'était plus « en cours »
       alors qu'elle parlait encore, ce qui rouvrait le micro et la coupait) */
    var veille = function (ms) { clearTimeout(garde); garde = setTimeout(function () { if (n !== tour) return; annuler = null; tour++; couperSons(); etat.enCours = false; etat.finA = Date.now(); fin(); }, ms); };
    if (!t) { fin(); return; }
    etat.enCours = true;
    try { if (window.MGEcoute) window.MGEcoute.couper(); } catch (e) { /* micro coupé avant de parler (iPhone : sinon voix très faible) */ }
    var auTel = function (reste) { if (n !== tour) return; veille(Math.min(180000, 8000 + reste.length * 110)); tel(reste, fin, n); };
    (o.url ? Promise.resolve(true) : verifier()).then(function (ok) {
      if (n !== tour) return;
      if (!ok) return auTel(t);
      var signale = false;
      var signaler = function (r) { if (signale || !r || !o.repli) return; signale = true; try { o.repli(r); } catch (e) { /* */ } };
      var jouer = function (morceaux, voixForcee) {
        /* vitesse (2026-12-11) : la 1re phrase est lue pendant que les suivantes se préparent */
        var C = chercheur(o.url || '/api/voix', morceaux, '', voixForcee);
        var suivant = function (i) {
          if (n !== tour) return C.arreter();
          if (i >= morceaux.length) return fin();
          var reste = morceaux.slice(i).join(' ');
          veille(ATTENTE_MS * 2 + 5000);
          var echec = function (e) {
            if (n !== tour) return;
            C.arreter();
            var raison = (e && e.message) || 'La voix ne répond pas.';
            signaler(raison);
            /* au milieu d'une réponse en voix ElevenLabs : la suite passe en voix Google (si elle existe), sinon le téléphone */
            if (i > 0 && C.voix() === 'eleven' && !voixForcee) return jouer(morceaux.slice(i), 'google');
            auTel(reste);
          };
          C.get(i).then(function (x) {
            if (n !== tour) return;
            if (i === 0 && x.par === 'google' && x.raison) signaler(x.raison);
            var a = lecteur(), ancien = a.src, url = URL.createObjectURL(x.data), parti = false;
            enveloppe(x.data, url);
            veille(10000 + morceaux[i].length * 150);
            a.onloadedmetadata = function () { if (n === tour && isFinite(a.duration) && a.duration > 0) veille(a.duration * 1000 + 6000); };
            a.src = url; if (ancien && ancien.indexOf('blob:') === 0) { URL.revokeObjectURL(ancien); delete envs[ancien]; }
            a.onended = function () { if (parti) return; parti = true; suivant(i + 1); };
            a.onerror = function () { if (parti) return; parti = true; echec(new Error('Le son n’a pas pu être lu.')); };
            var p = a.play(); if (p && p.catch) p.catch(function () { if (parti) return; parti = true; auTel(reste); });
          }, echec);
        };
        suivant(0);
      };
      jouer(decouper(t));
    });
  }
  window.MGVoix = { mots: {}, chercheur: chercheur, decouper: decouper, tel: tel, niveau: niveau, parler: parler, stop: stop, debloquer: debloquer, femme: femme, verifier: verifier, etat: etat, ecouteDispo: function () { return verifier().then(function () { return ecoute; }); } };
})();
