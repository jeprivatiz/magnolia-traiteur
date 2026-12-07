'use strict';
/* Vraies photos dans les fiches antillaises (Jean-Luc, 2026-12-07 : « Oui » pour remplacer les photos de plats sur fond blanc qui
   font IA ; « je préfère une photo moche mais vraie qu'une photo IA »). Les anciennes images des dossiers antilles-site, antilles-unit
   (produit-N) et africain-boutique (assiettes parfaites venues de l'ancien site) sont remplacées PARTOUT (photos, choix des formules,
   diaporamas, rubriques, blog) par de vraies photos libres (Pexels, Wikimedia Commons), sources dans data/credits-photos-antillaises.md.
   Ses propres photos (antilles-menus, *-client, colombo, équipe, coffrets, corbeilles, boudin à la crevette, toasts) ne bougent pas.
   Une fois (_migr/antillaisPhotosReelles1). */
const V = '/site/c/antilles-vraies/';
const REMPLACE = [
  ['/site/c/africain-boutique/barquette-dacras-antillais-1.webp.webp', 'accras-morue'],
  ['/site/c/africain-boutique/acras-de-legumes-antillais-10g-a-lunite-1.webp.webp', 'accras-legumes'],
  ['/site/c/africain-boutique/samoussas-au-boeuf-1.webp.webp', 'samoussas-boeuf'],
  ['/site/c/africain-boutique/samoussas-au-poulet-4-pieces-par-personne-1.webp.webp', 'samoussas-poulet'],
  ['/site/c/materiel/samoussas-legumes.webp', 'samoussas-legumes'],
  ['/site/c/africain-boutique/salade-composee-200g-1.webp.webp', 'salade-composee'],
  ['/site/c/africain-boutique/avocat-aux-crevettes-200g-1.webp.webp', 'avocat-crevettes'],
  ['/site/c/antilles-unit/produit-2.webp.webp', 'assiette-creole'],
  ['/site/c/antilles-site/boudin-antillais-40g-1-20261101.webp.webp', 'boudin-creole'],
  ['/site/c/antilles-unit/produit-3.webp.webp', 'boudin-creole'],
  ['/site/c/antilles-unit/produit-4.webp.webp', 'bokit-morue'],
  ['/site/c/antilles-unit/produit-5.webp.webp', 'petit-assortiment'],
  ['/site/c/antilles-unit/produit-8.webp.webp', 'crabe-farci'],
  ['/site/c/antilles-unit/produit-10.webp.webp', 'boudin-morue'],
  ['/site/c/antilles-unit/produit-11.webp.webp', 'boudin-crabe'],
  ['/site/c/antilles-unit/produit-14.webp.webp', 'chiquetaille-morue'],
  ['/site/c/antilles-unit/produit-16.webp.webp', 'pate-morue'],
  ['/site/c/antilles-unit/produit-17.webp.webp', 'pate-boeuf'],
  ['/site/c/antilles-unit/produit-18.webp.webp', 'pate-porc'],
  ['/site/c/antilles-unit/produit-19.webp.webp', 'grand-assortiment'],
  ['/site/c/antilles-unit/produit-24.webp.webp', 'bokit-boeuf'],
  ['/site/c/antilles-unit/produit-25.webp.webp', 'bokit-poulet'],
  ['/site/c/antilles-unit/produit-26.webp.webp', 'feroce-avocat'],
  ['/site/c/antilles-unit/produit-27.webp.webp', 'chiquetaille-poulet'],
  ['/site/c/antilles-unit/produit-29.webp.webp', 'achards'],
  ['/site/c/africain-boutique/colombo-de-cabri-1.webp.webp', 'curry-agneau'],
  ['/site/c/antilles-site/colombo-de-poulet-1-20261101.webp.webp', 'colombo-poulet'],
  ['/site/c/antilles-site/colombo-de-porc-1-20261101.webp.webp', 'colombo-porc'],
  ['/site/c/antilles-site/colombo-de-porc-2-20261101.webp.webp', 'colombo-porc'],
  ['/site/c/antilles-site/coq-roussi-1-20261101.webp.webp', 'coq-roussi'],
  ['/site/c/antilles-site/cuisse-de-poulet-grille-antillais-1-20261101.webp.webp', 'poulet-grille'],
  ['/site/c/antilles-site/cuisse-de-poulet-boucane-1-20261101.webp.webp', 'poulet-boucane'],
  ['/site/c/antilles-site/colombo-de-cabri-minimum-de-commande-5-parts-300g-la-part-1-20261101.webp.webp', 'colombo-cabri'],
  ['/site/c/antilles-site/colombo-de-cabri-1-20261101.webp.webp', 'colombo-cabri'],
  ['/site/c/antilles-site/colombo-de-cabri-2-20261101.webp.webp', 'colombo-cabri-2'],
  ['/site/c/antilles-site/vivaneau-a-la-creme-de-curcuma-250g-la-part-1-20261101.webp.webp', 'vivaneau-curcuma'],
  ['/site/c/antilles-site/vivaneau-au-court-bouillon-250g-la-part-1-20261101.webp.webp', 'vivaneau-court-bouillon'],
  ['/site/c/antilles-site/fricasse-de-chatrou-250g-la-part-1-20261101.webp.webp', 'chatrou'],
  ['/site/c/antilles-site/fricasse-de-chatrou-250g-la-part-2-20261101.webp.webp', 'chatrou'],
  ['/site/c/africain-boutique/riz-aux-legumes-1.webp.webp', 'riz-legumes'],
  ['/site/c/antilles-site/riz-aux-legumes-1-20261101.webp.webp', 'riz-legumes'],
  ['/site/c/antilles-site/riz-blanc-200g-pers-1-20261101.webp.webp', 'riz-blanc'],
  ['/site/c/antilles-site/gratin-de-bananes-plantin-250g-la-part-1-20261101.webp.webp', 'gratin-bananes'],
  ['/site/c/antilles-site/gratin-de-patates-douces-250g-la-part-1-20261101.webp.webp', 'gratin-patates-douces'],
  ['/site/c/antilles-site/gratin-dignames-250g-la-part-1-20261101.webp.webp', 'gratin-igname'],
  ['/site/c/antilles-site/haricot-rouges-250g-la-part-1-20261101.webp.webp', 'haricots-rouges'],
  ['/site/c/antilles-site/brochettes-de-bananes-plantain-minimum-de-commande-10-brochettes-1-20261101.webp.webp', 'brochettes-banane'],
  ['/site/c/africain-boutique/salade-de-fruits-1.webp.webp', 'salade-4-fruits'],
  ['/site/c/africain-boutique/salade-de-fruits-exotiques-2-1.webp.webp', 'salade-exotique'],
  ['/site/c/antilles-site/salade-de-fruits-exotiques-1-20261101.webp.webp', 'salade-exotique'],
  ['/site/c/antilles-site/salade-de-fruits-exotiques-2-1-20261101.webp.webp', 'salade-exotique'],
  ['/site/c/africain-boutique/gateau-a-lananas-fait-maison-1.webp.webp', 'gateau-ananas'],
  ['/site/c/antilles-site/gateau-a-lananas-fait-maison-1-20261101.webp.webp', 'gateau-ananas'],
  ['/site/c/antilles-unit/produit-33.webp.webp', 'gateau-ananas'],
  ['/site/c/africain-boutique/flan-coco-la-part-1.webp.webp', 'flan-coco'],
  ['/site/c/antilles-site/flan-coco-la-part-1-20261101.webp.webp', 'flan-coco'],
  ['/site/c/antilles-unit/produit-47.webp.webp', 'flan-coco'],
  ['/site/c/africain-boutique/brochette-de-fruits-1.webp.webp', 'brochettes-fruits'],
  ['/site/c/antilles-unit/produit-35.webp.webp', 'brochettes-fruits'],
  ['/site/c/antilles-unit/produit-37.webp.webp', 'gateau-coco'],
  ['/site/c/antilles-site/sorbet-coco-antillais-fait-maison-1-20261101.webp.webp', 'sorbet-coco'],
  ['/site/c/antilles-site/sorbet-coco-antillais-fait-maison-2-20261101.webp.webp', 'sorbet-coco'],
  ['/site/c/antilles-unit/produit-38.webp.webp', 'sorbet-coco'],
  ['/site/c/antilles-unit/produit-39.webp.webp', 'sorbet-coco-2'],
  ['/site/c/antilles-site/blanc-manger-coco-la-part-1-20261101.webp.webp', 'blanc-manger'],
  ['/site/c/antilles-unit/produit-40.webp.webp', 'blanc-manger'],
  ['/site/c/antilles-unit/produit-36.webp.webp', 'salade-exotique'],
  ['/site/c/antilles-unit/produit-48.webp.webp', 'salade-4-fruits'],
  ['/site/c/antilles-site/samoussas-au-poulet-4-pieces-par-personne-1-20261101.webp.webp', 'samoussas-poulet'],
  ['/site/c/antilles-site/samoussas-legumes-4-pieces-par-personne-1-20261101.webp.webp', 'samoussas-legumes'],
  ['/site/c/antilles-site/samoussa-legumes-a-lunite-1-20261101.webp.webp', 'samoussas-legumes'],
  ['/site/c/antilles-unit/produit-6.webp.webp', 'samoussas-boeuf'],
  ['/site/c/antilles-unit/produit-7.webp.webp', 'samoussas-poulet'],
  ['/site/c/antilles-unit/produit-12.webp.webp', 'samoussas-legumes'],
  ['/site/c/antilles-unit/produit-28.webp.webp', 'samoussas-legumes'],
  ['/site/c/antilles-unit/produit-13.webp.webp', 'accras-legumes'],
  ['/site/c/antilles-unit/produit-20.webp.webp', 'salade-composee'],
  ['/site/c/antilles-unit/produit-15.webp.webp', 'avocat-crevettes'],
  ['/site/c/antilles-site/rougail-saucisses-de-la-reunion-entree-plat-pour-minimum-6-personnes-1-20261101.webp.webp', 'rougail-saucisses'],
].map(([a, b]) => [a, V + b + '.webp']);

const COLLECTIONS = ['produits', 'rubriques', 'blog', 'tarifsSpecialites'];
async function antillaisPhotosReelles(store) {
  if (await store.get('_migr/antillaisPhotosReelles1')) return false;
  const now = new Date().toISOString(); let n = 0;
  for (const col of COLLECTIONS) {
    for (const d of await store.list(col)) {
      const avant = JSON.stringify(d.data); let apres = avant;
      for (const [a, b] of REMPLACE) if (apres.includes(a)) apres = apres.split(a).join(b);
      if (apres !== avant) { await store.set(col + '/' + d.id, JSON.parse(apres)); n++; }
    }
  }
  await store.set('_migr/antillaisPhotosReelles1', { at: now, n });
  return n > 0;
}
/* Jean-Luc (2026-12-07) : pas d'accompagnement sur la photo d'un plat quand il est vendu à part (vivaneau, chatrou sans riz) ;
   brochettes de banane = vraie banane plantain dans une assiette. Colombo de poulet, poulet boucané et rougail aussi sans riz. Une fois. */
const REMPLACE2 = [
  ['vivaneau-curcuma', 'vivaneau-curcuma-2'], ['chatrou', 'chatrou-2'], ['brochettes-banane', 'banane-plantain'],
  ['colombo-poulet', 'colombo-poulet-2'], ['poulet-boucane', 'poulet-boucane-2'], ['rougail-saucisses', 'rougail-saucisses-2'],
].map(([a, b]) => [V + a + '.webp', V + b + '.webp']);
async function antillaisSansAccompagnement(store) {
  if (await store.get('_migr/antillaisSansAccompagnement1')) return false;
  let n = 0;
  for (const col of COLLECTIONS) for (const d of await store.list(col)) {
    const avant = JSON.stringify(d.data); let apres = avant;
    for (const [a, b] of REMPLACE2) apres = apres.split('"' + a + '"').join('"' + b + '"');
    if (apres !== avant) { await store.set(col + '/' + d.id, JSON.parse(apres)); n++; }
  }
  await store.set('_migr/antillaisSansAccompagnement1', { at: new Date().toISOString(), n });
  return n > 0;
}
for (const r of REMPLACE) { const x = REMPLACE2.find(([a]) => a === r[1]); if (x) r[1] = x[1]; }

/* pour les listes écrites dans le code (vignettes Instagram des pages, etc.) */
const vraie = src => (REMPLACE.find(([a]) => a === src) || [])[1] || src;

module.exports = { antillaisSansAccompagnement, antillaisPhotosReelles, vraie, REMPLACE };
