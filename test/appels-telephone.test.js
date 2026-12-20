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

test('moyenne de 5 appels : du premier jour du site jusqu’à hier', async () => {
  const j = AT.joursMoyenne('2026-11-25', new Date('2026-12-20T09:00:00Z'));
  assert.strictEqual(j[0], '2026-11-25'); assert.strictEqual(j.at(-1), '2026-12-19'); assert.strictEqual(j.length, 25);
  assert.strictEqual(AT.joursMoyenne('2026-10-01', new Date('2026-12-20T09:00:00Z'))[0], '2026-11-21');
  const docs = new Map([['demandes/a', { createdAt: '2026-11-28T10:00:00Z' }], [AT.DOC, { jours: { '2026-12-01': { n: 2 } } }]]);
  const store = { get: async k => docs.get(k), set: async (k, v) => docs.set(k, v), list: async c => [...docs].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k, data })) };
  const r = await AT.repriseMoyenne(store, new Date('2026-12-20T09:00:00Z'));
  assert.deepStrictEqual(r, { depuis: '2026-11-28', jours: 21 });
  const jours = docs.get(AT.DOC).jours;
  assert.strictEqual(jours['2026-12-01'].n, 2); assert.strictEqual(jours['2026-12-19'].n, 4); assert.ok(!jours['2026-12-20']);
  assert.strictEqual(await AT.repriseMoyenne(store), null);
});

test('correction 5 → 4 : seulement les jours posés par la moyenne', async () => {
  const docs = new Map([[AT.DOC, { jours: { '2026-12-01': { n: 5, par: 'Moyenne (5 par jour)' }, '2026-12-02': { n: 5, par: 'Liam Bernard' }, '2026-12-03': { n: 2, par: 'Romain' } } }]]);
  const store = { get: async k => docs.get(k), set: async (k, v) => docs.set(k, v) };
  assert.deepStrictEqual(await AT.moyenneA4(store), { jours: 1 });
  const j = docs.get(AT.DOC).jours;
  assert.strictEqual(j['2026-12-01'].n, 4); assert.strictEqual(j['2026-12-01'].par, 'Moyenne (4 par jour)');
  assert.strictEqual(j['2026-12-02'].n, 5); assert.strictEqual(j['2026-12-03'].n, 2);
  assert.strictEqual(await AT.moyenneA4(store), null);
});

test('13 anciens clients en novembre, une seule fois, sans écraser', async () => {
  const docs = new Map(), store = { get: async k => docs.get(k), set: async (k, v) => docs.set(k, v) };
  assert.deepStrictEqual(await AT.anciensNovembre(store), { pose: true });
  assert.strictEqual(AT.total(docs.get(AT.DOC_ANCIEN).jours, '2026-11-01', '2026-11-30'), 13);
  assert.strictEqual(await AT.anciensNovembre(store), null);
  const d2 = new Map([[AT.DOC_ANCIEN, { jours: { '2026-11-12': { n: 2 } } }]]), s2 = { get: async k => d2.get(k), set: async (k, v) => d2.set(k, v) };
  assert.deepStrictEqual(await AT.anciensNovembre(s2), { pose: false });
  assert.strictEqual(AT.total(d2.get(AT.DOC_ANCIEN).jours, '2026-11-01', '2026-11-30'), 2);
});
