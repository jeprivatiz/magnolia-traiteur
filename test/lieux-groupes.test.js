'use strict';
/* regroupements des lieux (Jean-Luc, 2026-12-09) */
const test = require('node:test');
const assert = require('node:assert');
const G = require('../server/lieux-groupes');
const L = [{ nom: 'A', type: 'Loft', photos: ['/a.webp'] }, { nom: 'B', type: 'Appartement', photos: ['/b1.webp', '/b2.webp'] }, { nom: 'C', type: 'Loft', statut: 'masque', photos: ['/c.webp', '/c2', '/c3'] }, { nom: 'D', type: 'Péniche à quai' }];

test('un lieu se range par son type, masqués exclus', () => {
  const g = G.GROUPES.find(x => x.slug === 'lofts-et-appartements');
  assert.deepStrictEqual(G.lieuxDuGroupe(g, L).map(l => l.nom), ['A', 'B']);
  assert.strictEqual(G.photoDuGroupe(g, L), '/b1.webp');
});
test('tous les types connus ont un regroupement', () => {
  const { TYPES_LIEU } = require('../server/seed');
  for (const t of TYPES_LIEU) assert.ok(G.GROUPES.some(g => g.types.includes(t)), t);
});
test('nettoyage des regroupements envoyés', () => {
  const r = G.nettoyer([{ nom: ' Rooftops ', types: ['Rooftop', 'Rooftop'], photo: 'javascript:x' }, { nom: 'Rooftops' }, { nom: '' }]);
  assert.deepStrictEqual(r, [{ slug: 'rooftops', nom: 'Rooftops', statut: 'visible', photo: '', types: ['Rooftop'] }, { slug: 'rooftops-2', nom: 'Rooftops', statut: 'visible', photo: '', types: [] }]);
});
test('création une fois, avec photos', async () => {
  const docs = new Map([['site/reglages', {}], ['rubriques/lieux', { slug: 'lieux' }], ['lieux/a', L[0]]]);
  const store = { get: async k => docs.get(k), set: async (k, v) => docs.set(k, v), list: async () => [{ id: 'a', data: L[0] }] };
  assert.strictEqual((await G.creerGroupes(store)).fait, true);
  const R = docs.get('rubriques/lieux').groupesLieux;
  assert.strictEqual(R.length, 5); assert.strictEqual(R[2].photo, '/site/c/lieux/ancien-le-loft-cache-2.webp');
  assert.strictEqual((await G.creerGroupes(store)).fait, false);
});
