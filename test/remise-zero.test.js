'use strict';
/* Outils › Repartir de zéro (2026-12-08) : sauvegarde complète, effacement des demandes/devis/factures, numérotation remise, « Tout remettre ». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('repartir de zéro : efface demandes/devis/factures, garde les clients, remet D-0001, réversible', async () => {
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
  const an = new Date().getFullYear();
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'sophie durand', email: 'sophie@example.test', tel: '0699999999' } });
    for (let i = 0; i < 2; i++) await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } });
    const av = (await call('/api/admin/remise-a-zero')).j;
    assert.equal(av.effacees.find(x => x.coll === 'devis').n, 2);
    assert.ok(av.gardees.find(x => x.coll === 'clients').n >= 1);
    // sauvegarde complète téléchargeable
    const s = await call('/api/admin/remise-a-zero/sauvegarde');
    assert.equal(s.status, 200); assert.ok(s.j.nb > 10); assert.ok(Object.keys(s.j.documents).some(k => k.startsWith('devis/')));
    assert.ok(!Object.keys(s.j.documents).some(k => k.startsWith('_sessions/')), 'pas les sessions');
    // sans le mot : refusé
    assert.equal((await call('/api/admin/remise-a-zero', { method: 'POST', body: { confirmer: 'oui' } })).status, 400);
    const r = await call('/api/admin/remise-a-zero', { method: 'POST', body: { confirmer: 'effacer', numerosFactures: true } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(r.j.effacees.reduce((t, x) => t + x.n, 0), 0);
    assert.equal((await call('/api/admin/devis')).j.length ?? (await call('/api/admin/devis')).j.items?.length, 0);
    assert.ok((await call('/api/admin/clients/' + cl.j.id)).j, 'la fiche client est gardée');
    const n1 = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    assert.equal((await call('/api/admin/devis/' + n1)).j.numero, `D-${an}-0001`, 'numérotation remise');
    // tout remettre : les 2 anciens reviennent, le nouveau reste, le compteur ne recule pas
    const lot = r.j.lots[0].id;
    const rm = await call(`/api/admin/remise-a-zero/${lot}/remettre`, { method: 'POST', body: {} });
    assert.equal(rm.status, 200, JSON.stringify(rm.j));
    assert.equal((await call('/api/admin/remise-a-zero')).j.effacees.find(x => x.coll === 'devis').n, 3);
  } finally { srv.close(); }
});
