'use strict';
/* Contrat de dépôt de bols kraft chez les restaurateurs (2026-12-08) : quantités par contenance, envoi, signature en ligne, figé une fois signé. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CB = require('../server/contrat-bols');

test('quantités par contenance, total et valeur', () => {
  const c = CB.nettoyerContrat({ bols: { 500: '200', 750: '100', 1000: '50' }, prix: { 500: '0,30' } }, {}, { aujourdhui: '2026-12-08' });
  assert.deepEqual(c.bols, { 500: 200, 750: 100, 1000: 50 });
  assert.equal(c.prix['500'], 30); assert.equal(c.prix['750'], 30); assert.equal(c.prix['1000'], 35);
  assert.equal(CB.totalBols(c), 350);
  assert.equal(CB.valeurCents(c), 200 * 30 + 100 * 30 + 50 * 35);
  assert.equal(CB.resumeBols(c), '200 × 500 ml, 100 × 750 ml, 50 × 1 000 ml');
  assert.equal(c.date, '2026-12-08');
  const html = CB.pageHtml({ c, p: { nom: 'Le Grand Large', contact: 'Paul MARTIN' }, token: c.token });
  assert.match(html, /Bol kraft 1 000 ml/); assert.match(html, /350 bols/); assert.doesNotMatch(html, /plateau/i);
});

test('contrat de dépôt : création, envoi, signature, figé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, sans = false } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: sans ? '' : cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !sans) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const p = (await call('/api/admin/plateaux/prets', { method: 'POST', body: { nom: 'Le Grand Large', contact: 'paul martin', tel: '0612345678', email: 'resto@example.test' } })).j.partenaire;
    assert.equal((await call(`/api/admin/plateaux/prets/${p.id}/contrats`, { method: 'POST', body: { bols: {} } })).status, 400, 'aucun bol refusé');
    const c = (await call(`/api/admin/plateaux/prets/${p.id}/contrats`, { method: 'POST', body: { bols: { 500: 120, 750: 60, 1000: 0 }, date: '2026-12-08' } })).j.contrat;
    assert.equal(c.total, 180);
    const c2 = (await call(`/api/admin/plateaux/prets/${p.id}/contrats`, { method: 'POST', body: { cid: c.id, bols: { 500: 120, 750: 60, 1000: 30 } } })).j.contrat;
    assert.equal(c2.id, c.id); assert.equal(c2.total, 210);
    const e = await call(`/api/admin/plateaux/prets/${p.id}/contrats/${c.id}/envoyer`, { method: 'POST' });
    assert.equal(e.status, 200); assert.equal(e.j.contrat.statut, 'envoye');
    const liste = (await call('/api/admin/plateaux/prets')).j;
    assert.equal(liste.bols.length, 3);
    assert.equal(liste.partenaires[0].contrats[0].total, 210);
    const page = await (await fetch(base + '/depot-bols/' + c.token)).text();
    assert.match(page, /30<\/b>/); assert.match(page, /Bol kraft 750 ml/);
    const sig = 'data:image/png;base64,' + 'A'.repeat(2000);
    const rep = { raisonSociale: 'Le Grand Large SARL', siret: '73282932000074', adresse: '1 rue de la Mer', cp: '91140', ville: 'Villebon-sur-Yvette', responsable: 'paul martin', tel: '0612345678', email: 'resto@example.test', signNom: 'Paul MARTIN', signQualite: 'gérant', accepte: true, recu: true, signature: sig };
    assert.equal((await call('/api/depot-bols/' + c.token, { method: 'POST', body: { ...rep, recu: false }, sans: true })).status, 400);
    assert.equal((await call('/api/depot-bols/' + c.token, { method: 'POST', body: rep, sans: true })).status, 200);
    assert.equal((await call('/api/depot-bols/' + c.token, { method: 'POST', body: rep, sans: true })).status, 409);
    assert.equal((await call(`/api/admin/plateaux/prets/${p.id}/contrats`, { method: 'POST', body: { cid: c.id, bols: { 500: 1 } } })).status, 400, 'signé = figé');
    const signe = await (await fetch(base + '/depot-bols/' + c.token)).text();
    assert.match(signe, /Contrat de dépôt de bols kraft signé/); assert.match(signe, /210 bols/);
    const apres = (await call('/api/admin/plateaux/prets')).j.partenaires[0].contrats[0];
    assert.equal(apres.statut, 'signe'); assert.equal(apres.reponse.signature, undefined);
    assert.equal((await call(`/api/admin/plateaux/prets/${p.id}/contrats/${c.id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await call('/api/admin/plateaux/prets')).j.partenaires[0].contrats[0].statut, 'annule', 'signé : annulé, pas effacé');
  } finally { srv.close(); }
});
