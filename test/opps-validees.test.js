'use strict';
/* « Opps validées » et reprise des dossiers signés de Teamleader (Jean-Luc, 2026-12-24) : clients inventés.
   Rien ne part au client ni à l'équipe, aucun numéro de facture, pas de double compte, annulation du lot. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const O = require('../server/opps-validees');
const FAC = require('../server/factures');

const jour = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const affaire = (o = {}) => ({ numero: '90001', statut: 'signe', date: jour(40), type: 'Anniversaire', invites: 30, lieu: 'Salle des fêtes', ville: 'Massy', cp: '91300', client: { nom: 'alice ESSAI', email: 'Alice@essai.test', tel: '06 11 22 33 44' },
  lignes: [{ type: 'titre', designation: 'Buffet' }, { designation: 'Buffet antillais', qte: 30, htCents: 1990, tva: 10 }, { designation: 'Serveur', qte: 1, htCents: 22900, tva: 20 }], totalTtcCents: 93150, payeCents: 46575, encaissePar: 'magnolia', ...o });
const fichier = affaires => JSON.stringify({ type: 'reprise-teamleader', version: 1, affaires });

test('liste : signées à venir du site et de Teamleader, triées, acompte et reste dû', () => {
  const l = (c, q = 1) => [{ designation: 'X', qte: q, puCents: c, tva: 10 }];
  const L = O.lister({ auj: '2027-01-10', bons: [], demandes: [
    { id: 'o1', statut: 'reserve', evenement: { date: '2027-03-01' }, contact: { nom: 'Bob TEST' } }, { id: 'o2', statut: 'refuse', evenement: { date: '2027-03-01' } }, { id: 'o3', statut: 'demande', evenement: { date: '2027-03-02' } }],
  devis: [{ id: 'a', numero: 'D-1', demandeId: 'o1', statut: 'accepte', lignes: l(100000), createdAt: '1' }, { id: 'a2', demandeId: 'o1', statut: 'envoye', lignes: l(5000), createdAt: '2' },
    { id: 'b', demandeId: 'o2', statut: 'accepte', lignes: l(100000) }, { id: 'c', demandeId: 'o3', statut: 'envoye', lignes: l(100000) },
    { id: 'd', statut: 'accepte', evenement: { date: '2027-01-09' }, lignes: l(100000) }, { id: 'e', clientNom: 'Zoé', statut: 'accepte', evenement: { date: '2027-01-10' }, lignes: l(20000) },
    { id: 'f', clientNom: 'Tom', statut: 'envoye', evenement: { date: '2027-02-10' }, lignes: l(20000), teamleader: { repris: true, attente: true, numero: '1' } }],
  factures: [{ id: 'f1', devisId: 'a', type: 'totale', lignes: l(100000), reglements: [{ montantCents: 40000, date: '2026-12-01' }] }, { id: 'f2', devisId: 'e', type: 'avoir', lignes: l(20000) }] });
  assert.deepEqual(L.map(x => [x.client, x.date, x.totalCents, x.payeCents, x.resteCents, x.attente]), [['Zoé', '2027-01-10', 20000, 0, 20000, false], ['Tom', '2027-02-10', 20000, 0, 20000, true], ['Bob TEST', '2027-03-01', 100000, 40000, 60000, false]]);
});

test('premier règlement : la règle qui sépare Opps en cours et Opps validées', () => {
  const l = [{ designation: 'X', qte: 1, puCents: 100000, tva: 10 }], ev = { date: '2027-03-01' }, apres = '2027-01-05T10:00:00.000Z';
  const vu = (dem, dv, factures = []) => O.lister({ auj: '2027-01-10', demandes: [{ id: 'o', statut: 'accord', evenement: ev, ...dem }], devis: [{ id: 'v', demandeId: 'o', statut: 'accepte', lignes: l, signature: { at: apres }, ...dv }], factures }).length;
  const f = c => [{ id: 'f', devisId: 'v', type: 'totale', lignes: l, reglements: c ? [{ montantCents: c, date: '2027-01-06' }] : [] }];
  assert.equal(vu({}, {}), 0, 'signée sans règlement : reste dans Opps en cours');
  assert.equal(vu({}, {}, f(0)), 0, 'facture envoyée mais rien reçu');
  assert.equal(vu({}, {}, f(5000)), 1, 'acompte reçu');
  assert.equal(vu({ statut: 'reserve' }, {}), 1); assert.equal(vu({}, { signature: { at: '2026-12-20T10:00:00.000Z' } }), 1, 'déjà là avant la règle');
  assert.equal(vu({}, { demandeId: '' }), 1, 'devis sans opportunité : jamais perdu');
});

test('Validé par : le site si le client a payé seul en ligne, sinon le commercial', () => {
  const l = [{ designation: 'X', qte: 1, puCents: 100000, tva: 10 }], ev = { date: '2027-03-01' }, paye = '2027-01-06T10:00:00.000Z', avant = '2027-01-05T10:00:00.000Z', apres = '2027-01-07T10:00:00.000Z';
  const CB = { montantCents: 100, moyen: 'Carte bancaire', note: 'Stripe pi_1', par: 'Client (paiement par carte en ligne)', at: paye };
  const v = ({ dem = {}, dv = {}, reg = CB } = {}) => { const x = O.lister({ auj: '2027-01-10', demandes: [{ id: 'o', statut: 'reserve', evenement: ev, historique: [{ at: avant, par: 'site' }, { at: avant, par: 'IA (envoi automatique)' }, { at: avant, par: 'client (en ligne)' }, { at: paye, par: CB.par }], ...dem }], devis: [{ id: 'v', demandeId: 'o', statut: 'accepte', lignes: l, creePar: 'IA', envois: [{ at: avant, par: 'IA', ia: true }], signature: { at: avant }, ...dv }], factures: reg ? [{ id: 'f', devisId: 'v', type: 'totale', lignes: l, reglements: [reg] }] : [] })[0]; return [x.valide.qui, x.valide.moyen]; };
  const site = ['site', 'Carte bancaire, sur le site'], com = ['commercial', 'Carte bancaire, sur le site'];
  assert.deepEqual(v(), site);
  assert.deepEqual(v({ dem: { commercial: 'Romain GOUJON', priseEnCharge: { at: apres, par: 'Romain GOUJON' } }, dv: { commercial: { nom: 'Romain GOUJON' } } }), site, 'commercial attribué après le paiement');
  assert.deepEqual(v({ dem: { priseEnCharge: { at: avant, par: 'Romain GOUJON' } } }), com, 'pris en charge avant');
  assert.deepEqual(v({ dv: { creePar: 'Romain GOUJON' } }), com); assert.deepEqual(v({ dv: { envois: [{ at: avant, par: 'Romain GOUJON' }] } }), com);
  assert.deepEqual(v({ reg: { ...CB, note: 'Klarna · plusieurs fois sans frais · Stripe pi_2' } }), ['site', 'Klarna, sur le site']);
  assert.deepEqual(v({ reg: { montantCents: 100, moyen: 'Virement', par: 'Romain GOUJON', at: paye } }), ['commercial', 'Virement']);
  assert.deepEqual(v({ reg: null }), ['commercial', ''], 'rien d’inventé sans règlement');
  assert.deepEqual(v({ reg: null, dv: { creePar: 'Commande en ligne', envois: [], commandeDirecte: { at: avant, paiement: 'virement' } } }), ['site', ''], 'commande de plateaux passée seul en ligne');
  assert.deepEqual(v({ reg: null, dv: { teamleader: { repris: true, numero: '1', payeCents: 500 } } }), ['commercial', '']);
});

test('fichier : prix HT passés en TTC au centime du total, erreurs de recopie refusées', () => {
  const r = O.lireFichier(fichier([affaire(), affaire({ numero: '90002', totalTtcCents: 120000 }), affaire({ numero: '90001' }), affaire({ numero: '90003', date: '' })]));
  assert.equal(r.affaires.length, 1); assert.equal(r.erreurs.length, 3); assert.match(r.erreurs[0], /ne font pas le total/);
  assert.equal(require('../server/devis').totaux(r.affaires[0]).ttcCents, 93150);
  assert.equal(r.affaires[0].client.nom, 'Alice ESSAI');
  const rem = O.lignesTtc([{ designation: 'Pack', qte: 10, htCents: 1000, tva: 20, remisePct: 20 }, { designation: 'Vasque', qte: 2, htCents: 3000, tva: 20, remisePct: 100 }, { type: 'titre', note: true, designation: 'Four sur place' }, { type: 'titre', designation: 'Buffet' }], 9600);
  assert.equal(rem.ecart, 0);
  assert.deepEqual(rem.lignes.map(l => [l.puCents, l.puBaseCents, l.remisePct, l.offert, l.note]), [[960, 1200, 20, undefined, undefined], [0, 3600, 100, true, undefined], [undefined, undefined, undefined, undefined, true], [undefined, undefined, undefined, undefined, undefined]]);
  assert.ok(O.lireFichier('Nom;Prénom').erreur);
  assert.ok(O.dejaAuPlanning('Alice ESSAI', '2027-01-01', [{ date: '2027-01-01', calendrier: 'Planning des PRESTATIONS', motif: 'REGI //ESSAI//' }]));
  assert.ok(!O.dejaAuPlanning('Alice ESSAI', '2027-01-01', [{ date: '2027-01-02', calendrier: 'Planning des PRESTATIONS', motif: 'REGI //ESSAI//' }]));
});

test('reprise dans le back-office : aucun envoi, aucun numéro de facture, règlements, annulation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-opv-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  let cookie = '';
  const call = async (u, { method = 'GET', body, form } = {}) => { const r = await fetch(base + u, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), 'x-mg': '1', cookie }, body: form || (body ? JSON.stringify(body) : undefined) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const A = '/api/admin/actions', post = (u, body = {}) => call(A + u, { method: 'POST', body });
  const deposer = l => { const fd = new FormData(); fd.append('fichier', new Blob([fichier(l)]), 'reprise.json'); return call(A + '/reprise-teamleader/fichier', { method: 'POST', form: fd }); };
  try {
    assert.equal((await call(A + '/opps-validees')).status, 401);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const connu = (await call('/api/admin/clients', { method: 'POST', body: { nom: 'Alice ESSAI', email: 'alice@essai.test', notes: '' } })).j;
    await store.set('rdv/r1', { id: 'r1', date: jour(40), calendrier: 'Planning des PRESTATIONS', type: 'rdv', titre: 'REGI //ESSAI//', motif: 'REGI //ESSAI//' });
    const caAvant = (await call('/api/admin/stats')).j;
    const dossiers = [affaire(),
      affaire({ numero: '90002', date: jour(4), client: { nom: 'Bruno DEMO', email: 'bruno@essai.test', tel: '0699887766' }, encaissePar: 'jlb', note: 'Acompte JLB' }),
      affaire({ numero: '90003', date: jour(60), statut: 'attente', payeCents: 0, client: { nom: 'Chloe TEST', tel: '0688776655' } }),
      affaire({ numero: '90004', date: jour(5), remiseCents: 43150, remiseMotif: 'Geste commercial', payeCents: 50000, client: { nom: 'David OFFERT', email: 'david@essai.test' } })];
    const up = await deposer(dossiers);
    assert.equal(up.status, 200, JSON.stringify(up.j)); assert.equal(up.j.erreurs.length, 0);
    assert.deepEqual(up.j.lignes.map(x => [x.etat, x.clientConnu]), [['nouveau', true], ['nouveau', false], ['nouveau', false], ['nouveau', false]]);
    assert.equal((await store.list('devis')).filter(x => x.data.teamleader).length, 0, 'l’aperçu n’enregistre rien');
    const envoisAvant = (await store.list('_outbox')).length, nbDem = (await store.list('demandes')).length;
    const imp = (await post('/reprise-teamleader/enregistrer', { tok: up.j.tok })).j;
    assert.deepEqual([imp.signees, imp.attente, imp.clients], [3, 1, 3], JSON.stringify(imp));
    const l1 = (await call(A + '/opps-validees')).j;
    assert.deepEqual(l1.liste.map(x => [x.client, x.totalCents, x.payeCents, x.resteCents, x.attente]), [['Bruno DEMO', 93150, 46575, 46575, false], ['David OFFERT', 50000, 50000, 0, false], ['Alice ESSAI', 93150, 46575, 46575, false], ['Chloe TEST', 93150, 0, 93150, true]]);
    assert.equal(l1.liste[2].clientId, connu.id);
    /* tout ce qui tourne tout seul : rien ne part, même après la date de l'événement */
    for (const j of [0, 3, 6, 45, 70]) { const t = Date.now() + j * 864e5, h = new Date(t); h.setUTCHours(10, 0, 0, 0);
      await app.locals.tourRelancesDevis(+h, { forcer: true }); await app.locals.tourPlateaux(+h); await app.locals.alerte24h(+h); await app.locals.archiverDatesPassees(+h); await app.locals.deroulesTour?.(); await app.locals.envoiAvis.tour(+h, { forcer: true }); }
    assert.equal((await store.list('_outbox')).length, envoisAvant, JSON.stringify((await store.list('_outbox')).slice(-2).map(x => x.data.payload)).slice(0, 400));
    assert.equal((await store.list('factures')).length, 0); assert.equal((await store.list('demandes')).length, nbDem);
    const st = (await call('/api/admin/stats')).j;
    assert.equal(st.caSigneCents, caAvant.caSigneCents); assert.equal(st.devisEnAttente, caAvant.devisEnAttente);
    /* bon de commande, alerte de paiement, planning sans doublon */
    const pr = (await call('/api/admin/prepa')).j, lp = JSON.stringify(pr);
    assert.ok(lp.includes('v_tl_90002')); assert.equal(pr.devis.find(x => x.devisId === 'v_tl_90004').paiement.etat, 'paye');
    const al = (await call(A + '/alertes-paiement')).j;
    assert.deepEqual(al.map(x => [x.devisId, x.resteCents, x.texte]), [['v_tl_90002', 46575, 'Événement dans 4 jours : solde non reçu']]);
    const ag = JSON.stringify((await call(A + '/agenda')).j);
    assert.ok(ag.includes('devis-v_tl_90002')); assert.ok(!ag.includes('devis-v_tl_90001'), 'déjà au planning par l’import de l’agenda');
    /* règlement noté sans facture ; l'acompte reçu signe le dossier */
    assert.equal((await post('/opps-validees/v_tl_90003/reglement', { montantCents: 40000, moyen: 'Virement' })).j.resteCents, 53150);
    assert.equal((await store.get('devis/v_tl_90003')).statut, 'accepte');
    assert.equal((await post('/reglement-devis/v_tl_90001', { montantCents: 6575 })).j.sansFacture, true);
    assert.equal((await store.list('factures')).length, 0);
    /* cases facture / bon / déroulé et archivage : rien ne part, rien ne disparaît de Bon de commande ni du planning */
    const un = async id => (await call(A + '/opps-validees')).j.liste.find(x => x.id === id), etats = x => [x.suivi.facture.etat, x.suivi.bon.etat, x.suivi.deroule.etat, x.pret];
    const cocher = (id, quoi, etat) => post(`/opps-validees/${id}/case`, { quoi, etat }), D4 = 'v_tl_90004';
    assert.deepEqual(etats(await un(D4)), ['', '', '', false]);
    assert.equal((await cocher('v_tl_90001', 'bon', 'afaire')).j.x.suivi.bon.etat, 'afaire');
    assert.ok((await call('/api/admin/prepa')).j.aRealiser.includes('v_tl_90001'), 'à 40 jours, mis à faire par la case');
    await cocher('v_tl_90001', 'bon', ''); assert.ok(!(await call('/api/admin/prepa')).j.aRealiser.includes('v_tl_90001'));
    await cocher(D4, 'deroule', 'afaire'); assert.ok((await call('/api/admin/prepa')).j.aEnvoyer.includes(D4));
    await cocher(D4, 'deroule', 'fait'); await cocher(D4, 'bon', 'fait'); await cocher(D4, 'facture', 'fait');
    assert.deepEqual(etats(await un(D4)), ['fait', 'fait', 'fait', true]);
    assert.equal((await cocher(D4, 'facture', 'afaire')).status, 404); assert.equal((await cocher('inconnu', 'bon', 'fait')).status, 404);
    assert.equal((await post('/opps-validees-archiver', { ids: [D4] })).j.n, 1);
    assert.ok((await un(D4)).archive); assert.ok((await call('/api/admin/prepa')).j.devis.some(x => x.devisId === D4 && !x.retire)); assert.ok(JSON.stringify((await call(A + '/agenda')).j).includes('devis-' + D4));
    assert.equal((await post('/opps-validees-archiver', { ids: [D4], archive: false })).j.n, 1); assert.equal((await un(D4)).archive, null);
    await store.set('deroulesEnvois/den_x', { id: 'den_x', devisId: 'v_tl_90001', statut: 'envoye', createdAt: new Date().toISOString() });
    assert.equal((await un('v_tl_90001')).suivi.deroule.envoye, true); await store.delete('deroulesEnvois/den_x');
    assert.equal((await store.list('_outbox')).length, envoisAvant);
    /* opportunité du site : signée sans règlement = Opps en cours ; premier règlement = Opps validées ; règlement retiré = retour */
    const neuf = new Date().toISOString();
    await store.set('demandes/d_r', { id: 'd_r', ref: 'R1', statut: 'accord', priseEnCharge: { at: neuf }, createdAt: neuf, contact: { nom: 'Rita REGLE' }, evenement: { date: jour(50) }, historique: [] });
    await store.set('devis/v_r', { id: 'v_r', numero: 'D-R', demandeId: 'd_r', clientNom: 'Rita REGLE', statut: 'accepte', signature: { at: neuf }, createdAt: neuf, evenement: { date: jour(50) }, lignes: [{ designation: 'Buffet', qte: 1, puCents: 90000, tva: 10 }] });
    assert.equal(await un('d_r'), undefined);
    const rg = (await post('/reserver/d_r', { montantCents: 45000, moyen: 'Virement' })).j;
    assert.deepEqual([(await un('d_r')).payeCents, (await store.get('demandes/d_r')).statut], [45000, 'reserve']);
    await post('/facture-reglement-retirer/' + rg.id, { rid: (await store.get('factures/' + rg.id)).reglements[0].id });
    assert.deepEqual([await un('d_r'), (await store.get('demandes/d_r')).statut], [undefined, 'accord']);
    for (const k of ['factures/' + rg.id, 'devis/v_r', 'demandes/d_r']) await store.delete(k);
    /* enregistrer le devis garde la marque Teamleader */
    const d1 = (await call('/api/admin/devis/v_tl_90001')).j;
    await call('/api/admin/devis/v_tl_90001', { method: 'PUT', body: { ...d1, conditions: 'Essai' } });
    assert.equal((await store.get('devis/v_tl_90001')).teamleader.payeCents, 46575);
    /* factures demandées par l'équipe : acompte JLB jamais facturé par Magnolia, rien compté deux fois */
    assert.equal((await post('/facture-depuis-devis/v_tl_90002', { type: 'acompte' })).status, 400);
    const f2 = await store.get('factures/' + (await post('/facture-depuis-devis/v_tl_90002', { type: 'totale' })).j.id);
    assert.equal(FAC.etat(f2).ttcCents, 46575); assert.match(f2.lignes[0].designation, /JLB Event/);
    const f1 = await store.get('factures/' + (await post('/facture-depuis-devis/v_tl_90001', { type: 'totale' })).j.id);
    assert.equal(FAC.etat(f1).resteCents, 40000);
    assert.equal((await un('v_tl_90001')).suivi.facture.etat, 'afaire');
    await store.set('factures/' + f1.id, { ...f1, envoyeeLe: new Date().toISOString() }); assert.equal((await un('v_tl_90001')).suivi.facture.etat, 'fait');
    const l2 = (await call(A + '/opps-validees')).j.liste;
    assert.deepEqual(l2.map(x => [x.devisId, x.payeCents, x.resteCents]), [['v_tl_90002', 46575, 46575], ['v_tl_90004', 50000, 0], ['v_tl_90001', 53150, 40000], ['v_tl_90003', 40000, 53150]]);
    /* motif de la remise écrit sur la facture */
    const f4 = (await post('/facture-depuis-devis/v_tl_90004', { type: 'totale' })).j.id, h4 = (await call('/api/admin/factures/' + f4 + '/apercu')).j;
    assert.match(h4, /Geste commercial/); assert.match(h4, /500,00/); await store.delete('factures/' + f4);
    /* même fichier déposé deux fois : rien en double */
    const up2 = (await deposer(dossiers)).j; assert.ok(up2.lignes.every(x => x.etat === 'deja'));
    /* annulation : les dossiers déjà utilisés restent */
    const an = (await post(`/reprise-teamleader/${imp.lot}/annuler`)).j;
    assert.equal(an.retires, 1); assert.equal(an.gardes.length, 3); assert.equal(an.clients, 1);
    assert.ok(await store.get('clients/' + connu.id));
    assert.equal((await post(`/reprise-teamleader/${imp.lot}/annuler`)).status, 400);
  } finally { srv.close(); }
});

test('Opps validées : un commercial ne voit et ne touche que ses clients, l’administrateur voit tout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-opc-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store, A = '/api/admin/actions';
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  const chef = session(), romain = session(), taylor = session(), steph = session();
  const ids = async q => (await q(A + '/opps-validees')).j.liste.map(x => x.devisId).sort();
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* même avec « Voir toutes les opportunités » cochée, une commerciale ne voit ici que ses clients */
    for (const [prenom, nomFamille, droits] of [['Romain', 'Goujon', {}], ['Taylor', 'Mokekola', {}], ['Stéphanie', 'De Campos', { toutes: true }]])
      assert.equal((await chef(A + '/equipe', { method: 'POST', body: { prenom, nomFamille, email: prenom[0].toLowerCase() + '@magnolia.test', password: 'provisoire-123', droits } })).status, 200);
    for (const [q, e] of [[romain, 'r'], [taylor, 't'], [steph, 's']]) await q('/api/auth/login', { method: 'POST', body: { email: e + '@magnolia.test', password: 'provisoire-123' } });
    for (const [id, commercial] of [['a', { nom: 'Romain GOUJON' }], ['b', 'Taylor MOKEKOLA'], ['c', { nom: 'Stéphanie DE CAMPOS' }], ['d', null]])
      await store.set('devis/v_' + id, { id: 'v_' + id, numero: 'TL-' + id, statut: 'accepte', clientNom: 'Client ' + id, commercial, evenement: { date: jour(20) }, lignes: [{ designation: 'Buffet', qte: 1, puCents: 100000, tva: 10 }], createdAt: '2026-12-01T10:00:00Z', teamleader: { repris: true, numero: id, payeCents: 50000, reglements: [] } });
    assert.deepEqual(await ids(chef), ['v_a', 'v_b', 'v_c', 'v_d']);
    assert.deepEqual(await ids(romain), ['v_a'], 'ni ceux des autres, ni ceux sans commercial');
    assert.deepEqual(await ids(steph), ['v_c']);
    const r = (await romain(A + '/opps-validees')).j;
    assert.equal(r.tous, false); assert.equal(r.validees.length, 4, 'identifiants seuls, pour les retirer d’Opps en cours');
    assert.ok(!JSON.stringify(r).includes('Client b'));
    /* aucune action sur le client d'un autre */
    assert.equal((await romain(A + '/opps-validees/v_c/case', { method: 'POST', body: { quoi: 'bon', etat: 'afaire' } })).status, 404);
    assert.equal((await steph(A + '/opps-validees/v_a/reglement', { method: 'POST', body: { montantCents: 100, moyen: 'Virement' } })).status, 404);
    assert.equal((await romain(A + '/opps-validees-archiver', { method: 'POST', body: { ids: ['v_b', 'v_d'] } })).j.n, 0);
    assert.equal((await romain(A + '/opps-validees/v_a/case', { method: 'POST', body: { quoi: 'bon', etat: 'afaire' } })).status, 200);
    /* partage Romain / Taylor réglé dans Comptes & droits : il vaut aussi ici */
    const eq = (await chef(A + '/equipe')).j, u = m => eq.find(x => x.email === m + '@magnolia.test');
    await chef(A + '/equipe/' + u('r').id, { method: 'PATCH', body: { partage: [u('t').id] } });
    assert.deepEqual(await ids(romain), ['v_a', 'v_b']);
    assert.deepEqual(await ids(taylor), ['v_b']);
  } finally { srv.close(); srv.closeAllConnections(); }
});

test('Chorus : signé suffit, visible après l’événement jusqu’au paiement, sans alerte rouge avant', () => {
  const l = [{ designation: 'X', qte: 1, puCents: 100000, tva: 10 }];
  const vu = (date, dem = {}, factures = []) => O.lister({ auj: '2027-03-10', demandes: [{ id: 'o', statut: 'accord', chorus: { at: 'x' }, evenement: { date }, ...dem }], devis: [{ id: 'v', demandeId: 'o', statut: 'accepte', lignes: l, signature: { at: '2027-01-05T10:00:00.000Z' } }], factures });
  const paye = [{ id: 'f', devisId: 'v', type: 'totale', lignes: l, reglements: [{ montantCents: 100000, date: '2027-03-09' }] }];
  assert.equal(vu('2027-04-01')[0].chorus, true); assert.equal(vu('2027-04-01', { chorus: null }).length, 0);
  assert.deepEqual(vu('2027-01-15').map(x => [x.passe, x.resteCents]), [[true, 100000]]);
  assert.equal(vu('2027-01-15', {}, paye).length, 0, 'payé après l’événement : terminé'); assert.equal(vu('2027-01-15', { cloture: { at: 'x' } }).length, 0);
  assert.equal(vu('2027-01-15', { chorus: null, statut: 'reserve' }).length, 0);
  const al = (date, chorus) => FAC.alertesPaiement([{ id: 'v', demandeId: 'o', statut: 'accepte', lignes: l, evenement: { date } }], [], [{ id: 'o', chorus }], '2027-03-10').length;
  assert.deepEqual([al('2027-03-12', null), al('2027-03-12', { at: 'x' }), al('2027-03-01', { at: 'x' }), al('2027-02-01', { at: 'x' })], [1, 0, 0, 1]);
  assert.equal(require('../server/archive-dates').aArchiver({ statut: 'accord', chorus: { at: 'x' }, evenement: { date: '2027-03-01' } }, '2027-03-10'), false);
});

test('Chorus : une seule case, posée sur l’opportunité et ses devis, sans rien envoyer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ch-')), partis = [];
  const brevo = { live: false, async sendEmail(o) { partis.push(o); return {}; }, async sendSms(o) { partis.push(o); return {}; } };
  const app = await require('../server/index').createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const S = app.locals.store, srv = app.listen(0), u0 = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, method = 'GET', body) => { const r = await fetch(u0 + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json() }; };
  try {
    await call('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const l = [{ designation: 'X', qte: 1, puCents: 100000, tva: 10 }], ev = { date: jour(10) }, sig = { at: new Date().toISOString() };
    await S.set('demandes/o', { id: 'o', type: 'devis', statut: 'accord', contact: { nom: 'Mairie ESSAI' }, evenement: ev, historique: [] });
    await S.set('devis/v', { id: 'v', demandeId: 'o', statut: 'accepte', lignes: l, evenement: ev, signature: sig, payeApres: { at: 'avant', par: 'Liam' } });
    await S.set('devis/seul', { id: 'seul', clientNom: 'Lycée ESSAI', statut: 'accepte', lignes: l, evenement: ev, signature: sig });
    const ici = async id => (await call('/api/admin/actions/opps-validees')).j.liste.find(x => x.id === id);
    const vieux = (await call('/api/admin/demandes/o')).j;
    assert.equal(await ici('o'), undefined);
    assert.equal((await call('/api/admin/actions/chorus/o', 'POST', { on: true })).j.x.chorus, true);
    assert.equal((await S.get('devis/v')).payeApres.moyen, 'chorus');
    await call('/api/admin/demandes/o', 'PUT', vieux);
    assert.ok((await ici('o')).chorus, 'un onglet resté ouvert ne décoche pas');
    assert.equal((await call('/api/admin/prepa')).j.devis.find(d => d.devisId === 'v').paiement.apres, true);
    assert.equal((await call('/api/admin/actions/chorus/o', 'POST', { on: false })).j.x, null);
    assert.deepEqual((await S.get('devis/v')).payeApres, { at: 'avant', par: 'Liam' });
    assert.equal((await call('/api/admin/actions/chorus/seul', 'POST', { on: true })).j.x.chorus, true); assert.equal((await ici('seul')).chorus, true);
    assert.equal((await call('/api/admin/actions/chorus/rien', 'POST', { on: true })).status, 404);
    assert.equal(partis.length, 0);
  } finally { srv.close(); }
});
