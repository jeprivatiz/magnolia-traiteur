'use strict';
/* 2 nouveaux buffets chinois complémentaires (Jean-Luc, 2026-12-05) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const XF = require('../server/chinois-formules');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('2 buffets chinois : prix, achat à 45 % de marge, photos locales', () => {
  assert.deepEqual(XF.FORMULES.map(f => [f.slug, f.prixCents]), [['buffet-chinois-apero-dim-sum', 1540], ['buffet-chinois-palais-de-jade', 3450]]);
  for (const f of XF.FORMULES) {
    assert.ok(f.coutCents <= Math.round(f.prixCents * 0.552), f.slug);
    for (const [src] of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
    for (const g of f.groupes) for (const o of g.options) for (const src of o.photos || []) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
  }
});

test('les 2 buffets sont dans « Nos buffets » de la page chinoise, nom puis formule dessous', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const page = await get('/saveurs-du-monde/buffet-chinois');
    const i = page.indexOf('Nos buffets');
    for (const f of XF.FORMULES) assert.ok(page.indexOf(`/saveurs-du-monde/${f.slug}"`) > i, f.slug);
    assert.match(page, /Apéro dim sum<span class="formule">10 pièces cocktail par personne/);
    assert.match(page, /Palais de Jade<span class="formule">Entrées raffinées/);
    assert.match(page, /Balade à Canton<span class="formule">Entrées \+ plat</);
    assert.match(page, /Banquet impérial<span class="formule">Entrées \+ plat \+ dessert/);
    assert.doesNotMatch(page, />Buffet chinois<span class="formule">/);
    const perles = await get('/saveurs-du-monde/perles-coco-chinois');
    assert.match(perles, /3,50/); assert.match(perles, /3 perles, 80 à 90 g/); assert.doesNotMatch(perles, /5 portions/);
    assert.match(page, /Perles coco[\s\S]{0,800}?3,50 €/);
    const fiche = await get('/saveurs-du-monde/buffet-chinois-palais-de-jade');
    assert.match(fiche, /34,50/); assert.match(fiche, /Canard laqué/); assert.match(fiche, /Saint-Jacques/);
  } finally { srv.close(); }
});

test('Apéro dim sum : photo des paniers vapeur de Jean-Luc en tête et en vignette, une fois', async () => {
  const mem = new Map(), store = { get: async k => mem.get(k) ?? null, set: async (k, v) => { mem.set(k, v); } };
  const vieilles = [{ src: '/site/c/chinois-carte/assortiment-de-bouchees-vapeur.webp', alt: 'a' }, { src: '/x.webp', alt: 'b' }];
  mem.set('produits/buffet-chinois-apero-dim-sum', { slug: 'buffet-chinois-apero-dim-sum', photos: vieilles, photoBuffet: vieilles[0].src });
  assert.equal(await XF.aperoDimSumPhoto(store), true);
  const p = mem.get('produits/buffet-chinois-apero-dim-sum');
  assert.deepEqual(p.photos.map(ph => ph.src), [XF.PHOTO_APERO.src, vieilles[0].src, '/x.webp']);
  assert.equal(p.photoBuffet, XF.PHOTO_APERO.src);
  assert.ok(fs.existsSync(path.join(__dirname, '../public', XF.PHOTO_APERO.src)));
  assert.equal(await XF.aperoDimSumPhoto(store), false);
});
