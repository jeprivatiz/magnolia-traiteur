'use strict';
const test = require('node:test');
const assert = require('node:assert');
const AT = require('../server/appels-telephone');

test('nombre d’appels : entier entre 0 et 500', () => {
  assert.strictEqual(AT.nombre('4'), 4);
  assert.strictEqual(AT.nombre('3,6'), 4);
  assert.strictEqual(AT.nombre(0), 0);
  assert.strictEqual(AT.nombre(-1), null);
  assert.strictEqual(AT.nombre('abc'), null);
  assert.strictEqual(AT.nombre(501), null);
});

test('jour au format AAAA-MM-JJ', () => {
  assert.ok(AT.jourOk('2026-12-20'));
  assert.ok(!AT.jourOk('20/12/2026'));
  assert.ok(!AT.jourOk(''));
});

test('total des appels sur une période', () => {
  const j = { '2026-12-18': { n: 3 }, '2026-12-19': { n: 5 }, '2026-12-20': { n: 4 }, '2026-11-30': { n: 9 } };
  assert.strictEqual(AT.total(j, '2026-12-01', '2026-12-20'), 12);
  assert.strictEqual(AT.total(j, '2026-12-20', '2026-12-20'), 4);
  assert.strictEqual(AT.total({}, '2026-12-01', '2026-12-31'), 0);
});
