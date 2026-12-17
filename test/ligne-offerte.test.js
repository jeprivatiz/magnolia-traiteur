'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { controleMarge, marge, estOffert } = require('../server/devis');

/* 🎁 Offrir une ligne (Jean-Luc 2026-12-17) : petit pack traiteur offert sur un devis de mairie */
const buffet = { designation: 'Buffet', qte: 30, puCents: 2500, coutCents: 1000, tva: 10 };
const pack = { designation: 'Petit pack traiteur', qte: 30, puCents: 290, coutCents: 150, tva: 20 };

test('un pack à 0 € sans « Offert » reste bloqué (vendu sous son coût)', () => {
  assert.ok(controleMarge({ lignes: [buffet, { ...pack, puCents: 0 }] }).length);
});
test('un pack offert (remise 100 %) passe, et son prix d’achat reste dans la marge', () => {
  const offert = { ...pack, puBaseCents: 290, remisePct: 100, puCents: 0, offert: true };
  assert.ok(estOffert(offert));
  assert.deepStrictEqual(controleMarge({ lignes: [buffet, offert] }), []);
  const m = marge({ lignes: [buffet, offert] });
  assert.strictEqual(m.achatTtcCents, 30 * 1000 + 30 * 150);
});
test('marge totale négative toujours bloquée', () => {
  const gros = { ...pack, qte: 1000, puBaseCents: 290, remisePct: 100, puCents: 0, offert: true };
  assert.ok(controleMarge({ lignes: [buffet, gros] }).length);
});
