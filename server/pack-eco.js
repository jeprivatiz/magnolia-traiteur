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
    seo: 'Petit Pack Traiteur éco-responsable : verre, assiette biodégradable, couvert en bois et serviette. 2,90 € TTC par personne, dès 6 personnes.' },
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

/* Prix du Petit pack traiteur éco-responsable (Jean-Luc, 2026-12-08) : 2,90 € TTC par personne (au lieu de 4,50 €),
   prix d'achat 1,50 € (stocké TTC comme les autres prix d'achat). Réglage « Tarifs communs » (tarifs.packs, utilisé par
   les devis, le devis automatique et les fiches) + fiche produit et ses textes. Une fois ; modifiable ensuite au back-office. */
const PETIT_PRIX = 290, PETIT_ACHAT = 150;
async function prixPetitPack(store) {
  if (await store.get('_migr/petitPack290')) return false;
  const now = new Date().toISOString();
  const R = await store.get('site/reglages');
  if (R?.tarifs?.packs) await store.set('site/reglages', { ...R, tarifs: { ...R.tarifs, packs: R.tarifs.packs.map(p =>
    p.id === 'petit' ? { ...p, prixCents: PETIT_PRIX, coutCents: PETIT_ACHAT } : p) } });
  const slug = PACKS[0].slug, p = await store.get('produits/' + slug);
  if (p) {
    const fix = t => typeof t === 'string' ? t.replace(/4,50\s*€/g, '2,90 €') : t;
    const fixA = a => Array.isArray(a) ? a.map(fix) : fix(a);
    await store.set('produits/' + slug, { ...p, prixCents: PETIT_PRIX, coutCents: PETIT_ACHAT,
      ...(p.prixTexte ? { prixTexte: fix(p.prixTexte) } : {}), extrait: fix(p.extrait), description: fixA(p.description || []),
      sousPhoto: fixA(p.sousPhoto), seoDescription: fix(p.seoDescription), seoTitre: fix(p.seoTitre),
      ...(p.seoAuto ? { seoAuto: { ...p.seoAuto, description: fix(p.seoAuto.description), titre: fix(p.seoAuto.titre) } } : {}),
      updatedAt: now });
  }
  await store.set('_migr/petitPack290', { at: now });
  return true;
}
module.exports = { textePackEco, prixPetitPack, PETIT_PRIX, PETIT_ACHAT };
