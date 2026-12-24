'use strict';
/* Mini cassolettes gourmandes : 5,39 € TTC la pièce, achat 3 € HT, 9 recettes au choix (Jean-Luc, 2026-12-24) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../server/mini-cassolettes');
const D = require('../server/devis');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Mini cassolettes : prix, achat, minimum, 9 recettes, photos et allergènes', () => {
  const f = M.fiche('2026-12-24');
  assert.equal(f.prixCents, Math.round(490 * 1.1));
  assert.equal(f.coutCents, Math.round(300 * 1.1));
  assert.equal(f.min, 5);
  const o = f.groupes[0].options;
  assert.equal(o.length, 9);
  assert.deepEqual(o.filter(x => x.supCents).map(x => [x.id, x.supCents]), [['risotto-saint-jacques', 100]]);
  assert.ok(f.photos.length >= 4);
  for (const p of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  for (const a of ['Gluten', 'Crustacés', 'Mollusques', 'Lait', 'Céleri', 'Sulfites']) assert.ok(f.allergenes.includes(a), a);
  assert.equal(require('../server/plateaux-metro').estFormule(f), false);
  assert.ok(f.seoTitre.length <= 60 && f.seoDescription.length <= 160);
});

test('Mini cassolettes : + 1 € seulement sur les cassolettes Saint-Jacques', () => {
  const e = D.estimerLigne({ qte: 10, choix: { recettes: ['paella:5', 'risotto-saint-jacques:5'] } }, M.fiche('x'), {});
  assert.equal(e.totalCents, 10 * 539 + 5 * 100);
});

test('Mini cassolettes : en ligne, prix d’achat jamais visible, pas une formule de Gestion des plateaux', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/cocktails-buffets'), /\/cocktails-buffets\/mini-cassolettes-gourmandes/);
    const h = await get('/cocktails-buffets/mini-cassolettes-gourmandes');
    assert.match(h, /5,39/);
    assert.match(h, /Crustacés/);
    assert.doesNotMatch(h, /coutCents|3,30 €|3,00 € HT/);
  } finally { srv.close(); }
});
