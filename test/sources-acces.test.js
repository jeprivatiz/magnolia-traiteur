'use strict';
/* « 📊 Opportunités reçues par source » : seulement le propriétaire et les personnes qu'il coche (Jean-Luc, 2026-12-26). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('chiffres par source : propriétaire seul, puis les personnes cochées', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port + '/api';
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0]; let j = null; try { j = await r.json(); } catch { /* */ } return { status: r.status, j }; }; };
  const chef = session(), admin = session(), com = session(), visiteur = session();
  const APP = '/admin/appels-telephone', ADS = '/admin/google-ads/depense', ACC = '/admin/sources-acces';
  const appel = { method: 'POST', body: { jour: '2026-12-25', n: 3 } };
  try {
    await chef('/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    for (const [prenom, email, droits] of [['Hermine', 'h', { admin: true }], ['Romain', 'r', {}]]) assert.equal((await chef('/admin/actions/equipe', { method: 'POST', body: { prenom, nomFamille: 'Essai', email: email + '@magnolia.test', password: 'provisoire-123', droits } })).status, 200);
    for (const [q, e] of [[admin, 'h'], [com, 'r']]) assert.equal((await q('/auth/login', { method: 'POST', body: { email: e + '@magnolia.test', password: 'provisoire-123' } })).status, 200);

    /* au départ : le propriétaire seul, même un autre administrateur ne voit rien */
    assert.equal((await chef(APP)).j.voir, true);
    assert.equal((await chef(APP, appel)).status, 200);
    assert.equal((await chef(ADS)).status, 409, 'autorisé (pas de clé Windsor en essai)');
    for (const q of [admin, com]) {
      assert.deepEqual((await q(APP)).j, { voir: false });
      for (const r of [await q(APP, appel), await q(ADS), await q(ACC), await q(ACC, { method: 'POST', body: { uid: 'x', voit: true } })]) assert.equal(r.status, 403);
    }
    assert.notEqual((await visiteur(APP)).status, 200);

    /* la liste à cocher : les autres comptes, sans le propriétaire */
    const L = (await chef(ACC)).j;
    assert.deepEqual(L.map(u => [u.email, u.voit, u.tout]).sort(), [['h@magnolia.test', false, true], ['r@magnolia.test', false, false]]);
    const idR = L.find(u => u.email[0] === 'r').id;
    assert.equal((await chef(ACC, { method: 'POST', body: { uid: 'inconnu', voit: true } })).status, 404);

    /* Romain coché : il voit, l'autre administrateur toujours pas, et Romain ne peut pas ouvrir à d'autres */
    assert.equal((await chef(ACC, { method: 'POST', body: { uid: idR, voit: true } })).status, 200);
    assert.equal((await com(APP)).j.jours['2026-12-25'].n, 3);
    assert.equal((await com(ADS)).status, 409);
    assert.equal((await com(ACC)).status, 403);
    assert.deepEqual((await admin(APP)).j, { voir: false });

    /* décoché : caché aussitôt */
    await chef(ACC, { method: 'POST', body: { uid: idR, voit: false } });
    assert.deepEqual((await com(APP)).j, { voir: false });
    assert.equal((await com(ADS)).status, 403);
  } finally { srv.close(); srv.closeAllConnections(); }
});
