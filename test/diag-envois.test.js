'use strict';
/* Jean-Luc, 2026-12-17 : lecture seule des données pour Claude (server/diagnostic.js) et envois des reprises à valider
   (server/envois-a-valider.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const DIAG = require('../server/diagnostic');
const EAV = require('../server/envois-a-valider');

const memStore = () => {
  const m = new Map();
  return {
    async get(p) { return m.has(p) ? structuredClone(m.get(p)) : null; },
    async set(p, d) { m.set(p, structuredClone(d)); },
    async delete(p) { m.delete(p); },
    async list(par) { return [...m].filter(([k]) => k.startsWith(par + '/') && k.split('/').length === par.split('/').length + 1).map(([k, v]) => ({ id: k.split('/').pop(), data: structuredClone(v), updatedAt: 1 })); },
  };
};
const fauxBrevo = () => { const envois = []; return { envois, live: true, sendEmail: async a => { envois.push(['email', a.to]); return { messageId: 'x' }; }, sendSms: async a => { envois.push(['sms', a.to]); return { reference: 'x' }; } }; };

test('envois à valider : pendant le démarrage, rien ne part au client ; l’équipe est prévenue normalement', async () => {
  const store = memStore(), b = fauxBrevo();
  await store.set('_users/u1', { email: 'chef@magnolia.test', portable: '06 11 22 33 44' });
  const G = EAV.creerGarde({ brevo: b, store, log: {} });
  G.demarrer(); G.noterReprise('emailsPortailsEnvoi1');
  const r = await G.brevo.sendEmail({ to: 'client@gmail.com', name: 'Achille DE CUREL', subject: 'Votre devis', html: '<p>Bonjour</p>', demandeId: 'd1' });
  assert.equal(r.retenu, true);
  await G.brevo.sendSms({ to: '0699887766', content: 'Votre devis' });
  await G.brevo.sendEmail({ to: 'chef@magnolia.test', subject: 'Alerte' });
  await G.brevo.sendSms({ to: '+33611223344', content: 'Alerte' });
  await G.brevo.sendEmail({ to: 'autre@x.fr', subject: 'Alerte', equipe: true });
  assert.deepEqual(b.envois, [['email', 'chef@magnolia.test'], ['sms', '+33611223344'], ['email', 'autre@x.fr']], 'seule l’équipe reçoit');
  G.terminer();
  await G.brevo.sendEmail({ to: 'client2@gmail.com', subject: 'Devis auto' });
  assert.equal(b.envois.at(-1)[1], 'client2@gmail.com', 'après le démarrage : envoi normal');
  const l = await EAV.lister(store);
  assert.equal(l.length, 2);
  assert.ok(l.every(x => x.statut === 'attente' && x.reprise === 'emailsPortailsEnvoi1'));
  assert.equal(await EAV.nombre(store), 2);
  const mail = l.find(x => x.kind === 'email');
  const f = await EAV.traiter(store, G, [mail.id], { envoyer: true, par: 'Jean-Luc BERNARD' });
  assert.equal(f[0].statut, 'envoye');
  assert.equal(b.envois.at(-1)[1], 'client@gmail.com');
  const sms = l.find(x => x.kind === 'sms');
  await EAV.traiter(store, G, [sms.id], { envoyer: false, par: 'Jean-Luc BERNARD' });
  assert.equal(b.envois.filter(x => x[1] === '0699887766').length, 0, 'refusé : jamais envoyé');
  assert.equal(await EAV.nombre(store), 0);
  assert.equal((await EAV.traiter(store, G, [mail.id], { envoyer: true, par: 'x' })).length, 0, 'pas deux fois');
});

test('envois à valider : écran et boutons du back-office', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-eav-'));
  const { createApp } = require('../server/index');
  const b = fauxBrevo();
  const app = await createApp({ brevo: b, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store;
  await store.set('_envoisAValider/a1', { id: 'a1', lot: 'Démarrage', reprise: 'essai', at: new Date().toISOString(), kind: 'email', args: { to: 'client@gmail.com', subject: 'Votre devis', html: '<p>ok</p>' }, statut: 'attente' });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, headers = {} } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/admin/envois-a-valider')).status, 401);
    assert.equal((await call('/api/diag', { method: 'POST', body: {} })).status, 401, 'lecture seule : jeton GitHub obligatoire');
    assert.equal((await call('/api/diag', { method: 'POST', body: {}, headers: { authorization: 'Bearer a.b.c' } })).status, 401);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const l = await call('/api/admin/envois-a-valider');
    assert.equal(l.status, 200);
    assert.equal(l.j.attente, 1);
    assert.equal(l.j.elements[0].objet, 'Votre devis');
    assert.equal(b.envois.length, 0);
    const r = await call('/api/admin/envois-a-valider/envoyer', { method: 'POST', body: { ids: ['a1'] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.deepEqual(b.envois, [['email', 'client@gmail.com']]);
    assert.equal(r.j.attente, 0);
    const d = await call('/api/admin/diag');
    assert.equal(d.j.actif, true, 'lecture autorisée par défaut (Jean-Luc a dit oui)');
    await call('/api/admin/diag', { method: 'POST', body: { actif: false } });
    assert.equal((await call('/api/admin/diag')).j.actif, false);
  } finally { srv.close(); }
});

/* faux jeton OIDC signé par une clé d'essai */
const { publicKey: pubGh, privateKey: privGh } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64u = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const jeton = (c = {}) => {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://token.actions.githubusercontent.com', aud: 'magnolia-diag', exp: now + 300, repository: 'jeprivatiz/magnolia-traiteur', repository_id: '1467286678', job_workflow_ref: 'jeprivatiz/magnolia-traiteur/.github/workflows/diagnostic.yml@refs/heads/claude/x', event_name: 'push', ref: 'refs/heads/claude/x', ...c };
  const h = b64u({ alg: 'RS256', kid: 'k' }), p = b64u(claims);
  return h + '.' + p + '.' + crypto.sign('RSA-SHA256', Buffer.from(h + '.' + p), privGh).toString('base64url');
};

test('lecture seule : seul le workflow diagnostic.yml du dépôt, lancé par un push, est accepté', async () => {
  assert.equal((await DIAG.verifierJeton(jeton(), { cle: pubGh })).ref, 'refs/heads/claude/x');
  for (const [c, m] of [[{ repository: 'pirate/magnolia-traiteur' }, /dépôt/], [{ repository_id: '1' }, /dépôt/], [{ aud: 'autre' }, /audience/], [{ exp: 10 }, /expiré/], [{ event_name: 'pull_request' }, /déclencheur/], [{ job_workflow_ref: 'jeprivatiz/magnolia-traiteur/.github/workflows/autre.yml@refs/heads/main' }, /workflow/], [{ iss: 'https://faux' }, /émetteur/]]) {
    await assert.rejects(DIAG.verifierJeton(jeton(c), { cle: pubGh }), m);
  }
  const autre = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
  await assert.rejects(DIAG.verifierJeton(jeton(), { cle: autre }), /signature/);
});

test('lecture seule : réponse chiffrée, rien d’écrit, secrets retirés, e-mails et téléphones masqués', async () => {
  const store = memStore();
  await store.set('tickets/t1', { numero: 'T-1', clientEmail: 'achille.decurel@gmail.com', texte: 'Tél : 06 12 34 56 78, email : achille.decurel@gmail.com', token: 'abc' });
  await store.set('devis/v1', { numero: 'D-2026-0001', token: 'secret-lien', total: 1000 });
  await store.set('_users/u1', { email: 'chef@x.fr', passwordHash: 'h' });
  await store.set('_migr/essai', { at: '2026-12-17T05:00:00Z', envoyes: [1, 2] });
  const avant = JSON.stringify([...(await store.list('tickets')), ...(await store.list('devis'))]);
  const r = await DIAG.executer(store, ['doc:tickets/t1', 'doc:_users/u1', 'liste:devis?champs=numero,total', 'cherche:tickets:decurel', 'migr', 'doc:../x', 'inconnu']);
  const t = r[0].resultat;
  assert.equal(t.token, '[retiré]');
  assert.equal(t.clientEmail, 'ac…@gmail.com');
  assert.equal(t.texte, 'Tél : 06 •• •• •• 78, email : ac…@gmail.com');
  assert.match(r[1].erreur, /non autorisée/, 'comptes de l’équipe jamais lus');
  assert.deepEqual(r[2].resultat.elements[0], { id: 'v1', majLe: new Date(1).toISOString(), numero: 'D-2026-0001', total: 1000 });
  assert.equal(r[3].resultat.total, 1, 'recherche dans le texte non masqué');
  assert.deepEqual(r[4].resultat[0], { nom: 'essai', at: '2026-12-17T05:00:00Z', envoyes: 2 });
  assert.ok(r[5].erreur && r[6].erreur);
  assert.equal(JSON.stringify([...(await store.list('tickets')), ...(await store.list('devis'))]), avant, 'rien modifié');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 4096 });
  const env = DIAG.chiffrer({ nonce: 'n1', resultats: r }, publicKey.export({ type: 'spki', format: 'pem' }));
  assert.ok(!JSON.stringify(env).includes('D-2026-0001'), 'illisible sans la clé privée');
  assert.equal(DIAG.dechiffrer(env, privateKey.export({ type: 'pkcs8', format: 'pem' })).resultats[2].resultat.elements[0].numero, 'D-2026-0001');
  assert.throws(() => DIAG.chiffrer({}, crypto.generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({ type: 'spki', format: 'pem' })), /3072/);
});

test('lecture seule : « brevo » dit à quel compte le site est relié, sans jamais montrer la clé', async () => {
  const { createBrevo } = require('../server/brevo');
  const vrai = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, text: async () => '{}', json: async () => ({ email: 'titulaire@exemple.fr', firstName: 'Ada', lastName: 'ESSAI', companyName: 'SOCIÉTÉ ESSAI', plan: [{ type: 'subscription', credits: 20000, creditsType: 'sendLimit' }, { type: 'sms', credits: 0 }] }) });
  try {
    const brevo = createBrevo({ env: { BREVO_API_KEY: 'xkeysib-essai' }, store: memStore(), log: {} });
    const [r] = await DIAG.executer(memStore(), ['brevo'], { brevo });
    const { expediteurs, domaines, ...compte } = r.resultat;
    assert.deepEqual([expediteurs, domaines], [[], []]);
    assert.deepEqual(compte, { live: true, sms: 0, email: 20000, forfait: 'subscription', titulaire: { email: 'ti…@exemple.fr', nom: 'Ada ESSAI', societe: 'SOCIÉTÉ ESSAI' } });
    assert.ok(!JSON.stringify(r).includes('xkeysib'));
    assert.match((await DIAG.executer(memStore(), ['brevo']))[0].erreur, /illisible/);
  } finally { globalThis.fetch = vrai; }
});

test('lecture seule : la route complète (jeton → réponse chiffrée + journal), coupure dans Outils', async () => {
  const store = memStore();
  await store.set('demandes/d1', { ref: 'D1', client: { nom: 'Achille DE CUREL' } });
  const route = DIAG.route({ store, env: {}, cleTest: pubGh, log: {} });
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
  const appel = async (tok, body) => { const out = {}; const res = { set() { return res; }, status(s) { out.status = s; return res; }, json(j) { out.j = j; out.status ||= 200; return res; } }; await route({ get: () => 'Bearer ' + tok, body }, res); return out; };
  const body = { cle: publicKey.export({ type: 'spki', format: 'pem' }), nonce: 'n2', requetes: ['liste:demandes'] };
  const ok = await appel(jeton(), body);
  assert.equal(ok.status, 200);
  assert.equal(DIAG.dechiffrer(ok.j, privateKey.export({ type: 'pkcs8', format: 'pem' })).resultats[0].resultat.elements[0].ref, 'D1');
  assert.equal((await DIAG.journal(store)).length, 1, 'chaque lecture est notée');
  assert.equal((await appel(jeton({ event_name: 'workflow_dispatch' }), body)).status, 401);
  await store.set('_reglages/diag', { actif: false });
  assert.equal((await appel(jeton(), body)).status, 403, 'coupée dans Outils');
});
