'use strict';
/* 📊 Tableau des lieux (Jean-Luc, 2026-12-09) */
const test = require('node:test');
const assert = require('node:assert');
const LT = require('../server/lieux-tableau');
const { prixLieuCents } = require('../server/boite-mail');

test('cases nettoyées : prix d’achat en euros, nombres, listes', () => {
  const r = LT.nettoyer({ coutCents: '1 200,50', capacite: '150', surface: '300 m²', capaciteAssis: '', equipements: 'Cuisine\n\nTerrasse', statut: 'masque', nom: ' Péniche ', inconnu: 'x' }, 'P');
  assert.deepStrictEqual(r.champs, { coutCents: 120050, capacite: 150, surface: 300, capaciteAssis: null, equipements: ['Cuisine', 'Terrasse'], statut: 'masque', nom: 'Péniche' });
  assert.strictEqual(LT.nettoyer({ coutCents: '' }).champs.coutCents, null);
});
test('erreurs claires', () => {
  assert.match(LT.nettoyer({ coutCents: 'abc' }, 'Loft').erreur, /Loft : le prix d’achat/);
  assert.match(LT.nettoyer({ capacite: 'beaucoup' }, 'Loft').erreur, /n’est pas un nombre/);
  assert.match(LT.nettoyer({ nom: '  ' }, 'Loft').erreur, /nom ne peut pas être vide/);
});
test('présentation à copier-coller', () => {
  const t = LT.presentation({ nom: 'Le Boreas', type: 'Bateau navigant', ville: 'Paris 13e', cp: '75013', capacite: 400, capaciteAssis: 200, capaciteDebout: 400, surface: 700, prixTexte: '3 000 € HT', description: 'Un bateau.', equipements: ['Sono'], evenements: ['Mariage'] });
  assert.match(t, /^Le Boreas\nBateau navigant · 75013 Paris 13e\nJusqu’à 400 personnes \(200 assis · 400 debout\) · 700 m²\nTarif : 3 000 € HT\n\nUn bateau\./);
  assert.match(t, /Sur place : Sono\nIdéal pour : Mariage$/);
});
test('export Excel : en-tête + une ligne par lieu, prix du devis', () => {
  const L = LT.lignesXlsx([{ nom: 'A', prixTexte: '1 200 € TTC', coutCents: 80000, departement: '75' }], prixLieuCents);
  assert.strictEqual(L.length, 2);
  assert.deepStrictEqual(L[1].slice(0, 5), ['A', 'Visible', 800, '1 200 € TTC', 1000]);
  assert.strictEqual(L[1][10], '75 Paris');
});
