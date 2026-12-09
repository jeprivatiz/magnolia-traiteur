'use strict';
const test = require('node:test');
const assert = require('node:assert');
const FAC = require('../server/factures');

const dv = (id, date, statut = 'accepte', pu = 100000) => ({ id, numero: id, statut, clientId: 'c' + id, evenement: { date }, lignes: [{ designation: 'x', qte: 1, puCents: pu, tva: 10 }] });

test('alerte rouge : événement à 20 jours ou moins et pas tout réglé', () => {
  const today = '2026-12-09';
  const devis = [dv('a', '2026-12-20'), dv('b', '2026-12-25'), dv('c', '2026-12-29'), dv('d', '2027-01-15'), dv('e', '2026-12-20', 'envoye'), dv('f', '2026-12-15')];
  const factures = [
    { id: 'fb', devisId: 'b', lignes: devis[1].lignes, reglements: [{ montantCents: 50000, date: today }] },
    { id: 'ff', devisId: 'f', lignes: devis[5].lignes, reglements: [{ montantCents: 100000, date: today }] },
  ];
  const l = FAC.alertesPaiement(devis, factures, [], today);
  assert.deepStrictEqual(l.map(x => x.devisId), ['a', 'b', 'c']);
  assert.match(l[0].texte, /11 jours : aucun acompte reçu/);
  assert.match(l[1].texte, /solde non reçu/);
  assert.strictEqual(l[1].resteCents, 50000);
  assert.deepStrictEqual(l[1].factureIds, ['fb']);
  assert.match(l[2].texte, /20 jours/);
});
