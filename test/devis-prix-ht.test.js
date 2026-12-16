'use strict';
/* Devis de Chantal MANDRET (Jean-Luc 2026-12-16) : les prix HT de Teamleader recopiés dans la colonne PU TTC donnaient
   548,00 € TTC au lieu de 608,75 €. Le cadre « 🧮 Ajouter la TVA » de l'écran Devis multiplie chaque prix coché par sa TVA :
   on vérifie ici que le total obtenu est bien celui de Teamleader (548,00 HT + 48,85 TVA 10 % + 11,90 TVA 20 %). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { totaux } = require('../server/devis');

const ht = [
  { qte: 11, puCents: 990, tva: 10 }, { qte: 22, puCents: 590, tva: 10 }, { qte: 1, puCents: 4990, tva: 10 }, { qte: 1, puCents: 4990, tva: 10 },
  { qte: 22, puCents: 250, tva: 10 }, { qte: 22, puCents: 250, tva: 10 }, { qte: 2, puCents: 2000, tva: 10 }, { qte: 1, puCents: 2500, tva: 20 },
  { qte: 1, puBaseCents: 6900, remisePct: 50, puCents: 3450, tva: 20, livraison: true },
];
/* même règle que le bouton (htAvecTva dans public/admin/admin.js) */
const avecTva = l => { const k = c => Math.round(c * (1 + l.tva / 100));
  return l.remisePct ? { ...l, puBaseCents: k(l.puBaseCents), puCents: Math.round(k(l.puBaseCents) * (1 - l.remisePct / 100)) } : { ...l, puCents: k(l.puCents) }; };

test('prix HT tapés comme TTC : 548,00 € ; après « Ajouter la TVA » : 608,75 € comme Teamleader', () => {
  assert.strictEqual(totaux({ lignes: ht }).ttcCents, 54800);
  const t = totaux({ lignes: ht.map(avecTva) });
  assert.strictEqual(t.ttcCents, 60875);
  assert.strictEqual(t.htCents, 54800);
  assert.deepStrictEqual(t.tva, { 10: 4885, 20: 1190 });
});

test('écran Devis : cadre 🧮 et alerte prix HT du catalogue présents', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public/admin/admin.js'), 'utf8');
  assert.match(js, /id=\\?"dvHt\\?"/);
  assert.match(js, /data-htok/);
  assert.match(js, /const htAvecTva = \(c, l\) => Math\.round\(c \* \(1 \+ \(l\.tva \?\? 10\) \/ 100\)\)/);
});
