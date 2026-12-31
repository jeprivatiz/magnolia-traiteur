'use strict';
/* Définition des produits sur le bon de commande (Jean-Luc, 2026-12-29) : « quand on met un pack traiteur, la personne ne sait pas
   ce qu'il y a dedans… il faut absolument la définition pour qu'on puisse préparer le packaging pour le client ».
   Sous chaque produit du bon de préparation (et du bon de livraison / de récupération), ce qu'il contient, repris :
   1. de ce que le commercial a tapé sur le bon (`definition` + `defMain`), jamais remplacé ;
   2. de la description écrite sur la ligne du devis (produit du dossier Teamleader) ;
   3. de la fiche du catalogue : sa composition en liste, sinon son texte court ;
   4. pour une ligne sans fiche (devis Teamleader, ligne libre) : la fiche ou le produit Teamleader qui porte exactement le même nom.
   Toujours lue au moment d'afficher : corriger la fiche corrige le bon. Jamais de prix. Format du texte : TITRE en majuscules, « - élément », phrase. */
const { esc, nomsDe } = require('./util');
const DC = require('./devis-compo');
const RG = require('./regimes');

const SLUG_PACKS = { petit: 'petit-pack-traiteur-eco-responsable', grand: 'grand-pack-traiteur-vaisselle-en-dur' };
const norm = t => String(t || '').replace(/\*\*/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/(\d)\s*(?:litres?|l)\b/g, '$1 l').replace(/[^a-z0-9]+/g, ' ').trim(); /* « 1L » = « 1 litre » */
const PRIX = /€|\beuros?\b|\bTTC\b|\bHT\b/i;
/* phrases commerciales ou de commande : rien à préparer dedans */
const SANS_UTILITE = /€|\beuros?\b|\bTTC\b|\bHT\b|^\s*(?:au )?minimum\b|minimum de (?:commande|\d+)|\d+ (?:personnes|portions|pièces) minimum|^commande à prévoir|commandez|à commander|commander (?:au moins )?\d+ jours|\d+ jours (?:à l['’]avance|avant)|pour vous aider cliquez|cliquez sur|^hors frais|frais de personnel|ajouté automatiquement|pensez[- ]|rapport qualité|surtout très bon|abus d['’]alcool|^gamme \S+\.?$|^accompagnements gratuits/i;
const phrases = t => String(t || '').split(/(?<=[.!?…])\s+(?=[A-ZÀ-Ý0-9«])/).map(x => x.trim()).filter(Boolean);
const sansPrix = t => String(t || '').split('\n').map(l => PRIX.test(l) ? phrases(l).filter(x => !PRIX.test(x)).join(' ') : l).join('\n').trim();
const utile = t => phrases(String(t || '').replace(/\*\*/g, '')).filter(x => !SANS_UTILITE.test(x)).join(' ').trim();

const enTexte = blocs => blocs.map(b => [b.titre ? b.titre.replace(/\*\*/g, '').toUpperCase() : '', ...b.notes.map(utile).filter(Boolean), ...b.items.map(i => '- ' + i.replace(/\*\*/g, '').replace(/^[-•\s]+/, ''))].filter(Boolean).join('\n')).filter(Boolean).join('\n');

/* composition en liste d'une fiche ; `items` = choix déjà faits sur le bon : la carte complète des choix ne sort plus en double */
function listeFiche(p, items, ligneDevis) {
  p = require('./grand-cocktail-gateaux').selonDessert(p, ligneDevis, items || []); /* gâteaux ou petits fours, selon le choix */
  let blocs = DC.composition(p);
  if (!blocs && p.rubrique !== 'boissons') blocs = [DC.depuisSections(p.sections), DC.depuisSousPhoto(p.sousPhoto)].filter(x => x.some(b => b.items.length)).sort((a, b) => b.flatMap(x => x.items).length - a.flatMap(x => x.items).length)[0] || null;
  blocs = RG.surBlocs(blocs, ligneDevis); /* menu adapté : l'élément retiré ne va jamais en cuisine */
  if (!blocs) return '';
  if ((items || []).some(x => x?.nom)) {
    const opts = new Set((p.groupes || []).flatMap(g => (g.options || []).map(o => norm(o.label))));
    blocs = blocs.filter(b => !b.items.length || b.items.filter(i => opts.has(norm(i))).length < b.items.length / 2);
  }
  return enTexte(blocs.filter(b => b.items.length || b.notes.some(utile)));
}
/* texte court d'une fiche sans liste : l'accroche (ce qu'il y a dedans), sinon la description, sinon la description sous le prix */
function texteFiche(p, generiques) {
  for (const t of [generiques?.has(norm(p.extrait)) ? '' : p.extrait, [].concat(p.description || []).join(' '), [].concat(p.sousPhoto || []).filter(Boolean).join(' ')]) { const u = utile(t); if (u.length >= 12) return u; }
  return '';
}
const deFiche = (p, items, ligneDevis, generiques) => p ? listeFiche(p, items, ligneDevis) || texteFiche(p, generiques) : '';
const deTexte = t => String(t || '').split('\n').map(l => l.trim()).filter(l => l && !SANS_UTILITE.test(l)).join('\n').slice(0, 8000);

/* nom proche (devis Teamleader : « OFFERT - Vasque… », « P- Petit cocktail… », « ACRAS DE MORUE À L'UNITÉ ») : mots importants au singulier,
   sans les mentions commerciales. Tous les nombres (pièces, litres, parts) doivent être les mêmes, et un seul produit doit convenir :
   au moindre doute, rien n'est repris. Le bon dit alors de quelle fiche vient la définition, pour qu'on la vérifie. */
const VIDES = new Set('de du des d la le les l a au aux en et un une avec pour par pers pax personne unite individuel offert offerte compris cadeau jl p mini_ location magnolia'.split(' '));
function motsCles(nom) {
  const t = norm(String(nom || '').replace(/\d+\s*%\s*offert\w*/gi, ' ').replace(/\*[^*]*\*/g, ' ').replace(/\((?:minimum|mini|\d+\s*(?:pers|pax))[^)]*\)/gi, ' ').replace(/\bmini(?:mum)? (?:de )?\d+ ?pers\w*/gi, ' '))
    .replace(/^offert(?=[a-z]{4})/, '').replace(/(\d+)\s*(?:pcs?|pieces?)\b/g, '$1 piece');
  return new Set(t.split(' ').map(w => /^\d/.test(w) ? w : w.replace(/(?<=\w{3})[sx]$/, '')).filter(w => w && !VIDES.has(w)));
}
const nombres = S => [...S].filter(w => /\d/.test(w)).sort().join(' ');
/* mots qui changent ce qu'il y a dedans : jamais ignorés */
const DISTINCT = /^(sans|halal|vege\w*|vegan\w*|porc|sale\w*|sucre\w*|poulet|boeuf|morue|legume|crevette|saumon|poisson|agneau|entree|plat|dessert|grillade|premium|prestige|petit\w*|grand\w*|mini|gluten|croisiere|royal\w*|mixte|rouge|blanc\w*|rose|heure|remise|bar|barman|stand|magnum|jeroboam|coco|chaude?|froide?|deco)$/;
function proche(nom, ix) {
  const A0 = motsCles(nom); if (!A0.size || /\bfrais\b/.test(norm(nom))) return null;
  /* « Grand Cocktail Magnolia 22 pièces » : la fiche n'a pas le nombre dans son nom, mais elle l'écrit dans son texte */
  const pcs = (/(\d+)\s*(?:pcs?|pi[eè]ces?)\b/i.exec(nom) || [])[1], sansPcs = new Set([...A0].filter(w => w !== pcs && w !== 'piece'));
  const n0 = nombres(A0); let mieux = [], note = 0;
  for (const c of ix.cles) {
    let A = A0;
    if (c.n !== n0) { if (!pcs || !c.p || c.n || n0 !== pcs || !new RegExp('\\b' + pcs + '\\s*pi[eè]ces?\\b', 'i').test(JSON.stringify([c.p.extrait, c.p.sousPhoto, c.p.sections, c.p.description]))) continue; A = sansPcs; }
    let k = 0; for (const w of A) if (c.S.has(w)) k++;
    const s = k / (A.size + c.S.size - k); if (s < 0.65 || s < note) continue;
    if ([...A, ...c.S].some(w => !(A.has(w) && c.S.has(w)) && DISTINCT.test(w))) continue;
    if (s > note) { note = s; mieux = []; } mieux.push(c);
  }
  if (mieux.length > 1) { const F = mieux.filter(c => c.p); mieux = F.length === 1 ? F : mieux; } /* la fiche du site avant le même produit de Teamleader */
  if (mieux.length > 1) { const V = mieux.filter(c => c.p && c.p.statut !== 'masque'); mieux = V.length === 1 ? V : mieux; } /* fiche en double : celle qui est en vente */
  return mieux.length === 1 ? mieux[0] : null;
}
/* fiche d'une ligne sans lien : packs traiteur, puis nom exact (un seul produit de ce nom) */
function index(bySlug, tl = []) {
  const parNom = new Map(), pose = (k, v) => { if (k) parNom.set(k, parNom.has(k) && parNom.get(k) !== v ? null : v); };
  for (const p of new Set(bySlug.values())) if (p && !p.fusionneDans) for (const t of new Set(nomsDe(p).map(norm))) pose(t, p);
  const tlNom = new Map(); for (const x of tl) if (x?.descriptif && norm(x.nom)) tlNom.set(norm(x.nom), x);
  /* accroche recopiée sur plusieurs fiches (« Formules petit-déjeuner et pauses café. ») : elle décrit la rubrique, pas le produit */
  const n = new Map(); for (const p of new Set(bySlug.values())) if (p?.extrait) n.set(norm(p.extrait), (n.get(norm(p.extrait)) || 0) + 1);
  const cles = [...[...new Set(bySlug.values())].filter(p => p && !p.fusionneDans && p.titre).map(p => ({ nom: p.titre, p })), ...tlNom.values()].map(c => { const S = motsCles(c.nom), o = c.p ? c : { nom: c.nom, tl: c }; return { ...o, S, n: nombres(S) }; }).filter(c => c.S.size);
  return { cles, parNom, tlNom, generiques: new Set([...n].filter(([, x]) => x > 2).map(([k]) => k)) };
}
function ficheLibre(nom, bySlug, ix) {
  const k = norm(nom);
  const m = /^(petit|grand) pack traiteur\b/.exec(k); if (m && bySlug.get(SLUG_PACKS[m[1]])) return bySlug.get(SLUG_PACKS[m[1]]);
  return ix.parNom.get(k) || null;
}

/* « accroche — Note : … » : la partie recopiée de la fiche ne sert plus à rien quand la définition est là ; ce qui a été tapé reste */
function detailNet(l, p) {
  const [base, ...notes] = String(l.detail || '').split(/\s+—\s+(?=Note\s*:)/);
  const n = norm(base.replace(/…$/, '')), fiche = p ? [p.extrait, [].concat(p.description || []).join(' ')].map(norm) : [];
  const recopie = l.definition && n.length > 20 && (fiche.some(f => f.startsWith(n)) || norm(l.definition).includes(n) || (norm(sansPrix(base)).length > 20 && norm(l.definition).includes(norm(sansPrix(base)))));
  return [recopie ? '' : phrases(sansPrix(base)).filter(x => !/^minimum\b/i.test(x)).join(' '), ...notes].filter(Boolean).join(' — ');
}

/* ligne qui se comprend toute seule : pas d'avertissement */
const EVIDENT = /\b(vigile|remise|arrondi|heures?|h|croisiere|peniche|loft|demeure|cuisinier|cuisine|service|animateurs?|photographe|dj|tables?|chaises?|mange|chafing|tente|vasque|verres?|coupes?|tireuse|four|percolateur|rehausseurs?|plot|pied|micro|videoprojecteur|frais|livraison|nappe|nappes|nappage|nettoyage|privatisation|location de salle|regisseur|glacons|personnes? de service|personnel|serveurs?|serveuses?|maitre d hotel|barman|chauffeur)\b/;
const LISTE_PROPRE = new Set(['kit', 'nappes', 'materiel', 'softs']);

/* formule de cocktail / buffet d'une ligne venue de Teamleader, sans lien vers le catalogue (Jean-Luc, 2026-12-30 : « on n'a pas le nombre de
   plateaux par rapport au nombre de personnes ») : choisie sur un bon > déjà choisie pour ce nom sur un autre bon > même nom > nom proche.
   `formule` = fiche dont on prend les plateaux, `formuleAVerifier` = nom proche, `formuleAChoisir` = cocktail sans formule trouvée. */
const estFormule = p => require('./plateaux-metro').estFormule(p);
const COCKTAIL = /\bcocktails?\b/, PAS_FORMULE = /\b(bars?|barman|barmaid|stand|nappage|table|pack|sauce|verres?|animation|remise)\b/;
function formuleLigne(l, bySlug, ixF, choisies) {
  if (l.produit || l.liste) return {};
  if (l.formuleMain) return { formule: l.formule || '', formuleMain: true };
  const k = norm(l.designation); if (choisies.has(k)) return { formule: choisies.get(k) };
  if (!/\b(cocktails?|buffets?)\b/.test(k)) return {};
  const ex = ficheLibre(l.designation, ixF.bySlug, ixF); if (ex) return { formule: ex.slug };
  if (PAS_FORMULE.test(k)) return /\bremise\b/.test(k) && COCKTAIL.test(k) ? { formuleAChoisir: true } : {};
  const c = proche(l.designation, ixF); if (c?.p) return { formule: c.p.slug, formuleAVerifier: true };
  return COCKTAIL.test(k) ? { formuleAChoisir: true } : {};
}
/* choix faits sur les bons, par nom de produit : le plus récent gagne */
const formulesChoisies = bons => new Map((bons || []).filter(Boolean).sort((a, b) => String(a.updatedAt || '').localeCompare(String(b.updatedAt || '')))
  .flatMap(b => (b.lignes || []).filter(l => l?.formuleMain && !l.produit && norm(l.designation)).map(l => [norm(l.designation), l.formule || ''])));

/* sur le bon : « juste les produits, les plateaux » (Jean-Luc, 2026-12-30, comme sur Erplain). Seuls restent imprimés le contenu d'un pack
   (la personne ne peut pas le deviner) et une définition tapée à la main ; les autres se lisent dans l'application. */
const estPack = (l, p) => /\bpacks?\b/.test(norm(l.designation)) || Object.values(SLUG_PACKS).includes(p?.slug);

/* ajoute `definition` (et `defManque`) aux lignes du bon, sans rien enregistrer */
function ajouter(lignes = [], { bySlug = new Map(), devis = null, tl = [], lieux = [], choisies = new Map() } = {}) {
  const bySlugF = new Map([...bySlug].filter(([, p]) => estFormule(p))), ixF = { ...index(bySlugF), bySlug: bySlugF };
  const ix = index(bySlug, tl), nomsLieux = new Set(lieux.map(x => norm(x.nom || x.titre)).filter(Boolean));
  const LD = (devis?.lignes || []).filter(l => l && l.type !== 'titre');
  return lignes.map(l => {
    if (!l || l.type === 'titre') return l;
    const { definition, defManque, formule, formuleMain, formuleAVerifier, formuleAChoisir, ...reste } = l;
    const p = bySlug.get(l.produit) || (l.produit ? null : ficheLibre(l.designation, bySlug, ix));
    let def = l.defMain ? String(definition || '') : '';
    if (!def && l.liste !== 'kit') {
      const memes = LD.filter(x => (x.produit || '') === (l.produit || '') && norm(x.designation) === norm(l.designation)), ld = memes[0] || (l.produit ? LD.find(x => x.produit === l.produit) : null);
      def = deTexte(ld?.descriptif) || deFiche(p, l.items, ld, ix.generiques) || (l.produit && p ? '' : deTexte(ix.tlNom.get(norm(l.designation))?.descriptif));
    }
    let source = '';
    if (!def && l.liste !== 'kit' && !(l.produit && p)) { const c = proche(l.designation, ix); if (c) { def = c.p ? deFiche(c.p, l.items, null, ix.generiques) : deTexte(c.tl.descriptif); if (def) source = String(c.nom).replace(/\*\*/g, ''); } }
    const r = { ...reste, definition: def, ...formuleLigne(l, bySlug, ixF, choisies) };
    delete r.defSource; if (source) r.defSource = source;
    delete r.defImp; if ((r.definition && l.defMain) || estPack(l, p)) r.defImp = true;
    if (!def) delete r.defMain;
    r.detailBon = detailNet(r, p);
    if (!def && !(l.items || []).some(x => x?.nom) && r.detailBon.length < 25 && !LISTE_PROPRE.has(l.liste) && !/^lieu-/.test(l.produit || '') && !nomsLieux.has(norm(l.designation)) && !EVIDENT.test(norm(l.designation))) r.defManque = true;
    return r;
  });
}
/* ce qui est gardé avec le bon : seulement une définition tapée à la main */
function garder(l) {
  const d = l?.defMain ? String(l.definition || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 8000) : '';
  const f = !l?.produit && l?.formuleMain ? { formule: /^[\w-]{1,160}$/.test(l.formule || '') ? l.formule : '', formuleMain: true } : {};
  return { ...(d ? { definition: d, defMain: true } : {}), ...f };
}

/* rubriques d'une définition. Un carré devant chaque tête de rubrique (Jean-Luc, 2026-12-29 : « si on peut pas le cocher, c'est compliqué
   à préparer ») : `c` sur un titre en majuscules, `h` sur un intertitre « Nos plats : » suivi d'une liste. Jamais sur une phrase qui
   annonce l'ensemble (« 22 pièces par personne », « Le menu comprend : ») ni sur un titre qui n'a rien dessous. */
const ENSEMBLE = /pi[eèÈ]ces? par pers|\bcomp(?:rend|ose)/i;
function rubriques(def) {
  const blocs = []; let b = { t: '', L: [] };
  const range = () => { if (b.t || b.L.length) blocs.push(b); };
  for (const brut of String(def || '').split('\n')) {
    const t = brut.trim(); if (!t) continue;
    const m = /^\*\*(.+?)\*\*\s*:?$/.exec(t), lettres = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (m || (!/^[-•(]/.test(t) && t.length <= 80 && lettres.length >= 4 && lettres === lettres.toUpperCase())) { range(); b = { t: m ? m[1] : t, L: [] }; continue; }
    b.L.push(/^[-•]\s*/.test(t) ? { i: t.replace(/^[-•]\s*/, '') } : { p: t });
  }
  range();
  for (const x of blocs) {
    let liste = false;
    for (let i = x.L.length - 1; i >= 0; i--) { const l = x.L[i]; if (l.i !== undefined) liste = true; else if (/:$/.test(l.p) && l.p.length <= 70) { l.h = liste && !ENSEMBLE.test(l.p); liste = false; } }
    x.c = !!x.t && x.L.length > 0 && !x.L.some(l => l.h) && !ENSEMBLE.test(x.t);
  }
  return blocs;
}
/* lignes de tableau, sous le produit, sur toute la largeur ; longue composition = une ligne par rubrique (coupée proprement entre deux pages) */
function rangs(def, source = '', produit = '') {
  const blocs = rubriques(def);
  if (!blocs.length) return '';
  const carre = t => `<span class="cb cbd" role="checkbox" aria-checked="false" tabindex="0" data-k="${esc(norm(produit + ' ' + t))}" aria-label="Fait : ${esc(t.replace(/\*\*/g, ''))}"></span>`;
  if (source) blocs.unshift({ t: '', L: [{ s: source }] });
  const fort = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '');
  const nb = blocs.reduce((t, x) => t + x.L.length + 1, 0);
  const H = blocs.map(x => {
    let h = '', ul = false;
    for (const l of x.L) { if (l.s) { h += `<p class="dfs">D’après la fiche « ${esc(l.s)} » : à vérifier.</p>`; continue; } const li = l.i !== undefined; if (li !== ul) { h += li ? '<ul>' : '</ul>'; ul = li; } h += li ? `<li>${fort(l.i)}</li>` : l.h ? `<p class="dfc">${carre(l.p)}<span>${fort(l.p)}</span></p>` : `<p>${fort(l.p)}</p>`; }
    return `<div class="dfb${x.L.filter(l => l.i !== undefined).length > 5 ? ' df2' : ''}">${x.t ? `<p class="dft${x.c ? ' dfc' : ''}">${x.c ? carre(x.t) : ''}<span>${fort(x.t)}</span></p>` : ''}${h}${ul ? '</ul>' : ''}</div>`;
  });
  return (nb > 14 ? H : [H.join('')]).map((h, i, t) => `<tr class="dfr${i < t.length - 1 ? ' dfn' : ''}"><td colspan="3"><div class="df">${h}</div></td></tr>`).join('');
}
/* même contenu pour l'e-mail */
const texteHtml = def => esc(def).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '').replace(/\n/g, '<br>');
/* bon des plateaux repas : mêmes carrés, dans le texte */
const texteCases = (def, cb) => rubriques(def).map(x => [x.t && (x.c ? `<span class="dfc">${cb}<b>${texteHtml(x.t)}</b></span>` : `<b>${texteHtml(x.t)}</b><br>`), ...x.L.map(l => l.h ? `<span class="dfc">${cb}<b>${texteHtml(l.p)}</b></span>` : `${l.i !== undefined ? '- ' + texteHtml(l.i) : texteHtml(l.p)}<br>`)].filter(Boolean).join('')).join('');
const CSS = `
tr.dfr td { border-top: 0; padding: 0 1.8mm 1.4mm 9mm; } tr.av { break-after: avoid; } tr.av td { border-bottom: 0; }
tr.dfr.dfn td { border-bottom: 0; padding-bottom: 0; }
.df { padding: 1mm 2mm; border-left: .6mm solid #b08a4f; background: #fbf8f1; font-size: 8.2pt; line-height: 1.3; color: #33413a; }
.df p { margin: 0; } .df .dft { font-weight: 600; color: #1d3b2f; } .dfb + .dfb { margin-top: .8mm; }
.df .dfc { display: flex; align-items: center; gap: 1.6mm; margin: .7mm 0 .6mm; font-weight: 600; color: #1d3b2f; cursor: pointer; break-after: avoid; }
.df ul { margin: 0; padding: 0 0 0 3.4mm; } .df li { margin: 0; break-inside: avoid; } .df2 ul { columns: 2; column-gap: 6mm; }
.df .dfs { font-style: italic; color: #8a5a1f; }
.dfm { margin-top: 1mm; font-size: 8.2pt; font-weight: 600; color: #b4412f; }`;

/* définitions déjà tapées sur d'autres bons pour des produits sans fiche (« Pack traiteur prestige ») : écrites une fois, reprises partout */
const dejaTapees = bons => (bons || []).filter(Boolean).sort((a, b) => String(a.updatedAt || '').localeCompare(String(b.updatedAt || '')))
  .flatMap(b => (b.lignes || []).filter(l => l?.defMain && l.definition && !l.produit).map(l => ({ nom: l.designation, descriptif: l.definition })));

module.exports = { dejaTapees, formulesChoisies, ajouter, garder, rangs, texteCases, texteHtml, CSS, sansPrix, deFiche };
