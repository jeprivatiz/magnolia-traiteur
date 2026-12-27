'use strict';
/* Offre promo › « Envoyer une offre » (Jean-Luc, 2026-12-27) : choix des clients, qui a déjà reçu, envoi par petits lots, pauses, historique. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ML = require('../server/mailing');

const MATIN = Date.parse('2027-01-12T10:00:00Z'); /* mardi */
const CLIENTS = [
  { id: 'c1', nom: 'Claire MARTIN', prenom: 'Claire', civilite: 'Mme', email: 'claire@ex.test', tel: '06 12 34 56 78' },
  { id: 'c2', nom: 'Paul DURAND', prenom: 'Paul', civilite: 'M.', email: 'paul@ex.test', tel: '01 69 00 00 00' },
  { id: 'c3', nom: 'ACME', societe: 'ACME', type: 'pro', email: 'contact@acme.test', tel: '06 22 22 22 22' },
  { id: 'c4', nom: 'Claire MARTIN', prenom: 'Claire', email: 'CLAIRE@ex.test' }, /* même adresse que c1 */
  { id: 'c5', nom: 'Stop MAIL', email: 'stop@ex.test', desinscrit: { email: true, sms: true } },
  { id: 'c6', nom: 'Stop DOUBLE', email: 'stop@ex.test' }, /* autre fiche de la même adresse désinscrite */
  { id: 'c7', nom: 'Ne PAS', email: 'non@ex.test', tel: '06 33 33 33 33', nePasContacter: true },
  { id: 'c8', nom: 'Inès SOW', prenom: 'Inès', email: 'ines@ex.test', tel: '07 11 22 33 44' }, /* aucune commande */
  { id: 'c9', nom: 'Futur CLIENT', email: 'futur@ex.test' },
];
const aff = (id, clientId, accepteLe, dateEvt, eur, evenement, lieu) => ({ id, clientId, statut: 'gagnee', accepteLe, dateEvt, montantHtCents: eur * 100, evenement, lieu });
const AFFAIRES = [
  aff('a1', 'c1', '2025-01-10', '2025-03-01', 500, 'Anniversaire', 'Lieu du client'), aff('a2', 'c1', '2024-06-01', '2024-07-01', 4000, 'Mariage', 'Villa Test'),
  aff('a3', 'c2', '2025-02-05', '2025-04-01', 2000, 'Cocktail corporate', 'Villa Test'), aff('a4', 'c3', '2025-01-20', '2025-02-01', 3000, "Événement d'entreprise", 'Lieu du client'),
  aff('a5', 'c4', '2025-01-11', '2025-02-01', 500, 'Anniversaire', 'Lieu du client'), aff('a6', 'c5', '2025-01-12', '2025-02-01', 500, 'Anniversaire', ''), aff('a7', 'c6', '2025-01-12', '2025-02-01', 500, 'Anniversaire', ''),
  aff('a8', 'c7', '2025-01-12', '2025-02-01', 500, 'Anniversaire', ''), aff('a9', 'c9', '2025-01-15', '2099-01-01', 900, 'Anniversaire', 'Lieu du client'),
];
const totaux = () => ({ htCents: 0, ttcCents: 0 });
const PERS = (clients = CLIENTS, x = {}) => ML.personnes({ clients, affaires: AFFAIRES, totaux, aujourdHui: '2027-01-12', ...x });
const choix = (b, envois = []) => { const P = PERS(); return ML.selection(P, ML.criteres(b), ML.dejaRecus(envois, new Map(P.map(p => [p.id, p]))), MATIN); };
const ids = (b, e) => choix(b, e).liste.map(x => x.p.id).sort();

test('choix des clients : mois, montant, événement, prestation, genre', () => {
  const jan = choix({ mois: ['2025-01'] });
  assert.deepEqual(jan.liste.map(x => x.p.id).sort(), ['c3', 'c4'], 'une adresse = un message ; désinscrits, ne pas contacter et dossier en cours écartés');
  assert.equal(jan.ecarte.enCours, 1);
  assert.deepEqual(ids({ mois: ['2025-02'], dateSur: 'jour' }), ['c2']);
  assert.deepEqual(ids({ mois: ['2025-02'], dateSur: 'evt' }), ['c3', 'c4'], 'date de l’événement');
  assert.deepEqual(ids({ min: '1 500', max: 2500 }), ['c2']);
  assert.deepEqual(ids({ mois: ['2025-01'], min: 3500 }), [], 'mois et montant doivent porter sur la même commande');
  assert.deepEqual(ids({ types: ['mariage'] }), ['c1']); assert.deepEqual(ids({ types: ['entreprise'] }), ['c2', 'c3']);
  assert.deepEqual(ids({ prestas: ['L'] }), ['c1', 'c2']); assert.deepEqual(ids({ genres: ['H'] }), ['c2']); assert.deepEqual(ids({ pro: 'pro' }), ['c3']);
  assert.deepEqual(ids({ base: 'sans' }), ['c8']); assert.deepEqual(ids({ base: 'sans', mois: ['2025-01'] }), []);
  assert.deepEqual(ids({ canal: 'sms' }), ['c1', 'c3'], 'un téléphone fixe ne reçoit pas de SMS'); assert.deepEqual(ids({ q: 'durand paul' }), ['c2']);
  assert.deepEqual(ids({ mois: ['2025-01'], enCours: true }), ['c3', 'c4', 'c9']);
});

test('déjà reçu : écarté par défaut, relance, délai, autre fiche de la même adresse', () => {
  const E = (at, x = {}) => [{ id: 'ml_premier1', live: true, etat: 'termine', at, dests: [{ id: 'c1', e: 'ok', at }, { id: 'c2', e: 'echec' }], ...x }];
  const vieux = E('2026-11-01T10:00:00Z');
  assert.deepEqual(ids({}, vieux), ['c2', 'c3'], 'c4 a la même adresse que c1 ; un échec n’est pas reçu');
  assert.deepEqual(ids({ recu: 'ml_premier1', canal: 'sms' }, vieux), ['c1'], 'relance par SMS');
  assert.deepEqual(ids({ recu: 'sauf_ml_premier1' }, vieux), ['c2', 'c3'], 'n’a pas reçu cette offre'); assert.deepEqual(ids({ recu: 'tous' }, vieux), ['c2', 'c3', 'c4'], 'nouvelle offre à tous, même déjà contactés');
  assert.deepEqual(ids({ recu: 'sauf_ml_autre123' }, vieux), ['c2', 'c3', 'c4'], 'a reçu une autre offre : gardé');
  assert.deepEqual(ids({ recu: 'deja' }, E('2027-01-10T10:00:00Z')), [], 'reçu il y a 2 jours');
  assert.deepEqual(ids({ recu: 'deja', repos: 0, canal: 'sms' }, E('2027-01-10T10:00:00Z')), ['c1']);
  assert.deepEqual(ids({ recu: 'tous' }, E('2026-11-01T10:00:00Z', { etat: 'en_cours', dests: [{ id: 'c3', e: 'attente' }] })), ['c2', 'c4'], 'déjà prévu dans un envoi en cours');
  assert.equal(ids({}, E('2026-11-01T10:00:00Z', { live: false })).length, 3, 'un essai sans Brevo ne compte pas');
});

test('ancien client, prospect, ou rien de retrouvé', () => {
  const demandes = [{ id: 'd1', clientId: 'c8', createdAt: '2026-10-01T09:00:00Z', evenement: { type: 'Anniversaire', date: '2026-11-01' } }, { id: 'd2', clientId: 'c2', createdAt: '2026-10-01T09:00:00Z' }];
  const P = PERS([...CLIENTS, { id: 'c10', nom: 'Vieux CONTACT', email: 'vieux@ex.test' }], { demandes }), f = b => ML.selection(P, ML.criteres(b), ML.dejaRecus([], new Map()), MATIN).liste.map(x => x.p.id).sort();
  assert.deepEqual(f({ base: 'prospects' }), ['c8'], 'une demande, aucune commande ; c2 a commandé'); assert.deepEqual(f({ base: 'sans' }), ['c10']);
  assert.deepEqual(f({ base: 'prospects', types: ['anniversaire'], mois: ['2026-10'] }), ['c8']); assert.deepEqual(f({ base: 'prospects', types: ['mariage'] }), []);
  assert.ok(!f({ base: 'commandes' }).includes('c8'));
});

test('rien n’est deviné', () => {
  assert.equal(ML.typeDe(''), 'inconnu'); assert.equal(ML.typeDe('Arbre de Noël'), 'entreprise'); assert.equal(ML.typeDe('Bar mitzva'), 'bapteme');
  assert.equal(ML.prestaAffaire({ lieu: '' }), 'inconnu');
  assert.equal(ML.prestaAffaire({ lieu: 'Villa', accepteLe: '2025-01-01', dateEvt: '2025-02-01' }, [{ date: '2025-01-15', oppTitre: 'Traiteur + salle' }]), 'TL');
  assert.equal(ML.prenomSur({ nom: 'CIC EST' }), ''); assert.equal(ML.prenomSur({ nom: 'Claire MARTIN' }), 'Claire');
});

test('44 000 fiches : choix rapide', () => {
  const clients = Array.from({ length: 44000 }, (_, i) => ({ id: 'x' + i, nom: 'Prénom NOM' + i, email: `p${i}@ex.test`, tel: '06' + String(10000000 + i) }));
  const affaires = Array.from({ length: 3000 }, (_, i) => aff('z' + i, 'x' + i, '2025-01-10', '2025-02-10', 1000, 'Anniversaire', ''));
  const t = Date.now(), P = PERS(clients, { affaires }), r = ML.selection(P, ML.criteres({ mois: ['2025-01'] }), ML.dejaRecus([], new Map()));
  assert.equal(r.liste.length, 3000); assert.ok(Date.now() - t < 8000, (Date.now() - t) + ' ms');
});

test('envoi de bout en bout, avec un faux Brevo', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const envoyes = []; let panne = '';
  const brevo = { live: true, sendEmail: async m => { if (panne) return { error: panne }; envoyes.push({ k: 'email', ...m }); return { messageId: 'x' }; }, sendSms: async m => { if (panne) return { error: panne }; envoyes.push({ k: 'sms', ...m }); return { reference: 'y' }; } };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', DB_HOST: '', SITE_URL: 'https://www.magnoliatraiteur.fr' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store, M = app.locals.mailing;
  t.after(() => new Promise(r => { srv.closeAllConnections?.(); srv.close(r); }));
  let cookie = '';
  const call = async (u, body) => { const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body && JSON.stringify(body) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; } return { status: r.status, j }; };
  const B = '/api/admin/promos/mailing';
  for (const c of CLIENTS) await store.set('clients/' + c.id, c);
  for (const a of AFFAIRES) await store.set('affaires/' + a.id, a);
  assert.notEqual((await call(B)).status, 200, 'réservé à l’équipe');
  assert.equal((await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
  const d = (await call(B)).j;
  assert.equal(d.chiffres.clients, 8); assert.equal(d.chiffres.grille.jour['2025-02'], 1); assert.equal(d.siteCourt, 'magnoliatraiteur.fr');
  const message = { email: { ...d.texte.email, corps: d.texte.email.corps.replace('{offre}', '') }, sms: { texte: d.texte.sms.texte.replace('{offre}', '') } };
  const sel = (await call(B + '/selection', { criteres: { canal: 'deux' }, message })).j;
  assert.equal(sel.nb, 4, 'Claire : e-mail sur une fiche, portable sur l’autre'); assert.equal(sel.email, 3); assert.equal(sel.sms, 2); assert.equal(sel.smsTotal.total, 2, JSON.stringify(sel.smsTotal));
  const ap = (await call(B + '/apercu', { message })).j;
  assert.match(ap.html, /Bonjour Alexandra/); assert.match(ap.html, /Se désinscrire/); assert.match(ap.sms.texte, /magnoliatraiteur\.fr/); assert.equal(ap.sms.sms, 1); assert.ok(!/\{\w+\}/.test(ap.objet + ap.html.replace(/<style[\s\S]*?<\/style>/g, '') + ap.sms.texte), 'plus aucune accolade');
  assert.equal((await call(B + '/envoyer', { criteres: { canal: 'deux' }, message, confirme: 99 })).status, 409);
  const go = await call(B + '/envoyer', { criteres: { canal: 'deux' }, message, confirme: 4, parJour: 50, nom: 'Découverte du site' });
  assert.equal(go.status, 200, JSON.stringify(go.j)); assert.equal(envoyes.length, 0);
  const id = go.j.id, regler = async f => { const E = await store.get('_mailings/' + id); f(E); await store.set('_mailings/' + id, E); }, etat = async () => (await store.get('_mailingsEtat/' + id));
  assert.equal(await M.tour(Date.parse('2027-01-12T03:00:00Z')), 0, 'rien la nuit');
  await regler(E => { E.parJour = 1; });
  assert.equal(await M.tour(MATIN), 2, 'un e-mail et un SMS : limite du jour'); assert.equal(await M.tour(MATIN + 6e4), 0);
  /* crédits épuisés : pause, rien n'est perdu */
  await regler(E => { E.parJour = 0; }); panne = 'Brevo 402 : not enough credits';
  assert.equal(await M.tour(MATIN + 12e4), 0); assert.equal((await etat()).statut, 'pause'); assert.match((await etat()).raison, /Crédits/);
  panne = ''; await M.tour(MATIN + 18e4); assert.equal(envoyes.length, 2, 'en pause : rien ne part');
  assert.equal((await call(`${B}/${id}/reprendre`, {})).status, 200);
  /* arrêt du serveur pendant un départ : jamais renvoyé ; désinscription entre-temps respectée */
  await regler(E => { const x = E.dests.find(y => y.s === 'attente'); x.s = 'envoi'; });
  const reste = (await store.get('_mailings/' + id)).dests.filter(x => x.e === 'attente'); assert.equal(reste.length, 2);
  const cl = await store.get('clients/' + reste[0].id); await store.set('clients/' + reste[0].id, { ...cl, desinscrit: { email: true } });
  assert.equal(await M.tour(MATIN + 24e4), 1); assert.equal((await etat()).statut, 'termine');
  assert.equal(envoyes.length, 3); assert.equal(new Set(envoyes.map(x => x.k + String(x.to).toLowerCase())).size, 3, 'jamais deux fois');
  /* sans choix : Magnolia Traiteur et infos@, jamais la personne connectée */
  for (const m of envoyes.filter(x => x.k === 'email')) { assert.match(m.html, /L’équipe Magnolia Traiteur/); assert.ok(!/Liam/i.test(m.html)); assert.equal(m.replyTo, 'infos@magnoliatraiteur.fr'); assert.ok(!m.fromName); }
  for (const m of envoyes.filter(x => x.k === 'email')) { assert.ok(m.headers['List-Unsubscribe']); assert.match(m.html, /utm_campaign=ml_/); }
  for (const m of envoyes.filter(x => x.k === 'sms')) assert.match(m.content, /STOP au/);
  /* grille et liste : qui a déjà reçu quoi */
  const g = (await call(B)).j.chiffres; assert.equal(g.grille.jour['2025-02'], 1); assert.equal(Object.values(g.recus.jour).reduce((a, b) => a + b, 0) > 0, true); assert.ok(g.dejaRecu >= 2);
  const li = (await call(B + '/selection', { criteres: { canal: 'deux', recu: 'tous', repos: 0 }, message })).j.lignes.find(x => x.recus); assert.equal(li.offresRecues[0].nom, 'Découverte du site'); assert.ok(li.offresRecues[0].canaux.length);
  /* suivi, historique du client, relance */
  const L = (await call(B + '/envois')).j; assert.equal(L[0].etat, 'termine'); assert.equal(L[0].email.ok, 2); assert.equal(L[0].email.saute, 1); assert.equal(L[0].sms.ok, 2);
  const paul = envoyes.some(x => x.to === 'paul@ex.test') ? 'c2' : 'c3';
  assert.ok((await call('/api/admin/actions/historique-client/' + paul)).j.events.some(e => /Offre envoyée par e-mail : Découverte du site/.test(e.titre)));
  assert.equal((await call(B + '/selection', { criteres: { canal: 'sms', recu: id, repos: 0, base: 'tous' }, message })).j.nb, 2);
  assert.equal((await call(`${B}/${id}/pause`, {})).status, 400, 'déjà fini');
});

test('remise choisie : contrôles et texte', () => {
  const f = b => ML.lireRemise(b, '2027-01-12');
  assert.equal(f({ type: 'pct', valeur: '12,5', fin: '2027-02-01' }).offre.valeur, 12.5); assert.equal(f({ type: 'eur', valeur: '75 €', min: '750', fin: '2027-07-01' }).offre.jusquau, '2027-07-01T21:59:59.000Z');
  assert.match(f({ type: 'pct', valeur: 60, fin: '2027-02-01' }).erreur, /50 %/); assert.match(f({ type: 'eur', valeur: 50, fin: '2027-02-01' }).erreur, /minimum/);
  assert.match(f({ type: 'pct', valeur: 10, fin: '2027-01-12' }).erreur, /demain/); assert.match(f({ type: 'pct', valeur: 0, fin: '2027-02-01' }).erreur, /pourcentage/); assert.deepEqual(f(null), { offre: null, erreur: '' });
  assert.equal(ML.remiseTexte({ type: 'eur', valeur: 5000, minCents: 150000 }), '50 € offerts dès 1 500 € de commande'); assert.equal(ML.remiseTexte({ type: 'pct', valeur: 15, minCents: 0 }), '15 % de remise sur votre commande'); assert.equal(ML.remiseTexte({ type: 'pct', valeur: 15, minCents: 0 }, true), '15 % de remise');
});

test('remise réservée aux destinataires, appliquée sur la demande et le devis', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), { createApp } = require('../server/index'), envoyes = [];
  const brevo = { live: true, sendEmail: async m => { envoyes.push({ k: 'email', ...m }); return { messageId: 'x' }; }, sendSms: async m => { envoyes.push({ k: 'sms', ...m }); return { reference: 'y' }; } };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', DB_HOST: '', SITE_URL: 'https://www.magnoliatraiteur.fr' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store, M = app.locals.mailing;
  t.after(() => new Promise(r => { srv.closeAllConnections?.(); srv.close(r); }));
  let cookie = '';
  const call = async (u, body) => { const r = await fetch(base + u, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body && JSON.stringify(body) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; } return { status: r.status, j, lieu: r.headers.get('location') }; };
  const B = '/api/admin/promos/mailing', fin = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  for (const c of CLIENTS) await store.set('clients/' + c.id, c);
  for (const a of AFFAIRES) await store.set('affaires/' + a.id, a);
  await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
  const T = (await call(B)).j.texte, message = { email: { ...T.email, objet: T.remise.objet, titre: T.remise.titre, corps: T.email.corps.replace('{offre}', T.remise.email), bouton: { texte: 'OK', lien: '/boutique' } }, sms: { texte: T.remise.sms } };
  const criteres = { canal: 'deux', q: 'acme' }, remise = { type: 'eur', valeur: '50', min: '500', fin };
  const env = x => call(B + '/envoyer', { criteres, message, confirme: 1, ...x });
  assert.match((await env({})).j.error, /choisissez-la/, 'texte avec {remise} sans remise choisie');
  assert.match((await env({ remise: { ...remise, min: '' } })).j.error, /minimum/);
  assert.match((await env({ remise, message: { ...message, email: { ...message.email, bouton: null } } })).j.error, /bouton/);
  const ap = (await call(B + '/apercu', { message, remise })).j;
  assert.match(ap.html, /50 € offerts dès 500 € de commande/); assert.match(ap.sms.texte, /www\.magnoliatraiteur\.fr\/a\/AM/); assert.equal(ap.sms.sms, 1, ap.sms.car + ' caractères : ' + ap.sms.texte); assert.ok(!/\{(remise|date_fin|site)\}/.test(ap.html + ap.objet + ap.sms.texte));
  /* de la part d'un commercial : son nom, son portable, ses réponses ; une adresse inconnue est ignorée */
  await store.set('_users/u_romain01', { email: 'romain@ex.test', name: 'Romain GOUJON', prenom: 'Romain', nomFamille: 'GOUJON', portable: '06 99 88 77 66', role: 'collab' });
  assert.ok((await call(B)).j.expediteurs.equipe.some(x => x.nom === 'Romain GOUJON' && x.email === 'romain@ex.test'));
  assert.match((await call(B + '/apercu', { message, remise, de: 'u_romain01' })).j.html, /Romain GOUJON[\s\S]*06 99 88 77 66/); assert.ok(!/Liam/i.test(ap.html));
  await call(B + '/essai', { criteres: { canal: 'email' }, message, remise, email: 'moi@ex.test', de: 'u_romain01', repondre: 'pirate@ex.test' }); assert.equal(envoyes.at(-1).replyTo, 'infos@magnoliatraiteur.fr'); envoyes.length = 0;
  const go = await env({ remise, de: 'u_romain01', repondre: 'romain@ex.test' }); assert.equal(go.status, 200, JSON.stringify(go.j));
  assert.ok(await M.tour(Date.parse(new Date().toISOString().slice(0, 10) + 'T10:00:00Z')) >= 1);
  assert.equal(envoyes[0].fromName, 'Romain de Magnolia Traiteur'); assert.equal(envoyes[0].replyTo, 'romain@ex.test'); assert.match(envoyes[0].html, /Romain GOUJON/);
  const mail = envoyes.find(x => x.k === 'email'), code = /offre=(AM[\w-]+)/.exec(mail.html)[1];
  assert.equal(code.length, 20); assert.equal((await call('/a/' + code)).lieu, '/?offre=' + code);
  const rep = (await call('/api/paniers/reprise/' + code)).j; assert.equal(rep.offre.valeur, 5000); assert.equal(rep.offre.mailing, true); assert.equal(rep.contact.email, 'contact@acme.test');
  assert.equal((await call('/api/paniers/reprise/' + code.slice(0, -1) + (code.endsWith('a') ? 'b' : 'a'))).status, 404, 'code deviné refusé');
  /* demande par le lien : 50 € en moins dès 500 €, rien en dessous ; une seule commande signée */
  const c = await app.locals.catalogue.get(), p = c.produits.find(x => x.prixCents > 0 && x.prixCents < 3000 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length && x.rubrique !== 'personnel' && (x.min || 1) * x.prixCents < 40000);
  const demande = async (qte, email) => { const r = await call('/api/demandes', { nom: 'Test ACME', email, tel: '06 22 22 22 22', evenement: 'Anniversaire', date: new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), invites: 40, cp: '75011', ville: 'Paris', adresse: '1 rue X', km: 20, reprise: code, lignes: [{ slug: p.slug, qte }] }); assert.equal(r.status, 200, JSON.stringify(r.j)); return (await store.list('demandes')).map(x => x.data).find(x => x.contact.email === email); };
  const grand = await demande(Math.ceil(60000 / p.prixCents), 'contact@acme.test');
  assert.match(grand.relance.panierId, /^ml:ml_/); assert.match(JSON.stringify(grand), /Offre personnelle : 50 € offerts/);
  const dv = (await store.list('devis')).map(x => x.data).find(x => x.demandeId === grand.id); assert.ok(dv, 'devis créé'); assert.match(JSON.stringify(dv.lignes), /Offre personnelle : 50 € offerts/);
  assert.equal((await demande(Math.floor(45000 / p.prixCents), 'petit@ex.test')).relance, undefined, 'sous le minimum');
  await store.set('devis/' + dv.id, { ...dv, statut: 'accepte' }); assert.equal(await M.offreValable(code), null, 'déjà utilisée');
  assert.equal(await M.offreValable(code, Date.now() + 40 * 864e5), null, 'date passée');
});
