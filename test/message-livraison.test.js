'use strict';
/* devis parti sans livraison : l'e-mail est retenu dans « Envois à valider », une seule fois, et ne part jamais seul */
const test = require('node:test');
const assert = require('node:assert/strict');
const { creerGarde, lister } = require('../server/envois-a-valider');
const { proposer, NUMERO } = require('../server/message-livraison');
const magasin = docs => {
  const m = new Map(Object.entries(docs));
  return { get: async p => m.get(p) || null, set: async (p, d) => { m.set(p, d); }, list: async c => [...m].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.split('/')[1], data })) };
};
const docs = statut => ({
  'devis/v1': { id: 'v1', numero: NUMERO, statut, clientId: 'c1', demandeId: 'd1', evenement: { type: 'Mariage', date: '2028-09-09', ville: 'Ville-Essai', cp: '45000' } },
  'clients/c1': { nom: 'Zoé ESSAI', prenom: 'Zoé', email: 'zoe@client.test' },
});
const SOIR = Date.parse('2026-12-27T19:00:00Z');
const monter = d => {
  const store = magasin(d), partis = [], g = creerGarde({ brevo: { sendEmail: async a => { partis.push(a); return {}; } }, store, log: {} });
  g.demarrer();
  return { store, partis, brevo: g.brevo };
};

test('retenu une seule fois, sans montant de livraison', async () => {
  const x = monter(docs('envoye'));
  await proposer({ ...x, now: SOIR }); await proposer({ ...x, now: SOIR });
  const l = await lister(x.store);
  assert.equal(l.length, 1); assert.equal(x.partis.length, 0);
  assert.equal(l[0].args.to, 'zoe@client.test');
  assert.match(l[0].args.text, /Bonjour Zoé,[\s\S]*mariage du 9 septembre 2028[\s\S]*Ville-Essai \(45000\)[\s\S]*07 63 66 98 92/);
  assert.doesNotMatch(l[0].args.text, /€/);
});

test('rien si le devis est signé ou si le 28 a commencé', async () => {
  for (const [d, now] of [[docs('accepte'), SOIR], [docs('envoye'), Date.parse('2026-12-28T06:00:00Z')]]) {
    const x = monter(d); await proposer({ ...x, now });
    assert.equal((await lister(x.store)).length, 0); assert.equal(x.partis.length, 0);
  }
});
