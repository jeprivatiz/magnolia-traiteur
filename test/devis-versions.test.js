'use strict';
/* Suivi client (Jean-Luc, 2026-12-08) : « Devis IA » = copie figée du 1er devis reçu par le client ; quand un commercial
   modifie et renvoie le devis, sa version envoyée est gardée à part (« Devis Prénom NOM »), sans toucher à la première. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('chaque envoi du devis garde sa copie figée, lisible par l’aperçu ?envoi=N', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length);
    const date = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const r1 = await call('/api/demandes', { method: 'POST', body: { tel: '06 12 34 56 78', evenement: 'Anniversaire', date, invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', km: 24, nom: 'Alice Martin', email: 'alice@example.test', lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }] } });
    assert.equal(r1.j.devisEnvoye, true);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const v0 = (await call('/api/admin/devis')).j[0];
    assert.equal(v0.envois[0].ia, true); assert.ok(v0.envois[0].version, 'copie figée du 1er envoi (IA)');
    /* le commercial modifie le devis puis le renvoie */
    const d = (await call('/api/admin/devis/' + v0.id)).j;
    const mod = { ...d, envois: [], lignes: [...d.lignes, { designation: 'Ajout du commercial : serveur', qte: 4, unite: 'heure', puCents: 4188, tva: 20 }] };
    assert.equal((await call('/api/admin/devis/' + d.id, { method: 'PUT', body: mod })).status, 200);
    assert.equal((await call('/api/admin/devis/' + d.id)).j.envois.length, 1, 'un enregistrement ne peut pas effacer les envois');
    assert.equal((await call('/api/admin/actions/envoyer-devis/' + d.id, { method: 'POST', body: { canaux: ['email'] } })).status, 200);
    const v1 = (await call('/api/admin/devis/' + d.id)).j;
    assert.equal(v1.envois.length, 2); assert.ok(v1.envois[1].version); assert.notEqual(v1.envois[1].version, v1.envois[0].version);
    const a0 = await call(`/api/admin/devis/${d.id}/apercu?envoi=0`), a1 = await call(`/api/admin/devis/${d.id}/apercu?envoi=1`);
    assert.equal(a0.status, 200); assert.equal(a1.status, 200);
    assert.match(a0.j, /Devis IA/); assert.doesNotMatch(a0.j, /Ajout du commercial/, 'la 1re version ne bouge pas');
    assert.match(a1.j, /Ajout du commercial/); assert.match(a1.j, /copie figée/);
    assert.doesNotMatch(a1.j, /data-sign=/);
    assert.equal((await call(`/api/admin/devis/${d.id}/apercu?envoi=5`)).status, 404);
    cookie = '';
    assert.equal((await call(`/api/admin/devis/${d.id}/apercu?envoi=0`)).status, 401);
  } finally { srv.close(); }
});
