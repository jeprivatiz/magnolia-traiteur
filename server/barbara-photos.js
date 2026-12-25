'use strict';
/* Barbara cherche elle-même les photos des produits (Jean-Luc, 2026-12-25 : « que Barbara soit capable d'aller récupérer au moins
   2 ou 3 photos pour les mettre dans la galerie du produit et en présentation du produit »).
   Où : 1) la médiathèque de Magnolia (photos nommées) ; 2) Pexels si PEXELS_API_KEY est dans Railway (Pexels ne donne plus de clé depuis
   fin 2026) ; 3) sinon Openverse, limité aux photos du domaine public (CC0 / PDM) : aucune mention d'auteur obligatoire sur le site.
   Openverse sans compte = 10 recherches par jour ; le compte gratuit se crée d'un bouton dans Mon espace (inscrire), clé gardée dans _secret.
   Barbara VOIT les vignettes (blocs image) et ne garde que celles qui montrent vraiment le plat ; rien n'est copié avant le oui.
   Au oui, la photo est redemandée à la banque par son numéro (jamais une adresse venue du navigateur), copiée dans la médiathèque
   et sa source (banque, auteur, licence, page) est gardée dans _assets. */
const fs = require('fs');
const path = require('path');

const ATTENTE = 8000, ATTENTE_COPIE = 25000;
const MAX_VUES = 12, MAX_RECHERCHES = 6, MAX_PHOTOS = 6;
const MAX_VIGNETTE = 1.5e6, MAX_COPIE = 12e6;
const GARDE = 6 * 3600e3; /* photos trouvées gardées en tête entre deux questions */
const REF = /^(pexels:\d{1,12}|openverse:[0-9a-f-]{36}|media:\/(media|site)\/[^?#<>"]+)$/;
const str = (v, n = 200) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n));
const net = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const VIDES = new Set(['les', 'des', 'aux', 'avec', 'pour', 'sur', 'une', 'sans', 'notre', 'maison', 'buffet', 'plateau', 'photo']);
const mots = s => net(s).split(' ').filter(m => m.length > 2 && !VIDES.has(m)).map(m => m.replace(/[sx]$/, ''));
const lienSur = u => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

/* vrai type d'après les premiers octets : jamais ce que dit le serveur d'en face */
function typeImage(b) {
  if (!b || b.length < 12) return '';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

const OUTILS = [
  {
    name: 'chercher_photos',
    description: 'CHERCHE de vraies photos libres de droits pour UN produit (médiathèque de Magnolia, puis banque d’images) et te les MONTRE : regarde chaque image avant de choisir. Ensuite, donne les ref retenues à proposer_nouveau_produit (photosTrouvees) ou à proposer_photos_produit (fiche qui existe déjà). Pour plusieurs produits, appelle-le une fois par produit, en même temps.',
    input_schema: {
      type: 'object',
      properties: {
        produit: { type: 'string', description: 'nom du produit, exactement comme sur sa fiche' },
        recherches: { type: 'array', items: { type: 'string' }, description: '4 à 6 recherches EN ANGLAIS de 1 à 3 mots chacune (la banque veut TOUS les mots : plus c’est long, moins elle trouve), du plat exact au plus large : le plat, ses autres noms anglais, le même plat sans un ingrédient, puis sa famille. Coquillettes au jambon : « macaroni ham », « elbow macaroni », « mac and cheese », « macaroni », « creamy pasta ». Accras de morue : « cod fritters », « fish fritters », « fritters », « fried appetizer ». Seulement des mots de cuisine ou d’objet, jamais un nom de client.' },
        autres: { type: 'boolean', description: 'true si la personne veut voir d’autres photos que celles déjà trouvées' },
      },
      required: ['produit', 'recherches'],
    },
  },
  {
    name: 'proposer_photos_produit',
    description: 'AJOUTE des photos à un produit qui EXISTE DÉJÀ au catalogue : une carte montre les photos, rien n’est ajouté sans le oui. Sans photo sur la fiche, la première devient la photo de présentation.',
    input_schema: {
      type: 'object',
      properties: {
        produitId: { type: 'string', description: 'donné par produit ou liste_produits' },
        photosTrouvees: { type: 'array', items: { type: 'string' }, description: 'ref données par chercher_photos, la meilleure en premier' },
        photosEcart: { type: 'string', description: 'À REMPLIR si une photo choisie ne montre pas exactement le plat : ce qu’elle montre et ce qui diffère, en une phrase courte (« Macaronis au fromage, sans jambon »). Affiché sur la carte.' },
        imagesJointes: { type: 'array', items: { type: 'number' }, description: 'numéros des images jointes avec 📎 (« image n° 1 »…) à ajouter' },
        enPremier: { type: 'boolean', description: 'true seulement si la personne veut changer la photo de présentation' },
      },
      required: ['produitId'],
    },
  },
];

function creer({ store, cle = '', fetchFn = globalThis.fetch, uploadDir, siteDir, log = console }) {
  /* vues : ref → fiche de la photo ; plats : personne + produit → photos retenues, pour ne pas les perdre à la question suivante */
  const vues = new Map(), plats = new Map();
  const nettoyer = () => { const t = Date.now() - GARDE; for (const M of [vues, plats]) for (const [k, v] of M) if (v.at < t) M.delete(k); };

  /* ---------- compte Openverse (inscription : https://api.openverse.org/v1/#tag/auth) ---------- */
  const OV_API = 'https://api.openverse.org/v1/', COMPTE = '_secret/openverse';
  let jeton = null;
  async function jetonOpenverse() {
    if (jeton && jeton.fin > Date.now()) return jeton.v;
    const c = await store.get(COMPTE); if (!c?.client_id) return '';
    const r = await fetchFn(OV_API + 'auth_tokens/token/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.client_id, client_secret: c.client_secret }).toString(), signal: AbortSignal.timeout(ATTENTE) });
    const j = r.ok ? await r.json() : null;
    if (!j?.access_token) { log.error?.('[barbara photos] jeton Openverse refusé', r.status); return ''; }
    jeton = { v: j.access_token, fin: Date.now() + Math.max(60, (+j.expires_in || 3600) - 300) * 1000 };
    return jeton.v;
  }
  /* pexels | sans_compte | a_confirmer (lien reçu par e-mail pas encore cliqué) | ok | injoignable */
  async function etatBanque() {
    if (cle) return { etat: 'pexels' };
    const c = await store.get(COMPTE); if (!c?.client_id) return { etat: 'sans_compte' };
    try {
      const v = await jetonOpenverse(); if (!v) return { etat: 'injoignable', email: c.email };
      /* ?t= : cette adresse est gardée en cache par leur serveur */
      const r = await fetchFn(OV_API + 'rate_limit/?t=' + Date.now(), { headers: { Authorization: 'Bearer ' + v }, signal: AbortSignal.timeout(ATTENTE) });
      if (!r.ok) throw new Error('Réponse ' + r.status);
      return { etat: (await r.json()).verified === true ? 'ok' : 'a_confirmer', email: c.email };
    } catch (e) { log.error?.('[barbara photos] état Openverse', e.message); return { etat: 'injoignable', email: c.email }; }
  }
  async function inscrire(email) {
    let r, j = null;
    try {
      r = await fetchFn(OV_API + 'auth_tokens/register/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Catering catalogue photos ' + Date.now().toString(36), description: 'A caterer looks for public domain (CC0/PDM) food photos to illustrate the dishes of its own website. A few searches a day, started by a person.', email }), signal: AbortSignal.timeout(15000) });
      j = await r.json().catch(() => null);
    } catch { return { code: 502, corps: { error: 'Openverse ne répond pas : réessayez dans quelques minutes.' } }; }
    if (!r.ok || !j?.client_id || !j.client_secret) { log.error?.('[barbara photos] inscription Openverse', r.status); return { code: 502, corps: { error: r.status === 400 ? 'Openverse refuse cette adresse e-mail.' : 'Openverse a refusé l’inscription (réponse ' + r.status + ') : réessayez plus tard.' } }; }
    await store.set(COMPTE, { client_id: j.client_id, client_secret: j.client_secret, email, at: new Date().toISOString() }); jeton = null;
    return { etat: 'a_confirmer', email };
  }

  async function demander(url, { type = 'json', entetes = {}, max = MAX_VIGNETTE, attente = ATTENTE } = {}) {
    if (url.startsWith(OV_API)) { const v = await jetonOpenverse().catch(() => ''); if (v) entetes = { ...entetes, Authorization: 'Bearer ' + v }; }
    const r = await fetchFn(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PhotoSearch/1.0)', ...entetes }, signal: AbortSignal.timeout(attente) });
    if (!r.ok) throw Object.assign(new Error('Réponse ' + r.status), { status: r.status });
    if (type === 'json') return r.json();
    if (+(r.headers?.get?.('content-length') || 0) > max) throw new Error('Photo trop lourde');
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > max) throw new Error('Photo trop lourde');
    return b;
  }

  /* ---------- banques ---------- */
  const dePexels = p => {
    const o = lienSur(p?.src?.original), v = lienSur(p?.src?.medium);
    if (!/^\d+$/.test(String(p?.id)) || !o.startsWith('https://images.pexels.com/') || !v.startsWith('https://images.pexels.com/')) return null;
    return { ref: 'pexels:' + p.id, banque: 'Pexels', licence: 'Licence Pexels', auteur: str(p.photographer, 80), page: lienSur(p.url), description: str(p.alt), vignette: v, grande: o.split('?')[0] + '?auto=compress&cs=tinysrgb&w=1600' };
  };
  const OV = 'https://api.openverse.org/v1/images/';
  const deOpenverse = p => {
    if (!/^[0-9a-f-]{36}$/.test(String(p?.id)) || !['cc0', 'pdm'].includes(p.license) || p.mature) return null;
    return { ref: 'openverse:' + p.id, banque: 'Openverse', licence: p.license === 'cc0' ? 'CC0 (domaine public)' : 'Domaine public', auteur: str(p.creator, 80), page: lienSur(p.foreign_landing_url), description: str(p.title), vignette: OV + p.id + '/thumb/', grande: OV + p.id + '/thumb/?full_size=true&compressed=true' };
  };
  const BANQUES = {
    pexels: {
      chercher: async (q, page) => ((await demander('https://api.pexels.com/v1/search?' + new URLSearchParams({ query: q, per_page: '12', page: String(page), size: 'medium' }), { entetes: { Authorization: cle } })).photos || []).map(dePexels),
      une: async id => dePexels(await demander('https://api.pexels.com/v1/photos/' + id, { entetes: { Authorization: cle } })),
    },
    openverse: {
      chercher: async (q, page) => ((await demander(OV + '?' + new URLSearchParams({ q, license: 'cc0,pdm', category: 'photograph', size: 'medium,large', page_size: '20', page: String(page) }))).results || []).map(deOpenverse),
      une: async id => deOpenverse(await demander(OV + id + '/')),
    },
  };

  /* ---------- médiathèque ---------- */
  const fichier = url => {
    const m = /^\/(media|site)\/([^?#<>"]+)$/.exec(url); if (!m || url.includes('..')) return '';
    return m[1] === 'media' ? path.join(uploadDir, m[2]) : path.join(siteDir, m[2]);
  };
  async function deMagnolia(produit) {
    const M = mots(produit); if (!M.length) return [];
    const reg = (await store.get('site/medias')) || {}, caches = new Set(reg.caches || []);
    return Object.entries(reg.noms || {}).filter(([u, nom]) => /\.(webp|jpe?g|png)$/i.test(u) && !caches.has(u) && REF.test('media:' + u) && M.every(m => mots(nom).includes(m)) && fs.existsSync(fichier(u)))
      .slice(0, 3).map(([u, nom]) => ({ ref: 'media:' + u, banque: 'Magnolia', licence: '', auteur: '', page: '', description: str(nom), vignette: u, grande: u }));
  }

  /* une photo de chaque recherche à tour de rôle : une recherche précise mais hors sujet (soirée, équipe…) ne prend plus toute la place.
     Le titre parle du plat = avant les autres ; une même série de photos (même titre aux chiffres près) = 2 au plus, les suivantes à la fin. */
  function meler(R, Q) {
    const files = R.map((L, i) => { const M = mots(Q[i]), dit = p => M.some(m => net(p.description).includes(m)); return [...L.filter(p => p && dit(p)), ...L.filter(p => p && !dit(p))]; });
    const vu = new Set(), series = new Map(), out = [], reste = [];
    while (files.some(f => f.length)) for (const f of files) while (f.length) {
      const p = f.shift(), s = p.auteur + '|' + net(p.description).replace(/\d+/g, '').trim(), n = series.get(s) || 0;
      if (vu.has(p.ref)) continue;
      vu.add(p.ref); if (n >= 2) { reste.push(p); continue; }
      series.set(s, n + 1); out.push(p); break;
    }
    return [...out, ...reste];
  }
  const pris = (L, n) => { const vu = new Set(); return L.filter(p => p && !vu.has(p.ref) && vu.add(p.ref)).slice(0, n); };
  const clePlat = (uid, produit) => uid + '|' + mots(produit).join(' ');

  /* photos + images à montrer à l'IA */
  async function chercher(uid, input) {
    nettoyer();
    const produit = str(input.produit, 160), Q = (Array.isArray(input.recherches) ? input.recherches : []).map(q => str(q, 80)).filter(Boolean).slice(0, MAX_RECHERCHES);
    if (!produit || !Q.length) return { erreur: 'Donne le nom du produit et 4 à 6 recherches courtes en anglais, de la plus précise à la plus large.' };
    const k = clePlat(uid, produit), avant = plats.get(k), deja = new Set(input.autres ? avant?.montrees || [] : []), page = input.autres ? (avant?.page || 1) + 1 : 1;
    const nomBanque = cle ? 'pexels' : 'openverse', pannes = [];
    const une = q => BANQUES[nomBanque].chercher(q, page).catch(e => { pannes.push(e); log.error?.('[barbara photos]', nomBanque, e.message); return []; });
    const chez = input.autres ? [] : await deMagnolia(produit).catch(() => []);
    let R = [];
    if (cle || await jetonOpenverse().catch(() => '')) R = await Promise.all(Q.map(une));
    /* sans compte, Openverse n'accepte que 10 recherches par jour : la suivante seulement si la première n'a presque rien donné */
    else for (const q of Q) { R.push(await une(q)); if (pannes.length || R.flat().filter(Boolean).length >= 3) break; }
    let L = pris([...chez, ...meler(R, Q)], 120).filter(p => !deja.has(p.ref)).slice(0, MAX_VUES + 2);
    const avecImage = await Promise.all(L.map(async p => {
      try {
        const f = p.banque === 'Magnolia' ? fichier(p.vignette) : '';
        if (f && fs.statSync(f).size > MAX_VIGNETTE) return null;
        const b = f ? fs.readFileSync(f) : await demander(p.vignette, { type: 'image' }), t = typeImage(b);
        return t ? { p, bloc: { type: 'image', source: { type: 'base64', media_type: t, data: b.toString('base64') } } } : null;
      } catch { return null; }
    }));
    L = avecImage.filter(Boolean).slice(0, MAX_VUES);
    if (!L.length) return {
      erreur: !pannes.length ? 'Aucune photo trouvée.' : 'La banque d’images ne répond pas : ' + (!cle && pannes.some(e => e.status === 429) ? 'sans compte confirmé, elle n’accepte que 10 recherches par jour. Pour lever cette limite, le propriétaire va dans « 🔒 Mon espace (IA, Barbara) », cadre « Banque de photos de Barbara », et clique sur le lien reçu par e-mail.' : cle && pannes.some(e => [401, 403].includes(e.status)) ? 'la clé PEXELS_API_KEY de Railway est refusée.' : 'réessaie dans une minute.'),
      info: 'Dis-le simplement : la fiche peut être créée sans photo, ou la personne peut envoyer les siennes avec 📎. Avant de le dire, refais UNE recherche avec d’autres mots, plus simples et plus larges (l’ingrédient principal, la famille du plat).',
    };
    const at = Date.now();
    for (const { p } of L) vues.set(p.ref, { ...p, at });
    plats.set(k, { at, page, montrees: [...(avant?.montrees || []), ...L.map(x => x.p.ref)], choisies: input.autres ? avant?.choisies || [] : [] });
    return {
      produit, photos: L.map(({ p }) => ({ ref: p.ref, banque: p.banque, description: p.description, auteur: p.auteur })),
      info: 'Les images suivent, chacune après sa ref. REGARDE-les et garde jusqu’à 4 photos différentes, la plus belle et la plus fidèle en premier. ÉCARTE toujours une photo avec un texte, un logo, une marque ou un filigrane, qui semble faite par une IA, floue ou peu appétissante, ou sans rapport avec le plat. Si aucune ne montre exactement le plat, NE RÉPONDS PAS « je n’ai rien trouvé » : propose les 1 à 4 PLUS PROCHES (même famille de plat, même allure), remplis photosEcart, et dis à la personne ce que chaque photo montre et ce qui diffère : c’est elle qui choisit. N’affirme jamais qu’une photo proche est le plat exact. Si même les plus proches trompent le client (autre viande, autre plat), refais UNE recherche avec d’autres mots ; ensuite seulement, dis ce que tu as vu et propose d’envoyer une photo avec 📎.',
      _blocs: L.flatMap(({ p, bloc }) => [{ type: 'text', text: p.ref }, bloc]),
    };
  }

  const pourCarte = p => ({ ref: p.ref, banque: p.banque, auteur: p.auteur, page: p.page, vignette: p.vignette, nom: p.description, ...(p.banque === 'Magnolia' ? { src: p.grande } : {}) });
  /* ref choisies par l'IA → photos de la carte ; les inconnues (jamais montrées) sont écartées */
  function choisies(uid, produit, refs) {
    const k = clePlat(uid, produit), plat = plats.get(k);
    if (!Array.isArray(refs)) refs = plat?.choisies || []; /* carte refaite après une question : mêmes photos */
    const L = pris(refs.map(r => vues.get(String(r))), MAX_PHOTOS);
    if (plat && L.length) { plat.choisies = L.map(p => p.ref); plat.at = Date.now(); }
    return L.map(pourCarte);
  }
  const dejaCherche = (uid, produit) => plats.has(clePlat(uid, produit));

  /* au oui : copie dans la médiathèque ; la même photo n'est jamais copiée deux fois */
  async function copier(ref, ranger) {
    if (!REF.test(String(ref))) return { code: 400, corps: { error: 'Photo inconnue.' } };
    const [banque, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
    if (banque === 'media') { const f = fichier(id); return f && fs.existsSync(f) ? { url: id } : { code: 404, corps: { error: 'Cette photo n’est plus dans la médiathèque.' } }; }
    const la = (await store.list('_assets')).find(d => d.data?.source?.ref === ref && fs.existsSync(path.join(uploadDir, d.data.nom)));
    if (la) return { url: '/media/' + la.data.nom };
    if (banque === 'pexels' && !cle) return { code: 503, corps: { error: 'La banque Pexels n’est plus branchée.' } };
    try {
      const p = await BANQUES[banque].une(id); if (!p) return { code: 404, corps: { error: 'Cette photo n’existe plus dans la banque d’images : décochez-la.' } };
      const octets = await demander(p.grande, { type: 'image', max: MAX_COPIE, attente: ATTENTE_COPIE }), type = typeImage(octets);
      if (!type) return { code: 415, corps: { error: 'Cette photo n’est pas lisible : décochez-la.' } };
      return await ranger({ type, octets, source: { ref, banque: p.banque, auteur: p.auteur, licence: p.licence, page: p.page } });
    } catch (e) {
      log.error?.('[barbara photos] copie', ref, e.message);
      return { code: 502, corps: { error: 'Une photo n’a pas pu être récupérée (' + (e.name === 'TimeoutError' ? 'trop long' : e.message) + ') : réessayez, ou décochez-la.' } };
    }
  }
  /* essai en lecture seule depuis le diagnostic : ce que la vraie banque répond, avec le compte du site */
  async function essai(q, licences) {
    /* « plat|recherche|recherche » : exactement ce que Barbara reçoit, sans les images */
    if (q.includes('|')) { const [produit, ...recherches] = q.split('|'); const { _blocs: B, info, ...r } = await chercher('_essai', { produit, recherches }); return { ...r, images: (B || []).filter(b => b.type === 'image').length }; }
    const j = await demander(OV + '?' + new URLSearchParams({ q, license: licences || 'cc0,pdm', category: 'photograph', size: 'medium,large', page_size: '20' }));
    return { compte: (await etatBanque()).etat, total: j.result_count, photos: (j.results || []).map(p => ({ id: p.id, titre: str(p.title, 80), licence: p.license, source: p.source, l: p.width })) };
  }
  return { essai, chercher, choisies, dejaCherche, copier, etatBanque, inscrire };
}

module.exports = { OUTILS, MAX_PHOTOS, creer, typeImage };
