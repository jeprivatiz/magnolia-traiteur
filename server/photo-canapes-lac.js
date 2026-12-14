'use strict';
/* Cocktail 14 pièces (Jean-Luc, 2026-12-14) : la photo Pexels 36933442 (canapés sur planches en bois) « fait trop IA ».
   Elle est remplacée en photo principale par SA photo (canapés sur un buffet, lac en fond) et retirée de TOUT le site :
   galeries des fiches (remplacée à la même place, doublons retirés), blog, pages, réglages, médiathèque. Une fois. */
const NEUF = '/site/c/cocktail7-photos/canapes-buffet-lac.webp';
const ALT = 'Canapés de réception sur un buffet en plein air, au bord d’un lac';
const VIEUX = /https:\/\/images\.pexels\.com\/photos\/36933442\/[^"'\s)\\]*/g;
const ID = '36933442';
const COCKTAIL_14 = 'cocktail-14-pieces';

const estVieux = x => String(x?.src || x || '').includes('pexels-photo-' + ID);

function nettoyer(path, d) {
  let x = d;
  if (Array.isArray(x.photos)) x = { ...x, photos: x.photos.map(p => estVieux(p) ? (typeof p === 'string' ? NEUF : { ...p, src: NEUF, alt: ALT }) : p) };
  let txt = JSON.stringify(x);
  if (txt.includes(ID)) txt = txt.replace(VIEUX, NEUF);
  x = JSON.parse(txt);
  if (path === 'site/medias' && x.noms) for (const k of Object.keys(x.noms)) if (k.includes(ID)) delete x.noms[k];
  if (path === 'produits/' + COCKTAIL_14) {
    x.photos = [{ src: NEUF, alt: ALT }, ...(x.photos || []).filter(p => (p?.src || p) !== NEUF)];
  }
  if (Array.isArray(x.photos)) { const vus = new Set(); x.photos = x.photos.filter(p => { const k = p?.src || p; if (vus.has(k)) return false; vus.add(k); return true; }); }
  return x;
}

async function photoCanapesLac(store) {
  if (await store.get('_migr/canapesLac1')) return false;
  let n = 0;
  const aFaire = [];
  for await (const [path, d] of store.tout()) {
    if (!d || path.startsWith('_migr/')) continue;
    if (path === 'produits/' + COCKTAIL_14 || JSON.stringify(d).includes(ID)) aFaire.push([path, d]);
  }
  for (const [path, d] of aFaire) {
    const x = nettoyer(path, d);
    if (path.startsWith('produits/')) x.updatedAt = new Date().toISOString();
    await store.set(path, x); n++;
  }
  await store.set('_migr/canapesLac1', { at: new Date().toISOString(), n, docs: aFaire.map(a => a[0]).slice(0, 200) });
  return n > 0;
}

module.exports = { NEUF, ALT, COCKTAIL_14, nettoyer, photoCanapesLac };
