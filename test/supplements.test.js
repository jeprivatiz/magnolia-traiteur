'use strict';
const test = require('node:test');
const assert = require('node:assert');
const D = require('../server/devis');

const p = { slug: 'b', titre: 'Buffet antillais — Plat seul', prixCents: 1490, tva: 10, coutCents: 500,
  groupes: [{ id: 'plats', mode: 'quantites', options: [{ id: 'colombo', label: 'Colombo de poulet', supCents: 0 }, { id: 'coq-roussi', label: 'Coq roussi', supCents: 500 }] }] };

test('coq roussi : + 5 € par part, sur une ligne à part du devis', () => {
  const l = { slug: 'b', titre: p.titre, qte: 30, choix: { plats: ['colombo:15', 'coq-roussi:15'] } };
  const est = D.estimerLigne(l, p);
  assert.strictEqual(est.totalCents, 1490 * 30 + 15 * 500);
  const lignes = D.lignesDepuisDemande({ lignes: [{ ...l, prixCents: 1490, supCents: est.supCents }] }, { bySlug: new Map([['b', p]]) });
  assert.strictEqual(lignes[0].puCents, 1490);
  assert.strictEqual(lignes[1].designation, 'Supplément coq roussi');
  assert.strictEqual(lignes[1].qte, 15);
  assert.strictEqual(lignes[1].puCents, 500);
});

test('devis préparé par l’IA : parts de coq roussi lues dans la note', () => {
  assert.deepStrictEqual(D.choixDepuisNote('plats : colombo de poulet × 20, coq roussi × 10', p, 30), { plats: ['coq-roussi:10'] });
  assert.deepStrictEqual(D.choixDepuisNote('Coq roussi pour tout le monde', p, 30), { plats: ['coq-roussi:30'] });
  assert.deepStrictEqual(D.choixDepuisNote('colombo de poulet', p, 30), {});
});

test('christophines : + 3 € TTC par personne sur le prix de la formule', () => {
  const f = { slug: 'buffet-antillais-plat-seul', prixCents: 1990, groupes: [{ id: 'acc', options: [{ id: 'riz', label: 'Riz nature', supCents: 0 }, { id: 'chr', label: 'Gratin de christophines', supCents: 300 }] }] };
  const e = D.estimerLigne({ qte: 20, choix: { acc: ['riz', 'chr'] } }, f);
  assert.strictEqual(e.supCents, 300);
  assert.strictEqual(e.totalCents, (1990 + 300) * 20);
});

test('lasagnes du buffet italien : nombre de parts choisi par le client, à part du devis', () => {
  const it = { slug: 'buffet-italien-entree-plat-dessert', titre: 'Buffet italien', prixCents: 2500, tva: 10,
    groupes: [{ id: 'options', mode: 'quantites', libre: true, facultatif: true, minParVariete: 5, options: [{ id: 'las', label: 'Lasagnes à la bolognaise', supCents: 490 }] }] };
  const l = { slug: it.slug, titre: it.titre, qte: 30, choix: { options: ['las:12'] } };
  const est = D.estimerLigne(l, it);
  assert.strictEqual(est.totalCents, 2500 * 30 + 12 * 490);
  const lignes = D.lignesDepuisDemande({ lignes: [{ ...l, prixCents: 2500, supCents: est.supCents }] }, { bySlug: new Map([[it.slug, it]]) });
  assert.strictEqual(lignes[1].designation, 'Supplément lasagnes à la bolognaise');
  assert.strictEqual(lignes[1].qte, 12);
  /* facultatif, quantité libre : jamais « incomplet » même si 12 ≠ 30 invités, ni sans lasagnes */
  const cat = { bySlug: new Map([[it.slug, it]]) };
  const dem = c => ({ type: 'devis', lignes: [{ ...l, prixCents: 2500, choix: c }], evenement: {}, contact: {} });
  assert.ok(!D.raisonsDevisManuel(dem({ options: ['las:12'] }), cat).some(r => /incomplets/.test(r)));
  assert.ok(!D.raisonsDevisManuel(dem({}), cat).some(r => /incomplets/.test(r)));
});
