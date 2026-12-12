'use strict';
/* Avatar réaliste de Barbara (Jean-Luc, 2026-12-12 : « rendre l'avatar plus humain, que sa voix et ses lèvres s'articulent avec les phrases »).
 * - Voix : ElevenLabs (clé ELEVENLABS_API_KEY dans Railway), voix choisie dans Mon espace ; sinon la voix Google (server/voix.js).
 * - Visage : Simli (clé SIMLI_API_KEY dans Railway) : le visage est fabriqué UNE fois chez Simli à partir de la photo de Barbara
 *   (bouton dans Mon espace), puis chaque séance vidéo reçoit la voix (PCM 16 bits 16 kHz) et renvoie la vidéo aux lèvres synchronisées.
 * - Rien ne marche ? Le site garde l'animation gratuite (public/admin/barbara-visage.js) et la voix habituelle.
 * Les clés restent sur le serveur : le navigateur reçoit seulement un jeton Simli valable 5 minutes. */
const fs = require('fs');
const path = require('path');

const CLE = '_barbaraAvatar';
const SIMLI = 'https://api.simli.ai';
const ELEVEN = 'https://api.elevenlabs.io';
const PHOTO = path.join(__dirname, '..', 'public', 'admin', 'barbara', 'scene.webp');

function creerAvatar({ store, env = process.env, log = console, fetchFn = (...a) => fetch(...a), voixGoogle = null }) {
  const cleSimli = () => String(env.SIMLI_API_KEY || '').trim();
  const cleEleven = () => String(env.ELEVENLABS_API_KEY || '').trim();
  const reglages = async () => (await store.get(CLE)) || {};
  const ecrire = async (maj) => { const R = { ...(await reglages()), ...maj, at: new Date().toISOString() }; await store.set(CLE, R); return R; };
  const faceId = async () => String(env.SIMLI_FACE_ID || '').trim() || (await reglages()).faceId || '';
  const MAX_JOUR = Math.max(1000, +env.ELEVENLABS_MAX_JOUR || 60000); /* caractères ElevenLabs par jour au plus (garde-fou du coût) */
  let jour = '', lus = 0;
  const cache = new Map();

  async function etat() {
    const R = await reglages(), f = await faceId();
    return {
      simli: !!cleSimli(), eleven: !!cleEleven(), google: !!(voixGoogle && voixGoogle.pro()),
      faceId: f ? f.slice(0, 8) + '…' : '', visage: f ? (R.visageStatut || 'pret') : (R.visageStatut || ''), visageMsg: R.visageMsg || '',
      actif: R.actif !== false, voixId: R.voixId || '', voixNom: R.voixNom || '',
      pret: !!(cleSimli() && f && R.actif !== false && (R.visageStatut || 'pret') === 'pret'),
    };
  }

  /* ---------- voix ElevenLabs ---------- */
  async function voixListe() {
    if (!cleEleven()) return { erreur: 'Clé ElevenLabs absente.', code: 404 };
    let r, d;
    try { r = await fetchFn(ELEVEN + '/v1/voices', { headers: { 'xi-api-key': cleEleven() } }); d = await r.json().catch(() => ({})); }
    catch (e) { return { erreur: 'ElevenLabs ne répond pas.', code: 502 }; }
    if (!r.ok) return { erreur: expliquerEleven(d, r.status), code: 502 };
    const L = (d.voices || []).map(v => ({ id: v.voice_id, nom: v.name, genre: v.labels?.gender || '', accent: v.labels?.accent || '', langue: v.labels?.language || '', desc: v.labels?.description || v.description || '', apercu: v.preview_url || '', categorie: v.category || '' }));
    const note = v => (/female|femme/i.test(v.genre) ? 4 : 0) + (/fr|french|fran/i.test(v.langue + ' ' + v.accent) ? 3 : 0);
    return { voix: L.sort((a, b) => note(b) - note(a) || a.nom.localeCompare(b.nom)) };
  }
  async function voixChoisie() {
    const R = await reglages();
    if (R.voixId) return R.voixId;
    if (env.ELEVENLABS_VOICE_ID) return String(env.ELEVENLABS_VOICE_ID).trim();
    const l = await voixListe(); /* pas encore choisie : une voix de femme, française si possible */
    const v = (l.voix || [])[0];
    if (v) { await ecrire({ voixId: v.id, voixNom: v.nom }); return v.id; }
    return '';
  }
  /* texte → { audio, type } ; format 'pcm' = PCM 16 bits 16 kHz mono (pour Simli), sinon MP3 */
  async function synthese(texte, format = 'mp3') {
    texte = String(texte || '').replace(/\s+/g, ' ').trim().slice(0, 900);
    if (!texte) return { erreur: 'Texte vide.', code: 400 };
    const pcm = format === 'pcm';
    if (cleEleven()) {
      const vid = await voixChoisie();
      if (vid) {
        const k = vid + '|' + format + '|' + texte;
        if (cache.has(k)) return cache.get(k);
        const auj = new Date().toISOString().slice(0, 10);
        if (auj !== jour) { jour = auj; lus = 0; }
        if (lus + texte.length <= MAX_JOUR) {
          lus += texte.length;
          try {
            const r = await fetchFn(ELEVEN + '/v1/text-to-speech/' + encodeURIComponent(vid) + '?output_format=' + (pcm ? 'pcm_16000' : 'mp3_44100_128'), {
              method: 'POST', headers: { 'xi-api-key': cleEleven(), 'Content-Type': 'application/json', Accept: pcm ? 'audio/pcm' : 'audio/mpeg' },
              body: JSON.stringify({ text: texte, model_id: env.ELEVENLABS_MODEL || 'eleven_multilingual_v2', voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true } }),
            });
            if (r.ok) {
              const out = { audio: Buffer.from(await r.arrayBuffer()), type: pcm ? 'application/octet-stream' : 'audio/mpeg', par: 'eleven' };
              cache.set(k, out); if (cache.size > 300) cache.delete(cache.keys().next().value);
              return out;
            }
            const d = await r.json().catch(() => ({}));
            log.error?.('[avatar] ElevenLabs', r.status, JSON.stringify(d).slice(0, 300));
            await ecrire({ voixErreur: expliquerEleven(d, r.status) });
          } catch (e) { log.error?.('[avatar] ElevenLabs', e.message); }
        } else log.warn?.('[avatar] limite ElevenLabs du jour atteinte');
      }
    }
    /* repli : la voix Google */
    if (voixGoogle && voixGoogle.pro()) {
      if (!pcm) { const g = await voixGoogle.synthese(texte); return g.mp3 ? { audio: g.mp3, type: 'audio/mpeg', par: 'google' } : g; }
      const g = await voixGoogle.synthese(texte, null, { pcm: true });
      return g.pcm ? { audio: g.pcm, type: 'application/octet-stream', par: 'google' } : g;
    }
    return { erreur: 'Voix naturelle non branchée.', code: 404 };
  }

  /* ---------- visage Simli ---------- */
  async function simli(chemin, opts = {}) {
    let r, d;
    try { r = await fetchFn(SIMLI + chemin, { ...opts, headers: { 'x-simli-api-key': cleSimli(), ...(opts.headers || {}) } }); d = await r.json().catch(() => ({})); }
    catch (e) { return { ok: false, status: 0, d: { detail: 'Simli ne répond pas : ' + e.message } }; }
    return { ok: r.ok, status: r.status, d };
  }
  async function creerVisage(nom = 'Barbara Magnolia') {
    if (!cleSimli()) return { erreur: 'Clé Simli absente : ajoutez SIMLI_API_KEY dans Railway.', code: 400 };
    const img = fs.readFileSync(PHOTO);
    const fd = new FormData();
    fd.append('image', new Blob([img], { type: 'image/webp' }), 'barbara.webp');
    const { ok, status, d } = await simli('/faces/trinity?face_name=' + encodeURIComponent(nom), { method: 'POST', body: fd });
    if (!ok || !d.face_id) {
      const msg = expliquerSimli(d, status);
      await ecrire({ visageStatut: 'echec', visageMsg: msg });
      return { erreur: msg, code: 502 };
    }
    await ecrire({ faceId: d.face_id, visageStatut: 'encours', visageMsg: String(d.message || ''), visageDemande: new Date().toISOString() });
    return { ok: true, faceId: d.face_id, message: d.message || '' };
  }
  async function suivreVisage() {
    const R = await reglages();
    if (!cleSimli() || !R.faceId || R.visageStatut !== 'encours') return etat();
    const { ok, d } = await simli('/faces/trinity/generation_status?face_id=' + encodeURIComponent(R.faceId));
    if (ok) {
      const g = (d.generations || []).find(x => x.face_id === R.faceId) || d;
      const s = String(g.status || d.status || '').toLowerCase();
      if (/complet|done|ready|success|finish|succeed/.test(s)) await ecrire({ visageStatut: 'pret', visageMsg: '' });
      else if (/fail|error|reject|cancel/.test(s)) await ecrire({ visageStatut: 'echec', visageMsg: String(g.error || g.message || d.detail || 'Simli n’a pas pu fabriquer le visage.') });
      else await ecrire({ visageMsg: (d.queue_position != null ? 'Place dans la file d’attente : ' + d.queue_position + '. ' : '') + (s ? 'État : ' + s : '') });
    }
    /* l'état de Simli ne dit rien de clair après 3 minutes : on essaie une séance, qui marche seulement si le visage est prêt */
    const R2 = await reglages();
    if (R2.visageStatut === 'encours' && Date.now() - Date.parse(R2.visageDemande || 0) > 3 * 60e3) await jeton();
    return etat();
  }
  async function jeton() {
    const f = await faceId();
    if (!cleSimli() || !f) return { erreur: 'Avatar non prêt.', code: 404 };
    const { ok, status, d } = await simli('/compose/token', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faceId: f, handleSilence: true, maxSessionLength: 900, maxIdleTime: 150 }),
    });
    if (!ok || !d.session_token) {
      const msg = expliquerSimli(d, status);
      log.error?.('[avatar] Simli jeton', status, msg);
      if (/face|not ready|processing|generat/i.test(msg)) await ecrire({ visageStatut: 'encours', visageMsg: msg });
      return { erreur: msg, code: 502 };
    }
    if ((await reglages()).visageStatut === 'encours') await ecrire({ visageStatut: 'pret', visageMsg: '' });
    return { jeton: d.session_token };
  }
  return { etat, voixListe, voixChoisie, synthese, creerVisage, suivreVisage, jeton, reglages, ecrire };
}

function expliquerSimli(d, status) {
  const t = typeof d?.detail === 'string' ? d.detail : JSON.stringify(d?.detail || d || {}).slice(0, 300);
  if (status === 401 || /api key|unauthori|invalid key/i.test(t)) return 'La clé SIMLI_API_KEY n’est pas bonne : recopiez-la dans Railway (sans espace).';
  if (status === 402 || /credit|quota|payment|plan/i.test(t)) return 'Simli demande un abonnement ou des crédits (simli.com › Billing).';
  return 'Simli : ' + (t || 'erreur ' + status);
}
function expliquerEleven(d, status) {
  const t = JSON.stringify(d?.detail || d || {}).slice(0, 300);
  if (status === 401 || /invalid_api_key|unauthori/i.test(t)) return 'La clé ELEVENLABS_API_KEY n’est pas bonne : recopiez-la dans Railway (sans espace).';
  if (/quota|credits|limit/i.test(t)) return 'ElevenLabs : crédits du mois épuisés (elevenlabs.io › abonnement).';
  if (/missing_permissions|permission/i.test(t)) return 'La clé ElevenLabs n’a pas les droits « Text to Speech » et « Voices » : recréez-la avec ces droits.';
  return 'ElevenLabs : ' + (t || 'erreur ' + status);
}

function routes({ A, store, wrap, sameSite, json, limiter, log, env = process.env, estProprio, audit, voixGoogle }) {
  const V = creerAvatar({ store, env, log, voixGoogle });
  const jetons = limiter(60, 60 * 60e3), phrases = limiter(400, 10 * 60e3);
  const proprio = (req, res) => { if (estProprio(req.ctx)) return true; res.status(403).json({ error: 'Réservé au propriétaire.' }); return false; };
  /* pour toute personne qui a Barbara */
  A.get('/barbara/avatar', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await V.etat())));
  A.post('/barbara/avatar/jeton', sameSite, wrap(async (req, res) => {
    if (!jetons(req.ctx.uid || req.ip)) return res.status(429).json({ error: 'Trop de séances, réessayez plus tard.' });
    const out = await V.jeton();
    if (out.erreur) return res.status(out.code || 502).json({ error: out.erreur });
    res.set('Cache-Control', 'no-store').json(out);
  }));
  A.post('/barbara/voix', sameSite, json, wrap(async (req, res) => {
    if (!phrases(req.ctx.uid || req.ip)) return res.status(429).json({ error: 'Trop de phrases, réessayez dans quelques minutes.' });
    const out = await V.synthese(req.body?.texte, req.body?.format === 'pcm' ? 'pcm' : 'mp3');
    if (out.erreur) return res.status(out.code || 400).json({ error: out.erreur });
    res.set('Cache-Control', 'private, max-age=86400').set('X-Voix', out.par || '').type(out.type).send(out.audio);
  }));
  /* Mon espace (propriétaire) */
  A.get('/barbara-avatar', wrap(async (req, res) => { if (!proprio(req, res)) return; res.set('Cache-Control', 'no-store').json({ ...(await V.suivreVisage()), voixErreur: (await V.reglages()).voixErreur || '' }); }));
  A.get('/barbara-avatar/voix', wrap(async (req, res) => { if (!proprio(req, res)) return; const l = await V.voixListe(); if (l.erreur) return res.status(l.code || 502).json({ error: l.erreur }); res.json({ ...l, choisie: await V.voixChoisie() }); }));
  A.post('/barbara-avatar', sameSite, json, wrap(async (req, res) => {
    if (!proprio(req, res)) return;
    const maj = {};
    if (req.body?.actif !== undefined) maj.actif = req.body.actif !== false;
    if (req.body?.voixId) { maj.voixId = String(req.body.voixId).slice(0, 64); maj.voixNom = String(req.body.voixNom || '').slice(0, 80); maj.voixErreur = ''; }
    await V.ecrire(maj);
    audit?.(req.ctx, 'Barbara : avatar réaliste ' + JSON.stringify(maj), CLE);
    res.json(await V.etat());
  }));
  A.post('/barbara-avatar/visage', sameSite, wrap(async (req, res) => {
    if (!proprio(req, res)) return;
    const out = await V.creerVisage();
    if (out.erreur) return res.status(out.code || 502).json({ error: out.erreur });
    audit?.(req.ctx, 'Barbara : visage Simli demandé', CLE);
    res.json({ ...(await V.etat()), message: out.message });
  }));
  return V;
}

module.exports = { creerAvatar, routes, expliquerSimli, expliquerEleven };
