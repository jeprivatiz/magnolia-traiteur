'use strict';
/* « 📦 Archiver » les opportunités cochées du Suivi client (Jean-Luc, 2026-12-12) : cachées, jamais effacées, désarchivables. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('archiver puis désarchiver des opportunités', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ids = [];
    for (const nom of ['Test UN', 'Test DEUX', 'Vrai CLIENT']) {
      const id = 'dm' + ids.length + 'x';
      await app.locals.store.set('demandes/' + id, { id, ref: 'D-' + id, type: 'devis', contact: { nom, email: 'a' + ids.length + '@example.test' }, statut: 'discussion', priseEnCharge: { at: new Date().toISOString() }, createdAt: new Date().toISOString() });
      ids.push(id);
    }
    const avant = (await call('/api/admin/stats')).j.parStatut.discussion;
    assert.equal(avant, 3);
    assert.equal((await call('/api/admin/actions/archiver-demandes', { method: 'POST', body: { ids: [] } })).status, 400);
    const r = await call('/api/admin/actions/archiver-demandes', { method: 'POST', body: { ids: ids.slice(0, 2), archive: true } });
    assert.equal(r.status, 200); assert.equal(r.j.n, 2);
    const d0 = (await call('/api/admin/demandes/' + ids[0])).j;
    assert.ok(d0.archive?.at, 'marquée archivée, pas effacée');
    assert.equal((await call('/api/admin/stats')).j.parStatut.discussion, 1, 'hors des compteurs du tableau de bord');
    // un enregistrement ordinaire de la fiche ne la désarchive pas, et ne peut pas archiver
    await call('/api/admin/demandes/' + ids[0], { method: 'PUT', body: { ...d0, archive: undefined, notes: 'x' } });
    assert.ok((await call('/api/admin/demandes/' + ids[0])).j.archive);
    const d2 = (await call('/api/admin/demandes/' + ids[2])).j;
    await call('/api/admin/demandes/' + ids[2], { method: 'PUT', body: { ...d2, archive: { at: 'x' } } });
    assert.ok(!(await call('/api/admin/demandes/' + ids[2])).j.archive);
    // désarchiver
    assert.equal((await call('/api/admin/actions/archiver-demandes', { method: 'POST', body: { ids: [ids[0]], archive: false } })).j.n, 1);
    assert.ok(!(await call('/api/admin/demandes/' + ids[0])).j.archive);
    assert.equal((await call('/api/admin/stats')).j.parStatut.discussion, 2);
  } finally { srv.close(); }
});
