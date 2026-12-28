'use strict';
/* opportunités et devis de Liam Bernard passés une fois à Romain GOUJON (Jean-Luc, 2026-12-28) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('au démarrage : les opportunités de Liam passent à Romain, une seule fois, sans envoi', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push(o); return { test: true }; }, async sendSms(o) { envois.push(o); return { test: true }; } };
  const { createApp } = require('../server/index');
  const demarrer = () => createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' } });
  let store = (await demarrer()).locals.store;
  assert.equal(await store.get('_migr/liamVersRomain1'), null, 'sans compte Romain : rien');
  await store.set('_users/u_romain', { email: 'romain@magnolia.test', name: 'Romain GOUJON', portable: '0600000000', role: 'collab' });
  const at = '2026-12-20T10:00:00.000Z', prise = { at, par: 'Liam Bernard', quoi: 'client pris en charge' };
  const dem = (id, commercial, o = {}) => store.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', contact: { nom: 'Client ' + id }, statut: 'relance', createdAt: at, commercial, priseEnCharge: prise, evenement: { date: '2027-06-01' }, ...o });
  await dem('a', 'Liam Bernard'); await dem('ref', 'Liam BERNARD', { statut: 'refuse' }); await dem('t', 'Taylor MOKEKOLA'); await dem('libre', '');
  const dev = (id, commercial, demandeId) => store.set('devis/' + id, { id, numero: 'D-' + id, statut: 'envoye', commercial, demandeId, createdAt: at, lignes: [] });
  await dev('texte', 'Liam Bernard', 'a'); await dev('objet', { nom: 'Liam Bernard', tel: '1' }, 'a'); await dev('vide', null, 'a');
  await dev('taylor', 'Liam Bernard', 't'); await dev('sansopp', 'Liam Bernard', 'effacee'); await dev('autre', null, 'libre');
  envois.length = 0;
  await new Promise(r => setTimeout(r, 1500)); /* le fichier d'essai s'écrit avec un léger retard */

  const passer = require('../server/liam-vers-romain').passer;
  store = (await demarrer()).locals.store;
  const a = await store.get('demandes/a');
  assert.equal(a.commercial, 'Romain GOUJON'); assert.deepEqual(a.priseEnCharge, prise); assert.equal(a.statut, 'relance');
  assert.equal((await store.get('demandes/ref')).commercial, 'Romain GOUJON');
  assert.equal((await store.get('demandes/t')).commercial, 'Taylor MOKEKOLA');
  assert.ok(!(await store.get('demandes/libre')).commercial);
  for (const id of ['texte', 'objet', 'vide', 'sansopp']) { const c = (await store.get('devis/' + id)).commercial; assert.equal(c.nom, 'Romain GOUJON', id); assert.equal(c.tel, '0600000000'); }
  assert.equal((await store.get('devis/taylor')).commercial, 'Liam Bernard');
  assert.equal((await store.get('devis/autre')).commercial, null);
  const m = await store.get('_migr/liamVersRomain1');
  assert.equal(m.demandes.length, 2); assert.equal(m.devis.length, 4); assert.equal(m.demandes.find(x => x.id === 'a').avant, 'Liam Bernard');
  assert.equal(envois.length, 0);
  await store.set('demandes/a', { ...a, commercial: 'Liam Bernard' });
  assert.equal(await passer({ store }), null, 'une seule fois');
});
