'use strict';
/* Boîte mail : seuls les e-mails à traiter restent visibles, le reste s'archive tout seul ; bouton « Passer en opportunité en cours »
   (Jean-Luc, 2026-12-24). Jamais de doublon, rien n'est envoyé, un client qui attend quelque chose ne disparaît jamais. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const BM = require('../server/boite-mail');

const ent = (de, texte, extra = {}) => ({ id: 'm' + Math.random().toString(36).slice(2, 8), at: new Date().toISOString(), sens: 'entrant', de: { nom: de.split('@')[0], email: de }, a: ['infos@magnoliatraiteur.fr'], texte, ...extra });

test('une personne qui attend quelque chose est reconnue, un renoncement ou un merci non', () => {
  const s = t => BM.attendSuite({ sens: 'entrant', texte: t });
  assert.ok(s('Bonjour, pouvez-vous me rappeler demain ?'));
  assert.ok(s('Je valide le devis, je fais le virement ce soir.'));
  assert.ok(s('Nous annulons le DJ, mais peut-on ajouter un dessert ?'), 'une question compte toujours');
  assert.ok(s('Je souhaite donner suite à votre devis.'));
  assert.ok(!s('Merci pour votre devis, je reviendrai vers vous en janvier.\n\nLe mer. 23 déc. 2026 à 09:13, Magnolia Traiteur\n<x@y.fr> a écrit :\n> Avez-vous pu consulter votre devis ?'), 'la question citée est la nôtre');
  assert.ok(!s('Malheureusement notre client désire annuler sa demande de devis.'));
  assert.ok(!s('Nous avons décidé de ne pas faire appel à un traiteur.'));
});

test('boîte mail : la liste = le compteur, rangement automatique, passage en opportunité en cours', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const st = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port + '/api/admin';
  let cookie = '';
  const call = async (u, body) => {
    const r = await fetch(/^http/.test(u) ? u : base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, j: await r.json().catch(() => null) };
  };
  let n = 500;
  const t = (id, o, ...messages) => st.set('tickets/' + id, { id, numero: ++n, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), statut: 'nouveau', sujet: id, suspens: false, nonLu: true, de: messages[0].de, ia: { analyse: { client: {} } }, ...o, messages });
  const lire = id => st.get('tickets/' + id);
  try {
    await call('http://127.0.0.1:' + srv.address().port + '/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await st.set('_users/u_com', { email: 'com@magnolia.test', name: 'Camille TESTEUR', role: 'collab' });
    const cli = 'client@exemple.test';

    await t('alerte', { categorie: 'notification', statut: 'cloture' }, ent('no-reply@service.test', 'Nouvelle connexion à votre compte'));
    await t('abandon', { categorie: 'notification', statut: 'cloture', portail: 'ABC salles' }, ent('contact@portail.test', 'Abandon de la demande'));
    await t('modele', { categorie: 'autre', suspens: true }, ent('support@service.test', 'Model deprecation notice', { liste: true }));
    await t('impaye', { categorie: 'autre', suspens: true }, ent('billing@service.test', 'Your payment failed, your service will be suspended', { liste: true }));
    await t('copie', { categorie: 'autre', suspens: true }, ent('camille@ailleurs.test', 'Nous vous remercions pour votre demande', { de: { nom: 'Camille Testeur', email: 'camille@ailleurs.test' }, a: [cli] }));
    await t('fil', { categorie: 'reponse', suspens: true }, ent('camille@ailleurs.test', 'Voici notre devis', { de: { nom: 'Camille Testeur', email: 'camille@ailleurs.test' }, a: [cli] }), ent(cli, 'Votre devis me convient, je souhaiterais un rendez-vous', { a: ['camille@ailleurs.test'] }));
    await t('vrai', { categorie: 'question', suspens: true }, ent('vrai@exemple.test', 'Faites-vous des repas sans gluten ?'));
    await t('rate', { categorie: 'reponse' }, ent('rate@exemple.test', 'Je valide le devis, merci de me rappeler'));
    await t('merci', { categorie: 'reponse', statut: 'en_cours' }, ent('merci@exemple.test', 'Merci beaucoup, à bientôt'));
    await t('confie', { categorie: 'fournisseur', statut: 'en_cours', responsable: 'Camille TESTEUR' }, ent('facture@exemple.test', 'Facture à régler'));
    await t('attente', { categorie: 'reponse', statut: 'attente' }, ent('att@exemple.test', 'Bonjour'));

    let L = (await call('/boite?seg=suspens&par=100')).j;
    assert.deepEqual(L.liste.map(x => x.id).sort(), ['fil', 'impaye', 'rate', 'vrai']);
    assert.equal(L.compteurs.suspens, L.total);
    assert.equal((await call('/boite/compte')).j.suspens, L.total, 'bulle du menu = liste');
    assert.deepEqual((await call('/boite?seg=archives&par=100')).j.liste.map(x => x.id).sort(), ['abandon', 'alerte', 'copie', 'merci', 'modele']);
    assert.deepEqual((await call('/boite?seg=en_cours')).j.liste.map(x => x.id), ['confie']);
    assert.deepEqual((await call('/boite?seg=attente')).j.liste.map(x => x.id), ['attente']);
    assert.equal((await lire('merci')).supprime, undefined);
    assert.equal((await lire('copie')).messages.at(-1).texte, BM.ARCHIVE_COPIE);
    assert.equal((await call('/boite?seg=tous&q=connexion')).j.total, 1, 'la recherche retrouve un archivé');

    /* sorti des archives à la main : il reste à traiter ; « traité » : il repart, et n'est pas rattrapé une 2e fois */
    await call('/boite/merci/action', { quoi: 'desarchiver' });
    assert.ok((await call('/boite?seg=suspens')).j.liste.some(x => x.id === 'merci'));
    await call('/boite/rate/action', { quoi: 'suspens', valeur: '' });
    L = (await call('/boite?seg=suspens')).j;
    assert.ok(!L.liste.some(x => x.id === 'rate')); assert.ok((await lire('rate')).archive);
    await call('/boite/rate/action', { quoi: 'statut', valeur: 'en_cours' });
    assert.ok((await call('/boite?seg=suspens')).j.liste.some(x => x.id === 'rate'), 'rouvert = à traiter');

    /* opportunité existante + devis fait depuis la fiche client, pas relié (l'alerte « Interne » porte l'e-mail dans son texte) */
    const jour = '2027-02-08', hier = new Date(Date.now() - 864e5).toISOString(), now = new Date().toISOString();
    await st.set('clients/c1', { id: 'c1', nom: 'Dina MODELE', email: 'dina@exemple.test' });
    await st.set('demandes/d1', { id: 'd1', ref: 'R-1', type: 'devis', statut: 'demande', clientId: 'c1', contact: { nom: 'Dina MODELE', email: 'dina@exemple.test' }, evenement: { date: jour }, lignes: [], createdAt: hier });
    await st.set('devis/v1', { id: 'v1', numero: 'D-1', clientId: 'c1', statut: 'envoye', envoyeLe: now, evenement: { date: jour }, lignes: [], createdAt: now });
    await st.set('devis/v2', { id: 'v2', numero: 'D-2', clientId: 'c1', statut: 'brouillon', evenement: { date: '2027-05-01' }, lignes: [], createdAt: now });
    await t('interne', { categorie: 'interne', suspens: true }, ent('infos@magnoliatraiteur.fr', 'Lieu introuvable. Client : Dina, dina@exemple.test'));
    const nbOut = (await st.list('_outbox')).length;
    let r = await call('/boite/interne/en-cours', {});
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.demandeId, 'd1'); assert.deepEqual(r.j.devisRelies, ['D-1']);
    let d = await st.get('demandes/d1');
    assert.equal(d.statut, 'devis_envoye'); assert.ok(d.priseEnCharge && d.commercial);
    assert.equal((await st.get('devis/v1')).demandeId, 'd1'); assert.equal((await st.get('devis/v2')).demandeId, undefined, 'autre date : pas relié');
    assert.ok((await lire('interne')).archive);
    r = await call('/boite/interne/en-cours', {}); assert.equal(r.j.deja, true);

    /* « ✉ E-mails du client » dans l'opportunité : archivés compris, sans nos alertes internes, sans rien marquer lu */
    await t('dina', { categorie: 'reponse', archive: true, oppId: 'd1' }, ent('dina@exemple.test', 'C’est au-dessus de mon budget'), { id: 's1', at: new Date(Date.now() + 1000).toISOString(), sens: 'sortant', type: 'reponse', par: 'Camille TESTEUR', texte: 'Quel est votre budget ?' });
    await t('efface', { categorie: 'reponse', supprime: true, oppId: 'd1' }, ent('dina@exemple.test', 'x'));
    r = await call('/boite/opportunite/d1');
    assert.deepEqual(r.j.emails.map(x => x.id), ['dina']);
    assert.equal(r.j.emails[0].archive, true); assert.equal(r.j.emails[0].nb, 2); assert.equal(r.j.emails[0].dernier.qui, 'Camille TESTEUR');
    assert.equal((await lire('dina')).nonLu, true); assert.deepEqual((await call('/boite/opportunite/inconnue')).j.emails, []);

    /* client sans opportunité : on demande, puis une seule est créée */
    const avant = (await st.list('demandes')).length;
    r = await call('/boite/vrai/en-cours', {}); assert.equal(r.j.aCreer, true); assert.equal((await st.list('demandes')).length, avant);
    r = await call('/boite/vrai/en-cours', { creer: true }); assert.equal(r.j.cree, true, JSON.stringify(r.j));
    d = await st.get('demandes/' + r.j.demandeId);
    assert.ok(d.priseEnCharge && d.clientId); assert.equal(d.contact.email, 'vrai@exemple.test');
    await call('/boite/vrai/en-cours', { creer: true });
    assert.equal((await st.list('demandes')).length, avant + 1, 'pas de doublon');
    assert.ok(!(await call('/boite?seg=suspens')).j.liste.some(x => x.id === 'vrai'));

    /* opportunité terminée : jamais rouverte en silence */
    await st.set('demandes/d3', { id: 'd3', ref: 'R-3', type: 'devis', statut: 'refuse', contact: { nom: 'Zed', email: 'zed@exemple.test' }, evenement: {}, createdAt: hier });
    await t('zed', { categorie: 'question', suspens: true }, ent('zed@exemple.test', 'Bonjour ?'));
    assert.equal((await call('/boite/zed/en-cours', {})).status, 409);
    assert.equal((await st.list('_outbox')).length, nbOut, 'rien envoyé');
  } finally { srv.close(); }
});

test('client répondu + propriétaire = opportunité en cours tout seul ; jamais de réponse à l\'adresse d\'un autre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const st = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port + '/api/admin';
  let cookie = '', n = 700;
  const call = async (u, body, form) => {
    const h = { 'x-mg': '1', cookie }; if (!form) h['content-type'] = 'application/json';
    const fd = form && new FormData(); if (form) for (const [k, v] of Object.entries(form)) fd.set(k, v);
    const r = await fetch(/^http/.test(u) ? u : base + u, { method: body || form ? 'POST' : 'GET', headers: h, body: form ? fd : body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, j: await r.json().catch(() => null) };
  };
  const t = (id, o, ...messages) => st.set('tickets/' + id, { id, numero: ++n, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), statut: 'nouveau', sujet: id, suspens: true, nonLu: true, de: messages[0].de, clientEmail: messages[0].de.email, ia: { analyse: { client: {} } }, ...o, messages });
  const lire = id => st.get('tickets/' + id), nbOpp = async () => (await st.list('demandes')).length;
  const rep = (id, a, o = {}) => call('/boite/' + id + '/message', null, { type: 'reponse', a, sujet: 'RE', texte: 'Bonjour, avec plaisir.', ...o });
  try {
    await call('http://127.0.0.1:' + srv.address().port + '/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await st.set('_users/u_com', { email: 'com@magnolia.test', name: 'Camille TESTEUR', role: 'collab' });
    await st.set('demandes/dB', { id: 'dB', ref: 'R-B', type: 'devis', statut: 'demande', contact: { nom: 'Bob MODELE', email: 'bob@exemple.test' }, evenement: {}, lignes: [], createdAt: new Date().toISOString() });
    await t('ada', { categorie: 'reponse', clientNom: 'Ada MODELE' }, ent('ada@exemple.test', 'Peut-on organiser une dégustation ?'));
    await t('fourn', { categorie: 'fournisseur' }, ent('fourn@exemple.test', 'Notre catalogue'));

    let avant = await nbOpp();
    assert.equal((await call('/boite/ada')).j.destinataire, 'ada@exemple.test');
    let r = await rep('ada', 'bob@exemple.test');
    assert.equal(r.status, 409); assert.equal(r.j.autreAdresse, true);
    assert.equal((await lire('ada')).messages.length, 1, 'rien n\'est parti'); assert.equal(await nbOpp(), avant);

    /* bonne adresse, propriétaire choisi en même temps : une opportunité à son nom, une seule */
    r = await rep('ada', 'ada@exemple.test', { responsable: 'Camille TESTEUR' });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.passe?.cree, true, JSON.stringify(r.j.passe));
    const d = await st.get('demandes/' + r.j.passe.demandeId);
    assert.equal(d.contact.email, 'ada@exemple.test'); assert.equal(d.commercial, 'Camille TESTEUR'); assert.ok(d.priseEnCharge);
    await rep('ada', 'ada@exemple.test'); await call('/boite/ada/action', { quoi: 'responsable', valeur: 'Camille TESTEUR' });
    assert.equal(await nbOpp(), avant + 1, 'pas de doublon');

    /* un fournisseur ne devient jamais une opportunité ; un propriétaire sans réponse non plus */
    r = await rep('fourn', 'fourn@exemple.test', { responsable: 'Camille TESTEUR' }); assert.equal(r.status, 200); assert.ok(!r.j.passe);
    await t('cleo', { categorie: 'question' }, ent('cleo@exemple.test', 'Bonjour ?'));
    r = await call('/boite/cleo/action', { quoi: 'responsable', valeur: 'Camille TESTEUR' }); assert.ok(!r.j.passe);
    assert.equal(await nbOpp(), avant + 1);
    /* confirmé à la main : ça part */
    r = await rep('cleo', 'secretariat@exemple.test', { confirme: '1' }); assert.equal(r.status, 200); assert.ok(r.j.passe);
    avant = await nbOpp();

    /* devis envoyé par l'équipe après le message du client = réponse ; avant, automatique, d'essai ou raté = reste à traiter */
    const H = h => new Date(Date.now() - h * 36e5).toISOString(), dv = (k, ...envois) => st.set('devis/v' + k, { id: 'v' + k, numero: 'D-' + k, demandeId: 'd' + k, statut: 'envoye', envoyeLe: H(9), evenement: {}, lignes: [], envois });
    const E = (h, o = {}) => ({ at: H(h), canaux: ['email'], par: 'Camille TESTEUR', ...o });
    for (const [k, ...envois] of [['ok', E(9), E(1)], ['avant', E(9)], ['auto', E(1, { ia: true })], ['essai', E(1, { essai: 'x@exemple.test' })], ['rate', E(1, { echec: true })]]) {
      await st.set('demandes/d' + k, { id: 'd' + k, ref: 'R-' + k, type: 'devis', statut: 'devis_envoye', contact: { nom: k, email: k + '@exemple.test' }, evenement: {}, lignes: [], createdAt: H(20) });
      await dv(k, ...envois);
      await t('dv' + k, { categorie: 'reponse', statut: 'en_cours', oppId: 'd' + k }, ent(k + '@exemple.test', 'Pouvez-vous refaire le devis ?', { at: H(5) }));
    }
    app.locals.boite.oublierIndex();
    let S = (await call('/boite?seg=suspens&par=100')).j.liste.map(x => x.id);
    assert.deepEqual(['dvok', 'dvavant', 'dvauto', 'dvessai', 'dvrate'].filter(x => S.includes(x)), ['dvavant', 'dvauto', 'dvessai', 'dvrate']);
    let k = await lire('dvok'); assert.ok(k.archive); assert.equal(k.statut, 'attente'); assert.match(k.messages.at(-1).texte, /Devis D-ok envoyé/);
    /* remis à traiter à la main : il y reste ; le client réécrit après l'envoi : visible */
    await call('/boite/dvok/action', { quoi: 'desarchiver' });
    assert.ok((await call('/boite?seg=suspens&par=100')).j.liste.some(x => x.id === 'dvok'));
    k = await lire('dvok'); await st.set('tickets/dvok', { ...k, raison: 'Le client a répondu : réponse à faire', messages: [...k.messages, ent('ok@exemple.test', 'Et le gluten ?')] });
    assert.ok((await call('/boite?seg=suspens&par=100')).j.liste.some(x => x.id === 'dvok'));
    for (const x of ['ok', 'avant', 'auto', 'essai', 'rate']) await call('/boite/dv' + x + '/action', { quoi: 'archiver' });
    avant = await nbOpp();

    /* reprise : réponse déjà partie chez Bob → revient à traiter, texte gardé, pas reliée au dossier de Bob, rien d'envoyé */
    await t('dan', { categorie: 'reponse', statut: 'attente', suspens: false, archive: true, responsable: 'Camille TESTEUR', clientNom: 'Dan MODELE' }, ent('dan@exemple.test', 'Je valide'), { id: 's1', at: new Date().toISOString(), sens: 'sortant', type: 'reponse', a: ['bob@exemple.test'], texte: 'Texte pour Dan', messageId: '<x1@test>' });
    const out = (await st.list('_outbox')).length;
    assert.deepEqual(await app.locals.boite.reprendreMauvaisesAdresses(), [(await lire('dan')).numero]);
    assert.deepEqual((await call('/boite?seg=suspens')).j.liste.map(x => x.id), ['dan']);
    r = (await call('/boite/dan')).j;
    assert.equal(r.aRenvoyer.texte, 'Texte pour Dan'); assert.equal(r.destinataire, 'dan@exemple.test'); assert.notEqual(r.opp?.id, 'dB'); assert.equal(r.repondu, false);
    assert.equal((await st.list('_outbox')).length, out); assert.equal(await nbOpp(), avant);
    r = await rep('dan', 'dan@exemple.test'); assert.equal(r.j.passe?.cree, true); assert.equal((await lire('dan')).aRenvoyer, null);
  } finally { srv.close(); }
});
