'use strict';
/* Devis supprimé = gardé dans Devis › Archivés (Jean-Luc, 2026-12-31) : server/devis-archives.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('devis supprimé : gardé dans Archivés, relisible, remis dans la liste ; signé protégé ; chacun les siens', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-dva-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const app = await require('../server/index').createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  const client = () => { let cookie = ''; return async (u, method = 'GET', body) => {
    const r = await fetch(base + u, { method, headers: { 'x-mg': '1', cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  }; };
  const chef = client(), com = client(), anonyme = client(), V = '/api/admin/devis/', X = '/api/admin/actions/devis-archives';
  try {
    assert.equal((await chef('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
    const modele = (await store.list('_users'))[0].data, champ = Object.keys(modele).find(k => /^\$2/.test(String(modele[k])));
    await store.set('_users/com', { ...modele, id: 'com', email: 'romain@magnolia.test', name: 'Romain TEST', role: 'collab', droits: { diffusion: true }, [champ]: require('bcryptjs').hashSync('mot-de-passe-essai', 4) });
    await store.set('_useremail/' + require('../server/util').sha('romain@magnolia.test'), { id: 'com' });
    assert.equal((await com('/api/auth/login', 'POST', { email: 'romain@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
    const dv = (id, nom, statut) => store.set('devis/' + id, { id, numero: 'D-' + id, token: 'jeton-' + id + '-0123456789', statut, clientNom: 'Client ' + id, commercial: { nom }, evenement: { type: 'Mariage', invites: 40 }, lignes: [{ designation: 'Buffet', qte: 40, puCents: 2500, tva: 10 }], createdAt: '2026-12-31T08:00:00.000Z' });
    await dv('v_un', 'Romain TEST', 'envoye'); await dv('v_deux', 'Autre PERSONNE', 'brouillon'); await dv('v_signe', 'Romain TEST', 'accepte');

    assert.equal((await chef(V + 'v_signe', 'DELETE')).status, 400);
    for (const id of ['v_un', 'v_deux']) assert.equal((await chef(V + id, 'DELETE')).status, 200);
    assert.deepEqual((await chef('/api/admin/devis')).j.map(d => d.id), ['v_signe']);
    const L = (await chef(X)).j, un = L.find(d => d.numero === 'D-v_un');
    assert.equal(L.length, 2); assert.equal(un.client, 'Client v_un'); assert.equal(un.statut, 'envoye'); assert.equal(un.ttcCents, 100000); assert.ok(un.le);
    const vue = await chef(`${X}/${un.cle}/apercu`); assert.equal(vue.status, 200); assert.match(vue.j, /D-v_un/);

    /* droits : anonyme refusé, un commercial ne voit que les siens et ne remet rien sans le droit */
    assert.equal((await anonyme(X)).status, 401);
    assert.deepEqual((await com(X)).j.map(d => d.numero), ['D-v_un']);
    const deux = L.find(d => d.numero === 'D-v_deux');
    assert.equal((await com(`${X}/${deux.cle}/apercu`)).status, 404);
    assert.equal((await com(`${X}/${un.cle}/restaurer`, 'POST', {})).status, 403);

    /* remis dans la liste, identique ; plus dans Archivés ; supprimé à nouveau = une seule ligne */
    assert.equal((await chef(`${X}/${un.cle}/restaurer`, 'POST', {})).j.id, 'v_un');
    assert.equal((await store.get('devis/v_un')).numero, 'D-v_un');
    assert.deepEqual((await chef(X)).j.map(d => d.numero), ['D-v_deux']);
    assert.equal((await chef(`${X}/${un.cle}/restaurer`, 'POST', {})).status, 404);
    await chef(V + 'v_un', 'DELETE'); assert.equal((await chef(X)).j.length, 2);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
