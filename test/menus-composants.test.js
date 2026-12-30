'use strict';
/* composants des menus (salades, cakes, quiches…) et animations salées distinctes (Jean-Luc, 2026-12-08) */
const test = require('node:test');
const assert = require('node:assert');
const PM = require('../server/plateaux-metro');

test('famille des références : devinée depuis le nom, gardée si choisie', () => {
  const L = PM.netteListe([{ id: 'a1', nom: 'Salade piémontaise', pieces: 10 }, { id: 'a2', nom: 'Cake chèvre courgette' }, { id: 'a3', nom: 'Quiche lorraine' }, { id: 'a4', nom: 'Mini wraps' }, { id: 'a5', nom: 'Taboulé', famille: 'buffet' }]);
  assert.deepStrictEqual(L.map(x => x.famille), ['salade', 'cake', 'quiche', 'plateau', 'buffet']);
  assert.ok(PM.FOURNISSEURS.includes('Fait maison'));
});

test('animations salées gardées à part des sucrées', () => {
  const f = PM.nette({ plateaux: [], animations: ['fontaine'], animationsSalees: ['bar-a-saumon-fume', 'bar-a-huitres', 'x y'], animChoixSalees: 1 });
  assert.deepStrictEqual(f.animationsSalees, ['bar-a-saumon-fume', 'bar-a-huitres']);
  assert.strictEqual(f.animChoixSalees, undefined);
  assert.deepStrictEqual(f.animations, ['fontaine']);
});

test('Prépa : une liste « Animation salée » distincte, sans doubler un groupe existant', () => {
  const g = { m: { plateaux: [], animations: ['Fontaine à chocolat'], animationsSalees: ['Bar à saumon', 'Bar à foie gras', 'Bar à huîtres'] }, t: { plateaux: [], animations: ['Churros'], animationsSalees: [] } };
  const c = PM.choixAnimations({ t: [{ groupe: 'Votre animation sucrée', options: ['Churros'] }] }, g);
  assert.deepStrictEqual(c.m.map(x => x.groupe), ['Animation salée', 'Animation sucrée']);
  assert.deepStrictEqual(c.m[0].options, ['Bar à saumon', 'Bar à foie gras', 'Bar à huîtres']);
  assert.strictEqual(c.t.length, 1);
});

test('bon A4 : animations salées imprimées', () => {
  const L = [{ id: 'l1', type: 'produit', produit: 'm', designation: 'Menu Magnolia', qteDevis: 30, items: [] }], M = PM.pourBon(L, { m: { plateaux: [], animations: [], animationsSalees: ['Bar à saumon'] } });
  assert.match(require('../server/prepa').documentHtml({ client: {}, evenement: {}, horaires: {}, personnelDevis: [], allergenesProduits: [], lignes: L, metro: M }), /Animations de la formule : Bar à saumon/);
});
