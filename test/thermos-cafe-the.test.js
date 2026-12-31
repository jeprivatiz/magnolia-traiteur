'use strict';
/* Thermos café et thé 4 litres à la location : 49 € TTC (Jean-Luc, 2026-12-31) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../server/thermos-cafe-the');
const D = require('../server/devis');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Thermos : prix, quantité, photo et total', () => {
  const f = T.fiche('x');
  assert.deepEqual([f.prixCents, f.min, f.tva], [4900, 1, 20]);
  assert.ok(fs.existsSync(path.join(__dirname, '../public', f.photos[0].src)));
  assert.equal(D.estimerLigne({ qte: 2, choix: {} }, f, {}).totalCents, 9800);
  assert.ok(f.seoTitre.length <= 60 && f.seoDescription.length <= 160);
});

test('Thermos : en ligne dans la location, créé une seule fois', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/mobilier-a-la-location'), /\/mobilier-a-la-location\/thermos-cafe-the-4-litres/);
    const h = await get('/mobilier-a-la-location/' + T.SLUG);
    assert.match(h, /49(,00)?\s*€/);
    assert.match(h, /Thermos pour café et thé 4 litres/);
    assert.match(h, /aution/);
    assert.match(h, /thermos-inox-4-litres\.webp/);
    assert.doesNotMatch(h, /coutCents|10,00 €/);
  } finally { srv.close(); }
  const faux = { '_migr/thermosCafeThe1': { at: 'x' } };
  assert.equal(await T.creerThermos({ get: async k => faux[k], set: async (k, v) => { faux[k] = v; } }), false);
  assert.equal(faux['produits/' + T.SLUG], undefined);
});

test('Thermos : prix d’achat 10 € TTC posé une fois, sans écraser celui du back-office', async () => {
  const essai = async p => {
    const d = { ['produits/' + T.SLUG]: p };
    const st = { get: async k => d[k], set: async (k, v) => { d[k] = v; } };
    await T.achatThermos(st);
    assert.equal(await T.achatThermos(st), false);
    return d['produits/' + T.SLUG];
  };
  const q = await essai({ titre: 'x', prixCents: 4500 });
  assert.deepEqual([q.titre, q.prixCents, q.coutCents], ['x', 4500, 1000]);
  assert.equal((await essai({ coutCents: 1200 })).coutCents, 1200);
});
