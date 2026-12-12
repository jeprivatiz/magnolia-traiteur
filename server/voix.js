'use strict';
/* Voix de femme naturelle pour tout ce que l'application lit à voix haute (Jean-Luc, 2026-12-06) :
 * Gestion des stocks, appli des heures, assistant vocal du site.
 * Google Cloud Text-to-Speech (voix « Chirp 3 HD ») si la clé GOOGLE_TTS_KEY est posée dans Railway ;
 * sinon chaque téléphone lit avec sa propre voix de femme (public/js/voix.js). */

/* voix de femme françaises proposées (Chirp 3 HD) ; Aoede par défaut */
const VOIX = [
  { id: 'fr-FR-Chirp3-HD-Aoede', nom: 'Aoede (douce et posée)' },
  { id: 'fr-FR-Chirp3-HD-Kore', nom: 'Kore (claire et dynamique)' },
  { id: 'fr-FR-Chirp3-HD-Leda', nom: 'Leda (jeune et souriante)' },
  { id: 'fr-FR-Chirp3-HD-Zephyr', nom: 'Zephyr (légère)' },
  { id: 'fr-FR-Chirp3-HD-Despina', nom: 'Despina (chaleureuse)' },
  { id: 'fr-FR-Chirp3-HD-Sulafat', nom: 'Sulafat (calme)' },
];
const PAR_DEFAUT = VOIX[0].id;
const CLE_REGLAGES = 'voix/reglages';
const MAX_JOUR = 300000; /* caractères lus par jour au plus (garde-fou du coût Google) */

function creerVoix({ store, env = process.env, log = console, fetchFn = (...a) => fetch(...a) }) {
  const cle = () => String(env.GOOGLE_TTS_KEY || '').trim();
  const pro = () => !!cle();
  const cache = new Map();
  let jour = '', lus = 0;
  async function voixChoisie() {
    const R = (await store.get(CLE_REGLAGES)) || {};
    return VOIX.some(v => v.id === R.nom) ? R.nom : (env.TTS_VOIX || PAR_DEFAUT);
  }
  /* renvoie { mp3 } ou { erreur, detail } ; o.pcm : { pcm } en PCM 16 bits 16 kHz (avatar Simli de Barbara, server/avatar.js) */
  async function synthese(texte, nom, o = {}) {
    texte = String(texte || '').replace(/\s+/g, ' ').trim().slice(0, 600);
    if (!texte) return { erreur: 'Texte vide.' };
    if (!pro()) return { erreur: 'Voix naturelle non branchée.', code: 404 };
    nom = nom || await voixChoisie();
    const k = nom + (o.pcm ? '|pcm|' : '|') + texte;
    if (cache.has(k)) return o.pcm ? { pcm: cache.get(k) } : { mp3: cache.get(k) };
    const auj = new Date().toISOString().slice(0, 10);
    if (auj !== jour) { jour = auj; lus = 0; }
    if (lus + texte.length > MAX_JOUR) return { erreur: 'Limite du jour atteinte.', code: 429 };
    lus += texte.length;
    let r, d;
    try {
      r = await fetchFn('https://texttospeech.googleapis.com/v1/text:synthesize?key=' + encodeURIComponent(cle()), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: { text: texte }, voice: { languageCode: 'fr-FR', name: nom }, audioConfig: o.pcm ? { audioEncoding: 'LINEAR16', sampleRateHertz: 16000, speakingRate: 1.0 } : { audioEncoding: 'MP3', speakingRate: 1.0 } }),
      });
      d = await r.json().catch(() => ({}));
    } catch (e) { return { erreur: 'Google ne répond pas.', detail: String(e.message || e), code: 502 }; }
    if (!r.ok || !d.audioContent) {
      const detail = d.error?.message || ('HTTP ' + r.status);
      log.error?.('[voix] Google', r.status, detail);
      return { erreur: 'Voix indisponible.', detail, code: 502 };
    }
    let mp3 = Buffer.from(d.audioContent, 'base64');
    if (o.pcm) mp3 = sansEnTeteWav(mp3);
    cache.set(k, mp3); if (cache.size > 400) cache.delete(cache.keys().next().value);
    return o.pcm ? { pcm: mp3 } : { mp3 };
  }
  /* écoute mains libres (public/js/ecoute.js) : une phrase en PCM 16 bits 16 kHz → texte écrit par Google Speech-to-Text */
  let jourE = '', secondes = 0;
  async function transcrire(pcm) {
    if (!pro()) return { erreur: 'Écoute non branchée.', code: 404 };
    if (!pcm || pcm.length < 3200) return { texte: '' };
    const duree = pcm.length / 32000;
    const auj = new Date().toISOString().slice(0, 10);
    if (auj !== jourE) { jourE = auj; secondes = 0; }
    if (secondes + duree > MAX_ECOUTE_S) return { erreur: 'Limite d’écoute du jour atteinte.', code: 429 };
    secondes += duree;
    let r, d;
    try {
      r = await fetchFn('https://speech.googleapis.com/v1/speech:recognize?key=' + encodeURIComponent(cle()), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: { encoding: 'LINEAR16', sampleRateHertz: 16000, languageCode: 'fr-FR', enableAutomaticPunctuation: true, speechContexts: [{ phrases: MOTS_ECOUTE }] }, audio: { content: Buffer.from(pcm).toString('base64') } }),
      });
      d = await r.json().catch(() => ({}));
    } catch (e) { return { erreur: 'Google ne répond pas.', detail: String(e.message || e), code: 502 }; }
    if (!r.ok) { const detail = d.error?.message || ('HTTP ' + r.status); log.error?.('[ecoute] Google', r.status, detail); return { erreur: 'Écoute indisponible.', detail, code: 502 }; }
    return { texte: (d.results || []).map(x => x.alternatives?.[0]?.transcript || '').join(' ').replace(/\s+/g, ' ').trim() };
  }
  /* mots de commande choisis dans le back-office : { suivant: ['top'], valider: [...], annuler: [...], arret: [...] } */
  async function mots() { const R = (await store.get(CLE_REGLAGES)) || {}; return R.mots || {}; }
  return { VOIX, pro, voixChoisie, synthese, transcrire, mots };
}
/* LINEAR16 de Google = fichier WAV : on garde seulement les échantillons (morceau « data ») */
function sansEnTeteWav(b) {
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF') return b;
  let i = 12;
  while (i + 8 <= b.length) { const id = b.toString('ascii', i, i + 4), n = b.readUInt32LE(i + 4); if (id === 'data') return b.subarray(i + 8, Math.min(b.length, i + 8 + n)); i += 8 + n + (n % 2); }
  return b.subarray(44);
}
/* mots du métier que Google doit bien reconnaître */
const MOTS_ECOUTE = ['terminé', 'question suivante', 'c\'est tout', 'valider', 'enregistrer', 'Congel', 'congélateur', 'Local 1', 'Local 2', 'étagère', 'Metro', 'Gourmanding', 'Magnolia', 'carton', 'cartons', 'bouteilles', 'André Diligent', 'champagne', 'plateaux', 'hors taxes'];
const MAX_ECOUTE_S = 3 * 3600; /* 3 heures d'écoute par jour au plus (garde-fou du coût) */

/* explication simple d'une erreur Google, pour l'écran « Tester la voix » */
function expliquer(detail, api = 'Cloud Text-to-Speech API') {
  const d = String(detail || '');
  if (/API key not valid|API_KEY_INVALID/i.test(d)) return 'La clé GOOGLE_TTS_KEY n’est pas bonne : recopiez-la dans Railway (sans espace).';
  if (/has not been used|is disabled|SERVICE_DISABLED|not enabled/i.test(d)) return `Dans Google Cloud, il faut activer « ${api} » pour ce projet, puis attendre 2 minutes.`;
  if (/billing/i.test(d)) return 'Google demande d’activer la facturation (carte bancaire) sur le projet Google Cloud.';
  if (/permission|PERMISSION_DENIED|not authorized|API_KEY_SERVICE_BLOCKED/i.test(d)) return `La clé Google n’a pas le droit d’utiliser « ${api} » : dans Google Cloud › Identifiants › votre clé, ajoutez-le dans « Restrictions d’API ».`;
  if (/referer|restricted|blocked/i.test(d)) return 'La clé est limitée : dans Google Cloud › Identifiants, mettez « Aucune » restriction d’application (le serveur Railway l’utilise).';
  if (/voice/i.test(d) && !/unknown name/i.test(d)) return 'Cette voix n’existe pas chez Google : choisissez-en une autre.';
  return 'Google : ' + d;
}

function routes({ app, A, store, wrap, sameSite, json, limiter, log, env = process.env, peutAdmin }) {
  const V = creerVoix({ store, env, log });
  const essais = limiter(120, 10 * 60e3);
  const envoyer = (res, out) => {
    if (out.mp3) return res.set('Cache-Control', 'private, max-age=86400').type('audio/mpeg').send(out.mp3);
    res.status(out.code || 400).json({ error: out.erreur });
  };
  /* état : la voix naturelle et l'écoute mains libres sont-elles branchées ? (lu par public/js/voix.js) */
  app.get('/api/voix/etat', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ pro: V.pro(), ecoute: V.pro(), mots: await V.mots() })));
  const phrases = limiter(150, 10 * 60e3);
  app.post('/api/ecoute', sameSite, require('express').raw({ type: 'application/octet-stream', limit: '3mb' }), wrap(async (req, res) => {
    if (!phrases(req.ip)) return res.status(429).json({ error: 'Trop de phrases, réessayez dans quelques minutes.' });
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const out = await V.transcrire(buf.length % 2 ? buf.subarray(0, buf.length - 1) : buf);
    if (out.erreur) return res.status(out.code || 400).json({ error: out.detail ? expliquer(out.detail, 'Cloud Speech-to-Text API') : out.erreur });
    res.json({ texte: out.texte });
  }));
  /* lecture d'une phrase (stock, heures, assistant du site) */
  app.post('/api/voix', sameSite, json, wrap(async (req, res) => {
    if (!essais(req.ip)) return res.status(429).json({ error: 'Trop de phrases, réessayez dans quelques minutes.' });
    envoyer(res, await V.synthese(req.body?.texte));
  }));
  /* ancien chemin de la Gestion des stocks */
  A.post('/stocks/voix', sameSite, json, wrap(async (req, res) => envoyer(res, await V.synthese(req.body?.texte))));
  /* back-office › Mon entreprise › « Voix de l'application » : choix de la voix + essai avec explication */
  A.get('/voix', wrap(async (req, res) => res.json({ pro: V.pro(), voix: V.VOIX, nom: await V.voixChoisie(), mots: await V.mots() })));
  A.post('/voix', sameSite, json, wrap(async (req, res) => {
    if (peutAdmin && !peutAdmin(req)) return res.status(403).json({ error: 'Réservé à l’administrateur.' });
    const nom = String(req.body?.nom || '');
    if (!V.VOIX.some(v => v.id === nom)) return res.status(400).json({ error: 'Voix inconnue.' });
    await store.set(CLE_REGLAGES, { ...((await store.get(CLE_REGLAGES)) || {}), nom, at: new Date().toISOString() });
    res.json({ ok: true, nom });
  }));
  /* mots de commande de la conversation mains libres (stock, lien Stock, heures) */
  A.post('/voix/mots', sameSite, json, wrap(async (req, res) => {
    if (peutAdmin && !peutAdmin(req)) return res.status(403).json({ error: 'Réservé à l’administrateur.' });
    const m = {};
    for (const k of ['suivant', 'valider', 'annuler', 'arret']) {
      const v = req.body?.mots?.[k];
      const L = (Array.isArray(v) ? v : String(v || '').split(/[,;\n]/)).map(x => String(x).replace(/\s+/g, ' ').trim().slice(0, 40)).filter(x => x.length >= 2);
      m[k] = [...new Set(L)].slice(0, 5);
    }
    await store.set(CLE_REGLAGES, { ...((await store.get(CLE_REGLAGES)) || {}), mots: m, at: new Date().toISOString() });
    res.json({ ok: true, mots: m });
  }));
  A.post('/voix/essai', sameSite, json, wrap(async (req, res) => {
    if (!V.pro()) return res.json({ ok: false, pro: false, message: 'La clé GOOGLE_TTS_KEY n’est pas encore dans Railway : c’est la voix du téléphone qui parle.' });
    const nom = V.VOIX.some(v => v.id === req.body?.nom) ? req.body.nom : undefined;
    const out = await V.synthese(String(req.body?.texte || 'Bonjour, je suis la voix de Magnolia Traiteur.'), nom);
    if (out.mp3) return res.json({ ok: true, pro: true, mp3: out.mp3.toString('base64') });
    res.json({ ok: false, pro: true, message: expliquer(out.detail || out.erreur) });
  }));
  return V;
}

module.exports = { creerVoix, routes, expliquer, VOIX, sansEnTeteWav };
