'use strict';
/* devis perdu pendant une panne de Brevo : renvoyé une seule fois, jamais s'il est signé ou déjà reparti */
const test = require('node:test');
const assert = require('node:assert/strict');
const { renvoyer } = require('../server/renvoi-perdu');

const magasin = docs => {
  const m = new Map(Object.entries(docs));
  return { get: async p => m.get(p) || null, set: async (p, d) => { m.set(p, d); }, list: async c => [...m].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.split('/')[1], data })) };
};
const PANNE = { error: 'Brevo 522 : Connection timed out' };
const mail = result => ({ kind: 'email', demandeId: 'd1', payload: { to: [{ email: 'zoe@client.test', name: 'Zoé ESSAI' }], subject: 'Votre devis D-1', htmlContent: '<p>devis</p>', textContent: 'devis', replyTo: { email: 'r@m.test' } }, result });
const liste = [{ outbox: 'o1', devisId: 'v1' }];

test('renvoyé à l’identique, une seule fois', async () => {
  const store = magasin({ '_outbox/o1': mail(PANNE), 'devis/v1': { id: 'v1', statut: 'envoye', envois: [{ at: 'x' }] } }), partis = [];
  const brevo = { sendEmail: async a => { partis.push(a); return { messageId: 'ok' }; } };
  assert.deepEqual(await renvoyer({ store, brevo, liste }), [{ devisId: 'v1', envoye: true }]);
  assert.deepEqual(await renvoyer({ store, brevo, liste }), []);
  assert.equal(partis.length, 1);
  assert.equal(partis[0].to, 'zoe@client.test'); assert.equal(partis[0].html, '<p>devis</p>'); assert.equal(partis[0].signature, false);
  assert.equal((await store.get('devis/v1')).envois.length, 2);
});

test('rien ne part si le devis est signé, facturé, déjà reparti, ou si l’e-mail était bien arrivé', async () => {
  const devis = { id: 'v1', statut: 'envoye' }, brevo = { sendEmail: async () => { throw new Error('ne doit pas partir'); } };
  for (const docs of [
    { '_outbox/o1': mail(PANNE), 'devis/v1': { ...devis, statut: 'accepte' } },
    { '_outbox/o1': mail(PANNE), 'devis/v1': devis, 'factures/f1': { devisId: 'v1' } },
    { '_outbox/o1': mail(PANNE), '_outbox/o2': mail({ messageId: 'ok' }), 'devis/v1': devis },
    { '_outbox/o1': mail({ messageId: 'ok' }), 'devis/v1': devis }, { 'devis/v1': devis },
  ]) assert.ok((await renvoyer({ store: magasin(docs), brevo, liste }))[0].saute);
});
