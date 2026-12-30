'use strict';
/* Écran Devis : HT sous chaque prix TTC (Romain, 2026-12-30). Le devis du client reste en TTC. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { totaux } = require('../server/devis');
const js = fs.readFileSync(path.join(__dirname, '..', 'public/admin/admin.js'), 'utf8');

/* la vraie fonction de l'écran */
const htLigne = eval(js.match(/const htLigne = (\(c, l\) => .*);/)[1]);

test('HT de chaque ligne selon son taux de TVA ; leur somme = Total HT du devis', () => {
  const L = [{ qte: 30, puCents: 1090, tva: 10 }, { qte: 4, puCents: 4188, tva: 20 }, { qte: 3, puCents: 527, tva: 5.5 }, { qte: 2, puCents: 1100 }];
  assert.deepStrictEqual(L.map(l => htLigne(l.puCents, l)), [991, 3490, 500, 1000]);
  assert.strictEqual(L.reduce((s, l) => s + htLigne(l.puCents * l.qte, l), 0), totaux({ lignes: L }).htCents);
});

test('HT dans les cases Prix et Total, mis à jour pendant la frappe', () => {
  assert.match(js, /<small class="ht-v">\$\{puHtCase\(l\)\}/);
  assert.match(js, /data-l="Total TTC">\$\{totCase\(l\)\}/);
  assert.match(js, /cell\.innerHTML = totCase\(l\)/);
  assert.match(js, /puh\.textContent = puHtCase\(l\)/);
});
