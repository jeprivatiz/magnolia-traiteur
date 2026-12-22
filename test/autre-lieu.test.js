'use strict';
/* 2e devis pour un lieu mieux adapté, sur la même demande (Jean-Luc, 2026-12-22 : Bercy trop grand pour 45 invités → péniche de Nicolas) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('autre lieu : un 2e devis envoyé une seule fois, le premier reste', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-al-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const S = app.locals.store, NICO = 'la-peniche-de-nicolas', date = new Date(Date.now() + 110 * 864e5).toISOString().slice(0, 10);
  await S.set('lieux/' + NICO, { ...(await S.get('lieux/' + NICO)), prixTexte: '1 490 € TTC', capacite: 50 }); app.locals.catalogue.invalidate();
  await S.set('clients/c1', { id: 'c1', nom: 'Zoé ESSAI', email: 'zoe@client.test', tel: '0611223344' });
  const demande = (n, invites) => ({ id: 'd' + n, ref: 'R-T-' + n, type: 'devis', statut: 'devis_envoye', canal: '1001 salles', clientId: 'c1', contact: { nom: 'Zoé ESSAI', email: 'zoe@client.test' }, lieuDemande: 'Péniche Croisière de Bercy', evenement: { type: 'Anniversaire', date, invites, ville: 'Paris' }, lignes: [], historique: [] });
  await S.set('demandes/d1', demande(1, 45)); await S.set('demandes/d2', demande(2, 80));
  const v1 = { id: 'v1', numero: 'D-T-1', token: 't1', demandeId: 'd1', clientId: 'c1', statut: 'envoye', lignes: [{ designation: 'Privatisation · Bercy', qte: 1, puCents: 574800, tva: 20, produit: 'lieu-peniche-croisiere-de-bercy' }] };
  await S.set('devis/v1', v1);
  const voulus = { 'R-T-1': NICO, 'R-T-2': NICO };
  const r = await app.locals.envoyerAutreLieu(voulus);
  assert.equal(r['R-T-1'].envoye, true, JSON.stringify(r)); assert.match(r['R-T-2'].saute, /trop d’invités/);
  assert.equal(await app.locals.envoyerAutreLieu(voulus), null, 'jamais deux fois');
  assert.deepEqual(await S.get('devis/v1'), v1, 'premier devis inchangé');
  const n = (await S.list('devis')).map(x => x.data).filter(v => v.demandeId === 'd1' && v.id !== 'v1');
  assert.equal(n.length, 1); assert.equal(n[0].statut, 'envoye'); assert.equal(n[0].evenement.lieu, 'Le Loft flottant de Nicolas');
  assert.deepEqual(n[0].lignes.map(l => [l.produit, l.puCents]), [['lieu-' + NICO, 149000]]);
  const out = (await S.list('_outbox')).map(x => x.data), M = out.filter(o => o.kind === 'email' && (o.payload.to || []).some(t => t.email === 'zoe@client.test'));
  assert.equal(M.length, 1); assert.equal(out.filter(o => o.kind === 'sms').length, 1);
  const h = M[0].payload.htmlContent;
  assert.match(h, /trop grand pour vos 45 invités/); assert.match(h, /1.490,00.€ TTC/); assert.ok(h.includes('/devis/' + n[0].token));
  if (process.env.MG_CAPTURE) { fs.writeFileSync(process.env.MG_CAPTURE, h); console.log(JSON.stringify(out.filter(o => o.kind === 'sms')[0].payload)); }
});
