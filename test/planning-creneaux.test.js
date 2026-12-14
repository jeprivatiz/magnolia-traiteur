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

test('devis signés dans le Planning dès la signature, jamais refusés/annulés ; heures et livreur du bon', () => {
  const PS = require('../server/planning-signes.js');
  const devis = [
    { id: 'a', data: { id: 'a', numero: 'D-1', statut: 'accepte', clientNom: 'Sophie DURAND', evenement: { date: '2027-06-12', type: 'Mariage', invites: 120, horaire: '19h' } } },
    { id: 'b', data: { id: 'b', numero: 'D-2', statut: 'envoye', demandeId: 'q', evenement: { date: '2027-01-10' } } }, /* demande réservée : confirmé */
    { id: 'c', data: { id: 'c', numero: 'D-3', statut: 'refuse', evenement: { date: '2027-01-10' } } },
    { id: 'd', data: { id: 'd', numero: 'D-4', statut: 'envoye', evenement: { date: '2027-01-10' } } }, /* pas signé */
  ];
  const L = PS.prestationsSignees({ devis, bons: [{ id: 'b', data: { horaires: { debut: '12 h 30', fin: '15 h' }, livreurs: [{ nom: 'Karim BEN', tel: '0611223344' }], client: { nom: 'Mairie de Massy' } } }], demandes: [{ id: 'q', data: { id: 'q', statut: 'reserve' } }], factures: [] });
  assert.deepStrictEqual(L.map(x => x.devisId).sort(), ['a', 'b']);
  const a = L.find(x => x.devisId === 'a'), b = L.find(x => x.devisId === 'b');
  assert.strictEqual(a.date, '2027-06-12'); assert.strictEqual(a.heure, '19:00'); assert.match(a.calendrier, /prestation/i); assert.match(a.motif, /\/\/Sophie DURAND\/\//);
  assert.strictEqual(b.heure, '12:30'); assert.strictEqual(b.heureFin, '15:00'); assert.deepStrictEqual(b.livreurBon, { nom: 'Karim BEN', tel: '0611223344' }); assert.deepStrictEqual(b.personnelBon, [{ role: 'Livreur', nom: 'Karim BEN', tel: '0611223344' }]); assert.deepStrictEqual(a.personnelBon, []);
});

test('heure par heure : prestations simultanées côte à côte, passage de minuit', () => {
  const B = MC.colonnes([{ id: 'a', d: 17 * 60, f: 19 * 60 }, { id: 'b', d: 17 * 60 + 30, f: 18 * 60 }, { id: 'c', d: 18 * 60, f: 20 * 60 }, { id: 'd', d: 21 * 60, f: 22 * 60 }]);
  const o = Object.fromEntries(B.map(b => [b.id, [b.col, b.nCol]]));
  assert.deepStrictEqual(o, { a: [0, 2], b: [1, 2], c: [1, 2], d: [0, 1] });
  const M = MC.morceauxJour({ date: '2026-12-31', heure: '20:00', heureFin: '02:30' }, 'prestation');
  assert.deepStrictEqual(M.map(m => [m.date, m.d, m.f, m.suite]), [['2026-12-31', 1200, 1440, false], ['2027-01-01', 0, 150, true]]);
  assert.strictEqual(MC.COULEURS.find(c => c[0] === 'livraison')[2], '#1e7d45');
});

test('symboles Teamleader en début de ligne : * livraison simple, ** livraison + récupération, # matériel seul', () => {
  const M = require('../public/js/planning-creneaux.js');
  assert.equal(M.signeDe('*LIV 9H30 //SOCIETE//'), '*');
  assert.equal(M.signeDe('**REGI + 3 SERV //MAIRIE//'), '**');
  assert.equal(M.signeDe('* * LIV //X//'), '**');
  assert.equal(M.signeDe('#VERRES + TABLES //Y//'), '#');
  assert.equal(M.signeDe('10:00 · # TABLES'), '#');
  assert.equal(M.signeDe('LIV 9H30 //Z//'), '');
  assert.ok(M.COULEURS.some(([k]) => k === 'materiel'));
  assert.ok(M.GENRES_SORTIE.includes('materiel'));
  assert.equal(M.genreDe({ motif: '#VERRES //Y//' }), 'materiel');
  assert.equal(M.genreDe({ motif: '*LIV //Y//' }), 'livraison');
  assert.equal(M.genreDe({ motif: '**LIV //Y//' }), 'prestation');
});
