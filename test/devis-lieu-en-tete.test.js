'use strict';
/* règle Jean-Luc (2026-12-09) : le lieu de réception toujours en haut du devis */
const test = require('node:test');
const assert = require('node:assert');
const S = require('../public/js/devis-sections.js');
const T = t => ({ type: 'titre', designation: t });
const noms = l => l.map(x => x.designation);

test('le bloc « Lieu de réception » passe en tête', () => {
  const r = S.lieuEnTete([T('Buffet & cocktail'), { designation: 'Buffet', produit: 'b' }, T('Lieu de réception'), { designation: 'Privatisation', produit: 'lieu-a' }, T('Livraison'), { designation: 'Livraison', unite: 'km' }]);
  assert.deepStrictEqual(noms(r), ['Lieu de réception', 'Privatisation', 'Buffet & cocktail', 'Buffet', 'Livraison', 'Livraison']);
});
test('ligne de lieu sans titres : première ligne', () => {
  assert.deepStrictEqual(noms(S.lieuEnTete([{ designation: 'Buffet', produit: 'b' }, { designation: 'Privatisation', produit: 'lieu-a' }])), ['Privatisation', 'Buffet']);
});
test('ligne de lieu rangée ailleurs : remonte sous un titre Lieu', () => {
  const r = S.lieuEnTete([T('Buffet & cocktail'), { designation: 'Buffet', produit: 'b' }, { designation: 'Privatisation', produit: 'lieu-a' }]);
  assert.deepStrictEqual(noms(r), ['Lieu de réception', 'Privatisation', 'Buffet & cocktail', 'Buffet']);
});
test('sans lieu ou déjà en tête : rien ne change', () => {
  const a = [{ designation: 'Buffet', produit: 'b' }]; assert.strictEqual(S.lieuEnTete(a), a);
  const b = [T('Lieu de réception'), { designation: 'P', produit: 'lieu-a' }, T('Buffet & cocktail'), { designation: 'B', produit: 'b' }]; assert.strictEqual(S.lieuEnTete(b), b);
});
test('le rangement en sections met le lieu en premier', () => {
  const r = S.ranger([{ designation: 'Livraison', unite: 'km' }, { designation: 'P', produit: 'lieu-a' }], () => null);
  assert.strictEqual(r[0].designation, 'Lieu de réception');
});
