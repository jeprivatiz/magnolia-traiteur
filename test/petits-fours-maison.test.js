'use strict';
/* Petits fours sucrés faits maison : 4,90 € TTC la pièce, min 20, achat 2,90 € HT (Jean-Luc, 2026-12-12) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../server/petits-fours-maison');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Petits fours maison : 4,90 € TTC, min 20 pièces, achat 2,90 € HT = 3,19 € TTC (TVA 10 %)', () => {
  const f = P.fiche('2026-12-12');
  assert.equal(f.prixCents, 490);
  assert.equal(f.coutCents, 319);
  assert.equal(f.min, 20);
  assert.equal(f.unite, 'pièce');
  assert.equal(f.tva, 10);
  assert.equal(f.rangements.douceurs, 'desserts');
  assert.ok(f.extrait.length <= 110);
  assert.match(f.photos[0].src, /assortiment-petits-fours-maison/);
  for (const p of f.photos) if (!/^https:/.test(p.src)) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  const txt = f.sousPhoto.join('\n');
  for (const m of ['panna cotta', 'mangue-coco', 'tiramisu', 'éclair', 'Paris-Brest', 'citron', 'brownie', 'Moelleux', 'carré sur biscuit', 'fraise', 'framboise']) assert.match(txt, new RegExp(m, 'i'), m);
});

test('Petits fours maison : en ligne dans Animations sucrées, quantité de départ 20, prix d’achat jamais visible', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/douceurs'), /\/douceurs\/petits-fours-sucres-faits-maison/);
    const h = await get('/douceurs/petits-fours-sucres-faits-maison');
    assert.match(h, /Petits fours sucrés faits maison/);
    assert.match(h, /4,90/);
    assert.match(h, /&quot;min&quot;:20,/);
    assert.match(h, /dès 20 pièces/);
    assert.doesNotMatch(h, /magnoliatraiteur\.frhttps/);
    assert.doesNotMatch(h, /coutCents|3,19|2,90 € HT/);
  } finally { srv.close(); }
});
