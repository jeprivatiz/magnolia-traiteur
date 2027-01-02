'use strict';
/*
 * Photos de l'ancien site WordPress (Jean-Luc, 2027-01-02) : l'hébergement OVH « magnoliaforevent.fr » s'arrête le 25/01/2027.
 * Les originaux de wp-content/uploads (lecture seule, sans code) sont copiés une fois dans l'espace de stockage de la
 * sauvegarde de nuit, sous ancien-site/originaux/ et ancien-site/vignettes/ : jamais sur le disque du serveur, jamais dans
 * GitHub (public), et hors du ménage des 30 jours, qui ne touche que base/ et fichiers/.
 * Liste des fichiers : un document par mois, _anciennesPhotos/m-2021-07 = { f: [{ p, v, o, e }] }
 *   p = chemin, v = chemin de la petite image, o = octets copiés (absent : pas encore copié), e = erreur (absent sur l'ancien site)
 */
const path = require('path');

const SOURCE = 'https://magnoliaforevent.fr/wp-content/uploads/';
const BASE = '_anciennesPhotos', ETAT = BASE + '/etat', ORIG = 'ancien-site/originaux/', VIGN = 'ancien-site/vignettes/';
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime', pdf: 'application/pdf' };
const ext = p => path.posix.extname(p).slice(1).toLowerCase();
const genre = p => (/^(jpe?g|png|webp|gif|heic|tiff?)$/.test(ext(p)) ? 'photo' : /^(mp4|mov)$/.test(ext(p)) ? 'video' : 'document');
const sansAccent = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* page « Index of » d'Apache → { dossiers, fichiers } */
function lireIndex(html) {
  const dossiers = [], fichiers = [];
  for (const m of html.matchAll(/<a href="([^"?/][^"?]*)">/g)) {
    let n; try { n = decodeURIComponent(m[1].replace(/&amp;/g, '&')); } catch { continue; }
    if (n.startsWith('.')) continue;
    if (n.endsWith('/')) dossiers.push(n); else fichiers.push(n);
  }
  return { dossiers, fichiers };
}

/* garde les originaux, écarte les miniatures fabriquées par WordPress (nom-300x200.jpg) quand leur original existe ; associe une petite image à chaque photo */
function trier(noms) {
  const tous = new Set(noms), tiges = new Set(), petites = new Map();
  const tige = p => p.replace(/-(scaled|rotated)(?=\.\w+$)/, '').replace(/-e\d{10,}(?=\.\w+$)/, '').replace(/-(scaled|rotated)(?=\.\w+$)/, '');
  for (const p of noms) { tiges.add(p.toLowerCase()); tiges.add(tige(p).toLowerCase()); }
  for (const p of noms) {
    const m = /^(.*)-(\d+)x(\d+)(\.\w+)$/.exec(p); if (!m) continue;
    const l = +m[2], h = +m[3], k = (m[1] + m[4]).toLowerCase(), note = l === 300 || h === 300 ? 2 : l === 150 ? 1 : 0;
    if (note && note > (petites.get(k)?.note || 0)) petites.set(k, { p, note });
  }
  const miniature = p => {
    const d = p.replace(/(\.\w+)\.(webp|avif)$/, '$1');
    if (d !== p && tous.has(d)) return true;
    const q = d.replace(/-\d+x\d+(?=\.\w+$)/, '');
    return q !== d && tiges.has(q.toLowerCase());
  };
  return noms.filter(p => !miniature(p)).sort().map(p => {
    const v = genre(p) === 'photo' && (petites.get(p.toLowerCase()) || petites.get(tige(p).toLowerCase()));
    return v ? { p, v: v.p } : { p };
  });
}

function createAnciennesPhotos({ store, s3, configuree, log = console, source = SOURCE, fetchFn = (...a) => globalThis.fetch(...a), pause = 2000, file = 3 }) {
  let promesse = null, enCours = '', cache = null;
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  const adresse = p => source + p.split('/').map(encodeURIComponent).join('/');

  /* null = absent de l'ancien site (404) ; un fichier coupé en route est une erreur, jamais une copie */
  async function prendre(p, essais = 4) {
    for (let i = 1; ; i++) {
      try {
        const r = await fetchFn(adresse(p), { signal: AbortSignal.timeout(300e3), headers: { 'accept-encoding': 'identity' } });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('réponse ' + r.status);
        const b = Buffer.from(await r.arrayBuffer()), l = r.headers.get('content-length');
        if (l && !r.headers.get('content-encoding') && +l !== b.length) throw new Error('fichier coupé');
        return b;
      } catch (e) { if (i >= essais) throw e; await attendre(pause * i); }
    }
  }

  async function inventorier() {
    const mois = [];
    const racine = lireIndex(String(await prendre('') || '')).dossiers.filter(d => /^\d{4}\/$/.test(d));
    if (!racine.length) throw new Error('L’ancien site ne montre plus ses dossiers.');
    for (const a of racine) for (const m of lireIndex(String(await prendre(a) || '')).dossiers.filter(d => /^\d\d\/$/.test(d))) {
      enCours = `inventaire ${m.slice(0, 2)}/${a.slice(0, 4)}`;
      const d = a + m, k = `m-${a.slice(0, 4)}-${m.slice(0, 2)}`, l = trier(lireIndex(String(await prendre(d) || '')).fichiers.map(n => d + n));
      if (!l.length) continue;
      const deja = new Map(((await store.get(BASE + '/' + k))?.f || []).map(x => [x.p, x]));
      await store.set(BASE + '/' + k, { f: l.map(x => deja.get(x.p) || x) });
      mois.push({ k, n: l.length });
    }
    return mois;
  }

  async function faire() {
    const S = s3();
    let E = (await store.get(ETAT)) || {};
    if (!E.mois) { enCours = 'inventaire'; E = { ...E, mois: await inventorier(), debut: new Date().toISOString() }; await store.set(ETAT, E); cache = null; }
    const total = E.mois.reduce((t, m) => t + m.n, 0);
    let vus = 0, echecs = 0;
    for (const m of E.mois) {
      const cle = BASE + '/' + m.k, D = await store.get(cle), reste = D.f.filter(x => x.o === undefined && !x.e);
      vus += D.f.length - reste.length;
      let faits = 0;
      const ouvrier = async () => {
        for (let x; (x = reste.shift());) {
          enCours = `${vus} fichiers copiés sur ${total}`;
          try {
            const b = await prendre(x.p);
            if (!b) x.e = 'absent de l’ancien site';
            else {
              await S.envoyer(ORIG + x.p, b); /* empreinte MD5 contrôlée par le stockage à l'arrivée */
              if (x.v) { const v = await prendre(x.v); if (v) await S.envoyer(VIGN + x.v, v); else delete x.v; }
              x.o = b.length;
            }
            vus++;
          } catch (e) { if (e.status === 403 || /NoSuchBucket/.test(e.code || '')) throw e; echecs++; log.warn?.('[anciennes photos]', x.p, e.message); }
          if (++faits % 100 === 0) await store.set(cle, D); /* une coupure ne fait pas tout recommencer */
        }
      };
      try { await Promise.all(Array.from({ length: file }, ouvrier)); } finally { if (faits) { await store.set(cle, D); cache = null; } }
    }
    if (echecs) throw new Error(`${echecs} fichier(s) à reprendre.`);
    /* contrôle final : chaque fichier noté est bien dans le stockage, au même poids */
    enCours = 'contrôle final';
    const la = new Map((await S.lister(ORIG)).map(x => [x.cle.slice(ORIG.length), x.octets]));
    let n = 0, octets = 0, absents = 0, manque = 0;
    for (const m of E.mois) {
      const cle = BASE + '/' + m.k, D = await store.get(cle); let change = false;
      for (const x of D.f) { if (x.e) { absents++; continue; } if (la.get(x.p) === x.o) { n++; octets += x.o; } else { manque++; delete x.o; change = true; } }
      if (change) await store.set(cle, D);
    }
    if (manque) throw new Error(`${manque} fichier(s) manquant(s) dans le stockage : reprise au prochain passage.`);
    E = { ...E, fini: new Date().toISOString(), n, octets, absents, erreur: null };
    await store.set(ETAT, E); cache = null;
    log.log?.(`[anciennes photos] terminé : ${n} fichiers, ${octets} octets, ${absents} absent(s)`);
    return E;
  }

  /* toutes les 10 min tant que la copie n'est pas finie : reprend là où elle s'est arrêtée */
  async function tour() {
    if (!configuree() || promesse) return null;
    if ((await store.get(ETAT))?.fini) return null;
    enCours = 'démarrage';
    promesse = faire().catch(async e => {
      await store.set(ETAT, { ...(await store.get(ETAT)), erreur: { at: new Date().toISOString(), message: e.message } });
      log.error?.('[anciennes photos]', e.message); return null;
    }).finally(() => { promesse = null; enCours = ''; });
    return promesse;
  }

  async function liste() {
    if (cache) return cache;
    const E = (await store.get(ETAT)) || {}, l = [];
    for (const m of E.mois || []) for (const x of (await store.get(BASE + '/' + m.k))?.f || []) if (x.o !== undefined) l.push({ ...x, g: genre(x.p), q: sansAccent(x.p.slice(8)).replace(/[^a-z0-9]+/g, ' ') });
    return (cache = l.reverse());
  }
  async function chercher({ q = '', annee = '', type = '', page = 1 } = {}) {
    const E = (await store.get(ETAT)) || {}, tous = await liste(), mots = sansAccent(String(q)).split(/[^a-z0-9]+/).filter(Boolean), par = 60;
    const l = tous.filter(x => (!annee || x.p.startsWith(annee + '/')) && (!type || x.g === type) && mots.every(m => x.q.includes(m)));
    const pages = Math.max(1, Math.ceil(l.length / par)), n = Math.min(pages, Math.max(1, +page || 1));
    return { configuree: configuree(), enCours, fini: E.fini || null, erreur: E.erreur || null, copies: tous.length, total: (E.mois || []).reduce((t, m) => t + m.n, 0), octets: tous.reduce((t, x) => t + x.o, 0),
      annees: [...new Set(tous.map(x => x.p.slice(0, 4)))].sort().reverse(), trouves: l.length, page: n, pages,
      items: l.slice((n - 1) * par, n * par).map(x => ({ p: x.p, g: x.g, o: x.o, vignette: !!x.v || (x.g === 'photo' && !!TYPES[ext(x.p)] && x.o < 1.5e6) })) };
  }
  /* seulement un fichier de la liste : aucun autre objet du stockage (copies de la base…) ne peut être lu par ici */
  async function lire(p, petite) {
    const x = (await liste()).find(y => y.p === String(p)); if (!x) return null;
    const mini = petite && x.v;
    return { nom: path.posix.basename(x.p), type: TYPES[ext(mini ? x.v : x.p)] || 'application/octet-stream', octets: await s3().lire(mini ? VIGN + x.v : ORIG + x.p) };
  }
  return { tour, chercher, lire };
}

function routes(A, { AP, sameSite, json, peut, wrap, audit, rangerMedia }) {
  const perdu = { error: 'Fichier introuvable dans la copie de l’ancien site.' };
  A.get('/actions/anciennes-photos', peut('admin'), wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await AP.chercher(req.query))));
  A.get('/actions/anciennes-photos/fichier', peut('admin'), wrap(async (req, res) => {
    const petite = req.query.v === '1', f = await AP.lire(req.query.p, petite); if (!f) return res.status(404).json(perdu);
    const montrer = /^(image|video)\/|pdf$/.test(f.type) && req.query.dl !== '1';
    res.set({ 'Content-Type': f.type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': petite ? 'private, max-age=604800' : 'private, no-store',
      'Content-Disposition': `${montrer ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.nom).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}` });
    res.end(f.octets);
  }));
  A.post('/actions/anciennes-photos/mediatheque', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const f = await AP.lire(req.body?.p); if (!f) return res.status(404).json(perdu);
    if (!/^(image|video)\//.test(f.type)) return res.status(415).json({ error: 'Seules les photos et les vidéos vont dans la Médiathèque. Téléchargez plutôt ce fichier.' });
    const r = await rangerMedia(req.ctx, f);
    res.status(r.code || 200).json(r.code ? r.corps : { ok: true, url: r.url });
  }));
}

module.exports = { createAnciennesPhotos, routes, lireIndex, trier };
