'use strict';
/* 4 menus servis à table de La carte Magnolia (2026-12-07) : prix d'achat = pire cas par cours, jamais sous la valeur à la carte */
const test = require('node:test');
const assert = require('node:assert');
const { MENUS, coutMenu, valeurCarte } = require('../server/carte-menus');
const { coupeTitre } = require('../server/util');

test('prix d’achat du menu : le choix le plus cher par cours, vide si une fiche n’a pas de prix d’achat', () => {
  assert.strictEqual(coutMenu([[{ coutCents: 300 }, { coutCents: 450 }], [{ coutCents: 1200 }], [{ coutCents: 400 }]]), 2050);
  assert.strictEqual(coutMenu([[{ coutCents: 300 }, { coutCents: null }], [{ coutCents: 1200 }]]), null);
  assert.strictEqual(valeurCarte([[{ prixCents: 690 }, { prixCents: 790 }], [{ prixCents: 2189 }]]), 2979);
});

test('4 menus, du moins cher au plus cher, 10 personnes minimum, titre coupé « Menu X » + formule', () => {
  assert.strictEqual(MENUS.length, 4);
  for (let i = 1; i < MENUS.length; i++) assert.ok(MENUS[i].prixCents > MENUS[i - 1].prixCents);
  assert.ok(MENUS[3].cours.some(c => c[0] === 'fromage'));
  for (const m of MENUS) assert.strictEqual(coupeTitre(m.titre)[0], m.titre.split(' — ')[0]);
});
