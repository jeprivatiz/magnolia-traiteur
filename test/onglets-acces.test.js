'use strict';
/* Offre promo, Bons d'achat, Remarketing, Relance anniversaire, Tarif partenaire, Lieux : le propriétaire et les personnes qu'il coche (Jean-Luc, 2026-12-27). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('onglets réservés : propriétaire seul, puis les personnes cochées, onglet par onglet', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port + '/api';
  const session = () => { let cookie = ''; return async (u, body, method = body ? 'POST' : 'GET') => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0]; let j = null; try { j = await r.json(); } catch { /* */ } return { status: r.status, j }; }; };
  const chef = session(), admin = session(), com = session(), ACC = '/admin/onglets-acces';
  const LIRE = { promos: ['/promos'], bons: ['/bons'], remarketing: ['/remarketing'], anniversaires: ['/relance-anniv', '/relance-un-an'], tarifs: ['/tarifs', '/tarifs/comparatif'] };
  try {
    await chef('/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    for (const [prenom, email, droits] of [['Hermine', 'h', { admin: true }], ['Romain', 'r', {}]]) assert.equal((await chef('/admin/actions/equipe', { prenom, nomFamille: 'Essai', email: email + '@magnolia.test', password: 'provisoire-123', droits })).status, 200);
    for (const [q, e] of [[admin, 'h'], [com, 'r']]) assert.equal((await q('/auth/login', { email: e + '@magnolia.test', password: 'provisoire-123' })).status, 200);
    const lieu = (await chef('/admin/lieux')).j[0], bon = { montantCents: 5000 };

    /* au départ : le propriétaire seul, même un autre administrateur est refusé */
    assert.deepEqual((await chef('/session')).j.onglets, ['promos', 'bons', 'remarketing', 'anniversaires', 'tarifs', 'lieux']);
    for (const r of Object.values(LIRE).flat()) assert.equal((await chef('/admin' + r)).status, 200, r);
    for (const q of [admin, com]) {
      assert.deepEqual((await q('/session')).j.onglets, []);
      for (const r of Object.values(LIRE).flat()) assert.equal((await q('/admin' + r)).status, 403, r);
      assert.equal((await q('/admin/Promos')).status, 403, 'majuscules');
      assert.equal((await q('/admin/promos', { nom: 'x' })).status, 403);
      /* Lieux : lisibles pour les devis, jamais modifiables */
      assert.equal((await q('/admin/lieux')).status, 200);
      for (const u of ['/lieux/' + lieu.id, '/%6Cieux/' + lieu.id]) assert.equal((await q('/admin' + u, lieu, 'PUT')).status, 403, u);
      for (const u of ['/lieux', '/lieux-tableau', '/lieux-tableau/xlsx', '/lieux-groupes']) assert.equal((await q('/admin' + u, { nom: 'x', lignes: [] })).status, 403, u);
      assert.equal((await q(ACC)).status, 403);
      assert.equal((await q(ACC, { uid: 'x', onglet: 'promos', gere: true })).status, 403);
    }

    /* la liste à cocher : les autres comptes, sans le propriétaire */
    const L = (await chef(ACC)).j;
    assert.deepEqual(L.map(u => [u.email, u.onglets]), [['h@magnolia.test', []], ['r@magnolia.test', []]]);
    const uid = L[1].id, cocher = (onglet, gere) => chef(ACC, { uid, onglet, gere });
    assert.equal((await chef(ACC, { uid: 'inconnu', onglet: 'promos', gere: true })).status, 404);
    assert.equal((await cocher('factures', true)).status, 400);

    /* Romain (sans aucun droit) coché onglet par onglet : il gère celui-là, pas les autres */
    assert.equal((await cocher('promos', true)).status, 200);
    assert.deepEqual((await com('/session')).j.onglets, ['promos']);
    assert.equal((await com('/admin/promos', { nom: 'Essai', type: 'pct', valeur: 10, statut: 'brouillon' })).status, 200);
    assert.equal((await com('/admin/bons', bon)).status, 403);
    assert.equal((await com(ACC)).status, 403);
    await cocher('remarketing', true);
    assert.equal((await com('/admin/remarketing/reglages', (await com('/admin/remarketing')).j.reglages, 'PUT')).status, 200);
    await cocher('lieux', true);
    assert.equal((await com('/admin/lieux/' + lieu.id, { ...lieu, prixTexte: '1 234 €' }, 'PUT')).status, 200);
    assert.equal((await com('/admin/lieux-tableau', { lignes: [{ id: lieu.id, champs: { prixTexte: '1 500 €' } }] })).status, 200);
    /* ses autres droits ne changent pas */
    assert.equal((await com('/admin/actions/fournisseurs/compter')).status, 403);
    assert.deepEqual((await admin('/session')).j.onglets, []);

    /* décoché : refusé aussitôt, les autres onglets restent */
    await cocher('promos', false);
    assert.equal((await com('/admin/promos')).status, 403);
    assert.deepEqual((await com('/session')).j.onglets, ['remarketing', 'lieux']);
  } finally { srv.close(); srv.closeAllConnections(); }
});
