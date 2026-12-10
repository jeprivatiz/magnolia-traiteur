const test = require('node:test');
const assert = require('node:assert');
const { raisonsDevisManuel } = require('../server/devis');

/* audit téléphone (2026-12-10) : 30 invités mais un buffet « par personne » pour 5 → pas de devis exact envoyé tout seul */
const cat = { bySlug: new Map([['buffet', { slug: 'buffet', prixCents: 1090, min: 5, unite: 'personne', groupes: [] }], ['nappe', { slug: 'nappe', prixCents: 900, min: 1, unite: 'nappe', groupes: [] }]]) };
const demande = (qte, invites) => ({ type: 'devis', lignes: [{ slug: 'buffet', titre: 'Buffet apéro créole', prixCents: 1090, qte }, { slug: 'nappe', titre: 'Nappe', prixCents: 900, qte: 2 }], evenement: { date: '2030-06-01', invites, ville: 'Paris', cp: '75011' }, livraison: { km: 40 }, contact: { tel: '0600000000' } });

test('quantité par personne plus petite que le nombre d’invités : devis vérifié par l’équipe', () => {
  const r = raisonsDevisManuel(demande(5, 30), cat);
  assert.ok(r.some(x => /pour 5 personnes alors que 30 invités/.test(x)), r.join(' | '));
  assert.ok(!r.some(x => /Nappe/.test(x)), 'les produits qui ne sont pas « par personne » ne comptent pas');
});
test('quantité égale au nombre d’invités : rien à signaler', () => {
  assert.deepStrictEqual(raisonsDevisManuel(demande(30, 30), cat), []);
});
