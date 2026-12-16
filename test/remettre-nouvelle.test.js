'use strict';
/* Jean-Luc, 2026-12-16 : « ↩ Remettre en Nouvelles opportunités » renvoie une fiche des Opportunités en cours
   vers Nouvelles opportunités, sans commercial, sans rien perdre (devis, notes, historique). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { aTraiter } = require('../server/teamleader');

test('remettre une opportunité en cours dans Nouvelles opportunités, puis la reprendre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; };
  const store = app.locals.store;
  try {
    await store.set('clients/cl1', { id: 'cl1', nom: 'Paul MARTIN', email: 'paul@example.test', journal: [] });
    await store.set('demandes/dm1', { id: 'dm1', ref: 'D-1', type: 'devis', statut: 'devis_envoye', clientId: 'cl1', contact: { nom: 'Paul MARTIN', email: 'paul@example.test' }, notes: 'note gardée',
      historique: [{ at: '2026-12-01T10:00:00Z', statut: 'demande', par: 'site' }], commercial: 'Romain GOUJON', priseEnCharge: { at: '2026-12-01T11:00:00Z', par: 'Romain GOUJON', quoi: 'devis' }, createdAt: '2026-12-01T10:00:00Z' });
    await store.set('devis/dv1', { id: 'dv1', demandeId: 'dm1', statut: 'envoye', commercial: 'Romain GOUJON', lignes: [] });
    const dv = () => store.list('devis').then(l => l.map(x => x.data));
    assert.equal(aTraiter(await store.get('demandes/dm1'), await dv()), false, 'au départ : en cours');
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const r = await call('/api/admin/actions/remettre-nouvelle/dm1', { method: 'POST' });
    assert.equal(r.status, 200);
    const d = await store.get('demandes/dm1');
    assert.ok(aTraiter(d, await dv()), 'revenue dans Nouvelles opportunités');
    assert.equal(d.commercial, ''); assert.ok(!d.priseEnCharge);
    assert.equal(d.remiseNouvelle.ancienCommercial, 'Romain GOUJON');
    assert.equal(d.notes, 'note gardée'); assert.equal(d.historique.length, 1); assert.equal(d.statut, 'devis_envoye');
    assert.ok(await store.get('devis/dv1'), 'devis gardé');
    const c = await store.get('clients/cl1');
    assert.ok(c.journal.some(j => /Nouvelles opportunités/.test(j.texte)), 'noté dans l’historique du client');
    /* reprise : « Je prends ce client » la remet en cours */
    assert.equal((await call('/api/admin/actions/prendre-demande/dm1', { method: 'POST' })).status, 200);
    assert.equal(aTraiter(await store.get('demandes/dm1'), await dv()), false);
  } finally { srv.close(); }
});
