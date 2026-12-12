'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { lignesDepuisDemande, raisonsDevisManuel } = require('../server/devis');
const LP = require('../server/livraison-produit');

const etuve = { slug: LP.ETUVE, titre: 'Étuve chauffante ventilée 10 niveaux', prixCents: 8000, coutCents: 1200, unite: 'jour', min: 1, tva: 20, livraisonProduit: { prixCents: 15000, texte: '3 personnes et un camion' } };
const four = { slug: 'four-a-pizza', titre: 'Four à pizza', prixCents: 11880, unite: 'location', min: 1, tva: 20 };
const cat = { bySlug: new Map([[etuve.slug, etuve], [four.slug, four]]) };
const dem = cp => ({ type: 'devis', evenement: { cp, ville: 'X', date: '2030-01-10' }, lignes: [{ slug: etuve.slug, titre: etuve.titre, prixCents: 8000, qte: 1 }, { slug: four.slug, titre: four.titre, prixCents: 11880, qte: 1 }] });

test('étuve : livraison à part 150 € TTC à Paris et petite couronne, sur devis au-delà', () => {
  const paris = lignesDepuisDemande(dem('75011'), cat);
  const lv = paris.filter(l => l.livraisonProduit);
  assert.equal(lv.length, 1);
  assert.equal(lv[0].puCents, 15000);
  assert.equal(lignesDepuisDemande(dem('93100'), cat).find(l => l.livraisonProduit).puCents, 15000);
  const loin = lignesDepuisDemande(dem('91140'), cat).find(l => l.livraisonProduit);
  assert.equal(loin.puCents, 0);
  assert.match(loin.designation, /sur devis/);
  assert.equal(lignesDepuisDemande({ lignes: [{ slug: four.slug, prixCents: 11880, qte: 1 }] }, cat).some(l => l.livraisonProduit), false, 'les autres produits ne changent pas');
  assert.ok(raisonsDevisManuel(dem('91140'), cat, {}, new Date('2030-01-01')).some(r => /10 km de Paris/.test(r)));
  assert.ok(!raisonsDevisManuel(dem('75011'), cat, {}, new Date('2030-01-01')).some(r => /10 km de Paris/.test(r)));
});

test('fiche étuve : 80 € TTC la journée, une seule fois', async () => {
  const docs = new Map([['produits/' + LP.ETUVE, { slug: LP.ETUVE, prixCents: 58800, coutCents: 1200, tva: 20, details: [] }]]);
  const store = { get: async k => docs.get(k) ?? null, set: async (k, v) => { docs.set(k, v); } };
  assert.equal(await LP.etuveJournee(store), true);
  const p = docs.get('produits/' + LP.ETUVE);
  assert.equal(p.prixCents, 8000);
  assert.equal(p.unite, 'jour');
  assert.equal(p.livraisonProduit.prixCents, 15000);
  assert.equal(p.details[0], LP.TEXTE_ETUVE);
  assert.equal(await LP.etuveJournee(store), false);
});
