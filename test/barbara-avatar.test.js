'use strict';
/* Avatar réaliste de Barbara (server/avatar.js) : voix ElevenLabs (repli Google), visage Simli, jeton de séance. Services simulés. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { creerAvatar } = require('../server/avatar');
const { sansEnTeteWav } = require('../server/voix');

function magasin() { const m = new Map(); return { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); } }; }
const silence = { error() {}, warn() {}, log() {} };
const rep = (status, corps, bin) => ({ ok: status < 300, status, json: async () => corps, arrayBuffer: async () => new Uint8Array(bin || []).buffer });

test('voix : ElevenLabs en PCM 16 kHz pour la vidéo, MP3 sinon ; voix de femme française choisie d’office', async () => {
  const appels = [];
  const fetchFn = async (u, o = {}) => {
    appels.push({ u, o });
    if (u.endsWith('/v1/voices')) return rep(200, { voices: [{ voice_id: 'h1', name: 'Paul', labels: { gender: 'male' } }, { voice_id: 'f1', name: 'Claire', labels: { gender: 'female', accent: 'french' } }] });
    if (u.includes('/v1/text-to-speech/f1')) return rep(200, null, Buffer.from([1, 2, 3, 4]));
    return rep(404, {});
  };
  const V = creerAvatar({ store: magasin(), env: { ELEVENLABS_API_KEY: 'cle' }, log: silence, fetchFn });
  const a = await V.synthese('Bonjour Jean-Luc.', 'pcm');
  assert.equal(a.par, 'eleven'); assert.equal(a.audio.length, 4);
  const tts = appels.find(x => x.u.includes('text-to-speech'));
  assert.match(tts.u, /output_format=pcm_16000/);
  assert.equal(tts.o.headers['xi-api-key'], 'cle');
  const b = await V.synthese('Bonjour Jean-Luc.', 'mp3');
  assert.equal(b.type, 'audio/mpeg');
  assert.match(appels.filter(x => x.u.includes('text-to-speech')).pop().u, /mp3_44100_128/);
  assert.equal((await V.reglages()).voixNom, 'Claire');
});

test('voix : sans ElevenLabs, repli sur Google (WAV → PCM sans en-tête)', async () => {
  const google = { pro: () => true, synthese: async (t, n, o) => (o && o.pcm ? { pcm: Buffer.from([9, 9]) } : { mp3: Buffer.from([7]) }) };
  const V = creerAvatar({ store: magasin(), env: {}, log: silence, fetchFn: async () => rep(500, {}), voixGoogle: google });
  assert.equal((await V.synthese('Salut', 'pcm')).par, 'google');
  assert.equal((await V.synthese('Salut')).audio[0], 7);
  const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.from([16, 0, 0, 0]), Buffer.alloc(16), Buffer.from('data'), Buffer.from([4, 0, 0, 0]), Buffer.from([1, 2, 3, 4])]);
  assert.deepEqual([...sansEnTeteWav(wav)], [1, 2, 3, 4]);
});

test('visage Simli : photo envoyée une fois, suivi, puis jeton de séance avec le bon visage', async () => {
  const appels = [];
  let statut = 'processing';
  const fetchFn = async (u, o = {}) => {
    appels.push({ u, o });
    if (u.includes('/faces/trinity?')) return rep(200, { face_id: 'visage-123', message: 'en file' });
    if (u.includes('generation_status')) return rep(200, { generations: [{ face_id: 'visage-123', status: statut }] });
    if (u.endsWith('/compose/token')) return rep(200, { session_token: 'jeton-abc', warnings: [] });
    return rep(404, {});
  };
  const V = creerAvatar({ store: magasin(), env: { SIMLI_API_KEY: 'cle-simli' }, log: silence, fetchFn });
  assert.equal((await V.etat()).pret, false);
  const c = await V.creerVisage();
  assert.equal(c.faceId, 'visage-123');
  const envoi = appels.find(x => x.u.includes('/faces/trinity?'));
  assert.equal(envoi.o.headers['x-simli-api-key'], 'cle-simli');
  assert.ok(envoi.o.body instanceof FormData);
  assert.equal((await V.suivreVisage()).visage, 'encours');
  statut = 'completed';
  const e = await V.suivreVisage();
  assert.equal(e.visage, 'pret'); assert.equal(e.pret, true);
  const j = await V.jeton();
  assert.equal(j.jeton, 'jeton-abc');
  const corps = JSON.parse(appels.find(x => x.u.endsWith('/compose/token')).o.body);
  assert.equal(corps.faceId, 'visage-123'); assert.equal(corps.handleSilence, true);
  /* la clé ne sort jamais vers le navigateur */
  assert.ok(!JSON.stringify(await V.etat()).includes('cle-simli'));
});

test('Simli refuse la clé : message simple', async () => {
  const V = creerAvatar({ store: magasin(), env: { SIMLI_API_KEY: 'x', SIMLI_FACE_ID: 'f' }, log: silence, fetchFn: async () => rep(401, { detail: 'Invalid API key' }) });
  const j = await V.jeton();
  assert.match(j.erreur, /SIMLI_API_KEY/);
});

test('portrait : le visage Simli choisi devient le portrait et l’icône de Barbara (une fois par visage)', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-av-'));
  const store = magasin(); await store.set('site/reglages', { barbara: { photo: '' }, autre: 1 });
  const env = { SIMLI_API_KEY: 'k', SIMLI_FACE_ID: 'visage-gratuit-1' };
  const V = creerAvatar({ store, env, log: silence, fetchFn: async () => rep(500, {}), uploadDir: dir });
  assert.equal((await V.etat()).portraitAJour, false);
  assert.match((await V.icone(512)).fichier, /barbara-icon-512\.png$/);
  const img = t => `data:image/${t};base64,` + Buffer.alloc(600, 7).toString('base64');
  assert.equal((await V.enregistrerPortrait({ portrait: img('jpeg'), icones: { 180: img('png'), 192: img('png') } })).code, 400);
  const out = await V.enregistrerPortrait({ portrait: img('jpeg'), icones: { 180: img('png'), 192: img('png'), 512: img('png') } });
  assert.ok(out.ok); assert.match(out.portrait, /^\/media\/barbara\/portrait-visage-gratu.*\.jpg$/);
  assert.ok(fs.existsSync(path.join(dir, out.portrait.replace('/media/', ''))));
  const R = await store.get('site/reglages'); assert.equal(R.barbara.photo, out.portrait); assert.equal(R.autre, 1);
  const e = await V.etat(); assert.equal(e.portraitAJour, true); assert.equal(e.portrait, out.portrait);
  assert.ok((await V.icone(512)).fichier.startsWith(dir));
  assert.ok((await V.enregistrerPortrait({ portrait: img('jpeg'), icones: {} })).deja);
  env.SIMLI_FACE_ID = 'autre-visage'; /* autre visage choisi : on reprend l'icône d'origine jusqu'à la prochaine vidéo */
  assert.equal((await V.etat()).portraitAJour, false);
  assert.match((await V.icone(180)).fichier, /barbara-icon-180\.png$/);
});

test('voix : les voix ajoutées dans ElevenLabs (bibliothèque) arrivent en premier, toutes pages lues ; Voice ID collé vérifié', async () => {
  const fetchFn = async u => {
    if (u.includes('/v2/voices') && !u.includes('next_page_token')) return rep(200, { voices: [{ voice_id: 'p1', name: 'Rachel', category: 'premade', labels: { gender: 'female' } }], has_more: true, next_page_token: 'x' });
    if (u.includes('/v2/voices')) return rep(200, { voices: [{ voice_id: 'sv1', name: 'Astrid', category: 'professional', labels: { gender: 'female', accent: 'swedish' } }], has_more: false });
    if (u.endsWith('/v1/voices/Astrid12345abc')) return rep(200, { voice_id: 'Astrid12345abc', name: 'Astrid suave', category: 'professional' });
    return rep(404, {});
  };
  const V = creerAvatar({ store: magasin(), env: { ELEVENLABS_API_KEY: 'cle' }, log: silence, fetchFn });
  const l = await V.voixListe();
  assert.deepEqual(l.voix.map(v => v.id), ['sv1', 'p1']);
  assert.equal(l.voix[0].perso, true);
  assert.equal((await V.voixParId('Astrid12345abc')).voix.nom, 'Astrid suave');
  assert.equal((await V.voixParId('inconnu12345')).code, 400);
  assert.equal((await V.voixParId('pas bon !')).code, 400);
});

test('voix : le message rouge ElevenLabs s’efface dès que la voix remarche', async () => {
  let refus = true;
  const fetchFn = async u => {
    if (u.includes('text-to-speech')) return refus ? rep(401, { detail: { status: 'quota_exceeded', message: 'This request exceeds your quota.' } }) : rep(200, null, Buffer.from([1, 2]));
    return rep(404, {});
  };
  const V = creerAvatar({ store: magasin(), env: { ELEVENLABS_API_KEY: 'cle', ELEVENLABS_VOICE_ID: 'v1' }, log: silence, fetchFn });
  await V.synthese('Bonjour', 'mp3');
  const R = await V.reglages();
  assert.match(R.voixErreur, /crédits/); assert.match(R.voixErreur, /exceeds your quota/); assert.ok(R.voixErreurAt);
  refus = false;
  assert.equal((await V.synthese('Bonjour', 'mp3')).par, 'eleven');
  assert.equal((await V.reglages()).voixErreur, '');
});

test('voix : clé sans le droit Voices = message sur les droits (pas « clé fausse »)', () => {
  const { expliquerEleven } = require('../server/avatar');
  assert.match(expliquerEleven({ detail: { status: 'missing_permissions', message: 'The API key you used is missing the permission voices_read.' } }, 401), /droits/);
  assert.match(expliquerEleven({ detail: { status: 'invalid_api_key' } }, 401), /pas bonne/);
});

test('voix : vitesse 1,1 par défaut envoyée à ElevenLabs, bornée 0,7–1,2', async () => {
  const { vitesseDe } = require('../server/avatar');
  assert.equal(vitesseDe({}), 1.1); assert.equal(vitesseDe({ vitesse: 3 }), 1.2); assert.equal(vitesseDe({ vitesse: 0.2 }), 0.7); assert.equal(vitesseDe({ vitesse: 0.95 }), 0.95);
  let corps = null;
  const store = magasin();
  const V = creerAvatar({ store, env: { ELEVENLABS_API_KEY: 'cle', ELEVENLABS_VOICE_ID: 'v1' }, log: silence, fetchFn: async (u, o) => { if (u.includes('text-to-speech')) { corps = JSON.parse(o.body); return rep(200, null, [1, 2]); } return rep(404, {}); } });
  await V.synthese('Salut', 'mp3'); assert.equal(corps.voice_settings.speed, 1.1);
  await V.ecrire({ vitesse: 1.2 }); await V.synthese('Salut', 'mp3'); assert.equal(corps.voice_settings.speed, 1.2); /* pas resservie du cache */
});
