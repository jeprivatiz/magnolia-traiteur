'use strict';
/* Plateau de charcuteries (Jean-Luc, 2026-12-08) : sa composition dans la « Description sous la photo » de la fiche
   (affichée aussi avec les plateaux à partager de la page Plateaux repas). Texte de Jean-Luc, tel quel. Une fois. */
const SLUG = 'plateau-de-charcuteries';
const SOUS_PHOTO = [
  'Ce plateau de charcuteries, composé de produits rigoureusement sélectionnés, est parfait pour un complément de buffet ou un cocktail apéritif :',
  '',
  '- 10 tranches de jambon à l’ancienne filière Label Rouge',
  '- 10 tranches de jambon cru de Parme',
  '- 10 tranches de pavé au poivre',
  '- 10 tranches de rôti de porc supérieur',
  '- 10 tranches de mousse de canard au porto',
  '- 10 tranches de coppa filière Label Rouge',
  '- 10 tranches de rôti de bœuf cuit',
  '',
  'Décoration légumes et condiments.',
];
async function composition(store) {
  if (await store.get('_migr/plateauCharcuteries1')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) await store.set('produits/' + SLUG, { ...p, sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false, sousPhotoAvant: p.sousPhoto ?? null, updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauCharcuteries1', { at: new Date().toISOString() });
  return !!p;
}
module.exports = { SLUG, SOUS_PHOTO, composition };

/* Plateau de la semaine (plateau-repas-du-jour) : 23 € TTC, prix d'achat 11 € TTC (Jean-Luc, 2026-12-08). Une fois. */
async function prixSemaine23(store) {
  if (await store.get('_migr/plateauSemaine23')) return false;
  const id = 'plateau-repas-du-jour', p = await store.get('produits/' + id);
  if (p) await store.set('produits/' + id, { ...p, prixCents: 2300, coutCents: 1100, prixAvant: { prixCents: p.prixCents, coutCents: p.coutCents ?? null }, updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauSemaine23', { at: new Date().toISOString() });
  return !!p;
}
module.exports.prixSemaine23 = prixSemaine23;
