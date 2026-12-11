'use strict';
/* Jean-Luc 2026-12-11 : « afficher la gestion des stocks pour tout le monde » : droit stock pour tous les comptes. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DR = require('../server/droits');

test('Stock pour tout le monde : modèles, comptes créés, comptes existants', async () => {
  for (const m of Object.values(DR.MODELES)) assert.equal(DR.nettoyer(m.droits).stock, true, m.nom);
  assert.equal(DR.droitsDe({ role: 'collab' }).stock, true, 'ancien collaborateur');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const quiet = { log() {}, warn() {}, error() {}, info() {} };
  let app = await createApp({ env, noTimers: true, log: quiet });
  const st = app.locals.store;
  /* un compte d'avant, sans le droit stock */
  await st.set('_users/u_vieux', { id: 'u_vieux', email: 'vieux@magnolia.test', name: 'Stéphanie TEST', role: 'collab', droits: { diffusion: true } });
  await st.set('_migr/stockPourTous', null);
  await st.flush();
  app = await createApp({ env, noTimers: true, log: quiet });
  const u = await app.locals.store.get('_users/u_vieux');
  assert.equal(u.droits.stock, true);
  assert.equal(u.droits.diffusion, true);
  /* compte créé avec des droits choisis : stock coché d'office */
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (p, { method = 'GET', body } = {}) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const r = await call('/api/admin/actions/equipe', { method: 'POST', body: { email: 'neuf@magnolia.test', prenom: 'Neuf', nomFamille: 'COMPTE', password: 'mot-de-passe-5-essai', droits: { diffusion: true } } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const n = (await app.locals.store.list('_users')).find(d => d.data.email === 'neuf@magnolia.test');
    assert.equal(DR.droitsDe(n.data).stock, true);
  } finally { srv.close(); }
});
