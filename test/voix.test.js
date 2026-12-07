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

test('écoute mains libres : PCM 16 kHz envoyé à Google Speech-to-Text, texte rendu', async () => {
  let envoi;
  const V = creerVoix({ store: memoire(), env: { GOOGLE_TTS_KEY: 'x' }, log: {}, fetchFn: async (u, o) => { envoi = { u, b: JSON.parse(o.body) }; return { ok: true, status: 200, json: async () => ({ results: [{ alternatives: [{ transcript: '24 Coca au local 1' }] }, { alternatives: [{ transcript: 'question suivante' }] }] }) }; } });
  const r = await V.transcrire(Buffer.alloc(32000));
  assert.equal(r.texte, '24 Coca au local 1 question suivante');
  assert.match(envoi.u, /speech\.googleapis\.com\/v1\/speech:recognize/);
  assert.equal(envoi.b.config.encoding, 'LINEAR16'); assert.equal(envoi.b.config.sampleRateHertz, 16000); assert.equal(envoi.b.config.languageCode, 'fr-FR');
  assert.equal((await V.transcrire(Buffer.alloc(100))).texte, '', 'trop court = bruit');
  assert.equal((await creerVoix({ store: memoire(), env: {}, log: {} }).transcrire(Buffer.alloc(32000))).code, 404);
  assert.match(expliquer('Cloud Speech-to-Text API has not been used in project 1 before or it is disabled', 'Cloud Speech-to-Text API'), /Speech-to-Text/);
});

test('écoute : mots de commande en fin de phrase', () => {
  global.window = {}; global.document = {};
  require('../public/js/ecoute.js');
  const c = window.MGEcoute.commande;
  assert.deepEqual(c('24 Coca au congel 2, question suivante.'), { cmd: 'suivant', reste: '24 Coca au congel 2' });
  assert.deepEqual(c('Metro, c’est tout'), { cmd: 'suivant', reste: 'Metro' });
  assert.equal(c('valider').cmd, 'valider');
  assert.equal(c('Arrête la conversation').cmd, 'arret');
  assert.deepEqual(c('la semaine suivante'), { cmd: '', reste: 'la semaine suivante' });
  /* « terminé » (Jean-Luc 2026-12-07) */
  assert.deepEqual(c('Les chaises de Dupont sont revenues, terminé.'), { cmd: 'suivant', reste: 'Les chaises de Dupont sont revenues' });
  assert.deepEqual(c('Terminé'), { cmd: 'suivant', reste: '' });
  assert.equal(c('12 Coca au local 1 terminer').cmd, 'suivant');
  assert.equal(c('c\'est terminé').cmd, 'suivant');
  assert.equal(window.MGEcoute.motDe('suivant'), 'terminé');
  delete global.window; delete global.document;
});

test('écoute : mots choisis dans le back-office, en plus des mots prévus', () => {
  global.window = { MGVoix: { mots: { suivant: ['top', 'à toi'], valider: ['go'] } } }; global.document = {};
  delete require.cache[require.resolve('../public/js/ecoute.js')];
  require('../public/js/ecoute.js');
  const c = window.MGEcoute.commande;
  assert.deepEqual(c('24 Coca au congel 2, top.'), { cmd: 'suivant', reste: '24 Coca au congel 2' });
  assert.deepEqual(c('Metro à toi'), { cmd: 'suivant', reste: 'Metro' });
  assert.equal(c('go').cmd, 'valider');
  assert.equal(c('question suivante').cmd, 'suivant');
  assert.equal(window.MGEcoute.motDe('suivant'), 'top');
  assert.equal(window.MGEcoute.motDe('arret'), 'arrête la conversation');
  delete global.window; delete global.document;
});
