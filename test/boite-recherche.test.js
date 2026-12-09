'use strict';
const test = require('node:test');
const assert = require('node:assert');
const BM = require('../server/boite-mail');
const T = [
  { id: 'a', numero: 1, createdAt: '2026-12-01T10:00:00Z', portail: '1001 salles', categorie: 'devis', sujet: 'Mariage', ia: { devis: { envoye: true } } },
  { id: 'b', numero: 2, createdAt: '2026-12-02T10:00:00Z', categorie: 'prospection', sujet: 'Offre spéciale', de: { email: 'promo@pub.test' } },
  { id: 'c', numero: 3, createdAt: '2026-12-03T10:00:00Z', categorie: 'question', sujet: 'Allergènes', de: { email: 'paul@client.test' }, messages: [{ texte: 'Vos plats contiennent-ils des arachides ?' }] },
  { id: 'd', numero: 4, createdAt: '2026-12-04T10:00:00Z', categorie: 'devis', sujet: 'Séminaire', de: { email: 'contact@salles-a-louer.fr' } },
  { id: 'e', numero: 5, createdAt: '2026-11-04T10:00:00Z', categorie: 'devis', sujet: 'Ancien', supprime: true },
];
const perso = [{ nom: 'Salles à louer', motif: 'salles-a-louer.fr' }];
const ids = L => L.map(t => t.id);
test('recherche : portail, expéditeur récurrent, direct, catégorie, texte sans accents, dates, devis IA', () => {
  assert.deepEqual(ids(BM.rechercheBoite(T, { portail: '1001 salles' }, perso)), ['a']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { portail: 'Salles à louer' }, perso)), ['d']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { portail: '__direct' }, perso)), ['c']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { portail: '__sans' }, perso)), ['c', 'b']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { cat: 'prospection' }, perso)), ['b']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { q: 'arachides' }, perso)), ['c']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { q: 'seminaire' }, perso)), ['d']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { du: '2026-12-02', au: '2026-12-03' }, perso)), ['c', 'b']);
  assert.deepEqual(ids(BM.rechercheBoite(T, { envoye: true }, perso)), ['a']);
  const s = BM.statsPortails(T, '', '', perso);
  assert.deepEqual(s.portails.map(p => p.portail).sort(), ['1001 salles', 'Salles à louer']);
  assert.equal(s.directs, 1);
});
