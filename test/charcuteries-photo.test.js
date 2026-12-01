const test = require('node:test');
const assert = require('node:assert');
const { initCharcuteries4, CHARCUTERIES4 } = require('../server/coffrets-photos');

function fauxStore(init) {
  const m = new Map(Object.entries(init));
  return { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); }, m };
}

test('Plateau de charcuteries : photo de Jean-Luc en premier, ancienne gardée derrière, une seule fois', async () => {
  const ancienne = { src: '/site/c/coffrets/plateau-charcuteries-3.webp', alt: 'ancienne' };
  const s = fauxStore({ 'produits/plateau-de-charcuteries': { titre: 'Plateau de charcuteries', photos: [ancienne] } });
  await initCharcuteries4(s);
  const p = s.m.get('produits/plateau-de-charcuteries');
  assert.deepStrictEqual(p.photos.map(x => x.src), [CHARCUTERIES4.src, ancienne.src]);
  assert.ok(require('fs').existsSync(require('path').join(__dirname, '..', 'public', CHARCUTERIES4.src)));
  s.m.set('produits/plateau-de-charcuteries', { ...p, photos: [ancienne] });
  await initCharcuteries4(s);
  assert.deepStrictEqual(s.m.get('produits/plateau-de-charcuteries').photos, [ancienne]);
});
