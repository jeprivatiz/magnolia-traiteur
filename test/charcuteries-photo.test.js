const test = require('node:test');
const assert = require('node:assert');
const { initSushis75, SUSHIS75, initCharcuteries4, initCharcuteries5, CHARCUTERIES4, CHARCUTERIES5 } = require('../server/coffrets-photos');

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

test('Plateau de charcuteries : la version sans drapeaux remplace celle à drapeaux, ancienne gardée', async () => {
  const ancienne = { src: '/site/c/coffrets/plateau-charcuteries-3.webp', alt: 'ancienne' };
  const s = fauxStore({ 'produits/plateau-de-charcuteries': { photos: [CHARCUTERIES4, ancienne] } });
  await initCharcuteries5(s);
  assert.deepStrictEqual(s.m.get('produits/plateau-de-charcuteries').photos.map(x => x.src), [CHARCUTERIES5.src, ancienne.src]);
  assert.ok(require('fs').existsSync(require('path').join(__dirname, '..', 'public', CHARCUTERIES5.src)));
});

test('Grand plateau de sushis : photo de Jean-Luc en premier, ancienne gardée', async () => {
  const ancienne = { src: '/site/sushis/grand-plateau-75-v2.webp', alt: 'ancienne' };
  const s = fauxStore({ 'produits/plateau-japonais-75-pieces': { photos: [ancienne] } });
  await initSushis75(s);
  assert.deepStrictEqual(s.m.get('produits/plateau-japonais-75-pieces').photos.map(x => x.src), [SUSHIS75.src, ancienne.src]);
  assert.ok(require('fs').existsSync(require('path').join(__dirname, '..', 'public', SUSHIS75.src)));
});
