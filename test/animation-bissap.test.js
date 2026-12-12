'use strict';
/* Animation bissap 2 h, 8,90 € TTC par personne dès 30 personnes (Jean-Luc, 2026-12-12) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/animation-bissap');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Animation bissap : fiche 2 h, 8,90 € TTC/pers., min 30, définition, photos Pexels', () => {
  const f = B.fiche('2026-12-12');
  assert.equal(f.prixCents, 890);
  assert.equal(f.min, 30);
  assert.equal(f.unite, 'personne');
  assert.equal(f.rangements.douceurs, 'animations');
  assert.match(f.extrait, /2 heures/);
  assert.match(f.sousPhoto.join(' '), /QU’EST-CE QUE LE BISSAP/);
  assert.match(f.sousPhoto.join(' '), /hibiscus/);
  assert.ok(f.photos.length >= 3 && f.photos.every(p => /^https:\/\/images\.pexels\.com\//.test(p.src)));
  assert.ok(f.seoTitre.length <= 70 && f.seoDescription.length <= 160);
});

test('Animation bissap : en ligne dans Animations sucrées, prix d’achat jamais visible', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/douceurs'), /\/douceurs\/animation-bissap/);
    const h = await get('/douceurs/animation-bissap');
    assert.match(h, /Animation bissap/);
    assert.match(h, /8,90/);
    assert.match(h, /fleurs d’hibiscus/);
    assert.doesNotMatch(h, /coutCents|3,50 €/);
  } finally { srv.close(); }
});
