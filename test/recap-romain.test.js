'use strict';
/* Jean-Luc, 2026-12-27 : récapitulatif envoyé à Romain (server/recap-romain.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const RR = require('../server/recap-romain');
const NDR = require('../server/nouveaux-devis-romain');
const MR = require('../server/message-romain');

async function monde({ email = 'romain@exemple.fr' } = {}) {
  const m = new Map(), mails = [], c = NDR.CIBLES[0], t = MR.CIBLES.find(x => x.demande && !x.sansPrenom);
  const store = { async get(p) { return m.has(p) ? structuredClone(m.get(p)) : null; }, async set(p, d) { m.set(p, structuredClone(d)); }, async list(col) { return [...m].filter(([k]) => k.startsWith(col + '/')).map(([, data]) => ({ data })); } };
  await store.set('_users/u1', { name: 'Romain GOUJON', prenom: 'Romain', email });
  await store.set(NDR.CLE, { refs: { [c.numero]: { envoye: true, ttcCents: 114390 } } });
  await store.set('devis/' + c.id, { id: c.id, demandeId: 'd1', evenement: { type: 'Autre', date: '2027-02-01', invites: 31 }, lignes: [{ type: 'titre', note: true, designation: 'Frais de livraison : à venir' }] });
  await store.set('demandes/d1', { ref: 'R-1', contact: { nom: 'Ada <ESSAI>', tel: '0600000001' } });
  await store.set(MR.CLE, { refs: { [t.demande]: { envoye: true } } });
  await store.set('demandes/' + t.demande, { contact: { nom: 'Bob TEST', email: 'bob@exemple.fr' }, evenement: { type: 'Mariage' } });
  const args = { store, brevo: { async sendEmail(x) { mails.push(x); return { messageId: 'm' }; } }, parEmail: async () => null, telFr: x => x, nomCle: x => String(x).toLowerCase(), euros: x => x / 100 + ' €', siteUrl: 'https://x.test', cadre: x => x, log: {}, now: new Date('2026-12-27T19:30:00Z') };
  return { store, mails, args };
}

test('un seul e-mail, au compte de Romain, avec les clients, prix, téléphones et dossiers', async () => {
  const { mails, args } = await monde();
  assert.deepEqual(await RR.envoyer(args), { envoye: true, a: 'romain@exemple.fr', messageId: 'm' });
  const [x] = mails;
  assert.deepEqual([x.to, x.equipe], ['romain@exemple.fr', true]);
  assert.match(x.html, /Ada &lt;ESSAI&gt;/); assert.match(x.html, /Événement, le 1er février 2027, 31 personnes/);
  assert.match(x.html, /Ancien devis : 1033\.9 €<br><b[^>]*>Nouveau : 1143\.9 € TTC/); assert.match(x.html, /tel:0600000001/);
  assert.match(x.html, /x\.test\/admin#\/demandes\/d1/); assert.match(x.html, /Pas de téléphone chez nous.*bob@exemple\.fr/);
  assert.doesNotMatch(x.text, /undefined|<b>/);
  assert.equal(await RR.envoyer(args), null, 'jamais deux fois'); assert.equal(mails.length, 1);
});

test('rien ne part un autre jour ou sans adresse', async () => {
  const a = await monde(); assert.equal(await RR.envoyer({ ...a.args, now: new Date('2026-12-28T08:00:00Z') }), null); assert.equal(a.mails.length, 0);
  const b = await monde({ email: '' }); assert.equal(await RR.envoyer(b.args), null); assert.equal(b.mails.length, 0);
});
