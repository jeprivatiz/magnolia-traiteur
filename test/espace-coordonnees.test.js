'use strict';
/* Mon espace › Modifier mes coordonnées — prénom composé : fiche « Jean-Luc BERNARD » dont la case Prénom vaut « Jean » → le client corrige en « Jean-Luc » (bug du 2026-12-08 : rien n'était enregistré) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const R = path.join(__dirname, '..');
test('Mon espace : prénom composé enregistré', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mgc-'));
  const { createApp } = require(R + '/server/index');
  const brevo = { live: false, async sendEmail() { return {}; }, async sendSms() { return {}; } };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'a@b.test', ADMIN_PASSWORD: 'xxxxxxxxxxxx', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const store = app.locals.store;
  await store.set('clients/c1', { id: 'c1', nom: 'Jean-Luc BERNARD', prenom: 'Jean', nomFamille: 'BERNARD', email: 'jl@exemple.fr', tel: '0658226969', genre: 'client' });
  const ct = 'cookie-compose-1';
  await store.set('_csessions/' + crypto.createHash('sha256').update(ct).digest('hex'), { clientId: 'c1', expires: Date.now() + 864e5 });
  const H = { 'content-type': 'application/json', 'x-mg': '1', cookie: 'mg_c=' + ct, origin: base };
  let page = await (await fetch(base + '/espace-client?o=infos', { headers: H })).text();
  assert.match(page, /<dt>Prénom<\/dt><dd>Jean<\/dd>/);
  const r = await fetch(base + '/api/client/coordonnees', { method: 'POST', headers: H, body: JSON.stringify({ prenom: 'jean-luc', nomFamille: 'Bernard', societe: '', tel: '0658226969', adresse: '', cp: '', ville: '' }) });
  assert.equal(r.status, 200);
  const c = await store.get('clients/c1');
  assert.equal(c.prenom, 'Jean-Luc'); assert.equal(c.nom, 'Jean-Luc BERNARD'); assert.match(c.journal.at(-1).texte, /Prénom « Jean » → « Jean-Luc »/);
  page = await (await fetch(base + '/espace-client?o=infos', { headers: H })).text();
  assert.match(page, /<dt>Prénom<\/dt><dd>Jean-Luc<\/dd>/); assert.match(page, /Bonjour Jean-Luc/);
  srv.close();
});
