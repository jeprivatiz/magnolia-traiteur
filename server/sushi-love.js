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

/* Plateau de sushis gourmet en assortiment (Jean-Luc, 2026-12-05) : passe à 39 pièces, sa composition en puces sous la photo
   et dans le cadre Composition ; « 38 pièces » corrigé dans les textes de la fiche. Back-office seulement : fournisseur
   principal Auchan, nom chez lui « Plateau de sushi gourmet ». L'adresse de la fiche (…-38-pieces) ne change pas. Une fois (_migr/sushiGourmet1). */
const GOURMET = 'plateau-japonais-38-pieces';
const COMPO_GOURMET = [
  '4 sushis saumon',
  '3 sushis crevette',
  '4 californias végétariens oignons frits',
  '4 makis avocat',
  '4 makis fromage ciboulette',
  '4 makis thon cuit mayonnaise shichimi',
  '8 californias thon cuit mayonnaise',
  '4 makis concombre',
  '4 californias surimi oignons frits',
];
const SOUS_PHOTO_GOURMET = ['**Dans le plateau (39 pièces) :**', ...COMPO_GOURMET.map(x => '- ' + x)];
const en39 = v => typeof v === 'string' ? v.replace(/\b38 pièces\b/g, '39 pièces') : Array.isArray(v) ? v.map(en39) : v;

async function sushiGourmet(store) {
  if (await store.get('_migr/sushiGourmet1')) return false;
  const p = await store.get('produits/' + GOURMET);
  if (p) {
    const autres = (Array.isArray(p.fournisseurs) ? p.fournisseurs : []).filter(x => String(x).trim().toLowerCase() !== 'auchan');
    const comp = { titre: 'Composition (39 pièces)', items: COMPO_GOURMET.slice() };
    const sections = (p.sections || []).map(s => (/^Composition/i.test(s.titre || '') ? { ...s, ...comp } : s));
    await store.set('produits/' + GOURMET, {
      ...p, extrait: en39(p.extrait), description: en39(p.description), seoTitre: en39(p.seoTitre), seoDescription: en39(p.seoDescription),
      contenuPortion: en39(p.contenuPortion),
      sousPhoto: SOUS_PHOTO_GOURMET.slice(), sousPhotoAuto: false,
      sections: sections.some(s => /^Composition/i.test(s.titre || '')) ? sections : [comp, ...sections],
      fournisseurs: ['Auchan', ...autres], fournisseur: undefined, nomFournisseur: 'Plateau de sushi gourmet', updatedAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/sushiGourmet1', { at: new Date().toISOString(), fiche: !!p });
  return !!p;
}

/* Photo du plateau californias & makis (Jean-Luc, 2026-12-05) : la sienne (plateau blanc sur table en bois) remplace la
   photo principale ; les autres photos de la galerie restent. Une fois (_migr/sushiLovePhoto1). */
const PHOTO = { src: '/site/sushis/plateau-californias-makis-40-v2.webp', alt: 'Plateau californias et makis : sushis saumon et thon, rolls, cristal et californias aux oignons frits' };
async function photoSushiLove(store) {
  if (await store.get('_migr/sushiLovePhoto1')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const autres = (p.photos || []).slice(1).filter(ph => ph?.src !== PHOTO.src);
    await store.set('produits/' + SLUG, { ...p, photos: [{ ...PHOTO }, ...autres], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/sushiLovePhoto1', { at: new Date().toISOString(), fiche: !!p });
  return !!p;
}

/* Photo du plateau de sushis gourmet (Jean-Luc, 2026-12-05) : la sienne (plateau blanc sur une table de cocktail, flûtes de
   champagne) remplace la photo principale ; le reste de la galerie est gardé. Une fois (_migr/sushiGourmetPhoto1). */
const PHOTO_GOURMET = { src: '/site/sushis/plateau-gourmet-39.webp', alt: 'Plateau de sushis gourmet sur une table de cocktail : nigiris saumon, thon et crevette, makis et californias aux oignons frits' };
async function photoSushiGourmet(store) {
  if (await store.get('_migr/sushiGourmetPhoto1')) return false;
  const p = await store.get('produits/' + GOURMET);
  if (p) {
    const autres = (p.photos || []).slice(1).filter(ph => ph?.src !== PHOTO_GOURMET.src);
    await store.set('produits/' + GOURMET, { ...p, photos: [{ ...PHOTO_GOURMET }, ...autres], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/sushiGourmetPhoto1', { at: new Date().toISOString(), fiche: !!p });
  return !!p;
}

module.exports = { photoSushiGourmet, PHOTO_GOURMET, photoSushiLove, PHOTO, sushiLove, sushiGourmet, SLUG, COMPO, SOUS_PHOTO, GOURMET, COMPO_GOURMET };
