'use strict';
/* Totaux TTC des devis (Jean-Luc 2026-12-16 : « le total ne semble pas prendre en compte la TVA ») :
   les prix des lignes sont TTC ; la TVA est DÉDUITE ligne par ligne (10 % traiteur, 20 % personnel, livraison, lieux).
   Le prix d'un lieu à privatiser est mis en TTC sur le devis (« 1 500 € HT » ou « 1 500 € » → 1 800 € TTC). */
const test = require('node:test');
const assert = require('node:assert');
const { totaux } = require('../server/devis');
const LR = require('../server/lieu-remplace');

test('totaux : HT + TVA 10 % + TVA 20 % = TTC', () => {
  const t = totaux({ lignes: [
    { designation: 'Buffet', qte: 30, puCents: 2200, tva: 10 }, /* 660,00 TTC = 600,00 HT + 60,00 */
    { designation: 'Serveur', qte: 4, puCents: 4188, tva: 20 }, /* 167,52 TTC = 139,60 HT + 27,92 */
  ] });
  assert.strictEqual(t.ttcCents, 82752);
  assert.strictEqual(t.htCents, 60000 + 13960);
  assert.deepStrictEqual(t.tva, { 10: 6000, 20: 2792 });
  assert.strictEqual(t.htCents + t.tva[10] + t.tva[20], t.ttcCents);
});

test('lieu à privatiser : prix HT affiché → ligne TTC, la TVA du lieu est dans le total', () => {
  const lieu = { nom: 'Péniche', slug: 'peniche', prixTexte: 'À partir de 1 500 € HT', coutCents: 100000 };
  const l = LR.ligneLieu(lieu, LR.prixTtcCents(lieu));
  assert.strictEqual(l.puCents, 180000);
  assert.strictEqual(l.coutCents, 120000, 'achat HT de la fiche passé en TTC, comme les autres lignes');
  const t = totaux({ lignes: [l] });
  assert.strictEqual(t.htCents, 150000);
  assert.strictEqual(t.tva[20], 30000);
  assert.strictEqual(t.ttcCents, 180000);
  assert.strictEqual(t.marge.margeHtCents, 50000);
  assert.strictEqual(LR.prixTtcCents({ prixTexte: '2 388 € TTC' }), 238800, 'un prix TTC reste tel quel (avant : 1 990 €)');
});
