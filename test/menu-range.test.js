'use strict';
/* Menu du back-office rangé à la main (Jean-Luc, 2026-12-27) : un rangement par compte, la place seulement, jamais les droits, aucun onglet perdu. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

test('rangement du menu : gardé par compte, sans toucher aux droits', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port + '/api';
  const session = () => { let cookie = ''; return async (u, body, method = body ? 'POST' : 'GET') => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0]; let j = null; try { j = await r.json(); } catch { /* */ } return { status: r.status, j }; }; };
  const chef = session(), com = session(), menu = { equipe: ['', 'agenda', 'crm', '-', 'lieux'], crm: ['suivi'], perso: ['tarifs', 'blog'] };
  try {
    assert.equal((await chef('/admin/moi/menu', { menu })).status, 401);
    await chef('/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    assert.equal((await chef('/session')).j.menu, null);
    assert.equal((await chef('/admin/actions/equipe', { prenom: 'Romain', nomFamille: 'Essai', email: 'r@magnolia.test', password: 'provisoire-123', droits: {} })).status, 200);
    await com('/auth/login', { email: 'r@magnolia.test', password: 'provisoire-123' });
    assert.equal((await chef('/admin/moi/menu', { menu })).status, 200);
    assert.deepEqual((await chef('/session')).j.menu, menu);
    /* l'autre compte garde son menu ; ranger « Tarif partenaire » chez soi n'ouvre rien */
    assert.equal((await com('/session')).j.menu, null);
    assert.equal((await com('/admin/moi/menu', { menu })).status, 200);
    assert.deepEqual((await com('/session')).j.onglets, []);
    assert.equal((await com('/admin/tarifs')).status, 403);
    for (const m of [null, {}, { ...menu, crm: 'suivi' }, { ...menu, perso: ['<b>'] }, { ...menu, perso: Array(101).fill('blog') }]) assert.equal((await chef('/admin/moi/menu', { menu: m })).status, 400);
    assert.equal((await chef('/admin/moi/menu', { origine: true })).status, 200);
    assert.equal((await chef('/session')).j.menu, null);
  } finally { srv.close(); }
});

test('rangement du menu : aucun onglet perdu ni en double', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/admin/admin.js'), 'utf8');
  const bout = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i > 0 && j > i, a); return src.slice(i, j); };
  const R = vm.runInNewContext(`let session = {}; ${bout('  const PERSO = [', '  /* onglets réservés')} ${bout('  const CRM = [', '  const mem = ')} ${bout('  const MR_SECT', '  const MR_ICO')} ${bout('  function menuRange()', '  const dansCrm')} ({ MENU, ranger: m => { session.menu = m; return JSON.stringify(menuRange()); } })`), ranger = m => JSON.parse(R.ranger(m));
  const cles = [...R.MENU].map(m => m[0]).filter(k => k !== '-').sort(), tous = r => [...r.equipe, ...r.crm, ...r.perso].filter(k => k !== '-').sort();
  const orig = ranger(null);
  assert.deepEqual(tous(orig), [...cles]);
  /* « Tarif partenaire » glissé dans Mon espace perso */
  const m = { ...orig, crm: orig.crm.filter(k => k !== 'tarifs'), perso: ['tarifs', ...orig.perso] };
  assert.deepEqual(ranger(m), m);
  /* onglets absents du rangement (nouveaux) : à côté de leur voisin d'origine ; inconnus et doublons ignorés */
  const r = ranger({ equipe: ['lieux', 'crm', 'disparu', ''], crm: ['suivi', 'lieux', 'crm'], perso: ['-', 'blog'] });
  assert.deepEqual(tous(r), [...cles]);
  assert.equal(r.equipe[0], 'lieux'); assert.equal(r.equipe[r.equipe.indexOf('') + 1], 'agenda');
  assert.equal(r.crm[r.crm.indexOf('suivi') + 1], 'validees');
});
