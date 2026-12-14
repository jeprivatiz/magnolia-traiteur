'use strict';
/* Reportages photo et « Repartir de zéro » (Jean-Luc, 2026-12-14 : « je ne vois plus mes reportages ») :
   la remise à zéro ne les efface plus (client/date/lieu copiés dans bonArchive), et ceux d'un ancien lot se remettent seuls. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('reportages photo : gardés par Repartir de zéro, et remis depuis un ancien lot', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store;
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
    /* 1) un reportage lié à un bon : la remise à zéro efface le bon, garde le reportage avec son client et son lieu */
    await store.set('prepas/dv_a', { client: { nom: 'Sophie DURAND' }, evenement: { date: '2026-12-12', lieu: 'Hangar 14', ville: 'Paris' }, horaires: { debut: '19:00', fin: '23:00' } });
    await store.set('photoPresta/dv_a', { devisId: 'dv_a', photos: {}, rappels: [], prime: {} });
    const r = await call('/api/admin/remise-a-zero', { method: 'POST', body: { confirmer: 'EFFACER' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(await store.get('prepas/dv_a'), null);
    let L = (await call('/api/admin/photo-prestation')).j;
    const a = L.liste.find(x => x.devisId === 'dv_a');
    assert.ok(a, 'reportage gardé');
    assert.equal(a.client, 'Sophie DURAND'); assert.equal(a.date, '2026-12-12'); assert.equal(a.lieu, 'Hangar 14');
    assert.deepEqual(L.effaces, []);

    /* 2) un ancien lot (avant ce changement) qui avait effacé des reportages : bandeau + « Remettre » seulement les reportages */
    await store.set('_remiseAZero/z_old', { id: 'z_old', at: '2026-12-13T10:00:00Z', statut: 'effacé', nb: {}, docs: [
      ['devis/dv_b', { id: 'dv_b', clientNom: 'Marc PETIT', evenement: { date: '2026-12-10', lieu: 'Château de Villebon' } }],
      ['photoPresta/dv_b', { devisId: 'dv_b', photos: {}, rappels: [], prime: {} }],
      ['photoPresta/rp-x1', { devisId: 'rp-x1', libre: { motif: 'Autre', client: 'Visite traiteur', date: '2026-12-11', lieu: 'Massy' }, photos: {}, rappels: [], prime: {} }],
    ] });
    L = (await call('/api/admin/photo-prestation')).j;
    assert.deepEqual(L.effaces.map(x => [x.lot, x.n]), [['z_old', 2]]);
    const m = await call('/api/admin/remise-a-zero/z_old/remettre-reportages', { method: 'POST' });
    assert.equal(m.j.remis, 2);
    assert.equal(await store.get('devis/dv_b'), null, 'le devis de test reste effacé');
    L = (await call('/api/admin/photo-prestation')).j;
    assert.deepEqual(L.effaces, []);
    const b = L.liste.find(x => x.devisId === 'dv_b');
    assert.equal(b.client, 'Marc PETIT'); assert.equal(b.lieu, 'Château de Villebon');
    assert.ok(L.liste.some(x => x.devisId === 'rp-x1'));
  } finally { srv.close(); }
});
