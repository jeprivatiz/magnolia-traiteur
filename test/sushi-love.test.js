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

test('plateau de sushis gourmet : 39 pièces, Auchan et son nom chez lui, une fois', async () => {
  const st = memStore({ ['produits/' + SL.GOURMET]: { slug: SL.GOURMET, extrait: '38 pièces · pour 8 à 9 personnes', description: ['38 pièces, pour 8 à 9 personnes.'], sections: [{ titre: 'Composition (38 pièces)', items: ['x'] }] } });
  assert.strictEqual(await SL.sushiGourmet(st), true);
  const p = st.m.get('produits/' + SL.GOURMET);
  assert.strictEqual(SL.COMPO_GOURMET.reduce((n, l) => n + parseInt(l, 10), 0), 39);
  assert.match(p.extrait, /^39 pièces/); assert.match(p.description[0], /^39 pièces/);
  assert.deepStrictEqual(p.sections[0], { titre: 'Composition (39 pièces)', items: SL.COMPO_GOURMET });
  assert.deepStrictEqual(p.fournisseurs, ['Auchan']);
  assert.strictEqual(p.nomFournisseur, 'Plateau de sushi gourmet');
  assert.strictEqual(p.sousPhoto.filter(l => l.startsWith('- ')).length, 9);
  assert.strictEqual(await SL.sushiGourmet(st), false);
});

test('plateau californias & makis : la photo de Jean-Luc devient la photo principale, une fois', async () => {
  const st = memStore({ ['produits/' + SL.SLUG]: { slug: SL.SLUG, photos: [{ src: '/site/sushis/plateau-californias-makis-40.webp' }, { src: '/autre.webp' }] } });
  assert.strictEqual(await SL.photoSushiLove(st), true);
  const p = st.m.get('produits/' + SL.SLUG);
  assert.strictEqual(p.photos[0].src, SL.PHOTO.src);
  assert.deepStrictEqual(p.photos.slice(1), [{ src: '/autre.webp' }]);
  assert.ok(require('fs').existsSync(require('path').join(__dirname, '../public', SL.PHOTO.src)));
  assert.strictEqual(await SL.photoSushiLove(st), false);
});

test('plateau de sushis gourmet : la photo de Jean-Luc devient la photo principale, une fois', async () => {
  const st = memStore({ ['produits/' + SL.GOURMET]: { slug: SL.GOURMET, photos: [{ src: '/site/sushis/plateau-gourmet-38.webp' }, { src: '/autre.webp' }] } });
  assert.strictEqual(await SL.photoSushiGourmet(st), true);
  const p = st.m.get('produits/' + SL.GOURMET);
  assert.strictEqual(p.photos[0].src, SL.PHOTO_GOURMET.src);
  assert.deepStrictEqual(p.photos.slice(1), [{ src: '/autre.webp' }]);
  assert.ok(require('fs').existsSync(require('path').join(__dirname, '../public', SL.PHOTO_GOURMET.src)));
  assert.strictEqual(await SL.photoSushiGourmet(st), false);
});
