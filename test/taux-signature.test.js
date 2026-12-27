'use strict';
/* Tableau de bord : taux de signature = signées ÷ toutes les demandes reçues, pas seulement celles qui ont répondu (Jean-Luc, 2026-12-27). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('taux de signature sur toutes les demandes reçues', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const store = app.locals.store, at = new Date().toISOString();
  try {
    const l = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify({ email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }) });
    const cookie = l.headers.get('set-cookie').split(';')[0];
    const taux = async (com = '') => { const j = await (await fetch(base + '/api/admin/stats?com=' + encodeURIComponent(com), { headers: { cookie } })).json(); return [j.tauxSignature, j.demandesSignees, j.demandesRecues]; };
    const dem = (id, statut, x = {}) => store.set('demandes/' + id, { id, ref: id, type: 'devis', contact: { nom: 'Client ' + id }, statut, createdAt: at, ...x });
    const dev = (id, demandeId, statut, nom) => store.set('devis/' + id, { id, numero: id, demandeId, statut, lignes: [], createdAt: at, commercial: { nom } });

    assert.deepEqual(await taux(), [null, 0, 0]);
    await dem('a', 'accord', { commercial: 'Liam Bernard' }); await dev('va', 'a', 'accepte', 'Liam Bernard');
    assert.deepEqual(await taux(), [100, 1, 1]);
    await dem('b', 'relance', { commercial: 'Liam Bernard' }); await dev('vb', 'b', 'envoye', 'Liam Bernard'); /* sans réponse : compte */
    await dem('c', 'demande'); /* nouvelle, pas encore traitée : compte */
    await dem('d', 'refuse', { commercial: 'Romain GOUJON' });
    await dem('e', 'devis_envoye', { archive: { at, auto: 'date' } }); await dev('ve', 'e', 'envoye', 'Liam Bernard'); /* date passée : compte, chez le commercial de son devis */
    await dem('f', 'accord', { archive: { at, par: 'x' } }); await dev('vf', 'f', 'accepte', 'Liam Bernard'); /* essai archivé à la main : hors calcul */
    await dem('g', 'demande', { type: 'contact' }); /* simple message : hors calcul */
    await dem('h', 'demande', { supprime: true });
    await dem('i', 'demande');
    assert.deepEqual(await taux(), [16.7, 1, 6]);
    assert.deepEqual(await taux('Liam Bernard'), [33.3, 1, 3]);
    assert.deepEqual(await taux('Romain GOUJON'), [0, 0, 1]);
  } finally { srv.close(); }
});
