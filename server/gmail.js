'use strict';
/*
 * « 📧 Ma boîte Gmail » reliée à Barbara (Jean-Luc, 2026-12-12 : « que tous les commerciaux de la boîte puissent relier
 * leur boîte mail à Barbara pour qu'elle puisse les traiter directement », la sienne aussi).
 * - Chaque compte du back-office relie SA boîte Gmail (Google Workspace magnoliatraiteur.fr) par le bouton
 *   « Relier ma boîte Gmail » : accord Google (OAuth) une seule fois, lecture + envoi (gmail.readonly, gmail.send).
 * - Chacun ne voit que SA boîte : tout est rangé par compte (_gmail/<uid>, _gmailBoite/<uid>), aucune route ne lit la boîte d'un autre,
 *   même pour un administrateur.
 * - Le jeton Google est chiffré (AES-256-GCM, clé tirée de GOOGLE_CLIENT_SECRET) et gardé côté serveur seulement, jamais dans le dépôt.
 * - Toutes les 5 minutes : nouveaux e-mails de la boîte de réception (Principale), lus et triés par l'IA (mêmes catégories que la
 *   Boîte mail partagée) → Barbara les résume au point du matin, repère les demandes de devis et propose de créer la fiche client,
 *   l'opportunité et un devis en BROUILLON ; elle propose aussi des réponses, envoyées depuis la boîte Gmail de la personne
 *   SEULEMENT après son « oui ».
 * - Plusieurs boîtes par compte (Jean-Luc, 2026-12-27 : la sienne et celle de Liam, dont il gère les e-mails) : la première garde la
 *   clé <uid>, les suivantes <uid>~<code>. La liste les réunit (un même e-mail reçu dans deux boîtes n'apparaît qu'une fois) et une
 *   réponse part toujours de la boîte qui a reçu l'e-mail.
 * - Alarmes de la chaîne du froid (SenseAnywhere) regroupées par appareil, en haut tant que la température n'est pas redescendue ;
 *   messages automatiques dans « Notifications », jamais dans « À traiter ».
 * - Variables Railway : GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (client OAuth « Application Web » de la console Google Cloud de Magnolia),
 *   GMAIL_MODEL facultatif (modèle de l'IA pour le tri, Haiku par défaut : beaucoup moins cher).
 * - infos@magnoliatraiteur.fr ne se relie pas ici avant la bascule du site (règle Jean-Luc) : elle passe par la Boîte mail partagée.
 */
const crypto = require('crypto');
const { rid, sha } = require('./util');
const BM = require('./boite-mail');

const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_MSG = 150, MAX_VUS = 600, MAX_IA_TOUR = 20, MAX_BOITES = 8;
const INTERDITES = ['infos@magnoliatraiteur.fr'];
const CATEGORIES = { devis: 'Demande de devis', reponse: 'Réponse d’un client', question: 'Question', commande: 'Commande', fournisseur: 'Fournisseur', prospection: 'Publicité / démarchage', notification: 'Notification', spam: 'Indésirable', autre: 'Autre', interne: 'Équipe', alarme: 'Alarme' };
const SANS_ACTION = ['prospection', 'notification', 'spam', 'interne', 'alarme'];

const str = (v, n = 300) => (v == null ? '' : String(v).trim().slice(0, n));
const lower = v => str(v, 200).toLowerCase();
const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());
const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64url = s => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/* ---------- chiffrement du jeton ---------- */
function cle(secret) { return crypto.createHash('sha256').update('mg-gmail|' + String(secret || '')).digest(); }
function chiffrer(texte, secret) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', cle(secret), iv);
  const e = Buffer.concat([c.update(String(texte), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), e].map(b => b.toString('base64')).join('.');
}
function dechiffrer(paquet, secret) {
  try {
    const [iv, tag, e] = String(paquet || '').split('.').map(x => Buffer.from(x, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', cle(secret), iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(e), d.final()]).toString('utf8');
  } catch { return ''; }
}

/* ---------- lecture d'un e-mail Gmail (format=full) ---------- */
const entete = (m, n) => (m?.payload?.headers || []).find(h => String(h.name).toLowerCase() === n.toLowerCase())?.value || '';
function decodeMot(s) {
  return String(s || '').replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (x, cs, enc, t) => {
    try { const buf = /b/i.test(enc) ? Buffer.from(t, 'base64') : Buffer.from(t.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (y, h) => String.fromCharCode(parseInt(h, 16))), 'binary'); return /utf-?8/i.test(cs) ? buf.toString('utf8') : buf.toString('latin1'); } catch { return t; }
  });
}
function adresse(s) {
  const t = decodeMot(s).trim(), m = t.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { nom: str(m[1], 120), email: lower(m[2]) } : { nom: '', email: lower(t) };
}
const adresses = s => String(s || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(adresse).filter(x => x.email);
function corps(payload) {
  let txt = '', html = '';
  const parcours = p => {
    if (!p) return;
    if (p.filename && p.body?.attachmentId) return;
    if (p.mimeType === 'text/plain' && p.body?.data && !txt) txt = deB64url(p.body.data).toString('utf8');
    else if (p.mimeType === 'text/html' && p.body?.data && !html) html = deB64url(p.body.data).toString('utf8');
    (p.parts || []).forEach(parcours);
  };
  parcours(payload);
  return BM.sansBr((txt || BM.htmlVersTexte(html)).replace(/\r\n/g, '\n'));
}
/* coupe la citation des messages précédents (« Le … a écrit : », « > ») pour l'IA et l'affichage */
function sansCitation(t) {
  const L = String(t || '').split('\n'), out = [];
  for (const l of L) {
    if (/^(le .{5,120} a écrit|on .{5,120} wrote|-{2,} ?(message d'origine|original message|forwarded message)|de ?: .+@|from: .+@)/i.test(l.trim())) break;
    if (/^>/.test(l)) continue;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function lireMessage(m, moi = '') {
  const de = adresse(entete(m, 'From')), labels = m.labelIds || [];
  const at = (() => { const d = +m.internalDate; return d ? new Date(d).toISOString() : new Date().toISOString(); })();
  const complet = corps(m.payload);
  return {
    id: str(m.id, 40), threadId: str(m.threadId, 40), at, de, a: adresses(entete(m, 'To')).map(x => x.email), cc: adresses(entete(m, 'Cc')).map(x => x.email),
    replyTo: adresse(entete(m, 'Reply-To')).email || '', sujet: str(decodeMot(entete(m, 'Subject')), 300) || '(sans objet)',
    messageId: str(entete(m, 'Message-ID') || entete(m, 'Message-Id'), 300), references: str(entete(m, 'References'), 2000), inReplyTo: str(entete(m, 'In-Reply-To'), 300),
    extrait: str(m.snippet ? BM.htmlVersTexte(m.snippet) : '', 300), texte: str(sansCitation(complet) || complet, 6000),
    /* transfert automatique d'une autre boîte (Gmail ajoute X-Forwarded-For / X-Forwarded-To) */
    transfere: !!(entete(m, 'X-Forwarded-For') || entete(m, 'X-Forwarded-To') || entete(m, 'Resent-From')),
    transferePar: lower((entete(m, 'X-Forwarded-For').split(/\s+/)[0]) || adresse(entete(m, 'Resent-From')).email || ''),
    nonLu: labels.includes('UNREAD'), liste: !!entete(m, 'List-Unsubscribe'),
    auto: /^auto-(?:replied|generated)/i.test(entete(m, 'Auto-Submitted')) || /^(réponse automatique|automatic reply|out of office|absence)/i.test(decodeMot(entete(m, 'Subject'))),
    moi: !!moi && de.email === lower(moi),
  };
}
/* e-mail de réponse (MIME, texte UTF-8) */
/* html (facultatif) : e-mail en deux versions (texte + html avec la signature au logo cliquable, server/signature.js) */
function mime({ de, a, sujet, texte, html = '', inReplyTo = '', references = '' }) {
  const enc = s => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=';
  const b64 = x => Buffer.from(String(x), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  const h = [`From: ${de}`, `To: ${a}`, `Subject: ${enc(sujet)}`, 'MIME-Version: 1.0'];
  if (inReplyTo) h.push(`In-Reply-To: ${inReplyTo}`, `References: ${[references, inReplyTo].filter(Boolean).join(' ').trim()}`);
  if (!html) return b64url([...h, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'].join('\r\n') + '\r\n\r\n' + b64(texte));
  const f = 'mg_' + crypto.randomBytes(9).toString('hex');
  const part = (type, x) => `--${f}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(x)}\r\n`;
  return b64url([...h, `Content-Type: multipart/alternative; boundary="${f}"`].join('\r\n') + '\r\n\r\n' + part('text/plain', texte) + part('text/html', html) + `--${f}--\r\n`);
}
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sujetRe = s => /^\s*re\s*:/i.test(s) ? s : 'Re: ' + s;
/* Copie pour vérification (règle Jean-Luc 2026-12-12) : sa boîte reçoit aussi les e-mails de Romain et de Stéphanie, transférés ou en copie,
   seulement pour contrôler ; on n'y répond jamais. Copie = transfert automatique, ou un collègue en expéditeur, ou un collègue destinataire
   alors que la personne n'est pas elle-même en « À ». */
function estCopie(m, moi, equipe) {
  const E = new Set([...(equipe || [])].map(x => String(x).toLowerCase()).filter(x => x && x !== String(moi || '').toLowerCase()));
  const dest = [...(m.a || []), ...(m.cc || [])], col = dest.find(x => E.has(x));
  if (m.transfere) return m.transferePar && E.has(m.transferePar) ? m.transferePar : col || (E.has(m.de?.email) ? m.de.email : m.transferePar || 'transfert');
  if (E.has(m.de?.email)) return m.de.email;
  if (/^\s*(tr|fw|fwd)\s*:/i.test(m.sujet || '') && col) return col;
  if (!(m.a || []).includes(String(moi || '').toLowerCase()) && col) return col;
  return '';
}

/* ---------- alarmes de température SenseAnywhere (« [ALARM ACTIVATED] Alarme Chaîne du Froid - Congélateur ») ---------- */
const sansAccent = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function lireAlarme(m) {
  if (!/senseanywhere/i.test((m?.de?.email || '') + ' ' + (m?.de?.nom || ''))) return null;
  const x = String(m.sujet || '').match(/\[\s*alarm\s+(\w+)\s*\]\s*(.*)$/i); if (!x) return null;
  const t = (String(m.texte || '') + ' ' + String(m.extrait || '')).replace(/\s+/g, ' ');
  const d = t.match(/alarm \w+\s*:\s*(.+?),\s*(.{2,60}?)(?=\s+(?:you can|message|vous pouvez)\b)/i);
  const froid = t.match(/(cong[ée]lateur|r[ée]frig[ée]rateur|frigo|chambre (?:froide|positive|n[ée]gative)|armoire \w+)\s*(?:n°\s*)?(\d+)/i);
  const appareil = str((froid ? froid[1].charAt(0).toUpperCase() + froid[1].slice(1) + ' ' + froid[2] : d ? d[2] : x[2] || 'Sonde').replace(/_NEW\b/i, '').replace(/_/g, ' '), 80);
  const seuil = t.match(/(higher|lower) than\s*(-?\d+(?:[.,]\d+)?)\s*°?\s*C/i);
  return { cle: sansAccent(appareil).replace(/[^a-z0-9]+/g, ' ').trim(), appareil, resolue: /^(resolved|cleared|ended)$/i.test(x[1]), rappel: /^reminder$/i.test(x[1]), flou: !froid && !d,
    condition: seuil ? (/higher/i.test(seuil[1]) ? 'au-dessus de ' : 'en dessous de ') + seuil[2].replace('.', ',') + ' °C' : '' };
}
/* une ligne par appareil : active tant que le dernier message n'est pas « RESOLVED » (ou « C'est réglé » touché) ; revenue à la normale : montrée 24 h */
function alarmes(messages, maintenant = Date.now()) {
  const par = new Map();
  for (const m of [...(messages || [])].sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    const a = lireAlarme(m); if (!a) continue;
    if (a.flou && a.rappel && par.size) continue; /* rappel sans nom d'appareil : l'alarme d'origine est déjà là */
    let g = par.get(a.cle); if (!g) par.set(a.cle, g = { cle: a.cle, appareil: a.appareil, condition: '', active: false, depuis: '', fin: '', heures: [], reglee: false });
    if (a.condition) g.condition = a.condition;
    g.dernier = m.at; g.dernierId = m.id; g.reglee = !!m.alarmeReglee;
    if (a.resolue || m.alarmeReglee) { g.active = false; g.fin = m.alarmeReglee && !a.resolue ? m.alarmeReglee : m.at; }
    else { if (!g.active) { g.active = true; g.depuis = m.at; } }
    if (!a.resolue && !a.rappel) g.heures.push(m.at);
  }
  const hier = new Date(maintenant - 864e5).toISOString();
  return [...par.values()].map(({ heures, ...g }) => ({ ...g, declenchements24h: heures.filter(h => h >= hier).length }))
    .filter(g => g.active || g.fin >= hier).sort((a, b) => b.active - a.active || String(b.dernier).localeCompare(String(a.dernier)));
}
/* e-mails de machine reconnus sans IA : alarme, réponse automatique, « ne pas répondre » (dont Google Agenda), devis envoyé par notre propre site */
function triRapide(m) {
  if (m.moi) return { categorie: 'interne', resume: '', aRepondre: false };
  if (lireAlarme(m)) return { categorie: 'alarme', resume: m.extrait.slice(0, 160), aRepondre: false, sansIa: true };
  if (m.auto) return { categorie: 'notification', resume: '', aRepondre: false };
  if (/^(google agenda|google calendar)$/i.test(m.de?.nom || '') && /@(?:[\w-]+\.)*google\.com$/i.test(m.de?.email || '')) return { categorie: 'notification', resume: m.extrait.slice(0, 160), aRepondre: false, sansIa: true };
  if (INTERDITES.includes(m.de?.email) && /^\s*voici (?:notre|votre|nos|vos) devis\b/i.test(m.sujet || '')) return { categorie: 'notification', resume: m.extrait.slice(0, 160), aRepondre: false, sansIa: true };
  if (BM.noReply(m.de?.email)) return { categorie: m.liste ? 'prospection' : 'notification', resume: m.extrait.slice(0, 160), aRepondre: false, sansIa: true };
  return null;
}
const aRepondreDe = m => !!m.analyse?.aRepondre && !SANS_ACTION.includes(m.analyse?.categorie) && !m.repondu && !m.classe;
const devisAFaire = m => m.analyse?.categorie === 'devis' && !m.demandeId && !m.classe;

function createGmail({ store, env = process.env, ia, site = '', log = console, fetchFn, depuisMail, connuDe, cat, signature, iaCoupee = async () => false } = {}) {
  const f = fetchFn || ((...x) => fetch(...x));
  const id = () => env.GOOGLE_CLIENT_ID || '', secret = () => env.GOOGLE_CLIENT_SECRET || '';
  const configure = () => !!(id() && secret());
  const retourUrl = () => (env.GMAIL_REDIRECT_BASE || site).replace(/\/$/, '') + '/api/gmail/retour';
  const acces = new Map(); /* uid → { token, exp } */

  const proprio = bid => String(bid || '').replace(/^_gmail\//, '').split('~')[0]; /* compte propriétaire d'une boîte */
  /* adresses de l'équipe : comptes du back-office, boîtes Gmail reliées des autres, et la liste tapée par la personne */
  async function equipeDe(bid) {
    const uid = proprio(bid);
    const [us, gm, cpt] = await Promise.all([store.list('_users'), store.list('_gmail'), lireCompte(uid)]);
    const miennes = new Set(gm.filter(x => proprio(x.id) === uid && x.data?.jeton).map(x => lower(x.data.email)));
    const auto = [...us.filter(x => x.id !== uid).map(x => x.data?.email), ...gm.filter(x => proprio(x.id) !== uid && x.data?.jeton).map(x => x.data?.email)].map(lower).filter(e => isEmail(e) && !miennes.has(e)); /* une boîte reliée ici est la sienne, pas celle d'un collègue */
    const noms = {};
    for (const x of us) if (x.data?.email) noms[lower(x.data.email)] = x.data.name || x.data.email;
    for (const x of gm) if (x.data?.email && x.data?.jeton) { const u = us.find(y => y.id === proprio(x.id)); if (u?.data?.name) noms[lower(x.data.email)] = u.data.name; }
    Object.assign(noms, cpt?.copiesNoms || {});
    return { auto: [...new Set(auto)], perso: (cpt?.copies || []).filter(isEmail), toutes: [...new Set([...auto, ...(cpt?.copies || []).filter(e => !miennes.has(e))])], noms };
  }
  const lireCompte = async uid => (await store.get('_gmail/' + uid)) || null;
  const lireBoite = async uid => (await store.get('_gmailBoite/' + uid)) || { messages: [], vus: [] };
  const ecrireBoite = (uid, b) => {
    const l = (b.messages || []).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    /* les alarmes récentes restent, même si 150 e-mails sont arrivés depuis */
    const semaine = new Date(Date.now() - 7 * 864e5).toISOString();
    return store.set('_gmailBoite/' + uid, { ...b, messages: [...l.slice(0, MAX_MSG), ...l.slice(MAX_MSG).filter(m => m.at >= semaine && lireAlarme(m)).slice(0, 40)], vus: (b.vus || []).slice(-MAX_VUS) });
  };
  /* ---------- les boîtes d'un compte ---------- */
  const boitesDe = async uid => (await store.list('_gmail')).map(x => ({ bid: String(x.id).replace(/^_gmail\//, ''), cpt: x.data || {} }))
    .filter(x => proprio(x.bid) === uid && x.cpt.jeton).sort((x, y) => String(x.cpt.relieLe || '').localeCompare(String(y.cpt.relieLe || '')));
  /* tous les e-mails du compte ; un e-mail reçu dans deux boîtes n'est gardé qu'une fois (d'abord celui déjà traité, puis l'original plutôt que la copie) */
  async function reunis(uid, boite = '') {
    const out = [], par = new Map(), poids = m => (m.repondu || m.classe || m.demandeId ? 2 : 0) + (m.copieDe ? 0 : 1);
    for (const { bid, cpt } of await boitesDe(uid)) {
      if (boite && lower(cpt.email) !== lower(boite)) continue;
      for (const m of (await lireBoite(bid)).messages || []) {
        const x = { ...m, boite: cpt.email }, k = m.messageId || bid + '|' + m.id, i = par.get(k);
        if (i === undefined) { par.set(k, out.length); out.push(x); } else if (poids(x) > poids(out[i])) out[i] = x;
      }
    }
    return out.sort((x, y) => String(y.at).localeCompare(String(x.at)));
  }
  /* l'e-mail et sa boîte, seulement parmi les boîtes de la personne */
  async function trouver(uid, msgId) {
    for (const { bid, cpt } of await boitesDe(uid)) { const b = await lireBoite(bid), m = (b.messages || []).find(x => x.id === msgId); if (m) return { bid, cpt, b, m }; }
    return null;
  }

  async function jeton(form) {
    const r = await f('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw Object.assign(new Error(j.error_description || j.error || 'Google a refusé (' + r.status + ')'), { code: j.error || 'google' });
    return j;
  }
  async function token(uid) {
    const c = acces.get(uid);
    if (c && c.exp > Date.now() + 60e3) return c.token;
    const cpt = await lireCompte(uid);
    const refresh = cpt?.jeton ? dechiffrer(cpt.jeton, secret()) : '';
    if (!refresh) throw Object.assign(new Error('Boîte Gmail pas reliée.'), { code: 'non_relie' });
    try {
      const j = await jeton({ client_id: id(), client_secret: secret(), refresh_token: refresh, grant_type: 'refresh_token' });
      acces.set(uid, { token: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1000 });
      return j.access_token;
    } catch (e) {
      if (e.code === 'invalid_grant') await store.set('_gmail/' + uid, { ...cpt, erreur: 'Google a retiré l’accès (mot de passe changé ou accès révoqué) : reliez la boîte à nouveau.' });
      throw e;
    }
  }
  async function gapi(uid, p, { method = 'GET', body } = {}) {
    const t = await token(uid);
    const r = await f(API + p, { method, headers: { authorization: 'Bearer ' + t, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error?.message || 'Gmail a répondu ' + r.status), { status: r.status });
    return j;
  }

  /* copies pour vérification : `copieDe` = adresse du collègue, `copieNom` = son nom (jamais de réponse proposée) */
  async function marquerCopies(uid, moi, eq) {
    const b = await lireBoite(uid); let n = 0;
    for (const y of b.messages || []) {
      if (y.copieDe) { if (eq.noms[y.copieDe] && y.copieNom !== eq.noms[y.copieDe]) { y.copieNom = eq.noms[y.copieDe]; n++; } continue; }
      if (y.repondu) continue;
      const c = estCopie(y, moi, eq.toutes);
      if (c) { const l = c.split('@')[0].split(/[._-]/)[0]; y.copieDe = c; y.copieNom = eq.noms[c] || (c === 'transfert' ? 'Transfert' : l.charAt(0).toUpperCase() + l.slice(1)); n++; }
    }
    if (n) await ecrireBoite(uid, b);
    return n;
  }
  /* ---------- l'IA lit un e-mail (mêmes catégories que la Boîte mail partagée) ---------- */
  /* correspondant connu = collègue, client du CRM, ou quelqu'un à qui on a déjà écrit (Jean-Luc 2026-12-13 : la réponse de
     Grégoire, freelance Google Ads, rangée en pub). Résultat gardé 1 h par adresse. */
  const DEJA_ECRIT = 'personne à qui nous avons déjà écrit';
  const connusCache = new Map();
  async function estConnu(uid, email) {
    email = lower(email); if (!isEmail(email) || BM.noReply(email)) return '';
    const k = uid + '|' + email, c = connusCache.get(k);
    if (c && Date.now() - c.at < 3600e3) return c.v;
    let v = '';
    try {
      const eq = await equipeDe(uid);
      if (eq.noms[email] || eq.toutes.includes(email)) v = 'collègue de l’équipe';
      if (!v && connuDe) { const cl = await connuDe(email); if (cl) v = 'client ou contact du CRM'; }
      if (!v) { const r = await gapi(uid, '/messages?maxResults=1&q=' + encodeURIComponent('in:sent to:' + email)); if (r.messages?.length) v = DEJA_ECRIT; }
    } catch (e) { log.warn?.('[gmail] connu', e.message); }
    connusCache.set(k, { at: Date.now(), v });
    return v;
  }
  async function analyser(m, uid) {
    const vite = triRapide(m); if (vite) return vite;
    const reponse = BM.estReponse({ sujet: m.sujet, references: m.references, inReplyTo: m.inReplyTo });
    const connu = uid ? await estConnu(uid, m.de?.email) : '';
    if (m.liste && !reponse && !connu) return { categorie: 'prospection', resume: m.extrait.slice(0, 160), aRepondre: false, sansIa: true };
    if (!ia?.actif) return { categorie: 'autre', resume: m.extrait.slice(0, 160), aRepondre: true, sansIa: true };
    const C = cat ? await cat.get() : { reglages: {}, lieux: [] }, R = C.reglages || {};
    const prompt = BM.promptAnalyse({ de: m.de, a: m.a, sujet: m.sujet, texte: m.texte, portail: BM.portailDe({ de: m.de, sujet: m.sujet, texte: m.texte }), evenements: R.evenements || [], lieux: C.lieux, aujourdhui: new Date().toISOString().slice(0, 10), connu: connu || (reponse ? 'réponse à un échange en cours' : '') });
    const lire = async modele => BM.nettoyerAnalyse(JSON.parse(String(await ia.demander(prompt, { effort: 'low', maxTokens: 2000, usage: 'gmail', auto: true, modele })).replace(/^[^{]*/, '').replace(/[^}]*$/, '')), R.evenements || []);
    /* une notification reste une notification quand on a seulement déjà écrit à cette adresse (banque, hébergeur…) : ni client, ni collègue, ni réponse */
    const garde = an => an.categorie === 'notification' && !reponse && (!connu || connu === DEJA_ECRIT) ? { ...an, aRepondre: false } : BM.proteger(an, { reponse, connu: !!connu });
    /* tri par Sonnet (Haiku se trompait trop sur les vrais correspondants) */
    try { return garde(await lire(env.GMAIL_MODEL || 'claude-sonnet-5-5')); }
    catch (e) {
      try { return garde(await lire(undefined)); } catch (e2) { log.warn?.('[gmail] analyse', e2.message); return { categorie: 'autre', resume: m.extrait.slice(0, 160), aRepondre: true, erreur: e2.texte || e2.message }; }
    }
  }

  /* ---------- nouveaux e-mails ---------- */
  /* une seule relève à la fois par boîte ; chaque e-mail est rangé dès qu'il est lu (avant : tout à la fin, la liste restait vide
     plusieurs minutes pendant la première relève, Jean-Luc 2026-12-12) */
  const enCours = new Map();
  function synchroniser(uid, o = {}) {
    if (enCours.has(uid)) return enCours.get(uid);
    const p = relever(uid, o).finally(() => enCours.delete(uid));
    enCours.set(uid, p);
    return p;
  }
  async function relever(uid, { max = 25 } = {}) {
    const cpt = await lireCompte(uid);
    if (!cpt?.jeton) return { relie: false };
    const b0 = await lireBoite(uid), vus = new Set(b0.vus || []);
    const q = encodeURIComponent('in:inbox newer_than:' + (b0.messages?.length ? 3 : 7) + 'd -category:promotions -category:social -category:forums');
    let l;
    try { l = await gapi(uid, '/messages?maxResults=' + max + '&q=' + q); }
    catch (e) { await store.set('_gmail/' + uid, { ...(await lireCompte(uid)), erreur: e.code === 'non_relie' ? '' : str(e.message, 300), derniereErreur: new Date().toISOString() }); throw e; }
    const nouveaux = (l.messages || []).filter(x => !vus.has(x.id));
    let ia_n = 0, ajoutes = 0;
    /* d'abord tous les e-mails rangés sans IA (visibles tout de suite), puis l'IA les lit un par un */
    const lus = [];
    for (const x of nouveaux) {
      try { const m = lireMessage(await gapi(uid, '/messages/' + encodeURIComponent(x.id) + '?format=full'), cpt.email); m.analyse = triRapide(m) || { categorie: 'autre', resume: m.extrait.slice(0, 160), aRepondre: !m.liste && !m.moi, plusTard: true }; lus.push(m); vus.add(x.id); ajoutes++; }
      catch (e) { log.warn?.('[gmail] message', e.message); }
    }
    if (lus.length) { const b = await lireBoite(uid); const ids = new Set(lus.map(m => m.id)); b.messages = [...lus, ...(b.messages || []).filter(y => !ids.has(y.id))]; b.vus = [...vus]; await ecrireBoite(uid, b); }
    /* e-mails déjà rangés : messages de machine reclassés sans IA ; une seule fois, l'IA relit ceux gardés à tort « À traiter » parce qu'on
       avait déjà écrit à l'expéditeur (2026-12-27) */
    {
      const b = await lireBoite(uid); let n = 0;
      for (const y of b.messages || []) {
        if (y.repondu || y.demandeId) continue;
        const v = y.analyse?.categorie === 'prospection' ? null : triRapide(y);
        if (v && v.categorie !== y.analyse?.categorie) { y.analyse = { ...v, resume: y.analyse?.resume || v.resume }; n++; }
        else if (!v && !b.tri2 && !y.classe && !y.copieDe && y.analyse?.protege === 'correspondant connu') { y.analyse = { ...y.analyse, plusTard: true }; n++; }
      }
      if (n || !b.tri2) { b.tri2 = true; await ecrireBoite(uid, b); }
    }
    /* copies pour vérification : reconnues sans IA, y compris celles déjà triées avant cette règle */
    const eq = await equipeDe(uid);
    await marquerCopies(uid, cpt.email, eq);
    /* Barbara coupée (par le responsable ou par la personne) : e-mails relevés quand même, mais AUCUN appel à l'IA (Jean-Luc 2026-12-16 :
       « quand je désactive Barbara, on peut être encore débité ? ») ; ils seront triés quand elle sera rallumée */
    const aLire = (await iaCoupee(proprio(uid))) ? [] : (await lireBoite(uid)).messages.filter(y => y.analyse?.plusTard).map(y => y.id);
    for (const id of aLire) {
      if (ia_n >= MAX_IA_TOUR) break;
      const m = (await lireBoite(uid)).messages.find(y => y.id === id); if (!m) continue;
      const an = await analyser(m, uid);
      if (!an.sansIa && !['interne', 'notification'].includes(an.categorie)) ia_n++;
      const b = await lireBoite(uid), y = b.messages.find(z => z.id === id);
      if (y) { y.analyse = an; await ecrireBoite(uid, b); }
    }
    await store.set('_gmail/' + uid, { ...(await lireCompte(uid)), derniere: new Date().toISOString(), erreur: '' });
    return { relie: true, nouveaux: ajoutes };
  }
  /* toutes les boîtes de la personne ; une boîte en panne n'empêche pas les autres */
  async function synchroniserTout(uid) {
    const B = await boitesDe(uid); if (!B.length) return { relie: false };
    const r = await Promise.allSettled(B.map(x => synchroniser(x.bid)));
    const ok = r.filter(x => x.status === 'fulfilled');
    if (!ok.length) throw r[0].reason;
    return { relie: true, nouveaux: ok.reduce((n, x) => n + (x.value.nouveaux || 0), 0) };
  }
  async function tour() {
    if (!configure()) return 0;
    let n = 0;
    for (const { id: k, data } of await store.list('_gmail')) {
      const uid = String(k).replace(/^_gmail\//, '');
      if (!data?.jeton || data.erreur?.startsWith('Google a retiré')) continue;
      try { n += (await synchroniser(uid)).nouveaux || 0; } catch (e) { log.warn?.('[gmail] synchro', uid, e.message); }
    }
    return n;
  }

  /* ---------- vue ---------- */
  const vueMsg = (m, complet = false) => ({ id: m.id, threadId: m.threadId, at: m.at, de: m.de, a: m.a, sujet: m.sujet, extrait: m.extrait, nonLu: m.nonLu,
    categorie: m.analyse?.categorie || 'autre', categorieLib: CATEGORIES[m.analyse?.categorie] || 'Autre', resume: m.analyse?.resume || '', aRepondre: aRepondreDe(m), boite: m.boite || '',
    repondu: m.repondu || '', classe: !!m.classe, copie: !!m.copieDe, copieNom: m.copieNom || '', demandeId: m.demandeId || '', devisId: m.devisId || '', clientId: m.clientId || '', portail: m.analyse?.portail || '',
    ...(complet ? { texte: m.texte, analyse: m.analyse || null, reponses: m.reponses || [] } : {}) });
  async function etat(uid, boite = '') {
    const [B, perso, eq] = await Promise.all([boitesDe(uid), lireCompte(uid), equipeDe(uid)]);
    const tous = await reunis(uid, boite), L = tous.filter(m => !m.copieDe && !['spam', 'interne', 'alarme'].includes(m.analyse?.categorie));
    const boites = B.map(({ bid, cpt }) => ({ id: bid, email: cpt.email, derniere: cpt.derniere || '', erreur: cpt.erreur || '', enCours: enCours.has(bid) }));
    return { configure: configure(), retour: retourUrl(), relie: B.length > 0, boites, maxBoites: MAX_BOITES, enCours: boites.some(x => x.enCours), aLire: tous.filter(m => m.analyse?.plusTard).length,
      copiesAuto: eq.auto, copiesPerso: eq.perso.map(e => (perso?.copiesNoms?.[e] ? perso.copiesNoms[e] + ' ' : '') + e), copies: tous.filter(m => m.copieDe).length,
      email: boites.map(x => x.email).join(', '), depuis: B[0]?.cpt.relieLe || '', derniere: boites.map(x => x.derniere).sort().pop() || '',
      erreur: boites.filter(x => x.erreur).map(x => (boites.length > 1 ? x.email + ' : ' : '') + x.erreur).join(' '),
      /* une alarme se montre quelle que soit la boîte choisie */
      alarmes: alarmes(boite ? await reunis(uid) : tous),
      aRepondre: L.filter(aRepondreDe).length, devis: L.filter(devisAFaire).length, aTraiter: L.filter(m => aRepondreDe(m) || devisAFaire(m)).length, nonLus: L.filter(m => m.nonLu).length };
  }
  function filtrer(messages, { filtre = 'tous', q = '', jours = 0 } = {}) {
    const mots = String(q || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean);
    const depuis = jours > 0 ? new Date(Date.now() - jours * 864e5).toISOString() : '';
    return (messages || []).filter(m => {
      const c = m.analyse?.categorie;
      if (filtre === 'copies') { if (!m.copieDe) return false; }
      else if (m.copieDe && filtre !== 'tous') return false;
      if (c === 'interne') return false;
      if (filtre !== 'spam' && c === 'spam') return false;
      if (filtre === 'a_traiter' && !aRepondreDe(m) && !devisAFaire(m)) return false;
      if (filtre === 'a_repondre' && !aRepondreDe(m)) return false;
      if (filtre === 'notifications' && !['notification', 'alarme'].includes(c)) return false;
      if (filtre === 'devis' && c !== 'devis') return false;
      if (filtre === 'non_lus' && (!m.nonLu || c === 'alarme')) return false;
      if (filtre === 'importants' && SANS_ACTION.includes(c)) return false;
      if (depuis && m.at < depuis) return false;
      if (mots.length) { const h = [m.sujet, m.de?.nom, m.de?.email, m.texte, m.analyse?.resume].join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); if (!mots.every(w => h.includes(w))) return false; }
      return true;
    });
  }
  /* bilan des copies par collègue (Jean-Luc 2026-12-12 : « Romain a reçu tant d'e-mails de clients », résumé par personne) */
  const CLIENT = ['devis', 'reponse', 'question', 'commande'];
  async function bilanCopies(uid, { heures = 30, personne = '' } = {}) {
    const tous = await reunis(uid), depuis = new Date(Date.now() - heures * 36e5).toISOString();
    const q = String(personne || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const par = new Map();
    for (const m of tous) {
      if (!m.copieDe || m.at < depuis) continue;
      const nom = m.copieNom || m.copieDe;
      if (q && !nom.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)) continue;
      if (!par.has(nom)) par.set(nom, []);
      par.get(nom).push(m);
    }
    return [...par.entries()].map(([nom, l]) => {
      const cl = l.filter(m => CLIENT.includes(m.analyse?.categorie));
      return { personne: nom, emailsDeClients: cl.length, demandesDeDevis: cl.filter(m => m.analyse?.categorie === 'devis').length, autres: l.length - cl.length,
        resumes: cl.slice(0, 12).map(m => ({ client: m.de?.nom || m.de?.email, objet: m.sujet, quoi: m.analyse?.resume || m.extrait, categorie: CATEGORIES[m.analyse?.categorie] || '', recu: m.at })) };
    }).sort((x, y) => y.emailsDeClients - x.emailsDeClients);
  }
  /* résumé pour le point du matin de Barbara */
  async function resume(uid) {
    const e = await etat(uid);
    if (!e.relie) return { relie: false, info: e.configure ? 'pas reliée (menu › Ma boîte Gmail › bouton « Relier ma boîte Gmail »)' : 'pas encore possible : Jean-Luc doit d’abord créer l’accès Google' };
    const hier = new Date(Date.now() - 30 * 36e5).toISOString();
    const L = filtrer(await reunis(uid), { filtre: 'importants' });
    const court = m => ({ emailId: m.id, ...(e.boites.length > 1 ? { boite: m.boite } : {}), de: m.de?.nom || m.de?.email, objet: m.sujet, recu: m.at, resume: m.analyse?.resume || m.extrait, categorie: CATEGORIES[m.analyse?.categorie] || 'Autre' });
    return { relie: true, adresse: e.email, erreur: e.erreur || undefined, alarmesEnCours: e.alarmes.filter(a => a.active).map(a => ({ appareil: a.appareil, probleme: a.condition, depuis: a.depuis, declenchementsEn24h: a.declenchements24h })),
      nouveauxDepuisHier: L.filter(m => m.at >= hier).length,
      demandesDeDevisSansOpportunite: L.filter(devisAFaire).slice(0, 8).map(court),
      aRepondre: L.filter(m => aRepondreDe(m) && m.analyse?.categorie !== 'devis').slice(0, 10).map(court),
      autresNouveaux: L.filter(m => m.at >= hier && !m.analyse?.aRepondre && m.analyse?.categorie !== 'devis').slice(0, 8).map(court),
      copiesDeLEquipe: await bilanCopies(uid) };
  }

  /* ---------- envoi d'une réponse depuis la boîte de la personne ---------- */
  async function repondre(uid, msgId, texte, { a, sujet } = {}) {
    const { bid, cpt, b, m } = (await trouver(uid, msgId)) || {};
    if (!m) throw Object.assign(new Error('E-mail introuvable dans votre boîte.'), { status: 404 });
    const dest = isEmail(a) ? lower(a) : (isEmail(m.replyTo) && !BM.noReply(m.replyTo) ? m.replyTo : m.de.email);
    if (!isEmail(dest) || BM.noReply(dest)) throw Object.assign(new Error('Pas d’adresse à qui répondre (expéditeur « ne pas répondre »).'), { status: 400 });
    const corps = str(texte, 20000);
    if (!corps) throw Object.assign(new Error('Message vide.'), { status: 400 });
    const s = str(sujet, 300) || sujetRe(m.sujet);
    /* signature commune (Jean-Luc, 2026-12-12) : Prénom NOM, portable, logo Magnolia cliquable vers le site */
    const sig = signature ? await signature(uid).catch(() => null) : null;
    const html = sig ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1f2a24;line-height:1.5">${escH(corps).replace(/\n/g, '<br>')}</div>${sig.html}` : '';
    const r = await gapi(bid, '/messages/send', { method: 'POST', body: { raw: mime({ de: cpt.email, a: dest, sujet: s, texte: sig ? corps + '\n\n' + sig.texte : corps, html, inReplyTo: m.messageId, references: m.references }), threadId: m.threadId } });
    const now = new Date().toISOString();
    m.repondu = now; m.reponses = [...(m.reponses || []), { at: now, a: dest, sujet: s, texte: corps, gmailId: r.id || '' }];
    await ecrireBoite(bid, b);
    return { ok: true, a: dest, sujet: s, de: cpt.email };
  }

  function routes(app, A, { sameSite, json, wrap, audit = () => {} }) {
    A.get('/gmail', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await etat(req.ctx.uid, str(req.query.boite, 200)))));
    A.get('/gmail/bilan-equipe', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ bilan: await bilanCopies(req.ctx.uid, { heures: Math.min(24 * 31, Math.max(1, +req.query.heures || 30)), personne: str(req.query.personne, 60) }) })));
    A.get('/gmail/resume', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await resume(req.ctx.uid))));
    A.post('/gmail/relier', sameSite, json, wrap(async (req, res) => {
      if (!configure()) return res.status(400).json({ error: 'L’accès Google n’est pas encore créé : Jean-Luc doit ajouter GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET dans Railway.' });
      /* boite = boîte à relier de nouveau ; autre = une boîte de plus (Google demande alors quel compte choisir) */
      const B = await boitesDe(req.ctx.uid), refaire = B.find(x => x.bid === req.body?.boite), autre = !refaire && B.length > 0;
      if (autre && B.length >= MAX_BOITES) return res.status(400).json({ error: MAX_BOITES + ' boîtes au maximum par compte : déliez-en une d’abord.' });
      const conseil = refaire ? refaire.cpt.email : autre ? '' : req.ctx.email;
      const etatOauth = rid(24);
      await store.set('_gmailEtat/' + sha(etatOauth), { uid: req.ctx.uid, exp: Date.now() + 15 * 6e4 });
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      for (const [k, v] of Object.entries({ client_id: id(), redirect_uri: retourUrl(), response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: autre ? 'select_account consent' : 'consent', include_granted_scopes: 'true', state: etatOauth, ...(isEmail(conseil) ? { login_hint: conseil } : {}) })) u.searchParams.set(k, v);
      res.json({ url: u.toString() });
    }));
    A.post('/gmail/delier', sameSite, json, wrap(async (req, res) => {
      const uid = req.ctx.uid, B = await boitesDe(uid), x = req.body?.boite ? B.find(y => y.bid === req.body.boite) : B.length === 1 ? B[0] : null;
      if (!x) return res.status(B.length ? 400 : 404).json({ error: B.length ? 'Choisissez la boîte à délier.' : 'Boîte Gmail pas reliée.' });
      const t = dechiffrer(x.cpt.jeton, secret());
      if (t) await f('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'token=' + encodeURIComponent(t) }).catch(() => null);
      /* les adresses des collègues sont rangées avec la première boîte : elles servent à toutes, on les garde */
      await store.set('_gmail/' + x.bid, { email: '', jeton: '', deliéLe: new Date().toISOString(), ...(x.cpt.copies ? { copies: x.cpt.copies, copiesNoms: x.cpt.copiesNoms || {} } : {}) });
      await store.set('_gmailBoite/' + x.bid, { messages: [], vus: [] });
      acces.delete(x.bid);
      audit(req.ctx, 'boîte Gmail déliée', 'gmail', x.cpt.email || '');
      res.json({ ok: true, email: x.cpt.email });
    }));
    /* « C'est réglé » : l'alarme quitte le haut de l'écran ; un nouveau déclenchement la fait revenir */
    A.post('/gmail/alarmes/regler', sameSite, json, wrap(async (req, res) => {
      const c = str(req.body?.cle, 100), now = new Date().toISOString(); let n = 0;
      for (const { bid } of await boitesDe(req.ctx.uid)) {
        const b = await lireBoite(bid); let k = 0;
        for (const m of b.messages || []) if (lireAlarme(m)?.cle === c && !m.alarmeReglee) { m.alarmeReglee = now; k++; }
        if (k) { await ecrireBoite(bid, b); n += k; }
      }
      res.json({ ok: true, messages: n });
    }));
    A.post('/gmail/copies', sameSite, json, wrap(async (req, res) => {
      const cpt = await lireCompte(req.ctx.uid), B = await boitesDe(req.ctx.uid);
      if (!B.length) return res.status(400).json({ error: 'Boîte Gmail pas reliée.' });
      /* une ligne par collègue : « Romain GOUJON romain@… » (le nom est facultatif) */
      const l = [], noms = {};
      for (const ligne of String(req.body?.adresses || '').split(/\n|;/)) {
        for (const e of ligne.match(/[^\s<>,;:]+@[^\s<>,;:]+\.[a-z]{2,}/gi) || []) { const em = lower(e); if (!l.includes(em)) l.push(em); const nom = str(ligne.replace(/[^\s<>,;:]+@[^\s<>,;:]+/g, '').replace(/[<>:,=-]+/g, ' ').replace(/\s+/g, ' '), 60); if (nom) noms[em] = nom; }
      }
      await store.set('_gmail/' + req.ctx.uid, { ...cpt, copies: l.slice(0, 50), copiesNoms: noms });
      let n = 0; for (const x of B) n += await marquerCopies(x.bid, x.cpt.email, await equipeDe(x.bid));
      res.json({ ok: true, adresses: l, reclasses: n });
    }));
    A.post('/gmail/synchroniser', sameSite, json, wrap(async (req, res) => {
      try { const r = await Promise.race([synchroniserTout(req.ctx.uid), new Promise(ok => setTimeout(() => ok({ relie: true, enCours: true }), +(env.GMAIL_ATTENTE_MS || 20000)))]); res.json({ ...r, ...(await etat(req.ctx.uid)) }); }
      catch (e) { res.status(e.code === 'non_relie' ? 400 : 502).json({ error: e.message }); }
    }));
    A.get('/gmail/messages', wrap(async (req, res) => {
      const l = filtrer(await reunis(req.ctx.uid, str(req.query.boite, 200)), { filtre: str(req.query.filtre, 20) || 'importants', q: str(req.query.q, 100), jours: +req.query.jours || 0 });
      res.set('Cache-Control', 'no-store').json({ total: l.length, messages: l.slice(0, Math.min(150, +req.query.n || 60)).map(m => vueMsg(m)) });
    }));
    A.get('/gmail/messages/:id', wrap(async (req, res) => {
      const { m, cpt } = (await trouver(req.ctx.uid, req.params.id)) || {};
      if (!m) return res.status(404).json({ error: 'E-mail introuvable dans votre boîte.' });
      res.set('Cache-Control', 'no-store').json(vueMsg({ ...m, boite: cpt.email }, true));
    }));
    A.post('/gmail/messages/:id/repondre', sameSite, json, wrap(async (req, res) => {
      try { const r = await repondre(req.ctx.uid, req.params.id, req.body?.texte, { a: req.body?.a, sujet: req.body?.sujet }); audit(req.ctx, 'réponse envoyée depuis sa boîte Gmail', 'gmail', r.a); res.json(r); }
      catch (e) { res.status(e.status && e.status < 500 ? e.status : 502).json({ error: e.message }); }
    }));
    A.post('/gmail/messages/:id/classer', sameSite, json, wrap(async (req, res) => {
      const { bid, b, m } = (await trouver(req.ctx.uid, req.params.id)) || {};
      if (!m) return res.status(404).json({ error: 'E-mail introuvable dans votre boîte.' });
      m.classe = req.body?.classe !== false; await ecrireBoite(bid, b); res.json({ ok: true });
    }));
    /* proposition de réponse par l'IA (relue par la personne, jamais envoyée seule) */
    A.post('/gmail/messages/:id/ia-reponse', sameSite, json, wrap(async (req, res) => {
      const { m, cpt } = (await trouver(req.ctx.uid, req.params.id)) || {};
      if (!m) return res.status(404).json({ error: 'E-mail introuvable dans votre boîte.' });
      if (!ia?.actif) return res.status(400).json({ error: 'IA non configurée.' });
      if (await iaCoupee(req.ctx.uid)) return res.status(403).json({ error: 'Barbara est coupée pour votre compte : la réponse par l’IA n’est pas disponible.' });
      const fil = `[Reçu de ${m.de.nom || m.de.email} · ${m.at.slice(0, 10)}] Objet : ${m.sujet}\n${m.texte}`;
      const t = await ia.demander(BM.promptReponse({ fil, client: m.de.nom || m.de.email, consigne: str(req.body?.consigne, 600), signature: 'Bien cordialement,\n(n’écris rien après cette formule : la signature avec le nom, le téléphone et le logo est ajoutée automatiquement)' }), { effort: 'low', maxTokens: 3000, usage: 'gmail' });
      let texte = ''; try { texte = JSON.parse(String(t).replace(/^[^{]*/, '').replace(/[^}]*$/, '')).texte || ''; } catch { texte = String(t || ''); }
      res.json({ texte: str(texte, 8000), a: isEmail(m.replyTo) && !BM.noReply(m.replyTo) ? m.replyTo : m.de.email, sujet: sujetRe(m.sujet) });
    }));
    /* demande de devis repérée → fiche client + opportunité (attribuée à la personne) + devis en BROUILLON, jamais envoyé */
    A.post('/gmail/messages/:id/demande', sameSite, json, wrap(async (req, res) => {
      const { bid, b, m } = (await trouver(req.ctx.uid, req.params.id)) || {};
      if (!m) return res.status(404).json({ error: 'E-mail introuvable dans votre boîte.' });
      if (m.copieDe && !req.body?.forcer) return res.status(400).json({ error: 'C’est une copie d’un e-mail de ' + (m.copieNom || m.copieDe) + ' : l’opportunité est à créer par ' + (m.copieNom || 'lui') + '.' });
      if (m.demandeId) return res.json({ deja: true, demandeId: m.demandeId, devisId: m.devisId || '', clientId: m.clientId || '' });
      if (!depuisMail) return res.status(400).json({ error: 'Indisponible.' });
      let an = m.analyse;
      if (!an || an.sansIa || an.plusTard || an.categorie !== 'devis') { an = await analyser({ ...m, liste: false }, bid); m.analyse = { ...an, categorie: 'devis' }; }
      const r = await depuisMail({ msg: m, an: m.analyse, ctx: req.ctx });
      Object.assign(m, { demandeId: r.demandeId || '', devisId: r.devisId || '', clientId: r.clientId || '' });
      await ecrireBoite(bid, b);
      audit(req.ctx, 'opportunité créée depuis sa boîte Gmail', 'demandes/' + (r.demandeId || ''), m.sujet);
      res.json(r);
    }));

    /* retour de Google après l'accord (adresse publique ; la personne est retrouvée par le « state » à usage unique) */
    app.get('/api/gmail/retour', wrap(async (req, res) => {
      const fin = (ok, msg) => res.redirect('/admin#/gmail?' + (ok ? 'ok=1' : 'erreur=' + encodeURIComponent(msg)));
      const st = str(req.query.state, 100), k = '_gmailEtat/' + sha(st), e = st ? await store.get(k) : null;
      if (e) await store.set(k, { utilise: true });
      if (!e?.uid || e.exp < Date.now()) return fin(false, 'Lien expiré : recommencez « Relier ma boîte Gmail ».');
      if (req.query.error) return fin(false, req.query.error === 'access_denied' ? 'Vous n’avez pas donné l’accord à Google.' : 'Google a refusé : ' + str(req.query.error, 100));
      try {
        const j = await jeton({ code: str(req.query.code, 2000), client_id: id(), client_secret: secret(), redirect_uri: retourUrl(), grant_type: 'authorization_code' });
        if (!j.refresh_token) return fin(false, 'Google n’a pas donné d’accès permanent : retirez « Magnolia » dans votre compte Google › Sécurité › Applications tierces, puis recommencez.');
        const accordes = String(j.scope || '').split(' ');
        if (!SCOPES.every(s => accordes.includes(s))) return fin(false, 'Il faut cocher les deux cases (lire et envoyer des e-mails) sur l’écran de Google.');
        const p = await f(API + '/profile', { headers: { authorization: 'Bearer ' + j.access_token } }).then(r => r.json()).catch(() => ({}));
        const email = lower(p.emailAddress);
        if (INTERDITES.includes(email)) {
          await f('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'token=' + encodeURIComponent(j.refresh_token) }).catch(() => null);
          return fin(false, email + ' ne se relie pas ici avant la mise en ligne du nouveau site : elle passe par la Boîte mail partagée.');
        }
        const deja = (await store.list('_gmail')).find(x => x.data?.jeton && lower(x.data.email) === email && proprio(x.id) !== e.uid);
        if (deja) return fin(false, email + ' est déjà reliée au compte d’une autre personne de l’équipe : déliez-la d’abord dans ce compte (menu Ma boîte Gmail), puis reliez-la ici.');
        /* même adresse → accès renouvelé, e-mails gardés ; sinon une boîte de plus (la première garde la clé du compte) */
        const B = await boitesDe(e.uid), meme = B.find(x => lower(x.cpt.email) === email);
        if (!meme && B.length >= MAX_BOITES) return fin(false, MAX_BOITES + ' boîtes au maximum par compte.');
        const avant = (await lireCompte(e.uid)) || {}, bid = meme ? meme.bid : avant.jeton ? e.uid + '~' + rid(6) : e.uid;
        const garde = meme ? meme.cpt : bid === e.uid && avant.copies ? { copies: avant.copies, copiesNoms: avant.copiesNoms || {} } : {};
        await store.set('_gmail/' + bid, { ...garde, email, jeton: chiffrer(j.refresh_token, secret()), relieLe: garde.relieLe || new Date().toISOString(), erreur: '' });
        if (!meme) await store.set('_gmailBoite/' + bid, { messages: [], vus: [] });
        acces.set(bid, { token: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1000 });
        audit({ uid: e.uid, name: '' }, 'boîte Gmail reliée', 'gmail', email);
        synchroniser(bid).catch(er => log.warn?.('[gmail] première synchro', er.message));
        return fin(true);
      } catch (er) { log.warn?.('[gmail] retour', er.message); return fin(false, 'Google a refusé : ' + str(er.message, 200)); }
    }));
  }

  return { routes, analyser, boitesDe, synchroniserTout, bilanCopies, tour, synchroniser, etat, resume, filtrer, lireBoite, repondre, configure, retourUrl, CATEGORIES, vueMsg };
}

module.exports = { createGmail, estCopie, lireAlarme, alarmes, triRapide, lireMessage, mime, chiffrer, dechiffrer, sansCitation, decodeMot, SCOPES, CATEGORIES };
