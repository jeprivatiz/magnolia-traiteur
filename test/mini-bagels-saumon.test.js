'use strict';
/* Mini bagels au saumon : 0,90 € TTC la pièce, achat 0,50 € TTC (Jean-Luc, 2026-12-28) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/mini-bagels-saumon');
const D = require('../server/devis');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Mini bagels au saumon : prix, achat, minimum, photos et total', () => {
  const f = B.fiche('x');
  assert.deepEqual([f.prixCents, f.coutCents, f.min, f.unite], [90, 50, 5, 'pièce']);
  for (const p of f.photos.filter(p => p.src.startsWith('/site/'))) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  assert.equal(D.estimerLigne({ qte: 40, choix: {} }, f, {}).totalCents, 3600);
  assert.equal(require('../server/plateaux-metro').estFormule(f), false);
  assert.ok(f.seoTitre.length <= 60 && f.seoDescription.length <= 160);
});

test('Mini bagels au saumon : en ligne, prix d’achat jamais visible', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/cocktails-buffets'), /\/cocktails-buffets\/mini-bagels-au-saumon/);
    const h = await get('/cocktails-buffets/mini-bagels-au-saumon');
    assert.match(h, /0,90/);
    assert.match(h, /Poisson/);
    assert.doesNotMatch(h, /coutCents|0,50 €/);
  } finally { srv.close(); }
});
