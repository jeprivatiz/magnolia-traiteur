'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { compareRub, parPrix } = require('../server/catalogue');

const R = 'cocktails-buffets';
const tri = (L, r = R) => L.slice().sort((a, b) => compareRub(a, b, r)).map(p => p.slug);

test('Cocktails & buffets : du moins cher au plus cher, Sur devis à la fin', () => {
  const L = [{ slug: 'c', prixCents: 3490 }, { slug: 'devis', prixCents: null }, { slug: 'a', prixCents: 1890 }, { slug: 'b', prixCents: 2490 }];
  assert.deepStrictEqual(tri(L), ['a', 'b', 'c', 'devis']);
});
test('un numéro choisi au back-office passe devant le prix', () => {
  const L = [{ slug: 'a', prixCents: 1890 }, { slug: 'cher', prixCents: 9000, ordres: { [R]: 1 } }, { slug: 'b', prixCents: 2490 }];
  assert.deepStrictEqual(tri(L), ['cher', 'a', 'b']);
});
test('autre rubrique : ordre habituel inchangé', () => {
  const L = [{ slug: 'x', prixCents: 100, ordre: 2 }, { slug: 'y', prixCents: 9000, ordre: 1 }];
  assert.deepStrictEqual(tri(L, 'boissons'), ['y', 'x']);
});
test('Nos buffets des spécialités : par prix, tri stable', () => {
  assert.deepStrictEqual(parPrix([{ slug: 'b', prixCents: 2000 }, { slug: 'n' }, { slug: 'a', prixCents: 1500 }, { slug: 'b2', prixCents: 2000 }]).map(p => p.slug), ['a', 'b', 'b2', 'n']);
});
