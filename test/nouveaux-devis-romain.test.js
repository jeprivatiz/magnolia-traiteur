'use strict';
/* Jean-Luc, 2026-12-27 : nouveaux devis de Romain aux clients de l'ancien site (server/nouveaux-devis-romain.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../server/nouveaux-devis-romain');
const { totaux, controleMarge } = require('../server/devis');

const memStore = () => { const m = new Map(); return { async get(p) { return m.has(p) ? structuredClone(m.get(p)) : null; }, async set(p, d) { m.set(p, structuredClone(d)); } }; };
const COFFRET = 'le-coffret-antillais-saveurs-pays';
const bySlug = new Map([[COFFRET, { slug: COFFRET, titre: 'Coffret', extrait: 'Accras', unite: 'coffret', prixCents: 7590, coutCents: 5000, tva: 10, statut: 'visible' }]]);
const com = { nom: 'Romain GOUJON', tel: '', email: '' };
const LIV = { type: 'titre', note: true, livraisonAVenir: true, designation: 'Frais de livraison : ils seront ajoutés à ce devis dès que vous nous aurez communiqué l’adresse de livraison.' };
const euros = c => (c / 100).toFixed(2) + ' €';

async function monde(plus = {}) {
  const store = memStore(), partis = [];
  const base = { numero: 'D-1', statut: 'brouillon', demandeId: 'd1', clientId: 'c1', ticketId: 't1', evenement: { type: 'Autre', date: '2027-04-11', invites: 60 },
    lignes: [{ type: 'titre', designation: 'Buffet' }, { designation: 'Plat', detail: 'Bon. Le choix de votre formule est à préciser lors de l’ajout au panier.', produit: 'plat', qte: 10, puCents: 1000, coutCents: 500, tva: 10 }, { type: 'titre', designation: 'Options' }, { designation: 'Nappe', produit: 'nappe', qte: 1, puCents: 500, tva: 20 }, LIV] };
  await store.set('devis/v1', { id: 'v1', ...base, ...plus.devis });
  await store.set('demandes/d1', { id: 'd1', statut: 'demande', ...plus.demande });
  await store.set('clients/c1', { id: 'c1', nom: 'Ada ESSAI', email: 'ada@exemple.fr', ...plus.client });
  await store.set('tickets/t1', { messages: [{ sens: 'entrant' }, { sens: 'systeme' }, ...(plus.messages || [])] });
  const cibles = [{ id: 'v1', numero: 'D-1', ttc: 10500, retire: ['nappe'], ajout: COFFRET, apres: 'plat', obs: ['Service non compris.'] }];
  const envoyer = async (d, o) => { partis.push({ d, ...o }); return { parti: plus.parti || { messageId: 'm' } }; };
  return { store, partis, args: { store, bySlug, com, portable: '06 00 00 00 00', envoyer, totaux, controleMarge, euros, cibles, now: new Date('2026-12-27T19:00:00Z') } };
}

test('devis complété, envoyé une seule fois par e-mail au nom de Romain', async () => {
  const { partis, args } = await monde();
  assert.deepEqual(await N.envoyerTous(args), { 'D-1': { ttcCents: 17590, envoye: true, messageId: 'm' } });
  const [x] = partis;
  assert.deepEqual(x.d.lignes.map(l => l.designation), ['Buffet', 'Plat', 'Coffret', 'Service non compris.', LIV.designation]);
  assert.equal(x.d.lignes[1].detail, 'Bon.');
  assert.deepEqual([x.par, x.de, x.canaux, x.d.commercial], ['Romain GOUJON', 'Romain GOUJON · Magnolia Traiteur', ['email'], com]);
  assert.match(x.message, /excuser/); assert.match(x.message, /nouveau devis pour votre événement du 11 avril 2027, pour 60 personnes : 175\.90 € TTC, hors frais de livraison/);
  assert.match(x.message, /dès demain, lundi 28 décembre, au 06 00 00 00 00\./);
  assert.equal(await N.envoyerTous(args), null, 'jamais deux fois'); assert.equal(partis.length, 1);
});

test('rien ne part si la situation a changé', async () => {
  for (const [plus, raison] of [[{ devis: { statut: 'envoye' } }, /déjà envoyé/], [{ devis: { lignes: [] } }, /modifié/], [{ demande: { priseEnCharge: { par: 'X' } } }, /déjà traitée/],
    [{ messages: [{ sens: 'entrant' }] }, /a répondu/], [{ client: { aucunEnvoi: true } }, /ne plus/], [{ client: { email: '' } }, /pas d’e-mail/]]) {
    const { partis, args } = await monde(plus), r = await N.envoyerTous(args);
    assert.match(r['D-1'].saute, raison); assert.equal(partis.length, 0);
  }
  const { args, store } = await monde();
  assert.equal(await N.envoyerTous({ ...args, now: new Date('2026-12-27T23:30:00Z') }), null, 'déjà le 28 à Paris');
  assert.equal(await N.envoyerTous({ ...args, portable: '' }), null);
  assert.equal(await store.get(N.CLE), null);
});

test('envoi refusé par Brevo : noté comme erreur', async () => {
  const { args } = await monde({ parti: { error: 'refus' } });
  assert.equal((await N.envoyerTous(args))['D-1'].erreur, 'refus');
});
