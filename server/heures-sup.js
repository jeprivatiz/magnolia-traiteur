'use strict';
/*
 * Heures de travail de l'équipe et des intervenants extérieurs — Back-office › Équipe & activité + mini-application téléphone.
 * (Créé le 2026-11-27 pour les « heures supplémentaires » ; Jean-Luc, 2026-12-06 : renommé « heures de travail »,
 *  plus AUCUNE restriction d'horaire — n'importe quelle heure, tous les jours —, case « Observation générale »
 *  (ex. prestation sur un bateau, une péniche, un loft), questions vocales une par une, intervenants extérieurs.)
 * Chacun déclare : jour, heure de début et de fin, sur quoi il a travaillé, observation. Une plage qui finit avant son début passe minuit (ex. 22:00 → 01:00).
 * Seul le propriétaire voit les heures de tous (Jean-Luc, 2026-12-31) ; un autre administrateur gère les liens, sans voir ni heures ni liens.
 */
const JOUR = 24 * 60;
/* types de travail : une seule liste, commune avec « Suivi du temps » du back-office (server/temps-types.js, Jean-Luc 2026-12-31) ;
   « Autre » ajoute un type à la liste pour la prochaine fois. Détail obligatoire (Jean-Luc, 2026-12-30) : types qu'il ne peut pas
   vérifier lui-même dans le back-office + TOUS ceux « Ajoutés par l'équipe » */
const TYPES = require('./temps-types');
const BILAN = require('./temps-bilan');
const { cleT, nomTache } = TYPES;
const DETAIL_MAX = 300;
/* { tâche: détail } nettoyé, seulement pour les tâches données */
const lireDetails = (d, taches) => {
  const m = new Map(Object.entries(d && typeof d === 'object' && !Array.isArray(d) ? d : {}).map(([k, v]) => [cleT(k), typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, DETAIL_MAX) : '']));
  return Object.fromEntries(taches.map(t => [t, m.get(cleT(t)) || '']).filter(([, v]) => v));
};
const quoiDe = (taches, precision, details = {}) => (taches || []).map(t => details[t] ? `${t} (${details[t]})` : t).join(', ') + (precision ? (taches?.length ? ' — ' : '') + precision : '');
/* cases « Observation générale » (Jean-Luc, 2026-12-06 : bateaux, péniches, lofts…) */
const OBS_PUCES = [['🚢', 'Prestation sur un bateau'], ['⛴️', 'Prestation sur une péniche'], ['🏙️', 'Prestation dans un loft'], ['🏰', 'Prestation dans un château'], ['🌳', 'Prestation en plein air'], ['🪜', 'Sans ascenseur, matériel porté à pied']];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

const minutesDe = h => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : null; };
const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const dateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !isNaN(Date.parse(d + 'T12:00:00Z'));
const jourSem = d => new Date(d + 'T12:00:00Z').getUTCDay();
const duree = m => { const h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : '') : r + ' min'; };

/* plages d'une fiche (coupures, Jean-Luc 2026-12-06 : « de 9 h à midi et de 13 h à 17 h ») ; les anciennes fiches n'ont que debut/fin */
const plagesDe = x => (Array.isArray(x?.plages) && x.plages.length ? x.plages : [{ debut: x?.debut, fin: x?.fin }]);
const horairesTxt = x => plagesDe(x).map(p => String(p.debut).replace(':', ' h ') + ' → ' + String(p.fin).replace(':', ' h ')).join(', ');
/* plages en minutes depuis le début du jour, dans l'ordre donné : une plage qui commence avant la fin de la précédente est le lendemain */
function enMinutes(plages) {
  const out = []; let fin = -1, dec = 0;
  for (const p of plages) {
    const a0 = minutesDe(p.debut), b0 = minutesDe(p.fin);
    if (a0 == null || b0 == null) return { erreur: 'Choisissez l’heure de début et l’heure de fin.' };
    if (a0 === b0) return { erreur: 'L’heure de fin doit être différente de l’heure de début.' };
    let a = a0 + dec;
    if (a < fin) { if (a >= out[out.length - 1][0]) return { erreur: 'Les plages horaires se chevauchent : vérifiez les heures.' }; dec += JOUR; a += JOUR; }
    let b = b0 + dec; if (b <= a) b += JOUR;
    if (a < fin) return { erreur: 'Les plages horaires se chevauchent : vérifiez les heures.' };
    if (b - (out[0]?.[0] ?? a) > 2 * JOUR) return { erreur: 'Les plages s’étalent sur plus de deux jours : faites une fiche par jour.' };
    out.push([a, b]); fin = b;
  }
  return { mins: out };
}

/* vérifie une déclaration ; rend { erreur } ou { date, debut, fin, minutes, plages? } — tous les horaires sont permis (Jean-Luc, 2026-12-06) */
function verifier({ date, debut, fin, plages } = {}, aujourdhui = new Date().toISOString().slice(0, 10)) {
  if (!dateOk(date)) return { erreur: 'Choisissez le jour où vous avez travaillé.' };
  if (date > aujourdhui) return { erreur: 'Ce jour n’est pas encore passé : on déclare les heures de travail une fois faites.' };
  const brutes = (Array.isArray(plages) && plages.length ? plages : [{ debut, fin }]).slice(0, 6);
  const e = enMinutes(brutes); if (e.erreur) return e;
  const P = brutes.map((p, i) => ({ debut: hhmm(minutesDe(p.debut)), fin: hhmm(minutesDe(p.fin)), minutes: e.mins[i][1] - e.mins[i][0] }));
  return { date, debut: P[0].debut, fin: P[P.length - 1].fin, minutes: P.reduce((t, p) => t + p.minutes, 0), ...(P.length > 1 ? { plages: P } : {}) };
}

/* ---------- « 🎤 Dire mes heures » : phrase dictée → jour, heures, tâches cochées (l'IA remplit, la personne valide) ---------- */
function promptDictee(texte, taches, aujourdhui, preciser = []) {
  const j = JOURS[jourSem(aujourdhui)];
  return `Un membre de l'équipe de Magnolia Traiteur (ou un intervenant extérieur : serveur, régisseur…) dicte ses heures de travail. Aujourd'hui, nous sommes le ${j} ${aujourdhui}.
Lis ce qu'il a dit (une phrase, ou ses réponses aux questions de la fiche) et réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"date":"AAAA-MM-JJ","plages":[{"debut":"HH:MM","fin":"HH:MM"}],"taches":[...],"details":{},"autre":"","precision":"","observation":"","plusieursJours":false}
- date : le jour travaillé, jamais dans le futur. « hier », « mardi », « mardi dernier » = le plus récent jour passé (ou aujourd'hui) qui correspond. Si aucun jour n'est dit : aujourd'hui. Une fiche = UN SEUL jour : si la personne cite plusieurs jours travaillés (« lundi et mardi », « du 3 au 5 »), prends le PREMIER et mets "plusieursJours": true (une plage qui passe minuit, ex. « samedi de 20 h à 2 h du matin », reste un seul jour : false).
- plages : les plages horaires travaillées, dans l'ordre. S'il y a une coupure (pause déjeuner…), une plage par morceau : « de 9 h à midi et de 13 h à 17 h » = [{"debut":"09:00","fin":"12:00"},{"debut":"13:00","fin":"17:00"}]. Sans coupure, une seule plage. Pour chaque plage, debut / fin : heures sur 24 h, n'importe quelle heure du jour ou de la nuit (« 18 h » = 18:00, « 8 h du soir » = 20:00, « minuit » = 00:00, « 2 h du matin » = 02:00 ; une fin plus tôt que le début = le lendemain, c'est permis). Si la personne donne une durée (« 2 heures à partir de 18 h »), calcule la fin. Laisse "" si l'heure n'est pas dite.
- taches : les noms EXACTS, copiés tels quels, des tâches de cette liste qui correspondent à ce qu'elle a fait (une ou plusieurs ; sois large : « le service » = « Service sur l’événement », « le bar » = « Bar et boissons », « la plonge » = « Plonge et nettoyage », « j'ai livré » = « Livraison ») : ${JSON.stringify(taches)}
- details : pour les tâches retenues dans "taches" qui figurent aussi dans cette liste : ${JSON.stringify(preciser)}, un objet {"nom EXACT de la tâche":"détail"} qui reprend en quelques mots ce que la personne en a dit (avec qui, à quel sujet, quoi, où ; ex. « discussion avec Stéphanie sur les menus de Noël » = {"Discussion":"avec Stéphanie, sur les menus de Noël"}). N'y mets PAS une tâche dont elle n'a donné aucun détail.
- autre : seulement si ce qu'elle a fait ne correspond à AUCUNE tâche de la liste, un nom de tâche court (moins de 50 caractères) ; sinon "".
- precision : le client ou l'événement cité (ex. « Mariage Dupont ») ; sinon "".
- observation : une observation générale sur les conditions de travail, si la personne en donne une (ex. « Prestation sur une péniche », « Travaillé sur un bateau, embarquement à 17 h », « Loft au 5e sans ascenseur »), écrite proprement en une ou deux phrases ; "" si elle n'en a pas (« non », « rien », « pas d'observation »).
N'invente rien.

Ce qu'il a dit :
« ${String(texte).slice(0, 2000)} »`;
}
const quart = h => { const m = minutesDe(/^\d:/.test(String(h || '')) ? '0' + h : h); if (m == null) return ''; const r = Math.round(m / 15) * 15 % JOUR; return hhmm(r); };
function lireReponse(r, taches, aujourdhui) {
  const connues = new Map(taches.map(t => [cleT(t), t]));
  const T = [...new Set((Array.isArray(r?.taches) ? r.taches : []).map(t => connues.get(cleT(t))).filter(Boolean))];
  let autre = nomTache(r?.autre);
  if (autre && connues.has(cleT(autre))) { if (!T.includes(connues.get(cleT(autre)))) T.push(connues.get(cleT(autre))); autre = ''; }
  const date = dateOk(r?.date) && r.date <= aujourdhui ? r.date : aujourdhui;
  const P = (Array.isArray(r?.plages) && r.plages.length ? r.plages : [{ debut: r?.debut, fin: r?.fin }]).slice(0, 6).map(p => ({ debut: quart(p?.debut), fin: quart(p?.fin) })).filter(p => p.debut || p.fin);
  return { date, plages: P, debut: P[0]?.debut || '', fin: P[P.length - 1]?.fin || '', taches: T, details: lireDetails(r?.details, T), autre, precision: String(r?.precision || '').trim().slice(0, 300), observation: String(r?.observation || '').trim().slice(0, 1000), plusieursJours: r?.plusieursJours === true };
}

/* deux déclarations de la même personne qui se chevauchent */
const bornes = x => { const t = Date.parse(x.date + 'T00:00:00Z') / 6e4, e = enMinutes(plagesDe(x)); return e.erreur ? [[t, t]] : e.mins.map(([a, b]) => [t + a, t + b]); };
const chevauche = (x, y) => bornes(x).some(([a, b]) => bornes(y).some(([c, d]) => a < d && c < b));

/* totaux par personne, triés du plus grand au plus petit */
function totaux(liste) {
  const m = new Map();
  for (const x of liste) { const k = x.uid || x.nom; const t = m.get(k) || { uid: x.uid, nom: x.nom, minutes: 0, nb: 0 }; t.minutes += x.minutes || 0; t.nb++; m.set(k, t); }
  return [...m.values()].sort((a, b) => b.minutes - a.minutes || String(a.nom).localeCompare(String(b.nom), 'fr'));
}

const crypto = require('crypto');
const { normTel } = require('./import-clients');
const { ecrireXlsx } = require('./tableur');
const { isEmail } = require('./brevo');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nouveauJeton = () => crypto.randomBytes(18).toString('base64url');

function routes(app, A, { sameSite, json, wrap, audit, store, brevo, ia, SITE, peutEquipe, estProprio = () => false, portable, log = console }) {
  const gere = req => estProprio(req.ctx), equipe = req => !!req.ctx.droits?.equipe;
  const tout = async () => (await store.list('heuresSup')).map(d => ({ id: d.id, ...d.data })).filter(x => x.date);
  const lienDe = t => SITE + '/heures/' + t;
  const types = TYPES.creerTypes(store);
  const groupes = F => F.map(f => ({ groupe: f.nom, taches: f.types.map(t => t.nom) }));
  const ancienNoms = F => Object.fromEntries(F.flatMap(f => f.types).filter(t => t.alias?.length).map(t => [t.nom, t.alias.join(' · ')]));
  const ctxDe = (uid, u) => ({ uid, name: u.name || u.email, email: u.email, role: u.role });
  /* intervenants extérieurs (Jean-Luc, 2026-12-06) : pas de compte back-office, seulement un nom, un portable et le lien de la mini-application ;
     rangés à part (hsExterieurs/x_…) pour ne jamais apparaître comme commerciaux */
  const EXT = 'hsExterieurs';
  const estExt = uid => String(uid || '').startsWith('x_');
  const cheminDe = uid => (estExt(uid) ? EXT + '/' : '_users/') + uid;
  const getPers = uid => /^[\w-]{3,40}$/.test(String(uid || '')) ? store.get(cheminDe(uid)) : null;
  const setPers = (uid, u) => store.set(cheminDe(uid), u);
  const toutesPers = async () => [...(await store.list('_users')), ...(await store.list(EXT))].filter(d => d.data);

  /* vérifie une déclaration ; rend { erreur } ou la fiche prête à enregistrer. `sauf` = fiche en cours de modification */
  async function preparer(cible, b, sauf = '', gardees = []) {
    const v = verifier(b, parisAuj());
    if (v.erreur) return { erreur: v.erreur };
    /* types cochés (+ « Autre ») ; ancien champ libre « quoi » encore accepté */
    const F = await types.lire(), connues = TYPES.index(F);
    for (const t of gardees || []) if (!connues.has(cleT(t))) connues.set(cleT(t), t); /* type retiré de la liste depuis : il reste sur sa fiche */
    const taches = [];
    for (const t of Array.isArray(b.taches) ? b.taches.slice(0, 40) : []) { const n = connues.get(cleT(t)); if (n && !taches.includes(n)) taches.push(n); }
    const autre = nomTache(b.autre);
    if (autre) {
      const n = connues.get(cleT(autre)) || autre;
      if (!taches.includes(n)) taches.push(n);
    }
    const precision = String(b.precision ?? (taches.length ? '' : b.quoi) ?? '').replace(/\r/g, '').trim().slice(0, 1000);
    const observation = String(b.observation ?? '').replace(/\r/g, '').trim().slice(0, 1000);
    if (!taches.length && precision.length < 3) return { erreur: 'Cochez au moins une tâche (ou « Autre » et écrivez-la).' };
    const details = lireDetails(b.details, taches), exige = TYPES.details(F);
    const sansDetail = taches.filter(t => exige[t] && (details[t] || '').length < 3);
    if (sansDetail.length) return { erreur: `Écrivez en quelques mots le détail de : ${sansDetail.join(', ')}. (Si la case n’apparaît pas, fermez puis rouvrez la page.)` };
    const quoi = quoiDe(taches, precision, details);
    const doublon = (await tout()).filter(x => x.uid === cible.uid && x.id !== sauf).find(x => chevauche(x, v));
    if (doublon) return { erreur: `Ces horaires chevauchent une fiche déjà faite (${doublon.date.split('-').reverse().join('/')}, ${horairesTxt(doublon)}).` };
    if (autre && !connues.has(cleT(autre))) await types.ajouter(autre);
    return { fiche: { uid: cible.uid, nom: cible.nom, ...(cible.exterieur ? { exterieur: true } : {}), ...v, taches, ...(Object.keys(details).length ? { details } : {}), precision, quoi, ...(observation ? { observation } : {}) } };
  }
  /* enregistre une déclaration ; `extra` = champs du Suivi du temps (client relié, frais), jamais lus depuis le téléphone */
  async function creer(ctx, cible, b, extra = {}) {
    const p = await preparer(cible, b); if (p.erreur) return p;
    const id = 'hs' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), v = p.fiche;
    /* fiche tirée du chronomètre : le client ou l'opportunité choisis au départ suivent, tant que le nom n'a pas été changé */
    const c = b.chrono ? await store.get('tempsChrono/' + cible.uid) : null;
    if (c?.precision && c.precision === v.precision) extra = { ...(c.clientId ? { clientId: c.clientId } : {}), ...(c.demandeId ? { demandeId: c.demandeId } : {}), ...extra };
    const x = { ...v, ...extra, createdAt: new Date().toISOString(), par: ctx.name || ctx.email, ...(b.depuis ? { depuis: b.depuis } : {}) };
    await store.set('heuresSup/' + id, x);
    audit(ctx, 'heures de travail déclarées', 'heuresSup/' + id, `${cible.nom} : ${v.date} ${horairesTxt(v)} (${duree(v.minutes)})${b.depuis === 'telephone' ? ' · depuis son téléphone' : ''}`);
    if (b.chrono) await store.delete('tempsChrono/' + cible.uid);
    return { id, ...x };
  }

  /* phrase dictée → cases remplies (rien n'est enregistré) */
  const parisAuj = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  async function dictee(req, res) {
    const texte = String(req.body?.texte || '').trim();
    if (texte.length < 4) return res.status(400).json({ error: 'Dites ou écrivez d’abord vos heures.' });
    if (!ia?.actif) return res.status(503).json({ error: 'L’IA n’est pas branchée : remplissez les cases à la main.' });
    const F = await types.lire(), T = F.flatMap(f => f.types.map(t => t.nom)), auj = parisAuj(), preciser = Object.keys(TYPES.details(F));
    try {
      const r = IAjson(await ia.demander(promptDictee(texte, T, auj, preciser), { effort: 'low', maxTokens: 800 }));
      res.json({ ok: true, ...lireReponse(r, T, auj) });
    } catch (e) { log.error?.('[heures-sup] dictée', e.message); res.status(502).json({ error: 'L’IA n’a pas compris : réessayez ou remplissez les cases à la main.' }); }
  }
  const IAjson = t => { const x = String(t || ''), a = x.indexOf('{'), b = x.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('json'); return JSON.parse(x.slice(a, b + 1)); };
  A.post('/actions/heures-sup/dictee', sameSite, json, peutEquipe, wrap(dictee));

  /* ---------- back-office ---------- */
  A.get('/actions/heures-sup', wrap(async (req, res) => {
    const q = req.query || {}, admin = gere(req);
    if (!admin && !equipe(req)) return res.status(403).json({ error: 'Réservé au manager. Déclarez vos heures avec votre lien personnel sur le téléphone.' });
    let L = await tout();
    if (!admin) L = L.filter(x => x.uid === req.ctx.uid);
    else if (q.qui) L = L.filter(x => x.uid === String(q.qui));
    if (dateOk(q.du)) L = L.filter(x => x.date >= q.du);
    if (dateOk(q.au)) L = L.filter(x => x.date <= q.au);
    L.sort((a, b) => b.date.localeCompare(a.date) || String(b.debut).localeCompare(String(a.debut)));
    const users = (await toutesPers()).filter(d => admin || equipe(req) || d.id === req.ctx.uid);
    const liens = users.map(d => ({ uid: d.id, nom: d.data.name || d.data.email, portable: d.data.portable || '', desactive: !!d.data.disabled, exterieur: estExt(d.id), metier: d.data.metier || '', aLien: !!d.data.hsLien, lien: d.data.hsLien && (admin || d.id === req.ctx.uid) ? lienDe(d.data.hsLien) : '', lienEnvoyeLe: d.data.hsLienEnvoyeLe || '' }))
      .sort((a, b) => a.exterieur - b.exterieur || String(a.nom).localeCompare(String(b.nom), 'fr'));
    const F = await types.lire();
    res.json({ admin: admin || equipe(req), liste: L, totaux: totaux(L), minutes: L.reduce((s, x) => s + (x.minutes || 0), 0), liens, taches: groupes(F), preciser: TYPES.details(F) });
  }));

  A.post('/actions/heures-sup', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {};
    let cible = { uid: req.ctx.uid, nom: req.ctx.name || req.ctx.email };
    if (b.uid && b.uid !== req.ctx.uid) {
      if (!gere(req)) return res.status(403).json({ error: 'Vous ne pouvez déclarer que vos propres heures.' });
      const u = await getPers(String(b.uid));
      if (!u || u.disabled) return res.status(400).json({ error: 'Personne introuvable.' });
      cible = { uid: String(b.uid), nom: u.name || u.email, exterieur: estExt(b.uid) };
    }
    const r = await creer(req.ctx, cible, { ...b, depuis: '' });
    if (r.erreur) return res.status(400).json({ error: r.erreur });
    res.json({ ok: true, ...r });
  }));

  A.delete('/actions/heures-sup/:id', sameSite, wrap(async (req, res) => {
    const x = await store.get('heuresSup/' + req.params.id);
    if (!x) return res.status(404).json({ error: 'Déclaration introuvable.' });
    if (!gere(req)) return res.status(403).json({ error: 'Seul le manager peut supprimer une déclaration.' });
    await store.delete('heuresSup/' + req.params.id);
    audit(req.ctx, 'heures de travail retirées', 'heuresSup/' + req.params.id, `${x.nom} : ${x.date} ${x.debut} – ${x.fin}`);
    res.json({ ok: true });
  }));

  A.post('/actions/heures-sup/supprimer', sameSite, json, wrap(async (req, res) => {
    if (!gere(req)) return res.status(403).json({ error: 'Seul le responsable peut supprimer une déclaration.' });
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String))].slice(0, 500);
    let n = 0;
    for (const id of ids) {
      const x = await store.get('heuresSup/' + id); if (!x) continue;
      await store.delete('heuresSup/' + id); n++;
      audit(req.ctx, 'heures de travail supprimées', 'heuresSup/' + id, `${x.nom} : ${x.date} ${x.debut} – ${x.fin}`);
    }
    res.json({ ok: true, supprimees: n });
  }));

  /* lien personnel de la mini-application : créé au besoin, envoyé par SMS ; « nouveau » coupe l'ancien lien */
  async function preparerLien(uid, { nouveau = false } = {}) {
    const u = await getPers(uid);
    if (!u) return null;
    if (!u.hsLien || nouveau) { u.hsLien = nouveauJeton(); await setPers(uid, u); }
    return u;
  }
  async function envoyerLien(ctx, uid, u) {
    if (!u.portable) return { erreur: 'pas de portable sur son compte' };
    const prenom = u.prenom || String(u.name || '').split(' ')[0] || '';
    const r = await brevo.sendSms({ to: u.portable, lien: false, content: `Magnolia Traiteur : bonjour ${prenom}, voici votre lien personnel pour déclarer vos heures de travail depuis votre portable : ${lienDe(u.hsLien)} Sur iPhone : Partager puis « Sur l'écran d'accueil ». Ne le transmettez à personne.` }).catch(e => ({ error: e.message }));
    if (r?.error || r?.skipped) return { erreur: r.error || r.skipped };
    await setPers(uid, { ...u, hsLienEnvoyeLe: new Date().toISOString() });
    audit(ctx, 'lien heures de travail envoyé par SMS', cheminDe(uid), (u.name || u.email) + ' · ' + u.portable);
    return { ok: true };
  }
  A.post('/actions/heures-sup/lien/:uid', sameSite, json, wrap(async (req, res) => {
    const soi = req.params.uid === req.ctx.uid;
    if (!soi && !equipe(req)) return res.status(403).json({ error: 'Réservé aux personnes qui gèrent l’équipe.' });
    const u = await preparerLien(req.params.uid, { nouveau: !!req.body?.nouveau });
    if (!u) return res.status(404).json({ error: 'Personne introuvable.' });
    if (req.body?.nouveau) audit(req.ctx, 'nouveau lien heures de travail (ancien coupé)', cheminDe(req.params.uid), u.name || u.email);
    let sms = null;
    if (req.body?.sms) { sms = await envoyerLien(req.ctx, req.params.uid, u); if (sms.erreur) return res.status(400).json({ error: 'SMS non envoyé : ' + sms.erreur + '.', ...(soi || gere(req) ? { lien: lienDe(u.hsLien) } : {}) }); }
    res.json({ ok: true, ...(soi || gere(req) ? { lien: lienDe(u.hsLien) } : {}), sms: !!sms, live: !!brevo.live });
  }));
  A.post('/actions/heures-sup/liens-sms', sameSite, json, peutEquipe, wrap(async (req, res) => {
    const envoyes = [], rates = [];
    for (const d of await toutesPers()) {
      if (d.data.disabled) continue;
      const u = await preparerLien(d.id);
      const r = await envoyerLien(req.ctx, d.id, u);
      (r.ok ? envoyes : rates).push({ nom: u.name || u.email, raison: r.erreur || '' });
    }
    res.json({ ok: true, envoyes, rates, live: !!brevo.live });
  }));

  /* intervenants extérieurs : ajout (Prénom, NOM, portable obligatoire, métier), modification, retrait (le lien est coupé, les heures restent) */
  const nomExt = (pr, nf) => { const p = String(pr || '').trim().replace(/\s+/g, ' '), n = String(nf || '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('fr-FR'); return { prenom: p ? p[0].toLocaleUpperCase('fr-FR') + p.slice(1) : '', nomFamille: n }; };
  A.post('/actions/heures-sup/exterieurs', sameSite, json, peutEquipe, wrap(async (req, res) => {
    const b = req.body || {}, { prenom, nomFamille } = nomExt(b.prenom, b.nomFamille);
    if (!prenom || !nomFamille) return res.status(400).json({ error: 'Écrivez le prénom et le nom.' });
    const tel = normTel(String(b.portable || '').trim());
    if (!tel?.ok) return res.status(400).json({ error: 'Écrivez un portable lisible (ex. 06 12 34 56 78) : le lien est envoyé par SMS.' });
    const id = 'x_' + crypto.randomBytes(6).toString('hex');
    const u = { exterieur: true, prenom, nomFamille, name: (prenom + ' ' + nomFamille).slice(0, 80), portable: tel.tel, metier: String(b.metier || '').trim().slice(0, 60), hsLien: nouveauJeton(), createdAt: new Date().toISOString(), par: req.ctx.name || req.ctx.email, disabled: false };
    await store.set(EXT + '/' + id, u);
    audit(req.ctx, 'intervenant extérieur ajouté (heures de travail)', EXT + '/' + id, u.name + ' · ' + u.portable);
    let sms = null;
    if (b.sms) { sms = await envoyerLien(req.ctx, id, u); }
    res.json({ ok: true, id, nom: u.name, ...(gere(req) ? { lien: lienDe(u.hsLien) } : {}), sms: sms ? (sms.ok ? 'ok' : sms.erreur) : '', live: !!brevo.live });
  }));
  A.patch('/actions/heures-sup/exterieurs/:id', sameSite, json, peutEquipe, wrap(async (req, res) => {
    if (!estExt(req.params.id)) return res.status(404).json({ error: 'Intervenant introuvable.' });
    const u = await getPers(req.params.id); if (!u) return res.status(404).json({ error: 'Intervenant introuvable.' });
    const b = req.body || {};
    if (typeof b.desactive === 'boolean') { u.disabled = b.desactive; if (b.desactive) u.hsLien = nouveauJeton(); }
    if (typeof b.metier === 'string') u.metier = b.metier.trim().slice(0, 60);
    if (typeof b.portable === 'string') { const t = normTel(b.portable.trim()); if (!t?.ok) return res.status(400).json({ error: 'Portable illisible.' }); u.portable = t.tel; }
    await setPers(req.params.id, u);
    audit(req.ctx, b.desactive ? 'intervenant extérieur retiré (lien coupé)' : 'intervenant extérieur modifié', EXT + '/' + req.params.id, u.name);
    res.json({ ok: true });
  }));

  /* ---------- mini-application téléphone : /heures/<lien personnel> ---------- */
  const parJeton = async t => {
    if (!/^[\w-]{20,40}$/.test(String(t || ''))) return null;
    const d = (await toutesPers()).find(x => x.data?.hsLien === t);
    return d && !d.data.disabled ? { uid: d.id, u: d.data } : null;
  };
  const noStore = res => res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').set('Referrer-Policy', 'no-referrer');
  app.get('/heures/:t/manifest.webmanifest', wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).end();
    noStore(res).type('application/manifest+json').send(JSON.stringify({ name: 'Mes heures · Magnolia', short_name: 'Mes heures', start_url: '/heures/' + req.params.t, scope: '/heures/' + req.params.t, display: 'standalone', background_color: '#f6f1e6', theme_color: '#1f3b2d', lang: 'fr', icons: [{ src: '/heures-icon-180.png', sizes: '180x180', type: 'image/png' }, { src: '/heures-icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/heures-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }));
  }));
  app.get('/heures/:t', wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    noStore(res).type('html');
    if (!p) return res.status(404).send(pageMobile({ invalide: true }));
    res.send(pageMobile({ jeton: req.params.t, nom: p.u.prenom || p.u.name || '' }));
  }));
  app.get('/api/heures/:t', wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien invalide ou coupé : demandez un nouveau lien à votre responsable.' });
    const mien = (await tout()).filter(x => x.uid === p.uid).sort((a, b) => b.date.localeCompare(a.date) || String(b.debut).localeCompare(String(a.debut)));
    const auj = parisAuj(), mois = auj.slice(0, 7), d = new Date(auj.slice(0, 8) + '01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1);
    const moisP = d.toISOString().slice(0, 7);
    const rec = L => ({ nb: L.length, minutes: L.reduce((s, x) => s + (x.minutes || 0), 0) });
    const recap = { mois: rec(mien.filter(x => x.date.startsWith(mois))), moisP: rec(mien.filter(x => x.date.startsWith(moisP))), tout: rec(mien) };
    const F = await types.lire();
    noStore(res).json({ nom: p.u.name || '', taches: groupes(F), preciser: TYPES.details(F), anciens: ancienNoms(F), habituels: TYPES.habituels(p.u.name, mien, F, new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10)), chrono: await store.get('tempsChrono/' + p.uid) || null, liste: mien.slice(0, 30).map(({ uid, ...x }) => x), recap, moisMinutes: recap.mois.minutes });
  }));
  const essais = new Map(); /* 40 dictées par heure et par lien, au plus */
  app.post('/api/heures/:t/dictee', sameSite, json, wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien invalide ou coupé : demandez un nouveau lien à votre responsable.' });
    const h = Math.floor(Date.now() / 36e5), e = essais.get(p.uid);
    const n = e && e.h === h ? e.n + 1 : 1; essais.set(p.uid, { h, n });
    if (n > 40) return res.status(429).json({ error: 'Trop d’essais : remplissez les cases à la main.' });
    return dictee(req, res);
  }));
  /* chronomètre : arrêter le fige tout de suite (heure de fin gardée), même avant l'enregistrement de la fiche ; sous une minute il n'y a
     rien à noter, il est effacé (Jean-Luc, 2026-12-31 : « j'essaie de l'arrêter, ça continue à tourner ») */
  async function chronoGeste(uid, b) {
    const cle = 'tempsChrono/' + uid, c = await store.get(cle);
    if (b.annuler || !c) { if (c) await store.delete(cle); return { ok: true, chrono: null }; }
    const { fin, ...reste } = c;
    if (b.reprendre) { await store.set(cle, reste); return { ok: true, chrono: reste }; }
    if (!fin && Date.now() - Date.parse(c.debut) < 6e4) { await store.delete(cle); return { ok: true, chrono: null, court: true }; }
    const x = { ...reste, fin: fin || new Date().toISOString() };
    await store.set(cle, x);
    return { ok: true, chrono: x };
  }
  /* bilan de la semaine et du mois (server/temps-bilan.js) : mêmes messages au téléphone et au back-office, vus une seule fois */
  const bilan = BILAN.creer({ store, brevo, tout, portable, personnes: async () => (await toutesPers()).filter(d => !d.data.disabled && !estExt(d.id)).map(d => ({ uid: d.id, nom: d.data.name || d.data.email })) });
  app.get('/api/heures/:t/bilan', wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien invalide.' });
    noStore(res).json({ messages: estExt(p.uid) ? [] : await bilan.aMontrer(p.uid, p.u.name) });
  }));
  app.post('/api/heures/:t/bilan', sameSite, json, wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien invalide.' });
    await bilan.vu(p.uid, p.u.name, String(req.body?.cle || '')); res.json({ ok: true });
  }));
  /* chronomètre : le même que celui du back-office (tempsChrono/<uid>), à démarrer d'un côté et à arrêter de l'autre */
  app.post('/api/heures/:t/chrono', sameSite, json, wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien invalide ou coupé : demandez un nouveau lien à votre responsable.' });
    const cle = 'tempsChrono/' + p.uid;
    const b = req.body || {};
    if (b.annuler || b.arreter || b.reprendre) return res.json(await chronoGeste(p.uid, b));
    const c = await store.get(cle) || { debut: new Date().toISOString(), depuis: 'telephone', precision: String(b.precision || '').trim().slice(0, 300) };
    await store.set(cle, c);
    res.json({ ok: true, chrono: c });
  }));
  app.post('/api/heures/:t', sameSite, json, wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien invalide ou coupé : demandez un nouveau lien à votre responsable.' });
    const r = await creer(ctxDe(p.uid, p.u), { uid: p.uid, nom: p.u.name || p.u.email, exterieur: estExt(p.uid) }, { ...(req.body || {}), depuis: 'telephone' });
    if (r.erreur) return res.status(400).json({ error: r.erreur });
    res.json({ ok: true, ...r });
  }));

  /* ---------- Récapitulatif (Jean-Luc, 2026-12-06) : période au choix, détail jour par jour, Excel, PDF (impression),
     envoi par e-mail (Excel joint) ou par SMS (lien de consultation, lecture seule, 90 jours) ---------- */
  const bornesOk = q => { const du = String(q?.du || ''), au = String(q?.au || ''); return dateOk(du) && dateOk(au) && du <= au ? { du, au } : null; };
  const recapDe = async (uid, { du, au }) => {
    const liste = (await tout()).filter(x => x.uid === uid && x.date >= du && x.date <= au)
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.debut).localeCompare(String(b.debut)))
      .map(({ uid: _u, ...x }) => x);
    return { du, au, liste, nb: liste.length, minutes: liste.reduce((s, x) => s + (x.minutes || 0), 0), jours: new Set(liste.map(x => x.date)).size };
  };
  const xlsxDe = (nom, r) => ecrireXlsx([{ nom: 'Heures de travail', largeurs: [22, 30, 10, 50, 50], lignes: [
    ['Jour', 'Horaires', 'Durée', 'Travail effectué', 'Observation'],
    ...r.liste.map(x => [dateLongue(x.date), horairesTxt(x), duree(x.minutes), x.quoi || '', x.observation || '']),
    [], ['Total', '', duree(r.minutes), `${r.nb} fiche${r.nb > 1 ? 's' : ''}, ${r.jours} jour${r.jours > 1 ? 's' : ''} travaillé${r.jours > 1 ? 's' : ''} — ${nom}`, ''],
  ] }]);
  const nomFichier = (nom, r) => `heures-${String(nom).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').toLowerCase()}-${r.du}-au-${r.au}.xlsx`;
  const avecJeton = fn => wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien invalide ou coupé : demandez un nouveau lien à votre responsable.' });
    const b = bornesOk(req.method === 'GET' ? req.query : req.body);
    if (!b) return res.status(400).json({ error: 'Choisissez une période (du … au …).' });
    return fn(req, res, p, await recapDe(p.uid, b));
  });
  app.get('/api/heures/:t/recap', avecJeton(async (req, res, p, r) => noStore(res).json({ nom: p.u.name || '', ...r })));
  app.get('/api/heures/:t/recap.xlsx', avecJeton(async (req, res, p, r) => {
    noStore(res).set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="${nomFichier(p.u.name || 'moi', r)}"`).send(xlsxDe(p.u.name || '', r));
  }));
  app.get('/api/heures/:t/recap/page', avecJeton(async (req, res, p, r) => {
    noStore(res).type('html').send(pageRecap({ nom: p.u.name || '', ...r, xlsx: `/api/heures/${encodeURIComponent(req.params.t)}/recap.xlsx?du=${r.du}&au=${r.au}` }));
  }));
  /* lien de consultation à envoyer (lecture seule : ne permet pas de déclarer) */
  app.get('/heures-recap/:id', wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const s = /^[\w-]{16,40}$/.test(id) ? await store.get('hsPartages/' + id) : null;
    noStore(res).type('html');
    if (!s || Date.parse(s.expire) < Date.now()) return res.status(404).send(pageRecap({ introuvable: true }));
    const r = await recapDe(s.uid, s);
    res.send(pageRecap({ nom: s.nom, ...r, xlsx: '/heures-recap/' + id + '/excel' }));
  }));
  app.get('/heures-recap/:id/excel', wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const s = /^[\w-]{16,40}$/.test(id) ? await store.get('hsPartages/' + id) : null;
    if (!s || Date.parse(s.expire) < Date.now()) return res.status(404).end();
    const r = await recapDe(s.uid, s);
    noStore(res).set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="${nomFichier(s.nom, r)}"`).send(xlsxDe(s.nom, r));
  }));
  const envois = new Map(); /* 20 envois par heure et par personne, au plus */
  app.post('/api/heures/:t/recap/envoyer', sameSite, json, avecJeton(async (req, res, p, r) => {
    const canal = req.body?.canal === 'sms' ? 'sms' : 'email', dest = String(req.body?.dest || '').trim();
    const h = Math.floor(Date.now() / 36e5), e = envois.get(p.uid), n = e && e.h === h ? e.n + 1 : 1;
    if (n > 20) return res.status(429).json({ error: 'Trop d’envois pour cette heure : réessayez plus tard.' });
    const nom = p.u.name || '', per = `du ${dateCourte(r.du)} au ${dateCourte(r.au)}`;
    const resume = `${r.nb} fiche${r.nb > 1 ? 's' : ''}, ${r.jours} jour${r.jours > 1 ? 's' : ''}, ${duree(r.minutes)} au total`;
    if (canal === 'email') {
      if (!isEmail(dest)) return res.status(400).json({ error: 'Écrivez une adresse e-mail valide.' });
      envois.set(p.uid, { h, n });
      const x = await brevo.sendEmail({ to: dest, subject: `Heures de travail de ${nom} ${per}`, replyTo: isEmail(p.u.email) ? p.u.email : undefined,
        html: `<div style="font-family:Arial,sans-serif;color:#1d2a22"><p>Bonjour,</p><p>Voici le récapitulatif des heures de travail de <b>${esc(nom)}</b> ${per} : <b>${esc(resume)}</b>. Le fichier Excel est joint.</p>${tableRecap(r)}<p style="color:#5d6a62;font-size:13px">Magnolia Traiteur</p></div>`,
        text: `Heures de travail de ${nom} ${per} : ${resume}.\n` + r.liste.map(x => `${dateLongue(x.date)} ${horairesTxt(x)} (${duree(x.minutes)}) : ${x.quoi}${x.observation ? ' — Observation : ' + x.observation : ''}`).join('\n'),
        attachment: [{ name: nomFichier(nom, r), content: xlsxDe(nom, r).toString('base64') }] }).catch(err => ({ error: err.message }));
      if (x?.error || x?.skipped) return res.status(502).json({ error: 'E-mail non envoyé : ' + (x.error || x.skipped) });
      audit(ctxDe(p.uid, p.u), 'récapitulatif d’heures envoyé par e-mail', 'heuresSup', `${nom} ${per} → ${dest}`);
      return res.json({ ok: true, live: !!brevo.live });
    }
    const tel = normTel(dest);
    if (!tel?.ok) return res.status(400).json({ error: 'Écrivez un numéro de portable valide (ex. 06 12 34 56 78).' });
    envois.set(p.uid, { h, n });
    const id = crypto.randomBytes(15).toString('base64url');
    await store.set('hsPartages/' + id, { uid: p.uid, nom, du: r.du, au: r.au, createdAt: new Date().toISOString(), expire: new Date(Date.now() + 90 * 864e5).toISOString(), dest: tel.tel });
    const x = await brevo.sendSms({ to: tel.tel, content: `Magnolia Traiteur : heures de travail de ${nom} ${per} : ${resume}. Détail : ${SITE}/heures-recap/${id}` }).catch(err => ({ error: err.message }));
    if (x?.error || x?.skipped) return res.status(502).json({ error: 'SMS non envoyé : ' + (x.error || x.skipped) });
    audit(ctxDe(p.uid, p.u), 'récapitulatif d’heures envoyé par SMS', 'hsPartages/' + id, `${nom} ${per} → ${tel.tel}`);
    res.json({ ok: true, live: !!brevo.live });
  }));
  return { creer, preparer, tout, toutesPers, estExt, dictee, types, parisAuj, chronoGeste, bilan };
}

/* ---------- récapitulatif imprimable (PDF via « Imprimer ») : page du lien personnel ou lien de consultation envoyé par SMS ---------- */
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dateLongue = d => { const [y, m, j] = d.split('-'); return `${JOURS[jourSem(d)]} ${+j} ${MOIS[+m - 1]} ${y}`; };
const dateCourte = d => d.split('-').reverse().join('/');
const tableRecap = r => `<table class="rt" style="border-collapse:collapse;width:100%;font-size:14px"><tr style="background:#f3ebdd;color:#1f3b2d">${['Jour', 'Horaires', 'Durée', 'Travail effectué', 'Observation'].map(t => `<th style="text-align:left;padding:7px;border-bottom:2px solid #d9c79a">${t}</th>`).join('')}</tr>${r.liste.map(x => `<tr>${[dateLongue(x.date), horairesTxt(x), duree(x.minutes), x.quoi || '', x.observation || ''].map((v, i) => `<td style="padding:7px;border-bottom:1px solid #e7ebe8;vertical-align:top${i < 3 ? ';white-space:nowrap' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="5" style="padding:7px">Aucune fiche sur cette période.</td></tr>'}<tr style="font-weight:bold;color:#1f3b2d"><td style="padding:7px">Total</td><td style="padding:7px">${r.nb} fiche${r.nb > 1 ? 's' : ''}</td><td style="padding:7px">${duree(r.minutes)}</td><td colspan="2" style="padding:7px">${r.jours} jour${r.jours > 1 ? 's' : ''} travaillé${r.jours > 1 ? 's' : ''}</td></tr></table>`;
function pageRecap({ nom = '', du, au, liste = [], nb = 0, minutes = 0, jours = 0, xlsx = '', introuvable = false }) {
  const tete = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Heures de travail${nom ? ' · ' + esc(nom) : ''}</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@600&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet">
<style>body{margin:0;background:#f6f1e6;color:#1d2a22;font:15px/1.45 Poppins,system-ui,sans-serif}header{background:#1f3b2d;color:#fff;padding:18px;border-bottom:3px solid #b8913a}header small{color:#e8d7a9;letter-spacing:.08em;text-transform:uppercase;font-size:12px}h1{font:600 22px Jost,sans-serif;margin:4px 0 0}main{max-width:900px;margin:0 auto;padding:16px}.carte{background:#fff;border-radius:14px;padding:14px;box-shadow:0 2px 10px rgba(31,59,45,.08);overflow-x:auto}.res{font-weight:600;color:#1f3b2d;margin:0 0 12px}.btns{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 14px}.btns a,.btns button{font:600 15px Poppins,sans-serif;border:0;border-radius:12px;padding:11px 14px;background:#1f3b2d;color:#fff;text-decoration:none;cursor:pointer}.btns .or{background:#b8913a}@media (max-width:640px){.rt tr:first-child{display:none}.rt,.rt tbody,.rt tr,.rt td{display:block;width:auto!important}.rt tr{border-bottom:1px solid #e7ebe8;padding:8px 0}.rt td{border:0!important;padding:1px 0!important;white-space:normal!important}.rt td:first-child{font-weight:600;color:#1f3b2d}.rt td:first-child::first-letter{text-transform:uppercase}}@media print{.btns{display:none}header{background:none;color:#1d2a22;border:0;padding:0 0 8px}header small{color:#5d6a62}body{background:#fff}.carte{box-shadow:none;padding:0}}</style></head><body>`;
  if (introuvable) return tete + `<header><small>Magnolia Traiteur</small><h1>Récapitulatif introuvable</h1></header><main><div class="carte"><p>Ce lien n’existe pas ou a expiré (90 jours). Demandez à la personne de vous le renvoyer.</p></div></main></body></html>`;
  return tete + `<header><small>Magnolia Traiteur · heures de travail</small><h1>${esc(nom)} · du ${dateCourte(du)} au ${dateCourte(au)}</h1></header><main>
<p class="res">${nb} fiche${nb > 1 ? 's' : ''} · ${jours} jour${jours > 1 ? 's' : ''} travaillé${jours > 1 ? 's' : ''} · ${duree(minutes)} au total</p>
<div class="btns"><button type="button" onclick="window.print()">🖨 Imprimer ou enregistrer en PDF</button>${xlsx ? `<a class="or" href="${esc(xlsx)}">⬇️ Fichier Excel</a>` : ''}</div>
<div class="carte">${tableRecap({ liste, nb, minutes, jours })}</div></main></body></html>`;
}

/* page de la mini-application (téléphone d'abord, installable sur l'écran d'accueil) */
function pageMobile({ jeton = '', nom = '', invalide = false }) {
  const tete = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Mes heures · Magnolia</title>
<meta name="theme-color" content="#1f3b2d"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Mes heures"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="apple-touch-icon" sizes="180x180" href="/heures-icon-180.png"><link rel="icon" type="image/png" sizes="192x192" href="/heures-icon-192.png">${jeton ? `<link rel="manifest" href="/heures/${esc(jeton)}/manifest.webmanifest">` : ''}
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@500;600&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{--vert:#1f3b2d;--vert2:#2d5640;--creme:#f6f1e6;--or:#b8913a;--txt:#1d2a22;--gris:#5d6a62;--rouge:#b3261e}
*{box-sizing:border-box}[hidden]{display:none!important}html,body{margin:0}body{background:var(--creme);color:var(--txt);font:16px/1.45 Poppins,system-ui,sans-serif;padding:env(safe-area-inset-top) 0 calc(24px + env(safe-area-inset-bottom))}
header{background:var(--vert);color:#fff;padding:22px 18px 18px;border-bottom:3px solid var(--or)}header small{color:#e8d7a9;letter-spacing:.08em;text-transform:uppercase;font-size:12px}header h1{font:600 24px/1.2 Jost,sans-serif;margin:4px 0 0}
main{padding:16px;max-width:520px;margin:0 auto}.carte{background:#fff;border-radius:16px;padding:16px;box-shadow:0 2px 10px rgba(31,59,45,.08);margin-bottom:16px}
h2{font:600 18px Jost,sans-serif;margin:0 0 10px;color:var(--vert)}label{display:block;font-weight:500;margin:12px 0 6px}
input,select,textarea{width:100%;font:inherit;font-size:17px;padding:12px;border:2px solid #cfd8d2;border-radius:12px;background:#fbfdfb;color:var(--txt);-webkit-appearance:none;appearance:none}
select{background:#fbfdfb url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9'%3E%3Cpath d='M1 1l6 6 6-6' stroke='%231f3b2d' stroke-width='2' fill='none'/%3E%3C/svg%3E") no-repeat right 14px center;padding-right:36px}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--vert2);box-shadow:0 0 0 3px rgba(45,86,64,.15)}textarea{min-height:110px;resize:vertical}
.deux{display:grid;grid-template-columns:1fr 1fr;gap:10px}.deux>div{min-width:0}.plage2{grid-template-columns:1fr 1fr auto;align-items:end;margin-top:8px;padding-top:8px;border-top:1px dashed #d8cfb8}.retire-pl{border:0;background:#f1ecdf;color:var(--rouge);border-radius:10px;width:44px;height:44px;font-size:18px}.aj-plage{display:block;margin:10px 0 0;font-weight:600}.regle{background:#f1ecdf;border-left:4px solid var(--or);border-radius:8px;padding:10px 12px;font-size:14px;color:#4a4330}
.gtb{display:flex;justify-content:space-between;align-items:center;width:100%;padding:12px 14px;margin:0 0 8px;border:2px solid #e5dcc4;border-radius:12px;background:#fbfdfb;text-align:left}.gtb small{margin-left:auto;margin-right:10px;font-weight:600;color:var(--vert2)}.gtb::after{content:'▾';font-size:18px}.plie>.gtb::after{content:'▸'}.cherche>.gtb{pointer-events:none}.cherche>.gtb::after{content:''}.plie:not(.cherche)>.tache:not(.on){display:none}#hab{margin-bottom:14px}.bil{position:fixed;inset:0;z-index:999;display:grid;place-items:center;padding:18px;background:rgba(20,30,24,.6)}.bil>div{width:min(440px,100%);max-height:90vh;overflow:auto;padding:24px 20px;border-radius:18px;background:#fffdf7;border-top:12px solid var(--vert2);text-align:center}.bil.attention>div,.bil.depasse>div{border-top-color:var(--rouge)}.bil h2{margin:4px 0 10px;font-size:23px;color:var(--vert2)}.bil.attention h2,.bil.depasse h2{color:var(--rouge)}.bil-i{margin:0;font-size:52px;line-height:1.1}.bil p{margin:0 0 12px}.bil .bil-d{color:var(--gris)}
.chr{text-align:center}#chrCl{text-align:left;margin-bottom:12px}.chr-t{font:600 44px/1 Jost,sans-serif;color:var(--vert);margin:4px 0 8px;font-variant-numeric:tabular-nums}.chr.on{border:2px solid var(--or)}.chr.on .dire-btn{background:var(--rouge)}.duree{margin-top:10px;font-weight:600;color:var(--vert)}.err{color:var(--rouge);font-weight:500;margin-top:10px}.ok{background:#e5f2e8;color:#1f5130;border-radius:10px;padding:10px 12px;margin-top:10px;font-weight:500}
button{font:600 17px Poppins,sans-serif;border:0;border-radius:14px;padding:15px;width:100%;cursor:pointer}.go{background:var(--vert);color:#fff;margin-top:16px}.go:disabled{opacity:.6}
.micro{width:auto;padding:8px 12px;font-size:14px;background:#efe6cf;color:var(--vert);border-radius:10px;margin-top:8px}.micro.on{background:var(--rouge);color:#fff}
fieldset{border:0;padding:0;margin:12px 0 0}legend{font-weight:500;padding:0;margin-bottom:6px}legend small,label small{font-weight:400;color:var(--gris)}
.gt{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--or);font-weight:600;margin:12px 0 6px}
.tache{display:flex;align-items:center;gap:10px;margin:6px 0;padding:10px 12px;border:2px solid #cfd8d2;border-radius:12px;background:#fbfdfb;font-weight:400}
.tache input{width:22px;height:22px;flex:none;-webkit-appearance:auto;appearance:auto;accent-color:var(--vert);margin:0;padding:0}.tache.on{border-color:var(--vert2);background:#eaf3ec}
#autreBloc input{margin-top:6px}
.det{margin:-2px 0 12px;padding:2px 0 0 12px;border-left:3px solid var(--or)}.det label{margin:4px 0 6px;font-size:15px}.detI.manque,.gdet.manque{border-color:var(--rouge)}.gdet{margin-top:4px;font-weight:400}
.autre-jour{display:block;margin-top:10px;background:var(--vert);color:#fff;font-size:16px;padding:12px}.voir-recap{background:var(--or)}
.recap{width:100%;border-collapse:collapse;font-size:15px}.recap th{text-align:left;font-weight:500;padding:8px 0;border-top:1px solid #e7ebe8}.recap td{padding:8px 0 8px 8px;border-top:1px solid #e7ebe8;text-align:right;color:var(--gris)}.recap tr:first-child th,.recap tr:first-child td{border-top:0}.recap b{color:var(--vert);font-size:17px}.dur{color:var(--vert)}
.dire{background:#f1ecdf;border-radius:14px;padding:12px;margin-bottom:6px;text-align:center}.dire-btn{background:var(--or);color:#fff;font-size:19px;padding:16px}.dire-btn.on{background:var(--rouge)}.dire-aide{font-size:13px;color:var(--gris);margin:8px 0 0}
#phrase{margin-top:10px;min-height:70px}#dmsg{font-size:14px;margin-top:8px}
ul{list-style:none;margin:0;padding:0}li{border-top:1px solid #e7ebe8;padding:10px 0;display:flex;gap:10px;align-items:flex-start}li:first-child{border-top:0}li div{flex:1}li b{color:var(--vert)}li p{margin:2px 0 0;font-size:14px;color:var(--gris);white-space:pre-line}
.lien{width:auto;background:none;color:var(--vert2);text-decoration:underline;font-size:14px;font-weight:500;padding:8px 4px 0}
#phraseBloc{margin-top:8px}
.obs{margin-top:14px;background:#f7f1e2;border:2px solid #e3d3a8;border-radius:14px;padding:4px 12px 12px}.obs label{margin-top:10px}.obs-aide{font-size:13px;color:var(--gris);margin:0 0 8px}.obs-l{color:#6b5a2a!important}
.puces[hidden]{display:none}.puces{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}.puce{width:auto;font:500 14px Poppins,sans-serif;padding:9px 12px;border-radius:999px;background:#fff;border:2px solid #d9c79a;color:var(--txt)}.puce.on{background:var(--vert);border-color:var(--vert);color:#fff}
body.fige{overflow:hidden}
.guide{position:fixed;inset:0;z-index:50;background:rgba(18,36,27,.72);display:flex;align-items:flex-end;justify-content:center}
.guide[hidden]{display:none}.guide.haut{align-items:flex-start}.guide.haut .g-in{border-radius:0 0 22px 22px;border-top:0;border-bottom:4px solid var(--or);padding-top:calc(14px + env(safe-area-inset-top))}.guide.haut .g-quit{top:calc(8px + env(safe-area-inset-top))}.g-in{position:relative;background:var(--creme);width:100%;max-width:560px;max-height:100%;overflow:auto;border-radius:22px 22px 0 0;padding:22px 18px calc(22px + env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(0,0,0,.25);border-top:4px solid var(--or)}
.g-quit{position:absolute;top:10px;right:10px;width:40px;height:40px;padding:0;border-radius:50%;background:#e9e1cc;color:var(--vert);font-size:18px}
.g-etape{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--or);font-weight:600;margin:0 0 6px}.g-q{font:600 23px/1.25 Jost,sans-serif;color:var(--vert);margin:0 44px 6px 0}.g-ex{color:var(--gris);font-size:14px;margin:0 0 12px}.g-ecoute{border:0;background:#ece5d3;color:var(--vert);border-radius:999px;padding:6px 14px;font-size:14px;font-weight:600;margin:0 0 8px}.g-ecoute[hidden]{display:none}#gmainsEtat{font-weight:600;font-size:16px;color:var(--vert);background:#eef5ef;border-radius:12px;padding:10px 12px}#gmainsEtat.pause{background:#fbe9e6;color:#8a2e22;cursor:pointer}
#grep{min-height:84px;margin-bottom:6px;padding-right:52px}.grep-z{position:relative}.grep-x{position:absolute;top:8px;right:8px;width:40px;height:40px;border:0;border-radius:50%;background:#ece5d3;color:#7a2a1f;font-size:20px;line-height:40px;padding:0}.grep-x[hidden]{display:none}#gmsg,#gmsg2{font-size:14px;min-height:20px;margin:4px 0 10px}.g-ok{color:#1f5130}
.g-nav{display:flex;gap:10px;margin:4px 0 6px}.g-nav button{background:#fff;border:2px solid #cfd8d2;color:var(--vert);font-size:16px;padding:12px}.g-nav #gsuiv{background:var(--vert);border-color:var(--vert);color:#fff}
.g-dl{margin:8px 0 6px;background:#fff;border-radius:14px;padding:4px 14px}.g-dl dt{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--or);font-weight:600;margin-top:10px}.g-dl dd{margin:2px 0 10px;font-weight:500}
@keyframes mgPulse{0%,100%{box-shadow:0 0 0 0 rgba(184,145,58,.55)}50%{box-shadow:0 0 0 10px rgba(184,145,58,0)}}.dire-btn.pulse{animation:mgPulse 1.4s ease-in-out infinite}
.g-corr{background:#fff;border:2px solid #cfd8d2;color:var(--vert);margin-top:10px;font-size:16px;padding:13px}
.rzone{margin-top:14px;border-top:1px solid #e7ebe8;padding-top:4px}.rres{font-weight:600;color:var(--vert);margin:14px 0 6px}.rdet-l{list-style:none;margin:0;padding:0}
.ract{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}.ract a,.ract button{display:block;text-align:center;font:600 15px Poppins,sans-serif;padding:12px 8px;border-radius:12px;background:#fff;border:2px solid #cfd8d2;color:var(--vert);text-decoration:none;width:100%}.ract .on{border-color:var(--vert);background:#eaf3ec}
#renvoi{margin-top:10px}#renvoi .go{margin-top:10px}
.suppr{width:auto;background:none;color:var(--rouge);font-size:14px;padding:4px 6px}.total{font-size:15px;color:var(--gris);margin:0 0 6px}.astuce{font-size:13px;color:var(--gris);text-align:center;margin-top:6px}
</style></head><body>`;
  if (invalide) return tete + `<header><small>Magnolia Traiteur</small><h1>Lien invalide</h1></header><main><div class="carte"><p>Ce lien n’existe pas ou a été remplacé par un nouveau. Demandez à votre responsable de vous renvoyer votre lien par SMS.</p></div></main></body></html>`;
  const opts = [];
  for (let m = 0; m < JOUR; m += 15) opts.push(`<option value="${hhmm(m)}">${hhmm(m).replace(':', ' h ')}</option>`);
  const puces = OBS_PUCES.map(([e, t]) => `<button type="button" class="puce" data-obs="${esc(t)}">${e} ${esc(t.replace(/^Prestation /, '').replace(/^./, c => c.toUpperCase()))}</button>`).join('');
  return tete + `<header><small>Magnolia Traiteur</small><h1>Bonjour ${esc(nom)}, vos heures de travail</h1></header>
<main>
<section class="carte chr" id="chrCarte"><h2>⏱ Chronomètre</h2><p class="chr-t" id="chrT" aria-live="off">00:00:00</p><p class="g-ex" id="chrQ">Démarrez en commençant, arrêtez en finissant : vos heures se remplissent toutes seules.</p>
<div id="chrCl"><label for="chrC">Pour quel client ? <small>(facultatif)</small></label><input id="chrC" maxlength="300" autocomplete="off" placeholder="ex. Mariage Dupont"></div>
<button type="button" class="dire-btn" id="chrGo">▶ Démarrer</button><button type="button" class="lien" id="chrR" hidden>▶ Continuer (arrêté par erreur)</button><button type="button" class="lien" id="chrX" hidden>Effacer ce chronomètre</button><div id="chrMsg" aria-live="polite"></div></section>
<form class="carte" id="f" novalidate><h2>Remplir ma fiche</h2>
<div class="dire"><button type="button" class="dire-btn" id="guideGo">🎤 Remplir ma fiche à la voix</button><p class="dire-aide">Je vous pose les questions une par une : le jour, vos horaires, ce que vous avez fait, puis une observation. Vous vérifiez avant d’enregistrer.</p>
<button type="button" class="lien" id="unePhrase">ou tout dire en une seule phrase</button>
<div id="phraseBloc" hidden><button type="button" class="micro" id="dire">🎤 Dire mes heures en une phrase</button>
<textarea id="phrase" placeholder="ex. « J’ai travaillé samedi de 17 h à 2 h du matin, service sur une péniche »"></textarea><button type="button" class="micro" id="remplir">✨ Remplir les cases</button></div><div id="dmsg" aria-live="polite"></div></div>
<p class="regle">Tous les horaires sont acceptés, de jour comme de nuit, tous les jours de la semaine.</p>
<label for="date">Jour travaillé</label><input type="date" id="date" name="date" required>
<div class="deux"><div><label for="debut">De</label><select id="debut" name="debut">${opts.join('')}</select></div><div><label for="fin">À</label><select id="fin" name="fin">${opts.join('')}</select></div></div>
<div id="plages2"></div><button type="button" class="lien aj-plage" id="ajPlage">+ Ajouter une coupure (2e plage horaire)</button>
<div class="duree" id="duree" aria-live="polite"></div>
<fieldset class="taches"><legend>Qu’avez-vous fait ? <small>(cochez une ou plusieurs cases)</small></legend><input type="search" id="tq" autocomplete="off" placeholder="🔍 Chercher : metro, devis, livraison…" aria-label="Chercher un type de travail"><p class="g-ex" id="tq0" hidden>Aucun type trouvé : essayez un autre mot, ou « Autre… » en bas.</p><div id="hab" hidden><p class="gt">⭐ Vos habituels</p><div class="puces" id="habL"></div></div><div id="taches">Chargement…</div>
<label class="tache"><input type="checkbox" id="autreChk"> <span>Autre…</span></label>
<div id="autreBloc" hidden><input id="autre" maxlength="60" placeholder="Écrivez la tâche (elle sera ajoutée à la liste)"></div></fieldset>
<label for="quoi">Client ou événement <small>(facultatif)</small></label><input id="quoi" name="quoi" placeholder="ex. Mariage Dupont">
<div class="obs"><label for="obs">📝 Observation générale <small>(facultatif)</small></label><p class="obs-aide">Touchez une case ou écrivez : lieu particulier, conditions de travail…</p><div class="puces">${puces}</div>
<textarea id="obs" name="observation" maxlength="1000" placeholder="ex. J’ai travaillé sur une péniche, embarquement à 17 h"></textarea></div>
<div id="msg" aria-live="polite"></div>
<button class="go" id="go">Valider mes heures</button></form>
<section class="carte" id="recapCarte"><h2>Mon récapitulatif</h2><table class="recap" id="recap"></table>
<div class="rzone"><label for="rper">Voir le détail de mes heures</label><select id="rper"><option value="sem">Cette semaine</option><option value="semP">La semaine dernière</option><option value="mois" selected>Ce mois-ci</option><option value="moisP">Le mois dernier</option><option value="choix">De date à date…</option></select>
<div class="deux" id="rdates" hidden><div><label for="rdu">Du</label><input type="date" id="rdu"></div><div><label for="rau">Au</label><input type="date" id="rau"></div></div>
<button type="button" class="go" id="rvoir">📋 Voir le récapitulatif</button><div id="rdet" aria-live="polite"></div></div></section>
<section class="carte"><h2>Mes dernières fiches</h2><ul id="liste"><li><div>Chargement…</div></li></ul></section>
<p class="astuce">Une erreur ? Prévenez votre responsable : lui seul peut supprimer une fiche.</p>
<p class="astuce">Astuce iPhone : touchez « Partager » puis « Sur l’écran d’accueil » pour garder cette page comme une application.</p>
</main>
<div class="guide" id="guide" hidden role="dialog" aria-modal="true" aria-labelledby="gq"><div class="g-in">
<button type="button" class="g-quit" id="gquit" aria-label="Fermer">✕</button>
<div id="gpose"><p class="g-etape" id="getape"></p><h2 class="g-q" id="gq"></h2><button type="button" class="g-ecoute" id="gecoute" hidden>🔊 Écouter la question</button><p class="g-ex" id="gex"></p>
<div class="puces" id="gpuces" hidden>${puces}<button type="button" class="puce" data-obs="">🚫 Non, pas d’observation</button></div>
<div class="grep-z"><textarea id="grep" enterkeyhint="next" placeholder="Votre réponse s’écrit ici. Vous pouvez aussi la taper."></textarea><button type="button" class="grep-x" id="grepX" aria-label="Effacer la réponse" title="Effacer la réponse">✕</button></div>
<div class="g-nav"><button type="button" id="gprec">← Précédent</button><button type="button" id="gsuiv">Suivant →</button></div>
<p id="gmsg" aria-live="polite"></p>
<button type="button" class="dire-btn" id="gmic">🎤 Répondre</button>
<button type="button" class="g-corr" id="gmains" hidden>🗣️ Mains libres : répondre sans toucher l’écran</button><p class="g-ex" id="gmainsEtat" hidden aria-live="polite"></p><p class="g-ex" id="gmainsAide" hidden>Répondez à voix haute, puis dites <b>« question suivante »</b>. À la fin, dites <b>« valider »</b>. Pour finir : <b>« arrête la conversation »</b>.</p></div>
<div id="grecap" hidden><p class="g-etape">Votre fiche</p><h2 class="g-q">Est-ce correct ?</h2><dl class="g-dl" id="gdl"></dl><p id="gmsg2" aria-live="polite"></p>
<button type="button" class="go" id="gok">✅ Oui, enregistrer</button><button type="button" class="g-corr" id="gcorr">✏️ Corriger sur la fiche</button><button type="button" class="g-corr" id="grecom">🔄 Recommencer les questions</button></div>
</div></div>
<script src="/js/dictee.js?v=2"></script>
<script src="/js/voix.js?v=6"></script>
<script src="/js/ecoute.js?v=5"></script>
<script>
(function(){
var API='/api/heures/${esc(jeton)}', $=function(s){return document.querySelector(s)};
var JOURS=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'],MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
function auj(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function min(h){var p=h.split(':');return +p[0]*60+ +p[1]}
function duree(m){if(!m)return '0 h';var h=Math.floor(m/60),r=m%60;return h?h+' h'+(r?' '+String(r).padStart(2,'0'):''):r+' min'}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function jsem(d){return new Date(d+'T12:00:00').getDay()}
function dateFr(d){var j=jsem(d);var p=d.split('-');return JOURS[j]+' '+(+p[2])+'/'+p[1]}
function dateLong(d){var p=d.split('-');return JOURS[jsem(d)]+' '+(+p[2])+' '+MOIS[+p[1]-1]}
function hDit(h){var p=h.split(':');return (+p[0])+' h'+(+p[1]?' '+p[1]:'')}
$('#date').value=auj();$('#date').max=auj();
function defaut(){if(!$('#debut').dataset.touche){$('#debut').value='09:00';$('#fin').value='17:00'}verif()}
var OPTS=$('#debut').innerHTML,CHEV='Les plages horaires se chevauchent : vérifiez les heures.';
/* coupure (Jean-Luc, 2026-12-06 : « de 9 h à midi et de 13 h à 17 h ») : plusieurs plages dans la même fiche, durée = somme */
function lirePlages(){var P=[{debut:$('#debut').value,fin:$('#fin').value}];Array.prototype.forEach.call(document.querySelectorAll('#plages2 .plage2'),function(w){P.push({debut:w.querySelector('.p2d').value,fin:w.querySelector('.p2f').value})});return P}
function calcul(P){var out=[],fin=-1,dec=0,tot=0;for(var i=0;i<P.length;i++){if(!P[i].debut||!P[i].fin)return{err:'Choisissez l’heure de début et l’heure de fin.'};var a0=min(P[i].debut),b0=min(P[i].fin);if(a0===b0)return{err:'L’heure de fin doit être différente de l’heure de début.'};
 var a=a0+dec;if(a<fin){if(a>=out[out.length-1][0])return{err:CHEV};dec+=1440;a+=1440}var b=b0+dec;if(b<=a)b+=1440;if(a<fin)return{err:CHEV};if(b-(out.length?out[0][0]:a)>2880)return{err:'Les plages s’étalent sur plus de deux jours : faites une fiche par jour.'};out.push([a,b]);fin=b;tot+=b-a}
 return{mins:tot,lend:fin>1440}}
function hor(x){return (x.plages&&x.plages.length?x.plages:[x]).map(function(p){return String(p.debut).replace(':',' h ')+' → '+String(p.fin).replace(':',' h ')}).join(', ')}
function ajPlage(d,f){var w=document.createElement('div');w.className='deux plage2';w.innerHTML='<div><label>Reprise à</label><select class="p2d">'+OPTS+'</select></div><div><label>Jusqu’à</label><select class="p2f">'+OPTS+'</select></div><button type="button" class="retire-pl" aria-label="Retirer cette plage">✕</button>';
 $('#plages2').appendChild(w);var S=w.querySelectorAll('select');S[0].value=d||'';S[1].value=f||'';
 Array.prototype.forEach.call(S,function(x){x.addEventListener('change',verif)});w.querySelector('.retire-pl').addEventListener('click',function(){w.remove();verif()});verif()}
function videPlages(){$('#plages2').innerHTML=''}
$('#ajPlage').addEventListener('click',function(){var P=lirePlages(),f=min(P[P.length-1].fin),h=function(m){m=(m+1440)%1440;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};$('#debut').dataset.touche='1';ajPlage(h(f+60),h(f+240))});
function verif(){var d=$('#date').value,el=$('#duree');
 if(!d){el.textContent='';return ''}
 var P=lirePlages(),c=calcul(P),err=c.err||'';
 el.className=err?'err':'duree';el.textContent=err||('Durée'+(P.length>1?' totale : ':' : ')+duree(c.mins)+(P.length>1?' ('+P.length+' plages, la coupure n’est pas comptée)':'')+(c.lend?' (jusqu’au lendemain)':''));return err}
$('#date').addEventListener('change',defaut);['#debut','#fin'].forEach(function(s){$(s).addEventListener('change',function(){$(s).dataset.touche='1';verif()})});defaut();
function charger(){fetch(API,{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){
 if(j.taches&&!document.querySelector('#taches input')){PREC=j.preciser||{};ANC=j.anciens||{};cases(j.taches);habs(j.habituels||[]);majFam()}
 CHR=j.chrono||null;chrAff();
 if(j.error){$('#liste').innerHTML='<li><div class="err">'+esc(j.error)+'</div></li>';return}
 var R=j.recap||{},lig=function(t,x){x=x||{nb:0,minutes:0};return '<tr><th>'+t+'</th><td>'+x.nb+' fiche'+(x.nb>1?'s':'')+'</td><td><b>'+duree(x.minutes)+'</b></td></tr>'};
 $('#recap').innerHTML=lig('Ce mois-ci',R.mois)+lig('Le mois dernier',R.moisP)+lig('Depuis le début',R.tout);
 $('#liste').innerHTML=j.liste.length?j.liste.map(function(x){return '<li><div><b>'+dateFr(x.date)+'</b><br>'+hor(x)+' · <b class="dur">'+duree(x.minutes)+'</b><p>'+esc(x.quoi)+'</p>'+(x.observation?'<p class="obs-l">📝 '+esc(x.observation)+'</p>':'')+'</div></li>'}).join(''):'<li><div>Aucune fiche pour l’instant.</div></li>';
})}
/* détail en quelques mots sous les tâches invérifiables (Jean-Luc, 2026-12-30 : « discussion », « récupération »…) */
var PREC={};
function detDe(t){return Array.prototype.filter.call(document.querySelectorAll('.detI'),function(i){return i.dataset.det===t})[0]||null}
/* familles repliées : un appui sur le titre les ouvre ; une case cochée se voit toujours */
function majFam(){Array.prototype.forEach.call(document.querySelectorAll('#taches .fam'),function(f){var n=f.querySelectorAll('.tache input:checked').length;f.querySelector('.gtb small').textContent=n?n+' cochée'+(n>1?'s':''):''})}
$('#taches').addEventListener('click',function(e){var b=e.target.closest('.gtb');if(!b)return;var o=b.parentNode.classList.toggle('plie');b.setAttribute('aria-expanded',!o)});
function majDets(){majHabs();majFam();Array.prototype.forEach.call(document.querySelectorAll('#taches .tache input'),function(c){var i=detDe(c.value);if(i)i.closest('.det').hidden=!c.checked})}
function details(){var o={};cochees().forEach(function(t){var i=detDe(t);if(i&&i.value.trim())o[t]=i.value.trim()});return o}
function sansDetail(){return cochees().filter(function(t){var i=detDe(t);return i&&i.value.trim().length<3})}
var ANC={};
/* habituels de la personne : un appui coche la case du même nom, plus bas */
function habs(L){$('#hab').hidden=!L.length;$('#habL').innerHTML=L.map(function(t){return '<button type="button" class="puce" data-hab="'+esc(t)+'">'+esc(t)+'</button>'}).join('')}
function majHabs(){var C=cochees();Array.prototype.forEach.call(document.querySelectorAll('[data-hab]'),function(b){var o=C.indexOf(b.dataset.hab)>=0;b.classList.toggle('on',o);b.setAttribute('aria-pressed',o)})}
$('#habL').addEventListener('click',function(e){var b=e.target.closest('[data-hab]');if(!b)return;Array.prototype.forEach.call(document.querySelectorAll('#taches .tache input'),function(c){if(c.value===b.dataset.hab)c.click()})});
function cases(T){$('#taches').innerHTML=T.map(function(g){return '<div class="fam plie"><button type="button" class="gt gtb" aria-expanded="false">'+esc(g.groupe)+' <small></small></button>'+g.taches.map(function(t){return '<label class="tache"><input type="checkbox" name="t" value="'+esc(t)+'"> <span>'+esc(t)+'</span></label>'+(PREC[t]?'<div class="det" hidden><label>Détail de « '+esc(t)+' » <small>(en quelques mots)</small><input class="detI" data-det="'+esc(t)+'" maxlength="300" autocomplete="off" placeholder="'+esc(PREC[t])+'"></label></div>':'')}).join('')+'</div>'}).join('')}
/* recherche dans les types : nom, famille et ancien nom Teamleader ; une case cochée reste toujours visible */
$('#tq').addEventListener('input',function(){var q=cleT(this.value).split(' ').filter(Boolean),n=0;
 Array.prototype.forEach.call(document.querySelectorAll('#taches .fam'),function(f){var fam=f.querySelector('.gt').textContent,vu=0;
  Array.prototype.forEach.call(f.querySelectorAll('.tache'),function(l){var i=l.querySelector('input'),k=cleT(i.value+' '+(ANC[i.value]||'')+' '+fam),ok=q.every(function(m){return k.indexOf(m)>=0});if(ok)n++;ok=ok||i.checked;l.hidden=!ok;if(ok)vu++});f.hidden=!vu;f.classList.toggle('cherche',q.length>0)});
 $('#tq0').hidden=!q.length||n>0});
$('#tq').addEventListener('keydown',function(e){if(e.key==='Enter')e.preventDefault()});
/* chronomètre commun avec le back-office */
var CHR=null,CHRF=false;
function p2(n){return String(n).padStart(2,'0')}
function jourDe(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function chrAff(){var c=$('#chrCarte'),s=CHR?Math.max(0,Math.floor(((CHR.fin?Date.parse(CHR.fin):Date.now())-Date.parse(CHR.debut))/1000)):0;c.classList.toggle('on',!!CHR&&!CHR.fin);$('#chrX').hidden=!CHR;$('#chrCl').hidden=!!CHR;$('#chrR').hidden=!(CHR&&CHR.fin);
 $('#chrT').textContent=p2(Math.floor(s/3600))+':'+p2(Math.floor(s%3600/60))+':'+p2(s%60);$('#chrGo').textContent=!CHR?'▶ Démarrer':CHR.fin?'Remplir ma fiche avec ces heures':'■ Arrêter et remplir ma fiche';
 if(CHR){var d=new Date(CHR.debut);$('#chrQ').textContent=(CHR.fin?'Arrêté. ':'')+'Commencé '+(jourDe(d)===auj()?'à ':dateFr(jourDe(d))+' à ')+hDit(p2(d.getHours())+':'+p2(d.getMinutes()))+(CHR.precision?' · '+CHR.precision:'')+(CHR.type?' · '+CHR.type:'')}}
setInterval(function(){if(CHR&&!CHR.fin)chrAff()},1000);
function chrApi(b){return fetch(API+'/chrono',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify(b)}).then(function(r){return r.json()}).then(function(j){if(j.error)throw new Error(j.error);CHR=j.chrono;chrAff();return j}).catch(function(e){$('#chrMsg').className='err';$('#chrMsg').textContent=e.message||'Pas de connexion : réessayez.'})}
/* les listes vont de 15 en 15 minutes : l'heure exacte du chronomètre y est ajoutée */
function poseH(s,h){if(!Array.prototype.some.call(s.options,function(o){return o.value===h})){var o=document.createElement('option');o.value=h;o.textContent=h.replace(':',' h ');var a=Array.prototype.filter.call(s.options,function(x){return x.value>h})[0];s.insertBefore(o,a||null)}s.value=h;s.dataset.touche='1'}
$('#chrGo').addEventListener('click',function(){var m=$('#chrMsg');m.className='';m.textContent='';if(!CHR){chrApi({precision:$('#chrC').value}).then(function(){$('#chrC').value=''});return}
 if(CHR.fin){chrRemplir();return}
 chrApi({arreter:true}).then(function(j){if(!j)return;if(j.court){m.className='ok';m.textContent='Chronomètre arrêté. Moins d’une minute : rien à enregistrer.'}else if(CHR)chrRemplir()})});
$('#chrR').addEventListener('click',function(){CHRF=false;$('#chrMsg').className='';$('#chrMsg').textContent='';chrApi({reprendre:true})});
function chrRemplir(){var m=$('#chrMsg');
 var d=new Date(CHR.debut),f=new Date(CHR.fin),oubli=f-d>10*36e5;
 videPlages();$('#date').value=jourDe(d);poseH($('#debut'),p2(d.getHours())+':'+p2(d.getMinutes()));CHRF=true;
 if(oubli){$('#fin').value='';m.className='err';m.textContent='Chronomètre oublié ? Il a tourné '+duree(Math.floor((f-d)/6e4))+'. Choisissez l’heure où vous avez vraiment fini, puis validez.'}
 else{poseH($('#fin'),p2(f.getHours())+':'+p2(f.getMinutes()));m.className='ok';m.textContent='Heures remplies : dites ce que vous avez fait, puis « Valider mes heures ». Le chronomètre s’efface une fois la fiche enregistrée.'}
 Array.prototype.forEach.call(document.querySelectorAll('#taches .tache input'),function(c){if(CHR.type&&c.value===CHR.type){c.checked=true;c.closest('.tache').classList.add('on')}});majDets();
 if(CHR.precision&&!$('#quoi').value)$('#quoi').value=CHR.precision;verif();$(oubli?'#fin':'.taches').scrollIntoView({behavior:'smooth',block:'center'})}
$('#chrX').addEventListener('click',function(){if(confirm('Effacer ce chronomètre ? Le temps écoulé ne sera pas noté.')){CHRF=false;$('#chrMsg').className='';$('#chrMsg').textContent='';chrApi({annuler:true})}});
document.addEventListener('input',function(e){if(e.target.classList.contains('detI')||e.target.classList.contains('gdet'))e.target.classList.remove('manque')});
document.addEventListener('change',function(e){var c=e.target.closest('.tache input');if(c){c.closest('.tache').classList.toggle('on',c.checked);majDets();if(c.checked&&detDe(c.value))detDe(c.value).focus()}if(e.target.id==='autreChk'){$('#autreBloc').hidden=!e.target.checked;if(e.target.checked)$('#autre').focus()}});
function cochees(){return Array.prototype.map.call(document.querySelectorAll('#taches .tache input:checked'),function(c){return c.value})}
/* observation : une case touchée ajoute sa phrase (ou l'enlève si elle y est déjà) */
function basculeObs(el,t){var v=el.value.trim();if(!t)return;if(v.indexOf(t)>=0)el.value=v.replace(t,'').replace(/^[\\s.,]+|[\\s,]+$/g,'').replace(/\\.\\s*\\./g,'.');else el.value=(v?v.replace(/[.\\s]*$/,'. '):'')+t+'.'}
Array.prototype.forEach.call(document.querySelectorAll('#f .puce'),function(b){b.addEventListener('click',function(){basculeObs($('#obs'),b.dataset.obs);b.classList.toggle('on',$('#obs').value.indexOf(b.dataset.obs)>=0)})});
var parGuide=false;
/* « Autre » : une tâche déjà dans la liste coche simplement sa case */
function cleT(t){return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function autreConnue(){if(!$('#autreChk').checked)return;var k=cleT($('#autre').value),c=k&&Array.prototype.filter.call(document.querySelectorAll('#taches .tache input'),function(x){return cleT(x.value)===k})[0];
 if(!c)return;c.checked=true;c.closest('.tache').classList.add('on');$('#autre').value='';$('#autreChk').checked=false;$('#autreChk').closest('.tache').classList.remove('on');$('#autreBloc').hidden=true;majDets()}
function envoyer(){var m=$('#msg');m.className='';m.textContent='';autreConnue();
 var err=verif();if(err){m.className='err';m.textContent=err;return}
 var autre=$('#autreChk').checked?$('#autre').value.trim():'';
 if($('#autreChk').checked&&autre.length<2){m.className='err';m.textContent='Écrivez la tâche « Autre ».';$('#autre').focus();return}
 if(!cochees().length&&!autre&&$('#quoi').value.trim().length<3){m.className='err';m.textContent='Cochez au moins une tâche.';return}
 var sd=sansDetail();if(sd.length){m.className='err';m.textContent='Écrivez en quelques mots le détail de : '+sd.join(', ')+'.';sd.forEach(function(t){detDe(t).classList.add('manque')});detDe(sd[0]).focus();return}
 $('#go').disabled=true;$('#go').textContent='Envoi…';
 fetch(API,{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify({chrono:CHRF,date:$('#date').value,debut:$('#debut').value,fin:$('#fin').value,plages:lirePlages(),taches:cochees(),details:details(),autre:autre,precision:$('#quoi').value,observation:$('#obs').value})}).then(function(r){return r.json()}).then(function(j){
  if(j.error){m.className='err';m.textContent=j.error;if(parGuide)parler(j.error)}else{if(CHRF){CHRF=false;CHR=null;$('#chrMsg').className='';$('#chrMsg').textContent='';chrAff()}$('#tq').value='';$('#tq').dispatchEvent(new Event('input'));setTimeout(bil,1500);m.className='ok';m.innerHTML='✅ C’est enregistré à votre nom : '+dateFr(j.date)+', '+hor(j)+' · <b>'+duree(j.minutes)+'</b>.<button type="button" class="autre-jour" id="autreJour">+ Déclarer un autre jour</button><button type="button" class="autre-jour voir-recap" id="voirRecap">📋 Voir mon récapitulatif</button>';G.dernierGuide=parGuide;if(parGuide)parler('C’est enregistré. Merci ! Si vous avez travaillé un autre jour, touchez Déclarer un autre jour.');$('#quoi').value='';$('#obs').value='';$('#autre').value='';videPlages();verif();$('#autreChk').checked=false;$('#autreBloc').hidden=true;Array.prototype.forEach.call(document.querySelectorAll('.tache input'),function(c){c.checked=false;c.closest('.tache').classList.remove('on')});Array.prototype.forEach.call(document.querySelectorAll('.detI'),function(i){i.value=''});majDets();Array.prototype.forEach.call(document.querySelectorAll('.puce.on'),function(b){b.classList.remove('on')});if(autre)$('#taches').innerHTML='';charger()}
  parGuide=false;m.scrollIntoView({behavior:'smooth',block:'center'});
 }).catch(function(){m.className='err';m.textContent='Pas de connexion : réessayez dans un instant.'}).then(function(){$('#go').disabled=false;$('#go').textContent='Valider mes heures'})}
$('#f').addEventListener('submit',function(e){e.preventDefault();envoyer()});
/* bilan de la semaine ou du mois, un message à la fois */
function bil(){if($('.bil'))return;fetch(API+'/bilan').then(function(r){return r.json()}).then(function(j){var m=(j.messages||[])[0];if(!m||$('.bil'))return;
 var d=document.createElement('div');d.className='bil '+m.type;d.innerHTML='<div role="alertdialog" aria-modal="true" aria-label="'+esc(m.titre)+'"><p class="bil-i" aria-hidden="true">'+(m.type==='bravo'?'👏':'⚠️')+'</p><h2>'+esc(m.titre)+'</h2>'+(m.texte?'<p>'+esc(m.texte)+'</p>':'')+'<p class="bil-d">'+esc(m.detail)+'</p><button type="button" class="dire-btn">'+(m.type==='bravo'?'Merci':'J’ai compris')+'</button></div>';
 document.body.appendChild(d);var b=d.querySelector('button');b.focus();b.addEventListener('click',function(){d.parentNode.removeChild(d);fetch(API+'/bilan',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify({cle:m.cle})}).then(bil).catch(function(){})})}).catch(function(){})}
bil();
var D=window.MGDictee||{clavier:false,SR:window.SpeechRecognition||window.webkitSpeechRecognition,ouvrirClavier:function(c){c.focus()},AIDE:''};
var SR=D.SR;
/* l'IA a lu la phrase (ou les réponses) : on remplit la fiche, rien n'est enregistré */
function appliquer(j){
 $('#date').value=j.date;var P=j.plages&&j.plages.length?j.plages:[{debut:j.debut,fin:j.fin}];videPlages();
 if(P[0].debut){$('#debut').value=P[0].debut;$('#debut').dataset.touche='1'}if(P[0].fin){$('#fin').value=P[0].fin;$('#fin').dataset.touche='1'}
 for(var k=1;k<P.length;k++)ajPlage(P[k].debut,P[k].fin);
 Array.prototype.forEach.call(document.querySelectorAll('#taches .tache input'),function(c){c.checked=j.taches.indexOf(c.value)>=0;c.closest('.tache').classList.toggle('on',c.checked);var i=detDe(c.value);if(i)i.value=(j.details||{})[c.value]||''});majDets();
 $('#autreChk').checked=!!j.autre;$('#autreBloc').hidden=!j.autre;$('#autre').value=j.autre||'';$('#autreChk').closest('.tache').classList.toggle('on',!!j.autre);
 if(j.precision)$('#quoi').value=j.precision;
 if(j.observation!=null)$('#obs').value=j.observation;
 return verif()}
function lire(texte){return fetch(API+'/dictee',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify({texte:texte})}).then(function(r){return r.json()})}
function remplir(){var t=$('#phrase').value.trim(),d=$('#dmsg');if(t.length<4){d.className='err';d.textContent='Dites ou écrivez d’abord vos heures.';return}
 d.className='';d.textContent='✨ Je remplis les cases…';
 lire(t).then(function(j){
  if(j.error){d.className='err';d.textContent=j.error;return}
  var err=appliquer(j),sd=sansDetail();d.className=err?'err':'ok';d.textContent=err?err:'✅ Cases remplies : vérifiez, puis touchez « Valider mes heures ».'+(j.debut&&j.fin?'':' Choisissez les heures qui manquent.')+(sd.length?' Écrivez aussi le détail de : '+sd.join(', ')+'.':'')+(j.plusieursJours?' Une fiche = un seul jour : celle-ci est pour le '+dateLong(j.date)+'. Faites ensuite une fiche pour chaque autre jour.':'');
 }).catch(function(){d.className='err';d.textContent='Pas de connexion : réessayez.'})}
$('#remplir').addEventListener('click',remplir);
$('#unePhrase').addEventListener('click',function(){$('#phraseBloc').hidden=false;this.hidden=true;if(D.clavier){$('#dire').hidden=true;$('#dmsg').className='ok';$('#dmsg').textContent='Touchez le micro 🎤 du clavier, dites vos heures, puis « ✨ Remplir les cases ».'}D.ouvrirClavier($('#phrase'))});
document.addEventListener('click',function(e){if(e.target.id!=='autreJour')return;if(G.dernierGuide){$('#msg').className='';$('#msg').textContent='';ouvrir();return}$('#msg').className='';$('#msg').textContent='';$('#dmsg').textContent='';$('#phrase').value='';$('#date').value=auj();delete $('#debut').dataset.touche;delete $('#fin').dataset.touche;videPlages();defaut();window.scrollTo({top:0,behavior:'smooth'})});
var rec2=null;
$('#dire').addEventListener('click',function(){var bt=this;
 if(rec2){rec2.stop();return}
 if(!SR){$('#dmsg').className='ok';$('#dmsg').textContent='Touchez le micro 🎤 du clavier, dites vos heures, puis « ✨ Remplir les cases ».';D.ouvrirClavier($('#phrase'));return}
 rec2=new SR();rec2.lang='fr-FR';rec2.interimResults=true;rec2.continuous=false;var fin='';
 rec2.onresult=function(ev){var t='';for(var i=0;i<ev.results.length;i++)t+=ev.results[i][0].transcript;$('#phrase').value=t;fin=t};
 rec2.onerror=function(ev){$('#dmsg').className='err';$('#dmsg').textContent=ev.error==='not-allowed'||ev.error==='service-not-allowed'?'Le micro est bloqué : autorisez-le, ou écrivez votre phrase.':'Je n’ai pas bien entendu : réessayez ou écrivez votre phrase.'};
 rec2.onend=function(){rec2=null;bt.classList.remove('on');bt.textContent='🎤 Dire mes heures en une phrase';if(fin.trim())remplir()};
 try{rec2.start();bt.classList.add('on');bt.textContent='■ J’écoute… touchez pour arrêter';$('#dmsg').className='';$('#dmsg').textContent=''}catch(e){rec2=null}});

/* ---------- Questions vocales une par une (Jean-Luc, 2026-12-06) : l'appli parle, écoute la réponse, passe à la suivante ;
   à la fin l'IA remplit la fiche, la personne relit et touche « Oui, enregistrer ». ---------- */
var Q=[
 {dit:'Commencez à remplir votre fiche. Une fiche, c’est un seul jour. Quel jour avez-vous fait vos heures de travail ?',q:'Quel jour avez-vous fait vos heures de travail ?',ex:'Un seul jour à la fois : ex. « hier », « samedi dernier ». Pour les autres jours, vous remplirez une autre fiche ensuite.',l:'Jour'},
 {dit:'À quelle heure avez-vous commencé, et à quelle heure avez-vous fini ?',q:'À quelle heure avez-vous commencé, et à quelle heure avez-vous fini ?',ex:'ex. « de 17 h à 2 h du matin »',l:'Horaires'},
 {dit:'Qu’avez-vous fait pendant vos heures de travail ?',q:'Qu’avez-vous fait pendant vos heures de travail ?',ex:'ex. « le service et le bar pour le mariage Dupont », « une discussion avec Stéphanie sur les menus de Noël »',l:'Travail effectué'},
 {dit:'Voulez-vous ajouter une observation ? Par exemple : j’ai travaillé sur un bateau. Sinon, dites non.',q:'Voulez-vous ajouter une observation ?',ex:'ex. « J’ai travaillé sur une péniche » : dites-la, touchez une case, ou dites « non ».',l:'Observation',obs:true}
];
var G={i:0,rep:['','','',''],rec:null,ouvert:false,voixFr:null,suite:null,veille:null};
/* iPhone/iPad (Jean-Luc, 2026-12-06) : un micro lancé tout seul juste après la voix de l'appli reste allumé mais n'entend rien ;
   on n'y écoute donc qu'après un appui sur « Répondre » (et la voix est coupée avant) */
var AIDE_CLAVIER='Rien ne s’écrit ? Touchez la case ci-dessus, puis le micro 🎤 du clavier pour dicter votre réponse, et « Suivant ».';
/* iPhone (2026-12-06, 2e essai) : même lancé par un appui, le micro du navigateur n'écrit rien depuis l'écran d'accueil ;
   on passe donc par la dictée du clavier : la case garde le curseur d'une question à l'autre, un appui sur 🎤 du clavier suffit */
if(D.clavier){$('#gecoute').hidden=false;$('#guide').classList.add('haut');$('#gmic').textContent='⌨️ Ouvrir le clavier pour dicter'}
function voix(){if(G.voixFr||!window.speechSynthesis)return G.voixFr;if(D.voixFemme){G.voixFr=D.voixFemme();return G.voixFr}var v=speechSynthesis.getVoices().filter(function(x){return /^fr/i.test(x.lang)});G.voixFr=v.filter(function(x){return /fr[-_]FR/i.test(x.lang)})[0]||v[0]||null;return G.voixFr}
/* iPhone (Jean-Luc, 2026-12-07 : « dès que l'hôtesse parle, ça coupe ») : quand la voix de l'appli démarre, l'iPhone arrête la dictée du clavier.
   Tant que le clavier est ouvert (dictée possible), l'hôtesse ne lit donc pas les questions : elles sont écrites, et « 🔊 Écouter la question » les lit à la demande. */
function clavierOuvert(){var a=document.activeElement;return !!(D.clavier&&!G.mains&&a&&(a.tagName==='TEXTAREA'||a.tagName==='INPUT'))}
function parler(t,cb,force){var fait=false,fin=function(){if(fait)return;fait=true;clearTimeout(to);cb&&cb()};
 if(!force&&clavierOuvert()){cb&&setTimeout(cb,0);return}
 /* micro resté sourd une fois : on ne lit plus les questions à voix haute (la voix de l'appli peut gêner le micro de l'iPhone) */
 if(G.muet||(!window.MGVoix&&(!window.speechSynthesis||!window.SpeechSynthesisUtterance))){cb&&setTimeout(cb,0);return}
 /* voix commune (public/js/voix.js) : voix de femme Google si la clé est posée, sinon celle du téléphone */
 if(window.MGVoix){var to=setTimeout(fin,4000+t.length*95);window.MGVoix.parler(t,fin);return}
 try{speechSynthesis.cancel();var u=new SpeechSynthesisUtterance(t);u.lang='fr-FR';var v=voix();if(v)u.voice=v;u.rate=1;u.onend=fin;u.onerror=fin;speechSynthesis.speak(u)}catch(e){fin()}
 var to=setTimeout(fin,1500+t.length*85)}
function stopEcoute(){clearTimeout(G.veille);if(G.rec){try{G.rec.abort()}catch(e){}G.rec=null}$('#gmic').classList.remove('on');$('#gmic').textContent=D.clavier?'⌨️ Ouvrir le clavier pour dicter':'🎤 Répondre'}
function gmsg(t,bad){var m=$('#gmsg');m.className=bad?'err':'g-ok';m.textContent=t||''}
function ecouter(){if(!G.ouvert)return;stopEcoute();
 if(!SR){gmsg(D.AIDE||'Touchez la case ci-dessus puis le micro 🎤 du clavier pour répondre, et « Suivant ».');D.ouvrirClavier($('#grep'));return}
 var r=new SR(),long=G.i>=2,base=long?$('#grep').value.trim():'';r.lang='fr-FR';r.interimResults=true;r.continuous=long;var dit='',i0=G.i;G.rec=r;
 r.onresult=function(ev){clearTimeout(G.veille);dit='';for(var k=0;k<ev.results.length;k++)dit+=ev.results[k][0].transcript;$('#grep').value=(base?base+' ':'')+dit.trim();majX()};
 r.onerror=function(ev){gmsg(ev.error==='not-allowed'||ev.error==='service-not-allowed'?'Le micro est bloqué : autorisez-le dans les réglages, ou tapez votre réponse puis « Suivant ».':ev.error==='no-speech'?'Je n’ai rien entendu : touchez « 🎤 Répondre » pour réessayer, ou tapez votre réponse.':'Je n’ai pas bien entendu : touchez « 🎤 Répondre », ou tapez votre réponse.',true)};
 r.onend=function(){clearTimeout(G.veille);if(G.rec===r)G.rec=null;$('#gmic').classList.remove('on');$('#gmic').textContent='🎤 Répondre';
  if(!dit.trim()&&G.ouvert&&G.i===i0&&!$('#gmsg').textContent)gmsg(AIDE_CLAVIER,true);
  if(dit.trim()&&G.ouvert&&G.i===i0&&long){gmsg('✅ Noté. Touchez « Suivant » quand vous avez tout dit (ou 🎤 pour compléter).');return}
  if(dit.trim()&&G.ouvert&&G.i===i0){gmsg('✅ Compris : « '+dit.trim()+' »');clearTimeout(G.suite);G.suite=setTimeout(function(){if(G.ouvert&&G.i===i0&&!G.rec)suivant()},1300)}};
 try{r.start();$('#gmic').classList.add('on');$('#gmic').textContent='■ J’écoute… touchez pour arrêter';gmsg('');
  /* 7 s sans rien entendre : on arrête et on propose la dictée du clavier */
  G.veille=setTimeout(function(){if(G.rec===r&&!dit.trim()){try{r.stop()}catch(e){}G.muet=true;gmsg(AIDE_CLAVIER,true)}},7000)}catch(e){G.rec=null;gmsg('Touchez « 🎤 Répondre » pour parler, ou tapez votre réponse.')}}
function poser(){clearTimeout(G.suite);stopEcoute();$('#gmic').classList.remove('pulse');var q=Q[G.i];$('#gpose').hidden=false;$('#grecap').hidden=true;
 $('#getape').textContent='Question '+(G.i+1)+' sur '+Q.length;$('#gq').textContent=q.q;$('#gex').textContent=q.ex;$('#gpuces').hidden=!q.obs;
 $('#grep').value=G.rep[G.i]||'';majX();$('#gprec').style.visibility=G.i?'visible':'hidden';$('#gsuiv').textContent=G.i===Q.length-1?'Terminer →':'Suivant →';gmsg('');
 Array.prototype.forEach.call(document.querySelectorAll('#gpuces .puce'),function(b){b.classList.toggle('on',!!b.dataset.obs&&$('#grep').value.indexOf(b.dataset.obs)>=0)});
 if(D.clavier&&!G.mains){gmsg(D.AIDE);D.ouvrirClavier($('#grep'))}
 /* 1re question : toujours lue (Jean-Luc, 2026-12-07) ; la dictée n'est pas encore lancée, rien à couper */
 parler(q.dit,function(){if(!G.ouvert||D.clavier||G.mains)return;ecouter()},G.i===0&&!G.relu);G.relu=true}
/* plusieurs jours dans la réponse au jour (« lundi et mardi », « du 3 au 5 », « tout le week-end ») */
var JRS='lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|hier|avant-hier|aujourd.hui';
function plusieursJours(v){var t=' '+v.toLowerCase()+' ',j=(t.match(new RegExp('('+JRS+')','g'))||[]).length;
 /* l'année (« le 1er mars 2026 ») n'est pas un 2e jour ; « 1er », « 2 mars », « 3/12 » = un nombre chacun ; les heures (« 17 h », « 9:30 ») ne comptent pas */
 var u=t.replace(/(19|20)[0-9][0-9](?![0-9])/g,' ').replace(/[0-9]{1,2} ?(h|heures?)(?![a-z])[0-9]*/g,' ').replace(/[0-9]{1,2}:[0-9]{2}/g,' ');
 var n=(u.match(/[0-9]{1,2}([/][0-9]{1,2})?/g)||[]).length;
 return j>1||n>1||/ du .+ au |week-?end|toute la semaine|plusieurs jours|tous les jours/.test(t)}
var UN_JOUR='Une fiche, c’est un seul jour. Dites seulement le premier jour : à la fin, touchez « Déclarer un autre jour » pour les suivants.';
function suivant(){clearTimeout(G.suite);stopEcoute();var v=$('#grep').value.trim();
 if(!v&&!Q[G.i].obs){gmsg('Répondez d’abord (à la voix ou en tapant), puis « Suivant ».',true);return}
 if(G.i===0&&plusieursJours(v)){$('#grep').value='';majX();gmsg(UN_JOUR+' (j’avais compris : « '+v+' »)',true);parler(UN_JOUR);if(D.clavier)D.ouvrirClavier($('#grep'));return}
 G.rep[G.i]=v;if(G.i<Q.length-1){G.i++;poser()}else finir()}
/* il manque le détail d'une tâche : on le demande, à écrire (ou à dire en mains libres) */
function gdetDe(t){return Array.prototype.filter.call(document.querySelectorAll('.gdet'),function(i){return i.dataset.det===t})[0]}
function demanderDetail(sd){var t='Donnez en quelques mots le détail de : '+sd[0]+'.';$('#gmsg2').className='err';$('#gmsg2').textContent=t;sd.forEach(function(x){gdetDe(x).classList.add('manque')});parler(t);if(!G.mains)gdetDe(sd[0]).focus()}
function finir(){if(window.MGVoix)MGVoix.stop();else if(window.speechSynthesis)speechSynthesis.cancel();if(document.activeElement)document.activeElement.blur();$('#gpose').hidden=true;$('#grecap').hidden=false;$('#gdl').innerHTML='<dd>✨ Je remplis votre fiche…</dd>';$('#gok').disabled=true;$('#gmsg2').textContent='';
 var obs=G.rep[3]&&!/^(non|non merci|rien|aucune?|pas d.observation|non pas d.observation)[.! ]*$/i.test(G.rep[3])?G.rep[3]:'';
 var texte='Jour : '+G.rep[0]+'\\nHoraires : '+G.rep[1]+'\\nTravail effectué : '+G.rep[2]+'\\nObservation : '+(obs||'aucune');
 lire(texte).then(function(j){
  if(j.error){$('#gdl').innerHTML='';$('#gmsg2').className='err';$('#gmsg2').textContent=j.error;parler(j.error);return}
  if(!obs)j.observation='';
  G.plusieurs=!!j.plusieursJours;
  var err=appliquer(j),P=lirePlages(),c=calcul(P),hok=j.plages&&j.plages.length&&j.plages.every(function(p){return p.debut&&p.fin});
  var T=cochees();if($('#autreChk').checked&&$('#autre').value.trim())T.push($('#autre').value.trim());
  /* travail non reconnu dans la liste : on garde ses mots tels quels (case « Client ou événement ») au lieu de lui faire répéter */
  if(!T.length&&G.rep[2].trim().length>2){var q0=$('#quoi').value.trim();$('#quoi').value=(q0&&G.rep[2].indexOf(q0)<0?q0+' — ':'')+G.rep[2].trim()}
  var libre=!T.length&&$('#quoi').value.trim().length>2;
  var manque=!hok?'Je n’ai pas compris les horaires.':!T.length&&!libre?'Je n’ai pas compris ce que vous avez fait.':err;
  var L=[['Jour',dateLong(j.date)],['Horaires',hok&&!c.err?hor({plages:P})+' · '+duree(c.mins)+(P.length>1?' au total':'')+(c.lend?' (jusqu’au lendemain)':''):'à choisir'],['Travail',T.join(', ')||(libre?$('#quoi').value.trim():'à cocher')]];
  if($('#quoi').value.trim()&&!libre)L.push(['Client ou événement',$('#quoi').value.trim()]);
  L.push(['Observation',$('#obs').value.trim()||'aucune']);
  /* le détail des tâches à préciser se complète ici même */
  var aDet=cochees().filter(detDe),sd=sansDetail();
  $('#gdl').innerHTML=L.map(function(x){return '<dt>'+x[0]+'</dt><dd>'+esc(x[1])+'</dd>'+(x[0]!=='Travail'?'':aDet.map(function(t){return '<dt>Détail : '+esc(t)+'</dt><dd><input class="gdet" data-det="'+esc(t)+'" maxlength="300" autocomplete="off" aria-label="Détail : '+esc(t)+'" placeholder="'+esc(PREC[t])+'" value="'+esc(detDe(t).value)+'"></dd>'}).join(''))}).join('');
  Array.prototype.forEach.call(document.querySelectorAll('.gdet'),function(i){i.addEventListener('input',function(){detDe(i.dataset.det).value=i.value})});
  $('#gok').disabled=!!manque;$('#gmsg2').className=manque||G.plusieurs?'err':'';$('#gmsg2').textContent=manque?manque+' Touchez « Corriger sur la fiche » ou « Recommencer les questions ».':G.plusieurs?'Vous avez cité plusieurs jours : cette fiche est pour le '+dateLong(j.date)+'. Après l’enregistrement, touchez « Déclarer un autre jour » pour les suivants.':'';
  if(!manque&&sd.length){demanderDetail(sd);return}
  parler(manque?manque+' Corrigez sur la fiche, ou recommencez les questions.':'Voici votre fiche. '+dateLong(j.date)+', '+P.map(function(p){return 'de '+hDit(p.debut)+' à '+hDit(p.fin)}).join(', puis ')+', soit '+(P.length>1?'au total ':'')+duree(c.mins).replace(' h ',' heures ').replace(/ h$/,' heures')+'. '+(T.length?'Travail : '+T.join(', ')+'. ':libre?'Travail : '+$('#quoi').value.trim()+'. ':'')+($('#obs').value.trim()?'Observation : '+$('#obs').value.trim()+' ':'')+(G.mains?'Si tout est juste, dites valider.':'Si tout est juste, touchez Oui, enregistrer.'));
 }).catch(function(){$('#gdl').innerHTML='';$('#gmsg2').className='err';$('#gmsg2').textContent='Pas de connexion : réessayez.'})}
/* iPhone (Jean-Luc, 2026-12-07 : « elle me demande quel jour, je réponds, il ne se passe rien ») : la dictée du clavier demande de toucher 🎤 à chaque fois.
   Quand l'écoute Google est branchée, l'appli écoute donc toute seule dès l'ouverture (mains libres) et passe aux questions suivantes d'elle-même. */
G.ecouteOk=false;if(window.MGEcoute)MGEcoute.dispo().then(function(ok){G.ecouteOk=!!ok;$('#gmains').hidden=!ok});
function ouvrir(){G.relu=false;G.i=0;G.rep=['','','',''];G.ouvert=true;$('#guide').hidden=false;document.body.classList.add('fige');voix();
 if(G.ecouteOk&&D.clavier&&!G.mains){mainsDemarrer(false)}
 poser();$('#gmains').hidden=!G.ecouteOk}
/* mains libres (public/js/ecoute.js, Google) : le micro reste ouvert, « question suivante » passe à la suite, « valider » enregistre */
G.mains=false;
function mainsEtat(e,m){if(e==='entend'||e==='ecrit')clearTimeout(G.suite);var T={pause:'⏸ En pause. ',ecoute:'🟢 Je vous écoute…',entend:'🎙️ Je vous entends…',ecrit:'✍️ J’écris…',parle:'🔊 Je parle…',erreur:'⚠️ ',arret:''},el=$('#gmainsEtat');el.hidden=!G.mains&&e!=='erreur';el.textContent=(T[e]||'')+(m||'');el.classList.toggle('pause',e==='pause');if(e==='arret'&&G.mains){G.mains=false;majMains()}}
function majMains(){var b=$('#gmains');b.textContent=G.mains?'⏹ Arrêter les mains libres':'🗣️ Mains libres : répondre sans toucher l’écran';b.classList.toggle('on',G.mains);$('#gmainsAide').hidden=!G.mains;if(window.MGEcoute)$('#gmainsAide').textContent='Répondez simplement à voix haute : je passe toute seule à la question suivante. À la fin, dites « '+MGEcoute.motDe('valider')+' ». Pour finir : « '+MGEcoute.motDe('arret')+' ».';$('#gmic').hidden=G.mains}
$('#gmainsEtat').addEventListener('click',function(){if(window.MGEcoute&&MGEcoute.enPause){if(window.MGVoix)MGVoix.debloquer();MGEcoute.reprendre()}});
function mainsStop(){var a=G.mains;G.mains=false;if(a&&window.MGEcoute)MGEcoute.arreter();majMains();$('#gmainsEtat').hidden=true}
function mainsTexte(t){if(!G.ouvert||!G.mains)return;var c=MGEcoute.commande(t),r=c.reste;
 if(c.cmd==='arret'){mainsStop();parler('D’accord, j’arrête d’écouter.');return}
 if(!$('#grecap').hidden){if(c.cmd==='valider'||/^(oui|ok|d.accord)/i.test(r)){if(!$('#gok').disabled)$('#gok').click();return}if(c.cmd==='annuler'){$('#grecom').click();return}
  var sd=sansDetail();if(sd.length&&!$('#gok').disabled&&t.trim().length>2){var gi=gdetDe(sd[0]);gi.value=t.trim();gi.classList.remove('manque');detDe(sd[0]).value=t.trim();sd=sansDetail();if(sd.length)demanderDetail(sd);else{$('#gmsg2').className='g-ok';$('#gmsg2').textContent='✅ Détail noté.';parler('C’est noté. Si tout est juste, dites valider.')}}return}
 if(c.cmd&&c.cmd!=='suivant'&&r.split(' ').filter(Boolean).length>1){c={cmd:'',reste:t}}
 if(c.cmd==='precedent'){$('#gprec').click();return}
 if(c.cmd==='annuler'){$('#grep').value='';majX();gmsg('J’ai effacé : redites votre réponse.');return}
 var v=($('#grep').value+' '+(c.cmd?r:t)).replace(/\\s+/g,' ').trim();$('#grep').value=v;majX();
 if(c.cmd==='suivant'||c.cmd==='valider'){suivant();return}
 /* pas besoin de dire « question suivante » : après un court silence, on passe tout seul (plus long pour le travail et l'observation) */
 var court=G.i<2||(G.i===3&&/^(non|rien|aucune?|pas d.observation)[.! ]*$/i.test(v)),i0=G.i;gmsg('✅ Noté : « '+v+' ». '+(court?'Je passe à la suite…':'Continuez si besoin : je passe à la suite dans quelques secondes.'));
 clearTimeout(G.suite);G.suite=setTimeout(function(){if(G.ouvert&&G.mains&&G.i===i0&&$('#grecap').hidden)suivant()},court?1500:4000)}
function mainsDemarrer(relire){if(window.MGVoix)MGVoix.debloquer();stopEcoute();G.mains=true;majMains();if(document.activeElement)document.activeElement.blur();
 return MGEcoute.demarrer({texte:mainsTexte,etat:mainsEtat,silence:1800}).then(function(ok){if(!ok){G.mains=false;majMains();if(G.ouvert&&D.clavier)gmsg(D.AIDE);return}if(relire)parler($('#grecap').hidden?Q[G.i].dit:'Je vous écoute.')})}
$('#gmains').addEventListener('click',function(){if(G.mains){mainsStop();if(G.ouvert&&D.clavier){gmsg(D.AIDE);D.ouvrirClavier($('#grep'))}return}mainsDemarrer(true)});
function fermer(){mainsStop();G.ouvert=false;clearTimeout(G.suite);stopEcoute();if(window.MGVoix)MGVoix.stop();else if(window.speechSynthesis)speechSynthesis.cancel();$('#guide').hidden=true;document.body.classList.remove('fige')}
$('#guideGo').addEventListener('click',ouvrir);
$('#gquit').addEventListener('click',fermer);
$('#gmic').addEventListener('click',function(){$('#gmic').classList.remove('pulse');if(G.rec){G.rec.stop();return}clearTimeout(G.suite);if(window.MGVoix)MGVoix.stop();else if(window.speechSynthesis)speechSynthesis.cancel();ecouter()});
$('#gsuiv').addEventListener('click',suivant);
$('#gecoute').addEventListener('click',function(){if(document.activeElement)document.activeElement.blur();parler(Q[G.i].dit,function(){gmsg('Touchez la case, puis le micro 🎤 du clavier pour répondre.')},true)});
$('#gprec').addEventListener('click',function(){clearTimeout(G.suite);stopEcoute();G.rep[G.i]=$('#grep').value.trim();if(G.i){G.i--;poser()}});
function majX(){$('#grepX').hidden=!$('#grep').value}
$('#grepX').addEventListener('click',function(){clearTimeout(G.suite);stopEcoute();$('#grep').value='';G.rep[G.i]='';majX();gmsg('C’est effacé : redites votre réponse.');Array.prototype.forEach.call(document.querySelectorAll('#gpuces .puce'),function(b){b.classList.remove('on')});if(D.clavier||!G.mains)D.ouvrirClavier($('#grep'))});
$('#grep').addEventListener('input',function(){majX();clearTimeout(G.suite);if(!G.mains){if(window.MGVoix)MGVoix.stop();else if(window.speechSynthesis)speechSynthesis.cancel()}if(this.value.trim())gmsg('')});
/* touche « Suivant » / Entrée du clavier = question suivante */
$('#grep').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();suivant()}});
Array.prototype.forEach.call(document.querySelectorAll('#gpuces .puce'),function(b){b.addEventListener('click',function(){clearTimeout(G.suite);stopEcoute();if(!b.dataset.obs){$('#grep').value='';G.rep[G.i]='';finir();return}basculeObs($('#grep'),b.dataset.obs);majX();b.classList.toggle('on',$('#grep').value.indexOf(b.dataset.obs)>=0)})});
$('#gok').addEventListener('click',function(){var sd=sansDetail();if(sd.length){demanderDetail(sd);return}parGuide=true;fermer();envoyer()});
$('#gcorr').addEventListener('click',function(){fermer();$('#date').scrollIntoView({behavior:'smooth',block:'center'});$('#dmsg').className='ok';$('#dmsg').textContent='✅ Fiche remplie : corrigez ce qu’il faut, puis touchez « Valider mes heures ».'});
$('#grecom').addEventListener('click',function(){G.i=0;G.rep=['','','',''];poser()});
if(window.speechSynthesis&&speechSynthesis.addEventListener)speechSynthesis.addEventListener('voiceschanged',function(){G.voixFr=null;voix()});
/* ---------- Récapitulatif détaillé : période, détail, PDF, Excel, envoi par e-mail ou SMS (Jean-Luc, 2026-12-06) ---------- */
function ymd(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function periode(k){var t=new Date();t.setHours(12,0,0,0);var j=(t.getDay()+6)%7,a,b;
 if(k==='sem'){a=new Date(t);a.setDate(t.getDate()-j);b=t}
 else if(k==='semP'){a=new Date(t);a.setDate(t.getDate()-j-7);b=new Date(a);b.setDate(a.getDate()+6)}
 else if(k==='moisP'){a=new Date(t.getFullYear(),t.getMonth()-1,1,12);b=new Date(t.getFullYear(),t.getMonth(),0,12)}
 else if(k==='choix'){return[$('#rdu').value,$('#rau').value]}
 else{a=new Date(t.getFullYear(),t.getMonth(),1,12);b=t}
 return[ymd(a),ymd(b)]}
var R={du:'',au:''};
$('#rdu').value=ymd(new Date(new Date().getFullYear(),new Date().getMonth(),1));$('#rau').value=auj();$('#rau').max=auj();
$('#rper').addEventListener('change',function(){$('#rdates').hidden=this.value!=='choix';$('#rdet').innerHTML='';if(this.value!=='choix')voirRecap()});
function qs(){return '?du='+R.du+'&au='+R.au}
function voirRecap(){var p=periode($('#rper').value),d=$('#rdet');
 if(!p[0]||!p[1]||p[0]>p[1]){d.innerHTML='<p class="err">Choisissez la date de début et la date de fin.</p>';return}
 R.du=p[0];R.au=p[1];d.innerHTML='<p>Chargement…</p>';
 fetch(API+'/recap'+qs(),{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){
  if(j.error){d.innerHTML='<p class="err">'+esc(j.error)+'</p>';return}
  var fr=function(x){return x.split('-').reverse().join('/')};
  d.innerHTML='<p class="rres">Du '+fr(j.du)+' au '+fr(j.au)+' : '+j.nb+' fiche'+(j.nb>1?'s':'')+', '+j.jours+' jour'+(j.jours>1?'s':'')+' · '+duree(j.minutes)+'</p>'
   +(j.liste.length?'<ul class="rdet-l">'+j.liste.map(function(x){return '<li><div><b>'+dateLong(x.date)+'</b><br>'+hor(x)+' · <b class="dur">'+duree(x.minutes)+'</b><p>'+esc(x.quoi)+'</p>'+(x.observation?'<p class="obs-l">📝 '+esc(x.observation)+'</p>':'')+'</div></li>'}).join('')+'</ul>':'<p>Aucune fiche sur cette période.</p>')
   +'<div class="ract"><a href="'+API+'/recap/page'+qs()+'" target="_blank" rel="noopener">🖨 PDF / Imprimer</a><a href="'+API+'/recap.xlsx'+qs()+'">⬇️ Excel</a><button type="button" data-canal="email">✉️ Par e-mail</button><button type="button" data-canal="sms">💬 Par SMS</button></div>'
   +'<div id="renvoi" hidden><label for="rdest" id="rlab"></label><input id="rdest"><button type="button" class="go" id="renv">Envoyer le récapitulatif</button><div id="rmsg" aria-live="polite"></div></div>';
 }).catch(function(){d.innerHTML='<p class="err">Pas de connexion : réessayez.</p>'})}
$('#rvoir').addEventListener('click',voirRecap);
var canal='';
document.addEventListener('click',function(e){
 if(e.target.id==='voirRecap'){$('#recapCarte').scrollIntoView({behavior:'smooth'});voirRecap();return}
 var b=e.target.closest('[data-canal]');if(b){canal=b.dataset.canal;Array.prototype.forEach.call(document.querySelectorAll('[data-canal]'),function(x){x.classList.toggle('on',x===b)});
  var i=$('#rdest');$('#renvoi').hidden=false;$('#rmsg').textContent='';$('#rlab').textContent=canal==='sms'?'Numéro de portable du destinataire':'Adresse e-mail du destinataire';
  i.type=canal==='sms'?'tel':'email';i.placeholder=canal==='sms'?'06 12 34 56 78':'prenom.nom@exemple.fr';try{i.value=localStorage.getItem('mg_hs_'+canal)||''}catch(x){i.value=''}i.focus();return}
 if(e.target.id==='renv'){var v=$('#rdest').value.trim(),m=$('#rmsg'),bt=e.target;if(!v){m.className='err';m.textContent=canal==='sms'?'Écrivez le numéro.':'Écrivez l’adresse e-mail.';return}
  bt.disabled=true;m.className='';m.textContent='Envoi…';
  fetch(API+'/recap/envoyer',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify({du:R.du,au:R.au,canal:canal,dest:v})}).then(function(r){return r.json()}).then(function(j){
   if(j.error){m.className='err';m.textContent=j.error}else{try{localStorage.setItem('mg_hs_'+canal,v)}catch(x){}m.className='ok';m.textContent=j.live?(canal==='sms'?'✅ SMS envoyé : il contient un lien vers le détail.':'✅ E-mail envoyé, avec le fichier Excel joint.'):'Mode essai : l’envoi est noté dans le back-office, rien n’est parti.'}
  }).catch(function(){m.className='err';m.textContent='Pas de connexion : réessayez.'}).then(function(){bt.disabled=false})}
});
charger();
})();
</script></body></html>`;
}

module.exports = { horairesTxt, plagesDe, quoiDe, promptDictee, lireReponse, verifier, totaux, duree, chevauche, routes, pageMobile, pageRecap };
