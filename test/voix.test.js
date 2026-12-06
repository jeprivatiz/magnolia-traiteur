'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { creerVoix, expliquer, VOIX } = require('../server/voix');

const memoire = () => { const m = new Map(); return { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); } }; };

test('voix : sans clé Google, le téléphone parle ; avec la clé, MP3 de la voix choisie, en cache', async () => {
  const sans = creerVoix({ store: memoire(), env: {}, log: {} });
  assert.equal(sans.pro(), false);
  assert.equal((await sans.synthese('Bonjour')).code, 404);
  const appels = [];
  const store = memoire();
  const V = creerVoix({ store, env: { GOOGLE_TTS_KEY: ' cle ' }, log: {}, fetchFn: async (u, o) => { appels.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ audioContent: Buffer.from('mp3').toString('base64') }) }; } });
  assert.equal(V.pro(), true);
  assert.equal(await V.voixChoisie(), 'fr-FR-Chirp3-HD-Aoede');
  const a = await V.synthese('Il reste 24 Coca au Congel 2.');
  assert.equal(a.mp3.toString(), 'mp3');
  await V.synthese('Il reste 24 Coca au Congel 2.');
  assert.equal(appels.length, 1, 'deuxième lecture prise dans le cache');
  assert.equal(appels[0].voice.name, 'fr-FR-Chirp3-HD-Aoede'); assert.equal(appels[0].voice.languageCode, 'fr-FR');
  await store.set('voix/reglages', { nom: 'fr-FR-Chirp3-HD-Kore' });
  await V.synthese('Autre phrase');
  assert.equal(appels[1].voice.name, 'fr-FR-Chirp3-HD-Kore');
  assert.ok(VOIX.every(v => /^fr-FR-Chirp3-HD-/.test(v.id)));
});

test('voix : erreur Google expliquée simplement', async () => {
  const V = creerVoix({ store: memoire(), env: { GOOGLE_TTS_KEY: 'x' }, log: {}, fetchFn: async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'Cloud Text-to-Speech API has not been used in project 1 before or it is disabled.' } }) }) });
  const r = await V.synthese('Bonjour');
  assert.equal(r.code, 502);
  assert.match(expliquer(r.detail), /activer « Cloud Text-to-Speech API »/);
  assert.match(expliquer('API key not valid. Please pass a valid API key.'), /clé GOOGLE_TTS_KEY/);
});
