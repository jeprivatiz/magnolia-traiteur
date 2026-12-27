'use strict';
/* Bar à sucettes, 49 sucettes Chupa Chups, 59 € TTC, achat 40 € TTC (Jean-Luc, 2026-12-27 ; 130 € avant) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/bar-a-sucettes');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Bar à sucettes : 59 € TTC, achat 40 € TTC', () => {
  const f = B.fiche('2026-12-10');
  assert.equal(f.prixCents, 5900);
  assert.equal(f.coutCents, 4000);
  assert.equal(f.min, 1);
  assert.match(f.extrait, /49 sucettes Chupa Chups/);
  assert.equal(f.rangements.douceurs, 'location');
  for (const p of f.photos) if (!/^https:/.test(p.src)) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  assert.ok(fs.existsSync(path.join(__dirname, '../public/site/stock/sucettes-chupa-chups-the-best-of.webp')));
  const a = B.article('2026-12-10');
  assert.equal(a.prixHt, 14.29);
  assert.deepEqual(a.produits[0], { slug: 'bar-a-sucettes', facteur: 0.98 });
  assert.equal(B.ficheBoite('x').statut, 'masque');
  assert.equal(require('../server/animateurs-animations').personneAProposer?.(f) ?? null, null);
});

test('Bar à sucettes : en ligne dans Animations sucrées, prix d’achat jamais visible, boîte de sucettes masquée et au stock', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const liste = await get('/douceurs');
    assert.match(liste, /\/douceurs\/bar-a-sucettes/);
    assert.ok(liste.indexOf('/douceurs/candy-bar-a-la-location') < liste.indexOf('/douceurs/bar-a-sucettes'));
    assert.doesNotMatch(liste, /the-best-of/);
    const h = await get('/douceurs/bar-a-sucettes');
    assert.match(h, /Bar à sucettes/);
    assert.match(h, /59,00/);
    assert.doesNotMatch(h, /130(,00)?\s*€|coutCents|40,00|33,33/);
    assert.match(await get('/mobilier-a-la-location'), /bar-a-sucettes/);
    const r = await fetch(base + '/douceurs/sucettes-chupa-chups-the-best-of-boite-de-50');
    assert.notEqual(r.status, 200);
  } finally { srv.close(); }
});

test('Bar à sucettes : la fiche déjà en ligne passe de 130 à 59 € une seule fois, textes compris, le reste gardé', async () => {
  const m = new Map(), store = { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); } };
  const cle = 'produits/bar-a-sucettes';
  m.set(cle, { ...B.fiche('x'), prixCents: 13000, coutCents: 6680, titre: 'Mon titre', sousPhoto: ['- **Tarif** : 130,00 € TTC le bar complet.'], seoDescription: '130 € TTC, livré' });
  assert.equal(await B.prixBarSucettes59(store), true);
  const p = m.get(cle);
  assert.equal(p.prixCents, 5900);
  assert.equal(p.coutCents, 4000);
  assert.equal(p.titre, 'Mon titre');
  assert.deepEqual(p.sousPhoto, ['- **Tarif** : 59,00 € TTC le bar complet.']);
  assert.equal(p.seoDescription, '59 € TTC, livré');
  m.set(cle, { ...p, prixCents: 6500 });
  assert.equal(await B.prixBarSucettes59(store), false);
  assert.equal(m.get(cle).prixCents, 6500);
});
