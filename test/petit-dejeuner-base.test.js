'use strict';
/* Accueil café ou petit-déjeuner de base (Jean-Luc, 2026-12-07) : vrai prix, minimum 10 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/petit-dejeuner-base');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Petit-déjeuner de base : 10,90 € TTC, 10 personnes, plus de « Sur devis », description sous le prix', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const html = await (await fetch(base + '/petits-dejeuners/' + B.SLUG)).text();
    assert.match(html, /10,90/);
    assert.match(html, /2 mini viennoiseries pur beurre/);
    assert.match(html, /20 cl par personne/);
    assert.doesNotMatch(html, /Sur devis/);
    assert.match(html, /"minValue":10\b/);
    assert.doesNotMatch(html, /Minimum 20 personnes/);
  } finally { srv.close(); }
});
