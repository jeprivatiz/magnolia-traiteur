'use strict';
/* Danseurs antillais : 30 min 150 € TTC / 1 h 120 € TTC par danseur, 2 à 6, achat − 40 % (Jean-Luc, 2026-12-21) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('../server/danseurs-antillais');
const { estimerLigne, coutLigne } = require('../server/devis');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Danseurs antillais : prix au danseur, durée 30 min / 1 h, achat − 40 %', () => {
  const f = D.fiche('2026-12-21');
  assert.equal(f.min, 2);
  assert.equal(f.unite, 'danseur');
  assert.equal(f.rangements['musique-animations'], 'spectacles');
  const l30 = { qte: 3, choix: { duree: ['30min'] } }, l1h = { qte: 3, choix: { duree: ['1h'] } };
  assert.equal(estimerLigne(l30, f).totalCents, 3 * 15000);
  assert.equal(estimerLigne(l1h, f).totalCents, 3 * 12000);
  assert.equal(coutLigne(l30, f), 9000);
  assert.equal(coutLigne(l1h, f), 7200);
  assert.equal(f.groupes[0].options[0].id, '30min'); /* coché par défaut */
  assert.ok(f.photos.every(p => fs.existsSync(path.join(__dirname, '..', 'public', p.src))));
  assert.ok(f.seoTitre.length <= 70 && f.seoDescription.length <= 160);
});

test('Danseurs antillais : en ligne dans Musique & spectacles, prix d’achat jamais visible', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/musique-animations'), /\/musique-animations\/danseurs-antillais/);
    const h = await get('/musique-animations/danseurs-antillais');
    assert.match(h, /Danseurs et danseuses antillais/);
    assert.match(h, /150 € TTC/);
    assert.match(h, /madras/);
    /* photos de Jean-Luc en tête de galerie, photos Pexels gardées ensuite */
    const imgs = [...h.matchAll(/data-gal-item[^>]*|<img src="(\/site\/c\/musique\/[^"]+)"[^>]*data-gal-item/g)].map(m => m[1]).filter(Boolean);
    assert.deepEqual(imgs.slice(0, 4), D.PHOTOS_JL.map(x => x.src));
    assert.ok(imgs.includes('/site/c/musique/danseuse-antillaise-madras.webp'));
    assert.doesNotMatch(h, /coutCents|\b72,00 €|\b90,00 €/);
  } finally { srv.close(); }
});
