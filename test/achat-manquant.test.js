'use strict';
/* Prix d'achat manquant tapé depuis le point d'exclamation rouge de la marge (Jean-Luc, 2026-12-08). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { appliquer, softsAchat } = require('../server/achat-manquant');
const { marge } = require('../server/devis');

const fauxStore = init => {
  const m = new Map(Object.entries(JSON.parse(JSON.stringify(init))));
  return { m, async get(k) { return m.get(k) ?? null; }, async set(k, v) { m.set(k, v); },
    async list(c) { return [...m].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })); } };
};
const BOISSON = { id: 'boisson', libre: true, mode: 'quantites', options: [{ id: 'jus-d-orange-canette', label: 'Jus d’orange (canette)', supCents: 150 }, { id: 'biere-asahi', label: 'Bière', supCents: 200, coutCents: 150 }] };
const base = () => ({
  'produits/plateau-a': { slug: 'plateau-a', titre: 'Plateau A', prixCents: 2000, coutCents: 900, tva: 10, groupes: [BOISSON] },
  'produits/plateau-b': { slug: 'plateau-b', titre: 'Plateau B', prixCents: 2200, coutCents: 1000, tva: 10, groupes: [BOISSON] },
  'produits/huitres': { slug: 'huitres', titre: 'Huîtres', prixCents: 3000, tva: 10 },
  'devis/d1': { id: 'd1', numero: 'D-2026-0023', lignes: [
    { designation: 'Plateau A', produit: 'plateau-a', qte: 2, puCents: 2000, coutCents: 900, tva: 10 },
    { designation: 'Supplément jus d’orange (canette)', supplement: 'jus-d-orange-canette', qte: 2, puCents: 150, coutCents: null, tva: 10 },
    { designation: 'Décoration florale', qte: 1, puCents: 5000, tva: 20 }] },
});

test('supplément : prix d’achat posé sur l’option de toutes les fiches + lignes des devis, marge complète', async () => {
  const s = fauxStore(base());
  const r = await appliquer(s, { option: 'jus-d-orange-canette', produit: 'plateau-a', nom: 'Supplément jus d’orange (canette)', achatHt: '0,55' });
  assert.equal(r.ok, true); assert.equal(r.fiches, 2); assert.equal(r.lignes, 1);
  for (const k of ['produits/plateau-a', 'produits/plateau-b']) {
    const o = s.m.get(k).groupes[0].options; assert.equal(o[0].coutCents, 61); assert.equal(o[1].coutCents, 150);
  }
  const d = s.m.get('devis/d1'); assert.equal(d.lignes[1].coutCents, 61);
  assert.deepEqual(marge(d).manquants, ['Décoration florale']);
});

test('ligne libre : seulement la ligne de ce devis ; produit : la fiche', async () => {
  const s = fauxStore(base());
  assert.equal((await appliquer(s, { devis: 'd1', nom: 'Décoration florale', achatHt: '30' })).lignes, 1);
  assert.equal(s.m.get('devis/d1').lignes[2].coutCents, 3600);
  await appliquer(s, { produit: 'huitres', nom: 'Huîtres', achatHt: '15' });
  assert.equal(s.m.get('produits/huitres').coutCents, 1650);
  assert.ok((await appliquer(s, { achatHt: 'abc', produit: 'huitres' })).error);
  assert.ok((await appliquer(s, { devis: 'd1', nom: 'Inconnue', achatHt: '1' })).error);
});

test('reprise unique : boissons sans alcool des plateaux à 0,55 € HT, bières inchangées, devis complétés', async () => {
  const s = fauxStore(base());
  assert.equal(await softsAchat(s), true);
  assert.equal(s.m.get('produits/plateau-b').groupes[0].options[0].coutCents, 61);
  assert.equal(s.m.get('produits/plateau-b').groupes[0].options[1].coutCents, 150);
  assert.equal(s.m.get('devis/d1').lignes[1].coutCents, 61);
  assert.equal(await softsAchat(s), false);
});
