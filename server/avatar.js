'use strict';
/* Avatar réaliste de Barbara (Jean-Luc, 2026-12-12 : « rendre l'avatar plus humain, que sa voix et ses lèvres s'articulent avec les phrases »).
 * - Voix : ElevenLabs (clé ELEVENLABS_API_KEY dans Railway), voix choisie dans Mon espace ; sinon la voix Google (server/voix.js).
 * - Visage : Simli (clé SIMLI_API_KEY dans Railway) : un visage gratuit de la bibliothèque Simli (son Face ID dans SIMLI_FACE_ID),
 *   ou un visage fabriqué chez Simli d'après la photo de Barbara (abonnement Simli, bouton dans Mon espace) ; puis chaque séance vidéo reçoit la voix (PCM 16 bits 16 kHz) et renvoie la vidéo aux lèvres synchronisées.
 * - Rien ne marche ? Le site garde l'animation gratuite (public/admin/barbara-visage.js) et la voix habituelle.
 * Les clés restent sur le serveur : le navigateur reçoit seulement un jeton Simli valable 5 minutes. */
const fs = require('fs');
const path = require('path');

const CLE = '_barbaraAvatar';
/* vitesse de la voix ElevenLabs (0,7 à 1,2 ; 1 = normale). Jean-Luc (2026-12-12) : « un petit peu plus vite » → 1,1 par défaut */
const VITESSE = 1.1;
const vitesseDe = R => { const v = +R?.vitesse; return Number.isFinite(v) && v > 0 ? Math.min(1.2, Math.max(0.7, Math.round(v * 100) / 100)) : VITESSE; };
const SIMLI = 'https://api.simli.ai';
const ELEVEN = 'https://api.elevenlabs.io';
const PHOTO = path.join(__dirname, '..', 'public', 'admin', 'barbara', 'scene.webp');

function creerAvatar({ store, env = process.env, log = console, fetchFn = (...a) => fetch(...a), voixGoogle = null, uploadDir = null, sante = null }) {
  const cleSimli = () => String(env.SIMLI_API_KEY || '').trim();
  const cleEleven = () => String(env.ELEVENLABS_API_KEY || '').trim();
  const reglages = async () => (await store.get(CLE)) || {};
  const ecrire = async (maj) => { const R = { ...(await reglages()), ...maj, at: new Date().toISOString() }; await store.set(CLE, R); return R; };
  const faceId = async () => String(env.SIMLI_FACE_ID || '').trim() || (await reglages()).faceId || '';
  const MAX_JOUR = Math.max(1000, +env.ELEVENLABS_MAX_JOUR || 60000); /* caractères ElevenLabs par jour au plus (garde-fou du coût) */
  let jour = '', lus = 0;
  const cache = new Map();
  /* minutes de vidéo Simli (2026-12-13) : Simli ne donne pas son compteur, on compte nous-mêmes les minutes de séance ouvertes.
     Quota réglable dans Mon espace (200 min = offre gratuite) ; à 95 % la vidéo se coupe toute seule (visage animé gratuit à la place). */
  const quotaSimli = R => Math.max(1, +R.simliQuota || +env.SIMLI_MINUTES || 200);
  const minutesSimli = R => Math.round((R.simliSec || 0) / 6) / 10;
  const simliEpuise = R => minutesSimli(R) >= quotaSimli(R) * 0.95;
  async function compterSimli(sec) {
    sec = Math.max(0, Math.min(1800, +sec || 0)); if (!sec) return;
    const R = await ecrire({ simliSec: ((await reglages()).simliSec || 0) + sec });
    const m = minutesSimli(R), q = quotaSimli(R);
    if (m >= q * 0.95) sante?.signaler('simli-minutes', { texte: `Vidéo de Barbara : ${Math.round(m)} minutes Simli utilisées sur ${q}. La vidéo est coupée, Barbara parle avec son visage animé gratuit.`, conseil: 'Prendre une offre Simli (simli.com › Billing), puis dans Mon espace › Santé de Barbara, indiquer les minutes de l’offre et remettre le compteur à zéro.' });
    else if (m >= q * 0.8) sante?.signaler('simli-minutes', { niveau: 'attention', texte: `Vidéo de Barbara : ${Math.round(m)} minutes Simli utilisées sur ${q}.`, conseil: 'Prendre une offre Simli avant d’être à court (simli.com › Billing).' });
  }
  /* crédits ElevenLabs du mois (lus chez ElevenLabs au plus toutes les 30 min) : à 97 % on passe directement à la voix Google */
  let abo = null, aboA = 0;
  async function abonnementEleven(force) {
    if (!cleEleven()) return null;
    if (!force && Date.now() - aboA < 30 * 60e3) return abo; /* lu il y a moins de 30 min (ou lecture en cours) */
    aboA = Date.now();
    try {
      const r = await fetchFn(ELEVEN + '/v1/user/subscription', { headers: { 'xi-api-key': cleEleven() } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !(+d.character_limit > 0)) return abo;
      abo = { utilises: +d.character_count || 0, limite: +d.character_limit, offre: String(d.tier || ''), renouvele: d.next_character_count_reset_unix ? new Date(d.next_character_count_reset_unix * 1000).toISOString() : '' };
      const part = abo.utilises / abo.limite;
      if (part >= 0.97) sante?.signaler('eleven-credits', { texte: `Voix ElevenLabs : crédits du mois épuisés (${abo.utilises.toLocaleString('fr-FR')} caractères sur ${abo.limite.toLocaleString('fr-FR')}). Barbara parle avec la voix Google.`, conseil: 'Passer à l’offre ElevenLabs supérieure ou attendre le renouvellement' + (abo.renouvele ? ' du ' + new Date(abo.renouvele).toLocaleDateString('fr-FR') : '') + '.' });
      else if (part >= 0.8) sante?.signaler('eleven-credits', { niveau: 'attention', texte: `Voix ElevenLabs : ${Math.round(part * 100)} % des caractères du mois utilisés.`, conseil: 'Prévoir l’offre ElevenLabs supérieure si l’équipe s’en sert beaucoup.' });
      else sante?.effacer('eleven-credits');
    } catch (e) { /* ElevenLabs injoignable : on garde la dernière lecture */ }
    return abo;
  }

  async function etat() {
    const R = await reglages(), f = await faceId();
    return {
      simli: !!cleSimli(), eleven: !!cleEleven(), google: !!(voixGoogle && voixGoogle.pro()),
      faceId: f ? f.slice(0, 8) + '…' : '', visage: f ? (R.visageStatut || 'pret') : (R.visageStatut || ''), visageMsg: R.visageMsg || '',
      actif: R.actif !== false, voixId: R.voixId || '', voixNom: R.voixNom || '', vitesse: vitesseDe(R),
      portrait: R.portraitFace && R.portraitFace === f ? (R.portrait || '') : '', portraitAJour: !f || R.portraitFace === f,
      pret: !!(cleSimli() && f && R.actif !== false && (R.visageStatut || 'pret') === 'pret' && !simliEpuise(R)),
      simliMinutes: minutesSimli(R), simliQuota: quotaSimli(R), simliEpuise: simliEpuise(R), simliErreur: R.simliErreur || '', simliErreurAt: R.simliErreurAt || '',
    };
  }

  /* ---------- voix ElevenLabs ---------- */
  /* toutes les voix du compte : les voix d'origine d'ElevenLabs ET celles que Jean-Luc ajoute (bibliothèque, Voice Design, clonées).
     /v2/voices (par pages de 100) ; repli sur /v1/voices. Ses voix ajoutées passent en premier (Jean-Luc, 2026-12-12 : il ne les voyait pas). */
  async function voixListe() {
    if (!cleEleven()) return { erreur: 'Clé ElevenLabs absente.', code: 404 };
    const H = { headers: { 'xi-api-key': cleEleven() } };
    let brut = null, err = null;
    try {
      const tout = []; let jeton = '';
      for (let i = 0; i < 6; i++) {
        const r = await fetchFn(ELEVEN + '/v2/voices?page_size=100' + (jeton ? '&next_page_token=' + encodeURIComponent(jeton) : ''), H);
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { err = { d, status: r.status }; break; }
        tout.push(...(d.voices || []));
        if (!d.has_more || !d.next_page_token) { brut = tout; break; }
        jeton = d.next_page_token;
      }
      if (!brut && !err) brut = tout;
    } catch (e) { err = { d: {}, status: 0 }; }
    if (!brut) {
      let r, d;
      try { r = await fetchFn(ELEVEN + '/v1/voices', H); d = await r.json().catch(() => ({})); }
      catch (e) { return { erreur: 'ElevenLabs ne répond pas.', code: 502 }; }
      if (!r.ok) return { erreur: expliquerEleven(d, r.status), code: 502 };
      brut = d.voices || [];
    }
    const L = brut.map(versVoix);
    const note = v => (v.perso ? 10 : 0) + (/female|femme/i.test(v.genre) ? 4 : 0) + (/fr|french|fran/i.test(v.langue + ' ' + v.accent) ? 3 : 0);
    return { voix: L.sort((a, b) => note(b) - note(a) || a.nom.localeCompare(b.nom)) };
  }
  const versVoix = v => ({ id: v.voice_id, nom: v.name, genre: v.labels?.gender || '', accent: v.labels?.accent || '', langue: v.labels?.language || '', desc: v.labels?.description || v.description || '', apercu: v.preview_url || '', categorie: v.category || '', perso: !!v.category && v.category !== 'premade' });
  /* une voix par son Voice ID (collé par Jean-Luc) : on vérifie qu'elle existe et on lit son nom */
  async function voixParId(id) {
    id = String(id || '').trim();
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return { erreur: 'Ce Voice ID n’a pas la bonne forme (lettres et chiffres, sans espace).', code: 400 };
    if (!cleEleven()) return { erreur: 'Clé ElevenLabs absente.', code: 404 };
    let r, d;
    try { r = await fetchFn(ELEVEN + '/v1/voices/' + id, { headers: { 'xi-api-key': cleEleven() } }); d = await r.json().catch(() => ({})); }
    catch (e) { return { erreur: 'ElevenLabs ne répond pas.', code: 502 }; }
    if (r.status === 404 || r.status === 400) return { erreur: 'ElevenLabs ne connaît pas ce Voice ID dans votre compte : ajoutez d’abord la voix à « My Voices ».', code: 400 };
    if (!r.ok) return { erreur: expliquerEleven(d, r.status), code: 502 };
    return { voix: versVoix(d) };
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
  /* ElevenLabs refuse au-delà de quelques demandes simultanées (429 « too_many_concurrent_requests ») : on en fait passer
     2 à la fois, avec un délai et des essais, pour que toute une réponse garde la même voix (Jean-Luc, 2026-12-12 :
     « la voix change de temps en temps »). */
  /* 2026-12-13 (toute l'équipe) : l'offre Creator accepte 5 demandes à la fois → 4 ; une phrase qui ne vient pas en 8 s part en voix Google (2 essais au plus) */
  const SIMULT = Math.max(1, +env.ELEVENLABS_SIMULT || 4), ESSAIS = 2, DELAI = Math.max(1000, +env.ELEVENLABS_DELAI_MS || 8000);
  let enCours = 0; const file = [];
  const prendre = () => new Promise(ok => { if (enCours < SIMULT) { enCours++; ok(); } else file.push(ok); });
  const rendre = () => { const f = file.shift(); if (f) f(); else enCours--; };
  const pause = ms => new Promise(ok => setTimeout(ok, ms));
  async function appelEleven(vid, texte, pcm, vit) {
    let dernier = null;
    for (let i = 0; i < ESSAIS; i++) {
      if (i) await pause(env.ELEVENLABS_PAUSE_MS != null ? +env.ELEVENLABS_PAUSE_MS : 600 * i);
      await prendre();
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const minuteur = ctl ? setTimeout(() => ctl.abort(), DELAI) : null;
      try {
        const r = await fetchFn(ELEVEN + '/v1/text-to-speech/' + encodeURIComponent(vid) + '?output_format=' + (pcm ? 'pcm_16000' : 'mp3_44100_128'), {
          method: 'POST', headers: { 'xi-api-key': cleEleven(), 'Content-Type': 'application/json', Accept: pcm ? 'audio/pcm' : 'audio/mpeg' },
          body: JSON.stringify({ text: texte, model_id: env.ELEVENLABS_MODEL || 'eleven_multilingual_v2', voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true, speed: vit } }),
          signal: ctl ? ctl.signal : undefined,
        });
        if (r.ok) return { audio: Buffer.from(await r.arrayBuffer()) };
        const d = await r.json().catch(() => ({}));
        log.error?.('[avatar] ElevenLabs', r.status, JSON.stringify(d).slice(0, 300));
        dernier = { message: expliquerEleven(d, r.status), status: r.status };
        /* clé fausse, plus de crédits, voix inconnue : réessayer ne sert à rien */
        if (r.status !== 429 && r.status < 500 && r.status !== 408) break;
      } catch (e) {
        log.error?.('[avatar] ElevenLabs', e.name === 'AbortError' ? 'délai dépassé' : e.message);
        dernier = { message: e.name === 'AbortError' ? 'ElevenLabs n’a pas répondu à temps (plus de ' + Math.round(DELAI / 1000) + ' s).' : 'ElevenLabs ne répond pas (' + e.message + ').' };
      } finally { if (minuteur) clearTimeout(minuteur); rendre(); }
    }
    return { erreur: dernier };
  }
  /* texte → { audio, type, par } ; format 'pcm' = PCM 16 bits 16 kHz mono (pour Simli), sinon MP3.
     voix : 'eleven' = ElevenLabs seulement (pas de repli Google : c'est le navigateur qui décide pour toute la réponse),
            'google' = Google directement ; sinon ElevenLabs puis Google. */
  async function synthese(texte, format = 'mp3', voix = '') {
    texte = String(texte || '').replace(/\s+/g, ' ').trim().slice(0, 900);
    if (!texte) return { erreur: 'Texte vide.', code: 400 };
    const pcm = format === 'pcm';
    let raison = '';
    if (voix !== 'google') {
      if (!cleEleven()) raison = 'Clé ElevenLabs absente.';
      const vid = cleEleven() ? await voixChoisie() : '';
      if (cleEleven() && !vid) raison = 'Aucune voix ElevenLabs choisie.';
      if (vid) {
        const vit = vitesseDe(await reglages());
        const k = vid + '|' + format + '|' + vit + '|' + texte;
        if (cache.has(k)) return cache.get(k);
        const auj = new Date().toISOString().slice(0, 10);
        if (auj !== jour) { jour = auj; lus = 0; }
        const ab = await abonnementEleven();
        if (ab && ab.utilises / ab.limite >= 0.97) raison = 'Crédits ElevenLabs du mois épuisés.';
        else if (lus + texte.length <= MAX_JOUR) {
          const r = await appelEleven(vid, texte, pcm, vit);
          if (r.audio) {
            lus += texte.length; /* seuls les caractères vraiment lus comptent */
            const out = { audio: r.audio, type: pcm ? 'application/octet-stream' : 'audio/mpeg', par: 'eleven' };
            cache.set(k, out); if (cache.size > 300) cache.delete(cache.keys().next().value);
            if ((await reglages()).voixErreur) await ecrire({ voixErreur: '', voixErreurAt: '' }); /* ça remarche : on efface le vieux message rouge */
            if (abo) abo.utilises += texte.length;
            sante?.effacer('eleven-panne');
            return out;
          }
          raison = r.erreur.message;
          await ecrire({ voixErreur: raison, voixErreurAt: new Date().toISOString() });
          if (r.erreur.status && r.erreur.status !== 429) sante?.signaler('eleven-panne', { texte: 'La voix ElevenLabs de Barbara est refusée : ' + raison, conseil: 'Barbara parle avec la voix Google en attendant. Voir Mon espace › Barbara en vidéo.' });
        } else {
          raison = 'Limite du jour atteinte (' + MAX_JOUR.toLocaleString('fr-FR') + ' caractères, variable ELEVENLABS_MAX_JOUR) : la voix ElevenLabs revient demain.';
          log.warn?.('[avatar] limite ElevenLabs du jour atteinte');
          const R = await reglages();
          if (R.voixErreur !== raison || String(R.voixErreurAt || '').slice(0, 10) !== auj) await ecrire({ voixErreur: raison, voixErreurAt: new Date().toISOString() });
        }
      }
      if (voix === 'eleven') return { erreur: raison || 'ElevenLabs indisponible.', code: 503, raison };
    }
    /* repli : la voix Google */
    if (voixGoogle && voixGoogle.pro()) {
      if (!pcm) { const g = await voixGoogle.synthese(texte); return g.mp3 ? { audio: g.mp3, type: 'audio/mpeg', par: 'google', raison } : g; }
      const g = await voixGoogle.synthese(texte, null, { pcm: true });
      return g.pcm ? { audio: g.pcm, type: 'application/octet-stream', par: 'google', raison } : g;
    }
    return { erreur: raison || 'Voix naturelle non branchée.', code: raison ? 503 : 404, raison };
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
    if (simliEpuise(await reglages())) return { erreur: 'Minutes Simli presque épuisées : vidéo coupée.', code: 409 };
    const { ok, status, d } = await simli('/compose/token', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faceId: f, handleSilence: true, maxSessionLength: 900, maxIdleTime: 150 }),
    });
    if (!ok || !d.session_token) {
      const msg = expliquerSimli(d, status);
      log.error?.('[avatar] Simli jeton', status, msg);
      await ecrire({ simliErreur: msg, simliErreurAt: new Date().toISOString() });
      if (status && status !== 429) sante?.signaler('simli-panne', { texte: 'La vidéo de Barbara (Simli) ne démarre pas : ' + msg, conseil: 'Barbara parle avec son visage animé gratuit en attendant. Si ce sont les crédits : simli.com › Billing.' });
      if (/face|not ready|processing|generat/i.test(msg)) await ecrire({ visageStatut: 'encours', visageMsg: msg });
      return { erreur: msg, code: 502 };
    }
    if ((await reglages()).visageStatut === 'encours') await ecrire({ visageStatut: 'pret', visageMsg: '' });
    sante?.effacer('simli-panne');
    return { jeton: d.session_token };
  }
  /* Portrait de Barbara = le visage Simli choisi (Jean-Luc, 2026-12-12 : « on peut changer la photo si c'est gratuit ») :
     à la première vidéo d'un nouveau visage, le navigateur prend une image de la vidéo et envoie le portrait carré
     + les icônes de l'appli (180/192/512, même dessin que barbara-icon-*.png). On les range dans les médias et
     Barbara prend ce portrait partout (bulle, fenêtre, icône de l'écran d'accueil, image des liens partagés). */
  async function enregistrerPortrait({ portrait, icones } = {}) {
    const f = await faceId();
    if (!f) return { erreur: 'Aucun visage Simli choisi.', code: 409 };
    const R = await reglages();
    if (R.portraitFace === f && R.portrait) return { ok: true, deja: true, portrait: R.portrait, icones: R.icones || {} };
    if (!uploadDir) return { erreur: 'Dossier des médias absent.', code: 500 };
    const lire = (d, type, max) => {
      const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(d || ''));
      if (!m || (type && m[1] !== type)) return null;
      const b = Buffer.from(m[2], 'base64');
      return b.length > 200 && b.length <= max ? { b, ext: m[1] === 'jpeg' ? 'jpg' : m[1] } : null;
    };
    const p = lire(portrait, '', 900e3);
    if (!p) return { erreur: 'Portrait illisible.', code: 400 };
    const ic = {};
    for (const n of [180, 192, 512]) { const x = lire(icones?.[n], 'png', 900e3); if (!x) return { erreur: 'Icône ' + n + ' illisible.', code: 400 }; ic[n] = x; }
    const dos = path.join(uploadDir, 'barbara'); fs.mkdirSync(dos, { recursive: true });
    const cle = f.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) + '-' + Date.now().toString(36);
    fs.writeFileSync(path.join(dos, `portrait-${cle}.${p.ext}`), p.b);
    const urls = {};
    for (const n of [180, 192, 512]) { fs.writeFileSync(path.join(dos, `icone-${cle}-${n}.png`), ic[n].b); urls[n] = `/media/barbara/icone-${cle}-${n}.png`; }
    const url = `/media/barbara/portrait-${cle}.${p.ext}`;
    await ecrire({ portraitFace: f, portrait: url, icones: urls });
    const S = (await store.get('site/reglages')) || {};
    await store.set('site/reglages', { ...S, barbara: { ...(S.barbara || {}), photo: url }, updatedAt: new Date().toISOString() });
    log.info?.('[barbara] portrait mis à jour d’après le visage Simli ' + f.slice(0, 8));
    return { ok: true, portrait: url, icones: urls };
  }
  /* icône de l'appli Barbara (écran d'accueil, manifeste, image des liens) : celle du visage Simli si on l'a, sinon la photo d'origine */
  async function icone(n) {
    const R = await reglages(), f = await faceId();
    const u = f && R.portraitFace === f && R.icones?.[n];
    if (u && uploadDir) { const fic = path.join(uploadDir, u.replace(/^\/media\//, '')); if (fs.existsSync(fic)) return { fichier: fic, v: path.basename(u, '.png') }; }
    return { fichier: path.join(__dirname, '..', 'public', `barbara-icon-${n}.png`), v: 'photo' };
  }

  return { etat, voixListe, voixParId, voixChoisie, synthese, creerVisage, suivreVisage, jeton, reglages, ecrire, enregistrerPortrait, icone, compterSimli, abonnementEleven };
}

function expliquerSimli(d, status) {
  const t = typeof d?.detail === 'string' ? d.detail : JSON.stringify(d?.detail || d || {}).slice(0, 300);
  if (status === 401 || /api key|unauthori|invalid key/i.test(t)) return 'La clé SIMLI_API_KEY n’est pas bonne : recopiez-la dans Railway (sans espace).';
  if (status === 402 || /credit|quota|payment|plan/i.test(t)) return 'Simli demande un abonnement ou des crédits (simli.com › Billing).';
  return 'Simli : ' + (t || 'erreur ' + status);
}
function expliquerEleven(d, status) {
  const det = d?.detail || d || {};
  const t = JSON.stringify(det).slice(0, 300), brut = typeof det === 'string' ? det : String(det.message || '');
  const st = String(det.status || '');
  const plus = brut ? ' (ElevenLabs : « ' + brut.slice(0, 220) + ' »)' : '';
  if (/missing_permissions|permission/i.test(t)) return 'La clé ElevenLabs n’a pas les droits « Text to Speech » et « Voices » : recréez-la avec ces droits.' + plus;
  if (status === 401 && !/quota|credit/i.test(t) || /invalid_api_key|unauthori/i.test(t)) return 'La clé ELEVENLABS_API_KEY n’est pas bonne : recopiez-la dans Railway (sans espace).' + plus;
  if (/unusual_activity|free tier usage disabled/i.test(t)) return 'ElevenLabs bloque l’offre gratuite depuis un serveur : il faut une offre payante (Starter ou plus), puis une NOUVELLE clé dans Railway.' + plus;
  if (st === 'quota_exceeded' || /quota|credits/i.test(t)) return 'ElevenLabs refuse faute de crédits. Si vous venez de changer d’offre : vérifiez que la clé n’a pas de « limite de crédits » (Developers › API Keys), sinon créez une nouvelle clé et remplacez-la dans Railway.' + plus;
  if (/voice_not_found|not found/i.test(t)) return 'ElevenLabs ne trouve pas cette voix : choisissez-en une autre.' + plus;
  return 'ElevenLabs : ' + (brut || t || 'erreur ' + status);
}

function routes({ A, store, wrap, sameSite, json, limiter, log, env = process.env, estProprio, audit, voixGoogle, uploadDir, sante }) {
  const V = creerAvatar({ store, env, log, voixGoogle, uploadDir, sante });
  const jetons = limiter(60, 60 * 60e3), phrases = limiter(400, 10 * 60e3);
  /* voix choisie par Jean-Luc le 2026-12-12 (après Evelina) : posée une seule fois, nom lu chez ElevenLabs ; changeable ensuite dans Mon espace */
  (async () => { try { if (!(await store.get('_migr/voixBarbara2'))) { const id = 'YxrwjAKoUKULGd0g8K9Y'; const v = await V.voixParId(id).catch(() => ({})); await V.ecrire({ voixId: id, voixNom: v.voix?.nom || 'voix choisie par Jean-Luc', voixErreur: '', voixErreurAt: '' }); await store.set('_migr/voixBarbara2', { at: new Date().toISOString() }); } } catch (e) { log?.warn?.('[avatar] voix de Barbara', e.message); } })();
  const proprio = (req, res) => { if (estProprio(req.ctx)) return true; res.status(403).json({ error: 'Réservé au propriétaire.' }); return false; };
  /* pour toute personne qui a Barbara */
  A.get('/barbara/avatar', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await V.etat())));
  A.post('/barbara/avatar/jeton', sameSite, wrap(async (req, res) => {
    if (!jetons(req.ctx.uid || req.ip)) return res.status(429).json({ error: 'Trop de séances, réessayez plus tard.' });
    const out = await V.jeton();
    if (out.erreur) return res.status(out.code || 502).json({ error: out.erreur });
    res.set('Cache-Control', 'no-store').json(out);
  }));
  /* fin d'une séance vidéo (navigateur) : minutes comptées ; panne vue par le navigateur (délai, coupure) : notée pour le propriétaire */
  A.post('/barbara/avatar/minutes', sameSite, json, wrap(async (req, res) => { await V.compterSimli(req.body?.sec); res.json({ ok: true }); }));
  A.post('/barbara/avatar/panne', sameSite, json, wrap(async (req, res) => {
    const r = String(req.body?.raison || '').slice(0, 200);
    if (r) await V.ecrire({ simliErreur: r + ' (vu chez ' + (req.ctx.name || 'quelqu’un') + ')', simliErreurAt: new Date().toISOString() });
    res.json({ ok: true });
  }));
  A.post('/barbara/voix', sameSite, json, wrap(async (req, res) => {
    if (!phrases(req.ctx.uid || req.ip)) return res.status(429).json({ error: 'Trop de phrases, réessayez dans quelques minutes.' });
    const voix = ['eleven', 'google'].includes(req.body?.voix) ? req.body.voix : '';
    const out = await V.synthese(req.body?.texte, req.body?.format === 'pcm' ? 'pcm' : 'mp3', voix);
    if (out.erreur) return res.status(out.code || 400).json({ error: out.erreur });
    /* X-Voix = qui a parlé (eleven/google) ; X-Voix-Raison = pourquoi pas ElevenLabs (montré en petit sous la réponse) */
    res.set('Cache-Control', 'no-store').set('X-Voix', out.par || '');
    if (out.raison) res.set('X-Voix-Raison', encodeURIComponent(out.raison).slice(0, 600));
    res.type(out.type).send(out.audio);
  }));
  A.post('/barbara/avatar/portrait', sameSite, json, wrap(async (req, res) => {
    if (!jetons(req.ctx.uid || req.ip)) return res.status(429).json({ error: 'Trop d’essais.' });
    const out = await V.enregistrerPortrait(req.body || {});
    if (out.erreur) return res.status(out.code || 400).json({ error: out.erreur });
    if (!out.deja) audit?.(req.ctx, 'Barbara : portrait mis à jour d’après le visage Simli', CLE);
    res.json(out);
  }));
  /* Mon espace (propriétaire) */
  A.get('/barbara-avatar', wrap(async (req, res) => {
    if (!proprio(req, res)) return;
    /* un message rouge est gardé ? on réessaie tout de suite une petite phrase (quelques crédits) : il s'efface si ElevenLabs
       répond, sinon il est remplacé par la réponse exacte d'aujourd'hui (Jean-Luc, 2026-12-12 : message resté après son changement d'offre) */
    if ((await V.reglages()).voixErreur && String(env.ELEVENLABS_API_KEY || '').trim()) { try { await V.synthese('Bonjour.', 'mp3'); } catch (e) { /* */ } }
    const R = await V.reglages();
    res.set('Cache-Control', 'no-store').json({ ...(await V.suivreVisage()), voixErreur: R.voixErreur || '', voixErreurAt: R.voixErreurAt || '' });
  }));
  A.get('/barbara-avatar/voix', wrap(async (req, res) => { if (!proprio(req, res)) return; const l = await V.voixListe(); if (l.erreur) return res.status(l.code || 502).json({ error: l.erreur }); res.json({ ...l, choisie: await V.voixChoisie() }); }));
  A.post('/barbara-avatar', sameSite, json, wrap(async (req, res) => {
    if (!proprio(req, res)) return;
    const maj = {};
    if (req.body?.actif !== undefined) maj.actif = req.body.actif !== false;
    if (req.body?.vitesse !== undefined) maj.vitesse = vitesseDe({ vitesse: req.body.vitesse });
    /* minutes de l'offre Simli et remise à zéro du compteur (après un achat) */
    if (req.body?.simliQuota !== undefined) maj.simliQuota = Math.max(1, Math.min(100000, Math.round(+req.body.simliQuota) || 200));
    if (req.body?.simliZero) { maj.simliSec = 0; maj.simliErreur = ''; sante?.effacer('simli-minutes'); sante?.effacer('simli-panne'); }
    if (req.body?.voixId) {
      let nom = String(req.body.voixNom || '').slice(0, 80);
      if (!nom) { const v = await V.voixParId(req.body.voixId); if (v.erreur) return res.status(v.code || 400).json({ error: v.erreur }); nom = v.voix.nom; }
      maj.voixId = String(req.body.voixId).trim().slice(0, 64); maj.voixNom = nom; maj.voixErreur = ''; maj.voixErreurAt = '';
    }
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

module.exports = { vitesseDe, creerAvatar, routes, expliquerSimli, expliquerEleven };
