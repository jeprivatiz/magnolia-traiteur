/* Planning des prestations Matin · Midi · Soir + chevauchements (Jean-Luc, 2026-12-14) */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const MC = require('../public/js/planning-creneaux.js');

const g = x => x.g || 'prestation';

test('créneaux : matin avant 11 h 30, midi 11 h 30 – 16 h, soir dès 16 h', () => {
  assert.deepStrictEqual(MC.creneauxDe({ heure: '08:00', heureFin: '10:00' }, 'prestation'), ['matin']);
  assert.deepStrictEqual(MC.creneauxDe({ heure: '12:00', heureFin: '14:30' }, 'prestation'), ['midi']);
  assert.deepStrictEqual(MC.creneauxDe({ heure: '19:00', heureFin: '23:30' }, 'prestation'), ['soir']);
  /* une prestation qui couvre deux créneaux est dans les deux */
  assert.deepStrictEqual(MC.creneauxDe({ heure: '10:30', heureFin: '15:00' }, 'prestation'), ['matin', 'midi']);
  assert.deepStrictEqual(MC.creneauxDe({ heure: '14:00', heureFin: '02:00' }, 'prestation'), ['midi', 'soir']);
  /* sans fin : 4 h pour une prestation, 1 h pour une livraison */
  assert.deepStrictEqual(MC.creneauxDe({ heure: '11:00' }, 'prestation'), ['matin', 'midi']);
  assert.deepStrictEqual(MC.creneauxDe({ heure: '10:00' }, 'livraison'), ['matin']);
  assert.deepStrictEqual(MC.creneauxDe({ heure: '' }, 'prestation'), []);
});

test('chevauchements : même jour, horaires qui se croisent ; même personne = grave ; tâches ignorées', () => {
  const L = [
    { date: '2026-12-15', heure: '12:00', heureFin: '15:00', titre: 'A', participants: ['Romain GOUJON'] },
    { date: '2026-12-15', heure: '14:00', heureFin: '18:00', titre: 'B', participants: ['romain goujon', 'Hermine'] },
    { date: '2026-12-15', heure: '18:00', heureFin: '22:00', titre: 'C' }, /* commence quand B finit : pas de chevauchement… */
    { date: '2026-12-15', heure: '19:00', heureFin: '20:00', titre: 'T', g: 'tache' }, /* tâche interne : ignorée */
    { date: '2026-12-16', heure: '12:00', heureFin: '15:00', titre: 'D' }, /* autre jour */
    { date: '2026-12-15', heure: '', titre: 'E' },
  ];
  const c = MC.chevauchements(L, g);
  assert.strictEqual(c.length, 1);
  assert.deepStrictEqual([c[0].a.titre, c[0].b.titre], ['A', 'B']);
  assert.strictEqual(c[0].grave, true);
  assert.deepStrictEqual(c[0].personnes, ['romain goujon']);
  /* deux prestations à la même heure sans équipe connue : chevauchement simple */
  const c2 = MC.chevauchements([{ date: '2026-12-20', heure: '19:00', titre: 'X' }, { date: '2026-12-20', heure: '20:30', titre: 'Y' }], g);
  assert.strictEqual(c2.length, 1); assert.strictEqual(c2[0].grave, false); assert.strictEqual(c2[0].estimee, true);
});

test('lundi de la semaine', () => {
  assert.strictEqual(MC.lundiDe('2026-12-14'), '2026-12-14');
  assert.strictEqual(MC.lundiDe('2026-12-20'), '2026-12-14');
  assert.strictEqual(MC.lundiDe('2027-01-01'), '2026-12-28');
});

test('back-office : vue Matin · Midi · Soir branchée sur le Planning, script chargé', () => {
  const js = fs.readFileSync(path.join(__dirname, '../public/admin/admin.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../public/admin/index.html'), 'utf8');
  assert.match(html, /planning-creneaux\.js/);
  assert.match(js, /function plMms\(/);
  assert.match(js, /data-agvue="mms"/);
  assert.match(js, /mem\.get\('mg_plvue'\) \|\| 'mms'/);
});
