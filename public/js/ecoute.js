/* Écoute « mains libres » (Jean-Luc, 2026-12-06 : parler au back-office sans toucher l'écran à chaque phrase).
   Sur iPhone, la reconnaissance vocale du navigateur ne marche pas depuis l'icône d'écran d'accueil :
   on prend donc le son du micro (getUserMedia, qui marche), on repère quand la personne parle puis se tait,
   et on envoie chaque phrase au serveur, qui la fait écrire par Google (Cloud Speech-to-Text, server/voix.js).
   Le micro n'écoute pas pendant que l'application parle (MGVoix.etat), pour ne pas s'entendre elle-même.
   window.MGEcoute = { dispo(), demarrer({ texte(t), etat(e, msg) }), arreter(), actif } */
(function () {
  'use strict';
  if (window.MGEcoute) return;
  var CIBLE = 16000;          /* Google : 16 kHz, 16 bits */
  var SILENCE_MS = 1100;      /* fin de phrase après ce silence */
  var MIN_MS = 450;           /* plus court = bruit */
  var MAX_MS = 45000;         /* Google (requête courte) : 60 s au plus */
  var APRES_VOIX_MS = 600;    /* on attend un peu après que l'application a fini de parler */
  var S = null;

  function voixParle() { var v = window.MGVoix && window.MGVoix.etat; return !!(v && (v.enCours || Date.now() - v.finA < APRES_VOIX_MS)); }

  function versPcm16(morceaux, taux) {
    var n = 0, i, j; for (i = 0; i < morceaux.length; i++) n += morceaux[i].length;
    var tout = new Float32Array(n), o = 0; for (i = 0; i < morceaux.length; i++) { tout.set(morceaux[i], o); o += morceaux[i].length; }
    var k = taux / CIBLE, m = Math.floor(n / k), out = new Int16Array(m);
    for (i = 0; i < m; i++) {
      var a = Math.floor(i * k), b = Math.min(n, Math.floor((i + 1) * k)), s = 0, c = 0;
      for (j = a; j < b; j++) { s += tout[j]; c++; }
      var v = c ? s / c : 0; v = Math.max(-1, Math.min(1, v));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  }

  function envoyer(pcm) {
    var st = S; if (!st) return;
    st.file = st.file.then(function () {
      if (S !== st) return;
      st.etat('ecrit');
      return fetch('/api/ecoute', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'x-mg': '1' }, body: pcm.buffer })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || 'Je n’ai pas pu écrire la phrase.'); return d; }); })
        .then(function (d) { if (S !== st) return; st.erreurs = 0; st.etat('ecoute'); var t = String(d.texte || '').trim(); if (t) st.texte(t); else st.etat('ecoute', 'Je n’ai pas compris, répétez.'); })
        .catch(function (e) { if (S !== st) return; st.erreurs++; st.etat('erreur', e.message); if (st.erreurs >= 3) pause(st, 'Trois erreurs de suite : touchez pour reprendre.'); });
    });
  }

  /* iPhone : tant que le micro est ouvert, le téléphone passe en mode « appel » et la voix de l'application
     devient presque inaudible (Jean-Luc, 2026-12-06). On COUPE donc le micro pendant que l'application parle
     et on le rouvre juste après. */
  function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* iOS 16.4+ seulement */ } }

  function couperMicro(st) {
    st = st || S; if (!st || !st.flux) return;
    try { st.proc && (st.proc.onaudioprocess = null); st.proc && st.proc.disconnect(); st.src && st.src.disconnect(); } catch (e) { /* */ }
    try { st.flux.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* */ }
    st.flux = null; st.src = null; st.proc = null;
    session('playback');
  }

  function ouvrirMicro(st) {
    if (!st || st.flux || st.ouverture) return Promise.resolve(!!(st && st.flux));
    st.ouverture = true;
    session('play-and-record');
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (flux) {
      st.ouverture = false;
      if (S !== st || voixParle()) { flux.getTracks().forEach(function (t) { t.stop(); }); if (S === st) session('playback'); return S === st; }
      var ctx = st.ctx; try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* */ }
      st.flux = flux; st.ouvert1 = true; st.echecs = 0;
      var src = ctx.createMediaStreamSource(flux), proc = ctx.createScriptProcessor(4096, 1, 1);
      var taux = ctx.sampleRate, msBloc = 4096 / taux * 1000;
      var parle = false, morceaux = [], avant = [], dureeParle = 0, silence = 0;
      proc.onaudioprocess = function (ev) {
        if (S !== st || st.proc !== proc) return;
        var d = ev.inputBuffer.getChannelData(0), x = new Float32Array(d), s = 0;
        for (var i = 0; i < x.length; i++) s += x[i] * x[i];
        var rms = Math.sqrt(s / x.length);
        if (voixParle()) { parle = false; morceaux = []; avant = []; return; }
        var seuil = Math.max(0.015, st.bruit * 3);
        if (!parle) {
          st.bruit = st.bruit * 0.95 + Math.min(rms, 0.05) * 0.05;
          avant.push(x); if (avant.length > 3) avant.shift();
          if (rms > seuil) { parle = true; morceaux = avant.slice(); avant = []; dureeParle = 0; silence = 0; st.etat('entend'); }
          return;
        }
        morceaux.push(x); dureeParle += msBloc;
        if (rms > seuil * 0.7) silence = 0; else silence += msBloc;
        if (silence >= (st.silence || SILENCE_MS) || dureeParle >= MAX_MS) {
          parle = false;
          var bloc = morceaux; morceaux = [];
          if (dureeParle - silence >= MIN_MS) envoyer(versPcm16(bloc, taux)); else st.etat('ecoute');
        }
      };
      src.connect(proc); proc.connect(ctx.destination);
      st.src = src; st.proc = proc;
      st.etat('ecoute');
      return true;
    }).catch(function () {
      st.ouverture = false;
      if (S !== st) return false;
      /* première ouverture refusée : micro bloqué ; ensuite (iPhone, micro rouvert sans appui) : on réessaie, puis on se met en pause */
      if (!st.ouvert1) { st.etat('erreur', 'Le micro est bloqué : autorisez-le dans les réglages du téléphone (Safari › Micro).'); arreter(); return false; }
      st.echecs = (st.echecs || 0) + 1;
      if (st.echecs >= 3) pause(st, 'Touchez ici pour reprendre l’écoute.');
      return false;
    });
  }

  function demarrer(o) {
    o = o || {};
    if (S) arreter();
    var st = { texte: o.texte || function () {}, etat: o.etat || function () {}, silence: o.silence > 0 ? o.silence : 0, file: Promise.resolve(), erreurs: 0, bruit: 0.01 };
    S = st;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { st.etat('erreur', 'Ce téléphone ne permet pas l’écoute continue.'); S = null; return Promise.resolve(false); }
    st.ctx = new AC();
    try { st.ctx.resume(); } catch (e) { /* créé pendant l'appui : il a le droit de démarrer */ }
    /* l'application parle → micro coupé (son normal) ; elle a fini → micro rouvert */
    st.veille = setInterval(function () {
      if (S !== st) return;
      if (voixParle()) { if (st.flux) { couperMicro(st); st.etat('parle'); } }
      else if (!st.flux && !st.ouverture && !st.pause && Date.now() - (st.essaiA || 0) > 700) { st.essaiA = Date.now(); ouvrirMicro(st); }
    }, 150);
    return ouvrirMicro(st);
  }

  /* ⏸ pause : micro coupé, la conversation reste ; reprendre() doit être appelé pendant un appui (iPhone) */
  function pause(st, msg) { st = st || S; if (!st) return; st.pause = true; couperMicro(st); st.etat('pause', msg || ''); }
  function reprendre() { var st = S; if (!st) return Promise.resolve(false); st.pause = false; st.echecs = 0; st.erreurs = 0; try { if (st.ctx.state === 'suspended') st.ctx.resume(); } catch (e) { /* */ } return ouvrirMicro(st); }

  function arreter() {
    var st = S; S = null; if (!st) return;
    clearInterval(st.veille);
    couperMicro(st);
    try { st.ctx && st.ctx.close(); } catch (e) { /* */ }
    session('auto');
    st.etat('arret');
  }

  /* mots de commande dits à la fin d'une phrase : « question suivante », « valider »… */
  var normer = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, ' ').replace(/[.,!?;:]/g, ' ').replace(/\s+/g, ' ').trim(); };
  /* mots choisis par Jean-Luc (Mon entreprise › Voix de l'application), essayés avant les mots prévus */
  var perso = function (cmd) { var m = (window.MGVoix && window.MGVoix.mots) || {}; return (Array.isArray(m[cmd]) ? m[cmd] : []).map(normer).filter(Boolean).map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }); };
  var BASE = {
    arret: 'arrete(?:r)? (?:la )?conversation|fin de (?:la )?conversation|stop conversation|arrete d ecouter|arrete l ecoute',
    /* « terminé » seul (Jean-Luc 2026-12-07 : il le disait, rien ne partait, il répétait 3 fois) ; Google l'écrit aussi « terminer », « termine » */
    suivant: 'question suivante|phrase suivante|passe a la suite|c est tout|c est fini|j ai fini|(?:j ai |c est )?termine[erz]?|terminee|fini|voila c est tout|fin de (?:la )?phrase',
    valider: 'valide[rz]?|enregistre[rz]?|c est bon|c est correct|oui enregistre[rz]?|confirme[rz]?',
    precedent: 'question precedente|retour en arriere',
    annuler: 'annule[rz]?|efface[rz]?(?: tout)?|recommence[rz]?',
  };
  var DIT = { suivant: 'terminé', valider: 'valider', annuler: 'annule', arret: 'arrête la conversation' };
  /* mot à afficher dans l'aide : le premier choisi par Jean-Luc, sinon celui prévu */
  function motDe(cmd) { var m = (window.MGVoix && window.MGVoix.mots) || {}; return (Array.isArray(m[cmd]) && m[cmd][0]) || DIT[cmd] || ''; }
  function commande(t) {
    var n = normer(t);
    var R = ['arret', 'suivant', 'valider', 'precedent', 'annuler'].map(function (c) { var p = perso(c); return [c, new RegExp('(?:^| )(' + (p.length ? p.join('|') + '|' : '') + BASE[c] + ')$')]; });
    for (var i = 0; i < R.length; i++) {
      var m = R[i][1].exec(n);
      if (m) {
        /* reste de la phrase, dans sa forme d'origine : on retire autant de mots que la commande en compte */
        var mots = String(t).trim().replace(/[.,!?;:]+$/, '').replace(/(['’])/g, '$1 ').split(/\s+/), k = m[1].split(' ').length;
        return { cmd: R[i][0], reste: mots.slice(0, Math.max(0, mots.length - k)).join(' ').replace(/(['’]) /g, '$1').replace(/[\s,.;:!?-]+$/, '') };
      }
    }
    return { cmd: '', reste: String(t).trim() };
  }

  window.MGEcoute = {
    couper: function () { if (S) couperMicro(S); },
    pause: function () { pause(S, 'Touchez ici pour reprendre l’écoute.'); }, reprendre: reprendre,
    get enPause() { return !!(S && S.pause); },
    motDe: motDe,
    dispo: function () { return window.MGVoix ? window.MGVoix.ecouteDispo() : Promise.resolve(false); },
    demarrer: demarrer, arreter: arreter, commande: commande,
    get actif() { return !!S; },
  };
})();
