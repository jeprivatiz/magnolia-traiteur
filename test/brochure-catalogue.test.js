'use strict';
/* Brochure en mode catalogue (Jean-Luc, 2026-12-23) : page par page, lien à envoyer, version « impression » du PDF intacte. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('brochure : catalogue à feuilleter, envoi du lien, impression inchangée', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const r = await fetch(base + '/brochure?page=6');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-encoding'), 'gzip', 'page compressée');
    const h = await r.text();
    for (const id of ['cat-prec', 'cat-suiv', 'cat-som', 'cat-loupe', 'cat-envoyer', 'cat-mail', 'cat-sms', 'cat-wa', 'cat-copie']) assert.ok(h.includes(`id="${id}"`), id);
    assert.match(h, /src="\/js\/brochure\.js/);
    const corps = h.slice(h.indexOf('</dialog>'));
    assert.doesNotMatch(corps, /<img (?!loading="lazy")/, 'photos chargées au fil des pages');
    const n = (h.match(/class="pg /g) || []).length;
    assert.match(h, new RegExp(`max="${n}"`));
    const image = /property="og:image" content="([^"]+)"/.exec(h)[1];
    assert.equal((await fetch(image)).status, 200, 'image de l’aperçu du lien');
    const imp = await (await fetch(base + '/brochure?impression')).text();
    assert.doesNotMatch(imp, /id="cat"|cat-js|loading="lazy"|<script/, 'PDF : pages seules');
    assert.equal((imp.match(/class="pg /g) || []).length, n);
    const env = await (await fetch(base + '/envoyer-la-brochure')).text();
    assert.match(env, /wa\.me\/\?text=[^"]*%2Fbrochure"/, 'le lien envoyé ouvre le catalogue');
  } finally { srv.close(); }
});

test('brochure : la couverture annonce l’année qui vient dès décembre', () => {
  const { anneeBrochure } = require('../server/brochure');
  assert.equal(anneeBrochure(new Date(2026, 11, 24)), 2027);
  assert.equal(anneeBrochure(new Date(2027, 0, 2)), 2027);
  assert.equal(anneeBrochure(new Date(2027, 10, 30)), 2027);
});
