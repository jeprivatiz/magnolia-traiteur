'use strict';
/* Barbara fiable pour toute l'équipe (Jean-Luc 2026-12-13 : « on démarre lundi, tout le monde va s'en servir ») :
   replis automatiques (Opus surchargé → Sonnet, crédits ElevenLabs épuisés → Google, minutes Simli épuisées → visage gratuit),
   alertes au propriétaire, délai maximum, plusieurs personnes en même temps. IA et services simulés, vrai SDK Anthropic. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { creerAvatar } = require('../server/avatar');
const { createSante } = require('../server/barbara-sante');

function fauxAnthropic(comportement) {
  const recus = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => { b += c; }); req.on('end', async () => {
      const body = JSON.parse(b || '{}'); recus.push(body);
      const c = await comportement(body);
      if (c.status) { res.writeHead(c.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'x', message: c.message || 'erreur' } })); }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: c.texte || 'Bonjour.' } });
      ev('content_block_stop', { index: 0 });
      ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } });
      ev('message_stop', {}); res.end();
    });
  });
  return new Promise(ok => srv.listen(0, () => ok({ srv, recus, url: 'http://127.0.0.1:' + srv.address().port })));
}

async function lancer(fx, { brevo } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: 'cle-essai', ANTHROPIC_BASE_URL: fx.url }, brevo, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = async () => {
    let cookie = '';
    const call = async (u, { method = 'GET', body, headers = {} } = {}) => {
      const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      return r;
    };
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    return call;
  };
  return { srv, app, session };
}

test('Opus surchargé (529) → même question sur Sonnet, sans message d’erreur ; le propriétaire le voit dans Santé', async () => {
  const fx = await fauxAnthropic(b => (/opus/.test(b.model) ? { status: 529, message: 'Overloaded' } : { texte: 'Vous avez 2 rendez-vous.' }));
  const { srv, session } = await lancer(fx);
  try {
    const call = await session();
    const j = await (await call('/api/admin/barbara', { method: 'POST', body: { message: 'Bonjour' } })).json();
    assert.equal(j.texte, 'Vous avez 2 rendez-vous.');
    assert.ok(fx.recus.some(b => /sonnet/.test(b.model) && b.thinking?.type === 'between_tools'), 'repli Sonnet');
    const s = await (await call('/api/admin/barbara/sante')).json();
    assert.equal(s.soucis['ia-lente'].niveau, 'attention');
  } finally { srv.close(); fx.srv.close(); }
});

test('crédits Anthropic épuisés → message clair + e-mail au propriétaire (une seule fois)', async () => {
  const mails = [];
  const brevo = { live: false, sendEmail: async m => { mails.push(m); return { ok: true }; }, sendSms: async () => ({ ok: true }), compte: async () => ({}) };
  const fx = await fauxAnthropic(() => ({ status: 400, message: 'Your credit balance is too low to access the Anthropic API.' }));
  const { srv, session } = await lancer(fx, { brevo });
  try {
    const call = await session();
    const r = await call('/api/admin/barbara', { method: 'POST', body: { message: 'Bonjour' } });
    assert.equal(r.status, 503);
    assert.match((await r.json()).error, /crédits/);
    await call('/api/admin/barbara', { method: 'POST', body: { message: 'Bonjour' } });
    await new Promise(ok => setTimeout(ok, 100));
    const m = mails.filter(x => /Barbara/.test(x.subject));
    assert.equal(m.length, 1, 'un seul e-mail pour le même souci');
    assert.equal(m[0].to, 'chef@magnolia.test');
    assert.match(m[0].text, /console\.anthropic\.com/);
  } finally { srv.close(); fx.srv.close(); }
});

test('six personnes en même temps : toutes ont leur réponse, au fil de l’eau', async () => {
  let enCours = 0, max = 0;
  const fx = await fauxAnthropic(async () => { enCours++; max = Math.max(max, enCours); await new Promise(ok => setTimeout(ok, 150)); enCours--; return { texte: 'Réponse.' }; });
  const { srv, session } = await lancer(fx);
  try {
    const calls = await Promise.all(Array.from({ length: 6 }, () => session()));
    const t0 = Date.now();
    const res = await Promise.all(calls.map((call, i) => call('/api/admin/barbara', { method: 'POST', body: { message: 'Question ' + i }, headers: { 'x-mg-flux': '1' } }).then(r => r.text())));
    for (const t of res) { const fin = t.trim().split('\n').map(l => JSON.parse(l)).pop().fin; assert.equal(fin.texte, 'Réponse.'); }
    assert.ok(max >= 4, 'les questions partent en parallèle (max ' + max + ')');
    assert.ok(Date.now() - t0 < 3000, 'pas de file d’attente entre les personnes');
  } finally { srv.close(); fx.srv.close(); }
});

test('délai maximum : une réponse qui n’en finit pas s’arrête avec une phrase claire', async () => {
  process.env.BARBARA_LIMITE_MS = '300';
  /* l'IA appelle un outil en boucle, lentement */
  const fx = await (async () => {
    const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => { b += c; }); req.on('end', async () => {
      const body = JSON.parse(b); await new Promise(ok => setTimeout(ok, 200));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'tool_use', id: 't' + body.messages.length, name: 'agenda', input: {} } });
      ev('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '{}' } });
      ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 1 } }); ev('message_stop', {}); res.end();
    }); });
    return new Promise(ok => srv.listen(0, () => ok({ srv, url: 'http://127.0.0.1:' + srv.address().port })));
  })();
  const { srv, session } = await lancer(fx);
  try {
    const call = await session();
    const j = await (await call('/api/admin/barbara', { method: 'POST', body: { message: 'Mes rendez-vous ?' } })).json();
    assert.match(j.texte, /trop de temps/);
    assert.ok(j.temps.appelsIa <= 3);
  } finally { delete process.env.BARBARA_LIMITE_MS; srv.close(); fx.srv.close(); }
});

function magasin() { const m = new Map(); return { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); } }; }
const silence = { error() {}, warn() {}, log() {}, info() {} };
const rep = (status, corps, bin) => ({ ok: status < 300, status, json: async () => corps, arrayBuffer: async () => new Uint8Array(bin || []).buffer });

test('crédits ElevenLabs à 97 % → voix Google directement, et alerte ; 85 % → simple attention', async () => {
  const store = magasin(), mails = [];
  const sante = createSante({ store, env: { ADMIN_EMAIL: 'chef@x.test' }, log: silence, brevo: { sendEmail: async m => { mails.push(m); } } });
  let utilises = 98000, tts = 0;
  const fetchFn = async u => {
    if (u.endsWith('/v1/user/subscription')) return rep(200, { character_count: utilises, character_limit: 100000, tier: 'creator' });
    if (u.includes('text-to-speech')) { tts++; return rep(200, null, [1, 2]); }
    return rep(404, {});
  };
  const google = { pro: () => true, synthese: async () => ({ mp3: Buffer.from([7]) }) };
  const V = creerAvatar({ store, env: { ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v' }, log: silence, fetchFn, voixGoogle: google, sante });
  const a = await V.synthese('Bonjour.');
  assert.equal(a.par, 'google'); assert.equal(tts, 0, 'ElevenLabs pas appelé');
  await new Promise(ok => setTimeout(ok, 20));
  assert.equal((await sante.lire())['eleven-credits'].niveau, 'alerte');
  assert.equal(mails.length, 1);
  utilises = 85000; await V.abonnementEleven(true); await new Promise(ok => setTimeout(ok, 20));
  assert.equal((await sante.lire())['eleven-credits'].niveau, 'attention');
  utilises = 1000; await V.abonnementEleven(true); await new Promise(ok => setTimeout(ok, 20));
  assert.ok(!(await sante.lire())['eleven-credits'], 'souci effacé quand ça va');
  assert.equal((await V.synthese('Re-bonjour.')).par, 'eleven');
});

test('minutes Simli comptées : à 95 % du quota la vidéo se coupe (visage gratuit), remise à zéro possible', async () => {
  const store = magasin();
  const sante = createSante({ store, env: {}, log: silence });
  const fetchFn = async u => (u.includes('/compose/token') ? rep(200, { session_token: 'jt' }) : rep(404, {}));
  const V = creerAvatar({ store, env: { SIMLI_API_KEY: 's', SIMLI_FACE_ID: 'face-1234567890' }, log: silence, fetchFn, sante });
  await V.ecrire({ simliQuota: 10 });
  assert.equal((await V.etat()).pret, true);
  assert.equal((await V.jeton()).jeton, 'jt');
  await V.compterSimli(8.5 * 60); await new Promise(ok => setTimeout(ok, 20));
  assert.equal((await sante.lire())['simli-minutes'].niveau, 'attention');
  await V.compterSimli(1 * 60); await new Promise(ok => setTimeout(ok, 20));
  const e = await V.etat();
  assert.equal(e.pret, false); assert.equal(e.simliEpuise, true); assert.equal(e.simliMinutes, 9.5);
  assert.equal((await V.jeton()).code, 409, 'plus de séance vidéo');
  assert.equal((await sante.lire())['simli-minutes'].niveau, 'alerte');
  await V.ecrire({ simliSec: 0 });
  assert.equal((await V.etat()).pret, true);
});
