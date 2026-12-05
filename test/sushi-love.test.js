'use strict';
const test = require('node:test');
const assert = require('node:assert');
const SL = require('../server/sushi-love');

const memStore = init => { const m = new Map(Object.entries(init)); return { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, m }; };

test('plateau californias & makis : composition, Auchan et Sushi Love posés une fois', async () => {
  const st = memStore({ ['produits/' + SL.SLUG]: { slug: SL.SLUG, titre: 'Plateau californias & makis en assortiment', fournisseurs: ['Metro'], sections: [{ titre: 'Composition (40 pièces)', items: ['8 rolls saumon'] }], sousPhoto: ['ancien'] } });
  assert.strictEqual(await SL.sushiLove(st), true);
  const p = st.m.get('produits/' + SL.SLUG);
  assert.deepStrictEqual(p.fournisseurs, ['Auchan', 'Metro']);
  assert.strictEqual(p.nomFournisseur, 'Sushi Love');
  assert.strictEqual(p.sousPhoto.filter(l => l.startsWith('- ')).length, 7);
  assert.strictEqual(SL.COMPO.reduce((n, l) => n + parseInt(l, 10), 0), 40);
  assert.deepStrictEqual(p.sections[0].items, SL.COMPO);
  assert.strictEqual(await SL.sushiLove(st), false);
});

test('le nom Sushi Love n’apparaît jamais sur la page du site', () => {
  const V = require('../server/views');
  assert.ok(!/Sushi Love|Auchan/.test(JSON.stringify(Object.keys(V))));
});
