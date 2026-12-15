const test = require('node:test');
const assert = require('node:assert');
const { accordUnite, qteUnite } = require('../server/util');

test('accord des unités sur les devis', () => {
  const cas = [[100, 'personne', '100 personnes'], [2, 'gâteau', '2 gâteaux'], [15, 'bouteille', '15 bouteilles'], [1, 'gâteau', '1 gâteau'],
    [1.5, 'personne', '1,5 personne'], [2, 'km', '2 km'], [3, 'lot de 6', '3 lots de 6'], [2, 'rack de 49 flûtes', '2 racks de 49 flûtes'],
    [4, 'part individuelle', '4 parts individuelles'], [2, 'forfait', '2 forfaits'], [5, 'pièces', '5 pièces'], [3, 'heure', '3 heures'],
    [2, 'plateau', '2 plateaux'], [2, 'pers.', '2 pers.'], [2, 'demi-journée', '2 demi-journées'], ['2,5', 'litre', '2,5 litres'], [0, 'pièce', '0 pièce']];
  for (const [q, u, attendu] of cas) assert.strictEqual(qteUnite(q, u), attendu);
  assert.strictEqual(accordUnite(3, ''), '');
});
