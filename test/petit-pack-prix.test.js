'use strict';
/* Petit pack traiteur éco-responsable à 2,90 € TTC/pers., achat 1,50 € (Jean-Luc, 2026-12-08) */
const test = require('node:test');
const assert = require('node:assert/strict');
const { prixPetitPack } = require('../server/pack-eco');
const D = require('../server/devis');

test('prix du petit pack : réglage, fiche et textes, une seule fois', async () => {
  const m = new Map();
  const store = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  m.set('site/reglages', { tarifs: { packs: [{ id: 'petit', label: 'Petit', prixCents: 450 }, { id: 'grand', label: 'Grand', prixCents: 660 }] } });
  m.set('produits/petit-pack-traiteur-eco-responsable', { slug: 'petit-pack-traiteur-eco-responsable', prixCents: 450, extrait: '4,50 € TTC par personne.', description: ['4,50 € TTC par personne. Minimum 6.'], seoDescription: 'Pack : 4,50 € TTC par personne.' });
  assert.equal(await prixPetitPack(store), true);
  const T = m.get('site/reglages').tarifs;
  assert.deepEqual(T.packs.map(p => p.prixCents), [290, 660]);
  assert.equal(T.packs[0].coutCents, 150);
  const p = m.get('produits/petit-pack-traiteur-eco-responsable');
  assert.equal(p.prixCents, 290); assert.equal(p.coutCents, 150);
  assert.equal(p.extrait, '2,90 € TTC par personne.');
  assert.deepEqual(p.description, ['2,90 € TTC par personne. Minimum 6.']);
  assert.match(p.seoDescription, /2,90 €/);
  m.set('site/reglages', { tarifs: { packs: [{ id: 'petit', prixCents: 350 }] } });
  assert.equal(await prixPetitPack(store), false);
  assert.equal(m.get('site/reglages').tarifs.packs[0].prixCents, 350);
});
