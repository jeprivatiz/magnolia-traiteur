'use strict';
/* Heures par personne depuis le Planning, tableau des noms, alerte (Jean-Luc, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const PH = require('../server/planning-heures'), PS = require('../server/planning-signes'), MC = require('../public/js/planning-creneaux');
const CAL = 'Planning des PRESTATIONS';
const L = (id, date, heure, heureFin, motif, plus = {}) => ({ id, date, heure, heureFin, motif, calendrier: CAL, participants: ['Jean-Luc BERNARD'], ...plus });
const connus = [{ nom: 'Marcus MALIVERT', tel: '0600000001' }, { nom: 'Stéphanie DE CAMPOS' }, { nom: 'Ben DURAND' }];
const calc = (lignes, o = {}) => PH.calculer({ lignes, du: '2026-12-01', au: '2026-12-31', connus, aujourdhui: '2026-12-30', ...o });
const tot = (r, n) => r.personnes.find(p => p.nom === n)?.total;

test('barème : aller + retour selon la distance, jamais le créneau', () => {
  assert.deepEqual([5, 10, 15, 25, 45, 60, 90, 180].map(k => PH.trajet(k)), [60, 60, 90, 120, 150, 180, 240, 360]);
  assert.equal(PH.trajet(null), 120, 'distance inconnue : 1 h + 1 h');
  assert.equal(PH.trajet(25, PH.baremeNet({ surPlace: 15 })), 135);
  /* « une récupération entre 15 h 30 et 17 h » à Paris = 2 heures */
  const r = calc([L('a', '2026-12-15', '15:30', '17:00', '?? RECUP 15H30-17H AREIAS 12e', { livreur: { nom: 'BEN' } })]);
  assert.equal(r.lignes[0].km, 25); assert.equal(tot(r, 'Ben DURAND'), 120); assert.equal(r.personnes[0].recup, 120);
});

test('durées écrites à la main', () => {
  assert.deepEqual(['2 h 30', '2h30', '2:30', '2,5', '2', '90 min', '3 h'].map(PH.lireDuree), [150, 150, 150, 150, 120, 90, 180]);
  assert.equal(PH.lireDuree('longtemps'), null);
});

test('qui est noté : prénoms du titre, « ? » non compté, participants Teamleader jamais comptés', () => {
  const r = calc([
    L('p', '2026-12-12', '17:00', '23:00', '**MARCUS + JHON + 2 SERV //MARTIN// ANNIV 80 PERS'),
    L('q', '2026-12-13', '19:00', '02:00', '**STEPH + THEO? //DUBREUIL// ANNIV'),
    L('c', '2026-12-13', '10:00', '11:00', 'C&C 10H //X//'), L('t', '2026-12-13', '06:00', '06:45', 'RECEPT° ANTILLAIS X'),
  ]);
  assert.equal(tot(r, 'Marcus MALIVERT'), 360); assert.equal(tot(r, 'Jhon'), 360); assert.equal(tot(r, 'Stéphanie DE CAMPOS'), 420, 'passe minuit');
  assert.equal(tot(r, 'Jean-Luc BERNARD'), undefined);
  assert.match(r.lignes.find(l => l.id === 'p').manque, /manque 2 noms/); assert.match(r.lignes.find(l => l.id === 'q').manque, /manque 1 nom.*confirmer : Theo/);
  assert.equal(r.lignes.length, 2);
  assert.equal(PH.resoudre('STEPHAN', connus).nom, 'Stephan', 'Stephan n’est pas Stéphanie');
});

test('même trajet sur deux lignes, missions en même temps, corrections', () => {
  const base = [L('l', '2026-12-16', '09:00', '10:30', 'BEN LIV 10H30 VALENTIN 94'), L('m', '2026-12-16', '09:30', '10:30', '**LIV 10H30 //VALENTIN// TRAITEUR'), L('n', '2026-12-16', '10:00', '14:00', '**BEN //AUTRE CLIENT// COCKTAIL')];
  const r = calc(base);
  assert.equal(r.manquants, 0, 'la 2e ligne du même trajet ne demande rien'); assert.equal(r.lignes.find(l => l.id === 'm').meme, true);
  /* trajet 8 h 45 → 10 h 45, prestation 10 h → 14 h : 45 min communes */
  assert.equal(tot(r, 'Ben DURAND'), 120 + 240 - 45);
  const m = r.lignes.find(l => l.id === 'l').personnes[0].mission;
  const c = calc(base, { corrections: new Map([[m, { minutes: 240, note: 'panne' }]]) }), p = c.lignes.find(l => l.id === 'l').personnes[0];
  assert.equal(p.compte, 240, 'durée corrigée comptée en entier'); assert.equal(p.note, 'panne'); assert.equal(p.corrige, true);
  const h = calc(base, { corrections: new Map([[m, { debut: '23:00', fin: '01:30' }]]) });
  assert.equal(h.lignes.find(l => l.id === 'l').personnes[0].compte, 150);
});

test('bon de commande et déroulé → planning et tableau', () => {
  const devis = [{ id: 'd1', data: { id: 'd1', numero: 'D-1', statut: 'accepte', clientNom: 'Anne DUPONT', evenement: { date: '2026-12-20', horaire: '18h' }, lignes: [{ designation: 'Serveur', detail: '2 pers. × 5 h', personnel: true, qte: 10 }] } }];
  const bons = [{ id: 'd1', data: { regisseurs: [{ nom: 'Paul PETIT' }], horaires: { debut: '18 h', fin: '23 h', reprise: '23 h 30' }, recuperateurs: [{ nom: 'Ben DURAND' }], updatedAt: '2026-12-01T10:00:00Z' } }];
  const f = deroules => PS.prestationsSignees({ devis, bons, demandes: [], factures: [], clients: new Map(), deroules })[0];
  assert.deepEqual(f([]).personnelBon.map(p => p.nom), ['Paul PETIT']);
  const x = f([{ data: { devisId: 'd1', regisseur: 'Marcus MALIVERT', createdAt: '2026-12-05T10:00:00Z', statut: 'envoye' } }]);
  assert.deepEqual(x.personnelBon.map(p => p.nom), ['Marcus MALIVERT'], 'le déroulé, plus récent, donne le régisseur');
  assert.deepEqual(f([{ data: { devisId: 'd1', regisseur: 'Vieux NOM', createdAt: '2026-11-05T10:00:00Z' } }]).personnelBon.map(p => p.nom), ['Paul PETIT']);
  const r = calc([x]);
  assert.equal(tot(r, 'Marcus MALIVERT'), 300); assert.equal(tot(r, 'Ben DURAND'), 120, 'équipe de récupération du bon');
  assert.match(r.lignes[0].manque, /manque 1 nom \(2/);
  /* devis signé sans personnel = livraison : c'est le livreur qui manque */
  assert.match(calc([PS.prestationsSignees({ devis: [{ id: 'd2', data: { ...devis[0].data, id: 'd2', lignes: [] } }], bons: [], demandes: [], factures: [], clients: new Map() })[0]]).lignes[0].manque, /livreur/);
  assert.equal(MC.genreDe({ motif: 'Récup DUBREUL' }), 'retrait', 'accent');
});

test('routes : remplir le tableau, alerte, durée, barème, Excel', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, body) => { const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const A = '/api/admin', auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  try {
    assert.equal((await call(A + '/planning/heures')).status, 401);
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    for (const t of ['?? LIV 17H MARTIN 92', '**2 SERV //LEROY// buffet']) await call(A + '/rdv', { date: auj, heure: '16:00', heureFin: '20:00', titre: t, motif: t, statut: 'rdv', calendrier: CAL, commerciaux: [] });
    assert.equal((await call(A + '/planning/alerte')).j.n, 2);
    const lire = async () => (await call(`${A}/planning/heures?du=${auj}&au=${auj}`)).j;
    let d = await lire(); const liv = d.lignes.find(l => l.type === 'livraison').id, pre = d.lignes.find(l => l.type === 'prestation').id;
    assert.equal((await call(A + '/planning/personne', { id: liv, nom: 'karim benali', role: 'livreur' })).j.nom, 'Karim BENALI');
    for (const nom of ['Lina ROY', 'Karim BENALI']) assert.equal((await call(A + '/planning/personne', { id: pre, nom })).status, 200);
    const ag = (await call(A + '/actions/agenda')).j;
    assert.equal(ag.find(x => x.id === liv).livreur.nom, 'Karim BENALI', 'le nom est dans le planning'); assert.deepEqual(ag.find(x => x.id === pre).participants, ['Lina ROY', 'Karim BENALI']);
    assert.equal((await call(A + '/planning/alerte')).j.n, 0);
    d = await lire(); const p = d.lignes.find(l => l.id === liv).personnes[0]; assert.equal(p.minutes, 90);
    assert.equal((await call(A + '/planning/duree', { id: liv, mission: p.mission, duree: '3 h 30', note: 'embouteillage' })).status, 200);
    assert.equal((await call(A + '/planning/duree', { id: liv, mission: p.mission, duree: 'bof' })).status, 400);
    d = await lire(); assert.equal(d.lignes.find(l => l.id === liv).personnes[0].compte, 210);
    assert.equal(d.personnes.find(x => x.nom === 'Lina ROY').total, 240);
    await call(A + '/planning/duree', { id: liv, mission: p.mission, duree: '', note: '' });
    await call(A + '/planning/bareme', { paliers: [{}, { min: 60 }] }); d = await lire(); assert.equal(d.lignes.find(l => l.id === liv).personnes[0].minutes, 120);
    const x = await fetch(`${base}${A}/planning/heures.xlsx?du=${auj}&au=${auj}`, { headers: { cookie } }); assert.equal(x.status, 200); assert.equal(Buffer.from(await x.arrayBuffer()).subarray(0, 2).toString(), 'PK');
    await call(A + '/planning/personne', { id: liv, retirer: 'Karim BENALI' });
    d = await lire(); assert.match(d.lignes.find(l => l.id === liv).manque, /livreur/); assert.equal((await call(A + '/actions/agenda')).j.find(q => q.id === liv).livreur, undefined);
    await call(A + '/planning/personne', { id: liv, sansObjet: true }); assert.equal((await call(A + '/planning/alerte')).j.n, 0);
  } finally { srv.close(); }
});
