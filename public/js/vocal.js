/* Assistant vocal de démonstration (Jean-Luc, 2026-12-03) : un micro 🎤 que seul Jean-Luc voit.
   Il s'active sur un appareil avec le code secret (Back-office › Mon entreprise › Assistant vocal), en ouvrant une page
   avec ?vocal ou en appuyant 1 seconde sur le grand titre de la page Plateaux repas ; connecté au back-office, sans code.
   La phrase dictée (reconnaissance vocale du navigateur) part au serveur (/api/vocal) : l'IA la traduit en actions
   (filtres, fiche, panier) exécutées ici. Jamais de paiement à la voix : on s'arrête au récapitulatif « Ma sélection ». */
(() => {
  'use strict';
  const K = 'mg_vocal', SUITE = 'mg_vocal_suite', HIST = 'mg_vocal_hist';
  const lire = (k, d, s = localStorage) => { try { const v = s.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const ecrire = (k, v, s = localStorage) => { try { v == null ? s.removeItem(k) : s.setItem(k, JSON.stringify(v)); } catch { /* navigation privée */ } };
  const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = t => String(t ?? '').replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]);

  let style = false;
  const css = () => {
    if (style) return; style = true;
    const s = document.createElement('style');
    s.textContent = `
.mv-btn{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(84px + env(safe-area-inset-bottom));z-index:60;width:58px;height:58px;border-radius:50%;border:2px solid #c9a46a;background:#1d3b2f;color:#fff;font-size:26px;line-height:1;cursor:pointer;box-shadow:0 10px 26px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.mv-btn:active{transform:scale(.95)}
.mv-btn.ecoute{background:#b3261e;border-color:#fff;animation:mvp 1.1s ease-in-out infinite}
.mv-btn.pense{background:#2b5242}
@keyframes mvp{0%,100%{box-shadow:0 0 0 0 rgba(179,38,30,.55)}50%{box-shadow:0 0 0 16px rgba(179,38,30,0)}}
.mv-bulle{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(152px + env(safe-area-inset-bottom));z-index:60;width:min(340px,calc(100vw - 32px));background:#fffdf9;color:#1b211e;border:1.5px solid #c9a46a;border-radius:16px;box-shadow:0 14px 34px rgba(0,0,0,.22);padding:12px 14px;font:400 15px/1.45 'Jost',system-ui,sans-serif}
.mv-bulle[hidden]{display:none}
.mv-dit{color:#5d6661;font-style:italic;margin:0 0 6px;min-height:1.2em}
.mv-rep{margin:0;font-weight:500;color:#1d3b2f}
.mv-l{display:flex;gap:6px;margin-top:10px}
.mv-l input{flex:1;min-width:0;font:inherit;padding:8px 10px;border:1.5px solid #e3ddd2;border-radius:10px;background:#fff;color:#1b211e}
.mv-l button,.mv-x{font:500 14px/1 'Jost',system-ui,sans-serif;border-radius:10px;border:0;background:#1d3b2f;color:#fff;padding:9px 12px;cursor:pointer}
.mv-x{position:absolute;top:6px;right:6px;background:transparent;color:#5d6661;font-size:18px;padding:4px 8px}
.mv-code h3{font:500 17px/1.3 'Jost',system-ui,sans-serif;margin:0 0 4px;color:#1d3b2f}
.mv-code p{margin:0;color:#5d6661;font-size:14px}
.mv-err{color:#b3261e!important;margin-top:6px!important}`;
    document.head.appendChild(s);
  };

  /* ---------- bulle (réponse, saisie au clavier, code) ---------- */
  let bulle, btn, tBulle;
  const fermer = () => { if (bulle) bulle.hidden = true; };
  const montrerBulle = (html, { garder = false } = {}) => {
    css();
    if (!bulle) {
      bulle = document.createElement('div'); bulle.className = 'mv-bulle'; bulle.setAttribute('role', 'status'); bulle.setAttribute('aria-live', 'polite');
      document.body.appendChild(bulle);
    }
    bulle.innerHTML = '<button type="button" class="mv-x" aria-label="Fermer">×</button>' + html;
    bulle.querySelector('.mv-x').onclick = fermer;
    bulle.hidden = false;
    clearTimeout(tBulle); if (!garder) tBulle = setTimeout(fermer, 9000);
  };

  /* ---------- déverrouillage ---------- */
  const acces = () => lire(K, null);
  const demanderCode = () => {
    montrerBulle(`<form class="mv-code"><h3>🎤 Assistant vocal</h3><p>Réservé à l’équipe Magnolia : tapez votre code.</p>
      <div class="mv-l"><input name="c" type="password" inputmode="numeric" autocomplete="off" placeholder="Code" aria-label="Code" maxlength="8"><button>Valider</button></div><p class="mv-err" hidden></p></form>`, { garder: true });
    const f = bulle.querySelector('form'), err = f.querySelector('.mv-err');
    setTimeout(() => f.c.focus(), 50);
    f.onsubmit = async e => {
      e.preventDefault();
      const code = f.c.value.replace(/\s/g, '');
      try {
        const r = await fetch('/api/vocal/code', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify({ code }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { err.textContent = j.error || 'Code incorrect.'; err.hidden = false; return; }
        ecrire(K, j.equipe ? { equipe: true } : { code });
        afficherMicro();
        montrerBulle('<p class="mv-rep">C’est activé sur cet appareil. Touchez le micro et parlez.</p><p class="mv-dit">Ex. : « une paëlla party pour 40 », « un cocktail français », « ajoute 4 plateaux Maharani ».</p>');
      } catch { err.textContent = 'Pas de connexion. Réessayez.'; err.hidden = false; }
    };
  };

  /* ---------- exécution des actions ---------- */
  const panier = () => lire('mg_sel', []);
  const badge = () => { const n = panier().length; document.querySelectorAll('[data-sel-count]').forEach(b => { b.textContent = n; b.hidden = !n; }); };
  const ANCRES = { plateaux: '#prestations', coffrets: '#coffrets-a-partager', zone: '#zone-de-livraison', avis: '#avis', questions: '#questions' };
  const surPlateaux = () => /^\/plateaux-repas\/?$/.test(location.pathname);
  let enQuestion = false; /* la dernière réponse est une question de précision : elle reste affichée sur la page suivante */
  const allerA = (url, reste, reponse) => { ecrire(SUITE, { actions: reste, reponse, question: enQuestion, t: Date.now() }, sessionStorage); location.href = url; return true; };
  const defiler = sel => { const el = document.querySelector(sel); if (!el) return false; el.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'start' }); return true; };

  /* renvoie true si la page change (le reste des actions continue sur la nouvelle page) */
  function executer(actions, reponse) {
    let panierChange = false;
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i], reste = actions.slice(i + 1);
      if (a.type === 'ajouter') {
        const l = panier(), cote = window.MGSelCote;
        /* plateaux repas et carte événementielle : jamais dans la même sélection (Jean-Luc, 2026-12-08) */
        if (cote && l.length && l.some(x => cote(x) !== cote(a.ligne || {}))) { montrerBulle('<p class="mv-rep">Votre sélection contient déjà des prestations de notre carte événementielle. Les plateaux repas se commandent à part : envoyez d’abord cette demande, ou videz votre sélection.</p>', { garder: true }); continue; }
        l.push({ variante: '', choix: {}, supCents: 0, supplements: [], resume: '', note: '', personnel: null, pack: null, lieu: false, ...a.ligne, qte: a.qte, key: Date.now().toString(36) + Math.random().toString(36).slice(2, 5) });
        ecrire('mg_sel', l); badge(); panierChange = true;
      } else if (a.type === 'retirer') { ecrire('mg_sel', panier().filter(x => x.slug !== a.slug)); badge(); panierChange = true; }
      else if (a.type === 'vider') { ecrire('mg_sel', []); badge(); panierChange = true; }
      else if (a.type === 'filtrer' || a.type === 'montrer') {
        if (!surPlateaux() || !window.MGFiltres) return allerA('/plateaux-repas', actions.slice(i), reponse);
        if (a.type === 'filtrer') window.MGFiltres.filtrer(a.filtres); else window.MGFiltres.montrer(a.slugs);
      } else if (a.type === 'ouvrir') { if (location.pathname !== a.href) return allerA(a.href, reste, reponse); }
      else if (a.type === 'panier' || a.type === 'commander') {
        if (location.pathname !== '/ma-selection' || panierChange) return allerA('/ma-selection', a.type === 'commander' ? [{ type: 'formulaire' }, ...reste] : reste, reponse);
        if (a.type === 'commander') defiler('[data-demande]');
      } else if (a.type === 'formulaire') defiler('[data-demande]');
      /* « Demander un devis » (Jean-Luc, 2026-12-13 : si l'assistant ne sait vraiment pas, le client remplit la demande) */
      else if (a.type === 'devis') {
        const b = document.querySelector('[data-conseil-ouvrir]');
        if (b) b.click(); else return allerA('/#demander-un-devis', reste, reponse);
      }
      else if (a.type === 'aller') {
        if (a.cible === 'haut') scrollTo({ top: 0, behavior: reduit ? 'auto' : 'smooth' });
        else if (a.cible === 'accueil') { if (location.pathname !== '/') return allerA('/', reste, reponse); }
        else if (a.cible === 'page-plateaux') { if (!surPlateaux()) return allerA('/plateaux-repas', reste, reponse); scrollTo({ top: 0, behavior: reduit ? 'auto' : 'smooth' }); }
        else if (ANCRES[a.cible] && !defiler(ANCRES[a.cible])) return allerA('/plateaux-repas' + ANCRES[a.cible], reste, reponse);
      }
    }
    /* sur « Ma sélection », la liste est dessinée au chargement : on la recharge pour montrer le panier à jour */
    if (panierChange && location.pathname === '/ma-selection') return allerA('/ma-selection', [], reponse);
    return false;
  }

  /* ---------- voix ---------- */
  const voixFr = () => { try { const v = speechSynthesis.getVoices().filter(x => /^fr/i.test(x.lang)); return v.find(x => /fr-FR/i.test(x.lang) && /Amélie|Thomas|Audrey|Google/i.test(x.name)) || v.find(x => /fr-FR/i.test(x.lang)) || v[0] || null; } catch { return null; } };
  const parler = (texte, puis) => {
    let fini = false; const fin = () => { if (!fini) { fini = true; puis && puis(); } };
    /* voix commune (public/js/voix.js) : voix de femme Google si la clé est posée, sinon celle du téléphone */
    if (window.MGVoix && texte) { window.MGVoix.parler(texte, fin); setTimeout(fin, Math.min(15000, 4000 + texte.length * 90)); return; }
    try {
      if (!('speechSynthesis' in window) || !texte) return fin();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(texte); u.lang = 'fr-FR'; u.rate = 1.05; const v = voixFr(); if (v) u.voice = v;
      u.onend = fin; u.onerror = fin;
      speechSynthesis.speak(u);
      setTimeout(fin, Math.min(6000, 900 + texte.length * 70)); /* filet : on ne reste jamais bloqué si la voix ne répond pas */
    } catch { fin(); }
  };
  /* iPhone : la synthèse vocale doit être « réveillée » pendant un geste de l'utilisateur */
  const reveillerVoix = () => { try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch { /* */ } };

  /* ---------- envoi de la phrase ---------- */
  let occupe = false;
  async function envoyer(phrase) {
    phrase = String(phrase || '').trim();
    if (!phrase) { montrerBulle('<p class="mv-rep">Je n’ai rien entendu. Touchez le micro et parlez.</p>' + saisieHtml()); lierSaisie(); return; }
    occupe = true; btn.classList.add('pense'); btn.textContent = '…';
    montrerBulle(`<p class="mv-dit">« ${esc(phrase)} »</p><p class="mv-rep">Un instant…</p>`, { garder: true });
    try {
      const A = acces() || {};
      /* la conversation récente (onglet en cours) : le client peut répondre à une question de précision */
      const hist = (lire(HIST, [], sessionStorage) || []).filter(x => Date.now() - (x.t || 0) < 10 * 60e3).slice(-4);
      const r = await fetch('/api/vocal', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1', ...(A.code ? { 'x-vocal': A.code } : {}) },
        body: JSON.stringify({ phrase, page: location.pathname, panier: panier().map(l => ({ slug: l.slug, qte: l.qte })), historique: hist.map(x => ({ d: x.d, r: x.r })) }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 403 && j.code) { ecrire(K, null); retirerMicro(); demanderCode(); return; }
      if (!r.ok) { montrerBulle(`<p class="mv-dit">« ${esc(phrase)} »</p><p class="mv-rep">${esc(j.error || 'Petit souci : réessayez.')}</p>`); return; }
      enQuestion = !!j.question;
      ecrire(HIST, [...hist, { d: phrase, r: j.reponse, t: Date.now() }].slice(-4), sessionStorage);
      /* question de précision : la bulle reste ouverte, le client répond au micro ou au clavier */
      if (j.question) { montrerBulle(`<p class="mv-dit">« ${esc(phrase)} »</p><p class="mv-rep">${esc(j.reponse)}</p><p class="mv-dit" style="margin:8px 0 0">Touchez le micro pour répondre, ou écrivez :</p>` + saisieHtml(), { garder: true }); lierSaisie(); }
      else montrerBulle(`<p class="mv-dit">« ${esc(phrase)} »</p><p class="mv-rep">${esc(j.reponse)}</p>`);
      /* on garde la réponse pour la page suivante, on parle, puis on agit (la voix serait coupée par un changement de page) */
      const actions = j.actions || [];
      const change = actions.some(a => ['ouvrir', 'panier', 'commander', 'filtrer', 'montrer', 'aller', 'devis'].includes(a.type));
      if (change) parler(j.reponse, () => executer(actions, j.reponse));
      else { executer(actions, j.reponse); parler(j.reponse); }
    } catch { montrerBulle('<p class="mv-rep">Pas de connexion : réessayez.</p>'); }
    finally { occupe = false; btn.classList.remove('pense'); btn.textContent = '🎤'; }
  }

  const saisieHtml = () => '<form class="mv-l mv-saisie"><input name="t" placeholder="Ou écrivez : une paëlla pour 40" aria-label="Votre demande" autocomplete="off"><button>OK</button></form><p class="mv-dit" style="margin:8px 0 0;font-size:13px"><a href="#" class="mv-off">Retirer le micro de cet appareil</a></p>';
  const lierSaisie = () => {
    const f = bulle && bulle.querySelector('.mv-saisie'); if (f) f.onsubmit = e => { e.preventDefault(); envoyer(f.t.value); };
    const o = bulle && bulle.querySelector('.mv-off'); if (o) o.onclick = e => { e.preventDefault(); ecrire(K, null); ecrire('mg_vocal_off', 1); retirerMicro(); montrerBulle('<p class="mv-rep">Micro retiré de cet appareil. Pour le remettre : ajoutez ?vocal à l’adresse.</p>'); };
  };

  let reco = null;
  function ecouter() {
    if (occupe) return;
    reveillerVoix();
    if (reco) { try { reco.stop(); } catch { /* */ } return; }
    if (!Reco) { montrerBulle('<p class="mv-rep">La dictée n’est pas disponible dans ce navigateur (utilisez Safari ou Chrome).</p>' + saisieHtml(), { garder: true }); lierSaisie(); return; }
    let texte = '';
    const r = new Reco(); reco = r;
    r.lang = 'fr-FR'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    btn.classList.add('ecoute');
    montrerBulle('<p class="mv-dit">Je vous écoute…</p>', { garder: true });
    r.onresult = e => { texte = [...e.results].map(x => x[0].transcript).join(' '); const d = bulle.querySelector('.mv-dit'); if (d) d.textContent = '« ' + texte + ' »'; };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { montrerBulle('<p class="mv-rep">Le micro est refusé : autorisez-le dans les réglages du navigateur, ou écrivez votre demande.</p>' + saisieHtml(), { garder: true }); lierSaisie(); texte = null; }
    };
    r.onend = () => { reco = null; btn.classList.remove('ecoute'); if (texte !== null) envoyer(texte); };
    try { r.start(); } catch { reco = null; btn.classList.remove('ecoute'); }
  }

  function afficherMicro() {
    if (btn) return;
    css();
    btn = document.createElement('button'); btn.type = 'button'; btn.className = 'mv-btn'; btn.textContent = '🎤';
    btn.setAttribute('aria-label', 'Assistant vocal');
    /* appui long sur le micro : saisie au clavier (pratique si la salle est bruyante) */
    let t = 0; btn.addEventListener('pointerdown', () => { t = setTimeout(() => { t = -1; montrerBulle('<p class="mv-dit">Écrivez votre demande :</p>' + saisieHtml(), { garder: true }); lierSaisie(); bulle.querySelector('input').focus(); }, 700); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, () => { if (t > 0) clearTimeout(t); }));
    btn.addEventListener('click', () => { if (t === -1) { t = 0; return; } ecouter(); });
    document.body.appendChild(btn);
  }
  function retirerMicro() { if (btn) { btn.remove(); btn = null; } }

  /* ---------- démarrage ---------- */
  const go = async () => {
    const pv = new URLSearchParams(location.search).get('vocal');
    /* ?vocal=off : retire le micro de cet appareil (même connecté au back-office), jusqu'au prochain ?vocal */
    if (pv === 'off') { ecrire(K, null); ecrire('mg_vocal_off', 1); montrerBulle('<p class="mv-rep">Micro retiré de cet appareil.</p>'); return; }
    const vocalUrl = pv !== null;
    if (vocalUrl) ecrire('mg_vocal_off', null);
    if (acces()) afficherMicro();
    else {
      let equipe = false;
      if (vocalUrl || (localStorage.getItem('mg_vocal_equipe') === '1' && !lire('mg_vocal_off', null))) {
        try { const s = await fetch('/api/session', { headers: { 'x-mg': '1' } }).then(r => r.json()); equipe = !!s.connecte; } catch { /* */ }
        if (equipe) { ecrire(K, { equipe: true }); afficherMicro(); }
      }
      if (!equipe && vocalUrl) demanderCode();
      /* entrée discrète : appui d'une seconde sur le grand titre de la page Plateaux repas */
      const h1 = surPlateaux() && document.querySelector('.page-lpp h1');
      if (h1 && !equipe) {
        let t = 0;
        h1.addEventListener('pointerdown', () => { clearTimeout(t); t = setTimeout(() => { if (!acces()) demanderCode(); }, 1000); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => h1.addEventListener(ev, () => clearTimeout(t)));
      }
    }
    /* suite d'une commande vocale commencée sur la page précédente */
    const suite = lire(SUITE, null, sessionStorage);
    if (suite) {
      ecrire(SUITE, null, sessionStorage);
      if (Date.now() - (suite.t || 0) < 60e3) {
        if (suite.reponse && acces() && suite.question) { montrerBulle(`<p class="mv-rep">${esc(suite.reponse)}</p><p class="mv-dit" style="margin:8px 0 0">Touchez le micro pour répondre, ou écrivez :</p>` + saisieHtml(), { garder: true }); lierSaisie(); }
        else if (suite.reponse && acces()) montrerBulle(`<p class="mv-rep">${esc(suite.reponse)}</p>`);
        setTimeout(() => executer(suite.actions || [], suite.reponse), 350);
      }
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
