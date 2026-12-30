'use strict';
/* Cocktails & buffets français : « Nos produits à l'unité » sous « Nos cocktails et buffets » (Jean-Luc, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('mini bagels et mini cassolettes dans « Nos produits à l’unité », plus parmi les formules', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  try {
    const h = await (await fetch(`http://127.0.0.1:${srv.address().port}/cocktails-buffets`)).text();
    const i = h.indexOf('id="nos-buffets"'), j = h.indexOf('id="produits-a-l-unite"'), k = h.indexOf('id="avis"');
    assert.ok(i > 0 && j > i && k > j);
    const formules = h.slice(i, j), unite = h.slice(j, k);
    assert.match(unite, /<h2>Nos produits à l’unité <small class="h2-suite">en complément d’un buffet ou d’un cocktail<\/small><\/h2>/);
    assert.match(unite, /2 produits · tarifs TTC/);
    for (const s of ['mini-bagels-au-saumon', 'mini-cassolettes-gourmandes']) {
      assert.ok(unite.includes('/cocktails-buffets/' + s), s);
      assert.ok(!formules.includes('/cocktails-buffets/' + s), s);
    }
    assert.ok(formules.includes('/cocktails-buffets/grand-cocktail-magnolia'));
    assert.ok(!unite.includes('/cocktails-buffets/grand-cocktail-magnolia'));
  } finally { srv.close(); }
});
