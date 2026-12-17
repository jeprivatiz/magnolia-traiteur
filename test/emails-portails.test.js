'use strict';
/* Demandes ABC Salles / 1001 Salles sans e-mail du client (Jean-Luc, 2026-12-17) : l'adresse est écrite sous « Coordonnées du demandeur ›
   Email : », mais la version texte de l'e-mail commence par du CSS et met des dizaines de lignes vides entre chaque ligne. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BM = require('../server/boite-mail');
const EP = require('../server/emails-portails');

/* reproduction de la demande ABC Salles montrée par Jean-Luc (captures Teamleader du 17/12) : CSS en tête, lignes vides en masse */
const vide = '\n' + '                                        \n'.repeat(60);
const CSS = '#outlook a { padding:0; }\nbody { margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%; }\ntable, td { border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt; }\nimg { border:0;height:auto;line-height:100%; outline:none;text-decoration:none;-ms-interpolation-mode:bicubic; }\np { display:block;margin:13px 0; }\n@media only screen and (min-width:480px) { .mj-column-per-100 { width:100% !important; max-width: 100%; } }\n'.repeat(25);
const ABC = 'Nouvelle demande de réservation - ABC Salles' + vide + CSS + vide.repeat(20) + 'Détails de l\'événement' + vide
  + 'Organisateur : Achille De Curel\nType d\'événement : Soirée étudiante\nNombre de convives : De 100 à 150 personnes deboutDate : Le 6 février\nDurée : 1 jour\nTraiteur : Oui, l\'établissement peut faire une proposition\nBudget : Non précisé\nInformations complémentaires : Bonjour,\nMerci d&#039;avance pour votre retour !Identifiant de la demande : 4521'
  + vide.repeat(10) + 'Coordonnées du demandeur' + vide + 'Nom : De Curel' + vide + 'Prénom : Achille' + vide + 'Email : client.essai@exemple.test' + vide + 'Téléphone : 07.00.00.00.01' + vide + 'ABC Salles · contact@abcsalles.com · Se désinscrire';

test('texte de l’e-mail : CSS retiré, blancs resserrés, l’adresse tient dans ce que lit l’IA', () => {
  assert.ok(ABC.length > 12000, 'le texte brut dépasse ce que lisait l’IA');
  assert.ok(ABC.indexOf('client.essai@exemple.test') > 12000, 'avant : l’adresse était au-delà des 12 000 caractères lus');
  const t = BM.texteNet(ABC);
  assert.ok(t.length < 1500, String(t.length));
  assert.doesNotMatch(t, /outlook|padding|@media|mso-/);
  assert.match(t, /Email : client\.essai@exemple\.test/);
  assert.match(t, /Merci d'avance/);
  assert.match(t, /Organisateur : Achille De Curel/);
  assert.equal(BM.texteNet('Titre\n.a, .b > td { color:red; }\nBonjour {prénom}'), 'Titre\n\nBonjour {prénom}');
});

test('adresse du client : ligne « Email : », lien, Répondre à, jamais celle du portail', () => {
  const nous = new Set(['infos@magnoliatraiteur.fr']);
  const m = { de: { email: 'noreply@abcsalles.com' }, a: ['infos@magnoliatraiteur.fr'], texte: ABC };
  assert.deepEqual(BM.emailClient({ m, an: { client: {} }, portail: 'ABC salles', nous }), { email: 'client.essai@exemple.test', source: 'ligne « Email : » du message', relais: false });
  assert.equal(BM.telDuTexte(BM.texteMail(m)), '07.00.00.00.01');
  /* version texte vide, adresse seulement dans un lien du HTML */
  const h = { de: { email: 'noreply@1001salles.com' }, texte: 'Nouvelle demande', html: '<style>p{margin:0}</style><p>Contact : <a href="mailto:marie%2Bfete@exemple.test">écrire au client</a></p><p>1001 Salles – <a href="mailto:contact@1001salles.com">contact@1001salles.com</a></p>' };
  assert.equal(BM.emailClient({ m: h, an: {}, portail: '1001 salles', nous })?.email, 'marie+fete@exemple.test');
  /* adresse seulement dans « Répondre à » */
  assert.equal(BM.emailClient({ m: { de: { email: 'noreply@1001salles.com' }, replyTo: 'paul@exemple.test', texte: 'Demande' }, an: {}, portail: '1001 salles', nous })?.email, 'paul@exemple.test');
  /* adresse relais du portail : prise en dernier, signalée */
  assert.deepEqual(BM.emailClient({ m: { de: { email: 'noreply@1001salles.com' }, replyTo: 'r-88df@messagerie.1001salles.com', texte: 'Demande' }, an: {}, portail: '1001 salles', nous }), { email: 'r-88df@messagerie.1001salles.com', source: 'adresse « Répondre à » de l’e-mail', relais: true });
  /* jamais l'adresse du portail ni la nôtre */
  assert.equal(BM.emailClient({ m: { de: { email: 'noreply@abcsalles.com' }, texte: 'Écrivez à contact@abcsalles.com ou infos@magnoliatraiteur.fr' }, an: {}, portail: 'ABC salles', nous }), null);
  /* e-mail écrit directement par une personne : c'est l'expéditeur, pas une adresse de sa signature */
  assert.equal(BM.emailClient({ m: { de: { email: 'jean@exemple.test' }, texte: 'Bonjour\nEmail : assistante@exemple.test' }, an: {}, portail: '', nous })?.email, 'jean@exemple.test');
});

test('reprise des e-mails déjà reçus : adresse recopiée sur ticket, demande, fiche, devis ; rien d’envoyé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ep-'));
  const { FileStore } = require('../server/store');
  const store = new FileStore(path.join(dir, 'db.json'));
  if (store.init) await store.init();
  await store.set('clients/c1', { id: 'c1', nom: 'Achille DE CUREL', email: '', tel: '' });
  await store.set('demandes/d1', { id: 'd1', ref: 'R-2026-0001', clientId: 'c1', contact: { nom: 'Achille DE CUREL', email: '' } });
  await store.set('devis/v1', { id: 'v1', demandeId: 'd1', client: { nom: 'Achille DE CUREL', email: '' } });
  await store.set('tickets/t1', { id: 't1', numero: 'B-0001', portail: 'ABC salles', categorie: 'devis', clientId: 'c1', demandeId: 'd1', clientEmail: '', messages: [{ id: 'm1', sens: 'entrant', de: { email: 'noreply@abcsalles.com' }, texte: ABC }] });
  await store.set('tickets/t2', { id: 't2', numero: 'B-0002', portail: '1001 salles', categorie: 'devis', clientEmail: '', messages: [{ id: 'm2', sens: 'entrant', de: { email: 'noreply@1001salles.com' }, texte: 'Demande sans coordonnées' }] });
  await store.set('tickets/t3', { id: 't3', numero: 'B-0003', categorie: 'question', clientEmail: '', messages: [{ id: 'm3', sens: 'entrant', de: { email: 'x@exemple.test' }, texte: 'Bonjour' }] });
  const r = await EP.reprendre({ store, nous: new Set(['infos@magnoliatraiteur.fr']) });
  assert.equal(r.vus, 2);
  assert.deepEqual(r.trouves.map(x => [x.numero, x.email]), [['B-0001', 'client.essai@exemple.test']]);
  assert.deepEqual(r.introuvables, ['B-0002']);
  const t1 = await store.get('tickets/t1');
  assert.equal(t1.clientEmail, 'client.essai@exemple.test');
  assert.match(t1.messages.at(-1).texte, /retrouvée.*Rien n’a été envoyé/);
  assert.equal((await store.get('demandes/d1')).contact.email, 'client.essai@exemple.test');
  assert.equal((await store.get('clients/c1')).email, 'client.essai@exemple.test');
  assert.equal((await store.get('clients/c1')).tel, '07.00.00.00.01');
  assert.equal((await store.get('devis/v1')).client.email, 'client.essai@exemple.test');
  /* deuxième passage : plus rien à faire */
  assert.equal((await EP.reprendre({ store })).trouves.length, 0);
});
