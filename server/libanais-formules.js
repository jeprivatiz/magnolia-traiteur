'use strict';
/* Un nom pour chacun des 5 buffets libanais (Jean-Luc, 2026-12-05, « il faut un nom pour chaque buffet ») : même principe que
   l'antillais (Escale / Festin créole), le chinois et l'indien. Noms choisis directement par Claude, d'après des villes et
   symboles du Liban, du plus simple au plus complet. La formule reste écrite dessous, plus petit (FORMULE_RE de util.js,
   site.js et admin.js accepte ces noms). Adresses gardées. Textes Google automatiques refaits avec le nouveau nom
   (un texte tapé à la main n'est pas touché). Une fois (_migr/libanaisNoms1) ; modifiable ensuite dans le Catalogue. */
const NOMS = [
  ['buffet-libanais-8-mezzes-au-choix', 'Mezzés de Beyrouth — 8 mezzés au choix'],
  ['buffet-libanais-6-mezzes-1-plat', 'Escapade à Zahlé — 6 mezzés + 1 plat'],
  ['buffet-libanais-6-mezzes-1-plat-1-dessert', 'Jardins de Saïda — 6 mezzés + 1 plat + 1 dessert'],
  ['buffet-libanais-8-mezzes-1-plat', 'Table du Cèdre — 8 mezzés + 1 plat'],
  ['buffet-libanais-8-mezzes-1-plat-1-dessert', 'Splendeurs de Baalbek — 8 mezzés + 1 plat + 1 dessert'],
];
async function renommerBuffetsLibanais(store) {
  if (await store.get('_migr/libanaisNoms1')) return false;
  const SEO = require('./seo'), now = new Date().toISOString();
  for (const [slug, titre] of NOMS) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const q = { ...p, titre, updatedAt: now };
    const a = p.seoAuto || {};
    const tAuto = !p.seoTitre || p.seoTitre === a.titre, dAuto = !p.seoDescription || p.seoDescription === a.description;
    if (tAuto) q.seoTitre = ''; if (dAuto) q.seoDescription = '';
    if (tAuto || dAuto) { delete q.seoAuto; SEO.remplirProduit(q, { extraitsCommuns: new Set() }); }
    await store.set('produits/' + slug, q);
  }
  await store.set('_migr/libanaisNoms1', { at: now, noms: NOMS });
  return true;
}

module.exports = { renommerBuffetsLibanais, NOMS };
