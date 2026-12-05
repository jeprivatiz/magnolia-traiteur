'use strict';
/* Un nom pour chacun des 5 buffets libanais (Jean-Luc, 2026-12-05) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const LF = require('../server/libanais-formules');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('les 5 buffets libanais ont chacun leur nom, la formule dessous, adresses gardées', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const page = await (await fetch(base + '/saveurs-du-monde/buffet-libanais')).text();
    const i = page.indexOf('Nos buffets');
    assert.ok(i > 0);
    for (const [slug, titre] of LF.NOMS) {
      const [nom, formule] = titre.split(' — ');
      assert.ok(page.indexOf(`/saveurs-du-monde/${slug}"`) > i, slug);
      assert.ok(page.includes(`${nom}<span class="formule">${formule}</span>`), titre);
    }
    assert.doesNotMatch(page, />Buffet libanais<span class="formule">/);
    const fiche = await (await fetch(base + '/saveurs-du-monde/buffet-libanais-8-mezzes-1-plat-1-dessert')).text();
    assert.match(fiche, /Splendeurs de Baalbek/);
  } finally { srv.close(); }
});
