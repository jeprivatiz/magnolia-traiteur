'use strict';
/* Sections automatiques des devis (Jean-Luc, 2026-12-08) */
const test = require('node:test');
const assert = require('node:assert');
const S = require('../public/js/devis-sections.js');

const CAT = {
  'colombo-poulet': { slug: 'colombo-poulet', rubrique: 'saveurs-du-monde', titre: 'Colombo de poulet' },
  'coca': { slug: 'coca', rubrique: 'boissons', rangement: 'sodas', titre: 'Coca-Cola', tva: 10 },
  'champagne': { slug: 'champagne', rubrique: 'boissons', titre: 'Champagne', tva: 20 },
  'tire-bouchon': { slug: 'tire-bouchon', rubrique: 'boissons', titre: 'Tire-bouchon', tva: 20 },
  'serveur': { slug: 'serveur', rubrique: 'personnel', titre: 'Serveur' },
  'dj': { slug: 'dj', rubrique: 'musique-animations', titre: 'DJ' },
  'plateau': { slug: 'plateau', rubrique: 'grand-large', titre: 'Plateau royal' },
};
const T = slug => CAT[slug];
const L = (slug, x = {}) => ({ designation: CAT[slug]?.titre || slug, qte: 1, produit: slug, ...x });
const titres = l => l.filter(x => x.type === 'titre').map(x => x.designation);

test('sectionDe : rubrique, boissons alcoolisées / softs, personnel, livraison, lieu, observation', () => {
  assert.strictEqual(S.sectionDe(L('colombo-poulet'), T), 'buffet');
  assert.strictEqual(S.sectionDe(L('coca'), T), 'softs');
  assert.strictEqual(S.sectionDe(L('champagne'), T), 'alcool');
  assert.strictEqual(S.sectionDe(L('tire-bouchon'), T), 'options');
  assert.strictEqual(S.sectionDe(L('serveur', { personnel: true }), T), 'personnel');
  assert.strictEqual(S.sectionDe({ designation: 'Personnel de service', personnel: true }, T), 'personnel');
  assert.strictEqual(S.sectionDe({ designation: 'Livraison et reprise', unite: 'km', livraison: true }, T), 'livraison');
  assert.strictEqual(S.sectionDe({ designation: 'Privatisation · Villa', produit: 'lieu-villa' }, T), 'lieu');
  assert.strictEqual(S.sectionDe(L('dj'), T), 'options');
  assert.strictEqual(S.sectionDe({ designation: 'Nouvelle ligne' }, T), 'observation');
});

test('inserer : crée les titres dans le bon ordre et range sous le titre existant', () => {
  let l = [];
  l = S.inserer(l, L('serveur', { personnel: true }), 'personnel');
  l = S.inserer(l, L('colombo-poulet'), 'buffet');
  l = S.inserer(l, { designation: 'Nouvelle ligne' }, 'observation');
  l = S.inserer(l, L('coca'), 'softs');
  l = S.inserer(l, L('champagne'), 'alcool');
  l = S.inserer(l, L('plateau'), 'plateaux');
  assert.deepStrictEqual(titres(l), ['Buffet & cocktail', 'Plateaux & coffrets', 'Boissons alcoolisées', 'Softs & eaux', 'Personnel', 'Observation']);
  assert.strictEqual(l[l.length - 1].designation, 'Nouvelle ligne');
  /* deuxième plat : sous le même titre, pas de doublon */
  l = S.inserer(l, { ...L('colombo-poulet'), designation: 'Colombo bis' }, 'buffet');
  assert.strictEqual(titres(l).filter(t => t === 'Buffet & cocktail').length, 1);
  assert.strictEqual(l[2].designation, 'Colombo bis');
});

test('ranger : devis commencé sans titres, titre écrit à la main gardé avant Observation, supplément suit son plat', () => {
  const lignes = [
    { designation: 'Livraison et reprise', unite: 'km', livraison: true },
    L('coca'), L('colombo-poulet'), { designation: 'Supplément coq', supplement: 'x' },
    { designation: 'Personnel de service', personnel: true }, { designation: 'Remarque libre' },
    { type: 'titre', designation: 'Menu enfants' }, { designation: 'Nuggets maison' },
  ];
  assert.ok(S.aRanger(lignes.slice(0, 5)));
  const r = S.ranger(lignes, T);
  assert.deepStrictEqual(titres(r), ['Buffet & cocktail', 'Softs & eaux', 'Personnel', 'Livraison', 'Menu enfants', 'Observation']);
  assert.deepStrictEqual(r.slice(0, 3).map(x => x.designation), ['Buffet & cocktail', 'Colombo de poulet', 'Supplément coq']);
  assert.strictEqual(r[r.length - 1].designation, 'Remarque libre');
  /* ranger deux fois ne change rien */
  assert.deepStrictEqual(S.ranger(r, T), r);
});
