'use strict';
/* Repas servi à table à composer (Jean-Luc, 2026-12-08) : 6 entrées, 6 plats, 6 desserts, boissons et service en option */
const test = require('node:test');
const assert = require('node:assert');
const { COURS, PHRASE, textes } = require('../server/repas-servi');

test('6 entrées, 6 plats, 6 desserts, sans doublon', () => {
  assert.deepStrictEqual(COURS.map(c => c[0]), ['entree', 'plat', 'dessert']);
  for (const c of COURS) { assert.strictEqual(c[3].length, 6); assert.strictEqual(new Set(c[3]).size, 6); }
});

test('textes : le client choisit, plus « au fil d’un échange », boissons et service en option', () => {
  const pc = COURS.map(c => c[3].map(s => ({ titre: s })));
  const { description, sousPhoto } = textes(pc, 4990);
  const tout = [...description, ...sousPhoto].join('\n');
  assert.ok(tout.includes(PHRASE));
  assert.ok(!/échange/.test(tout));
  assert.ok(!/à discrétion/.test(tout));
  assert.ok(/boissons et le personnel de service/.test(tout));
  assert.ok(tout.includes('49,90 €'));
});
