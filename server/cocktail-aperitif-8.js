'use strict';
/* Petit Cocktail Apéritif 8 pièces (Jean-Luc, 2026-12-18) : « un client me demande un cocktail français 8 pièces ;
   le prix = prix du 7 pièces ÷ 7 × 8, avec les photos du 7 pièces, mais marqué 8 pièces », puis « trouve aussi des photos
   par rapport à la description du produit, qu'on n'a pas sur le 7 pièces, en complément des autres ».
   La fiche est copiée de la fiche EN LIGNE du 7 pièces (petit-cocktail-aperitif) au démarrage : mêmes textes, mêmes
   allergènes, mêmes photos ; « 7 » devient « 8 » dans les textes ; prix de vente et prix d'achat × 8/7.
   Photos ajoutées (vraies photos déjà sur le site, sans texte ni logo) : mini-wraps, mini-clubs, brochettes tomate-mozzarella,
   trois pièces décrites dans la composition. Pas de numéro d'ordre : la rubrique se range par prix.
   Une fiche déjà présente n'est jamais réécrite. Une seule fois (_migr/cocktailAperitif8). */

const SOURCE = 'petit-cocktail-aperitif';
const SLUG = 'petit-cocktail-aperitif-8-pieces';
const NOM = 'Petit Cocktail Apéritif 8 pièces';
const PHOTOS_EN_PLUS = [
  { src: '/site/c/coffrets/plateau-mini-wraps.webp', alt: 'Mini-wraps garnis sur planche en bois' },
  { src: '/site/c/coffrets/mini-clubs-buffet-olives-vertes.webp', alt: 'Mini-clubs sandwichs piqués d’olives vertes' },
  { src: '/site/c/brochure/brochettes-tomate-mozzarella.webp', alt: 'Mini-brochettes de tomate et billes de mozzarella sur un buffet' },
];

const huit = s => typeof s === 'string' ? s.replace(/\b7(\s*)(pièces|PIÈCES|pieces|PIECES)/g, '8$1$2') : s;
const huitTout = v => Array.isArray(v) ? v.map(huitTout) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, huitTout(x)])) : huit(v);
const x87 = c => (c == null || c === '') ? c : Math.round(Number(c) * 8 / 7);

function fiche8(p7, now) {
  const f = huitTout(JSON.parse(JSON.stringify(p7)));
  const deja = new Set((f.photos || []).map(x => x?.src));
  Object.assign(f, {
    id: SLUG, slug: SLUG, titre: NOM,
    prixCents: x87(p7.prixCents), coutCents: x87(p7.coutCents),
    photos: [...(f.photos || []).map(x => ({ ...x, alt: x.alt === p7.titre ? NOM : x.alt })), ...PHOTOS_EN_PLUS.filter(x => !deja.has(x.src)).map(x => ({ ...x }))],
    seoTitre: 'Petit Cocktail Apéritif 8 pièces | Magnolia Traiteur',
    seoDescription: 'Petit Cocktail Apéritif : une formule conviviale de 8 pièces salées, dès 10 personnes. Livraison 7 j/7 en Île-de-France.',
    seoAuto: null, ordres: {}, creeLe: now, createdAt: now, updatedAt: now, statut: 'visible',
  });
  delete f.ordre; delete f.page;
  return f;
}

async function creerCocktailAperitif8(store) {
  if (await store.get('_migr/cocktailAperitif8')) return false;
  const now = new Date().toISOString();
  const p7 = await store.get('produits/' + SOURCE);
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (p7 && p7.prixCents != null && !avant) {
    await store.set('produits/' + SLUG, fiche8(p7, now));
    cree = true;
  }
  await store.set('_migr/cocktailAperitif8', { at: now, cree, prix7: p7?.prixCents ?? null });
  return cree;
}

module.exports = { creerCocktailAperitif8, fiche8, SLUG };
