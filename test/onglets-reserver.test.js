'use strict';
/* Onglet de l'équipe glissé par le propriétaire dans « Mon espace perso » : réservé à lui, vraiment fermé aux autres (Jean-Luc, 2026-12-27). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

test('réserver un onglet : fermé aux autres côté serveur, ouvert aux personnes cochées, puis rendu à l’équipe', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port + '/api';
  const session = () => { let cookie = ''; return async (u, body, method = body ? 'POST' : 'GET') => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0]; let j = null; try { j = await r.json(); } catch { /* */ } return { status: r.status, j }; }; };
  const chef = session(), admin = session(), com = session(), ACC = '/admin/onglets-acces';
  const st = async (q, u) => (await q('/admin' + u)).status;
  try {
    await chef('/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    for (const [prenom, email, droits] of [['Hermine', 'h', { admin: true }], ['Romain', 'r', {}]]) assert.equal((await chef('/admin/actions/equipe', { prenom, nomFamille: 'Essai', email: email + '@magnolia.test', password: 'provisoire-123', droits })).status, 200);
    for (const [q, e] of [[admin, 'h'], [com, 'r']]) await q('/auth/login', { email: e + '@magnolia.test', password: 'provisoire-123' });
    for (const q of [chef, admin, com]) assert.equal(await st(q, '/statistiques'), 200);

    /* seul le propriétaire peut réserver ; ranger son propre menu ne ferme rien aux autres */
    for (const q of [admin, com]) assert.equal((await q(ACC, { onglet: 'statistiques', reserve: true })).status, 403);
    await com('/admin/moi/menu', { menu: { equipe: ['crm'], crm: [], perso: ['statistiques'] } });
    assert.equal(await st(admin, '/statistiques'), 200);
    for (const k of ['', 'gmail', 'blog', 'constructor']) assert.equal((await chef(ACC, { onglet: k, reserve: true })).status, 400, k);

    assert.deepEqual((await chef(ACC, { onglet: 'statistiques', reserve: true })).j.reserves, ['statistiques']);
    assert.deepEqual((await chef('/session')).j.reserves, ['statistiques']);
    assert.equal(await st(chef, '/statistiques'), 200);
    for (const q of [admin, com]) {
      const s = (await q('/session')).j; assert.deepEqual(s.fermes, ['statistiques']); assert.equal(s.reserves, undefined);
      for (const u of ['/statistiques', '/Statistiques', '/%73tatistiques', '/statistiques/']) assert.equal(await st(q, u), 403, u);
      assert.equal(await st(q, '/devis'), 200);
    }
    /* personne cochée : retrouve son accès, sans droit en plus */
    const uid = (await chef(ACC)).j.find(u => u.email === 'r@magnolia.test').id;
    assert.equal((await chef(ACC, { onglet: 'statistiques', uid, gere: true })).status, 200);
    assert.equal(await st(com, '/statistiques'), 200); assert.equal(await st(admin, '/statistiques'), 403);
    /* rendu à l'équipe, puis « Annuler » garde les personnes cochées ; réserver à nouveau repart de zéro */
    await chef(ACC, { onglet: 'statistiques', reserve: false });
    assert.equal(await st(admin, '/statistiques'), 200); assert.deepEqual((await admin('/session')).j.fermes, []);
    await chef(ACC, { onglet: 'statistiques', reserve: true, garder: true });
    assert.equal(await st(com, '/statistiques'), 200);
    await chef(ACC, { onglet: 'statistiques', reserve: true });
    assert.equal(await st(com, '/statistiques'), 403);
    /* adresses à deux étages : seule la partie de l'onglet est fermée */
    await chef(ACC, { onglet: 'depenses', reserve: true });
    assert.equal(await st(admin, '/actions/depenses'), 403); assert.equal(await st(admin, '/actions/%64epenses'), 403); assert.equal(await st(admin, '/actions/equipe'), 200);
    await chef(ACC, { onglet: ['statistiques', 'depenses'], reserve: false });
    assert.equal(await st(admin, '/actions/depenses'), 200);
  } finally { srv.close(); srv.closeAllConnections(); }
});

test('mêmes onglets réservables côté écran et côté serveur', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/admin/admin.js'), 'utf8'), { RESERVABLES, ONGLETS } = require('../server/onglets-acces');
  const i = src.indexOf('  const RESERVABLES = ['), E = vm.runInNewContext(src.slice(i, src.indexOf('  const reserve = ', i)) + ' JSON.stringify([RESERVABLES, RES_SEULS])');
  const [ecran, seuls] = JSON.parse(E);
  assert.deepEqual([...ecran].sort(), Object.keys(RESERVABLES).sort());
  assert.ok(seuls.every(k => RESERVABLES[k].routes.length));
  assert.ok(!ecran.some(k => ONGLETS[k]));
});
