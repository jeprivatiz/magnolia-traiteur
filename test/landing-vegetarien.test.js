'use strict';
/* Produits végétariens et véganes en page d'arrivée Google Ads (Jean-Luc, 2026-12-05) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('page /traiteur-vegetarien-vegan : bandeau 2400 px, livraison, compositeur, buffets, filtres végan, avis, textes Google', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  try {
    const r = await fetch('http://127.0.0.1:' + srv.address().port + '/traiteur-vegetarien-vegan');
    assert.equal(r.status, 200);
    const h = await r.text();
    assert.match(h, /class="phero land lp-hero/);
    assert.match(h, /<h1>Traiteur végétarien<br>et végan<\/h1>|<h1>Traiteur végétarien et végan<\/h1>/);
    assert.match(h, /pexels-photo-41063196\.jpeg\?auto=compress&amp;cs=tinysrgb&amp;w=2400/);
    assert.match(h, /Livraison 7 j\/7 sur Paris et toute l’Île-de-France/);
    assert.match(h, /data-compo[ >]/);
    assert.match(h, /id="nos-buffets"/);
    assert.match(h, /data-shop/);
    assert.match(h, /data-regime-f="vegan"/);
    assert.match(h, /id="veg-indien"[^>]*data-bloc/);
    assert.match(h, /class="lp-avis/);
    assert.match(h, /<title>Traiteur végétarien et végan \| Magnolia Traiteur<\/title>/);
    assert.match(h, /og:image" content="https:\/\/images\.pexels\.com\//);
  } finally { srv.close(); }
});
