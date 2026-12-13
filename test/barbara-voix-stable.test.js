'use strict';
/* Voix de Barbara stable (Jean-Luc, 2026-12-12 : « elle se coupe et on n'arrive pas à la relancer », « la voix change »).
   ElevenLabs simulé : 2 demandes à la fois, nouvel essai sur 429/délai, une seule voix par réponse côté navigateur. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { creerAvatar } = require('../server/avatar');

function magasin() { const m = new Map(); return { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); } }; }
const silence = { error() {}, warn() {}, log() {} };
const rep = (status, corps, bin) => ({ ok: status < 300, status, json: async () => corps, arrayBuffer: async () => new Uint8Array(bin || []).buffer });
const ENV = { ELEVENLABS_API_KEY: 'cle', ELEVENLABS_VOICE_ID: 'v1', ELEVENLABS_PAUSE_MS: '1' };
const google = { pro: () => true, synthese: async (t, n, o) => (o && o.pcm ? { pcm: Buffer.from([9, 9]) } : { mp3: Buffer.from([7]) }) };

test('serveur : jamais plus de 4 demandes ElevenLabs à la fois (offre Creator : 5), et un 429 est réessayé (pas de voix Google glissée au milieu)', async () => {
  let actifs = 0, max = 0, n = 0;
  const fetchFn = async u => {
    if (/subscription/.test(u)) return rep(200, { character_count: 10, character_limit: 100000 });
    actifs++; max = Math.max(max, actifs); n++;
    await new Promise(r => setTimeout(r, 5));
    actifs--;
    if (n === 2) return rep(429, { detail: { status: 'too_many_concurrent_requests', message: 'Too many concurrent requests' } });
    return rep(200, null, Buffer.from([1, 2]));
  };
  const V = creerAvatar({ store: magasin(), env: ENV, log: silence, fetchFn, voixGoogle: google });
  const r = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => V.synthese('Phrase ' + i + '.', 'mp3')));
  assert.ok(max <= 4, 'au plus 4 à la fois, vu ' + max);
  assert.ok(r.every(x => x.par === 'eleven'), 'toutes en ElevenLabs');
});

test('serveur : voix « eleven » imposée = pas de repli Google, raison donnée ; sans imposer = Google + raison', async () => {
  const V = creerAvatar({ store: magasin(), env: ENV, log: silence, fetchFn: async () => rep(503, { detail: 'busy' }), voixGoogle: google });
  const a = await V.synthese('Bonjour.', 'mp3', 'eleven');
  assert.equal(a.code, 503); assert.ok(a.raison);
  const b = await V.synthese('Bonjour.', 'mp3');
  assert.equal(b.par, 'google'); assert.ok(b.raison);
  assert.equal((await V.synthese('Bonjour.', 'mp3', 'google')).par, 'google');
  assert.ok((await V.reglages()).voixErreurAt, 'raison datée gardée pour Mon espace');
});

test('serveur : délai dépassé = nouvel essai ; limite du jour notée avec sa raison', async () => {
  let n = 0;
  const fetchFn = async (u, o) => { n++; if (n === 1) return new Promise((ok, ko) => o.signal.addEventListener('abort', () => { const e = new Error('abort'); e.name = 'AbortError'; ko(e); })); return rep(200, null, Buffer.from([1])); };
  const V = creerAvatar({ store: magasin(), env: { ...ENV, ELEVENLABS_DELAI_MS: '1000' }, log: silence, fetchFn, voixGoogle: google });
  assert.equal((await V.synthese('Un.', 'mp3')).par, 'eleven');
  assert.equal(n, 2);
  const W = creerAvatar({ store: magasin(), env: { ...ENV, ELEVENLABS_MAX_JOUR: '1000' }, log: silence, fetchFn: async () => rep(200, null, Buffer.from([1])), voixGoogle: google });
  const long = 'a'.repeat(900);
  assert.equal((await W.synthese(long, 'mp3')).par, 'eleven');
  const x = await W.synthese('b'.repeat(200), 'mp3');
  assert.equal(x.par, 'google'); assert.match(x.raison, /Limite du jour/);
  assert.match((await W.reglages()).voixErreur, /Limite du jour/);
});

/* ---------- navigateur simulé ---------- */
function navigateur(voixServeur) {
  const joues = [], dits = [], appels = [];
  class FakeAudio {
    constructor() { this.paused = true; this.src = ''; }
    play() { this.paused = false; joues.push(this.src); const a = this; setTimeout(() => { a.paused = true; a.onended && a.onended(); }, 2); return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const synth = { speaking: false, cancel() {}, resume() {}, getVoices: () => [], speak(u) { dits.push(u.text); setTimeout(() => u.onend && u.onend(), 1); } };
  let blobN = 0;
  const win = {
    document: { readyState: 'loading', addEventListener() {} },
    addEventListener() {}, setTimeout, clearTimeout, Promise, AbortController,
    Audio: FakeAudio, speechSynthesis: synth, SpeechSynthesisUtterance: function (t) { this.text = t; },
    URL: { createObjectURL: b => 'blob:' + (++blobN) + ':' + b.voix, revokeObjectURL() {} },
    fetch: async (u, o) => {
      const corps = JSON.parse(o.body); appels.push(corps);
      const r = voixServeur(corps, appels.length);
      return { ok: r.status < 300, status: r.status, headers: { get: k => (r.h || {})[k] || null }, json: async () => r.json || {}, blob: async () => ({ voix: r.h && r.h['X-Voix'], arrayBuffer: () => Promise.reject(new Error('x')) }), arrayBuffer: async () => new ArrayBuffer(64000) };
    },
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/voix.js'), 'utf8'), win);
  win.MGVoix.chercheur.pauseMs = 1;
  return { V: win.MGVoix, joues, dits, appels };
}
const LONG = 'Bonjour Jean-Luc, voici votre journée. ' + 'Vous avez trois devis à relancer aujourd’hui et deux rendez-vous cet après-midi. '.repeat(6) + 'Bonne journée !';

test('navigateur : la 1re phrase fixe la voix, les suivantes la demandent ; un raté est réessayé, pas de voix du téléphone', async () => {
  let rate = false;
  const N = navigateur((c) => {
    if (c.voix === 'eleven' && !rate && /trois devis/.test(c.texte)) { rate = true; return { status: 503, json: { error: 'occupé' } }; }
    return { status: 200, h: { 'X-Voix': 'eleven' } };
  });
  await new Promise(ok => N.V.parler(LONG, ok, { url: '/api/admin/barbara/voix' }));
  assert.ok(N.appels.length >= 3);
  assert.equal(N.appels[0].voix, undefined);
  assert.ok(N.appels.slice(1).every(c => c.voix === 'eleven'), 'voix verrouillée');
  assert.ok(N.joues.length >= 3 && N.joues.every(s => /eleven$/.test(s)));
  assert.equal(N.dits.length, 0, 'jamais la voix du téléphone');
});

test('navigateur : ElevenLabs lâche au milieu → la suite en une seule voix de secours + petit message ; puis on relance normalement', async () => {
  let panne = true;
  const N = navigateur((c, i) => {
    if (c.voix === 'google') return { status: 200, h: { 'X-Voix': 'google' } };
    if (i > 1 && panne) return { status: 503, json: { error: 'ElevenLabs n’a pas répondu à temps.' } };
    return { status: 200, h: { 'X-Voix': 'eleven' } };
  });
  const raisons = [];
  await new Promise(ok => N.V.parler(LONG, ok, { url: '/api/admin/barbara/voix', repli: r => raisons.push(r) }));
  assert.deepEqual(raisons, ['ElevenLabs n’a pas répondu à temps.']);
  const apres = N.joues.slice(1);
  assert.ok(/eleven$/.test(N.joues[0]) && apres.length && apres.every(s => /google$/.test(s)), 'une seule bascule, puis toujours la même voix');
  assert.equal(N.V.etat.enCours, false);
  /* Réécouter : repart en ElevenLabs */
  panne = false; N.joues.length = 0;
  await new Promise(ok => N.V.parler(LONG, ok, { url: '/api/admin/barbara/voix' }));
  assert.ok(N.joues.every(s => /eleven$/.test(s)));
});

test('navigateur : « Couper la parole » arrête vraiment (les phrases encore en route ne sont pas lues) et on peut relancer', async () => {
  const N = navigateur(() => ({ status: 200, h: { 'X-Voix': 'eleven' } }));
  let fini1 = false;
  N.V.parler(LONG, () => { fini1 = true; }, { url: '/x' });
  await new Promise(r => setTimeout(r, 1));
  N.V.stop();
  const avant = N.joues.length;
  await new Promise(r => setTimeout(r, 40));
  assert.equal(N.joues.length, avant, 'plus rien après stop');
  assert.equal(fini1, false);
  await new Promise(ok => N.V.parler('Oui, je vous écoute.', ok, { url: '/x' }));
  assert.equal(N.joues.length, avant + 1);
});

test('navigateur : voix du téléphone découpée en petites phrases (Chrome coupait les longues)', async () => {
  const N = navigateur(() => ({ status: 404, json: { error: 'non branchée' } }));
  await new Promise(ok => N.V.parler(LONG, ok, { url: '/x' }));
  assert.ok(N.dits.length > 3);
  assert.ok(N.dits.every(t => t.length <= 230), 'aucune phrase trop longue');
  assert.equal(N.dits.join(' ').replace(/\s+/g, ' ').length >= LONG.replace(/\s+/g, ' ').length - 5, true);
});

test('Barbara n’est plus coupée par un mot qu’elle dit elle-même (« attend », « arrête »)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/admin/barbara.js'), 'utf8');
  const MOT = src.match(/var MOT_STOP = (\/.*\/i);/)[1];
  const fn = src.match(/function sansAccent[\s\S]*?\n  function motStop[\s\S]*?\n  }\n/)[0];
  const B = { dit: '' };
  const motStop = vm.runInNewContext('var B = b; var MOT_STOP = ' + MOT + ';' + fn + '; motStop', { b: B });
  B.dit = 'Le client attend votre devis, je ne m’arrête pas là.';
  assert.equal(motStop('le client attend votre devis'), false);
  assert.equal(motStop('je ne m arrête pas'), false);
  assert.equal(motStop('Barbara'), true);
  assert.equal(motStop('stop'), true);
});

/* ---------- vidéo Simli simulée ---------- */
function avatarSimule(voixServeur) {
  const N = navigateur(voixServeur);
  const envoye = [];
  let client = null;
  const doc = { hidden: false, head: { appendChild() {} }, addEventListener() {}, createElement: () => ({ setAttribute() {}, classList: { toggle() {} }, appendChild() {} }) };
  class SimliClient {
    constructor() { client = this; this.h = {}; }
    on(ev, f) { this.h[ev] = f; }
    start() { return Promise.resolve(); }
    sendAudioData(b) { envoye.push(b.length); }
    ClearBuffer() {} stop() {}
  }
  const win = {
    document: doc, setTimeout, clearTimeout, Promise, console: { warn() {} }, Date, Math,
    MGVoix: N.V, SimliSDK: { SimliClient },
    fetch: async (u) => ({ ok: true, status: 200, json: async () => (/jeton/.test(u) ? { jeton: 'j' } : { pret: true, portraitAJour: true }) }),
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/admin/barbara-avatar.js'), 'utf8'), win);
  return { A: win.MGAvatar, N, envoye, simli: () => client };
}

test('vidéo : la vidéo se coupe en pleine réponse → Barbara finit la réponse avec sa voix habituelle (plus de silence)', async () => {
  const S = avatarSimule(() => ({ status: 200, h: { 'X-Voix': 'eleven' } }));
  await S.A.prechauffer({ appendChild() {}, classList: { toggle() {} } });
  const r = await new Promise(ok => { S.A.parler(LONG, () => ok({ fin: true }), (reste, raison) => ok({ reste, raison })); setTimeout(() => S.simli().h.error('coupure'), 30); });
  assert.ok(r.reste && r.reste.length > 20, 'la suite est dite');
  assert.match(r.raison, /vidéo/);
  assert.ok(S.envoye.length > 0);
  S.A.arreter();
});

test('vidéo : la voix ne vient pas dès la 1re phrase → toute la réponse passe d’un coup à la voix habituelle', async () => {
  const S = avatarSimule(() => ({ status: 503, json: { error: 'ElevenLabs refuse faute de crédits.' } }));
  await S.A.prechauffer({ appendChild() {}, classList: { toggle() {} } });
  const r = await new Promise(ok => S.A.parler(LONG, () => ok({ fin: true }), (reste, raison) => ok({ reste, raison })));
  assert.equal(r.reste.replace(/\s+/g, ' '), LONG.trim().replace(/\s+/g, ' '));
  assert.match(r.raison, /crédits/);
  /* on relance : tout repart */
  const S2 = avatarSimule(() => ({ status: 200, h: { 'X-Voix': 'eleven' } }));
  await S2.A.prechauffer({ appendChild() {}, classList: { toggle() {} } });
  S2.A.parler('Bonjour.', () => {}, () => assert.fail('pas de repli'));
  await new Promise(r2 => setTimeout(r2, 30));
  assert.ok(S2.envoye.length > 0);
  S.A.arreter(); S2.A.arreter();
});
