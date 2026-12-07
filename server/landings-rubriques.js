'use strict';
/* Coffrets et plateaux à partager, Animations salées, Animations sucrées & desserts en pages d'arrivée Google Ads
   (Jean-Luc, 2026-12-05). Une seule fois (_migr/landingsRubriques1) :
   - la rubrique Coffrets & plateaux s'appelle « Coffrets et plateaux à partager » (adresse /coffrets-plateaux gardée),
     son titre Google suit, et la bulle de recherche de l'accueil « Coffrets à partager » prend le même nom ;
   - chaque page reçoit un grand bandeau photo (vraie photo Pexels, 2600 px, sans texte ni logo), seulement si aucun
     bandeau n'a été choisi au back-office. Sources : data/credits-photos-univers.md. */
const D = '/site/c/bandeaux-lp/';
const NOM = 'Coffrets et plateaux à partager';
const BANDEAUX = {
  'coffrets-plateaux': D + 'coffrets-plateaux-partager.webp',
  'animations-salees': D + 'animations-salees-flambe.webp',
  douceurs: D + 'animations-sucrees-mignardises.webp',
};
/* Petits-déjeuners en page d'arrivée (Jean-Luc, 2026-12-07) : bandeau Pexels 27083015 (homme en costume, tasse à la main,
   devant un petit-déjeuner), posé une fois (_migr/landingPdj1) seulement si aucun bandeau n'a été choisi au back-office. */
const BANDEAU_PDJ = D + 'petits-dejeuners-cafe.webp';
async function initPdj(store) {
  if (await store.get('_migr/landingPdj1')) return;
  const r = await store.get('rubriques/petits-dejeuners');
  if (r && !r.bandeauPhoto && !r.bandeauVideo) await store.set('rubriques/petits-dejeuners', { ...r, bandeauPhoto: BANDEAU_PDJ });
  await store.set('_migr/landingPdj1', { at: new Date().toISOString() });
}
async function init(store) {
  await initPdj(store);
  if (await store.get('_migr/landingsRubriques1')) return;
  for (const [slug, photo] of Object.entries(BANDEAUX)) {
    const r = await store.get('rubriques/' + slug);
    if (!r) continue;
    const maj = { ...r };
    if (!r.bandeauPhoto && !r.bandeauVideo) maj.bandeauPhoto = photo;
    if (slug === 'coffrets-plateaux') {
      if (/^coffrets\s*(&|et)\s*plateaux$/i.test(String(r.nom || '').trim())) maj.nom = NOM;
      if (!r.seoTitre || /^Coffrets et plateaux traiteur \| Magnolia Traiteur$/.test(r.seoTitre)) {
        maj.seoTitre = 'Coffrets et plateaux à partager | Magnolia Traiteur';
        if (r.seoAuto) maj.seoAuto = { ...r.seoAuto, titre: maj.seoTitre };
      }
    }
    await store.set('rubriques/' + slug, maj);
  }
  const R = await store.get('site/reglages');
  const sg = R?.accueil?.suggestions;
  if (Array.isArray(sg) && sg.some(x => x && x.lien === '/coffrets-plateaux' && /^coffrets à partager$/i.test(String(x.label || '').trim()))) {
    await store.set('site/reglages', { ...R, accueil: { ...R.accueil, suggestions: sg.map(x => x && x.lien === '/coffrets-plateaux' && /^coffrets à partager$/i.test(String(x.label || '').trim()) ? { ...x, label: NOM } : x) } });
  }
  await store.set('_migr/landingsRubriques1', { at: new Date().toISOString() });
}
module.exports = { init, BANDEAUX, NOM, BANDEAU_PDJ };
