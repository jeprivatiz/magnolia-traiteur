'use strict';
/* Textes des packs traiteur (Jean-Luc, 2026-12-05), dans le cadre « Pack traiteur » des fiches (réglage tarifs.packs)
   et sur les fiches produit des packs :
   - Petit pack éco-responsable : « supprime matériel de buffet, on ne sait pas ce que ça veut dire »
     → « Verre éco-responsable, assiette biodégradable, couvert en bois et serviette. »
   - Grand pack vaisselle en dur : plus de tables traiteur / nappages / présentation, pas de serviettes en tissu
     → « Décoration florale, verres en verre, assiettes en porcelaine, couverts en inox et serviette tissée 3 plis. »
   Une fois. */
const PACKS = [
  { id: 'petit', slug: 'petit-pack-traiteur-eco-responsable',
    ancien: /Matériel de buffet, verres éco-responsables, assiettes biodégradables, couverts en bois et serviettes\./g,
    texte: 'Verre éco-responsable, assiette biodégradable, couvert en bois et serviette.',
    seo: 'Petit Pack Traiteur éco-responsable : verre, assiette biodégradable, couvert en bois et serviette. 4,50 € TTC par personne, dès 6 personnes.' },
  { id: 'grand', slug: 'grand-pack-traiteur-vaisselle-en-dur',
    ancien: /Tables traiteur, nappages, présentation, verres en verre, assiettes en porcelaine, couverts en inox et serviettes en tissu\./g,
    texte: 'Décoration florale, verres en verre, assiettes en porcelaine, couverts en inox et serviette tissée 3 plis.',
    seo: 'Grand Pack Traiteur vaisselle en dur : décoration florale, verres, porcelaine, couverts inox, serviette 3 plis. 6,60 € TTC par personne.' },
];

async function textePackEco(store) {
  if (await store.get('_migr/packTextes2')) return false;
  const now = new Date().toISOString();
  const R = await store.get('site/reglages');
  if (R?.tarifs?.packs) await store.set('site/reglages', { ...R, tarifs: { ...R.tarifs, packs: R.tarifs.packs.map(p => {
    const P = PACKS.find(x => x.id === p.id); return P ? { ...p, detail: String(p.detail || '').replace(P.ancien, P.texte) } : p;
  }) } });
  for (const P of PACKS) {
    const p = await store.get('produits/' + P.slug); if (!p) continue;
    const fix = t => typeof t === 'string' ? t.replace(P.ancien, P.texte) : t;
    const vieux = t => /matériel de buffet|tables traiteur|nappages|en tissu/i.test(t || '');
    await store.set('produits/' + P.slug, { ...p, extrait: fix(p.extrait), description: (p.description || []).map(fix),
      sousPhoto: Array.isArray(p.sousPhoto) ? p.sousPhoto.map(fix) : p.sousPhoto,
      seoDescription: vieux(p.seoDescription) ? P.seo : p.seoDescription,
      ...(p.seoAuto && vieux(p.seoAuto.description) ? { seoAuto: { ...p.seoAuto, description: P.seo } } : {}),
      updatedAt: now });
  }
  await store.set('_migr/packTextes2', { at: now });
  return true;
}
module.exports = { textePackEco };
