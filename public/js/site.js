/* Magnolia Traiteur : petits comportements du site (aucune dépendance). */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const MG = window.MG || {};
  const T = MG.tarifs || {};
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* « au 07… » cliquable, numéro repris de l'en-tête : on invite le client à nous contacter (Jean-Luc, 2027-01-02) */
  const auTel = () => { const a = $('.top-tel'), t = a?.textContent.trim(); return t ? ` au <a href="${esc(a.getAttribute('href'))}"><b>${esc(t)}</b></a>` : ''; };
  /* formules de buffet : nom sur une ligne, formule en dessous, sans tiret (copie de server/util.js coupeTitre) */
  /* taille d'une portion, ajoutée au nom partout (Jean-Luc, 2026-11-24) — copie de server/util.js PORTIONS */
  const PORTIONS = [[/^a?c+ras?\b/i, '1 portion = 4 accras'], [/^boudins?\b/i, '1 portion = 1 boudin']];
  const avecPortion = t => { t = String(t ?? ''); const x = PORTIONS.find(([re]) => re.test(t)); if (!x || t.includes(x[1])) return t; const i = t.indexOf(' : '); return i > 0 ? `${t.slice(0, i)} (${x[1]})${t.slice(i)}` : `${t} (${x[1]})`; };
  const titreHtml = t => { t = avecPortion(t); const m = /^((?:Buffets?|Escale|Festin|Apéro|Palais|Balade|Banquet|Voyage|Délices|Nuit|Mezzés|Escapade|Jardins|Table(?= du Cèdre)|Splendeurs|Trattoria|Bella(?= Italia)|Maquis|Soleil(?= de Dakar)|Le(?= Grand Baobab)|Festa|Menu(?= (?:Bistrot|Gourmet|Prestige|Excellence) )|(?:(?:Petit|Grand) )?[Cc]ocktail(?=\s.*\s[—·–-]\s+\d+ pièces))\s[^—·()]+?)\s+[—·–-]\s+(\S.*)$/u.exec(String(t ?? '').trim()); return m ? `${esc(m[1])}<span class="formule">${esc(m[2].charAt(0).toUpperCase() + m[2].slice(1))}</span>` : esc(t); };
  const euros = c => c == null ? 'Sur devis' : (Math.round(c) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ /g, ' ') + ' €';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* navigation privée */ } },
  };
  /* Prénom et Nom en deux cases (Jean-Luc, 2026-12-08) : la case cachée « nom » reçoit « Prénom NOM » pour le serveur.
     Les anciens « Prénom NOM » gardés (mg_contact, panier repris) sont recoupés dans les deux cases. */
  const majPrenom = w => w.toLocaleLowerCase('fr-FR').replace(/(^|[-'’\s])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('fr-FR'));
  const toutMaj = x => /\p{L}{2}/u.test(x) && x === x.toLocaleUpperCase('fr-FR') && x !== x.toLocaleLowerCase('fr-FR');
  const decoupeNom = n => { const w = String(n || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean); if (w.length < 2) return { prenom: w[0] || '', nom: '' }; let i = w.findIndex((x, k) => k >= 1 && toutMaj(x)); if (i < 1) i = 1; return { prenom: w.slice(0, i).join(' '), nom: w.slice(i).join(' ') }; };
  const prenomDe = n => decoupeNom(n).prenom;
  const caseNom = f => f && f.querySelector('input[type=hidden][name=nom]');
  const casesVersNom = f => { const h = caseNom(f); if (!h || !f.prenom || !f.nomFamille) return; const p = f.prenom.value.replace(/\s+/g, ' ').trim(), n = f.nomFamille.value.replace(/\s+/g, ' ').trim(); h.value = [p && majPrenom(p), n && n.toLocaleUpperCase('fr-FR')].filter(Boolean).join(' '); };
  const nomVersCases = f => { const h = caseNom(f); if (!h || !h.value || !f.prenom || f.prenom.value || f.nomFamille.value) return; const d = decoupeNom(h.value); f.prenom.value = d.prenom; f.nomFamille.value = d.nom; };
  document.addEventListener('input', e => { if (e.target.matches?.('[data-nom2]')) casesVersNom(e.target.form); });
  document.addEventListener('change', e => { if (e.target.matches?.('[data-nom2]')) casesVersNom(e.target.form); });
  document.addEventListener('submit', e => casesVersNom(e.target), true);
  /* ---------- offres promo (Back-office > CRM > Offre promo) : même calcul que server/promos.js « calculer » ---------- */
  const PROMOS = (MG.promos || []);
  const promoVise = (p, l) => !l.lieu && l.prixCents != null && (p.tout ? !(p.sauf || []).includes(l.slug) : (p.slugs || []).includes(l.slug));
  const promoBase = l => l.prixCents == null ? 0 : (l.prixCents + (l.supCents || 0)) * (+l.qte || 0) + (l.supplements || []).reduce((s, x) => s + x.n * x.puCents, 0);
  const promoApres = (l, pct) => Math.round((l.prixCents + (l.supCents || 0)) * (1 - pct / 100)) * (+l.qte || 0) + (l.supplements || []).reduce((s, x) => s + x.n * Math.round(x.puCents * (1 - pct / 100)), 0);
  /* PROMOTIONS NON CUMULABLES (Jean-Luc 2026-12-17) : une seule offre promo, la plus avantageuse (même calcul que server/promos.js) */
  function promoCalc(lignes) {
    const assiette = p => lignes.reduce((s, l) => s + (promoVise(p, l) ? promoBase(l) : 0), 0);
    const ok = p => !p.minCents || assiette(p) >= p.minCents;
    const seule = p => {
      if (p.type === 'pct') {
        const parLigne = lignes.map(l => { if (!promoVise(p, l)) return null; const r = promoBase(l) - promoApres(l, p.valeur); return r > 0 ? { p, pct: p.valeur, remiseCents: r } : null; });
        return { lignes: parLigne, montants: [], totalCents: parLigne.reduce((s, x) => s + (x?.remiseCents || 0), 0) };
      }
      const cents = Math.min(p.valeur, assiette(p)), m = cents > 0 ? [{ p, cents }] : [];
      return { lignes: lignes.map(() => null), montants: m, totalCents: cents > 0 ? cents : 0 };
    };
    let best = { lignes: lignes.map(() => null), montants: [], totalCents: 0 };
    for (const p of PROMOS.filter(p => (p.type === 'pct' || p.type === 'eur') && ok(p))) { const r = seule(p); if (r.totalCents > best.totalCents) best = r; }
    /* offres pas encore atteintes (minimum de commande) : pour dire au client combien il manque */
    const manque = PROMOS.filter(p => p.minCents && !ok(p) && lignes.some(l => promoVise(p, l))).map(p => ({ p, cents: p.minCents - assiette(p) }));
    return { ...best, manque };
  }
  const promoVide = pc => ({ lignes: pc.lignes.map(() => null), montants: [], manque: pc.manque, totalCents: 0 });
  const toast = (msg, lien) => {
    const t = $('[data-toast]'); if (!t) return;
    t.innerHTML = esc(msg) + (lien ? ` <a href="${lien[1]}">${esc(lien[0])}</a>` : '');
    t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 4200);
  };
  /* ---------- offre reçue par e-mail (Relance anniversaire : lien /a/<code> → /?offre=<code>) ----------
     l'offre est gardée (mg_reprise, même place que le remarketing) et s'applique toute seule dans « Ma sélection » ;
     un bandeau doré la rappelle sur toutes les pages tant qu'elle est valable et que le visiteur ne l'a pas fermé. */
  (() => {
    const code = new URLSearchParams(location.search).get('offre');
    const montrer = () => {
      const r = store.get('mg_reprise', null), o = r?.offre;
      if (!o || !o.anniversaire || Date.parse(o.jusquau) < Date.now() || store.get('mg_offre_vue', '') === r.code || /^\/ma-selection/.test(location.pathname)) return;
      const b = document.createElement('div');
      b.className = 'offre-anniv'; b.setAttribute('role', 'status');
      b.innerHTML = `<span class="oa-ic" aria-hidden="true">${o.mailing ? '🎁' : '🎂'}</span><p><b>${o.mailing ? 'Votre offre' : 'Votre offre anniversaire'} : ${esc(o.texte)}</b>, jusqu’au ${esc(o.fin)}. Choisissez vos prestations : ${o.type === 'cadeau' ? 'l’offre' : 'la remise'} s’applique toute seule à votre demande.</p><a class="oa-go" href="/boutique">Voir la boutique</a><button type="button" class="oa-x" aria-label="Fermer">×</button>`;
      document.body.append(b);
      $('.oa-x', b).addEventListener('click', () => { store.set('mg_offre_vue', r.code); b.remove(); });
    };
    if (!code || !/^A[\w-]{5,19}$/.test(code)) { montrer(); return; }
    try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* */ }
    fetch('/api/paniers/reprise/' + encodeURIComponent(code)).then(r => (r.ok ? r.json() : null)).then(j => {
      if (!j?.offre) { toast('Cette offre n’est plus valable, mais nous serons ravis de préparer votre événement : demandez-nous un devis.'); return; }
      store.set('mg_reprise', { code, offre: j.offre });
      store.set('mg_offre_vue', '');
      const c = store.get('mg_contact', {});
      if (!c.email && !c.tel && j.contact) store.set('mg_contact', { nom: j.contact.nom || '', email: j.contact.email || '', tel: j.contact.tel || '', societe: j.contact.societe || '', cp: '' });
      const ev = store.get('mg_evt', {});
      if (!ev.evt && !ev.date && j.evenement) store.set('mg_evt', { ...ev, evt: j.evenement.type, date: j.evenement.date });
      montrer();
    }).catch(() => {});
  })();
  /* ---------- bon d'achat offert (Jean-Luc 2026-12-18, server/bons-achat.js) ----------
     lien du bon (/bon/<code> → page choisie ?bon=<code>) ou code tapé dans « Ma sélection » : le bon est gardé (mg_bon),
     un bandeau doré le rappelle, et il s'applique tout seul dans « Ma sélection » (même calcul que le serveur). */
  const bonGarde = () => { const b = store.get('mg_bon', null); return b?.bon && b.bon.fin >= new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) ? b.bon : null; };
  const bonVise = (bon, l) => !l.lieu && l.prixCents != null && (bon.tout || (bon.slugs || []).includes(l.slug));
  /* montant offert : prestations couvertes, puis livraison si « tout offert », dans la limite du montant du bon */
  const bonCalc = (bon, items, totalLigne, livCents) => {
    const assiette = items.reduce((t, l) => t + (bonVise(bon, l) ? (totalLigne(l) || 0) : 0), 0), plafond = bon.montantCents > 0 ? bon.montantCents : Infinity;
    const prod = Math.max(0, Math.min(plafond, bon.mode === 'pct' ? Math.round(assiette * bon.pct / 100) : assiette));
    const liv = bon.mode === 'offert' ? Math.max(0, Math.min(livCents || 0, plafond - prod)) : 0;
    return { assiette, prod, liv, total: prod + liv };
  };
  const bonCharger = code => fetch('/api/bons/' + encodeURIComponent(code)).then(r => r.json().then(j => ({ ok: r.ok, ...j })));
  (() => {
    const code = new URLSearchParams(location.search).get('bon'), arrive = !!code || location.hash === '#bon';
    /* pages des produits offerts : on passe de l'une à l'autre en un clic (Jean-Luc 2026-12-27) */
    const ici = g => { const u = new URL(g.lien, location.origin); return u.pathname === location.pathname && [...u.searchParams].every(([k, v]) => new URLSearchParams(location.search).get(k) === v); };
    const montrer = () => {
      const b = bonGarde(), pages = b?.pages || [];
      if (b && pages.some(ici)) {
        const h = document.createElement('div');
        h.className = 'bon-bandeau'; h.setAttribute('role', 'status');
        h.innerHTML = `<p><b>🎁 Votre bon d’achat : ${esc(b.offre)}</b>, jusqu’au ${esc(b.finTxt)}${b.sansMin !== false ? ', sans minimum de commande' : ''}. ${pages.length > 1 ? 'Choisissez parmi :' : 'Choisissez ci-dessous : il s’applique tout seul.'}</p>${pages.length > 1 ? `<nav aria-label="Produits de votre bon d’achat">${pages.map(g => `<a href="${esc(g.lien)}#bon"${ici(g) ? ' aria-current="page"' : ''}>${esc(g.nom)}</a>`).join('')}</nav>` : ''}`;
        $('.bon-bandeau')?.remove();
        /* juste au-dessus des produits : là où mène le bouton doré du haut de page (« Voir nos… »), et la personne y arrive tout droit */
        const vers = $('#contenu a.btn-or[href^="#"]')?.getAttribute('href').slice(1), produits = (vers && document.getElementById(vers)) || $('#prestations');
        if (produits) produits.before(h); else ($('#contenu') || document.body).prepend(h);
        if (arrive) {
          let bouge = false; const stop = () => { bouge = true; }, va = () => { if (!bouge) h.scrollIntoView({ block: 'start', behavior: 'instant' }); };
          ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(t => addEventListener(t, stop, { once: true, passive: true }));
          va(); if (document.readyState !== 'complete') addEventListener('load', va, { once: true }); /* les photos du haut ont pu décaler la page */
        }
        return;
      }
      if (!b || store.get('mg_bon_vu', '') === b.code || /^\/(ma-selection|bon\/)/.test(location.pathname)) return;
      const x = document.createElement('div');
      x.className = 'offre-anniv'; x.setAttribute('role', 'status');
      x.innerHTML = `<span class="oa-ic" aria-hidden="true">🎁</span><p><b>Votre bon d’achat : ${esc(b.offre)}</b> ${esc(b.portee)}, jusqu’au ${esc(b.finTxt)}. Choisissez vos prestations : il s’applique tout seul dans votre sélection.${pages.length ? ` <span class="oa-pages">${pages.map(g => `<a href="${esc(g.lien)}#bon">${esc(g.nom)}</a>`).join(' · ')}</span>` : ''}</p><a class="oa-go" href="/ma-selection">Ma sélection</a><button type="button" class="oa-x" aria-label="Fermer">×</button>`;
      document.body.append(x);
      $('.oa-x', x).addEventListener('click', () => { store.set('mg_bon_vu', b.code); x.remove(); });
    };
    if (!code) { montrer(); if (arrive) try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* */ } return; }
    try { const u = new URL(location.href); u.searchParams.delete('bon'); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch { /* */ }
    bonCharger(code).then(j => {
      if (!j.ok || !j.bon) { toast(j.error || 'Ce bon d’achat n’est plus valable.'); return; }
      store.set('mg_bon', { code: j.bon.code, bon: j.bon }); store.set('mg_bon_vu', '');
      montrer();
    }).catch(() => {});
  })();
  /* ---------- QR code de la brochure vers une fiche retirée (Jean-Luc, 2026-12-10) ----------
     /b/<fiche> masquée ou supprimée → la page de sa rubrique avec ?retire=<titre> (server/brochure.js, cible) :
     bandeau « … n'est plus proposé, découvrez nos autres propositions », puis ?retire est ôté de l'adresse (partage propre). */
  (() => {
    const u = new URL(location.href), t = (u.searchParams.get('retire') || '').trim().slice(0, 120);
    if (!t) return;
    u.searchParams.delete('retire');
    try { history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch { /* */ }
    const tel = (window.MG && MG.tel) || '';
    const b = document.createElement('div');
    b.className = 'retire-bandeau'; b.setAttribute('role', 'status');
    b.innerHTML = `<p><b>${/^ce (produit|lieu)$/i.test(t) ? esc(t) : '« ' + esc(t) + ' »'} n’est plus proposé.</b> Découvrez ci-dessous nos autres propositions${tel ? `, ou appelez-nous au <a href="tel:${esc(tel.replace(/\s/g, ''))}">${esc(tel)}</a>` : ''}.</p><button type="button" class="oa-x" aria-label="Fermer">×</button>`;
    ($('#contenu') || document.body).prepend(b); /* en haut de la page, au-dessus du bandeau photo : jamais caché par la fenêtre des cookies */
    $('.oa-x', b).addEventListener('click', () => b.remove());
  })();
  /* temps passé (copie de public/admin/admin.js) : une personne de l'équipe connectée qui vérifie le site travaille aussi */
  if (/(?:^|;\s*)mg_eq=1/.test(document.cookie)) {
    let geste = Date.now(), signe = 0, fini = false;
    const vie = () => {
      if (fini || document.hidden || Date.now() - geste > 10 * 60e3 || Date.now() - signe < 50e3) return;
      signe = Date.now();
      fetch('/api/admin/actions/presence?z=site', { method: 'POST', headers: { 'x-mg': '1' } }).then(r => { if (r.status === 401) { fini = true; document.cookie = 'mg_eq=; Path=/; Max-Age=0'; } }).catch(() => {});
    };
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'mousemove']) addEventListener(ev, () => { geste = Date.now(); vie(); }, { passive: true, capture: true });
    setInterval(vie, 60e3);
    document.addEventListener('visibilitychange', vie);
  }
  const post = async (url, body) => {
    if (url === '/api/demandes') body = { ...body, visite: visiteActuelle() }; /* campagne Google Ads / page d'arrivée, gardées avec la demande */
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Envoi impossible. Réessayez ou appelez-nous.');
    return j;
  };

  /* ---------- bouton « Partager » : partage du téléphone (SMS, WhatsApp, mail…) ou copie du lien sur ordinateur ---------- */
  const copier = async (txt) => {
    try { await navigator.clipboard.writeText(txt); return true; } catch { /* ancien navigateur */ }
    const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok;
  };
  /* « Montant à saisir » sur la page de paiement par carte : bouton Copier (2026-12-03) */
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copier]'); if (!b) return;
    const ok = await copier(b.dataset.copier);
    const avant = b.textContent; b.textContent = ok ? 'Copié ✓' : 'Copie impossible'; setTimeout(() => { b.textContent = avant; }, 2500);
    if (ok) toast('Montant copié : collez-le dans la case « montant » de la page de paiement.');
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-partage]'); if (!b) return;
    const url = location.href.split('#')[0];
    const titre = (document.querySelector('h1')?.innerText || document.title).trim().replace(/\s+/g, ' ');
    const tactile = matchMedia('(pointer: coarse)').matches;
    if (navigator.share && tactile) {
      try { await navigator.share({ title: titre, text: titre + ' · Magnolia Traiteur', url }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    toast(await copier(url) ? 'Lien copié : vous pouvez le coller dans un SMS, un e-mail ou WhatsApp.' : 'Copiez ce lien : ' + url);
  });

  /* ---------- facture ou avoir : partager le vrai PDF, imprimer (Jean-Luc, 2026-12-27) ----------
     Téléphone et tablette : le fichier part dans la fenêtre de partage (Mail, WhatsApp, Fichiers, Imprimer…). Il est chargé à l'avance :
     iPhone refuse le partage si l'on attend le réseau après le toucher. Ordinateur : petit menu e-mail / WhatsApp / copier le lien. */
  const barreDoc = $('[data-docpdf]');
  if (barreDoc) {
    const { docpdf, doclien, docnom, docfichier } = barreDoc.dataset, lien = new URL(doclien, location.href).href;
    const tactile = matchMedia('(pointer: coarse)').matches, nom = docnom + ' · Magnolia Traiteur';
    let fichier = null;
    if (tactile && navigator.share) fetch(docpdf).then(r => r.ok ? r.blob() : null).then(b => { if (b) fichier = new File([b], docfichier, { type: 'application/pdf' }); }).catch(() => {});
    const fermer = () => $$('.doc-part', barreDoc).forEach(m => m.remove());
    const menu = b => {
      if ($('.doc-part', barreDoc)) return fermer();
      const txt = nom + ' : ' + lien, m = document.createElement('div');
      m.className = 'compo-share-m doc-part'; m.setAttribute('role', 'menu');
      m.innerHTML = `<a role="menuitem" href="mailto:?subject=${encodeURIComponent(nom)}&body=${encodeURIComponent('Bonjour,\n\n' + txt)}">✉️ E-mail</a><a role="menuitem" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">🟢 WhatsApp</a><button type="button" role="menuitem">🔗 Copier le lien</button>`;
      $('button', m).onclick = async () => { fermer(); toast(await copier(lien) ? 'Lien copié : collez-le dans un SMS, un e-mail ou WhatsApp.' : 'Copiez ce lien : ' + lien); };
      b.insertAdjacentElement('afterend', m);
      m.style.top = b.offsetTop + b.offsetHeight + 'px'; m.style.left = Math.max(8, Math.min(b.offsetLeft, barreDoc.clientWidth - m.offsetWidth - 8)) + 'px';
    };
    document.addEventListener('click', async e => {
      const b = e.target.closest('[data-docpartage]');
      if (!b) { if (!e.target.closest('.doc-part')) fermer(); return; }
      if (tactile && navigator.share) {
        const avecFichier = fichier && navigator.canShare?.({ files: [fichier] });
        try { await navigator.share(avecFichier ? { files: [fichier], title: nom } : { title: nom, text: nom, url: lien }); return; }
        catch (err) { if (err && err.name === 'AbortError') return; }
      }
      menu(b);
    });
    /* l'impression est ignorée dans les navigateurs intégrés aux applis de l'iPhone : on y ouvre le PDF (Partager › Imprimer) */
    $('[data-docimprime]', barreDoc)?.addEventListener('click', () => { if (!tactile) print(); else if (!window.open(docpdf + '?voir=1', '_blank')) location.href = docpdf + '?voir=1'; });
  }

  /* ---------- bulle « Revenir à la page précédente » (téléphone) : page d'avant sur le site, sinon l'accueil ---------- */
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-retour]')) return;
    let duSite = false;
    try { duSite = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { duSite = false; }
    if (duSite && history.length > 1) history.back(); else location.href = '/';
  });

  /* ---------- en-tête, menu, recherche ---------- */
  const top = $('[data-top]');
  const onScroll = () => top && top.classList.toggle('scrolled', scrollY > 30);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const openLay = (el) => { if (!el) return; el.hidden = false; requestAnimationFrame(() => el.classList.add('on')); document.body.classList.add('noscroll'); };
  const closeLay = (el) => { if (!el) return; el.classList.remove('on'); document.body.classList.remove('noscroll'); setTimeout(() => { el.hidden = true; }, 250); };
  $$('[data-open-menu]').forEach(b => b.addEventListener('click', () => openLay($('[data-menu]'))));
  $$('[data-close-menu]').forEach(b => b.addEventListener('click', () => closeLay($('[data-menu]'))));
  $('[data-menu]')?.addEventListener('click', e => { if (e.target.matches('[data-menu]')) closeLay(e.target); });
  $$('[data-open-search]').forEach(b => b.addEventListener('click', () => { openLay($('[data-search]')); setTimeout(() => $('[data-search] input')?.focus(), 60); }));
  $$('[data-close-search]').forEach(b => b.addEventListener('click', () => closeLay($('[data-search]'))));
  addEventListener('keydown', e => { if (e.key === 'Escape') { closeLay($('[data-search]')); closeLay($('[data-menu]')); } });

  /* recherche instantanée */
  $$('[data-live-search]').forEach(form => {
    const input = $('input', form), out = form.parentElement.querySelector('[data-live-results]');
    let timer, last = '';
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = input.value.trim();
        if (q === last) return; last = q;
        const sugg = form.parentElement.querySelector('[data-sugg]'); if (sugg) sugg.hidden = q.length >= 2;
        if (q.length < 2) { out.innerHTML = ''; return; }
        const r = await fetch('/api/recherche?q=' + encodeURIComponent(q)).then(x => x.json()).catch(() => ({ resultats: [] }));
        out.innerHTML = r.resultats.length ? r.resultats.map(x => `<a class="live-i${x.page ? ' live-page' : ''}" href="${x.href}">${x.photo ? `<img src="${esc(x.photo)}" alt="">` : x.page ? '<span class="live-ico">→</span>' : '<span></span>'}<span><b>${titreHtml(x.titre)}</b><small>${esc(x.rubrique)} · ${esc(x.prix)}</small></span></a>`).join('') + `<a class="live-all" href="/boutique?q=${encodeURIComponent(q)}">Voir tous les résultats pour « ${esc(q)} »</a>`
          : `<p class="live-none">Rien pour « ${esc(q)} ». Appelez-nous au ${esc(MG.tel || '')} : nous trouvons toujours une solution.</p>`;
      }, 160);
    });
  });
  /* dictée vocale (Chrome, Safari) */
  const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  /* iPhone / iPad : la reconnaissance du navigateur y est peu fiable (voir public/js/dictee.js) → on ouvre le clavier sur la case
     et on montre où est le micro 🎤 du clavier d'Apple */
  const iosDictee = /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $$('[data-dictee]').forEach(btn => {
    const cible = btn.dataset.cible && btn.closest('form')?.querySelector(`[name="${btn.dataset.cible}"]`);
    if (cible) { /* grande case de texte (« Demander un devis », 2026-12-10) : le texte dicté s'ajoute à ce qui est déjà écrit */
      const aide = btn.closest('form').querySelector('[data-dictee-aide]');
      btn.addEventListener('click', () => {
        if (iosDictee || !Reco) { try { cible.focus({ preventScroll: true }); } catch { cible.focus(); } if (aide) aide.hidden = false; return; }
        const avant = cible.value.trim(), r = new Reco(); r.lang = 'fr-FR'; r.interimResults = true; r.continuous = true;
        btn.classList.add('rec'); btn.querySelector('span') && (btn.querySelector('span').textContent = 'J’écoute… (touchez pour arrêter)');
        r.onresult = e => { cible.value = [avant, [...e.results].map(x => x[0].transcript).join(' ')].filter(Boolean).join(' '); };
        r.onend = () => { btn.classList.remove('rec'); btn.querySelector('span') && (btn.querySelector('span').textContent = 'Dicter'); btn._r = null; };
        r.onerror = () => { try { cible.focus(); } catch { /* */ } };
        if (btn._r) { btn._r.stop(); return; }
        btn._r = r; r.start();
      });
      return;
    }
    if (!Reco) { btn.hidden = true; return; }
    btn.addEventListener('click', () => {
      const input = btn.closest('form').querySelector('input');
      const r = new Reco(); r.lang = 'fr-FR'; r.interimResults = true;
      btn.classList.add('rec');
      r.onresult = e => { input.value = [...e.results].map(x => x[0].transcript).join(' '); input.dispatchEvent(new Event('input')); };
      r.onend = () => btn.classList.remove('rec');
      r.start();
    });
  });

  /* ---------- accueil : les trois vidéos ---------- */
  const hero = $('[data-hero]');
  if (hero) {
    const panels = $$('[data-hero-panel]', hero);
    const vids = panels.map(p => $('video', p));
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const load = v => { if (!v.src && v.dataset.src) v.src = v.dataset.src; };
    /* vitesse (2026-12-11) : les vidéos du haut ne se chargent qu'une fois la page affichée ; d'ici là, leur photo */
    let charge = document.readyState === 'complete';
    if (!charge) addEventListener('load', () => setTimeout(() => { charge = true; if (!reduce) { if (mobile()) show(cur); else vids.forEach(play); } }, 300), { once: true });
    const play = v => { if (!charge) return; load(v); const p = v.play(); if (p) p.catch(() => {}); };
    const mobile = () => matchMedia('(max-width: 760px)').matches;
    let cur = 1, timer;
    const show = i => {
      cur = (i + panels.length) % panels.length;
      panels.forEach((p, k) => p.classList.toggle('on', k === cur));
      $$('[data-dot]', hero).forEach((d, k) => d.classList.toggle('on', k === cur));
      if (mobile()) vids.forEach((v, k) => (k === cur ? play(v) : v.pause()));
    };
    if (!reduce) {
      const start = () => {
        if (mobile()) { show(cur); clearInterval(timer); timer = setInterval(() => show(cur + 1), 6000); }
        else { clearInterval(timer); vids.forEach(play); }
      };
      if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) start(); else vids.forEach(v => v.pause()); }), { threshold: 0.15 }).observe(hero);
      else start();
      /* l'accueil s'ouvre sur les vidéos : on les lance tout de suite, sans attendre l'observateur */
      if (hero.getBoundingClientRect().top < innerHeight) start();
      document.addEventListener('visibilitychange', () => { if (!document.hidden && hero.getBoundingClientRect().bottom > 0) start(); });
      addEventListener('resize', () => { clearTimeout(hero._r); hero._r = setTimeout(start, 200); });
    }
    let x0 = null;
    hero.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50 && mobile()) { show(cur + (dx < 0 ? 1 : -1)); clearInterval(timer); } x0 = null; });
    show(1);
  }

  /* pavé de recherche de l'accueil : les réponses sont gardées et ne sont plus redemandées */
  const pave = $('[data-pave]');
  if (pave) {
    const evt = store.get('mg_evt', {});
    if (evt.evt) pave.evt.value = evt.evt;
    if (evt.date) pave.date.value = evt.date;
    if (evt.invites) pave.invites.value = evt.invites;
    pave.date.min = new Date().toISOString().slice(0, 10);
    pave.addEventListener('submit', e => {
      e.preventDefault();
      const us = $$('[name=u]:checked', pave).map(x => x.value);
      store.set('mg_evt', { evt: pave.evt.value, date: pave.date.value, invites: +pave.invites.value, univers: us });
      const pour = 'pour=' + encodeURIComponent(pave.evt.value);
      location.href = us.length === 1 ? (us[0] === 'lieux' ? '/lieux' : `/${us[0]}?${pour}`) : us.length ? `/boutique?u=${us.join(',')}&${pour}` : '/boutique?' + pour;
    });
    /* « Nos univers » : plusieurs choix possibles ; le champ résume ce qui est coché */
    const ub = $('[data-pave-u]', pave);
    if (ub) {
      const txt = $('[data-pave-u-txt]', ub), vide = txt.textContent;
      const maj = () => { const n = $$('[name=u]:checked', ub).map(x => x.closest('label').textContent.trim()); txt.textContent = n.length ? (n.length > 1 ? `${n[0]} + ${n.length - 1}` : n[0]) : vide; ub.classList.toggle('on', n.length > 0); };
      (evt.univers || []).forEach(v => { const x = $(`[name=u][value="${v}"]`, ub); if (x) x.checked = true; });
      /* chaque case cochée ou décochée est gardée tout de suite : un univers retiré ne revient plus au retour sur l'accueil */
      const garder = () => store.set('mg_evt', { ...store.get('mg_evt', {}), univers: $$('[name=u]:checked', ub).map(x => x.value) });
      const relire = () => { const u = store.get('mg_evt', {}).univers || []; $$('[name=u]', ub).forEach(x => { x.checked = u.includes(x.value); }); maj(); };
      ub.addEventListener('change', () => { maj(); garder(); }); maj();
      addEventListener('pageshow', relire);
      document.addEventListener('click', e => { if (ub.open && !ub.contains(e.target)) ub.open = false; });
    }
  }

  /* ---------- ma sélection (gardée dans le navigateur) ---------- */
  const sel = {
    all: () => store.get('mg_sel', []),
    /* au moins un pizzaïolo avec les pizzas (Jean-Luc, 2026-12-27) : ajouté ou remonté à chaque changement, le serveur fait le même calcul */
    save(list) { if (window.MGGateaux) list = MGGateaux.panier(list); store.set('mg_sel', window.MGPizz && MG.pizzaiolo ? MGPizz.panier(list, MG.pizzaiolo) : list); badge(); },
    add(item) { const l = sel.all(); l.push({ ...item, key: Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }); sel.save(l); conversionAjout(); },
    /* plateaux repas OU carte événementielle, jamais les deux dans la même sélection (Jean-Luc, 2026-12-08) :
       renvoie true si l'ajout peut se faire ; sinon ouvre la fenêtre de choix, et `suite` est rappelée une fois la sélection vidée */
    garde(item, suite) {
      const l = sel.all(); if (!l.length || l.every(x => coteDe(x) === coteDe(item))) return true;
      choixMixte(coteDe(item), () => { sel.save([]); suite && suite(); });
      return false;
    },
  };
  /* côté « plateaux repas » : plateau (minimum de commande) ou coffret pris avec les plateaux */
  const coteDe = l => (+l.minCmd > 0 || l.avecPlateaux || l.avecPl) ? 'pl' : 'evt';
  window.MGSelCote = coteDe;
  const MIXTE_TXT = {
    titre: 'Plateaux repas et carte événementielle se commandent séparément',
    pl: 'Votre sélection contient déjà des prestations de notre carte événementielle (buffets, cocktail, personnel, lieux…). Les plateaux repas sont livrés à domicile et se commandent à part, sans devis : ils ne peuvent pas être mélangés avec le reste sur une même demande.',
    evt: 'Votre sélection contient déjà des plateaux repas. Notre carte événementielle (buffets, cocktail, personnel, lieux…) fait l’objet d’un devis à part : elle ne peut pas être mélangée avec les plateaux repas sur une même demande.',
  };
  /* fenêtre « Payez en 3 ou 4 fois sans frais » : toute pastille 💳 du site l'ouvre (server/paiement-4fois.js) */
  {
    const fen = $('[data-p4-fen]');
    if (fen) {
      let avant = null;
      const fermer = () => { fen.hidden = true; document.body.classList.remove('p4-ouvert'); avant?.focus?.(); };
      document.addEventListener('click', e => {
        const b = e.target.closest('[data-p4-info]');
        if (b) { e.preventDefault(); avant = b; fen.hidden = false; document.body.classList.add('p4-ouvert'); $('.p4-fen-x', fen)?.focus(); return; }
        if (!fen.hidden && (e.target === fen || e.target.closest('[data-p4-x]'))) fermer();
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !fen.hidden) fermer(); });
    }
  }
  function choixMixte(cote, vider) {
    $('.mixte')?.remove();
    const d = document.createElement('div');
    d.className = 'mixte'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'mixte-t');
    d.innerHTML = `<div class="mixte-b"><h2 id="mixte-t">${esc(MIXTE_TXT.titre)}</h2><p>${esc(MIXTE_TXT[cote])}</p><p>Envoyez d’abord votre sélection actuelle, puis revenez ajouter ce produit. Ou videz votre sélection pour commencer avec ce produit.</p><div class="mixte-a"><a class="btn btn-or" href="/ma-selection">Voir ma sélection actuelle</a><button type="button" class="btn btn-line" data-mixte-vider>Vider et ajouter ce produit</button><button type="button" class="lnk" data-mixte-x>Annuler</button></div></div>`;
    const fermer = () => { d.remove(); document.removeEventListener('keydown', esc1); };
    const esc1 = e => { if (e.key === 'Escape') fermer(); };
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-mixte-x]')) fermer(); });
    $('[data-mixte-vider]', d).addEventListener('click', () => { fermer(); vider(); });
    document.addEventListener('keydown', esc1);
    document.body.append(d); $('[data-mixte-vider]', d).focus();
  }
  function badge() {
    const n = sel.all().length;
    $$('[data-sel-count]').forEach(b => { b.textContent = n; b.hidden = !n; });
  }
  badge();

  /* ---------- « Nous composons votre buffet végétarien ou végan » (server/composer.js) ---------- */
  const compo = $('[data-compo]');
  if (compo) {
    const f = $('[data-compo-f]', compo), out = $('[data-compo-r]', compo);
    const eu = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const h = t => String(t ?? '').replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]);
    let essai = 0, res = null, avant = null, numero = 0;
    const coupe = t => String(t || '').split(/\s+[—·]\s+/)[0];
    const total = () => res.lignes.reduce((s, l) => s + l.qte * l.prixCents, 0);
    const dessine = () => {
      const t = total(), pp = Math.round(t / res.invites);
      res.lignes.forEach(l => { l.coursNom = l.coursNom || l.groupe || ''; });
      const cours = [...new Set(res.lignes.map(l => l.coursNom))];
      const nouv = l => avant && !avant.has(l.slug);
      out.innerHTML = `<div class="compo-top"><p class="compo-num">Proposition n° ${numero}</p><button type="button" class="compo-ann-h" data-compo-annuler>✕ Annuler</button></div><div class="compo-h"><p><b>${res.titre ? h(res.titre) : `Votre buffet ${res.regime === 'vegan' ? '🌱 végan' : '🌿 végétarien'} pour ${res.invites} invités`}</b></p><p class="compo-tot">${eu(t)} TTC <small>soit ${eu(pp)} par personne${res.budgetPersCents ? ` · budget ${eu(res.budgetPersCents)} / pers.` : ''}</small></p></div>
        <p class="compo-liv">🚚 Les frais de livraison seront ajoutés à la validation du devis : plus la commande est importante, moins le kilomètre est cher.</p>
        ${res.pareil ? '<p class="compo-msg compo-pareil">Avec ces critères (spécialités, budget), c’est la seule proposition possible. Pour en voir d’autres, augmentez un peu le budget ou ajoutez une spécialité.</p>' : ''}
        ${res.messages.map(m => `<p class="compo-msg">${h(m)}</p>`).join('')}
        ${cours.map(c => `<h4>${h(c)}</h4><ul class="compo-l">${res.lignes.map((l, i) => l.coursNom !== c ? '' : `<li${nouv(l) ? ' class="compo-new"' : ''}><button type="button" class="compo-vue" data-apz="${h(l.slug)}" data-href="${h(l.href)}" aria-label="Voir ${h(coupe(l.titre))}">${l.photo ? `<img src="${h(l.photo)}" alt="" loading="lazy">` : '<span class="compo-ph"></span>'}</button><span class="compo-n"><a href="${h(l.href)}" data-apz="${h(l.slug)}">${h(coupe(l.titre))}${nouv(l) ? ' <em class="compo-nv">Nouveau</em>' : ''}</a><small>${l.info ? h(l.info) : `${l.regime === 'vegan' ? '🌱 Végan' : '🌿 Végétarien'} · ${eu(l.prixCents)} / ${h(l.unite)}`}</small>${l.conseil ? `<strong class="compo-cons">${h(l.conseil)}</strong>` : ''}</span>
          <span class="compo-q"><button type="button" data-cq="${i}" data-d="-1" aria-label="Moins">−</button><input type="number" min="${l.min}" value="${l.qte}" data-cqi="${i}" inputmode="numeric" aria-label="Quantité"><button type="button" data-cq="${i}" data-d="1" aria-label="Plus">+</button></span>
          <b class="compo-pt">${eu(l.qte * l.prixCents)}</b><button type="button" class="compo-x" data-cx="${i}" aria-label="Retirer">×</button></li>`).join('')}</ul>`).join('')}
        <div class="compo-a"><button type="button" class="btn btn-or" data-compo-add${res.lignes.length ? '' : ' disabled'}>Ajouter à ma sélection et demander mon devis</button><button type="button" class="btn btn-line" data-compo-autre>↻ Une autre proposition</button><button type="button" class="btn btn-line" data-compo-partage="1">📤 Partager cette proposition</button><button type="button" class="btn btn-line compo-ann" data-compo-annuler>✕ Annuler</button></div>
        <p class="compo-note">Quantités modifiables ici ou dans votre sélection. Notre équipe vérifie tout avec vous avant la commande.</p>`;
      out.hidden = false;
    };
    /* la proposition précédente disparaît entièrement (Jean-Luc, 2026-11-29 : « que la page redevienne blanche ») */
    let tour = 0;
    const vider = () => { tour++; res = null; out.innerHTML = ''; out.hidden = true; };
    /* autre = true : « Une autre proposition » (on signale les produits nouveaux, ou qu'il n'y a pas d'autre choix) */
    const lance = async autre => {
      const precedent = autre && res ? new Set(res.lignes.map(l => l.slug)) : null;
      if (!autre) numero = 0;
      vider(); const moi = tour;
      const d = new FormData(f);
      /* tous les champs du formulaire ; cases multiples (spécialités, options) jointes par des virgules */
      const q = new URLSearchParams({ essai });
      for (const k of new Set(d.keys())) q.set(k, d.getAll(k).join(','));
      out.hidden = false; out.innerHTML = '<div class="compo-load"><span class="compo-spin"></span>Nous composons ' + (autre ? 'une autre proposition' : 'votre buffet') + '…</div>';
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
      try {
        const [r] = await Promise.all([fetch((compo.dataset.compoApi || '/api/composer-buffet') + '?' + q, { cache: 'no-store' }).then(x => x.json()), new Promise(ok => setTimeout(ok, 900))]);
        if (moi !== tour) return; /* un critère a changé entre-temps : on n'affiche pas l'ancien calcul */
        res = r; avant = precedent; numero++;
        res.pareil = !!precedent && res.lignes.length === precedent.size && res.lignes.every(l => precedent.has(l.slug));
        dessine();
      } catch { if (moi === tour) out.innerHTML = '<p class="compo-msg">La proposition n’a pas pu être calculée. Réessayez dans un instant.</p>'; }
    };
    f.addEventListener('submit', e => { e.preventDefault(); essai = 0; lance(); });
    /* « Sans porc » (Buffet chinois) : seulement avec Entrée plat dessert, Entrée + plat ou Plat + dessert, pas avec Buffet */
    const sp = $('[data-sans-porc]', f);
    const majSp = () => { if (!sp) return; const off = !/^unite/.test(f.elements.formule?.value || ''); sp.disabled = off; if (off) sp.checked = false; sp.closest('label').classList.toggle('off', off); };
    f.addEventListener('change', majSp); majSp();

    /* Partager le moteur ou la proposition (Jean-Luc, 2026-11-29) : lien vers la page avec l'encadré pré-rempli
       (#compo:invites=50&formule=…) ; avec une proposition affichée, le lien la recompose à l'identique (même essai).
       Téléphone : menu de partage du téléphone ; sinon petit menu SMS / e-mail / WhatsApp / copier le lien. */
    const lienCompo = avecProposition => {
      const d = new FormData(f), q = new URLSearchParams();
      for (const k of new Set(d.keys())) { const v = d.getAll(k).join(','); if (v !== '') q.set(k, v); }
      if (avecProposition && res) { q.set('essai', essai); q.set('go', '1'); }
      return location.origin + location.pathname + '#compo:' + q.toString();
    };
    const fermeMenu = () => $$('.compo-share-m', compo).forEach(m => m.remove());
    const partage = async (b, avecProposition) => {
      fermeMenu();
      const url = lienCompo(avecProposition);
      const titre = $('summary b', compo)?.textContent.trim() || document.title;
      const texte = avecProposition && res ? `Voici une proposition de Magnolia Traiteur : ${res.titre || titre} (${eu(total())} TTC). Vous pouvez la modifier à votre goût :` : `${titre}, avec Magnolia Traiteur :`;
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: 'Magnolia Traiteur', text: texte, url }); return; }
        catch (err) { if (err && err.name === 'AbortError') return; }
      }
      const corps = texte + ' ' + url, m = document.createElement('div');
      m.className = 'compo-share-m'; m.setAttribute('role', 'menu');
      m.innerHTML = `<a role="menuitem" href="sms:?&body=${encodeURIComponent(corps)}">💬 SMS</a>
        <a role="menuitem" href="mailto:?subject=${encodeURIComponent('Magnolia Traiteur : ' + (avecProposition && res?.titre ? res.titre : titre))}&body=${encodeURIComponent(corps)}">✉️ E-mail</a>
        <a role="menuitem" href="https://wa.me/?text=${encodeURIComponent(corps)}" target="_blank" rel="noopener">🟢 WhatsApp</a>
        <button type="button" role="menuitem" data-compo-copie>🔗 Copier le lien</button>`;
      b.insertAdjacentElement('afterend', m);
      $('[data-compo-copie]', m).onclick = async () => { fermeMenu(); toast(await copier(url) ? 'Lien copié : collez-le dans un SMS, un e-mail ou WhatsApp.' : 'Copiez ce lien : ' + url); };
      $$('a', m).forEach(a => a.addEventListener('click', () => setTimeout(fermeMenu, 300)));
    };
    /* Annuler (Jean-Luc, 2026-11-29, et 2026-12-07 : aussi avant de composer, en haut et à côté de « Composer ») :
       l'encadré se vide, redevient comme à l'ouverture de la page et se referme ; le client regarde ensuite librement */
    const annuler = () => {
      vider(); essai = 0; numero = 0; avant = null; f.reset(); majSp();
      $$('.compo-opt', compo).forEach(x => x.classList.toggle('on', !!$('input', x)?.checked));
      compo.open = false;
      if (location.hash.startsWith('#compo:')) history.replaceState(null, '', location.pathname + location.search);
      const top = compo.getBoundingClientRect().top + scrollY - 200; scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    };
    compo.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.compo-ann-s')) { e.preventDefault(); annuler(); } });
    compo.addEventListener('click', e => {
      const b = e.target.closest('[data-compo-partage]');
      if (e.target.closest('[data-compo-annuler]')) { e.preventDefault(); annuler(); return; }
      if (b) { e.preventDefault(); partage(b, b.dataset.compoPartage === '1'); return; }
      if (!e.target.closest('.compo-share-m')) fermeMenu();
    });
    /* lien partagé : on remplit l'encadré, on l'ouvre, et on recompose la proposition si elle était affichée */
    const ouvreLien = () => {
      const m = location.hash.match(/^#compo:(.*)$/); if (!m) return;
      const q = new URLSearchParams(m[1]);
      for (const [k, v] of q) {
        if (k === 'essai' || k === 'go') continue;
        const L = $$(`[name="${CSS.escape(k)}"]`, f); if (!L.length) continue;
        if (/radio|checkbox/.test(L[0].type)) { const V = v.split(','); L.forEach(x => { x.checked = V.includes(x.value); }); }
        else L[0].value = v;
      }
      $$('[data-jumeau]', f).forEach(x => { x.checked = !!$(`input[name=options][value="${CSS.escape(x.value)}"]`, f)?.checked; });
      $$('.compo-opt', compo).forEach(x => x.classList.toggle('on', !!$('input', x)?.checked));
      compo.open = true;
      history.replaceState(null, '', location.pathname + location.search);
      if (q.get('go') === '1') { essai = +q.get('essai') || 0; lance(); }
      else setTimeout(() => compo.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    };
    /* nombre d'invités déjà donné (pavé de l'accueil, devis…) : prérempli dans l'encadré (Jean-Luc, 2026-12-01) ; un lien partagé passe avant */
    const invMemo = +(store.get('mg_evt', {}).invites) || 0;
    if (invMemo > 0 && f.elements.invites) f.elements.invites.value = invMemo;
    ouvreLien();
    /* un critère change (régime, spécialités, invités, budget, options) : l'ancienne proposition s'efface aussitôt */
    ['input', 'change'].forEach(ev => f.addEventListener(ev, () => { if (!out.hidden) { essai = 0; vider(); } }));
    /* clic sur la photo ou le nom d'un produit : sa fiche s'ouvre en fenêtre, la proposition reste en place (Jean-Luc, 2026-11-29) */
    let apz = null, apzRetour = null;
    const fermeApz = () => { if (!apz || apz.hidden) return; apz.hidden = true; document.documentElement.classList.remove('apz-ouvert'); apzRetour?.focus?.(); };
    const ouvreApz = async (slug, href, depuis, action = null) => {
      if (!apz) {
        apz = document.createElement('div'); apz.className = 'apz'; apz.hidden = true;
        apz.innerHTML = '<div class="apz-fond" data-apz-ferme></div><div class="apz-boite" role="dialog" aria-modal="true" aria-labelledby="apz-titre"><button type="button" class="apz-x" data-apz-ferme aria-label="Fermer">×</button><div class="apz-corps" data-apz-corps></div><div class="apz-pied"><a class="btn btn-line" data-apz-lien target="_blank" rel="noopener">Voir la fiche complète</a><button type="button" class="btn btn-or" data-apz-ferme>Fermer</button></div></div>';
        document.body.appendChild(apz);
        apz.addEventListener('click', e => {
          if (e.target.closest('[data-apz-ferme]')) { fermeApz(); return; }
          const g = e.target.closest('[data-apz-go]');
          if (g) { $('[data-apz-img]', apz).src = g.dataset.apzGo; $$('[data-apz-go]', apz).forEach(x => x.classList.toggle('on', x === g)); }
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') fermeApz(); });
      }
      apzRetour = depuis;
      const corps = $('[data-apz-corps]', apz);
      corps.innerHTML = '<p class="compo-load"><span class="compo-spin"></span>Chargement…</p>';
      $('[data-apz-lien]', apz).href = href;
      /* bouton d'action facultatif : « Ajouter à ma réception » / « Retirer » (options du compositeur français) */
      $('[data-apz-action]', apz)?.remove();
      const fermer = $('.apz-pied [data-apz-ferme]', apz); fermer.classList.toggle('btn-or', !action); fermer.classList.toggle('btn-line', !!action);
      if (action) {
        const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'btn ' + (action.cls || 'btn-or'); bt.dataset.apzAction = ''; bt.textContent = action.label;
        bt.onclick = () => { action.fn(); fermeApz(); };
        $('.apz-pied', apz).appendChild(bt);
      }
      apz.hidden = false; document.documentElement.classList.add('apz-ouvert');
      $('.apz-x', apz).focus();
      try { const r = await fetch('/api/apercu-produit/' + encodeURIComponent(slug)).then(x => x.ok ? x.json() : Promise.reject()); corps.innerHTML = r.html; corps.scrollTop = 0; }
      catch { corps.innerHTML = `<p class="compo-msg">La fiche n’a pas pu s’ouvrir. <a href="${h(href)}" target="_blank" rel="noopener">Ouvrir la page du produit</a></p>`; }
    };
    out.addEventListener('click', e => {
      const b = e.target.closest('[data-cq]');
      const vue = e.target.closest('[data-apz]');
      if (vue) { e.preventDefault(); ouvreApz(vue.dataset.apz, vue.getAttribute('href') || vue.dataset.href, vue); return; }
      if (b) { const l = res.lignes[+b.dataset.cq]; l.qte = Math.max(l.min || 1, l.qte + (+b.dataset.d)); dessine(); return; }
      const x = e.target.closest('[data-cx]');
      if (x) { res.lignes.splice(+x.dataset.cx, 1); dessine(); return; }
      if (e.target.closest('[data-compo-autre]')) { essai++; lance(true); return; }
      if (e.target.closest('[data-compo-add]')) {
        if (!sel.garde({ minCmd: 0 }, () => e.target.closest('[data-compo-add]').click())) return;
        const note = res.note || `Buffet ${res.regime === 'vegan' ? 'végan' : 'végétarien'} composé pour ${res.invites} invités`;
        res.lignes.forEach(l => sel.add({ slug: l.slug, titre: l.titre, photo: l.photo, rubrique: l.rubrique, unite: l.unite, min: l.min, prixCents: l.prixCents, qte: l.qte, variante: '', choix: l.choix || {}, supCents: 0, supplements: [], resume: l.resume || '', note, personnel: null, pack: null, lieu: false }));
        /* nombre d'invités repris dans la demande de devis */
        store.set('mg_evt', { ...store.get('mg_evt', {}), invites: res.invites });
        location.href = '/ma-selection';
      }
    });
    /* options en bandeau défilant (cocktail ou buffet français) : la rangée est doublée pour boucler sans fin ;
       une case et sa jumelle restent cochées ensemble, la rangée s'arrête quand on la touche */
    const defile = $('[data-compo-defile]', compo);
    if (defile) {
      /* une bulle touchée ouvre la fiche de l'option dans la fenêtre des produits (Jean-Luc, 2026-11-29),
         avec « Ajouter à ma réception » / « Retirer » ; le bandeau ne défile pas tant qu'elle est ouverte */
      const coche = (v, on) => { $$(`.compo-opt input[value="${CSS.escape(v)}"]`, defile).forEach(x => { x.checked = on; x.closest('.compo-opt').classList.toggle('on', on); }); if (!out.hidden) { essai = 0; vider(); } };
      defile.addEventListener('click', e => {
        const l = e.target.closest('.compo-opt'); if (!l) return;
        e.preventDefault();
        const v = $('input', l).value, on = !!$(`.compo-opt input[name=options][value="${CSS.escape(v)}"]`, defile)?.checked;
        ouvreApz(v, l.dataset.href || '#', l, { label: on ? 'Retirer de ma réception' : 'Ajouter à ma réception', cls: on ? 'btn-line' : 'btn-or', fn: () => coche(v, !on) });
      });
      f.addEventListener('change', e => {
        const cb = e.target.closest('.compo-opt input'); if (!cb) return;
        $$(`.compo-opt input[value="${CSS.escape(cb.value)}"]`, defile).forEach(x => { x.checked = cb.checked; x.closest('.compo-opt').classList.toggle('on', cb.checked); });
      });
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        let pause = 0, pos = 0, t0 = 0;
        const stop = () => { pause = performance.now() + 4000; pos = defile.scrollLeft; };
        ['pointerdown', 'touchstart', 'wheel', 'focusin'].forEach(ev => defile.addEventListener(ev, stop, { passive: true }));
        defile.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') pause = Infinity; });
        defile.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { pause = performance.now() + 600; pos = defile.scrollLeft; } });
        const pas = now => {
          const dt = t0 ? Math.min(64, now - t0) : 16; t0 = now;
          if (compo.open && now > pause && defile.offsetParent && !(apz && !apz.hidden)) {
            const moitie = defile.scrollWidth / 2;
            pos += dt * 0.035; if (pos >= moitie) pos -= moitie;
            defile.scrollLeft = pos;
          } else if (now <= pause) pos = defile.scrollLeft;
          requestAnimationFrame(pas);
        };
        requestAnimationFrame(pas);
      }
    }
    out.addEventListener('change', e => { const i = e.target.dataset.cqi; if (i == null) return; const l = res.lignes[+i]; l.qte = Math.max(l.min || 1, Math.round(+e.target.value) || l.min || 1); dessine(); });
  }

  /* ---------- boutique : filtres et tri sans recharger ---------- */
  const shop = $('[data-shop]');
  if (shop) {
    const cards = $$('[data-card]', shop);
    const count = $('[data-count]', shop);
    const pour = new URLSearchParams(location.search).get('pour');
    const evt = store.get('mg_evt', {});
    if (pour && evt.invites) toast(`${pour} · ${evt.invites} invités${evt.date ? ' · ' + new Date(evt.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''} : choisissez vos prestations.`);
    const apply = () => {
      const q = ($('[data-shop-q]', shop)?.value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
      const words = q.split(/\s+/).filter(Boolean);
      let n = 0;
      cards.forEach(c => {
        const t = c.textContent.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        const ok = (!shop._f || c.dataset.rub.split(' ').includes(shop._f)) && (!shop._regime || c.dataset.regime === shop._regime) && words.every(w => t.includes(w));
        c.hidden = !ok; if (ok) n++;
      });
      if (count) count.textContent = n;
      $$('[data-bloc]', shop).forEach(b => { b.hidden = !$$('[data-card]', b).some(c => !c.hidden); });
      /* Produits végétariens et véganes : les vignettes de spécialité suivent le choix Végan / Végétarien */
      $$('[data-rubm-go]', shop).forEach(t => {
        const b = document.getElementById(t.dataset.rubmGo); if (!b) return;
        const k = $$('[data-card]', b).filter(c => !c.hidden).length;
        t.hidden = !k;
        const sm = $('small', t); if (sm) sm.textContent = k + ' produit' + (k > 1 ? 's' : '');
      });
    };
    /* boutons « Les deux / Végan uniquement / Végétarien » (rubrique Produits végétariens et véganes, 2026-11-29) */
    $$('[data-regime-f]', shop).forEach(bt => bt.addEventListener('click', () => {
      shop._regime = bt.dataset.regimeF;
      $$('[data-regime-f]', shop).forEach(x => { x.classList.toggle('on', x === bt); x.setAttribute('aria-pressed', x === bt ? 'true' : 'false'); });
      apply();
    }));
    $$('[data-filter]', shop).forEach(a => {
      if (!$('[data-filter=""]', shop)) return; /* page rubrique : vrais liens */
      a.addEventListener('click', e => {
        if (location.pathname !== '/boutique') return;
        e.preventDefault();
        shop._f = a.dataset.filter;
        $$('[data-filter]', shop).forEach(x => x.classList.toggle('on', x === a));
        history.replaceState(null, '', a.dataset.filter ? '/boutique#' + a.dataset.filter : '/boutique');
        apply();
      });
    });
    /* Saveurs du monde : toujours la page du globe, jamais un filtre mélangé dans la boutique (Jean-Luc, 2026-11-23) */
    /* idem pour une rubrique présentée en sections (La carte Magnolia : entrées, plats, fromages, desserts) */
    const lien = location.pathname === '/boutique' && location.hash && $(`a[data-lien][href="/${CSS.escape(location.hash.slice(1))}"]`, shop);
    if (location.pathname === '/boutique' && location.hash === '#saveurs-du-monde') { location.replace('/saveurs-du-monde'); }
    else if (lien) { location.replace(lien.getAttribute('href')); }
    else
    if (location.hash && location.pathname === '/boutique') $(`[data-filter="${CSS.escape(location.hash.slice(1))}"]`, shop)?.click();
    /* Démonstration des filtres (Jean-Luc, 2026-11-24) : tant que le visiteur n'a rien touché, les boutons
       s'allument doucement l'un après l'autre et les produits changent en fondu, en boucle. Au premier geste
       (clic, toucher, molette, clavier, recherche, tri, défilement vers les produits) la démo s'arrête pour de bon. */
    const row = $('.chips[role="tablist"]', shop), grid = $('[data-grid]', shop);
    if (row && grid && location.pathname === '/boutique' && !location.hash && !new URLSearchParams(location.search).get('q')
      && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const chips = $$('.chip', row);
      const slug = a => a.hasAttribute('data-filter') ? a.dataset.filter : (a.getAttribute('href') || '').slice(1);
      /* Depuis le grand bandeau vidéo (2026-12-07), les boutons sont sous l'écran à l'arrivée : il faut descendre
         pour les voir. Faire défiler (molette, doigt) ne compte donc PAS comme un geste (2026-12-08) : seuls un vrai
         clic, le clavier, la recherche ou le tri arrêtent la démo, ou le fait de descendre au-delà des boutons. */
      const GESTES = ['click', 'keydown', 'focusin', 'input', 'change'];
      const PAS = 3500, FONDU = 380;
      let k = 0, timer = null, vu = false, fini = false;
      const montre = a => {
        chips.forEach(x => x.classList.toggle('on', x === a));
        /* la rangée défile seule (jamais la page) pour garder le bouton allumé au centre */
        const g = a.offsetLeft - row.offsetLeft - (row.clientWidth - a.offsetWidth) / 2;
        row.scrollTo({ left: Math.max(0, g), behavior: 'smooth' });
        /* la grille ne raccourcit jamais au-dessus du bas de l'écran : rien ne saute */
        const bas = innerHeight - grid.getBoundingClientRect().top;
        grid.style.minHeight = bas > 0 ? Math.ceil(bas) + 'px' : '';
        grid.classList.add('demo-fondu');
        setTimeout(() => { if (fini) return; shop._f = slug(a); apply(); grid.classList.remove('demo-fondu'); }, FONDU);
      };
      const suivant = () => { if (fini) return; k = (k + 1) % chips.length; montre(chips[k]); };
      const marche = () => { if (!fini && vu && !document.hidden && !timer) timer = setInterval(suivant, PAS); };
      const pause = () => { clearInterval(timer); timer = null; };
      const auDefil = () => { if (row.getBoundingClientRect().bottom < 0) stop(); };
      const io = new IntersectionObserver(es => { vu = es[0].isIntersecting; if (vu) marche(); else pause(); });
      function stop() {
        if (fini) return;
        fini = true; pause(); io.disconnect();
        grid.classList.remove('demo-fondu');
        GESTES.forEach(t => shop.removeEventListener(t, stop, true));
        window.removeEventListener('scroll', auDefil);
      }
      /* premier geste du visiteur : la démo s'arrête avant le filtrage normal, son choix reste */
      GESTES.forEach(t => shop.addEventListener(t, stop, { capture: true, passive: true }));
      row.addEventListener('click', () => { grid.style.minHeight = ''; }, true);
      /* le visiteur descend dans les produits : il regarde, on n'y touche plus */
      window.addEventListener('scroll', auDefil, { passive: true });
      io.observe(row);
      document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else marche(); });
    }
    /* catégories (La cave de Magnolia, Jean-Luc 2026-11-25) : on touche une catégorie, seule celle-ci reste à l'écran ;
       « Toutes les catégories » (ou la même vignette) remet tout. L'adresse garde la catégorie (#vins-rouges) pour le retour arrière. */
    const cats = $('[data-cats]', shop);
    if (cats) {
      const blocs = $$('[data-bloc]', shop);
      const choisir = (k, defile) => {
        $$('[data-cat]', cats).forEach(a => a.classList.toggle('on', !!k && a.dataset.cat === k));
        blocs.forEach(b => b.classList.toggle('cat-off', !!k && b.id !== k));
        shop.classList.toggle('cat-choisie', !!k);
        const cible = k ? document.getElementById(k) : cats;
        if (defile && cible) cible.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      };
      $$('[data-cat]', shop).forEach(a => a.addEventListener('click', e => {
        e.preventDefault();
        const k = a.dataset.cat && !a.classList.contains('on') ? a.dataset.cat : '';
        history.replaceState(null, '', k ? '#' + k : location.pathname + location.search);
        choisir(k, true);
      }));
      const h = decodeURIComponent(location.hash.slice(1));
      if (h && blocs.some(b => b.id === h)) choisir(h, false);
    }
    const qi = $('[data-shop-q]', shop);
    if (qi && location.pathname !== '/boutique') qi.form.addEventListener('submit', e => { e.preventDefault(); apply(); });
    qi?.addEventListener('input', () => { if (!new URLSearchParams(location.search).get('q')) apply(); });
    $('[data-sort]', shop)?.addEventListener('change', e => {
      const v = e.target.value;
      if (v === 'az') { cards.sort((a, b) => a.dataset.titre.localeCompare(b.dataset.titre, 'fr', { sensitivity: 'base' })).forEach(c => c.parentElement.appendChild(c)); return; }
      const key = c => (v === 'ordre' ? +c.dataset.ordre : c.dataset.prix === '' ? 1e12 : +c.dataset.prix);
      cards.sort((a, b) => (v === 'desc' ? key(b) - key(a) : key(a) - key(b))).forEach(c => c.parentElement.appendChild(c));
    });
  }

  /* ---------- vignettes en fondu (Cocktails & buffets français) : chaque vignette passe à sa photo suivante,
     décalées les unes des autres ; pause hors écran et onglet caché ; rien si animations réduites ---------- */
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const D = $$('[data-diapo]'), vis = new Set(D);
    /* vitesse (2026-12-11) : les photos suivantes d'une vignette ne se chargent qu'à son approche (avant : toutes dès l'ouverture de la page) */
    const suivantes = d => { if (d._eager) return; d._eager = 1; $$('img', d).slice(1).forEach(im => { im.loading = 'eager'; }); };
    if ('IntersectionObserver' in window) {
      vis.clear();
      const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? vis.add(e.target) : vis.delete(e.target)), { rootMargin: '100px' }); D.forEach(d => io.observe(d));
      const pres = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { suivantes(e.target); pres.unobserve(e.target); } }), { rootMargin: '600px 0px' }); D.forEach(d => pres.observe(d));
    } else D.forEach(suivantes);
    D.forEach((d, n) => {
      const ims = $$('img', d); let k = 0;
      setTimeout(() => setInterval(() => {
        if (!vis.has(d) || document.hidden) return;
        const suiv = ims[(k + 1) % ims.length];
        if (!suiv.complete || !suiv.naturalWidth) return; // on attend que la photo suivante soit chargée
        ims[k].classList.toggle('on', false); k = (k + 1) % ims.length; suiv.classList.toggle('on', true);
      }, 5200), 900 + (n % 4) * 1300);
    });
  }

  /* ---------- fiche produit : galerie ---------- */
  $$('[data-gal]').forEach(g => {
    const items = $$('[data-gal-item]', g), th = $$('[data-gal-go]', g);
    let i = 0;
    const go = k => {
      i = (k + items.length) % items.length;
      items.forEach((el, n) => { el.hidden = n !== i; if (el.tagName === 'VIDEO') { if (n === i) el.play().catch(() => {}); else el.pause(); } });
      th.forEach((b, n) => b.classList.toggle('on', n === i));
    };
    th.forEach((b, n) => b.addEventListener('click', () => go(n)));
    $('[data-gal-prev]', g)?.addEventListener('click', () => go(i - 1));
    $('[data-gal-next]', g)?.addEventListener('click', () => go(i + 1));
    /* défilement tout seul (fiches Cocktails & buffets français) : une photo toutes les 6 s, arrêt au premier geste, pause hors écran */
    if (g.hasAttribute('data-gal-auto') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let vu = true;
      const t = setInterval(() => { if (vu && !document.hidden && items[i]?.tagName !== 'VIDEO') go(i + 1); }, 6000);
      ['pointerdown', 'touchstart', 'keydown'].forEach(ev => g.addEventListener(ev, () => clearInterval(t), { passive: true, once: true }));
      if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { vu = e.isIntersecting; }).observe(g);
    }
    let x0 = null;
    g.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    g.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1)); x0 = null; });
  });

  /* ---------- fiche produit : composer sa prestation ---------- */
  $$('[data-conf]').forEach(form => {
    const P = JSON.parse(form.dataset.conf);
    const body = $('[data-conf-body]', form);
    const perPers = /personne/.test(P.unite || '');
    /* règle de Jean-Luc (2026-11-22) : la fiche s'ouvre TOUJOURS sur le minimum de la prestation.
       Si le client a déjà indiqué un nombre d'invités plus grand (pavé de recherche ou devis), on le lui propose en un clic, sans l'imposer. */
    const nbInv = +(store.get('mg_evt', {}).invites) || 0;
    const qte0 = P.min || 1;
    const propInv = perPers && nbInv > qte0 ? nbInv : 0;
    const R = P.regles || {};
    /* pluriel : « 3 plateaux » (mots en -au / -eu : x), sinon s ; « lot de 6 » inchangé */
    const plur = (u, n) => (n > 1 && /^rack /.test(u) ? u.replace(/^rack/, 'racks') /* « 2 racks de 49 flûtes » */ : n > 1 && u && !/[sxz]$/.test(u) && !/ de /.test(u) ? u + (/(au|eu)$/.test(u) && !/^(bleu|pneu)$/.test(u) ? 'x' : 's') : u);
    const MASC = g => !!g.masc || /^(plat|dessert|accompagnement|fromage)$/.test(g.singulier || g.unite || ''); /* « un par plateau », « 1 plat restant » */
    let html = '';
    /* formats sur la même fiche (champagne 75 cl, magnum et jéroboam, Jean-Luc 2026-12-27) : un compteur par format, chacun devient sa ligne */
    const F = P.formats || [], fmt0 = F.length ? (F.find(x => x.slug === new URLSearchParams(location.search).get('format')) || F[0]).slug : '';
    if (F.length) html += `<fieldset class="conf-fmt"><legend>Quantité</legend>${F.map(x => `<div class="fmt" data-fmt="${esc(x.slug)}"><span class="fmt-t"><b>${esc(x.unite.charAt(0).toUpperCase() + x.unite.slice(1))}${x.contenance ? ' ' + esc(x.contenance) : ''}</b><small>${euros(x.prixCents)} TTC${x.info ? ' · ' + esc(x.info) : ''}</small></span><div class="qty sm"><button type="button" data-fq="-1" aria-label="Moins : ${esc(x.unite)}">−</button><input type="number" min="0" step="1" inputmode="numeric" value="${x.slug === fmt0 ? 1 : 0}" data-fn aria-label="Quantité : ${esc(x.unite)}"><button type="button" data-fq="1" aria-label="Plus : ${esc(x.unite)}">+</button></div></div>`).join('')}</fieldset>`;
    else if (!P.lieu) html += `<div class="conf-q"><span class="lab">Quantité</span><div class="qty"><button type="button" data-q="-1" aria-label="Moins">−</button><input type="number" name="qte" min="${P.min || 1}" value="${qte0}" inputmode="numeric" aria-label="Quantité"><button type="button" data-q="1" aria-label="Plus">+</button></div><span class="unit" data-unit>${esc(plur(P.unite || '', qte0))}</span></div>${P.min > 1 || P.delai || P.minCmd ? `<p class="small">${[P.min > 1 ? `Minimum : ${P.min} ${esc(plur(P.unite || '', P.min))}` : '', P.delai ? `<b class="delai-cmd">À commander ${esc(P.delai)}${/^\d/.test(P.delai) ? ' à l’avance' : ''}</b>` : '', P.minCmd ? `<b class="delai-cmd">Livraison dès ${euros(P.minCmd).replace(',00', '')} de commande</b>` : ''].filter(Boolean).join(' · ')}</p>` : ''}${propInv ? `<p class="small"><button type="button" class="lnk-inv" data-inv="${propInv}">Mettre ${propInv} ${esc(plur(P.unite || '', propInv))} (vos invités)</button></p>` : ''}`;
    /* règle de Jean-Luc (2026-11-28) : 1 personne de service pour 25 invités, donnée comme simple indication */
    const ficheService = /personnel-de-service/.test(P.slug || '');
    if (ficheService) html += `<p class="conseil-pers" data-conseil-pers>Comptez 1 personne de service pour 25 invités.</p>`;
    if ((P.variantes || []).length) html += `<label class="conf-l">Formule<select name="variante">${P.variantes.map(v => `<option>${esc(v)}</option>`).join('')}</select></label>`;
    for (const g of P.groupes || []) {
      const opts = (g.options || []).map(o => ({ ...o, label: avecPortion(o.label) }));
      /* « compris dans la formule » (Buffet des traditions) : simple liste cochée d'avance, rien à choisir */
      if (g.compris) { if (opts.length) html += `<div class="conf-inc"${(g.variantes || []).length && (P.variantes || []).length ? ` data-var="${esc(JSON.stringify(g.variantes))}"` : ''}><p class="conf-inc-t">${esc(g.titre || 'Compris dans la formule')}</p><ul>${opts.map(o => `<li>${esc(o.label)}</li>`).join('')}</ul></div>`; continue; }
      /* petits fours sucrés ou grands gâteaux, selon le nombre d'invités (Grand Cocktail Magnolia, Jean-Luc 2026-12-29) : public/js/gateaux.js */
      if (g.mode === 'gateaux') {
        const G = window.MGGateaux, pf = G?.petitsFours(g), L = G ? G.gateaux(g) : [];
        if (pf && L.length) html += `<fieldset class="conf-g" data-gat="${esc(g.id)}"><legend>${esc(g.titre || 'Votre dessert')} <small>au choix</small></legend>
          <div class="opts-r"><label class="opt-r"><input type="radio" name="r_${esc(g.id)}" value="pf" checked><span>${esc(pf.label)}</span></label><label class="opt-r"><input type="radio" name="r_${esc(g.id)}" value="gat"><span>Grands gâteaux à partager</span></label></div>
          <div data-gat-l hidden><p class="gstat" data-gat-st aria-live="polite"></p><div class="opts-q">${L.map(o => `<div class="optq" data-gat-o="${esc(o.id)}">${o.photos?.[0] ? `<img src="${esc(o.photos[0])}" alt="" loading="lazy">` : ''}<span>${esc(o.label)}<small class="optq-why" data-why></small></span><span class="optq-c"><button type="button" data-gat-d="-1" aria-label="Moins : ${esc(o.label)}">−</button><b class="gat-n" data-gat-n>0</b><button type="button" data-gat-d="1" aria-label="Plus : ${esc(o.label)}">+</button></span></div>`).join('')}</div></div></fieldset>`;
        continue;
      }
      const max = g.max || opts.length;
      html += `<fieldset class="conf-g" data-g="${esc(g.id)}"${(g.variantes || []).length && (P.variantes || []).length ? ` data-var="${esc(JSON.stringify(g.variantes))}"` : ''} data-max="${max}" data-exact="${g.exact ? 1 : 0}"><legend>${esc(g.titre || 'Vos choix')} <small>${g.radio ? '' : g.mode === 'quantites' ? (g.par && !g.libre && (g.minParVariete || 1) === 1 ? `${MASC(g) ? 'un' : 'une'} par ${esc(g.par)}` : g.libre ? ((g.minParVariete || 1) === 1 && g.facultatif ? esc(g.legende || 'en supplément') : `${g.minParVariete || 1} ${esc(g.singulier || 'part')}s minimum`) : ((g.minParVariete || 1) === 1 ? (g.parPieces && +g.parPersonne > 1 ? `${+g.parPersonne} pièces par personne, au choix` : (/par personne/.test(g.titre || '') ? 'au choix' : `${MASC(g) ? 'un' : 'une'} par personne, au choix`)) : `${g.minParVariete || 1} ${g.parPieces ? 'pièces' : g.alUnite && g.unite ? esc(plur(g.unite, 2)) : 'portions'} minimum par ${esc(g.singulier || 'choix')}`)) : g.exact ? `${max} au choix` : max < opts.length ? `jusqu’à ${max} au choix` : 'au choix'}${g.facultatif ? ' · facultatif' : ''}</small></legend>
        ${g.aide ? `<p class="small">${esc(g.aide)}</p>` : ''}
        ${!g.radio && g.mode !== 'quantites' && g.parPersonne && /pi[eè]ce/.test(g.uniteQuantite || 'pièces') ? `<p class="gstat" data-gpp="${+g.parPersonne}" aria-live="polite"></p>` : ''}
        ${g.mode === 'quantites' ? `<p class="gstat" data-gstat aria-live="polite"></p><div class="opts-q">${opts.map(o => `<div class="optq" data-optq>${o.photos?.[0] ? `<img src="${esc(o.photos[0])}" alt="" loading="lazy">` : ''}<span>${esc(o.label)}${o.supCents ? `<small class="optq-sup" title="Supplément de ${euros(o.supCents)} TTC par part">+ ${euros(o.supCents)} / ${esc(o.unite || 'part')}</small>` : ''}<small class="optq-why" data-why></small></span><span class="optq-c"><button type="button" data-om="-1" aria-label="Moins : ${esc(o.label)}">−</button><input type="number" min="0" step="1" inputmode="numeric" value="0" data-oq="${esc(o.id)}" data-lab="${esc(o.label)}" data-sup="${o.supCents || 0}"${o.ligne ? ` data-ligne="${esc(o.ligne)}"` : ''}${o.unite ? ` data-unite="${esc(o.unite)}"` : ''} aria-label="Portions : ${esc(o.label)}"><button type="button" data-om="1" aria-label="Plus : ${esc(o.label)}">+</button></span></div>`).join('')}</div>` : g.radio && g.liste ? `<label class="conf-l conf-gsel"><select data-gsel aria-label="${esc(g.titre || 'Votre choix')}">${opts.map((o, k) => `<option value="${esc(o.id)}" data-sup="${o.supCents || 0}" data-lab="${esc(o.label)}"${k === 0 ? ' selected' : ''}>${esc(o.label)}${o.supCents ? ` (+ ${euros(o.supCents)})` : ''}</option>`).join('')}</select></label>` : g.radio ? `<div class="opts-r">${opts.map((o, k) => `<label class="opt-r"><input type="radio" name="r_${esc(g.id)}" value="${esc(o.id)}" data-sup="${o.supCents || 0}"${k === 0 ? ' checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</div>` : `<div class="opts">${opts.map(o => `<label class="opt"><input type="checkbox" value="${esc(o.id)}" data-sup="${o.supCents || 0}">${o.photos?.[0] ? `<img src="${esc(o.photos[0])}" alt="" loading="lazy">` : ''}<span>${esc(o.label)}${o.supCents ? `<small>+ ${euros(o.supCents)}${/personne/.test(P.unite || '') ? ' / pers.' : ''}</small>` : ''}${o.supDevis ? '<small>sur devis</small>' : ''}</span></label>`).join('')}</div>`}</fieldset>`;
    }
    if (R.personnel && T.personnel) html += `<details class="conf-x"><summary>Personnel de service <small>facultatif · ${euros(T.personnel.heureCents)} TTC / heure</small></summary><p class="conseil-pers" data-conseil-pers>Comptez 1 personne de service pour 25 invités.</p><p class="small">${T.personnel.minHeures} heures minimum par personne. Le personnel s’ajoute sur une ligne à part.</p><div class="f2"><label>Personnes<select name="pers_nb"><option value="0">Aucune</option>${[1, 2, 3, 4, 5, 6, 8, 10].map(n => `<option>${n}</option>`).join('')}</select></label><label>Heures<select name="pers_h">${[4, 5, 6, 7, 8, 9, 10, 12].map(n => `<option>${n}</option>`).join('')}</select></label></div></details>`;
    if (R.packs && (T.packs || []).length) html += `<details class="conf-x"><summary>Pack traiteur <small>facultatif · vaisselle et serviettes</small></summary>${T.packs.map(pk => `<label class="radio"><input type="radio" name="pack" value="${esc(pk.id)}"><span><b>${esc(pk.label)}</b> · ${euros(pk.prixCents)} TTC / pers.<small>${esc(pk.detail)}</small></span></label>`).join('')}<label class="radio"><input type="radio" name="pack" value="" checked><span>Pas de pack</span></label></details>`;
    /* autres propositions choisies dans le back-office pour ce produit (ex. Mobilier pour bar à cocktail) */
    (P.propositions || []).forEach(B => {
      html += `<details class="conf-x conf-prop" open><summary>${esc(B.titre)} <small>${B.requis ? 'toujours ajouté avec les pizzas' : B.coche ? 'à prévoir · déjà coché, ajouté à votre sélection' : 'facultatif · à ajouter à votre sélection'}</small></summary><div class="props-l">${B.items.map(x => {
        const prix = x.prixCents == null ? esc(x.prixAffiche || 'Sur devis') : `${euros(x.prixCents)} TTC${x.unite ? ' / ' + esc(x.unite) : ''}`;
        const im = x.photo ? `<img src="${esc(x.photo)}" alt="" loading="lazy">` : '<span class="ph"></span>';
        if (x.horaire) { const hMin = Math.max(1, x.min || 1), hs = [...new Set([hMin, 4, 5, 6, 7, 8, 9, 10, 12].filter(n => n >= hMin))].sort((a, b) => a - b);
          return `<div class="prop-i prop-h" data-prop="${esc(x.slug)}"><label class="prop-c"><input type="checkbox" data-prop-on aria-label="Ajouter : ${esc(x.nom)}"${B.coche ? ' checked' : ''}${B.requis ? ' disabled data-requis' : ''}>${im}<span class="prop-t"><b>${esc(x.nom)}</b><small>${prix} · ${hMin} heures minimum par personne${B.requis && window.MGPizz ? ` · 1 pizzaïolo pour ${MGPizz.PAR} personnes` : ''}</small></span></label><div class="prop-hs"><label>Nombre<select data-ph-nb aria-label="Nombre : ${esc(x.nom)}">${[1, 2, 3, 4, 5, 6].map(n => `<option>${n}</option>`).join('')}</select></label><label>Heures<select data-ph-h aria-label="Heures : ${esc(x.nom)}">${hs.map(n => `<option>${n}</option>`).join('')}</select></label></div></div>`; }
        if (x.choix) return `<a class="prop-i lien" href="${esc(x.href)}" target="_blank" rel="noopener">${im}<span class="prop-t"><b>${esc(x.nom)}</b><small>${prix}</small></span><em>Choisir ›</em></a>`;
        return `<div class="prop-i" data-prop="${esc(x.slug)}"><label class="prop-c"><input type="checkbox" data-prop-on aria-label="Ajouter : ${esc(x.nom)}"${B.coche ? ' checked' : ''}>${im}<span class="prop-t"><b>${esc(x.nom)}</b><small>${prix}${x.contenuPortion ? ` (${esc(x.contenuPortion)})` : ''}${x.min > 1 ? ` · dès ${x.min}` : ''}</small></span></label><div class="qty sm"><button type="button" data-pq="-1" aria-label="Moins">−</button><input type="number" min="${x.min}" value="${x.min}" inputmode="numeric" data-pq-n aria-label="Quantité : ${esc(x.nom)}"><button type="button" data-pq="1" aria-label="Plus">+</button></div></div>`;
      }).join('')}</div></details>`;
    });
    html += `<label class="conf-l">Vos annotations et souhaits <small>(facultatif)</small><textarea name="note" rows="2" placeholder="Allergies, présentation, horaire…"></textarea></label>`;
    body.innerHTML = html;
    /* plateaux à composer (Jean-Luc, 2026-11-30) : un plateau à la fois, pour savoir quelle entrée va avec quel plat.
       Chaque plateau devient sa propre ligne (quantité 1, « Plateau 2 : Marie » en note), visible sur le devis et le bon de préparation. */
    const unParUn = (P.groupes || []).some(g => g.par === 'plateau' && g.mode === 'quantites' && !g.libre);
    let numPl = 0, dernier = null;
    if (unParUn) {
      const cq = $('.conf-q', body); if (cq) { cq.hidden = true; cq.style.display = 'none'; }
      numPl = sel.all().filter(l => l.slug === P.slug).length + 1;
      body.insertAdjacentHTML('afterbegin', `<div class="pl-un" data-pl-un><p class="pl-un-t">🍱 Vous composez <b>un plateau à la fois</b> : chaque plateau garde son entrée, son plat et son dessert. Ensuite, composez le suivant.</p><label class="conf-l pl-un-l"><span><b>Plateau <span data-pl-n>${numPl}</span></b> · prénom de la personne <abbr class="req" title="obligatoire">*</abbr></span><input name="convive" maxlength="40" placeholder="Ex. Marie" autocomplete="off" required></label><p class="pl-un-why">🛍 Chaque plateau est livré dans son propre sac kraft, marqué au prénom de la personne : c’est ainsi que chacun reçoit le bon plateau à la livraison.</p></div>`);
      $$('button[type=submit][value=add]', form).forEach(b => { b.textContent = 'Ajouter ce plateau'; });
      $$('button[type=submit][value=devis]', form).forEach(b => { b.textContent = 'Ajouter ce plateau et demander mon devis'; });
    }

    const q = form.qte;
    if (unParUn && q) q.value = 1;
    const fmts = () => F.map((x, i) => ({ x, n: Math.min(9999, Math.max(0, Math.round(+$$('[data-fn]', form)[i].value || 0))) })).filter(o => o.n > 0);
    $$('[data-fq]', form).forEach(b => b.addEventListener('click', () => { const i = $('[data-fn]', b.closest('[data-fmt]')); i.value = Math.max(0, Math.round(+i.value || 0) + (+b.dataset.fq)); refresh(); }));
    /* pizzaïolo obligatoire : le nombre suit les personnes (1 pour 50), le client peut en prendre plus, jamais moins */
    let pzNb = 0;
    const requis = qte => $$('[data-requis]', form).forEach(i => { const s = $('[data-ph-nb]', i.closest('[data-prop]')), n = window.MGPizz ? MGPizz.nombre(qte) : 1; if (!s || n === pzNb) return;
      const garde = +s.value > pzNb && +s.value > n && pzNb ? +s.value : n; pzNb = n;
      s.innerHTML = [0, 1, 2, 3, 4, 5].map(k => `<option>${n + k}</option>`).join(''); if (garde > n + 5) s.add(new Option(garde)); s.value = garde; });
    /* gâteaux : une proposition est faite d'office, elle suit le nombre d'invités ; le client change les parfums avec − et + */
    const gatN = {}, gatQ = {}, gatM = {}; /* gatM : le client a changé les gâteaux lui-même, on garde les siens */
    const gatDe = fs => (P.groupes || []).find(x => x.id === fs.dataset.gat);
    const gatOn = fs => $('input:checked', fs)?.value === 'gat';
    const gatSuit = (fs, qte) => { const G = window.MGGateaux, g = gatDe(fs); if (gatOn(fs) && gatQ[g.id] !== qte) { gatN[g.id] = gatM[g.id] ? G.ajuster(g, gatN[g.id] || {}, qte) : G.proposer(g, qte); gatQ[g.id] = qte; } };
    const gateaux = (fs, qte) => {
      const G = window.MGGateaux, g = gatDe(fs), on = gatOn(fs);
      gatSuit(fs, qte);
      const N = gatN[g.id] || {}, t = G.total(g, N), ok = G.complet(g, N, qte);
      $$('.opt-r', fs).forEach(l => l.classList.toggle('on', $('input', l).checked));
      $('[data-gat-l]', fs).hidden = !on;
      const st = $('[data-gat-st]', fs), h = `<b>${ok ? `✓ ${t} parts pour ${qte} invités : c’est complet` : `Il manque ${qte - t} part${qte - t > 1 ? 's' : ''} (${t} sur ${qte})`}</b><span>${ok ? 'Pour changer de gâteau, retirez-en un avec −, puis ajoutez celui que vous préférez.' : 'Ajoutez un gâteau avec + : il faut une part par invité.'}</span>${ok ? `<span class="gat-sup">${G.supplement(g, N, qte) ? `Supplément pour ces gâteaux : <b>+ ${euros(G.supplement(g, N, qte))}</b> au total` : 'Sans supplément pour ces gâteaux'}</span>` : ''}`;
      st.className = 'gstat' + (ok ? ' ok' : ''); if (st.dataset.h !== h) { st.innerHTML = h; st.dataset.h = h; }
      $$('[data-gat-o]', fs).forEach(b => {
        const o = g.options.find(x => x.id === b.dataset.gatO), n = N[o.id] || 0, plus = G.ajoutable(g, N, o, qte);
        $('[data-gat-n]', b).textContent = n; b.classList.toggle('on', n > 0); b.classList.toggle('off', !n && !plus);
        $('[data-gat-d="1"]', b).disabled = !plus; $('[data-gat-d="-1"]', b).disabled = !n;
        $('[data-why]', b).textContent = !plus && t < qte ? 'Trop grand pour les parts qui manquent' : '';
      });
    };
    form.addEventListener('click', e => {
      const b = e.target.closest('[data-gat-d]'); if (!b) return;
      const g = gatDe(b.closest('[data-gat]')), id = b.closest('[data-gat-o]').dataset.gatO, N = gatN[g.id] = { ...(gatN[g.id] || {}) };
      N[id] = Math.max(0, (N[id] || 0) + (+b.dataset.gatD)); gatM[g.id] = true; refresh();
    });
    const read = () => {
      const qte = F.length ? fmts().reduce((t, o) => t + o.n, 0) : q ? Math.min(P.stock > 0 ? P.stock : Infinity, Math.max(P.min || 1, +q.value || 0)) : 1;
      let sup = 0; const choix = {}, labels = [], supps = [];
      $$('[data-g]', form).forEach(fs => { if (fs.hidden) return; if ($('[data-oq]', fs)) { const q2 = $$('[data-oq]', fs).filter(i => +i.value > 0); if (q2.length) choix[fs.dataset.g] = q2.map(i => i.dataset.oq + ':' + Math.round(+i.value)); q2.forEach(i => { labels.push(`${i.dataset.lab} × ${Math.round(+i.value)}`); if (+i.dataset.sup) supps.push({ id: i.dataset.oq, label: i.dataset.lab, n: Math.round(+i.value), puCents: +i.dataset.sup, ...(i.dataset.ligne ? { ligne: i.dataset.ligne } : {}), ...(i.dataset.unite ? { unite: i.dataset.unite } : {}) }); }); return; } const ids = $$('input:checked, select[data-gsel] option:checked', fs).map(i => { sup += +i.dataset.sup; labels.push(i.dataset.lab || i.parentElement.querySelector('span').firstChild.textContent); return i.value; }); if (ids.length) choix[fs.dataset.g] = ids; });
      $$('[data-gat]', form).forEach(fs => { gatSuit(fs, qte); const g = gatDe(fs), G = window.MGGateaux, ids = gatOn(fs) ? G.enChoix(g, gatN[g.id] || {}) : [G.petitsFours(g).id]; choix[g.id] = ids; labels.push(G.texte(g, ids)); const s = gatOn(fs) && G.complet(g, gatN[g.id] || {}, qte) && G.ligneSup(g, gatN[g.id], qte); if (s) supps.push(s); });
      requis(qte);
      const persNb = +(form.pers_nb?.value || 0), persH = +(form.pers_h?.value || 4);
      const pack = form.querySelector('[name=pack]:checked')?.value || '';
      let total = P.prixCents == null ? null : (F.length ? fmts().reduce((t, o) => t + o.x.prixCents * o.n, 0) : (P.prixCents + sup) * qte) + supps.reduce((t, x) => t + x.n * x.puCents, 0);
      if (total != null && persNb) total += T.personnel.heureCents * persNb * persH;
      const pk = (T.packs || []).find(x => x.id === pack);
      if (total != null && pk) total += pk.prixCents * qte;
      const props = $$('[data-prop]', form).filter(d => $('[data-prop-on]', d).checked).map(d => { const x = (P.propositions || []).flatMap(B => B.items).find(y => y.slug === d.dataset.prop); if (!x) return null;
        /* personnel à l'heure : nombre de personnes × heures (ex. 2 animateurs × 5 h = 10 heures) */
        if (x.horaire) { const nb = Math.max(1, +$('[data-ph-nb]', d).value || 1), h = Math.max(x.min || 1, +$('[data-ph-h]', d).value || 0); return { x, n: nb * h, resume: `${nb} ${/\(trice\)/.test(x.persNom || '') ? (nb > 1 ? 'animateurs ou animatrices' : 'animateur ou animatrice') : (x.persNom || 'personne') + (nb > 1 && !/[sx]$/.test(x.persNom || '') ? 's' : '')} × ${h} h` }; }
        return { x, n: Math.max(x.min || 1, Math.round(+$('[data-pq-n]', d).value || 0)) }; }).filter(Boolean);
      props.forEach(({ x, n }) => { if (total != null && x.prixCents != null) total += x.prixCents * n; });
      return { props, qte, sup, supps, choix, labels, persNb, persH, pack, total, variante: form.variante?.value || '', note: form.note?.value.trim() || '' };
    };
    /* plats à choisir en portions (règle de Jean-Luc) : le total des portions = le nombre de personnes,
       au moins « minParVariete » portions (5) pour chaque plat choisi, donc au plus floor(personnes / 5) plats différents */
    /* entrées « en pièces » (buffet chinois, Jean-Luc 2026-11-29) : le total = personnes × pièces par personne (ex. 10 × 6 = 60),
       au moins 5 pièces par entrée choisie. Repéré par `parPieces` sur le groupe ; sinon une portion par personne. */
    const regleG = fs => { const g = (P.groupes || []).find(x => x.id === fs.dataset.g) || {}; const mn = g.minParVariete || 1, sg = g.singulier || 'choix';
      const k = g.parPieces && +g.parPersonne > 1 ? +g.parPersonne : 1, u = g.unite || (g.parPieces ? 'pièce' : 'portion'), par = g.par || 'personne';
      return { g, mn, sg, sgs: plur(sg, 2), k, u, us: plur(u, 2), par, pars: plur(par, 2), parPers: k > 1 ? `${k} ${plur(u, 2)} par ${par}` : `${MASC(g) ? 'un' : 'une'} par ${par}` }; };
    /* quantité libre (lasagnes du Buffet italien, Jean-Luc 2026-11-29) : le client choisit son nombre de parts,
       sans lien obligatoire avec le nombre d'invités ; 0 = pas de lasagnes, sinon au moins « minParVariete » (5) */
    const libre = (fs, qte) => {
      const { g, mn, sg } = regleG(fs), ins = $$('[data-oq]', fs), sgs = g.pluriel || (/[sx]$/.test(sg) ? sg : sg + 's');
      const v = ins.map(i => Math.max(0, Math.round(+i.value || 0))), tot = v.reduce((a, b) => a + b, 0);
      const sup = ins.reduce((t, i, j) => t + v[j] * (+i.dataset.sup || 0), 0);
      const st = $('[data-gstat]', fs);
      if (st) {
        st.className = 'gstat' + (tot >= mn ? ' ok' : '');
        const m = !!g.masc; /* petit pain (plateaux repas) : masculin, compté par plateau */
        /* réécrit seulement si le texte change : sinon le bouton « Mettre N » serait remplacé entre l'appui et le relâchement (clic perdu) */
        const html = (tot ? `<b>✓ ${tot} ${tot > 1 ? sgs : sg} choisi${m ? '' : 'e'}${tot > 1 ? 's' : ''}${sup ? ` : + ${euros(sup)}` : ''}</b>` : `<b>Aucun${m ? '' : 'e'} ${sg} pour l’instant</b>`)
          + (g.par && g.parN ? (n => `<span>Comptez 1 ${sg} pour ${g.parN} ${plur(g.par, 2)} : pour ${qte} ${qte > 1 ? plur(g.par, 2) : g.par}, ${n} ${n > 1 ? sgs : sg}. ${tot !== n ? `<button type="button" class="gstat-inv" data-libre-inv="${n}">Mettre ${n} ${n > 1 ? sgs : sg}</button>` : ''}</span>`)(Math.max(1, Math.ceil(qte / g.parN)))
          : g.par ? `<span>Facultatif : ajoutez-en autant que vous voulez, par exemple un de plus par ${esc(g.par)}. ${tot !== qte ? `<button type="button" class="gstat-inv" data-libre-inv="${qte}">Mettre ${qte} ${qte > 1 ? sgs : sg}</button>` : ''}</span>`
          : `<span>Pour ${qte} invités, comptez ${qte} ${qte > 1 ? sgs : sg} si chacun en prend une. ${mn} ${sgs} minimum. ${tot !== qte && qte >= mn ? `<button type="button" class="gstat-inv" data-libre-inv="${qte}">Mettre ${qte} ${sgs}</button>` : ''}</span>`);
        if (st.dataset.html !== html) { st.innerHTML = html; st.dataset.html = html; }
      }
      ins.forEach((i, j) => { const box = i.closest('[data-optq]'), why = $('[data-why]', box); box.classList.toggle('on', v[j] > 0); box.classList.remove('off'); i.disabled = false; $('[data-om="1"]', box).disabled = false; $('[data-om="-1"]', box).disabled = !v[j]; if (why) why.textContent = v[j] > 0 && v[j] < mn ? `${mn} ${sgs} minimum` : ''; });
      return { tot, mn, sg, sgs, g };
    };
    const portions = (fs, qte) => {
      if (regleG(fs).g.libre) return libre(fs, qte);
      const { mn, sg, sgs, k, u, us, parPers, par, pars } = regleG(fs), cible = qte * k, un = mn === 1 && par !== 'personne';
      const ins = $$('[data-oq]', fs), v = ins.map(i => Math.max(0, Math.round(+i.value || 0)));
      const tot = v.reduce((a, b) => a + b, 0), nb = v.filter(x => x > 0).length, reste = cible - tot;
      const maxF = (k > 1 ? 0 : +fs.dataset.max) || ins.length, maxP = Math.floor(cible / mn), maxChoix = Math.max(1, Math.min(maxF, maxP));
      const fem = /(ée|recette|variété)$/.test(sg), chac = fem ? 'chacune' : 'chacun', diff = n => (fem ? 'différente' : 'différent') + (n > 1 ? 's' : '');
      const pl = n => (n > 1 ? us : u);
      const st = $('[data-gstat]', fs);
      if (st) {
        st.className = 'gstat ' + (reste === 0 ? 'ok' : reste < 0 ? 'ko' : '');
        st.innerHTML = `<b>${reste === 0 ? `✓ ${tot} ${us} sur ${cible} : c’est complet` : reste > 0 ? `${reste} ${pl(reste)} restant${MASC(regleG(fs).g) ? '' : 'e'}${reste > 1 ? 's' : ''} sur ${cible}` : `${-reste} ${pl(-reste)} de trop (${tot} pour ${qte} ${qte > 1 ? pars : par})`}</b>`
          + `<span>${un ? `Le total doit faire ${cible} ${pl(cible)} (${parPers}).` : (k > 1 ? `Pour ${qte} invités : ${parPers}, soit ${cible} ${us} au total` : `Le total doit faire ${cible} ${us}${regleG(fs).g.alUnite ? '' : ' (une par personne)'}`) + (mn > 1 ? `, avec ${mn} ${us} minimum par ${sg} choisie.` : `, à répartir librement.`) + `${k > 1 ? (maxP < ins.length ? ` Pour ${qte} personnes : jusqu’à ${maxChoix} ${maxChoix > 1 ? sgs : sg} ${diff(maxChoix)}.` : ` Choisissez autant ${/^[aeiouéèh]/i.test(sgs) ? "d’" : "de "}${sgs} que vous voulez.`) : ` ${maxF <= maxP ? `Cette formule : jusqu’à ${maxChoix}` : `Pour ${qte} ${regleG(fs).g.alUnite ? us : 'personnes'} : jusqu’à ${maxChoix}`} ${maxChoix > 1 ? sgs : sg} ${diff(maxChoix)}.`}`}</span>`;
        if (!fem) st.innerHTML = st.innerHTML.replace(`par ${sg} choisie`, `par ${sg} choisi`);
      }
      ins.forEach((i, j) => {
        const box = i.closest('[data-optq]'), why = $('[data-why]', box), on = v[j] > 0;
        let bloque = '';
        if (un) { if (!on && reste <= 0) bloque = `Toutes les ${us} sont choisies (${parPers}).`; }
        else if (!on && nb >= maxChoix) bloque = maxF <= maxP ? `Cette formule comprend ${maxF} ${maxF > 1 ? sgs : sg} au maximum.` : `Pour ${qte} ${regleG(fs).g.alUnite ? us : 'personnes'}, ${maxP} ${maxP > 1 ? sgs : sg} au maximum${mn > 1 ? ` (${mn} ${us} minimum ${chac})` : ''}.`;
        else if (!on && reste < mn) bloque = reste > 0 ? `Il ne reste que ${reste} ${pl(reste)} : ajoutez-les à un${fem ? 'e' : ''} ${sg} déjà choisi${fem ? 'e' : ''}.` : `Toutes les ${us} sont attribuées.`;
        box.classList.toggle('on', on); box.classList.toggle('off', !!bloque);
        $('[data-om="1"]', box).disabled = !!bloque || (on && reste <= 0);
        $('[data-om="-1"]', box).disabled = !on;
        i.disabled = !!bloque;
        if (why) why.textContent = bloque || (on && v[j] < mn ? `${mn} ${us} minimum` : '');
      });
      return { tot, mn, sg, sgs };
    };
    /* nombre tapé à la main sous le minimum (ex. 3) : remonté au minimum (5) dès qu'on quitte la case */
    form.addEventListener('change', e => {
      const i = e.target.closest && e.target.closest('[data-oq]'); if (!i) return;
      const { mn } = regleG(i.closest('[data-g]')), n = Math.max(0, Math.round(+i.value || 0));
      if (n > 0 && n < mn) i.value = mn;
    }, true);
    form.addEventListener('click', e => {
      const pb = e.target.closest('[data-pq]');
      if (pb) { const d = pb.closest('[data-prop]'), i = $('[data-pq-n]', d), x = (P.propositions || []).flatMap(B => B.items).find(y => y.slug === d.dataset.prop) || {}; i.value = Math.max(x.min || 1, (+i.value || 0) + (+pb.dataset.pq)); $('[data-prop-on]', d).checked = true; refresh(); return; }
      const li = e.target.closest('[data-libre-inv]');
      if (li) { const fs = li.closest('[data-g]'), ins = $$('[data-oq]', fs); ins.forEach((i, j) => { i.value = j === 0 ? li.dataset.libreInv : 0; }); refresh(); return; }
      const b = e.target.closest('[data-om]'); if (!b) return;
      const fs = b.closest('[data-g]'), i = $('[data-oq]', b.parentElement), { g: gL, mn, k } = regleG(fs);
      if (gL.libre) { const c = Math.max(0, Math.round(+i.value || 0)); i.value = +b.dataset.om > 0 ? (c === 0 ? mn : c + 1) : (c - 1 < mn ? 0 : c - 1); refresh(); return; }
      const qte = Math.max(P.min || 1, +(q?.value) || 0) * k, tot = $$('[data-oq]', fs).reduce((a, x) => a + Math.max(0, Math.round(+x.value || 0)), 0);
      const cur = Math.max(0, Math.round(+i.value || 0));
      /* + : de 0, on prend d'un coup le minimum (5), ou tout ce qui reste ; − : sous le minimum, on retire le plat */
      if (+b.dataset.om > 0) i.value = cur === 0 ? Math.max(mn, Math.min(qte - tot, mn)) : cur + 1;
      else i.value = cur - 1 < mn ? 0 : cur - 1;
      refresh();
    });
    /* formule choisie : seuls les groupes compris dans la formule restent visibles ; les choix des autres sont décochés */
    const formule = () => {
      const v = form.variante?.value || '';
      $$('[data-var]', form).forEach(fs => { const ok = JSON.parse(fs.dataset.var).includes(v); fs.hidden = !ok; if (!ok) $$('input:checked', fs).forEach(i => { i.checked = false; }); });
    };
    const refresh = () => {
      formule();
      const r = read();
      const t = $('[data-conf-total]', form);
      if (t) t.textContent = r.total == null ? (P.prixAffiche || 'Sur devis') : euros(r.total);
      /* suppléments par part (coq roussi + 5 €) : une ligne chacun, juste au-dessus du total */
      let sp = $('[data-conf-supp]', form);
      if (!sp && t) { sp = document.createElement('div'); sp.className = 'conf-supp'; sp.dataset.confSupp = ''; t.closest('.conf-tot').before(sp); }
      if (sp) { sp.hidden = !r.supps.length; sp.innerHTML = r.supps.map(x => `<p><span>${x.ligne ? esc(x.ligne) : `Supplément ${esc(x.label.toLowerCase())}`}<small>${x.n} ${esc(x.unite || 'part')}${x.n > 1 ? 's' : ''} × ${euros(x.puCents)}</small></span><b>+ ${euros(x.n * x.puCents)}</b></p>`).join(''); }
      const u = $('[data-unit]', form); if (u) u.textContent = plur(P.unite || '', r.qte);
      /* conseil personnel : sur une fiche « par personne », d'après la quantité ; sur la fiche Personnel de service, d'après les invités indiqués */
      const cp = $('[data-conseil-pers]', form);
      if (cp) {
        const inv = perPers ? r.qte : nbInv, n = Math.max(1, Math.ceil(inv / 25));
        cp.innerHTML = 'Comptez 1 personne de service pour 25 invités' + (inv ? ` : pour ${inv} invités, <b>${n} personne${n > 1 ? 's' : ''} conseillée${n > 1 ? 's' : ''}</b>.` : '.');
      }
      $$('[data-prop]', form).forEach(d => d.classList.toggle('on', $('[data-prop-on]', d).checked));
      $$('[data-fmt]', form).forEach(d => { const n = +$('[data-fn]', d).value > 0; d.classList.toggle('on', n); $('[data-fq="-1"]', d).disabled = !n; });
      $$('[data-gat]', form).forEach(fs => gateaux(fs, r.qte));
      $$('[data-g]', form).forEach(fs => {
        if ($('[data-oq]', fs)) return portions(fs, r.qte);
        if ($('select[data-gsel]', fs)) return; /* choix dans une liste déroulante (Buffet tout sucré) : rien à griser */
        if ($('input[type=radio]', fs)) { $$('input', fs).forEach(i => i.parentElement.classList.toggle('on', i.checked)); return; }
        const max = +fs.dataset.max, n = $$('input:checked', fs).length;
        $$('input', fs).forEach(i => { i.disabled = !i.checked && n >= max; i.parentElement.classList.toggle('on', i.checked); });
        /* pièces par personne (Buffet chinois, Jean-Luc 2026-11-29) : le total suit le nombre d'invités, en direct.
           Ex. 6 entrées différentes pour 20 invités : 6 × 20 = 120 pièces, 20 de chaque. */
        const st = $('[data-gpp]', fs);
        if (st) {
          const pp = +st.dataset.gpp, tot = pp * r.qte, { g, sg, sgs } = regleG(fs), exact = g.exact && max === pp;
          const fem = /e$/.test(sg), choisi = (fem ? 'choisie' : 'choisi') + (n > 1 ? 's' : '');
          const etat = exact ? (n === max ? `✓ ${n} ${sgs} ${fem ? 'choisies' : 'choisis'} : c’est complet` : `${n} ${n > 1 ? sgs : sg} ${choisi} sur ${max} : encore ${max - n} à cocher`) : n ? `${n} ${n > 1 ? sgs : sg} ${choisi}` : `${fem ? 'Aucune' : 'Aucun'} ${sg} ${choisi} pour l’instant`;
          const detail = exact ? `Pour ${r.qte} invités : ${pp} pièces par personne (une de chaque ${sg}), soit <b>${tot} pièces au total</b>, ${r.qte} de chaque.`
            : `Pour ${r.qte} invités : ${pp} pièces par personne, soit <b>${tot} pièces au total</b>${n > 1 && tot % n === 0 ? `, ${tot / n} de chaque ${sg}` : n > 1 ? ', réparties entre vos choix' : ''}.`;
          /* un seul style au choix (brochettes du buffet chinois, Jean-Luc 2026-11-29) : toutes les pièces de ce style */
          const seul = g.exact && max === 1, nomSeul = seul && n ? ($('input:checked', fs).parentElement.querySelector('span').firstChild.textContent || '').trim() : '';
          const etatS = seul ? (n ? `✓ Votre choix : ${nomSeul}` : `Choisissez 1 ${sg}`) : etat;
          const detailS = seul ? `Pour ${r.qte} invités : ${pp} ${pp > 1 ? sgs : sg} par personne, soit <b>${tot} ${tot > 1 ? sgs : sg} au total</b>, toutes du même style.` : detail;
          st.className = 'gstat' + ((exact || seul) && n === max ? ' ok' : '');
          st.innerHTML = `<b>${etatS}</b><span>${detailS}</span>`;
        }
      });
    };
    /* nombre ou heures de l'animateur changés : la proposition se coche d'elle-même */
    form.addEventListener('change', e => { if (e.target.matches?.('[data-ph-nb], [data-ph-h]')) { const c = $('[data-prop-on]', e.target.closest('[data-prop]')); if (c) c.checked = true; } }, true);
    form.addEventListener('input', refresh); form.addEventListener('change', refresh);
    /* « Mettre 52 personnes » : la ligne reste à sa place (rien ne bouge sous le doigt), le lien devient une simple confirmation */
    $('[data-inv]', form)?.addEventListener('click', e => { const b = e.currentTarget; q.value = b.dataset.inv; b.blur(); const ok = document.createElement('span'); ok.className = 'inv-ok'; ok.textContent = `✓ ${b.dataset.inv} ${plur(P.unite || '', +b.dataset.inv)} (vos invités)`; b.replaceWith(ok); refresh(); });
    /* garde-fou (demande de Jean-Luc, 2026-11-28) : un clic dans le pavé de commande (quantité, personnel, pack, choix, propositions)
       ne doit jamais faire descendre la page ; si le navigateur la déplace tout seul juste après le clic, on la remet où elle était */
    {
      let y0 = null, t0 = 0;
      const note = () => { y0 = scrollY; t0 = performance.now(); };
      const garde = e => {
        if (y0 == null || e.target.closest?.('[type=submit]')) return;
        const y = y0, t = t0;
        const remet = () => { if (y0 === y && performance.now() - t < 900 && Math.abs(scrollY - y) > 40) scrollTo({ top: y, behavior: 'instant' }); };
        requestAnimationFrame(() => { remet(); requestAnimationFrame(remet); });
        setTimeout(remet, 120); setTimeout(remet, 350);
      };
      form.addEventListener('pointerdown', note, true);
      form.addEventListener('click', garde, true);
      form.addEventListener('toggle', garde, true);
      form.addEventListener('change', garde, true);
      addEventListener('touchmove', () => { y0 = null; }, { passive: true });
      addEventListener('wheel', () => { y0 = null; }, { passive: true });
    }
    $$('[data-q]', form).forEach(b => b.addEventListener('click', () => { const step = perPers && +q.value >= 20 ? 5 : 1; q.value = Math.min(P.stock > 0 ? P.stock : Infinity, Math.max(P.min || 1, (+q.value || 0) + (+b.dataset.q) * step)); refresh(); }));
    /* stock des plateaux (Jean-Luc, 2026-12-05) : jamais plus que le nombre de plateaux restants */
    if (q && P.stock > 0) { q.max = P.stock; q.addEventListener('change', () => { if (+q.value > P.stock) { q.value = P.stock; refresh(); } }); }
    refresh();
    let go = 'add';
    /* après « Ajouter ce plateau » : récapitulatif, puis plateau suivant (choix remis à zéro) ou le même plateau encore une fois */
    const platSuivant = (etiq, resume) => {
      const box = $('[data-pl-un]', form); if (!box) return;
      let ok = $('[data-pl-ok]', box);
      if (!ok) { box.insertAdjacentHTML('beforeend', '<div class="pl-ok" data-pl-ok aria-live="polite"></div>'); ok = $('[data-pl-ok]', box); }
      const nb = sel.all().filter(l => l.slug === P.slug).length;
      ok.innerHTML = `<p>✓ <b>${esc(etiq)}</b> ajouté${resume ? ' : ' + esc(resume) : ''}.<br><small>${nb} plateau${nb > 1 ? 'x' : ''} ${esc(String(P.titre || '').split(' · ').pop())} dans votre sélection.</small></p><div class="row"><button type="button" class="btn btn-or sm" data-pl-next>Composer le plateau suivant</button><button type="button" class="btn btn-line sm" data-pl-dup>Ajouter le même plateau</button><small class="pl-dup-aide">Pour le même plateau, tapez d’abord le prénom de la personne ci-dessus.</small><a class="btn btn-line sm" href="/ma-selection">Voir ma sélection</a></div>`;
      numPl = nb + 1;
      $('[data-pl-next]', ok).onclick = () => {
        $$('[data-oq]', form).forEach(i => { i.value = 0; }); if (form.convive) form.convive.value = ''; if (form.note) form.note.value = '';
        $('[data-pl-n]', form).textContent = numPl; ok.remove(); refresh(); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      $('[data-pl-dup]', ok).onclick = () => {
        if (!dernier) return;
        /* prénom obligatoire, un nouveau pour chaque plateau (un sac au prénom par plateau, Jean-Luc 2026-12-08) */
        const nom = (form.convive?.value || '').trim();
        if (!nom || nom === dernier.prenom) { form.convive.value = ''; $('[data-pl-n]', form).textContent = numPl; signalerManques(form); return; }
        const e2 = `Plateau ${numPl} : ${nom}`; sel.add({ ...dernier, prenom: undefined, prenoms: [nom.slice(0, 30)], note: [e2, dernier.note].filter(Boolean).join(' · ') });
        dernier.prenom = nom; platSuivant(e2, dernier.resume);
      };
      ok.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    $$('button[type=submit]', form).forEach(b => b.addEventListener('click', () => { go = b.value; }));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const r = read();
      for (const fs of $$('[data-gat]', form)) {
        const g = gatDe(fs), N = gatN[g.id] || {};
        if (gatOn(fs) && !MGGateaux.complet(g, N, r.qte)) { toast(`Il manque ${r.qte - MGGateaux.total(g, N)} parts de gâteau pour vos ${r.qte} invités.`); fs.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      }
      for (const fs of $$('[data-g]', form)) {
        if (fs.hidden) continue;
        const g = (P.groupes || []).find(x => x.id === fs.dataset.g) || {};
        if ($('[data-oq]', fs)) {
          const v = $$('[data-oq]', fs).map(i => Math.max(0, Math.round(+i.value || 0))), tot = v.reduce((a, b) => a + b, 0), { mn, sg, k, u, us, parPers } = regleG(fs), cible = r.qte * k;
          let msg = '';
          if (g.libre) { if (v.some(x => x > 0 && x < mn)) msg = `${mn} ${sg}s minimum pour ${(g.titre || '').split(' · ')[0].toLowerCase()} (ou aucune).`; }
          else if (!tot) msg = `Indiquez le nombre voulu pour chaque ${sg}.`;
          else if (v.some(x => x > 0 && x < mn)) msg = `${mn} ${us} minimum pour chaque ${sg} choisi${/ée$/.test(sg) ? 'e' : ''}.`;
          else if (tot !== cible) msg = tot < cible ? `Il reste ${cible - tot} ${cible - tot > 1 ? us : u} à répartir : le total doit faire ${cible} (${parPers}).` : `${tot - cible} ${tot - cible > 1 ? us : u} de trop : le total doit faire ${cible} (${parPers}).`;
          if (msg) { toast(msg); fs.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
          continue;
        }
        const n = $$('input:checked, select[data-gsel] option:checked', fs).length;
        if (!g.facultatif && n === 0) { toast('Choisissez au moins une option : ' + (g.titre || '')); fs.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
        if (g.exact && n !== +fs.dataset.max) { toast(`Choisissez exactement ${fs.dataset.max} options : ${g.titre || ''}`); fs.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      }
      const gGat = (P.groupes || []).find(g => g.mode === 'gateaux');
      if (F.length && !r.qte) { toast('Indiquez au moins une bouteille.'); $('.conf-fmt', form).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (unParUn && form.convive && !form.convive.value.trim()) { form.convive.value = ''; signalerManques(form); return; } /* prénom obligatoire : un sac au prénom par plateau (Jean-Luc, 2026-12-08) */
      if (!sel.garde({ minCmd: P.minCmd || 0, avecPl: !!P.avecPl }, () => (form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }))))) return; /* plateaux et carte événementielle : jamais ensemble */
      const etiq = unParUn ? `Plateau ${numPl}${form.convive?.value.trim() ? ' : ' + form.convive.value.trim() : ''}` : '';
      const ajProp = ({ x, n, resume }) => sel.add({ slug: x.slug, titre: x.titre, photo: x.photo, rubrique: x.rubrique, unite: x.unite, min: x.min, minCmd: x.minCmd || 0, ...(x.avecPl ? { avecPlateaux: true } : {}), prixCents: x.prixCents, qte: n, variante: '', choix: {}, supCents: 0, supplements: [], resume: resume || '', note: '', personnel: null, pack: null, lieu: false, avec: P.titre, ...(x.slug === window.MGPizz?.PERS ? { avecPizzas: true, ...(n === MGPizz.nombre(r.qte) * MGPizz.heures(x) ? { pizzAuto: n } : {}) } : {}) });
      const estPz = ({ x }) => P.slug === window.MGPizz?.PIZZAS && x.slug === MGPizz.PERS;
      r.props.filter(estPz).forEach(ajProp); /* le pizzaïolo choisi ici entre avant les pizzas : pas de deuxième ligne automatique */
      if (unParUn) dernier = { prenom: form.convive?.value.trim(), slug: P.slug, titre: P.titre, photo: P.photo, rubrique: P.rubrique, unite: P.unite, min: P.min, minCmd: P.minCmd || 0, minSpe: P.minSpe || 0, speNom: P.speNom || '', prixCents: P.prixCents, qte: 1, variante: r.variante, choix: r.choix, supCents: r.sup, supplements: r.supps, resume: r.labels.join(', '), note: r.note, personnel: null, pack: null, lieu: false };
      /* un format = une ligne ; personnel, pack et annotation seulement sur la première */
      if (F.length) fmts().forEach(({ x, n }, k) => sel.add({ slug: x.slug, titre: x.titre, photo: x.photo, rubrique: P.rubrique, unite: x.unite, min: 1, minCmd: 0, minSpe: 0, speNom: '', prixCents: x.prixCents, qte: n, variante: '', choix: {}, supCents: 0, supplements: [], resume: x.titre.includes(x.contenance) ? '' : `${x.unite.charAt(0).toUpperCase() + x.unite.slice(1)} de ${x.contenance}`, note: k ? '' : r.note, personnel: !k && r.persNb ? { nb: r.persNb, heures: r.persH } : null, pack: !k && r.pack ? { id: r.pack, nb: r.qte } : null, lieu: false }));
      else sel.add({ slug: P.slug, titre: P.titre, photo: P.photo, rubrique: P.rubrique, unite: P.unite, min: P.min, minCmd: P.minCmd || 0, minSpe: P.minSpe || 0, speNom: P.speNom || '', ...(P.avecPl ? { avecPlateaux: true } : {}), ...(P.partage ? { partage: true } : {}), prixCents: P.prixCents, qte: r.qte, variante: r.variante, choix: r.choix, ...(gGat ? { gateaux: { id: gGat.id, options: gGat.options.map(({ id, label, valCents }) => ({ id, label, valCents })) } } : {}), supCents: r.sup, supplements: r.supps, resume: r.labels.join(', '), note: [etiq, r.note].filter(Boolean).join(' · '), ...(unParUn && form.convive?.value.trim() ? { prenoms: [form.convive.value.trim().slice(0, 30)] } : {}), personnel: r.persNb ? { nb: r.persNb, heures: r.persH } : null, pack: r.pack ? { id: r.pack, nb: r.qte } : null, lieu: !!P.lieu });
      r.props.filter(p => !estPz(p)).forEach(ajProp);
      if (go === 'devis') location.href = '/ma-selection';
      else if (unParUn) platSuivant(etiq, r.labels.join(', '));
      else toast(r.props.length ? `Ajouté à votre sélection, avec ${r.props.length > 1 ? r.props.length + ' propositions' : '1 proposition'}.` : 'Ajouté à votre sélection.', ['Voir ma sélection', '/ma-selection']);
    });
  });
  const sticky = $('[data-sticky]'), conf = $('[data-conf]');
  if (sticky && conf && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => sticky.classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 }).observe(conf);
    $('[data-scroll-conf]')?.addEventListener('click', () => conf.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  /* ---------- code postal → villes et frais de livraison ---------- */
  const R0 = MG.origine || { lat: 48.6948, lon: 2.2287 };
  const kmAR = (lat, lon) => {
    const rad = x => x * Math.PI / 180;
    const d = 2 * 6371 * Math.asin(Math.sqrt(Math.sin(rad(lat - R0.lat) / 2) ** 2 + Math.cos(rad(R0.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lon - R0.lon) / 2) ** 2));
    return Math.max(10, Math.round(d * 1.3 * 2)); /* route ≈ 1,3 × vol d'oiseau, aller-retour */
  };
  function villes(scope, onKm) {
    const cp = $('[data-cp]', scope), v = $('[data-ville]', scope), out = $('[data-livr]', scope);
    if (!cp || !v) return;
    let list = [];
    const upd = () => {
      const c = list.find(x => x.nom === v.value);
      const km = c ? kmAR(c.lat, c.lon) : 0;
      const L = window.MGLivr, hors = L && L.horsZone(cp.value);
      if (out && (c || hors)) out.innerHTML = hors ? `<b>${esc(c ? c.nom : 'Ce lieu')} est hors Île-de-France : nous consulter</b> pour la livraison (au ${esc(MG.tel || '')}). Votre demande de devis reste possible.`
        : L ? `Livraison à ${esc(c.nom)} : environ <b>${km} km</b> aller-retour, soit de <b>${euros(L.frais(T, 0, km))}</b> à <b>${euros(km * Math.min(...L.paliers(T).map(x => x.kmCents).filter(Boolean)))}</b> TTC selon le montant de la commande${L.offerteDes(T) != null ? `, <b>offerte au-delà de ${euros(L.offerteDes(T))} TTC</b>` : ''} (confirmé dans votre devis).`
        : `Livraison à ${esc(c.nom)} : environ <b>${km} km</b> aller-retour (confirmé dans votre devis).`;
      onKm && onKm(km, c, hors);
    };
    cp.addEventListener('input', async () => {
      const val = cp.value.replace(/\D/g, '').slice(0, 5); cp.value = val;
      if (val.length !== 5) { v.innerHTML = '<option value="">D’abord le code postal</option>'; list = []; upd(); return; }
      try {
        const r = await fetch(`https://geo.api.gouv.fr/communes?codePostal=${val}&fields=nom,centre&format=json`).then(x => x.json());
        list = r.map(x => ({ nom: x.nom, lat: x.centre?.coordinates?.[1], lon: x.centre?.coordinates?.[0] })).filter(x => x.lat);
      } catch { list = []; }
      v.innerHTML = list.length ? list.map(x => `<option>${esc(x.nom)}</option>`).join('') : '<option value="">Ville introuvable</option>';
      upd();
    });
    v.addEventListener('change', upd);
    if (cp.value) cp.dispatchEvent(new Event('input'));
  }
  $$('[data-calc]').forEach(el => villes(el));

  /* ---------- cases obligatoires oubliées (Jean-Luc, 2026-12-03) ----------
     au lieu de la petite bulle du navigateur (en anglais, à peine visible sur iPhone) : chaque case manquante est
     entourée de rouge avec une phrase en dessous, la page remonte sur la première et un message dit combien il en reste. */
  const MANQUE_TXT = {
    convive: 'Indiquez le prénom de la personne : il sera écrit sur son sac.',
    cgv: 'Cochez cette case pour accepter les conditions générales de vente.',
    rgpd: 'Cochez cette case pour que nous puissions traiter votre commande.',
    paiement: 'Choisissez votre moyen de paiement.',
    adresse: 'Indiquez l’adresse de livraison (numéro et rue).',
    tel: 'Indiquez votre numéro de téléphone, pour que le livreur puisse vous joindre.',
    nom: 'Indiquez votre prénom et votre nom.',
    email: 'Indiquez votre adresse e-mail.',
    date: 'Choisissez la date de livraison.',
    cp: 'Indiquez le code postal (5 chiffres).',
    ville: 'Choisissez la ville.',
    codeCompte: 'Indiquez votre code client en compte.',
    invites: 'Indiquez le nombre d’invités.'
  };
  const caseDe = el => el.type === 'radio' ? (el.closest('[data-pl-pay]') || el.closest('label')) : (el.closest('label') || el);
  const effaceManque = c => { c.classList.remove('manque'); $$('[data-manque-msg]', c).forEach(m => m.parentNode.removeChild(m)); };
  function signalerManques(f) {
    $$('.manque', f).forEach(effaceManque);
    const vus = new Set(), cases = [];
    for (const el of f.elements) {
      if (!el.willValidate || el.checkValidity() || !el.getClientRects().length) continue;
      if (el.name && vus.has(el.name)) continue; vus.add(el.name);
      const c = caseDe(el), v = el.validity;
      const txt = el.type === 'email' && v.typeMismatch ? 'Adresse e-mail incomplète (exemple : nom@societe.fr).'
        : MANQUE_TXT[el.name] || (v.valueMissing ? 'Cette case est obligatoire.' : 'Vérifiez cette case.');
      c.classList.add('manque');
      const m = document.createElement('p'); m.className = 'manque-msg'; m.dataset.manqueMsg = ''; m.setAttribute('role', 'alert'); m.textContent = txt;
      ((c.matches('.check') && c.querySelector(':scope > span')) || c).appendChild(m); cases.push({ el, c });
    }
    if (!cases.length) { f.reportValidity(); return; }
    const [p] = cases, reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
    p.c.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'center' });
    if (!/^(select|radio|checkbox|date)/.test(p.el.type)) setTimeout(() => { try { p.el.focus({ preventScroll: true }); } catch { /* */ } }, reduit ? 0 : 450);
    toast(cases.length > 1 ? `Il reste ${cases.length} cases à compléter, entourées en rouge.` : 'Il reste une case à compléter, entourée en rouge.');
  }
  const verifManque = e => { const el = e.target; if (!el.form) return; const c = caseDe(el); if (c.classList && c.classList.contains('manque') && el.checkValidity()) effaceManque(c); };
  document.addEventListener('input', verifManque, true);
  document.addEventListener('change', verifManque, true);

  /* ---------- page Ma sélection ---------- */
  const selPage = $('[data-selection]');
  if (selPage) {
    const list = $('[data-sel-list]', selPage), form = $('[data-demande]');
    const evt = store.get('mg_evt', {});
    const contact = store.get('mg_contact', {});
    if (evt.evt) form.evenement.value = evt.evt;
    if (evt.date) form.date.value = evt.date;
    if (evt.invites) form.invites.value = evt.invites;
    form.date.min = new Date().toISOString().slice(0, 10);
    for (const k of ['nom', 'email', 'tel', 'societe', 'adresse', 'cp']) if (contact[k]) form[k].value = contact[k]; nomVersCases(form);
    if (sel.all().some(l => l.slug === window.MGPizz?.PIZZAS)) sel.save(sel.all()); /* sélection gardée d'avant la règle du pizzaïolo */
    let km = 0, hors = false, zonePl = null;
    /* ---------- remarketing (Back-office > CRM > Remarketing) ----------
       la sélection est gardée dès qu'un e-mail ou un portable est écrit, pour pouvoir la renvoyer au visiteur s'il part sans envoyer sa demande ;
       le lien d'une relance (/r/<code> → ?reprise=<code>) remet la sélection et l'offre éventuelle (remise ou livraison offerte) */
    const nouvelleCle = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    let pcle = store.get('mg_panier', '');
    if (!/^[\w-]{12,40}$/.test(pcle)) { pcle = nouvelleCle(); store.set('mg_panier', pcle); }
    let rmk = store.get('mg_reprise', null), envoye = false;
    const offreR = () => !bonGarde() && rmk?.offre && Date.parse(rmk.offre.jusquau) > Date.now() ? rmk.offre : null;
    /* offre promo du site OU offre personnelle du lien, jamais les deux (Jean-Luc 2026-12-17) : la plus avantageuse, comme le serveur */
    const offreChoisie = items => {
      if (bonGarde()) return { lignes: items.map(() => null), montants: [], manque: [], totalCents: 0 }; /* bon d'achat : rien d'autre ne s'ajoute */
      const pc = promoCalc(items), oR = offreR();
      if (!oR || !pc.totalCents) return pc;
      const base0 = items.reduce((t, l) => t + (lineTotal(l) || 0), 0);
      if (base0 < (oR.minCents || 0)) return pc;
      const L = window.MGLivr, fp0 = L && L.fraisPlateaux && items.every(l => +l.minCmd > 0) ? L.fraisPlateaux(km, base0) : null;
      const cents = oR.type === 'pct' ? Math.round(base0 * oR.valeur / 100) : oR.type === 'eur' ? Math.min(base0, oR.valeur)
        : oR.type === 'livraison' ? (hors ? 0 : fp0 && !fp0.devis ? fp0.fraisCents : km * (L ? L.kmCents(T, base0) : 100)) : 0;
      return oR.type !== 'cadeau' && cents > pc.totalCents ? promoVide(pc) : { ...pc, persoEcartee: true };
    };
    let tSave = 0, dernierEnvoi = '';
    const sauverMaintenant = () => {
      tSave = 0;
      const items = sel.all(); if (!items.length || envoye) return;
      const f = Object.fromEntries(new FormData(form));
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email || '') && String(f.tel || '').replace(/\D/g, '').length < 10) return;
      const body = JSON.stringify({ cle: pcle, nom: f.nom, email: f.email, tel: f.tel, societe: f.societe, cp: f.cp, ville: f.ville, evenement: f.evenement, date: f.date, invites: f.invites, offres: !!form.offres?.checked, lignes: items });
      if (body === dernierEnvoi) return; dernierEnvoi = body;
      fetch('/api/paniers', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body, keepalive: body.length < 60000 }).catch(() => {});
    };
    const sauver = () => { clearTimeout(tSave); tSave = setTimeout(sauverMaintenant, 1500); };
    form.addEventListener('input', sauver); form.addEventListener('change', sauver);
    /* société donnée ou retirée : le minimum de commande change aussitôt */
    form.societe?.addEventListener('input', () => render());
    selPage.addEventListener('click', e => { if (e.target.closest('[data-pro-go]')) { form.societe.scrollIntoView({ behavior: 'smooth', block: 'center' }); form.societe.focus({ preventScroll: true }); } });
    addEventListener('pagehide', () => { if (tSave) { clearTimeout(tSave); sauverMaintenant(); } });
    const bandeauOffre = () => {
      const o = offreR(), b = $('[data-sel-rmk-b]'); if (!b) return;
      b.hidden = !o; if (o) b.innerHTML = `🎁 <b>Votre offre : ${esc(o.texte)}</b>, jusqu’au ${esc(o.fin)}. Elle s’applique toute seule quand vous envoyez votre demande.`;
    };
    const lineTotal = l => {
      if (l.prixCents == null) return null;
      let t = (l.prixCents + (l.supCents || 0)) * l.qte + (l.supplements || []).reduce((s, x) => s + x.n * x.puCents, 0);
      if (l.personnel) t += (T.personnel?.heureCents || 0) * l.personnel.nb * l.personnel.heures;
      const pk = (T.packs || []).find(x => x.id === l.pack?.id); if (pk) t += pk.prixCents * (l.pack.nb || l.qte);
      return t;
    };
    /* un bon cadeau sert sur la commande : aucun minimum (Jean-Luc, 2026-12-27) */
    const sansMin = items => { const b = bonGarde(); return !!b && b.sansMin !== false && items.some(l => bonVise(b, l) && lineTotal(l) > 0); };
    const minCmdManque = items => {
      if (sansMin(items)) return null;
      let min = Math.max(0, ...items.map(l => +l.minCmd || 0)); if (!min) return null;
      /* 3 plateaux OU 100 € suffisent (Jean-Luc, 2026-12-03) */
      /* les coffrets pris avec les plateaux (avecPlateaux) comptent dans les 100 €, pas dans les 3 plateaux (Jean-Luc, 2026-12-03) */
      const nbPl = items.filter(l => /plateau/i.test(l.unite || '') && !l.avecPlateaux).reduce((t, l) => t + (+l.qte || 0), 0), MP = (window.MGLivr && window.MGLivr.MIN_PLATEAUX) || 3;
      if (nbPl >= MP && !(zonePl && !zonePl.devis && zonePl.minCents > min)) return null;
      if (zonePl && !zonePl.devis && zonePl.minCents > min) min = zonePl.minCents; /* minimum propre à une zone (aucun pour le moment) */
      const tot = items.reduce((s, l) => s + (lineTotal(l) || 0), 0);
      return tot < min ? { min, manque: min - tot, nbPl, manquePl: MP - nbPl } : null;
    };
    /* minimum de commande d'une spécialité (népalais : 150 € TTC, sans minimum par plat ; Jean-Luc 2026-12-02) : sur le total de la sélection */
    const minSpeManque = items => {
      const l0 = items.filter(l => +l.minSpe > 0).sort((a, b) => b.minSpe - a.minSpe)[0]; if (!l0 || sansMin(items)) return null;
      const tot = items.reduce((s, l) => s + (lineTotal(l) || 0), 0);
      return tot < l0.minSpe ? { min: +l0.minSpe, manque: l0.minSpe - tot, nom: l0.speNom || 'cette spécialité' } : null;
    };
    /* minimum du traiteur (Jean-Luc, 2026-12-23) : 300 € TTC, 150 € si le client a donné sa société (2026-12-27), hors livraison, avant remises ; une ligne sur devis = total inconnu, pas de blocage */
    const estPro = () => { const t = (form.societe?.value || '').trim(); return /[\p{L}\d].*[\p{L}\d]/u.test(t) && !/^(non|aucune?|n[ée]ant|particuliers?|priv[ée]e?|perso(nnel)?|sans|rien|n\/?a)$/i.test(t); };
    const minTr = () => +(estPro() ? form.dataset.minPro : form.dataset.minTraiteur) || 0;
    const minTrManque = items => {
      if (!minTr() || sansMin(items) || items.every(l => +l.minCmd > 0) || !aTraiteur(items) || items.some(l => lineTotal(l) == null)) return 0;
      return Math.max(0, minTr() - items.reduce((s, l) => s + lineTotal(l), 0));
    };
    /* plateaux repas seuls (Jean-Luc, 2026-12-01) : commande directe, sans demande de devis. Pas de type d'événement ni d'invités
       (le nombre de plateaux est connu), livraison entre 9 h et midi à l'adresse complète, paiement par virement ou carte */
    let pl = false;
    const dateMinPl = () => { const h = +new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', hour12: false, timeZone: 'Europe/Paris' }).slice(0, 2); return new Date(Date.now() + (h < 12 ? 1 : 2) * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); };
    /* délai du traiteur (Jean-Luc, 2026-12-23) : 4 jours au moins dès que la sélection contient à manger ou à boire (plateaux repas à part) ;
       même règle au serveur (server/regles-traiteur.js) */
    const DELAI_J = +form.dataset.delaiJours || 4, horsDelai = new Set((form.dataset.horsDelai || '').split(' '));
    const jourParis = j => { const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + j); return d.toISOString().slice(0, 10); };
    const aTraiteur = items => items.some(l => !l.lieu && !/^lieu-/.test(l.slug || '') && !horsDelai.has(l.slug));
    const dateMinEv = items => jourParis(aTraiteur(items) ? DELAI_J : 0);
    let delaiKo = false;
    const verifDelai = () => {
      const items = sel.all(), t = !pl && aTraiteur(items), box = $('[data-delai]', form), info = $('[data-delai-info]', form);
      if (!pl) form.date.min = dateMinEv(items);
      delaiKo = !!(t && form.date.value && form.date.value < form.date.min);
      info.hidden = !t || delaiKo; box.hidden = !delaiKo;
      if (delaiKo) box.innerHTML = `⚠ Pour nos prestations traiteur, il nous faut <b>au moins ${DELAI_J} jours</b> : première date possible le <b>${esc(new Date(form.date.min + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }))}</b>. Pour une date plus proche, appelez-nous${MG.tel ? ` au <a href="tel:${esc(MG.tel.replace(/\s/g, ''))}">${esc(MG.tel)}</a>` : ''} : nous regardons ensemble ce qui est possible.`;
    };
    /* adresse complète de livraison : toujours, sauf réception dans un de nos lieux */
    const modeAdresse = items => {
      const v = pl || !items.some(l => l.lieu || /^lieu-/.test(l.slug || ''));
      $$('[data-adr]', form).forEach(el => { el.hidden = !v; $$('input', el).forEach(i => { i.disabled = !v; }); });
    };
    form.date.addEventListener('change', () => verifDelai());
    const modePlateaux = items => {
      const v = !!(items.length && items.every(l => +l.minCmd > 0));
      const nb = items.filter(l => /plateau/i.test(l.unite || '') && !l.avecPlateaux).reduce((t, l) => t + (+l.qte || 0), 0);
      const nc = items.filter(l => l.avecPlateaux).reduce((t, l) => t + (+l.qte || 0), 0);
      const n = $('[data-pl-nb]'); if (n) n.textContent = [nb ? `${nb} plateau${nb > 1 ? 'x' : ''} repas` : '', nc ? `${nc} coffret${nc > 1 ? 's' : ''} à partager` : ''].filter(Boolean).join(' et ');
      if (v === pl && document.body.dataset.plMode) return;
      pl = v; document.body.dataset.plMode = v ? '1' : '0';
      $$('[data-ev]').forEach(el => { el.hidden = v; $$('input,select,textarea', el).forEach(i => { i.disabled = v; }); });
      $$('[data-pl]').forEach(el => { el.hidden = !v; $$('input,select,textarea', el).forEach(i => { if (!i.closest('.pl-off')) i.disabled = !v; }); });
      const btn = $('[data-send]', form); if (btn && !btn.disabled) btn.textContent = v ? 'Valider ma commande' : 'Envoyer ma demande de devis';
      form.date.min = v ? dateMinPl() : dateMinEv(items);
      if (v && form.date.value && form.date.value < form.date.min) form.date.value = '';
      verifDispo();
    };
    /* jour complet (capacité de production, CRM › Plateaux repas) : message sous la date et commande bloquée (Jean-Luc, 2026-12-01) */
    let dispoKo = '';
    const nbPlateaux = () => sel.all().filter(l => /plateau/i.test(l.unite || '') && !l.avecPlateaux).reduce((t, l) => t + (+l.qte || 0), 0);
    const verifDispo = async () => {
      const box = $('[data-pl-dispo]'), d = form.date.value;
      const mbox = $('[data-pl-menu]');
      if (!pl || !d) { dispoKo = ''; if (box) box.hidden = true; if (mbox) mbox.hidden = true; return; }
      try {
        const r = await fetch(`/api/plateaux/disponibilite?date=${encodeURIComponent(d)}&nb=${nbPlateaux()}&pl=${encodeURIComponent(sel.all().filter(l => /plateau/i.test(l.unite || '') || l.avecPlateaux).map(l => l.slug + ':' + (+l.qte || 0)).join(','))}`).then(x => x.json());
        if (form.date.value !== d) return;
        dispoKo = r.ok ? '' : r.message;
        if (box) { box.hidden = r.ok; box.textContent = r.ok ? '' : '⚠ ' + r.message; }
        /* plateau du jour : sa composition change chaque jour → celle de la date choisie (Jean-Luc, 2026-12-01) */
        const m = r.menuJour, duJour = sel.all().some(l => l.slug === 'plateau-repas-du-jour');
        if (mbox) { mbox.hidden = !(m && duJour); if (m && duJour) { const N = { entree: 'Entrée', plat: 'Plat', fromage: 'Fromage', pain: 'Pain', dessert: 'Dessert' }; mbox.innerHTML = '<b>🍽 Votre plateau de la semaine pour ce jour-là</b><ul>' + Object.keys(N).filter(k => m[k]).map(k => `<li><span>${N[k]}</span> ${esc(m[k])}</li>`).join('') + '</ul>'; } }
      } catch { /* le serveur vérifie de toute façon à l'envoi */ }
    };
    form.date.addEventListener('change', verifDispo);
    /* sacs individuels (Jean-Luc, 2026-12-08) : chaque plateau repas part dans son sac kraft, marqué au marqueur du prénom de la
       personne. Un prénom par plateau, obligatoire pour une commande de plateaux ; gardé sur la ligne (l.prenoms) et envoyé au serveur. */
    const estSac = l => +l.minCmd > 0 && /plateau/i.test(l.unite || '') && !l.avecPlateaux && !l.partage && l.slug !== 'plateau-fruits-de-mer-pour-2'; /* plateau à partager : pas de sac au prénom (2026-12-08) */
    const prenomsDe = l => {
      const n = Math.min(200, Math.max(0, Math.round(+l.qte || 0))), P = Array.isArray(l.prenoms) ? l.prenoms.slice(0, n) : [];
      const m = /Plateau \d+ : ([^·]+)/.exec(l.note || ''); if (!P[0] && m) P[0] = m[1].trim(); /* plateau composé : prénom déjà tapé */
      while (P.length < n) P.push('');
      return P;
    };
    const sacsHtml = l => {
      if (!estSac(l)) return '';
      const P = prenomsDe(l);
      return `<div class="sel-sacs" data-sacs><p class="sel-sacs-t">🛍 <b>Un sac kraft individuel par plateau</b>, marqué au prénom de la personne. Indiquez le prénom de chacun :</p><div class="sel-sacs-l">${P.map((v, j) => `<label><span>Sac ${j + 1}${P.length > 1 ? '' : ''}</span><input data-prenom="${j}" value="${esc(v)}" maxlength="30" placeholder="Prénom" autocomplete="off" aria-label="Prénom pour le sac ${j + 1}"></label>`).join('')}</div></div>`;
    };
    const sacsManquants = () => $$('[data-prenom]', list).filter(i => !i.value.trim());
    list.addEventListener('input', e => {
      const i = e.target.closest('[data-prenom]'); if (!i) return;
      const items = sel.all(), it = items.find(x => x.key === i.closest('[data-k]').dataset.k); if (!it) return;
      const P = prenomsDe(it); P[+i.dataset.prenom] = i.value.slice(0, 30); it.prenoms = P; sel.save(items);
      if (i.value.trim()) { i.closest('label').classList.remove('manque'); }
    });
    /* audit téléphone (Jean-Luc 2026-12-10) : le nombre d'invités tapé dans le formulaire est proposé en un clic sur chaque prestation « par personne »
       (règle du 2026-11-22 : la quantité part du minimum, le nombre d'invités est seulement proposé) */
    const invSel = () => Math.max(0, Math.round(+form.invites.value || 0));
    let bonTout = false;
    /* bon d'achat : code tapé dans la sélection, ou retiré */
    form.addEventListener('click', async e => {
      if (e.target.closest('[data-bon-x]')) { store.set('mg_bon', null); render(); toast('Bon d’achat retiré de votre sélection.'); return; }
      if (!e.target.closest('[data-bon-ok]')) return;
      const i = $('[data-bon-code]', form), v = (i?.value || '').trim(); if (!v) { i?.focus(); return; }
      try { const j = await bonCharger(v); if (!j.ok || !j.bon) { toast(j.error || 'Ce code n’est pas reconnu.'); return; } store.set('mg_bon', { code: j.bon.code, bon: j.bon }); render(); toast(`Bon d’achat appliqué : ${j.bon.offre}.`); }
      catch { toast('Vérification impossible pour le moment. Réessayez.'); }
    });
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-bon-code]')) { e.preventDefault(); $('[data-bon-ok]', form)?.click(); } });
    form.invites.addEventListener('input', () => render());
    const render = () => {
      const items = sel.all();
      if (!items.length) {
        list.innerHTML = `<div class="empty"><h2>Votre sélection est vide</h2><p>Un cocktail, un buffet du monde, un DJ ? Tout commence dans la boutique.</p><a class="btn btn-vert" href="/boutique">Voir la boutique</a></div>`;
      } else {
        const pc = offreChoisie(items);
        list.innerHTML = items.map((l, i) => {
          const t = lineTotal(l), pr = pc.lignes[i];
          const pk = (T.packs || []).find(x => x.id === l.pack?.id);
          return `<article class="sel-i" data-k="${l.key}">
            ${l.photo ? `<img src="${esc(l.photo)}" alt="">` : '<span class="noimg"></span>'}
            <div class="sel-c"><p class="eyebrow">${esc(l.rubrique || '')}</p><h3>${titreHtml(l.titre)}${l.variante ? ` <small>· ${esc(l.variante)}</small>` : ''}</h3>
            ${l.resume ? `<p class="small">${esc(l.resume)}</p>` : ''}${(l.supplements || []).map(x => `<p class="small sel-supp">+ ${x.ligne ? esc(x.ligne) : `Supplément ${esc(x.label.toLowerCase())}`} : ${x.n} ${esc(x.unite || 'part')}${x.n > 1 ? 's' : ''} × ${euros(x.puCents)} = <b>${euros(x.n * x.puCents)}</b></p>`).join('')}
            ${l.personnel ? `<p class="small">+ Personnel : ${l.personnel.nb} pers. × ${l.personnel.heures} h</p>` : ''}${pk ? `<p class="small">+ ${esc(pk.label)}</p>` : ''}${l.note ? `<p class="small">Note : ${esc(l.note)}</p>` : ''}
            ${sacsHtml(l)}
            ${!l.lieu && /personne/.test(l.unite || '') && invSel() > l.qte ? `<p class="sel-inv"><button type="button" class="btn btn-or sm" data-inv-sel="${invSel()}">Passer à ${invSel()} personnes</button> <small>pour vos ${invSel()} invités</small></p>` : ''}
            <div class="sel-a">${l.lieu ? '' : `<div class="qty sm"><button type="button" data-d="-1" aria-label="Moins">−</button><input type="number" value="${l.qte}" min="${l.min || 1}" data-qte aria-label="Quantité"><button type="button" data-d="1" aria-label="Plus">+</button></div><span class="small">${esc(l.unite || '')}</span>`}
            <button type="button" class="lnk" data-del>Retirer</button></div></div>
            <b class="sel-p">${t == null ? 'Sur devis' : pr ? `<s>${euros(t)}</s>${euros(t - pr.remiseCents)}<small class="sel-pr">🎁 −${String(pr.pct).replace('.', ',')} %</small>` : euros(t)}</b></article>`;
        }).join('') + '<p class="row"><a class="lnk" href="/boutique">+ Ajouter une autre prestation</a></p>';
      }
      const pcal = offreChoisie(items), brut = items.reduce((s, l) => s + (lineTotal(l) || 0), 0), sub0 = brut - pcal.totalCents;
      /* offre d'une relance (remarketing) : même calcul que le serveur (POST /api/demandes) ; non cumulable avec l'offre promo */
      const oR = pcal.persoEcartee ? null : offreR(), okR = oR && sub0 >= (oR.minCents || 0);
      const remR = okR && oR.type === 'pct' ? Math.round(sub0 * oR.valeur / 100) : okR && oR.type === 'eur' ? Math.min(sub0, oR.valeur) : 0, livR = okR && oR.type === 'livraison';
      const sub = sub0 - remR;
      const br = $('[data-sel-rmk]'); if (br) { br.hidden = !remR; $('[data-sel-rmk-v]').textContent = '− ' + euros(remR); }
      const bp = $('[data-sel-promo]');
      if (bp) { bp.hidden = !pcal.totalCents; $('[data-sel-promo-v]').textContent = '− ' + euros(pcal.totalCents); }
      const mq = pcal.manque[0], hint = $('[data-sel-promo-hint]') || (() => { const x = document.createElement('p'); x.className = 'small sel-promo-hint'; x.dataset.selPromoHint = ''; $('.sel-tot')?.after(x); return x; })();
      /* promotions non cumulables (Jean-Luc 2026-12-17) : on le dit dès qu'une offre s'applique */
      const cu = $('[data-sel-cumul]') || (() => { const x = document.createElement('p'); x.className = 'sel-cumul'; x.dataset.selCumul = ''; $('.sel-tot')?.after(x); return x; })();
      cu.hidden = !(pcal.totalCents || remR || livR || pcal.persoEcartee);
      cu.textContent = pcal.persoEcartee ? '🎁 Votre offre personnelle n’est pas cumulable avec l’offre promo en cours : nous appliquons la plus avantageuse pour vous.' : 'Offres non cumulables avec d’autres promotions : une seule offre s’applique par commande.';
      hint.hidden = !mq; if (mq) hint.innerHTML = `🎁 Plus que <b>${euros(mq.cents)}</b> pour profiter de l’offre « ${esc(mq.p.titre)} ».`;
      /* paliers de livraison (Jean-Luc, 2026-11-25) : prix du km selon le total, et message à chaque palier suivant */
      /* plateaux repas seuls, livrés à moins de 8 km du laboratoire : livraison offerte (Jean-Luc, 2026-11-30) */
      /* plateaux repas seuls : frais fixes par zone (Jean-Luc, 2026-12-03) : ≤ 8 km offerte, 8-15 km 15 €, 15-25 km 29 €, au-delà sur devis */
      const seulsPR = !!(window.MGLivr && window.MGLivr.fraisPlateaux && !hors && items.length && items.every(l => +l.minCmd > 0));
      const fp = seulsPR ? window.MGLivr.fraisPlateaux(km, sub) : null, fpOk = fp && !fp.devis ? fp : null;
      zonePl = fp;
      const zonePR = !!(fpOk && fpOk.zone === 0);
      const L = window.MGLivr, pu = hors || livR || fpOk ? 0 : L ? L.kmCents(T, sub) : 100, offerte = km && !hors && (fpOk ? fpOk.offerte || livR : pu === 0);
      const fl = fpOk ? (livR ? 0 : fpOk.fraisCents) : km * pu;
      $('[data-sel-sub]').textContent = euros(brut);
      $('[data-sel-livr]').textContent = hors || (fp && fp.devis) ? 'Sur devis' : km ? (offerte ? 'Offerte' : euros(fl)) : '—';
      const rest = $('[data-sel-offerte]');
      if (rest) {
        const msg = pl && !km ? '' : hors ? 'Livraison hors Île-de-France : nous consulter, le tarif sera précisé dans votre devis.' : livR ? '🎁 Livraison offerte grâce à votre offre.' : fp ? L.messagePlateaux(fp) : L ? L.message(T, sub) : '';
        rest.innerHTML = msg ? `${hors || offerte || !L || fp ? '' : (km ? `Frais de livraison : <b>${euros(fl)}</b>. ` : '')}${esc(msg)}` : '';
        rest.classList.toggle('proche', fp ? !!(fpOk && !fpOk.offerte && fpOk.manqueOfferteCents <= 10000) : !!(L && !hors && L.suivant(T, sub) && L.suivant(T, sub).manqueCents <= 10000));
      }
      /* minimum de commande pour la livraison (Plateaux repas : 100 € depuis le 2026-12-01) : message et envoi bloqué tant qu'il manque */
      /* plateaux repas et carte événementielle mélangés (ancienne sélection, assistant vocal…) : on le dit et l'envoi est bloqué */
      const bx = $('[data-sel-mixte]') || (() => { const x = document.createElement('p'); x.className = 'wrap'; x.innerHTML = '<p class="sel-mincmd sel-mixte"></p>'; selPage.before(x); x.dataset.selMixte = ''; return x; })();
      bx.hidden = new Set(items.map(coteDe)).size < 2;
      if (!bx.hidden) bx.firstChild.innerHTML = '⚠ <b>Les plateaux repas et notre carte événementielle se commandent séparément.</b> Retirez l’un ou l’autre de votre sélection : envoyez d’abord une demande, puis faites la seconde.';
      const mc = minCmdManque(items), bm = $('[data-sel-mincmd]') || (() => { const x = document.createElement('p'); x.className = 'sel-mincmd'; x.dataset.selMincmd = ''; list.after(x); return x; })();
      const mt = mc ? 0 : minTrManque(items), ms = mc || mt ? null : minSpeManque(items);
      bm.hidden = !mc && !ms && !mt; { const mi = $('[data-min-info]', form); if (mi) mi.hidden = !minTr() || sansMin(items) || items.every(l => +l.minCmd > 0) || !aTraiteur(items); }
      if (mt) bm.innerHTML = `⚠ Commande minimum <b>${euros(minTr()).replace(',00', '')} TTC hors frais de livraison</b>${estPro() ? ' pour les entreprises' : ''}. Il manque encore <b>${euros(mt)}</b> : ajoutez des quantités ou d’autres prestations.${estPro() ? '' : ` Vous commandez pour une entreprise ? Le minimum est de ${euros(+form.dataset.minPro || 0).replace(',00', '')} : <button type="button" class="lnk" data-pro-go>indiquez votre société</button>.`}`; if (mc) bm.innerHTML = `⚠ Les plateaux repas sont livrés <b>dès ${(window.MGLivr && window.MGLivr.MIN_PLATEAUX) || 3} plateaux ou ${euros(mc.min).replace(',00', '')} de commande</b>. Ajoutez encore <b>${mc.manquePl} plateau${mc.manquePl > 1 ? 'x' : ''}</b>, ou <b>${euros(mc.manque)}</b> de plateaux ou de coffrets à partager.`;
      else if (ms) bm.innerHTML = `⚠ Commande minimum <b>${euros(ms.min).replace(',00', '')} TTC</b> pour ${esc(ms.nom)}. Il manque encore <b>${euros(ms.manque)}</b> : ajoutez des plats ou d’autres prestations.`;
      /* bon d'achat (Jean-Luc 2026-12-18) : non cumulable, calculé sur les prix pleins, livraison comprise si « tout offert » */
      const bon = bonGarde(), bc = bon ? bonCalc(bon, items, lineTotal, hors || (fp && fp.devis) ? 0 : fl) : null;
      const bl = $('[data-sel-bonl]'); if (bl) { bl.hidden = !bc?.total; $('[data-sel-bon-v]').textContent = '− ' + euros(bc?.total || 0); }
      if (bon) { cu.hidden = false; cu.textContent = '🎁 Bon d’achat non cumulable avec d’autres promotions : seul votre bon s’applique.'; }
      const bb = $('[data-sel-bon]');
      if (bb) bb.innerHTML = bon ? `<p class="sel-bon-on">🎁 <b>Bon d’achat ${esc(bon.code)}</b> : ${esc(bon.offre)} ${esc(bon.portee)}.${bc && !bc.assiette ? ' <b class="sel-bon-ko">Aucune prestation de votre sélection n’est couverte par ce bon.</b>' : bc?.assiette && bon.sansMin !== false ? ' Pas de minimum de commande avec votre bon.' : ''} <button type="button" class="lnk" data-bon-x>Retirer</button>${bc && bon.mode !== 'pct' && bon.montantCents - bc.total > 0 ? `<small class="sel-bon-reste">💡 Il vous reste <b>${euros(bon.montantCents - bc.total)}</b> sur votre bon : profitez-en pour ajouter des prestations, la monnaie n’est pas rendue.</small>` : ''}</p>`
        : `<details class="sel-bon-f"><summary>🎁 Vous avez un bon d’achat ?</summary><div class="sel-bon-l"><input data-bon-code placeholder="MAG-XXXX-XXXX" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="20" aria-label="Code du bon d’achat"><button type="button" class="btn btn-line sm" data-bon-ok>Appliquer</button></div></details>`;
      const reste = sub + fl - (bc?.total || 0);
      /* commande de plateaux entièrement couverte par le bon : rien à régler, pas de moyen de paiement à choisir */
      bonTout = !!(bon && bc?.total && reste <= 0);
      $('[data-sel-total]').textContent = euros(Math.max(0, reste)) + (items.some(l => l.prixCents == null) ? ' + sur devis' : '');
      modePlateaux(items); verifDelai(); modeAdresse(items);
      /* 3 ou 4 fois sans frais : Klarna s'arrête à 4 500 € TTC, et jamais pour les plateaux repas payés en ligne */
      { const p4 = $('.sel-4x'); if (p4) p4.hidden = reste > 450000 || pl; }
      { const pay = $('[data-pl-pay]'); if (pay) { pay.hidden = bonTout; $$('input', pay).forEach(i => { i.disabled = bonTout || !pl || !!i.closest('.pl-off'); }); } }
      sauver();
    };
    list.addEventListener('click', e => {
      const art = e.target.closest('[data-k]'); if (!art) return;
      const items = sel.all(), it = items.find(x => x.key === art.dataset.k); if (!it) return;
      if (e.target.closest('[data-del]')) {
        const L = items.filter(x => x !== it), PZ = window.MGPizz;
        sel.save(it.slug === PZ?.PIZZAS ? PZ.sansPizzas(L) : L); render();
        if (it.slug === PZ?.PERS && sel.all().some(x => x.slug === PZ.PERS)) toast('Les pizzas sont préparées sur place : un pizzaïolo est toujours compris dans la commande.');
        return;
      }
      const iv = e.target.closest('[data-inv-sel]');
      if (iv) { it.qte = Math.max(it.min || 1, +iv.dataset.invSel || it.qte); if (it.pack) it.pack.nb = it.qte; sel.save(items); render(); toast(`${String(it.titre || '').replace(/\*\*/g, '')} : ${it.qte} personnes.`); return; }
      const d = e.target.closest('[data-d]');
      if (d) { const step = /personne/.test(it.unite || '') && it.qte >= 20 ? 5 : 1; it.qte = Math.max(it.min || 1, it.qte + (+d.dataset.d) * step); if (it.pack) it.pack.nb = it.qte; sel.save(items); render(); }
    });
    list.addEventListener('change', e => {
      if (!e.target.matches('[data-qte]')) return;
      const items = sel.all(), it = items.find(x => x.key === e.target.closest('[data-k]').dataset.k);
      it.qte = Math.max(it.min || 1, +e.target.value || 1); if (it.pack) it.pack.nb = it.qte; sel.save(items); render();
    });
    villes(form, (k, c, h) => { km = k; hors = !!h; render(); });
    render();
    bandeauOffre();
    const repCode = new URLSearchParams(location.search).get('reprise');
    if (repCode) fetch('/api/paniers/reprise/' + encodeURIComponent(repCode)).then(r => r.ok ? r.json() : null).then(j => {
      try { history.replaceState(null, '', '/ma-selection'); } catch { /* */ }
      if (!j) return;
      if (j.lignes?.length && !sel.all().length) sel.save(j.lignes);
      if (j.cle && /^[\w-]{12,40}$/.test(j.cle)) { pcle = j.cle; store.set('mg_panier', pcle); }
      for (const k of ['nom', 'email', 'tel', 'societe']) if (j.contact?.[k] && !form[k].value) form[k].value = j.contact[k]; nomVersCases(form);
      if (j.evenement?.type && [...form.evenement.options].some(o => o.value === j.evenement.type)) form.evenement.value = j.evenement.type;
      if (j.evenement?.date && !form.date.value && j.evenement.date >= form.date.min) form.date.value = j.evenement.date;
      if (j.evenement?.invites && !form.invites.value) form.invites.value = j.evenement.invites;
      if (j.contact?.cp && !form.cp.value) { form.cp.value = j.contact.cp; form.cp.dispatchEvent(new Event('input')); }
      rmk = { code: repCode, offre: j.offre }; store.set('mg_reprise', rmk);
      render(); bandeauOffre();
    }).catch(() => {});
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const items = sel.all();
      if (!items.length) { toast('Ajoutez au moins une prestation.'); return; }
      if (new Set(items.map(coteDe)).size > 1) { toast('Les plateaux repas et notre carte événementielle se commandent séparément : retirez l’un ou l’autre de votre sélection.'); $('[data-sel-mixte]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      const mc = minCmdManque(items);
      if (mc) { toast(`Livraison des plateaux repas dès ${(window.MGLivr && window.MGLivr.MIN_PLATEAUX) || 3} plateaux ou ${euros(mc.min)} de commande : ajoutez encore ${mc.manquePl} plateau${mc.manquePl > 1 ? 'x' : ''}.`); $('[data-sel-mincmd]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      const mt = minTrManque(items);
      if (mt) { toast(`Commande minimum ${euros(minTr()).replace(',00', '')} TTC hors frais de livraison : il manque ${euros(mt)}.`); $('[data-sel-mincmd]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      const ms = minSpeManque(items);
      if (ms) { toast(`Commande minimum ${euros(ms.min)} TTC pour ${ms.nom} : il manque ${euros(ms.manque)}.`); $('[data-sel-mincmd]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (delaiKo) { toast(`Traiteur : commande au moins ${DELAI_J} jours à l’avance. Pour une date plus proche, appelez-nous.`); $('[data-delai]', form).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (!form.checkValidity()) { signalerManques(form); return; }
      if (pl) { const vides = sacsManquants(); if (vides.length) { vides.forEach(i => i.closest('label').classList.add('manque')); vides[0].scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => vides[0].focus({ preventScroll: true }), 400); toast(vides.length > 1 ? `Indiquez le prénom de chaque personne : il manque ${vides.length} prénoms, entourés en rouge.` : 'Indiquez le prénom de la personne pour le sac entouré en rouge.'); return; } }
      if (pl && zonePl && zonePl.devis) { toast(window.MGLivr.messagePlateaux(zonePl)); $('[data-sel-offerte]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (pl && dispoKo) { toast(dispoKo); $('[data-pl-dispo]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      const btn = $('[data-send]', form); btn.disabled = true; btn.textContent = 'Envoi…';
      const f = Object.fromEntries(new FormData(form));
      store.set('mg_contact', { nom: f.nom, email: f.email, tel: f.tel, societe: f.societe, cp: f.cp, adresse: f.adresse || contact.adresse || '' });
      store.set('mg_evt', { evt: f.evenement, date: f.date, invites: +f.invites });
      try {
        const r = await post('/api/demandes', { ...f, km, lignes: items, panier: pcle, reprise: offreR() ? rmk.code : '', bon: bonGarde()?.code || '', ...(pl && bonTout ? { paiement: 'bon' } : {}), ...(pl ? { plateaux: true } : {}) });
        envoye = true; clearTimeout(tSave);
        store.set('mg_reprise', null); store.set('mg_panier', nouvelleCle()); store.set('mg_bon', null);
        sel.save([]);
        const conv = conversion('demande', r.ref, r.totalEstimeCents);
        if (r.commande && r.lien) { await conv; location.href = r.lien + '#bon'; return; } /* commande de plateaux : page de la commande et du règlement */
        selPage.hidden = true;
        const done = $('[data-done]');
        done.hidden = false;
        done.innerHTML = `<div class="merci"><p class="eyebrow">${r.devisEnvoye ? 'Devis envoyé' : 'Demande envoyée'}</p><h2>Merci ${esc(r.prenom || f.prenom || prenomDe(f.nom))} !</h2><p class="lead">${r.devisEnvoye ? `Votre devis est prêt : il vient de partir à <b>${esc(f.email)}</b>. Vous pouvez le consulter en ligne dès maintenant.</p><p>Surtout, n’hésitez pas à nous contacter pour tout renseignement complémentaire.</p>` : `Votre demande <b>${esc(r.ref)}</b> est bien reçue. ${r.devisEstimatif ? `Votre <b>devis estimatif</b> arrive par e-mail dans quelques minutes. N’hésitez pas à nous contacter${auTel()} pour l’ajuster ensemble.` : 'L’équipe vérifie les disponibilités et vous envoie votre devis très vite, par e-mail.'}</p><p>Un e-mail de confirmation vient de partir à <b>${esc(f.email)}</b>.</p>`}<p class="row"><a class="btn btn-vert" href="${esc(r.espace)}">${r.devisEnvoye ? 'Voir mon devis' : 'Suivre ma demande'}</a><a class="lnk" href="/">Retour à l’accueil</a></p></div>`;
        done.scrollIntoView({ block: 'start' });
        /* même message en fenêtre au milieu de l'écran, pour qu'on le voie tout de suite (Jean-Luc, 2026-12-08) */
        $('.mixte')?.remove();
        const pop = document.createElement('div');
        pop.className = 'mixte merci-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'true');
        pop.innerHTML = `<div class="mixte-b">${done.querySelector('.merci').innerHTML.replace('<a class="lnk" href="/">Retour à l’accueil</a>', '<button type="button" class="lnk" data-mixte-x>Fermer</button>')}</div>`;
        const fermerPop = () => { pop.remove(); document.removeEventListener('keydown', echap); };
        const echap = e => { if (e.key === 'Escape') fermerPop(); };
        pop.addEventListener('click', e => { if (e.target === pop || e.target.closest('[data-mixte-x]')) fermerPop(); });
        document.addEventListener('keydown', echap);
        document.body.append(pop); $('.btn', pop)?.focus();
      } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = pl ? 'Valider ma commande' : 'Envoyer ma demande de devis'; if (pl) verifDispo(); }
    });
  }

  /* ---------- contact, espace client, signature du devis ---------- */
  const contactForm = $('[data-contact]');
  contactForm?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!contactForm.checkValidity()) { contactForm.reportValidity(); return; }
    const f = Object.fromEntries(new FormData(contactForm));
    try { const r = await post('/api/demandes', { ...f, type: 'contact', lignes: [] }); conversion('contact', r.ref); contactForm.innerHTML = `<p class="ok">Merci, votre message est bien envoyé (référence ${esc(r.ref)}). Nous vous répondons vite.</p>`; }
    catch (err) { toast(err.message); }
  });
  /* « Que souhaitez-vous ? » obligatoire sur les pages Anniversaire et Entreprises (Jean-Luc 2026-12-17 : plus de demande vide) :
     la question reprend en direct le nombre de personnes et la date déjà tapés ; à l'envoi, sans case cochée, le cadre passe en rouge */
  const enviesForm = form => {
    const fs = $('[data-envies]', form), q = $('[data-env-q]', form);
    if (!fs) return () => true;
    const maj = () => {
      if (!q) return;
      const n = +form.invites?.value || 0, d = form.date?.value ? new Date(form.date.value + 'T12:00') : null;
      const dt = d && !isNaN(d) ? d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
      q.textContent = n || dt ? `Pour ${n ? `vos ${n} ${q.dataset.qui || 'invités'}` : 'votre événement'}${dt ? ` le ${dt}` : ''}, que souhaitez-vous ?` : 'Que souhaitez-vous pour votre événement ?';
    };
    form.addEventListener('input', e => { if (e.target.name === 'invites' || e.target.name === 'date') maj(); if (e.target.name === 'envies' || e.target.name === 'message') { fs.classList.remove('cons-manque'); for (const m of form.querySelectorAll('[data-cons-err],[data-env-err]')) m.textContent = ''; } });
    form.addEventListener('change', e => { if (e.target.name === 'date') maj(); });
    maj();
    return () => {
      const ok = form.querySelectorAll('[name=envies]:checked').length || String(form.message?.value || '').trim().length >= 15;
      if (ok) return true;
      fs.classList.add('cons-manque');
      const ee = $('[data-env-err]', form); if (ee) ee.textContent = 'Cochez au moins une case ci-dessus.';
      const m = $('[data-cons-err]', form); if (m) m.textContent = 'Dites-nous ce que vous souhaitez : cochez au moins une case (buffet, cocktail, gâteau…). C’est ce qui nous permet de vous envoyer un vrai premier devis.';
      fs.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    };
  };
  /* page Entreprises : demande courte, sans sélection, marquée « Entreprise » dans le back-office (Jean-Luc 2026-11-28) */
  const entForm = $('[data-entreprise]');
  if (entForm) {
    const entFormEnvies = enviesForm(entForm);
    const ed = entForm.querySelector('[name=date]'); if (ed) ed.min = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    try { const c0 = store.get('mg_contact') || {}; for (const k of ['nom', 'email', 'tel', 'societe', 'cp']) if (c0[k] && entForm[k] && !entForm[k].value) entForm[k].value = c0[k]; nomVersCases(entForm); } catch { /* */ }
    entForm.addEventListener('submit', async e => {
      e.preventDefault();
      if (!entForm.checkValidity()) { entForm.reportValidity(); return; }
      if (!entFormEnvies()) return;
      const btn = $('[data-send]', entForm), txt = btn.textContent; btn.disabled = true; btn.textContent = 'Envoi…';
      const f = Object.fromEntries(new FormData(entForm));
      store.set('mg_contact', { nom: f.nom, email: f.email, tel: f.tel, societe: f.societe, cp: f.cp });
      try {
        const r = await post('/api/demandes', { ...f, envies: new FormData(entForm).getAll('envies'), entreprise: true, lignes: [] });
        conversion('demande', r.ref);
        entForm.innerHTML = `<div class="merci ent-merci"><p class="eyebrow">Demande envoyée</p><h2>Merci ${esc(r.prenom || f.prenom || prenomDe(f.nom))} !</h2><p class="lead">Votre demande <b>${esc(r.ref)}</b> pour ${esc(f.societe)} est bien reçue. Votre devis arrive en quelques minutes. Surtout, n’hésitez pas à nous contacter pour tout renseignement complémentaire.</p><p>Un e-mail de confirmation vient de partir à <b>${esc(f.email)}</b>.</p><p class="row"><a class="btn btn-vert" href="${esc(r.espace || '/espace-client')}">Suivre ma demande</a><a class="lnk" href="#besoins">Continuer à découvrir nos propositions</a></p></div>`;
        entForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = txt; }
    });
  }
  /* page Anniversaire : demande courte de particulier, sans sélection, marquée « Anniversaire » (Jean-Luc 2026-11-30) */
  const annForm = $('[data-anniversaire]');
  if (annForm) {
    const annFormEnvies = enviesForm(annForm);
    const ad = annForm.querySelector('[name=date]'); if (ad) ad.min = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    try { const c0 = store.get('mg_contact') || {}; for (const k of ['nom', 'email', 'tel', 'cp']) if (c0[k] && annForm[k] && !annForm[k].value) annForm[k].value = c0[k]; nomVersCases(annForm); } catch { /* */ }
    annForm.addEventListener('submit', async e => {
      e.preventDefault();
      if (!annForm.checkValidity()) { annForm.reportValidity(); return; }
      if (!annFormEnvies()) return;
      const btn = $('[data-send]', annForm), txt = btn.textContent; btn.disabled = true; btn.textContent = 'Envoi…';
      const f = Object.fromEntries(new FormData(annForm));
      try { const c0 = store.get('mg_contact') || {}; store.set('mg_contact', { ...c0, nom: f.nom, email: f.email, tel: f.tel, cp: f.cp }); } catch { /* */ }
      try {
        const r = await post('/api/demandes', { ...f, envies: new FormData(annForm).getAll('envies'), anniversaire: true, lignes: [] });
        conversion('demande', r.ref);
        annForm.innerHTML = `<div class="merci ent-merci"><p class="eyebrow">Demande envoyée</p><h2>Merci ${esc(r.prenom || f.prenom || prenomDe(f.nom))} !</h2><p class="lead">Votre demande <b>${esc(r.ref)}</b> est bien reçue. Votre devis arrive en quelques minutes. Surtout, n’hésitez pas à nous contacter pour tout renseignement complémentaire.</p><p>Un e-mail de confirmation vient de partir à <b>${esc(f.email)}</b>.</p><p class="row"><a class="btn btn-vert" href="${esc(r.espace || '/espace-client')}">Suivre ma demande</a><a class="lnk" href="#univers">Continuer à découvrir nos idées</a></p></div>`;
        annForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = txt; }
    });
  }
  /* « Demander un devis » (Jean-Luc 2026-12-10) : à côté de « Composer », pour le client qui veut être conseillé.
     Fenêtre avec formulaire court → POST /api/demandes conseil: true → Demandes de devis, traitée par un commercial. */
  const consDlg = $('[data-conseil]'), consForm = consDlg && $('[data-conseil-form]', consDlg);
  if (consDlg && consForm) {
    const cd = consForm.querySelector('[name=date]'); if (cd) cd.min = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    const remplir = () => { try { const c0 = store.get('mg_contact') || {}; for (const k of ['nom', 'email', 'tel', 'cp']) if (c0[k] && consForm[k] && !consForm[k].value) consForm[k].value = c0[k]; nomVersCases(consForm); } catch { /* */ } };
    const ouvrir = () => {
      remplir();
      /* reprend la date, le nombre d'invités et l'événement déjà choisis dans le pavé de l'accueil */
      const pv = $('[data-pave]');
      if (pv && consForm.date) { if (pv.date?.value && !consForm.date.value) consForm.date.value = pv.date.value; if (pv.invites?.value && !consForm.invites.value) consForm.invites.value = pv.invites.value; if (pv.evt?.value) consForm.evenement.value = pv.evt.value; }
      if (typeof consDlg.showModal === 'function') consDlg.showModal(); else consDlg.setAttribute('open', '');
      document.documentElement.classList.add('cons-ouvert');
    };
    const fermer = () => { if (consDlg.open) { if (consDlg.close) consDlg.close(); else consDlg.removeAttribute('open'); } document.documentElement.classList.remove('cons-ouvert'); };
    document.addEventListener('click', e => { if (e.target.closest?.('[data-conseil-ouvrir]')) { e.preventDefault(); ouvrir(); } else if (e.target.closest?.('[data-conseil-fermer]')) fermer(); });
    consDlg.addEventListener('click', e => { if (e.target === consDlg) fermer(); }); /* clic à côté de la fenêtre */
    consDlg.addEventListener('close', () => document.documentElement.classList.remove('cons-ouvert'));
    /* lien « Demander mon devis traiteur −10 % » de l'e-mail d'un lieu (1001/ABC Salles) : fenêtre déjà remplie, ouverte d'office */
    if (location.hash === '#demander-un-devis' || consDlg.hasAttribute('data-conseil-auto')) ouvrir();
    consForm.addEventListener('input', e => { e.target.classList?.remove('cons-manque'); if (e.target.name === 'envies' || e.target.name === 'message') $('.cons-envies', consForm)?.classList.remove('cons-manque'); });
    consForm.addEventListener('submit', async e => {
      e.preventDefault();
      $$('.cons-manque', consForm).forEach(x => x.classList.remove('cons-manque'));
      const manque = [...consForm.querySelectorAll('[data-lib]')].filter(x => !x.checkValidity() || !String(x.value).trim());
      if (manque.length || !consForm.checkValidity()) { /* message clair en français, la case vide en rouge (Jean-Luc 2026-12-10) */
        manque.forEach(x => x.classList.add('cons-manque'));
        const m = $('[data-cons-err]', consForm), libs = manque.map(x => x.dataset.lib);
        if (m) m.textContent = libs.length ? 'Merci d’indiquer ' + (libs.length > 1 ? libs.slice(0, -1).join(', ') + ' et ' + libs.at(-1) : libs[0]) + '.' : 'Merci de vérifier les cases en rouge.';
        (manque[0] || consForm.querySelector(':invalid'))?.focus();
        if (!manque.length) consForm.reportValidity();
        return;
      }
      /* jamais de demande vide (Jean-Luc 2026-12-17) : au moins une case cochée, ou quelques mots sur ce qu'il veut */
      if (!new FormData(consForm).getAll('envies').length && String(consForm.message?.value || '').trim().length < 15) {
        const fs = $('.cons-envies', consForm), m = $('[data-cons-err]', consForm);
        fs?.classList.add('cons-manque');
        if (m) m.textContent = 'Dites-nous ce que vous souhaitez : cochez au moins une case (cocktail, buffet, gâteau…) ou écrivez-le en quelques mots. C’est ce qui nous permet de vous envoyer un vrai devis.';
        fs?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      const btn = $('[data-send]', consForm), txt = btn.textContent; btn.disabled = true; btn.textContent = 'Envoi…';
      const f = Object.fromEntries(new FormData(consForm)); { const m = $('[data-cons-err]', consForm); if (m) m.textContent = ''; }
      try { const c0 = store.get('mg_contact') || {}; store.set('mg_contact', { ...c0, nom: f.nom, email: f.email, tel: f.tel, cp: f.cp || c0.cp }); } catch { /* */ }
      try {
        const r = await post('/api/demandes', { ...f, envies: new FormData(consForm).getAll('envies'), conseil: true, lignes: [] });
        conversion('demande', r.ref);
        consForm.innerHTML = `<div class="merci cons-merci"><p class="eyebrow">Demande envoyée</p><h2>Merci ${esc(r.prenom || f.prenom || prenomDe(f.nom))} !</h2><p class="lead">Votre demande <b>${esc(r.ref)}</b> est bien reçue. ${r.devisEstimatif ? `Votre <b>devis estimatif</b> arrive par e-mail à <b>${esc(f.email)}</b> dans quelques minutes. N’hésitez pas à nous contacter${auTel()} pour l’ajuster ensemble.</p>` : `Un commercial Magnolia vous contacte très vite au <b>${esc(f.tel)}</b> pour préparer votre devis avec vous.</p><p>Un e-mail de confirmation vient de partir à <b>${esc(f.email)}</b>.</p>`}<p class="row"><button type="button" class="btn btn-vert" data-conseil-fermer>Continuer ma visite</button></p></div>`;
      } catch (err) { const m = $('[data-cons-err]', consForm); if (m) m.textContent = err.message; else toast(err.message); btn.disabled = false; btn.textContent = txt; } /* le toast resterait caché derrière la fenêtre */
    });
  }
  const avisForm = $('[data-avis]');
  avisForm?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!avisForm.checkValidity()) { avisForm.reportValidity(); return; }
    try { await post('/api/avis', Object.fromEntries(new FormData(avisForm))); avisForm.innerHTML = '<p class="ok">Merci beaucoup ! Votre avis sera publié après relecture par l’équipe.</p>'; }
    catch (err) { toast(err.message); }
  });
  /* « Votre avis » : lien reçu par e-mail après la prestation (Jean-Luc, 2026-12-23) */
  const votreAvis = $('[data-votre-avis]');
  votreAvis?.addEventListener('change', e => { if (e.target.name === 'note') $('[data-va-mot]').textContent = e.target.dataset.mot; });
  votreAvis?.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('[data-va-err]'), b = $('button', votreAvis); err.hidden = true; b.disabled = true;
    try {
      const r = await post('/api' + location.pathname, Object.fromEntries(new FormData(votreAvis)));
      votreAvis.parentNode.innerHTML = `<h1>Merci beaucoup !</h1><p class="lead">${r.rappel ? 'Nous avons bien lu votre message et nous vous rappelons très vite.' : 'Votre avis nous fait très plaisir. À bientôt !'}</p><p><a class="btn btn-line" href="/">Retour au site</a></p>`;
      window.scrollTo(0, 0);
    } catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; }
  });
  /* espace client (Jean-Luc 2026-11-30) : connexion e-mail + mot de passe, lien « première connexion / oubli », onglets */
  const lien = $('[data-lien]'), conn = $('[data-connexion]');
  $$('[data-bascule]').forEach(b => b.addEventListener('click', () => {
    if (!lien || !conn) return;
    const versLien = !conn.hidden;
    conn.hidden = versLien; lien.hidden = !versLien;
    const de = versLien ? conn : lien, vers = versLien ? lien : conn;
    if (de.email.value && !vers.email.value) vers.email.value = de.email.value;
    vers.email.focus();
  }));
  $$('[data-voir]').forEach(b => b.addEventListener('click', () => {
    const i = b.previousElementSibling, vis = i.type === 'password';
    i.type = vis ? 'text' : 'password'; b.textContent = vis ? 'Masquer' : 'Afficher';
  }));
  const occupe = (f, oui) => { const b = $('button:not([type=button])', f); if (b) b.disabled = oui; };
  conn?.addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('[data-msg]', conn);
    if (!conn.email.value.trim() || !conn.password.value) { msg.textContent = 'Indiquez votre e-mail et votre mot de passe.'; return; }
    occupe(conn, true); msg.textContent = '';
    try { await post('/api/client/connexion', { email: conn.email.value.trim(), password: conn.password.value }); location.replace('/espace-client'); }
    catch (err) { msg.textContent = err.message; occupe(conn, false); }
  });
  lien?.addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('[data-lien-msg]', lien);
    if (!lien.email.value.trim()) { msg.textContent = 'Indiquez votre adresse e-mail.'; return; }
    occupe(lien, true);
    try { await post('/api/client/lien', { email: lien.email.value.trim() }); msg.textContent = 'C’est envoyé ! Si cette adresse est connue chez nous, vous recevez un lien pour choisir votre mot de passe (valable 24 heures). Pensez à regarder vos courriers indésirables.'; }
    catch (err) { msg.textContent = err.message; }
    occupe(lien, false);
  });
  /* Mon espace › Mes informations : « ✏ Modifier mes coordonnées » (Jean-Luc 2026-12-08) → POST /api/client/coordonnees */
  $$('[data-coord]').forEach(box => {
    const f = $('[data-coord-form]', box), vue = $('[data-coord-vue]', box), btn = $('[data-coord-ouvrir]', box);
    const ouvrir = on => { f.hidden = !on; vue.hidden = on; btn.hidden = on; if (on) f.prenom.focus(); };
    btn.addEventListener('click', () => ouvrir(true));
    if (new URLSearchParams(location.search).get('maj')) { const ok = document.createElement('p'); ok.className = 'esp-ok'; ok.textContent = '✓ Vos coordonnées sont enregistrées.'; vue.prepend(ok); history.replaceState(null, '', '/espace-client?o=infos'); }
    $('[data-coord-annuler]', box).addEventListener('click', () => { f.reset(); $('[data-msg]', f).textContent = ''; ouvrir(false); });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const msg = $('[data-msg]', f);
      if (!f.prenom.value.trim() || !f.nomFamille.value.trim()) { msg.textContent = 'Merci d’indiquer votre prénom et votre nom.'; return; }
      occupe(f, true);
      try {
        const d = Object.fromEntries(['prenom', 'nomFamille', 'societe', 'tel', 'adresse', 'cp', 'ville'].map(k => [k, f[k].value]));
        await post('/api/client/coordonnees', d);
        location.replace('/espace-client?o=infos&maj=1');
      } catch (err) { msg.textContent = err.message; occupe(f, false); }
    });
  });
  $$('[data-mdp]').forEach(f => f.addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('[data-msg]', f), p1 = f.password.value, p2 = f.password2.value;
    if (p1.length < 8) { msg.textContent = 'Le mot de passe doit faire au moins 8 caractères.'; return; }
    if (p1 !== p2) { msg.textContent = 'Les deux mots de passe ne sont pas identiques.'; return; }
    occupe(f, true);
    try {
      await post('/api/client/mot-de-passe', { password: p1, ...(f.dataset.mdp ? { t: f.dataset.mdp } : {}) });
      if (f.dataset.mdp) return location.replace('/espace-client');
      msg.textContent = '✓ Mot de passe enregistré. Vous pourrez vous connecter avec votre e-mail et ce mot de passe.';
      f.reset();
      const bd = $('.esp-bandeau-mdp'); if (bd) bd.hidden = true;
    } catch (err) { msg.textContent = err.message; }
    occupe(f, false);
  }));
  const esp = $('[data-espace]');
  if (esp) {
    const ouvrir = (k, push) => {
      $$('[data-onglet]', esp).forEach(a => { const on = a.dataset.onglet === k; a.classList.toggle('on', on); a.setAttribute('aria-selected', on); });
      $$('[data-panel]', esp).forEach(p => { p.hidden = p.dataset.panel !== k; });
      if (push) history.replaceState(null, '', '?o=' + k);
    };
    $$('[data-onglet], [data-onglet-lien]').forEach(a => a.addEventListener('click', e => {
      e.preventDefault(); ouvrir(a.dataset.onglet || a.dataset.ongletLien, true);
      if (a.dataset.ongletLien) $('[data-panel="infos"] input[type=password]', esp)?.focus();
    }));
  }
  if (/^\/facture\//.test(location.pathname) && new URLSearchParams(location.search).get('imprimer') === '1') addEventListener('load', () => setTimeout(() => print(), 400));
  const cf = $('[data-com] [data-com-form]');
  if (cf) {
    const token = cf.closest('[data-com]').dataset.com;
    cf.addEventListener('submit', async e => {
      e.preventDefault();
      const msg = $('[data-com-msg]', cf), btn = $('button', cf);
      if (cf.texte.value.trim().length < 2) { msg.textContent = 'Écrivez votre commentaire.'; cf.texte.focus(); return; }
      btn.disabled = true; msg.textContent = 'Envoi…';
      try {
        await post(`/api/devis/${token}/commentaire`, { texte: cf.texte.value });
        const ul = $('.com-liste', cf.parentNode) || cf.parentNode.insertBefore(Object.assign(document.createElement('ul'), { className: 'com-liste' }), cf);
        const li = document.createElement('li'), p = document.createElement('p'), sm = document.createElement('small');
        p.textContent = cf.texte.value.trim(); sm.textContent = 'Envoyé à l’instant'; li.append(p, sm); ul.append(li);
        cf.texte.value = ''; msg.textContent = '✓ Merci, votre commentaire est bien envoyé. Votre conseiller vous répond rapidement.';
      } catch (err) { msg.textContent = err.message; }
      btn.disabled = false;
    });
  }
  /* Choix des formules cochés par le client sur son devis (Jean-Luc, 2026-12-18) : compteur par groupe, maximum respecté,
     enregistrement à chaque case, signature bloquée tant qu'un choix manque (le serveur vérifie aussi) */
  const fcBlocs = $$('[data-fc]');
  const fcToken = $('[data-sign]')?.dataset.sign || '';
  const fcEtat = bloc => {
    let ok = true;
    $$('[data-fcg]', bloc).forEach(g => {
      const min = +g.dataset.min || 0, max = +g.dataset.max || 99, n = $$('input:checked', g).length;
      const reste = Math.max(0, min - n), cpt = $('[data-fccpt]', g);
      cpt.textContent = n >= min ? `✓ ${n} choisi${n > 1 ? 's' : ''}` : `${n}/${min} · encore ${reste} à choisir`;
      cpt.classList.toggle('ok', n >= min);
      g.classList.toggle('fc-plein', n >= max);
      $$('input[type=checkbox]', g).forEach(i => { if (!i.checked && !i.closest('.fc-sup')) i.disabled = bloc.hasAttribute('data-fc-off') || n >= max; });
      if (n < min || n > max) ok = false;
    });
    bloc.classList.toggle('fc-ok', ok);
    const e = $('[data-fcetat]', bloc); if (e) e.textContent = ok ? '✓ Tout est choisi' : 'À compléter avant de signer';
    return ok;
  };
  const fcTous = () => fcBlocs.map(fcEtat).every(Boolean);
  fcBlocs.forEach(bloc => {
    fcEtat(bloc);
    if (bloc.hasAttribute('data-fc-off') || !fcToken) return;
    let t = null;
    bloc.addEventListener('change', () => {
      fcEtat(bloc); const band = $('.fc-band'); if (band && fcTous()) band.hidden = true;
      clearTimeout(t); const msg = $('[data-fcmsg]', bloc); msg.textContent = 'Enregistrement…';
      t = setTimeout(async () => {
        const choix = {}; $$('[data-fcg]', bloc).forEach(g => { choix[g.dataset.fcg] = $$('input:checked', g).map(i => i.value); });
        try { await post(`/api/devis/${fcToken}/choix`, { cle: bloc.dataset.fc, choix }); msg.textContent = fcEtat(bloc) ? '✓ Vos choix sont enregistrés. Vous pouvez signer le devis en bas de page.' : '✓ Enregistré. Il reste des choix à faire.'; }
        catch (err) { msg.textContent = err.message; }
      }, 500);
    });
  });
  /* devis signé puis modifié : le client valide la modification (Jean-Luc, 2026-12-29) */
  const avn = $('[data-avn-form]');
  avn?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!avn.checkValidity()) { avn.reportValidity(); return; }
    const b = $('button', avn), x = avn.elements; b.disabled = true;
    try { await post(`/api/devis/${avn.closest('[data-avn]').dataset.avn}/valider-modification`, { nom: `${x.prenom.value.trim()} ${x.nomFamille.value.trim()}`, version: x.version.value }); location.hash = 'bon'; location.reload(); }
    catch (err) { $('[data-avn-msg]', avn).textContent = err.message; b.disabled = false; }
  });
  const acc = $('[data-accept]');
  if (acc) {
    const token = acc.closest('[data-sign]').dataset.sign;
    acc.addEventListener('submit', async e => {
      e.preventDefault();
      if (fcBlocs.length && !fcTous()) { const b = fcBlocs.find(x => !fcEtat(x)); $('[data-accept-msg]').textContent = '☑️ Cochez d’abord tous vos choix dans le devis (plus haut) : la signature sera alors possible.'; b.scrollIntoView({ behavior: 'smooth', block: 'center' }); b.classList.add('fc-flash'); setTimeout(() => b.classList.remove('fc-flash'), 1800); return; }
      if (!acc.checkValidity()) { acc.reportValidity(); return; }
      try {
        await post(`/api/devis/${token}/accepter`, { nom: acc.nom.value, ...(acc.adresse ? { adresse: acc.adresse.value, complement: acc.complement.value, cp: acc.cp?.value, ville: acc.ville?.value } : {}) });
        await conversion('signature', token, +acc.closest('[data-sign]').dataset.ttc || 0); /* devis signé en ligne, avec son montant TTC */
        location.reload();
      }
      catch (err) { $('[data-accept-msg]').textContent = err.message; }
    });
    /* « 📞 Rappelez-moi » (Jean-Luc, 2026-12-08) : le commercial est prévenu, bandeau rouge sur la fiche du client */
    $('[data-rappel]', acc)?.addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Envoi…';
      try {
        await post(`/api/devis/${token}/rappel`, {});
        const ok = $('[data-rappel-ok]', acc); ok.textContent = '✓ C’est noté : votre conseiller vous rappelle très vite pour parler de votre devis.'; ok.hidden = false; b.remove();
      } catch (err) { b.disabled = false; b.textContent = '📞 Rappelez-moi pour en parler'; $('[data-accept-msg]').textContent = err.message; }
    });
    /* « Je ne donne pas suite » (Jean-Luc, 2026-12-08) : petite fenêtre où le client choisit sa raison (liste courte + « Autre »),
       envoyée avec le refus : elle arrive dans l'alerte de l'équipe et sur la fiche (Suivi client). Les valeurs = raisons du back-office. */
    $('[data-refuse]', acc)?.addEventListener('click', () => {
      const RAISONS = [
        ['Trop cher', 'Le prix est au-dessus de ce que j’avais prévu'],
        ['Pas de budget', 'Je n’ai finalement pas le budget pour cet événement'],
        ['A choisi un autre traiteur', 'J’ai choisi un autre traiteur'],
        ['Événement annulé ou reporté', 'Mon événement est annulé ou reporté'],
        ['Proposition ne correspond pas au besoin', 'La proposition ne correspond pas à ce que je cherche'],
        ['', 'Autre raison']
      ];
      $('.mixte')?.remove();
      const pop = document.createElement('div');
      pop.className = 'mixte refus-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'true'); pop.setAttribute('aria-labelledby', 'refus-t');
      pop.innerHTML = `<form class="mixte-b" novalidate><h2 id="refus-t">Vous ne donnez pas suite à ce devis</h2><p>Merci de nous avoir consultés. Pouvez-vous nous dire pourquoi ? Cela nous aide à mieux vous répondre la prochaine fois.</p>
        <div class="refus-l" role="radiogroup">${RAISONS.map(([v, t], i) => `<label class="refus-o"><input type="radio" name="raison" value="${esc(v)}" data-i="${i}"><span>${esc(t)}</span></label>`).join('')}</div>
        <label class="refus-autre" hidden><span class="sr">Précisez la raison</span><textarea name="autre" rows="2" maxlength="160" placeholder="Dites-nous en quelques mots…"></textarea></label>
        <p class="refus-err" role="alert"></p>
        <div class="mixte-a"><button class="btn btn-vert" type="submit" disabled>Confirmer</button><button type="button" class="lnk" data-mixte-x>Annuler</button></div></form>`;
      const f = $('form', pop), au = $('.refus-autre', pop), ok = $('[type=submit]', pop), err = $('.refus-err', pop);
      const fermer = () => { pop.remove(); document.removeEventListener('keydown', echap); };
      const echap = e => { if (e.key === 'Escape') fermer(); };
      const motif = () => { const r = f.raison.value; return r || (f.querySelector('[data-i="5"]').checked ? f.autre.value.trim() : ''); };
      f.addEventListener('change', () => { const autre = f.querySelector('[data-i="5"]').checked; au.hidden = !autre; if (autre && document.activeElement?.name === 'raison') f.autre.focus(); ok.disabled = !motif(); err.textContent = ''; });
      f.autre.addEventListener('input', () => { ok.disabled = !motif(); });
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const m = motif(); if (!m) { err.textContent = 'Choisissez une raison (ou écrivez-la).'; return; }
        ok.disabled = true; ok.textContent = 'Envoi…';
        try { await post(`/api/devis/${token}/refuser`, { motif: m }); location.reload(); }
        catch (x) { err.textContent = x.message; ok.disabled = false; ok.textContent = 'Confirmer'; }
      });
      pop.addEventListener('click', e => { if (e.target === pop || e.target.closest('[data-mixte-x]')) fermer(); });
      document.addEventListener('keydown', echap);
      document.body.append(pop); $('input', pop)?.focus();
    });
  }
})();

/* ---------- cookies (règles CNIL) et Google Ads (Jean-Luc, 2026-12-04) ----------
   Bandeau toujours proposé : « Tout refuser » et « Tout accepter » de même taille et même couleur, « Personnaliser »
   (mesure d'audience / publicité Google), choix gardé 6 mois puis redemandé, lien « Gérer mes cookies » en bas de page.
   Google Consent Mode v2 : l'état « refusé » est posé dans le <head> de chaque page (views.js, consentHead) ; la balise
   Google (gtag.js) n'est téléchargée qu'après un accord, puis l'état est mis à jour. Refus = aucun appel à Google.
   Conversions (libellés dans Back-office › Photos & textes › Publicité Google Ads) : demande de devis, message de contact,
   clic sur le téléphone, clic sur l'e-mail, ajout à la sélection, devis signé en ligne (avec son montant TTC). */
const MG_CONSENT = 'mg_consent', SIX_MOIS = 182 * 864e5;
function lireAccord() {
  try {
    const c = JSON.parse(localStorage.getItem(MG_CONSENT));
    if (!c || !(Date.now() - c.at < SIX_MOIS)) return null;
    return c.v === 2 ? c : { v: 2, mesure: !!c.ads, pub: !!c.ads, at: c.at }; /* ancien choix (un seul interrupteur) */
  } catch { return null; }
}
const etatsGoogle = c => ({ analytics_storage: c?.mesure ? 'granted' : 'denied', ad_storage: c?.pub ? 'granted' : 'denied', ad_user_data: c?.pub ? 'granted' : 'denied', ad_personalization: c?.pub ? 'granted' : 'denied' });
let googleCharge = false;
function chargerGoogle() {
  const id = document.body.dataset.ads;
  if (!id || googleCharge) return;
  googleCharge = true;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date()); window.gtag('config', id);
  const sc = document.createElement('script'); sc.async = true; sc.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
  document.head.appendChild(sc);
}
function appliquerAccord(c) {
  if (typeof window.gtag === 'function') window.gtag('consent', 'update', etatsGoogle(c));
  if (c && (c.mesure || c.pub)) chargerGoogle();
}
/* conversion Google Ads : seulement avec l'accord « publicité » ; rend la main dès que Google a reçu (ou au bout de 0,8 s) */
function conversion(type, ref, cents) {
  const to = document.body.dataset['conv' + type[0].toUpperCase() + type.slice(1)];
  if (!to || !lireAccord()?.pub || !googleCharge || typeof window.gtag !== 'function') return Promise.resolve();
  return new Promise(ok => {
    const t = setTimeout(ok, 800);
    window.gtag('event', 'conversion', { send_to: to, ...(ref ? { transaction_id: String(ref) } : {}), ...(cents ? { value: cents / 100, currency: 'EUR' } : {}), event_callback: () => { clearTimeout(t); ok(); } });
  });
}
let ajoutCompte = false;
function conversionAjout() { if (ajoutCompte) return; ajoutCompte = true; conversion('ajout'); } /* une fois par page */

/* Origine de la visite (provenance des demandes, Jean-Luc 2026-12-04 puis 2026-12-14) : page d'arrivée, lien marqué (utm_…),
   site d'où l'on vient (1001 salles, Google…) et clic sur une annonce. Gardée avec la demande de devis → le CRM affiche la provenance.
   - première visite qui compte : un passage « direct » est remplacé par une visite qui a une vraie provenance, jamais l'inverse ;
   - gardée 90 jours dans le navigateur (localStorage) seulement avec l'accord cookies (mesure ou publicité), sinon le temps de l'onglet ;
   - l'identifiant de clic (gclid…) n'est envoyé qu'avec l'accord « publicité » ; sans lui, on note seulement « clic sur une annonce » (`clic`). */
const MG_VISITE = 'mg_visite', VISITE_JOURS = 90, CLES_CAMPAGNE = ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const visiteMarquee = v => !!(v && (v.utm_source || v.gclid || v.gbraid || v.wbraid || v.clic || v.referent));
function visiteGardee() {
  try {
    const l = JSON.parse(localStorage.getItem(MG_VISITE));
    if (l && Date.now() - (l.t || 0) < VISITE_JOURS * 864e5) return l;
  } catch { /* */ }
  try { return JSON.parse(sessionStorage.getItem(MG_VISITE)) || null; } catch { return null; }
}
function garderVisite(v) {
  try { sessionStorage.setItem(MG_VISITE, JSON.stringify(v)); } catch { /* navigation privée */ }
  try { const c = lireAccord(); if (c && (c.mesure || c.pub)) localStorage.setItem(MG_VISITE, JSON.stringify(v)); else localStorage.removeItem(MG_VISITE); } catch { /* */ }
}
(function noterVisite() {
  try {
    const u = new URLSearchParams(location.search), v = {};
    for (const k of CLES_CAMPAGNE) { const x = u.get(k); if (x) v[k] = x.slice(0, 150); }
    if (v.gclid || v.gbraid || v.wbraid) v.clic = 'google';
    else if (u.get('msclkid')) v.clic = 'microsoft';
    else if (u.get('fbclid')) v.clic = 'meta';
    let ref = ''; try { const r = document.referrer && new URL(document.referrer); if (r && r.host.replace(/^www\./, '') !== location.host.replace(/^www\./, '')) ref = r.host; } catch { /* */ }
    if (ref) v.referent = ref.slice(0, 80);
    const deja = visiteGardee();
    if (deja && (visiteMarquee(deja) || !visiteMarquee(v))) { garderVisite(deja); return; } /* la première provenance reste */
    garderVisite({ ...v, entree: location.pathname.slice(0, 150), le: new Date().toISOString().slice(0, 10), t: Date.now() });
  } catch { /* navigation privée */ }
})();
function visiteActuelle() {
  try {
    const v = { ...(visiteGardee() || {}) };
    delete v.t;
    if (!lireAccord()?.pub) { delete v.gclid; delete v.gbraid; delete v.wbraid; }
    return v;
  } catch { return {}; }
}

const COOKIE_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6a26 26 0 1 0 26 27.5 8 8 0 0 1-9.5-8.2A8 8 0 0 1 40 16.2 8 8 0 0 1 32 6Z" fill="#d9b46a"/><path d="M32 6a26 26 0 1 0 26 27.5 8 8 0 0 1-9.5-8.2A8 8 0 0 1 40 16.2 8 8 0 0 1 32 6Z" fill="none" stroke="#b48a3c" stroke-width="2"/><g fill="#1d3b2f"><circle cx="22" cy="24" r="3.4"/><circle cx="34" cy="38" r="3.8"/><circle cx="20" cy="42" r="2.8"/><circle cx="44" cy="46" r="2.6"/><circle cx="29" cy="15" r="2"/></g><g fill="#f6efe2"><circle cx="42" cy="9" r="1.6"/><circle cx="51" cy="14" r="1.2"/><circle cx="55" cy="23" r="1.4"/></g></svg>';
function bandeauCookies(perso = false) {
  document.querySelector('.consent')?.remove();
  const avant = lireAccord();
  const b = document.createElement('div');
  b.className = 'consent'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-labelledby', 'ck-t'); b.setAttribute('aria-describedby', 'ck-d');
  const bascule = (nom, titre, texte, on, fixe) => `<label class="ck-opt${fixe ? ' fixe' : ''}"><span class="ck-opt-t"><b>${titre}</b><small>${texte}</small></span><span class="ck-sw"><input type="checkbox" name="${nom}"${on ? ' checked' : ''}${fixe ? ' disabled' : ''}><i aria-hidden="true"></i></span></label>`;
  b.innerHTML = `<div class="ck-in">
    <div class="ck-h"><span class="ck-ico">${COOKIE_SVG}</span><div><p class="ck-sur">Cookies</p><p class="ck-t" id="ck-t">Un petit cookie avant de passer à table&nbsp;?</p></div></div>
    <p class="ck-d" id="ck-d">Avec votre accord, nous mesurons la fréquentation du site et l’efficacité de nos annonces Google, pour mieux vous servir. Vous êtes libre de refuser&nbsp;: le site fonctionne exactement de la même façon. <a href="/cookies">En savoir plus</a></p>
    <form class="ck-perso" data-ck-form${perso ? '' : ' hidden'}>
      ${bascule('ess', 'Indispensables', 'Votre sélection, votre espace client et ce choix. Toujours actifs.', true, true)}
      ${bascule('mesure', 'Mesure d’audience', 'Compter les visites et les pages vues, de façon globale.', !!avant?.mesure)}
      ${bascule('pub', 'Publicité Google', 'Savoir quelles annonces Google vous ont amené jusqu’à nous.', !!avant?.pub)}
      <button type="submit" class="ck-b ck-save">Enregistrer mes choix</button>
    </form>
    <div class="ck-btns"><button type="button" class="ck-b" data-c="0">Tout refuser</button><button type="button" class="ck-b" data-c="1">Tout accepter</button></div>
    <button type="button" class="ck-lien" data-ck-perso${perso ? ' hidden' : ''}>Personnaliser mes choix</button>
  </div>`;
  document.body.appendChild(b);
  requestAnimationFrame(() => b.classList.add('on'));
  const form = b.querySelector('[data-ck-form]');
  const garder = c => {
    const ch = { v: 2, mesure: !!c.mesure, pub: !!c.pub, at: Date.now() };
    try { localStorage.setItem(MG_CONSENT, JSON.stringify(ch)); } catch { /* navigation privée */ }
    { const v = visiteGardee(); if (v) garderVisite(v); } /* accord donné : la provenance est gardée 90 jours ; retiré : effacée du navigateur */
    b.classList.remove('on'); setTimeout(() => b.remove(), 250);
    /* retrait d'un accord déjà donné : on recharge pour décharger Google */
    if (googleCharge && !(ch.mesure || ch.pub)) { location.reload(); return; }
    appliquerAccord(ch);
  };
  b.addEventListener('click', e => {
    const c = e.target.closest('[data-c]');
    if (c) { const oui = c.dataset.c === '1'; garder({ mesure: oui, pub: oui }); return; }
    if (e.target.closest('[data-ck-perso]')) { form.hidden = false; e.target.closest('[data-ck-perso]').hidden = true; b.classList.add('ouvert'); form.querySelector('input[name=mesure]')?.focus(); }
  });
  form.addEventListener('submit', e => { e.preventDefault(); garder({ mesure: form.mesure.checked, pub: form.pub.checked }); });
  if (perso) b.classList.add('ouvert');
}
(function cookies() {
  const c = lireAccord();
  if (c) appliquerAccord(c);
  /* vitesse (2026-12-11) : affiché tout de suite (avant : +0,6 s), sinon il devenait l'« image principale » tardive de Google sur la boutique */
  else if (!/^\/cookies\b/.test(location.pathname)) bandeauCookies();
  else bandeauCookies();
  document.addEventListener('click', e => {
    if (e.target.closest('[data-cookies]')) { e.preventDefault(); bandeauCookies(true); return; }
    const a = e.target.closest('a[href^="tel:"], a[href^="mailto:"]');
    if (a && !a.closest('.consent')) conversion(a.href.startsWith('tel:') ? 'appel' : 'email');
  });
})();

/* pages d'arrivée : vidéo du bandeau, avis « voir plus », clic sur un logo client → son avis */
(() => {
  /* bandeau à plusieurs vidéos : chacune se lance quand la précédente finit, en fondu, puis on revient à la première */
  document.querySelectorAll('.phero.land').forEach(h => {
    const vs = [...h.querySelectorAll(':scope > video')];
    if (vs.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let i = 0;
    vs.forEach((v, k) => {
      v.loop = false; v.dataset.chaine = '1';
      v.addEventListener('ended', () => {
        i = (k + 1) % vs.length; const n = vs[i];
        n.currentTime = 0; const p = n.play(); if (p) p.catch(() => {});
        vs.forEach((x, j) => { if (j > 0) x.classList.toggle('on', j === i); });
      });
    });
  });
  document.querySelectorAll('.phero.land video:not([data-suite])').forEach(v => {
    const go = () => { const p = v.play(); if (p) p.catch(() => {}); };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { v.removeAttribute('autoplay'); return; }
    go(); document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
    if (!v.dataset.chaine) v.addEventListener('ended', () => { v.currentTime = 0; go(); }); /* boucle garantie, même si un navigateur ignore loop */
  });
  /* fond « ambiance mer » (page Plateaux de fruits de mer, 2026-12-06) : la vidéo ne démarre que si les animations sont permises
     et sans économie de données ; sinon l'image fixe (poster) reste. Pause quand l'onglet est caché. */
  document.querySelectorAll('video[data-mer]').forEach(v => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.connection && navigator.connection.saveData)) return;
    const go = () => { const p = v.play(); if (p) p.catch(() => {}); };
    /* audit téléphone (2026-12-10) : la vidéo de fond ne se charge qu'une fois la page affichée (+1,5 s),
       pour laisser passer d'abord le bandeau et les photos ; en attendant, son image fixe (poster) est là */
    const lancer = () => setTimeout(() => { v.preload = 'auto'; v.load(); go(); }, 1500);
    if (document.readyState === 'complete') lancer(); else addEventListener('load', lancer, { once: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) v.pause(); else if (v.preload === 'auto') go(); });
    v.addEventListener('ended', () => { v.currentTime = 0; go(); });
  });
  const plus = document.querySelector('[data-avis-plus]');
  const montrer = el => { if (el && el.hidden) el.hidden = false; };
  const reste = () => document.querySelectorAll('[data-avis-item][hidden]').length;
  const maj = () => { if (!plus) return; const n = reste(); if (!n) plus.closest('p').remove(); else plus.querySelector('small').textContent = `(${n})`; };
  if (plus) plus.addEventListener('click', () => { [...document.querySelectorAll('[data-avis-item][hidden]')].slice(0, +plus.dataset.avisPlus || 24).forEach(montrer); maj(); });
  /* « Replier / Déplier les avis » (Jean-Luc 2026-12-23) ; replié depuis le bas de la liste, on revient en haut des avis */
  const pli = document.getElementById('avis-pli'), plieurs = document.querySelectorAll('[data-avis-plier]');
  const plier = ferme => {
    if (!pli) return;
    pli.hidden = ferme;
    plieurs.forEach(b => { b.setAttribute('aria-expanded', String(!ferme)); b.querySelector('span').textContent = ferme ? 'Déplier les avis' : 'Replier les avis'; b.querySelector('i').textContent = ferme ? '▾' : '▴'; });
  };
  plieurs.forEach(b => b.addEventListener('click', () => {
    plier(!pli.hidden);
    if (b.dataset.avisPlier === 'bas') { document.getElementById('avis').scrollIntoView({ block: 'start' }); plieurs[0].focus({ preventScroll: true }); }
  }));
  const cible = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id.startsWith('avis-') || id === 'avis-pli') return;
    const el = document.getElementById(id); if (!el) return;
    plier(false); montrer(el); maj(); requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
    /* les photos des avis au-dessus arrivent après coup et décalent la page : on reste sur l'avis demandé jusqu'au premier geste (6 s au plus) */
    const ro = new ResizeObserver(() => el.scrollIntoView({ block: 'center' })), fin = () => ro.disconnect();
    ro.observe(pli || el); ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(t => window.addEventListener(t, fin, { once: true, passive: true })); setTimeout(fin, 6000);
  };
  window.addEventListener('hashchange', cible); cible();
})();

/* spécialités : la vidéo de la vignette se lance au survol (ordinateur) */
(() => {
  if (!window.matchMedia('(hover: hover)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.tile.spe').forEach(t => {
    const v = t.querySelector('video[data-survol]'); if (!v) return;
    t.addEventListener('mouseenter', () => { const p = v.play(); if (p) p.then(() => t.classList.add('joue')).catch(() => {}); });
    t.addEventListener('mouseleave', () => { t.classList.remove('joue'); v.pause(); });
  });
})();

/* page Lieux : la recherche n'envoie que les critères remplis (adresse plus courte, facile à partager) */
document.querySelector('.lsearch')?.addEventListener('submit', e => {
  for (const el of e.target.querySelectorAll('select, input')) if (!el.value) el.disabled = true;
  setTimeout(() => { for (const el of e.target.querySelectorAll('[disabled]')) el.disabled = false; }, 0);
});

/* fiche produit : la description sous la photo ne descend pas plus bas que le pavé de droite
   (jusqu'à « Une question ? ») ; au-delà, « Voir plus ». Sur téléphone : 5 lignes puis « Voir plus ». */
(() => {
  const sp = document.querySelector('[data-sp]'); if (!sp) return;
  const txt = sp.querySelector('.sp-txt'), btn = sp.querySelector('[data-sp-plus]');
  const media = document.querySelector('.fiche-media'), info = document.querySelector('.fiche-info');
  let ouvert = false;
  const ajuste = () => {
    if (ouvert) return;
    /* on mesure sans jamais déplier le texte (scrollHeight donne la hauteur complète même coupé) :
       le déplier puis le replier faisait sauter la page sur iPhone à chaque clic dans le pavé de commande */
    const ligne = parseFloat(getComputedStyle(txt).lineHeight) || 24;
    let h = ligne * 5;
    if (matchMedia('(min-width: 861px)').matches && info && media) {
      const fin = (info.querySelector('.aide') || info).getBoundingClientRect().bottom - info.getBoundingClientRect().top;
      h = fin - (txt.getBoundingClientRect().top - media.getBoundingClientRect().top) - ligne * 1.6;
    }
    h = Math.max(h, ligne * 3);
    const trop = txt.scrollHeight > h + 2;
    const hpx = Math.floor(h) + 'px';
    if (sp.style.getPropertyValue('--sp-h') !== hpx) sp.style.setProperty('--sp-h', hpx);
    if (sp.classList.contains('coupe') !== trop) sp.classList.toggle('coupe', trop);
    if (btn.hidden !== !trop) btn.hidden = !trop;
  };
  btn.addEventListener('click', () => {
    ouvert = !ouvert;
    btn.textContent = ouvert ? 'Voir moins' : 'Voir plus';
    if (ouvert) sp.classList.remove('coupe'); else { ajuste(); sp.scrollIntoView({ block: 'nearest' }); }
  });
  ajuste();
  addEventListener('resize', ajuste); addEventListener('load', ajuste);
  document.fonts?.ready.then(ajuste);
  if (window.ResizeObserver && info) new ResizeObserver(ajuste).observe(info);
})();

/* Accueil : le menu animé de la vignette « La carte Magnolia » ne tourne que lorsqu'il est à l'écran (économie de batterie sur iPhone) */
(function () {
  const t = document.querySelector('.tile .cm-scene')?.closest('.tile');
  if (!t || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(([e]) => t.classList.toggle('cm-pause', !e.isIntersecting), { threshold: 0 }).observe(t);
})();

/* Accueil : vignettes vidéo (Cocktail, Boissons, DJ…). La vidéo n'est chargée et jouée que lorsque la vignette est à l'écran,
   mise en pause dès qu'elle en sort ; rien si l'utilisateur a demandé moins d'animations (la photo reste). */
(function () {
  const vids = [...document.querySelectorAll('video[data-vignette]')];
  if (!vids.length) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const joue = v => {
    if (!v.src) { v.src = v.dataset.vignette; v.addEventListener('playing', () => v.classList.add('on'), { once: true }); }
    const p = v.play(); if (p) p.catch(() => {});
  };
  const vues = new Set();
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { vues.add(e.target); joue(e.target); } else { vues.delete(e.target); e.target.pause(); } }), { threshold: 0.35 });
  vids.forEach(v => io.observe(v));
  document.addEventListener('visibilitychange', () => { if (document.hidden) vids.forEach(v => v.pause()); else vues.forEach(joue); });
})();

/* Accueil, Saveurs du monde : la provenance du cuisinier affiché (en haut à droite) suit la vidéo.
   Visage n de n×pas−0,5 s à (n+1)×pas−0,5 s ; après le dernier, la vidéo revient au premier. */
(function () {
  document.querySelectorAll('.tile-tag[data-tags]').forEach(tag => {
    const v = tag.parentNode.querySelector('video'); if (!v) return;
    const tags = JSON.parse(tag.dataset.tags), pas = parseFloat(tag.dataset.pas) || 2.6;
    let cur = 0;
    v.addEventListener('timeupdate', () => {
      const i = Math.floor((v.currentTime + 0.5) / pas) % tags.length;
      if (i === cur) return; cur = i;
      tag.classList.add('chg');
      setTimeout(() => { tag.textContent = tags[i]; tag.classList.remove('chg'); }, 250);
    });
  });
})();

/* Têtes de rubrique sur téléphone (Jean-Luc, 2026-11-25) : pages de plus de 20 produits en sections.
   Les vignettes s'affichent d'abord ; un toucher ouvre #section et ne montre qu'elle ; « Toutes les rubriques »
   ou le bouton retour du téléphone ramène aux vignettes. Sur ordinateur, le CSS montre tout comme avant. */
(() => {
  const zone = document.querySelector('[data-rubm]');
  if (!zone) return;
  const blocs = [...zone.querySelectorAll('[data-rubm-bloc]')];
  const tuiles = zone.querySelector('.rubm-tuiles');
  const mobile = matchMedia('(max-width: 860px)');
  let ajoute = false;
  const haut = el => { if (!mobile.matches || !el) return; const bar = zone.querySelector('.shop-bar'); const y = el.getBoundingClientRect().top + scrollY - (bar ? bar.offsetHeight + parseFloat(getComputedStyle(bar).top || 0) : 80) - 8; scrollTo({ top: Math.max(0, y), behavior: 'auto' }); };
  const montre = (defil) => {
    const id = decodeURIComponent(location.hash.slice(1));
    const b = blocs.find(x => x.id === id);
    zone.classList.toggle('rubm-ouvert', !!b);
    blocs.forEach(x => x.classList.toggle('rubm-on', x === b));
    /* une ancre hors des rubriques (ex. « Voir nos buffets » → #nos-buffets) : le navigateur y va seul,
       on ne ramène surtout pas aux vignettes à l'unité (bug vu sur iPhone, Jean-Luc 2026-12-02) */
    if (defil && (b || !id)) haut(b || tuiles);
  };
  zone.addEventListener('click', e => {
    const go = e.target.closest('[data-rubm-go]');
    if (go && mobile.matches) { e.preventDefault(); history.pushState(null, '', '#' + go.dataset.rubmGo); ajoute = true; montre(true); return; }
    if (e.target.closest('[data-rubm-retour]')) {
      if (ajoute) { ajoute = false; history.back(); return; }
      history.replaceState(null, '', location.pathname + location.search); montre(true);
    }
  });
  addEventListener('popstate', () => { ajoute = false; montre(true); });
  addEventListener('hashchange', () => montre(true));
  /* recherche dans la page : on montre toutes les sections pour voir tous les résultats */
  const q = zone.querySelector('[data-shop-q]');
  q?.addEventListener('input', () => zone.classList.toggle('rubm-cherche', !!q.value.trim()));
  montre(false);
  if (zone.classList.contains('rubm-ouvert')) requestAnimationFrame(() => haut(blocs.find(x => x.classList.contains('rubm-on'))));
})();

/* Blog : boutons Tous / Entreprises / Particuliers du bloc de l'accueil, et photos agrandies d'un clic (Jean-Luc, 2026-11-27) */
(() => {
  const bloc = document.querySelector('[data-rep]');
  if (bloc) bloc.addEventListener('click', e => {
    const b = e.target.closest('[data-rep-f]'); if (!b) return;
    const f = b.dataset.repF, cartes = [...bloc.querySelectorAll('.rep-c')];
    const voulues = cartes.filter(x => !f || x.dataset.cat === f).slice(0, 3);
    if (!voulues.length) return; /* rien dans cette catégorie : le lien mène à la page du blog */
    e.preventDefault();
    bloc.querySelectorAll('[data-rep-f]').forEach(x => x.classList.toggle('on', x === b));
    cartes.forEach(x => { x.hidden = !voulues.includes(x); x.classList.toggle('grande', x === voulues[0]); });
    const l = bloc.querySelector('.rep-l'); l.className = 'rep-l n' + voulues.length;
  });
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-zoom]'); if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const lay = document.createElement('div'); lay.className = 'zoom-lay'; lay.setAttribute('role', 'dialog'); lay.setAttribute('aria-label', 'Photo agrandie');
    const img = document.createElement('img'); img.src = a.getAttribute('href'); img.alt = a.querySelector('img')?.alt || '';
    lay.append(img); document.body.append(lay); document.body.classList.add('noscroll');
    const fermer = () => { lay.remove(); document.body.classList.remove('noscroll'); removeEventListener('keydown', esc); };
    const esc = ev => { if (ev.key === 'Escape') fermer(); };
    lay.addEventListener('click', fermer); addEventListener('keydown', esc);
  });
})();

/* ---------- pop-up des offres promo (Jean-Luc, 2026-11-29) ----------
   Réglable pour chaque offre dans Back-office > CRM > Offre promo (valeurs par défaut = recommandations de Claude) :
   - délai avant l'apparition (10 s par défaut, cumulées d'une page à l'autre pendant la visite) ;
   - nombre d'affichages par visite (1 par défaut ; 2 = la 2e au moins 3 minutes après la 1re) ;
   - nombre d'affichages au total par visiteur (3 par défaut) ;
   - repos après fermeture (3 jours par défaut) : à la place, une petite étiquette dorée « 🎁 −10 % » reste sur le bord de l'écran ;
   - pages : partout, l'accueil, les pages des prestations en promo, ou l'accueil + ces pages.
   Jamais sur Ma sélection, l'espace client et les devis, ni sur la page de l'offre elle-même, ni par-dessus le bandeau des cookies. */
(() => {
  'use strict';
  const L = (window.MG && window.MG.promos) || [];
  if (!L.length || /^\/(admin|ma-selection|espace-client|devis|facture|brochure|envoyer-la-brochure)/.test(location.pathname)) return;
  const chemin = location.pathname.replace(/\/+$/, '') || '/';
  const R0 = { parVisite: 1, max: 3, repos: 3, delai: 10, accueil: true, pages: null };
  const reg = x => ({ ...R0, ...(x.reglage || {}) });
  const pageOk = x => { const r = reg(x); return r.pages == null || (r.accueil && chemin === '/') || r.pages.includes(chemin); };
  /* l'offre du pop-up : la première qui a le droit de s'ouvrir sur cette page ; sinon la première, pour l'étiquette seulement */
  const p = L.find(x => x.popup && pageOk(x)) || L.find(x => x.popup);
  if (!p) return;
  const R = reg(p), permisIci = pageOk(p);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* navigation privée */ } } };
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* */ } } };
  const K = 'mg_promo_' + p.id;
  const etat = ls.get(K);
  const surLaPage = chemin === p.lien;
  /* combien de jours restent : « plus que 3 jours », « dernier jour » */
  const reste = (() => { if (!p.fin) return ''; const auj = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) + 'T12:00:00'), fin = new Date(p.fin + 'T12:00:00'); const n = Math.round((fin - auj) / 864e5); return n <= 0 ? 'Dernier jour !' : n === 1 ? 'Plus que 2 jours' : n < 7 ? `Plus que ${n + 1} jours` : ''; })();

  let pop = null, pill = null;
  function fermer(quoi) {
    if (!pop) return;
    pop.classList.remove('on');
    const x = pop; pop = null; setTimeout(() => x.remove(), 320);
    document.removeEventListener('keydown', echap);
    ls.set(K, { ...ls.get(K), ferme: Date.now(), quoi });
    montrerPill();
  }
  const echap = e => { if (e.key === 'Escape') fermer('echap'); };
  function ouvrir(compter = true) {
    if (pop) return;
    pill?.classList.add('cache');
    if (compter) {
      ss.set(K, String((+ss.get(K) || 0) + 1)); ss.set(K + '_at', String(Date.now()));
      const e = ls.get(K); ls.set(K, { ...e, n: (e.n || 0) + 1, vu: Date.now() });
    }
    pop = document.createElement('div');
    pop.className = 'promo-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'true'); pop.setAttribute('aria-labelledby', 'promo-t');
    pop.innerHTML = `<div class="promo-fond" data-pf></div><div class="promo-carte">
      <button type="button" class="promo-x" data-pf aria-label="Fermer">×</button>
      ${p.photo ? `<div class="promo-img"><img src="${esc(p.photo)}" alt=""></div>` : ''}
      <span class="promo-badge" aria-hidden="true"><b>${esc(p.badge)}</b></span>
      <div class="promo-in">
        <p class="promo-sur">Offre du moment</p>
        <h2 id="promo-t">${esc(p.titre)}</h2>
        <p class="promo-txt">${esc(p.texte)}</p>
        ${reste ? `<p class="promo-reste">${esc(reste)}</p>` : ''}
        <p class="promo-cumul">Offre non cumulable avec d’autres promotions.</p>
        <a class="promo-go" href="${esc(p.lien)}" data-pgo>${esc(p.bouton)} <span aria-hidden="true">→</span></a>
        <button type="button" class="promo-tard" data-pf>Plus tard</button>
      </div></div>`;
    document.body.appendChild(pop);
    pop.addEventListener('click', e => { if (e.target.closest('[data-pf]')) fermer('ferme'); else if (e.target.closest('[data-pgo]')) ls.set(K, { ...ls.get(K), ferme: Date.now(), quoi: 'clic' }); });
    document.addEventListener('keydown', echap);
    requestAnimationFrame(() => requestAnimationFrame(() => pop && pop.classList.add('on')));
    setTimeout(() => pop?.querySelector('.promo-go')?.focus({ preventScroll: true }), 350);
  }
  /* petite étiquette sur le bord gauche de l'écran : rouvre l'offre (sans compter comme un affichage) */
  function montrerPill() {
    if (ss.get(K + '_pill') === 'non') return;
    if (pill) { pill.classList.remove('cache'); return; }
    pill = document.createElement('div');
    pill.className = 'promo-pill';
    pill.innerHTML = `<button type="button" class="promo-pill-b" aria-label="Voir l’offre : ${esc(p.titre)}"><span aria-hidden="true">🎁</span><b>${esc(p.badge)}</b><em>${esc(p.titre.replace(/^[−-]\s?\S+\s(%\s)?/, '').replace(/^offerts\s/, ''))}</em></button><button type="button" class="promo-pill-x" aria-label="Masquer l’étiquette">×</button>`;
    document.body.appendChild(pill);
    pill.querySelector('.promo-pill-b').addEventListener('click', () => ouvrir(false));
    pill.querySelector('.promo-pill-x').addEventListener('click', () => { ss.set(K + '_pill', 'non'); pill.remove(); pill = null; });
    requestAnimationFrame(() => pill.classList.add('on'));
  }

  const vusVisite = +ss.get(K) || 0;
  const repos = !vusVisite && R.repos > 0 && etat.ferme && Date.now() - etat.ferme < R.repos * 864e5;
  const epuise = R.max > 0 && (etat.n || 0) >= R.max;
  const peutOuvrir = permisIci && !surLaPage && !repos && !epuise && vusVisite < R.parVisite;
  if (vusVisite || etat.n) montrerPill();
  if (!peutOuvrir) return;
  /* délai cumulé sur la visite ; la 2e fois dans une même visite : au moins 3 minutes après la 1re */
  const t0 = +(ss.get('mg_promo_t0') || 0) || Date.now();
  ss.set('mg_promo_t0', String(t0));
  const apres1 = vusVisite ? (+ss.get(K + '_at') || 0) + 180e3 : 0;
  const attendre = Math.max(vusVisite ? 2000 : 1500, R.delai * 1000 - (Date.now() - t0), apres1 - Date.now());
  const essai = () => {
    if (pop) return;
    if (document.hidden || document.querySelector('.consent, .promo-pop')) { setTimeout(essai, 3000); return; }
    ouvrir();
  };
  setTimeout(essai, attendre);
})();

/* Plateau du jour : la date sous le titre reste juste si la page reste ouverte après minuit (heure de Paris) */
(() => {
  const el = document.querySelector('[data-jour-paris]');
  if (!el) return;
  const maj = () => {
    try {
      const f = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date()).map(x => [x.type, x.value]));
      el.textContent = `${f.weekday.charAt(0).toUpperCase()}${f.weekday.slice(1)} ${f.day === '1' ? '1er' : f.day} ${f.month} ${f.year}`;
    } catch (e) { /* on garde la date du serveur */ }
  };
  maj(); setInterval(maj, 60000);
  window.addEventListener('pageshow', maj);
})();
/* Paiement « client en compte » des plateaux repas (Jean-Luc, 2026-12-02) : la case du code s'ouvre seulement quand on le choisit */
(() => {
  const r = document.querySelector('[data-pl-cpt]'), w = document.querySelector('[data-pl-code]');
  if (!r || !w) return;
  const inp = w.querySelector('input'), form = r.form;
  const maj = () => { w.hidden = !r.checked; inp.required = r.checked; if (r.checked) setTimeout(() => inp.focus(), 50); };
  form?.addEventListener('change', e => { if (e.target.name === 'paiement') maj(); });
  inp.addEventListener('input', () => { const p = inp.selectionStart; inp.value = inp.value.toUpperCase(); try { inp.setSelectionRange(p, p); } catch { /* */ } });
  maj();
})();

/* Filtre des plateaux (Jean-Luc, 2026-12-02 puis 2026-12-03) : page Plateaux repas, petits boutons à droite de la mention
   « barquettes micro-ondables ». À réchauffer / Prêt à déguster (l'un ou l'autre), Halal, Végétarien : combinables.
   Masque les plateaux qui ne conviennent pas (vignettes et plateau du jour) et les blocs devenus vides ;
   ?plateaux=chauds|froids|halal|casher|vegetarien|vegan (plusieurs séparés par des virgules) au chargement. */
(() => {
  const barre = document.querySelector('[data-temp-barre]');
  if (!barre) return;
  const zone = barre.closest('#prestations') || document;
  const vide = zone.querySelector('[data-f-vide]');
  const S = { temp: '', halal: false, vege: false, vegan: false, casher: false, partage: '', seuls: null, cuisines: new Set() };
  const btnC = barre.querySelector('[data-cuis-btn]'), panC = barre.querySelector('[data-cuis-p]');
  /* assistant vocal (public/js/vocal.js) : « montre les plateaux indiens » → seulement ces plateaux (S.seuls, par identifiant) */
  const slugDe = el => ((el.getAttribute('href') || el.querySelector('a[href]')?.getAttribute('href') || '').split(/[?#]/)[0].split('/').pop());
  const garde = el => !S.seuls || S.seuls.has(slugDe(el));
  const h2P = zone.querySelector('[data-t-coffret]');
  const appliquer = defile => {
    /* Jean-Luc (2026-12-03) : la page ne doit pas sauter. Le plateau du jour, au-dessus des boutons, peut être masqué et la grille
       rétrécit : on remet les boutons exactement à la même place à l'écran après le filtrage. */
    const avant = barre.getBoundingClientRect().top;
    if (btnC) {
      btnC.classList.toggle('on', S.cuisines.size > 0);
      btnC.querySelector('[data-cuis-t]').textContent = S.cuisines.size ? `Cuisines (${S.cuisines.size})` : 'Cuisines';
      for (const c of panC.querySelectorAll('[data-cuis]')) c.checked = S.cuisines.has(c.value);
    }
    const actif = { '': !S.temp && !S.halal && !S.vege && !S.vegan && !S.casher && !S.partage && !S.cuisines.size, coffret: S.partage === 'coffret', plateau: S.partage === 'plateau', chaud: S.temp === 'chaud', froid: S.temp === 'froid', halal: S.halal, vege: S.vege, vegan: S.vegan, casher: S.casher };
    for (const b of barre.querySelectorAll('[data-f]')) { const on = !!actif[b.dataset.f]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    let n = 0;
    for (const el of zone.querySelectorAll('[data-temp]')) {
      const ok = !S.partage && (!S.temp || el.dataset.temp === S.temp) && (!S.halal || el.dataset.halal) && (!S.vege || el.dataset.vege) && (!S.vegan || el.dataset.vegan) && (!S.casher || el.dataset.casher) && (!S.cuisines.size || S.cuisines.has(el.dataset.cuisine)) && garde(el);
      el.hidden = !ok; if (ok) n++;
    }
    /* coffrets / plateaux à partager : seulement ceux de la bulle choisie ; tous quand aucune bulle « à partager » n'est choisie */
    for (const el of zone.querySelectorAll('[data-partage]')) { const ok = (!S.partage || el.dataset.partage === S.partage) && garde(el); el.hidden = !ok; if (ok && (S.partage || S.seuls)) n++; }
    for (const el of zone.querySelectorAll('.lpp-plus')) el.hidden = !!S.partage || !!S.seuls;
    if (h2P) h2P.textContent = S.partage === 'plateau' ? h2P.dataset.tPlateau : h2P.dataset.tCoffret;
    for (const bloc of zone.querySelectorAll('.spe-bloc')) {
      const cartes = bloc.querySelectorAll('[data-temp],[data-partage]');
      if (!cartes.length || bloc.matches('[data-temp]') || bloc.contains(barre)) continue;
      bloc.hidden = [...cartes].every(x => x.hidden);
    }
    if (vide) vide.hidden = n > 0;
    if (!defile) { const d = barre.getBoundingClientRect().top - avant; if (Math.abs(d) > 1) window.scrollBy({ top: d, left: 0, behavior: 'instant' }); }
    if (defile) barre.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  };
  /* tri par prix croissant / décroissant (Jean-Luc, 2026-12-08) : réordonne les vignettes de chaque grille ; 2e clic = ordre d'origine */
  let tri = '';
  const trier = () => {
    for (const b of barre.querySelectorAll('[data-tri]')) { const on = b.dataset.tri === tri; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    for (const g of zone.querySelectorAll('.cards')) {
      const L = [...g.children]; if (!L.some(x => x.dataset.prix)) continue;
      L.forEach((x, i) => { if (x.dataset.rang == null) x.dataset.rang = i; });
      const px = x => x.dataset.prix ? +x.dataset.prix : null;
      L.sort((a, b) => { if (!tri) return a.dataset.rang - b.dataset.rang; const x = px(a), y = px(b); if (x == null || y == null) return (x == null) - (y == null); return (tri === 'asc' ? x - y : y - x) || a.dataset.rang - b.dataset.rang; });
      for (const x of L) g.appendChild(x);
    }
  };
  barre.addEventListener('click', e => { const b = e.target.closest('[data-tri]'); if (!b) return; tri = tri === b.dataset.tri ? '' : b.dataset.tri; trier(); });
  zone.addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (!b || !(barre.contains(b) || vide?.contains(b))) return;
    const f = b.dataset.f; S.seuls = null;
    const rien = { temp: '', halal: false, vege: false, vegan: false, casher: false, partage: '', cuisines: new Set() };
    if (!f) Object.assign(S, rien);
    else if (f === 'coffret' || f === 'plateau') { const x = S.partage === f ? '' : f; Object.assign(S, rien, { partage: x }); }
    else { S.partage = ''; if (f === 'chaud' || f === 'froid') S.temp = S.temp === f ? '' : f; else S[f] = !S[f]; }
    appliquer(false);
  });
  /* liste « Cuisine » : se combine avec À réchauffer, Halal… ; retire les bulles « à partager » */
  const ouvrirC = o => { if (!panC) return; panC.hidden = !o; btnC.setAttribute('aria-expanded', o ? 'true' : 'false'); };
  btnC?.addEventListener('click', () => ouvrirC(panC.hidden));
  panC?.addEventListener('change', e => {
    const c = e.target.closest('[data-cuis]'); if (!c) return;
    S.seuls = null; S.partage = ''; S.cuisines = new Set([...panC.querySelectorAll('[data-cuis]:checked')].map(x => x.value)); appliquer(false);
  });
  panC?.querySelector('[data-cuis-effacer]')?.addEventListener('click', () => { S.cuisines = new Set(); appliquer(false); });
  panC?.querySelector('[data-cuis-ok]')?.addEventListener('click', () => ouvrirC(false));
  document.addEventListener('click', e => { if (panC && !panC.hidden && !panC.contains(e.target) && !btnC.contains(e.target)) ouvrirC(false); });
  const q = (new URLSearchParams(location.search).get('plateaux') || '').toLowerCase().split(/[,\s]+/);
  for (const x of q) { if (/^chaud/.test(x)) S.temp = 'chaud'; else if (/^froid|^pret/.test(x)) S.temp = 'froid'; else if (/^halal/.test(x)) S.halal = true; else if (/^(casher|kasher|cacher)/.test(x)) S.casher = true; else if (/^vegan/.test(x)) S.vegan = true; else if (/^veg/.test(x)) S.vege = true; else if (/^coffret/.test(x)) S.partage = 'coffret'; else if (/^(plateaux?-a-partager|partage)/.test(x)) S.partage = 'plateau'; else if (panC && [...panC.querySelectorAll('[data-cuis]')].some(o => o.value === x)) S.cuisines.add(x); }
  if (S.partage) Object.assign(S, { temp: '', halal: false, vege: false, vegan: false, casher: false, cuisines: new Set() });
  if (S.temp || S.halal || S.vege || S.vegan || S.casher || S.partage || S.cuisines.size) appliquer(true);
  const RIEN = { temp: '', halal: false, vege: false, vegan: false, casher: false, partage: '', seuls: null };
  window.MGFiltres = {
    filtrer(fs) {
      Object.assign(S, RIEN, { cuisines: new Set() });
      for (const f of fs || []) { if (f === 'chaud' || f === 'froid') S.temp = f; else if (f === 'coffret' || f === 'plateau') S.partage = f; else if (f in S) S[f] = true; }
      if (S.partage) Object.assign(S, RIEN, { partage: S.partage, cuisines: new Set() });
      appliquer(true);
    },
    montrer(slugs) { Object.assign(S, RIEN, { cuisines: new Set() }, { seuls: slugs && slugs.length ? new Set(slugs) : null }); appliquer(true); },
  };
})();

/* ---------- Barre « Mon devis / Appeler » en bas de l'écran du téléphone (audit téléphone, Jean-Luc 2026-12-10) ----------
   Sur toute page d'arrivée (bandeau .phero avec ses boutons .land-cta), la même barre que la page Anniversaire :
   elle apparaît quand on a dépassé les boutons du bandeau, et se cache quand le formulaire de devis est à l'écran.
   Le bouton doré reprend le bouton du bandeau (« Voir nos buffets », « Choisir mes plateaux »…, sinon « Mon devis »). */
(() => {
  if (document.querySelector('[data-lpp-barre]')) return;
  /* pas sur Plateaux repas : barre retirée de cette page par Jean-Luc le 2026-12-01 (bulles Retour / Partager seulement) */
  if (document.body.classList.contains('page-livr') || document.querySelector('[data-zp]') || /^\/plateaux-repas\/?$/.test(location.pathname)) return;
  const cta = document.querySelector('.phero .land-cta');
  const or = cta && cta.querySelector('.btn-or');
  const tel = cta && cta.querySelector('a[href^="tel:"]');
  if (!or || !tel) return;
  const txt = or.textContent.trim();
  const b = document.createElement('div');
  b.className = 'lpp-barre';
  b.setAttribute('data-lpp-barre', '');
  const a1 = document.createElement('a');
  a1.className = 'btn btn-or'; a1.href = or.getAttribute('href'); a1.textContent = txt.length <= 22 ? txt : 'Mon devis';
  const a2 = document.createElement('a');
  a2.className = 'btn btn-vert'; a2.href = tel.getAttribute('href');
  a2.setAttribute('aria-label', 'Appeler le ' + tel.textContent.trim());
  const ic = tel.querySelector('svg'); if (ic) a2.appendChild(ic.cloneNode(true));
  const s = document.createElement('span'); s.textContent = 'Appeler'; a2.appendChild(s);
  b.append(a1, a2);
  document.body.appendChild(b);
  document.body.classList.add('page-lpp');
  if (!('IntersectionObserver' in window)) { b.classList.add('on'); return; }
  const h = a1.getAttribute('href') || '';
  let f = null;
  try { const cible = h.startsWith('#') && h.length > 1 ? document.querySelector(h) : null; f = cible && (cible.matches('form') || cible.querySelector('form, [data-send]')) ? cible : null; } catch (e) { f = null; }
  let haut = false, form = false;
  const maj = () => b.classList.toggle('on', haut && !form);
  new IntersectionObserver(e => { haut = !e[0].isIntersecting && e[0].boundingClientRect.top < 0; maj(); }).observe(cta);
  if (f) new IntersectionObserver(e => { form = e[0].isIntersecting; maj(); }).observe(f);
})();

/* Vitesse sur téléphone (Jean-Luc 2026-12-11) : voir accelerer() dans server/views.js.
   - video[data-tard] (bandeaux) : la photo est là tout de suite, le fichier vidéo n'est demandé qu'après le chargement de la page ;
   - video[data-poster] : photo des vignettes chargée à l'approche, photo des fonds et des panneaux de l'accueil après le chargement. */
(() => {
  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const posters = [...document.querySelectorAll('video[data-poster]')];
  const pose = v => { if (v.dataset.poster) { v.poster = v.dataset.poster; delete v.dataset.poster; } };
  const proches = posters.filter(v => v.hasAttribute('data-vignette'));
  if (proches.length) {
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { pose(e.target); io.unobserve(e.target); } }), { rootMargin: '400px 0px' });
      proches.forEach(v => io.observe(v));
    } else proches.forEach(pose);
  }
  const apres = () => {
    posters.filter(v => !v.hasAttribute('data-vignette')).forEach(pose);
    if (reduit) return;
    document.querySelectorAll('video[data-tard]').forEach(v => {
      let a = false;
      v.querySelectorAll('source[data-src]').forEach(s => { s.src = s.dataset.src; s.removeAttribute('data-src'); a = true; });
      if (v.dataset.src) { v.src = v.dataset.src; v.removeAttribute('data-src'); a = true; }
      if (!a) return;
      v.preload = 'auto'; v.load(); v.autoplay = true;
      const p = v.play(); if (p) p.catch(() => {});
    });
  };
  /* 1 s après le chargement : la photo du bandeau reste la seule « grande image » mesurée par Google */
  if (document.readyState === 'complete') setTimeout(apres, 1000); else addEventListener('load', () => setTimeout(apres, 1000), { once: true });
})();
