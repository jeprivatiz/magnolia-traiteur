'use strict';
/* 📨 Envoi des avis clients (Jean-Luc, 2026-12-23) : demande d'avis automatique après chaque prestation, server/envoi-avis.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const EA = require('../server/envoi-avis');

const bySlug = new Map([['plateau-x', { slug: 'plateau-x', rubrique: 'plateaux-repas' }], ['buffet', { slug: 'buffet', rubrique: 'saveurs-du-monde' }], ['serveur', { slug: 'serveur', rubrique: 'personnel' }], ['dj', { slug: 'dj', rubrique: 'musique-animations' }], ['nappe', { slug: 'nappe', rubrique: 'mobilier-a-la-location' }]]);
const L = (...slugs) => ({ lignes: [...slugs.map(p => ({ produit: p, designation: p, qte: 1, puCents: 100 })), { designation: 'Livraison et reprise', puCents: 100, qte: 1 }] });

test('l’e-mail suit ce que le client a eu', () => {
  const g = (...d) => EA.genreDe(d, { bySlug }).genre;
  assert.equal(g(L('plateau-x')), 'plateaux');
  assert.equal(g(L('lieu-loft')), 'lieu');
  assert.equal(g(L('lieu-loft'), L('buffet')), 'complet', 'lieu et traiteur sur deux devis');
  assert.equal(g(L('buffet', 'serveur')), 'complet');
  assert.equal(g(L('buffet')), 'livraison');
  assert.equal(g(L('nappe')), 'materiel');
  assert.equal(g(L('dj')), 'animation');
  assert.equal(g(L('serveur')), 'personnel');
  const pl = EA.email({ genre: 'plateaux', date: '2026-12-01' }, { prenom: 'Marie', lien: 'https://x/votre-avis/t' });
  assert.match(pl.html, /plateaux repas ont été livrés le mardi 1er décembre/);
  for (const n of [1, 2, 3, 4, 5]) assert.ok(pl.html.includes(`https://x/votre-avis/t?note=${n}`));
});

test('demande sur mesure : le mot de l’événement, et une question seulement sur ce qui a été commandé', () => {
  const t = (genre, evenement, o = {}) => EA.textesDe({ genre, evenement, date: '2026-12-28', ...o });
  const m = t('lieu', 'Mariage', { lieu: 'Loft' });
  assert.equal(m.sujet, 'comment s’est passé votre mariage ?');
  assert.equal(m.question, 'Votre mariage s’est-il bien passé ? Le lieu et l’accueil vous ont-ils plu ?');
  assert.doesNotMatch(JSON.stringify(m), /repas|traiteur|régal/, 'lieu seul : rien sur le repas');
  assert.match(t('livraison', 'Anniversaire').question, /^Votre anniversaire s’est-il bien passé \? Le repas vous a-t-il plu, et la livraison/);
  assert.match(t('livraison', 'Fiançailles').sujet, /se sont passées vos fiançailles/); assert.match(t('livraison', 'Communion').question, /s’est-elle bien passée/);
  assert.match(t('complet', 'Anniversaire de mariage', { parts: { lieu: true, personnel: true } }).question, /votre anniversaire de mariage s’est-il.*Le lieu et le service vous ont-ils plu \?$/i);
  assert.match(t('complet', 'PACS', { parts: { lieu: true, repas: true, personnel: true, animation: true } }).question, /Le lieu, le repas, le service et l’animation vous ont-ils plu/);
  for (const e of ['', 'Autre', 'Associatif']) { const x = t('livraison', e); assert.equal(x.sujet, 'comment s’est passée votre commande ?'); assert.doesNotMatch(x.question, /événement/); }
  assert.match(t('complet', 'Mariage', { parts: {} }).question, /^Votre mariage s’est-il bien passé \?$/, 'commande inconnue : rien de supposé');
  for (const g of Object.keys(EA.GENRES)) { const x = JSON.stringify(t(g, 'Funérailles')); assert.doesNotMatch(x, /funérailles|bien passé \?|plaisir|animé|régal/i, g); }
  assert.match(t('plateaux', 'Entreprise').question, /à l’heure/);
});

test('bon de 10 % : valable 3 mois, jamais plus', () => {
  const f = j => EA.finBon(Date.parse(j + 'T10:00:00Z'));
  assert.equal(f('2026-12-26'), '2027-03-26');
  assert.equal(f('2026-11-30'), '2027-02-28');
  assert.equal(f('2027-01-31'), '2027-04-30');
});

test('prestations : signées seulement, une ligne par client et par date', () => {
  const dv = (id, o = {}) => ({ id, clientId: 'c1', statut: 'accepte', evenement: { date: '2026-12-24', type: 'Mariage' }, lignes: [], ...o });
  const p = o => EA.prestations({ bySlug, ...o });
  assert.equal(p({ devis: [dv('a'), dv('b')] }).length, 1);
  assert.deepEqual(p({ devis: [dv('a'), dv('b')] })[0].devisIds, ['a', 'b']);
  assert.equal(p({ devis: [dv('a', { statut: 'envoye' })] }).length, 0);
  assert.equal(p({ devis: [dv('a', { statut: 'refuse' })] }).length, 0);
  const D = o => ({ devis: [dv('a', { demandeId: 'm' })], demandes: [{ id: 'm', ...o }] });
  assert.equal(p(D({ statut: 'refuse' })).length, 0, 'annulé après signature');
  assert.equal(p(D({ statut: 'accord', archive: { par: 'Liam' } })).length, 0, 'archivé à la main');
  assert.equal(p(D({ statut: 'accord', archive: { auto: 'date' } })).length, 1, 'archivé tout seul le lendemain');
  assert.equal(p({ devis: [dv('a', { demandeId: 'm' }), dv('b', { demandeId: 'm', statut: 'envoye' })], demandes: [{ id: 'm', statut: 'reserve' }] })[0].devisIds.length, 1, 'l’autre proposition, non signée, ne compte pas');
  const F = require('../server/diffusion').feries;
  assert.equal(EA.jourEnvoi('2026-12-24', F), '2026-12-26', 'Noël sauté');
  assert.equal(EA.jourEnvoi('2026-12-19', F), '2026-12-21', 'dimanche sauté');
});

test('un problème dans un avis très bien noté est repéré, même sans IA', () => {
  for (const t of ['Très bon mais il manquait deux plateaux', 'Super, juste une heure de retard', 'Erreur sur la facture']) assert.ok(EA.sembleSouci(t), t);
  for (const t of ['Parfait, aucun problème !', 'Livré sans retard, délicieux', 'Tout était parfait, merci à Stéphanie']) assert.ok(!EA.sembleSouci(t), t);
  assert.equal(EA.nomPublic('claire dupont'), 'Claire D.');
});

test('parcours complet : envoi, avis positif publié, avis négatif à rappeler, archive', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const mails = [], sms = [];
  let evts = null, journal = null;
  const brevo = { live: false, async evenements(m) { return evts && (evts[m] || []); }, async sendEmail(m) { mails.push(m); if (journal) await journal.set('_outbox/o' + mails.length + Math.random(), { kind: 'email', at: new Date(Date.now() + mails.length).toISOString(), payload: { to: [{ email: m.to }], subject: m.subject, htmlContent: m.html }, result: 'test' }); return { test: true }; }, async sendSms(m) { sms.push(m); return { test: true }; } };
  let ia = '{"rappeler": false, "raison": ""}';
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, iaAsk: async () => ia, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', SITE_URL: 'https://site.test', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const store = journal = app.locals.store, AV = app.locals.envoiAvis;
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const J = 864e5, jour = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const now = Date.now(), hier = jour(now - J);
  const attendre = async (id, st) => { for (let i = 0; i < 60; i++) { const d = await store.get('demandesAvis/' + id); if (d?.statut === st) return d; await new Promise(r => setTimeout(r, 25)); } assert.fail(`${id} : ${st} attendu, ${(await store.get('demandesAvis/' + id))?.statut}`); };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const cl = (id, o = {}) => store.set('clients/' + id, { id, nom: 'Claire DUPONT', email: id + '@client.test', tel: '06 11 22 33 44', ...o });
    const dv = (id, c, date) => store.set('devis/' + id, { id, numero: 'D-' + id, clientId: c, statut: 'accepte', createdAt: new Date(now).toISOString(), evenement: { date, type: 'Mariage' }, lignes: [{ designation: 'Buffet', qte: 1, puCents: 1000 }] });
    await cl('c1'); await cl('c2'); await cl('c3', { email: '' }); await cl('c4', { desinscrit: { email: true } }); await cl('c5'); await cl('c6');
    await dv('v1', 'c1', hier); await dv('v1b', 'c1', hier); await dv('v2', 'c2', hier); await dv('v3', 'c3', hier); await dv('v4', 'c4', hier);
    await dv('v5', 'c5', jour(now - 40 * J)); await dv('v6', 'c6', jour(now + 2 * J));

    /* mise en route : seuls les événements à partir d'aujourd'hui comptent, donc rien ne part pour le passé */
    mails.length = 0;
    assert.equal((await AV.tour(now, { forcer: true })).envoyes, 0);
    assert.equal((await AV.reglages()).depuis, jour(now));
    await store.set(EA.REGL, { actif: false, depuis: jour(now - 60 * J) });
    assert.equal((await AV.tour(now, { forcer: true })).envoyes, 0, 'arrêté');
    await store.set(EA.REGL, { actif: true, depuis: jour(now - 60 * J) });
    assert.equal((await AV.tour(now, { forcer: true })).envoyes, 2, 'un e-mail par client ; ni sans e-mail, ni désinscrit, ni trop ancien, ni à venir');
    assert.equal((await AV.tour(now, { forcer: true })).envoyes, 0, 'jamais deux fois');
    const m1 = mails.find(m => m.to === 'c1@client.test');
    assert.match(m1.subject, /^Claire, comment s’est passé votre mariage \?/);
    /* bon de 10 % offert dans le même e-mail, à tous, utilisable sur le site */
    const code = m1.html.match(/MAG-[A-Z0-9]{4}-[A-Z0-9]{4}/)[0];
    assert.match(m1.html, /10 % offerts/); assert.match(m1.html, /que vous laissiez un avis ou non/); assert.ok(m1.text.includes(code));
    const bon = (await call('/api/bons/' + code)).j.bon;
    assert.ok(JSON.stringify(await store.list('bons')).includes(`"fin":"${EA.finBon(now)}"`), 'valable 3 mois'); assert.match(m1.html, /valable 3 mois/); assert.match(m1.text, /valable 3 mois/);
    assert.equal(bon.sansMin, false, 'minimum de commande normal'); assert.doesNotMatch(await (await fetch(base + '/bon/' + code)).text(), /sans minimum/);
    const petite = await call('/api/demandes', { method: 'POST', body: { nom: 'Claire ESSAI', email: 'claire@example.test', tel: '06 11 22 33 44', evenement: 'Anniversaire', date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), invites: 2, cp: '91140', ville: 'Villebon-sur-Yvette', km: 10, bon: code, lignes: [{ slug: 'champagne-andre-diligent', qte: 1 }] } });
    assert.equal(petite.j.minimum, true, JSON.stringify(petite.j));
    assert.equal(bon.pct, 10); assert.equal(bon.mode, 'pct'); assert.equal(bon.tout, true);
    assert.equal((await store.list('bons')).length, 2, 'un bon par client');
    const lien = m => m.html.match(/https:\/\/site\.test(\/votre-avis\/[\w-]+)\?note=5/)[1];

    const T = (await call('/api/admin/actions/envoi-avis')).j;
    const id = c => `${c}_${hier}`;
    assert.equal(T.lignes.find(x => x.id === id('c1')).statut, 'envoye');
    assert.equal(T.lignes.find(x => x.clientId === 'c3').raison, 'Pas d’e-mail sur la fiche');
    assert.equal(T.lignes.find(x => x.clientId === 'c6').statut, 'prevu');
    assert.ok(!T.lignes.some(x => x.clientId === 'c5'));
    assert.ok(!JSON.stringify(T).includes(lien(m1).split('/').pop()), 'le lien du client ne sort pas dans le tableau');

    /* avis positif : publié tout seul */
    const u1 = lien(m1);
    assert.match((await call(u1 + '?note=5')).j, /value="5"[^>]* checked/);
    assert.equal((await call('/api' + u1, { method: 'POST', body: { note: 5, texte: '' } })).status, 400);
    assert.equal((await call('/api' + u1, { method: 'POST', body: { note: 5, texte: 'Un régal, merci à toute l’équipe !', auteur: 'Claire D.' } })).j.rappel, false);
    const p = await attendre(id('c1'), 'positif');
    assert.equal((await store.get('avis/' + p.avisId)).statut, 'visible');
    assert.match((await call('/temoignages')).j, /Un régal, merci à toute l’équipe/);
    assert.equal((await call('/api' + u1, { method: 'POST', body: { note: 1, texte: 'Je change' } })).j.deja, true);
    assert.match((await call(u1)).j, /Merci pour votre réponse/);

    /* réponse reçue : un SMS, et un numéro dans le menu jusqu'à ce que la page soit vue */
    for (let i = 0; i < 40 && !sms.length; i++) await new Promise(r => setTimeout(r, 25));
    assert.equal(sms.length, 1); assert.match(sms[0].content, /^Vous avez reçu un avis client : Claire DUPONT, 5\/5, positif et publié/);
    const compte = async () => (await call('/api/admin/actions/envoi-avis/compte')).j.n;
    assert.equal(await compte(), 1);
    assert.equal((await call('/api/admin/actions/envoi-avis')).j.lignes.find(x => x.id === id('c1')).nouveau, true);
    await call('/api/admin/actions/envoi-avis/lu', { method: 'POST', body: { ids: [id('c1'), 'inconnu'] } });
    assert.equal(await compte(), 0);
    /* relance à la main : pas le jour même de l'envoi, une fois par jour, même lien et même bon, jamais après une réponse */
    const relancer = c => call('/api/admin/actions/envoi-avis/relancer/' + id(c), { method: 'POST', body: {} });
    assert.equal((await relancer('c2')).status, 409, 'e-mail parti aujourd’hui');
    const dc2 = await store.get('demandesAvis/' + id('c2'));
    await store.set('demandesAvis/' + id('c2'), { ...dc2, envoyeLe: new Date(now - 2 * J).toISOString() });
    mails.length = 0;
    const deux = await Promise.all([relancer('c2'), relancer('c2')]);
    assert.deepEqual(deux.map(r => r.status).sort(), [200, 409], 'double clic : une seule relance');
    assert.equal(mails.length, 1); assert.match(mails[0].subject, /^Claire, votre avis compte pour nous/); assert.ok(mails[0].html.includes(dc2.token) && mails[0].html.includes(dc2.bon.code));
    assert.equal((await relancer('c2')).status, 409); assert.equal((await relancer('c1')).status, 409, 'a déjà répondu'); assert.equal((await relancer('zz')).status, 404);
    const lr = (await call('/api/admin/actions/envoi-avis')).j.lignes.find(x => x.id === id('c2'));
    assert.equal(lr.relances.length, 1); assert.ok(!('messageId' in lr));
    /* 👁 l'e-mail exact reçu par le client, première demande et relance, sans lien actif ni jeton */
    const ms = (await call('/api/admin/actions/envoi-avis/messages/' + id('c2'))).j.messages;
    assert.deepEqual(ms.map(m => m.objet.includes('votre avis compte')), [false, true]);
    assert.equal(ms[0].a, 'c2@client.test'); assert.match(ms[0].html, /10 % offerts/); assert.doesNotMatch(JSON.stringify(ms), /href=/); assert.ok(!JSON.stringify(ms).includes(dc2.token));
    assert.equal((await call('/api/admin/actions/envoi-avis/messages/zz')).status, 404);
    /* suivi Brevo : rattaché par numéro de message, ou par objet pour les envois d'avant */
    const tE = new Date(now + 6e4).toISOString();
    evts = { 'c2@client.test': [{ date: tE, event: 'delivered', messageId: 'm', subject: 'Claire, comment s’est passée votre commande ?' }, { date: tE, event: 'opened', messageId: 'm', subject: 'Claire, comment s’est passée votre commande ?' }, { date: tE, event: 'clicks', messageId: 'n', subject: 'Votre devis' }] };
    const sv = (await call('/api/admin/actions/envoi-avis/suivi')).j.suivi[id('c2')];
    assert.equal(sv.recuLe, tE); assert.equal(sv.ouvertLe, tE); assert.equal(sv.cliqueLe, ''); assert.equal(sv.refuse, '');
    await call('/api/admin/site', { method: 'PUT', body: { alertes: { emails: 'infos@magnoliatraiteur.fr', sms: '06 58 22 69 69, 06 00 00 00 02' } } }); sms.length = 0;

    /* 5 étoiles mais un problème raconté : pas publié, à rappeler, équipe prévenue */
    mails.length = 0; ia = '{"rappeler": true, "raison": "il manquait deux desserts"}';
    const u2 = lien((await (async () => { const d = await store.get('demandesAvis/' + id('c2')); return { html: `https://site.test/votre-avis/${d.token}?note=5` }; })()));
    await call('/api' + u2, { method: 'POST', body: { note: 5, texte: 'Très bon, mais il manquait deux desserts.' } });
    const n = await attendre(id('c2'), 'rappeler');
    assert.match(n.raison, /deux desserts/);
    assert.equal((await store.get('avis/' + n.avisId)).statut, 'attente');
    assert.doesNotMatch((await call('/temoignages')).j, /il manquait deux desserts/);
    for (let i = 0; i < 40 && !mails.length; i++) await new Promise(r => setTimeout(r, 25));
    assert.ok(mails.some(m => m.to === 'infos@magnoliatraiteur.fr' && /à rappeler/.test(m.subject) && /06 11 22 33 44/.test(m.html)));
    for (let i = 0; i < 40 && sms.length < 2; i++) await new Promise(r => setTimeout(r, 25));
    assert.equal(sms.length, 2, 'un seul SMS par numéro'); assert.match(sms[0].content, /^Vous avez reçu un avis client : .*5\/5, client à rappeler au 06 11 22 33 44/); assert.match(sms[1].content, /client à rappeler/); assert.equal(sms[1].to, '06 00 00 00 02');
    assert.equal(await compte(), 1);
    /* client rappelé : l'avis négatif est publié à son tour ; sauf s'il contient des coordonnées */
    const rappele = fait => call(`/api/admin/actions/envoi-avis/rappele/${id('c2')}`, { method: 'POST', body: { fait } });
    assert.equal((await rappele(true)).j.publie, true);
    assert.match((await call('/temoignages')).j, /il manquait deux desserts/);
    await rappele(false);
    assert.doesNotMatch((await call('/temoignages')).j, /il manquait deux desserts/);
    const av2 = await store.get('avis/' + n.avisId);
    await store.set('avis/' + n.avisId, { ...av2, texte: 'Déçu, appelez-moi au 06 11 22 33 44' });
    assert.equal((await rappele(true)).j.publie, false);
    assert.equal((await store.get('avis/' + n.avisId)).statut, 'attente');

    /* archiver une prestation à venir : rien ne partira ; effacer : la ligne disparaît et rien n'est redemandé */
    const lot = (action, ids) => call('/api/admin/actions/envoi-avis/lot', { method: 'POST', body: { action, ids } });
    const id6 = `c6_${jour(now + 2 * J)}`;
    assert.equal((await lot('archiver', [id6])).j.n, 1);
    assert.equal((await AV.tour(now + 3 * J, { forcer: true })).envoyes, 0);
    await lot('desarchiver', [id6]);
    assert.equal((await AV.tour(now + 3 * J, { forcer: true })).envoyes, 1);
    /* « Ne pas demander d'avis » sur une ligne à venir (15 jours) : rien ne part, le devis ne bouge pas, on peut remettre */
    await cl('c7'); await dv('v7', 'c7', jour(now + 14 * J)); await cl('c8'); await dv('v8', 'c8', jour(now + 20 * J));
    const id7 = `c7_${jour(now + 14 * J)}`, ligne = async i => (await call('/api/admin/actions/envoi-avis')).j.lignes.find(x => x.id === i);
    assert.equal((await ligne(id7)).statut, 'prevu');
    assert.equal((await ligne(id7)).loin, false); assert.equal((await ligne(`c8_${jour(now + 20 * J)}`)).loin, true, 'au-delà de 15 jours : « Plus tard »');
    const devisAvant = JSON.stringify(await store.get('devis/v7'));
    assert.equal((await lot('retirer', [id7])).j.n, 1);
    assert.equal((await ligne(id7)).statut, 'stop'); assert.ok(!(await ligne(id7)).archive, 'reste visible');
    assert.equal((await AV.tour(now + 15 * J, { forcer: true })).liste.includes(id7), false);
    assert.equal(JSON.stringify(await store.get('devis/v7')), devisAvant);
    await lot('desarchiver', [id7]);
    assert.equal((await ligne(id7)).statut, 'prevu');
    assert.equal((await lot('retirer', [id('c2')])).j.n, 0, 'une demande déjà partie ne se retire pas');
    /* prestations encore dans Teamleader : export déposé, même tableau, jamais en double (noms et adresses inventés) */
    const T0 = ['Date acceptée', 'Client', 'Titre', 'Client: Rue', 'Client: Mobile', 'Client: E-mail', 'Phase', 'Contact', 'Adresse e-mail de contact', 'N°', 'Montant HT', '1  Lieu MAGNOLIA FOR EVENT', '3 Evènement', '5 Date', '99 OPTIONS'];
    const dans = n => jour(now + n * J), LTL = (num, client, date, o = {}) => ['2026-01-01', client, o.titre || 'TRAITEUR', o.rue || '', '0611223344', o.mail ?? num + '@tl.test', o.phase || 'Accepté', o.contact || '', o.mailContact || '', num, 100, o.lieu || '(*) LIEU DU CLIENT', 'BAPTEME', date, o.options || 'Buffet chinois -'];
    const fichier = [T0, LTL('1', 'Zoé MARTIN', dans(3)), LTL('2', 'ACME SAS', dans(30), { rue: 'rue X', contact: 'Léa PETIT', mailContact: 'lea@acme.test', lieu: 'Péniche Test -', options: 'REGISSEUR' }), LTL('3', 'Tom BRUN', dans(5), { mail: '' }), LTL('4', 'Ana ROUX', dans(-2)),
      LTL('5', 'Max NOIR', dans(9), { lieu: '(...) REPORTÉ / EN ATTENTE' }), LTL('6', 'Eva BLANC', dans(9), { titre: 'DEGUSTATION 4 PERS' }), LTL('7', 'Luc GRIS', dans(9), { phase: 'Refusé' }), LTL('8', 'Claire DUPONT', dans(14), { mail: 'C7@client.test' })];
    const csv = fichier.map(l => l.map(v => `"${v}"`).join(';')).join('\n');
    const deposer = async txt => { const fd = new FormData(); fd.append('fichier', new Blob([txt]), 'export.csv'); const r = await fetch(base + '/api/admin/actions/envoi-avis/teamleader', { method: 'POST', headers: { 'x-mg': '1', cookie }, body: fd }); return { status: r.status, j: await r.json() }; };
    const nbMails = mails.length, i1 = await deposer(csv);
    assert.equal(i1.j.ajoutees, 3); assert.deepEqual(i1.j.ecartes.map(x => x.nom), ['Tom BRUN', 'Ana ROUX', 'Max NOIR', 'Eva BLANC', 'Luc GRIS']);
    assert.equal((await deposer(csv)).j.majs, 3, 'même fichier : rien en double');
    assert.equal(mails.length, nbMails, 'l’import n’envoie rien');
    assert.equal((await ligne('tl-1')).statut, 'prevu'); assert.equal((await ligne('tl-2')).loin, true); assert.equal((await ligne('tl-2')).nom, 'Léa PETIT');
    assert.ok(!(await ligne('tl-8')) && (await ligne(id7)), 'déjà signé ici, même client et même date : une seule ligne');
    await lot('retirer', ['tl-1']); assert.ok(!(await AV.tour(now + 4 * J, { forcer: true })).liste.includes('tl-1'));
    await lot('desarchiver', ['tl-1']); assert.ok((await AV.tour(now + 4 * J, { forcer: true })).liste.includes('tl-1'));
    const mt = mails.find(m => m.to === '1@tl.test');
    assert.match(mt.subject, /^Zoé, comment/); assert.match(mt.html, /MAG-[A-Z0-9]{4}/); assert.match(mt.html, /Ne plus recevoir nos e-mails/);
    assert.ok((await AV.tour(now + 31 * J, { forcer: true })).liste.includes('tl-2'));
    assert.match(mails.find(m => m.to === 'lea@acme.test').html, /Péniche Test/);
    assert.equal((await deposer('a;b\n1;2')).status, 400);
    await lot('effacer', [id('c1')]);
    assert.ok(!(await call('/api/admin/actions/envoi-avis')).j.lignes.some(x => x.id === id('c1')));
    assert.equal((await AV.tour(now, { forcer: true })).envoyes, 0);
    assert.equal((await store.get('avis/' + p.avisId)).statut, 'visible', 'l’avis publié reste');
    assert.equal((await call('/api/admin/actions/envoi-avis/apercu/plateaux')).status, 200);
    assert.equal((await call('/votre-avis/nimportequoi-mais-assez-long')).status, 404);
    cookie = '';
    assert.equal((await call('/api/admin/actions/envoi-avis')).status, 401);
  } finally { srv.close(); }
});
