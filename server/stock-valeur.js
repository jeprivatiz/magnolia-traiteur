'use strict';
/*
 * Valeur totale du stock, HT et TTC, en tout et par catégorie (Jean-Luc, 2027-01-01 : « uniquement visible par moi-même »).
 * Quantité en stock × dernier prix d'achat HT connu. TTC = TVA payée à l'achat : 5,5 % sur la nourriture et les boissons
 * sans alcool, 20 % sur l'alcool, le matériel, les emballages et l'équipement.
 * Un produit sans prix d'achat n'est jamais compté à 0 en silence : il est compté dans `sansPrix`.
 * L'équipement de l'entreprise reste à part des marchandises, comme dans l'inventaire du comptable.
 */
const { norm } = require('./util');
const CAT_ALIM = new Set(['soft', 'congele', 'plateaux', 'plateauxCocktail', 'traiteur', 'frais', 'epicerie', 'cuisine']);
/* boissons et épicerie rangées dans « Emballages et consommables » ou « Autre » */
const MOTS_ALIM = /\b(jus|nectar|eau|pepsi|coca|schweppes|ginger beer|fuze tea|cafe|the|lait|sucre|farine|miel|pate a tartiner|huile|sel|poivre|riz)\b/;
const MOTS_OBJET = /\b(pot|gobelet|boite|sachet vide|sac|verre|tasse|cuillere|distributeur|machine|coffret|barquette|flacon|thermos|fontaine|filtre)s?\b/;
function tvaAchat(l = {}) {
  if (CAT_ALIM.has(l.categorie)) return 5.5;
  const n = norm(l.nom || '').replace(/[^a-z0-9]+/g, ' ');
  return ['consommable', 'autre'].includes(l.categorie) && MOTS_ALIM.test(n) && !MOTS_OBJET.test(n) ? 5.5 : 20;
}
const r2 = n => Math.round(n * 100) / 100;

function valeurStock(lignes = [], categories = []) {
  const C = new Map(), sansPrix = [], aVerifier = [];
  const vide = () => ({ ht: 0, ttc: 0, articles: 0, sansPrix: 0 });
  const M = vide(), E = vide(), T = vide();
  for (const l of lignes) {
    if (!(l.enStock > 0) || l.efface) continue; /* effacé du stock : seuls ses anciens bons restent */
    if (!C.has(l.categorie)) C.set(l.categorie, vide());
    const ht = l.prixHt > 0 ? r2(l.prixHt * l.enStock) : 0, ttc = r2(ht * (1 + tvaAchat(l) / 100));
    for (const x of [C.get(l.categorie), l.categorie === 'entreprise' ? E : M, T]) { x.articles++; x.ht = r2(x.ht + ht); x.ttc = r2(x.ttc + ttc); if (!(l.prixHt > 0)) x.sansPrix++; }
    if (!(l.prixHt > 0)) sansPrix.push({ id: l.id, nom: l.nom, categorie: l.categorie, enStock: l.enStock, unite: l.unite || '' });
    else if (l.prixFiche) aVerifier.push({ id: l.id, nom: l.nom, enStock: l.enStock, unite: l.unite || '', prixHt: l.prixHt, prixFiche: l.prixFiche, ht });
  }
  const ordre = categories.map(c => c.id);
  return {
    marchandises: M, entreprise: E, total: T,
    categories: [...C].map(([id, x]) => ({ id, nom: (categories.find(c => c.id === id) || {}).nom || id, ico: (categories.find(c => c.id === id) || {}).ico || '', ...x })).sort((a, b) => ordre.indexOf(a.id) - ordre.indexOf(b.id)),
    sansPrix: sansPrix.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), aVerifier: aVerifier.sort((a, b) => b.ht - a.ht),
  };
}
/* prix de la dernière facture et prix de la fiche très éloignés (×3) : sans doute un prix de boîte pour un produit compté à la pièce */
const prixEloignes = (a, b) => a > 0 && b > 0 && Math.max(a, b) / Math.min(a, b) >= 3;

/* le prix d'achat du catalogue (coutCents) est gardé TTC au taux de la fiche ; le stock, lui, est en HT */
const achatHtFiche = p => p?.coutCents > 0 ? Math.round(p.coutCents / (1 + (+p.tva || 10) / 100)) / 100 : null;

/* articles repris du catalogue avant le 2027-01-01 : prix TTC recopié tel quel dans la case HT. Corrigé seulement s'il est
   encore exactement égal au prix TTC de la fiche ; un prix tapé ou lu sur une facture n'est jamais touché. */
function corrections(articles = [], produits = []) {
  const titre = p => String(p.titre || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  const slug = new Map(produits.map(p => [p.slug, p])), nom = new Map(produits.map(p => [norm(titre(p)), p]));
  const out = [];
  for (const a of articles) {
    if (a.origine !== 'catalogue' || !(a.prixHt > 0) || a.prixMajLe) continue;
    const p = slug.get(a.produits?.[0]?.slug) || nom.get(norm(a.nom || ''));
    if (p?.coutCents > 0 && Math.round(a.prixHt * 100) === p.coutCents) out.push({ id: a.id, nom: a.nom, avant: a.prixHt, apres: achatHtFiche(p) });
  }
  return out.filter(x => x.apres > 0 && x.apres !== x.avant);
}

module.exports = { tvaAchat, valeurStock, prixEloignes, achatHtFiche, corrections };
