'use strict';
const test = require('node:test');
const assert = require('node:assert');
const B = require('../server/plateaux-bols-kraft');
const PR = require('../server/plateaux-repas');

test('plateaux repas en bols kraft : textes des fiches et de la cuisine', () => {
  assert.strictEqual(B.versBols('Livré dans un plateau individuel fermé, avec couverts, serviette, condiments et pain.'),
    B.LIVRE_BOLS + 'couverts, serviette, condiments et pain.');
  assert.ok(B.versBols('**🔥 ' + B.ANCIENNE_MENTION + '.**').includes(PR.MENTION_MICRO_ONDES));
  assert.ok(/bols kraft/.test(PR.MENTION_MICRO_ONDES));
  assert.ok(!/compartiment/.test(B.versBolsCuisine('Dresser chaque élément dans son compartiment ; sauces à part.')));
});

test('plateaux repas en bols kraft : migration (photo générique remplacée, vraies photos gardées)', async () => {
  const docs = new Map([
    ['produits/plateau-repas-riviera', { titre: 'Riviera', photos: [{ src: '/site/c/plateaux-repas/tradition-francaise-v3.webp' }], sousPhoto: ['Livré dans un plateau individuel fermé, avec couverts.'] }],
    ['produits/plateau-repas-palais-de-jaipur', { titre: 'Jaipur', photos: [{ src: '/site/c/x/thali.webp' }], sousPhoto: [] }],
    ['produits/plateau-repas-fleur-de-kyoto', { titre: 'Kyoto', photos: [{ src: '/a.webp' }], sousPhoto: ['Livré dans un plateau individuel fermé, avec baguettes.'] }],
  ]);
  const store = {
    async get(p) { return docs.get(p) || null; }, async set(p, d) { docs.set(p, d); },
    async list(parent) { return [...docs].filter(([k]) => k.startsWith(parent + '/')).map(([k, data]) => ({ id: k.slice(parent.length + 1), data })); },
  };
  assert.strictEqual(await B.bolsKraft(store), true);
  const r = docs.get('produits/plateau-repas-riviera');
  assert.strictEqual(r.photos[0].src, B.PHOTOS.plat.src);
  assert.strictEqual(r.photos.length, 1);
  assert.ok(r.sousPhoto[0].startsWith(B.LIVRE_BOLS));
  const j = docs.get('produits/plateau-repas-palais-de-jaipur');
  assert.deepStrictEqual(j.photos.map(x => x.src), ['/site/c/x/thali.webp', B.PHOTOS.plat.src]);
  assert.ok(docs.get('produits/plateau-repas-fleur-de-kyoto').sousPhoto[0].includes('plateau individuel'));
  assert.strictEqual(await B.bolsKraft(store), false); /* une seule fois */
});
