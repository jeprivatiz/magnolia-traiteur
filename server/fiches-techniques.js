'use strict';
/* Fiches techniques des plateaux repas (Jean-Luc, 2026-12-02) — INTERNE, back-office seulement, jamais affiché sur le site.
   « Juste en appuyant sur un bouton sur la photo on sortira la fiche » : pour chaque plateau, une fiche A4 imprimable (et en PDF
   sur iPhone) avec la photo, la composition, le grammage de chaque élément, les ingrédients pour le fabriquer, la préparation
   pour le cuisinier, le coût matière de chaque ingrédient, le prix de revient, le prix d'achat, le prix de vente et la marge.
   Rangée à part dans « fichesTechniques/<id du produit> » (jamais lue par les pages du site, et jamais écrasée par
   l'enregistrement de la fiche produit). Tant qu'elle n'est pas enregistrée, elle est pré-remplie d'après la composition
   (description sous la photo et choix du client) : ce qui est inconnu (grammages, quantités, prix) reste vide, à compléter.
   Les prix des ingrédients sont HORS TAXES, au kilo, au litre ou à la pièce selon l'unité de la quantité. */
const { esc, titreTexte } = require('./util');

const RUBRIQUE = 'plateaux-repas';
/* emballage de chaque plateau : depuis le passage aux bols kraft (Jean-Luc, 2026-12-08), bols + sac + couverts = 2,10 € HT
   en tout (avant, 2026-12-02 : plateau 4,00 € HT + couverts 0,60 € HT = 4,60 € HT, gardé dans EMBALLAGE_ANCIEN).
   Le plateau de fruits de mer (plateau polyester + glace) n'est pas en bols kraft : son emballage reste à part. */
const PLATEAU_HT = 150, COUVERTS_HT = 60, EMBALLAGE_PLATEAU = PLATEAU_HT + COUVERTS_HT, EMBALLAGE_ANCIEN = 460;
const UNITES = ['g', 'kg', 'ml', 'cl', 'l', 'pièce'];
/* unité de la quantité → [unité du prix, quantité convertie dans l'unité du prix] */
const BASE = { g: ['kg', 1 / 1000], kg: ['kg', 1], ml: ['l', 1 / 1000], cl: ['l', 1 / 100], l: ['l', 1], 'pièce': ['pièce', 1] };
const parUnite = u => (BASE[u] || BASE['pièce'])[0];

/* un plateau = une fiche de la rubrique Plateaux repas vendue au plateau (pas les boissons, glaçons ni sacs) */
const estPlateau = p => !!p && (p.rubrique === RUBRIQUE || (p.autresRubriques || []).includes(RUBRIQUE)) && /plateau/i.test(p.unite || '') && !p.fusionneDans;

const nombre = v => { if (v === '' || v == null) return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) / 1000 : null; };
const centimes = v => { if (v === '' || v == null) return null; const n = Math.round(+v); return Number.isFinite(n) && n >= 0 ? n : null; };
const texte = (v, max = 400) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

/* coût d'un ingrédient en centimes HT (null si la quantité ou le prix manque) */
function coutIngredient(i) {
  const q = nombre(i?.qte), pu = centimes(i?.prixCents);
  if (q == null || pu == null) return null;
  return Math.round(q * (BASE[i.unite] || BASE['pièce'])[1] * pu);
}
const GRAMMES = { g: 1, kg: 1000, ml: 1, cl: 10, l: 1000 };
/* poids d'un ingrédient en grammes (les liquides comptés 1 ml = 1 g ; les pièces ne comptent pas) */
function grammesIngredient(i) {
  const q = nombre(i?.qte); if (q == null) return 0;
  return q * (GRAMMES[i.unite] || 0);
}

/* tous les chiffres de la fiche : coût matière (par élément et total), emballage, main d'œuvre, prix de revient, marges (HT) */
function calculs(f, p = {}) {
  const tva = +(p.tva ?? 10) || 10, k = 1 + tva / 100;
  const elements = (f.elements || []).map(e => {
    const L = (e.ingredients || []).filter(i => i.nom);
    const couts = L.map(coutIngredient);
    const poids = Math.round(L.reduce((t, i) => t + grammesIngredient(i), 0));
    return { cout: couts.reduce((t, c) => t + (c || 0), 0), manquants: couts.filter(c => c == null).length, nb: L.length, poids, grammes: nombre(e.grammes) };
  });
  /* éléments « au choix » (même titre) : le client n'en prend qu'un ; on compte le plus cher (et le plus lourd), par prudence */
  const parTitre = new Map();
  (f.elements || []).forEach((e, i) => { const k = /choix/i.test(e.titre || '') ? 'c:' + String(e.titre).toLowerCase() : 'e:' + i; if (!parTitre.has(k)) parTitre.set(k, []); parTitre.get(k).push(elements[i]); });
  const groupes = [...parTitre.values()];
  elements.forEach((e, i) => { const g = groupes.find(x => x.includes(e)); e.auChoix = g.length > 1; e.compte = !e.auChoix || e === g.reduce((m, x) => x.cout > m.cout ? x : m, g[0]); });
  const matiere = groupes.reduce((t, g) => t + Math.max(...g.map(e => e.cout)), 0);
  const manquants = elements.reduce((t, e) => t + (e.compte ? e.manquants : 0), 0);
  const emballage = centimes(f.emballageCents) || 0;
  const mo = nombre(f.moMinutes) != null && centimes(f.tauxHoraireCents) != null ? Math.round(nombre(f.moMinutes) / 60 * centimes(f.tauxHoraireCents)) : 0;
  const revient = matiere + emballage + mo;
  const venteTtc = p.prixCents ?? null, venteHt = venteTtc == null ? null : Math.round(venteTtc / k);
  const achatHt = p.coutCents == null ? null : Math.round(p.coutCents / k);
  const marge = (base) => venteHt == null || !base ? null : { euros: venteHt - base, pct: venteHt ? Math.round(1000 * (venteHt - base) / venteHt) / 10 : 0, coef: Math.round(100 * venteHt / base) / 100 };
  const poidsTotal = groupes.reduce((t, g) => t + Math.max(...g.map(e => e.grammes ?? e.poids ?? 0)), 0);
  const auChoix = elements.some(e => e.auChoix);
  return { elements, auChoix, matiere, manquants, emballage, mo, revient, venteTtc, venteHt, achatHt, tva, poidsTotal,
    margeRevient: revient > 0 ? marge(revient) : null, margeAchat: achatHt != null ? marge(achatHt) : null,
    nbIngredients: elements.reduce((t, e) => t + e.nb, 0) };
}

/* ---------- pré-remplissage d'après la composition du plateau ---------- */
const maj = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
/* « Méli-mélo de topinambours & patates douces rôties, stracciatella, pickles » → un ingrédient par morceau */
function decouper(t) {
  return String(t || '').replace(/\*\*/g, '').replace(/\([^)]*\)/g, m => m.replace(/,/g, '§')).split(/\s*,\s*|\s+&\s+|\s+et\s+(?=[^,]*$)/)
    .flatMap(x => x.split(/\s+ou\s+/))
    .map(x => x.replace(/§/g, ',').replace(/[.;:]+$/, '').replace(/^(?:et\s+)?(?:servie?s?\s+avec\s+)?(?:son|sa|ses)\s+/i, '').trim()).filter(x => x.length > 1).map(maj);
}
const vide = (nom = '') => ({ nom, qte: null, unite: 'g', prixCents: null });
/* « 4 accras de morue » → 4 pièces d'accras de morue */
const ingredient = n => { const m = /^(\d+)\s+(.+)$/.exec(n); return m ? { ...vide(maj(m[2])), qte: +m[1], unite: 'pièce' } : vide(n); };
const elementVide = (titre = '', nom = '', ingr = []) => ({ titre, nom, grammes: null, preparation: '', ingredients: ingr.length ? ingr.map(ingredient) : [vide()] });
const ASSEMBLAGE = [
  'Travailler sur un plan de travail propre et désinfecté, avec gants et charlotte ; sortir les préparations de la chambre froide au dernier moment.',
  'Peser chaque élément selon le grammage de la fiche.',
  'Dresser chaque élément dans son bol kraft (entrée 500 ml, plat 500 ml, accompagnement 750 ml), le dessert en barquette kraft ; sauces et vinaigrettes à part, en ramequin fermé.',
  'Fermer le plateau et coller l’étiquette : nom du plateau, date de fabrication, date limite, allergènes.',
  'Ranger en chambre froide entre 0 °C et +3 °C jusqu’au départ en caisse frigorifique.',
];
const GROUPES_HORS = /boisson|sac|pain|suppl/i;
function preRemplir(p = {}) {
  const elements = [];
  /* 1) lignes « - **Entrée** : … » de la description sous la photo */
  for (const l of p.sousPhoto || []) {
    const m = /^[-•]\s*\*\*([^*]+)\*\*\s*:\s*(.+)$/.exec(String(l).trim());
    if (!m) continue;
    const titre = m[1].trim(), nom = maj(m[2].trim().replace(/\.$/, ''));
    if (/^boisson/i.test(titre)) continue;
    elements.push(elementVide(titre, nom, /^pain$/i.test(titre) ? [nom] : decouper(nom)));
  }
  /* 2) plateaux « à composer » : chaque choix d'entrée, de plat, de dessert… est une recette (la ligne « … au choix » du texte est alors remplacée) */
  const choix = (p.groupes || []).filter(g => !GROUPES_HORS.test(g.titre || '') && !g.facultatif && (g.options || []).length);
  if (choix.length) for (let i = elements.length - 1; i >= 0; i--) if (/choix/i.test(elements[i].titre)) elements.splice(i, 1);
  for (const g of choix) {
    for (const o of g.options || []) {
      const nom = maj(String(o.label || '').trim());
      if (!nom || elements.some(e => e.nom.toLowerCase() === nom.toLowerCase())) continue;
      elements.push(elementVide(maj(String(g.titre || 'Élément').replace(/\s*\(.*\)$/, '').replace(/^(?:votre|vos|ton|le|la)\s+/i, '')) + ((g.options || []).length > 1 ? ' (au choix)' : ''), nom, decouper(nom)));
    }
  }
  /* 3) rien d'exploitable : la composition courte de l'accroche (« A · B · C ») */
  if (!elements.length) for (const x of String(p.extrait || '').replace(/\.$/, '').split(/\s+·\s+/).filter(Boolean).slice(0, 8)) elements.push(elementVide('', maj(x), decouper(x)));
  if (!elements.length) elements.push(elementVide('Élément', ''));
  /* ordre du repas : entrée, plat, accompagnement, fromage, pain, dessert (tri stable) */
  const ORDRE = [/entr|mezz|starter/i, /plat|princip/i, /accomp|garni/i, /fromage/i, /pain/i, /dessert|douceur/i];
  const rang = e => { const k = ORDRE.findIndex(re => re.test(e.titre || '')); return k < 0 ? 2.5 : k; };
  elements.sort((a, b) => rang(a) - rang(b));
  if ((p.groupes || []).some(g => /boisson/i.test(g.titre || ''))) elements.push({ ...elementVide('Boisson (au choix)', 'Une boisson par plateau', ['Boisson (canette 33 cl ou bouteille 50 cl)']), ingredients: [{ ...vide('Boisson (canette 33 cl ou bouteille 50 cl)'), qte: 1, unite: 'pièce' }] });
  return { elements, emballageCents: EMBALLAGE_PLATEAU, moMinutes: null, tauxHoraireCents: null, tempsPrepa: '', conservation: 'Entre 0 °C et +3 °C, du laboratoire jusqu’à la livraison.', assemblage: ASSEMBLAGE.slice(), remarques: '', prerempli: true };
}

/* ---------- fiche envoyée par le back-office : nettoyée avant d'être enregistrée ---------- */
function nette(b = {}) {
  const elements = (Array.isArray(b.elements) ? b.elements : []).slice(0, 40).map(e => ({
    titre: texte(e?.titre, 80), nom: texte(e?.nom, 400), grammes: nombre(e?.grammes), preparation: texte(e?.preparation, 4000),
    ingredients: (Array.isArray(e?.ingredients) ? e.ingredients : []).slice(0, 60).map(i => ({ nom: texte(i?.nom, 160), qte: nombre(i?.qte), unite: UNITES.includes(i?.unite) ? i.unite : 'g', prixCents: centimes(i?.prixCents) }))
      .filter(i => i.nom || i.qte != null || i.prixCents != null),
  })).filter(e => e.titre || e.nom || e.ingredients.length || e.preparation);
  return {
    elements, emballageCents: centimes(b.emballageCents), moMinutes: nombre(b.moMinutes), tauxHoraireCents: centimes(b.tauxHoraireCents),
    tempsPrepa: texte(b.tempsPrepa, 120), conservation: texte(b.conservation, 600),
    assemblage: (Array.isArray(b.assemblage) ? b.assemblage : String(b.assemblage || '').split('\n')).map(x => texte(x, 600)).filter(Boolean).slice(0, 30),
    remarques: texte(b.remarques, 3000),
    estimee: texte(b.estimee, 400), /* chiffres estimés (moyennes du marché) tant que l'équipe ne les a pas vérifiés */
  };
}

/* ---------- document A4 (2 pages : 1. fiche technique et coûts, 2. fiche cuisine sans prix) ---------- */
const eu = c => c == null ? '—' : (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const nb = n => n == null ? '' : String(n).replace('.', ',');
const pct = m => m ? `${nb(m.pct)} %` : '—';
const qteTxt = i => i.qte == null ? '<span class="vd">à compléter</span>' : `${nb(i.qte)} ${esc(i.unite === 'pièce' ? (i.qte > 1 ? 'pièces' : 'pièce') : i.unite)}`;
const gTxt = g => g == null ? '' : g >= 1000 ? nb(Math.round(g / 10) / 100) + ' kg' : nb(Math.round(g)) + ' g';
const lignesTxt = t => esc(t).replace(/\n/g, '<br>');

/* les pages d'un plateau : 1. coûts (sauf fiche cuisine seule), 2. fiche cuisine sans prix */
function pagesFiche({ p, f, R = {}, cuisine = false }) {
  const E = R.entreprise || {}, nomM = E.raisonSociale || 'Magnolia Traiteur';
  const C = calculs(f, p), titre = titreTexte(p.titre || '');
  const photo = p.photos?.[0]?.src || '';
  const maintenant = new Date();
  const jour = maintenant.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' });
  const ref = 'FT-' + String(p.slug || p.id || '').replace(/^plateau-repas-/, '').toUpperCase().slice(0, 24);
  const els = f.elements || [];
  const logo = E.logo ? `<img src="${esc(E.logo)}" alt="">` : '<img src="/brand/monogramme.svg" alt="">';
  /* à réchauffer ou froid (Jean-Luc, 2026-12-02) : rien n'est livré chaud ; « à réchauffer » = livré froid, le client réchauffe le plat */
  const chaud = estPlateau(p) && require('./plateaux-froids-monde').temperatureDe(p) === 'chaud';
  const tempTag = estPlateau(p) ? (chaud ? '<span class="tp ch">🔥 À réchauffer</span>' : '<span class="tp fr">❄ Froid</span>') : '';
  const tempTxt = !estPlateau(p) ? '' : chaud ? '<p class="tpx ch"><b>🔥 Plateau à réchauffer :</b> livré froid (0 à +3 °C), le client réchauffe le plat 2 min au micro-ondes. Plat en barquette qui passe au micro-ondes.</p>' : '<p class="tpx fr"><b>❄ Plateau froid :</b> livré froid (0 à +3 °C), prêt à déguster, rien à réchauffer.</p>';
  const tete = (sous) => `<header class="tt"><div class="logo">${logo}</div><div class="tx"><p class="eye">${esc(sous)}</p><h1>${esc(titre)} ${tempTag}</h1></div><div class="rf"><span>Réf. ${esc(ref)}</span><span>Édité le ${esc(jour)}</span></div></header>`;
  const pied = (n) => `<footer class="pd"><span>Document interne · confidentiel · ${esc(nomM)}</span><span>${n === 1 ? 'Fiche technique · coûts' : 'Fiche cuisine · sans prix'}</span></footer>`;

  const kpi = (lab, val, cls = '') => `<div class="k ${cls}"><span>${lab}</span><b>${val}</b></div>`;
  const chiffres = `<div class="kpis">
    ${kpi('Prix de vente TTC', eu(C.venteTtc))}${kpi(`Prix de vente HT <small>TVA ${nb(C.tva)} %</small>`, eu(C.venteHt))}
    ${kpi('Coût matière HT', C.nbIngredients ? eu(C.matiere) + (C.manquants ? `<small class="vd">${C.manquants} prix manquant${C.manquants > 1 ? 's' : ''}</small>` : '') : '<span class="vd">à compléter</span>')}
    ${kpi('Prix de revient HT', C.revient ? eu(C.revient) : '<span class="vd">à compléter</span>', 'or')}
    ${kpi('Marge sur prix de revient', C.margeRevient ? `${eu(C.margeRevient.euros)} <small>${pct(C.margeRevient)} · coef. ${nb(C.margeRevient.coef)}</small>` : '—', C.margeRevient ? (C.margeRevient.euros < 0 ? 'neg' : 'pos') : '')}
    ${kpi('Prix d’achat HT <small>(si acheté tout prêt)</small>', eu(C.achatHt))}
    ${kpi('Marge sur prix d’achat', C.margeAchat ? `${eu(C.margeAchat.euros)} <small>${pct(C.margeAchat)}</small>` : '—', C.margeAchat ? (C.margeAchat.euros < 0 ? 'neg' : 'pos') : '')}
    ${kpi('Poids du plateau', C.poidsTotal ? gTxt(C.poidsTotal) : '<span class="vd">à compléter</span>')}
  </div>`;
  const allerg = (p.allergenes || []).length ? p.allergenes.map(esc).join(' · ') : 'aucun indiqué';

  const compo = `<table class="cp"><thead><tr><th>Élément</th><th>Composition</th><th class="n">Grammage</th></tr></thead><tbody>${els.map((e, i) => `<tr><td><b>${esc(e.titre || '—')}</b></td><td>${esc(e.nom || '')}</td><td class="n">${e.grammes != null ? gTxt(e.grammes) : C.elements[i].poids ? `<span class="mu">${gTxt(C.elements[i].poids)}</span>` : (e.ingredients || []).some(x => x.nom) && (e.ingredients || []).filter(x => x.nom).every(x => x.unite === 'pièce') ? '—' : '<span class="vd">à compléter</span>'}</td></tr>`).join('')}
    <tr class="ptot"><td colspan="2">Poids total du plateau${C.auChoix ? ' <small>(un seul choix compté pour chaque élément au choix, le plus lourd)</small>' : ''}</td><td class="n">${C.poidsTotal ? gTxt(C.poidsTotal) : '<span class="vd">à compléter</span>'}</td></tr></tbody></table>`;
  const ingr = `<table class="ig"><thead><tr><th>Ingrédient</th><th class="n">Quantité</th><th class="n">Prix d’achat HT</th><th class="n">Coût HT</th></tr></thead><tbody>${els.map((e, ei) => {
    const L = (e.ingredients || []).filter(i => i.nom);
    if (!L.length) return '';
    const ce = C.elements[ei];
    return `<tr class="gr${ce.auChoix && !ce.compte ? ' nc' : ''}"><td colspan="3">${esc(e.titre ? e.titre + ' · ' : '')}${esc(e.nom || '')}${ce.auChoix ? (ce.compte ? ' <small>✓ compté (le choix le plus cher)</small>' : ' <small>non compté</small>') : ''}</td><td class="n">${eu(ce.cout)}</td></tr>` + L.map(i => { const c = coutIngredient(i); return `<tr><td>${esc(i.nom)}</td><td class="n">${qteTxt(i)}</td><td class="n">${i.prixCents == null ? '<span class="vd">à compléter</span>' : `${eu(i.prixCents)} / ${esc(parUnite(i.unite))}`}</td><td class="n">${c == null ? '—' : eu(c)}</td></tr>`; }).join('');
  }).join('')}
    <tr class="tot"><td colspan="3">Coût matière${C.auChoix ? ' <small>(pour chaque choix, le plus cher est compté)</small>' : ''}</td><td class="n">${eu(C.matiere)}</td></tr>
    <tr class="tot2"><td colspan="3">Emballage : bols kraft, sac et couverts</td><td class="n">${f.emballageCents != null ? eu(C.emballage) : '<span class="vd">à compléter</span>'}</td></tr>
    <tr class="tot2"><td colspan="3">Main d’œuvre${f.moMinutes != null && f.tauxHoraireCents != null ? ` (${nb(f.moMinutes)} min à ${eu(f.tauxHoraireCents)} / h)` : ''}</td><td class="n">${f.moMinutes != null && f.tauxHoraireCents != null ? eu(C.mo) : '<span class="vd">à compléter</span>'}</td></tr>
    <tr class="tot"><td colspan="3">Prix de revient du plateau</td><td class="n">${eu(C.revient)}</td></tr></tbody></table>`;

  const avert = f.estimee ? `<p class="est">⚠ <b>Estimation à vérifier.</b> ${esc(f.estimee)}</p>` : '';
  const page1 = `<section class="pg">${tete('Fiche technique · coûts')}${avert}${tempTxt}
    <div class="haut"><div class="ph">${photo ? `<img src="${esc(photo)}" alt="">` : '<span class="ph0">Pas de photo</span>'}</div>
      <div class="info">${chiffres}<p class="al"><b>Allergènes :</b> ${allerg}</p>${f.tempsPrepa ? `<p class="al"><b>Temps de préparation :</b> ${esc(f.tempsPrepa)}</p>` : ''}</div></div>
    <h2>Composition et grammages</h2>${compo}
    <h2>Ingrédients et coût matière <small>pour un plateau</small></h2>${ingr}
    ${pied(1)}</section>`;

  const prep = els.filter(e => e.preparation || (e.ingredients || []).some(i => i.nom)).map(e => `<article class="el"><h3>${esc(e.titre ? e.titre + ' · ' : '')}${esc(e.nom || '')}${e.grammes != null ? ` <span>${gTxt(e.grammes)}</span>` : ''}</h3>
    <p class="li">${(e.ingredients || []).filter(i => i.nom).map(i => `<span><b>${i.qte == null ? '…' : `${nb(i.qte)} ${esc(i.unite === 'pièce' ? '×' : i.unite)}`}</b> ${esc(i.nom)}</span>`).join('')}</p>
    ${e.preparation ? `<div class="pr">${lignesTxt(e.preparation)}</div>` : '<p class="pr vd">Préparation à compléter.</p>'}</article>`).join('');
  const page2 = `<section class="pg">${tete('Fiche cuisine · préparation')}${avert}${tempTxt}
    <div class="bandeau">${photo ? `<img src="${esc(photo)}" alt="">` : ''}<div><p><b>Pour 1 plateau</b>${C.poidsTotal ? ` · poids total ${gTxt(C.poidsTotal)}` : ''}${f.tempsPrepa ? ` · ${esc(f.tempsPrepa)}` : ''}</p><p><b>Allergènes :</b> ${allerg}</p>${f.conservation ? `<p><b>Conservation :</b> ${esc(f.conservation)}</p>` : ''}</div></div>
    <h2>Préparation de chaque élément</h2>${prep || '<p class="vd">Aucune préparation saisie.</p>'}
    ${(f.assemblage || []).length ? `<h2>Assemblage du plateau</h2><ol class="as">${f.assemblage.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${f.remarques ? `<h2>Remarques</h2><div class="pr">${lignesTxt(f.remarques)}</div>` : ''}
    ${pied(2)}</section>`;

  return (cuisine ? '' : page1) + page2;
}
/* document A4 d'un plateau, ou « cahier » de toutes les fiches à la suite (Jean-Luc, 2026-12-02 : « imprimer toutes les fiches en une seule fois »).
   `adresse` = adresse de la page sans « ?… », pour passer de la version avec les prix à la version cuisine et inversement. */
function documentHtml({ p, f, fiches, R = {}, cuisine = false, cahier = false, adresse = '' }) {
  const L = fiches || [{ p, f }];
  const titre = cahier ? 'Cahier des fiches techniques' : titreTexte(L[0].p.titre || '');
  const corps = L.map(x => pagesFiche({ ...x, R, cuisine })).join('\n');
  const nbP = L.length;
  const libelle = cahier ? (cuisine ? `Cahier cuisine · ${nbP} plateaux · sans les prix` : `Cahier des fiches techniques · ${nbP} plateaux · avec les prix`) : (cuisine ? 'Fiche cuisine A4 · sans les prix' : 'Fiche technique A4 · coûts, puis fiche cuisine');
  const bascule = cuisine ? `<a class="lk" href="${esc(adresse || '?')}">💰 ${cahier ? 'Cahier' : 'Fiche'} avec les prix</a>` : `<a class="lk" href="${esc((adresse || '') + '?cuisine=1')}">🍳 ${cahier ? 'Cahier cuisine' : 'Fiche cuisine seule'} (sans prix)</a>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>${cahier ? (cuisine ? 'Cahier cuisine des plateaux' : 'Cahier des fiches techniques') : `${cuisine ? 'Fiche cuisine' : 'Fiche technique'} · ${esc(titre)}`}</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600&display=swap" rel="stylesheet">
<style>
* { box-sizing: border-box; }
/* iPhone : sans ceci, Safari grossit tout seul certains textes de la feuille réduite (« text autosizing ») et ils se chevauchent */
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body { margin: 0; background: #e9e4d8; font-family: Jost, 'Helvetica Neue', Arial, sans-serif; color: #1d2a24; }
.barre { position: sticky; top: 0; z-index: 5; display: flex; gap: 10px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 10px 16px; background: #1d3b2f; color: #f4efe3; font-size: 14px; }
.barre button { font: 600 15px Jost, sans-serif; border: 0; border-radius: 999px; padding: 10px 20px; cursor: pointer; background: #c9a56b; color: #1d3b2f; }
.barre .lk { color: #f2d79f; font-weight: 600; text-decoration: none; border: 1px solid rgba(242,215,159,.6); border-radius: 999px; padding: 9px 16px; }
.barre button.g { background: transparent; color: #f4efe3; border: 1px solid rgba(244,239,227,.5); }
.barre small { flex-basis: 100%; text-align: center; font-size: 12px; opacity: .85; }
.barre small[hidden] { display: none; }
.pg { position: relative; width: 210mm; min-height: 297mm; padding: 10mm 11mm 18mm; margin: 14px auto; background: #fff; box-shadow: 0 4px 22px rgba(0,0,0,.16); overflow: hidden; page-break-after: always; break-after: page; font-size: 9.5pt; line-height: 1.35; }
.pg:last-child { page-break-after: auto; break-after: auto; }
.tt { display: flex; align-items: center; gap: 4mm; border-bottom: .6mm solid #b08a4f; padding-bottom: 2.6mm; margin-bottom: 3.5mm; }
.tt .logo img { height: 15mm; width: auto; display: block; }
.tt .tx { flex: 1; min-width: 0; }
.tt .eye { margin: 0; font-size: .78em; letter-spacing: .14em; text-transform: uppercase; color: #9a7642; font-weight: 600; }
.tt h1 { margin: .6mm 0 0; font-size: 1.85em; font-weight: 600; color: #1d3b2f; line-height: 1.1; }
.tt .rf { display: flex; flex-direction: column; align-items: flex-end; gap: 1mm; font-size: .8em; color: #5b6a62; white-space: nowrap; }
h2 { font-size: 1.12em; color: #1d3b2f; margin: 4mm 0 1.8mm; padding-bottom: .8mm; border-bottom: .3mm solid #e4dccb; font-weight: 600; }
h2 small { font-weight: 400; color: #8a8f88; font-size: .8em; }
.haut { display: grid; grid-template-columns: 78mm 1fr; gap: 5mm; align-items: start; }
.ph { width: 78mm; height: 62mm; border-radius: 3mm; overflow: hidden; background: #f3eee3; display: flex; align-items: center; justify-content: center; }
.ph img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ph0 { color: #9a9a90; }
.kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 1.6mm; }
.k { background: #f7f3ea; border: .3mm solid #e4dccb; border-radius: 2mm; padding: 1.6mm 2.4mm; display: flex; flex-direction: column; gap: .3mm; }
.k span { font-size: .78em; color: #5b6a62; } .k span small { font-size: .9em; }
.k b { font-size: 1.12em; color: #1d2a24; font-weight: 600; } .k b small { display: block; font-size: .72em; font-weight: 500; color: #5b6a62; }
.k.or { background: #1d3b2f; border-color: #1d3b2f; } .k.or span { color: #e7dcc4; } .k.or b { color: #f2d79f; }
.k.pos b { color: #1f6b3a; } .k.neg b { color: #b3261e; }
.al { margin: 2mm 0 0; font-size: .9em; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: .78em; letter-spacing: .04em; text-transform: uppercase; color: #6a5530; background: #f3eee3; padding: 1.3mm 2mm; font-weight: 600; }
td { padding: 1.1mm 2mm; border-bottom: .25mm solid #eee7d8; vertical-align: top; }
.n { text-align: right; white-space: nowrap; }
.cp td:first-child { width: 30mm; } .cp td.n { width: 24mm; }
.ig tr.gr td { background: #faf7f0; font-weight: 600; color: #1d3b2f; border-top: .3mm solid #e4dccb; }
.cp tr.ptot td { background: #1d3b2f; color: #f2d79f; font-weight: 600; font-size: 1.05em; } .cp tr.ptot small { color: #e7dcc4; font-weight: 400; font-size: .8em; }
.ig tr.gr small { font-weight: 400; color: #8a6a35; } .ig tr.gr.nc td { color: #7d847f; }
.ig tr.tot td { font-weight: 600; background: #f3eee3; color: #1d3b2f; }
.ig tr.tot:last-child td { background: #1d3b2f; color: #f2d79f; font-size: 1.05em; }
.ig tr.tot2 td { color: #4a564f; }
.tp { display: inline-block; vertical-align: middle; font-size: .42em; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; padding: .9mm 2.4mm; border-radius: 9mm; margin-left: 1.5mm; white-space: nowrap; }
.tp.ch { background: #fde3d3; color: #9a3412; border: .3mm solid #f0a77f; }
.tp.fr { background: #dcecf7; color: #1e4f72; border: .3mm solid #9cc3de; }
.tpx { margin: 0 0 3mm; border-radius: 2mm; padding: 1.6mm 3mm; font-size: .88em; }
.tpx.ch { background: #fff1e8; border: .3mm solid #f0a77f; color: #7c2d12; }
.tpx.fr { background: #eef6fc; border: .3mm solid #9cc3de; color: #1e4f72; }
.est { margin: 0 0 3mm; background: #fff4dc; border: .3mm solid #e6c27a; border-radius: 2mm; padding: 1.8mm 3mm; font-size: .88em; color: #6b4a12; }
.vd { color: #b07a1f; font-style: italic; font-weight: 400; }
.mu { color: #6b746e; }
.bandeau { display: flex; gap: 4mm; align-items: center; background: #f7f3ea; border-radius: 2.5mm; padding: 2.5mm; }
.bandeau img { width: 34mm; height: 25mm; object-fit: cover; border-radius: 2mm; flex: none; }
.bandeau p { margin: .5mm 0; }
.el { border: .3mm solid #e4dccb; border-radius: 2mm; padding: 2mm 3mm; margin: 0 0 2.2mm; break-inside: avoid; }
.el h3 { margin: 0 0 1mm; font-size: 1.02em; color: #1d3b2f; } .el h3 span { float: right; color: #9a7642; font-weight: 600; }
.li { margin: 0 0 1.2mm; display: flex; flex-wrap: wrap; gap: .8mm 4mm; font-size: .92em; }
.li span::before { content: '☐ '; color: #b08a4f; }
.pr { margin: 0; white-space: normal; }
.as { margin: 0; padding-left: 5mm; } .as li { margin: .6mm 0; }
.pd { position: absolute; left: 11mm; right: 11mm; bottom: 6mm; display: flex; justify-content: space-between; font-size: 7.5pt; color: #8a8f88; border-top: .25mm solid #e4dccb; padding-top: 1.5mm; }
@page { size: A4; margin: 0; }
@media print { body { background: #fff; } .barre { display: none; } .pg { margin: 0; box-shadow: none; min-height: 0; } tr, .el { break-inside: avoid; } h2 { break-after: avoid; } }
body.pdf .pg { margin: 0; box-shadow: none; zoom: 1; }
@media screen and (max-width: 820px) { .pg { zoom: .45; } .barre { position: static; gap: 6px; padding: 8px 10px; font-size: 12px; } .barre > span { flex-basis: 100%; text-align: center; } .barre button, .barre .lk { font-size: 13px; padding: 7px 12px; } .barre small { font-size: 11px; } }
</style></head><body>
<div class="barre"><span>${libelle}</span>${bascule}<button type="button" onclick="telechargerPdf(this)">⬇ Télécharger le PDF (A4)</button><button type="button" class="g" onclick="imprimer(this)">🖨 Imprimer</button><button type="button" class="g" onclick="fermer()">← Retour au back-office</button><small id="aideIos" hidden>Sur iPhone, le PDF s’ouvre : touchez Partager ⬆ puis « Imprimer ».</small></div>
${corps}
<script>
/* texte trop long pour une page : on réduit la taille des caractères jusqu'à ce que tout tienne sur la feuille A4 */
function ajuster() { document.querySelectorAll('.pg').forEach(function (pg) { var fs = 9.5, pied = pg.querySelector('.pd'); var limite = function () { var b = pg.getBoundingClientRect(), d = 0; [].forEach.call(pg.children, function (c) { if (c !== pied) d = Math.max(d, c.getBoundingClientRect().bottom); }); return d - b.top <= b.width * 297 / 210 - b.width * 20 / 210; }; var z = pg.style.zoom; pg.style.zoom = 1; while (!limite() && fs > 8) { fs -= .25; pg.style.fontSize = fs + 'pt'; } pg.style.zoom = z; }); }
(document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { return Promise.all([].map.call(document.images, function (i) { return i.complete ? 0 : new Promise(function (r) { i.onload = i.onerror = r; }); })); }).then(ajuster);
function fermer() { try { if (window.opener && !window.opener.closed) { window.close(); } } catch (e) {} setTimeout(function () { history.length > 1 ? history.back() : (location.href = '/admin#/plateaux/fiches'); }, 250); }
function charger(u) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = function () { ko(new Error('Chargement impossible : ' + u)); }; document.head.appendChild(s); }); }
/* iPhone / iPad : window.print() est ignoré dans les navigateurs intégrés aux applis → on ouvre le PDF, puis Partager › Imprimer */
var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function versPdf(b0) {
  if (!window.html2canvas) await charger('/vendor/pdf/html2canvas.min.js');
  if (!window.jspdf) await charger('/vendor/pdf/jspdf.umd.min.js');
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  document.body.classList.add('pdf');
  var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true }), P = document.querySelectorAll('.pg');
  var premiere = true;
  for (var n = 0; n < P.length; n++) {
    var c = await window.html2canvas(P[n], { scale: P.length > 8 ? 1.5 : 2, useCORS: true, backgroundColor: '#ffffff', logging: false });
    /* fiche plus longue qu'une feuille : découpée en plusieurs pages A4 */
    var hA4 = Math.round(c.width * 297 / 210);
    b0 && (b0.textContent = 'PDF : page ' + (n + 1) + ' / ' + P.length + '…');
    for (var y = 0; y < c.height - 4; y += hA4) {
      var t = document.createElement('canvas'); t.width = c.width; t.height = hA4; var x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, 0, y, c.width, Math.min(hA4, c.height - y), 0, 0, c.width, Math.min(hA4, c.height - y));
      if (!premiere) pdf.addPage(); premiere = false;
      pdf.addImage(t.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, 210, 297);
    }
  }
  document.body.classList.remove('pdf');
  return pdf.output('blob');
}
async function fabriquerPdf(b, action) {
  var t = b.textContent; b.disabled = true; b.textContent = 'Préparation du PDF…';
  try {
    var url = URL.createObjectURL(await versPdf(b));
    if (action === 'ouvrir') { b.disabled = false; b.textContent = t; location.href = url; return; }
    var a = document.createElement('a'); a.href = url; a.download = document.title.replace(/[^0-9A-Za-zÀ-ÿ' -]+/g, ' ').replace(/ +/g, ' ').trim() + '.pdf';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  } catch (e) { alert('Le PDF n’a pas pu être préparé : ' + e.message); }
  b.disabled = false; b.textContent = t;
}
function telechargerPdf(b) { return fabriquerPdf(b, IOS ? 'ouvrir' : 'telecharger'); }
function imprimer(b) { if (IOS) return fabriquerPdf(b, 'ouvrir'); window.print(); }
if (IOS) { var a = document.getElementById('aideIos'); if (a) a.hidden = false; }
</script>
</body></html>`;
}

module.exports = { PLATEAU_HT, COUVERTS_HT, EMBALLAGE_PLATEAU, EMBALLAGE_ANCIEN, RUBRIQUE, UNITES, BASE, parUnite, estPlateau, coutIngredient, calculs, preRemplir, nette, documentHtml, decouper };
