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

test('Petits fours maison : 3,50 € TTC, min 20 pièces, achat 2,50 € HT = 2,75 € TTC (TVA 10 %)', () => {
  const f = P.fiche('2026-12-12');
  assert.equal(f.prixCents, 350);
  assert.equal(f.coutCents, 275);
  assert.doesNotMatch(f.sousPhoto.join(' ') + f.seoDescription, /4,90/);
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
    assert.match(h, /3,50/);
    assert.doesNotMatch(h, /4,90 €/);
    assert.match(h, /&quot;min&quot;:20,/);
    assert.match(h, /dès 20 pièces/);
    assert.doesNotMatch(h, /magnoliatraiteur\.frhttps/);
    assert.doesNotMatch(h, /coutCents|2,75|2,50 € HT/);
  } finally { srv.close(); }
});

test('Petits fours maison : une fiche déjà créée à 4,90 € passe à 3,50 € (achat 2,75 € TTC), une seule fois', async () => {
  const m = new Map(); const store = { get: async k => m.get(k), set: async (k, v) => m.set(k, v) };
  m.set('produits/' + P.SLUG, { ...P.fiche('x'), prixCents: 490, coutCents: 319, sousPhoto: ['- **Tarif** : 4,90 € TTC la pièce.'], seoDescription: 'Petits fours : 4,90 € TTC la pièce, dès 20 pièces.' });
  assert.equal(await P.prixPetitsFoursMaison2(store), true);
  const f = m.get('produits/' + P.SLUG);
  assert.equal(f.prixCents, 350); assert.equal(f.coutCents, 275); assert.equal(f.min, 20);
  assert.match(f.sousPhoto[0], /3,50 € TTC la pièce/); assert.match(f.seoDescription, /3,50/);
  m.set('produits/' + P.SLUG, { ...f, prixCents: 400 });
  assert.equal(await P.prixPetitsFoursMaison2(store), false);
  assert.equal(m.get('produits/' + P.SLUG).prixCents, 400);
});
