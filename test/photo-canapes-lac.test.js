const { test } = require('node:test'); const assert = require('node:assert');
const L = require('../server/photo-canapes-lac');
test('nettoyer', () => {
  const v = 'https://images.pexels.com/photos/36933442/pexels-photo-36933442.jpeg?auto=compress&cs=tinysrgb&w=2400';
  const p = L.nettoyer('produits/cocktail-14-pieces', { photos: [{ src: v, alt: 'x' }, { src: '/a.webp' }], txt: 'img ' + v });
  assert.deepEqual(p.photos.map(x => x.src), [L.NEUF, '/a.webp']); assert.ok(!JSON.stringify(p).includes('36933442'));
  const q = L.nettoyer('produits/autre', { photos: [{ src: '/b' }, { src: v }, { src: L.NEUF }] });
  assert.deepEqual(q.photos.map(x => x.src), ['/b', L.NEUF]);
});

test('reprise : plus aucune trace de Pexels 36933442, photo de Jean-Luc en tête du Cocktail 14 pièces', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const v = 'https://images.pexels.com/photos/36933442/pexels-photo-36933442.jpeg?auto=compress&cs=tinysrgb&w=2400';
  let app = await createApp({ env, noTimers: true, log });
  const st = app.locals.store;
  const p = await st.get('produits/cocktail-14-pieces');
  await st.set('produits/cocktail-14-pieces', { ...p, photos: [{ src: v, alt: 'x' }, ...p.photos.filter(x => x.src !== L.NEUF)] });
  const g = await st.get('produits/grand-cocktail-magnolia');
  await st.set('produits/grand-cocktail-magnolia', { ...g, photos: [{ src: v }, ...g.photos] });
  await st.set('blog/essai', { html: `<img src="${v}">` });
  await st.delete('_migr/canapesLac1');
  await st.close?.();
  app = await createApp({ env, noTimers: true, log });
  const s2 = app.locals.store;
  for await (const [k, d] of s2.tout()) if (!k.startsWith('_migr/')) assert.ok(!JSON.stringify(d).includes('36933442'), k);
  assert.equal((await s2.get('produits/cocktail-14-pieces')).photos[0].src, L.NEUF);
  const g2 = (await s2.get('produits/grand-cocktail-magnolia')).photos.map(x => x.src);
  assert.equal(g2.filter(x => x === L.NEUF).length, 1);
});
