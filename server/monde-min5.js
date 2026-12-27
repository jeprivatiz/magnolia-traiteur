'use strict';
/* Spécialités du monde : minimum 5 personnes au lieu de 10 (Jean-Luc, 2026-12-27 ; déjà fait pour l'apéro créole le 2026-12-05).
   Les entrées et plats à l'unité étaient déjà à 5 ou moins : seules les formules « par personne » restaient à 10.
   Ne changent pas : la carte française et les cocktails, Paëlla et Couscous (6 personnes), la vaisselle, et toute fiche dont
   le minimum n'est pas 10 (réglé à la main au back-office). Les textes de la fiche qui annoncent « 10 personnes » suivent.
   Les choix (groupes, listes) ne sont pas touchés : « Plateau de charcuterie : 10 personnes minimum » décrit la taille du plateau.
   Une fois (_migr/mondeMin5) ; modifiable ensuite dans le Catalogue. */
const SPECIALITES = ['buffet-antillais', 'buffet-africain', 'buffet-libanais', 'buffet-chinois', 'buffet-indien', 'buffet-italien', 'specialites-japonaises', 'specialites-nepalaises'];
const MIN = 5;

/* « 10 personnes », « dès 10, » et « Minimum de 10 pièces par variété » ; jamais « 10 pièces par personne » (composition) */
const texte = v => typeof v === 'string'
  ? v.replace(/\b10(?=\s(?:personnes|convives|invités)\b)/g, MIN)
    .replace(/\b(dès|à partir de)(\s)10(?=\s*(?:[,.;]|$))/gi, `$1$2${MIN}`)
    .replace(/(minimum de\s)10(?=\spièces par variété)/gi, `$1${MIN}`)
  : Array.isArray(v) ? v.map(texte) : v;

const concerne = p => !!p && SPECIALITES.includes(p.sous) && p.unite === 'personne' && +p.min === 10 && !/^grand-pack-traiteur/.test(p.slug || '');

function passerA5(p) {
  const q = { ...p, min: MIN };
  for (const k of ['minimumTexte', 'extrait', 'description', 'sousPhoto', 'details', 'seoTitre', 'seoDescription']) if (p[k] != null) q[k] = texte(p[k]);
  if (Array.isArray(p.sections)) q.sections = p.sections.map(s => ({ ...s, note: texte(s.note), apres: texte(s.apres), paragraphes: texte(s.paragraphes) }));
  for (const k of ['seoAuto', 'sousPhotoAuto']) if (p[k] && typeof p[k] === 'object') q[k] = Object.fromEntries(Object.entries(p[k]).map(([c, v]) => [c, texte(v)]));
  return q;
}

async function mondeMin5(store) {
  if (await store.get('_migr/mondeMin5')) return false;
  const at = new Date().toISOString(), faits = [];
  for (const { id, data: p } of await store.list('produits')) {
    if (!concerne(p)) continue;
    await store.set('produits/' + id, { ...passerA5(p), updatedAt: at });
    faits.push(id);
  }
  await store.set('_migr/mondeMin5', { at, faits });
  return true;
}

module.exports = { mondeMin5, passerA5, concerne, texte, SPECIALITES, MIN };
