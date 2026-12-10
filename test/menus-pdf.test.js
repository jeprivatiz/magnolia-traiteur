'use strict';
/* Menus manquants du PDF de Jean-Luc (2026-12-10) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../server/menus-pdf');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Menus du PDF : prix TTC, achat HT stocké TTC, minimums, pas de note interne', () => {
  const prix = Object.fromEntries(M.MENUS.map(m => [m.slug, m.prix]));
  assert.deepEqual(prix, {
    'cocktail-vegane-15-pieces': 3289, 'cocktail-14-pieces': 1990, 'cocktail-premium-15-pieces': 2490, 'cocktail-18-pieces-halal': 2790,
    'cocktail-22-pieces-halal': 2990, 'cocktail-sans-gluten': 3690, 'cocktail-gourmand': 3690, 'cocktail-fete-de-fin-d-annee-magnolia': 3790,
    'cocktail-magnolia-avec-2-animations': 3990, 'cocktail-premium-22-pieces-avec-animation': 5900,
  });
  for (const m of M.MENUS) {
    const f = M.fiche(m, '2026-12-10T00:00:00Z');
    assert.equal(f.min, m.slug === 'cocktail-18-pieces-halal' ? 30 : 10, m.slug);
    assert.equal(f.coutCents, m.achatHT ? Math.round(m.achatHT * 1.1) : null);
    assert.ok(f.photos.length >= 4 && f.photos.every(p => p.src && p.alt), m.slug);
    assert.ok(!f.photos.some(p => /canapes-evasion/.test(p.src)), 'photo écartée par Jean-Luc');
    assert.doesNotMatch(JSON.stringify(f), /Amandine|vérifier|menu source|liste source|capture/i);
    assert.ok(!f.ordres, 'classement par prix automatique');
  }
  const vegan = M.fiche(M.MENUS[0], 'x');
  assert.equal(vegan.regime, 'vegan');
  assert.ok(!vegan.allergenes.includes('Lait') && !vegan.allergenes.includes('Œufs'));
  assert.ok(!M.fiche(M.MENUS.find(m => m.slug === 'cocktail-sans-gluten'), 'x').allergenes.includes('Gluten'));
  /* buffet végétarien : jamais de thon ni de poulet */
  const bv = M.completerBuffetVeg({ slug: 'buffet-vegetarien', photos: [{ src: 'a' }] }, 'x');
  assert.equal(bv.prixCents, 2790); assert.equal(bv.min, 10);
  assert.doesNotMatch(JSON.stringify(bv.sections), /thon|poulet/i);
  assert.deepEqual(bv.photos, [{ src: 'a' }]);
});

test('Menus du PDF : en ligne, 14 pièces supprimé et redirigé, classement par prix, prix posé au back-office jamais écrasé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const { createStore } = require('../server/store');
  /* comme en ligne : l'ancienne fiche 14 pièces existe avant le démarrage */
  const st0 = createStore(envDe(dir)); await st0.init();
  await st0.set('produits/cocktail-vegane-14-pieces', { id: 'cocktail-vegane-14-pieces', slug: 'cocktail-vegane-14-pieces', rubrique: 'traiteur-vegetarien-vegan', titre: 'Cocktail végane (14 pièces)', prixCents: 3690, statut: 'visible' });
  const app = await createApp({ env: envDe(dir), store: st0, noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const veg = await get('/traiteur-vegetarien-vegan');
    assert.match(veg, /href="\/traiteur-vegetarien-vegan\/cocktail-vegane-15-pieces"/);
    assert.doesNotMatch(veg, /cocktail-vegane-14-pieces/);
    assert.match(veg, /Grand buffet végétarien/);
    const r = await fetch(base + '/traiteur-vegetarien-vegan/cocktail-vegane-14-pieces', { redirect: 'manual' });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), '/traiteur-vegetarien-vegan/cocktail-vegane-15-pieces');
    const cb = await get('/cocktails-buffets');
    const ordre = ['cocktail-14-pieces', 'cocktail-premium-15-pieces', 'cocktail-18-pieces-halal', 'cocktail-22-pieces-halal', 'cocktail-fete-de-fin-d-annee-magnolia', 'cocktail-magnolia-avec-2-animations', 'cocktail-premium-22-pieces-avec-animation'];
    const pos = ordre.map(s => cb.indexOf(`href="/cocktails-buffets/${s}"`));
    assert.ok(pos.every(p => p > 0), JSON.stringify(pos));
    assert.deepEqual([...pos].sort((a, b) => a - b), pos);
    for (const s of ['cocktail-gourmand', 'cocktail-sans-gluten', ...ordre]) assert.equal((await fetch(`${base}/cocktails-buffets/${s}`)).status, 200, s);
    const fiche = await get('/cocktails-buffets/cocktail-gourmand');
    assert.match(fiche, /Vos 2 verrines salées/);
    assert.match(fiche, /36,90/);
    assert.equal(await st0.get('produits/cocktail-vegane-14-pieces'), null);
    assert.ok(await st0.get('_produitsSupprimes/cocktail-vegane-14-pieces'));
  } finally { srv.close(); await st0.flush(); }
  /* 2e passage : un prix posé à la main reste */
  const st = createStore(envDe(dir)); await st.init();
  await st.delete('_migr/menusPdf1');
  const p = await st.get('produits/cocktail-gourmand');
  await st.set('produits/cocktail-gourmand', { ...p, prixCents: 4100 });
  await M.menusPdf(st, async () => {});
  assert.equal((await st.get('produits/cocktail-gourmand')).prixCents, 4100);
});
