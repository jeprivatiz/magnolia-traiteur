'use strict';
/* « 📧 Ma boîte Gmail » reliée à Barbara : accord Google, jeton chiffré, chacun sa boîte, tri par l'IA, réponse après oui, opportunité. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../server/gmail');

const b64 = s => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

test('lecture d’un e-mail Gmail, citation coupée, MIME de réponse, chiffrement', () => {
  const m = G.lireMessage({ id: 'm1', threadId: 't1', internalDate: String(Date.parse('2026-12-11T09:00:00Z')), labelIds: ['INBOX', 'UNREAD'], snippet: 'Bonjour',
    payload: { headers: [{ name: 'From', value: '"Julie Martin" <Julie@exemple.fr>' }, { name: 'Subject', value: '=?UTF-8?B?' + Buffer.from('Devis réception').toString('base64') + '?=' }, { name: 'Message-ID', value: '<abc@exemple.fr>' }],
      mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: b64('Bonjour,\nUn buffet pour 40.\n\nLe lun. 8 déc. 2026, Paul a écrit :\n> ancien') } }] } }, 'moi@magnoliatraiteur.fr');
  assert.equal(m.de.email, 'julie@exemple.fr');
  assert.equal(m.sujet, 'Devis réception');
  assert.equal(m.nonLu, true);
  assert.ok(!/ancien/.test(m.texte), 'citation retirée');
  const raw = Buffer.from(G.mime({ de: 'moi@x.fr', a: 'julie@exemple.fr', sujet: 'Re: Devis réception', texte: 'Merci !', inReplyTo: '<abc@exemple.fr>' }).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
  assert.match(raw, /In-Reply-To: <abc@exemple\.fr>/);
  assert.match(raw, /Subject: =\?UTF-8\?B\?/);
  const c = G.chiffrer('1//jeton-secret', 's3cret');
  assert.ok(!c.includes('jeton-secret'));
  assert.equal(G.dechiffrer(c, 's3cret'), '1//jeton-secret');
  assert.equal(G.dechiffrer(c, 'autre'), '');
});

test('Ma boîte Gmail : relier, chacun sa boîte, tri IA, réponse, opportunité brouillon', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const envoyes = [], mails = [];
  let profil = 'chef@magnoliatraiteur.fr';
  const devisMail = { id: 'm-devis', threadId: 'th-1', internalDate: String(Date.now() - 36e5), labelIds: ['INBOX', 'UNREAD'], snippet: 'Bonjour, mariage 80 personnes',
    payload: { headers: [{ name: 'From', value: 'Julie Martin <julie@exemple.fr>' }, { name: 'To', value: profil }, { name: 'Subject', value: 'Demande de devis mariage' }, { name: 'Message-ID', value: '<d1@exemple.fr>' }], mimeType: 'text/plain', body: { data: b64('Bonjour, nous cherchons un traiteur pour notre mariage le 20 juin 2027, 80 personnes à Massy. Julie Martin 0611223344') } } };
  const pub = { id: 'm-pub', threadId: 'th-2', internalDate: String(Date.now() - 2 * 36e5), labelIds: ['INBOX'], snippet: 'Promo',
    payload: { headers: [{ name: 'From', value: 'Promo <news@boutique.fr>' }, { name: 'Subject', value: 'Soldes' }, { name: 'List-Unsubscribe', value: '<mailto:x>' }], mimeType: 'text/plain', body: { data: b64('Soldes !') } } };
  const copie = { id: 'm-copie', threadId: 'th-3', internalDate: String(Date.now() - 30 * 6e4), labelIds: ['INBOX', 'UNREAD'], snippet: 'Bonjour Romain',
    payload: { headers: [{ name: 'From', value: 'Paul Client <paul@client.fr>' }, { name: 'To', value: 'romain.magnoliatraiteur@gmail.com' }, { name: 'Subject', value: 'Devis cocktail 50 personnes' }, { name: 'X-Forwarded-For', value: 'romain.magnoliatraiteur@gmail.com chef@magnoliatraiteur.fr' }], mimeType: 'text/plain', body: { data: b64('Bonjour Romain, un cocktail pour 50 personnes le 3 mars ?') } } };
  const gmailFetch = async (url, o = {}) => {
    const u = String(url), rep = (j, st = 200) => ({ ok: st < 400, status: st, json: async () => j, text: async () => JSON.stringify(j) });
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      const p = new URLSearchParams(o.body);
      if (p.get('grant_type') === 'authorization_code') return rep({ access_token: 'acc-1', refresh_token: 'refresh-' + p.get('code'), expires_in: 3600, scope: G.SCOPES.join(' ') });
      return rep({ access_token: 'acc-2', expires_in: 3600 });
    }
    if (u.startsWith('https://oauth2.googleapis.com/revoke')) return rep({});
    if (u.endsWith('/users/me/profile')) return rep({ emailAddress: profil });
    if (u.includes('/users/me/messages/send')) { envoyes.push({ auth: o.headers.authorization, ...JSON.parse(o.body) }); return rep({ id: 'sent-1' }); }
    if (u.includes('in%3Asent')) return rep({ messages: [] });
    if (u.includes('/users/me/messages?')) return rep({ messages: [{ id: 'm-devis' }, { id: 'm-pub' }, { id: 'm-copie' }] });
    if (u.includes('/users/me/messages/m-devis')) return rep(devisMail);
    if (u.includes('/users/me/messages/m-pub')) return rep(pub);
    if (u.includes('/users/me/messages/m-copie')) return rep(copie);
    return rep({ error: { message: 'inconnu ' + u } }, 404);
  };
  let nIa = 0, scenario = null;
  const iaChat = async ({ messages }) => scenario(messages);
  const outil = (name, input) => { let n = 0; return msgs => (++n === 1 ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] } : (outil.vu = msgs[msgs.length - 1], { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Voilà.' }] })); };
  const iaAsk = async prompt => {
    nIa++;
    if (/Tu tries la boîte mail/.test(prompt)) return JSON.stringify({ categorie: 'devis', resume: 'Mariage 80 personnes le 20 juin 2027', aRepondre: true, client: { prenom: 'Julie', nom: 'Martin', email: 'julie@exemple.fr', tel: '0611223344' }, evenement: { type: 'Mariage', date: '2027-06-20', invites: 80, ville: 'Massy' }, lieu: '', prestations: 'buffet', notes: '' });
    if (/rédiges/.test(prompt)) return JSON.stringify({ texte: 'Bonjour Julie,\nMerci pour votre demande.' });
    return JSON.stringify({ articles: [] });
  };
  const brevo = { live: false, sendSms: async () => ({ ok: true }), sendEmail: async o => { mails.push(o); return { ok: true }; } };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'sec-123', SITE_URL: 'https://magnolia.test' }, iaAsk, iaChat, brevo, gmailFetch, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j, loc: r.headers.get('location') }; }; };
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const st = app.locals.store;
    let e = (await chef('/api/admin/gmail')).j;
    assert.equal(e.configure, true); assert.equal(e.relie, false);
    assert.equal(e.retour, 'https://magnolia.test/api/gmail/retour');
    const r = await chef('/api/admin/gmail/relier', { method: 'POST', body: {} });
    const u = new URL(r.j.url);
    assert.equal(u.searchParams.get('access_type'), 'offline');
    assert.match(u.searchParams.get('scope'), /gmail\.send/);
    const state = u.searchParams.get('state');
    /* retour de Google */
    const ret = await fetch(base + '/api/gmail/retour?code=abc&state=' + state, { redirect: 'manual' });
    assert.equal(ret.status, 302);
    assert.match(ret.headers.get('location'), /#\/gmail\?ok=1/);
    /* le même lien ne sert qu'une fois */
    assert.match((await fetch(base + '/api/gmail/retour?code=abc&state=' + state, { redirect: 'manual' })).headers.get('location'), /erreur=/);
    const uid = (await st.list('_users'))[0].id;
    const cpt = await st.get('_gmail/' + uid);
    assert.equal(cpt.email, 'chef@magnoliatraiteur.fr');
    assert.ok(!JSON.stringify(cpt).includes('refresh-abc'), 'jeton chiffré');
    /* relève + tri */
    const s = await chef('/api/admin/gmail/synchroniser', { method: 'POST', body: {} });
    assert.equal(s.status, 200, JSON.stringify(s.j));
    const l = (await chef('/api/admin/gmail/messages?filtre=a_traiter')).j.messages;
    assert.deepEqual(l.map(m => m.id), ['m-devis'], 'la pub n’est pas à traiter');
    assert.equal(l[0].categorie, 'devis');
    assert.equal(nIa, 2, 'la pub n’a pas coûté d’appel IA (la copie est lue pour le bilan)');
    /* copie d'un e-mail de Romain : jamais à traiter, bilan par collègue */
    const cp = (await chef('/api/admin/gmail/messages?filtre=copies')).j.messages;
    assert.deepEqual(cp.map(m => m.id), ['m-copie']);
    assert.equal(cp[0].copieNom, 'Romain');
    const bil = (await chef('/api/admin/gmail/bilan-equipe')).j.bilan;
    assert.equal(bil[0].personne, 'Romain'); assert.equal(bil[0].emailsDeClients, 1);
    assert.equal((await chef('/api/admin/gmail/messages/m-copie/demande', { method: 'POST', body: {} })).status, 400);
    /* le nom tapé dans « Copies de l'équipe » remplace le nom deviné */
    await chef('/api/admin/gmail/copies', { method: 'POST', body: { adresses: 'Romain GOUJON romain.magnoliatraiteur@gmail.com' } });
    assert.equal((await chef('/api/admin/gmail/bilan-equipe')).j.bilan[0].personne, 'Romain GOUJON');
    const resume = (await chef('/api/admin/gmail/resume')).j;
    assert.equal(resume.demandesDeDevisSansOpportunite.length, 1);
    /* un autre compte ne voit rien de cette boîte */
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'romain@magnolia.test', prenom: 'Romain', nomFamille: 'GOUJON', password: 'mot-de-passe-3-essai' } });
    const romain = session();
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'mot-de-passe-3-essai' } });
    assert.equal((await romain('/api/admin/gmail')).j.relie, false);
    assert.equal((await romain('/api/admin/gmail/messages')).j.messages.length, 0);
    assert.equal((await romain('/api/admin/gmail/messages/m-devis')).status, 404);
    assert.equal((await romain('/api/admin/gmail/messages/m-devis/repondre', { method: 'POST', body: { texte: 'x' } })).status, 404);
    /* proposition de réponse puis envoi depuis sa boîte, dans la conversation */
    const p = (await chef('/api/admin/gmail/messages/m-devis/ia-reponse', { method: 'POST', body: {} })).j;
    assert.match(p.texte, /Bonjour Julie/);
    /* Barbara coupée par le responsable : relève sans aucun appel à l'IA, pas de réponse IA (Jean-Luc 2026-12-16) */
    {
      await st.set('_barbaraAcces', { off: [uid] });
      const b = await st.get('_gmailBoite/' + uid), avant = JSON.stringify(b);
      b.messages.find(x => x.id === 'm-copie').analyse = { categorie: 'autre', plusTard: true };
      await st.set('_gmailBoite/' + uid, b);
      const n0 = nIa;
      assert.equal((await chef('/api/admin/gmail/synchroniser', { method: 'POST', body: {} })).status, 200);
      assert.equal(nIa, n0, 'aucun appel IA quand Barbara est coupée');
      assert.equal((await st.get('_gmailBoite/' + uid)).messages.find(x => x.id === 'm-copie').analyse.plusTard, true, 'trié plus tard');
      assert.equal((await chef('/api/admin/gmail/messages/m-devis/ia-reponse', { method: 'POST', body: {} })).status, 403);
      await st.set('_barbaraPerso', { off: [uid] }); await st.set('_barbaraAcces', { off: [] });
      assert.equal((await chef('/api/admin/gmail/messages/m-devis/ia-reponse', { method: 'POST', body: {} })).status, 403, 'éteinte par la personne : pareil');
      await st.set('_barbaraPerso', { off: [] });
      await st.set('_gmailBoite/' + uid, JSON.parse(avant));
    }
    const env1 = await chef('/api/admin/gmail/messages/m-devis/repondre', { method: 'POST', body: { texte: p.texte } });
    assert.equal(env1.status, 200, JSON.stringify(env1.j));
    assert.equal(envoyes.length, 1); assert.equal(envoyes[0].threadId, 'th-1');
    const raw = Buffer.from(envoyes[0].raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
    assert.match(raw, /To: julie@exemple\.fr/); assert.match(raw, /From: chef@magnoliatraiteur\.fr/); assert.match(raw, /In-Reply-To: <d1@exemple\.fr>/);
    assert.equal((await chef('/api/admin/gmail/messages?filtre=a_repondre')).j.messages.length, 0, 'répondu → plus à répondre');
    /* demande de devis → fiche + opportunité à son nom + devis brouillon, rien envoyé au client */
    const nMails = mails.length;
    const d = await chef('/api/admin/gmail/messages/m-devis/demande', { method: 'POST', body: {} });
    assert.equal(d.status, 200, JSON.stringify(d.j));
    assert.ok(d.j.demandeId);
    const dem = await st.get('demandes/' + d.j.demandeId);
    assert.equal(dem.priseEnCharge, true);
    assert.ok(dem.commercial, 'attribuée');
    assert.match(dem.source, /Gmail/);
    if (d.j.devisId) assert.notEqual((await st.get('devis/' + d.j.devisId)).statut, 'envoye');
    assert.ok(!mails.slice(nMails).some(m => m.to === 'julie@exemple.fr'), 'rien envoyé au client');
    assert.ok(!(d.j.raisons || []).some(x => /réponse automatique/.test(x)));
    assert.equal((await chef('/api/admin/gmail/messages/m-devis/demande', { method: 'POST', body: {} })).j.deja, true);
    /* Barbara : liste SA boîte et prépare une réponse (rien ne part sans le oui) */
    const parle = async (message, sc) => { scenario = sc; const x = await chef('/api/admin/barbara', { method: 'POST', body: { message, historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } }); assert.equal(x.status, 200, JSON.stringify(x.j)); return x.j; };
    await parle('Quels e-mails ?', outil('mes_emails', { filtre: 'tous' }));
    assert.match(JSON.stringify(outil.vu), /Demande de devis mariage/);
    const pr = await parle('Réponds à Julie', outil('proposer_reponse_email', { emailId: 'm-devis', texte: 'Bonjour Julie, je vous rappelle demain.' }));
    assert.equal(pr.propositions[0].type, 'gmail_reponse');
    assert.equal(pr.propositions[0].a, 'julie@exemple.fr');
    assert.equal(envoyes.length, 1, 'rien envoyé avant le oui');
    const pc = await parle('Réponds au client de Romain', outil('proposer_reponse_email', { emailId: 'm-copie', texte: 'Bonjour' }));
    assert.equal((pc.propositions || []).length, 0, 'jamais de réponse à une copie');
    assert.match(JSON.stringify(outil.vu), /on n’y répond pas/);
    scenario = outil('mes_emails', {});
    const rb = await romain('/api/admin/barbara', { method: 'POST', body: { message: 'mes e-mails', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.equal(rb.status, 200);
    assert.match(JSON.stringify(outil.vu), /relie.{0,4}false/, 'Romain ne voit pas la boîte du chef');
    /* infos@ refusée avant la bascule */
    profil = 'infos@magnoliatraiteur.fr';
    const r2 = await romain('/api/admin/gmail/relier', { method: 'POST', body: {} });
    const loc = (await fetch(base + '/api/gmail/retour?code=x&state=' + new URL(r2.j.url).searchParams.get('state'), { redirect: 'manual' })).headers.get('location');
    assert.match(decodeURIComponent(loc), /ne se relie pas ici/);
    assert.equal((await romain('/api/admin/gmail')).j.relie, false);
    /* délier */
    await chef('/api/admin/gmail/delier', { method: 'POST', body: {} });
    assert.equal((await chef('/api/admin/gmail')).j.relie, false);
  } finally { srv.close(); }
});
