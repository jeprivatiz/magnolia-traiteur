'use strict';
/* Détail des cocktails et buffets sur les devis (Jean-Luc, 2026-12-18) :
   « si on met cocktail 15 pièces, le client n'a pas le contenu du cocktail, il ne sait pas ce que c'est ».
   Sous chaque ligne de nourriture qui a une composition (cocktails, buffets, formules, plateaux, coffrets…),
   le devis montre ce qu'elle contient, repris de la fiche produit :
   - la composition en rubriques de la fiche (champ `sections`) ;
   - ou la « Description sous le prix » (champ `sousPhoto`), si elle est plus complète.
   Le prix, le minimum et les infos « personnel / livraison » de la fiche ne sont jamais repris (le devis a les siens).
   Un plat seul à l'unité (sans liste) n'a pas de détail : son nom suffit. */
const { esc } = require('./util');

const RUB_NOURRITURE = new Set(['cocktails-buffets', 'petits-dejeuners', 'saveurs-du-monde', 'douceurs', 'traiteur-vegetarien-vegan',
  'grand-large', 'animations-salees', 'plateaux-repas', 'coffrets-plateaux', 'carte-magnolia', 'menu-de-noel']);
const MIN_ELEMENTS = 1; /* au moins un élément de liste : sinon ce n'est qu'une phrase, le nom suffit */

const PUCE = /^\s*[-•]\s+/;
const sansGras = t => String(t || '').replace(/\*\*/g, '').trim();
/* lignes de la fiche à ne jamais recopier sur un devis : prix, minimum, personnel/livraison en supplément… */
const INUTILE = /€|minimum de \d+|\bTTC\b|^\s*(?:\*\*)?\s*(?:tarif|prix|minimum|min\.|personnel et livraison|livraison|personnel)\b|personnes? minimum|en suppl[ée]ment\s*\.?$/i;
const TITRE_INUTILE = /infos?\s+cl[ée]s|tarif|prix|^\s*infos?\s+pratiques/i;

function estTitre(t) {
  const x = String(t || '').trim();
  if (!x || PUCE.test(x)) return false;
  if (/^\*\*[^*]+\*\*\s*:?$/.test(x)) return true;
  const lettres = x.replace(/[^A-Za-zÀ-ÿ]/g, '');
  return x.length <= 80 && lettres.length >= 4 && !/^\(/.test(x) && lettres === lettres.toUpperCase();
}
const phrase = t => { const x = String(t || '').trim(); return /[a-zà-ÿ]/.test(x) ? x : x.toLowerCase().replace(/^./, c => c.toUpperCase()); }; /* titres en MAJUSCULES → phrase */
const titreNet = t => phrase(sansGras(t).replace(/\s*:$/, ''));
const maj = t => String(t || '').replace(/^[a-zà-ÿ]/, c => c.toUpperCase());

/* « Description sous le prix » → rubriques { titre, notes, items } */
function depuisSousPhoto(lignes) {
  const blocs = []; let b = { titre: '', notes: [], items: [] }, saute = false;
  const range = () => { if (b.items.length || b.notes.length) blocs.push(b); };
  for (const brut of lignes || []) {
    const t = String(brut || '').trim(); if (!t) continue;
    if (estTitre(t) && INUTILE.test(sansGras(t))) continue; /* « Pour un minimum de 10 personnes » */
    if (estTitre(t)) { range(); saute = TITRE_INUTILE.test(titreNet(t)); b = { titre: titreNet(t), notes: [], items: [] }; continue; }
    if (saute || INUTILE.test(sansGras(t.replace(PUCE, '')))) continue;
    if (PUCE.test(t)) b.items.push(maj(t.replace(PUCE, '').replace(/[,;]\s*$/, ''))); else b.notes.push(t);
  }
  range();
  return blocs;
}
/* rubriques de la fiche (`sections`) → même forme */
function depuisSections(sections) {
  return (sections || []).map(s => ({
    titre: phrase(sansGras(s?.titre || '')),
    notes: [s?.note, ...(s?.paragraphes || []), s?.apres].filter(x => x && !INUTILE.test(String(x))).map(String),
    items: (s?.items || []).map(x => String(x || '').trim()).filter(x => x && !INUTILE.test(x)),
  })).filter(b => !TITRE_INUTILE.test(b.titre) && b.items.length); /* rubrique sans liste (« Pour votre réception » + phrase) : rien à détailler */
}
const nbElements = blocs => blocs.reduce((n, b) => n + b.items.length, 0);
const poids = blocs => blocs.reduce((n, b) => n + b.items.join(' ').length, 0);
/* la plus détaillée des deux : le plus d'éléments (ex. sections du buffet boucané 7 éléments > résumé « Ce qui est compris » 2) */
const plusDetaillee = (x, y) => nbElements(y) - nbElements(x) || poids(y) - poids(x);

/* composition d'un produit pour le devis, ou null */
function composition(p) {
  if (!p || !RUB_NOURRITURE.has(p.rubrique)) return null;
  if (['entrees', 'plats', 'accompagnements', 'desserts'].includes(p.rangement)) return null; /* plat à l'unité */
  const A = depuisSections(p.sections), B = depuisSousPhoto(p.sousPhoto);
  const blocs = [A, B].filter(x => nbElements(x) >= MIN_ELEMENTS).sort(plusDetaillee)[0];
  return blocs || null;
}

function html(p, ligne = null) {
  const blocs = require('./regimes').surBlocs(composition(require('./grand-cocktail-gateaux').selonDessert(p, ligne)), ligne); /* menu adapté au régime du client (2026-12-23) */
  if (!blocs) return '';
  const fort = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '');
  const corps = blocs.map(b => `<div class="dv-cb">${b.titre ? `<p class="dv-ct">${fort(b.titre)}</p>` : ''}${b.notes.map(n => `<p>${fort(n)}</p>`).join('')}${b.items.length ? `<ul>${b.items.map(i => `<li>${fort(i)}</li>`).join('')}</ul>` : ''}</div>`).join('');
  const quoi = (/\b(cocktail|buffet|plateau|coffret|menu)\b/i.exec(p.titre || '') || [])[1];
  return `<details class="dv-compo" open><summary>Ce que contient ${quoi ? 'ce ' + quoi.toLowerCase() : 'cette formule'}</summary><div class="dv-cc">${corps}</div></details>`;
}

/* description écrite sur la ligne (produit du dossier Teamleader, Jean-Luc 2026-12-28) : tout ce que le commercial a laissé est montré.
   Repliée si elle est longue : un lieu a parfois une page entière de texte. */
function htmlTexte(texte) {
  const blocs = []; let b = { titre: '', L: [] };
  const range = () => { if (b.titre || b.L.length) blocs.push(b); };
  for (const brut of String(texte || '').split('\n')) {
    const t = brut.trim(); if (!t) continue;
    if (estTitre(t)) { range(); b = { titre: titreNet(t), L: [] }; continue; }
    b.L.push(PUCE.test(t) ? { puce: maj(t.replace(PUCE, '').replace(/[,;]\s*$/, '')) } : { p: t });
  }
  range();
  if (!blocs.length) return '';
  const corps = blocs.map(x => {
    let h = '', ul = false;
    for (const l of x.L) { if (!!l.puce !== ul) { h += l.puce ? '<ul>' : '</ul>'; ul = !!l.puce; } h += l.puce ? `<li>${esc(l.puce)}</li>` : `<p>${esc(l.p)}</p>`; }
    return `<div class="dv-cb">${x.titre ? `<p class="dv-ct">${esc(x.titre)}</p>` : ''}${h}${ul ? '</ul>' : ''}</div>`;
  }).join('');
  return `<details class="dv-compo"${String(texte).length > 900 ? '' : ' open'}><summary>Description</summary><div class="dv-cc">${corps}</div></details>`;
}

module.exports = { composition, html, htmlTexte, depuisSousPhoto, depuisSections, RUB_NOURRITURE };
