'use strict';
/* Buffets indien, chinois, africain et libanais (Jean-Luc, 2026-12-05) : plus de minimum de 5 portions ou pièces par entrée,
   plat, accompagnement ou dessert choisi dans les formules « Nos buffets ». Le client répartit librement (ex. 10 invités =
   3 + 7, ou 10 plats différents). Ces buffets viennent de restaurants partenaires, qui préparent ce qu'on leur demande.
   Le minimum de 10 personnes par buffet reste. Le buffet antillais et les produits à l'unité (min 5 sur les fiches) ne
   changent pas. Une fois (_migr/buffetsChoixLibres1) ; minParVariete reste modifiable dans le back-office. */

const SOUS = ['buffet-indien', 'buffet-chinois', 'buffet-africain', 'buffet-libanais'];

const pluriel = sg => (/[sx]$/.test(sg) ? sg : sg + 's');
/* textes qui annonçaient le minimum de 5 */
const nettoie = s => String(s)
  .replace(/Une portion par personne, avec au moins 5 portions de chaque (\S+) choisie?\. Pas de limite de choix[^.]*\./g,
    (m, sg) => `Une portion par personne, à répartir librement entre les ${pluriel(sg)} de votre choix.`)
  .replace(/(\d+) pièces par personne : choisissez vos entrées, 5 pièces minimum pour chaque entrée choisie\./g,
    '$1 pièces par personne : choisissez librement vos entrées.')
  .replace(/, à répartir entre les recettes choisies, 5 beignets minimum pour chaque recette choisie\./g,
    ', à répartir librement entre les recettes choisies.')
  .replace(/\s*Minimum ?:? 5 entrées (identiques|du même choix)( par choix| pour chaque choix)?\./g, '');

const nettoieTout = v => typeof v === 'string' ? nettoie(v)
  : Array.isArray(v) ? v.map(nettoieTout)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, nettoieTout(x)])) : v;

async function buffetsChoixLibres(store) {
  if (await store.get('_migr/buffetsChoixLibres1')) return false;
  const fiches = [];
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || !SOUS.includes(p.sous) || !/^buffet-/.test(p.slug || id) || !(p.groupes || []).some(g => g.mode === 'quantites')) continue;
    const q = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, ['id', 'slug', 'photos', 'video', 'groupes'].includes(k) ? v : nettoieTout(v)]));
    q.groupes = p.groupes.map(g => (g.mode !== 'quantites' || g.libre ? g
      : { ...g, minParVariete: 1, ...(g.aide ? { aide: nettoie(g.aide) } : {}) }));
    q.updatedAt = new Date().toISOString();
    await store.set('produits/' + id, q);
    fiches.push(id);
  }
  await store.set('_migr/buffetsChoixLibres1', { at: new Date().toISOString(), fiches });
  return true;
}

module.exports = { buffetsChoixLibres, nettoie, SOUS };
