'use strict';
/*
 * Lecture seule des données en ligne pour les fils Claude (Jean-Luc, 2026-12-17 : « Oui » après les reprises ABC Salles faites
 * à l'aveugle). Claude ne joint pas le serveur directement (proxy) : il passe par le workflow GitHub
 * .github/workflows/diagnostic.yml, lancé quand une branche du dépôt pousse diag/demande.json.
 *
 * Sécurité :
 * - AUCUN secret à créer : le workflow prouve qui il est avec le jeton OIDC de GitHub Actions (signé par GitHub),
 *   vérifié ici : bon émetteur, audience « magnolia-diag », dépôt jeprivatiz/magnolia-traiteur (numéro fixe), workflow
 *   diagnostic.yml, déclenché par un push (donc par quelqu'un qui a le droit d'écrire dans le dépôt).
 * - LECTURE SEULE : ce module ne fait que store.get / store.list ; il n'écrit que son propre journal (_diagJournal).
 * - Le dépôt est PUBLIC : la réponse est chiffrée ici (RSA-OAEP + AES-256-GCM) avec la clé publique envoyée par Claude,
 *   dont la clé privée ne quitte jamais son conteneur. Les journaux et la branche du workflow ne contiennent que du chiffré.
 * - Données inutiles retirées : collections de mots de passe, sessions, jetons, Gmail, Stripe… jamais lues ; champs
 *   « password / token / secret / iban… » retirés ; e-mails et téléphones masqués (je…@gmail.com, 06 •• •• •• 92).
 * - Coupure : Outils › « 🔎 Lecture seule pour Claude » (réglage _reglages/diag), ou variable DIAG_OFF=1.
 */
const crypto = require('crypto');
const zlib = require('zlib');

const ISS = 'https://token.actions.githubusercontent.com';
const AUD = 'magnolia-diag';
const DEPOT = 'jeprivatiz/magnolia-traiteur';
const DEPOT_ID = '1467286678'; /* numéro fixe du dépôt : un dépôt renommé ou recréé sous ce nom n'y a pas accès */
const WORKFLOW = DEPOT + '/.github/workflows/diagnostic.yml@';

/* collections jamais lues (mots de passe, sessions, liens privés, comptes reliés) */
const INTERDITES = new Set(['_users', '_useremail', '_sessions', '_csessions', '_stsessions', '_clientpass', '_resets', '_secret', '_gmail', '_gmailBoite', '_gagenda', '_todoist', '_stripe', '_devistoken', '_facturetoken', '_annivcode', '_mailings', '_clinks', '_diagJournal']);
const CHAMP_SECRET = /pass(word)?|mot_?de_?passe|^mdp$|hash|salt|token|secret|api_?key|apikey|^cle$|cookie|^iban$|^bic$|^rib$|refresh|signature_?img/i;

const RE_EMAIL = /([A-Za-z0-9._%+-]{1,64})@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const RE_TEL = /(?<![\d])(?:\+33\s?|0033\s?|0)[1-9](?:[\s.-]?\d{2}){4}(?![\d])/g;
const masquerEmail = (m, u, d) => (u.length <= 2 ? u[0] : u.slice(0, 2)) + '…@' + d;
const masquerTel = t => { const ch = t.replace(/\D/g, ''); return (t.startsWith('+') || t.startsWith('00') ? '+33 ' : '0' + ch.slice(-9, -8) + ' ') + '•• •• •• ' + ch.slice(-2); };
const masquer = s => String(s).replace(RE_EMAIL, masquerEmail).replace(RE_TEL, masquerTel);

/* copie nettoyée d'un document : champs secrets retirés, e-mails et téléphones masqués, très longs textes coupés */
function nettoyer(v, prof = 0) {
  if (v == null || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') { const s = masquer(v); return s.length > 30000 ? s.slice(0, 30000) + ` […coupé, ${s.length} car.]` : s; }
  if (prof > 12) return '[…]';
  if (Array.isArray(v)) return v.slice(0, 500).map(x => nettoyer(x, prof + 1)).concat(v.length > 500 ? [`[…${v.length - 500} de plus]`] : []);
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (CHAMP_SECRET.test(k)) { o[k] = x == null || x === '' ? x : '[retiré]'; continue; }
      /* pièces jointes / images en base64 : seulement la taille */
      if (typeof x === 'string' && x.length > 2000 && /^(data:|[A-Za-z0-9+/=\r\n]+$)/.test(x.slice(0, 200))) { o[k] = `[données ${Math.round(x.length / 1024)} Ko]`; continue; }
      o[k] = nettoyer(x, prof + 1);
    }
    return o;
  }
  return String(v);
}

const collectionDe = chemin => String(chemin || '').split('/').filter(Boolean)[0] || '';
const autorisee = chemin => { const c = collectionDe(chemin); return !!c && !INTERDITES.has(c) && !/\.\./.test(chemin); };

/* résumé d'un document pour les listes : champs simples seulement */
function resume(d, champs) {
  if (!d || typeof d !== 'object') return d;
  const o = {};
  const cles = champs?.length ? champs : Object.keys(d).filter(k => d[k] == null || ['string', 'number', 'boolean'].includes(typeof d[k]));
  for (const k of cles.slice(0, 40)) {
    let x = k.split('.').reduce((a, p) => (a == null ? a : a[p]), d);
    if (typeof x === 'string' && x.length > 300) x = x.slice(0, 300) + '…';
    o[k] = x;
  }
  return nettoyer(o);
}

/*
 * Requêtes comprises (tableau de textes) :
 *   "sante"                                 → nombre de documents par collection lue souvent, version du code
 *   "migr"                                  → toutes les reprises _migr (nom, date, nombre d'éléments)
 *   "doc:<chemin>"                          → un document entier (ex. doc:tickets/abc, doc:_migr/emailsPortails2)
 *   "liste:<collection>[?n=50&champs=a,b.c&tri=updatedAt]" → résumés, les plus récents d'abord
 *   "cherche:<collection>:<texte>"          → documents entiers dont le contenu contient le texte (max 20)
 *   "brevo"                                 → compte Brevo du site : titulaire (e-mail masqué), forfait, crédits ; jamais la clé
 *   "evenements:<demande d'avis>"            → suivi Brevo des e-mails envoyés à ce client (envoyé, reçu, ouvert, cliqué)
 *   "mailing"                               → chiffres du fichier clients (commandes par mois, montants, genres) ; aucun nom
 *   "photos:<licences>:<recherche>"        → essai de la banque de photos de Barbara (ex. photos:cc0,pdm:macaroni ham), rien n'est copié
 *   "outbox[:n]"                            → derniers e-mails / SMS partis (destinataire masqué, objet, résultat)
 */
async function executer(store, requetes, { version = '', brevo, photos, mailing } = {}) {
  const out = [];
  let taille = 0;
  for (const q0 of (Array.isArray(requetes) ? requetes : []).slice(0, 30)) {
    const q = String(q0 || '').trim();
    let r;
    try {
      if (q === 'sante') {
        const coll = ['demandes', 'devis', 'tickets', 'clients', 'factures', 'produits', 'lieux', '_outbox', '_migr', '_envoisAValider'];
        r = { version, collections: Object.fromEntries(await Promise.all(coll.map(async c => [c, (await store.list(c)).length]))) };
      } else if (q === 'migr') {
        r = (await store.list('_migr')).map(x => {
          const d = x.data || {}, n = {};
          for (const [k, v] of Object.entries(d)) if (Array.isArray(v)) n[k] = v.length; else if (typeof v === 'number' || typeof v === 'boolean') n[k] = v;
          return { nom: x.id, at: d.at || (x.updatedAt ? new Date(x.updatedAt).toISOString() : ''), ...n };
        }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
      } else if (q.startsWith('doc:')) {
        const p = q.slice(4);
        if (!autorisee(p)) throw new Error('collection non autorisée');
        r = nettoyer(await store.get(p));
      } else if (q.startsWith('liste:')) {
        const [c, qs] = q.slice(6).split('?');
        if (!autorisee(c)) throw new Error('collection non autorisée');
        const o = new URLSearchParams(qs || ''), n = Math.min(500, +o.get('n') || 50), champs = (o.get('champs') || '').split(',').filter(Boolean), tri = o.get('tri') || 'updatedAt';
        const l = await store.list(c);
        const cle = x => tri === 'updatedAt' ? x.updatedAt || 0 : String(x.data?.[tri] ?? '');
        l.sort((a, b) => (cle(b) > cle(a) ? 1 : cle(b) < cle(a) ? -1 : 0));
        r = { total: l.length, elements: l.slice(0, n).map(x => ({ id: x.id, majLe: x.updatedAt ? new Date(x.updatedAt).toISOString() : '', ...resume(x.data, champs) })) };
      } else if (q.startsWith('cherche:')) {
        const reste = q.slice(8), i = reste.indexOf(':');
        const c = reste.slice(0, i), txt = reste.slice(i + 1).toLowerCase();
        if (i < 1 || !txt) throw new Error('format : cherche:<collection>:<texte>');
        if (!autorisee(c)) throw new Error('collection non autorisée');
        const l = (await store.list(c)).filter(x => JSON.stringify(x.data || '').toLowerCase().includes(txt));
        r = { total: l.length, elements: l.slice(0, 20).map(x => ({ id: x.id, majLe: x.updatedAt ? new Date(x.updatedAt).toISOString() : '', data: nettoyer(x.data) })) };
      } else if (/^outbox(:\d+)?$/.test(q)) {
        const n = Math.min(300, +(q.split(':')[1] || 50));
        r = (await store.list('_outbox')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, n).map(d => nettoyer({
          kind: d.kind, at: d.at, live: d.live, demandeId: d.demandeId, equipe: d.equipe,
          a: d.kind === 'sms' ? d.payload?.recipient : (d.payload?.to || []).map(t => t.email).join(', '),
          objet: d.payload?.subject || '', sms: d.kind === 'sms' ? d.payload?.content : undefined,
          resultat: typeof d.result === 'string' ? d.result : d.result?.error ? 'erreur : ' + d.result.error : d.result?.retenu ? 'retenu (à valider)' : 'envoyé',
        }));
      } else if (q.startsWith('photos:')) {
        const m = /^photos:([a-z0-9,-]*):(.+)$/.exec(q); if (!m || !photos) throw new Error('format : photos:<licences>:<recherche>');
        r = await photos(m[2], m[1]);
      } else if (q === 'mailing') {
        if (!mailing) throw new Error('indisponible');
        r = await mailing(); /* des nombres seulement, aucune fiche */
      } else if (/^evenements:[\w-]+$/.test(q)) {
        const d = await store.get('demandesAvis/' + q.slice(11)), v = d && await brevo?.evenements?.(d.email); if (!v) throw new Error('suivi Brevo illisible');
        r = nettoyer(v.slice(0, 200));
      } else if (q === 'brevo') {
        if (!brevo?.compte) throw new Error('compte Brevo illisible');
        r = nettoyer({ ...await brevo.compte(), ...await brevo.expediteurs?.() });
      } else throw new Error('requête inconnue');
      const t = JSON.stringify(r ?? null).length;
      if (taille + t > 4e6) { out.push({ requete: q, erreur: 'réponse trop grosse : demander moins (n=…, champs=…)' }); continue; }
      taille += t;
      out.push({ requete: q, resultat: r ?? null });
    } catch (e) { out.push({ requete: q, erreur: e.message }); }
  }
  return out;
}

/* ---------- jeton OIDC de GitHub Actions ---------- */
const b64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
let jwks = { at: 0, keys: [] };
async function cleGithub(kid, fetchFn) {
  const trouve = () => jwks.keys.find(k => k.kid === kid);
  if (!trouve() || Date.now() - jwks.at > 3600e3) {
    const r = await fetchFn(ISS + '/.well-known/jwks');
    if (!r.ok) throw new Error('clés GitHub illisibles (' + r.status + ')');
    jwks = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const k = trouve();
  if (!k) throw new Error('clé de signature inconnue');
  return crypto.createPublicKey({ key: k, format: 'jwk' });
}
async function verifierJeton(jwt, { fetchFn = fetch, now = Date.now(), cle } = {}) {
  const [h, p, s] = String(jwt || '').split('.');
  if (!h || !p || !s) throw new Error('jeton absent');
  const head = JSON.parse(b64u(h).toString('utf8'));
  if (head.alg !== 'RS256') throw new Error('algorithme refusé');
  const pub = cle || await cleGithub(head.kid, fetchFn);
  if (!crypto.verify('RSA-SHA256', Buffer.from(h + '.' + p), pub, b64u(s))) throw new Error('signature invalide');
  const c = JSON.parse(b64u(p).toString('utf8')), t = Math.floor(now / 1000);
  if (c.iss !== ISS) throw new Error('émetteur refusé');
  if (![].concat(c.aud).includes(AUD)) throw new Error('audience refusée');
  if (!(c.exp > t) || (c.nbf && c.nbf > t + 60)) throw new Error('jeton expiré');
  if (c.repository !== DEPOT || String(c.repository_id) !== DEPOT_ID) throw new Error('dépôt refusé');
  if (!String(c.job_workflow_ref || c.workflow_ref || '').startsWith(WORKFLOW)) throw new Error('workflow refusé');
  if (c.event_name !== 'push') throw new Error('déclencheur refusé');
  return c;
}

/* ---------- chiffrement de la réponse ---------- */
function chiffrer(obj, pem) {
  const pub = crypto.createPublicKey(pem);
  if (pub.asymmetricKeyType !== 'rsa' || pub.asymmetricKeyDetails?.modulusLength < 3072) throw new Error('clé publique RSA 3072 bits minimum');
  const k = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const donnees = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj)))), c.final()]);
  return { alg: 'RSA-OAEP-256+A256GCM+gzip', cle: crypto.publicEncrypt({ key: pub, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, k).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), donnees: donnees.toString('base64') };
}
function dechiffrer(env, privPem) {
  const k = crypto.privateDecrypt({ key: privPem, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(env.cle, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(env.iv, 'base64'));
  d.setAuthTag(Buffer.from(env.tag, 'base64'));
  return JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(Buffer.from(env.donnees, 'base64')), d.final()])).toString('utf8'));
}

const actif = async (store, env) => !(env.DIAG_OFF === '1') && (await store.get('_reglages/diag'))?.actif !== false;

/* POST /api/diag  (Authorization: Bearer <jeton OIDC>)  { cle: <PEM publique>, nonce, requetes: [...] } */
function route({ store, env = process.env, version = '', fetchFn = fetch, log = console, cleTest, brevo, photos, mailing } = {}) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (env.DIAG_OFF === '1') return res.status(404).json({ error: 'Introuvable.' });
    let claims;
    try { claims = await verifierJeton(String(req.get('authorization') || '').replace(/^Bearer\s+/i, ''), { fetchFn, cle: cleTest }); }
    catch (e) { return res.status(401).json({ error: 'Accès refusé : ' + e.message }); }
    if (!(await actif(store, env))) return res.status(403).json({ error: 'Lecture seule coupée dans Outils.' });
    const { cle, nonce = '', requetes = [] } = req.body || {};
    let env2;
    const at = new Date().toISOString();
    try {
      const resultats = await executer(store, requetes, { version, brevo, photos, mailing });
      env2 = chiffrer({ nonce: String(nonce).slice(0, 80), at, resultats }, cle);
    } catch (e) { return res.status(400).json({ error: e.message }); }
    try {
      const id = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
      await store.set('_diagJournal/' + id, { at, branche: claims.ref || '', commit: String(claims.sha || '').slice(0, 10), run: claims.run_id || '', par: claims.actor || '', requetes: (Array.isArray(requetes) ? requetes : []).slice(0, 30).map(q => masquer(String(q)).slice(0, 200)) });
    } catch (e) { log.error?.('[diag] journal', e.message); }
    res.json({ nonce: String(nonce).slice(0, 80), at, ...env2 });
  };
}

async function journal(store, n = 30) {
  return (await store.list('_diagJournal')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, n);
}

module.exports = { route, executer, nettoyer, masquer, verifierJeton, chiffrer, dechiffrer, journal, actif, INTERDITES, AUD, DEPOT, DEPOT_ID };
