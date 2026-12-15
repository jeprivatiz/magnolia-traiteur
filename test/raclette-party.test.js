'use strict';
/* Raclette party 29,90 € TTC par personne dès 10, livrée avec appareils et plats (Jean-Luc, 2026-12-15) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../server/raclette-party');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Raclette party : 29,90 € TTC/pers., min 10, achat 17,90 €, matériel livré, photos', () => {
  const f = R.fiche('2026-12-15');
  assert.equal(f.prixCents, 2990);
  assert.equal(f.coutCents, 1790);
  assert.equal(f.min, 10);
  assert.equal(f.unite, 'personne');
  assert.equal(f.rubrique, 'animations-salees');
  assert.match(f.sousPhoto.join(' '), /appareils à raclette/);
  assert.match(f.sousPhoto.join(' '), /plats de service/);
  assert.ok(f.photos.length >= 4 && f.photos.every(p => /^https:\/\/images\.unsplash\.com\//.test(p.src)));
  assert.ok(f.propositions.every(b => !b.coche));
  assert.ok(f.seoTitre.length <= 60 && f.seoDescription.length <= 160);
});

test('Raclette party : en ligne dans Animations salées, prix d’achat jamais visible', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/animations-salees'), /\/animations-salees\/raclette-party/);
    const h = await get('/animations-salees/raclette-party');
    assert.match(h, /Raclette party/);
    assert.match(h, /29,90/);
    assert.match(h, /appareils à raclette/);
    assert.doesNotMatch(h, /coutCents|17,90/);
    const p = await app.locals.store.get('produits/raclette-party');
    assert.ok(!(p.propositions || []).some(b => b.coche));
  } finally { srv.close(); }
});
