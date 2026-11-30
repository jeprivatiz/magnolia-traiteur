'use strict';
/* Haricots rouges (Jean-Luc, 2026-11-30) : la fiche dit clairement qu'il n'y a aucun des 14 allergènes réglementaires. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('haricots rouges : « Aucun des 14 allergènes » sur la fiche', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const c = await app.locals.catalogue.get();
    const hr = c.produits.filter(p => /^haricots? rouges?/i.test(p.titre || ''));
    assert.ok(hr.length >= 1, 'au moins une fiche Haricots rouges');
    for (const p of hr) {
      assert.equal(p.sansAllergene, true, p.slug);
      assert.deepEqual(p.allergenes, [], p.slug);
      const html = await (await fetch(`${base}/${p.rubrique}/${p.slug}`)).text();
      assert.match(html, /Aucun des 14 allergènes réglementaires dans la recette/, p.slug);
      assert.match(html, /Merci de nous contacter pour parler des produits/, p.slug);
    }
    /* une autre fiche sans case cochée garde « sur simple demande » */
    const autre = c.produits.find(p => !p.sansAllergene && !(p.allergenes || []).length && (p.tva || 10) === 10 && p.statut !== 'masque' && p.rubrique);
    if (autre) assert.doesNotMatch(await (await fetch(`${base}/${autre.rubrique}/${autre.slug}`)).text(), /Aucun des 14 allergènes/);
    console.log(hr.map(p => `${p.slug} (${p.sous}) → ${p.rubrique}/${p.slug}`).join('\n'));
  } finally { srv.close(); }
});
