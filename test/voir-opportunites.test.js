'use strict';
/* Jean-Luc, 2026-12-30 : Hermine (préparation des commandes) voit toutes les opportunités, Opps validées comprises ;
   Romain, commercial, ne voit que ses clients, par aucun chemin (liste, adresse directe, devis, fiche client, entreprise, déroulés). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('Hermine voit tout, Romain seulement ses clients', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index'), log = { log() {}, warn() {}, error() {}, info() {} };
  const lancer = async () => { const app = await createApp({ env, noTimers: true, log }), srv = app.listen(0); return { app, srv, store: app.locals.store, base: 'http://127.0.0.1:' + srv.address().port }; };
  let s = await lancer();
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(s.base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0]; let j = null; try { j = await r.json(); } catch { /* */ } return { status: r.status, j }; }; };
  const chef = session(), romain = session(), hermine = session(), A = '/api/admin';
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    for (const [prenom, nomFamille, droits] of [['Romain', 'Goujon', { toutes: true, devisSignes: true, produits: true }], ['Taylor', 'Mokekola', {}], ['Hermine', 'Mihranian', {}]])
      assert.equal((await chef(A + '/actions/equipe', { method: 'POST', body: { prenom, nomFamille, email: prenom[0].toLowerCase() + '@magnolia.test', password: 'provisoire-123', droits } })).status, 200);
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    await s.store.set('entreprises/e1', { id: 'e1', nom: 'ACME' });
    for (const [k, commercial] of [['a', 'Romain GOUJON'], ['b', 'Taylor MOKEKOLA'], ['d', '']]) {
      await s.store.set('clients/c_' + k, { id: 'c_' + k, nom: 'Client ' + k, email: k + '@example.test', societe: 'ACME', entrepriseId: 'e1' });
      await s.store.set('demandes/d_' + k, { id: 'd_' + k, ref: 'R-2026-900' + k, clientId: 'c_' + k, commercial, statut: 'accord', contact: { nom: 'Client ' + k, email: k + '@example.test' }, evenement: { date }, createdAt: '2026-12-01T10:00:00Z' });
      await s.store.set('devis/v_' + k, { id: 'v_' + k, numero: 'D-2026-900' + k, demandeId: 'd_' + k, clientId: 'c_' + k, clientNom: 'Client ' + k, commercial: commercial ? { nom: commercial } : null, statut: 'accepte', evenement: { date }, lignes: [{ designation: 'Buffet', qte: 1, puCents: 100000, tva: 10 }], createdAt: '2026-12-01T10:00:00Z', teamleader: { repris: true, numero: k, payeCents: 50000, reglements: [] } });
      await s.store.set('deroulesEnvois/x_' + k, { id: 'x_' + k, devisId: 'v_' + k, nomClient: 'Client ' + k, token: 'jeton-de-test-1234' + k, createdAt: '2026-12-02T10:00:00Z' });
      await s.store.set('_outbox/o_' + k, { kind: 'email', at: '2026-12-02T10:00:00Z', payload: { to: [{ email: k + '@example.test' }], subject: 'Votre devis D-2026-900' + k }, result: {} });
    }
    await new Promise(r => { s.srv.close(r); s.srv.closeAllConnections(); });
    await s.store.flush(); s = await lancer();
    for (const [q, e] of [[romain, 'r'], [hermine, 'h']]) assert.equal((await q('/api/auth/login', { method: 'POST', body: { email: e + '@magnolia.test', password: 'provisoire-123' } })).status, 200);

    const eq = (await chef(A + '/actions/equipe')).j, u = m => eq.find(x => x.email === m + '@magnolia.test');
    assert.equal(u('h').droits.toutes, true); assert.equal(u('h').droits.validees, true); assert.equal(u('h').droits.admin, false); assert.equal(u('h').droits.prix, false, 'aucun autre droit');
    assert.equal(u('r').droits.toutes, false); assert.deepEqual(u('r').partage, []); assert.equal(u('r').droits.devisSignes, true, 'garde « Modifier un devis signé »'); assert.equal(u('r').droits.produits, true);
    assert.deepEqual(u('t').partage, [u('r').id], 'Taylor : rien de changé');

    const ids = async (q, r) => (await q(A + r)).j.map(x => x.id).sort();
    assert.deepEqual(await ids(hermine, '/demandes'), ['d_a', 'd_b', 'd_d']); assert.deepEqual(await ids(hermine, '/devis'), ['v_a', 'v_b', 'v_d']);
    assert.deepEqual(await ids(romain, '/demandes'), ['d_a', 'd_d']); assert.deepEqual(await ids(romain, '/devis'), ['v_a', 'v_d']);
    const ov = async q => (await q(A + '/actions/opps-validees')).j, H = await ov(hermine), R = await ov(romain);
    assert.equal(H.tous, true); assert.equal(H.liste.length, 3); assert.equal(R.tous, false); assert.equal(R.liste.length, 1); assert.deepEqual(H.lots, []);

    /* Romain : l'autre commercial par aucun chemin, sa propre fiche partout */
    for (const [m, r] of [['GET', '/demandes/d_'], ['GET', '/devis/v_'], ['GET', '/prepa/v_'], ['GET', '/devis/v_#/apercu'], ['GET', '/boite/opportunite/d_'], ['GET', '/actions/messages-client/d_'], ['GET', '/deroules/preparer?devis=v_'], ['POST', '/actions/modele-devis/v_'], ['POST', '/actions/discussion/d_']]) {
      const va = async (q, k) => (await q(A + (r.includes('#') ? r.replace('#', k) : r + k), { method: m, ...(m === 'POST' ? { body: { texte: 'bonjour' } } : {}) })).status;
      assert.equal(await va(romain, 'b'), 404, r); assert.equal(await va(romain, 'a'), 200, r); assert.equal(await va(hermine, 'b'), 200, r);
    }
    const sans = async r => assert.ok(!/90 ?0b|900b|v_b|d_b/.test(JSON.stringify((await romain(A + r)).j)), r);
    for (const r of ['/clients/c_b', '/actions/historique-client/c_b', '/entreprises/e1', '/deroules', '/prepa', '/actions/agenda', '/stats', '/actions/rappels', '/regles/affaires']) await sans(r);
    assert.deepEqual((await romain(A + '/entreprises/e1')).j.devis.map(x => x.id).sort(), ['v_a', 'v_d']); assert.equal((await hermine(A + '/entreprises/e1')).j.devis.length, 3);
    assert.ok(JSON.stringify((await hermine(A + '/actions/historique-client/c_b')).j).includes('D-2026-900b'));
    assert.ok((await romain(A + '/actions/historique-client/c_a')).j.events.some(e => e.type === 'email'), 'ses propres envois restent');

    /* réglage changé à la main : la reprise ne le remet pas */
    await chef(A + '/actions/equipe/' + u('r').id, { method: 'PATCH', body: { partage: [u('t').id] } });
    await new Promise(r => { s.srv.close(r); s.srv.closeAllConnections(); });
    await s.store.flush(); s = await lancer();
    assert.deepEqual(await ids(romain, '/demandes'), ['d_a', 'd_b', 'd_d']);
  } finally { s.srv.close(); s.srv.closeAllConnections(); }
});
