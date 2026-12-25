'use strict';
/* Opportunités signées dans l'agenda (Jean-Luc, 2026-12-25) : une seule case par dossier, pas de doublon avec l'agenda repris de
   Teamleader, et tout ce qu'on ajoute au dossier (adresse, accès, horaire, notes) s'y lit aussitôt. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PS = require('../server/planning-signes');

const CAL = 'Planning des PRESTATIONS';
const dv = (id, nom, date, o = {}) => ({ id, data: { id, numero: 'D-' + id, statut: 'accepte', clientNom: nom, createdAt: '2026-12-01', evenement: { date, type: 'Mariage', invites: 50 }, ...o } });
const ligne = (id, motif, date, o = {}) => ({ id, date, motif, titre: motif, calendrier: CAL, typeImport: /LIV|RECUP|RECEPT/.test(motif) ? 'Tâche' : 'Rendez-vous', heure: '16:00', lieu: '', ...o });
const signes = (devis, o = {}) => PS.prestationsSignees({ devis, bons: [], demandes: [], factures: [], ...o });

test('pas de doublon : le client déjà dans l’agenda Teamleader garde sa ligne, complétée par le dossier', () => {
  const j = '2027-04-24', cases = signes([dv('a', 'Alice ESSAIDEUX', j, { evenement: { date: j, adresse: '3 rue Haute', cp: '92200', ville: 'Neuilly' } }), dv('b', 'Pierre MODELO', j), dv('c', 'Sarah EXEMPLOR', j), dv('d', 'Lila-Rose SPECIMEN', j), dv('e', 'Marie FICTIVE', j)]);
  const r = [ligne('1', '**3SERV //ESSAIDEUX// BAPTEME', j), ligne('2', '?? LIV 10H ESSAIDEUX 92', j), ligne('3', '**REGI //EXEMPLR// 50 PAX', j), ligne('4', '**2 SERV //LILA-ROSE// Mariage', j), ligne('5', '**2 SERV //MARIE DUPONT// Mariage', j), ligne('6', 'RECUP CHINOIS MODELO', j)];
  const L = PS.fusionner(cases, r);
  assert.equal(L.length, 8, 'deux nouvelles cases seulement : MODELO (une tâche de préparation ne compte pas) et FICTIVE (même prénom, autre cliente)');
  assert.deepEqual(L.filter(x => x.type === 'devisSigne').map(x => x.dossier.client).sort(), ['Marie FICTIVE', 'Pierre MODELO']);
  const b = L.find(x => x.id === '1');
  assert.equal(b.dossier.devisId, 'a'); assert.match(b.lieu, /3 rue Haute, 92200 Neuilly/);
  assert.equal(L.find(x => x.id === '2').dossier, undefined, 'le dossier est posé sur une seule ligne');
  assert.ok(L.find(x => x.id === '3').dossier); assert.ok(L.find(x => x.id === '4').dossier);
});

test('deux clients du même nom le même jour : aucun ne disparaît', () => {
  const j = '2027-05-01', L = PS.fusionner(signes([dv('a', 'Paul DURAND', j), dv('b', 'Lise DURAND', j)]), [ligne('1', '**3SERV //DURAND// X', j)]);
  assert.equal(L.length, 2); assert.equal(L.filter(x => x.type === 'devisSigne').length, 1);
});

test('une seule case par opportunité, même avec plusieurs devis ; accord sans devis noté aussi', () => {
  const dem = (id, statut, o = {}) => ({ id, data: { id, ref: 'R-' + id, statut, contact: { nom: 'Anne ESSAI' }, evenement: { date: '2027-01-07', invites: 46 }, ...o } });
  let L = signes([dv('a', 'Anne ESSAI', '2027-01-07', { demandeId: 'o' }), dv('b', 'Anne ESSAI', '2027-01-07', { demandeId: 'o' }), dv('c', 'Anne ESSAI', '2027-01-07', { demandeId: 'o', statut: 'brouillon' })], { demandes: [dem('o', 'accord')] });
  assert.equal(L.length, 1); assert.deepEqual(L[0].dossier.numeros, ['D-a', 'D-b']);
  L = signes([], { demandes: [dem('o', 'reserve'), dem('p', 'refuse'), dem('q', 'discussion')] });
  assert.deepEqual(L.map(x => [x.id, x.date]), [['opp-o', '2027-01-07']]);
  assert.match(signes([dv('z', 'X Y', '2027-01-07', { demandeId: 'o', statut: 'envoye' })], { demandes: [dem('o', 'accord', { chorus: { at: 'x' } })] })[0].description, /Chorus/);
});

test('la dernière correction gagne ; date changée : la ligne importée suit', () => {
  const at = '2026-12-20T10:00:00Z', d = dv('a', 'Paul MARTIN', '2027-02-01', { demandeId: 'o', signature: { at: '2026-12-10T10:00:00Z' }, evenement: { date: '2027-02-01', adresse: '1 rue A', cp: '75001', ville: 'Paris' } });
  const dem = m => [{ id: 'o', data: { id: 'o', statut: 'accord', contact: { nom: 'Paul MARTIN' }, evenement: { date: '2027-02-08', adresse: '9 rue B', cp: '75001', ville: 'Paris' }, modifsEvenement: m } }];
  assert.match(signes([d], { demandes: dem([]) })[0].lieu, /1 rue A/);
  const x = signes([d], { demandes: dem([{ at, champs: ['adresse', 'date'], avant: { date: '2027-02-01' } }]) });
  assert.match(x[0].lieu, /9 rue B/); assert.equal(x[0].date, '2027-02-08');
  const L = PS.fusionner(x, [ligne('1', '**2SERV //MARTIN// X', '2027-02-01', { lieu: '1 rue A', majLigne: '2026-12-14T00:00:00Z' })]);
  assert.equal(L.length, 1); assert.equal(L[0].date, '2027-02-08'); assert.match(L[0].lieu, /9 rue B/);
  const b = [{ id: 'a', data: { id: 'a', evenement: { adresse: '1 rue A' }, acces: 'digicode 12', evenementMaj: {} } }];
  assert.match(signes([d], { bons: b, demandes: dem([{ at, champs: ['adresse'] }]) })[0].lieu, /9 rue B/, 'un bon plus ancien ne cache pas la correction');
  assert.match(signes([d], { bons: b })[0].description, /digicode 12/);
});

test('en vrai : adresse, notes et accès ajoutés à l’opportunité signée se lisent dans l’agenda', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port + '/api/admin';
  let cookie = '';
  const call = async (u, method = 'GET', body) => { const r = await fetch(/^\/api/.test(u) ? base.replace('/api/admin', '') + u : base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const j = await r.json(); assert.ok(r.status < 300, u + ' ' + JSON.stringify(j)); return j; };
  try {
    await call('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const ev = { type: 'Mariage', date: '2027-03-06', invites: 80, cp: '91300', ville: 'Massy' };
    await call('/clients/cl1', 'PUT', { nom: 'Zoé TESTARD', tel: '0611223344' });
    await call('/demandes/dm1', 'PUT', { id: 'dm1', ref: 'R1', type: 'devis', statut: 'discussion', clientId: 'cl1', contact: { nom: 'Zoé TESTARD' }, evenement: ev });
    await call('/devis/dv1', 'PUT', { id: 'dv1', numero: 'D-1', statut: 'envoye', demandeId: 'dm1', clientId: 'cl1', clientNom: 'Zoé TESTARD', evenement: ev, lignes: [] });
    const ag = async () => (await call('/actions/agenda')).filter(x => x.date.startsWith('2027-03') && /TESTARD/.test(x.titre));
    let L = await ag();
    assert.deepEqual(L.map(x => x.type), ['evenement'], 'pas encore signé : événement client');
    await call('/devis/dv1', 'PUT', { ...(await call('/devis/dv1')), statut: 'accepte' });
    L = await ag();
    assert.deepEqual(L.map(x => x.id), ['devis-dv1'], 'signé : une seule case');
    await call('/demandes/dm1', 'PUT', { ...(await call('/demandes/dm1')), statut: 'accord', notes: 'Livrer par la cour' });
    await call('/actions/evenement-demande/dm1', 'POST', { adresse: '12 rue des Lilas', horaire: '17 h' });
    await call('/clients/cl1', 'PUT', { ...(await call('/clients/cl1')), livraison: { acces: ['Digicode'], digicode: '45B12' } });
    L = await ag();
    assert.equal(L.length, 1); assert.match(L[0].lieu, /12 rue des Lilas, 91300 Massy/); assert.equal(L[0].heure, '17:00'); assert.match(L[0].description, /Livrer par la cour/); assert.match(L[0].description, /45B12/);
    assert.equal(L[0].majLigne, undefined);
    /* la même prestation importée de Teamleader : réunies en une seule ligne */
    await call('/rdv', 'POST', { date: '2027-03-06', heure: '16:00', titre: '16:00 · **3 SERV //TESTARD// Mariage', motif: '**3 SERV //TESTARD// Mariage', calendrier: CAL, statut: 'rdv', commerciaux: [] });
    L = await ag();
    assert.equal(L.length, 1); assert.ok(L[0].rdv); assert.match(L[0].lieu, /Lilas/); assert.equal(L[0].dossier.devisId, 'dv1');
    /* corrigé ensuite sur le devis signé : c'est la dernière correction qui se lit */
    const d = await call('/devis/dv1');
    await new Promise(r => setTimeout(r, 5));
    await call('/devis/dv1', 'PUT', { ...d, evenement: { ...d.evenement, adresse: '5 place Neuve' } });
    assert.match((await ag())[0].dossier.lieu, /5 place Neuve/);
    /* refusée : plus rien */
    await call('/demandes/dm1', 'PUT', { ...(await call('/demandes/dm1')), statut: 'refuse' });
    L = await ag(); assert.equal(L.length, 1); assert.equal(L[0].dossier, undefined);
  } finally { srv.close(); }
});
