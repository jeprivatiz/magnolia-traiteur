'use strict';
/* demandes du réveillon non signées : corbeille au démarrage, une seule fois, sans envoi (Jean-Luc, 2026-12-31) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('réveillon : non signées à la corbeille, signées / facturées / autres gardées, rien d’envoyé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), envois = [];
  const { createApp } = require('../server/index'), { CLE, IDS, SUITE, effacer } = require('../server/reveillon-non-signes');
  const brevo = { live: false, async sendEmail(o) { envois.push(o); return { test: true }; }, async sendSms(o) { envois.push(o); return { test: true }; } };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' } });
  const store = app.locals.store;
  assert.ok(await store.get(CLE), 'branché au démarrage');
  assert.ok(await store.get(SUITE.cle), 'suite branchée au démarrage');
  await store.delete(CLE); await store.delete(SUITE.cle);
  const [libre, refusee, accord, signee, facturee, deplacee] = IDS, at = '2026-12-20T10:00:00.000Z';
  const dem = (id, statut, date = '2026-12-31') => store.set('demandes/' + id, { id, ref: 'R-' + id, statut, contact: { nom: 'Client' }, clientId: 'c1', createdAt: at, evenement: { date } });
  await dem(libre, 'relance'); await dem(refusee, 'refuse'); await dem(accord, 'accord'); await dem(signee, 'relance'); await dem(facturee, 'relance'); await dem(deplacee, 'relance', '2027-01-09'); await dem('d_autre', 'relance');
  await store.set('clients/c1', { id: 'c1', nom: 'Client' });
  await store.set('devis/v1', { id: 'v1', statut: 'envoye', demandeId: libre, lignes: [] });
  await store.set('devis/v2', { id: 'v2', statut: 'accepte', demandeId: signee, lignes: [] });
  await store.set('devis/v3', { id: 'v3', statut: 'envoye', demandeId: facturee, lignes: [] });
  await store.set('factures/f1', { id: 'f1', devisId: 'v3' });
  envois.length = 0;
  const r = await effacer({ store, log: {} });
  assert.deepEqual(r.effacees.map(x => x.id), [libre, refusee]);
  assert.deepEqual(r.gardees.map(x => x.pourquoi), ['accord du client', 'devis signé', 'facture', 'date changée']);
  assert.equal(await store.get('demandes/' + libre), null);
  for (const id of [accord, signee, facturee, deplacee, 'd_autre']) assert.ok(await store.get('demandes/' + id), id);
  assert.ok(await store.get('clients/c1')); assert.ok(await store.get('devis/v1'));
  const c = (await store.list('_corbeille')).map(x => x.data).find(x => x.path === 'demandes/' + libre);
  assert.equal(c.data.ref, 'R-' + libre, 'restaurable');
  assert.equal(await effacer({ store, log: {} }), null, 'une seule fois');
  await dem(SUITE.liste[0], 'relance');
  assert.deepEqual((await effacer({ store, log: {}, ...SUITE })).effacees.map(x => x.id), SUITE.liste);
  assert.ok(await store.get('demandes/d_autre'));
  assert.equal(envois.length, 0);
});
