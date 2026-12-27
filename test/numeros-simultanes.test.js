'use strict';
/* Deux demandes reçues au même instant ne prennent jamais le même numéro (Jean-Luc, 2026-12-27) */
const { test } = require('node:test');
const assert = require('node:assert');
const { prochainNumero } = require('../server/devis');

const attente = () => new Promise(r => setTimeout(r, 2));
const magasin = () => {
  const docs = new Map();
  return { docs, get: async p => { await attente(); return docs.has(p) ? structuredClone(docs.get(p)) : null; }, set: async (p, d) => { await attente(); docs.set(p, structuredClone(d)); } };
};
const an = new Date().getFullYear();

test('vingt demandes au même instant : vingt numéros qui se suivent', async () => {
  const store = magasin();
  const n = await Promise.all(Array.from({ length: 20 }, () => prochainNumero(store, 'demande')));
  assert.deepStrictEqual(n, Array.from({ length: 20 }, (_, i) => `R-${an}-${String(i + 1).padStart(4, '0')}`));
});

test('factures et devis mélangés : chaque suite reste sans trou ni doublon', async () => {
  const store = magasin();
  store.docs.set(`compteurs/facture-${an}`, { n: 41 });
  const n = await Promise.all(['facture', 'devis', 'facture', 'avoir', 'devis'].map(t => prochainNumero(store, t)));
  assert.deepStrictEqual(n, [`F-${an}-0042`, `D-${an}-0001`, `F-${an}-0043`, `A-${an}-0001`, `D-${an}-0002`]);
});

test('une panne de la base ne bloque pas les numéros suivants', async () => {
  const store = magasin(), set = store.set;
  store.set = async () => { throw new Error('panne'); };
  await assert.rejects(prochainNumero(store, 'devis'), /panne/);
  store.set = set;
  assert.strictEqual(await prochainNumero(store, 'devis'), `D-${an}-0001`);
});
