'use strict';
/* Plateau californias & makis en assortiment (Jean-Luc, 2026-12-05) : sa vraie composition (40 pièces), en liste à puces
   sous la photo (« Description sous le prix ») et dans le cadre Composition de la fiche. En back-office seulement :
   fournisseur principal Auchan, nom du produit chez lui « Sushi Love » (champ nomFournisseur, jamais montré au client :
   ni sur le site, ni sur les devis). Une fois (_migr/sushiLove1) ; tout reste modifiable dans la fiche. */

const SLUG = 'plateau-californias-et-makis-40-pieces';
const COMPO = [
  '4 sushis saumon',
  '4 sushis thon',
  '8 rolls saumon',
  '4 makis saumon',
  '8 cristal saumon',
  '4 cristal thon cuit mayonnaise',
  '8 californias thon cuit mayonnaise et oignons frits',
];
const SOUS_PHOTO = ['**Dans le plateau (40 pièces) :**', ...COMPO.map(x => '- ' + x)];

async function sushiLove(store) {
  if (await store.get('_migr/sushiLove1')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const autres = (Array.isArray(p.fournisseurs) ? p.fournisseurs : []).filter(x => String(x).trim().toLowerCase() !== 'auchan');
    const sections = (p.sections || []).map(s => (/^Composition/i.test(s.titre || '') ? { ...s, titre: 'Composition (40 pièces)', items: COMPO.slice() } : s));
    await store.set('produits/' + SLUG, {
      ...p, sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
      sections: sections.some(s => /^Composition/i.test(s.titre || '')) ? sections : [{ titre: 'Composition (40 pièces)', items: COMPO.slice() }, ...sections],
      fournisseurs: ['Auchan', ...autres], fournisseur: undefined, nomFournisseur: 'Sushi Love', updatedAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/sushiLove1', { at: new Date().toISOString(), fiche: !!p });
  return !!p;
}

module.exports = { sushiLove, SLUG, COMPO, SOUS_PHOTO };
