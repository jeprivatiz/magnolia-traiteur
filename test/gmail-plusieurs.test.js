'use strict';
/* Plusieurs boîtes Gmail sur un même compte, alarmes du congélateur en haut, messages automatiques hors de « À traiter » (Jean-Luc, 2026-12-27) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const G = require('../server/gmail');
const b64 = s => Buffer.from(s, 'utf8').toString('base64url');
const mail = (id, { de, a, sujet, texte = 'Bonjour', min = 60, mid = id, extra = {} }) => ({ id, threadId: 't-' + id, internalDate: String(Date.now() - min * 6e4), labelIds: ['INBOX', 'UNREAD'], snippet: texte,
  payload: { headers: Object.entries({ From: de, To: a, Subject: sujet, 'Message-ID': `<${mid}@x>`, ...extra }).map(([name, value]) => ({ name, value })), mimeType: 'text/plain', body: { data: b64(texte) } } });
const alarme = (id, etat, min, n = 7) => mail(id, { de: 'SenseAnywhere Alerts <alerts@senseanywhere.com>', a: 'jlb@exemple.fr', sujet: `[ALARM ${etat}] Alarme Chaîne du Froid - Congélateur`, min,
  texte: `Alarm ${etat}: Temperature higher than -15 °C, Congélateur ${n}_NEW\nYou can view more details for this alert in the SAClient Portal. Message: Attention alarme` });

test('alarmes : une ligne par appareil, active jusqu’au retour à la normale', () => {
  const L = l => l.map(x => G.lireMessage(x));
  let a = G.alarmes(L([alarme('a1', 'ACTIVATED', 200), alarme('a2', 'RESOLVED', 190), alarme('a3', 'ACTIVATED', 10)]));
  assert.equal(a.length, 1);
  assert.equal(a[0].appareil, 'Congélateur 7'); assert.equal(a[0].condition, 'au-dessus de -15 °C');
  assert.equal(a[0].active, true); assert.equal(a[0].declenchements24h, 2);
  assert.ok(Date.now() - Date.parse(a[0].depuis) < 11 * 6e4, 'depuis le dernier déclenchement');
  a = G.alarmes(L([alarme('a1', 'ACTIVATED', 200), alarme('a4', 'REMINDER', 100)]));
  assert.ok(a[0].active && Date.now() - Date.parse(a[0].depuis) > 199 * 6e4, 'un rappel ne change pas le début');
  a = G.alarmes(L([alarme('a1', 'ACTIVATED', 200), alarme('b1', 'ACTIVATED', 100, 3), alarme('a2', 'RESOLVED', 50)]));
  assert.deepEqual(a.map(x => [x.appareil, x.active]), [['Congélateur 3', true], ['Congélateur 7', false]]);
  assert.equal(G.alarmes(L([alarme('a1', 'ACTIVATED', 5000), alarme('a2', 'RESOLVED', 3000)])).length, 0, 'réglée depuis plus de 24 h : plus montrée');
  assert.equal(G.lireAlarme({ de: { email: 'client@exemple.fr' }, sujet: '[ALARM ACTIVATED] test' }), null);
});

test('deux boîtes sur un compte : liste réunie, réponse depuis la bonne boîte, tri, délier une seule', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const commun = { de: 'Paul <paul@client.fr>', a: 'jlb@exemple.fr, liam@exemple.fr', sujet: 'Question pour vous deux', mid: 'commun' };
  const B = {
    'jlb@exemple.fr': [mail('j1', { de: 'Anne <anne@client.fr>', a: 'jlb@exemple.fr', sujet: 'Question buffet' }), mail('j2', commun), alarme('j3', 'ACTIVATED', 10),
      mail('j4', { de: 'Google Agenda <calendar-notification@google.com>', a: 'jlb@exemple.fr', sujet: 'Aucun événement planifié aujourd’hui.' }),
      mail('j5', { de: 'Romain GOUJON <infos@magnoliatraiteur.fr>', a: 'jlb@exemple.fr', sujet: 'Voici notre devis pour votre ANNIVERSAIRE' }),
      mail('j6', { de: 'Banque <banque@banque.fr>', a: 'jlb@exemple.fr', sujet: 'Relevé NOTIF disponible' })],
    'liam@exemple.fr': [mail('l1', { de: 'Zoé <zoe@client.fr>', a: 'liam@exemple.fr', sujet: 'Question cocktail' }), mail('l2', commun)] };
  const envoyes = [], revoques = [];
  const gmailFetch = async (url, o = {}) => {
    const u = String(url), rep = (j, st = 200) => ({ ok: st < 400, status: st, json: async () => j });
    if (u.includes('/token')) { const p = new URLSearchParams(o.body), qui = p.get('code') || p.get('refresh_token'); return rep({ access_token: qui, refresh_token: qui, expires_in: 3600, scope: G.SCOPES.join(' ') }); }
    if (u.includes('/revoke')) { revoques.push(new URLSearchParams(o.body).get('token')); return rep({}); }
    const qui = o.headers.authorization.slice(7);
    if (u.endsWith('/profile')) return rep({ emailAddress: qui });
    if (u.includes('/messages/send')) { envoyes.push({ qui, raw: Buffer.from(JSON.parse(o.body).raw, 'base64url').toString() }); return rep({ id: 's' }); }
    if (u.includes('in%3Asent')) return rep({ messages: /banque/.test(u) ? [{ id: 'x' }] : [] }); /* on a déjà écrit à la banque */
    if (u.includes('/messages?')) return rep({ messages: B[qui].map(m => ({ id: m.id })) });
    const m = B[qui].find(x => u.includes('/messages/' + x.id + '?')); return m ? rep(m) : rep({ error: { message: 'non' } }, 404);
  };
  const vusIa = [];
  const iaAsk = async p => { const n = /NOTIF/.test(p); vusIa.push(p); return JSON.stringify({ categorie: n ? 'notification' : 'question', resume: 'Résumé', aRepondre: true }); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec', SITE_URL: 'https://magnolia.test' }, iaAsk, brevo: { live: false, sendSms: async () => ({ ok: true }), sendEmail: async () => ({ ok: true }) }, gmailFetch, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, body) => {
    const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; }; };
  const chef = session(), st = app.locals.store, A = '/api/admin/gmail';
  const relier = async (qui, email, body = {}) => { const u = new URL((await qui(A + '/relier', body)).j.url); const r = await fetch(base + '/api/gmail/retour?code=' + email + '&state=' + u.searchParams.get('state'), { redirect: 'manual' }); return { u, loc: decodeURIComponent(r.headers.get('location')) }; };
  try {
    await chef('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const uid = (await st.list('_users'))[0].id;
    /* la première boîte garde l'ancienne clé : une boîte déjà reliée avant cette version le reste */
    await relier(chef, 'jlb@exemple.fr'); assert.equal((await st.get('_gmail/' + uid)).email, 'jlb@exemple.fr');
    await chef(A + '/synchroniser', {});
    const { u, loc } = await relier(chef, 'liam@exemple.fr'); assert.match(loc, /ok=1/);
    assert.match(u.searchParams.get('prompt'), /select_account/); assert.equal(u.searchParams.get('login_hint'), null);
    await chef(A + '/synchroniser', {});
    let e = (await chef(A)).j;
    assert.deepEqual(e.boites.map(b => b.email), ['jlb@exemple.fr', 'liam@exemple.fr']);
    const liste = async q => (await chef(A + '/messages?' + q)).j.messages;
    let l = await liste('filtre=a_traiter');
    assert.deepEqual(l.map(m => m.sujet).sort(), ['Question buffet', 'Question cocktail', 'Question pour vous deux'], 'réunies, sans doublon ni message automatique');
    assert.equal(e.aTraiter, 3);
    assert.equal(l.find(m => m.id === 'l1').boite, 'liam@exemple.fr');
    assert.ok(!l.some(m => m.copie), 'la boîte de Liam reliée ici est la sienne, pas une copie');
    assert.deepEqual((await liste('filtre=a_traiter&boite=liam@exemple.fr')).map(m => m.id).sort(), ['l1', 'l2']);
    assert.deepEqual((await liste('filtre=notifications')).map(m => m.id).sort(), ['j3', 'j4', 'j5', 'j6']);
    assert.ok(!vusIa.some(p => /ALARM|Google Agenda/.test(p)), 'alarmes et agenda triés sans IA');
    /* alarme en haut, même quand l'autre boîte est choisie ; « C'est réglé » la retire */
    assert.equal((await chef(A + '?boite=liam@exemple.fr')).j.alarmes[0].active, true);
    assert.equal((await chef(A + '/resume')).j.alarmesEnCours[0].appareil, 'Congélateur 7');
    await chef(A + '/alarmes/regler', { cle: e.alarmes[0].cle });
    assert.equal((await chef(A)).j.alarmes[0].active, false);
    B['jlb@exemple.fr'].push(alarme('j7', 'ACTIVATED', 1)); await chef(A + '/synchroniser', {});
    assert.equal((await chef(A)).j.alarmes[0].active, true, 'un nouveau déclenchement la fait revenir');
    /* chaque réponse part de la boîte qui a reçu l'e-mail */
    assert.equal((await chef(A + '/messages/l1/repondre', { texte: 'Merci' })).j.de, 'liam@exemple.fr');
    assert.equal(envoyes[0].qui, 'liam@exemple.fr'); assert.match(envoyes[0].raw, /From: liam@exemple\.fr/); assert.match(envoyes[0].raw, /To: zoe@client\.fr/);
    await chef(A + '/messages/j1/repondre', { texte: 'Merci' }); assert.equal(envoyes[1].qui, 'jlb@exemple.fr');
    /* l'e-mail reçu dans les deux boîtes : traité une fois, il ne revient pas par l'autre */
    await chef(A + '/messages/l2/classer', {}); assert.equal((await liste('filtre=a_traiter')).length, 0);
    /* relier de nouveau la même adresse ne vide pas la boîte et n'en crée pas une troisième */
    const id2 = e.boites[1].id, r3 = await relier(chef, 'liam@exemple.fr', { boite: id2 });
    assert.equal(r3.u.searchParams.get('login_hint'), 'liam@exemple.fr');
    e = (await chef(A)).j; assert.equal(e.boites.length, 2); assert.ok((await liste('filtre=tous&boite=liam@exemple.fr')).length === 2);
    /* un autre compte ne voit ni ne délie rien, et ne peut pas prendre une boîte déjà reliée */
    await chef('/api/admin/actions/equipe', { email: 'romain@magnolia.test', prenom: 'Romain', nomFamille: 'GOUJON', password: 'mot-de-passe-3-essai' });
    const romain = session(); await romain('/api/auth/login', { email: 'romain@magnolia.test', password: 'mot-de-passe-3-essai' });
    assert.equal((await romain(A)).j.boites.length, 0); assert.equal((await romain(A + '/messages/l1')).status, 404);
    assert.equal((await romain(A + '/delier', { boite: id2 })).status, 404);
    assert.match((await relier(romain, 'liam@exemple.fr')).loc, /déjà reliée au compte d’une autre personne/);
    /* délier : il faut dire laquelle ; l'autre reste, même si c'est la première qu'on retire */
    assert.equal((await chef(A + '/delier', {})).status, 400);
    await chef(A + '/copies', { adresses: 'Romain romain@exemple.fr' });
    await chef(A + '/delier', { boite: uid }); assert.deepEqual(revoques, ['jlb@exemple.fr']);
    e = (await chef(A)).j; assert.deepEqual(e.boites.map(b => b.email), ['liam@exemple.fr']); assert.equal(e.relie, true);
    assert.equal(e.copiesPerso.length, 1, 'adresses des collègues gardées');
    assert.equal((await liste('filtre=tous')).every(m => m.boite === 'liam@exemple.fr'), true);
    if (process.env.GARDER) { await relier(chef, 'jlb@exemple.fr'); await chef(A + '/synchroniser', {}); console.log('URL', base); await new Promise(r => setTimeout(r, 60000)); }
  } finally { srv.close(); }
});

test('boîte d’avant cette version : e-mails mal triés remis en ordre une seule fois', async () => {
  const docs = new Map(), copie = x => x == null ? null : JSON.parse(JSON.stringify(x));
  const store = { get: async k => copie(docs.get(k)), set: async (k, v) => { docs.set(k, copie(v)); }, list: async c => [...docs].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data: copie(data) })) };
  const m = (x, analyse) => ({ ...G.lireMessage(x), analyse });
  const autre = { categorie: 'autre', aRepondre: true, resume: 'r' };
  docs.set('_gmail/u1', { email: 'jlb@exemple.fr', jeton: G.chiffrer('r', 'sec') });
  docs.set('_gmailBoite/u1', { vus: ['a', 'n', 'c'], messages: [m(alarme('a', 'ACTIVATED', 9), autre), m(mail('n', { de: 'Banque <info@banque.fr>', a: 'jlb@exemple.fr', sujet: 'NOTIF' }), { ...autre, protege: 'correspondant connu' }), m(mail('c', { de: 'Anne <anne@client.fr>', a: 'jlb@exemple.fr', sujet: 'Bonjour' }), autre)] });
  let n = 0;
  const gm = G.createGmail({ store, env: { GOOGLE_CLIENT_ID: 'c', GOOGLE_CLIENT_SECRET: 'sec' }, log: { warn() {} }, ia: { actif: true, demander: async () => { n++; return JSON.stringify({ categorie: 'notification', aRepondre: true, resume: 'x' }); } },
    fetchFn: async u => ({ ok: true, status: 200, json: async () => /token/.test(u) ? { access_token: 'x', expires_in: 3600 } : { messages: /sent/.test(u) ? [{ id: 'z' }] : [] } }) });
  await gm.synchroniser('u1'); await gm.synchroniser('u1');
  assert.equal(n, 1, 'relu une seule fois');
  const e = await gm.etat('u1');
  assert.equal(e.aTraiter, 1, 'seul l’e-mail d’Anne reste à traiter'); assert.equal(e.alarmes.length, 1); assert.equal(e.boites[0].id, 'u1');
});
