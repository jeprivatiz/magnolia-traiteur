'use strict';
/* Plateaux repas : pas de relance (Jean-Luc, 2026-12-06) ; mixte = relance sauf date dans les 2 jours */
const test = require('node:test');
const assert = require('node:assert/strict');
const SR = require('../server/sans-relance');
const { preparerAlerte } = require('../server/relances');

const bySlug = new Map([
  ['plateau-a', { slug: 'plateau-a', rubrique: 'plateaux-repas', prixCents: 2490, minCommandeCents: 10000 }],
  ['sac-isotherme-magnolia-6-plateaux', { slug: 'sac-isotherme-magnolia-6-plateaux', rubrique: 'plateaux-repas' }],
  ['coca', { slug: 'coca', rubrique: 'boissons' }],
  ['buffet', { slug: 'buffet', rubrique: 'traiteur' }],
]);
const now = Date.parse('2026-12-06T18:00:00Z');

test('classement : plateaux, mixte, événement', () => {
  assert.equal(SR.classer([{ slug: 'plateau-a' }, { slug: 'coca' }, { slug: 'sac-isotherme-magnolia-6-plateaux' }], bySlug), 'plateaux');
  assert.equal(SR.classer([{ produit: 'plateau-a' }, { designation: 'Livraison' }], bySlug), 'plateaux');
  assert.equal(SR.classer([{ slug: 'plateau-a' }, { slug: 'buffet' }], bySlug), 'mixte');
  assert.equal(SR.classer([{ slug: 'buffet' }, { slug: 'coca' }], bySlug), 'evenement');
  assert.equal(SR.classer([], bySlug, { commandeDirecte: true }), 'plateaux');
});

test('règle : plateaux jamais, mixte seulement si la date est à plus de 2 jours', () => {
  assert.equal(SR.sansRelance('plateaux', '2027-06-12', now), true);
  assert.equal(SR.sansRelance('evenement', '2026-12-07', now), false);
  assert.equal(SR.sansRelance('mixte', '2026-12-08', now), true);
  assert.equal(SR.sansRelance('mixte', '2026-12-09', now), false);
  assert.equal(SR.sansRelance('mixte', '', now), false);
});

test('alerte équipe « devis à relancer » : sans les devis de plateaux repas', async () => {
  const vieux = new Date(now - 50 * 36e5).toISOString();
  const db = new Map([
    ['devis/v1', { id: 'v1', numero: 'D-1', statut: 'envoye', envoyeLe: vieux, lignes: [{ produit: 'plateau-a' }] }],
    ['devis/v2', { id: 'v2', numero: 'D-2', statut: 'envoye', envoyeLe: vieux, lignes: [{ produit: 'buffet' }] }],
  ]);
  const store = { list: async c => [...db].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k, data: v })), set: async (k, v) => db.set(k, v) };
  const a = await preparerAlerte(store, { site: 'https://x', esc: s => String(s ?? ''), bySlug }, now);
  assert.equal(a.devis, 1); assert.match(a.html, /D-2/); assert.doesNotMatch(a.html, /D-1/);
});
