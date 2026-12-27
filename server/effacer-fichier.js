'use strict';
/*
 * « 🗑 Effacer depuis un fichier Excel » (Jean-Luc, 2026-12-27) : effacer du fichier client les contacts d'une liste (Excel / CSV).
 *  - contact sans dossier : effacé (copie de secours gardée JOURS_COPIE jours, bouton « Remettre », puis détruite pour de bon) ;
 *  - contact avec un devis signé, une commande ou une facture : GARDÉ et marqué « ne plus rien envoyer » (champ `aucunEnvoi`) ;
 *  - contact avec seulement une demande ou un devis non signé : laissé tel quel, sauf si on coche « ne plus rien leur envoyer ».
 * On rapproche par l'adresse e-mail exacte. Une ligne sans e-mail n'est jamais effacée d'office (homonymes) : les fiches du même nom
 * sont proposées, à cocher une par une.
 *
 * `aucunEnvoi` est plus fort que « Ne pas contacter » : creerBlocage() entoure Brevo, donc TOUT e-mail ou SMS vers cette adresse ou ce
 * portable est refusé, automatique ou cliqué par un commercial, sauf les alertes de l'équipe. Il se retire en décochant
 * « ⛔ NE PAS CONTACTER » sur la fiche.
 */
const crypto = require('crypto');
const { lireTableau } = require('./tableur');
const { proposer } = require('./import-clients');

const COLL = '_aucunEnvoi', JOURS_COPIE = 7;
const MESSAGE = 'Ce client est marqué « ne plus rien envoyer » (fiche client, case ⛔ NE PAS CONTACTER).';
const mail = x => String(x || '').trim().toLowerCase();
const tel9 = x => { const d = String(x || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
const nomCle = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ');
const sha = x => crypto.createHash('sha256').update(x).digest('hex');
const cleMail = x => COLL + '/e_' + sha(mail(x)), cleTel = x => COLL + '/t_' + sha(tel9(x));
const clesDe = c => [mail(c.email) && cleMail(c.email), ...[c.telE164, c.tel, c.telAutre].map(t => tel9(t) && cleTel(t))].filter(Boolean);

/* ---------- blocage de tous les envois ---------- */
async function poser(store, id, c) { for (const k of new Set(clesDe(c))) await store.set(k, { clientId: id, at: new Date().toISOString() }); }
async function retirer(store, id) { for (const x of await store.list(COLL)) if (x.data?.clientId === id) await store.delete(COLL + '/' + x.id); }

/* fiche enregistrée au back-office : la marque suit l'adresse et le téléphone, et s'enlève avec « Ne pas contacter » */
async function suivreFiche(store, id, data, before) {
  if (!before?.aucunEnvoi) { delete data.aucunEnvoi; return; }
  await retirer(store, id);
  if (data.nePasContacter === false) { delete data.aucunEnvoi; return; }
  data.aucunEnvoi = before.aucunEnvoi;
  await poser(store, id, data);
}

function creerBlocage({ brevo, store, log = console }) {
  const refuse = kind => { log.warn?.(`[aucun envoi] ${kind} refusé : client marqué « ne plus rien envoyer »`); return { error: MESSAGE, bloque: true }; };
  const bloqueMail = async a => !!mail(a) && !!(await store.get(cleMail(a))) && !(await store.get('_useremail/' + sha(mail(a)))); /* un membre de l'équipe reçoit toujours ses messages */
  return {
    ...brevo,
    sendEmail: async (a = {}) => {
      if (a.equipe) return brevo.sendEmail(a);
      if (await bloqueMail(a.to)) return refuse('e-mail');
      if (Array.isArray(a.cc) && a.cc.length) { const cc = []; for (const x of a.cc) if (!(await bloqueMail(x))) cc.push(x); a = { ...a, cc }; }
      return brevo.sendEmail(a);
    },
    sendSms: async (a = {}) => (!a.equipe && tel9(a.to) && (await store.get(cleTel(a.to))) ? refuse('SMS') : brevo.sendSms(a)),
  };
}

/* ---------- lecture du fichier ---------- */
function lireListe(buf, nom) {
  const L = lireTableau(buf, nom);
  if (L.length < 2) throw new Error('Le fichier ne contient aucun contact (la première ligne doit contenir les titres des colonnes).');
  const cols = proposer(L[0].map(x => String(x || ''))), i = k => cols.indexOf(k);
  const g = (l, k) => (i(k) < 0 ? '' : String(l[i(k)] ?? '').trim());
  if (i('email') < 0 && i('nomFamille') < 0 && i('nom') < 0) throw new Error('Aucune colonne « Adresse e-mail » ou « Nom » trouvée dans la première ligne du fichier.');
  const vus = new Set(), out = [];
  for (const l of L.slice(1)) {
    const email = mail(g(l, 'email')), n = [g(l, 'prenom'), g(l, 'nomFamille')].filter(x => x && x !== '-').join(' ') || g(l, 'nom');
    if (!email && !n) continue;
    const k = email || 'n:' + nomCle(n);
    if (vus.has(k)) continue;
    vus.add(k); out.push({ email, nom: n });
  }
  return out;
}

/* ---------- classement (fonction pure, testée) ---------- */
function classer(liste, d) {
  const parMail = new Map(), parNom = new Map(), signes = new Map(), encours = new Map();
  const range = (m, k, v) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  for (const c of d.clients) { if (c.supprime) continue; range(parMail, mail(c.email), c); range(parNom, nomCle(c.nom || [c.prenom, c.nomFamille].filter(Boolean).join(' ')), c); }
  const demDe = new Map(d.demandes.map(x => [x.id, x]));
  /* un dossier compte par la fiche client ET par l'adresse e-mail écrite dessus */
  const noter = (m, raison, x, ...mails) => { range(m, x.clientId && 'c:' + x.clientId, raison); for (const e of mails) range(m, mail(e) && 'e:' + mail(e), raison); };
  const facDevis = new Set(d.factures.map(f => f.devisId).filter(Boolean));
  for (const v of d.devis) {
    const dem = demDe.get(v.demandeId);
    noter(v.statut === 'accepte' || v.signature || facDevis.has(v.id) ? signes : encours, v.statut === 'accepte' || v.signature || facDevis.has(v.id) ? 'devis signé' : 'devis non signé', v, dem?.contact?.email);
  }
  for (const f of d.factures) noter(signes, 'facture', f, demDe.get(f.demandeId)?.contact?.email);
  for (const f of d.facturesTl) noter(signes, 'facture (ancien CRM)', f);
  for (const a of d.affaires) noter(a.statut === 'gagnee' ? signes : encours, a.statut === 'gagnee' ? 'commande signée (ancien CRM)' : 'affaire (ancien CRM)', a);
  for (const a of d.avisTl) noter(signes, 'prestation signée (Teamleader)', a, a.email);
  for (const x of d.demandes) noter(['accord', 'reserve', 'termine'].includes(x.statut) ? signes : encours, ['accord', 'reserve', 'termine'].includes(x.statut) ? 'commande validée' : 'demande', x, x.contact?.email);
  for (const r of d.rdv) noter(encours, 'rendez-vous', r);
  for (const c of d.clients) if (c.enCompte) range(encours, 'c:' + c.id, 'client en compte');
  const raisons = (m, fiches, email) => [...new Set([...fiches.flatMap(c => [...(m.get('c:' + c.id) || [])]), ...(email ? m.get('e:' + email) || [] : [])])];
  const R = { libres: [], signes: [], encours: [], absents: [], sansEmail: [] };
  const fiche = (c, l) => ({ id: c.id, nom: c.nom || '', email: c.email || '', tel: c.tel || '', societe: c.societe || '', nomFichier: l.nom });
  const ranger = (fiches, l) => {
    const s = raisons(signes, fiches, l.email), e = raisons(encours, fiches, l.email);
    return { ou: s.length ? 'signes' : e.length ? 'encours' : 'libres', raisons: s.length ? s : e };
  };
  for (const l of liste) {
    if (!l.email) {
      R.sansEmail.push({ nom: l.nom, fiches: [...(parNom.get(nomCle(l.nom)) || [])].slice(0, 20).map(c => ({ ...fiche(c, l), ...ranger([c], { email: mail(c.email) }) })) });
      continue;
    }
    const fiches = [...(parMail.get(l.email) || [])];
    if (!fiches.length) { R.absents.push(l); continue; }
    const r = ranger(fiches, l);
    for (const c of fiches) R[r.ou].push({ ...fiche(c, l), raisons: r.raisons, dejaMarque: !!c.aucunEnvoi });
  }
  return R;
}

function creer({ store, log = console, rid, apres = () => {} }) {
  const sessions = new Map();
  const donnees = async () => Object.fromEntries(await Promise.all(['clients', 'demandes', 'devis', 'factures', 'facturesTl', 'affaires', 'avisTl', 'rdv'].map(async c => [c, (await store.list(c)).filter(x => x.data).map(x => ({ ...x.data, id: x.id }))])));

  async function marquer(id, par) {
    const c = await store.get('clients/' + id);
    if (!c) return false;
    const now = new Date().toISOString(), ds = c.desinscrit || {};
    const n = { ...c, nePasContacter: true, aucunEnvoi: c.aucunEnvoi || { le: now, par }, desinscrit: { ...ds, email: true, sms: true, le: ds.le || now, leEmail: ds.leEmail || now, leSms: ds.leSms || now } };
    await poser(store, id, n); /* le blocage d'abord : jamais une fiche marquée sans lui */
    await store.set('clients/' + id, n);
    return true;
  }

  async function executer(S, { noms = [], marquerEncours = false }, par) {
    /* on reclasse au moment d'agir : un devis signé entre l'aperçu et le clic est respecté */
    const R = classer(S.liste, await donnees());
    const vus = new Set(S.R.libres.map(x => x.id)), coches = new Set(noms.map(String));
    const parNom = R.sansEmail.flatMap(x => x.fiches).filter(x => coches.has(x.id));
    const effacer = [...R.libres.filter(x => vus.has(x.id)), ...parNom.filter(x => x.ou === 'libres')];
    const garder = [...R.signes, ...parNom.filter(x => x.ou === 'signes'), ...(marquerEncours ? [...R.encours, ...parNom.filter(x => x.ou === 'encours')] : [])];
    let marques = 0, effaces = 0;
    for (const id of new Set(garder.map(x => x.id))) if (await marquer(id, par)) marques++;
    const now = Date.now(), lot = 'eff_' + new Date(now).toISOString().slice(0, 10).replace(/-/g, '') + '_' + rid(5).replace(/[^A-Za-z0-9]/g, 'x');
    const doc = nb => ({ id: lot, at: new Date(now).toISOString(), par, nb, statut: 'effacé', fichier: S.fichier, purgeLe: new Date(now + JOURS_COPIE * 864e5).toISOString() });
    const ids = [...new Set(effacer.map(x => x.id))], mails = new Set();
    if (ids.length) await store.set('_effacements/' + lot, doc(ids.length));
    for (const id of ids) {
      const c = await store.get('clients/' + id);
      if (!c) continue;
      await store.set('_effacements/' + lot + '/' + id, { id, data: c });
      await store.delete('clients/' + id);
      if (c.email) { mails.add(mail(c.email)); const k = '_clientemail/' + sha(mail(c.email)), ix = await store.get(k); if (ix?.id === id) await store.delete(k); }
      effaces++;
    }
    /* sélections abandonnées de ces personnes : plus de rappel automatique */
    if (mails.size) for (const { id, data: p } of await store.list('paniers')) if (p && p.statut !== 'stop' && mails.has(mail(p.contact?.email))) await store.set('paniers/' + id, { ...p, statut: 'stop', stopEmail: true, stopSms: true, stopLe: new Date().toISOString() });
    if (ids.length) await store.set('_effacements/' + lot, doc(effaces));
    apres();
    await store.flush?.();
    return { ok: true, lot: effaces ? lot : null, effaces, marques, laisses: marquerEncours ? 0 : R.encours.length, jours: JOURS_COPIE };
  }

  /* copies de secours arrivées à terme : détruites pour de bon */
  async function purger(now = Date.now()) {
    let n = 0;
    for (const { id, data: d } of await store.list('_effacements')) {
      if (d?.statut !== 'effacé' || !d.purgeLe || Date.parse(d.purgeLe) > now) continue;
      for (const x of await store.list('_effacements/' + id)) { await store.delete('_effacements/' + id + '/' + x.id); n++; }
      await store.set('_effacements/' + id, { ...d, statut: 'détruit', detruitLe: new Date(now).toISOString() });
    }
    if (n) log.info?.(`[contacts effacés] ${n} copie(s) de secours détruite(s)`);
    return n;
  }

  function routes(A, { sameSite, droit, wrap, audit, upload, json }) {
    A.post('/actions/effacer-fichier', sameSite, droit, upload.single('fichier'), wrap(async (req, res) => {
      if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
      let liste; try { liste = lireListe(req.file.buffer, req.file.originalname); } catch (e) { return res.status(400).json({ error: e.message }); }
      if (liste.length > 20000) return res.status(400).json({ error: 'Plus de 20 000 contacts : coupez le fichier en plusieurs morceaux.' });
      const R = classer(liste, await donnees()), tok = rid(12);
      for (const [k, s] of sessions) if (Date.now() - s.at > 3 * 3600e3) sessions.delete(k);
      sessions.set(tok, { liste, R, at: Date.now(), uid: req.ctx.uid, fichier: String(req.file.originalname || '').slice(0, 120) });
      res.json({ tok, total: liste.length, ...R });
    }));
    A.post('/actions/effacer-fichier/executer', sameSite, droit, json, wrap(async (req, res) => {
      const tok = String(req.body?.tok || ''), S = sessions.get(tok);
      if (!S || S.uid !== req.ctx.uid) return res.status(410).json({ error: 'Le fichier n’est plus en mémoire : déposez-le à nouveau.' });
      sessions.delete(tok); /* un seul passage, même sur un double clic */
      const r = await executer(S, { noms: Array.isArray(req.body.noms) ? req.body.noms : [], marquerEncours: req.body.marquerEncours === true }, req.ctx.name || req.ctx.email || '');
      audit(req.ctx, 'contacts effacés (fichier)', '_effacements/' + (r.lot || ''), `${r.effaces} effacé(s), ${r.marques} marqué(s) « ne plus rien envoyer »`);
      res.json(r);
    }));
  }
  return { routes, purger, marquer, executer };
}

module.exports = { creer, creerBlocage, suivreFiche, classer, lireListe, MESSAGE, JOURS_COPIE };
