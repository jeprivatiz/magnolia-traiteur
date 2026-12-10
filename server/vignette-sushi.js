'use strict';
/* Jean-Luc (2026-12-10, 17 h) : la vignette « Coffrets et plateaux à partager » prend la photo du plateau sushi avec le soja
   au milieu (celle de la fiche plateau-sushi-assortiment-95-pieces), recadrée en portrait, à la place de la vidéo « coffrets », et s'anime
   (classe kb-sushi dans univers(), server/views.js). Une seule fois ; ensuite la photo se change au back-office. */
const PHOTO = '/site/c/coffrets/plateau-sushi-vignette.webp';
async function vignetteSushi(store) {
  if (await store.get('_migr/vignetteSushi1')) return false;
  const r = await store.get('rubriques/coffrets-plateaux');
  if (r) await store.set('rubriques/coffrets-plateaux', { ...r, photoAccueilAvantSushi: r.photoAccueil || '', photoAccueil: PHOTO });
  await store.set('_migr/vignetteSushi1', { at: new Date().toISOString() });
  return !!r;
}
module.exports = { PHOTO, vignetteSushi };
