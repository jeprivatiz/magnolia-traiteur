'use strict';
/* Factures fournisseurs reçues par e-mail : ajoutées toutes seules quand l'opportunité est certaine, sinon proposées (Jean-Luc, 2026-12-23). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const FR = require('../server/factures-recues');

const facture = o => ({ nature: 'facture', emisePar: 'fournisseur', pourMagnolia: true, fournisseur: 'Loft Exemple', type: 'lieu', objet: 'Location', numero: 'F-1', date: '2026-12-10', ttc: 1200, ht: 1000, tva: 20, references: [], clients: [], datesEvenement: [], lieux: [], ...o });

test('quelle opportunité : certaine seulement avec des faits', () => {
  const dem = (id, nom, date, statut, plus) => ({ id, ref: 'R-2026-00' + id, type: 'devis', contact: { nom }, evenement: { date }, statut, ...plus });
  const D = [dem('01', 'Camille EXEMPLE', '2027-01-16', 'reserve', { lieuDemande: 'Péniche Modèle' }), dem('02', 'Léa D’ÉTÉ', '2027-01-16', 'accord'), dem('03', 'Paul ESSAI', '2027-02-01', 'devis_envoye'), dem('04', 'Camille EXEMPLE', '2027-03-01', 'refuse')];
  const O = FR.indexer(D, [{ demandeId: '03', numero: 'D-2026-0100', statut: 'envoye' }, { demandeId: '02', numero: 'D-2026-0200', statut: 'accepte' }]);
  const r = (o, x) => FR.rapprocher(FR.nettoyer(facture(o)), O, x);
  assert.equal(r({ references: ['devis D-2026-0200'] }).certaine, '02', 'notre n° de devis');
  assert.equal(r({}, { refsMail: ['R-2026-0002'] }).certaine, '02', 'référence écrite dans l’e-mail');
  assert.equal(r({ clients: ['Mariage de Camille Exemple'], datesEvenement: ['2027-01-16'] }).certaine, '01', 'client + date');
  assert.equal(r({ clients: ['mariage Exemple'], datesEvenement: ['2027-01-16'] }).certaine, '01', 'nom de famille + date');
  assert.equal(r({ fournisseur: 'Péniche Modèle SARL', datesEvenement: ['2027-01-16'] }).certaine, '01', 'lieu + date');
  /* pas certain : proposé seulement */
  assert.equal(r({ clients: ['Camille Exemple'] }).certaine, '', 'client sans date');
  assert.equal(r({ clients: ['Camille Exemple'] }).candidates[0].id, '01');
  const dates = r({ datesEvenement: ['2027-01-16'] }); assert.equal(dates.certaine, ''); assert.equal(dates.candidates.length, 2, 'deux événements ce jour-là');
  assert.equal(r({ references: ['D-2026-0100'] }).certaine, '', 'devis pas encore signé');
  assert.equal(r({ references: ['D-2026-0200'], datesEvenement: ['2027-05-05'] }).certaine, '', 'la date contredit la référence');
  assert.equal(r({ references: ['D-2026-0200', 'R-2026-0001'] }).certaine, '', 'deux opportunités citées');
  assert.equal(r({ references: ['D-2026-0200', 'D-2026-0999'] }).certaine, '', 'autre référence inconnue');
  assert.equal(r({ clients: ['Camille Exemple'], datesEvenement: ['2027-01-16', '2027-01-20'] }).certaine, '', 'facture de deux dates');
  assert.equal(r({ references: ['D-2026-0200'] }, { pas: ['02'] }).certaine, '', 'déjà refusée par l’équipe');
  assert.deepEqual(r({}).candidates, []);
  /* montants */
  assert.equal(FR.nettoyer(facture({ ttc: 1420.5, ht: 1280 })).tva, 'mixte');
  assert.equal(FR.nettoyer(facture({ ttc: 105.5, ht: 100 })).tva, 5.5);
  assert.deepEqual(FR.reserves(FR.nettoyer(facture())), []);
  assert.equal(FR.reserves(FR.nettoyer(facture({ ttc: null, numero: '', acompteDeduit: true }))).length, 3);
  assert.ok(FR.reserves(FR.nettoyer(facture({ ht: null, tva: null }))).length);
});

test('fournisseurs d’achats généraux', () => {
  const { estGeneral, GENERAUX } = require('../server/depenses');
  for (const n of ['SOLIA', 'Metro', 'METRO Cash & Carry France', 'Transgourmet Île-de-France']) assert.ok(estGeneral(n, GENERAUX), n);
  for (const n of ['Loft Métro Bastille', 'Metropole Location', '', 'Paella Exemple']) assert.ok(!estGeneral(n, GENERAUX), n);
});

test('quelles pièces jointes sont lues', () => {
  const m = (nom, plus) => ({ sens: 'entrant', de: { email: 'x@y.fr' }, sujet: 'Bonjour', texte: '', pj: [{ nom, fichier: 'a', type: '', taille: 9e4 }], ...plus }), nous = new Set(['infos@magnoliatraiteur.fr']);
  const n = (t, x) => FR.piecesALire(t, x, nous).length;
  assert.equal(n({ categorie: 'autre' }, m('facture 12.pdf')), 1);
  assert.equal(n({ categorie: 'fournisseur' }, m('FAF20821.pdf')), 1);
  assert.equal(n({ categorie: 'devis' }, m('plan.pdf')), 0);
  assert.equal(n({ categorie: 'fournisseur' }, m('tarifs.xlsx')), 0);
  assert.equal(n({ categorie: 'interne' }, m('facture.pdf', { de: { email: 'infos@magnoliatraiteur.fr' } })), 0, 'copie de nos factures');
  assert.equal(n({ categorie: 'interne' }, m('facture.pdf', { de: { email: 'infos@magnoliatraiteur.fr' }, sujet: 'Tr: facture du loft' })), 1, 'transfert par un collègue');
  assert.equal(n({ categorie: 'spam' }, m('facture.pdf')), 0);
});

test('de l’e-mail à la dépense : ajout, alerte, doublon, à rattacher, retrait', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), mails = [];
  let lectures = 0, panne = false; const lues = {};
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms(o) { mails.push({ sms: true, ...o }); return { test: true }; } };
  const iaAsk = async (p, { images }) => {
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'fournisseur', resume: 'Facture', aRepondre: false });
    lectures++; if (panne) throw new Error('surcharge');
    assert.match(images[0], /^pdf:/);
    return 'Voici : ' + JSON.stringify(lues[/pièce jointe « ([^»]+) »/.exec(p)[1]]);
  };
  const app = await require('../server/index').createApp({ brevo, iaAsk, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  let cookie = '';
  const chef = async (u, method = 'GET', body) => { const r = await fetch(base + u, { method, headers: { 'x-mg': '1', cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const X = '/api/admin/actions/factures-recues', dep = async () => (await store.list('depenses')).map(x => x.data);
  try {
    assert.equal((await fetch(base + X)).status, 401);
    await chef('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const now = new Date().toISOString();
    for (const [id, nom] of [['a', 'Camille EXEMPLE'], ['b', 'Paul MODELE']]) await store.set('demandes/' + id, { id, ref: 'R-2026-000' + (id === 'a' ? 1 : 2), type: 'devis', contact: { nom }, evenement: { type: 'Mariage', date: '2027-01-16' }, statut: 'reserve', createdAt: now });
    const cle = (await chef('/api/admin/boite/reglages')).j.url.split('/').pop();
    const envoyer = async (id, nom, contenu, o) => {
      if (o) lues[nom] = facture(o);
      await fetch(base + '/api/boite/recevoir/' + cle, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ MessageId: `<${id}@loft.test>`, From: { Name: 'Loft', Address: 'compta@loft.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Facture ' + id, RawTextBody: 'Ci-joint notre facture.', Attachments: [{ Name: nom, ContentType: 'application/pdf', Content: Buffer.from('%PDF-1.4 ' + contenu).toString('base64') }] }] }) });
      for (let i = 0; i < 100; i++) { const t = (await store.list('tickets')).map(x => x.data).find(x => x.sujet === 'Facture ' + id); if (t && !t.enCours) break; await new Promise(r => setTimeout(r, 30)); }
      await new Promise(r => setTimeout(r, 50)); await app.locals.facturesRecues.tour();
    };
    /* certaine : ajoutée, document joint, aucun paiement noté, équipe prévenue par e-mail */
    await envoyer('1', 'loft été.pdf', 'un', { clients: ['Mariage Exemple'], datesEvenement: ['2027-01-16'], dejaPayee: true });
    let L = await dep(); assert.equal(L.length, 1); assert.equal(L[0].demandeId, 'a'); assert.equal(L[0].ttcCents, 120000); assert.equal(L[0].htCents, 100000);
    assert.deepEqual(L[0].reglements, []); assert.equal(L[0].fichiers[0].nom, 'loft été.pdf'); assert.ok(L[0].auto.pourquoi.length);
    assert.equal((await fetch(`${base}/api/admin/actions/depenses/${L[0].id}/fichier/${L[0].fichiers[0].id}`, { headers: { cookie } })).status, 200);
    const alertes = () => mails.filter(m => /ajoutée à/.test(m.subject || '') && m.to !== 'infos@magnoliatraiteur.fr') /* + la liste d’alertes par défaut */;
    assert.equal(alertes().length, 1, alertes().map(m => m.to + ' ' + m.subject).join(' | ')); assert.equal(alertes()[0].to, 'chef@magnolia.test'); assert.match(alertes()[0].html, /demandes\/a\?depenses=1/); assert.ok(!mails.some(m => m.sms));
    assert.ok((await store.list('tickets'))[0].data.messages.some(m => m.sens === 'systeme' && /ajoutée toute seule/.test(m.texte)));
    /* même fichier dans une autre boîte, puis même numéro dans un autre fichier : une seule dépense, sans relecture du premier */
    const avant = lectures; await envoyer('2', 'copie.pdf', 'un'); assert.equal(lectures, avant);
    await envoyer('3', 'relance.pdf', 'trois', { numero: 'Facture n° F1', clients: ['Exemple'], datesEvenement: ['2027-01-16'] });
    assert.equal((await dep()).length, 1);
    /* notre propre facture, ou un simple devis : ignorés */
    await envoyer('4', 'a-nous.pdf', 'quatre', { fournisseur: 'Magnolia Traiteur', numero: 'F-4', clients: ['Exemple'], datesEvenement: ['2027-01-16'] });
    await envoyer('5', 'devis.pdf', 'cinq', { nature: 'devis', numero: 'F-5', clients: ['Exemple'], datesEvenement: ['2027-01-16'] });
    assert.equal((await chef(X)).j.recues.length, 0);
    /* date seule : deux événements possibles → à rattacher, rien d'ajouté, pas d'alerte */
    await envoyer('6', 'extra.pdf', 'six', { fournisseur: 'Extra Exemple', type: 'staff', numero: 'F-6', datesEvenement: ['2027-01-16'] });
    let q = (await chef(X)).j; assert.equal(q.recues.length, 1); assert.equal(q.recues[0].candidates.length, 2); assert.equal((await dep()).length, 1); assert.equal(alertes().length, 1);
    const u = X + '/' + q.recues[0].id;
    assert.equal((await chef(u + '/fichier')).status, 200);
    assert.equal((await chef(u + '/rattacher', 'POST', { demande: 'zz', donnees: {} })).status, 404);
    assert.equal((await chef(u + '/rattacher', 'POST', { demande: 'b', donnees: { ...q.recues[0].lu, fournisseur: '' } })).status, 400);
    assert.equal((await chef(u + '/rattacher', 'POST', { demande: 'b', donnees: q.recues[0].lu })).status, 200);
    assert.equal((await chef(u + '/rattacher', 'POST', { demande: 'b', donnees: q.recues[0].lu })).status, 409, 'pas deux fois');
    assert.equal((await dep()).filter(d => d.demandeId === 'b').length, 1);
    /* mauvaise opportunité : retirée, à rattacher, jamais reposée toute seule */
    assert.equal((await chef(`${X}/depense/${L[0].id}/retirer`, 'POST')).status, 200);
    await app.locals.facturesRecues.tour();
    q = (await chef(X)).j; assert.equal(q.recues.length, 1); assert.ok(!q.recues[0].candidates.some(c => c.id === 'a')); assert.equal((await dep()).length, 1);
    assert.equal((await chef(`${X}/${q.recues[0].id}/ignorer`, 'POST')).status, 200); assert.equal((await chef(X)).j.recues.length, 0);
    /* facture arrivée avant la signature : ajoutée dès que l'opportunité est confirmée */
    await store.set('demandes/c', { id: 'c', ref: 'R-2026-0003', type: 'devis', contact: { nom: 'Nina ESSAI' }, evenement: { type: 'Gala', date: '2027-02-02' }, statut: 'devis_envoye', createdAt: now });
    await envoyer('7', 'gala.pdf', 'sept', { numero: 'F-7', references: ['R-2026-0003'] });
    assert.equal((await dep()).some(d => d.demandeId === 'c'), false);
    await store.set('demandes/c', { ...(await store.get('demandes/c')), statut: 'reserve' }); await app.locals.facturesRecues.tour();
    assert.equal((await dep()).filter(d => d.demandeId === 'c').length, 1); assert.equal(alertes().length, 2);
    /* achats généraux (Solia, Metro… Jean-Luc, 2026-12-23) : rangés à part tout seuls, jamais sur une opportunité, même si une date est citée */
    const D = '/api/admin/actions/depenses', nGen = async () => (await dep()).filter(d => d.generale).length, nA = alertes().length;
    await envoyer('9', 'metro.pdf', 'neuf', { fournisseur: 'METRO France', numero: 'M-9', references: ['R-2026-0003'] });
    await envoyer('10', 'grossiste.pdf', 'dix', { fournisseur: 'Grossiste Exemple', numero: 'G-10', achatGeneral: true });
    assert.equal(await nGen(), 2); assert.ok((await dep()).filter(d => d.generale).every(d => d.demandeId === '')); assert.equal(alertes().length, nA, 'pas d’alerte pour un achat général');
    await envoyer('11', 'paella.pdf', 'onze', { fournisseur: 'Paella Exemple', type: 'traiteur', numero: 'P-11' });
    q = (await chef(X)).j; assert.equal(q.recues.length, 1, 'une paella n’est jamais générale toute seule'); assert.equal(await nGen(), 2);
    assert.equal((await chef(`${X}/${q.recues[0].id}/rattacher`, 'POST', { generale: true, donnees: q.recues[0].lu })).status, 200); assert.equal(await nGen(), 3);
    let E = (await chef(D)).j; assert.ok(!E.opportunites.some(o => !o.id), 'hors des opportunités'); assert.equal(E.depenses.filter(d => d.generale).length, 3); assert.deepEqual(E.generaux, ['Solia', 'Metro', 'Transgourmet']);
    assert.equal((await chef(D + '/resume')).j[''], undefined);
    assert.deepEqual((await chef(D + '/generaux', 'POST', { nom: 'Promocash' })).j.generaux.at(-1), 'Promocash'); assert.equal((await chef(D + '/generaux', 'POST', { nom: 'a' })).status, 400);
    /* une facture générale peut aller sur une opportunité, et revenir */
    const g = E.depenses.find(d => d.fournisseur === 'Paella Exemple');
    assert.equal((await chef(`${D}/${g.id}/deplacer`, 'POST', { demande: 'zz' })).status, 404);
    assert.equal((await chef(`${D}/${g.id}/deplacer`, 'POST', { demande: 'a' })).j.depense.demandeId, 'a'); assert.equal(await nGen(), 2);
    assert.equal((await chef(`${D}/${g.id}/deplacer`, 'POST', { generale: true })).j.depense.generale, true); assert.equal(await nGen(), 3);
    /* IA en panne : rien de perdu, relu une heure plus tard */
    panne = true; await envoyer('8', 'panne.pdf', 'huit', { numero: 'F-8', references: ['R-2026-0003'], ttc: 60, ht: 50 }); panne = false;
    const er = (await store.list('facturesRecues')).map(x => x.data).find(x => x.etat === 'erreur'); assert.ok(er);
    await store.set('facturesRecues/' + er.id, { ...er, updatedAt: '2026-01-01T00:00:00.000Z' }); await app.locals.facturesRecues.tour();
    assert.equal((await dep()).filter(d => d.demandeId === 'c').length, 2);
  } finally { srv.close(); }
});
