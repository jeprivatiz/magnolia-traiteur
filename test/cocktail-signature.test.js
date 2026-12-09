'use strict';
/* Cocktail Signature Magnolia, 20 pièces avec cassolette (Jean-Luc, 2026-12-09) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../server/cocktail-signature');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Cocktail Signature : 34,90 € TTC, achat 22 € HT, 10 personnes, 20 pièces, photos locales présentes', () => {
  const f = C.fiche('2026-12-09');
  assert.equal(f.prixCents, 3490);
  assert.equal(f.coutCents, 2420);
  assert.equal(f.min, 10);
  assert.equal(require('../server/composer-francais').pieces(f), 20);
  assert.ok(f.allergenes.includes('Crustacés') && f.allergenes.includes('Mollusques') && f.allergenes.includes('Sulfites'));
  for (const p of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  const cas = f.groupes.find(g => g.id === 'cassolette');
  assert.equal(cas.options.length, 5);
  assert.equal(cas.options.find(o => o.id === 'risotto-saint-jacques').supCents, 100);
  assert.ok(f.groupes.find(g => g.id === 'mini-bouchees').options.some(o => /homard/.test(o.label)));
  assert.doesNotMatch(JSON.stringify(f), /confirmer|Repères/);
});

test('Cocktail Signature : en ligne dans Cocktails & buffets, après le Grand Cocktail, choix en listes déroulantes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const liste = await get('/cocktails-buffets');
    assert.match(liste, /cocktail-signature-magnolia/);
    assert.ok(liste.indexOf('/cocktails-buffets/grand-cocktail-magnolia') < liste.indexOf('/cocktails-buffets/cocktail-signature-magnolia'));
    const h = await get('/cocktails-buffets/cocktail-signature-magnolia');
    assert.match(h, /Cocktail Signature Magnolia/);
    assert.match(h, /34,90/);
    assert.match(h, /Risotto Saint-Jacques/);
    assert.doesNotMatch(h, /coutCents|2420/);
  } finally { srv.close(); }
});
