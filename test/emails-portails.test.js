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
  assert.deepEqual(r.introuvables.map(x => x.numero), ['B-0002']);
  assert.match((await store.get('tickets/t2')).messages.at(-1).texte, /introuvable.*adresses vues : aucune/);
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

test('« 📭 » : adresse retrouvée → la raison « pas d’e-mail » ne bloque plus ; compteur des adresses manquantes', () => {
  const DNR = require('../server/devis-non-recus');
  const t = { id: 't1', numero: 'B-1', portail: 'ABC salles', categorie: 'devis', statut: 'nouveau', messages: [], ia: { devis: { envoye: false, demandeId: 'd1', devisId: 'v1', raisons: ['pas d’e-mail du client dans le message', 'réponse automatique coupée'] } } };
  const devis = [{ id: 'v1', numero: 'D-2026-0001', statut: 'brouillon' }];
  const avant = DNR.etatTicket(t, { devis, client: { nom: 'Achille DE CUREL', email: '' } });
  assert.equal(avant.envoyable, false);
  assert.equal(DNR.sansAdresse(avant), true);
  const apres = DNR.etatTicket(t, { devis, client: { nom: 'Achille DE CUREL', email: 'client.essai@exemple.test' } });
  assert.equal(apres.envoyable, true);
  assert.equal(DNR.sansAdresse(apres), false);
  /* une autre vraie raison bloque toujours */
  const t2 = { ...t, ia: { devis: { ...t.ia.devis, raisons: ['pas d’e-mail du client dans le message', 'lieu sans tarif'] } } };
  assert.equal(DNR.etatTicket(t2, { devis, client: { email: 'client.essai@exemple.test' } }).envoyable, false);
});

test('reprise complète : demande ABC Salles d’avant la correction, au redémarrage l’adresse est retrouvée et le devis part au client après validation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ep2-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  /* l'IA « d'avant » : nom lu, adresse ratée */
  const iaAsk = async p => /Tu tries la boîte mail/.test(p) ? JSON.stringify({ categorie: 'devis', resume: 'Loft de Tito', portail: 'ABC Salles', aRepondre: true, client: { prenom: 'achille', nom: 'de curel', email: '' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 40 }, lieu: 'Loft de Tito', prestations: '' }) : JSON.stringify({ articles: [] });
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const client = app => { const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
    const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
    return { srv, call }; };
  let app = await createApp({ env, iaAsk, noTimers: true, log });
  let { srv, call } = client(app);
  let tid;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get(), tito = c.lieux.find(l => /tito/i.test(l.slug));
    const tv = (await call('/api/admin/lieux/' + tito.slug)).j;
    await call('/api/admin/lieux/' + tito.slug, { method: 'PUT', body: { ...tv, prixTexte: 'À partir de 2 640 € TTC', capacite: 80, statut: 'visible' } });
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: false, essai: false } });
    /* e-mail reçu sans adresse lisible (simule l'état d'avant) */
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<ep2@abc.test>', From: { Name: 'ABC Salles', Address: 'noreply@abcsalles.com' }, To: [{ Address: 'infos@magnoliatraiteur.fr' }], Subject: 'Nouvelle demande de réservation - ABC Salles', RawTextBody: 'Nouvelle demande\nLieu : Loft de Tito\nOrganisateur : Achille De Curel' }] } });
    let L; for (let i = 0; i < 100; i++) { L = (await call('/api/admin/boite-non-recus')).j; if (L.liste?.length) break; await new Promise(r => setTimeout(r, 50)); }
    assert.equal(L.liste.length, 1); tid = L.liste[0].ticketId;
    assert.equal(L.adresses.manquantes, 1, 'compté : pas reçu faute d’adresse');
    /* le vrai e-mail contenait l'adresse tout en bas, après le CSS et les lignes vides */
    const st = app.locals.store, t = await st.get('tickets/' + tid);
    t.messages[0].texte = ABC.replace('client.essai@exemple.test', 'achille.client@exemple.test');
    await st.set('tickets/' + tid, t);
    await st.delete('_migr/emailsPortails1'); await st.delete('_migr/emailsPortailsEnvoi1');
    await st.flush?.();
  } finally { srv.close(); }
  /* redémarrage = mise en ligne */
  app = await createApp({ env, iaAsk, noTimers: true, log });
  ({ srv, call } = client(app));
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* règle du 2026-12-17 : une reprise au démarrage n'envoie rien toute seule ; le message attend dans « 📨 Envois à valider » */
    const ret = (await call('/api/admin/envois-a-valider')).j;
    const a = ret.elements.filter(x => x.statut === 'attente' && x.a === 'achille.client@exemple.test');
    assert.equal(a.length, 1, 'retenu, à valider');
    assert.equal((await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && (o.payload.to || []).some(x => x.email === 'achille.client@exemple.test')).length, 0, 'rien de parti avant « Envoyer »');
    assert.equal((await call('/api/admin/envois-a-valider/envoyer', { method: 'POST', body: { ids: a.map(x => x.id) } })).status, 200);
    const mails = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && (o.payload.to || []).some(x => x.email === 'achille.client@exemple.test'));
    assert.equal(mails.length, 1, 'un seul e-mail au client');
    assert.doesNotMatch(mails[0].payload.subject, /ESSAI/);
    const L = (await call('/api/admin/boite-non-recus')).j;
    assert.equal(L.liste.length, 0);
    assert.deepEqual([L.adresses.manquantes, L.adresses.retrouvees, L.adresses.envoyes], [0, 1, 1]);
    const t = await app.locals.store.get('tickets/' + tid);
    assert.ok(t.messages.some(m => /Adresse e-mail du client retrouvée/.test(m.texte)));
    assert.ok(t.messages.some(m => /envoy.* au client achille\.client@exemple\.test/.test(m.texte)), t.messages.map(m => m.texte).join('\n'));
    /* l'opportunité reste dans Nouvelles opportunités (devis envoyé, à appeler) : l'IA ne la prend jamais à son nom (Jean-Luc 2026-12-17) */
    const dm = await app.locals.store.get('demandes/' + t.ia.devis.demandeId);
    assert.equal(dm.statut, 'devis_envoye');
    assert.ok(!dm.priseEnCharge && !dm.commercial, JSON.stringify({ p: dm.priseEnCharge, c: dm.commercial }));
    assert.equal((await call('/api/admin/stats')).j.nouvellesTous, 1);
    const mail = (await app.locals.store.list('_outbox')).map(x => x.data).find(o => o.kind === 'email' && (o.payload.to || []).some(x => x.email === 'achille.client@exemple.test'));
    assert.doesNotMatch(mail.payload.htmlContent || '', /adresse retrouv|L’ia|Ia \(/i, 'signature normale « L’équipe Magnolia », pas un faux nom');
  } finally { srv.close(); }
});

test('raison « pas d’e-mail du client » retirée de la ligne rouge quand l’adresse est connue', async () => {
  const EP2 = require('../server/emails-portails');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ep3-'));
  const { FileStore } = require('../server/store');
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.set('demandes/d1', { id: 'd1', devisAuto: { raisons: ['pas d’e-mail du client dans le message', '150 invités pour « La Péniche » (capacité 120)'] } });
  await store.set('tickets/t1', { id: 't1', numero: 1192, clientEmail: 'client.essai@exemple.test', raison: 'Devis préparé, pas envoyé : pas d’e-mail du client dans le message ; 150 invités pour « La Péniche » (capacité 120)',
    ia: { devis: { demandeId: 'd1', raisons: ['pas d’e-mail du client dans le message', '150 invités pour « La Péniche » (capacité 120)'] } }, messages: [] });
  assert.deepEqual(await EP2.nettoyer({ store }), [1192]);
  const t = await store.get('tickets/t1');
  assert.equal(t.raison, 'Devis préparé, pas envoyé : 150 invités pour « La Péniche » (capacité 120)');
  assert.deepEqual(t.ia.devis.raisons, ['150 invités pour « La Péniche » (capacité 120)']);
  assert.deepEqual((await store.get('demandes/d1')).devisAuto.raisons, ['150 invités pour « La Péniche » (capacité 120)']);
  assert.deepEqual(await EP2.nettoyer({ store }), [], 'une seule fois');
  /* seule raison : la ligne ne garde que le début */
  assert.equal(EP2.raisonsPropres({ raison: 'Devis préparé, pas envoyé : pas d’e-mail du client dans le message' }).raison, 'Devis préparé, pas envoyé');
});

test('Péniche Notre-Dame passée à 200 personnes : raison de capacité retirée, devis d’Achille envoyé au client après validation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-nd-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  const iaAsk = async p => /Tu tries la boîte mail/.test(p) ? JSON.stringify({ categorie: 'devis', resume: 'Péniche', portail: 'ABC Salles', aRepondre: true, client: { prenom: 'achille', nom: 'de curel', email: '' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 150 }, lieu: 'Péniche Notre-Dame de Paris', prestations: '' }) : JSON.stringify({ articles: [] });
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const client = app => { const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
    const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
    return { srv, call }; };
  let app = await createApp({ env, iaAsk, noTimers: true, log });
  let { srv, call } = client(app), tid;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get(), nd = c.lieux.find(l => l.slug === 'peniche-notre-dame-de-paris');
    assert.ok(nd, 'lieu présent'); 
    const v = (await call('/api/admin/lieux/' + nd.slug)).j;
    await call('/api/admin/lieux/' + nd.slug, { method: 'PUT', body: { ...v, prixTexte: '3 000 €', capacite: 140, statut: 'visible' } });
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: false, essai: false } });
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<nd@abc.test>', From: { Name: 'ABC Salles', Address: 'noreply@abcsalles.com' }, To: [{ Address: 'infos@magnoliatraiteur.fr' }], Subject: 'Nouvelle demande de réservation - La Péniche de Notre Dame de Paris', RawTextBody: ABC.replace('client.essai@exemple.test', 'achille.nd@exemple.test') }] } });
    let L; for (let i = 0; i < 100; i++) { L = (await call('/api/admin/boite-non-recus')).j; if (L.liste?.length) break; await new Promise(r => setTimeout(r, 50)); }
    assert.equal(L.liste.length, 1); tid = L.liste[0].ticketId;
    assert.equal(L.liste[0].envoyable, false);
    assert.match(L.liste[0].raisons.join(' '), /150 invités pour « (La )?Péniche Notre-Dame de Paris » \(140 personnes maximum\)/);
    assert.doesNotMatch(L.liste[0].raisons.join(' '), /pas d.e-mail/, 'adresse trouvée dès la réception');
    await app.locals.store.delete('_migr/capaciteNotreDame200'); await app.locals.store.flush?.();
  } finally { srv.close(); }
  app = await createApp({ env, iaAsk, noTimers: true, log });
  ({ srv, call } = client(app));
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    assert.equal((await app.locals.catalogue.get()).lieux.find(l => l.slug === 'peniche-notre-dame-de-paris').capacite, 200);
    const mig = await app.locals.store.get('_migr/capaciteNotreDame200');
    assert.equal(mig.envoye?.a, 'achille.nd@exemple.test', JSON.stringify(mig));
    /* règle du 2026-12-17 : une reprise au démarrage n'envoie rien toute seule ; le message attend dans « 📨 Envois à valider » */
    const ret = (await call('/api/admin/envois-a-valider')).j;
    const a = ret.elements.filter(x => x.statut === 'attente' && x.a === 'achille.nd@exemple.test');
    assert.equal(a.length, 1, 'retenu, à valider');
    assert.equal((await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && (o.payload.to || []).some(x => x.email === 'achille.nd@exemple.test')).length, 0, 'rien de parti avant « Envoyer »');
    assert.equal((await call('/api/admin/envois-a-valider/envoyer', { method: 'POST', body: { ids: a.map(x => x.id) } })).status, 200);
    const mails = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && (o.payload.to || []).some(x => x.email === 'achille.nd@exemple.test'));
    assert.equal(mails.length, 1);
    const t = await app.locals.store.get('tickets/' + tid);
    assert.doesNotMatch(t.raison || '', /invités pour/);
  } finally { srv.close(); }
});

test('opportunités prises par erreur au nom de « l’IA (adresse retrouvée) » : rendues à Nouvelles opportunités au redémarrage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-rp-'));
  const { createApp } = require('../server/index');
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  let app = await createApp({ env, noTimers: true, log });
  const st = app.locals.store;
  await st.set('demandes/dA', { id: 'dA', ref: 'R-2026-0900', type: 'devis', statut: 'devis_envoye', commercial: 'l’IA (adresse retrouvée)', priseEnCharge: { at: '2026-12-17T04:50:00Z', par: 'l’IA (adresse retrouvée)', quoi: 'étape : devis_envoye' } });
  await st.set('demandes/dB', { id: 'dB', ref: 'R-2026-0901', type: 'devis', statut: 'devis_envoye', commercial: 'Romain GOUJON', priseEnCharge: { at: '2026-12-17T04:50:00Z', par: 'Romain GOUJON' } });
  await st.set('tickets/tA', { id: 'tA', numero: 1192, responsable: 'Jean-Luc (demandé, envoyé par l’IA)', suiviOpp: 'Jean-Luc (demandé, envoyé par l’IA)', messages: [] });
  await st.delete('_migr/repriseIaPrise1'); await st.flush?.();
  app = await createApp({ env, noTimers: true, log });
  const a = await app.locals.store.get('demandes/dA'), b = await app.locals.store.get('demandes/dB'), t = await app.locals.store.get('tickets/tA');
  assert.ok(!a.priseEnCharge && !a.commercial);
  assert.equal(b.commercial, 'Romain GOUJON', 'une vraie prise en charge n’est pas touchée');
  assert.ok(b.priseEnCharge);
  assert.equal(t.responsable, '');
  assert.deepEqual((await app.locals.store.get('_migr/repriseIaPrise1')).rendues, ['R-2026-0900']);
});
