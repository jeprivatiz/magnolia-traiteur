'use strict';
/* Conversions hors ligne Google Ads (2026-12-13) : devis signés dont la demande vient d'un clic d'annonce (gclid) → fichier CSV. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CHL = require('../server/conversions-hors-ligne');
const { totaux } = require('../server/devis');

const ligne = (puCents, qte = 1) => ({ designation: 'x', puCents, qte, tva: 10 });

test('sélection des devis et format du fichier', () => {
  const now = Date.parse('2026-12-13T10:00:00Z');
  const demandes = [
    { id: 'd1', createdAt: '2026-12-01T09:00:00Z', visite: { gclid: 'Cj0KCQabc', utm_campaign: 'antillais', entree: '/saveurs-du-monde/buffet-antillais' } },
    { id: 'd2', createdAt: '2026-12-02T09:00:00Z', visite: { gbraid: 'xyz' } },
    { id: 'd3', createdAt: '2026-12-02T09:00:00Z' },
    { id: 'd4', createdAt: '2026-08-01T09:00:00Z', visite: { gclid: 'vieux' } },
  ];
  const devis = [
    { id: 'v1', numero: 'D-1', demandeId: 'd1', statut: 'accepte', signature: { at: '2026-12-05T13:30:00Z' }, lignes: [ligne(10000, 3)] },
    { id: 'v1b', numero: 'D-1b', demandeId: 'd1', statut: 'envoye', lignes: [ligne(5000)] },
    { id: 'v2', demandeId: 'd2', statut: 'accepte', accordManuel: { at: '2026-12-06T10:00:00Z' }, lignes: [ligne(5000)] },
    { id: 'v3', demandeId: 'd3', statut: 'accepte', accepteLe: '2026-12-06T10:00:00Z', lignes: [ligne(5000)] },
    { id: 'v4', demandeId: 'd4', statut: 'accepte', accepteLe: '2026-12-06T10:00:00Z', lignes: [ligne(5000)] },
  ];
  const r = CHL.conversionsHorsLigne({ devis, demandes, totaux, nom: 'Devis signé – nouveau site', maintenant: now });
  assert.equal(r.lignes.length, 1);
  assert.equal(r.sansGclid, 1);
  assert.equal(r.tropVieux, 1);
  const l = r.lignes[0];
  assert.equal(l.gclid, 'Cj0KCQabc');
  assert.equal(l.quand, '2026-12-05 14:30:00', 'heure de Paris');
  assert.equal(l.valeur, (totaux(devis[0]).ttcCents / 100).toFixed(2));
  const txt = CHL.csv(r.lignes).split('\r\n');
  assert.equal(txt[0], 'Parameters:TimeZone=Europe/Paris');
  assert.equal(txt[1], 'Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency');
  assert.equal(txt[2], `Cj0KCQabc,Devis signé – nouveau site,2026-12-05 14:30:00,${l.valeur},EUR`);
  assert.equal(CHL.conversionsHorsLigne({ devis, demandes, totaux, depuis: '2026-12-06', maintenant: now }).lignes.length, 0, 'filtre de date');
});

test('route du back-office : fichier CSV et résumé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r; };
  try {
    assert.equal((await call('/api/admin/google-ads/conversions-hors-ligne')).status, 401);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const store = app.locals.store;
    const hier = new Date(Date.now() - 864e5).toISOString();
    await store.set('demandes/dx', { id: 'dx', createdAt: hier, visite: { gclid: 'GCLID-TEST' } });
    await store.set('devis/vx', { id: 'vx', numero: 'D-9', demandeId: 'dx', statut: 'accepte', signature: { at: new Date().toISOString() }, lignes: [ligne(12000, 2)] });
    const j = await (await call('/api/admin/google-ads/conversions-hors-ligne?format=json')).json();
    assert.equal(j.lignes.length, 1);
    assert.equal(j.nom, CHL.NOM_DEFAUT);
    const r = await call('/api/admin/google-ads/conversions-hors-ligne');
    assert.match(r.headers.get('content-type'), /text\/csv/);
    const t = await r.text();
    assert.match(t, /^Parameters:TimeZone=Europe\/Paris\r\n/);
    assert.match(t, /GCLID-TEST,Devis signé – nouveau site,/);
  } finally { srv.close(); }
});
