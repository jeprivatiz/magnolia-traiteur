'use strict';
/* Fiche Coquillettes jambon (Jean-Luc 2026-12-25) : créée une fois, masquée, jamais en double. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../server/coquillettes-jambon');

const faux = depart => { const M = new Map(Object.entries(depart || {})); return { M, get: async k => M.get(k) || null, set: async (k, v) => { M.set(k, v); }, list: async c => [...M].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })) }; };

test('créée une seule fois, masquée, avec ses photos', async () => {
  const S = faux(); assert.equal(await C.creerCoquillettes(S), true);
  const f = S.M.get('produits/' + C.SLUG); assert.equal(f.statut, 'masque'); assert.equal(f.prixCents, 790); assert.equal(f.min, 5); assert.equal(f.photos.length, 3);
  for (const p of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', p.src)), p.src);
  S.M.delete('produits/' + C.SLUG); assert.equal(await C.creerCoquillettes(S), false); assert.equal(S.M.has('produits/' + C.SLUG), false, 'effacée = pas remise');
});
test('déjà créée par Barbara entre-temps : pas de double', async () => {
  const S = faux({ 'produits/x': { titre: 'Coquillettes au jambon' } }); await C.creerCoquillettes(S); assert.equal(S.M.has('produits/' + C.SLUG), false);
});
