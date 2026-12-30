'use strict';
/* Stéphanie et Jean-Luc, 2026-12-30 : voir au même endroit tous les devis et bons de commande d'un client, même avec deux fiches */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { grouper } = require('../server/devis-client');

const G = (devis, clients, extra = {}) => { const g = grouper({ devis, clients: new Map(clients.map(c => [c.id, c])), demandes: new Map(), ...extra }); return (a, b) => g.get(a) === g.get(b); };

test('même client : fiche, e-mail ou téléphone, jamais le nom seul', () => {
  const m = G([{ id: '1', clientId: 'a' }, { id: '2', clientId: 'a' }, { id: '3', clientId: 'b' }, { id: '4', clientId: 'c' }, { id: '5', clientId: 'd' }, { id: '6' }, { id: '7' }],
    [{ id: 'a', nom: 'Elodie V', email: 'Elodie@x.fr', tel: '06 12 34 56 78' }, { id: 'b', nom: 'Elodie V', email: 'relais@abc.fr', telE164: '+33612345678' }, { id: 'c', nom: 'Elodie V', email: 'autre@x.fr' }, { id: 'd', nom: 'V Elodie', email: 'elodie@x.fr' }]);
  assert.ok(m('1', '2')); assert.ok(m('1', '3')); assert.ok(m('3', '5')); assert.ok(!m('1', '4')); assert.ok(!m('6', '7'));
});
test('nos coordonnées et les numéros passe-partout ne relient personne', () => {
  const dv = [1, 2, 3, 4, 5].map(i => ({ id: '' + i, clientId: 'c' + i })), cl = t => dv.map((d, i) => ({ id: d.clientId, nom: 'Client ' + i, tel: t }));
  assert.ok(!G(dv, cl('06 11 22 33 44'))('1', '2'));
  assert.ok(!G(dv.slice(0, 2), cl('07 63 66 98 92'), { nous: ['07 63 66 98 92'] })('1', '2'));
  assert.ok(!G(dv.slice(0, 2), cl('0000000000'))('1', '2'));
});
test('routes : les 3 devis réunis, état du bon, et rien des autres commerciaux', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index'), app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), store = app.locals.store, A = `http://127.0.0.1:${srv.address().port}`;
  const session = () => { let cookie = ''; return async (u, body) => { const r = await fetch(A + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; }; };
  const chef = session(), taylor = session(), X = '/api/admin/actions/';
  try {
    await chef('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    assert.equal((await chef(X + 'equipe', { prenom: 'Taylor', nomFamille: 'Essai', email: 't@magnolia.test', password: 'provisoire-123', droits: {} })).status, 200);
    await taylor('/api/auth/login', { email: 't@magnolia.test', password: 'provisoire-123' });
    await store.set('clients/a', { id: 'a', nom: 'Elodie VARZEAS', email: 'e@example.test', tel: '0612345678' });
    await store.set('clients/b', { id: 'b', nom: 'Elodie VARZEAS', email: 'relais@example.test', tel: '06 12 34 56 78' });
    const L = [{ designation: 'Buffet', qte: 10, puCents: 1000, tva: 10 }];
    for (const [i, c, com, statut] of [[1, 'a', 'Taylor ESSAI', 'accepte'], [2, 'b', 'Taylor ESSAI', 'envoye'], [3, 'b', 'Romain GOUJON', 'envoye']])
      await store.set('devis/v' + i, { id: 'v' + i, numero: 'D-' + i, clientId: c, clientNom: 'Elodie VARZEAS', commercial: { nom: com }, statut, lignes: L, evenement: {}, createdAt: `2026-12-0${i}T10:00:00Z` });
    let r = await chef(X + 'devis-du-client/v1');
    assert.deepEqual(r.j.devis.map(d => [d.id, d.ttcCents, d.bon]), [['v3', 10000, ''], ['v2', 10000, ''], ['v1', 10000, 'afaire']]);
    assert.deepEqual((await chef(X + 'devis-memes-clients')).j, { v1: 3, v2: 3, v3: 3 });
    await store.set('prepas/v1', { client: {}, lignes: [] });
    assert.equal((await chef(X + 'devis-du-client/v2')).j.devis[2].bon, 'fait');
    assert.deepEqual((await taylor(X + 'devis-du-client/v1')).j.devis.map(d => d.id), ['v2', 'v1']);
    assert.deepEqual((await taylor(X + 'devis-memes-clients')).j, { v1: 2, v2: 2 });
    assert.equal((await taylor(X + 'devis-du-client/v3')).status, 404);
  } finally { srv.close(); srv.closeAllConnections(); }
});
