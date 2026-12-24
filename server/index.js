'use strict';
/*
 * Serveur Magnolia Traiteur : site vitrine + boutique + espace client + back-office.
 * Même pile que JEPRIVATIZ : Node.js/Express, MySQL chez Hostinger (fichier JSON en local), Brevo.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
/* définition sous le prix du « Stand pour bar à cocktails » (Jean-Luc, 2026-11-30) */
const STAND_BAR_DESC = 'Tout le matériel nécessaire pour monter un bar à cocktails à la hauteur de vos envies, pour le plaisir de vos invités : une table avec son nappage, des verres, une vasque, la décoration, ainsi qu’une planche, des couteaux et un shaker pour préparer les cocktails.';
const { createStore } = require('./store');
const { createBrevo, isEmail, normPhone } = require('./brevo');
const EAV = require('./envois-a-valider');
const DIAG = require('./diagnostic');
const { createCatalogue } = require('./catalogue');
const { seed, importerAvisAncienSite, initSousRubriques } = require('./seed');
const views = require('./views');
const PSITE = require('./pages-site');
const LREMP = require('./lieu-remplace');
const LSIM = require('./lieux-similaires');
const PCOMP = require('./peniches-complement'); /* petites péniches (Nicolas, Sèvres) en complément d'une demande de péniche */
const OTS = require('./offre-traiteur-salle'); /* « Besoin d'un traiteur ? −10 % » dans l'e-mail du lieu 1001/ABC Salles (Jean-Luc 2026-12-17) */
const DSEP = require('./devis-separes'); /* 1001 Salles / ABC Salles : devis lieu + devis traiteur séparés */
const LOPP = require('./lieux-opportunite'); /* lieux en haut des cartes d'opportunités */
const PB = require('./petit-budget'); /* petit budget 1001 Salles / ABC Salles → 2 devis indicatifs premiers prix + traiteur */ /* lieu fermé → lieu de remplacement (Champs-Élysées → Loft de Tito) */
const BROCHURE = require('./brochure');
const DELAI = require('./regles-traiteur');
const QRM = require('./qr-memoire');
const { preparerAlerte } = require('./relances');
const ARCH_DATES = require('./archive-dates');
const MRL = require('./mail-relance');
const SIG = require('./signature');
const STATS = require('./statistiques');
const OPV = require('./opps-validees');
const ANC = require('./anciens');
const PROMOS = require('./promos');
const BONSM = require('./bons-achat');
/* sections automatiques des devis (Jean-Luc, 2026-12-08) : fichier partagé avec le back-office */
const SECTIONS = require('../public/js/devis-sections.js');
const devisModifiable = d => !['accepte', 'signe', 'refuse', 'annule'].includes(d.statut) && !d.signature && !d.factureId && !d.facture;
const STRICT = require('./demande-stricte');
const FCHOIX = require('./formule-choix');
const { lignesVendues, estLivraison, verrouLivraison, verrouPersonnel, marquerPersonnel, raisonsDevisManuel, regleAcompte, totaux, controleMarge, prochainNumero, lignesDepuisDemande, estimerLigne, choixDepuisNote, totalSupplements } = require('./devis');
const CMDP = require('./commande-plateaux');
const PAY = require('./paiement-devis');
const PC = require('./paiement-carte');
const P4 = require('./paiement-4fois');
const SL = require('./stock-lien');
const { rid, sha, esc, euros, limiter, dateFr, slugify, nomPropre, prenomDe, dateNaissance, titreTexte, pourRecherche, sansEspaces, motsRecherche, motTrouve, qteUnite } = require('./util');
const LIVR = require('../public/js/livraison-paliers');
const ACHATS = require('./achats');
const { creerImportClients, normTel, departementDe } = require('./import-clients');
const IA = require('./ia');
const CONSO = require('./ia-conso');
const HORAIRES = require('./barbara-horaires');
const SEO = require('./seo');
const TXT = require('./textes');
const DIF = require('./diffusion');
const PROFIL = require('./profil-contact');
const LC = require('./livraison-client');
const FAC = require('./factures');
const { creerEntreprises } = require('./entreprises');
const { creerSiren } = require('./siren');
const DR = require('./droits');
const REM = require('./remuneration');
const SRC = require('./sources');
const CHL = require('./conversions-hors-ligne');
const HIST = require('./historique');
const HSUP = require('./heures-sup');
const { creerRemarketing } = require('./remarketing');
const { creerRelanceAnniv } = require('./relance-anniv');
const TAR = require('./tarifs');
const BLOG = require('./blog');
const BLOGV = require('./blog-pages');
const ROUT = require('./routage-alertes');
const GA = require('./gestion-alertes');

const ROOT = path.join(__dirname, '..');
const DISQUE = require('./disque');
const PUBLIC = path.join(ROOT, 'public');

function loadDotEnv(file = path.join(ROOT, '.env')) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch { /* variables fournies par l'hébergeur */ }
}

const COLLECTIONS = ['produits', 'rubriques', 'lieux', 'avis', 'demandes', 'clients', 'devis', 'factures', 'rdv', 'modeles', 'pages'];
const PIPELINE = ['demande', 'devis_envoye', 'relance', 'discussion', 'accord', 'reserve', 'refuse', 'termine'];

/* « /ancienne-page /nouvelle-page » par ligne ; une ancienne adresse finissant par * couvre tout ce qui commence pareil */
function redirectionPour(texte, chemin) {
  const p = decodeURIComponent(chemin).replace(/\/+$/, '') || '/';
  for (const ligne of String(texte || '').split('\n')) {
    const [de, vers] = ligne.trim().split(/\s+/);
    if (!de || !vers || !de.startsWith('/') || !/^(\/(?!\/)|https:\/\/)/.test(vers)) continue;
    const src = de.replace(/\/+$/, '') || '/';
    if (src.endsWith('*') ? p.startsWith(src.slice(0, -1)) : p === src) return vers;
  }
  return null;
}

async function createApp(opts = {}) {
  loadDotEnv();
  const env = { ...process.env, ...(opts.env || {}) };
  const log = opts.log || console;
  const store = opts.store || createStore(env);
  await store.init();
  /* produits supprimés au back-office (Jean-Luc 2026-11-25) : une pierre tombale _produitsSupprimes/<id> empêche qu'une
     reprise de démarrage, une tâche de fond ou un vieil onglet du back-office ne recrée la fiche */
  const produitsSupprimes = new Set((await store.list('_produitsSupprimes')).map(d => d.id));
  if (!store._gardeSupprimes) {
    const setBrut = store.set.bind(store);
    store.set = async (p, data) => {
      if (typeof p === 'string' && p.startsWith('produits/') && produitsSupprimes.has(p.slice(9))) return;
      /* règle Jean-Luc (2026-12-09) : le lieu de réception toujours en haut du devis (IA, automatique ou à la main) ; jamais sur un devis signé */
      if (typeof p === 'string' && p.startsWith('devis/') && data && Array.isArray(data.lignes) && devisModifiable(data)) { const l2 = SECTIONS.lieuEnTete(data.lignes); if (l2 !== data.lignes) data = { ...data, lignes: l2 }; }
      return setBrut(p, data);
    };
    store._gardeSupprimes = true;
  }
  await seed(store, { log });
  /* reprise unique : lieu remonté en haut des devis non signés déjà enregistrés */
  if (!(await store.get('_migr/lieuEnTete'))) {
    let n = 0;
    for (const { id, data: d } of await store.list('devis')) if (d && Array.isArray(d.lignes) && devisModifiable(d) && SECTIONS.lieuEnTete(d.lignes) !== d.lignes) { await store.set('devis/' + id, d); n++; }
    await store.set('_migr/lieuEnTete', { at: new Date().toISOString(), n });
    if (n) log.info?.(`Lieu remonté en haut de ${n} devis.`);
  }
  await importerAvisAncienSite(store, { log });
  await initSousRubriques(store, { log });
  const cat = createCatalogue(store);
  /* Envois à valider (Jean-Luc, 2026-12-17) : pendant le démarrage, les reprises (_migr) n'envoient rien aux clients ;
     leurs e-mails / SMS sont retenus dans « 📨 Envois à valider » jusqu'au clic « Envoyer » (server/envois-a-valider.js) */
  const GARDE = EAV.creerGarde({ brevo: opts.brevo || createBrevo({ env, store, log }), store, log });
  const brevo = GARDE.brevo;
  GARDE.demarrer();
  if (!store._getBrut) {
    store._getBrut = store.get.bind(store);
    store.get = async p => { const v = await store._getBrut(p); if (v == null && typeof p === 'string' && p.startsWith('_migr/')) store._surMigr?.(p.slice(6)); return v; };
  }
  store._surMigr = nom => GARDE.noterReprise(nom);
  const iaConso = CONSO.createConso({ store, log, env }); /* compteur des dépenses de l'IA (Jean-Luc, 2026-12-11) */
  const SANTE = require('./barbara-sante').createSante({ store, env, log, brevo }); /* pannes et crédits des services de Barbara (2026-12-13) */
  const ia = IA.createIa({ env, ask: opts.iaAsk, chat: opts.iaChat, log, conso: iaConso, sante: SANTE });
  /* règle de Jean-Luc (2026-11-24) : chaque SMS envoyé à un client contient l'adresse du site (Mon entreprise › Site internet),
     ajoutée à la fin s'il n'a pas déjà un lien vers le site ; pas pour les alertes envoyées à l'équipe */
  const lienSms = async () => DIF.lienCourt((await cat.get()).reglages?.entreprise?.site ?? 'magnoliatraiteur.fr');
  {
    const smsBrut = brevo.sendSms.bind(brevo);
    brevo.sendSms = async (o = {}) => o.lien === false ? smsBrut(o) : smsBrut({ ...o, content: DIF.avecLien(o.content, await lienSms().catch(() => ''), [DIF.lienCourt(SITE)]) });
  }
  /* règle de Jean-Luc (2026-12-12) : chaque e-mail envoyé à un client est signé (server/signature.js) : Prénom NOM du commercial,
     son portable, puis le logo Magnolia cliquable vers le site. signature = req.ctx / id de compte / nom du commercial ;
     sans elle, le commercial de la demande (demandeId), sinon « L’équipe Magnolia Traiteur ». Pas pour l'équipe (equipe: true ou signature: false). */
  const cleSig = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  async function signataire(qui, demandeId) {
    try {
      let u = null, nom = '';
      if (qui && typeof qui === 'object' && qui.uid) u = await store.get('_users/' + qui.uid), nom = qui.name || '';
      else if (typeof qui === 'string' && qui.trim()) { u = /^[\w-]{6,40}$/.test(qui) ? await store.get('_users/' + qui).catch(() => null) : null; if (!u) nom = qui; }
      else if (qui && typeof qui === 'object' && qui.nom) nom = qui.nom;
      if (!u && !nom && demandeId) { const d = await store.get('demandes/' + demandeId).catch(() => null); nom = typeof d?.commercial === 'string' ? d.commercial : d?.commercial?.nom || ''; }
      const users = !u && nom ? (await store.list('_users')).map(x => x.data).filter(x => x && !x.disabled) : [];
      if (!u && nom) u = users.find(x => cleSig(x.name) === cleSig(nom) || cleSig([x.prenom, x.nomFamille].filter(Boolean).join(' ')) === cleSig(nom)) || null;
      const R = (await cat.get()).reglages || {};
      const P = (R.alertes?.personnes || []).find(x => x?.nom && cleSig(x.nom) === cleSig(u?.name || nom)) || {};
      const n = u ? (u.prenom ? [u.prenom, String(u.nomFamille || '').toLocaleUpperCase('fr-FR')].filter(Boolean).join(' ') : nomPropre(u.name || '')) : nomPropre(nom);
      if (!n || /^non attribu/i.test(n) || /^ia$/i.test(n.trim())) return { R, qui: null }; /* devis envoyés par l'IA : « L’équipe Magnolia Traiteur », jamais « IA » */
      return { R, qui: { nom: n, portable: u?.portable || P.tel || '' } };
    } catch (e) { log.warn?.('[signature]', e.message); return { R: (await cat.get().catch(() => ({})))?.reglages || {}, qui: null }; }
  }
  async function signer(html, { signature, demandeId } = {}) {
    const s = await signataire(signature, demandeId);
    return SIG.inserer(html, SIG.blocHtml(s.qui, { R: s.R, siteUrl: SITE }));
  }
  {
    const mailBrut = brevo.sendEmail.bind(brevo);
    brevo.sendEmail = async (o = {}) => {
      if (o.equipe || o.signature === false || !o.html) return mailBrut(o);
      const s = await signataire(o.signature, o.demandeId);
      const opt = { R: s.R, siteUrl: SITE };
      return mailBrut({ ...o, html: SIG.inserer(o.html, SIG.blocHtml(s.qui, opt)), text: o.text ? SIG.insererTexte(o.text, SIG.blocTexte(s.qui, opt)) : o.text });
    };
  }
  const prod = env.NODE_ENV === 'production';
  const SITE = (env.SITE_URL || 'http://localhost:' + (env.PORT || 3000)).replace(/\/$/, '');
  PC.configurer({ cle: env.STRIPE_SECRET_KEY, site: SITE }); /* paiement par carte au montant exact (server/paiement-carte.js) */
  const uploadDir = path.resolve(env.UPLOAD_DIR || path.join(ROOT, 'var', 'uploads'));
  fs.mkdirSync(uploadDir, { recursive: true });
  if (!env.DB_HOST) { const n = DISQUE.nettoyerTmpDemarrage(path.dirname(path.resolve(env.DB_FILE || path.join(ROOT, 'var', 'db.json')))); if (n) log.warn?.(`[disque] ${n} fichier(s) temporaire(s) de la base effacé(s) au démarrage`); }
  /* disque plein : l'équipe est prévenue par e-mail/SMS, au plus une fois toutes les 6 h */
  let disqueAlerteLe = 0;
  const alerteDisquePlein = () => {
    if (Date.now() - disqueAlerteLe < 6 * 3600e3) return; disqueAlerteLe = Date.now();
    const p = DISQUE.alerte(DISQUE.place(uploadDir));
    const txt = `Le disque du serveur Magnolia est ${p?.plein ? 'plein' : 'presque plein'}${p ? ` (${DISQUE.taille(p.libre)} libres sur ${DISQUE.taille(p.total)})` : ''}. Back-office › Outils › Espace disque.`;
    Promise.resolve().then(() => alerterEquipe('⚠ Disque du serveur presque plein', `<p>${txt}</p>`, txt)).catch(e => log.warn?.('[disque] alerte', e.message));
  };

  /* ---------- comptes de l'équipe ---------- */
  async function findUserByEmail(email) {
    const idx = await store.get('_useremail/' + sha(String(email).trim().toLowerCase()));
    return idx ? { id: idx.id, ...(await store.get('_users/' + idx.id)) } : null;
  }
  async function createUser({ email, name, role, password, droits, prenom, nomFamille, portable }) {
    email = String(email || '').trim().toLowerCase();
    if (!isEmail(email)) throw Object.assign(new Error('E-mail invalide.'), { status: 400 });
    if (await findUserByEmail(email)) throw Object.assign(new Error('Ce compte existe déjà.'), { status: 409 });
    if (String(password || '').length < 10) throw Object.assign(new Error('Mot de passe : 10 caractères minimum.'), { status: 400 });
    const id = 'u_' + rid(9);
    const d = droits ? DR.nettoyer(droits) : null;
    await store.set('_users/' + id, { email, name: String(name || '').trim(), role: d ? DR.roleDe(d) : role === 'manager' ? 'manager' : 'collab', ...(d ? { droits: d } : {}), ...(prenom !== undefined ? { prenom, nomFamille } : {}), ...(portable ? { portable } : {}), passHash: await bcrypt.hash(password, 11), createdAt: new Date().toISOString(), disabled: false });
    await store.set('_useremail/' + sha(email), { id });
    return id;
  }
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD && !(await store.list('_users')).length) {
    await createUser({ email: env.ADMIN_EMAIL, name: env.ADMIN_NAME || 'Liam Bernard', role: 'manager', password: env.ADMIN_PASSWORD });
    log.log?.('[comptes] compte Manager créé pour ' + env.ADMIN_EMAIL);
  }
  /* réparation : une note, un appel ou des vœux ajoutés sur une fiche créée dans le back-office ont pu être rangés sous « clients/undefined » ;
     on les remet sur la vraie fiche (même e-mail, sinon même nom) puis on retire ce document */
  {
    const perdu = await store.get('clients/undefined');
    if (perdu) {
      const vrai = (await store.list('clients')).find(x => x.id !== 'undefined' && ((perdu.email && x.data.email === perdu.email) || (!perdu.email && x.data.nom === perdu.nom)));
      if (vrai) { const j = [...(vrai.data.journal || [])]; for (const e of perdu.journal || []) if (!j.some(x => x.id === e.id)) j.push(e); await store.set('clients/' + vrai.id, { ...vrai.data, journal: j.sort((x, y) => String(x.at).localeCompare(String(y.at))), anniversaires: [...new Set([...(vrai.data.anniversaires || []), ...(perdu.anniversaires || [])])], ...(perdu.naissance && !vrai.data.naissance ? { naissance: perdu.naissance } : {}) }); }
      await store.delete('clients/undefined');
    }
  }
  /* une seule fois (Jean-Luc, 2026-11-24) : pictogrammes abandonnés, les vignettes gardent leurs photos ; on vide les choix déjà faits */
  if (!(await store.get('_migr/sansPictos'))) {
    for (const { id, data: r } of await store.list('rubriques')) if (r && 'picto' in r) { const { picto, ...reste } = r; await store.set('rubriques/' + id, reste); }
    await store.set('_migr/sansPictos', { at: new Date().toISOString() });
  }
  /* une seule fois (règle de Jean-Luc, 2026-11-24) : « Demandes de devis » ne garde que les demandes sur lesquelles personne n'est intervenu ;
     les demandes déjà travaillées (devis, note, appel, rendez-vous, attribution, changement d'étape) passent dans « Suivi client » */
  if (!(await store.get('_migr/priseEnCharge'))) {
    const devisL = (await store.list('devis')).map(x => x.data), clientsL = await store.list('clients'), rdvL = (await store.list('rdv')).map(x => x.data).filter(Boolean);
    for (const { id, data: d } of await store.list('demandes')) {
      if (!d || d.type === 'contact' || d.priseEnCharge) continue;
      const c = clientsL.find(x => x.id === d.clientId)?.data || (d.contact?.email && clientsL.find(x => x.data?.email === d.contact.email)?.data) || null;
      const apres = t => t && String(t) >= String(d.createdAt || '');
      const traces = [
        ...devisL.filter(v => v.demandeId === id).map(v => ({ at: v.createdAt, par: v.commercial?.nom || v.creePar || '', quoi: 'devis' })),
        ...(d.historique || []).slice(1).filter(h => h.par && !/^site|client/i.test(h.par)).map(h => ({ at: h.at, par: h.par, quoi: 'étape' })),
        ...(d.relancesNotees || []).map(r => ({ at: r.at, par: r.par || '', quoi: 'appel' })),
        ...(c?.journal || []).filter(j => apres(j.at) && ['note', 'appel', 'voeux'].includes(j.type)).map(j => ({ at: j.at, par: j.par || '', quoi: j.type })),
        ...rdvL.filter(r => c && r.clientId === (d.clientId || c.id) && apres(r.createdAt)).map(r => ({ at: r.createdAt, par: r.par || '', quoi: 'rendez-vous' })),
        ...(d.notes ? [{ at: d.updatedAt || d.createdAt, par: '', quoi: 'note' }] : []),
        ...(d.commercial && d.statut === 'demande' && (d.historique || [])[0]?.par !== 'site' ? [{ at: d.createdAt, par: d.commercial, quoi: 'attribution' }] : []),
        ...(d.statut !== 'demande' ? [{ at: d.updatedAt || d.createdAt, par: '', quoi: 'étape' }] : [])
      ].filter(x => x.at).sort((x, y) => String(x.at).localeCompare(String(y.at)));
      if (!traces.length) continue;
      const t = traces.find(x => x.par) || traces[0];
      await store.set('demandes/' + id, { ...d, commercial: d.commercial || t.par || '', priseEnCharge: { at: traces[0].at, par: t.par || '', quoi: traces[0].quoi, reprise: true } });
    }
    await store.set('_migr/priseEnCharge', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-12-01) : les demandes récentes dont le devis est parti tout seul et qu'aucun commercial n'a prises
     (passées dans Suivi client par l'envoi automatique ou la signature du client) reviennent dans « Demandes de devis » */
  if (!(await store.get('_migr/remiseDemandesAuto'))) {
    let n = 0;
    for (const { id, data: d } of await store.list('demandes')) {
      if (!d?.devisAuto?.envoye || !d.priseEnCharge || String(d.createdAt || '') < '2026-11-30') continue;
      if (String(d.priseEnCharge.par || '').trim() && !/^(site|client|IA)\b/i.test(d.priseEnCharge.par)) continue;
      const { priseEnCharge: _p, ...libre } = d;
      await store.set('demandes/' + id, libre); n++;
    }
    if (n) console.log(`[demarrage] ${n} demande(s) à devis automatique remise(s) dans Demandes de devis`);
    await store.set('_migr/remiseDemandesAuto', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-12-15) : l'IA n'est pas un commercial ; les demandes où elle s'était mise comme commercial
     (« IA (envoi automatique) ») redeviennent sans commercial */
  if (!(await store.get('_migr/commercialIA'))) {
    let n = 0;
    for (const { id, data: d } of await store.list('demandes')) {
      if (!d || !/^IA\b/.test(String(d.commercial || '').trim())) continue;
      await store.set('demandes/' + id, { ...d, commercial: '' }); n++; /* prise en charge gardée : elle ne change pas de liste */
    }
    if (n) console.log(`[demarrage] ${n} demande(s) sans commercial « IA »`);
    await store.set('_migr/commercialIA', { at: new Date().toISOString() });
  }
  /* une seule fois (règle de Jean-Luc, 2026-11-24) : fiches existantes en « Prénom NOM » (factures déjà émises inchangées) */
  if (!(await store.get('_migr/nomsClients'))) {
    for (const { id, data: c } of await store.list('clients')) { const n = nomPropre(c.nom); if (c.nom && n !== c.nom) await store.set('clients/' + id, { ...c, nom: n }); }
    for (const { id, data: d } of await store.list('demandes')) { const n = nomPropre(d.contact?.nom); if (d.contact?.nom && n !== d.contact.nom) await store.set('demandes/' + id, { ...d, contact: { ...d.contact, nom: n } }); }
    for (const { id, data: v } of await store.list('devis')) { const n = nomPropre(v.clientNom); if (v.clientNom && n !== v.clientNom) await store.set('devis/' + id, { ...v, clientNom: n }); }
    await store.set('_migr/nomsClients', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc 2026-12-11 : « afficher la gestion des stocks pour tout le monde ») : droit « stock » pour tous les comptes ;
     les nouveaux comptes l'ont aussi (modèles), et la case reste décochable dans Équipe & activité */
  if (!(await store.get('_migr/stockPourTous'))) {
    let n = 0;
    for (const { id, data: u } of await store.list('_users')) if (u && u.droits && typeof u.droits === 'object' && !u.droits.stock) { await store.set('_users/' + id, { ...u, droits: { ...u.droits, stock: true } }); n++; }
    await store.set('_migr/stockPourTous', { at: new Date().toISOString(), n });
    log.log?.('[demarrage] Stock pour tous : droit donné à ' + n + ' compte(s)');
  }
  /* une seule fois (demande de Jean-Luc, 2026-11-24) : le compte nommé « Manager » s'appelle Liam Bernard, partout où ce nom était repris */
  /* une fois (Jean-Luc, 2026-12-12) : accusé de réception « Standard » plus chaleureux (premier devis, appel de l'équipe) ;
     remplace le texte court « Merci pour votre demande… revient vers vous rapidement… » des modèles enregistrés dans Gestion des alertes */
  if (!(await store.get('_migr/accuseStandard1'))) {
    const cf = await store.get('alertesauto/config'); let n = 0;
    if (cf && Array.isArray(cf.modeles?.emails)) {
      const emails = cf.modeles.emails.map(m => m && /revien(t|nent) vers vous rapidement/i.test(String(m.corps || '')) && String(m.corps || '').length < 600 ? (n++, { ...m, corps: GA.ACCUSE_STANDARD }) : m);
      if (n) await store.set('alertesauto/config', { ...cf, modeles: { ...cf.modeles, emails } });
    }
    await store.set('_migr/accuseStandard1', { at: new Date().toISOString(), n });
    if (n) log.log?.(`[migr] accusé de réception Standard réécrit sur ${n} modèle(s)`);
  }
  /* une seule fois (Jean-Luc, 2026-12-18) : Romain peut créer des produits et changer les prix, à l'essai ; tout est noté dans
     Équipe & activité › « 🏷 Modification prix et produit » (server/journal-produits.js). Les cases se décochent dans Comptes & droits. */
  if (!(await store.get('_migr/romainPrixProduits1'))) {
    let n = 0;
    for (const { id, data: u } of await store.list('_users')) {
      if (!u || u.disabled || !/^romain\b/i.test(String(u.prenom || u.name || '').trim())) continue;
      const d = DR.droitsDe(u); if (d.admin || (d.produits && d.prix)) continue;
      const nd = DR.nettoyer({ ...d, produits: true, prix: true });
      await store.set('_users/' + id, { ...u, droits: nd, role: DR.roleDe(nd) }); n++;
    }
    await store.set('_migr/romainPrixProduits1', { at: new Date().toISOString(), n });
    if (n) log.log?.(`[migr] droits produits + prix donnés à Romain (${n} compte)`);
  }
  /* une seule fois (Jean-Luc, 2026-12-23) : Romain et Taylor voient les dossiers l'un de l'autre, sans aucun autre droit ;
     se change ensuite dans Comptes & droits › « Voit aussi les dossiers de… » */
  if (!(await store.get('_migr/partageRomainTaylor'))) {
    const L = (await store.list('_users')).filter(x => x.data && !x.data.disabled);
    const trouve = re => L.filter(x => re.test(String(x.data.name || '').trim()));
    const r = trouve(/^romain\s+goujon$/i), t = trouve(/^taylor\b/i);
    if (r.length === 1 && t.length === 1) {
      for (const [x, autre] of [[r[0], t[0]], [t[0], r[0]]]) await store.set('_users/' + x.id, { ...x.data, partage: [...new Set([...DR.partageDe(x.data), autre.id])] });
      await store.set('_migr/partageRomainTaylor', { at: new Date().toISOString(), n: 2 });
      log.log?.('[migr] dossiers partagés entre Romain et Taylor');
    }
  }
  if (!(await store.get('_migr/nomManager'))) {
    const NOM = 'Liam Bernard', ren = x => x === 'Manager' ? NOM : x;
    const parMaj = l => Array.isArray(l) ? l.map(x => x && x.par === 'Manager' ? { ...x, par: NOM } : x) : l;
    for (const { id, data: u } of await store.list('_users')) if (String(u.name || '').trim() === 'Manager') await store.set('_users/' + id, { ...u, name: NOM });
    for (const { id, data: d } of await store.list('demandes')) {
      const next = { ...d };
      if ('commercial' in d) next.commercial = ren(d.commercial);
      if (d.relancesNotees) next.relancesNotees = parMaj(d.relancesNotees);
      if (d.historique) next.historique = parMaj(d.historique);
      if (JSON.stringify(next) !== JSON.stringify(d)) await store.set('demandes/' + id, next);
    }
    for (const { id, data: v } of await store.list('devis')) {
      const next = { ...v };
      if ('creePar' in v) next.creePar = ren(v.creePar);
      if (v.commercial?.nom === 'Manager') next.commercial = { ...v.commercial, nom: NOM };
      if (v.envois) next.envois = parMaj(v.envois);
      if (v.relances) next.relances = parMaj(v.relances);
      if (JSON.stringify(next) !== JSON.stringify(v)) await store.set('devis/' + id, next);
    }
    for (const { id, data: c } of await store.list('clients')) if ((c.journal || []).some(j => j.par === 'Manager')) await store.set('clients/' + id, { ...c, journal: parMaj(c.journal) });
    await store.set('_migr/nomManager', { at: new Date().toISOString() });
  }
  /* une seule fois (demande de Jean-Luc, 2026-11-24) : « Hot Gulab Jamun » faisait doublon avec « Gulab Jamun » (même plat, même prix, même photo).
     On retire la fiche à l'unité et le choix « Hot Gulab Jamun » des formules du Buffet indien ; on garde « Gulab Jamun ». */
  if (!(await store.get('_migr/sansHotGulab'))) {
    const net = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    const estHot = t => /^hot gulab jamun\b/.test(net(t));
    for (const { id, data: p } of await store.list('produits')) {
      if (!p) continue;
      if (estHot(p.titre)) { await store.delete('produits/' + id); continue; }
      if ((p.groupes || []).some(g => (g.options || []).some(o => o.id === 'hot-gulab-jamun' || estHot(o.label))))
        await store.set('produits/' + id, { ...p, groupes: p.groupes.map(g => ({ ...g, options: (g.options || []).filter(o => !(o.id === 'hot-gulab-jamun' || estHot(o.label))) })) });
    }
    await store.set('_migr/sansHotGulab', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-27) : 2 € pour toutes les actions du barème de rémunération ; un montant déjà saisi (autre que 0) est gardé */
  if (!(await store.get('_migr/bareme2e'))) {
    const bar = (await store.get('_remuneration/bareme')) || {};
    const m = { ...(bar.montants || {}) };
    for (const a of REM.ACTIONS) if (!(+m[a.k] > 0)) m[a.k] = 200;
    await store.set('_remuneration/bareme', { ...bar, montants: m, majLe: new Date().toISOString(), majPar: bar.majPar || 'Jean-Luc (2 € partout)' });
    await store.set('_migr/bareme2e', { at: new Date().toISOString() });
  }
  /* une seule fois (demande de Jean-Luc, 2026-11-25) : la fiche « La cave de Magnolia » (Vins rouges, blancs et rosés, « Sur devis ») est retirée du catalogue,
     et c'est la page Boissons qui prend ce nom, avec le sous-titre « Du vin au soft, en passant par les alcools. » (l'adresse /boissons ne change pas). */
  /* relances toutes les 48 h (Jean-Luc, 2026-11-27) : noms « Relance 1 / 2 / 3 · dernière » à la place de J+3 / J+7 (si le nom n'a pas été changé) */
  /* Remarketing : relance 2 (et 3) à −10 % au lieu de −5 % (Jean-Luc, 2026-12-06), réglages déjà enregistrés compris. Une fois. */
  if (!(await store.get('_migr/remarketing10'))) {
    const R = await store.get('_remarketing/reglages');
    if (R && Array.isArray(R.etapes)) {
      const etapes = R.etapes.map((e, i) => (i >= 1 && e?.offre?.type === 'pct' && +e.offre.valeur === 5 ? { ...e, offre: { ...e.offre, valeur: 10 } } : e));
      await store.set('_remarketing/reglages', { ...R, etapes });
    }
    await store.set('_migr/remarketing10', { at: new Date().toISOString() });
  }
  if (!(await store.get('_migr/relances48h'))) {
    const anciens = { 'relance-j3': 'Relance devis (J+3)', 'relance-j7': 'Relance devis (J+7, disponibilité)', 'relance-derniere': 'Dernière relance (avant de libérer la date)' };
    for (const m of require('./seed').MODELES_DEFAUT.filter(x => anciens[x.id])) {
      const cur = await store.get('modeles/' + m.id);
      if (cur && cur.nom === anciens[m.id]) await store.set('modeles/' + m.id, { ...cur, nom: m.nom });
    }
    await store.set('_migr/relances48h', { at: new Date().toISOString() });
  }
  /* Relance 3 à 72 h, texte « nous classons votre dossier » (Jean-Luc, 2026-12-23) : remplacé une fois ; l'ancien texte est
     gardé dans le modèle (`avant2026_12_23`) au cas où il avait été retouché à la main */
  if (!(await store.get('_migr/relance3classement'))) {
    const neuf = require('./seed').MODELES_DEFAUT.find(x => x.id === 'relance-derniere');
    const cur = await store.get('modeles/relance-derniere');
    if (cur && neuf) await store.set('modeles/relance-derniere', { ...cur, nom: /^Relance 3 · dernière \(48 h/.test(cur.nom || '') ? neuf.nom : cur.nom, sujet: neuf.sujet, texte: neuf.texte, avant2026_12_23: { nom: cur.nom, sujet: cur.sujet, texte: cur.texte } });
    await store.set('_migr/relance3classement', { at: new Date().toISOString(), avant: cur ? { sujet: cur.sujet, texte: cur.texte } : null });
  }
  /* Relance 1 à 24 h (Jean-Luc, 2026-12-23) : nom du modèle mis à jour une fois, s'il n'a pas été changé */
  if (!(await store.get('_migr/relance1a24h'))) {
    const cur = await store.get('modeles/relance-j3');
    if (cur && cur.nom === 'Relance 1 (48 h après le devis)') await store.set('modeles/relance-j3', { ...cur, nom: 'Relance 1 (24 h après le devis)' });
    await store.set('_migr/relance1a24h', { at: new Date().toISOString() });
  }
  /* 3e modèle de relance « Dernière relance » ajouté une fois aux bases existantes (Jean-Luc, 2026-11-27) */
  if (!(await store.get('_migr/relanceDerniere'))) {
    const m = require('./seed').MODELES_DEFAUT.find(x => x.id === 'relance-derniere');
    if (m && !(await store.get('modeles/' + m.id))) await store.set('modeles/' + m.id, m);
    await store.set('_migr/relanceDerniere', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : les 6 coffrets avaient tous le même texte général ; chacun reçoit sa vraie définition
     (celle de la brochure), seulement si le texte n'a pas été retouché depuis. */
  if (!(await store.get('_migr/coffretsDefinitions'))) {
    const GENERAL = 'Coffrets italien, libanais, chinois, créatif, fromages et fruits.';
    const DEF = {
      'coffret-italien-mamma-mia': 'Charcuteries italiennes, fromages, arancini, saumon mariné et légumes. Pour 8 à 10 personnes.',
      'coffret-libanais-du-chef-leon': 'Houmous, taboulé, falafels, shawarma, mezzés et pain chaud. Pour 8 à 10 personnes.',
      'coffret-chinois-aux-neuf-saveurs': 'Nems, gyozas, tempuras, raviolis et bouchées vapeur, avec leurs sauces. Pour 8 à 10 personnes.',
      'coffret-crudites-bio-du-jardin': 'Légumes croquants de saison accompagnés d’une vinaigrette bio. Pour 8 à 10 personnes.',
      'coffret-fromages-de-nos-regions': 'Sept fromages, raisins et pain frais pour une dégustation conviviale. Pour 8 à 10 personnes.',
      'coffret-fruits-frais': 'Un assortiment de fruits de saison, prêts à déguster. Pour 8 à 10 personnes.',
    };
    for (const { id, data: p } of await store.list('produits')) {
      const t = p && DEF[p.slug];
      if (!t) continue;
      const desc = Array.isArray(p.description) ? p.description : [];
      const ch = {};
      if (String(p.extrait || '').trim() === GENERAL) ch.extrait = t;
      if (desc.length === 1 && String(desc[0]).trim() === GENERAL) ch.description = [t];
      if (Object.keys(ch).length) await store.set('produits/' + id, { ...p, ...ch });
    }
    await store.set('_migr/coffretsDefinitions', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : 3 reportages Entreprises d'exemple (entreprises anonymes), ajoutés HORS LIGNE.
     Photos : vraies photos de Magnolia + Pexels (sources dans data/credits-photos.md). L'équipe les relit, les adapte à une vraie prestation, puis les met en ligne. */
  if (!(await store.get('_migr/blogEntreprises1'))) {
    const exemples = JSON.parse(require('fs').readFileSync(path.join(__dirname, '..', 'data', 'blog-entreprises-exemples.json'), 'utf8'));
    const slugsProduits = new Set((await store.list('produits')).map(d => d.data?.slug || d.id));
    const pris = new Set((await store.list('blog')).map(d => d.data?.slug));
    for (const [i, e] of exemples.entries()) {
      const a = BLOG.nettoyerArticle({ ...e, produits: (e.produits || []).filter(s => slugsProduits.has(s)), statut: 'brouillon', notes: 'Reportage d’exemple rédigé par Claude (entreprise anonyme, déroulé type d’une prestation Magnolia). Photos : celles de Magnolia + photos libres Pexels. À relire et à adapter à une vraie prestation avant de le mettre en ligne.' });
      let slug = a.slug, n = 2; while (pris.has(slug)) slug = a.slug + '-' + n++;
      pris.add(slug);
      const id = 'b_exent' + (i + 1);
      const now = new Date().toISOString();
      await store.set('blog/' + id, { ...a, slug, id, createdAt: now, creePar: 'Claude', ia: null, updatedAt: now });
    }
    await store.set('_migr/blogEntreprises1', { at: new Date().toISOString(), n: exemples.length });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : un reportage par spécialité, écrit à partir d'un avis client récent du site
     (data/avis-magnolia.json, cité mot pour mot). Ajoutés HORS LIGNE : Jean-Luc relit, appelle le client (nom, accord, vraies photos),
     puis les met en ligne. Affichés seulement en bas de la page de leur spécialité. */
  if (!(await store.get('_migr/blogSpecialites1'))) {
    const exemples = JSON.parse(require('fs').readFileSync(path.join(__dirname, '..', 'data', 'blog-specialites.json'), 'utf8'));
    const slugsProduits = new Set((await store.list('produits')).map(d => d.data?.slug || d.id));
    const pris = new Set((await store.list('blog')).map(d => d.data?.slug));
    for (const e of exemples) {
      const a = BLOG.nettoyerArticle({ ...e, produits: (e.produits || []).filter(s => slugsProduits.has(s)), statut: 'brouillon' });
      let slug = a.slug, n = 2; while (pris.has(slug)) slug = a.slug + '-' + n++;
      pris.add(slug);
      const id = 'b_spe_' + e.specialite;
      const now = new Date().toISOString();
      await store.set('blog/' + id, { ...a, slug, id, createdAt: now, creePar: 'Claude', ia: null, updatedAt: now });
    }
    await store.set('_migr/blogSpecialites1', { at: new Date().toISOString(), n: exemples.length });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : dans les reportages, la photo des 3 serveurs SANS logo est remplacée par celle
     tirée de la vidéo, où le logo Magnolia se voit sur les tabliers */
  /* qui a fait chaque reportage (Jean-Luc, 2026-12-13) : retrouvé une fois dans le journal pour les reportages sans nom
     (photo reçue du téléphone → la personne ; sinon qui a publié, créé ou modifié l'article) */
  if (!(await store.get('_migr/blogAuteurs1'))) {
    const journal = (await store.list('_audit')).map(d => d.data).filter(r => r && r.who && !/@/.test(r.who) && !/^(claude|téléphone|telephone)$/i.test(r.who.trim())).sort((x, y) => x.n - y.n);
    let n = 0;
    for (const { id, data: a } of await store.list('blog')) {
      if (!a) continue;
      const maj = {};
      if (a.reportageId) { const r = journal.find(x => x.path === 'photoPresta/' + a.reportageId && /photo prestation reçue/.test(x.op)); if (r) maj.auteurPhotos = r.who.replace(/\s*\(lien Stock\)$/, ''); }
      const rows = journal.filter(x => x.path === 'blog/' + id);
      const r = rows.find(x => x.op === 'publication') || rows[0];
      if (r) maj.auteurJournal = r.who.replace(/\s*\(lien Stock\)$/, '');
      if (Object.keys(maj).length) { await store.set('blog/' + id, { ...a, ...maj }); n++; }
    }
    await store.set('_migr/blogAuteurs1', { at: new Date().toISOString(), n });
  }
  if (!(await store.get('_migr/blogServeursLogo'))) {
    const SANS = '/site/c/antilles-menus/buffet-equipe-colombo-20261103-sans-logo-20261106.webp.webp', AVEC = '/site/c/antilles-menus/equipe-3-serveurs-mt.webp';
    let n = 0;
    for (const d of await store.list('blog')) {
      const a = d.data; if (!a || !(a.photos || []).some(p => p.src === SANS)) continue;
      await store.set('blog/' + d.id, { ...a, photos: a.photos.map(p => p.src === SANS ? { src: AVEC, legende: 'Notre équipe en tablier Magnolia derrière le buffet' + (a.illustrations ? ' (photo d’illustration)' : '') } : p), updatedAt: new Date().toISOString() });
      n++;
    }
    await store.set('_migr/blogServeursLogo', { at: new Date().toISOString(), n });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : la cuisine française (Cocktails & buffets français), mêmes règles, HORS LIGNE */
  if (!(await store.get('_migr/blogSpecialites2'))) {
    const exemples = JSON.parse(require('fs').readFileSync(path.join(__dirname, '..', 'data', 'blog-specialites-francais.json'), 'utf8'));
    const slugsProduits = new Set((await store.list('produits')).map(d => d.data?.slug || d.id));
    const pris = new Set((await store.list('blog')).map(d => d.data?.slug));
    for (const e of exemples) {
      const a = BLOG.nettoyerArticle({ ...e, produits: (e.produits || []).filter(s => slugsProduits.has(s)), statut: 'brouillon' });
      let slug = a.slug, n = 2; while (pris.has(slug)) slug = a.slug + '-' + n++;
      pris.add(slug);
      const now = new Date().toISOString();
      await store.set('blog/b_spe_fr_' + e.avisSource, { ...a, slug, id: 'b_spe_fr_' + e.avisSource, createdAt: now, creePar: 'Claude', ia: null, updatedAt: now });
    }
    await store.set('_migr/blogSpecialites2', { at: new Date().toISOString(), n: exemples.length });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : la fiche « Matériel traiteur » (verres suspendus, Sur devis) n'est plus utile.
     Elle est masquée (pas effacée : anciens devis intacts, réactivable au back-office) ; son adresse renvoie vers Les indispensables.
     Les vrais produits de matériel (rack, étuve, bain-marie…) ne bougent pas. */
  if (!(await store.get('_migr/sansMaterielTraiteur'))) {
    let n = 0;
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || (p.slug !== 'materiel-traiteur' && id !== 'materiel-traiteur') || p.statut === 'masque') continue;
      await store.set('produits/' + id, { ...p, statut: 'masque', updatedAt: new Date().toISOString() }); n++;
    }
    cat.invalidate?.();
    await store.set('_migr/sansMaterielTraiteur', { at: new Date().toISOString(), fiches: n });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : tente de réception, étuve chauffante, cuiseur à riz, tireuse à bières, chauffeur privé et four à pizza
     sortent de la rubrique Les indispensables (donc aussi des options du compositeur cocktail/buffet). Une fiche aussi rangée
     ailleurs (ex. Mobilier et matériel à la location) y passe en rubrique principale (son ancienne adresse y renvoie) ;
     une fiche rangée nulle part ailleurs est rangée dans sa catégorie naturelle (rien n'est masqué ni effacé). */
  if (!(await store.get('_migr/indispensablesAllege'))) {
    const SLUGS = ['tente-de-reception-4-4-m', 'etuve-chauffante-ventilee-10-niveaux', 'cuiseur-a-riz-professionnel', 'notre-tireuse-a-bieres', 'chauffeur-prive-berlines-et-vans', 'four-a-pizza'];
    const net = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const vise = (id, p) => SLUGS.includes(p.slug) || SLUGS.includes(id) || /^(tente de reception|etuve chauffante|cuiseur a riz|(notre )?tireuse a bieres?|chauffeur prive|four a pizza)/.test(net(p.titre));
    const fait = [];
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || !vise(id, p)) continue;
      const autres = (p.autresRubriques || []).filter(r => r !== 'indispensables');
      if (p.rubrique !== 'indispensables') {
        if (autres.length !== (p.autresRubriques || []).length) { await store.set('produits/' + id, { ...p, autresRubriques: autres, updatedAt: new Date().toISOString() }); fait.push([p.slug, 'retiree']); }
        continue;
      }
      if (autres.length) {
        const rub = autres[0], rg = p.rangements || {};
        await store.set('produits/' + id, { ...p, rubrique: rub, autresRubriques: autres.slice(1), rangement: rg[rub] || p.rangement, updatedAt: new Date().toISOString() });
        fait.push([p.slug, rub]);
      } else {
        /* rangée nulle part ailleurs : on la range dans sa catégorie naturelle (chauffeur → Personnel, le reste → location) */
        const rub = /chauffeur/.test(net(p.titre) + ' ' + p.slug) ? 'personnel' : 'mobilier-a-la-location';
        await store.set('produits/' + id, { ...p, rubrique: rub, autresRubriques: autres, rangement: rub === 'personnel' ? '' : 'materiel', updatedAt: new Date().toISOString() });
        fait.push([p.slug, rub]);
      }
    }
    const ri = await store.get('rubriques/indispensables');
    if (ri) {
      const ote = t => typeof t === 'string' ? t.replace('tente de réception, tireuse à bières, ', '').replace(', tente, tireuse à bières,', ',') : t;
      await store.set('rubriques/indispensables', { ...ri, introTexte: ote(ri.introTexte), seoDescription: ote(ri.seoDescription), chapo: ote(ri.chapo) });
    }
    cat.invalidate?.();
    console.log('[migr] indispensablesAllege', JSON.stringify(fait));
    await store.set('_migr/indispensablesAllege', { at: new Date().toISOString(), fait });
  }
  await require('./vegetarien').migrer(store, cat);
  await require('./vegetarien').migrerFrancais(store, cat);
  /* une seule fois (Jean-Luc, 2026-12-02) : « Plateaux de fruits de mer » ajouté au bandeau vert défilant de l'accueil
     (lien automatique vers /grand-large, la rubrique portant ce nom). */
  if (!(await store.get('_migr/bandeauPlateaux'))) {
    const R = (await store.get('site/reglages')) || {};
    const b = R.accueil?.bandeau;
    if (Array.isArray(b) && !b.some(t => /fruits de mer/i.test(t))) await store.set('site/reglages', { ...R, accueil: { ...R.accueil, bandeau: [...b, 'Plateaux de fruits de mer'] } });
    await store.set('_migr/bandeauPlateaux', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-12-02) : « Népalais » ajouté au bandeau vert de l'accueil, après « Indien »
     (lien automatique vers /saveurs-du-monde/specialites-nepalaises). */
  if (!(await store.get('_migr/bandeauNepalais'))) {
    const R = (await store.get('site/reglages')) || {};
    const b = R.accueil?.bandeau;
    if (Array.isArray(b) && !b.some(t => /n[ée]pal/i.test(t))) {
      const i = b.findIndex(t => /^indien/i.test(String(t).trim()));
      const nb = i < 0 ? [...b, 'Népalais'] : [...b.slice(0, i + 1), 'Népalais', ...b.slice(i + 1)];
      await store.set('site/reglages', { ...R, accueil: { ...R.accueil, bandeau: nb } });
    }
    await store.set('_migr/bandeauNepalais', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-12-10) : le Cocktail Fête de fin d'année Magnolia est caché du site à partir du 30 janvier 2027
     (champ finLe, réglable sur la fiche : « Caché automatiquement à partir du ») */
  if (!(await store.get('_migr/finCocktailFinAnnee'))) {
    const net = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let n = 0;
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || p.finLe) continue;
      if (p.slug === 'cocktail-fete-de-fin-d-annee-magnolia' || (/cocktail/.test(net(p.titre)) && /fete de fin d.annee/.test(net(p.titre)))) { await store.set('produits/' + id, { ...p, finLe: '2027-01-30' }); n++; }
    }
    await store.set('_migr/finCocktailFinAnnee', { at: new Date().toISOString(), fiches: n });
  }
  if (!(await store.get('_migr/caveMagnolia'))) {
    const net = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    for (const { id, data: p } of await store.list('produits')) {
      if (p && (p.slug === 'la-cave-de-magnolia' || id === 'la-cave-de-magnolia' || (p.rubrique === 'boissons' && net(p.titre) === 'la cave de magnolia'))) await store.delete('produits/' + id);
    }
    const rb = await store.get('rubriques/boissons');
    if (rb) await store.set('rubriques/boissons', { ...rb, nom: 'La cave de Magnolia', titrePage: rb.titrePage ? 'La cave de Magnolia' : rb.titrePage, chapo: 'Du vin au soft, en passant par les alcools.' });
    await store.set('_migr/caveMagnolia', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : nouvelle règle du Buffet indien, C = prix de la carte du restaurant (TTC).
     Prix de vente = C × 1,35 (arrondi aux 10 centimes du dessus, comme avant) ; prix d'achat = C × 0,90.
     C = prix d'achat posé au départ (règle C × 1,30) s'il colle encore au prix de vente, sinon prix de vente ÷ 1,30. */
  if (!(await store.get('_migr/indien135'))) {
    let n = 0; const ex = [];
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || p.sous !== 'buffet-indien' || p.prixCents == null) continue;
      const c = p.coutCents != null && Math.abs(Math.ceil(p.coutCents * 1.3 / 10) * 10 - p.prixCents) <= 10 ? p.coutCents : Math.round(p.prixCents / 1.3);
      const prix = Math.ceil(c * 1.35 / 10) * 10, cout = Math.round(c * 0.9);
      if (ex.length < 5) ex.push([p.slug, p.prixCents, prix, p.coutCents, cout]);
      await store.set('produits/' + id, { ...p, prixCents: prix, coutCents: cout, updatedAt: new Date().toISOString() });
      n++;
    }
    cat.invalidate?.();
    await store.set('_migr/indien135', { at: new Date().toISOString(), fiches: n, exemples: ex });
    if (n) console.log(`[demarrage] Buffet indien : ${n} fiches passées à carte × 1,35 (achat carte × 0,90)`);
  }
  /* une seule fois (Jean-Luc, 2026-12-02) : tarif négocié avec le fournisseur du Buffet indien, −15 % sur sa carte TTC.
     C = prix carte TTC = prix d'achat actuel ÷ 0,90 (règle du 2026-11-25). Achat TTC = C × 0,85 ; achat HT = achat TTC ÷ 1,10 ;
     vente HT = achat HT × 1,45 (+45 %) ; vente TTC = vente HT × 1,10, arrondie aux 10 centimes du dessus (comme avant).
     Ex. : carte 10 € → achat 8,50 TTC = 7,73 HT → vente 11,21 HT = 12,33 TTC → 12,40 €. Fiches sans prix d'achat : non touchées. */
  if (!(await store.get('_migr/indienNegocie'))) {
    let n = 0; const ex = [], sansAchat = [];
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || p.sous !== 'buffet-indien' || p.prixCents == null) continue;
      if (!(p.coutCents > 0)) { sansAchat.push(p.slug || id); continue; }
      const carte = p.coutCents / 0.9, achatTtc = carte * 0.85;
      const venteTtc = Math.round(achatTtc / 1.1 * 1.45 * 1.1);
      const prix = Math.ceil(venteTtc / 10) * 10, cout = Math.round(achatTtc);
      ex.push([p.slug || id, p.prixCents, prix, p.coutCents, cout]);
      await store.set('produits/' + id, { ...p, prixCents: prix, coutCents: cout, updatedAt: new Date().toISOString() });
      n++;
    }
    cat.invalidate?.();
    await store.set('_migr/indienNegocie', { at: new Date().toISOString(), fiches: n, exemples: ex, sansAchat });
    if (n) console.log(`[demarrage] Buffet indien : ${n} fiches au tarif négocié (carte −15 %, achat HT + 45 %), ${sansAchat.length} sans prix d'achat`);
  }
  /* Spécialités népalaises (Jean-Luc, 2026-12-02) : server/nepalais.js. Une fois. */
  await require('./nepalais').initNepalais(store);
  /* une seule fois (Jean-Luc, 2026-12-02, remplace le « + 45 % sur l'achat ») : marge de 45 % DU PRIX DE VENTE sur tout le Buffet indien
     et les Spécialités népalaises (même fournisseur). Prix d'achat inchangé (carte TTC − 15 %) ; vente HT = achat HT ÷ 0,55 ;
     vente TTC arrondie aux 10 centimes du dessus. Ex. : achat 5,03 € HT → 9,14 € HT → 10,06 € TTC → 10,10 €. Fiches sans prix d'achat : non touchées. */
  if (!(await store.get('_migr/indienMarge45'))) {
    let n = 0; const ex = [], sansAchat = [];
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || !['buffet-indien', 'specialites-nepalaises'].includes(p.sous) || p.prixCents == null) continue;
      if (!(p.coutCents > 0)) { sansAchat.push(p.slug || id); continue; }
      const prix = Math.ceil(Math.round(p.coutCents / 1.1 / 0.55 * 1.1) / 10) * 10;
      ex.push([p.slug || id, p.prixCents, prix, p.coutCents]);
      if (prix !== p.prixCents) { await store.set('produits/' + id, { ...p, prixCents: prix, updatedAt: new Date().toISOString() }); n++; }
    }
    cat.invalidate?.();
    await store.set('_migr/indienMarge45', { at: new Date().toISOString(), fiches: n, exemples: ex, sansAchat });
    if (n) console.log(`[demarrage] Buffet indien + népalais : ${n} fiches à 45 % de marge sur la vente, ${sansAchat.length} sans prix d'achat`);
  }
  /* Prix ramenés dans la moyenne du marché IDF, achat = vente − 35 % (Jean-Luc, 2026-12-02) : server/prix-moyenne.js. Une fois. */
  await require('./prix-moyenne').prixMoyenne(store);
  cat.invalidate?.();
  /* Appartement des Champs-Élysées (plus en partenariat, en travaux) → devis avec le Loft de Tito (Jean-Luc, 2026-12-15). Une fois. */
  if ((await require('./lieu-remplace').migrer(store)).fait) cat.invalidate?.();
  if ((await require('./lieu-remplace').migrer2(store)).fait) cat.invalidate?.(); /* + « plus avantageux financièrement » */
  if ((await require('./lieu-remplace').migrerBoreas(store)).fait) cat.invalidate?.(); /* Boréas → Péniche Croisière de Bercy (Jean-Luc 2026-12-15) */
  if ((await require('./lieu-remplace').migrerPenicheChamps(store)).fait) cat.invalidate?.(); /* Petite Péniche en Bas des Champs → péniche de Nicolas (Jean-Luc 2026-12-22) */
  /* Buffet chinois : plats 200 g, accompagnements 300 g dans la case Contenu (Jean-Luc, 2026-12-03). Une fois. */
  if (await require('./grammages-chinois').grammagesChinois(store)) cat.invalidate?.();
  /* une seule fois (Jean-Luc, 2026-11-25) : Magnolia loue des FLÛTES à champagne, pas des coupes. La fiche devient « Verres à vin et flûtes à champagne »,
     photo verre à vin + flûte (Pexels 19408256, Luis Felipe Pérez), casiers de 36, location dès 36 verres (1 casier). Prix inchangé, adresse inchangée
     (la fiche Open bar y renvoie). Les textes Google sont vidés pour être réécrits avec le nouveau nom. */
  if (!(await store.get('_migr/verresFlutes'))) {
    const SLUG = 'verres-en-verre-vin-coupes-a-champagne';
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || (p.slug !== SLUG && id !== SLUG)) continue;
      const q = { ...p,
        titre: 'Verres à vin et flûtes à champagne',
        extrait: 'Verres à vin et flûtes à champagne en verre, loués par casiers de 36.',
        description: ['Verres à vin et flûtes à champagne en verre, loués par casiers de 36.'],
        sousPhoto: ['Verres à vin et flûtes à champagne en verre, loués en casiers de 36 pour servir vos invités avec élégance lors d’un vin d’honneur, d’un cocktail ou d’un dîner. La location se fait à partir de 36 verres, soit un casier.'],
        sousPhotoAuto: false,
        min: 36, unite: p.unite || 'verre', minimumTexte: null,
        photos: [{ src: '/site/c/materiel/verres-vin-flutes.webp', alt: 'Un verre à vin et une flûte à champagne sur une table de réception' }],
        sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: ['Verres à vin et flûtes à champagne en verre', 'Conditionnement : casier de 36 verres', 'Location à partir de 36 verres (1 casier)'] }],
        details: (p.details || []).map(d => /minimum de commande/i.test(d) ? 'Location à partir de 36 verres (1 casier). Hors frais de livraison.' : d),
        seoTitre: '', seoDescription: '' };
      delete q.seoAuto;
      if (!q.details.some(d => /36 verres/.test(d))) q.details.unshift('Location à partir de 36 verres (1 casier). Hors frais de livraison.');
      await store.set('produits/' + id, q);
    }
    await store.set('_migr/verresFlutes', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : plus de « (par personne) » dans les noms des fiches et des vignettes (ex. Set de vaisselle
     complet) : l'unité « personne » s'affiche déjà au prix et au choix de la quantité. Adresses des fiches inchangées. */
  if (!(await store.get('_migr/sansParPersonne'))) {
    const PP = /\s*\(\s*par\s+pers(?:onne|\.)?\s*\)/gi;
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || !PP.test(String(p.titre || '') + ' ' + String(p.seoTitre || ''))) continue;
      PP.lastIndex = 0;
      await store.set('produits/' + id, { ...p, titre: String(p.titre || '').replace(PP, '').trim(), ...(p.seoTitre ? { seoTitre: String(p.seoTitre).replace(PP, '').replace(/\s{2,}/g, ' ').trim() } : {}) });
      PP.lastIndex = 0;
    }
    await store.set('_migr/sansParPersonne', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : set de vaisselle dessert à 2,90 € TTC par personne (plus de « Sur devis ») ;
     composition : une petite assiette à dessert, une petite cuillère et une fourchette ; prix d'achat 1,50 € HT = 1,80 € TTC (coutCents en TTC, TVA 20 %) */
  if (!(await store.get('_migr/setDessertPrix'))) {
    const SLUG = 'set-de-vaisselle-dessert-par-personne';
    const p = await store.get('produits/' + SLUG);
    const T = 'Une petite assiette à dessert, une petite cuillère et une fourchette, pour chaque invité.';
    if (p) await store.set('produits/' + SLUG, { ...p, prixCents: 290, prixTexte: null, unite: p.unite || 'personne', extrait: T,
      description: ['Le set de vaisselle dessert de chaque invité : une petite assiette à dessert, une petite cuillère et une fourchette.'], coutCents: 180, tva: 20 });
    await store.set('_migr/setDessertPrix', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : chaise pliante de luxe en velours bordeaux = sa propre photo (rangs de chaises dans un salon doré, piano à queue), à la place de l'ancienne */
  if (!(await store.get('_migr/chaiseVeloursPhoto'))) {
    const SLUG = 'chaise-pliante-de-luxe-en-velours-bordeaux';
    const p = await store.get('produits/' + SLUG);
    if (p) await store.set('produits/' + SLUG, { ...p, photos: [{ src: '/site/c/materiel/chaises-velours-bordeaux-salon.webp', alt: 'Chaises pliantes en velours bordeaux installées en rangs dans un salon doré, devant un piano à queue' }, ...(p.photos || []).slice(1)] });
    await store.set('_migr/chaiseVeloursPhoto', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : 2e photo de la galerie des chaises en velours bordeaux = lot de chaises pliantes (sa photo, fond blanc) */
  if (!(await store.get('_migr/chaiseVeloursPhoto2'))) {
    const SLUG = 'chaise-pliante-de-luxe-en-velours-bordeaux', SRC = '/site/c/materiel/chaises-velours-bordeaux-lot.webp';
    const p = await store.get('produits/' + SLUG);
    if (p) { const ph = (p.photos || []).filter(x => x?.src !== SRC); await store.set('produits/' + SLUG, { ...p, photos: [...ph.slice(0, 1), { src: SRC, alt: 'Chaises pliantes en velours bordeaux à structure dorée, en rangs, sur fond blanc' }, ...ph.slice(1)] }); }
    await store.set('_migr/chaiseVeloursPhoto2', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : photo du verre à bière 50 cl = sa propre photo (verre en polypropylène givré), détourée sur fond blanc */
  if (!(await store.get('_migr/gobeletBierePhoto'))) {
    const SLUG = 'gobelet-reutilisable-a-biere-50-cl';
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || (p.slug !== SLUG && id !== SLUG)) continue;
      await store.set('produits/' + id, { ...p, photos: [{ src: '/site/c/materiel/gobelet-biere-50cl.webp', alt: 'Verre à bière 50 cl en polypropylène givré, sur fond blanc' }] });
    }
    await store.set('_migr/gobeletBierePhoto', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : nos verres réutilisables sont blancs translucides, pas rouges → photo de son propre verre en polypropylène givré (fond blanc) */
  if (!(await store.get('_migr/verresReutilisablesPhoto'))) {
    const SLUG = 'verres-reutilisables-eco-responsables';
    for (const { id, data: p } of await store.list('produits')) {
      if (!p || (p.slug !== SLUG && id !== SLUG)) continue;
      await store.set('produits/' + id, { ...p, photos: [{ src: '/site/c/materiel/verres-reutilisables-blancs.webp', alt: 'Verre réutilisable en polypropylène blanc translucide' }] });
    }
    await store.set('_migr/verresReutilisablesPhoto', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : la gamme de verres réutilisables éco-responsables devient TROIS fiches, 0,70 € TTC le verre,
     achat 0,10 € HT (coutCents en TTC, TVA 20 %) : le verre 33 cl (fiche existante, même adresse), le verre à vin à pied 25 cl
     et le tumbler 50 cl pour la bière et les cocktails. Les nouvelles fiches reprennent la rubrique, les rubriques « aussi dans »
     et la section (Vaisselle & verres) de l'ancienne. Photo du verre à vin : photo fournie par Jean-Luc (verre à pied givré en plastique) ;
     tumbler : photo de Jean-Luc de son verre 50 cl. */
  if (!(await store.get('_migr/verresReutilisables3'))) {
    const SLUG = 'verres-reutilisables-eco-responsables';
    const base = await store.get('produits/' + SLUG);
    if (base) {
      const caution = (base.details || []).filter(d => /caution/i.test(d));
      const min = 10;
      const VERRES = [
        { slug: SLUG, titre: 'Verre réutilisable éco-responsable 33 cl', cl: 33, photo: base.photos?.length ? base.photos : [{ src: '/site/c/materiel/verres-reutilisables-blancs.webp', alt: 'Verre réutilisable en polypropylène blanc translucide' }],
          modele: 'Verre droit en plastique réutilisable blanc translucide', pour: 'pour l’eau, les jus et les softs, au buffet comme au bar' },
        { slug: 'verre-a-vin-reutilisable-eco-responsable', titre: 'Verre à vin réutilisable éco-responsable 25 cl', cl: 25,
          photo: [{ src: '/site/c/materiel/verre-a-vin-reutilisable-givre.webp', alt: 'Verre à vin à pied en plastique réutilisable givré, sur fond blanc' }],
          modele: 'Verre à pied en plastique réutilisable givré', pour: 'pour servir le vin et le champagne sans verre cassé, en intérieur comme en extérieur' },
        { slug: 'tumbler-reutilisable-eco-responsable', titre: 'Tumbler réutilisable éco-responsable 50 cl (bière et cocktail)', cl: 50,
          photo: [{ src: '/site/c/materiel/gobelet-biere-50cl.webp', alt: 'Grand verre tumbler 50 cl en plastique réutilisable givré, sur fond blanc' }],
          modele: 'Grand verre droit en plastique réutilisable givré', pour: 'pour la bière pression, les cocktails et les grands softs' },
      ];
      let i = 0;
      for (const v of VERRES) {
        const ancien = v.slug === SLUG;
        if (!ancien && (await store.get('produits/' + v.slug))) { i++; continue; }
        const texte = `${v.modele} de ${v.cl} cl, ${v.pour}. 0,70 € TTC le verre.`;
        const p = { ...base, id: v.slug, slug: v.slug, titre: v.titre, statut: 'visible',
          prixCents: 70, coutCents: Math.round(10 * 1.2) /* 0,10 € HT le verre */, tva: 20, prixTexte: null, unite: 'verre', min, minimumTexte: null, aCompleter: false,
          extrait: texte, description: [texte],
          sousPhoto: [`Notre ${v.titre.charAt(0).toLowerCase() + v.titre.slice(1)} se lave et se réutilise d’un événement à l’autre : pas de gobelet jetable, pas de verre cassé. Nous les livrons propres et les reprenons après votre réception, vous n’avez rien à laver.`],
          sousPhotoAuto: false, photos: v.photo,
          sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: [v.modele, `Contenance : ${v.cl} cl`, 'Prix : 0,70 € TTC le verre', `Minimum de commande : ${min} verres`] }],
          details: [`Minimum de commande : ${min} verres. Hors frais de livraison.`, ...caution],
          ordre: (base.ordre ?? 0) + i * 0.01,
          ...(ancien ? {} : { seoTitre: '', seoDescription: '', createdAt: new Date().toISOString() }) };
        if (!ancien) { delete p.seoAuto; delete p.fusionneDans; }
        await store.set('produits/' + v.slug, p);
        i++;
      }
    }
    await store.set('_migr/verresReutilisables3', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : verres réutilisables éco-responsables = minimum 10 verres (et non 100) ;
     verre à vin = sa photo du verre à pied givré en plastique (la première montrait un vrai verre en verre) */
  if (!(await store.get('_migr/verresReutilisablesMin10'))) {
    for (const slug of ['verres-reutilisables-eco-responsables', 'verre-a-vin-reutilisable-eco-responsable', 'tumbler-reutilisable-eco-responsable']) {
      const p = await store.get('produits/' + slug);
      if (!p) continue;
      const dix = t => String(t).replace(/\b100 verres\b/g, '10 verres');
      const q = { ...p, min: 10, details: (p.details || []).map(dix),
        sections: (p.sections || []).map(x => ({ ...x, items: (x.items || []).map(dix) })) };
      if (slug === 'verre-a-vin-reutilisable-eco-responsable') {
        const givre = t => String(t).replace('réutilisable translucide', 'réutilisable givré');
        Object.assign(q, { extrait: givre(q.extrait || ''), description: (q.description || []).map(givre), sections: q.sections.map(x => ({ ...x, items: x.items.map(givre) })) });
      }
      if (slug === 'verre-a-vin-reutilisable-eco-responsable') q.photos = [{ src: '/site/c/materiel/verre-a-vin-reutilisable-givre.webp', alt: 'Verre à vin à pied en plastique réutilisable givré, sur fond blanc' }];
      await store.set('produits/' + slug, q);
    }
    await store.set('_migr/verresReutilisablesMin10', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : assiettes et bol en porcelaine blanche (gamme Oftast) à la location, rubrique
     Mobilier et matériel à la location, section Vaisselle & verres (PAS Les indispensables). 0,59 € TTC la pièce, achat 0,10 € HT
     (coutCents en TTC, TVA 20 %), minimum 10 pièces par fiche (le compteur part de 10). Photos produit du fabricant, fond blanc. */
  if (!(await store.get('_migr/assiettesOftast1'))) {
    const ref = await store.get('produits/set-de-vaisselle-dessert-par-personne');
    const caution = (ref?.details || []).filter(d => /caution/i.test(d));
    const A = [
      { slug: 'grande-assiette-oftast-25-cm', sous: 'Notre grande assiette plate en porcelaine blanche, simple et élégante, va avec tous les menus. Nous livrons la vaisselle propre et la reprenons après votre réception : vous n’avez rien à laver. Passe au micro-ondes et au lave-vaisselle.', titre: 'Grande assiette Oftast 25 cm', nom: 'grande assiette plate', photos: ['grande-assiette-25cm'],
        alt: 'Grande assiette plate blanche de 25 cm, sur fond blanc', pour: 'pour le plat principal, au buffet comme à table' },
      { slug: 'petite-assiette-oftast-19-cm', sous: 'Notre petite assiette en porcelaine blanche, simple et élégante, accompagne l’entrée, le fromage ou le dessert. Nous livrons la vaisselle propre et la reprenons après votre réception : vous n’avez rien à laver. Passe au micro-ondes et au lave-vaisselle.', titre: 'Petite assiette Oftast 19 cm', nom: 'petite assiette', photos: ['petite-assiette-19cm'],
        alt: 'Petite assiette blanche de 19 cm, sur fond blanc', pour: 'pour l’entrée, le fromage ou le dessert' },
      { slug: 'assiette-creuse-oftast-20-cm', sous: 'Notre assiette creuse en porcelaine blanche, simple et élégante, accueille les plats en sauce, les currys et les salades. Nous livrons la vaisselle propre et la reprenons après votre réception : vous n’avez rien à laver. Passe au micro-ondes et au lave-vaisselle.', titre: 'Assiette creuse Oftast 20 cm', nom: 'assiette creuse', photos: ['assiette-creuse-20cm'],
        alt: 'Assiette creuse blanche de 20 cm, sur fond blanc', pour: 'pour les plats en sauce, les currys, les pâtes et les salades' },
      { slug: 'bol-oftast-15-cm', sous: 'Notre bol en porcelaine blanche, simple et élégant, sert les soupes, le riz et les desserts. Nous livrons la vaisselle propre et la reprenons après votre réception : vous n’avez rien à laver. Passe au micro-ondes et au lave-vaisselle.', titre: 'Bol Oftast 15 cm', nom: 'bol', photos: ['bol-15cm'],
        alt: 'Bol blanc de 15 cm, sur fond blanc', pour: 'pour les soupes, le riz, les salades de fruits et les desserts' },
    ];
    let i = 0;
    for (const a of A) {
      if (!(await store.get('produits/' + a.slug))) {
        const texte = `${a.titre.replace(/ Oftast/, '')} en porcelaine blanche, ${a.pour}. 0,59 € TTC la pièce, minimum 10 pièces.`;
        await store.set('produits/' + a.slug, {
          id: a.slug, slug: a.slug, rubrique: 'mobilier-a-la-location', autresRubriques: [], rangement: 'arts-table',
          titre: a.titre, statut: 'visible', prixCents: 59, coutCents: Math.round(10 * 1.2) /* 0,10 € HT la pièce */, tva: 20,
          prixTexte: null, unite: 'pièce', min: 10, minimumTexte: null, aCompleter: false,
          extrait: texte, description: [texte],
          sousPhoto: [a.sous],
          sousPhotoAuto: false,
          photos: a.photos.map((f, k) => ({ src: `/site/c/materiel/${f}.webp`, alt: a.alt })),
          sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: [`${a.titre.replace(/ Oftast/, '')} en porcelaine blanche`, 'Prix : 0,59 € TTC la pièce', 'Minimum de location : 10 pièces', 'Passe au micro-ondes et au lave-vaisselle'] }],
          details: ['Minimum de location : 10 pièces. Hors frais de livraison.', ...caution],
          ordre: (ref?.ordre ?? 0) + 0.1 + i * 0.01, seoTitre: '', seoDescription: '', createdAt: new Date().toISOString() });
      }
      i++;
    }
    await store.set('_migr/assiettesOftast1', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : set de 4 couverts en inox (gamme Fornuft : fourchette, couteau, grande cuillère, petite cuillère)
     à la location, à côté des assiettes Oftast (Mobilier et matériel à la location › Vaisselle & verres). 2,50 € TTC le set,
     achat 0,50 € HT (coutCents en TTC, TVA 20 %), minimum 10 sets (le compteur part de 10). Photo produit du fabricant, fond blanc. */
  if (!(await store.get('_migr/couvertsFornuft1'))) {
    const SLUG = 'set-de-couverts-fornuft-4-pieces';
    if (!(await store.get('produits/' + SLUG))) {
      const ref = await store.get('produits/bol-oftast-15-cm') || await store.get('produits/set-de-vaisselle-dessert-par-personne');
      const texte = 'Set de 4 couverts en inox : fourchette, couteau, grande cuillère et petite cuillère. 2,50 € TTC le set, minimum 10 sets.';
      await store.set('produits/' + SLUG, {
        id: SLUG, slug: SLUG, rubrique: 'mobilier-a-la-location', autresRubriques: [], rangement: 'arts-table',
        titre: 'Set de couverts Fornuft 4 pièces', statut: 'visible', prixCents: 250, coutCents: Math.round(50 * 1.2) /* 0,50 € HT le set */, tva: 20,
        prixTexte: null, unite: 'set', min: 10, minimumTexte: null, aCompleter: false,
        extrait: texte, description: [texte],
        sousPhoto: ['Un couvert complet par invité, en acier inoxydable brillant : fourchette, couteau, grande cuillère et petite cuillère. Il accompagne nos assiettes en porcelaine blanche. Nous livrons les couverts propres et les reprenons après votre réception : vous n’avez rien à laver.'],
        sousPhotoAuto: false,
        photos: [{ src: '/site/c/materiel/set-couverts-4-pieces.webp', alt: 'Fourchette, couteau, grande cuillère et petite cuillère en inox, sur fond blanc' }],
        sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: ['Fourchette, couteau, grande cuillère et petite cuillère', 'Acier inoxydable', 'Prix : 2,50 € TTC le set', 'Minimum de location : 10 sets'] }],
        details: ['Minimum de location : 10 sets. Hors frais de livraison.'],
        ordre: (ref?.ordre ?? 0) + 0.01, seoTitre: '', seoDescription: '', createdAt: new Date().toISOString() });
    }
    await store.set('_migr/couvertsFornuft1', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : aucun nom de gamme du fournisseur sur le site. Les 4 pièces de vaisselle et le set de couverts
     prennent un nom simple et une nouvelle adresse ; l'ancienne fiche est masquée et renvoie (301) vers la nouvelle. Vaisselle :
     verre trempé blanc, élégant, très proche de la porcelaine. Ce que Jean-Luc a pu changer au back-office (prix, minimum…) est gardé. */
  if (!(await store.get('_migr/vaisselleSansMarque1'))) {
    const VERRE = 'en verre trempé blanc';
    const R = [
      { de: 'grande-assiette-oftast-25-cm', vers: 'grande-assiette-25-cm', titre: 'Grande assiette 25 cm', photo: 'grande-assiette-25cm',
        alt: 'Grande assiette plate blanche de 25 cm, sur fond blanc',
        belle: `En verre trempé blanc, élégante et résistante, notre grande assiette a tout l’éclat de la porcelaine : on s’y tromperait. Parfaite pour le plat principal, au buffet comme à table.`,
        extrait: `Grande assiette plate 25 cm ${VERRE}, élégante et très proche de la porcelaine. 0,59 € TTC la pièce, minimum 10 pièces.` },
      { de: 'petite-assiette-oftast-19-cm', vers: 'petite-assiette-19-cm', titre: 'Petite assiette 19 cm', photo: 'petite-assiette-19cm',
        alt: 'Petite assiette blanche de 19 cm, sur fond blanc',
        belle: `En verre trempé blanc, élégante et résistante, notre petite assiette a tout l’éclat de la porcelaine : on s’y tromperait. Idéale pour l’entrée, le fromage ou le dessert.`,
        extrait: `Petite assiette 19 cm ${VERRE}, élégante et très proche de la porcelaine. 0,59 € TTC la pièce, minimum 10 pièces.` },
      { de: 'assiette-creuse-oftast-20-cm', vers: 'assiette-creuse-20-cm', titre: 'Assiette creuse 20 cm', photo: 'assiette-creuse-20cm',
        alt: 'Assiette creuse blanche de 20 cm, sur fond blanc',
        belle: `En verre trempé blanc, élégante et résistante, notre assiette creuse a tout l’éclat de la porcelaine : on s’y tromperait. Idéale pour les plats en sauce, les currys, les pâtes et les salades.`,
        extrait: `Assiette creuse 20 cm ${VERRE}, élégante et très proche de la porcelaine. 0,59 € TTC la pièce, minimum 10 pièces.` },
      { de: 'bol-oftast-15-cm', vers: 'bol-15-cm', titre: 'Bol 15 cm', photo: 'bol-15cm',
        alt: 'Bol blanc de 15 cm, sur fond blanc',
        belle: `En verre trempé blanc, élégant et résistant, notre bol a tout l’éclat de la porcelaine : on s’y tromperait. Parfait pour les soupes, le riz, les salades de fruits et les desserts.`,
        extrait: `Bol 15 cm ${VERRE}, élégant et très proche de la porcelaine. 0,59 € TTC la pièce, minimum 10 pièces.` },
    ];
    const fin = ' Nous livrons la vaisselle propre et la reprenons après votre réception : vous n’avez rien à laver. Passe au micro-ondes et au lave-vaisselle.';
    const nouveaux = [];
    for (const r of R) {
      const a = await store.get('produits/' + r.de);
      if (!a || (await store.get('produits/' + r.vers))) continue;
      const p = { ...a, id: r.vers, slug: r.vers, titre: r.titre, statut: 'visible', extrait: r.extrait, description: [r.extrait],
        sousPhoto: [r.belle + fin], sousPhotoAuto: false, seoTitre: '', seoDescription: '',
        photos: [{ src: `/site/c/materiel/${r.photo}.webp`, alt: r.alt }, ...(a.photos || []).filter(x => !/oftast/i.test(x?.src || ''))],
        sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [],
          items: [`${r.titre} ${VERRE}`, 'Élégante, très proche de la porcelaine', `Prix : ${((a.prixCents ?? 59) / 100).toFixed(2).replace('.', ',')} € TTC la pièce`, `Minimum de location : ${a.min || 10} pièces`, 'Passe au micro-ondes et au lave-vaisselle'] }] };
      delete p.seoAuto; delete p.fusionneDans;
      await store.set('produits/' + r.vers, p);
      await store.set('produits/' + r.de, { ...a, statut: 'masque', fusionneDans: r.vers });
      nouveaux.push([r.de, r.vers]);
    }
    { const de = 'set-de-couverts-fornuft-4-pieces', vers = 'set-de-couverts-4-pieces';
      const a = await store.get('produits/' + de);
      if (a && !(await store.get('produits/' + vers))) {
        const t = String(a.extrait || '').replace(/\s*Fornuft/gi, '');
        const p = { ...a, id: vers, slug: vers, titre: 'Set de couverts 4 pièces', statut: 'visible', extrait: t, description: (a.description || [t]).map(x => String(x).replace(/\s*Fornuft/gi, '')),
          seoTitre: '', seoDescription: '',
          photos: [{ src: '/site/c/materiel/set-couverts-4-pieces.webp', alt: 'Fourchette, couteau, grande cuillère et petite cuillère en inox, sur fond blanc' }, ...(a.photos || []).filter(x => !/fornuft/i.test(x?.src || ''))] };
        delete p.seoAuto; delete p.fusionneDans;
        await store.set('produits/' + vers, p);
        await store.set('produits/' + de, { ...a, statut: 'masque', fusionneDans: vers });
        nouveaux.push([de, vers]);
      } }
    /* les sélections et fiches liées qui pointaient vers les anciennes adresses */
    if (nouveaux.length) {
      const M = new Map(nouveaux);
      for (const { id, data: x } of await store.list('produits')) {
        if (!x || M.has(id)) continue;
        let change = false; const y = { ...x };
        if ((x.liees || []).some(l => M.has(l.slug))) { y.liees = x.liees.map(l => M.has(l.slug) ? { ...l, slug: M.get(l.slug), titre: undefined } : l); change = true; }
        if ((x.propositions || []).some(b => (b.slugs || []).some(s => M.has(s)))) { y.propositions = x.propositions.map(b => ({ ...b, slugs: (b.slugs || []).map(s => M.get(s) || s) })); change = true; }
        if (change) await store.set('produits/' + id, y);
      }
    }
    await store.set('_migr/vaisselleSansMarque1', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-30) : bouilloire électrique en inox 1,5 L à la location, rubrique Mobilier et matériel à la location,
     section Matériel de cuisine & de service. 5,90 € TTC, achat 2 € HT (coutCents en TTC, TVA 20 %), minimum 1 (le compteur part de 1).
     Photo libre Pexels 37309530 (Aibek Skakov), recadrée sur la bouilloire, sans marque ni texte. */
  if (!(await store.get('_migr/bouilloireInox1'))) {
    const SLUG = 'bouilloire-electrique-inox-1-5-l';
    if (!(await store.get('produits/' + SLUG))) {
      const ref = await store.get('produits/cuiseur-a-riz-professionnel') || await store.get('produits/set-de-vaisselle-dessert-par-personne');
      const caution = (ref?.details || []).filter(d => /caution/i.test(d));
      const texte = 'Bouilloire électrique en inox de 1,5 litre, sans fil sur son socle : l’eau chaude en quelques minutes pour le thé, le café et les tisanes. 5,90 € TTC la location.';
      await store.set('produits/' + SLUG, {
        id: SLUG, slug: SLUG, rubrique: 'mobilier-a-la-location', autresRubriques: [], rangement: 'materiel',
        titre: 'Bouilloire électrique inox 1,5 L', statut: 'visible', prixCents: 590, coutCents: Math.round(200 * 1.2) /* 2 € HT */, tva: 20,
        prixTexte: null, unite: 'pièce', min: 1, minimumTexte: null, aCompleter: false,
        extrait: texte, description: [texte],
        sousPhoto: ['Pratique pour un petit-déjeuner, une pause café ou un buffet de thés : notre bouilloire en inox chauffe 1,5 litre d’eau en quelques minutes et s’arrête toute seule. Elle se branche sur une prise ordinaire. Nous la livrons propre et la reprenons après votre réception.'],
        sousPhotoAuto: false,
        photos: [{ src: '/site/c/materiel/bouilloire-inox-v2.webp', alt: 'Bouilloire électrique en inox sur son socle noir, sur fond blanc' }],
        sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: ['Bouilloire électrique en inox, sans fil sur son socle', 'Contenance : 1,5 litre', 'Arrêt automatique', 'Prix : 5,90 € TTC la location'] }],
        details: ['Hors frais de livraison.', ...caution],
        ordre: (ref?.ordre ?? 0) + 0.01, seoTitre: '', seoDescription: '', createdAt: new Date().toISOString() });
    }
    await store.set('_migr/bouilloireInox1', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-30) : la bouilloire prend la photo envoyée par Jean-Luc (fond blanc), marque effacée.
     Seule la photo change : prix, minimum et textes modifiés au back-office sont gardés. */
  if (!(await store.get('_migr/bouilloirePhoto2'))) {
    const SLUG = 'bouilloire-electrique-inox-1-5-l', b = await store.get('produits/' + SLUG);
    if (b) await store.set('produits/' + SLUG, { ...b, photos: [{ src: '/site/c/materiel/bouilloire-inox-v2.webp', alt: 'Bouilloire électrique en inox sur son socle noir, sur fond blanc' }, ...(b.photos || []).filter(x => !/bouilloire-inox-1-5-l\.webp/.test(x?.src || ''))] });
    await store.set('_migr/bouilloirePhoto2', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-30) : « Stand pour bar à cocktails », petite définition sous le prix (champ description).
     Équipements repris de la fiche (table, nappage, vasque, décoration, planche, couteaux, shaker) + les verres demandés par Jean-Luc. */
  if (!(await store.get('_migr/standBarCocktailsDesc1'))) {
    const SLUG = 'stand-pour-bar-a-cocktails', b = await store.get('produits/' + SLUG);
    if (b) await store.set('produits/' + SLUG, { ...b, description: [STAND_BAR_DESC] });
    await store.set('_migr/standBarCocktailsDesc1', { at: new Date().toISOString() });
  }
  /* La cave de Magnolia refaite (Jean-Luc, 2026-11-25) : catégories avec photo, boissons reprises d'une carte de traiteur, champagne André Diligent en grand (server/cave.js) */
  { const n = await require('./cave').initCave(store); if (n) console.log(`[demarrage] La cave de Magnolia : ${n} boissons créées`); }
  /* une seule fois (Jean-Luc, 2026-11-25) : la fiche « Verres à vin et flûtes à champagne » devient TROIS fiches louées au rack, 36 € TTC le rack,
     achat 12 € HT le rack (coutCents en TTC, TVA 20 % comme partout) : Verres à vin (rack de 36), Flûtes à champagne (rack de 49), Verres tumbler (rack de 36).
     L'ancienne fiche est masquée et renvoie (301) vers Verres à vin ; partout où elle était proposée (open bars, Mobilier et matériel à la location),
     les nouvelles fiches prennent sa place. */
  if (!(await store.get('_migr/verresTroisRacks'))) {
    const ANCIEN = 'verres-en-verre-vin-coupes-a-champagne';
    const base = await store.get('produits/' + ANCIEN);
    if (base) {
      const caution = (base.details || []).filter(d => /caution/i.test(d));
      const VERRES = [
        { slug: 'verres-a-vin', titre: 'Verres à vin', n: 36, nom: 'verres à vin', photo: 'verres-a-vin', alt: 'Rangées de verres à vin en verre sur un comptoir de bar',
          pour: 'pour servir vos vins rouges, blancs et rosés lors d’un vin d’honneur, d’un cocktail ou d’un dîner' },
        { slug: 'flutes-a-champagne', titre: 'Flûtes à champagne', n: 49, nom: 'flûtes à champagne', photo: 'flutes-a-champagne', alt: 'Flûtes à champagne en verre alignées sur une table de réception nappée de blanc',
          pour: 'pour servir le champagne et les vins pétillants à vos invités, au vin d’honneur comme au moment des toasts' },
        { slug: 'verres-tumbler', titre: 'Verres tumbler', n: 36, nom: 'verres tumbler', photo: 'verres-tumbler', alt: 'Verres tumbler en verre empilés sur un plateau de bar',
          pour: 'pour l’eau, les softs, les jus et les cocktails, au bar comme à table' },
      ];
      let i = 0;
      for (const v of VERRES) {
        const p = { ...base, id: v.slug, slug: v.slug, titre: v.titre, statut: 'visible', fusionneDans: undefined,
          prixCents: 3600, coutCents: Math.round(1200 * 1.2) /* 12 € HT le rack */, tva: 20, prixTexte: null, unite: 'rack', min: 1, minimumTexte: null, aCompleter: false,
          extrait: `Rack de ${v.n} ${v.nom} en verre, 36 € TTC le rack.`,
          description: [`Rack de ${v.n} ${v.nom} en verre, 36 € TTC le rack.`],
          sousPhoto: [`Nos ${v.nom} en verre sont loués par rack de ${v.n}, ${v.pour}. Livrés propres dans leur rack et repris après votre événement : vous n’avez rien à laver.`],
          sousPhotoAuto: false,
          photos: [{ src: `/site/c/materiel/${v.photo}.webp`, alt: v.alt }],
          sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: [`${v.titre} en verre`, `Conditionnement : rack de ${v.n} ${v.nom}`, 'Prix : 36 € TTC le rack']}],
          details: [`Location par rack de ${v.n} ${v.nom}. Hors frais de livraison.`, ...caution],
          ordre: (base.ordre ?? 0) + i * 0.01, seoTitre: '', seoDescription: '', createdAt: new Date().toISOString() };
        delete p.seoAuto; delete p.fusionneDans;
        if (!(await store.get('produits/' + v.slug))) await store.set('produits/' + v.slug, p);
        i++;
      }
      await store.set('produits/' + ANCIEN, { ...(await store.get('produits/' + ANCIEN)), statut: 'masque', fusionneDans: 'verres-a-vin' });
      /* les fiches qui proposaient l'ancienne */
      const LIEES = [
        { slug: 'verres-a-vin', titre: 'Verres à vin', texte: 'Rack de 36 verres à vin en verre, 36 € TTC le rack.' },
        { slug: 'flutes-a-champagne', titre: 'Flûtes à champagne', texte: 'Rack de 49 flûtes à champagne en verre, 36 € TTC le rack.' },
      ];
      for (const { id, data: x } of await store.list('produits')) {
        if (!x || id === ANCIEN) continue;
        let change = false; const y = { ...x };
        if ((x.liees || []).some(l => l.slug === ANCIEN)) { y.liees = x.liees.flatMap(l => l.slug === ANCIEN ? LIEES : [l]); change = true; }
        if ((x.propositions || []).some(b => (b.slugs || []).includes(ANCIEN))) {
          y.propositions = x.propositions.map(b => ({ ...b, slugs: (b.slugs || []).flatMap(s => s === ANCIEN ? VERRES.map(v => v.slug) : [s]) })); change = true;
        }
        if (change) await store.set('produits/' + id, y);
      }
    }
    await store.set('_migr/verresTroisRacks', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-12-08) : les clients ne savaient pas combien de flûtes contient un rack : l'unité devient « rack de 49 flûtes »
     → « 36,00 € TTC / rack de 49 flûtes » partout (fiche, vignettes liées, Ma sélection, devis). Prix inchangé. */
  if (!(await store.get('_migr/flutesRack49'))) {
    const p = await store.get('produits/flutes-a-champagne');
    if (p && /^rack$/i.test(p.unite || '')) await store.set('produits/flutes-a-champagne', { ...p, unite: 'rack de 49 flûtes',
      sousPhoto: (p.sousPhoto || []).map(t => String(t).replace('flûtes à champagne en verre sont loués', 'flûtes à champagne en verre sont louées')) });
    await store.set('_migr/flutesRack49', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-25) : photos de SON tumbler (verre droit haut), vide puis avec citronnade, sur fond blanc */
  if (!(await store.get('_migr/tumblerPhotos'))) {
    const p = await store.get('produits/verres-tumbler');
    if (p) await store.set('produits/verres-tumbler', { ...p, photos: [
      { src: '/site/c/materiel/verres-tumbler-1.webp', alt: 'Verre tumbler en verre, vide, sur fond blanc' },
      { src: '/site/c/materiel/verres-tumbler-2.webp', alt: 'Verre tumbler rempli de citronnade avec glaçons et rondelles de citron' }] });
    await store.set('_migr/tumblerPhotos', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : photo principale des Verres tumbler = la sienne (serveur qui dispose les verres sur un buffet),
     les autres photos restent derrière */
  if (!(await store.get('_migr/tumblerBuffet'))) {
    const p = await store.get('produits/verres-tumbler'), SRC = '/site/c/materiel/verres-tumbler-buffet.webp';
    if (p) await store.set('produits/verres-tumbler', { ...p, photos: [
      { src: SRC, alt: 'Serveur qui dispose des verres tumbler sur un buffet nappé de blanc' }, ...(p.photos || []).filter(x => x?.src !== SRC)] });
    await store.set('_migr/tumblerBuffet', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-27) : les produits de sa brochure absents du site sont créés avec le prix de la brochure.
     Seule manquait l'enceinte Bose L1 Pro (72,00 € TTC la location, page 77), rangée à côté de la S1 Pro. */
  if (!(await store.get('_migr/enceinteL1'))) {
    const deja = (await store.list('produits')).some(d => d.data && (d.data.slug === 'enceinte-bose-l1-pro' || /\bL1\s*Pro\b/i.test(d.data.titre || '')));
    const s1 = await store.get('produits/enceinte-bose-s1-pro');
    if (!deja) {
      const texte = 'Installez une ambiance qui rassemble vos invités. Avec son format en colonne, la Bose L1 Pro accompagne les discours, les moments musicaux et les temps forts de votre réception. Livrée avec son câble XLR.';
      await store.set('produits/enceinte-bose-l1-pro', {
        id: 'enceinte-bose-l1-pro', slug: 'enceinte-bose-l1-pro', rubrique: s1?.rubrique || 'musique-animations', autresRubriques: s1?.autresRubriques || ['mobilier-a-la-location'],
        titre: 'Enceinte Bose L1 Pro', prixCents: 7200, prixTexte: '72,00 € TTC', unite: 'location', min: 1, minimumTexte: 'Quantité et conditions à confirmer',
        extrait: texte, description: [texte], photos: [{ src: '/site/c/bose-l1-pro.webp', alt: 'Enceinte colonne Bose L1 Pro avec son caisson de basses' }],
        video: null, groupes: [], variantes: [], sections: [], details: [], page: 77,
        regles: s1?.regles || { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
        ordre: (s1?.ordre ?? 90) + 1, statut: 'visible', maison: true, tva: 20, coutCents: null, allergenes: [],
        rangement: s1?.rangement || 'son-lumiere', rangements: s1?.rangements || { 'mobilier-a-la-location': 'son-lumiere' }, creeLe: new Date().toISOString(),
      });
    }
    await store.set('_migr/enceinteL1', { at: new Date().toISOString(), cree: !deja });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : le coffret mexicain (sa photo, recadrée sans le logo MT), dans Coffrets & plateaux.
     Créé MASQUÉ tant que le prix n'est pas fixé (plus jamais « Sur devis ») ; Jean-Luc l'affiche depuis le back-office. */
  if (!(await store.get('_migr/coffretMexicain'))) {
    if (!(await store.get('produits/coffret-mexicain'))) {
      const voisin = await store.get('produits/coffret-chinois-aux-neuf-saveurs');
      const texte = 'Guacamole, pico de gallo, mini tacos garnis, ailes de poulet grillées, croquettes de poulet croustillantes et chips de tortilla. Pour 8 à 10 personnes.';
      await store.set('produits/coffret-mexicain', {
        id: 'coffret-mexicain', slug: 'coffret-mexicain', rubrique: 'coffrets-plateaux', autresRubriques: [],
        titre: 'Coffret mexicain', prixCents: 8990, prixTexte: '89,90 € TTC', unite: 'coffret', min: 1, minimumTexte: 'Pour 8 à 10 personnes',
        extrait: texte, description: [texte],
        sousPhoto: ['Un coffret en bois de 9 cases aux couleurs du Mexique, à partager à l’apéritif ou au buffet :', '',
          '- **Guacamole** maison, en deux cases',
          '- **Pico de gallo** : tomates, oignons rouges et coriandre fraîche, en deux cases',
          '- **Mini tacos garnis** de bœuf épicé et de légumes du soleil, en deux cases',
          '- **Ailes de poulet grillées** et marinées',
          '- **Croquettes de poulet** croustillantes',
          '- **Chips de tortilla** pour tremper dans le guacamole et la salsa'],
        sousPhotoAuto: false,
        photos: [{ src: '/site/c/coffret-mexicain.webp', alt: 'Coffret mexicain en bois de 9 cases : guacamole, pico de gallo, mini tacos, ailes de poulet, croquettes et chips de tortilla' }],
        video: null, groupes: [], variantes: [], sections: [], details: [],
        regles: voisin?.regles || { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
        ordre: (voisin?.ordre ?? 3) + 0.5, statut: 'masque', maison: true, tva: voisin?.tva ?? 10, coutCents: null, allergenes: [],
        rangement: voisin?.rangement || null, creeLe: new Date().toISOString(),
      });
    }
    await store.set('_migr/coffretMexicain', { at: new Date().toISOString() });
  }
  /* Menu de Noël antillais (Jean-Luc, 2026-11-28) : rubrique + fiches créées une fois, retirées seules le 5 janvier 2027 (server/noel.js) */
  await require('./noel').initNoel(store);
  /* Plateaux repas (Jean-Luc, 2026-11-30) : rubrique + dix fiches créées une fois (server/plateaux-repas.js) */
  await require('./plateaux-repas').initPlateauxRepas(store);
  /* fiches techniques des plateaux : grammages et prix moyens d'Île-de-France estimés, une fois (Jean-Luc, 2026-12-02) */
  { const f = await require('./fiches-estimations').appliquer(store); if (f.length) log.log?.('[demarrage] Fiches techniques estimées : ' + f.length + ' plateaux'); }
  { const f = await require('./fiches-estimations').emballagePlateau(store); if (f.length) log.log?.('[demarrage] Fiches techniques : emballage plateau + couverts 4,60 € HT sur ' + f.length + ' plateaux'); }
  { const f = await require('./fiches-estimations').emballageBolsKraft(store); if (f.length) log.log?.('[demarrage] Fiches techniques : emballage bols kraft 2,10 € HT sur ' + f.length + ' plateaux'); }
  /* plateaux trop légers remontés à 550-600 g (Jean-Luc, 2026-12-02), une fois */
  { const f = await require('./plateaux-froids-monde').poids550(store); if (f.length) log.log?.('[demarrage] Plateaux remontés à 550-600 g : ' + f.join(', ')); }
  /* nouveaux prix des plateaux repas : 23,90 € minimum, +1 € pour les autres jusqu'à 29,90 € (Jean-Luc, 2026-12-03), une fois */
  { const f = await require('./plateaux-repas').prixEchelle(store); if (f.length) log.log?.('[demarrage] Prix des plateaux : ' + f.map(x => `${x.titre} ${x.avant / 100} → ${x.apres / 100}`).join(', ')); }
  /* gamme de 8 plateaux repas, les autres masqués (Jean-Luc, 2026-12-03), une fois */
  { const f = await require('./plateaux-repas').gamme8(store); if (f.length) log.log?.('[demarrage] Plateaux masqués (gamme de 8) : ' + f.join(', ')); }
  /* minimum des plateaux : 3 plateaux ou 100 € (Jean-Luc, 2026-12-03), textes des fiches, une fois */
  await require('./plateaux-repas').minimum3Plateaux(store);
  /* deux plateaux antillais tout composés (accras / boudin) au lieu d'un plateau à composer (Jean-Luc, 2026-12-03), une fois */
  { const f = await require('./plateaux-repas').antillaisDeux(store); if (f.length) log.log?.('[demarrage] Plateaux antillais tout composés : ' + f.join(', ')); }
  /* plateau Soleil des îles à composer : « 2 samoussas » retiré, cuisse de poulet boucané ajoutée (Jean-Luc, 2026-12-03), une fois */
  if (await require('./plateaux-repas').antillaisAComposer2(store)) log.log?.('[demarrage] Soleil des îles à composer : « 2 samoussas » retiré, poulet boucané ajouté');
  /* troisième plateau antillais tout composé : rougail saucisse (Jean-Luc, 2026-12-03), une fois */
  if (await require('./plateaux-repas').antillaisRougail(store)) log.log?.('[demarrage] Plateau Marché créole (rougail saucisse) créé');
  { const f = await require('./plateaux-repas').sansGateauEntier(store); if (f.length) log.log?.('[demarrage] Gâteau entier retiré des photos : ' + f.join(', ')); }
  if (await require('./plateaux-repas').caseCreole2Boudins(store)) log.log?.('[demarrage] Case créole : photo de 2 boudins');
  { const f = await require('./plateaux-repas').caseCreolePhotos3(store); if (f.length) log.log?.('[demarrage] Case créole : photos retirées : ' + f.join(', ')); }
  /* vignette du Soleil des îles : fondant au chocolat retiré, accras en premier (Jean-Luc, 2026-12-03), une fois */
  /* filtre Halal de la page Plateaux repas : cases pré-cochées une fois, à vérifier (Jean-Luc, 2026-12-03) */
  { const f = await require('./plateaux-froids-monde').halalPlateaux(store); if (f.length) log.log?.('[demarrage] Plateaux halal (à vérifier) : ' + f.join(', ')); }
  /* quatre plateaux végétariens et deux végans, tout composés, avec fiche technique (Jean-Luc, 2026-12-03), une fois */
  { const f = await require('./plateaux-vegetariens').creerPlateauxVegetariens(store); if (f.length) log.log?.('[demarrage] Plateaux végétariens / végans créés : ' + f.join(', ')); }
  /* deux plateaux végétariens froids de plus, à côté du Jardin potager (Jean-Luc, 2026-12-08), une fois */
  { const f = await require('./plateaux-vegetariens-froids').creer(store); if (f.length) log.log?.('[demarrage] Plateaux végétariens froids créés : ' + f.join(', ')); }
  if (await require('./plateaux-repas').soleilPhotos(store)) log.log?.('[demarrage] Photos du Soleil des îles : accras en premier, fondant retiré');
  /* plateaux repas : plat 200 g (antillais 250 g), accompagnement 300 g, composition + fiches techniques (Jean-Luc, 2026-12-03), une fois */
  await require('./plateaux-grammages').plateauxGrammages(store);
  /* plateau indien : riz pulao (riz aux petits pois) ajouté aux accompagnements (Jean-Luc, 2026-12-03), une fois */
  await require('./plateaux-grammages').rizPulao(store);
  /* « Le plateau de la semaine » à la place du « plateau du jour » (Jean-Luc, 2026-12-03), une fois */
  await require('./plateaux-grammages').plateauSemaine(store);
  /* Jean-Luc (2026-12-02) : même règle que le népalais pour le Buffet indien : plus de minimum de 5 par plat à l'unité (1 portion
     suffit), commande minimum 150 € TTC affichée dès le haut de la page, sur chaque fiche et dans la sélection (bloquée en
     dessous). Les formules buffet gardent leur minimum de personnes. Plateau indien : livré dès 150 € de commande. Une fois. */
  if (!(await store.get('_migr/indienMin150'))) {
    const now = new Date().toISOString();
    for (const { id, data: p } of await store.list('produits')) {
      if (p.sous !== 'buffet-indien' || (p.groupes || []).length) continue;
      await store.set('produits/' + id, { ...p, min: 1, minimumTexte: null, minCommandeSpeCents: 15000, minCommandeSpeNom: 'le buffet indien', updatedAt: now });
    }
    await store.set('_migr/indienMin150', { at: now });
  }
  /* Jean-Luc (2026-12-02) : finalement, les plateaux repas indien et népalais démarrent à 100 € de commande comme les autres
     (« on verra si on monte ») ; seuls les plats à l'unité indiens/népalais gardent leurs 150 €. Une fois. */
  if (!(await store.get('_migr/plateauxIndNep100'))) {
    for (const id of ['plateau-repas-palais-de-jaipur', 'plateau-repas-saveurs-de-katmandou']) {
      const pl = await store.get('produits/' + id);
      if (pl && pl.minCommandeCents === 15000) await store.set('produits/' + id, { ...pl, minCommandeCents: 10000, updatedAt: new Date().toISOString() });
    }
    await store.set('_migr/plateauxIndNep100', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : la photo des sandwichs club colorés (mini-clubs) est remplacée PARTOUT
     (fiches, rubriques, réglages du site) par sa photo du coffret bois 9 cases, recadrée sans le logo */
  if (!(await store.get('_migr/coffretPartout'))) {
    const ANCIENNE = '/site/c/cocktail7-photos/mini-clubs.webp.webp', NOUVELLE = '/site/c/coffret-bois-9-cases.webp';
    const changes = [];
    for (const parent of ['produits', 'rubriques', 'site', 'lieux']) {
      for (const { id, data } of await store.list(parent)) {
        const j = JSON.stringify(data || null);
        if (!j.includes(ANCIENNE)) continue;
        let x = JSON.parse(j.split(ANCIENNE).join(NOUVELLE));
        /* une fiche ne garde pas deux fois la même photo */
        if (x && Array.isArray(x.photos)) { const vu = new Set(); x.photos = x.photos.filter(p => { const k = (p && p.src) || p; if (vu.has(k)) return false; vu.add(k); return true; }); }
        await store.set(parent + '/' + id, x); changes.push(parent + '/' + id);
      }
    }
    log.info && log.info('Photo coffret mise à la place des mini-clubs : ' + changes.join(', '));
    await store.set('_migr/coffretPartout', { at: new Date().toISOString(), changes });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : les plateaux à partager avaient tous la même photo (le coffret, mis à la place
     de l'ancienne photo provisoire) et la même phrase. Chaque plateau reçoit sa photo et sa description ; un texte tapé
     au back-office (différent de la phrase commune) n'est jamais remplacé. Les coffrets gardent la photo du coffret. */
  if (!(await store.get('_migr/plateauxPropres'))) {
    const COMMUN = /^Wraps, fromages, charcuteries, clubs, sushis et saveurs antillaises\.?$/;
    const P = {
      'plateau-de-80-mini-clubs': ['/site/c/africain-boutique/plateau-de-mini-club-sandwichs-1.webp.webp', 'Plateau de mini clubs sandwichs triangles sur pique',
        '80 mini clubs sandwichs en triangles, sur pain de mie nature, complet et paprika : saumon fumé et aneth, comté et beurre aux noix, fromage frais au pesto et tomate.'],
      'plateau-de-48-mini-wraps': ['/site/c/africain-boutique/plateau-de-mini-wraps-1.webp.webp', 'Plateau de mini wraps roulés sur pique',
        '48 mini wraps roulés et piqués : chèvre et légumes du soleil, saumon fumé et ciboulette, poulet et poivrons, pastrami et moutarde à l’ancienne.'],
      'plateau-de-20-mini-bokits': ['/site/c/antilles-unit/produit-25.webp.webp', 'Mini bokits dorés et garnis',
        '20 mini bokits, le petit pain frit des Antilles, dorés et garnis de poulet, de bœuf ou de morue : une bouchée généreuse pour vos cocktails.'],
      'plateau-de-charcuteries': ['/site/c/plateau-charcuteries.webp', 'Plateau de charcuteries sur planche en bois',
        'Un grand plateau de charcuteries tranchées : jambon cru, jambon blanc, saucisson, coppa et rosette, avec cornichons et pain frais.'],
      'plateau-de-75-sushis': ['/site/c/japon-buffet-sushi.webp', 'Plateau de sushis et makis',
        '75 pièces de sushis, makis et californias, avec baguettes, sauce soja et wasabi.'],
    };
    for (const [slug, [src, alt, texte]] of Object.entries(P)) {
      const x = await store.get('produits/' + slug);
      if (!x) continue;
      const y = { ...x };
      const ph = (x.photos || []).filter(p => !/coffret-bois-9-cases/.test((p && p.src) || ''));
      if ((x.photos || []).length !== ph.length || !ph.length) y.photos = [{ src, alt }, ...ph.filter(p => p && p.src !== src)];
      if (!x.extrait || COMMUN.test(x.extrait)) y.extrait = texte;
      if (Array.isArray(x.description) && x.description.some(t => COMMUN.test(t))) y.description = x.description.map(t => COMMUN.test(t) ? texte : t);
      else if (!x.description || !x.description.length) y.description = [texte];
      if (JSON.stringify(y) !== JSON.stringify(x)) await store.set('produits/' + slug, y);
    }
    await store.set('_migr/plateauxPropres', { at: new Date().toISOString() });
  }
  /* Coffrets à partager (Jean-Luc, 2026-11-30) : ses photos sur fond blanc, descriptions fidèles, Plateau de bonbons (server/coffrets-photos.js) */
  await require('./coffrets-photos').initCoffretsFondBlanc(store);
  await require('./coffrets-photos').initVraiesPhotos(store);
  await require('./coffrets-photos').initCadrage2(store);
  await require('./coffrets-photos').initCharcuteries3(store);
  await require('./coffrets-photos').initCharcuteries4(store);
  await require('./coffrets-photos').initCharcuteries5(store);
  await require('./coffrets-photos').initSushis75(store);
  await require('./coffrets-photos').initBonbons79(store);
  await require('./coffrets-photos').initFromagesAop(store); // plateau de 5 fromages AOP 58 €, bonbons hors coffrets (2026-12-10)
  await require('./mini-bar-bonbons').initMiniBarBonbons(store); // mini bar à bonbons : petit chariot, 4 photos, 180 € TTC (2026-12-10)
  await require('./mini-bar-bonbons').initMiniBarBonbons90(store); // mini bar à 90 € TTC, achat 60 € TTC, 2 kg de bonbons (2026-12-10)
  await require('./centres-de-table').initCentresDeTable(store); // centres de table fleuris : 3 tailles 15 / 30 / 50 € TTC, min 5 (2026-12-12)
  await require('./plateau-sushi-assortiment').creerPlateauSushi95(store); // Plateau sushi assortiment 95 pièces, coffrets à partager, 120 € TTC, achat 60 € TTC (2026-12-10)
  await require('./plateau-sushi-assortiment').plateauSushi109(store); // plateau sushi : 85 pièces, photo avec les bouteilles de soja au milieu, 109 € TTC (2026-12-10)
  await require('./plateau-sushi-assortiment').sushis75HorsCoffrets(store); // grand plateau de sushis retiré des plateaux à partager (2026-12-10)
  await require('./vignette-sushi').vignetteSushi(store); // vignette Coffrets et plateaux = plateau sushi animé (2026-12-10)
  await require('./landings-rubriques').init(store); // Coffrets et plateaux à partager, Animations salées et sucrées en pages d'arrivée (2026-12-05)
  /* une seule fois (Jean-Luc, 2026-11-29) : photo principale du Plateau de 20 mini bokits = la sienne (plat de mini bokits
     sur un buffet nappé de blanc), les autres photos restent derrière */
  if (!(await store.get('_migr/bokitsBuffet'))) {
    const p = await store.get('produits/plateau-de-20-mini-bokits'), SRC = '/site/c/coffrets/plateau-mini-bokits-buffet.webp';
    if (p) await store.set('produits/plateau-de-20-mini-bokits', { ...p, photos: [
      { src: SRC, alt: 'Plat de mini bokits garnis sur un buffet nappé de blanc' }, ...(p.photos || []).filter(x => x?.src !== SRC)] });
    await store.set('_migr/bokitsBuffet', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-30) : Plateau de 80 mini clubs = de vrais mini-clubs en triangle sur un buffet traiteur
     (Pexels 16436249 et 16436276, Xuân Thống Trần). Les photos qui ne montrent pas de mini-clubs (mini-burgers, sushis, coffret) sont retirées. */
  if (!(await store.get('_migr/miniClubsBuffet'))) {
    const p = await store.get('produits/plateau-de-80-mini-clubs');
    if (p) await store.set('produits/plateau-de-80-mini-clubs', { ...p, photos: [
      { src: '/site/c/coffrets/mini-clubs-buffet-olives-vertes.webp', alt: 'Mini clubs sandwichs en triangle piqués d’une olive, sur un buffet traiteur' },
      { src: '/site/c/coffrets/mini-clubs-buffet-olives-noires.webp', alt: 'Plat de mini clubs sandwichs en triangle jambon fromage sur un buffet' },
    ] });
    await store.set('_migr/miniClubsBuffet', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : la fiche Barman avait une photo qui ne s'affichait pas (lien Pexels externe) →
     même photo, gardée sur le site ; et les deux forfaits DJ ont chacun leur photo (le 7 h en prenait la même que le 4 h) */
  if (!(await store.get('_migr/barmanDjPhotos'))) {
    const b = await store.get('produits/barman');
    if (b) {
      const ph = (b.photos || []).filter(p => !/pexels/.test((p && p.src) || ''));
      await store.set('produits/barman', { ...b, photos: [{ src: '/site/c/personnel-barman.webp', alt: 'Barman qui sert un cocktail au bar' }, ...ph] });
    }
    const d4 = await store.get('produits/dj-forfait-4-heures'), d7 = await store.get('produits/dj-forfait-7-heures');
    const src = p => ((p && p.photos && p.photos[0]) || {}).src || '';
    if (d7 && (!src(d7) || src(d7) === src(d4))) {
      await store.set('produits/dj-forfait-7-heures', { ...d7, photos: [{ src: '/site/c/dj-forfait-7-heures.webp', alt: 'DJ aux platines pendant une soirée, la piste pleine' }, ...(d7.photos || []).filter(p => p && p.src !== src(d4))] });
    }
    await store.set('_migr/barmanDjPhotos', { at: new Date().toISOString() });
  }
  // Open bar vins et champagnes : la vidéo de fête (confettis) remplacée par une photo classique de service du champagne (Jean-Luc, 2026-11-28).
  if (!(await store.get('_migr/openBarChampagnePhoto'))) {
    const o = await store.get('produits/open-bar-vins-et-champagnes');
    if (o) {
      const { video, ...reste } = o;
      const garde = video && !/open-bar-champagne\.mp4/.test(video.src || '') ? { video } : {};
      await store.set('produits/open-bar-vins-et-champagnes', { ...reste, ...garde, photos: [{ src: '/site/c/open-bar-champagne-service.webp', alt: 'Maître d’hôtel qui sert le champagne dans des flûtes' }, ...(o.photos || [])] });
    }
    await store.set('_migr/openBarChampagnePhoto', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-28) : le Cocktail Premium Magnolia ne comprend PAS d'huîtres : textes et photos d'huîtres retirés */
  if (!(await store.get('_migr/premiumSansHuitres'))) {
    const p = await store.get('produits/cocktail-premium-magnolia');
    if (p) {
      const huitre = /hu[iî]tres?|oyster/i;
      const nettoie = t => typeof t !== 'string' || !huitre.test(t) ? t : t
        .replace(/\s*(?:,|et)\s+(?:les|des|de)?\s*hu[iî]tres[^.,;\n]*/gi, '')
        .split(/(?<=[.!?])\s+/).filter(ph => !huitre.test(ph)).join(' ').trim();
      const y = { ...p };
      for (const k of ['extrait', 'sousPhoto', 'seoDescription', 'seoTitre', 'accroche']) if (typeof y[k] === 'string') y[k] = nettoie(y[k]);
      if (Array.isArray(y.description)) y.description = y.description.map(nettoie).filter(Boolean);
      if (Array.isArray(y.details)) y.details = y.details.map(nettoie).filter(Boolean);
      if (Array.isArray(y.sections)) y.sections = y.sections.filter(sc => !huitre.test(sc.titre || '')).map(sc => ({ ...sc, items: (sc.items || []).filter(i => !huitre.test(typeof i === 'string' ? i : JSON.stringify(i))) }));
      if (Array.isArray(y.photos)) y.photos = y.photos.filter(ph => !huitre.test(((ph && ph.src) || '') + ' ' + ((ph && ph.alt) || '')));
      if (JSON.stringify(y) !== JSON.stringify(p)) await store.set('produits/cocktail-premium-magnolia', y);
    }
    await store.set('_migr/premiumSansHuitres', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-28, le soir) : le Cocktail Premium Magnolia comprend maintenant, par personne,
     2 huîtres pleine mer, 30 g de crevettes grises et 30 g de bulots. Prix inchangé (64,90 € TTC). Un texte tapé à la main est gardé : la phrase est ajoutée. */
  if (!(await store.get('_migr/premiumFruitsDeMer'))) {
    const p = await store.get('produits/cocktail-premium-magnolia');
    if (p) {
      const FDM = 'Par personne : 2 huîtres pleine mer, 30 g de crevettes grises et 30 g de bulots.';
      const deja = t => /crevettes grises/i.test(t || '');
      const y = { ...p };
      const ex = String(y.extrait || '').trim();
      if (!deja(ex)) y.extrait = !ex || /^22 pièces raffinées\.?$/i.test(ex) ? '22 pièces raffinées, 2 huîtres pleine mer, 30 g de crevettes grises et 30 g de bulots par personne.' : ex + ' ' + FDM;
      const d = Array.isArray(y.description) ? y.description.filter(Boolean) : [];
      if (!d.some(deja)) y.description = (d.length === 1 && /^22 pièces raffinées\.?$/i.test(d[0].trim())) ? ['22 pièces raffinées : canapés, mini-pièces froides et chaudes, et 6 pièces sucrées.', FDM] : [...d, FDM];
      if (typeof y.sousPhoto === 'string' && y.sousPhoto.trim() && !deja(y.sousPhoto)) y.sousPhoto = y.sousPhoto.replace(/\s+$/, '') + '\n\n**HUÎTRES & FRUITS DE MER**\n- 2 huîtres pleine mer par personne\n- 30 g de crevettes grises par personne\n- 30 g de bulots par personne';
      const ORDRE_ALL = ['Gluten', 'Crustacés', 'Œufs', 'Poissons', 'Arachides', 'Soja', 'Lait', 'Fruits à coque', 'Céleri', 'Moutarde', 'Sésame', 'Sulfites', 'Lupin', 'Mollusques'];
      if (Array.isArray(y.allergenes)) y.allergenes = [...new Set([...y.allergenes, 'Crustacés', 'Mollusques'])].sort((a, b) => (ORDRE_ALL.indexOf(a) + 99) % 99 - (ORDRE_ALL.indexOf(b) + 99) % 99);
      if (JSON.stringify(y) !== JSON.stringify(p)) await store.set('produits/cocktail-premium-magnolia', y);
    }
    await store.set('_migr/premiumFruitsDeMer', { at: new Date().toISOString() });
  }
  /* une seule fois (Jean-Luc, 2026-11-29) : plus de fruits de mer dans le Cocktail Premium Magnolia (ni huîtres, ni crevettes grises, ni bulots).
     À la place : une animation stand de saumon fumé pendant toute la durée du buffet. Photos d'huîtres retirées de la galerie,
     photos du bar à saumon fumé (médias de Jean-Luc) en tête. Même jour : en dessert, une corbeille de fruits de saison de 7 kg
     (photo juste après le saumon, ligne dans le détail du menu). Le reste du texte tapé dans le back-office est gardé. Prix inchangé. */
  if (!(await store.get('_migr/premiumSaumonFume'))) {
    const p = await store.get('produits/cocktail-premium-magnolia');
    if (p) {
      const MER = /hu[iî]tres?|oyster|crevettes grises|bulots?|glace pil[ée]e/i;
      const TITRE = /(?:notre\s+)?plateaux?\s+(?:de\s+)?fruits\s+de\s+mer|hu[iî]tres\s*&\s*fruits\s+de\s+mer/i;
      const STAND = 'Animation saumon fumé pendant toute la durée du buffet : le saumon est tranché devant vos invités et servi sur toasts, au fil des envies.';
      const CORB = 'Une corbeille de fruits de saison de 7 kg';
      const nette = t => {
        if (typeof t !== 'string' || !MER.test(t)) return t;
        t = t.replace(/\s*Par personne : 2 huîtres pleine mer, 30 g de crevettes grises et 30 g de bulots\.?/g, '')
          .replace(/22 pièces raffinées, 2 huîtres pleine mer, 30 g de crevettes grises et 30 g de bulots par personne\.?/g, '22 pièces raffinées et une animation saumon fumé pendant tout le buffet.')
          .replace(/,?\s*accompagnées\s+d[’']\s*hu[iî]tres/gi, ', accompagnées d’une animation saumon fumé')
          .replace(/\s+(?:et\s+)?(?:les|des)\s+hu[iî]tres(?:\s+de\s+Marc\s+AUGUET)?/gi, ' et une animation saumon fumé');
        return t.split(/(?<=[.!?])\s+/).filter(ph => !MER.test(ph)).join(' ').trim();
      };
      const y = { ...p };
      for (const k of ['extrait', 'seoDescription', 'seoTitre', 'accroche']) if (typeof y[k] === 'string') y[k] = nette(y[k]);
      if (typeof y.extrait === 'string' && !/saumon fumé/i.test(y.extrait)) y.extrait = (y.extrait ? y.extrait.replace(/\s*$/, ' ') : '') + 'Avec une animation saumon fumé pendant tout le buffet.';
      if (Array.isArray(y.description)) {
        y.description = y.description.map(nette).filter(Boolean);
        if (!y.description.some(t => /animation saumon fumé/i.test(t))) y.description.push(STAND);
        if (!y.description.some(t => /corbeille de fruits/i.test(t))) y.description.push('En dessert, en plus des pièces sucrées : une corbeille de fruits de saison de 7 kg.');
      }
      if (Array.isArray(y.details)) y.details = y.details.map(nette).filter(Boolean);
      if (Array.isArray(y.sections)) y.sections = y.sections.filter(sc => !TITRE.test(sc.titre || '')).map(sc => ({ ...sc, items: (sc.items || []).filter(i => !MER.test(typeof i === 'string' ? i : JSON.stringify(i))) }));
      if (typeof y.sousPhoto === 'string' && y.sousPhoto.trim()) {
        const out = []; let place = false, saute = false;
        for (const l of y.sousPhoto.split('\n')) {
          if (TITRE.test(l)) {
            if (!place) { out.push(l.replace(TITRE, 'NOTRE STAND DE SAUMON FUMÉ'), '- ' + STAND); place = true; }
            saute = true; continue;
          }
          if (saute) { if (!l.trim()) { out.push(l); continue; } if (MER.test(l)) continue; if (!/^[-•]\s+/.test(l)) saute = false; }
          if (MER.test(l)) { const n = nette(l); if (n && !/^[-•]\s*$/.test(n)) out.push(n); continue; }
          out.push(l);
        }
        /* corbeille de fruits : à la fin du bloc des desserts / pièces sucrées, sinon un petit bloc à la fin */
        if (!out.some(l => /corbeille de fruits/i.test(l))) {
          const t = out.findIndex(l => !/^[-•]\s+/.test(l) && /sucr[ée]es|desserts?|douceurs/i.test(l) && l.trim().length < 90);
          if (t >= 0) { let j = t + 1; while (j < out.length && (/^[-•]\s+/.test(out[j]) || (!out[j].trim() && /^[-•]\s+/.test(out[j + 1] || '')))) j++; out.splice(j, 0, '- ' + CORB); }
          else out.push('', '**DESSERT**', '- ' + CORB);
        }
        if (!place) {
          const i = out.findIndex(l => /mini[\s-]*pi[eè]ces\s+froides/i.test(l));
          const bloc = ['**NOTRE STAND DE SAUMON FUMÉ**', '- ' + STAND, ''];
          if (i >= 0) out.splice(i, 0, ...bloc); else out.push('', ...bloc);
        }
        y.sousPhoto = out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
      }
      const ORDRE_ALL = ['Gluten', 'Crustacés', 'Œufs', 'Poissons', 'Arachides', 'Soja', 'Lait', 'Fruits à coque', 'Céleri', 'Moutarde', 'Sésame', 'Sulfites', 'Lupin', 'Mollusques'];
      if (Array.isArray(y.allergenes)) y.allergenes = [...new Set([...y.allergenes.filter(a => a !== 'Mollusques'), 'Poissons'])].sort((a, b) => (ORDRE_ALL.indexOf(a) + 99) % 99 - (ORDRE_ALL.indexOf(b) + 99) % 99);
      const SAUMON = [{ src: '/site/c/three-bars/saumon-hero-clean.webp.webp', alt: 'Stand de saumon fumé : le saumon tranché devant les invités' }, { src: '/site/c/three-bars/saumon-detail-clean.webp.webp', alt: 'Toasts de saumon fumé à l’aneth' }];
      const gardees = (Array.isArray(y.photos) ? y.photos : []).filter(ph => !/hu[iî]tre|oyster|seafood30|fruits-de-mer|plateau-fruits/i.test(((ph && ph.src) || '') + ' ' + ((ph && ph.alt) || '')) && !SAUMON.some(s => s.src === (ph && ph.src)));
      const CORBP = { src: '/site/c/corbeilles/saison-1.webp', alt: 'Corbeille de fruits de saison de 7 kg : bananes, ananas, oranges, raisin et kiwis' };
      y.photos = [SAUMON[0], CORBP, SAUMON[1], ...gardees.filter(ph => ph.src !== CORBP.src)];
      if (y.video && /hu[iî]tre|oyster/i.test(JSON.stringify(y.video))) y.video = null;
      if (JSON.stringify(y) !== JSON.stringify(p)) await store.set('produits/cocktail-premium-magnolia', y);
    }
    await store.set('_migr/premiumSaumonFume', { at: new Date().toISOString() });
  }
  /* Jean-Luc (2026-11-29) : en tête de la galerie du Cocktail Premium, une VIDÉO de saumon fumé servi (pas une photo).
     Vraie vidéo libre Pexels 33391486, recadrée en 4:3, muette (data/credits-videos-animations.md). Une fois ; une vidéo choisie
     ensuite à la main dans le back-office n'est pas touchée. */
  if (!(await store.get('_migr/premiumVideoSaumon'))) {
    const p = await store.get('produits/cocktail-premium-magnolia');
    if (p && (!p.video || !p.video.src || /hu[iî]tre|oyster/i.test(JSON.stringify(p.video)))) {
      await store.set('produits/cocktail-premium-magnolia', { ...p, video: { src: '/site/v/animations/saumon-fume-service.mp4', poster: '/site/v/animations/saumon-fume-service.jpg' } });
    }
    await store.set('_migr/premiumVideoSaumon', { at: new Date().toISOString() });
  }
  /* Jean-Luc (2026-11-29, 2e passage) : la « Description sous le prix » (sousPhoto) est un TABLEAU de lignes, que les reprises
     précédentes ne lisaient pas : les huîtres y restaient. Une fois : huîtres retirées partout, stand de saumon fumé pendant 1 h,
     cocktail en 20 pièces (14 salées + 6 sucrées), corbeille de fruits de saison de 7 kg en dessert. Prix inchangé. */
  if (!(await store.get('_migr/premiumVingtPieces'))) {
    const p = await store.get('produits/cocktail-premium-magnolia');
    if (p) {
      const MER = /hu[iî]tres?|oyster|crevettes grises|bulots?|glace pil[ée]e|fruits de mer/i;
      const STAND = 'Animation saumon fumé pendant 1 h : le saumon est tranché devant vos invités et servi sur toasts, au fil des envies.';
      const CORB = 'Une généreuse corbeille de fruits de saison de 7 kg, pour sublimer votre buffet sucré et régaler vos invités.';
      const PUCE = /^[-•]\s+/;
      const vingt = t => typeof t !== 'string' ? t : t.replace(/\b22 pièces/gi, '20 pièces').replace(/\b16 PIÈCES SALÉES/g, '14 PIÈCES SALÉES').replace(/\b16 pièces salées/gi, '14 pièces salées')
        .replace(/pendant toute la durée du buffet/gi, 'pendant 1 h').replace(/pendant tout le buffet/gi, 'pendant 1 h');
      const nette = t => {
        if (typeof t !== 'string') return t;
        t = vingt(t).replace(/,?\s*accompagnées\s+d[’']\s*hu[iî]tres/gi, ', accompagnées d’un stand de saumon fumé et d’une généreuse corbeille de fruits de saison');
        return MER.test(t) ? t.split(/(?<=[.!?])\s+/).filter(ph => !MER.test(ph)).join(' ').trim() : t;
      };
      const y = { ...p };
      y.extrait = '20 pièces raffinées, un stand de saumon fumé pendant 1 h et une généreuse corbeille de fruits de saison de 7 kg.';
      y.description = ['20 pièces raffinées : 14 pièces salées (canapés, mini-pièces froides et chaudes) et 6 pièces sucrées.', STAND, 'En dessert : ' + CORB.charAt(0).toLowerCase() + CORB.slice(1)];
      for (const k of ['seoDescription', 'seoTitre', 'accroche']) if (typeof y[k] === 'string') y[k] = nette(y[k]);
      if (y.seoAuto && typeof y.seoAuto === 'object') y.seoAuto = Object.fromEntries(Object.entries(y.seoAuto).map(([k, v]) => [k, nette(v)]));
      if (Array.isArray(y.details)) y.details = y.details.map(nette).filter(Boolean);
      /* description sous le prix : tableau de lignes (ou ancien texte) */
      const lignes = Array.isArray(y.sousPhoto) ? y.sousPhoto.flatMap(l => String(l ?? '').split('\n')) : typeof y.sousPhoto === 'string' ? y.sousPhoto.split('\n') : [];
      if (lignes.some(l => l.trim())) {
        const TITRE = /(?:notre\s+)?plateaux?\s+(?:de\s+)?fruits\s+de\s+mer|hu[iî]tres\s*&\s*fruits\s+de\s+mer|notre\s+stand\s+de\s+saumon\s+fum[ée]/i;
        const out = []; let place = false, saute = false;
        for (const l0 of lignes) {
          const l = vingt(l0);
          if (TITRE.test(l)) { if (!place) { out.push(l.replace(TITRE, 'NOTRE STAND DE SAUMON FUMÉ'), '- ' + STAND); place = true; } saute = true; continue; }
          if (saute) { if (!l.trim()) { out.push(l); saute = false; continue; } if (PUCE.test(l)) continue; saute = false; }
          if (/corbeille de fruits/i.test(l) && !/accompagnées/i.test(l)) continue; /* remise proprement plus bas */
          if (/^\s*\*\*\s*CORBEILLE DE FRUITS/i.test(l)) continue;
          if (MER.test(l)) { const n = nette(l); if (n && !/^[-•]\s*$/.test(n)) out.push(n); continue; }
          out.push(l);
        }
        if (!place) { const i = out.findIndex(l => /mini[\s-]*pi[eè]ces\s+froides/i.test(l)); const bloc = ['**NOTRE STAND DE SAUMON FUMÉ**', '- ' + STAND, '']; if (i >= 0) out.splice(i, 0, ...bloc); else out.push('', ...bloc); }
        while (out.length && !out[out.length - 1].trim()) out.pop();
        out.push('', '**CORBEILLE DE FRUITS DE SAISON**', '- ' + CORB);
        const net = out.filter((l, i) => l.trim() || (out[i - 1] || '').trim());
        y.sousPhoto = Array.isArray(y.sousPhoto) ? net : net.join('\n');
      }
      if (JSON.stringify(y) !== JSON.stringify(p)) await store.set('produits/cocktail-premium-magnolia', y);
    }
    await store.set('_migr/premiumVingtPieces', { at: new Date().toISOString() });
  }

  /* ---------- titres et descriptions « dans Google » (Jean-Luc, 2026-11-24) ----------
     À chaque démarrage : les cases vides des produits, rubriques et spécialités sont remplies (jamais un texte tapé à la main).
     Puis l'IA réécrit en arrière-plan les textes de produits posés par le modèle simple (une seule fois par produit). */
  const espacesSeo = t => String(t || '').replace(/\s+/g, ' ').trim();
  async function remplirSeoCatalogue() {
    const prods = await store.list('produits'), ec = SEO.extraitsCommuns(prods.map(d => d.data));
    let n = 0;
    for (const { id, data: p } of prods) { if (p && SEO.remplirProduit(p, { extraitsCommuns: ec })) { await store.set('produits/' + id, p); n++; } }
    for (const { id, data: r } of await store.list('rubriques')) { if (r && SEO.remplirRubrique(r)) { await store.set('rubriques/' + id, r); n++; } }
    if (n) log.log?.(`[google] ${n} fiche(s) : titre ou description Google rempli automatiquement`);
    return n;
  }
  await remplirSeoCatalogue();
  /* fiches dont un texte Google vient encore du modèle simple : l'IA peut l'améliorer */
  const seoAAmeliorer = p => p?.seoAuto && !p.seoAuto.ia && (p.seoAuto.essais || 0) < 2 && (('titre' in p.seoAuto && p.seoTitre === p.seoAuto.titre) || ('description' in p.seoAuto && p.seoDescription === p.seoAuto.description));
  let seoIaEnCours = null;
  async function seoIaLot({ taille = 20, maxLots = 100 } = {}) {
    if (!ia.actif) return 0;
    let faits = 0;
    for (let lot = 0; lot < maxLots; lot++) {
      const c = await cat.get();
      const nomsRub = Object.fromEntries(c.rubriques.map(r => [r.slug, r.nom])), nomsSous = Object.fromEntries(c.rubriques.flatMap(r => (r.sous || []).map(x => [x.slug, x.nom])));
      const tous = (await store.list('produits')).filter(d => d.data);
      const file = tous.filter(d => seoAAmeliorer(d.data)).sort((a, b) => (a.data.statut === 'masque') - (b.data.statut === 'masque')).slice(0, taille);
      if (!file.length) break;
      let rep;
      try { rep = IA.json(await ia.demander(SEO.promptSeo(file.map(d => SEO.infosIa({ ...d.data, slug: d.id }, nomsRub, nomsSous))), { effort: 'low', maxTokens: 8000, usage: 'Textes Google du catalogue (automatique)', auto: true })); }
      catch (e) {
        log.error?.('[google ia]', e.message);
        for (const d of file) { const p = await store.get('produits/' + d.id); if (p?.seoAuto) await store.set('produits/' + d.id, { ...p, seoAuto: { ...p.seoAuto, essais: (p.seoAuto.essais || 0) + 1 } }); }
        break;
      }
      const parSlug = new Map((Array.isArray(rep) ? rep : []).map(x => [String(x?.slug || ''), x]));
      const pris = new Set(tous.filter(d => !file.some(f => f.id === d.id)).map(d => d.data.seoTitre).filter(Boolean));
      for (const d of file) {
        const p = await store.get('produits/' + d.id); if (!p) continue;
        const r = parSlug.get(d.id) || {}, auto = { ...(p.seoAuto || {}) };
        let t = SEO.titreValide(r.titre), desc = SEO.descriptionValide(r.description);
        if (t && pris.has(t)) t = null;
        /* seulement les cases encore égales au texte automatique : un texte tapé entre-temps est gardé */
        if (t && 'titre' in auto && p.seoTitre === auto.titre) { p.seoTitre = t; auto.titre = t; pris.add(t); }
        if (desc && 'description' in auto && p.seoDescription === auto.description) { p.seoDescription = desc; auto.description = desc; }
        if (t || desc) { auto.ia = true; faits++; } else auto.essais = (auto.essais || 0) + 1;
        p.seoAuto = auto;
        await store.set('produits/' + d.id, p);
      }
      cat.invalidate();
    }
    if (faits) log.log?.(`[google ia] ${faits} produit(s) : titre et description Google rédigés par l'IA`);
    return faits;
  }
  /* « Description sous la photo » vide : 2-3 phrases écrites une seule fois par l'IA (Jean-Luc, 2026-11-24).
     `sousPhotoAuto` = { texte } une fois posée (même vidée ensuite à la main, on ne la remet pas), { essais } si l'IA a échoué. */
  const sousPhotoVide = p => !(Array.isArray(p?.sousPhoto) ? p.sousPhoto : [p?.sousPhoto]).some(x => String(x || '').trim());
  const sousPhotoAFaire = p => p && sousPhotoVide(p) && !p.sousPhotoAuto?.texte && (p.sousPhotoAuto?.essais || 0) < 2;
  async function sousPhotoIaLot({ taille = 15, maxLots = 100 } = {}) {
    if (!ia.actif) return 0;
    let faits = 0;
    for (let lot = 0; lot < maxLots; lot++) {
      const c = await cat.get();
      const nomsRub = Object.fromEntries(c.rubriques.map(r => [r.slug, r.nom])), nomsSous = Object.fromEntries(c.rubriques.flatMap(r => (r.sous || []).map(x => [x.slug, x.nom])));
      const file = (await store.list('produits')).filter(d => sousPhotoAFaire(d.data)).sort((a, b) => (a.data.statut === 'masque') - (b.data.statut === 'masque')).slice(0, taille);
      if (!file.length) break;
      let rep;
      try { rep = IA.json(await ia.demander(TXT.promptSousPhoto(file.map(d => TXT.infosProduit({ ...d.data, slug: d.id }, nomsRub, nomsSous))), { effort: 'low', maxTokens: 12000, usage: 'Descriptions du catalogue (automatique)', auto: true })); }
      catch (e) {
        log.error?.('[sous la photo ia]', e.message);
        for (const d of file) { const p = await store.get('produits/' + d.id); if (p) await store.set('produits/' + d.id, { ...p, sousPhotoAuto: { ...(p.sousPhotoAuto || {}), essais: (p.sousPhotoAuto?.essais || 0) + 1 } }); }
        break;
      }
      const parSlug = new Map((Array.isArray(rep) ? rep : []).map(x => [String(x?.slug || ''), x]));
      for (const d of file) {
        const p = await store.get('produits/' + d.id); if (!p) continue;
        if (!sousPhotoVide(p)) continue; /* écrite à la main entre-temps */
        const t = TXT.texteValide(parSlug.get(d.id)?.texte);
        if (t) { p.sousPhoto = [t]; p.sousPhotoAuto = { texte: t }; faits++; }
        else p.sousPhotoAuto = { ...(p.sousPhotoAuto || {}), essais: (p.sousPhotoAuto?.essais || 0) + 1 };
        await store.set('produits/' + d.id, p);
      }
      cat.invalidate();
    }
    if (faits) log.log?.(`[sous la photo ia] ${faits} produit(s) : description sous la photo rédigée par l'IA`);
    return faits;
  }
  /* mémoire des adresses des QR codes de la brochure (server/qr-memoire.js) : notée au démarrage puis après chaque
     création, modification ou suppression de fiche, pour qu'un QR code imprimé retrouve toujours sa fiche ou sa rubrique */
  let qrmMinuteur = null;
  const noterQr = (delai = 1500) => { clearTimeout(qrmMinuteur); qrmMinuteur = setTimeout(() => QRM.memoriser(store).catch(e => log.error?.('[qr memoire]', e)), delai); qrmMinuteur.unref?.(); };
  await QRM.memoriser(store).catch(e => log.error?.('[qr memoire]', e));
  /* une seule tâche à la fois ; relancée après chaque création ou modification de produit */
  const lancerSeoIa = () => {
    if (!ia.actif || seoIaEnCours) return seoIaEnCours;
    seoIaEnCours = seoIaLot().catch(e => log.error?.('[google ia]', e)).then(() => sousPhotoIaLot()).catch(e => log.error?.('[sous la photo ia]', e)).finally(() => { seoIaEnCours = null; });
    return seoIaEnCours;
  };
  if (!opts.noTimers && env.JP_NO_TIMERS !== '1') setTimeout(lancerSeoIa, 30e3).unref?.();

  /* ---------- journal d'activité chaîné (toute modification se voit) ---------- */
  let auditQueue = Promise.resolve();
  /* « 🏷 Modification prix et produit » (Jean-Luc, 2026-12-18) : chaque création de fiche et chaque prix changé, par qui, quand (server/journal-produits.js) */
  const JPROD = require('./journal-produits').createJournal(store, { log });
  function audit(ctx, op, p, resume = '') {
    if (ctx && typeof ctx === 'object') ctx._note = true; /* la requête a déjà sa ligne : le filet ci-dessous n'en ajoute pas */
    auditQueue = auditQueue.then(async () => {
      const meta = (await store.get('_auditmeta/last')) || { hash: '0'.repeat(64), n: 0 };
      const n = meta.n + 1;
      const row = { n, at: new Date().toISOString(), uid: ctx.uid, who: (ctx.name || ctx.email || '') + (ctx.stockSeul && !ctx.compte ? ' (lien Stock)' : ''), op, path: p, resume, prev: meta.hash };
      row.hash = sha(JSON.stringify(row));
      await store.set('_audit/' + String(n).padStart(10, '0'), row);
      await store.set('_auditmeta/last', { hash: row.hash, n });
    }).catch(e => log.error?.('[journal]', e.message));
    return auditQueue;
  }

  /* ---------- temps passé sur le back-office (Jean-Luc, 2026-11-26) ----------
     Estimation : la page envoie un signe toutes les minutes tant que la personne s'en sert (clic, frappe,
     défilement) et que l'onglet est visible ; après PAUSE sans signe, le compteur s'arrête.
     2026-11-28 : 10 minutes sans geste au lieu de 5 (lecture d'un devis, appel client) et le site compte aussi
     quand on est connecté à l'équipe (vérifier une page après une modification, c'est du travail).
     Une plage = [début, fin] en millisecondes, rangée par personne et par jour (heure de Paris). */
  const PRES_PAUSE = 11 * 60e3, PRES_ECRIT = 55e3;
  const jourParis = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const presMem = new Map(); /* uid -> { cle, doc, ecrit } */
  let presQueue = Promise.resolve();
  function presence(ctx, t = Date.now(), zone = '') {
    const z = /^[a-z][a-z0-9-]{0,24}$/.test(zone) ? zone : 'autre';
    if (!ctx?.uid) return presQueue;
    presQueue = presQueue.then(async () => {
      const jour = jourParis(t), cle = '_presence/' + ctx.uid + '_' + jour;
      let m = presMem.get(ctx.uid);
      if (!m || m.cle !== cle) { m = { cle, doc: (await store.get(cle)) || { uid: ctx.uid, jour, plages: [] }, ecrit: 0 }; presMem.set(ctx.uid, m); }
      const d = m.doc, der = d.plages[d.plages.length - 1];
      d.who = ctx.name || ctx.email || d.who || '';
      let neuve = false;
      /* temps par rubrique (Jean-Luc, 2026-12-06 : « quel que soit l'endroit… commercial, gestion de stock ») */
      const zones = d.zones || (d.zones = {});
      if (der && t >= der[0] && t - der[1] <= PRES_PAUSE) { if (t > der[1]) zones[z] = (zones[z] || 0) + (t - der[1]); der[1] = Math.max(der[1], t); }
      else if (!der || t > der[1]) { d.plages.push([t, t]); neuve = true; zones[z] = (zones[z] || 0) + 60e3; }
      if (neuve || t - m.ecrit >= PRES_ECRIT) { m.ecrit = t; await store.set(cle, d); }
    }).catch(e => log.error?.('[présence]', e.message));
    return presQueue;
  }
  /* minutes d'une journée : chaque plage compte au moins la minute de son dernier signe */
  const minutesPresence = d => Math.round((d.plages || []).reduce((s, [a, b]) => s + Math.max(0, b - a) + 60e3, 0) / 60e3);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.set('X-Frame-Options', 'SAMEORIGIN');
    res.set('X-Version', views.V); /* le back-office se recharge seul après une mise en ligne */
    req.cookies = Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => { try { return [k, decodeURIComponent(v.join('='))]; } catch { return [k, '']; } }));
    next();
  });
  const setCookie = (res, name, val, maxAgeSec) => res.append('Set-Cookie', `${name}=${encodeURIComponent(val)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax${prod ? '; Secure' : ''}`);

  app.use(async (req, res, next) => {
    try {
      req.ctx = { role: 'visitor' };
      const tok = req.cookies.mg_s;
      if (tok) {
        const s = await store.get('_sessions/' + sha(tok));
        if (s && s.expires > Date.now()) {
          const u = await store.get('_users/' + s.userId);
          if (u && !u.disabled) req.ctx = { uid: s.userId, role: u.role, email: u.email, name: u.name, session: sha(tok), droits: DR.droitsDe(u), partage: DR.partageDe(u) };
        }
      }
      /* lien « application » de la gestion des stocks (server/stock-lien.js) : seulement le stock, au nom de la personne */
      if (req.cookies[SL.COOKIE] && req.get('x-mg-app') !== 'admin' && (req.ctx.role === 'visitor' || req.get('x-mg-app') === 'stock')) { const c = await SL.ctxStock(store, req); if (c) req.ctx = c; }
      if (SL.refuseHorsStock(req)) return res.status(403).json({ error: 'Ce lien donne accès seulement à la gestion des stocks.' });
      const ct = req.cookies.mg_c;
      if (ct) { const s = await store.get('_csessions/' + sha(ct)); if (s && s.expires > Date.now()) req.client = { id: s.clientId, session: sha(ct) }; }
      next();
    } catch (e) { next(e); }
  });

  app.use(iaConso.middleware); /* chaque appel à l'IA sait qui l'a demandé et depuis quel écran (compteur des dépenses) */

  /* Filet du journal (Jean-Luc, 2026-12-06 : « tout ce qui sera fait, je veux absolument savoir ce que chacun a fait ») :
     chaque ajout / modification / suppression réussi dans le back-office ou l'appli Stock est noté, même si sa route
     n'écrit pas elle-même dans le journal. Les simples signes de vie et la voix lue ne sont pas notés. */
  const RUBRIQUES = { devis: 'Devis', factures: 'Factures', clients: 'Contacts', entreprises: 'Entreprises', demandes: 'Nouvelles opportunités', stocks: 'Gestion des stocks', produits: 'Catalogue', catalogue: 'Catalogue', rubriques: 'Catalogue', lieux: 'Lieux', site: 'Photos & textes du site', avis: 'Avis clients', blog: 'Blog', medias: 'Médiathèque', plateaux: 'Plateaux repas', prepa: 'Bon de commande', 'prepa-kits': 'Bon de commande', metro: 'Gestion des plateaux', promos: 'Offre promo', bons: 'Bons d’achat', remarketing: 'Remarketing', 'relance-anniv': 'Relance anniversaire', 'relance-un-an': 'Relance anniversaire', tarifs: 'Tarif partenaire', agenda: 'Agenda', alertes: 'Gestion des alertes', entreprise: 'Mon entreprise', equipe: 'Équipe & activité', 'heures-sup': 'Heures de travail', ia: 'IA', voix: 'Voix', sources: 'Sources', 'micro-ondes': 'Micro-ondes', 'mandats-sepa': 'Mandats SEPA', 'comptes-demandes': 'Comptes clients' };
  const SANS_FILET = /^\/api\/admin\/(actions\/presence|voix$|voix\/etat|stocks\/voix)/;
  app.use((req, res, next) => {
    if (!/^(POST|PUT|PATCH|DELETE)$/.test(req.method) || !req.path.startsWith('/api/admin/') || SANS_FILET.test(req.path)) return next();
    const chemin = req.path, methode = req.method; /* figés ici : le routeur /api/admin raccourcit req.path ensuite */
    res.on('finish', () => {
      const ctx = req.ctx; if (!ctx?.uid || ctx._note || res.statusCode >= 400) return;
      const seg = chemin.slice(11).split('/').filter(Boolean), cle = seg[0] === 'actions' ? seg[1] : seg[0];
      const verbe = methode === 'DELETE' ? 'suppression' : methode === 'POST' ? 'action' : 'modification';
      audit(ctx, `${RUBRIQUES[cle] || cle || 'back-office'} : ${verbe}`, chemin.slice(10));
    });
    next();
  });
  const json = express.json({ limit: '2mb' });
  const sameSite = (req, res, next) => (req.get('x-mg') === '1' ? next() : res.status(403).json({ error: 'Requête refusée.' }));
  const isTeam = req => req.ctx.role === 'manager' || req.ctx.role === 'collab';
  const team = (req, res, next) => (isTeam(req) ? next() : res.status(401).json({ error: 'Connexion requise.' }));
  /* droits détaillés (server/droits.js) : peut('prix'), peut('fichiers')… ; « Administrateur » a tout */
  const nomDroit = k => (DR.DROITS.find(d => d.k === k) || {}).nom || k;
  const refus = (res, k) => res.status(403).json({ error: `Vous n’avez pas le droit « ${nomDroit(k)} ». Demandez-le à un administrateur (Équipe & activité).` });
  const peut = (...ks) => (req, res, next) => { const k = ks.find(x => !req.ctx.droits?.[x]); return k ? refus(res, k) : next(); };
  const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const publicWrites = limiter(+(env.PUBLIC_WRITE_LIMIT || 20), 10 * 60e3);
  /* Remarketing (Jean-Luc, 2026-11-29) : sélections commencées mais pas envoyées, relancées toutes seules (server/remarketing.js) */
  const RMK = creerRemarketing({ store, cat, brevo, SITE, isEmail, limiter, secret: () => secretDesinscription(), log, estimerLigne, externe: () => app.locals.relanceAnniv });
  app.locals.remarketing = RMK;
  const loginTries = limiter(10, 15 * 60e3);

  /* Lecture seule des données pour Claude (Jean-Luc, 2026-12-17) : appelée par le workflow GitHub diagnostic.yml (jeton OIDC
     de GitHub vérifié, réponse chiffrée, aucune écriture). Coupure dans Outils. Voir server/diagnostic.js. */
  const diagTries = limiter(30, 10 * 60e3);
  app.post('/api/diag', (req, res, next) => (diagTries('diag') ? next() : res.status(429).json({ error: 'Trop de lectures : réessayez dans 10 minutes.' })), express.json({ limit: '64kb' }), wrap(DIAG.route({ store, env, version: views.V, log, brevo })));
  /* ---------- fichiers statiques ---------- */
  app.get('/sante', wrap(async (req, res) => {
    const c = await cat.get();
    res.set('Cache-Control', 'no-store').json({ ok: true, base: env.DB_HOST ? 'MySQL' : 'fichier local', brevo: brevo.live ? 'actif' : 'mode test', ia: ia.actif ? 'active' : 'clé à ajouter', prestations: c.produits.length, rubriques: c.rubriques.length, lieux: c.lieux.length });
  }));
  /* photo du sac kraft remplacée (Jean-Luc, 2026-12-12) : l'ancienne barquette à fenêtre renvoie vers le bol kraft + autocollant Magnolia */
  app.get('/site/c/plateaux-repas/bols-kraft/sac-kraft-barquette.webp', (req, res) => res.redirect(301, '/site/c/plateaux-repas/bols-kraft/sac-kraft-bol-magnolia.webp'));
  app.use(express.static(PUBLIC, { maxAge: prod ? '7d' : 0, index: false, setHeaders: (res, p) => { if (/\.(webp|jpe?g|png|svg|mp4|woff2?)$/.test(p)) res.set('Cache-Control', 'public, max-age=2592000'); } }));
  app.use('/media', express.static(uploadDir, { maxAge: '30d' }));
  /* pages désactivées au back-office (Pages du site, server/pages-site.js) : le visiteur arrive sur l'accueil ;
     l'équipe connectée les voit encore avec ?apercu */
  app.use(wrap(async (req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/admin')) return next();
    if ('apercu' in req.query && (req.ctx.role === 'manager' || req.ctx.role === 'collab')) return next();
    const c = await cat.get();
    if (!PSITE.redirigeVersAccueil(c, req.path)) return next();
    res.set('Cache-Control', 'no-store').redirect(302, '/');
  }));
  app.get('/robots.txt', (req, res) => env.SITE_NOINDEX === '1' ? res.type('text/plain').send('User-agent: *\nDisallow: /\n') : res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /devis/\nDisallow: /facture/\nDisallow: /espace-client\nSitemap: ${SITE}/sitemap.xml\n`));
  app.get('/sitemap.xml', wrap(async (req, res) => {
    const c = await cat.get();
    const urls = ['/', '/boutique', '/lieux', '/maison', '/zone-de-livraison', '/comment-commander', '/temoignages', '/contact',
      ...c.rubriques.filter(r => r.statut !== 'masque' && r.slug !== 'lieux').map(r => '/' + r.slug),
      ...c.produits.filter(p => p.statut !== 'masque').map(p => `/${p.rubrique}/${p.slug}`),
      ...c.lieux.filter(l => l.statut !== 'masque').map(l => '/lieux/' + l.slug),
      ...(c.blog.length ? ['/blog', ...c.blog.map(a => '/blog/' + a.slug)] : [])].filter(u => !PSITE.fermee(c, u));
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${esc(SITE + u)}</loc></url>`).join('')}</urlset>`);
  }));

  /* ---------- API publique ---------- */
  /* pages du site trouvées par la recherche (ex. « zone de livraison » sur téléphone → la page, pas la boutique) */
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(w => w.length > 3 ? w.replace(/s$/, '') : w).join(' '); /* « livraisons » = « livraison » */
  const PAGES_RECHERCHE = [
    /* page d'arrivée Anniversaire, hors menu (Jean-Luc, 2026-11-30 : « anniversaire » dans la loupe doit la faire sortir en premier) */
    { titre: 'Votre anniversaire avec Magnolia', href: '/anniversaire', info: 'Buffets, gâteaux, boissons, serveurs et DJ pour votre fête', mots: ['anniversaire', 'anniversaires', 'anniv', 'fete d anniversaire', 'fete anniversaire', 'soiree anniversaire', 'gateau d anniversaire', 'birthday'] },
    { titre: 'Nos zones de livraison', href: '/zone-de-livraison', info: 'Carte, frais de livraison par paliers, offerte au-delà de 2 500 € TTC', mots: ['zone de livraison', 'zones de livraison', 'livraison', 'livrer', 'livrez', 'frais de livraison', 'tarif livraison', 'prix livraison', 'zone', 'livraison offerte', 'livraison gratuite', 'flotte', 'camion', 'vehicule'] },
    { titre: 'Avis clients', href: '/temoignages', info: 'Ce que disent nos clients', mots: ['avis', 'avis clients', 'temoignages', 'temoignage', 'note google'] },
    { titre: 'La maison', href: '/maison', info: 'Qui sommes-nous', mots: ['la maison', 'maison', 'qui sommes nous'] },
    { titre: 'Comment commander', href: '/comment-commander', info: 'Les étapes de votre demande', mots: ['comment commander', 'commander', 'commande', 'devis'] },
    { titre: 'Contact', href: '/contact', info: 'Téléphone, e-mail, formulaire', mots: ['contact', 'contacter', 'telephone', 'adresse', 'email'] },
    { titre: 'Mon espace client', href: '/espace-client', info: 'Vos devis et factures', mots: ['espace client', 'mon espace', 'mon compte', 'compte', 'facture', 'factures'] },
  ];
  /* page visée : tous les mots tapés appartiennent à un des mots-clés (ex. « zone livraison », « livraison ») */
  function pageRecherchee(q, c) {
    const n = norm(q); if (n.length < 3) return null;
    return PAGES_RECHERCHE.filter(p => !c || !PSITE.lienOff(c, p.href)).find(p => p.mots.map(norm).some(m => m === n || (n.length >= 4 && m.split(' ').length > 1 && n.split(' ').every(w => w.length < 3 || m.split(' ').includes(w))))) || null;
  }
  function pagesTrouvees(q, c) {
    const n = norm(q); if (n.length < 3) return [];
    return PAGES_RECHERCHE.filter(p => !c || !PSITE.lienOff(c, p.href)).filter(p => p.mots.map(norm).some(m => m.startsWith(n) || n.includes(m) && m.length >= 4));
  }
  app.get('/api/recherche', wrap(async (req, res) => {
    const c = await cat.get();
    const q = String(req.query.q || '').slice(0, 80);
    const pages = pagesTrouvees(q, c).map(p => ({ titre: p.titre, href: p.href, photo: '', prix: p.info, rubrique: 'Page du site', page: true }));
    const r = pages.concat(cat.search(c, q, 8).map(p => ({ titre: p.titre, href: `/${p.rubrique}/${p.slug}`, photo: p.photos?.[0]?.src || '', prix: p.prixCents == null ? 'Sur devis' : euros(p.prixCents) + (p.unite ? ' / ' + p.unite : ''), rubrique: c.rubriques.find(x => x.slug === p.rubrique)?.nom || '' })));
    res.set('Cache-Control', 'public, max-age=60').json({ q, resultats: r.slice(0, 10) });
  }));

  async function upsertClient({ nom, email, tel, societe }, ev = null) {
    /* demande de devis du site : fiche « Client » ; code postal, ville et horaire repris dans l'adresse de livraison si elle est vide */
    const livDe = cl => { const l = cl?.livraison; if (!ev || !(ev.cp || ev.ville || ev.horaire) || (l && (l.identique || l.adresse || l.cp || l.ville || l.horaire))) return {}; return { livraison: LC.nette({ ...(l || {}), adresse: ev.adresse || '', cp: ev.cp, ville: ev.ville, horaire: ev.horaire }) }; };
    email = String(email).trim().toLowerCase();
    const idx = await store.get('_clientemail/' + sha(email));
    const now = new Date().toISOString();
    if (idx) {
      const cl = await store.get('clients/' + idx.id);
      /* client connu : un formulaire public ne remplace jamais ses coordonnées (seulement les cases vides) */
      if (cl) { await store.set('clients/' + idx.id, { ...cl, nom: cl.nom || nom, tel: cl.tel || tel, societe: cl.societe || societe, ...(cl.genre || !ev || (cl.metiers || []).length || (cl.djStyles || []).length || cl.independant || cl.remuneration ? {} : { genre: 'client' }), ...livDe(cl), derniereActivite: now }); return { id: idx.id, nouveau: false }; }
    }
    const id = 'c_' + rid(8);
    const dn = decoupeNomClient(nom);
    await store.set('clients/' + id, { id, nom, ...(dn.prenom ? { prenom: dn.prenom, nomFamille: dn.nomFamille } : {}), email, tel, societe, genre: 'client', ...livDe(null), notes: '', creeLe: now, derniereActivite: now, source: 'site', canal: 'Site' });
    await store.set('_clientemail/' + sha(email), { id });
    return { id, nouveau: true };
  }

  /* lien court pour les SMS (Jean-Luc, 2026-12-12 : un seul SMS) : SITE/d/<8 caractères> -> page du site (devis, espace client) */
  async function lienCourtSms(cible) {
    const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    for (let i = 0; i < 5; i++) {
      const code = [...require('crypto').randomBytes(8)].map(b => ABC[b % ABC.length]).join('');
      if (await store.get('liensCourts/' + code)) continue;
      await store.set('liensCourts/' + code, { cible: String(cible).replace(SITE, '') || '/', at: new Date().toISOString() });
      return SITE + '/d/' + code;
    }
    return cible;
  }
  app.get('/d/:code', wrap(async (req, res) => {
    const l = /^[A-Za-z0-9]{8}$/.test(req.params.code) ? await store.get('liensCourts/' + req.params.code) : null;
    res.set('X-Robots-Tag', 'noindex').redirect(302, l?.cible?.startsWith('/') ? l.cible : '/espace-client');
  }));

  async function lienEspace(clientId, jours = 30) {
    const tok = rid(24);
    await store.set('_clinks/' + sha(tok), { clientId, expires: Date.now() + jours * 86400e3 });
    return SITE + '/espace-client?t=' + tok;
  }

  async function alerterEquipe(sujet, html, sms) {
    const R = (await cat.get()).reglages;
    const mails = String(R.alertes?.emails || env.ALERT_EMAILS || '').split(/[,;\s]+/).filter(isEmail);
    for (const m of mails) await brevo.sendEmail({ signature: false, to: m, subject: sujet, html, text: html.replace(/<[^>]+>/g, ' ') });
    for (const t of String(R.alertes?.sms || '').split(/[,;]+/).map(s => s.trim()).filter(Boolean)) await brevo.sendSms({ to: t, content: sms || sujet, lien: false });
  }

  /* SMS « Une commande a été validée » (Jean-Luc, 2026-12-23) : dès qu'un client accepte (devis signé en ligne, payé par carte sans
     signature, commande de plateaux repas). Numéros : Équipe & activité › Alertes (réglage commandeSms ; vide = aucun SMS).
     saufTels = numéros qui viennent déjà de recevoir un SMS pour cette commande. */
  const COMMANDE_SMS = '06 58 22 69 69';
  const cleTelSms = t => String(t || '').replace(/\D/g, '').slice(-9);
  async function smsCommandeValidee(devisId, { quoi = 'a accepté le devis', saufTels = [] } = {}) {
    const R = (await cat.get()).reglages, d = await store.get('devis/' + devisId);
    if (!d) return;
    const cl = (d.clientId && await store.get('clients/' + d.clientId)) || {}, e = d.evenement || {};
    const qui = [cl.nom || d.signature?.nom || 'Un client', cl.societe && `(${cl.societe})`].filter(Boolean).join(' ');
    const quand = [+e.invites > 0 && `${e.invites} pers.`, e.date && `le ${dateFr(e.date)}`].filter(Boolean).join(' ');
    const content = `Magnolia : une commande a été validée ! ${qui} ${quoi} ${d.numero} : ${euros(totaux(d).ttcCents)} TTC${quand ? ', ' + quand : ''}.${cl.tel ? ` Tél. client : ${cl.tel}.` : ''} ${SITE}/admin#/devis/${d.id}`.replace(/\s+/g, ' ');
    const vus = new Set(saufTels.map(cleTelSms));
    for (const t of String(R.commandeSms ?? COMMANDE_SMS).split(/[,;]+/).map(x => x.trim()).filter(Boolean)) {
      if (vus.has(cleTelSms(t))) continue;
      vus.add(cleTelSms(t));
      await brevo.sendSms({ to: t, lien: false, equipe: true, demandeId: d.demandeId, content }).catch(er => log.error?.('[sms commande validée]', er));
    }
  }
  /* commande de plateaux repas : l'alerte détaillée d'abord ; ceux qui l'ont reçue par SMS n'en ont pas un second */
  async function alerterCommande(devisId, o = {}) {
    const envois = await alerterPlateaux(devisId).catch(e => { log.error?.('[plateaux repas]', e); return null; });
    await smsCommandeValidee(devisId, { ...o, saufTels: [...(o.saufTels || []), ...(envois || []).filter(x => x.canal === 'sms' && x.ok).map(x => x.a)] }).catch(e => log.error?.('[sms commande validée]', e));
  }

  /* nouvelle demande de devis : les règles « Qui prévenir selon la demande » (server/routage-alertes.js) choisissent qui reçoit l'alerte et par quel canal */
  /* ---------- Gestion des alertes (Jean-Luc, 2026-12-04) : server/gestion-alertes.js ---------- */
  const gaConf = async () => GA.confNette(await store.get('alertesauto/config'));
  async function gaNoms() {
    const c = await cat.get(), noms = {};
    for (const r of c.rubriques || []) { noms[r.slug] = r.nom; for (const x of r.sous || []) noms[r.slug + '/' + x.slug] = x.nom; }
    return noms;
  }
  /* la règle qui s'applique à cette demande (null : aucune) ; jamais pour une commande de plateaux repas (elle a son propre « Qui prévenir ») */
  async function gaChoix(demande, auto) {
    if (demande?.commandePlateaux) return null;
    const conf = await store.get('alertesauto/config');
    if (!conf) return null; /* rien n'est réglé tant que la page n'a pas été enregistrée une fois */
    return GA.choisir(conf, GA.profil(demande, auto, await cat.get()), await gaNoms());
  }
  async function gaNoter(L) {
    if (!L.length) return;
    const h = (await store.get('alertesauto/historique')) || { items: [] };
    await store.set('alertesauto/historique', { items: [...L, ...(h.items || [])].slice(0, 500) });
  }
  const etatEnvoi = r => r?.error ? { statut: 'erreur', erreur: String(r.error).slice(0, 200) } : r?.skipped ? { statut: 'erreur', erreur: r.skipped } : r?.test ? { statut: 'test' } : { statut: 'envoye' };
  /* envois de la règle : au client (sauf si son devis est déjà parti tout seul) et à l'équipe ; rend les personnes prévenues */
  async function gaEnvoyer(demande, auto, choix, { lien = '', lienSms = '', equipeSeule = false, clientSeul = false } = {}) {
    const prevenus = [];
    if (!choix?.regle) return prevenus;
    const R = (await cat.get()).reglages, C = choix.conf, rg = choix.regle;
    const lienDemande = `${SITE}/admin#/demandes/${demande.id}`;
    /* {lienDevis} (Jean-Luc, 2026-12-12) : la page du devis du client s'il est déjà parti, sinon son espace client personnel
       (lien de connexion directe), où le devis apparaîtra ; toujours l'adresse publique du site (SITE_URL) */
    const da = (await store.get('demandes/' + demande.id).catch(() => null))?.devisAuto || demande.devisAuto;
    const dv = da?.devisId ? await store.get('devis/' + da.devisId).catch(() => null) : null;
    const auClient = !auto?.envoye && !equipeSeule;
    const lienLong = dv?.token && (dv.envois || []).length ? `${SITE}/devis/${dv.token}` : (lien || SITE + '/espace-client');
    const lienDevis = auClient ? await lienCourtSms(lienLong).catch(() => lienLong) : lienLong;
    const devisEnvoye = !!auto?.envoye || !!da?.envoye;
    const v = GA.valeurs(demande, { lien: lien || SITE + '/espace-client', lienDevis, lienDemande, R, montantCents: auto?.ttcCents, devisEnvoye });
    const ct = demande.contact || {}, at = new Date().toISOString(), base = { at, regle: rg.nom, defaut: !!choix.parDefaut, ref: demande.ref || '', demandeId: demande.id, client: ct.nom || '' };
    const notes = [];
    if (auClient) {
      const me = C.modeles.emails.find(m => m.id === rg.client.email), ms = C.modeles.sms.find(m => m.id === rg.client.sms);
      if (me && isEmail(ct.email)) { const m = GA.emailClient({ modele: me, v, corpsHtml: DIF.corpsHtml, site: SITE, apres: views.avisMailHtml(await cat.get(), SITE) }); const r = await brevo.sendEmail({ to: ct.email, name: ct.nom, demandeId: demande.id, subject: m.objet, html: m.html, text: m.text, replyTo: R.email }).catch(e => ({ error: e.message })); notes.push({ ...base, pour: 'client', canal: 'email', a: ct.email, modele: me.nom, ...etatEnvoi(r) }); }
      if (ms && ct.tel) { const r = await brevo.sendSms({ to: ct.tel, demandeId: demande.id, content: await gaSmsClient(ms.texte, v), lien: false }).catch(e => ({ error: e.message })); notes.push({ ...base, pour: 'client', canal: 'sms', a: ct.tel, modele: ms.nom, ...etatEnvoi(r) }); }
    }
    const e = rg.equipe;
    if (e.message && !clientSeul) {
      const users = (await store.list('_users')).map(d => d.data).filter(Boolean);
      const texte = GA.remplir(e.message, v).trim();
      for (const x of GA.destinataires(e, ROUT.annuaire(R, users))) {
        if (x.tel) { const r = await brevo.sendSms({ to: x.tel, equipe: true, demandeId: demande.id, content: `${texte} ${lienSms || lienDemande}`, lien: false }).catch(er => ({ error: er.message })); notes.push({ ...base, pour: 'equipe', canal: 'sms', a: x.tel, nom: x.nom, ...etatEnvoi(r) }); prevenus.push({ cle: 'sms:' + GA.cleTel(x.tel), nom: x.nom, tel: x.tel }); }
        if (x.email) { const r = await brevo.sendEmail({ to: x.email, name: x.nom, equipe: true, demandeId: demande.id, subject: texte.slice(0, 150), html: `<p>${esc(texte)}</p><p><a href="${lienDemande}">Ouvrir la demande dans le back-office</a></p><p style="color:#7a6a4f;font-size:12px">Alerte de la règle « ${esc(rg.nom)} » (Back-office › Gestion des alertes).</p>`, text: texte + '\n' + lienDemande }).catch(er => ({ error: er.message })); notes.push({ ...base, pour: 'equipe', canal: 'email', a: x.email, nom: x.nom, ...etatEnvoi(r) }); prevenus.push({ cle: 'email:' + x.email.toLowerCase(), nom: x.nom }); }
      }
    }
    await gaNoter(notes).catch(er => log.error?.('[gestion des alertes]', er));
    return prevenus;
  }

  /* SMS client d'une règle : UN seul SMS (modèle, sinon sans la date, sinon GA.SMS_SECOURS), adresse du site comprise */
  async function gaSmsClient(modele, v) {
    const L = await lienSms().catch(() => '');
    return GA.smsUnique(modele, v, t => DIF.avecLien(DIF.versGsm(t), L, [DIF.lienCourt(SITE)]), t => DIF.comptage(t).sms);
  }

  async function alerterDemande(demande, auto, sujet, html, sms, opts = {}) {
    const R = (await cat.get()).reglages;
    const users = (await store.list('_users')).map(d => d.data).filter(Boolean);
    const r = ROUT.router(R, users, ROUT.profil(demande, auto));
    /* Gestion des alertes : la règle qui correspond envoie ses messages ; ses personnes ne reçoivent pas en plus l'alerte habituelle (même canal) */
    const prevenus = await gaEnvoyer(demande, auto, await gaChoix(demande, auto).catch(() => null), opts).catch(e => { log.error?.('[gestion des alertes]', e); return []; });
    const deja = new Set(prevenus.map(x => x.cle));
    const lienBo = `${SITE}/admin#/demandes/${demande.id}`;
    const smsTxt = `${sms || sujet} ${opts.lienSms || lienBo}`; /* devis parti tout seul : lien de la page devis du client (Jean-Luc, 2026-12-08) */
    for (const x of r.destinataires) {
      if (deja.has('sms:' + GA.cleTel(x.tel))) x.canaux = x.canaux.filter(c => c !== 'sms');
      if (x.email && deja.has('email:' + x.email.toLowerCase())) x.canaux = x.canaux.filter(c => c !== 'email');
      const pq = `<p style="color:#7a6a4f;font-size:12px">Vous recevez cette alerte au titre de : ${esc(x.regles.join(', '))} (Équipe &amp; activité › Qui prévenir selon la demande).</p>`;
      if (x.canaux.includes('email') && isEmail(x.email)) await brevo.sendEmail({ to: x.email, name: x.nom, equipe: true, demandeId: demande.id, subject: sujet, html: html + pq, text: html.replace(/<[^>]+>/g, ' ') }).catch(e => log.error?.(e));
      if (x.canaux.includes('sms') && x.tel) await brevo.sendSms({ to: x.tel, equipe: true, demandeId: demande.id, content: smsTxt, lien: false }).catch(e => log.error?.(e));
    }
    for (const p of prevenus) if (p.tel) r.destinataires.push({ nom: p.nom, tel: p.tel, email: '', canaux: ['sms'], regles: ['Gestion des alertes'], manque: [] });
    return r;
  }

  /* accusé de réception d'une demande du site, quand AUCUN devis ne lui est parti tout seul (Jean-Luc, 2026-12-16) :
     e-mail et SMS de la règle de Gestion des alertes qui correspond ; sans e-mail dans la règle, l'accusé habituel « bien reçue ».
     Au plus un e-mail et un SMS. */
  async function accuseClient(demande, { lien = '', recap = '', auto = demande.devisAuto || null, prenom: p0 = '' } = {}) {
    const ct = demande.contact || {};
    const choix = await gaChoix(demande, auto).catch(() => null);
    const gaMail = !!(choix?.regle?.client?.email && choix.conf.modeles.emails.some(m => m.id === choix.regle.client.email));
    if (choix?.regle) await gaEnvoyer(demande, auto, choix, { lien, clientSeul: true }).catch(e => log.error?.('[gestion des alertes]', e));
    if (gaMail || !isEmail(ct.email)) return;
    const R = (await cat.get()).reglages, prenom = p0 || prenomDe(ct.nom) || '';
    await brevo.sendEmail({ to: ct.email, name: ct.nom, demandeId: demande.id, subject: `Magnolia Traiteur : votre demande ${demande.ref || ''} est bien reçue`.replace(/  +/g, ' '), replyTo: R.email,
      html: MRL.cadre({ contenu: `<p>Bonjour ${esc(prenom)},</p><p>Merci d’avoir pensé à Magnolia Traiteur pour votre réception.</p><p>${esc(GA.DEVIS_A_VENIR)}</p>${recap ? `<ul>${recap}</ul><p>Total estimé : <b>${euros(demande.totalEstimeCents)} TTC</b> (à confirmer).</p>` : ''}<p>Un membre de notre équipe vous appellera très prochainement pour faire le point avec vous sur votre événement, répondre à vos questions et vous conseiller sur les quantités.</p><p>En attendant, vous pouvez retrouver votre demande dans votre espace : <a href="${lien || SITE + '/espace-client'}">Mon espace Magnolia</a></p><p>À très bientôt,</p>`, R, siteUrl: SITE }).replace('<!--pied-->', '<!--pied-->' + views.avisMailHtml(await cat.get(), SITE)),
      text: `Merci pour votre demande ${demande.ref || ''}. Votre espace : ${lien || SITE + '/espace-client'}` });
  }

  const s = (v, n = 200) => String(v ?? '').trim().slice(0, n);
  app.post('/api/demandes', sameSite, json, wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const b = req.body || {};
    const c = await cat.get();
    const T = c.reglages.tarifs || {};
    const contact = { nom: s(b.prenom, 60) || s(b.nomFamille, 60) ? nomPropre(s(b.prenom, 60), s(b.nomFamille, 60)) : nomPropre(s(b.nom, 120)), email: s(b.email, 160).toLowerCase(), tel: s(b.tel, 30), societe: s(b.societe, 120) };
    if (!contact.nom || !isEmail(contact.email)) return res.status(400).json({ error: 'Merci d’indiquer votre nom et un e-mail valide.' });
    const lignesIn = Array.isArray(b.lignes) ? b.lignes.slice(0, 80) : [];
    /* demande de la page Entreprises (Jean-Luc 2026-11-28) : sans sélection, société obligatoire, marquée « Entreprise » */
    const ent = b.entreprise === true || b.entreprise === '1';
    if (ent && !contact.societe) return res.status(400).json({ error: 'Merci d’indiquer le nom de votre société.' });
    if (ent && s(b.site, 10)) return res.json({ ok: true, ref: '' }); /* case piège à robots */
    /* demande de la page Anniversaire (Jean-Luc 2026-11-30) : sans sélection, particuliers, marquée « Anniversaire » */
    const anniv = !ent && (b.anniversaire === true || b.anniversaire === '1');
    if (anniv && s(b.site, 10)) return res.json({ ok: true, ref: '' });
    if (anniv && b.evenement && !views.AGES_ANNIV.includes(b.evenement)) b.evenement = 'Anniversaire';
    if (anniv && b.evenement && !/^Anniversaire/.test(b.evenement)) b.evenement = 'Anniversaire ' + b.evenement;
    /* « Demander un devis » de l'accueil et des pages d'arrivée (Jean-Luc 2026-12-10) : client qui veut être conseillé,
       sans sélection, toujours traité par un commercial (jamais de devis automatique), page d'origine notée */
    const conseil = !ent && !anniv && (b.conseil === true || b.conseil === '1');
    if (conseil && s(b.site, 10)) return res.json({ ok: true, ref: '' });
    if (conseil) { /* cases obligatoires de « Demander un devis » (Jean-Luc 2026-12-10) */
      /* code postal du lieu obligatoire : sert à calculer les frais de livraison du devis estimatif (Jean-Luc 2026-12-10) */
      if (b.cp != null) b.cp = String(b.cp).replace(/\s+/g, '');
      const manque = [[!s(b.prenom, 60), 'votre prénom'], [!s(b.nomFamille, 60), 'votre nom'], [!s(b.tel, 30), 'votre téléphone'], [!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s(b.email, 160)), 'un e-mail valide'], [!s(b.evenement, 80), 'le type d’événement'], [!/^\d{4}-\d{2}-\d{2}$/.test(b.date || ''), 'la date'], [!(+b.invites > 0), 'le nombre d’invités'], [!/^\d{5}$/.test(s(b.cp, 5)), 'le code postal du lieu (5 chiffres)']].filter(x => x[0]).map(x => x[1]);
      if (manque.length) return res.status(400).json({ error: 'Merci d’indiquer ' + (manque.length > 1 ? manque.slice(0, -1).join(', ') + ' et ' + manque.at(-1) : manque[0]) + '.' });
    }
    /* Anniversaire et Entreprises aussi (Jean-Luc 2026-12-17) : envies cochées + budget, pour un vrai premier devis */
    const choixPage = ent || anniv;
    const budgetC = (conseil || choixPage) && views.BUDGETS_CONSEIL.includes(b.budget) ? b.budget : '';
    const enviesC = conseil || choixPage ? [...new Set((Array.isArray(b.envies) ? b.envies : [b.envies]).map(x => views.ENVIES_ANCIENNES[x] || x).filter(x => (conseil ? views.ENVIES_CONSEIL : views.ENVIES_FORMULAIRES).includes(x)))] : [];
    /* demande vide = impossible de faire un devis (R-2026-0076, 2026-12-16) : au moins une envie cochée, ou un message qui dit ce qu'il veut */
    /* « Demander un devis » aussi (Jean-Luc 2026-12-17, offre traiteur −10 % des lieux 1001/ABC Salles) : jamais de demande vide */
    if ((choixPage || conseil) && !enviesC.length && s(b.message, 3000).length < 15) return res.status(400).json({ error: 'Dites-nous ce que vous souhaitez : cochez au moins une case (buffet, cocktail, gâteau…). C’est ce qui nous permet de vous envoyer un vrai premier devis.', envies: true });
    /* offre « −10 % sur le traiteur » du lien de l'e-mail d'un lieu (1001/ABC Salles) : vérifiée sur le devis du lieu, encore valable */
    let offreT = null;
    if (conseil && /^[\w-]{8,80}$/.test(s(b.offre, 80))) {
      const dl = await devisParToken(s(b.offre, 80));
      const oL = dl && OTS.duDevis(c, dl); /* offre posée, ou calculée pour un ancien devis de lieu 1001/ABC Salles (2026-12-18) */
      if (oL) offreT = { ...oL, devisLieu: dl.id, numeroLieu: dl.numero };
    }
    const pageC = conseil ? { chemin: /^\/[\w\/-]{0,120}$/.test(b.page || '') ? b.page : '/', nom: s(b.pageNom, 120) } : null;
    if (!lignesIn.length && b.type !== 'contact' && !ent && !anniv && !conseil) return res.status(400).json({ error: 'Votre sélection est vide.' });
    const enRupture = lignesIn.map(l => c.bySlug.get(s(l.slug, 120))).find(p => p?.enRupture || p?.bientot); /* « bientôt disponible » : pas encore commandable */
    if (enRupture) return res.status(400).json({ error: `Le ${PCMD.nomPlateau(enRupture.titre).replace(/^Plateau /i, 'plateau ')} n’est plus disponible pour le moment : retirez-le de votre sélection, puis validez à nouveau.`, rupture: enRupture.slug });
    /* plateaux repas et carte événementielle : jamais mélangés sur une même demande (Jean-Luc, 2026-12-08) */
    if (CMDP.mixte(lignesIn.map(l => [l, c.bySlug.get(s(l.slug, 120))]))) return res.status(400).json({ error: CMDP.MIXTE, mixte: true });
    /* commande directe de plateaux repas (Jean-Luc, 2026-12-01) : pas de devis à étudier, commande ferme + paiement (server/commande-plateaux.js) */
    const plat = !ent && !anniv && !conseil && b.type !== 'contact' && (b.plateaux === true || b.plateaux === '1');
    if (plat) {
      /* plateaux repas, et coffrets à partager pris depuis la page Plateaux repas (Jean-Luc, 2026-12-03) */
      if (!lignesIn.every(l => CMDP.minCmdLigne(l, c.bySlug.get(s(l.slug, 120))) > 0)) return res.status(400).json({ error: 'Votre sélection contient d’autres prestations que des plateaux repas : envoyez plutôt une demande de devis.' });
      if (!s(b.adresse, 200) || !/^\d{5}$/.test(s(b.cp, 5)) || !s(b.ville, 80)) return res.status(400).json({ error: 'Merci d’indiquer l’adresse complète de livraison (numéro, rue, code postal et ville).' });
      if (LIVR.horsZone(b.cp)) return res.status(400).json({ error: 'Nous ne livrons pas les plateaux repas hors Île-de-France. Appelez-nous, nous trouverons une solution.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || b.date < CMDP.dateMin()) return res.status(400).json({ error: `Les plateaux se commandent la veille avant midi pour le lendemain : première livraison possible le ${dateFr(CMDP.dateMin())}.` });
      { const regle = CMDP.regleJour(b.date, lignesIn.map(l => c.bySlug.get(s(l.slug, 120))).filter(p => PCMD.estPlateau(p) || CMDP.coffretAvecPlateaux(p)), p => PCMD.nomPlateau(p.titre)); if (regle) return res.status(409).json({ error: regle, complet: true }); }
      if (b.paiement === 'especes' && !CMDP.especesActif(c.reglages)) return res.status(400).json({ error: 'Le paiement en espèces n’est plus proposé : choisissez un autre moyen de paiement.' });
      if (b.paiement === 'compte' && !CMDP.compteActif(c.reglages)) return res.status(400).json({ error: 'Le paiement client en compte n’est plus proposé : choisissez un autre moyen de paiement.' });
      if (b.paiement === 'virement' && !CMDP.virementActif(c.reglages)) return res.status(400).json({ error: 'Le paiement par virement n’est plus proposé : choisissez un autre moyen de paiement.' });
      if (!['virement', 'carte', 'especes', 'compte', ...(b.bon ? ['bon'] : [])].includes(b.paiement) || (b.paiement === 'carte' && !(CMDP.carteActif(c.reglages) && CMDP.moyens(c.reglages).carte))) return res.status(400).json({ error: 'Choisissez votre moyen de paiement.' });
      if (!(b.cgv === true || b.cgv === '1' || b.cgv === 'on')) return res.status(400).json({ error: 'Merci d’accepter les conditions générales de vente.' });
      if (!contact.tel) return res.status(400).json({ error: 'Merci d’indiquer votre téléphone, pour la livraison.' });
      /* stock des plateaux (Jean-Luc, 2026-12-05) : pas plus de plateaux que le stock restant */
      { const m = SPL.manque(lignesIn.map(l => ({ slug: s(l.slug, 120), qte: Math.max(0, Math.floor(+l.qte || 0)) })), c.bySlug, p => PCMD.nomPlateau(p.titre).replace(/^Plateau /i, 'plateaux ')); if (m) return res.status(409).json({ error: m.message, stock: m }); }
      /* capacité de production par jour (Jean-Luc, 2026-12-01) : CRM › Plateaux repas › Capacité */
      const nbCmd = lignesIn.filter(l => PCMD.estPlateau(c.bySlug.get(s(l.slug, 120)))).reduce((t, l) => t + Math.max(0, +l.qte || 0), 0);
      const dispo = await pcDisponibilite(b.date, nbCmd, lignesIn.filter(l => PCMD.estPlateau(c.bySlug.get(s(l.slug, 120)))).map(l => ({ slug: s(l.slug, 120), qte: Math.max(0, +l.qte || 0) })));
      if (!dispo.ok) return res.status(409).json({ error: dispo.message, complet: true, restants: dispo.restants });
    }
    /* délai du traiteur (Jean-Luc, 2026-12-23) : 4 jours au moins, plateaux repas à part (règle ci-dessus). « Demander un devis », Entreprises
       et Anniversaire restent ouverts : ce sont des demandes, pas des commandes (la signature du devis, elle, est contrôlée) */
    if (!plat && !ent && !anniv && !conseil && b.type !== 'contact' && DELAI.tropTard(b.date, T) && DELAI.aDuTraiteur(lignesIn.map(l => s(l.slug, 120)), c.bySlug)) return res.status(400).json({ error: DELAI.message(T, c.reglages.telephone), delai: true, dateMin: DELAI.dateMin(T) });
    const lignes = lignesIn.map(l => {
      const p = c.bySlug.get(s(l.slug, 120));
      const est = estimerLigne(l, p, T);
      const choix = {};
      for (const g of p?.groupes || []) { const ids = (l.choix?.[g.id] || []).filter(id => (g.options || []).some(o => o.id === String(id).replace(/:\d+$/, ''))).slice(0, 30); if (ids.length) choix[g.id] = ids; }
      return {
        slug: p ? p.slug : s(l.slug, 120), titre: p ? p.titre : s(l.titre, 160), rubrique: p?.rubrique || s(l.rubrique, 60), unite: p?.unite || s(l.unite, 40),
        qte: est.qte, prixCents: p?.prixCents ?? null, supCents: est.supCents, supplements: est.supplements, totalCents: est.totalCents, surDevis: est.surDevis,
        variante: (p?.variantes || []).includes(l.variante) ? l.variante : '', choix, resume: s(l.resume, 400), note: s(l.note, 500),
        ...(l.avecPlateaux === true && CMDP.coffretAvecPlateaux(p) ? { avecPlateaux: true } : {}), /* coffret pris avec les plateaux repas */
        personnel: l.personnel?.nb ? { nb: Math.min(50, Math.max(1, +l.personnel.nb | 0)), heures: Math.min(24, Math.max(T.personnel?.minHeures || 4, +l.personnel.heures | 0)) } : null,
        pack: l.pack?.id && (T.packs || []).some(x => x.id === l.pack.id) ? { id: l.pack.id, nb: Math.max(1, +l.pack.nb | 0) } : null,
      };
    });
    /* minimum de commande du traiteur, hors livraison et avant remises (Jean-Luc, 2026-12-23) */
    if (!plat && !ent && !anniv && !conseil && b.type !== 'contact') { const m = DELAI.manqueCents(lignes, c.bySlug, T); if (m) return res.status(400).json({ error: DELAI.messageMin(T, m), minimum: true, manqueCents: m }); }
    /* lieu fermé ajouté à la sélection (Appartement des Champs-Élysées → Loft de Tito, Jean-Luc 2026-12-15) : la ligne devient celle du lieu
       de remplacement, la demande garde la trace (étiquette de Nouvelles opportunités) et le devis part avec le texte de la fiche du lieu */
    let lieuRemp = null;
    if (b.type !== 'contact') for (const l of lignes) {
      const m = /^lieu-(.+)$/.exec(l.slug || ''), r = m && LREMP.remplacement(c.lieux, (c.lieux || []).find(x => x.slug === m[1]));
      if (!r) continue;
      const pr = LREMP.prixTtcCents(r.par);
      Object.assign(l, { slug: 'lieu-' + r.par.slug, titre: r.par.nom, rubrique: 'Lieux de réception', unite: 'forfait', qte: 1, prixCents: pr, totalCents: pr || 0, surDevis: pr == null,
        note: s([l.note, `Demande faite pour « ${LREMP.nomCourt(r.de.nom)} » (indisponible)`].filter(Boolean).join(' · '), 1500) });
      lieuRemp = lieuRemp || r;
    }
    /* offres promo en cours (Back-office > CRM > Offre promo) : remise calculée ici comme dans « Ma sélection », puis figée sur la demande */
    let km = Math.min(2000, Math.max(0, Math.round(+b.km || 0)));
    /* une ville ou un code postal suffit pour les frais de livraison (Jean-Luc, 2026-12-15) : si la page n'a pas envoyé la distance,
       le serveur la calcule lui-même (même calcul que le back-office) ; le nom de la rue n'est jamais nécessaire */
    if (!km && !plat && b.type !== 'contact' && (/^\d{5}$/.test(s(b.cp, 5)) || s(b.ville, 80)) && !LIVR.horsZone(s(b.cp, 5))) km = await kmServeur(s(b.cp, 5), s(b.ville, 80), c.reglages).catch(() => 0);
    /* bon d'achat offert (Jean-Luc 2026-12-18, server/bons-achat.js) : jamais cumulable, il passe devant l'offre promo et l'offre du lien */
    const bonA = b.type !== 'contact' && !ent && lignes.length && b.bon ? await BONS.valable(s(b.bon, 20)).catch(() => null) : null;
    if (b.bon && !bonA && b.type !== 'contact' && !ent && lignes.length) return res.status(400).json({ error: 'Votre bon d’achat n’est plus valable (déjà utilisé, expiré ou annulé). Retirez-le de votre sélection, ou appelez-nous.', bon: true });
    const promoTout = bonA ? { lignes: lignes.map(() => null), montants: [], totalCents: 0 } : PROMOS.calculer(lignes.map((l, i) => ({ ...l, lieu: !!lignesIn[i]?.lieu })), PROMOS.enCours(c.promos), c);
    /* PROMOTIONS NON CUMULABLES (Jean-Luc 2026-12-17) : offre promo du site OU offre personnelle du lien (relance, anniversaire),
       jamais les deux : on garde celle qui fait gagner le plus au client */
    const offre0 = b.type === 'contact' || ent || bonA ? null : await RMK.offreValable(s(b.reprise, 20)).catch(() => null);
    let offreEcartee = null, promo = promoTout;
    if (offre0) {
      const base0 = lignes.reduce((t, l) => t + l.totalCents, 0);
      if (base0 >= (offre0.minCents || 0)) {
        const seuls0 = !!(lignes.length && lignes.every(l => CMDP.minCmdLigne(l, c.bySlug.get(l.slug)) > 0));
        const fp0 = seuls0 ? LIVR.fraisPlateaux(km, base0) : null;
        const cents = offre0.type === 'pct' ? Math.round(base0 * offre0.valeur / 100) : offre0.type === 'eur' ? Math.min(base0, offre0.valeur)
          : offre0.type === 'livraison' ? (LIVR.horsZone(b.cp) ? 0 : fp0 && !fp0.devis ? fp0.fraisCents : km * LIVR.kmCents(T, base0)) : 0;
        if (PROMOS.meilleureOffre(promoTout.totalCents, { type: offre0.type, cents }) === 'perso') promo = { lignes: lignes.map(() => null), montants: [], totalCents: 0 };
        else offreEcartee = { nom: offre0.nom, raison: 'non cumulable : l’offre promo du site est plus avantageuse' };
      }
    }
    lignes.forEach((l, i) => { const x = promo.lignes[i]; if (x) { l.promo = { id: x.promo.id, nom: x.promo.nom, pct: x.pct, remiseCents: x.remiseCents }; l.totalCents -= x.remiseCents; } });
    const promoMontants = promo.montants;
    /* sacs individuels (Jean-Luc, 2026-12-08) : chaque plateau repas part dans son sac kraft marqué au prénom de la personne.
       Un prénom par plateau (obligatoire pour une commande de plateaux en ligne), ajouté à la note de la ligne : il suit sur le devis,
       le bon de préparation et le bon de livraison (« Sacs au prénom de : Marie, Paul »). */
    { const manque = [];
      lignes.forEach((l, i) => {
        const p = c.bySlug.get(l.slug);
        if (!PCMD.estPlateau(p) || !/plateau/i.test(l.unite || '') || l.avecPlateaux || CMDP.aPartager(p)) return;
        const n = Math.min(200, Math.max(0, Math.round(+l.qte || 0)));
        const P = (Array.isArray(lignesIn[i]?.prenoms) ? lignesIn[i].prenoms : []).slice(0, n).map(x => nomPropre(s(x, 30)).trim());
        const ok = P.filter(Boolean);
        if (ok.length < n) manque.push(titreTexte(l.titre));
        if (ok.length) { l.prenoms = P; l.note = s([l.note, 'Sacs au prénom de : ' + ok.join(', ')].filter(Boolean).join(' · '), 1500); }
      });
      if (plat && manque.length) return res.status(400).json({ error: `Indiquez le prénom de chaque personne (un sac kraft individuel par plateau, marqué à son prénom) : ${manque.join(', ')}.` }); }
    /* offre du remarketing (lien « /r/<code> » d'une relance, Back-office > CRM > Remarketing) : montant offert ou livraison offerte */
    const offreR = offreEcartee ? null : offre0;
    let remiseR = 0;
    if (offreR && offreR.type !== 'livraison' && offreR.type !== 'cadeau') {
      const base = lignes.reduce((t, l) => t + l.totalCents, 0) - promoMontants.reduce((t, m) => t + m.cents, 0);
      remiseR = base >= (offreR.minCents || 0) ? Math.min(base, offreR.type === 'pct' ? Math.round(base * offreR.valeur / 100) : offreR.valeur) : 0;
      if (remiseR > 0) promoMontants.push({ id: 'relance', nom: offreR.nom, cents: remiseR, relance: true });
    }
    /* cadeau (relance « Un an après » : bouteille de champagne dès 300 €) : rien n'est retiré du prix, une ligne « offert » sur le devis */
    const cadeauR = offreR?.type === 'cadeau' && lignes.reduce((t, l) => t + l.totalCents, 0) - promoMontants.reduce((t, m) => t + m.cents, 0) >= (offreR.minCents || 0) ? { nom: offreR.nom, texte: offreR.cadeau || '' } : null;
    const sousTotal = lignes.reduce((t, l) => t + l.totalCents, 0) - promoMontants.reduce((t, m) => t + m.cents, 0);
    const livR = offreR?.type === 'livraison' && sousTotal >= (offreR.minCents || 0);
    /* plateaux repas seuls à moins de 8 km du laboratoire : livraison offerte (Jean-Luc, 2026-11-30, même règle que Ma sélection) */
    /* plateaux repas seuls : frais FIXES par zone (Jean-Luc, 2026-12-03) : ≤ 8 km offerte, 8-15 km 15 €, 15-25 km 29 €, au-delà sur devis */
    const seulsPR = !!(lignes.length && lignes.every(l => CMDP.minCmdLigne(l, c.bySlug.get(l.slug)) > 0) && !LIVR.horsZone(b.cp));
    const fpRaw = seulsPR ? LIVR.fraisPlateaux(km, sousTotal) : null, fp = fpRaw && !fpRaw.devis ? fpRaw : null;
    if (plat && fpRaw?.devis) return res.status(400).json({ error: `Votre adresse est à plus de ${fpRaw.de} km de notre laboratoire : la livraison des plateaux repas s’y fait sur devis. Faites-nous une demande, ou appelez-nous.` });
    if (plat && fp && fp.minCents && sousTotal < fp.minCents) return res.status(400).json({ error: `À cette distance (de ${fp.de} à ${fp.a} km de notre laboratoire), les plateaux repas sont livrés dès ${euros(fp.minCents).replace(',00', '')} de commande : il manque ${euros(fp.minCents - sousTotal)}.` });
    const zonePR = !!(fp && fp.zone === 0);
    const hz = LIVR.horsZone(b.cp), kmC = hz || livR || fp ? 0 : LIVR.kmCents(T, sousTotal), offerte = !!(km && !hz && (fp ? fp.offerte || livR : kmC === 0)); /* prix du km selon le palier ; hors Île-de-France = nous consulter */
    const livC = fp ? (livR ? 0 : fp.fraisCents) : km * kmC;
    /* bon d'achat : prestations couvertes (livraison comprise si « tout offert »), calculé sur les prix pleins de la sélection */
    const bonCalc = bonA ? BONSM.calculer(bonA, lignes.map((l, i) => ({ ...l, lieu: !!lignesIn[i]?.lieu })), c, T, hz ? 0 : livC) : null;
    if (bonCalc?.totalCents) {
      const nomB = `Bon d’achat ${bonA.code} (${BONSM.offreTxt(bonA)})`;
      if (bonCalc.produitsCents) promoMontants.push({ id: 'bon:' + bonA.id, nom: nomB, cents: bonCalc.produitsCents, tva: c.bySlug.get(lignes.find(l => BONSM.concerne(bonA, c.bySlug.get(l.slug)))?.slug)?.tva ?? 10, bon: true });
      if (bonCalc.livraisonCents) promoMontants.push({ id: 'bon-livraison:' + bonA.id, nom: `Bon d’achat ${bonA.code} : livraison offerte`, cents: bonCalc.livraisonCents, tva: 20, bon: true });
    }
    const bonCents = bonCalc?.totalCents || 0;
    if (plat && b.paiement === 'bon' && sousTotal + livC - bonCents > 0) return res.status(400).json({ error: 'Votre bon d’achat ne couvre pas toute la commande : choisissez votre moyen de paiement pour le reste.' });
    /* paiement « client en compte » (Jean-Luc, 2026-12-02) : seulement avec le code du compte, compte non bloqué, plafond respecté */
    let compteCl = null;
    if (plat && b.paiement === 'compte') {
      const code = String(b.codeCompte || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (!publicWrites('code|' + req.ip)) return res.status(429).json({ error: 'Trop d’essais de code. Réessayez plus tard ou appelez-nous.' });
      compteCl = code.length >= 6 ? (await store.list('clients')).map(x => ({ id: x.id, ...x.data })).find(x => x.enCompte && !x.supprime && x.compte?.code === code) : null;
      if (!compteCl) return res.status(400).json({ error: 'Ce code « client en compte » n’est pas reconnu. Vérifiez-le, ou choisissez un autre moyen de paiement.', codeCompte: true });
      const cp = await compteClient(compteCl.id), tot = sousTotal + livC;
      if (cp.bloque) return res.status(400).json({ error: `Votre compte est momentanément bloqué (${cp.raison.replace(/\(.*\)/, '').trim()}). Choisissez un autre moyen de paiement, ou appelez-nous.`, codeCompte: true });
      if (cp.encoursCents + tot > cp.plafondCents) return res.status(400).json({ error: `Cette commande dépasse le montant autorisé de votre compte (${euros(cp.plafondCents)}, dont ${euros(Math.max(0, cp.plafondCents - cp.encoursCents))} disponibles). Réglez une facture en cours, ou choisissez un autre moyen de paiement.`, codeCompte: true });
    }
    let { id: clientId, nouveau } = await upsertClient(contact, b.type === 'contact' ? null : { adresse: [s(b.adresse, 200), s(b.complement, 200)].filter(Boolean).join(' · '), cp: s(b.cp, 5), ville: s(b.ville, 80), horaire: s(b.horaire, 60) });
    if (compteCl) { clientId = compteCl.id; nouveau = false; } /* la commande va sur le compte de l'entreprise */
    /* prénom pour « Merci Jean-Luc ! » : celui de la fiche client (un client connu garde son nom), sinon celui tapé (Jean-Luc, 2026-12-08) */
    const prenomCl = compteCl ? prenomDe(contact.nom) : await store.get('clients/' + clientId).then(x => String(x?.prenom || prenomDe(x?.nom || contact.nom) || '')).catch(() => prenomDe(contact.nom));
    if (b.offres === true || b.offres === '1' || b.offres === 'on') { const cl = await store.get('clients/' + clientId); if (cl && !cl.consentement?.email) await store.set('clients/' + clientId, { ...cl, consentement: { email: true, sms: true, le: new Date().toISOString(), source: 'case cochée sur le site', base: 'consentement' } }); }
    const visite = SRC.visiteDe(b.visite);
    /* client venu par une annonce ou un portail (Google Ads, 1001 salles…) : sa fiche prend cette origine si elle n'en a pas encore (nouvelle fiche : à la place de « Site ») */
    if (SRC.canalVisite(visite)) { const cl = await store.get('clients/' + clientId); if (cl && (nouveau ? (!cl.canal || cl.canal === 'Site') : !SRC.canalClient(cl))) await store.set('clients/' + clientId, { ...cl, canal: SRC.canalVisite(visite) }); }
    const id = 'd_' + rid(8);
    const ref = await prochainNumero(store, 'demande');
    const demande = {
      id, ref, type: b.type === 'contact' ? 'contact' : 'devis', clientId, contact,
      evenement: plat ? { type: 'Plateau repas', date: b.date, invites: lignes.filter(l => PCMD.estPlateau(c.bySlug.get(l.slug)) && /plateau/i.test(l.unite || '')).reduce((t, l) => t + (+l.qte || 0), 0),
          adresse: [s(b.adresse, 200), s(b.complement, 200)].filter(Boolean).join(' · '), cp: s(b.cp, 5), ville: s(b.ville, 80), horaire: CMDP.creneau(b.creneau) }
        : { type: s(b.evenement, 40), date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '', invites: Math.min(10000, Math.max(0, +b.invites | 0)), ...(s(b.adresse, 200) ? { adresse: [s(b.adresse, 200), s(b.complement, 200)].filter(Boolean).join(' · ') } : {}), cp: s(b.cp, 5), ville: s(b.ville, 80), horaire: s(b.horaire, 60) },
      livraison: km ? { km, kmCents: kmC, cents: livC, ...(offerte ? { offerte: true } : {}), ...(livR && !hz ? { relance: true } : {}), ...(zonePR ? { zonePlateaux: true } : {}), ...(fp ? { forfaitPlateaux: { zone: fp.zone, de: fp.de, a: fp.a, fraisCents: livR ? 0 : fp.fraisCents, pleinCents: fp.plein } } : {}), ...(hz ? { horsZone: true } : {}) } : null,
      lignes, sousTotalCents: sousTotal - (bonCalc?.produitsCents || 0), totalEstimeCents: sousTotal + livC - bonCents, ...(promo.totalCents || remiseR || bonCents ? { promoMontants, promoRemiseCents: promo.totalCents + remiseR + bonCents } : {}),
      ...(bonA ? { bonAchat: { id: bonA.id, code: bonA.code, mode: bonA.mode, pct: bonA.pct, montantCents: bonA.montantCents, offre: BONSM.offreTxt(bonA), cents: bonCents, deLaPart: bonA.deLaPart || '' } } : {}),
      ...(cadeauR ? { cadeau: cadeauR } : {}), ...(offreEcartee ? { offreEcartee } : {}),
      ...(offreR && (remiseR || livR || cadeauR) ? { relance: { panierId: offreR.panierId, offre: { type: offreR.type, valeur: offreR.valeur, nom: offreR.nom } } } : {}),
      message: s(b.message, 3000), sujet: s(b.sujet, 80) || (ent ? 'Demande entreprise' : anniv ? 'Demande anniversaire' : conseil ? 'Demande de conseil' + (pageC.nom ? ' · ' + pageC.nom : '') : ''), statut: 'demande',
      ...(conseil ? { conseil: true, budget: budgetC, pageOrigine: pageC, envies: enviesC, ...(offreT ? { offreTraiteur: offreT } : {}), message: [offreT ? `🎁 Offre traiteur −${offreT.pct} % (offerte avec le devis du lieu ${offreT.numeroLieu}, valable jusqu’au ${dateFr(offreT.jusqu)})` : '', enviesC.length ? 'Envies : ' + enviesC.join(', ') : '', budgetC ? 'Budget : ' + budgetC : '', s(b.message, 3000)].filter(Boolean).join('\n') } : {}),
      ...(choixPage ? { budget: budgetC, envies: enviesC, message: [enviesC.length ? 'Envies : ' + enviesC.join(', ') : '', budgetC ? 'Budget : ' + budgetC : '', s(b.message, 3000)].filter(Boolean).join('\n') } : {}),
      ...(ent ? { entreprise: true, paiement: views.PAIEMENTS_ENT.includes(b.paiement) ? b.paiement : '' } : {}), historique: [{ at: new Date().toISOString(), statut: 'demande', par: 'site' }],
      createdAt: new Date().toISOString(), ip: req.ip, canal: SRC.canalVisite(visite) || (ent ? 'Site · page Entreprises' : anniv ? 'Site · page Anniversaire' : conseil ? 'Site · Demander un devis' : plat ? 'Site · commande de plateaux repas' : 'Site'), /* source de la demande : venue du site, ou d'une annonce Google Ads */
      ...(visite ? { visite } : {}), /* page d'arrivée, campagne utm, identifiant de clic Google (Jean-Luc, 2026-12-04) */
      provenance: SRC.provenance(visite || {}), /* « 1001 salles », « Google Ads », « Google (naturel) », « Direct »… (Jean-Luc, 2026-12-14) */
      ...(lieuRemp ? { lieuRemplace: LREMP.trace(lieuRemp) } : {}),
      ...(plat ? { sujet: 'Commande de plateaux repas', commandePlateaux: { paiement: b.paiement, cgv: true } } : {}),
    };
    /* minimum de commande d'une spécialité (népalais : 150 € TTC, sans minimum par plat ; Jean-Luc 2026-12-02), sur toute la sélection */
    { const ps = lignes.map(l => c.bySlug.get(l.slug)).filter(p => +p?.minCommandeSpeCents > 0).sort((a, b) => b.minCommandeSpeCents - a.minCommandeSpeCents)[0];
      if (!plat && ps && sousTotal < ps.minCommandeSpeCents) return res.status(400).json({ error: `Commande minimum ${euros(ps.minCommandeSpeCents).replace(',00', '')} TTC pour ${ps.minCommandeSpeNom || 'cette spécialité'} : il manque ${euros(ps.minCommandeSpeCents - sousTotal)}.` }); }
    /* minimum : 3 plateaux OU 100 € de commande (Jean-Luc, 2026-12-03) ; les coffrets pris avec les plateaux comptent dans les 100 €,
       pas dans les 3 plateaux (seuls les vrais plateaux repas comptent) */
    { const minC = Math.max(0, ...lignes.map(l => CMDP.minCmdLigne(l, c.bySlug.get(l.slug)))), nbPl = lignes.filter(l => PCMD.estPlateau(c.bySlug.get(l.slug)) && /plateau/i.test(c.bySlug.get(l.slug)?.unite || '')).reduce((t, l) => t + (+l.qte || 0), 0);
      if (plat && sousTotal < minC && nbPl < LIVR.MIN_PLATEAUX) return res.status(400).json({ error: `Les plateaux repas sont livrés dès ${LIVR.MIN_PLATEAUX} plateaux ou ${euros(minC).replace(',00', '')} de commande${lignes.some(l => l.avecPlateaux) ? ' (coffrets compris)' : ''} : il manque ${euros(minC - sousTotal)}.` }); }
    if (plat && b.paiement === 'especes' && demande.totalEstimeCents > CMDP.PLAFOND_ESPECES_CENTS) return res.status(400).json({ error: `En espèces, le paiement est limité à ${euros(CMDP.PLAFOND_ESPECES_CENTS).replace(',00', '')} par la loi : choisissez le virement pour cette commande.` });
    await store.set('demandes/' + id, demande);
    if (bonA) await BONS.marquerUtilise(bonA.id, { demandeId: id, ref, cents: bonCents, client: contact.nom });
    if (plat) return res.json(await commanderPlateaux(demande, b));
    if (demande.type === 'devis') await RMK.converti({ cle: s(b.panier, 40), email: contact.email, tel: contact.tel, demandeId: id }).catch(e => log.error?.('[remarketing]', e));
    const lien = await lienEspace(clientId);
    const R = c.reglages;
    let auto = null;
    if (demande.type === 'devis') {
      /* les demandes d'entreprise complètes partent aussi toutes seules (Jean-Luc, 2026-12-01) */
      try { auto = anniv ? { essaye: new Date().toISOString(), envoye: false, raisons: ['demande de la page Anniversaire, sans sélection'] } : conseil ? { essaye: new Date().toISOString(), envoye: false, enCours: true, conseil: true, raisons: ['devis estimatif en préparation par l’IA (bouton « Demander un devis »' + (pageC.nom ? ', page ' + pageC.nom : pageC.chemin === '/' ? ', accueil' : '') + ')'] } : lieuRemp ? await devisLieuRemplace(demande, lieuRemp) : await devisAutomatique(demande); }
      catch (e) { console.error('devis automatique', e); auto = { essaye: new Date().toISOString(), envoye: false, raisons: ['erreur pendant la préparation automatique'] }; }
      const d0 = (await store.get('demandes/' + id)) || demande;
      await store.set('demandes/' + id, { ...d0, devisAuto: auto });
    }
    /* devis estimatif par l'IA en tâche de fond, puis le commercial est prévenu (devisConseil) :
       « Demander un devis », ET toute autre demande de devis du site qui n'a pas pu recevoir son devis exact
       (sélection incomplète, page Anniversaire, page Entreprises…) — Jean-Luc 2026-12-10 : « mets-moi les devis automatiques
       sur toutes les demandes de devis de notre site ». L'interrupteur de Demandes de devis (devisAuto) coupe tout. */
    const recap = lignes.map(l => `<li>${esc(titreTexte(l.titre))}${l.variante ? ' · ' + esc(l.variante) : ''} — ${esc(qteUnite(l.qte, l.unite))}${l.surDevis ? ' (sur devis)' : ' · ' + euros(l.totalCents)}${l.promo ? ` (🎁 offre promo −${String(l.promo.pct).replace('.', ',')} %)` : ''}</li>`).join('') + promoMontants.map(m => `<li>🎁 ${m.bon ? '' : 'Offre promo : '}${esc(m.nom)} · − ${euros(m.cents)}</li>`).join('') + (demande.cadeau ? `<li>🍾 ${esc(demande.cadeau.nom)} (offre envoyée par e-mail, à prévoir avec la commande)</li>` : '');
    let conseilTache = null;
    if (demande.type === 'devis' && !auto?.envoye && !lieuRemp && !bonA && (conseil || R.devisAuto !== false)) { /* bon d'achat : devis à la main si le devis exact n'a pas pu partir */
      const nbServ = enviesC.includes('Personnel de service') ? Math.max(1, Math.ceil((+demande.evenement.invites || 0) / 25)) : 0;
      const pourquoi = conseil ? [] : (auto?.raisons || []);
      if (!conseil) { const d1 = (await store.get('demandes/' + id)) || demande; await store.set('demandes/' + id, { ...d1, devisAuto: { ...(auto || {}), enCours: true, raisons: [...pourquoi, 'devis estimatif en préparation par l’IA'] } }); }
      /* un seul e-mail au client (Jean-Luc, 2026-12-16) : celui du devis estimatif. L'accusé de réception ne part que si
         l'IA n'a finalement pas pu envoyer de devis (le client a alors au moins « votre demande est bien reçue ») */
      conseilTache = devisConseil((await store.get('demandes/' + id)) || demande, { envies: enviesC, serveurs: nbServ, pourquoi }).catch(e => { log.error?.('[conseil]', e); return null; })
        .then(async r => { if (!r?.envoye) await accuseClient((await store.get('demandes/' + id)) || demande, { lien, recap, prenom: prenomCl }).catch(e => log.error?.('[accusé]', e)); return r; });
      if (opts.surConseil) opts.surConseil(conseilTache);
    }
    if (auto?.envoye) return res.json({ ok: true, ref, prenom: prenomCl, totalEstimeCents: auto.ttcCents, devisEnvoye: true, espace: nouveau ? lien.replace(SITE, '') : '/espace-client' });
    /* accusé de réception : seulement quand aucun devis ne part tout seul (sinon le client n'a QUE l'e-mail de son devis,
       Jean-Luc 2026-12-16 : « le premier mail est à supprimer, il ne sert absolument à rien ») */
    if (!conseilTache) await accuseClient(demande, { lien, recap, auto, prenom: prenomCl }).catch(e => log.error?.('[accusé]', e));
    alerterDemande(demande, auto, `${auto?.raisons?.length ? '⚠ ' : ''}Nouvelle ${demande.type === 'contact' ? 'question' : ent ? 'demande ENTREPRISE' : anniv ? 'demande ANNIVERSAIRE' : conseil ? 'demande de CONSEIL (à rappeler)' : 'demande de devis'} ${ref} : ${contact.nom}${ent ? ' (' + contact.societe + ')' : ''}`, `<p><b>${esc(contact.nom)}</b> ${esc(contact.societe)} · ${esc(contact.email)} · ${esc(contact.tel)}</p><p>${esc(demande.evenement.type)} · ${esc(dateFr(demande.evenement.date))} · ${demande.evenement.invites} invités · ${esc(demande.evenement.ville)}</p><ul>${recap}</ul>${ent ? `<p><b>🏢 Demande Entreprise</b> (page Entreprises)${demande.paiement ? ' · paiement souhaité : ' + esc(demande.paiement) : ''}</p>` : ''}${conseil ? `<p><b>💬 Le client veut être conseillé</b> · page : ${esc(pageC.nom || (pageC.chemin === '/' ? 'Accueil' : pageC.chemin))}${budgetC ? ' · budget : ' + esc(budgetC) : ''}</p>` : ''}<p>${esc(demande.message)}</p>${auto?.raisons?.length ? `<p><b>Devis à préparer à la main :</b> ${esc(auto.raisons.join(' ; '))}.</p>` : ''}<p><a href="${SITE}/admin#/demandes/${id}">Ouvrir dans le back-office</a></p>`, `Magnolia : nouvelle demande ${ent ? 'ENTREPRISE ' : conseil ? 'de CONSEIL ' : ''}${ref} de ${contact.nom}${ent ? ' (' + contact.societe + ')' : ''}${demande.totalEstimeCents ? ', ' + euros(demande.totalEstimeCents) : ''}, ${demande.evenement.invites} pers. le ${dateFr(demande.evenement.date)}${auto?.raisons?.length ? '. Devis à faire à la main' : ''}.`, { lien, equipeSeule: true }).catch(() => {}); /* le client a eu son message plus haut (accuseClient) */
    /* le lien direct vers l'espace n'est rendu qu'à un nouveau client ; un client connu le reçoit par e-mail */
    res.json({ ok: true, ref, prenom: prenomCl, totalEstimeCents: demande.totalEstimeCents, ...(conseilTache ? { devisEstimatif: true } : {}), espace: nouveau ? lien.replace(SITE, '') : '/espace-client' });
  }));

  /* ---------- désinscription des e-mails d'information (lien en bas de chaque e-mail groupé, et bouton « Se désinscrire » de Gmail / Apple Mail) ---------- */
  async function desinscrire(id, t) {
    const c = id && await store.get('clients/' + id);
    if (!c || !DIF.jetonOk(await secretDesinscription(), id, t)) return null;
    if (!c.desinscrit?.email) { const now = new Date().toISOString(); await store.set('clients/' + id, { ...c, desinscrit: { ...(c.desinscrit || {}), email: true, le: c.desinscrit?.le || now, leEmail: now } }); profilsCache = null; }
    return c;
  }
  app.get('/desinscription', wrap(async (req, res) => {
    const id = s(req.query.c, 40), t = s(req.query.t, 40), ok = id && (await store.get('clients/' + id)) && DIF.jetonOk(await secretDesinscription(), id, t);
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(DIF.pageDesinscription({ etat: ok ? 'demander' : 'invalide', action: '/desinscription?c=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(t), R: (await cat.get()).reglages }));
  }));
  app.post('/desinscription', express.urlencoded({ extended: false }), wrap(async (req, res) => {
    const c = await desinscrire(s(req.query.c, 40), s(req.query.t, 40));
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(DIF.pageDesinscription({ etat: c ? 'fait' : 'invalide', R: (await cat.get()).reglages }));
  }));

  /* ---------- espace client (Jean-Luc 2026-11-30) ----------
     Connexion par e-mail + mot de passe. Le mot de passe se crée au premier passage (lien reçu par e-mail,
     « Première connexion ou mot de passe oublié ») ; le lien des e-mails de demande ouvre toujours l'espace directement.
     Mot de passe : _clientpass/<clientId> (jamais dans la fiche client). Session : cookie mg_c, 90 jours. */
  const lienTries = limiter(5, 60 * 60e3);
  const connTries = limiter(10, 15 * 60e3);
  const MDP_MIN = 8;
  async function ouvrirSessionClient(res, clientId) {
    const tok = rid(32);
    await store.set('_csessions/' + sha(tok), { clientId, expires: Date.now() + 90 * 86400e3 });
    setCookie(res, 'mg_c', tok, 90 * 86400);
  }
  async function lienMotDePasse(clientId) {
    const tok = rid(24);
    await store.set('_clinks/' + sha(tok), { clientId, mdp: true, expires: Date.now() + 86400e3 });
    return SITE + '/espace-client/mot-de-passe?t=' + tok;
  }
  /* « Première connexion ou mot de passe oublié » : même réponse que l'adresse soit connue ou non */
  app.post('/api/client/lien', sameSite, json, wrap(async (req, res) => {
    const email = s(req.body?.email, 160).toLowerCase();
    if (!lienTries(req.ip) || !lienTries('m|' + email)) return res.status(429).json({ error: 'Trop de demandes. Réessayez plus tard.' });
    const idx = isEmail(email) ? await store.get('_clientemail/' + sha(email)) : null;
    const cl = idx ? await store.get('clients/' + idx.id) : null;
    if (cl) {
      const lien = await lienMotDePasse(idx.id), R = (await cat.get()).reglages;
      const deja = !!(await store.get('_clientpass/' + idx.id));
      await brevo.sendEmail({ to: email, name: cl.nom, replyTo: R.email, subject: deja ? 'Magnolia Traiteur : changer votre mot de passe' : 'Magnolia Traiteur : créez votre mot de passe',
        html: `<p>Bonjour ${esc(String(cl.nom || '').split(' ')[0])},</p><p>${deja ? 'Pour choisir un nouveau mot de passe' : 'Pour créer votre mot de passe et ouvrir votre espace client'}, cliquez ici (lien valable 24 heures) :</p><p><a href="${lien}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">${deja ? 'Choisir un nouveau mot de passe' : 'Créer mon mot de passe'}</a></p><p>Vous y retrouverez vos demandes, vos devis et vos factures.</p><p class="small">Vous n’avez rien demandé ? Ignorez simplement cet e-mail.</p><p>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p>`,
        text: lien }).catch(e => log.error?.(e));
    }
    res.json({ ok: true });
  }));
  app.post('/api/client/connexion', sameSite, json, wrap(async (req, res) => {
    const email = s(req.body?.email, 160).toLowerCase(), mdp = String(req.body?.password || '').slice(0, 200);
    if (!connTries(req.ip) || !connTries('m|' + email)) return res.status(429).json({ error: 'Trop d’essais. Réessayez dans 15 minutes, ou cliquez sur « Mot de passe oublié ».' });
    const idx = isEmail(email) ? await store.get('_clientemail/' + sha(email)) : null;
    const pw = idx ? await store.get('_clientpass/' + idx.id) : null;
    if (!pw || !mdp || !(await bcrypt.compare(mdp, pw.hash)) || !(await store.get('clients/' + idx.id))) return res.status(401).json({ error: 'E-mail ou mot de passe incorrect. Première connexion ? Cliquez sur « Première connexion ou mot de passe oublié ».' });
    await ouvrirSessionClient(res, idx.id);
    res.json({ ok: true });
  }));
  /* « ✏ Modifier mes coordonnées » dans Mon espace (Jean-Luc, 2026-12-08) : le client change lui-même Prénom, Nom, Société, Téléphone, Adresse.
     L'e-mail reste l'identifiant de connexion : non modifiable ici (« contactez-nous »). La fiche client est mise à jour comme au back-office
     (Prénom NOM, téléphone au format SMS, département, entreprise reliée) et le changement est noté dans l'historique du client. */
  app.post('/api/client/coordonnees', sameSite, json, wrap(async (req, res) => {
    if (!req.client) return res.status(401).json({ error: 'Connectez-vous d’abord.' });
    const before = await store.get('clients/' + req.client.id);
    if (!before) return res.status(401).json({ error: 'Connectez-vous d’abord.' });
    const b = req.body || {}, t = (k, n) => String(b[k] ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
    const data = { prenom: t('prenom', 60), nomFamille: t('nomFamille', 60), societe: t('societe', 120), tel: t('tel', 30), adresse: t('adresse', 200), cp: t('cp', 10), ville: t('ville', 80) };
    if (!data.prenom || !data.nomFamille) return res.status(400).json({ error: 'Merci d’indiquer votre prénom et votre nom.' });
    if (data.tel && !normTel(data.tel)?.ok) return res.status(400).json({ error: 'Ce numéro de téléphone ne semble pas valide.' });
    nomsClient(data, before); ficheClientNette(data, before);
    /* prénom et nom comparés case par case : « Jean » → « Jean-Luc » peut laisser le « Prénom NOM » complet identique
       (fiche « Jean-Luc BERNARD » mais case Prénom « Jean ») : sans ça, rien n'était enregistré (Jean-Luc, 2026-12-08) */
    const ETIQ = { prenom: 'Prénom', nomFamille: 'Nom', societe: 'Société', tel: 'Téléphone', adresse: 'Adresse', cp: 'Code postal', ville: 'Ville' };
    const chg = Object.keys(ETIQ).filter(k => String(data[k] ?? '') !== String(before[k] ?? ''));
    if (!chg.length) return res.json({ ok: true, rien: true });
    const now = new Date().toISOString();
    const next = { ...before, ...data, derniereActivite: now,
      journal: [...(before.journal || []), { id: rid(6), at: now, type: 'note', texte: '✏ Coordonnées modifiées par le client dans Mon espace : ' + chg.map(k => `${ETIQ[k]} « ${before[k] || '—'} » → « ${data[k] || '—'} »`).join(' ; '), par: 'Client (Mon espace)' }] };
    await ENT.avantClient(next, before);
    await store.set('clients/' + before.id, next);
    res.json({ ok: true });
  }));
  /* création / changement du mot de passe : avec le lien reçu par e-mail (t) ou une fois connecté */
  app.post('/api/client/mot-de-passe', sameSite, json, wrap(async (req, res) => {
    const mdp = String(req.body?.password || '');
    if (mdp.length < MDP_MIN) return res.status(400).json({ error: `Le mot de passe doit faire au moins ${MDP_MIN} caractères.` });
    if (mdp.length > 200) return res.status(400).json({ error: 'Mot de passe trop long.' });
    let clientId = null, lienCle = null;
    if (req.body?.t) {
      lienCle = '_clinks/' + sha(String(req.body.t));
      const l = await store.get(lienCle);
      if (!l || l.expires < Date.now()) return res.status(400).json({ error: 'Ce lien a expiré : demandez-en un nouveau.' });
      clientId = l.clientId;
    } else if (req.client) clientId = req.client.id;
    if (!clientId || !(await store.get('clients/' + clientId))) return res.status(401).json({ error: 'Connectez-vous d’abord.' });
    await store.set('_clientpass/' + clientId, { hash: await bcrypt.hash(mdp, 11), le: new Date().toISOString() });
    if (lienCle) { await store.delete(lienCle); await ouvrirSessionClient(res, clientId); }
    res.json({ ok: true });
  }));
  app.get('/espace-client/mot-de-passe', wrap(async (req, res) => {
    const c = await cat.get(), t = s(req.query.t, 60);
    const l = t ? await store.get('_clinks/' + sha(t)) : null;
    const cl = l && l.expires > Date.now() ? await store.get('clients/' + l.clientId) : null;
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').send(cl ? views.espaceMotDePasse(c, { token: t, client: cl, deja: !!(await store.get('_clientpass/' + cl.id)) }) : views.espaceConnexion(c, 'Ce lien a expiré : demandez-en un nouveau ci-dessous.', { oubli: true }));
  }));
  app.get('/espace-client', wrap(async (req, res) => {
    const c = await cat.get();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex');
    if (req.query.t) {
      const l = await store.get('_clinks/' + sha(String(req.query.t)));
      if (!l || l.expires < Date.now()) return res.send(views.espaceConnexion(c, 'Ce lien a expiré : connectez-vous avec votre e-mail et votre mot de passe.'));
      if (l.mdp) return res.redirect('/espace-client/mot-de-passe?t=' + encodeURIComponent(String(req.query.t)));
      await ouvrirSessionClient(res, l.clientId);
      return res.redirect('/espace-client');
    }
    if (!req.client) return res.send(views.espaceConnexion(c));
    const client = await store.get('clients/' + req.client.id);
    if (!client) return res.send(views.espaceConnexion(c));
    const demandes = (await store.list('demandes')).map(d => d.data).filter(d => d && d.clientId === req.client.id && d.type !== 'contact').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    /* tous les devis du client, y compris ceux faits par un commercial sans demande sur le site */
    const devis = (await OPV.sansRepris(store).list('devis')).map(d => d.data).filter(d => d && d.clientId === req.client.id && d.statut !== 'brouillon')
      .map(d => ({ ...d, _ttc: totaux(d).ttcCents })).sort((a, b) => String(b.envoyeLe || b.createdAt).localeCompare(String(a.envoyeLe || a.createdAt)));
    /* factures envoyées au client (ou déjà réglées) ; jamais une facture en préparation */
    const factures = (await store.list('factures')).map(d => d.data).filter(f => f && f.clientId === req.client.id && (f.envoyeeLe || FAC.etat(f).regleCents))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const onglet = ['demandes', 'devis', 'factures', 'infos'].includes(req.query.o) ? req.query.o : '';
    res.send(views.espace(c, { client, demandes, devis, factures, onglet, aMotDePasse: !!(await store.get('_clientpass/' + client.id)) }));
  }));
  app.post('/espace-client/deconnexion', wrap(async (req, res) => {
    if (req.client) await store.delete('_csessions/' + req.client.session);
    setCookie(res, 'mg_c', '', 0);
    res.redirect('/espace-client');
  }));

  /* ---------- devis et factures en ligne (lien privé) ---------- */
  async function devisParToken(token) {
    const idx = await store.get('_devistoken/' + sha(token));
    return idx ? store.get('devis/' + idx.id) : null;
  }
  /* bon de préparation ouvert par la personne qui prépare (lien de l'e-mail / du SMS), sans connexion : jamais de prix */
  app.get('/preparation/:token', wrap(async (req, res, next) => {
    if (!/^[\w-]{16,40}$/.test(req.params.token)) return next();
    const b = (await store.list('prepas')).map(x => x.data).find(x => x?.token === req.params.token);
    if (!b) return next();
    const dvP = b.devisId ? await store.get('devis/' + b.devisId) : null;
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(require('./prepa').documentHtml({ ...b, metro: await metroBon(b.lignes, (await cat.get()).bySlug), especesCents: dvP?.paiementDemande?.especesCents || 0, cautionCents: dvP?.paiementDemande?.cautionCents || 0, sansCaution: !!dvP?.paiementDemande?.sansCaution, cautionRecup: b.devisId ? await store.get('prepasCaution/' + b.devisId) : null }, { R: (await cat.get()).reglages || {}, par: b.majPar || '', recup: req.query.recup === '1', liv: req.query.livraison === '1', bySlug: (await cat.get()).bySlug }));
  }));
  app.get('/devis/:token', wrap(async (req, res, next) => {
    const d = await devisParToken(req.params.token);
    if (!d || d.statut === 'brouillon') return next();
    const c = await cat.get();
    if (!d.vuLe) { await store.set('devis/' + d.id, { ...d, vuLe: new Date().toISOString() }); }
    const resteCents = d.statut === 'accepte' ? await resteDevis(d) : null;
    res.set('Cache-Control', 'no-store').send(views.devisPage(c, d, totaux(d), { client: await store.get('clients/' + d.clientId), demande: d.demandeId ? await store.get('demandes/' + d.demandeId) : null, merci: req.query.paye === '1', klarnaKo: req.query.klarna === '0', resteCents }));
  }));
  /* lien « 👥 Envoyer à une autre personne » (commercial, collègue, partenaire) : la page du client en lecture seule, même pour un brouillon,
     sans marquer le devis « vu par le client » (Jean-Luc 2026-12-18). Clé propre au devis, différente du lien du client. */
  app.get('/devis-equipe/:cle', wrap(async (req, res, next) => {
    if (!/^[\w-]{16,60}$/.test(req.params.cle)) return next();
    const idx = await store.get('_devisequipe/' + sha(req.params.cle)), d = idx && await store.get('devis/' + idx.id);
    if (!d || d.cleEquipe !== req.params.cle) return next();
    const c = await cat.get(), der = (d.partages || []).slice(-1)[0];
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').send(views.devisPage(c, d, totaux(d), { apercu: true, equipe: { par: der?.par || '', cle: d.cleEquipe }, client: await store.get('clients/' + d.clientId), demande: d.demandeId ? await store.get('demandes/' + d.demandeId) : null }));
  }));
  /* le client coche ses choix de formule sur son devis (Jean-Luc, 2026-12-18) : enregistrés à chaque case, server/choix-client.js */
  app.post('/api/devis/:token/choix', sameSite, json, wrap(async (req, res) => {
    const d = await devisParToken(req.params.token);
    if (!d || d.statut !== 'envoye') return res.status(400).json({ error: 'Ce devis ne peut plus être modifié en ligne.' });
    if (d.validiteJusquau && d.validiteJusquau < new Date().toISOString().slice(0, 10)) return res.status(400).json({ error: 'Ce devis a expiré : appelez-nous pour le mettre à jour.' });
    const c = await cat.get(), CF = require('./choix-client');
    const cf = CF.enregistrer(d, c.bySlug, s(req.body?.cle, 200), req.body?.choix && typeof req.body.choix === 'object' ? req.body.choix : {}, 'client');
    if (!cf) return res.status(400).json({ error: 'Cette formule n’est plus sur le devis : rechargez la page.' });
    const next = { ...d, choixFormules: cf };
    await store.set('devis/' + d.id, next);
    const f = CF.formules(next, c.bySlug).find(x => x.cle === req.body.cle);
    res.json({ ok: true, complet: !!f?.complet, tout: !CF.aCocher(next, c.bySlug).length });
  }));
  app.post('/api/devis/:token/:action(accepter|refuser)', sameSite, json, wrap(async (req, res) => {
    const d = await devisParToken(req.params.token);
    if (!d || d.statut !== 'envoye') return res.status(400).json({ error: 'Ce devis ne peut plus être modifié en ligne.' });
    const now = new Date().toISOString();
    const accepte = req.params.action === 'accepter';
    const nom = s(req.body?.nom, 120);
    if (accepte && nom.length < 3) return res.status(400).json({ error: 'Merci d’indiquer votre nom.' });
    const cDv = accepte ? await cat.get() : null, CFa = require('./choix-client');
    if (accepte && CFa.aCocher(d, cDv.bySlug).length) return res.status(400).json({ error: 'Cochez d’abord tous vos choix dans le devis (entrées, plats, desserts…) : la signature sera alors possible.', choix: true });
    /* signer = commander (Jean-Luc, 2026-12-23) : 4 jours au moins et 400 € minimum pour le traiteur, et l'adresse complète de livraison si on ne l'a pas encore */
    let adrSig = null;
    if (accepte) {
      const e0 = d.evenement || {}, bloc = DELAI.blocageSignature(d, cDv.bySlug, cDv.reglages);
      if (bloc) return res.status(400).json({ error: bloc, bloque: true });
      if (views.adresseADemander(cDv, d)) {
        const a = [s(req.body?.adresse, 200), s(req.body?.complement, 200)], cp = e0.cp || s(req.body?.cp, 5).replace(/\D/g, ''), ville = e0.ville || s(req.body?.ville, 80);
        if (a[0].length < 4 || !/^\d{5}$/.test(cp) || !ville) return res.status(400).json({ error: 'Merci d’indiquer l’adresse complète de livraison (numéro, rue, code postal et ville).', adresse: true });
        adrSig = { adresse: a.filter(Boolean).join(' · '), cp, ville };
      }
    }
    /* raison du refus choisie par le client dans la fenêtre « Je ne donne pas suite » (Jean-Luc, 2026-12-08) */
    const mt = accepte ? '' : s(req.body?.motif, 160).replace(/\s+/g, ' ').trim();
    const motif = mt ? mt.charAt(0).toUpperCase() + mt.slice(1) : '';
    const next = { ...d, ...(adrSig ? { evenement: { ...(d.evenement || {}), ...adrSig } } : {}), statut: accepte ? 'accepte' : 'refuse', ...(accepte && CFa.formules(d, cDv.bySlug).length ? { choixFormules: CFa.figer(d, cDv.bySlug, 'client') } : {}), ...(accepte ? { signature: { nom, at: now, ip: req.ip, ua: s(req.get('user-agent'), 200) } } : { refuseLe: now, ...(motif ? { motifRefus: motif } : {}) }) };
    await store.set('devis/' + d.id, next);
    if (adrSig) { /* l'adresse suit sur la demande et sur la fiche client (si elle n'en a pas) */
      const dm = d.demandeId ? await store.get('demandes/' + d.demandeId) : null, cl = d.clientId ? await store.get('clients/' + d.clientId) : null;
      if (dm) await store.set('demandes/' + d.demandeId, { ...dm, evenement: { ...(dm.evenement || {}), ...adrSig } });
      if (cl && !cl.livraison?.identique && !cl.livraison?.adresse && (!cl.livraison?.cp || cl.livraison.cp === adrSig.cp)) await store.set('clients/' + d.clientId, { ...cl, livraison: LC.nette({ ...(cl.livraison || {}), ...adrSig }) });
    }
    /* refuser une petite péniche proposée en complément ne ferme pas l'opportunité tant qu'un autre devis est ouvert ou signé (Jean-Luc 2026-12-22) */
    const autreVivant = !accepte && d.complementaire && (await store.list('devis')).some(x => x.data?.demandeId === d.demandeId && x.data.id !== d.id && ['envoye', 'accepte'].includes(x.data.statut));
    if (d.demandeId && !autreVivant) await changerStatut(d.demandeId, accepte ? 'accord' : 'refuse', 'client (en ligne)', motif ? { motifRefus: motif, motifRefusClient: true } : null);
    const t = totaux(d);
    if (accepte) {
      const cl = await store.get('clients/' + d.clientId); const R = (await cat.get()).reglages;
      const ac = regleAcompte(t.ttcCents, d, R.tarifs);
      if (cl?.email) brevo.sendEmail({ to: cl.email, name: cl.nom, replyTo: R.email, subject: `Magnolia Traiteur : votre devis ${d.numero} est signé`,
        html: `<p>Bonjour ${esc((cl.nom || '').split(' ')[0])},</p><p>Merci pour votre confiance ! Votre devis ${esc(d.numero)} (${euros(t.ttcCents)} TTC) est bien signé.</p><p>Pour réserver définitivement votre date, il reste à régler ${ac.total ? `la totalité (${euros(ac.cents)})` : `l’acompte de ${ac.pct} % (${euros(ac.cents)})`} : <a href=\"${SITE}/devis/${d.token}\">voir le devis et payer</a>.</p><p>À très vite,<br>L’équipe Magnolia Traiteur<br>${esc(R.telephone)}</p>`,
        text: `Votre devis ${d.numero} est signé. Paiement : ${SITE}/devis/${d.token}` }).catch(e => log.error?.(e));
    }
    /* plateaux repas : prévenir la cuisine (CRM › Plateaux repas) ; puis SMS « une commande a été validée », sauf aux numéros de l'alerte « Devis signé » ci-dessous */
    if (accepte) alerterCommande(d.id, { saufTels: String((await cat.get()).reglages.alertes?.sms || '').split(/[,;]+/) });
    const libre = d.demandeId && !(await store.get('demandes/' + d.demandeId))?.priseEnCharge; /* aucun commercial encore : à appeler */
    alerterEquipe(`Devis ${d.numero} ${accepte ? 'SIGNÉ' : 'refusé'} par le client`, `<p>Le devis ${esc(d.numero)} (${euros(t.ttcCents)} TTC) a été ${accepte ? 'signé en ligne par <b>' + esc(nom) + '</b>' : 'refusé'}.</p>${accepte ? CFa.formules(next, cDv.bySlug).map(f => `<p><b>Choix du client · ${esc(f.designation.replace(/\*\*/g, ''))}</b><br>${esc(CFa.texte(f))}</p>`).join('') : ''}${!accepte ? `<p>Raison donnée par le client : <b>${motif ? esc(motif) : 'aucune'}</b></p>` : ''}${libre ? '<p><b>Aucun commercial ne l’a encore pris : la demande attend dans « Nouvelles opportunités », il faut appeler le client (« Je prends ce client »).</b></p>' : ''}<p><a href="${SITE}/admin#/devis/${d.id}">Ouvrir</a></p>`, `Magnolia : ${accepte ? 'une commande a été validée, ' : ''}devis ${d.numero} ${accepte ? `signé par ${nom} (${euros(t.ttcCents)} TTC)` : 'refusé'}${!accepte && motif ? ' (« ' + motif.slice(0, 70) + ' »)' : ''}${libre ? ', client à appeler (Nouvelles opportunités)' : ''}`).catch(() => {});
    res.json({ ok: true });
  }));
  /* destinataire d'une alerte sur un devis : le commercial du devis (coordonnées à jour dans Équipe & activité), sinon null (→ alertes de l'équipe) */
  async function commercialDuDevis(d) {
    const R = (await cat.get()).reglages, P = (R.alertes?.personnes || []).filter(x => x.nom);
    const c0 = d.commercial === null ? null : (d.commercial || P[0] || null);
    const users = c0?.nom ? (await store.list('_users')).map(x => x.data).filter(u => u && !u.disabled) : [];
    const memeNom = n => x => nomCle(x) === nomCle(n);
    const uCom = c0?.nom ? users.find(u => nomCle(u.name) === nomCle(c0.nom)) : null;
    return c0?.nom ? { nom: c0.nom, email: P.find(memeNom(c0.nom))?.email || c0.email || uCom?.email || '', tel: P.find(memeNom(c0.nom))?.tel || c0.tel || uCom?.portable || '' } : null;
  }
  async function prevenirCommercial(com, { sujet, html, sms, replyTo }) {
    try {
      if (com?.email || com?.tel) {
        if (com.email) await brevo.sendEmail({ signature: false, to: com.email, name: com.nom, replyTo: replyTo || undefined, subject: sujet, html, text: html.replace(/<[^>]+>/g, ' ') });
        if (com.tel) await brevo.sendSms({ to: com.tel, content: sms });
      } else await alerterEquipe(sujet, html, sms);
    } catch (e) { log.error?.(e); }
  }
  /* avis négatif ou problème après une prestation : équipe prévenue, et le commercial du devis s'il n'est pas déjà dans les alertes */
  async function alerterAvis(x) {
    const cl = x.clientId ? await store.get('clients/' + x.clientId) : null, d = await store.get('devis/' + x.devisIds[0]);
    const nom = nomPropre(cl?.nom || x.nom) || 'Un client', tel = cl?.tel || '', lien = SITE + '/admin#/avis';
    const sujet = `📞 Client à rappeler : ${nom}, avis ${x.note}/5`;
    const html = `<p><b style="color:#c0392b">${esc(nom)}${cl?.societe ? ' (' + esc(cl.societe) + ')' : ''} est à rappeler</b> après sa prestation du ${esc(dateFr(x.date))}${x.evenement ? ' (' + esc(x.evenement) + ')' : ''}.</p><p>${esc(x.raison)}</p><blockquote style="border-left:3px solid #c9a45c;margin:12px 0;padding:8px 14px;background:#f7f3ea">${'★'.repeat(x.note)}${'☆'.repeat(5 - x.note)}<br>${esc(x.texte).replace(/\n/g, '<br>')}</blockquote><p>${tel ? `Téléphone : <a href="tel:${esc(tel.replace(/\s/g, ''))}"><b>${esc(tel)}</b></a><br>` : ''}<a href="${lien}">Ouvrir « Envoi des avis clients »</a></p>`;
    const sms = `Magnolia : client à rappeler, ${nom}, avis ${x.note}/5 (prestation du ${dateFr(x.date)}).${tel ? ' Tél. ' + tel : ''}`;
    await alerterEquipe(sujet, html, sms);
    const com = d ? await commercialDuDevis(d) : null, R = (await cat.get()).reglages;
    if (com?.email && !String(R.alertes?.emails || env.ALERT_EMAILS || '').toLowerCase().includes(com.email.toLowerCase())) await prevenirCommercial(com, { sujet, html, sms, replyTo: cl?.email });
  }
  /* commentaire laissé par le client sur son devis : gardé sur le devis et envoyé au commercial du devis (e-mail + SMS) */
  app.post('/api/devis/:token/commentaire', sameSite, json, wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const d = await devisParToken(req.params.token);
    if (!d || d.statut === 'brouillon') return res.status(404).json({ error: 'Devis introuvable.' });
    const texte = String(req.body?.texte ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000);
    if (texte.length < 2) return res.status(400).json({ error: 'Écrivez votre commentaire.' });
    if ((d.commentaires || []).length >= 50) return res.status(400).json({ error: 'Trop de commentaires sur ce devis : appelez-nous.' });
    const cl = await store.get('clients/' + d.clientId);
    const nom = nomPropre(cl?.nom || d.clientNom || '') || 'Le client';
    const now = new Date().toISOString();
    await store.set('devis/' + d.id, { ...d, commentaires: [...(d.commentaires || []), { at: now, texte, nom }] });
    const com = await commercialDuDevis(d);
    const t = totaux(d), lien = `${SITE}/admin#/devis/${d.id}`;
    const sujet = `Commentaire de ${nom} sur le devis ${d.numero}`;
    const html = `<p>Bonjour${com?.nom ? ' ' + esc(com.nom.split(' ')[0]) : ''},</p><p><b>${esc(nom)}</b>${cl?.societe ? ' (' + esc(cl.societe) + ')' : ''} a laissé un commentaire sur le devis <b>${esc(d.numero)}</b> (${euros(t.ttcCents)} TTC) :</p><blockquote style="border-left:3px solid #c9a45c;margin:12px 0;padding:8px 14px;background:#f7f3ea">${esc(texte).replace(/\n/g, '<br>')}</blockquote><p>${cl?.tel ? `Téléphone : <a href="tel:${esc(cl.tel.replace(/\s/g, ''))}">${esc(cl.tel)}</a><br>` : ''}${cl?.email ? `E-mail : <a href="mailto:${esc(cl.email)}">${esc(cl.email)}</a><br>` : ''}<a href="${lien}">Ouvrir le devis dans le back-office</a></p>`;
    const court = texte.replace(/\s+/g, ' ');
    const sms = `Magnolia : ${nom} a commenté le devis ${d.numero} : « ${court.length > 200 ? court.slice(0, 197) + '…' : court} »${cl?.tel ? ' Tél. ' + cl.tel : ''}`;
    await prevenirCommercial(com, { sujet, html, sms, replyTo: cl?.email });
    res.json({ ok: true });
  }));
  /* « Rappelez-moi » → la demande est aussi une OPPORTUNITÉ (Jean-Luc, 2026-12-17 : la bande rouge apparaissait sur le tableau de bord
     mais rien dans les opportunités quand le devis avait été fait à la main, sans demande du site).
     - devis sans opportunité : une opportunité est créée et reliée au devis ; « Opportunités en cours » au nom du commercial du devis,
       ou « Nouvelles opportunités » si le devis n'a pas de commercial ;
     - opportunité archivée ou classée : elle ressort ; pas encore prise en charge : elle remonte dans « Nouvelles opportunités ». */
  async function opportuniteDuRappel(devisId) {
    const d = await store.get('devis/' + devisId);
    const r = (d?.rappels || []).find(x => !x.traiteLe);
    if (!d || !r) return null;
    const marque = { at: r.at, par: 'le client', rappel: true, devis: d.numero || '' };
    const ex = d.demandeId ? await store.get('demandes/' + d.demandeId) : null;
    if (ex) {
      if (ex.type === 'contact' || ex.statut === 'refuse') return ex.id;
      const { archive: _a, classee: _c, ...suite } = ex;
      if (!ex.priseEnCharge) suite.remiseNouvelle = marque;
      if (ex.archive || ex.classee || !ex.priseEnCharge) await store.set('demandes/' + ex.id, suite);
      return ex.id;
    }
    const cl = d.clientId ? await store.get('clients/' + d.clientId) : null;
    const com = equipier(d.commercial?.nom || '');
    const id = 'd_' + rid(8), ref = await prochainNumero(store, 'demande'), ev = d.evenement || {};
    const demande = {
      id, ref, type: 'devis', source: 'Devis · 📞 Rappelez-moi', clientId: d.clientId || null,
      contact: { nom: nomPropre(cl?.nom || d.clientNom || '') || 'Client', email: cl?.email || '', tel: cl?.tel || '', societe: cl?.societe || '' },
      evenement: { type: ev.type || '', date: ev.date || '', invites: +ev.invites || 0, cp: ev.cp || '', ville: ev.ville || '', adresse: ev.adresse || '', horaire: ev.horaire || '' },
      lignes: [], sousTotalCents: 0, totalEstimeCents: totaux(d).ttcCents,
      message: `📞 Le client demande à être rappelé suite à son devis ${d.numero || ''}.`, statut: 'devis_envoye',
      historique: [{ at: r.at, statut: 'devis_envoye', par: 'client' }], createdAt: r.at, commercial: com,
      ...(com ? { priseEnCharge: { at: r.at, par: com, quoi: 'devis fait par ' + com } } : { remiseNouvelle: marque }),
    };
    await store.set('demandes/' + id, demande);
    const frais = await store.get('devis/' + d.id);
    if (frais && !frais.demandeId) await store.set('devis/' + d.id, { ...frais, demandeId: id });
    return id;
  }
  /* « 📞 Rappelez-moi » sur la page du devis (Jean-Luc, 2026-12-08) : demande gardée sur le devis (rappels[]), bandeau rouge clignotant
     « Le client demande à être rappelé » dans le back-office jusqu'au « ✔ Rappelé », et alerte au commercial du devis (e-mail + SMS) */
  app.post('/api/devis/:token/rappel', sameSite, json, wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const d = await devisParToken(req.params.token);
    if (!d || d.statut === 'brouillon') return res.status(404).json({ error: 'Devis introuvable.' });
    const enCours = (d.rappels || []).find(r => !r.traiteLe);
    if (enCours) return res.json({ ok: true, deja: true });
    if ((d.rappels || []).length >= 30) return res.status(400).json({ error: 'Appelez-nous directement, merci.' });
    const cl = await store.get('clients/' + d.clientId);
    const nom = nomPropre(cl?.nom || d.clientNom || '') || 'Le client';
    const now = new Date().toISOString();
    await store.set('devis/' + d.id, { ...d, rappels: [...(d.rappels || []), { at: now, nom }] });
    if (cl) await store.set('clients/' + cl.id, { ...cl, derniereActivite: now });
    await opportuniteDuRappel(d.id).catch(e => console.error('[rappel] opportunité', e));
    const com = await commercialDuDevis(d);
    const t = totaux(d), lien = `${SITE}/admin#/clients/${d.clientId || ''}`;
    const sujet = `📞 ${nom} demande à être rappelé(e) suite au devis ${d.numero}`;
    const html = `<p>Bonjour${com?.nom ? ' ' + esc(com.nom.split(' ')[0]) : ''},</p><p><b style="color:#c0392b">${esc(nom)}${cl?.societe ? ' (' + esc(cl.societe) + ')' : ''} demande à être rappelé(e) suite à son devis ${esc(d.numero)}</b> (${euros(t.ttcCents)} TTC).</p><p>${cl?.tel ? `Téléphone : <a href="tel:${esc(cl.tel.replace(/\s/g, ''))}"><b>${esc(cl.tel)}</b></a><br>` : ''}${cl?.email ? `E-mail : <a href="mailto:${esc(cl.email)}">${esc(cl.email)}</a><br>` : ''}<a href="${lien}">Ouvrir sa fiche dans le back-office</a></p><p>Une fois le client rappelé, cliquez sur « ✔ Rappelé » sur sa fiche : le bandeau rouge disparaît.</p>`;
    const sms = `Magnolia : ${nom} demande à être rappelé(e) suite au devis ${d.numero}.${cl?.tel ? ' Tél. ' + cl.tel : ''}`;
    await prevenirCommercial(com, { sujet, html, sms, replyTo: cl?.email });
    res.json({ ok: true });
  }));
  app.get('/facture/:token', wrap(async (req, res, next) => {
    const idx = await store.get('_facturetoken/' + sha(req.params.token));
    const f = idx ? await store.get('factures/' + idx.id) : null;
    if (!f) return next();
    res.set('Cache-Control', 'no-store').send(views.facturePage(await cat.get(), f, totaux(f)));
  }));

  /* ---------- Paiement par carte au montant exact : Stripe Checkout (Jean-Luc, 2026-12-03, server/paiement-carte.js) ---------- */
  const STRIPE_CTX = { uid: 'stripe', name: 'Client (paiement par carte en ligne)', email: '' };
  async function facturesDuDevis(d) { return (await store.list('factures')).map(x => x.data).filter(f => f && f.devisId === d.id && f.type !== 'avoir' && !f.annuleeParAvoir); }
  /* montant à payer par carte, calculé ici (jamais lu dans l'adresse) : déjà réglé déduit */
  async function montantCarte(type, doc) {
    if (type === 'facture') return doc.type === 'avoir' || doc.annuleeParAvoir ? 0 : FAC.etat(doc).resteCents || 0;
    const d = doc, t = totaux(d);
    if (d.regle || d.commandeDirecte?.payeLe || d.statut === 'refuse' || d.statut === 'brouillon') return 0;
    let cible = 0;
    if (d.commandeDirecte) cible = d.commandeDirecte.paiement === 'carte' ? t.ttcCents : 0;
    else if (d.paiementDemande?.carte && d.paiementDemande.montantCents > 0) cible = d.paiementDemande.montantCents;
    else if (d.statut === 'accepte') cible = regleAcompte(t.ttcCents, d, (await cat.get()).reglages.tarifs).cents;
    const deja = FAC.payeRepris(d) + (await facturesDuDevis(d)).reduce((n, f) => n + (FAC.etat(f).regleCents || 0), 0);
    return Math.max(0, Math.min(cible - deja, t.ttcCents - deja));
  }
  async function docPaiement(type, token) {
    if (type === 'devis') { const d = await devisParToken(token); return d && d.statut !== 'brouillon' ? d : null; }
    const idx = await store.get('_facturetoken/' + sha(token));
    return idx ? store.get('factures/' + idx.id) : null;
  }
  app.get('/payer/:type(devis|facture)/:token', wrap(async (req, res, next) => {
    const { type, token } = req.params, doc = await docPaiement(type, token);
    if (!doc) return next();
    const page = `/${type}/${encodeURIComponent(token)}`;
    const cP = await cat.get(), R = cP.reglages;
    /* payer un devis pas encore signé le valide : mêmes règles que la signature */
    if (type === 'devis' && doc.statut === 'envoye' && DELAI.blocageSignature(doc, cP.bySlug, R)) return res.redirect(303, page + '#bon');
    const base = type === 'devis' ? (/^https:\/\//.test(doc.lienPaiement || '') ? doc.lienPaiement : R.paiement?.lien) : R.paiement?.lien;
    const client = type === 'devis' ? await store.get('clients/' + doc.clientId) : doc.client;
    const secours = PC.lienPrerempli(base, { ref: doc.numero, email: client?.email }) || page + '#bon';
    if (!PC.actif()) return res.redirect(303, secours);
    /* paiement en plusieurs fois sans frais (Klarna) : seulement sur un devis signé pendant l'offre, pour tout ce qui reste à régler */
    const klarna = type === 'devis' && req.query.mode === 'klarna' && doc.statut === 'accepte' && !!P4.pourDevis(doc, { cl: client, ttcCents: totaux(doc).ttcCents }).ok;
    const montantCents = klarna ? await resteDevis(doc) : await montantCarte(type, doc);
    if (!(montantCents > 0)) return res.redirect(303, page + '?paye=1#bon');
    if (klarna && montantCents > P4.KLARNA_MAX_CENTS) return res.redirect(303, page + '#bon');
    try {
      const sess = await PC.creerSession({ klarna, montantCents, ref: doc.numero, email: client?.email, type, id: doc.id,
        nom: `${type === 'facture' ? 'Facture' : doc.commandeDirecte ? 'Commande' : 'Devis'} ${doc.numero} · Magnolia Traiteur`,
        retour: `${SITE}/payer/retour?session_id={CHECKOUT_SESSION_ID}`, annuler: `${SITE}${page}#bon` });
      res.redirect(303, sess.url);
    } catch (e) {
      log.error?.('[stripe]' + (klarna ? ' klarna' : ''), e.message);
      if (klarna) { alerterEquipe(`⚠ Paiement en plusieurs fois refusé par Stripe · ${doc.numero}`, `<p>Le client a voulu payer <b>${esc(doc.numero)}</b> en plusieurs fois sans frais, mais Stripe a refusé : ${esc(e.message)}</p><p>Vérifiez que Klarna est activé dans Stripe › Paramètres › Moyens de paiement, puis rappelez le client.</p>`, `Magnolia : paiement en plusieurs fois refuse par Stripe (${doc.numero}).`).catch(() => {}); return res.redirect(303, page + '?klarna=0#bon'); }
      res.redirect(303, secours);
    }
  }));
  /* tout ce qui reste à régler sur un devis (déjà réglé déduit) */
  async function resteDevis(d) {
    if (d.regle || d.commandeDirecte?.payeLe || d.statut === 'refuse' || d.statut === 'brouillon') return 0;
    const deja = FAC.payeRepris(d) + (await facturesDuDevis(d)).reduce((n, f) => n + (FAC.etat(f).regleCents || 0), 0);
    return Math.max(0, totaux(d).ttcCents - deja);
  }
  /* enregistre un paiement Stripe une seule fois (retour du client ET webhook peuvent arriver ensemble) */
  let stripeFile = Promise.resolve();
  const paiementStripe = sess => (stripeFile = stripeFile.catch(() => {}).then(() => paiementStripe0(sess)));
  async function paiementStripe0(sess) {
    if (!sess || sess.payment_status !== 'paid') return null;
    const deja = await store.get('_stripe/' + sess.id); if (deja) return deja;
    const { type, id } = sess.metadata || {}, cents = Math.round(+sess.amount_total || 0);
    if (!['devis', 'facture'].includes(type) || !id || !(cents > 0)) return null;
    const now = new Date().toISOString(), note = (sess.metadata?.mode === 'klarna' ? 'Klarna · plusieurs fois sans frais · ' : '') + 'Stripe ' + (sess.payment_intent || sess.id);
    let numero = '', page = '';
    if (type === 'devis') {
      let d = await store.get('devis/' + id); if (!d) return null;
      if (d.statut !== 'accepte') { d = { ...d, statut: 'accepte', accordManuel: { at: now, par: STRIPE_CTX.name, comment: 'Payé par carte en ligne' } }; await store.set('devis/' + d.id, d); alerterCommande(d.id, { quoi: 'a payé par carte le devis' }); }
      const r = await reglementSurDevis(d, { montantCents: cents, moyen: 'Carte bancaire', note }, STRIPE_CTX, { statut: !d.commandeDirecte });
      if (d.commandeDirecte && !r.resteCents) { const d2 = await store.get('devis/' + d.id); await store.set('devis/' + d.id, { ...d2, commandeDirecte: { ...d2.commandeDirecte, payeLe: now } }); }
      numero = d.numero; page = '/devis/' + d.token;
    } else {
      const f = await store.get('factures/' + id); if (!f) return null;
      await store.set('factures/' + f.id, FAC.resume({ ...f, reglements: [...(f.reglements || []), { ...FAC.nouveauReglement({ montantCents: cents, moyen: 'Carte bancaire', note }, STRIPE_CTX.name, rid), at: now }] }));
      audit(STRIPE_CTX, 'règlement enregistré', 'factures/' + f.id, `${f.numero} · ${euros(cents)} · Carte bancaire (Stripe)`);
      numero = f.numero; page = '/facture/' + f.token;
    }
    const trace = { at: now, type, id, numero, cents, page };
    await store.set('_stripe/' + sess.id, trace);
    const k4 = sess.metadata?.mode === 'klarna';
    alerterEquipe(`💳 Paiement ${k4 ? 'en plusieurs fois (Klarna)' : 'par carte'} reçu : ${euros(cents)} · ${numero}`, `<p>Le client vient de régler <b>${euros(cents)}</b> ${k4 ? 'en plusieurs fois sans frais avec Klarna (Magnolia est payé en une fois)' : 'par carte en ligne'} pour <b>${esc(numero)}</b>. Le règlement est enregistré automatiquement.</p><p><a href="${SITE}${page}">Voir le document</a></p>`, `Magnolia : paiement par carte recu ${euros(cents)} (${numero}).`).catch(e => log.error?.('[stripe alerte]', e.message));
    return trace;
  }
  app.get('/payer/retour', wrap(async (req, res) => {
    const sid = String(req.query.session_id || '');
    if (!PC.actif() || !PC.sessionValide(sid)) return res.redirect(303, '/');
    try {
      const sess = await PC.lireSession(sid);
      const t = await paiementStripe(sess);
      const { type, id } = sess.metadata || {};
      const doc = t ? null : type === 'devis' ? await store.get('devis/' + id) : type === 'facture' ? await store.get('factures/' + id) : null;
      const page = t?.page || (doc ? `/${type}/${doc.token}` : '/');
      res.redirect(303, page + (sess.payment_status === 'paid' ? '?paye=1' : '') + '#bon');
    } catch (e) { log.error?.('[stripe retour]', e.message); res.redirect(303, '/'); }
  }));
  /* webhook Stripe (facultatif) : on ne croit pas le message, on redemande la session à Stripe avec la clé secrète */
  app.post('/api/stripe/webhook', express.json({ limit: '1mb' }), wrap(async (req, res) => {
    const o = req.body?.data?.object || {};
    if (!PC.actif() || !/^checkout\.session\.(completed|async_payment_succeeded)$/.test(req.body?.type || '') || !PC.sessionValide(o.id)) return res.json({ ok: true, ignore: true });
    try { await paiementStripe(await PC.lireSession(o.id)); res.json({ ok: true }); }
    catch (e) { log.error?.('[stripe webhook]', e.message); res.status(500).json({ error: 'Erreur' }); }
  }));

  async function changerStatut(demandeId, statut, par, extra) {
    const d = await store.get('demandes/' + demandeId);
    if (!d || d.statut === statut) return;
    if (d.cloture && statut === 'reserve') return; /* clôturée sans règlement (2026-12-23) : le client paie plus tard, elle reste clôturée */
    /* « En discussion » (Jean-Luc, 2026-12-08) : le commercial refait les devis pendant l'échange ; un nouvel envoi
       ne fait pas revenir la fiche à « Devis envoyé » (le chronomètre de la discussion continue) */
    if (statut === 'devis_envoye' && d.statut === 'discussion') return;
    const { annulee: _an, cloture: _cl, ...dn } = d; /* nouvelle étape (nouveau devis envoyé…) : la fiche n'est plus annulée ni clôturée */
    const h = { ...dn, ...(extra || {}), statut, historique: [...(d.historique || []), { at: new Date().toISOString(), statut, par, ...(extra?.motifRefus ? { motif: extra.motifRefus } : {}) }] };
    /* devis parti tout seul, signé (ou refusé) en ligne par le client : la demande RESTE dans « Demandes de devis »
       jusqu'à « Je prends ce client », car il faut appeler le client (Jean-Luc, 2026-12-01) */
    /* pas de prise en charge par l'IA ou le client : sinon, pendant que l'IA envoie son devis, la demande filait quelques secondes
       dans « Opportunités en cours » puis revenait dans « Nouvelles opportunités » (Yolanda Diaz, Jean-Luc 2026-12-15) */
    await store.set('demandes/' + demandeId, !equipier(par) ? h : priseDe(h, par, 'étape : ' + statut));
  }
  /* première action de l'équipe sur une demande (devis, e-mail, SMS, appel, note, rendez-vous, attribution, étape) :
     elle quitte « Demandes de devis » et passe dans « Suivi client », au nom de celui qui l'a traitée (s'il n'y avait personne) */
  const equipier = par => { const n = String(par || '').trim(); return n && !/^(site|client|IA)\b/i.test(n) ? n : ''; }; /* l'IA n'est pas un commercial : elle ne prend jamais une demande en charge (Jean-Luc, 2026-12-15) */
  function priseDe(d, par, quoi) {
    if (!d || d.type === 'contact' || d.priseEnCharge) return d;
    const qui = equipier(par);
    return { ...d, commercial: d.commercial || qui, priseEnCharge: { at: new Date().toISOString(), par: qui, quoi } };
  }
  async function prendreEnCharge(f, par, quoi) {
    for (const { id, data: d } of await store.list('demandes')) {
      if (!d || d.priseEnCharge || d.type === 'contact' || !f({ ...d, id })) continue;
      await store.set('demandes/' + id, priseDe(d, par, quoi));
    }
  }
  const demandesDuClient = c => d => d.clientId === c.id || (!!c.email && String(d.contact?.email || '').toLowerCase() === String(c.email).toLowerCase());

  /* avis déposé par un client : publié seulement après relecture de l'équipe */
  app.post('/api/avis', sameSite, json, wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez plus tard.' });
    const b = req.body || {};
    if (b.site) return res.json({ ok: true }); /* robot */
    const avis = { auteur: s(b.auteur, 80), email: s(b.email, 160).toLowerCase(), evenement: s(b.evenement, 40), note: Math.min(5, Math.max(1, +b.note | 0 || 5)), texte: s(b.texte, 1500), statut: 'attente', source: 'site', ordre: 99, createdAt: new Date().toISOString() };
    if (!avis.auteur || !isEmail(avis.email) || avis.texte.length < 20) return res.status(400).json({ error: 'Merci d’indiquer votre prénom, votre e-mail et quelques phrases (20 caractères minimum).' });
    const id = 'a_' + rid(8);
    await store.set('avis/' + id, avis);
    alerterEquipe(`Nouvel avis à relire : ${avis.note}/5 de ${avis.auteur}`, `<p><b>${'★'.repeat(avis.note)}</b> ${esc(avis.auteur)} (${esc(avis.evenement)})</p><blockquote>${esc(avis.texte)}</blockquote><p><a href="${SITE}/admin#/avis">Publier ou masquer dans le back-office</a></p>`, `Magnolia : nouvel avis ${avis.note}/5 de ${avis.auteur} à relire.`).catch(e => log.error?.(e));
    res.json({ ok: true });
  }));

  /* ---------- connexion de l'équipe ---------- */
  app.post('/api/auth/login', sameSite, json, wrap(async (req, res) => {
    const email = s(req.body?.email, 160).toLowerCase();
    if (!loginTries(req.ip + '|' + email)) return res.status(429).json({ error: 'Trop d’essais. Réessayez dans 15 minutes.' });
    const u = await findUserByEmail(email);
    const ok = u && !u.disabled && await bcrypt.compare(String(req.body?.password || ''), u.passHash);
    if (!ok) return res.status(401).json({ error: 'E-mail ou mot de passe incorrect.' });
    const tok = rid(32);
    await store.set('_sessions/' + sha(tok), { userId: u.id, expires: Date.now() + 30 * 86400e3, at: new Date().toISOString() });
    setCookie(res, 'mg_s', tok, 30 * 86400);
    audit({ uid: u.id, name: u.name }, 'connexion', '');
    res.json({ ok: true });
  }));
  app.post('/api/auth/logout', sameSite, wrap(async (req, res) => {
    if (req.ctx.session) await store.delete('_sessions/' + req.ctx.session);
    setCookie(res, 'mg_s', '', 0);
    res.json({ ok: true });
  }));
  /* mot de passe oublié : lien valable 1 heure, envoyé par e-mail ; même réponse que le compte existe ou non */
  app.post('/api/auth/forgot', sameSite, json, wrap(async (req, res) => {
    const email = s(req.body?.email, 160).toLowerCase();
    if (!loginTries('oubli|' + req.ip)) return res.status(429).json({ error: 'Trop de demandes. Réessayez dans 15 minutes.' });
    const u = isEmail(email) ? await findUserByEmail(email) : null;
    if (u && !u.disabled) {
      const tok = rid(32);
      await store.set('_resets/' + sha(tok), { userId: u.id, expires: Date.now() + 3600e3 });
      const lien = `${SITE}/connexion#reset=${tok}`;
      await brevo.sendEmail({ signature: false, to: email, name: u.name, subject: 'Magnolia : choisir un nouveau mot de passe',
        html: `<p>Bonjour,</p><p>Pour choisir un nouveau mot de passe du back-office Magnolia, ouvrez ce lien (valable 1 heure) :</p><p><a href="${lien}">Choisir mon mot de passe</a></p><p>Si vous n’avez rien demandé, ignorez ce message.</p>`,
        text: `Nouveau mot de passe (lien valable 1 heure) : ${lien}` });
      audit({ uid: u.id, name: u.name }, 'mot de passe oublié : lien envoyé', '');
    }
    res.json({ ok: true });
  }));
  app.post('/api/auth/reset', sameSite, json, wrap(async (req, res) => {
    const tok = s(req.body?.token, 80);
    const r = tok ? await store.get('_resets/' + sha(tok)) : null;
    if (!r || r.expires < Date.now()) return res.status(400).json({ error: 'Ce lien a expiré. Redemandez-en un.' });
    if (String(req.body?.password || '').length < 10) return res.status(400).json({ error: 'Mot de passe : 10 caractères minimum.' });
    const u = await store.get('_users/' + r.userId);
    if (!u || u.disabled) return res.status(400).json({ error: 'Compte désactivé.' });
    await store.set('_users/' + r.userId, { ...u, passHash: await bcrypt.hash(String(req.body.password), 11) });
    await store.delete('_resets/' + sha(tok));
    /* toutes les anciennes connexions de ce compte sont fermées */
    for (const d of await store.list('_sessions')) if (d.data?.userId === r.userId) await store.delete('_sessions/' + d.id);
    audit({ uid: r.userId, name: u.name }, 'mot de passe réinitialisé', '');
    res.json({ ok: true });
  }));
  /* ---------- assistant vocal de démonstration (Jean-Luc, 2026-12-03, server/vocal.js + public/js/vocal.js) ----------
     Réservé à Jean-Luc : session back-office OU code secret (Mon entreprise › Assistant vocal), revérifié à chaque phrase. */
  const VOC = require('./vocal');
  const vocalEssais = limiter(8, 10 * 60e3), vocalPhrases = limiter(60, 10 * 60e3);
  let vocalIndex = { c: null };
  async function codeVocal() {
    const R = (await store.get('site/reglages')) || {};
    if (VOC.codeValide(R.vocalCode)) return String(R.vocalCode);
    const code = VOC.nouveauCode();
    await store.set('site/reglages', { ...R, vocalCode: code });
    cat.invalidate();
    return code;
  }
  const memeCode = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && require('crypto').timingSafeEqual(x, y); };
  const vocalOk = async req => isTeam(req) || (VOC.codeValide(req.get('x-vocal')) && memeCode(req.get('x-vocal'), await codeVocal()));
  app.post('/api/vocal/code', sameSite, json, wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (isTeam(req)) return res.json({ ok: true, equipe: true });
    if (!vocalEssais(req.ip)) return res.status(429).json({ error: 'Trop d’essais : réessayez dans 10 minutes.' });
    const code = String(req.body?.code || '').replace(/\s/g, '');
    if (!VOC.codeValide(code) || !memeCode(code, await codeVocal())) return res.status(403).json({ error: 'Code incorrect.' });
    res.json({ ok: true });
  }));
  app.post('/api/vocal', sameSite, json, wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!(await vocalOk(req))) return res.status(403).json({ error: 'Assistant vocal réservé : code demandé.', code: true });
    if (!vocalPhrases(req.ip)) return res.status(429).json({ error: 'Trop de demandes : attendez un instant.' });
    const phrase = s(req.body?.phrase, 500);
    if (phrase.length < 2) return res.status(400).json({ error: 'Je n’ai rien entendu.' });
    const c = await cat.get(), liste = VOC.plateauxVocal(c);
    /* tout le catalogue visible (Jean-Luc, 2026-12-13) : index gardé tant que le catalogue ne change pas */
    if (vocalIndex.c !== c) vocalIndex = { c, items: VOC.indexVocal(c, liste), fournisseurs: VOC.fournisseursDe(c) };
    const { items, fournisseurs } = vocalIndex;
    const panier = (Array.isArray(req.body?.panier) ? req.body.panier : []).slice(0, 60).map(l => ({ slug: s(l?.slug, 120), qte: Math.max(0, Math.round(+l?.qte || 0)) })).filter(l => l.slug);
    const historique = VOC.historiqueNet(req.body?.historique);
    /* la phrase d'avant compte aussi (réponse à une question de précision : « pour 50 personnes ») */
    let trouves = VOC.chercher(items, phrase, 30);
    if (historique.length && trouves.length < 8) { const deja = new Set(trouves.map(x => x.id)); trouves = trouves.concat(VOC.chercher(items, historique[historique.length - 1].d, 15).filter(x => !deja.has(x.id))).slice(0, 30); }
    const pages = items.filter(x => x.genre !== 'fiche' && !x.id.startsWith('lieu:'));
    try {
      const rep = IA.json(await ia.demander(VOC.prompt({ phrase, page: s(req.body?.page, 200), panier, liste, trouves, pages, historique }), { effort: 'low', maxTokens: 3000 }));
      res.json(VOC.nettoyer(rep, liste, items, fournisseurs));
    } catch (e) { iaErreur(res, e); }
  }));
  /* « Voit aussi les dossiers de… » (Jean-Luc, 2026-12-23) : noms des collègues dont la personne voit les opportunités */
  const nomsPartage = async ctx => (await Promise.all((ctx.partage || []).map(id => store.get('_users/' + id)))).map(u => u?.name).filter(Boolean);
  app.get('/api/session', async (req, res) => res.set('Cache-Control', 'no-store').json({ connecte: isTeam(req), role: req.ctx.role, nom: req.ctx.name || '', email: req.ctx.email || '', droits: req.ctx.droits || {}, ...(req.ctx.partage?.length && !req.ctx.droits?.toutes ? { partage: await nomsPartage(req.ctx) } : {}), ...(req.ctx.stockSeul ? { stockSeul: true } : {}), ...(isTeam(req) && CONSO.estProprio(req.ctx, env) ? { compteurIa: true } : {}), ...(isTeam(req) && ((await store.get('_barbaraAcces'))?.off || []).includes(req.ctx.uid) ? { barbara: false, barbaraChef: true } : isTeam(req) && ((await store.get('_barbaraPerso'))?.off || []).includes(req.ctx.uid) ? { barbara: false } : isTeam(req) && (await barbaraPause(req.ctx)) ? { barbara: false, barbaraPause: (await barbaraPause(req.ctx)).retour } : {}) }));
  app.post('/api/auth/password', sameSite, json, team, wrap(async (req, res) => {
    const u = await store.get('_users/' + req.ctx.uid);
    if (!u || !(await bcrypt.compare(String(req.body?.current || ''), u.passHash))) return res.status(401).json({ error: 'Mot de passe actuel incorrect.' });
    if (String(req.body?.password || '').length < 10) return res.status(400).json({ error: 'Mot de passe : 10 caractères minimum.' });
    await store.set('_users/' + req.ctx.uid, { ...u, passHash: await bcrypt.hash(String(req.body.password), 11) });
    audit(req.ctx, 'mot de passe changé', '');
    res.json({ ok: true });
  }));

  /* ---------- back-office : API ---------- */
  const A = express.Router();
  A.use(team);
  /* ---------- « voir seulement ses opportunités » : demandes, devis et factures dont on est le commercial,
     plus celles sans commercial (nouvelles demandes du site pas encore prises en charge),
     plus celles des collègues cochés dans « Voit aussi les dossiers de… » (champ `partage` du compte) ---------- */
  const nomCle = x => String((typeof x === 'string' ? x : x?.nom) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  /* noms sous lesquels la personne est commerciale, plus ceux des collègues cochés dans « Voit aussi les dossiers de… » */
  async function nomsDe(req, R) {
    const comptes = [req.ctx, ...(await Promise.all((req.ctx.partage || []).map(id => store.get('_users/' + id)))).filter(Boolean)];
    const moi = new Set(comptes.map(u => nomCle(u.name)));
    const mails = new Set(comptes.map(u => String(u.email || '').trim().toLowerCase()).filter(Boolean));
    for (const p of (R || {}).alertes?.personnes || []) if (p?.nom && p.email && mails.has(String(p.email).trim().toLowerCase())) moi.add(nomCle(p.nom));
    moi.delete('');
    return moi;
  }
  async function visibles(req) {
    /* Barbara (Jean-Luc, 2026-12-11) : un commercial ne voit avec elle que SES opportunités + celles sans commercial,
       même s'il a la case « Voir toutes les opportunités » ; seuls les administrateurs (Liam Bernard…) voient tout */
    const parBarbara = req.get('x-mg-barbara') === '1' && !req.ctx.droits?.admin;
    if (req.ctx.droits?.toutes && !parBarbara) return null;
    if (req._vis) return req._vis;
    const [dem, dv, fa, R] = await Promise.all([store.list('demandes'), store.list('devis'), store.list('factures'), store.get('site/reglages')]);
    const D = dem.map(x => ({ ...x.data, id: x.data?.id || x.id })), V = dv.map(x => ({ ...x.data, id: x.data?.id || x.id })), F = fa.map(x => ({ ...x.data, id: x.data?.id || x.id }));
    const moi = await nomsDe(req, R);
    const demById = new Map(D.map(d => [d.id, d])), devById = new Map(V.map(v => [v.id, v]));
    const devisDe = id => V.filter(v => v.demandeId === id).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
    const comDem = d => { const l = devisDe(d.id); const m = l.find(x => x.statut === 'accepte') || l.find(x => x.statut === 'envoye') || l[0]; return nomCle(d.commercial) || nomCle(m?.commercial); };
    const comDevis = v => nomCle(v.commercial) || (v.demandeId && demById.has(v.demandeId) ? nomCle(demById.get(v.demandeId).commercial) : '');
    const comFac = f => nomCle(f.commercial) || (f.devisId && devById.has(f.devisId) ? comDevis(devById.get(f.devisId)) : '');
    const ok = n => !n || moi.has(n);
    req._vis = { moi, demandes: new Set(D.filter(d => ok(comDem(d))).map(d => d.id)), devis: new Set(V.filter(v => ok(comDevis(v))).map(v => v.id)), factures: new Set(F.filter(f => ok(comFac(f))).map(f => f.id)) };
    return req._vis;
  }
  const OPP = ['demandes', 'devis', 'factures'];
  const voitDoc = async (req, coll, id) => { const v = OPP.includes(coll) ? await visibles(req) : null; return !v || v[coll].has(id); };
  /* droits par écran, et opportunités des autres commerciaux introuvables par leur adresse */
  const ROUTES_DOC = [
    [/^\/actions\/(?:rappel-traite|rappel-sms|envoyer-devis|envoyer-paiement|paiement-devis|relancer|relance-modeles|dupliquer-devis|facture-depuis-devis|reglement-devis)\/([^/]+)/, 'devis'],
    [/^\/devis\/([^/]+)\/apercu/, 'devis'],
    [/^\/prepa\/([^/]+)/, 'devis'],
    [/^\/factures\/([^/]+)\/apercu/, 'factures'],
    [/^\/actions\/(?:facture|facture-reglement|facture-reglement-retirer|facture-payee|envoyer-facture|relancer-facture|archiver-facture|avoir-facture)\/([^/]+)/, 'factures'],
    [/^\/actions\/(?:devis-depuis-demande|reserver|relance-modeles-demande|relancer-demande|messages-client)\/([^/]+)/, 'demandes'],
  ];
  A.use(wrap(async (req, res, next) => {
    const p = req.path, dr = req.ctx.droits || {};
    if (/^\/(?:factures(?:\/|$)|actions\/(?:factures$|facture\/|facture-|envoyer-facture|relancer-facture|archiver-facture|avoir-facture|reglement-devis))/.test(p) && !dr.factures) return refus(res, 'factures');
    if (/^\/(?:diffusion\/|ia\/diffusion-)/.test(p) && !dr.diffusion) return refus(res, 'diffusion');
    if (/^\/ia\/(?:seo|texte-produit)$/.test(p) && !dr.produits) return refus(res, 'produits');
    if (/^\/actions\/(?:journal|envois|remuneration(?:\/.*)?)$/.test(p) && !dr.equipe) return refus(res, 'equipe');
    if (req.method !== 'GET' && p !== '/actions/presence') presence(req.ctx, Date.now(), req.ctx.stockSeul ? 'stocks' : String(req.get('x-mg-zone') || '')); /* une action compte aussi comme un signe de vie, dans la rubrique affichée */
    if (req.method !== 'GET') {
      const coll = p.split('/')[1];
      const besoin = { produits: 'produits', rubriques: 'produits', lieux: 'produits', avis: 'site', modeles: 'outils', pages: 'outils' }[coll];
      if (besoin && !dr[besoin]) return refus(res, besoin);
    }
    for (const [re, coll] of ROUTES_DOC) { const m = p.match(re); if (m && !(await voitDoc(req, coll, decodeURIComponent(m[1])))) return res.status(404).json({ error: 'Introuvable : ce dossier est suivi par un autre commercial.' }); }
    next();
  }));
  /* tableau de bord : ?com=Nom filtre tout sur un commercial (« — » = sans commercial), comme le sélecteur du Suivi client */
  A.get('/stats', wrap(async (req, res) => {
    const catSR = await cat.get(); /* plateaux repas : jamais dans « Devis à relancer » (Jean-Luc, 2026-12-06) */
    const [dem, dv, fa, us, rdv0, reg] = await Promise.all([store.list('demandes'), OPV.sansRepris(store).list('devis'), store.list('factures'), store.list('_users'), store.list('rdv'), store.get('site/reglages')]);
    const archivee = new Set(dem.map(d => d.data).filter(d => d?.archive).map(d => d.id)); /* « 📦 Archiver » : hors du tableau de bord */
    const demandesTous = dem.map(d => d.data).filter(d => d && !d.archive), devisTous = dv.map(d => d.data).filter(v => v && !archivee.has(v.demandeId)), facturesTous = fa.map(d => d.data).filter(Boolean);
    const nomDe = x => String((typeof x === 'string' ? x : x?.nom) || '').trim();
    /* commercial d'une demande : celui de la fiche, sinon celui de son devis principal (même règle que le Suivi client) */
    const devisDe = id => devisTous.filter(v => v.demandeId === id).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
    const aTraiterSrv = d => d.type !== 'contact' && !d.classee && !d.priseEnCharge && (d.remiseNouvelle || d.devisAuto?.envoye || ((d.statut === 'demande' || (d.statut === 'devis_envoye' && devisDe(d.id).some(x => x.auto))) && !devisDe(d.id).some(x => !x.auto && !(d.devisAuto && x.statut === 'brouillon'))));
    const comDem = d => { const l = devisDe(d.id); const m = l.find(x => x.statut === 'accepte') || l.find(x => x.statut === 'envoye') || l[0]; return nomDe(d.commercial) || nomDe(m?.commercial); };
    const demById = new Map(demandesTous.map(d => [d.id, d]));
    const comDevis = v => nomDe(v.commercial) || (v.demandeId && demById.has(v.demandeId) ? nomDe(demById.get(v.demandeId).commercial) : '');
    const devById = new Map(devisTous.map(v => [v.id, v]));
    const comFac = f => nomDe(f.commercial) || (f.devisId && devById.has(f.devisId) ? comDevis(devById.get(f.devisId)) : '');
    const vis = await visibles(req); /* « seulement ses opportunités » : le tableau de bord ne montre que les siennes */
    const partage = vis ? await nomsPartage(req.ctx) : [];
    const com = vis && !partage.length ? '' : String(req.query.com || '').trim();
    const ok = n => !com || (com === '—' ? !n : n === com);
    const demandes = demandesTous.filter(d => ok(comDem(d)) && (!vis || vis.demandes.has(d.id))), devis = devisTous.filter(v => ok(comDevis(v)) && (!vis || vis.devis.has(v.id))), factures = req.ctx.droits.factures ? facturesTous.filter(f => ok(comFac(f)) && (!vis || vis.factures.has(f.id))) : [];
    const ici = d => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const aujourdHui = ici(new Date()), mois = aujourdHui.slice(0, 7);
    const parStatut = Object.fromEntries(PIPELINE.map(k => [k, demandes.filter(d => d.statut === k && d.type !== 'contact').length]));
    const signes = devis.filter(d => d.statut === 'accepte');
    const moisSigne = d => { const t = d.signature?.at || d.accepteLe || d.updatedAt; return t ? ici(new Date(t)).slice(0, 7) : ''; };
    /* chiffre d'affaires signé des 6 derniers mois (petit graphique) */
    const n0 = new Date(aujourdHui + 'T12:00:00');
    const serie = [...Array(6)].map((_, i) => { const d = new Date(n0.getFullYear(), n0.getMonth() - 5 + i, 15); const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); return { mois: k, cents: signes.filter(x => moisSigne(x) === k).reduce((t, x) => t + totaux(x).ttcCents, 0) }; });
    const tranches = devis.filter(d => d.statut === 'accepte' || (d.statut === 'refuse' && !d.complementaire));
    const enAttente = devis.filter(d => d.statut === 'envoye' && !d.complementaire); /* péniches en complément : une seule sera signée */
    const persos = ((reg || {}).alertes?.personnes || []).map(x => nomDe(x));
    const commerciaux = vis ? [req.ctx.name, ...partage].filter(Boolean) : [...new Set([...us.map(u => u.data).filter(u => u && !u.disabled).map(u => nomDe(u.name)), ...persos, ...demandesTous.map(comDem), ...devisTous.map(comDevis)].filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fr'));
    const rdvDuJour = rdv0.map(d => d.data).filter(r => r && r.clientId && r.type && !r.fait && r.date === aujourdHui && (!vis || !(r.commerciaux || []).length || r.commerciaux.some(n => vis.moi.has(nomCle(n)))) && (!com || !(r.commerciaux || []).length || (com !== '—' && r.commerciaux.includes(com))));
    res.set('Cache-Control', 'no-store').json({
      com, commerciaux, siennes: !!vis,
      nouvellesTous: demandesTous.filter(d => aTraiterSrv(d) && (!vis || vis.demandes.has(d.id))).length,
      nouvelles: demandes.filter(aTraiterSrv).length,
      parStatut,
      caSigneMoisCents: signes.filter(d => moisSigne(d) === mois).reduce((t, d) => t + totaux(d).ttcCents, 0),
      caSigneCents: signes.reduce((t, d) => t + totaux(d).ttcCents, 0),
      caSigneAnneeCents: signes.filter(d => moisSigne(d).startsWith(mois.slice(0, 4))).reduce((t, d) => t + totaux(d).ttcCents, 0),
      serieCa: serie,
      devisEnAttenteCents: enAttente.reduce((t, d) => t + totaux(d).ttcCents, 0),
      devisEnAttente: enAttente.length,
      facturesImpayeesCents: factures.filter(f => f.type !== 'avoir' && !f.annuleeParAvoir).reduce((t, f) => t + FAC.etat(f).resteCents, 0),
      facturesImpayees: factures.filter(f => f.type !== 'avoir' && !f.annuleeParAvoir && FAC.etat(f).resteCents > 0).length,
      tauxSignature: tranches.length ? Math.round(100 * signes.length / tranches.length) : null,
      signes: signes.length, tranches: tranches.length,
      prochains: demandes.filter(d => d.evenement?.date >= aujourdHui && ['accord', 'reserve'].includes(d.statut)).sort((a, b) => a.evenement.date.localeCompare(b.evenement.date)).slice(0, 6).map(d => { const m = devisDe(d.id).find(x => x.statut === 'accepte'); return { id: d.id, date: d.evenement.date, nom: d.contact?.nom, type: d.evenement.type || '', ville: d.evenement.ville || '', invites: d.evenement.invites, statut: d.statut, montantCents: m ? totaux(m).ttcCents : d.totalEstimeCents || null, commercial: comDem(d) }; }),
      anniversaires: await anniversaires(14),
      rdvJour: rdvDuJour.sort((a, b) => a.heure.localeCompare(b.heure)).map(r => ({ id: r.id, clientId: r.clientId, clientNom: r.clientNom, type: r.type, heure: r.heure, motif: r.motif, lien: r.lien, commerciaux: r.commerciaux })),
      aRelancer: devis.filter(d => d.statut === 'envoye' && !d.complementaire && !archivee.has(d.demandeId) && d.envoyeLe && demById.get(d.demandeId)?.statut !== 'discussion' && Date.now() - Date.parse(d.derniereRelance || d.envoyeLe) > 3 * 86400e3 && !require('./sans-relance').devisSansRelance(d, catSR.bySlug)).map(d => ({ id: d.id, numero: d.numero, client: d.clientNom, envoyeLe: d.envoyeLe, jours: Math.floor((Date.now() - Date.parse(d.derniereRelance || d.envoyeLe)) / 86400e3), montantCents: totaux(d).ttcCents, commercial: comDevis(d) })),
    });
  }));

  /* statistiques par rubrique : marge moyenne du catalogue + ventes signées des 12 derniers mois (server/statistiques.js) */
  A.get('/statistiques', wrap(async (req, res) => {
    const [rub, prod, dv, li, dm] = await Promise.all([store.list('rubriques'), store.list('produits'), OPV.sansRepris(store).list('devis'), store.list('lieux'), store.list('demandes')]);
    const vis = await visibles(req); /* « seulement ses opportunités » : seulement ses devis */
    const devis = dv.map(d => ({ ...d.data, id: d.data?.id || d.id })).filter(v => !vis || vis.devis.has(v.id));
    const demandesL = dm.map(d => ({ ...d.data, id: d.data?.id || d.id })).filter(d => !vis || vis.demandes.has(d.id));
    const sources = SRC.parSource({ demandes: demandesL, devis, clients: (await annuaireServeur()).canaux, totaux });
    const affaires = await affairesVisibles(req);
    const factTl = await facturesTlVisibles(req), annu = await annuaireServeur();
    const historiqueStats = affaires.length || factTl.length ? { ...(affaires.length ? HIST.statistiques(affaires, { clients: annu.canaux }) : { vide: true, ans: [], parAn: [], parMois: [], parMoisEvt: [], sources: [], commerciaux: [], evenements: [], lieux: [], motifs: [], meilleurs: [], endormis: [], reviennent: [], total: null }), factures: HIST.statsFactures(factTl, { clients: annu.canaux }) } : null;
    res.set('Cache-Control', 'no-store').json({ ...STATS.statistiques({ rubriques: rub.map(d => d.data).filter(Boolean), produits: prod.map(d => d.data).filter(Boolean), lieux: li.map(d => d.data).filter(Boolean), devis }), sources, historique: historiqueStats, siennes: !!vis });
  }));

  /* ---------- « Mes tâches » + Google Agenda (Jean-Luc, 2026-12-11, server/taches.js) ---------- */
  const TACHES = require('./taches').createTaches({ store, ia, iaJson: IA.json, brevo, log, site: SITE, fetchTodoist: opts.fetchTodoist || null });
  TACHES.routes(A, { sameSite, json, wrap });
  app.locals.taches = TACHES;
  /* ---------- « 📧 Ma boîte Gmail » reliée à Barbara (Jean-Luc, 2026-12-12, server/gmail.js) : chacun SA boîte ---------- */
  const GMAIL = require('./gmail').createGmail({ store, env, ia, site: SITE, log, cat, fetchFn: opts.gmailFetch, connuDe: email => clientParEmail(email),
    iaCoupee: async uid => ((await store.get('_barbaraAcces'))?.off || []).includes(uid) || ((await store.get('_barbaraPerso'))?.off || []).includes(uid),
    signature: async uid => { const x = await signataire(uid), o = { R: x.R, siteUrl: SITE }; return { html: SIG.blocHtml(x.qui, o), texte: SIG.blocTexte(x.qui, o) }; },
    depuisMail: async ({ msg, an, ctx }) => {
      const emailCl = isEmail(an.client?.email) ? String(an.client.email).toLowerCase() : !BM.noReply(msg.de?.email) ? (isEmail(msg.replyTo) && !BM.noReply(msg.replyTo) ? msg.replyTo : msg.de.email) : '';
      const cl = emailCl ? await clientParEmail(emailCl) : null;
      const r = await devisDepuisMail({ ticket: { id: '', de: msg.de, clientId: cl?.id || null }, an: { ...an, portail: an.portail || '' }, texte: msg.texte, email: emailCl, auto: false, essai: false });
      /* l'opportunité est à la personne qui a reçu l'e-mail ; le devis reste un brouillon (jamais envoyé seul) */
      if (r.demandeId) { const d = await store.get('demandes/' + r.demandeId); if (d) { const { ticketId: _t, ...x } = d; await store.set('demandes/' + r.demandeId, { ...x, commercial: ctx.name, priseEnCharge: true, source: 'E-mail (boîte Gmail de ' + ctx.name + ')', gmail: { uid: ctx.uid, id: msg.id } }); } }
      for (const id of [r.devisId, r.devis2Id, ...(r.complements || [])].filter(Boolean)) { const v = await store.get('devis/' + id); if (v) { const { ticketId: _t, ...x } = v; await store.set('devis/' + id, { ...x, commercial: x.commercial || ctx.name }); } }
      return { ...r, raisons: (r.raisons || []).filter(x => !/réponse automatique coupée/.test(x)) };
    } });
  GMAIL.routes(app, A, { sameSite, json, wrap, audit });
  app.locals.gmail = GMAIL;

  /* ---------- Barbara, l'assistante du back-office (Jean-Luc, 2026-12-11, server/barbara.js) ---------- */
  const BARBARA = require('./barbara').createBarbara({ ia, totaux, etatFacture: f => FAC.etat(f), log, nomsPartage, estProprio: ctx => CONSO.estProprio(ctx, env) });
  /* Barbara activée ou non pour chaque personne de l'équipe : réglé seulement par Jean-Luc (2026-12-11), _barbaraAcces.off = comptes coupés */
  const barbaraCoupee = async uid => ((await store.get('_barbaraAcces'))?.off || []).includes(uid);
  /* chacun peut aussi éteindre / rallumer SA Barbara (Jean-Luc, 2026-12-11) : _barbaraPerso.off ; si Jean-Luc l'a coupée, la personne ne peut pas la rallumer */
  const barbaraEteinte = async uid => ((await store.get('_barbaraPerso'))?.off || []).includes(uid);
  /* pause automatique par personne (Jean-Luc 2026-12-15, ex. 19 h → 9 h) : server/barbara-horaires.js ; jamais pour le propriétaire */
  async function barbaraPause(ctx) {
    if (!ctx?.uid || CONSO.estProprio(ctx, env)) return null;
    return HORAIRES.pauseEnCours(((await store.get('_barbaraHoraires')) || {})[ctx.uid]);
  }
  A.use('/barbara', wrap(async (req, res, next) => { const p = await barbaraPause(req.ctx); return p ? res.status(403).json({ error: p.message, pause: true, retour: p.retour }) : next(); }));
  A.use('/barbara', wrap(async (req, res, next) => (await barbaraCoupee(req.ctx.uid)) ? res.status(403).json({ error: 'Barbara n’est pas activée pour votre compte.' }) : (await barbaraEteinte(req.ctx.uid)) ? res.status(403).json({ error: 'Vous avez éteint Barbara : rallumez-la dans Équipe & activité › Mon compte.' }) : next()));
  A.get('/moi/barbara', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ actif: !(await barbaraEteinte(req.ctx.uid)), coupeeParResponsable: await barbaraCoupee(req.ctx.uid) })));
  A.post('/moi/barbara', sameSite, json, wrap(async (req, res) => {
    const actif = req.body?.actif !== false;
    if (actif && CONSO.estProprio(req.ctx, env) && (await barbaraCoupee(req.ctx.uid))) { const o = (await store.get('_barbaraAcces'))?.off || []; await store.set('_barbaraAcces', { off: o.filter(u => u !== req.ctx.uid), at: new Date().toISOString() }); } /* le propriétaire se rallume toujours lui-même */
    if (actif && (await barbaraCoupee(req.ctx.uid))) return res.status(403).json({ error: 'Barbara a été désactivée pour votre compte par le responsable : demandez-lui de la réactiver.' });
    const off = new Set((await store.get('_barbaraPerso'))?.off || []);
    if (actif) off.delete(req.ctx.uid); else off.add(req.ctx.uid);
    await store.set('_barbaraPerso', { off: [...off], at: new Date().toISOString() });
    audit(req.ctx, 'Barbara ' + (actif ? 'rallumée' : 'éteinte') + ' par la personne', '_users/' + req.ctx.uid);
    res.json({ ok: true, actif });
  }));
  /* vitesse de Barbara (réglage de Jean-Luc dans Mon espace) : FIABLE par défaut = Opus 5.5 qui réfléchit (Jean-Luc 2026-12-12 : « elle se trompe beaucoup »,
     la justesse passe avant la vitesse) ; rapide = Sonnet 5.5 sans réflexion, seulement si on le choisit (clé rapide2 : l'ancien choix rapide est oublié) */
  /* sortie du stock demandée à Barbara par quelqu'un d'autre que le propriétaire → SMS au propriétaire (Jean-Luc 2026-12-11).
     Numéro réglable dans Mon espace (_barbaraReglages.smsSortie), sinon le portable de son compte. Jamais dans le code (dépôt public). */
  async function portableProprio() {
    const R = (await store.get('_barbaraReglages')) || {};
    if (R.smsSortie) return R.smsSortie;
    const u = (await store.list('_users')).map(d => d.data).find(x => x && CONSO.estProprio({ email: x.email }, env));
    return u?.portable || '';
  }
  async function apresSortieBarbara(ctx, bon) {
    if (CONSO.estProprio(ctx, env)) return;
    const tel = await portableProprio(); if (!tel) return;
    const quoi = (bon.lignes || []).map(l => `${l.qte} ${l.unite || ''} ${l.nom}${l.emplacement ? ' (' + l.emplacement + ')' : ''}`.replace(/\s+/g, ' ').trim()).join(', ');
    const h = new Date().toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
    await brevo.sendSms({ to: tel, content: `Stock Magnolia : ${ctx.name || ctx.email || 'Quelqu’un'} a ${bon.type === 'perte' ? 'retiré (perte)' : 'sorti'} ${quoi} avec Barbara, à ${h}${bon.remarque ? '. ' + bon.remarque : ''}. Bon ${bon.numero || ''}.`.slice(0, 300), lien: false });
  }
  A.get('/barbara/sortie-sms', wrap(async (req, res) => {
    if (!CONSO.estProprio(req.ctx, env)) return res.status(403).json({ error: 'Réservé au propriétaire.' });
    res.set('Cache-Control', 'no-store').json({ tel: ((await store.get('_barbaraReglages')) || {}).smsSortie || '', defaut: await portableProprio() });
  }));
  A.post('/barbara-sortie-sms', sameSite, json, wrap(async (req, res) => {
    if (!CONSO.estProprio(req.ctx, env)) return res.status(403).json({ error: 'Réservé au propriétaire.' });
    const tel = String(req.body?.tel || '').replace(/[^\d+]/g, '').slice(0, 16);
    if (tel && tel.replace(/\D/g, '').length < 9) return res.status(400).json({ error: 'Numéro de portable incomplet.' });
    await store.set('_barbaraReglages', { ...((await store.get('_barbaraReglages')) || {}), smsSortie: tel, at: new Date().toISOString() });
    audit(req.ctx, 'Barbara : portable prévenu des sorties de stock', '_barbaraReglages');
    res.json({ ok: true, tel });
  }));
  /* éclair (2026-12-13, Jean-Luc : « beaucoup trop de latence ») : le mode fiable passe par défaut en vitesse rapide d'Anthropic (même Opus, prix ×2) ;
     eclair: false le remet en vitesse normale */
  A.get('/barbara/vitesse', wrap(async (req, res) => { const R = (await store.get('_barbaraReglages')) || {}; res.json({ rapide: R.rapide2 === true, eclair: R.rapide2 !== true && R.eclair !== false }); }));
  A.post('/barbara-vitesse', sameSite, json, wrap(async (req, res) => {
    if (!CONSO.estProprio(req.ctx, env)) return res.status(403).json({ error: 'Réservé au propriétaire.' });
    const rapide = req.body?.rapide === true, eclair = !rapide && req.body?.eclair !== false;
    await store.set('_barbaraReglages', { ...((await store.get('_barbaraReglages')) || {}), rapide2: rapide, eclair, at: new Date().toISOString() });
    audit(req.ctx, 'Barbara : vitesse ' + (rapide ? 'rapide' : eclair ? 'fiable éclair' : 'fiable'), '_barbaraReglages');
    res.json({ ok: true, rapide, eclair });
  }));
  A.get('/barbara-acces', wrap(async (req, res) => {
    if (!CONSO.estProprio(req.ctx, env)) return res.status(403).json({ error: 'Réservé au propriétaire.' });
    const off = (await store.get('_barbaraAcces'))?.off || [];
    const H = (await store.get('_barbaraHoraires')) || {};
    res.json((await store.list('_users')).filter(d => d.data && !d.data.disabled).map(d => { const moi = d.id === req.ctx.uid, h = moi ? null : HORAIRES.nettoyer(H[d.id]), p = h && HORAIRES.pauseEnCours(h); return { id: d.id, nom: d.data.name || d.data.email, email: d.data.email, actif: !off.includes(d.id), moi, horaire: h, horaireTxt: HORAIRES.resume(h), enPause: p ? p.retour : '' }; }).sort((a, b) => b.moi - a.moi || String(a.nom).localeCompare(String(b.nom), 'fr')));
  }));
  A.post('/barbara-acces', sameSite, json, wrap(async (req, res) => {
    if (!CONSO.estProprio(req.ctx, env)) return res.status(403).json({ error: 'Réservé au propriétaire.' });
    const uid = String(req.body?.uid || ''), actif = req.body?.actif !== false;
    if (!(await store.get('_users/' + uid))) return res.status(404).json({ error: 'Compte introuvable.' });
    const off = new Set((await store.get('_barbaraAcces'))?.off || []);
    if (actif) off.delete(uid); else off.add(uid);
    await store.set('_barbaraAcces', { off: [...off], at: new Date().toISOString() });
    audit(req.ctx, 'Barbara ' + (actif ? 'activée' : 'désactivée'), '_users/' + uid);
    res.json({ ok: true });
  }));
  /* plages horaires de pause, par personne (Jean-Luc 2026-12-15) : { uid, jours: 'tous'|'semaine'|'weekend'|'' (aucune pause), de, a } */
  A.post('/barbara-horaires', sameSite, json, wrap(async (req, res) => {
    if (!CONSO.estProprio(req.ctx, env)) return res.status(403).json({ error: 'Réservé au propriétaire.' });
    const uid = String(req.body?.uid || ''), u = await store.get('_users/' + uid);
    if (!u) return res.status(404).json({ error: 'Compte introuvable.' });
    if (uid === req.ctx.uid || CONSO.estProprio({ email: u.email }, env)) return res.status(400).json({ error: 'Votre Barbara reste toujours ouverte.' });
    const h = HORAIRES.nettoyer({ jours: req.body?.jours, de: req.body?.de, a: req.body?.a });
    if (req.body?.jours && !h) return res.status(400).json({ error: 'Choisissez une heure de fin différente de l’heure de début.' });
    const H = { ...((await store.get('_barbaraHoraires')) || {}) };
    if (h) H[uid] = h; else delete H[uid];
    await store.set('_barbaraHoraires', H);
    audit(req.ctx, 'Barbara : ' + (h ? HORAIRES.resume(h).toLowerCase() : 'plus de pause automatique'), '_users/' + uid);
    const p = h && HORAIRES.pauseEnCours(h);
    res.json({ ok: true, horaire: h, horaireTxt: HORAIRES.resume(h), enPause: p ? p.retour : '' });
  }));
  /* « Barbara en écoute » (Jean-Luc, 2026-12-11) : appel client en haut-parleur, transcrit par le micro du back-office ;
     à la fin : résumé, ce qui est convenu, à faire, et de quoi préparer un devis brouillon. Le tout noté sur la fiche du client. */
  /* résumé IA d'un appel écouté (aussi « Refaire le résumé » de l'écran Appels écoutés) */
  async function resumerAppel(texteAppel, par, c) {
    let r = null;
    if (ia.actif) {
      const prompt = `Tu es Barbara, l'assistante commerciale de Magnolia Traiteur (traiteur événementiel). Voici la transcription automatique d'un appel téléphonique entre ${par || 'un commercial'} (Magnolia) et ${c ? 'le client ' + (c.nom || '') + (c.societe ? ' (' + c.societe + ')' : '') : 'un client'}. Une seule voix est transcrite à la suite : devine qui parle d'après le sens. La transcription peut contenir des fautes de reconnaissance : corrige-les d'après le contexte.
Réponds UNIQUEMENT en JSON :
{"resume":"3 à 5 phrases courtes","convenu":["ce qui a été décidé ou accepté par le client"],"aFaire":["actions à faire par Magnolia, avec la date si elle est dite"],"devis":{"utile":true ou false (true seulement si le client attend une proposition ou un devis),"consignes":"tout ce qu'il faut pour le devis : type d'événement, date AAAA-MM-JJ, nombre d'invités, lieu ou ville, horaires, prestations voulues avec quantités, régimes, budget"},"client":{"prenom":"","nom":"","societe":"","email":"","tel":"","ville":""} (seulement ce qui est DIT dans l'appel)}
N'invente rien.

TRANSCRIPTION :
${texteAppel}`;
      try { r = IA.json(await ia.demander(prompt, { effort: 'low', maxTokens: 6000, usage: 'Barbara : appel écouté' })); } catch (e) { log.error?.('[barbara appel]', e.message); }
    }
    const L = v => (Array.isArray(v) ? v : []).map(x => s(x, 400)).filter(Boolean).slice(0, 15);
    return r ? { resume: s(r.resume, 1500), convenu: L(r.convenu), aFaire: L(r.aFaire), devis: { utile: !!r.devis?.utile, consignes: s(r.devis?.consignes, 3000) }, clientLu: Object.fromEntries(['prenom', 'nom', 'societe', 'email', 'tel', 'ville'].map(k => [k, s(r.client?.[k], 120)]).filter(([, v]) => v)) } : null;
  }
  A.post('/barbara/appel', sameSite, require('express').json({ limit: '400kb' }), wrap(async (req, res) => {
    const b = req.body || {};
    const lignes = (Array.isArray(b.lignes) ? b.lignes : []).map(l => ({ t: s(l?.t, 8), texte: s(l?.texte, 2000) })).filter(l => l.texte).slice(0, 3000);
    if (!lignes.length) return res.status(400).json({ error: 'Je n’ai rien entendu pendant cet appel.' });
    const c0 = b.clientId ? await store.get('clients/' + s(b.clientId, 80)) : null, c = c0 && { ...c0, id: s(b.clientId, 80) };
    const texteAppel = lignes.map(l => (l.t ? '[' + l.t + '] ' : '') + l.texte).join('\n').slice(0, 120000);
    const duree = Math.max(0, Math.min(600, Math.round(Number(b.minutes) || 0)));
    const r = await resumerAppel(texteAppel, req.ctx.name, c);
    const res0 = r || { resume: '', convenu: [], aFaire: [], devis: { utile: false, consignes: '' }, clientLu: {} };
    const note = [duree ? `🎧 Appel de ${duree} min` : '🎧 Appel', res0.resume, res0.convenu.length ? 'Convenu : ' + res0.convenu.join(' ; ') : '', res0.aFaire.length ? 'À faire : ' + res0.aFaire.join(' ; ') : '', !r ? '(Résumé impossible : l’IA n’a pas répondu. La conversation complète est gardée.)' : ''].filter(Boolean).join('\n');
    const id = rid(8), now = new Date().toISOString();
    await store.set('_barbaraAppels/' + id, { id, uid: req.ctx.uid, par: req.ctx.name || '', clientId: c?.id || '', at: now, minutes: duree, lignes, ...res0 });
    if (c) {
      await store.set('clients/' + c.id, { ...c, derniereActivite: now, journal: [...(c.journal || []), { id: rid(6), at: now, type: 'appel', ecoute: id, texte: note, transcription: texteAppel.slice(0, 60000), par: req.ctx.name || req.ctx.email || '' }] });
      await prendreEnCharge(demandesDuClient(c), req.ctx.name || req.ctx.email, 'appel noté');
    }
    audit(req.ctx, 'Barbara : appel écouté', c ? 'clients/' + c.id : '_barbaraAppels/' + id, (c?.nom || '') + ' ' + lignes.length + ' phrases');
    res.json({ ok: true, id, note: !!c, client: c ? { id: c.id, nom: c.nom || '' } : null, ...res0 });
  }));
  /* 🎧 Appels écoutés (Jean-Luc 2026-12-11 : « je ne trouve pas la conversation ») : les siens ; l'administrateur voit tout */
  const appelVisible = (req, a) => a && (a.uid === req.ctx.uid || req.ctx.droits?.admin);
  A.get('/barbara/appels', wrap(async (req, res) => {
    const l = (await store.list('_barbaraAppels')).map(d => d.data).filter(a => appelVisible(req, a)).sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 100);
    const noms = {};
    for (const a of l) if (a.clientId && !(a.clientId in noms)) noms[a.clientId] = (await store.get('clients/' + a.clientId))?.nom || '';
    res.set('Cache-Control', 'no-store').json({ appels: l.map(a => ({ id: a.id, at: a.at, minutes: a.minutes || 0, par: a.par || '', moi: a.uid === req.ctx.uid, clientId: a.clientId || '', clientNom: noms[a.clientId] || '', resume: a.resume || '', convenu: a.convenu || [], aFaire: a.aFaire || [], devis: a.devis || { utile: false, consignes: '' }, clientLu: a.clientLu || {}, phrases: (a.lignes || []).length, devisId: a.devisId || '' })) });
  }));
  A.get('/barbara/appels/:id', wrap(async (req, res) => {
    const a = await store.get('_barbaraAppels/' + s(req.params.id, 40));
    if (!appelVisible(req, a)) return res.status(404).json({ error: 'Appel introuvable.' });
    res.set('Cache-Control', 'no-store').json({ id: a.id, lignes: a.lignes || [] });
  }));
  A.post('/barbara/appels/:id/resumer', sameSite, json, wrap(async (req, res) => {
    const a = await store.get('_barbaraAppels/' + s(req.params.id, 40));
    if (!appelVisible(req, a)) return res.status(404).json({ error: 'Appel introuvable.' });
    const c0 = a.clientId ? await store.get('clients/' + a.clientId) : null;
    const r = await resumerAppel((a.lignes || []).map(l => (l.t ? '[' + l.t + '] ' : '') + l.texte).join('\n').slice(0, 120000), a.par, c0);
    if (!r) return res.status(503).json({ error: 'L’IA n’a pas répondu. Réessayez dans un instant.' });
    await store.set('_barbaraAppels/' + a.id, { ...a, ...r, resumeLe: new Date().toISOString() });
    res.json({ ok: true, ...r });
  }));
  /* relier un appel écouté à une fiche client (après coup) : la note et la conversation vont dans l'historique */
  A.post('/barbara/appels/:id/client', sameSite, json, wrap(async (req, res) => {
    const a = await store.get('_barbaraAppels/' + s(req.params.id, 40));
    if (!appelVisible(req, a)) return res.status(404).json({ error: 'Appel introuvable.' });
    const cid = s(req.body?.clientId, 80), c0 = await store.get('clients/' + cid);
    if (!c0) return res.status(404).json({ error: 'Client introuvable.' });
    const now = new Date().toISOString(), texteAppel = (a.lignes || []).map(l => (l.t ? '[' + l.t + '] ' : '') + l.texte).join('\n');
    const note = [a.minutes ? `🎧 Appel de ${a.minutes} min` : '🎧 Appel', a.resume, (a.convenu || []).length ? 'Convenu : ' + a.convenu.join(' ; ') : '', (a.aFaire || []).length ? 'À faire : ' + a.aFaire.join(' ; ') : ''].filter(Boolean).join('\n');
    if (!(c0.journal || []).some(j => j.ecoute === a.id)) await store.set('clients/' + cid, { ...c0, derniereActivite: now, journal: [...(c0.journal || []), { id: rid(6), at: now, type: 'appel', ecoute: a.id, texte: note, transcription: texteAppel.slice(0, 60000), par: a.par || req.ctx.name || '' }] });
    await store.set('_barbaraAppels/' + a.id, { ...a, clientId: cid });
    res.json({ ok: true, client: { id: cid, nom: c0.nom || '' } });
  }));
  A.post('/barbara', sameSite, json, wrap(async (req, res) => {
    try {
      const b = req.body || {};
      /* documents joints à la conversation (📎) : les 3 derniers sont relus à chaque question */
      const ids = (Array.isArray(b.documents) ? b.documents : []).map(x => String(x || '')).filter(Boolean).slice(-3);
      const documents = ids.map(id => DOCS.lire(req.ctx.uid, id) || { id, perdu: true });
      const opts = { historique: b.historique, message: b.message, evoques: b.evoques, briefing: !!b.briefing, ecran: b.ecran, saisies: b.saisies, documents, convId: b.convId };
      /* réponse au fil de l'eau (2026-12-13) : une ligne JSON par événement (etat, texte), la dernière porte la réponse complète (fin) ou l'erreur */
      if (req.get('x-mg-flux') === '1') {
        res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
        res.flushHeaders?.();
        const ecrire = o => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
        const veille = setInterval(() => ecrire({ ping: 1 }), 15000); /* garde la connexion ouverte pendant une longue réflexion */
        try {
          const r = await BARBARA.repondre(req, opts, { texte: t => ecrire({ t }), etat: e => ecrire({ etat: e }) });
          ecrire({ fin: r });
        } catch (e) {
          log.error?.('[barbara]', e.code || '', e.message);
          ecrire({ erreur: e.texte || 'Barbara n’a pas pu répondre. Réessayez dans un instant.' });
        } finally { clearInterval(veille); res.end(); }
        return;
      }
      const r = await BARBARA.repondre(req, opts);
      res.set('Cache-Control', 'no-store').json(r);
    } catch (e) {
      log.error?.('[barbara]', e.code || '', e.message);
      if (res.headersSent) { try { res.end(); } catch { /* */ } return; }
      res.status(e.code === 'bad' ? 400 : 503).json({ error: e.texte || 'Barbara n’a pas pu répondre. Réessayez dans un instant.' });
    }
  }));
  /* 📎 document envoyé à Barbara (Jean-Luc, 2026-12-12) : Excel, Word, PDF, image, texte… lu ici puis gardé 7 jours pour la conversation (server/documents.js) */
  const DOCS = require('./documents').createDocuments({ dir: path.join(path.resolve(env.PRIVATE_DIR || path.join(path.dirname(uploadDir), 'prive')), 'barbara-docs'), log });
  A.post('/barbara/document', sameSite, express.json({ limit: '22mb' }), wrap(async (req, res) => {
    const b = req.body || {}, nom = String(b.nom || 'document').replace(/[\\/\u0000-\u001f]/g, ' ').slice(0, 160);
    const data = typeof b.data === 'string' ? b.data.replace(/^data:[^,]*,/, '') : '';
    if (!data) return res.status(400).json({ error: 'Aucun fichier reçu.' });
    try {
      const d = DOCS.ajouter(req.ctx.uid, { nom, type: String(b.type || ''), octets: Buffer.from(data, 'base64') });
      res.json({ id: d.id, nom: d.nom, genre: d.genre, apercu: d.apercu });
    } catch (e) {
      if (e.code !== 'bad') log.error?.('[barbara] document', e.message);
      res.status(e.code === 'bad' ? 400 : 500).json({ error: e.texte || 'Je n’ai pas pu lire ce fichier.' });
    }
  }));
  /* état du site pour Barbara : en ligne ? temps de réponse, mise en ligne, disque, envois, paiement, pages coupées, demandes du site */
  /* « Ce que Barbara sait de moi » : carnet personnel de chaque compte (Jean-Luc, 2026-12-11), privé, jamais dans le code (dépôt public) */
  /* toutes les conversations avec Barbara, gardées sur le serveur sans limite (Jean-Luc, 2026-12-15) : privées, une personne ne voit que les siennes */
  const CONV = require('./barbara-conversations').createConversations({ store });
  A.get('/barbara/conversations', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ conversations: await CONV.liste(req.ctx.uid, String(req.query.q || '').slice(0, 200)) })));
  A.get('/barbara/conversations/recentes', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ conversations: await CONV.recentes(req.ctx.uid, { sauf: String(req.query.sauf || '') }) })));
  A.post('/barbara/conversations/recherche', sameSite, json, wrap(async (req, res) => { const b = req.body || {}; res.json(await CONV.chercher(req.ctx.uid, { texte: String(b.texte || '').slice(0, 200), du: String(b.du || ''), au: String(b.au || ''), sauf: String(b.sauf || ''), n: b.n })); }));
  A.get('/barbara/conversations/:id', wrap(async (req, res) => { const c = await CONV.lire(req.ctx.uid, String(req.params.id)); if (!c) return res.status(404).json({ error: 'Conversation introuvable.' }); res.set('Cache-Control', 'no-store').json(c); }));
  A.post('/barbara/conversations', sameSite, express.json({ limit: '3mb' }), wrap(async (req, res) => {
    try { res.json(await CONV.enregistrer(req.ctx.uid, req.body || {})); }
    catch (e) { if (e.code !== 'bad') throw e; res.status(400).json({ error: e.texte || 'Conversation non valable.' }); }
  }));
  A.get('/barbara/memo', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ texte: (await store.get('_barbaraMemo/' + req.ctx.uid))?.texte || '' })));
  A.post('/barbara/memo', sameSite, json, wrap(async (req, res) => {
    const texte = String(req.body?.texte ?? '').replace(/\r/g, '').slice(0, 4000).trim();
    await store.set('_barbaraMemo/' + req.ctx.uid, { texte, at: new Date().toISOString() });
    res.json({ ok: true, texte });
  }));
  A.get('/barbara/site', wrap(async (req, res) => {
    const t0 = Date.now(); let accueil = null;
    try { const r = await fetch('http://127.0.0.1:' + req.socket.localPort + '/', { headers: { 'x-mg-barbara': '1' } }); accueil = { code: r.status, ok: r.ok, ms: Date.now() - t0 }; } catch (e) { accueil = { ok: false, erreur: e.message }; }
    const c = await cat.get(), R = c.reglages || {}, dq = DISQUE.alerte(DISQUE.place(uploadDir));
    const dem = (await store.list('demandes')).map(d => d.data).filter(Boolean), il7 = Date.now() - 7 * 864e5;
    const duSite = dem.filter(d => Date.parse(d.createdAt || 0) > il7 && !/t[ée]l[ée]phone|ia\)|back/i.test(d.source || ''));
    const derniere = dem.map(d => d.createdAt).filter(Boolean).sort().pop() || '';
    const visibles = c.produits.filter(p => p.statut !== 'masque');
    res.set('Cache-Control', 'no-store').json({
      adresse: SITE, pageAccueil: accueil, enLigneDepuis: new Date(Date.now() - process.uptime() * 1000).toISOString(), versionDuCode: views.V,
      indexationGoogle: env.SITE_NOINDEX === '1' ? 'bloquée (site d’essai, noindex)' : 'autorisée',
      disque: dq ? { librePourcent: dq.pctLibre, libreGo: Math.round(dq.libre / 1e8) / 10, alerte: dq.juste ? 'place presque pleine' : '' } : 'inconnu',
      baseDeDonnees: store.erreur ? 'ERREUR : ' + String(store.erreur.message || store.erreur).slice(0, 160) : 'ok',
      emailsEtSms: brevo.live ? 'Brevo branché' : 'Brevo NON branché (aucun e-mail ne part)', ia: ia.actif ? 'ok' : 'clé absente', paiementCarte: PC.actif() ? 'Stripe branché' : 'Stripe non branché',
      devisAutomatiques: R.devisAuto === false ? 'coupés' : 'activés',
      pagesDesactivees: PSITE.pagesOff(R), rubriquesMasquees: c.rubriques.filter(r => r.statut === 'masque').map(r => r.nom),
      catalogue: { produitsEnLigne: visibles.length, sansPrix: visibles.filter(p => p.prixCents == null).length, sansPhoto: visibles.filter(p => !(p.photos || []).length).length },
      demandes7Jours: { total: dem.filter(d => Date.parse(d.createdAt || 0) > il7).length, parLeSite: duSite.length, derniereRecue: derniere },
    });
  }));
  /* envoi validé par la personne (bouton « Oui, envoie » de la carte de Barbara) : e-mail ou SMS au client, noté dans l'historique */
  A.post('/barbara/envoyer', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, canal = b.canal === 'sms' ? 'sms' : 'email';
    const c0 = await store.get('clients/' + s(b.clientId, 80)), c = c0 && { ...c0, id: s(b.clientId, 80) };
    if (!c) return res.status(404).json({ error: 'Client introuvable.' });
    if (c.nePasContacter) return res.status(400).json({ error: 'Ce client a demandé à ne plus être contacté.' });
    const texte = s(b.texte, 5000), R = (await cat.get()).reglages, now = new Date().toISOString();
    if (!texte) return res.status(400).json({ error: 'Le message est vide.' });
    const d = b.devisId ? await store.get('devis/' + s(b.devisId, 80)) : null;
    if (d && !(await voitDoc(req, 'devis', s(b.devisId, 80)))) return res.status(404).json({ error: 'Devis introuvable.' });
    let x;
    if (canal === 'sms') { if (!c.tel) return res.status(400).json({ error: 'Pas de téléphone sur la fiche du client.' }); x = await brevo.sendSms({ to: c.tel, demandeId: d?.demandeId, content: texte.slice(0, 320) }); }
    else {
      if (!c.email) return res.status(400).json({ error: 'Pas d’e-mail sur la fiche du client.' });
      const sujet = s(b.sujet, 200) || 'Magnolia Traiteur';
      x = await brevo.sendEmail({ signature: req.ctx, to: c.email, name: c.nom, demandeId: d?.demandeId, replyTo: R.email, subject: sujet, html: MRL.emailHtml({ texte, R, siteUrl: SITE, lien: d ? varsRelance(d, c).lien : '' }), text: texte });
    }
    if (x?.error) return res.status(502).json({ error: 'L’envoi a échoué : ' + String(x.error).slice(0, 160) });
    if (d) {
      await store.set('devis/' + d.id, { ...d, derniereRelance: now, relances: [...(d.relances || []), { at: now, modele: 'Barbara', canal, sujet: canal === 'sms' ? '' : s(b.sujet, 200), texte: texte.slice(0, 3000), par: req.ctx.name }] });
      if (d.demandeId) await relanceStatut(d.demandeId, req.ctx.name);
    }
    const frais = (await store.get('clients/' + c.id)) || c0;
    await store.set('clients/' + c.id, { ...frais, derniereActivite: now, journal: [...(frais.journal || []), { id: rid(6), at: now, type: 'note', texte: (canal === 'sms' ? '💬 SMS envoyé (Barbara) : ' : '✉ E-mail envoyé (Barbara) : ' + s(b.sujet, 200) + ' — ') + texte.slice(0, 600), par: req.ctx.name || req.ctx.email || '' }] });
    audit(req.ctx, canal === 'sms' ? 'SMS envoyé par Barbara' : 'e-mail envoyé par Barbara', 'clients/' + c.id, texte.slice(0, 80));
    res.json({ ok: true, test: !brevo.live });
  }));
  /* compteur des dépenses de l'IA : seulement le compte de Jean-Luc (ADMIN_EMAIL), personne d'autre, même administrateur */
  const proprio = (req, res, next) => CONSO.estProprio(req.ctx, env) ? next() : res.status(403).json({ error: 'Réservé au propriétaire.' });
  A.get('/ia-conso', proprio, wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await iaConso.resume())));
  A.post('/ia-conso/taux', proprio, sameSite, json, wrap(async (req, res) => {
    const t = Math.round(+String(req.body?.taux ?? '').replace(',', '.') * 10000) / 10000;
    if (!(t > 0.3 && t < 3)) return res.status(400).json({ error: 'Taux entre 0,30 et 3 (ex. 0,86 € pour 1 $).' });
    await store.set('_iaConso/_reglages', { taux: t, at: new Date().toISOString() });
    res.json({ ok: true, taux: t });
  }));
  /* temps réel : l'écran ouvert reçoit chaque nouvelle dépense dès qu'elle arrive */
  A.get('/ia-conso/direct', proprio, (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    res.write('retry: 5000\n\n');
    const f = d => res.write('data: ' + JSON.stringify(d) + '\n\n');
    iaConso.abonnes.add(f);
    const ping = setInterval(() => res.write(': ping\n\n'), 25e3);
    req.on('close', () => { clearInterval(ping); iaConso.abonnes.delete(f); });
  });
  A.get('/stripe-etat', wrap(async (req, res) => res.json({ actif: PC.actif(), test: /^(sk|rk)_test_/.test(String(env.STRIPE_SECRET_KEY || '').trim()) })));
  /* Pages du site : interrupteur Activée / Désactivée (Jean-Luc, 2026-12-07, server/pages-site.js) */
  const etatPagesSite = async () => {
    const c = await cat.get(), off = PSITE.pagesOff(c.reglages);
    return {
      pages: PSITE.PAGES.map(p => ({ ...p, actif: !off.includes(p.chemin) })),
      univers: c.rubriques.slice().sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0)).map(r => ({ slug: r.slug, chemin: '/' + r.slug, nom: r.nom, actif: r.statut !== 'masque', discret: !!r.discret,
        ou: r.slug === 'lieux' ? 'Menu du haut, menu du téléphone, pied de page, vignette de l’accueil, et toutes les fiches des lieux' : r.discret ? 'Hors menu (page à part)' : 'Menu du téléphone, pied de page, vignette de l’accueil' })),
    };
  };
  /* conversions hors ligne Google Ads (2026-12-13) : devis signés venus d'un clic d'annonce (gclid) → fichier CSV à importer
     dans Google Ads, ou résumé JSON pour le back-office (?format=json). Nom de l'action : réglage suivi.conversionHorsLigneNom. */
  A.get('/google-ads/conversions-hors-ligne', peut('site'), wrap(async (req, res) => {
    const [dv, dm, R] = await Promise.all([store.list('devis'), store.list('demandes'), store.get('site/reglages')]);
    const depuis = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.depuis || '')) ? String(req.query.depuis) : '';
    const nom = String(R?.suivi?.conversionHorsLigneNom || '').trim().slice(0, 100) || CHL.NOM_DEFAUT;
    const r = CHL.conversionsHorsLigne({ devis: dv.map(x => x.data), demandes: dm.map(x => x.data), totaux, nom, depuis });
    res.set('Cache-Control', 'no-store');
    if (req.query.format === 'json') return res.json({ ok: true, nom, ...r });
    res.set('Content-Disposition', `attachment; filename="conversions-google-ads-${new Date().toISOString().slice(0, 10)}.csv"`).type('text/csv; charset=utf-8').send(CHL.csv(r.lignes));
  }));
  A.get('/pages-site', peut('admin'), wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await etatPagesSite())));
  A.post('/pages-site', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const chemin = String(req.body?.chemin || ''), actif = req.body?.actif !== false;
    if (PSITE.CHEMINS.has(chemin)) {
      const R = (await store.get('site/reglages')) || {};
      const off = PSITE.pagesOff(R).filter(x => x !== chemin); if (!actif) off.push(chemin);
      await store.set('site/reglages', { ...R, pagesOff: off, updatedAt: new Date().toISOString() });
    } else {
      const slug = chemin.replace(/^\//, ''), r = /^[a-z0-9-]+$/.test(slug) ? await store.get('rubriques/' + slug) : null;
      if (!r) return res.status(404).json({ error: 'Page introuvable.' });
      await store.set('rubriques/' + slug, { ...r, statut: actif ? 'visible' : 'masque' });
    }
    cat.invalidate(); audit(req.ctx, actif ? 'page du site activée' : 'page du site désactivée', 'pages-site', chemin);
    res.json({ ok: true, ...(await etatPagesSite()) });
  }));
  A.get('/site', wrap(async (req, res) => { await codeVocal(); res.json((await store.get('site/reglages')) || {}); }));
  /* chaque partie des réglages a son droit : tarifs = « Modifier les prix », coordonnées et banque = « Mon entreprise », alertes = « Gérer l'équipe » */
  const GARDE_SITE = { barbara: 'entreprise', vocalCode: 'entreprise', tarifs: 'prix', alertes: 'equipe', devisAuto: 'equipe', devisAutoSms: 'equipe', commandeSms: 'equipe', entreprise: 'entreprise', paiement: 'entreprise', adresse: 'entreprise', telephone: 'entreprise', email: 'entreprise' };
  const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x);
  A.put('/site', sameSite, json, wrap(async (req, res) => {
    const before = (await store.get('site/reglages')) || {};
    const body = { ...(req.body || {}) }; delete body.updatedAt;
    if ('vocalCode' in body) { body.vocalCode = String(body.vocalCode || '').replace(/\s/g, ''); if (!VOC.codeValide(body.vocalCode)) return res.status(400).json({ error: 'Le code de l’assistant vocal doit faire de 4 à 8 chiffres.' }); }
    if (body.alertes && typeof body.alertes === 'object') body.alertes = { ...body.alertes, regles: ROUT.nettes(body.alertes.regles ?? before.alertes?.regles), defaut: ROUT.defautNet(body.alertes.defaut ?? before.alertes?.defaut) };
    const changes = Object.keys(body).filter(k => stable(body[k]) !== stable(before[k]));
    const refuses = changes.filter(k => !req.ctx.droits[GARDE_SITE[k] || 'site']);
    if (refuses.length && refuses.length === changes.length) return refus(res, GARDE_SITE[refuses[0]] || 'site');
    for (const k of refuses) { if (k in before) body[k] = before[k]; else delete body[k]; } /* le reste de l'écran est enregistré, la partie interdite reste telle quelle */
    await store.set('site/reglages', { ...before, ...body, updatedAt: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'réglages du site modifiés', 'site/reglages');
    res.json({ ok: true });
  }));

  /* code postal -> département, téléphone -> format SMS (comme pour les fiches importées) */
  function ficheClientNette(data, before) {
    if (typeof data.cp === 'string') { data.cp = data.cp.replace(/\s/g, ''); if (data.cp !== (before?.cp || '')) data.departement = departementDe(data.cp) || data.departement || ''; }
    if (typeof data.tel === 'string' && data.tel !== (before?.tel || '')) { const t = normTel(data.tel); data.telE164 = t?.ok ? t.e164 : ''; if (t?.ok) data.tel = t.tel; }
    if (typeof data.email === 'string') data.email = data.email.trim().toLowerCase();
    /* profil prestataire (métiers, DJ…) : listes propres, sans doublon */
    for (const k of ['metiers', 'djStyles']) if (k in data) { data[k] = PROFIL.uniques((Array.isArray(data[k]) ? data[k] : []).map(x => String(x || '').trim().slice(0, 60))).slice(0, 30); if (!data[k].length) delete data[k]; }
    for (const k of ['independant', 'permis', 'nePasContacter']) if (k in data && typeof data[k] !== 'boolean') data[k] = data[k] === 'on' || data[k] === 'true' || data[k] === true;
    if ('djDepuis' in data) { const an = String(data.djDepuis || '').match(/(19|20)\d{2}/); data.djDepuis = an ? an[0] : ''; }
    /* adresse et horaire de livraison + infos pour les livreurs (server/livraison-client.js) */
    if ('livraison' in data) { const l = LC.nette(data.livraison); if (l) data.livraison = l; else delete data.livraison; }
  }
  /* Prénom et Nom dans deux cases (Jean-Luc, 2026-11-26) : le nom affiché reste « Prénom NOM ».
     Si seul le nom complet a changé (IA, ancien écran), les deux cases sont recoupées à partir de lui. */
  function nomsClient(data, before) {
    const aParts = data.prenom !== undefined || data.nomFamille !== undefined;
    const pn = aParts ? nomPropre(data.prenom || '', data.nomFamille || '') : '';
    const partsAvant = before ? nomPropre(before.prenom || '', before.nomFamille || '') : '';
    if (aParts && pn && !(typeof data.nom === 'string' && before && data.nom !== before.nom && pn === partsAvant)) {
      data.nom = pn; data.prenom = nomPropre(data.prenom || '', ''); data.nomFamille = String(data.nomFamille || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('fr-FR');
      return;
    }
    if (typeof data.nom === 'string') { data.nom = nomPropre(data.nom); if (aParts || (before && data.nom !== before.nom)) { const d = decoupeNomClient(data.nom); data.prenom = d.prenom; data.nomFamille = d.nomFamille; } }
  }
  function decoupeNomClient(n) {
    const w = String(n || '').trim().split(/\s+/).filter(Boolean); if (w.length < 2) return { prenom: '', nomFamille: w[0] || '' };
    let i = w.findIndex((x, k) => k >= 1 && /\p{L}{2}/u.test(x) && x === x.toLocaleUpperCase('fr-FR')); if (i < 1) i = 1;
    return { prenom: w.slice(0, i).join(' '), nomFamille: w.slice(i).join(' ') };
  }
  /* listes de la fiche « Profil prestataire » : métiers et styles de DJ proposés, plus ceux déjà tapés */
  A.get('/actions/profil-contact', wrap(async (req, res) => {
    const { facettes } = await annuaireServeur();
    const avec = (base, vus) => [...base, ...vus.map(x => x[0]).filter(x => !base.includes(x)).sort((a, b) => a.localeCompare(b, 'fr'))];
    res.json({ metiers: avec(PROFIL.METIERS, facettes.metiers), djStyles: avec(PROFIL.DJ_STYLES, facettes.dj), contactDe: facettes.contactDe.map(x => x[0]) });
  }));
  /* ---------- import du fichier clients (Excel / CSV) ---------- */
  const importClients = creerImportClients({ store, log });
  importClients.routes(A, { sameSite, manager: peut('fichiers'), wrap, audit });
  /* ---------- historique commercial de l'ancien CRM (Teamleader) : affaires depuis 2017 (server/historique.js) ---------- */
  const historique = HIST.creerHistorique({ store, sources: { liste: () => SOURCES.liste(), ajouter: n => SOURCES.ajouter(n) }, log });
  historique.routes(A, { sameSite, manager: peut('fichiers'), wrap, audit });
  RMK.routes(app, A, { sameSite, json, wrap, audit, peut });
  /* Bons d'achat offerts (Jean-Luc, 2026-12-18) : CRM › Bons d'achat, page /bon/<code>, code dans « Ma sélection » (server/bons-achat.js) */
  const BONS = require('./bons-achat').routes(app, A, { store, cat, brevo, SITE, wrap, json, sameSite, audit, peut, limiter, views, isEmail, log });
  /* Relance anniversaire (Jean-Luc, 2026-11-30) : clients dont l'anniversaire revient, e-mail « bientôt votre anniversaire » + offre (server/relance-anniv.js) */
  const ANNIV = creerRelanceAnniv({ store, cat, brevo, SITE, isEmail, log, lienDesinscription: id => lienDesinscription(id),
    affairesToutes: async () => (await store.list('affaires')).map(d => d.data).filter(Boolean), photo: () => '/site/c/anniversaire/fete-confettis.jpg' });
  app.locals.relanceAnniv = ANNIV;
  ANNIV.routes(app, A, { sameSite, json, wrap, audit, peut });
  /* Envoi des avis clients (Jean-Luc, 2026-12-23) : e-mail automatique après chaque prestation, avis positif publié, sinon client à rappeler (server/envoi-avis.js) */
  const AVIS = require('./envoi-avis').creerEnvoiAvis({ store: OPV.sansRepris(store), cat, brevo, ia, views, SITE, feries: DIF.feries, log, audit, lienDesinscription: id => lienDesinscription(id), alerter: x => alerterAvis(x), creerBon: (b, par) => BONS.creer(b, par) });
  app.locals.envoiAvis = AVIS;
  AVIS.routes(app, A, { sameSite, json, wrap, peut, visibles });
  /* Relance « Un an après » (Jean-Luc, 2026-12-14) : e-mail aux personnes qui nous ont demandé un anniversaire le même mois d'une année passée, champagne offert dès 300 € (server/relance-un-an.js) ; envoi à la main seulement */
  const UNAN = require('./relance-un-an').creerRelanceUnAn({ store, cat, brevo, SITE, isEmail, log, lienDesinscription: id => lienDesinscription(id),
    affairesToutes: async () => (await store.list('affaires')).map(d => d.data).filter(Boolean), photo: () => '/site/c/anniversaire/fete-confettis.jpg' });
  UNAN.routes(app, A, { sameSite, json, wrap, audit, peut });
  HSUP.routes(app, A, { sameSite, json, wrap, audit, store, brevo, ia, SITE, peutEquipe: peut('equipe'), log });
  require('./agenda-import').routes(A, { store, sameSite, json, wrap, audit, multer }); /* import d'agendas Teamleader (PDF) / .ics dans l'Agenda */
  /* Photo prestation (Jean-Luc, 2026-12-07) : 10 photos pendant l'événement, envoyées une à une depuis le téléphone (server/photo-prestation.js) */
  const PHOTO_PRESTA = require('./photo-prestation').routes(app, A, { sameSite, json, wrap, audit, store, brevo, SITE, uploadDir, multer, log, ia, delaiIa: opts.delaiIaPhoto });
  /* Outils › Repartir de zéro (Jean-Luc, 2026-12-08) : effacer demandes/devis/factures de test avant le lancement (server/remise-zero.js) */
  require('./remise-zero').routes(app, A, { store, wrap, json, sameSite, audit, peut, rid });
  /* Déroulés clients des lieux (Jean-Luc, 2026-12-12) : modèles par lieu, envoi depuis le devis, accord signé en ligne, rappel (server/deroules.js) */
  const DEROULES = require('./deroules').routes(app, A, { sameSite, json, wrap, audit, store, cat, brevo, SITE, ia, iaJson: IA.json, signer, isTeam, publicWrites, alerterEquipe, chercherPersonnes: q => chercherPersonnes(q, 8), log });
  app.locals.deroulesTour = DEROULES.tour;
  /* Bilan Google Ads de la semaine (Jean-Luc, 2026-12-14) : chiffres lus chez Windsor.ai, jamais rien modifié dans Google Ads (server/bilan-ads.js) */
  /* Recherche par règles façon Teamleader (Jean-Luc, 2026-12-14) : segments enregistrés + affaires de l'ancien CRM (server/segments.js, public/admin/regles.js) */
  require('./segments').routes(A, { store, wrap, json, sameSite, audit, affairesVisibles });
  const BILAN_ADS = require('./bilan-ads').routes(app, A, { store, wrap, json, sameSite, peut, audit, ia, brevo, SITE, env, log, fetchImpl: opts.fetchWindsor });
  app.locals.bilanAds = BILAN_ADS;
  app.locals.photoPrestaTour = PHOTO_PRESTA.tour; app.locals.photoPrestaAnciennes = PHOTO_PRESTA.completerAnciennes;
  /* affaires visibles : toutes, ou « seulement ses opportunités » = les siennes et celles sans commercial */
  async function affairesVisibles(req) {
    const vis = await visibles(req);
    const L = (await store.list('affaires')).map(d => d.data).filter(Boolean);
    return vis ? L.filter(a => !nomCle(a.commercial) || vis.moi.has(nomCle(a.commercial))) : L;
  }
  /* factures de l'ancien CRM : seulement pour qui a le droit « Factures » */
  async function facturesTlVisibles(req) {
    if (!req.ctx.droits?.factures) return [];
    return (await store.list('facturesTl')).map(d => d.data).filter(Boolean);
  }

  /* ---------- entreprises : plusieurs contacts reliés à une même fiche entreprise (server/entreprises.js) ---------- */
  /* SIREN retrouvés dans l'annuaire officiel (server/siren.js, Jean-Luc 2026-12-03) ; nouvelles entreprises cherchées toutes seules */
  const SIREN = creerSiren({ store, log, cleEntreprise: require('./entreprises').cleEntreprise, fetchImpl: opts.fetchSiren || globalThis.fetch });
  const sirenAuto = !!opts.fetchSiren || (!opts.noTimers && env.JP_NO_TIMERS !== '1');
  const ENT = creerEntreprises({ store, log, totaux, onNouvelle: id => { if (sirenAuto) SIREN.plusTard(id); } });
  ENT.routes(A, { sameSite, json, wrap, audit, peutEffacer: peut('effacerContacts') });
  /* appels téléphoniques reçus par jour, tapés à la main (Jean-Luc, 2026-12-20) : case « 📞 Téléphone » des Nouvelles opportunités */
  require('./appels-telephone').routes(A, { store, sameSite, json, wrap, audit });
  require('./appels-telephone').anciensNovembre(store).then(r => { if (r) console.log('[demarrage] anciens clients de novembre (Teamleader) : ' + (r.pose ? '13 posés le 30/11' : 'novembre déjà rempli, rien changé')); }).catch(e => console.error('[demarrage] anciens clients novembre', e));
  require('./appels-telephone').moyenneA4(store).then(r => { if (r?.jours) console.log('[demarrage] appels téléphoniques : moyenne ramenée de 5 à 4 sur ' + r.jours + ' jours'); }).then(() => require('./appels-telephone').repriseMoyenne(store)).then(r => { if (r) console.log('[demarrage] appels téléphoniques : 4 par jour (moyenne) posés sur ' + r.jours + ' jours depuis le ' + r.depuis); }).catch(e => console.error('[demarrage] appels téléphoniques', e));
  SIREN.routes(A, { sameSite, json, wrap, audit });
  require('./lieux-groupes').routes(A, { store, cat, wrap, sameSite, json, audit });
  require('./lieux-tableau').routes(A, { store, cat, wrap, sameSite, json, audit, prixLieuCents: l => require('./boite-mail').prixLieuCents(l) }); /* 📊 Tableau des lieux (2026-12-09) */
  ENT.synchro().catch(e => log.warn?.('Entreprises : reprise impossible', e.message));
  /* ---------- clients : recherche et pages côté serveur (le fichier importé compte ~60 000 fiches) ---------- */
  const sansAcc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const telK = t => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
  let idxClients = null;
  async function annuaireServeur() {
    const v = (await Promise.all(['clients', 'demandes', 'devis', 'factures', 'affaires', 'facturesTl'].map(k => store.version(k)))).join('|') + '|' + new Date().toISOString().slice(0, 10);
    if (idxClients?.v === v) return idxClients;
    const [cl, dem, dv, fac, aff, ftl] = await Promise.all(['clients', 'demandes', 'devis', 'factures', 'affaires', 'facturesTl'].map(k => store.list(k)));
    const histoFac = HIST.parClientFactures(ftl.map(d => d.data).filter(Boolean));
    /* historique commercial (Teamleader) : a commandé, combien de fois, pour combien, quand */
    const histo = HIST.parClient(aff.map(d => d.data).filter(Boolean)), jourIci = new Date().toISOString().slice(0, 10);
    const nbDem = new Map(), lies = new Set(), extra = new Map(), commande = new Set();
    const plus = (id, t) => { if (!id) return; extra.set(id, (extra.get(id) || '') + ' ' + t); };
    for (const { data: d } of dem) { if (!d.clientId) continue; lies.add(d.clientId); if (d.type !== 'contact') nbDem.set(d.clientId, (nbDem.get(d.clientId) || 0) + 1); plus(d.clientId, [d.ref, d.contact?.nom, d.contact?.email].join(' ')); }
    for (const { data: d } of dv) { if (d.clientId) { lies.add(d.clientId); plus(d.clientId, d.numero); if (d.statut === 'accepte' || d.signature) commande.add(d.clientId); } }
    for (const { data: d } of fac) { if (d.clientId) { lies.add(d.clientId); plus(d.clientId, d.numero); if (d.type !== 'avoir' && !d.annulee && !d.annuleeParAvoir) commande.add(d.clientId); } }
    const items = cl.map(({ id, data: c }) => ({
      c: { ...c, id, journal: undefined, canal: SRC.canalClient(c) }, id, nb: nbDem.get(id) || 0, lie: lies.has(id) || histo.has(id) || histoFac.has(id) || (c.journal || []).length > 0,
      importe: c.source === 'import CRM', last: String(c.derniereActivite || ''), verrou: lies.has(id) || histo.has(id) || histoFac.has(id),
      /* « Clients » (Jean-Luc, 2026-11-26) : toutes les personnes sans entreprise renseignée, qu'elles aient commandé ou non */
      acheteur: !c.entrepriseId && !String(c.societe || '').trim(),
      hay: pourRecherche(texteFiche(c) + ' ' + (extra.get(id) || '')), hayC: sansEspaces(texteFiche(c) + ' ' + (extra.get(id) || '')),
      tels: [c.tel, c.telE164, c.telAutre].map(telK).filter(Boolean),
      k: { ...critereClient(c), h: HIST.critere(histo.get(id), jourIci, histoFac.get(id)) },
      histo: histo.get(id) || null, fac: histoFac.get(id) || null,
    }));
    items.sort((a, b) => b.last.localeCompare(a.last));
    idxClients = { v, items, facettes: { ...facettesClients(items), histo: HIST.facettes(items.map(a => a.k.h)) }, canaux: new Map(items.map(a => [a.id, a.c])) };
    return idxClients;
  }
  /* recherche au clavier : TOUTES les cases de la fiche (anciennes et nouvelles), sauf les données techniques */
  const HORS_RECHERCHE = new Set(['id', 'journal', 'consentement', 'desinscrit', 'importId', 'importIds', 'importCree', 'telE164', 'entrepriseId', 'creeLe', 'derniereActivite', 'statutContact', 'caCrmCents', '_maj']);
  function texteFiche(c) {
    const out = [];
    const walk = v => { if (v == null || typeof v === 'boolean') return; if (Array.isArray(v)) v.forEach(walk); else if (typeof v === 'object') Object.values(v).forEach(walk); else out.push(String(v)); };
    for (const [k, v] of Object.entries(c || {})) if (!HORS_RECHERCHE.has(k)) walk(v);
    if (c?.civilite === 'Mme') out.push('madame'); if (c?.civilite === 'M.') out.push('monsieur');
    if (c?.independant) out.push('independant independante'); if (c?.permis) out.push('permis de conduire');
    if (c?.nePasContacter) out.push('ne pas contacter');
    return out.join(' ');
  }
  /* recherche multicritère de la liste Clients (listes déroulantes) */
  function critereClient(c) {
    const dep = String(c.departement || DIF.departement(c.cp) || '').toUpperCase();
    return {
      metiers: Array.isArray(c.metiers) ? c.metiers : [], dj: Array.isArray(c.djStyles) ? c.djStyles : [], contactDe: String(c.contactDe || '').trim(), fonction: String(c.fonction || '').replace(/\s+/g, ' ').trim(),
      dep, civ: c.civilite === 'Mme' || c.civilite === 'M.' ? c.civilite : '', pro: !!String(c.societe || '').trim(),
      email: /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(c.email || '').trim()), mobile: !!DIF.mobile(c.telE164 || c.tel),
      stopEmail: !!c.desinscrit?.email, stopSms: !!c.desinscrit?.sms, npc: !!c.nePasContacter || !!(c.desinscrit?.email && c.desinscrit?.sms),
      indep: c.independant === true, permis: c.permis === true, ville: String(c.ville || '').trim(), canal: SRC.canalClient(c),
    };
  }
  function facettesClients(items) {
    const m = { metiers: new Map(), dj: new Map(), contactDe: new Map(), dep: new Map(), canal: new Map(), fonction: new Map() };
    const n = (map, x) => { if (x) map.set(x, (map.get(x) || 0) + 1); };
    for (const { k } of items) { k.metiers.forEach(x => n(m.metiers, x)); k.dj.forEach(x => n(m.dj, x)); n(m.contactDe, k.contactDe); n(m.dep, k.dep); n(m.canal, k.canal); n(m.fonction, k.fonction); }
    const tri = map => [...map].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'fr'));
    return {
      metiers: tri(m.metiers), dj: tri(m.dj), canal: tri(m.canal), sansCanal: items.filter(a => !a.k.canal).length, contactDe: tri(m.contactDe), fonction: tri(m.fonction).slice(0, 300), dep: [...m.dep].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true })),
      indep: items.filter(a => a.k.indep).length, permis: items.filter(a => a.k.permis).length, npc: items.filter(a => a.k.npc).length,
    };
  }
  const CRIT_CLIENTS = [...HIST.CRITERES, 'canal', 'metier', 'dj', 'contactDe', 'fonction', 'dep', 'civ', 'pro', 'joignable', 'indep', 'permis', 'npc'];
  function filtrerCriteres(items, q) {
    const v = x => String(q[x] || '').slice(0, 80);
    if (!CRIT_CLIENTS.some(x => v(x))) return items;
    return items.filter(({ k }) => {
      if (v('metier') && !(v('metier') === '*' ? k.metiers.length : k.metiers.includes(v('metier')))) return false;
      if (v('dj') && !k.dj.includes(v('dj'))) return false;
      if (v('contactDe') && k.contactDe !== v('contactDe')) return false;
      if (v('fonction') && sansAcc(k.fonction) !== sansAcc(v('fonction'))) return false;
      if (v('canal') && k.canal !== (v('canal') === 'aucune' ? '' : v('canal'))) return false;
      if (v('dep') && !(v('dep') === 'idf' ? ['75', '77', '78', '91', '92', '93', '94', '95'].includes(k.dep) : v('dep') === 'aucun' ? !k.dep : k.dep === v('dep'))) return false;
      if (v('civ') && k.civ !== (v('civ') === 'aucune' ? '' : v('civ'))) return false;
      if (v('pro') === 'pro' && !k.pro) return false;
      if (v('pro') === 'part' && k.pro) return false;
      const j = v('joignable');
      if (j === 'email' && !(k.email && !k.stopEmail)) return false;
      if (j === 'sms' && !(k.mobile && !k.stopSms)) return false;
      if (j === 'les2' && !(k.email && !k.stopEmail && k.mobile && !k.stopSms)) return false;
      if (j === 'aucun' && ((k.email && !k.stopEmail) || (k.mobile && !k.stopSms))) return false;
      if (v('indep') && !k.indep) return false;
      if (v('permis') && !k.permis) return false;
      if (v('npc') === 'oui' && !k.npc) return false;
      if (v('npc') === 'non' && k.npc) return false;
      if (!HIST.filtre(k.h, q)) return false;
      return true;
    });
  }
  function filtrerClients(items, q) {
    const words = motsRecherche(q);
    if (!words.length) return items;
    const chiffres = String(q).replace(/[\s.+()-]/g, '');
    if (/^\d{3,}$/.test(chiffres)) { const k = chiffres.length >= 9 ? chiffres.slice(-9) : chiffres.replace(/^0+/, ''); const l = items.filter(a => a.tels.some(t => t.includes(k)) || a.hay.includes(chiffres)); if (l.length) return l; }
    return items.filter(a => words.every(w => motTrouve(a.hay, a.hayC, w) || (/^\d{3,}$/.test(w) && a.tels.some(t => t.includes(w.replace(/^0+/, ''))))));
  }
  A.get('/clients', wrap(async (req, res, next) => {
    const q = req.query;
    if (q.q === undefined && q.page === undefined && !q.vue && !q.ids) return next();
    const { items, facettes } = await annuaireServeur();
    res.set('Cache-Control', 'no-store');
    /* clients « en activité » : tous, sauf les contacts importés qui n'ont encore ni demande, ni devis, ni note */
    if (q.vue === 'actifs') return res.json(items.filter(a => !a.importe || a.lie).map(a => a.c));
    if (q.ids) { const ids = new Set(String(q.ids).split(',').slice(0, 200)); return res.json(items.filter(a => ids.has(a.id)).map(a => a.c)); }
    let l = filtrerCriteres(filtrerClients(items, String(q.q || '').slice(0, 80)), q);
    if (q.vue === 'clients') l = l.filter(a => a.acheteur);
    /* tri par colonne sur toute la liste (Jean-Luc, 2026-11-26) ; cases vides toujours à la fin */
    const TRI = { nom: a => a.c.nom, societe: a => a.c.societe, contact: a => a.c.email || a.c.tel, ville: a => a.c.ville || a.c.cp, demandes: a => a.nb, activite: a => a.last, commandes: a => a.k.h.cmd, montant: a => a.k.h.ca, derniere: a => a.histo?.derniere || '' };
    if (TRI[q.tri] && !(q.tri === 'activite' && q.sens !== 'asc')) {
      const f = TRI[q.tri], sens = q.sens === 'desc' ? -1 : 1, col = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
      const vide = v => v === '' || v == null || (['demandes', 'commandes', 'montant'].includes(q.tri) && !v);
      l = [...l].sort((x, y) => { const a = f(x), b = f(y), va = vide(a), vb = vide(b); if (va || vb) return va === vb ? 0 : va ? 1 : -1; return sens * (typeof a === 'number' ? a - b : col.compare(String(a).trim(), String(b).trim())); });
    }
    if (q.filtre === 'importes') l = l.filter(a => a.importe); else if (q.filtre === 'autres') l = l.filter(a => !a.importe);
    const par = Math.min(200, Math.max(10, parseInt(q.par, 10) || 50)), page = Math.max(1, parseInt(q.page, 10) || 1);
    const joignables = { email: l.filter(a => a.k.email && !a.k.stopEmail && !a.c.nePasContacter).length, sms: l.filter(a => a.k.mobile && !a.k.stopSms && !a.c.nePasContacter).length };
    res.json({ joignables, total: l.length, tous: items.length, importes: items.filter(a => a.importe).length, acheteurs: items.filter(a => a.acheteur).length, entreprises: await ENT.nombre(), facettes, page, par, items: l.slice((page - 1) * par, page * par).map(a => ({ ...a.c, nbDemandes: a.nb, verrou: a.verrou, histo: a.histo ? { commandes: a.histo.commandes, perdues: a.histo.perdues, caHtCents: a.histo.caHtCents, derniere: a.histo.derniere } : null, fac: a.fac ? { factures: a.fac.factures, netHtCents: a.fac.netHtCents, duCents: a.fac.duCents } : null })), effacables: q.ids === undefined && q.avecIds ? l.filter(a => !a.verrou).map(a => a.id) : undefined });
  }));

  /* effacer des contacts cochés (Jean-Luc, 2026-11-24) : jamais un contact qui a une demande, un devis ou une facture ;
     chaque effacement est gardé dans _effacements/<id> pour pouvoir tout remettre */
  /* supprimer des produits cochés dans le catalogue (Jean-Luc 2026-11-25) : fiches gardées dans un lot pour « Annuler »,
     pierre tombale pour qu'elles ne reviennent jamais (redémarrage, reprises) ; retirées des incontournables de l'accueil */
  /* ordre des prestations d'une rubrique (Jean-Luc, 2026-12-04) : position 1, 2, 3… enregistrée dans ordres[rubrique] de chaque fiche */
  /* « Le client demande à être rappelé » (Jean-Luc, 2026-12-08) : demandes en attente, puis « ✔ Rappelé » */
  A.get('/actions/rappels', wrap(async (req, res) => {
    const vis = await visibles(req);
    const dv = (await store.list('devis')).map(x => x.data).filter(d => d && (d.rappels || []).some(r => !r.traiteLe) && (!vis || vis.devis.has(d.id)));
    const out = [];
    for (const d of dv) {
      const r = d.rappels.find(x => !x.traiteLe), cl = d.clientId ? await store.get('clients/' + d.clientId) : null;
      out.push({ devisId: d.id, numero: d.numero, demandeId: d.demandeId || '', clientId: d.clientId || '', nom: nomPropre(cl?.nom || d.clientNom || '') || 'Client', societe: cl?.societe || '', tel: cl?.tel || '', at: r.at, commercial: d.commercial?.nom || '', ttcCents: totaux(d).ttcCents });
    }
    res.json(out.sort((a, b) => String(a.at).localeCompare(String(b.at))));
  }));
  /* « 💬 Envoyer un SMS » du bandeau rouge (Jean-Luc, 2026-12-08) : SMS tout prêt, UN seul SMS (≤ 160 caractères GSM), modifiable */
  async function smsRappel(d, req) {
    const cl = d.clientId ? await store.get('clients/' + d.clientId) : null;
    const R = (await cat.get()).reglages, lien = await lienSms().catch(() => 'magnoliatraiteur.fr');
    const users = (await store.list('_users')).map(x => x.data).filter(Boolean);
    const moi = users.find(u => u.email && String(u.email).toLowerCase() === String(req.ctx.email || '').toLowerCase());
    const com = await commercialDuDevis(d);
    const P = (R.alertes?.personnes || []).find(x => x.nom && nomCle(x.nom) === nomCle(req.ctx.name));
    const telCom = String(moi?.portable || P?.tel || com?.tel || R.telephone || '').replace(/[^\d+]/g, '');
    const qui = String(moi?.prenom || (req.ctx.name || '').split(' ')[0] || '').trim();
    const prenom = DIF.prenomDe ? DIF.prenomDe(cl?.prenom || nomPropre(cl?.nom || d.clientNom || '')) : String(cl?.prenom || cl?.nom || '').split(' ')[0];
    const fin = `${qui ? ' ' + qui : ''}${telCom ? ' ' + telCom : ''}\n${lien}`;
    let t = `Bonjour${prenom ? ' ' + prenom : ''}, vous souhaitez un rappel pour votre devis. Je vous appelle maintenant ? Sinon, dites-moi quand.${fin}`;
    if (DIF.comptage(DIF.versGsm(t)).sms > 1) t = `Bonjour${prenom ? ' ' + prenom : ''}, je vous appelle maintenant ? Sinon, dites-moi quand.${fin}`;
    return { texte: DIF.versGsm(t), tel: cl?.tel || '', nom: nomPropre(cl?.nom || d.clientNom || '') || 'Client', lien };
  }
  A.get('/actions/rappel-sms/:id', wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    res.json(await smsRappel(d, req));
  }));
  A.post('/actions/rappel-sms/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    const p = await smsRappel(d, req);
    if (!p.tel) return res.status(400).json({ error: 'Pas de téléphone sur la fiche du client.' });
    const texte = DIF.versGsm(String(req.body?.texte || '').replace(/\r/g, '').trim()).slice(0, 600);
    if (texte.length < 5) return res.status(400).json({ error: 'Écrivez le SMS.' });
    const r = await brevo.sendSms({ to: p.tel, content: texte, tag: 'rappel-devis' });
    if (r?.error) return res.status(502).json({ error: 'SMS refusé : ' + r.error });
    const now = new Date().toISOString(), par = req.ctx.name || req.ctx.email || '';
    const frais = await store.get('devis/' + d.id);
    const i = (frais.rappels || []).findIndex(x => !x.traiteLe), rap = [...(frais.rappels || [])];
    if (i >= 0) rap[i] = { ...rap[i], sms: [...(rap[i].sms || []), { at: now, texte, par }] };
    else rap.push({ at: now, nom: p.nom, sms: [{ at: now, texte, par }], traiteLe: now, traitePar: par, smsSeul: true });
    await store.set('devis/' + d.id, { ...frais, rappels: rap });
    res.json({ ok: true, ...DIF.comptage(texte) });
  }));
  A.post('/actions/rappel-traite/:id', sameSite, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    const now = new Date().toISOString(), par = req.ctx.name || req.ctx.email || '';
    await store.set('devis/' + d.id, { ...d, rappels: (d.rappels || []).map(r => r.traiteLe ? r : { ...r, traiteLe: now, traitePar: par }) });
    res.json({ ok: true });
  }));
  A.post('/actions/ordre-rubrique', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const r = String(req.body?.rubrique || '');
    if (!/^[\w-]{1,80}$/.test(r) || !(await store.get('rubriques/' + r))) return res.status(400).json({ error: 'Rubrique inconnue.' });
    const slugs = [...new Set((Array.isArray(req.body?.slugs) ? req.body.slugs : []).map(String).filter(x => /^[\w-]{1,160}$/.test(x)))].slice(0, 2000);
    if (!slugs.length) return res.status(400).json({ error: 'Aucune prestation.' });
    const bySlug = new Map((await store.list('produits')).filter(d => d.data?.slug).map(d => [d.data.slug, d]));
    let n = 0;
    for (const [i, slug] of slugs.entries()) {
      const d = bySlug.get(slug); if (!d) continue;
      const p = d.data; if (p.rubrique !== r && !(p.autresRubriques || []).includes(r)) continue;
      await store.set('produits/' + d.id, { ...p, ordres: { ...(p.ordres || {}), [r]: i + 1 } }); n++;
    }
    cat.invalidate?.();
    audit(req.ctx, 'ordre des prestations', 'rubriques/' + r, `${n} prestation${n > 1 ? 's' : ''}`);
    res.json({ ok: true, n });
  }));
  A.post('/actions/produits/supprimer', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).filter(x => /^[A-Za-z0-9_-]{1,120}$/.test(x)))].slice(0, 5000);
    if (!ids.length) return res.status(400).json({ error: 'Aucun produit coché.' });
    const lot = 'ps_' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '_' + rid(5).replace(/[^A-Za-z0-9]/g, 'x');
    const at = new Date().toISOString(), par = req.ctx.name || req.ctx.email || '';
    const fiches = [];
    for (const id of ids) {
      const p = await store.get('produits/' + id);
      if (!p) continue;
      fiches.push({ id, data: p });
      JPROD.noter(req.ctx, id, p, null, { type: 'suppression' });
      await store.set('_produitsSupprimes/' + id, { id, at, par, lot, titre: p.titre || '' });
      produitsSupprimes.add(id);
      await store.delete('produits/' + id);
    }
    if (!fiches.length) return res.status(404).json({ error: 'Ces produits n’existent plus.' });
    await store.set('_effacementsProduits/' + lot, { id: lot, at, par, statut: 'supprimé', fiches });
    noterQr(200);
    const reg = await store.get('site/reglages');
    const inc = reg?.accueil?.incontournables;
    if (Array.isArray(inc) && inc.some(s => produitsSupprimes.has(s))) await store.set('site/reglages', { ...reg, accueil: { ...reg.accueil, incontournables: inc.filter(s => !produitsSupprimes.has(s)) } });
    cat.invalidate();
    audit(req.ctx, 'produits supprimés', '_effacementsProduits/' + lot, fiches.map(f => f.data.titre || f.id).join(', ').slice(0, 500));
    await store.flush?.();
    res.json({ ok: true, lot, supprimes: fiches.length });
  }));
  A.post('/actions/produits/supprimer/:lot/remettre', sameSite, peut('produits'), wrap(async (req, res) => {
    const lot = String(req.params.lot), doc = await store.get('_effacementsProduits/' + lot);
    if (!doc || doc.statut !== 'supprimé') return res.status(404).json({ error: 'Rien à remettre.' });
    let remis = 0;
    for (const { id, data } of doc.fiches || []) {
      produitsSupprimes.delete(id); await store.delete('_produitsSupprimes/' + id);
      if (!(await store.get('produits/' + id))) { await store.set('produits/' + id, data); remis++; }
    }
    await store.set('_effacementsProduits/' + lot, { ...doc, statut: 'remis', remisLe: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'produits remis', '_effacementsProduits/' + lot, remis + ' fiche(s)');
    await store.flush?.();
    res.json({ ok: true, remis });
  }));
  A.post('/actions/effacer-clients', sameSite, peut('effacerContacts'), json, wrap(async (req, res) => {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).filter(x => /^[A-Za-z0-9_-]{1,120}$/.test(x)))].slice(0, 100000);
    if (!ids.length) return res.status(400).json({ error: 'Aucun contact coché.' });
    const { items } = await annuaireServeur();
    const parId = new Map(items.map(a => [a.id, a]));
    const lot = 'eff_' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '_' + rid(5).replace(/[^A-Za-z0-9]/g, 'x');
    const gardes = [], effaces = [];
    for (const id of ids) {
      const a = parId.get(id);
      if (!a) continue;
      if (a.verrou) { gardes.push(a.c.nom || a.c.email || id); continue; }
      const c = await store.get('clients/' + id);
      if (!c) continue;
      await store.set('_effacements/' + lot + '/' + id, { id, data: c });
      await store.delete('clients/' + id);
      if (c.email) { const k = '_clientemail/' + sha(String(c.email).toLowerCase()); const ix = await store.get(k); if (ix?.id === id) await store.delete(k); }
      effaces.push(id);
    }
    if (effaces.length) {
      await store.set('_effacements/' + lot, { id: lot, at: new Date().toISOString(), par: req.ctx.name || req.ctx.email || '', nb: effaces.length, statut: 'effacé' });
      audit(req.ctx, 'contacts effacés', '_effacements/' + lot, `${effaces.length} contact(s)`);
      await store.flush?.();
    }
    res.json({ ok: true, lot: effaces.length ? lot : null, effaces: effaces.length, gardes: gardes.length, exemplesGardes: gardes.slice(0, 5) });
  }));
  A.post('/actions/effacer-clients/:lot/remettre', sameSite, peut('effacerContacts'), wrap(async (req, res) => {
    const lot = String(req.params.lot);
    const doc = await store.get('_effacements/' + lot);
    if (!doc || doc.statut !== 'effacé') return res.status(404).json({ error: 'Rien à remettre.' });
    let remis = 0;
    for (const { id, data } of await store.list('_effacements/' + lot)) {
      const cid = data?.id || id;
      if (data?.data && !(await store.get('clients/' + cid))) {
        await store.set('clients/' + cid, data.data);
        if (data.data.email) { const k = '_clientemail/' + sha(String(data.data.email).toLowerCase()); if (!(await store.get(k))) await store.set(k, { id: cid }); }
        remis++;
      }
      await store.delete('_effacements/' + lot + '/' + id);
    }
    await store.set('_effacements/' + lot, { ...doc, statut: 'remis', remisLe: new Date().toISOString() });
    audit(req.ctx, 'contacts remis', '_effacements/' + lot, `${remis} contact(s)`);
    await store.flush?.();
    res.json({ ok: true, remis });
  }));
  A.get('/actions/effacer-clients/historique', wrap(async (req, res) => {
    res.json((await store.list('_effacements')).map(d => d.data).filter(d => d?.statut).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10));
  }));

  /* ---------- source des demandes de devis (server/sources.js) ---------- */
  const SOURCES = SRC.creerSources({ store });
  /* un client = une seule relance par étape (Jean-Luc, 2026-12-24) : pour chaque devis en attente, sa demande, sa fiche client et
     l'avancée des relances du CLIENT (même e-mail, toutes demandes confondues). Même calcul pour l'envoi et pour la frise. */
  async function contexteRelances(devis, demById, { bySlug, now }) {
    const RD = require('./relances-devis-auto'), fiches = new Map();
    const utiles = devis.filter(d => d && d.id && (d.statut === 'envoye' || (d.relances || []).length));
    await Promise.all([...new Set(utiles.map(d => d.clientId).filter(Boolean))].map(async id => fiches.set(id, await store.get('clients/' + id))));
    /* e-mails reçus du client lui-même (boîte partagée) : s'il a répondu, plus de relance « sans nouvelles de votre part » */
    const ecrits = new Map();
    for (const { data: t } of await store.list('tickets')) for (const m of t?.messages || []) if (m?.sens === 'entrant' && m.de?.email) { const k = String(m.de.email).trim().toLowerCase(), q = Date.parse(m.at || m.recuLe || '') || 0; if (q > (ecrits.get(k) || 0)) ecrits.set(k, q); }
    const L = utiles.map(d => { const client = fiches.get(d.clientId) || null; return { d, dem: d.demandeId ? demById.get(d.demandeId) || null : null, client, clientEcrit: ecrits.get(String(client?.email || '').trim().toLowerCase()) || 0 }; });
    /* passage à la règle « sans commercial, la relance part quand même » (2026-12-24) : les devis déjà arrêtés par une action de
       l'équipe à ce moment-là sont notés UNE fois et retenus, pour ne pas envoyer d'un coup des relances en retard */
    let ret = await store.get('_relancesDevis/retenus');
    if (!ret) {
      const cas = L.filter(x => x.d.statut === 'envoye' && !RD.nomCommercial(x.d, x.dem) && !RD.blocage(x.d, { ...x, bySlug, now }) && now - RD.depart(x.d) <= 30 * 864e5
        && RD.actionApresEnvoi(x.d, x.dem ? { ...x.dem, commercial: 'équipe' } : null, x.client) && x.dem);
      ret = { at: new Date(now).toISOString(), ids: cas.map(x => x.d.id), liste: cas.map(x => ({ numero: x.d.numero, nom: x.client?.nom || x.d.clientNom || '', envoyeLe: x.d.envoyeLe || '', date: x.d.evenement?.date || '' })) };
      await store.set('_relancesDevis/retenus', ret);
    }
    const retenus = new Set(ret.ids || []);
    for (const x of L) if (retenus.has(x.d.id)) x.retenu = true;
    const G = RD.groupes(L, { bySlug, now });
    return new Map(L.map(x => [x.d.id, { ...x, groupe: G.get(x.d.id) }]));
  }
  /* demandes et devis : `canalAuto` = la source qui s'applique (la leur, sinon celle de la demande, sinon celle du client) */
  async function avecCanal(coll, docs) {
    if (coll !== 'demandes' && coll !== 'devis') return docs;
    const { canaux } = await annuaireServeur();
    const demById = coll === 'devis' ? new Map((await store.list('demandes')).map(x => [x.data?.id || x.id, { ...x.data, id: x.data?.id || x.id }])) : null;
    const prov = d => d ? (d.provenance || SRC.provenance(d.visite)) : '';
    /* pastille T / L / T + L (Jean-Luc, 2026-12-15) : recalculée à chaque lecture, anciens devis compris */
    const cT = await cat.get(), trouverT = slug => cT.bySlug.get(slug);
    const tlDe = d => SECTIONS.typeDevis(coll === 'devis' ? d : { lignes: (d.lignes || []).map(l => ({ ...l, produit: l.slug, designation: l.titre })), evenement: d.evenement }, trouverT, cT.lieux);
    /* demande de lieu 1001 Salles / ABC Salles : toujours « L », jamais « T », même avec le devis traiteur indicatif joint (Jean-Luc 2026-12-16) */
    /* lieux en haut des cartes d'opportunités (Jean-Luc, 2026-12-17) : « Lieu choisi par le client » (demandes) et lieux de chaque devis (« Lieu envoyé ») */
    const trouverL = nom => require('./boite-mail').trouverLieu(cT.lieux, nom);
    const dvParDem = new Map();
    if (coll === 'demandes') for (const { data: v } of await store.list('devis')) if (v?.demandeId) { if (!dvParDem.has(v.demandeId)) dvParDem.set(v.demandeId, []); dvParDem.get(v.demandeId).push(v); }
    const lieuxDe = d => { try { return coll === 'demandes' ? { lieuxChoisis: LOPP.lieuxChoisis(d, dvParDem.get(d.id) || [], cT.lieux || [], trouverL) } : { lieuxNoms: views.lieuxDuDevis(cT, d).map(l => l.nom) }; } catch { return {}; } };
    /* frise des opportunités (Jean-Luc, 2026-12-23) : relances à venir de chaque devis envoyé (date réelle ou raison de l'arrêt) */
    const plans = new Map();
    if (coll === 'devis') {
      const RD = require('./relances-devis-auto'), actif = ((await store.get('_relancesDevis/reglages')) || {}).actif !== false;
      const cible = docs.filter(d => d.statut === 'envoye');
      if (cible.length) {
        const contexte = await contexteRelances((await store.list('devis')).map(x => x.data), demById, { bySlug: cT.bySlug, now: Date.now() });
        for (const d of cible) plans.set(d.id, RD.planRelances(d, { ...contexte.get(d.id), bySlug: cT.bySlug, feries: DIF.feries, actif }));
      }
    }
    return docs.map(d => { const canalAuto = coll === 'demandes' ? SRC.canalDemande(d, canaux.get(d.clientId)) : SRC.canalDevis(d, d.demandeId ? demById.get(d.demandeId) : null, canaux.get(d.clientId));
      /* coordonnées du client pour la recherche de la liste des devis (Jean-Luc 2026-12-21 : nom, téléphone, e-mail, société…) */
      const cliDe = () => { if (coll !== 'devis') return {}; const c = canaux.get(d.clientId) || {}, dm = d.demandeId ? demById.get(d.demandeId) : null, ct = dm?.contact || {};
        const un = L => [...new Set(L.map(x => String(x || '').trim()).filter(Boolean))].join(' · ');
        return { cli: { tel: un([c.tel, c.telAutre, ct.tel]), email: un([c.email, ct.email]), societe: c.societe || ct.societe || '', ville: [c.cp, c.ville].filter(Boolean).join(' '), nom: c.nom || ct.nom || '' } }; };
      return { ...d, ...lieuxDe(d), ...cliDe(), ...(plans.has(d.id) ? { relancesPlan: plans.get(d.id) } : {}), tl: DSEP.portailLieu(canalAuto) ? 'L' : tlDe(d), canalAuto,
        provenance: coll === 'demandes' ? prov(d) : prov(d.demandeId ? demById.get(d.demandeId) : null) }; });
  }
  A.get('/sources', wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ sources: await SOURCES.liste() });
  }));
  /* retirer une source de la liste déroulante : les fiches qui l'ont déjà la gardent */
  A.post('/sources/retirer', sameSite, json, wrap(async (req, res) => {
    const nom = SRC.propre(req.body?.nom);
    if (nom.toLowerCase() === 'site') return res.status(400).json({ error: '« Site » est posé automatiquement sur les demandes du site : il reste dans la liste.' });
    const sources = await SOURCES.retirer(nom);
    audit(req.ctx, 'source retirée', '_sources/liste', nom);
    res.json({ ok: true, sources });
  }));
  A.post('/sources', sameSite, json, wrap(async (req, res) => {
    const r = await SOURCES.ajouter(req.body?.nom);
    audit(req.ctx, 'source ajoutée', '_sources/liste', r.nom);
    res.json({ ok: true, nom: r.nom, sources: r.liste });
  }));

  /* ---------- Offre promo (Jean-Luc, 2026-11-29) : CRM > Offre promo, server/promos.js ---------- */
  const infosPromo = (p, c) => {
    const L = PROMOS.produitsConcernes(p, c);
    const sousCout = p.type === 'pct' ? L.filter(x => x.prixCents != null && x.coutCents > 0 && Math.round(x.prixCents * (1 - p.valeur / 100)) < x.coutCents).map(x => titreTexte(x.titre)) : [];
    return { ...PROMOS.textes(p, c), lien: PROMOS.lien(p, c), photoAuto: PROMOS.photoDe(p, L, c), nbProduits: L.length, exemples: L.slice(0, 6).map(x => ({ titre: titreTexte(x.titre), photo: x.photos?.[0]?.src || '', prixCents: x.prixCents, promoCents: x.prixCents == null || p.type !== 'pct' ? null : Math.round(x.prixCents * (1 - p.valeur / 100)) })), sousCout, dateFin: PROMOS.dateLongue(p.fin), dateDebut: PROMOS.dateLongue(p.debut) };
  };
  A.get('/promos', wrap(async (req, res) => {
    const c = await cat.get();
    const usage = {};
    for (const { data: d } of await store.list('demandes')) {
      const vus = new Set();
      for (const l of d?.lignes || []) if (l.promo?.id) { const u = usage[l.promo.id] = usage[l.promo.id] || { demandes: 0, remiseCents: 0 }; u.remiseCents += l.promo.remiseCents || 0; vus.add(l.promo.id); }
      for (const m of d?.promoMontants || []) { const u = usage[m.id] = usage[m.id] || { demandes: 0, remiseCents: 0 }; u.remiseCents += m.cents || 0; vus.add(m.id); }
      for (const id of vus) usage[id].demandes++;
    }
    const promos = (await store.list('promos')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.creeLe || '').localeCompare(String(a.creeLe || '')))
      .map(p => ({ ...p, etat: PROMOS.etat(p), infos: infosPromo(p, c), usage: usage[p.id] || { demandes: 0, remiseCents: 0 } }));
    const rubriques = c.rubriques.filter(r => r.slug !== 'lieux').map(r => ({ slug: r.slug, nom: r.nom, nb: (c.byRub.get(r.slug) || []).length, masque: r.statut === 'masque' }));
    const specialites = PROMOS.specialites(c).map(x => ({ ...x, nb: c.produits.filter(p => p.statut !== 'masque' && (p.sous === x.slug || (p.autresSous || []).includes(x.slug))).length }));
    const produits = c.produits.filter(p => p.statut !== 'masque').map(p => ({ slug: p.slug, titre: titreTexte(p.titre), rubrique: c.rubriques.find(r => r.slug === p.rubrique)?.nom || '', prixCents: p.prixCents ?? null, photo: p.photos?.[0]?.src || '' }));
    res.set('Cache-Control', 'no-store').json({ promos, rubriques, specialites, produits, aujourdhui: PROMOS.jourParis() });
  }));
  /* aperçu d'une offre pas encore enregistrée (textes du pop-up, nombre de prestations, prix sous le coût) */
  A.post('/promos/apercu', sameSite, json, wrap(async (req, res) => {
    const c = await cat.get(), p = { id: 'apercu', ...PROMOS.normaliser(req.body || {}) };
    res.json({ ...infosPromo(p, c), erreurs: PROMOS.erreurs(p) });
  }));
  A.post('/promos', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const b = req.body || {};
    const id = /^pr_[\w-]{4,20}$/.test(String(b.id || '')) ? b.id : 'pr_' + rid(8);
    const avant = (await store.get('promos/' + id)) || { id, creeLe: new Date().toISOString(), creePar: req.ctx.name };
    const p = { ...PROMOS.normaliser(b, avant), id, majLe: new Date().toISOString(), majPar: req.ctx.name };
    if (!p.nom) p.nom = PROMOS.textes(p, await cat.get()).titre;
    if (p.statut === 'active') { const e = PROMOS.erreurs(p); if (e.length) return res.status(400).json({ error: e.join(' ') }); }
    await store.set('promos/' + id, p);
    cat.invalidate(); audit(req.ctx, avant.majLe ? 'offre promo modifiée' : 'offre promo créée', 'promos/' + id, p.nom);
    res.json({ ok: true, id });
  }));
  A.post('/promos/:id/supprimer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const p = await store.get('promos/' + req.params.id);
    if (!p) return res.status(404).json({ error: 'Offre introuvable.' });
    await store.delete('promos/' + req.params.id);
    cat.invalidate(); audit(req.ctx, 'offre promo supprimée', 'promos/' + req.params.id, p.nom);
    res.json({ ok: true });
  }));

  /* ---------- blog « Nos événements en reportage » (Jean-Luc, 2026-11-27) : l'IA rédige, l'équipe relit puis publie ---------- */
  const articlesBlog = async () => (await store.list('blog')).map(d => ({ id: d.id, ...d.data, _maj: d.updatedAt }));
  async function etatBlog(now = Date.now()) {
    const [articles, R, r] = await Promise.all([articlesBlog(), store.get('site/reglages'), store.get('_blog/rappel')]);
    return BLOG.etatRappel({ articles, dernierRappel: r?.at, R: R || {}, now });
  }
  async function slugBlogLibre(slug, id) {
    const pris = new Set((await articlesBlog()).filter(a => a.id !== id).map(a => a.slug));
    let s = slug || 'reportage', k = 2; while (pris.has(s)) s = `${slug}-${k++}`; return s;
  }
  /* qui a fait le reportage : prénom NOM + portable (back-office seulement, jamais sur le site) */
  const comptesBlog = async () => (await store.list('_users')).map(d => d.data).filter(u => u && !u.stockSeul).map(u => ({ nom: u.prenom || u.nomFamille ? [u.prenom, u.nomFamille].filter(Boolean).join(' ') : u.name || '', tel: u.portable || '' }));
  const auteurBlog = async (a, comptes) => BLOG.auteurDe(a, { reportage: a.reportageId ? await store.get('photoPresta/' + a.reportageId) : null, comptes });
  A.get('/blog', peut('admin'), wrap(async (req, res) => {
    const l = (await articlesBlog()).sort(BLOG.parDate);
    /* qui a fait le reportage : prénom NOM + portable (back-office seulement, jamais sur le site) */
    const comptes = await comptesBlog();
    for (const a of l) a.auteur = await auteurBlog(a, comptes);
    const R = (await store.get('site/reglages')) || {};
    res.set('Cache-Control', 'no-store').json({ articles: l, rappel: await etatBlog(), reglages: { ...BLOG.reglagesRappel(R), tel: R.blog?.rappel?.tel || '', email: R.blog?.rappel?.email || '', alertesSms: R.alertes?.sms || '', alertesEmails: R.alertes?.emails || '' }, types: BLOG.TYPES, specialites: [...((await store.get('rubriques/saveurs-du-monde'))?.sous || []).filter(x => x.statut !== 'masque').map(x => ({ slug: x.slug, nom: x.nom })), ...(r => r ? [{ slug: r.slug, nom: r.nom }] : [])(await store.get('rubriques/cocktails-buffets'))], ia: ia.actif, equipe: comptes.filter(c => c.nom) });
  }));
  A.get('/blog/etat', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await etatBlog())));
  A.put('/blog/reglages', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const R = (await store.get('site/reglages')) || {};
    const b = req.body || {};
    const rappel = { actif: b.actif !== false, jours: Math.min(30, Math.max(1, parseInt(b.jours, 10) || 3)), heure: Math.min(20, Math.max(7, parseInt(b.heure, 10) || 9)), tel: String(b.tel || '').slice(0, 200), email: String(b.email || '').slice(0, 300) };
    await store.set('site/reglages', { ...R, blog: { ...(R.blog || {}), rappel } });
    cat.invalidate();
    audit(req.ctx, 'réglages', 'site/reglages', 'rappel du blog');
    res.json({ ok: true, rappel: await etatBlog() });
  }));
  A.get('/blog/:id', peut('admin'), wrap(async (req, res) => {
    const a = await store.get('blog/' + req.params.id);
    if (!a) return res.status(404).json({ error: 'Reportage introuvable.' });
    res.set('Cache-Control', 'no-store').json({ id: req.params.id, ...a, auteur: await auteurBlog(a, await comptesBlog()) });
  }));
  async function enregistrerArticle(id, body, ctx) {
    const before = id ? await store.get('blog/' + id) : null;
    const a = BLOG.nettoyerArticle(body, before);
    if (!id) id = 'b_' + rid(8).replace(/[^A-Za-z0-9]/g, 'x');
    if (!before || before.statut !== 'publie') a.slug = await slugBlogLibre(BLOG.nettoyerArticle({ ...body, slug: '' }).slug, id); /* tant que l'article n'est pas publié, son adresse suit son titre */
    else a.slug = before.slug;
    const data = { ...a, id, createdAt: before?.createdAt || new Date().toISOString(), creePar: before?.creePar || ctx.name || '', majPar: ctx.name || before?.majPar || '', ...(before?.auteurPhotos ? { auteurPhotos: before.auteurPhotos } : {}), ...(before?.auteurJournal ? { auteurJournal: before.auteurJournal } : {}), publiePar: a.statut === 'publie' ? (before?.statut === 'publie' && before?.publiePar ? before.publiePar : ctx.name || '') : (before?.publiePar || ''), ia: body.ia || before?.ia || null, updatedAt: new Date().toISOString() };
    await store.set('blog/' + id, data);
    cat.invalidate();
    return data;
  }
  A.post('/blog', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const a = await enregistrerArticle(null, { ...(req.body || {}), statut: 'brouillon' }, req.ctx);
    audit(req.ctx, 'création', 'blog/' + a.id, a.titre || 'reportage');
    res.json({ ok: true, id: a.id, article: a });
  }));
  A.put('/blog/:id', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const before = await store.get('blog/' + req.params.id);
    if (!before) return res.status(404).json({ error: 'Reportage introuvable.' });
    const body = { ...(req.body || {}) };
    if (body.statut === 'publie') {
      const b2 = BLOG.nettoyerArticle(body, before);
      if (!b2.titre || !b2.sections.length || !b2.photos.length) return res.status(400).json({ error: 'Pour publier, il faut au moins un titre, un texte et une photo.' });
    }
    const a = await enregistrerArticle(req.params.id, body, req.ctx);
    audit(req.ctx, before.statut !== a.statut ? (a.statut === 'publie' ? 'publication' : 'dépublication') : 'modification', 'blog/' + a.id, a.titre);
    res.json({ ok: true, id: a.id, article: a });
  }));
  A.delete('/blog/:id', sameSite, peut('admin'), wrap(async (req, res) => {
    const before = await store.get('blog/' + req.params.id);
    if (before) await store.set('_corbeille/blog-' + req.params.id + '-' + Date.now(), { path: 'blog/' + req.params.id, data: before, par: req.ctx.name, at: new Date().toISOString() });
    await store.delete('blog/' + req.params.id);
    cat.invalidate();
    audit(req.ctx, 'suppression (corbeille)', 'blog/' + req.params.id, before?.titre || '');
    res.json({ ok: true });
  }));
  /* l'IA rédige (ou réécrit avec une consigne) : photos réduites par le navigateur, envoyées en JPEG pour qu'elle les voie */
  const jsonIaBlog = express.json({ limit: '25mb' });
  A.post('/ia/blog', sameSite, jsonIaBlog, peut('admin'), wrap(async (req, res) => {
    if (!ia.actif) return res.status(503).json({ error: 'L’IA n’est pas branchée (clé ANTHROPIC_API_KEY manquante).' });
    const b = req.body || {};
    const before = b.id ? await store.get('blog/' + b.id) : null;
    if (b.id && !before) return res.status(404).json({ error: 'Reportage introuvable.' });
    const base = BLOG.nettoyerArticle({ ...(before || {}), ...b }, before);
    if (!before && base.notes.length < 15) return res.status(400).json({ error: 'Écrivez quelques lignes sur l’événement (client, lieu, invités, ce qui a été servi…).' });
    const images = (Array.isArray(b.images) ? b.images : []).slice(0, 20).map(x => String(x || '').replace(/^data:image\/\w+;base64,/, '')).filter(x => x && x.length < 2.5e6 && /^[A-Za-z0-9+/=]+$/.test(x));
    const c = await cat.get();
    const slugsValides = new Set(c.produits.filter(p => p.statut !== 'masque').map(p => p.slug));
    const prompt = BLOG.promptArticle({ ...base, photos: base.photos, catalogue: BLOG.catalogueBlog(c), consigne: b.consigne || '', actuel: before && b.consigne ? { ...before, ...base } : null, aujourdhui: new Date().toLocaleDateString('fr-FR', { dateStyle: 'full', timeZone: 'Europe/Paris' }) });
    let rep;
    try { rep = IA.json(await ia.demander(prompt, { effort: 'medium', maxTokens: 8000, images })); }
    catch (e) { return res.status(502).json({ error: e.texte || (e.code === 'refused' ? 'L’IA a refusé ce texte.' : 'L’IA n’a pas répondu correctement. Réessayez.'), code: e.code || 'ai_failed' }); }
    const prop = BLOG.articleDepuisIa(rep, { photos: base.photos, slugsValides, notes: base.notes + ' ' + (base.citation?.texte || '') });
    const merged = { ...base };
    for (const [k, v] of Object.entries(prop)) if (v !== undefined && v !== null && v !== '') merged[k] = v;
    merged.citation = prop.citation; merged.produits = prop.produits.length ? prop.produits : base.produits;
    merged.statut = before?.statut || 'brouillon';
    merged.ia = { at: new Date().toISOString(), par: req.ctx.name || '', consigne: b.consigne ? String(b.consigne).slice(0, 500) : '' };
    const a = await enregistrerArticle(before ? b.id : null, merged, req.ctx);
    audit(req.ctx, before ? 'réécriture IA' : 'rédaction IA', 'blog/' + a.id, a.titre);
    res.json({ ok: true, id: a.id, article: a });
  }));
  /* rappel tous les N jours (3 par défaut), de l'heure choisie à 20 h, heure de Paris : SMS + e-mail */
  async function rappelBlog(now = Date.now(), { force = false, essai = false } = {}) {
    const R = (await cat.get()).reglages;
    const e = await etatBlog(now);
    if (!essai && !force && (!e.actif || !e.aFaire)) return null;
    const h = BLOG.heureParis(now);
    if (!essai && !force && (h < e.heure || h >= 20)) return null;
    const m = BLOG.messageRappel(SITE, e.jours);
    const tels = String(R.blog?.rappel?.tel || R.alertes?.sms || '').split(/[,;]+/).map(x => x.trim()).filter(Boolean);
    const mails = String(R.blog?.rappel?.email || R.alertes?.emails || env.ALERT_EMAILS || '').split(/[,;\s]+/).filter(isEmail);
    for (const t of tels) await brevo.sendSms({ to: t, content: m.sms });
    for (const x of mails) await brevo.sendEmail({ signature: false, to: x, subject: m.sujet, html: m.html, text: m.html.replace(/<[^>]+>/g, ' ') });
    if (!essai) await store.set('_blog/rappel', { at: new Date(now).toISOString(), sms: tels.length, emails: mails.length });
    log.log?.(`[rappel blog] ${tels.length} SMS, ${mails.length} e-mail(s)${essai ? ' (essai)' : ''}`);
    return { sms: tels.length, emails: mails.length };
  }
  app.locals.rappelBlog = rappelBlog;
  A.post('/blog/rappel-essai', sameSite, peut('admin'), wrap(async (req, res) => {
    const r = await rappelBlog(Date.now(), { essai: true });
    if (!r.sms && !r.emails) return res.status(400).json({ error: 'Aucun numéro ni e-mail : remplissez les cases du rappel (ou les alertes de l’équipe).' });
    res.json({ ok: true, ...r });
  }));

  A.get('/:coll', wrap(async (req, res, next) => {
    if (!COLLECTIONS.includes(req.params.coll)) return next();
    const vis = OPP.includes(req.params.coll) ? await visibles(req) : null;
    const docs = (await store.list(req.params.coll)).map(d => ({ id: d.id, ...d.data, _maj: d.updatedAt })).filter(d => !vis || vis[req.params.coll].has(d.id));
    res.set('Cache-Control', 'no-store').json(await avecCanal(req.params.coll, docs));
  }));
  A.get('/:coll/:id', wrap(async (req, res, next) => {
    if (!COLLECTIONS.includes(req.params.coll)) return next();
    const d = await store.get(req.params.coll + '/' + req.params.id);
    if (!d || !(await voitDoc(req, req.params.coll, req.params.id))) return res.status(404).json({ error: 'Introuvable.' });
    res.set('Cache-Control', 'no-store').json((await avecCanal(req.params.coll, [{ id: req.params.id, ...d }]))[0]);
  }));
  /* plateaux de « Gestion des plateaux » (prix d'achat repris sur les lignes de devis qui n'en ont pas, Jean-Luc 2026-12-18) */
  const plateauxAchat = async () => (await store.get('metro/plateaux').catch(() => null))?.plateaux || [];
  /* tous les montants « prix… » et « cout… » d'une fiche (variantes comprises) : sans le droit « Modifier les prix », ils ne doivent pas bouger */
  const empreintePrix = o => { const out = []; const walk = (x, ch) => { if (Array.isArray(x)) x.forEach((y, i) => walk(y, ch + '.' + i)); else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (/prix|cout/i.test(k) && (v == null || typeof v !== 'object')) { if (v != null && v !== '') out.push(ch + '.' + k + '=' + v); } else walk(v, ch + '.' + k); } }; walk(o, ''); return out.sort().join('|'); };
  A.put('/:coll/:id', sameSite, json, wrap(async (req, res, next) => {
    const { coll, id } = req.params;
    if (!COLLECTIONS.includes(coll) || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return next();
    if (coll === 'produits' && produitsSupprimes.has(id)) return res.status(410).json({ error: 'Ce produit a été supprimé du catalogue. Rechargez la page.' });
    const before = await store.get(coll + '/' + id);
    if (before && !(await voitDoc(req, coll, id))) return res.status(404).json({ error: 'Introuvable : ce dossier est suivi par un autre commercial.' });
    let data = { ...(req.body || {}) };
    delete data._maj; delete data.canalAuto; if (coll === 'devis') { delete data.cli; delete data.relancesPlan; }
    if ('canal' in data) data.canal = SRC.propre(data.canal);
    if (coll === 'produits' && before && !req.ctx.droits.prix && empreintePrix(data) !== empreintePrix(before)) return refus(res, 'prix');
    if (coll === 'devis') {
      if (before && before.statut === 'accepte' && !req.ctx.droits.devisSignes) return res.status(403).json({ error: 'Ce devis est signé : il faut le droit « Modifier un devis signé » pour le changer.' });
      const cDev = await cat.get();
      if (Array.isArray(data.lignes)) data.lignes = marquerPersonnel(data.lignes, { ...cDev, plateaux: await plateauxAchat() }); /* prix d'achat manquants repris des fiches et des plateaux (2026-12-18) */
      if (Array.isArray(data.lignes) && !req.ctx.droits.admin) { /* livraison et personnel : seul un administrateur change leur prix ou les offre */
        const v = verrouLivraison(before, data.lignes, cDev.reglages?.tarifs || {});
        if (v.erreur) return res.status(403).json({ error: v.erreur });
        data.lignes = verrouPersonnel(before, v.lignes, cDev, cDev.reglages?.tarifs || {});
      }
      if (Array.isArray(data.lignes)) data.tl = SECTIONS.typeDevis(data, slug => cDev.bySlug.get(slug), cDev.lieux); /* T / L / T + L, recalculé à chaque enregistrement */
      const err = controleMarge(data);
      if (err.length) return res.status(400).json({ error: 'Marge négative bloquée : ' + err.join(' ') });
      data.token = before?.token || data.token;
      if (before) { if (before.modele) data.modele = true; else delete data.modele; } /* ⭐ Modèle : changé seulement par son bouton (un devis ouvert avant ne l'efface pas) */
      if (data.photosDevis) { const DP = require('./devis-photos'), P = data.photosDevis; const ajouts = [...new Set((Array.isArray(P.ajouts) ? P.ajouts : []).map(x => s(x, 600)).filter(DP.bonne))].slice(0, 30); data.photosDevis = P.masque ? { masque: true } : { choix: (Array.isArray(P.choix) ? P.choix : []).map(x => s(x, 600)).filter(DP.bonne).slice(0, 3) }; if (ajouts.length) data.photosDevis.ajouts = ajouts; if (!data.photosDevis.masque && !data.photosDevis.choix.length && !ajouts.length) delete data.photosDevis; } /* + photos téléchargées pour ce devis (ajouts, 2026-12-08) */ /* photos sous le devis (2026-12-02) */
      if (before?.envois) data.envois = before.envois; /* envois (et leurs copies figées) : écrits seulement à l'envoi, jamais par un onglet resté ouvert */
      if (before?.cleEquipe) data.cleEquipe = before.cleEquipe; else delete data.cleEquipe; /* « 👥 Envoyer à une autre personne » : posés seulement par son bouton */
      if (before?.partages) data.partages = before.partages; else delete data.partages;
      if (before?.choixFormules) data.choixFormules = before.choixFormules; else delete data.choixFormules; /* choix cochés par le client ou le commercial : changés seulement par /devis/:id/choix */
      if (before?.commentaires) data.commentaires = before.commentaires; /* écrits par le client : jamais effacés par un enregistrement du back-office */
      if (before?.offreTraiteur) data.offreTraiteur = before.offreTraiteur; else delete data.offreTraiteur; /* « Besoin d'un traiteur ? −10 % » : posé par la boîte mail */
      if (before?.similaires) data.similaires = before.similaires; else delete data.similaires; /* « Ces lieux pourraient aussi vous plaire » : posés par la boîte mail (1001/ABC Salles) */
      for (const k of ['complementaire', 'devisPrincipal', 'complements']) if (before?.[k]) data[k] = before[k]; else delete data[k]; /* petites péniches en complément : posé à la création par l'IA */
      if (before?.demandeId && !data.demandeId) data.demandeId = before.demandeId; /* opportunité reliée après coup (Rappelez-moi) : un onglet ouvert avant ne la détache pas */
      if (before?.rappels) data.rappels = before.rappels; else delete data.rappels; /* « Rappelez-moi » : changé seulement par le client et par « ✔ Rappelé » */
    }
    /* « Clôturer » / « Annuler » (2026-12-23) : posés seulement par leurs boutons, retirés dès qu'on change d'étape */
    if (coll === 'demandes') for (const k of ['annulee', 'cloture']) { if (before?.[k] && (!data.statut || data.statut === before.statut)) data[k] = before[k]; else delete data[k]; }
    if (coll === 'demandes' && before?.annulee && !data.annulee) await FIN_OPP.rouvrirFactures(id);
    if (coll === 'demandes') { if (before?.archive) data.archive = before.archive; else delete data.archive; if (before?.archiveDateNon) data.archiveDateNon = true; } /* « 📦 Archiver » : changé seulement par son bouton */
    if (coll === 'demandes' && before && data.statut && data.statut !== before.statut) data.historique = [...(before.historique || []), { at: new Date().toISOString(), statut: data.statut, par: req.ctx.name || req.ctx.email, ...(data.statut === 'refuse' && data.motifRefus ? { motif: s(data.motifRefus, 120) } : {}) }];
    /* le client change d'avis après son accord (Jean-Luc, 2026-12-08) : « Refusé » avec une raison annule aussi le devis signé ;
       « ↺ Réactiver la fiche » le remet comme avant */
    if (coll === 'demandes' && before && data.statut !== before.statut && (data.statut === 'refuse' || before.statut === 'refuse')) {
      const at = new Date().toISOString(), par = req.ctx.name || req.ctx.email;
      for (const v of (await store.list('devis')).map(x => x.data).filter(v => v && v.demandeId === id)) {
        if (data.statut === 'refuse' && ['accord', 'reserve', 'termine'].includes(before.statut) && ['accepte', 'envoye'].includes(v.statut))
          await store.set('devis/' + v.id, { ...v, statut: 'refuse', annulation: { at, par, motif: s(data.motifRefus || '', 120), ancien: v.statut } });
        else if (before.statut === 'refuse' && v.statut === 'refuse' && v.annulation?.ancien) { const { annulation, ...w } = v; await store.set('devis/' + v.id, { ...w, statut: annulation.ancien }); }
      }
    }
    if (coll === 'demandes' && before) {
      if (before.priseEnCharge && !data.priseEnCharge) data.priseEnCharge = before.priseEnCharge;
      const bouge = (data.statut && data.statut !== before.statut) || (data.commercial || '') !== (before.commercial || '') || (data.notes || '') !== (before.notes || '') || (data.relancesNotees || []).length !== (before.relancesNotees || []).length;
      if (bouge) data = priseDe(data, data.commercial && data.commercial !== before.commercial ? data.commercial : (req.ctx.name || req.ctx.email), data.commercial !== before.commercial ? 'attribution' : 'suivi');
    }
    /* stock des plateaux (2026-12-05) : une fiche ouverte avant une commande ne remet pas l'ancien stock ; seul un stock tapé le change */
    if (coll === 'produits') {
      if (data.stockSaisi === true) { data.stock = SPL.normStock(data.stock); data.stockMajLe = new Date().toISOString(); }
      else if (before) { if ('stock' in before) data.stock = before.stock; else delete data.stock; if (before.stockMajLe) data.stockMajLe = before.stockMajLe; }
      delete data.stockSaisi;
    }
    if (coll === 'produits' && !data.slug) data.slug = id;
    if (coll === 'rubriques' && before && 'groupesLieux' in before) data.groupesLieux = before.groupesLieux; /* regroupements des lieux : changés seulement par leur bouton (POST /lieux-groupes) */
    /* prix ou contenu changé : les chiffres recopiés dans les textes de la fiche suivent (Jean-Luc, 2026-12-05) */
    let textesMaj = false;
    if (coll === 'produits' && before) { const d2 = require('./chiffres-textes').suivreChiffres(data, before); textesMaj = d2 !== data && JSON.stringify(d2) !== JSON.stringify(data); data = d2; }
    if (coll === 'produits' || coll === 'rubriques') {
      /* cases Google : un texte tapé est gardé ; une case vide est remplie ; un produit renommé reçoit des textes à son nouveau nom */
      const garder = (o, b) => { if (o && !o.seoAuto && b?.seoAuto) o.seoAuto = b.seoAuto; if (o?.seoAuto && b && espacesSeo(b.titre || b.nom) !== espacesSeo(o.titre || o.nom)) { for (const [c, k] of [['seoTitre', 'titre'], ['seoDescription', 'description']]) if (k in o.seoAuto && o[c] === o.seoAuto[k]) o[c] = ''; o.seoAuto = { ...o.seoAuto, ia: false, essais: 0 }; } };
      garder(data, before);
      if (coll === 'rubriques') for (const x of Array.isArray(data.sous) ? data.sous : []) garder(x, (before?.sous || []).find(y => y.slug === x.slug));
      if (coll === 'produits') SEO.remplirProduit(data); else SEO.remplirRubrique(data);
    }
    /* fiche ouverte avant que l'IA écrive la description sous la photo : on ne l'efface pas en enregistrant */
    if (coll === 'produits' && before?.sousPhotoAuto?.texte && !data.sousPhotoAuto?.texte && sousPhotoVide(data)) { data.sousPhoto = before.sousPhoto; data.sousPhotoAuto = before.sousPhotoAuto; }
    if (coll === 'clients') nomsClient(data, before);
    if (coll === 'clients' && 'naissance' in data) data.naissance = dateNaissance(data.naissance);
    if (coll === 'clients') ficheClientNette(data, before);
    if (coll === 'clients') { /* caution du compte : jamais perdue par une fiche ouverte avant ; montant en centimes */
      if (data.compte && typeof data.compte === 'object') { const cc = Math.max(0, Math.round(+data.compte.cautionCents || 0)); data.compte = { ...(before?.compte || {}), ...data.compte, cautionCents: cc, cheque: String(data.compte.cheque || '').slice(0, 40), banque: String(data.compte.banque || '').slice(0, 60) }; if (cc && cc < CPT.CAUTION_MIN_CENTS) return res.status(400).json({ error: `La caution est d’au moins ${euros(CPT.CAUTION_MIN_CENTS)}.` }); }
      else if (before?.compte) data.compte = before.compte;
    }
    if (coll === 'clients' && data.enCompte && !before?.enCompte) {
      if (cautionDe(data) < CPT.CAUTION_MIN_CENTS && !(await sepaDe({ id, ...data }))) return res.status(400).json({ error: `Un client passe « en compte » avec un mandat de prélèvement SEPA signé, ou avec un chèque de caution d’au moins ${euros(CPT.CAUTION_MIN_CENTS)} (non encaissé).` });
      const sc = await siretClient(data);
      if (!sc.entreprise || !sc.siret) return res.status(400).json({ error: 'Le compte est réservé aux entreprises : indiquez la société et son SIRET (fiche entreprise).' });
    }
    if (coll === 'clients' && data.enCompte && !data.compte?.code) data.compte = { ...(data.compte || {}), code: codeCompte() }; /* code à taper sur le site pour payer « en compte » */
    if (coll === 'clients') { await ENT.avantClient(data, before); profilsCache = null; } /* envois groupés : la fiche corrigée se voit tout de suite */
    if (coll === 'demandes' && typeof data.contact?.nom === 'string') data.contact = { ...data.contact, nom: nomPropre(data.contact.nom) };
    if (coll === 'clients') { if (before?.journal) data.journal = before.journal; else delete data.journal; } /* notes et appels de l'historique jamais effacés par une fiche ouverte avant */
    data.updatedAt = new Date().toISOString();
    /* « vraie » modification (Jean-Luc, 2026-12-23) : `modifieLe` ne bouge que si le contenu a changé ; ouvrir une fiche et
       l'enregistrer sans rien toucher ne compte pas (relances automatiques des devis : server/relances-devis-auto.js) */
    if (['clients', 'demandes', 'devis'].includes(coll)) { if (before && require('./relances-devis-auto').memeContenu(before, data)) { if (before.modifieLe) data.modifieLe = before.modifieLe; else delete data.modifieLe; } else data.modifieLe = data.updatedAt; }
    await store.set(coll + '/' + id, data);
    /* source choisie sur une demande ou un devis : la fiche client qui n'en a pas encore la reçoit aussi */
    if ((coll === 'demandes' || coll === 'devis') && data.canal && data.clientId && data.canal !== (before?.canal || '')) {
      const cl = await store.get('clients/' + data.clientId);
      if (cl && !SRC.canalClient(cl)) await store.set('clients/' + data.clientId, { ...cl, canal: data.canal });
    }
    if (['produits', 'rubriques', 'lieux', 'avis', 'pages'].includes(coll)) cat.invalidate();
    if (coll === 'produits') { setTimeout(lancerSeoIa, 2000).unref?.(); noterQr(); JPROD.noter(req.ctx, id, before, data); }
    /* vin de La cave (Brouilly, Jarras, Pink Flamingo) qui reçoit son prix : repris aussitôt dans les boissons des plateaux repas */
    if (coll === 'produits' && data.rubrique === 'boissons' && data.prixCents > 0) { await require('./plateaux-repas').vinsPlateaux(store); cat.invalidate(); }
    /* fiche client corrigée (nom, société, e-mail, téléphone) : on reporte sur ses demandes, pour que le Suivi client affiche la même chose */
    if (coll === 'clients' && before) {
      for (const { data: dm } of await store.list('demandes')) {
        if (dm.clientId !== id) continue;
        const contact = { ...(dm.contact || {}), nom: data.nom || '', email: data.email || '', tel: data.tel || '', societe: data.societe || '' };
        if (JSON.stringify(contact) !== JSON.stringify(dm.contact || {})) await store.set('demandes/' + dm.id, { ...dm, contact });
      }
    }
    audit(req.ctx, before ? 'modification' : 'création', coll + '/' + id, data.titre || data.nom || data.numero || data.ref || '');
    res.json({ ok: true, id, ...(textesMaj ? { textesMaj: true } : {}) });
  }));
  A.post('/:coll', sameSite, json, wrap(async (req, res, next) => {
    const { coll } = req.params;
    if (!COLLECTIONS.includes(coll) || ['devis', 'factures', 'demandes'].includes(coll)) return next();
    let id = coll === 'produits' || coll === 'lieux' ? slugify(req.body?.titre || req.body?.nom) : coll === 'rubriques' ? slugify(req.body?.nom) : coll.slice(0, 1) + '_' + rid(7);
    if (await store.get(coll + '/' + id) || (coll === 'produits' && produitsSupprimes.has(id))) id = id + '-' + rid(3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const data = { ...(req.body || {}), createdAt: new Date().toISOString() };
    if (coll === 'produits' && !req.ctx.droits.prix) for (const k of Object.keys(data)) if (/prix|cout/i.test(k)) delete data[k]; /* nouvelle fiche sans prix : « Sur devis » */
    if (coll === 'clients') { nomsClient(data, null); data.id = id; }
    if (coll === 'clients' && 'naissance' in data) data.naissance = dateNaissance(data.naissance);
    if (coll === 'clients') ficheClientNette(data, null);
    if (coll === 'clients') await ENT.avantClient(data, null);
    if (coll === 'produits') Object.assign(data, { id, slug: id, statut: data.statut || 'masque', maison: true, photos: data.photos || [], description: data.description || [], sections: data.sections || [], groupes: [], variantes: [], details: [], regles: data.regles || { packs: true, personnel: 'service' }, ordre: -1 });
    if (coll === 'lieux') Object.assign(data, { slug: id, statut: data.statut || 'masque', photos: data.photos || [], equipements: data.equipements || [] });
    if (coll === 'rubriques') Object.assign(data, { slug: id, statut: data.statut || 'visible', ordre: data.ordre ?? 99, tva: data.tva || 10 });
    if (coll === 'produits') SEO.remplirProduit(data); if (coll === 'rubriques') SEO.remplirRubrique(data);
    await store.set(coll + '/' + id, data);
    cat.invalidate();
    if (coll === 'produits') { setTimeout(lancerSeoIa, 2000).unref?.(); noterQr(); JPROD.noter(req.ctx, id, null, data, { type: 'creation' }); }
    audit(req.ctx, 'création', coll + '/' + id, data.titre || data.nom || '');
    res.json({ ok: true, id });
  }));
  A.delete('/:coll/:id', sameSite, wrap(async (req, res, next) => {
    const { coll, id } = req.params;
    if (!COLLECTIONS.includes(coll)) return next();
    if (['produits', 'lieux', 'rubriques'].includes(coll)) return res.status(400).json({ error: 'Pour le catalogue, on masque au lieu de supprimer.' });
    if (coll === 'devis' && !req.ctx.droits.effacerDevis) return refus(res, 'effacerDevis');
    if (!(await voitDoc(req, coll, id))) return res.status(404).json({ error: 'Introuvable.' });
    if (coll === 'factures') return res.status(400).json({ error: 'Une facture ne se supprime pas : créez un avoir.' });
    const before = await store.get(coll + '/' + id);
    if (coll === 'devis' && before) {
      /* un devis signé ou déjà facturé reste dans l'historique du client */
      if (before.statut === 'accepte') return res.status(400).json({ error: `Le devis ${before.numero} est signé : il ne peut pas être effacé.` });
      if ((await store.list('factures')).some(f => f.data.devisId === id)) return res.status(400).json({ error: `Le devis ${before.numero} a une facture : il ne peut pas être effacé.` });
    }
    /* une opportunité dont un devis est signé reste (effacement groupé de Nouvelles opportunités, Jean-Luc 2026-12-17) */
    if (coll === 'demandes' && before && (await store.list('devis')).some(x => x.data?.demandeId === id && x.data.statut === 'accepte'))
      return res.status(400).json({ error: `L’opportunité ${before.ref || ''} a un devis signé : elle ne peut pas être effacée.` });
    if (coll === 'demandes' && before && (await store.list('depenses')).some(x => x.data?.demandeId === id))
      return res.status(400).json({ error: `L’opportunité ${before.ref || ''} a des dépenses notées : elle ne peut pas être effacée.` });
    if (before) await store.set('_corbeille/' + coll + '-' + id + '-' + Date.now(), { path: coll + '/' + id, data: before, par: req.ctx.name, at: new Date().toISOString() });
    await store.delete(coll + '/' + id);
    cat.invalidate();
    audit(req.ctx, 'suppression (corbeille)', coll + '/' + id);
    res.json({ ok: true });
  }));

  /* « 🗑 Supprimés » (Jean-Luc 2026-12-09, Équipe & activité, Administrateur seulement) : tout ce que l'équipe a supprimé, par qui et quand,
     pour vérifier qu'aucune demande client n'est détournée. Les e-mails de la Boîte mail ne sont jamais effacés (simple marque « supprimé »),
     le reste part dans la corbeille (_corbeille) avec son contenu : tout peut être restauré. */
  const TYPES_SUPP = { demandes: '📥 Demande', devis: '📄 Devis', clients: '👤 Contact', entreprises: '🏢 Entreprise', blog: '📰 Article', factures: '🧾 Facture', depenses: '💸 Dépense', ticket: '✉ E-mail (boîte partagée)' };
  const titreSupp = (coll, d) => {
    if (!d) return '';
    if (coll === 'devis') return [d.numero, d.nomProposition, d.client?.nom || d.clientNom].filter(Boolean).join(' · ');
    if (coll === 'demandes') return [d.ref, d.contact?.nom, d.evenement?.type, d.evenement?.date ? dateFr(d.evenement.date) : '', d.evenement?.invites ? d.evenement.invites + ' pers.' : ''].filter(Boolean).join(' · ');
    if (coll === 'depenses') return [d.fournisseur, euros(d.ttcCents), d.ref].filter(Boolean).join(' · ');
    return d.nom || d.titre || d.raisonSociale || d.email || '';
  };
  /* « 🏷 Modification prix et produit » (Équipe & activité, Administrateur seulement) */
  A.get('/actions/journal-produits', peut('admin'), wrap(async (req, res) => {
    const q = req.query || {}, jour = v => (/^\d{4}-\d\d-\d\d$/.test(String(v || '')) ? String(v) : '');
    await JPROD.attendre();
    res.set('Cache-Control', 'no-store').json(await JPROD.lignes({ du: jour(q.du), au: jour(q.au), par: String(q.par || '').slice(0, 120) }, await cat.get()));
  }));
  A.post('/actions/journal-produits/verifier', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : [req.body?.id]).map(String).filter(x => /^[A-Za-z0-9_]{1,60}$/.test(x)).slice(0, 2000);
    let n = 0; for (const id of ids) if (await JPROD.verifier(id, req.ctx, req.body?.oui !== false)) n++;
    res.json({ ok: true, n });
  }));
  A.get('/actions/supprimes', wrap(async (req, res) => {
    if (!req.ctx.droits.admin) return res.status(403).json({ error: 'Réservé à l’Administrateur.' });
    const out = [];
    for (const x of await store.list('tickets')) {
      const t = x.data; if (!t?.supprime) continue;
      const m = (t.messages || []).find(y => y.sens === 'entrant') || {};
      out.push({ type: 'ticket', libelle: TYPES_SUPP.ticket, cle: t.id, titre: `N° ${t.numero} · ${t.sujet || ''}`, qui: [t.clientNom || t.de?.nom, t.de?.email].filter(Boolean).join(' · '),
        extrait: String(m.texte || '').slice(0, 600), par: t.supprimePar || '', le: t.supprimeLe || '', lien: '#/boite/' + t.id, categorie: t.categorie || '', portail: t.portail || '' });
    }
    for (const x of await store.list('_corbeille')) {
      const c = x.data; if (!c?.path || c.restaure) continue;
      const coll = c.path.split('/')[0];
      out.push({ type: 'corbeille', libelle: TYPES_SUPP[coll] || coll, cle: x.id, titre: titreSupp(coll, c.data), qui: coll === 'demandes' ? [c.data?.contact?.email, c.data?.contact?.tel].filter(Boolean).join(' · ') : coll === 'devis' ? s(c.data?.client?.email || '', 120) : '',
        extrait: s(c.data?.message || c.data?.contact?.message || c.data?.intro || '', 600), par: c.par || '', le: c.at || '', coll, montant: coll === 'devis' ? euros(totaux(c.data || {}).ttcCents) : '' });
    }
    out.sort((a, b) => String(b.le).localeCompare(String(a.le)));
    res.set('Cache-Control', 'no-store').json({ liste: out, personnes: [...new Set(out.map(o => o.par).filter(Boolean))].sort() });
  }));
  /* contenu complet d'un élément de la corbeille, à voir avant de restaurer (Jean-Luc 2026-12-09) */
  A.get('/actions/supprimes/voir/:cle', wrap(async (req, res) => {
    if (!req.ctx.droits.admin) return res.status(403).json({ error: 'Réservé à l’Administrateur.' });
    const cle = String(req.params.cle || ''), c = /^[\w.-]{3,120}$/.test(cle) && await store.get('_corbeille/' + cle);
    if (!c?.path) return res.status(404).json({ error: 'Élément introuvable dans la corbeille.' });
    const coll = c.path.split('/')[0];
    res.set('Cache-Control', 'no-store').json({ coll, libelle: TYPES_SUPP[coll] || coll, titre: titreSupp(coll, c.data), par: c.par || '', le: c.at || '', data: c.data || {}, ...(coll === 'devis' ? { totaux: totaux(c.data || {}) } : {}) });
  }));
  /* effacement définitif, après vérification (Jean-Luc 2026-12-09) : cases à cocher dans Supprimés */
  A.post('/actions/supprimes/effacer', sameSite, json, wrap(async (req, res) => {
    if (!req.ctx.droits.admin) return res.status(403).json({ error: 'Réservé à l’Administrateur.' });
    const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 500);
    let n = 0;
    for (const { type, cle } of items) {
      if (type === 'ticket') {
        const t = /^t_[\w-]{4,40}$/.test(String(cle)) && await store.get('tickets/' + cle);
        if (!t?.supprime) continue;
        await store.delete('tickets/' + cle); n++;
        audit(req.ctx, 'boîte mail : ticket effacé définitivement', 'tickets/' + cle, `N° ${t.numero || ''} · supprimé par ${t.supprimePar || '?'}`);
      } else {
        const k = '_corbeille/' + String(cle || ''), c = /^[\w.-]{3,120}$/.test(String(cle || '')) && await store.get(k);
        if (!c?.path) continue;
        await store.delete(k); n++;
        audit(req.ctx, 'corbeille : effacé définitivement', c.path, `${titreSupp(c.path.split('/')[0], c.data)} · supprimé par ${c.par || '?'}`);
      }
    }
    res.json({ ok: true, efface: n });
  }));
  A.post('/actions/supprimes/restaurer', sameSite, json, wrap(async (req, res) => {
    if (!req.ctx.droits.admin) return res.status(403).json({ error: 'Réservé à l’Administrateur.' });
    const { type, cle } = req.body || {}, now = new Date().toISOString();
    if (type === 'ticket') {
      const t = /^t_[\w-]{4,40}$/.test(String(cle)) && await store.get('tickets/' + cle);
      if (!t) return res.status(404).json({ error: 'E-mail introuvable.' });
      const { supprime: _s, ...r } = t;
      await store.set('tickets/' + cle, { ...r, restaureLe: now, restaurePar: req.ctx.name || '', messages: [...(t.messages || []), { id: require('crypto').randomBytes(4).toString('hex'), at: now, sens: 'systeme', texte: `♻ ${req.ctx.name || 'L’administrateur'} a restauré cet e-mail (supprimé par ${t.supprimePar || '?'}).` }], updatedAt: now });
      audit(req.ctx, 'suppression annulée (e-mail restauré)', 'tickets/' + cle, String(t.numero || ''));
      return res.json({ ok: true, lien: '#/boite/' + cle });
    }
    const k = '_corbeille/' + String(cle || '');
    const c = /^[\w.-]{3,120}$/.test(String(cle || '')) && await store.get(k);
    if (!c?.path || !c.data) return res.status(404).json({ error: 'Élément introuvable dans la corbeille.' });
    if (await store.get(c.path)) return res.status(409).json({ error: 'Cet élément existe déjà (il a déjà été restauré).' });
    await store.set(c.path, c.data);
    await store.set(k, { ...c, restaure: { le: now, par: req.ctx.name || '' } });
    cat.invalidate?.();
    audit(req.ctx, 'suppression annulée (restauré depuis la corbeille)', c.path, titreSupp(c.path.split('/')[0], c.data));
    const [coll, id] = c.path.split('/');
    res.json({ ok: true, lien: ({ demandes: '#/demandes/', devis: '#/devis/', clients: '#/clients/', entreprises: '#/clients/entreprises/' })[coll] ? ({ demandes: '#/demandes/', devis: '#/devis/', clients: '#/clients/', entreprises: '#/clients/entreprises/' })[coll] + id : '' });
  }));

  /* devis à partir d'une demande */
  A.post('/actions/devis-depuis-demande/:id', sameSite, wrap(async (req, res) => {
    const d = await store.get('demandes/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    res.json({ ok: true, id: await devisDepuisDemande(d, req.ctx) });
  }));
  /* adresse et horaire de livraison du devis : ceux de la demande, sinon ceux de la fiche client (Jean-Luc, 2026-11-26) */
  function evLivraison(d, cl) {
    const e = d.evenement || {}, a = cl ? LC.adresseLivraison(cl) : {};
    const memeVille = !e.cp || !a.cp || a.cp === e.cp;
    return { adresse: e.adresse || (memeVille ? a.adresse || '' : ''), cp: e.cp || a.cp || '', ville: e.ville || a.ville || '', horaire: e.horaire || a.horaire || '', livreurs: cl ? LC.infosLivreurs(cl.livraison) : '' };
  }
  async function devisDepuisDemande(d, ctx, extra = {}) {
    if (equipier(ctx?.name || ctx?.email)) await prendreEnCharge(x => x.id === d.id, ctx?.name || ctx?.email, 'devis créé'); /* un devis préparé par l'IA ne prend pas la demande */
    const c = await cat.get();
    const T = c.reglages.tarifs || {};
    const id = 'v_' + rid(8), token = rid(18);
    const numero = await prochainNumero(store, 'devis');
    const validite = new Date(Date.now() + (T.validiteDevisJours || 15) * 86400e3).toISOString().slice(0, 10);
    const devis = {
      id, numero, token, demandeId: d.id, clientId: d.clientId, clientNom: d.contact?.nom || '', statut: 'brouillon',
      evenement: { type: d.evenement?.type, date: d.evenement?.date, invites: d.evenement?.invites, ...evLivraison(d, await store.get('clients/' + d.clientId).catch(() => null)) },
      intro: `Madame, Monsieur, suite à votre demande, voici notre proposition pour votre ${String(d.evenement?.type || 'événement').toLowerCase()}.`,
      lignes: SECTIONS.ranger(lignesDepuisDemande(d, c, T), slug => c.bySlug.get(slug)), remiseCents: 0, acomptePct: null, validiteJusquau: validite,
      conditions: 'Prix TTC. Acompte à la signature, solde au plus tard 7 jours avant l’événement. Nombre définitif d’invités à confirmer 7 jours avant.',
      lienPaiement: '', createdAt: new Date().toISOString(), creePar: ctx.name,
    };
    Object.assign(devis, extra);
    await store.set('devis/' + id, devis);
    await store.set('_devistoken/' + sha(token), { id });
    audit(ctx, 'devis créé', 'devis/' + id, numero);
    return id;
  }
  /* ---------- commande préparée par l'IA (Suivi client › « ✨ Commande avec l'IA ») ---------- */
  const iaLimit = limiter(+(env.AI_LIMIT_PER_HOUR || 300), 3600e3);
  const iaErreur = (res, e) => res.status(e.code === 'not_granted' ? 503 : 502).json({ error: e.code === 'not_granted' ? 'L’IA n’est pas encore activée : ajoutez la variable ANTHROPIC_API_KEY dans Railway.' : e.code === 'refused' ? 'L’IA a refusé cette demande. Reformulez le texte.' : e.texte || 'L’IA n’a pas répondu correctement. Réessayez.', code: e.code || 'ai_failed' });
  A.get('/ia/etat', wrap(async (req, res) => { const R = (await cat.get()).reglages; res.json({ actif: ia.actif, evenements: R.evenements || [], tarifs: { ...(R.tarifs || {}), livraisonPaliers: LIVR.paliers(R.tarifs) }, origine: R.origine || null }); }));
  A.post('/ia/fiche', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const texte = s(req.body?.texte, 6000);
    if (texte.length < 5) return res.status(400).json({ error: 'Écrivez ou dictez d’abord les infos du client.' });
    const R = (await cat.get()).reglages, evts = R.evenements || [];
    const srcs = (await SOURCES.liste().catch(() => [])).filter(x => x && x !== 'Site' && x !== 'Import');
    try { res.json({ fiche: IA.nettoyerFiche(IA.json(await ia.demander(IA.promptFiche(texte, evts, new Date().toISOString().slice(0, 10), srcs))), evts, srcs) }); }
    catch (e) { iaErreur(res, e); }
  }));
  A.post('/ia/produits', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const c = await cat.get(), compact = IA.catalogueCompact(c);
    const fiche = IA.nettoyerFiche(req.body?.fiche || {}, c.reglages.evenements || []);
    const fichePourIa = { type: fiche.type, date: fiche.date, horaire: fiche.horaire, invites: fiche.invites, ville: fiche.ville, budgetTTC: fiche.budget, precisions: fiche.notes };
    /* l'IA part d'abord des anciens devis les plus proches (signés en priorité), puis ajoute les compléments souvent pris avec */
    const { vis, liste } = await tousLesDevis(req), texte = s(req.body?.texte, 6000);
    const prox = ANC.proches(liste, { type: fiche.type, invites: fiche.invites, budgetCents: (+fiche.budget || 0) * 100, texte: [texte, fiche.notes].join(' ') }, 3);
    const anciens = prox.map(x => ({ numero: x.d.numero, statut: x.d.statut === 'accepte' ? 'signé' : 'non signé', modele: !!x.d.modele, type: x.d.evenement?.type || '', invites: +x.d.evenement?.invites || null,
      lignes: (x.d.lignes || []).filter(l => l.produit && compact.visibles.some(p => p.slug === l.produit)).map(l => ({ slug: l.produit, qte: l.qte })) })).filter(x => x.lignes.length);
    try {
      const rep = IA.json(await ia.demander(IA.promptProduits(fichePourIa, texte, compact, c.reglages.tarifs || {}, anciens), { effort: 'medium', maxTokens: 6000 }));
      const articles = IA.nettoyerArticles(Array.isArray(rep) ? rep : rep?.articles, c, compact.visibles);
      const b = !Array.isArray(rep) && rep?.base ? prox.find(x => x.d.numero === String(rep.base).trim()) : null;
      const comp = ANC.complements(liste, articles.map(a => ({ produit: a.slug, designation: a.titre })), c).filter(x => x.slug);
      res.json({ articles, base: b ? carteDe(vis, b.d, { pourquoi: b.pourquoi }) : null, complements: comp });
    }
    catch (e) { iaErreur(res, e); }
  }));
  /* « ✨ Proposer avec l'IA » à côté des cases Google (produit, rubrique ou spécialité) : propose, n'enregistre rien */
  A.post('/ia/seo', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const b = req.body || {}, type = ['produit', 'rubrique', 'sous'].includes(b.type) ? b.type : 'produit';
    const c = await cat.get();
    const nomsRub = Object.fromEntries(c.rubriques.map(r => [r.slug, r.nom])), nomsSous = Object.fromEntries(c.rubriques.flatMap(r => (r.sous || []).map(x => [x.slug, x.nom])));
    let item, modele;
    if (type === 'produit') {
      const p = { ...((await store.get('produits/' + s(b.id, 120))) || {}), ...(b.titre ? { titre: s(b.titre, 200) } : {}), ...(b.extrait ? { extrait: s(b.extrait, 600) } : {}) };
      if (!p.titre) return res.status(404).json({ error: 'Produit introuvable.' });
      item = SEO.infosIa({ ...p, slug: s(b.id, 120) }, nomsRub, nomsSous); modele = SEO.modeleProduit(p);
    } else {
      const r = c.rubriques.find(x => x.slug === s(b.rubrique, 120));
      const x = type === 'sous' ? { ...((r?.sous || []).find(y => y.slug === s(b.slug, 120)) || {}), slug: s(b.slug, 120) } : { ...(r || {}) };
      if (b.nom) x.nom = s(b.nom, 200); if (b.chapo) x.chapo = s(b.chapo, 1000);
      if (!x.nom) return res.status(404).json({ error: 'Rubrique introuvable.' });
      const nb = c.produits.filter(p => p.rubrique === r?.slug && (type === 'rubrique' || p.sous === x.slug) && p.statut !== 'masque');
      item = { slug: x.slug || 'page', nom: x.titrePage || x.nom, rubrique: type === 'sous' ? 'page de la spécialité (rubrique ' + (r?.nom || '') + ')' : 'page de la rubrique', specialite: '', prix: '', infos: [x.chapo, 'Exemples : ' + nb.slice(0, 15).map(p => p.titre).join(', ')].filter(Boolean).join(' ').slice(0, 600) };
      modele = type === 'sous' ? SEO.modeleSous(x) : SEO.modeleRubrique(x);
    }
    if (!ia.actif) return res.json({ ...modele, ia: false });
    try {
      const rep = IA.json(await ia.demander(SEO.promptSeo([item]), { effort: 'low', maxTokens: 1500 }));
      const r = (Array.isArray(rep) ? rep[0] : rep) || {};
      res.json({ titre: SEO.titreValide(r.titre) || modele.titre, description: SEO.descriptionValide(r.description) || modele.description, ia: true });
    } catch (e) { res.json({ ...modele, ia: false }); }
  }));
  /* « ✨ Améliorer avec l'IA » à côté de la Description / de la Description sous la photo : propose, n'enregistre rien */
  A.post('/ia/texte-produit', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const b = req.body || {}, champ = b.champ === 'sousPhoto' ? 'sousPhoto' : 'description';
    const p = await store.get('produits/' + s(b.id, 120));
    if (!p) return res.status(404).json({ error: 'Produit introuvable.' });
    const c = await cat.get();
    const nomsRub = Object.fromEntries(c.rubriques.map(r => [r.slug, r.nom])), nomsSous = Object.fromEntries(c.rubriques.flatMap(r => (r.sous || []).map(x => [x.slug, x.nom])));
    const lignes = (Array.isArray(b.lignes) ? b.lignes : String(b.lignes || '').split('\n')).map(x => s(x, 1500)).filter(Boolean).slice(0, 40);
    const fiche = { ...p, ...(b.titre ? { titre: s(b.titre, 200) } : {}), ...(champ === 'sousPhoto' && b.description ? { description: String(b.description).split('\n').map(x => s(x, 1500)).filter(Boolean) } : {}), ...(champ === 'description' && b.sousPhoto != null ? { sousPhoto: String(b.sousPhoto).split('\n').map(x => s(x, 1500)).filter(Boolean) } : {}) };
    try {
      const info = TXT.infosProduit({ ...fiche, slug: s(b.id, 120) }, nomsRub, nomsSous);
      const rep = IA.json(await ia.demander(champ === 'description' ? TXT.promptDescription(info, fiche.sousPhoto, lignes) : TXT.promptAmeliorer(info, champ, lignes), { effort: 'medium', maxTokens: 6000 }));
      const l = TXT.lignesValides(rep?.lignes, champ);
      if (!l) return res.status(502).json({ error: 'La proposition de l’IA ne convenait pas (trop longue ou mention interdite). Réessayez.' });
      res.json({ lignes: l });
    } catch (e) { iaErreur(res, e); }
  }));
  /* prix d'achat manquants d'un devis repris des fiches du catalogue et de Gestion des plateaux, sans rien enregistrer
     (Barbara : « complète les prix d'achat de ce devis », Jean-Luc 2026-12-18). Seules les lignes SANS prix d'achat changent. */
  A.post('/actions/achat-lignes', sameSite, json, wrap(async (req, res) => {
    const L = Array.isArray(req.body?.lignes) ? req.body.lignes.slice(0, 400) : [];
    const c = await cat.get(), avant = L.map(l => (l && typeof l === 'object' ? l : {}));
    const lignes = require('./devis').completerAchatLibres(avant, { ...c, plateaux: await plateauxAchat() });
    const ht = l => Math.round((+l.coutCents || 0) / (1 + (+l.tva || 10) / 100));
    const remplies = lignes.filter((l, i) => l !== avant[i]).map(l => ({ designation: String(l.designation || '').split('\n')[0].slice(0, 120), achatHtCents: ht(l) }));
    const manquantes = lignes.filter(l => l.type !== 'titre' && (l.coutCents == null || l.coutCents === '') && +l.qte && !estLivraison(l)).map(l => String(l.designation || '').split('\n')[0].slice(0, 120));
    res.json({ lignes, remplies, manquantes });
  }));
  A.post('/ia/modifier-devis', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const consigne = s(req.body?.consigne, 3000);
    if (consigne.length < 3) return res.status(400).json({ error: 'Écrivez ce que l’IA doit changer.' });
    const c = await cat.get(), compact = IA.catalogueCompact(c), T = c.reglages.tarifs || {};
    const etat = { lignes: (Array.isArray(req.body?.lignes) ? req.body.lignes : []).slice(0, 300), evenement: req.body?.evenement || {}, remiseCents: Math.max(0, Math.round(+req.body?.remiseCents || 0)) };
    try {
      const rep = IA.json(await ia.demander(IA.promptModif({ ...etat, consigne, compact, tarifs: T }), { effort: 'medium', maxTokens: 4000 }));
      res.json(IA.appliquerModif(rep, etat, c, compact.visibles, T));
    } catch (e) { iaErreur(res, e); }
  }));
  /* client d'une commande prise au téléphone : celui déjà choisi, sinon retrouvé par son e-mail (seules les cases vides sont complétées), sinon créé */
  async function clientDepuisFiche(f, nom, canalIa, dejaId = null) {
    const now = new Date().toISOString();
    let clientId = null;
    const idx = dejaId ? { id: dejaId } : f.email ? await store.get('_clientemail/' + sha(f.email)) : null, cl = idx && await store.get('clients/' + idx.id);
    if (cl) {
      const lv0 = cl.livraison, livVide = !lv0 || !(lv0.identique || lv0.adresse || lv0.cp || lv0.ville || lv0.horaire);
      clientId = idx.id;
      await store.set('clients/' + clientId, { ...cl, nom: cl.nom || nom, email: cl.email || f.email, tel: cl.tel || f.tel, societe: cl.societe || f.societe, adresse: cl.adresse || f.adresse, ...(livVide && (f.adresse || f.cp || f.horaire) ? { livraison: LC.nette({ adresse: f.adresse, cp: f.cp, ville: f.ville, horaire: f.horaire }) } : {}), derniereActivite: now, ...(canalIa && !SRC.canalClient(cl) ? { canal: canalIa } : {}) });
      if (!cl.email && f.email && !(await store.get('_clientemail/' + sha(f.email)))) await store.set('_clientemail/' + sha(f.email), { id: clientId });
    }
    if (!clientId) {
      clientId = 'c_' + rid(8);
      await store.set('clients/' + clientId, { id: clientId, nom, prenom: nomPropre(f.prenom || '', ''), nomFamille: String(f.nom || '').trim().toLocaleUpperCase('fr-FR'), genre: 'client', email: f.email, tel: f.tel, societe: f.societe, adresse: f.adresse, cp: f.cp || '', ville: f.ville || '', livraison: LC.nette({ identique: true, horaire: f.horaire }), notes: '', creeLe: now, derniereActivite: now, source: 'téléphone (IA)', ...(canalIa ? { canal: canalIa } : {}) });
      if (f.email) await store.set('_clientemail/' + sha(f.email), { id: clientId });
    }
    return clientId;
  }
  /* commande prise au téléphone → demande « Téléphone (IA) » prise en charge (visible dans Suivi client) */
  /* ce que contient la prestation, écrit sous la ligne du devis préparé par l'IA (Jean-Luc 2026-12-16 : « un plateau de fruits de mer
     à 95 € sans le détail, le client ne sait pas ce qu'il a ») : la description de la fiche, sans le gras, en 350 caractères au plus */
  /* l'IA n'a noté aucun choix du client pour cette formule */
  const sansChoix = (a, choix) => !String(a.note || '').trim() && !(Array.isArray(choix) ? choix.length : choix && Object.keys(choix).length);
  const compositionProduit = p => {
    const t = (Array.isArray(p?.description) ? p.description.join(' ') : String(p?.description || p?.sousPhoto || '')).replace(/\*\*/g, '').replace(/^\s*[-•]\s*/gm, '').replace(/\s*\n+\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length <= 350) return t;
    const coupe = t.slice(0, 350), fin = Math.max(coupe.lastIndexOf('. '), coupe.lastIndexOf(' ; '));
    return fin > 120 ? coupe.slice(0, fin + 1).trim() : coupe.replace(/\s+\S*$/, '') + '…';
  };
  async function demandeCommandeIa({ f, nom, clientId, canalIa, articles, km: kmIn, texte, ctx, c, T, intro, source, sauver = true }) {
    /* plats à supplément (coq roussi + 5 € la part) retrouvés dans la note de l'IA : ligne « Supplément » sur le devis */
    const lignes = articles.map(a => { const p = c.bySlug.get(a.slug), choix = choixDepuisNote(a.note, p, a.qte), est = estimerLigne({ qte: a.qte, choix }, p, T);
      return { slug: a.slug, titre: a.titre, rubrique: a.rubrique, unite: a.unite, qte: a.qte, prixCents: a.prixCents, supCents: 0, supplements: est.supplements,
        totalCents: (a.prixCents || 0) * a.qte + totalSupplements(est.supplements), surDevis: a.prixCents == null, variante: '', choix, resume: [compositionProduit(p), sansChoix(a, choix) ? FCHOIX.aChoisir(p) : ''].filter(Boolean).join(' '), ...(sansChoix(a, choix) && FCHOIX.aChoisir(p) ? { choixAFaire: true } : {}), note: a.note, personnel: null, pack: null }; });
    if (f.serveurs && lignes[0]) lignes[0].personnel = { nb: f.serveurs, heures: Math.max(T.personnel?.minHeures || 4, +f.heures || 0) };
    if (lignes[0] && f.vaisselle && (T.packs || []).some(x => x.id === f.vaisselle)) lignes[0].pack = { id: f.vaisselle, nb: +f.invites || lignes[0].qte };
    const km = Math.min(2000, Math.max(0, Math.round(+kmIn || 0)));
    const sousTotal = lignes.reduce((t, l) => t + l.totalCents, 0), hz = LIVR.horsZone(f.cp), kmC = hz ? 0 : LIVR.kmCents(T, sousTotal), offerte = !!(km && !hz && kmC === 0);
    const id = 'd_' + rid(8), ref = sauver ? await prochainNumero(store, 'demande') : '', par = ctx.name || ctx.email || 'équipe', now = new Date().toISOString();
    const demande = {
      id, ref, type: 'devis', source: source || 'Téléphone (IA)', ...(canalIa ? { canal: canalIa } : {}), clientId, contact: { nom, email: f.email, tel: f.tel, societe: f.societe },
      evenement: { type: f.type, date: f.date, invites: +f.invites || 0, cp: f.cp, ville: f.ville, adresse: f.adresse, horaire: f.horaire },
      ...(f.lieu ? { lieuDemande: s(f.lieu, 160) } : {}), /* lieu demandé par le client (« Lieu choisi par le client » sur les cartes) */
      livraison: km ? { km, kmCents: kmC, cents: km * kmC, ...(offerte ? { offerte: true } : {}), ...(hz ? { horsZone: true } : {}) } : null,
      lignes, sousTotalCents: sousTotal, totalEstimeCents: sousTotal + km * kmC,
      message: [f.notes, (intro || 'Commande préparée avec l’IA à partir de : ') + s(texte, 6000)].filter(Boolean).join('\n\n'), statut: 'demande',
      historique: [{ at: now, statut: 'demande', par }], createdAt: now, commercial: par, priseEnCharge: { at: now, par, quoi: 'commande prise par l’équipe' },
    };
    if (sauver) { await store.set('demandes/' + id, demande); audit(ctx, 'commande préparée avec l’IA', 'demandes/' + id, ref); }
    return demande;
  }
  A.post('/actions/commande-ia', sameSite, json, wrap(async (req, res) => {
    const c = await cat.get(), T = c.reglages.tarifs || {};
    const f = IA.nettoyerFiche(req.body?.fiche || {}, c.reglages.evenements || []);
    const nom = nomPropre(f.prenom || '', f.nom || '');
    if (!nom) return res.status(400).json({ error: 'Indiquez au moins le nom du client.' });
    if (f.email && !isEmail(f.email)) return res.status(400).json({ error: 'L’e-mail du client n’est pas valide.' });
    const { visibles } = IA.catalogueCompact(c);
    const articles = IA.nettoyerArticles(req.body?.articles, c, visibles);
    if (!articles.length) return res.status(400).json({ error: 'Cochez au moins une prestation.' });
    const now = new Date().toISOString(), canalIa = SRC.propre(req.body?.canal);
    const clientId = await clientDepuisFiche(f, nom, canalIa);
    const demande = await demandeCommandeIa({ f, nom, clientId, canalIa, articles, km: req.body?.km, texte: req.body?.texte, ctx: req.ctx, c, T });
    const devisId = await devisDepuisDemande(demande, req.ctx, { iaDraft: true, ...(req.body?.base ? { inspireDe: s(req.body.base, 40) } : {}) });
    res.json({ ok: true, demandeId: demande.id, devisId, ref: demande.ref });
  }));
  /* « 📞 Compte rendu de l'appel » en haut d'un devis (Jean-Luc, 2026-12-08) : le commercial tape ou dicte ce que le client demande
     au téléphone ; l'IA a déjà lu la fiche (/ia/fiche) et composé la commande (/ia/produits). Ici on remplit CE devis :
     client (retrouvé ou créé), origine, événement, livraison, lignes du catalogue rangées en sections. Rien n'est envoyé au client.
     Refaire avec un autre compte rendu remplace seulement les lignes posées par le compte rendu précédent (`cr`). */
  A.post('/actions/remplir-devis-ia/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d || !(await voitDoc(req, 'devis', req.params.id))) return res.status(404).json({ error: 'Devis introuvable.' });
    if (d.statut === 'accepte') return res.status(403).json({ error: 'Ce devis est signé : il ne peut pas être rempli à nouveau.' });
    const c = await cat.get(), T = c.reglages.tarifs || {};
    const srcs = (await SOURCES.liste().catch(() => [])).filter(x => x && x !== 'Site' && x !== 'Import');
    const f = IA.nettoyerFiche(req.body?.fiche || {}, c.reglages.evenements || [], srcs);
    if (req.body?.fiche?.type && !f.type) f.type = s(req.body.fiche.type, 80); /* nature tapée hors liste : gardée telle quelle sur le devis */
    const nom = nomPropre(f.prenom || '', f.nom || ''), texte = s(req.body?.texte, 6000);
    if (f.email && !isEmail(f.email)) f.email = '';
    const { visibles: vis } = IA.catalogueCompact(c);
    const articles = IA.nettoyerArticles(req.body?.articles, c, vis);
    const canalIa = SRC.propre(f.source || '');
    const clientId = nom || d.clientId ? await clientDepuisFiche(f, nom, canalIa, d.clientId || null) : null;
    const cl = clientId ? await store.get('clients/' + clientId) : null;
    /* demande « Téléphone » prise en charge : le dossier apparaît dans Suivi client (seulement si le devis n'en a pas déjà une) */
    const nouvelle = !d.demandeId && !!clientId;
    const demande = await demandeCommandeIa({ f, nom: nom || cl?.nom || '', clientId, canalIa, articles, km: req.body?.km, texte, ctx: req.ctx, c, T, intro: 'Devis rempli à partir du compte rendu de l’appel : ', source: 'Téléphone (compte rendu)', sauver: nouvelle });
    /* lignes : celles écrites à la main restent ; celles du compte rendu précédent sont remplacées */
    const gardees = (d.lignes || []).filter(l => !l.cr);
    const aLivraison = gardees.some(l => l.type !== 'titre' && estLivraison(l));
    let neuves = lignesDepuisDemande(demande, c, T).filter(l => !(aLivraison && estLivraison(l)));
    if (!articles.length) { /* seulement du personnel ou de la vaisselle : lignes posées sans produit d'appui */
      if (f.serveurs) { const h = Math.max(T.personnel?.minHeures || 4, +f.heures || 0); neuves.unshift({ designation: T.personnel?.label || 'Personnel de service', detail: `${f.serveurs} pers. × ${h} h`, qte: f.serveurs * h, unite: 'heure', personnel: true, puCents: T.personnel?.heureCents || 4188, coutCents: require('./devis').achatPersonnelService(c), tva: 20 }); }
      const pk = (T.packs || []).find(x => x.id === f.vaisselle);
      if (pk && f.invites) neuves.unshift({ designation: pk.label, detail: pk.detail, qte: +f.invites, unite: 'personne', puCents: pk.prixCents, coutCents: require('./devis').achatPack(pk, c), tva: 20 });
    }
    /* salle demandée : si c'est un de nos lieux à privatiser, ligne « Privatisation » (ses 3 photos vont sur le devis) */
    let lieuTrouve = null;
    if (f.lieu) {
      const n = x => pourRecherche(String(x || '')).replace(/\s+/g, ' ').trim(), q = n(f.lieu);
      lieuTrouve = q.length >= 3 ? (c.lieux || []).filter(l => l.statut !== 'masque').find(l => { const m = n(l.nom); return m && (m === q || (m.length >= 4 && q.includes(m)) || (q.length >= 4 && m.includes(q))); }) : null;
      if (lieuTrouve && !gardees.some(l => l.produit === 'lieu-' + lieuTrouve.slug)) {
        /* prix TTC du lieu (« … € HT » ou « … € » + 20 %, « … € TTC » tel quel), achat HT de la fiche passé en TTC (2026-12-16) */
        neuves.push(LREMP.ligneLieu(lieuTrouve, LREMP.prixTtcCents(lieuTrouve)));
      }
    }
    neuves = marquerPersonnel(neuves.map(l => ({ ...l, cr: true })), { ...c, plateaux: await plateauxAchat() });
    const lignes = SECTIONS.ranger([...gardees, ...neuves], slug => c.bySlug.get(slug));
    /* événement : ce qui a été dit au téléphone remplace, le reste du devis ne bouge pas */
    const ev0 = d.evenement || {}, liv = evLivraison({ evenement: { adresse: f.adresse, cp: f.cp, ville: f.ville, horaire: f.horaire } }, cl);
    const evenement = { ...ev0, ...(f.type ? { type: f.type } : {}), ...(f.date ? { date: f.date } : {}), ...(f.invites ? { invites: +f.invites } : {}), ...(f.lieu ? { lieu: lieuTrouve?.nom || f.lieu } : {}),
      adresse: f.adresse || ev0.adresse || liv.adresse || '', cp: f.cp || ev0.cp || liv.cp || '', ville: f.ville || ev0.ville || liv.ville || '', horaire: f.horaire || ev0.horaire || liv.horaire || '', livreurs: ev0.livreurs || liv.livreurs || '' };
    const now = new Date().toISOString(), par = req.ctx.name || req.ctx.email || 'équipe';
    const suite = { ...d, clientId: clientId || d.clientId || null, clientNom: cl?.nom || d.clientNom || '', evenement, lignes, iaDraft: true,
      ...(canalIa ? { canal: canalIa } : {}), ...(nouvelle ? { demandeId: demande.id } : {}),
      intro: d.intro || `Madame, Monsieur, suite à notre échange téléphonique, voici notre proposition pour votre ${String(evenement.type || 'événement').toLowerCase()}.`,
      conditions: d.conditions || 'Prix TTC. Acompte à la signature, solde au plus tard 7 jours avant l’événement. Nombre définitif d’invités à confirmer 7 jours avant.',
      compteRendu: { texte, at: now, par }, updatedAt: now };
    await store.set('devis/' + d.id, suite);
    audit(req.ctx, 'devis rempli depuis le compte rendu de l’appel', 'devis/' + d.id, d.numero);
    res.json({ ok: true, client: cl?.nom || '', nbLignes: neuves.length, lieu: lieuTrouve?.nom || '', demande: nouvelle ? demande.ref : '' });
  }));
  /* plusieurs devis pour un même client : copie d'un devis (lignes, événement, textes) en nouveau brouillon */
  A.post('/actions/dupliquer-devis/:id', sameSite, json, wrap(async (req, res) => {
    const src = await store.get('devis/' + req.params.id);
    if (!src) return res.status(404).json({ error: 'Devis introuvable.' });
    const T = (await cat.get()).reglages.tarifs || {};
    const id = 'v_' + rid(8), token = rid(18);
    const numero = await prochainNumero(store, 'devis');
    const copie = { id, numero, token, clientId: src.clientId || null, clientNom: src.clientNom || '', demandeId: src.demandeId || null, statut: 'brouillon',
      evenement: { ...(src.evenement || {}) }, lignes: (src.lignes || []).map(l => ({ ...l })), remiseCents: src.remiseCents || 0, remisePct: src.remisePct ?? null, acomptePct: src.acomptePct ?? null,
      commercial: src.commercial, titre: src.titre || '', intro: src.intro || '', conditions: src.conditions || '', lienPaiement: src.lienPaiement || '', copieDe: src.numero,
      validiteJusquau: new Date(Date.now() + (T.validiteDevisJours || 15) * 86400e3).toISOString().slice(0, 10), createdAt: new Date().toISOString(), creePar: req.ctx.name };
    await store.set('devis/' + id, copie);
    await store.set('_devistoken/' + sha(token), { id });
    audit(req.ctx, 'devis dupliqué', 'devis/' + id, `${numero} (copie de ${src.numero})`);
    res.json({ ok: true, id, numero });
  }));
  A.post('/actions/devis-vierge', sameSite, json, wrap(async (req, res) => {
    const T = (await cat.get()).reglages.tarifs || {};
    const clientId = req.body?.clientId || null;
    const cl = clientId ? await store.get('clients/' + clientId) : null;
    const id = 'v_' + rid(8), token = rid(18);
    const numero = await prochainNumero(store, 'devis');
    await store.set('devis/' + id, { id, numero, token, clientId, clientNom: cl?.nom || '', statut: 'brouillon', evenement: {}, lignes: [], remiseCents: 0, acomptePct: null, validiteJusquau: new Date(Date.now() + (T.validiteDevisJours || 15) * 86400e3).toISOString().slice(0, 10), createdAt: new Date().toISOString(), creePar: req.ctx.name });
    await store.set('_devistoken/' + sha(token), { id });
    audit(req.ctx, 'devis créé', 'devis/' + id, numero);
    res.json({ ok: true, id });
  }));

  /* ---------- « 📂 Partir d'un ancien devis » (server/anciens.js) ----------
     Recherche dans TOUS les anciens devis (tous commerciaux, toutes dates) : le nom du client d'un dossier
     suivi par un autre commercial est masqué pour qui ne voit que ses opportunités, ses lignes restent réutilisables. */
  async function tousLesDevis(req) {
    const vis = await visibles(req);
    cAnc = await cat.get();
    return { vis, liste: (await store.list('devis')).map(x => ({ ...x.data, id: x.data?.id || x.id })).filter(d => d && d.numero) };
  }
  let cAnc = null;
  const carteDe = (vis, d, extra = {}) => ({ ...ANC.carte(d, { masquer: !!vis && !vis.devis.has(d.id), c: cAnc }), ...extra });
  /* référence d'un devis en cours : type, invités, produits (ceux du devis, sinon ceux de sa demande) et texte de la demande */
  async function refDevis(d) {
    const dem = d.demandeId ? await store.get('demandes/' + d.demandeId) : null;
    const cl = [...new Set((d.lignes || []).map(ANC.cle).filter(Boolean))];
    if (!cl.length && dem) for (const l of dem.lignes || []) if (l.slug) cl.push('p:' + l.slug);
    return { sauf: d.id, type: d.evenement?.type || dem?.evenement?.type, invites: d.evenement?.invites || dem?.evenement?.invites, cles: cl, texte: [d.titre, dem?.message].filter(Boolean).join(' ') };
  }
  A.get('/anciens-devis', wrap(async (req, res) => {
    const { vis, liste } = await tousLesDevis(req), q = req.query || {};
    const f = { q: s(q.q, 200), type: s(q.type, 80), invites: +q.invites || 0, budgetMin: +q.bmin || 0, budgetMax: +q.bmax || 0, du: s(q.du, 10), au: s(q.au, 10), com: s(q.com, 80), signes: q.signes === '1', modeles: q.modeles === '1', sauf: s(q.pour, 40), tri: s(q.tri, 20) };
    const R = ANC.rechercher(liste, f, cAnc);
    let proches = [];
    const cur = f.sauf ? liste.find(d => d.id === f.sauf) : null;
    if (cur) proches = ANC.proches(liste, { ...(await refDevis(cur)), invites: +q.refInvites || cur.evenement?.invites, type: s(q.refType, 80) || cur.evenement?.type }).map(x => carteDe(vis, x.d, { pourquoi: x.pourquoi }));
    const commerciaux = [...new Set(liste.map(d => d.commercial?.nom || '').filter(Boolean))].sort((a, b) => a.localeCompare(b));
    res.set('Cache-Control', 'no-store').json({ total: R.length, resultats: R.slice(0, 60).map(d => carteDe(vis, d)), proches, commerciaux, types: [...new Set(liste.map(d => d.evenement?.type).filter(Boolean))].sort() });
  }));
  A.post('/anciens-devis/complements', sameSite, json, wrap(async (req, res) => {
    const { liste } = await tousLesDevis(req);
    const L = (Array.isArray(req.body?.lignes) ? req.body.lignes : []).slice(0, 300).map(l => ({ type: l?.type, produit: s(l?.produit, 160), designation: s(l?.designation, 300), unite: s(l?.unite, 40), supplement: l?.supplement }));
    res.json({ complements: ANC.complements(liste, L, await cat.get()) });
  }));
  A.post('/anciens-devis/:id/reprendre', sameSite, json, wrap(async (req, res) => {
    const src = await store.get('devis/' + req.params.id);
    if (!src) return res.status(404).json({ error: 'Ancien devis introuvable.' });
    const c = await cat.get();
    const r = ANC.reprendre(src, { invites: +req.body?.invites || 0 }, c, c.reglages.tarifs || {});
    audit(req.ctx, 'ancien devis repris', 'devis/' + req.params.id, src.numero);
    res.json({ ...r, source: { id: req.params.id, numero: src.numero, titre: src.titre || '', type: src.evenement?.type || '', invites: +src.evenement?.invites || null, conditions: src.conditions || '' } });
  }));
  A.post('/actions/modele-devis/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    const on = !!req.body?.modele, next = { ...d }; if (on) next.modele = true; else delete next.modele;
    await store.set('devis/' + req.params.id, next);
    audit(req.ctx, on ? 'devis marqué modèle ⭐' : 'devis retiré des modèles', 'devis/' + req.params.id, d.numero);
    res.json({ ok: true, modele: on });
  }));

  function remplir(modele, vars) { return String(modele || '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? ''); }

  /* choix des formules d'un devis (cochés par le client sur sa page, ou par le commercial) : écran Devis, cadre « ☑️ Choix des formules » */
  A.get('/devis/:id/choix', wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d || !(await voitDoc(req, 'devis', req.params.id))) return res.status(404).json({ error: 'Devis introuvable.' });
    res.set('Cache-Control', 'no-store').json({ formules: require('./choix-client').formules(d, (await cat.get()).bySlug) });
  }));
  A.post('/devis/:id/choix', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d || !(await voitDoc(req, 'devis', req.params.id))) return res.status(404).json({ error: 'Devis introuvable.' });
    if (d.statut === 'accepte' && !req.ctx.droits.devisSignes) return res.status(403).json({ error: 'Ce devis est signé : il faut le droit « Modifier un devis signé » pour changer les choix.' });
    const c = await cat.get(), CF = require('./choix-client');
    const cf = CF.enregistrer(d, c.bySlug, s(req.body?.cle, 200), req.body?.choix && typeof req.body.choix === 'object' ? req.body.choix : {}, req.ctx.name || req.ctx.email || 'l’équipe');
    if (!cf) return res.status(400).json({ error: 'Cette formule n’est plus sur le devis : enregistrez le devis puis rechargez.' });
    await store.set('devis/' + d.id, { ...d, choixFormules: cf });
    res.json({ ok: true, formules: CF.formules({ ...d, choixFormules: cf }, c.bySlug) });
  }));
  A.get('/devis/:id/apercu', wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).send('Devis introuvable.');
    const c = await cat.get();
    /* ?envoi=N : la copie figée de ce que le client a reçu à cet envoi (bouton « Devis IA » / « Devis Prénom NOM » du Suivi client) */
    if (req.query.envoi != null) {
      const e = (d.envois || [])[+req.query.envoi], v = e?.version && await store.get('devisVersions/' + e.version);
      if (!v) return res.status(404).send('Cette version n’a pas été gardée (envoi antérieur au 8 décembre 2026) : ouvrez le devis actuel.');
      return res.set('Cache-Control', 'no-store').send(views.devisPage(c, v, totaux(v), { apercu: true, envoi: { at: e.at, titre: e.ia ? 'Devis IA' : 'Devis ' + (e.par || 'commercial') }, client: await store.get('clients/' + d.clientId), demande: d.demandeId ? await store.get('demandes/' + d.demandeId) : null }));
    }
    res.set('Cache-Control', 'no-store').send(views.devisPage(c, d, totaux(d), { apercu: true, client: await store.get('clients/' + d.clientId), demande: d.demandeId ? await store.get('demandes/' + d.demandeId) : null }));
  }));
  A.get('/factures/:id/apercu', wrap(async (req, res) => {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).send('Facture introuvable.');
    res.set('Cache-Control', 'no-store').send(views.facturePage(await cat.get(), f, totaux(f), { apercu: true, barre: req.query.barre !== '0' }));
  }));
  /* envoi groupé (comme Team Leader) : plusieurs devis du même client dans UN e-mail / SMS,
     chaque devis gardant son propre lien et sa propre signature. « apercu » = rien n'est envoyé. */
  const LETTRES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  /* copie figée du devis tel qu'il part chez le client (Jean-Luc, 2026-12-08) : le Suivi client montre « Devis IA » (1er envoi)
     puis « Devis Prénom NOM » (version renvoyée par le commercial), même si le devis est modifié ensuite. Rend l'envoi complété. */
  async function figerEnvoi(d, envoi, statut) {
    const cle = d.id + '-' + (d.envois || []).length + '-' + Date.parse(envoi.at).toString(36);
    const { envois, commentaires, relances, historique, ...reste } = d;
    await store.set('devisVersions/' + cle, { ...reste, statut, envoyeLe: d.envoyeLe || envoi.at, figeLe: envoi.at });
    return { ...envoi, version: cle };
  }
  /* e-mail de devis : chaque lieu à privatiser du devis en 3 photos (une grande, deux petites), avec son nom et sa capacité */
  function lieuxMailHtml(c, d) {
    const abs = u => /^https?:\/\//.test(u) ? u : SITE + (String(u).startsWith('/') ? '' : '/') + u;
    return views.lieuxDuDevis(c, d).map(l => {
      const ph = [...new Set((l.photos || []).filter(Boolean))].slice(0, 3).map(abs);
      const im = (u, h) => `<img src="${esc(u)}" alt="${esc(l.nom)}" width="100%" style="display:block;width:100%;height:${h}px;object-fit:cover;border:0">`;
      const photos = !ph.length ? '' : ph.length === 1 ? `<tr><td colspan="2">${im(ph[0], 260)}</td></tr>`
        : `<tr><td colspan="2" style="padding-bottom:4px">${im(ph[0], 260)}</td></tr><tr><td width="50%" style="padding-right:2px">${im(ph[1], 130)}</td><td width="50%" style="padding-left:2px">${ph[2] ? im(ph[2], 130) : ''}</td></tr>`;
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3d9c4;border-radius:10px;overflow:hidden;margin:14px 0;background:#f6f1e8;border-collapse:separate">${photos}<tr><td colspan="2" style="padding:14px 16px"><p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#b08a4f">${(d.enPlus || []).includes(l.slug) ? 'En complément' : 'Votre lieu de réception'}${l.ville ? ' · ' + esc(l.ville) : ''}</p><p style="margin:4px 0 6px;font-size:20px;color:#1d3b2f"><b>${esc(l.nom)}</b></p>${l.capacite ? `<p style="margin:0 0 6px">Jusqu’à ${esc(l.capacite)} personnes</p>` : ''}${l.description ? `<p style="margin:0;color:#5d6661">${esc(String(l.description).slice(0, 220).replace(/\s+\S*$/, ''))}${String(l.description).length > 220 ? '…' : ''}</p>` : ''}</td></tr></table>`;
    }).join('');
  }
  /* écran Devis › « Photos sous le devis » : choix automatique + photos possibles d'après les lignes en cours (pas encore enregistrées) */
  A.post('/devis-photos', sameSite, json, wrap(async (req, res) => {
    const DP = require('./devis-photos'), c = await cat.get();
    const lignes = (Array.isArray(req.body?.lignes) ? req.body.lignes : []).slice(0, 300).map(l => ({ type: l?.type, produit: s(l?.produit, 140), puCents: +l?.puCents || 0, qte: +l?.qte || 0, unite: s(l?.unite, 30), livraison: !!l?.livraison }));
    const choix = (Array.isArray(req.body?.choix) ? req.body.choix : []).map(x => s(x, 600)).filter(DP.bonne).slice(0, 3);
    res.json({ auto: DP.auto(c, lignes), candidats: DP.candidats(c, lignes).slice(0, 400), montrees: DP.photosDuDevis(c, { lignes, photosDevis: { choix } }) });
  }));
  /* e-mail de devis : la « diapo » de photos (une grande + deux petites) qui donne envie de signer (Jean-Luc, 2026-12-02) */
  function photosMailHtml(c, d) {
    const L = require('./devis-photos').photosDuDevis(c, d);
    if (!L.length) return '';
    const abs = u => /^https?:\/\//.test(u) ? u : SITE + (String(u).startsWith('/') ? '' : '/') + u;
    const g = require('./devis-photos').legende(d);
    const im = (x, h) => `<img src="${esc(abs(x.src))}" alt="${esc(x.titre || 'Magnolia Traiteur')}" width="100%" height="${h}" style="display:block;width:100%;height:${h}px;object-fit:cover;border:0">`;
    const cap = `<p style="margin:0;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#b08a4f">${esc(g.sur)}</p><p style="margin:2px 0 0;font-family:Georgia,serif;font-size:22px;color:#1d3b2f">${esc(g.titre)}</p>`;
    const photos = L.length === 1 ? `<tr><td colspan="2">${im(L[0], 280)}</td></tr>`
      : `<tr><td width="64%" rowspan="2" valign="top" style="padding-right:6px">${im(L[0], 286)}</td><td width="36%" valign="top" style="padding-bottom:6px">${im(L[1], 140)}</td></tr><tr><td width="36%" valign="top">${L[2] ? im(L[2], 140) : ''}</td></tr>`;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;background:#f6f1e8;border:1px solid #d9c6a2;border-radius:6px;border-collapse:separate"><tr><td style="padding:10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${photos}</table></td></tr><tr><td style="padding:2px 16px 14px">${cap}</td></tr></table>`;
  }
  /* « Besoin d'un traiteur ? −10 % » (Jean-Luc 2026-12-17) : devis du lieu 1001/ABC Salles qui porte l'offre, tant qu'elle est valable */
  function offreTraiteurMail(c, liste) {
    const d = liste.find(x => OTS.duDevis(c, x));
    if (!d) return { html: '', texte: '' };
    const of = OTS.duDevis(c, d), o = { token: d.token, site: SITE, note: c.reglages?.avisGoogle?.note || '4,9', nbAvis: views.nbAvisSite(c) };
    return { html: OTS.html(of, o), texte: OTS.texte(of, o) };
  }
  function messageDevis(cl, liste, msg, R, c = null) {
    const prenom = esc(cl.prenom || prenomDe(cl.nom));
    const plusieurs = liste.length > 1, ev = liste[0].evenement || {};
    const intro = msg ? `<p>${esc(msg).replace(/\n/g, '<br>')}</p>` : `<p>${plusieurs ? `Voici nos ${liste.length} propositions` : 'Voici votre devis'} pour votre ${esc(String(ev.type || 'événement').toLowerCase())}${ev.date ? ' du ' + esc(dateFr(ev.date)) : ''}${plusieurs ? ' : choisissez celle qui vous convient et signez-la en ligne.' : '.'}</p>`;
    const bloc = (d, i) => { const lien = `${SITE}/devis/${d.token}`, nom = d.titre || (plusieurs ? 'Proposition ' + LETTRES[i] : 'Votre devis');
      return `<div style="border:1px solid #e3d9c4;border-radius:10px;padding:14px 16px;margin:12px 0"><p style="margin:0 0 4px"><b>${esc(nom)}</b> · devis ${esc(d.numero)}</p><p style="margin:0 0 10px">${euros(totaux(d).ttcCents)} TTC${d.validiteJusquau ? ` · valable jusqu’au ${esc(dateFr(d.validiteJusquau))}` : ''}</p><a href="${lien}" style="background:#1d3b2f;color:#fff;padding:10px 18px;text-decoration:none;border-radius:4px;display:inline-block">Consulter ${plusieurs ? 'cette proposition' : 'mon devis'}</a></div>`; };
    const lieuxH = c ? lieuxMailHtml(c, { lignes: liste.flatMap(d => d.lignes || []), evenement: liste[0].evenement, enPlus: liste.filter(d => d.complementaire).flatMap(d => (d.lignes || []).map(l => String(l.produit || '').replace(/^lieu-/, ''))) }) : '';
    const photosH = c ? photosMailHtml(c, liste.length === 1 || liste[0].photosDevis ? liste[0] : { ...liste[0], lignes: liste.flatMap(d => d.lignes || []) }) : '';
    /* « Ces lieux pourraient aussi vous plaire » (Jean-Luc 2026-12-17) : lieux du même genre, moins chers, gardés sur le devis du lieu */
    const simL = c ? LSIM.duDevis(c, liste) : [];
    const offre = c ? offreTraiteurMail(c, liste) : { html: '', texte: '' };
    const html = `<p>Bonjour ${prenom},</p>${liste.map(FCHOIX.bandeauHtml).find(Boolean) || ''}${intro}${lieuxH}${photosH}${liste.map(bloc).join('')}${offre.html}${LSIM.html(simL, SITE)}<p>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p>`;
    const sujet = plusieurs ? `Vos ${liste.length} devis Magnolia Traiteur` : `Votre devis Magnolia Traiteur ${liste[0].numero}`;
    const text = liste.map((d, i) => `${d.titre || (plusieurs ? 'Proposition ' + LETTRES[i] : 'Devis')} ${d.numero} (${euros(totaux(d).ttcCents)} TTC) : ${SITE}/devis/${d.token}`).join('\n') + offre.texte + LSIM.texte(simL, SITE);
    /* petites péniches en complément : le SMS garde le lien du devis demandé, les autres sont dans l'e-mail (SMS court) */
    const comp = liste.filter(d => d.complementaire), dem = liste.filter(d => !d.complementaire);
    const sms = comp.length && dem.length ? `Magnolia Traiteur : ${dem.length > 1 ? 'vos devis sont prêts' : 'votre devis est prêt'}. ${dem.map(d => `${d.titre || d.numero} (${euros(totaux(d).ttcCents)}) : ${SITE}/devis/${d.token}`).join(' · ')}. Nous vous proposons aussi ${comp.length > 1 ? comp.length + ' petites péniches' : 'une petite péniche'} : voir notre e-mail.`
      : plusieurs ? `Magnolia Traiteur : vos ${liste.length} devis sont prêts. ${liste.map((d, i) => `${d.titre || 'Proposition ' + LETTRES[i]} (${euros(totaux(d).ttcCents)}) : ${SITE}/devis/${d.token}`).join(' · ')}`
      : `Magnolia Traiteur : votre devis ${liste[0].numero} (${euros(totaux(liste[0]).ttcCents)} TTC) est prêt. Consultez-le en ligne : ${SITE}/devis/${liste[0].token}`;
    return { sujet, html, text, sms };
  }
  A.post('/actions/envoyer-devis-groupe', sameSite, json, wrap(async (req, res) => {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(x => s(x, 40)))].slice(0, 20);
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins un devis.' });
    const liste = [];
    for (const id of ids) {
      const d = await store.get('devis/' + id);
      if (!d || !(await voitDoc(req, 'devis', id))) return res.status(404).json({ error: 'Devis introuvable.' });
      if (!(d.lignes || []).length) return res.status(400).json({ error: `Le devis ${d.numero} est vide.` });
      const err = controleMarge(d); if (err.length) return res.status(400).json({ error: `Devis ${d.numero} : marge négative bloquée. ` + err.join(' ') });
      liste.push(d);
    }
    if (new Set(liste.map(d => d.clientId)).size > 1) return res.status(400).json({ error: 'Les devis cochés ne sont pas pour le même client.' });
    const cl = await store.get('clients/' + liste[0].clientId);
    if (!cl?.email) return res.status(400).json({ error: 'Ce client n’a pas d’e-mail.' });
    liste.sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
    const R = (await cat.get()).reglages, msg = s(req.body?.message, 2000), canaux = (req.body?.canaux || ['email']).filter(x => ['email', 'sms'].includes(x));
    if (req.body?.apercu) { const m = messageDevis(cl, liste, msg, R, await cat.get()); return res.json({ apercu: true, a: cl.email, tel: cl.tel || '', ...m, html: await signer(m.html, { signature: req.ctx }) }); }
    const envoi = await envoyerDevisGroupe(liste, { canaux, message: msg, par: req.ctx.name, signature: req.ctx, ctx: req.ctx });
    res.json({ ok: true, nb: liste.length, test: !brevo.live, copie: await copieDevis(req, liste, envoi) });
  }));
  /* plusieurs devis du même client dans UN seul e-mail (+ un SMS) : bouton « Envoyer les N devis », ou l'IA (devis lieu + devis traiteur
     des portails de lieux, Jean-Luc 2026-12-15). Mode essai de la Boîte mail : vers l'adresse d'essai, sans SMS. */
  /* texte de l'e-mail « lieu + traiteur, 2 devis » (envoi automatique de la Boîte mail et reprise des brouillons) */
  function messageDeuxDevis({ rmp, portail, lieu, e, t1, t2, indicatif = false }) {
    const debut = rmp ? rmp.texte + '\n\n' : '';
    return `${debut}Merci pour votre demande${portail ? ' reçue par ' + portail : ''} concernant « ${lieu.nom} »${e.date ? ' pour le ' + dateFr(e.date) : ''}${+e.invites ? ' (' + e.invites + ' invités)' : ''}. ${indicatif ? `Vous trouverez ci-dessous notre devis pour la location du lieu (${euros(t1)} TTC). Nous y joignons, simplement à titre indicatif, un devis traiteur complémentaire (${euros(t2)} TTC), au cas où vous auriez besoin d’un traiteur : il est facultatif et ajustable.` : `Vous trouverez ci-dessous nos deux devis : la location du lieu (${euros(t1)} TTC) et notre proposition traiteur (${euros(t2)} TTC).`} Ils sont indépendants : vous pouvez les consulter et les signer en ligne séparément.\nN’hésitez pas à nous appeler pour toute question : nous serons ravis de vous conseiller.`;
  }
  async function envoyerDevisGroupe(liste, { canaux = ['email'], message = '', par = '', signature, ia = false, essaiA = '', ctx = null } = {}) {
    const cl0 = await store.get('clients/' + liste[0].clientId);
    const cl = essaiA ? { ...cl0, email: essaiA, tel: '' } : cl0;
    if (essaiA) canaux = canaux.filter(x => x === 'email');
    const c = await cat.get(), R = c.reglages, m = messageDevis(cl, liste, s(message, 4000), R, c);
    const signe = signature || par || (typeof liste[0].commercial === 'string' ? liste[0].commercial : liste[0].commercial?.nom) || undefined;
    const courrier = canaux.includes('email') ? { signature: signe, to: cl.email, name: cl.nom, demandeId: liste[0].demandeId, replyTo: R.email, subject: (essaiA ? '[ESSAI – non envoyé au client] ' : '') + m.sujet, html: m.html, text: m.text } : null;
    const parti = courrier && await brevo.sendEmail(courrier);
    if (canaux.includes('sms') && cl.tel) await brevo.sendSms({ to: cl.tel, demandeId: liste[0].demandeId, content: m.sms });
    const now = new Date().toISOString(), qui = ia ? 'IA' : par;
    for (const d of liste) {
      const st = d.statut === 'accepte' ? 'accepte' : 'envoye', ev = await figerEnvoi(d, { at: now, canaux, par: qui, groupe: liste.length > 1 ? liste.map(x => x.numero) : undefined, ...(ia ? { ia: true } : {}), ...(essaiA ? { essai: essaiA } : {}) }, st);
      await store.set('devis/' + d.id, { ...d, statut: st, envoyeLe: d.envoyeLe || now, envois: [...(d.envois || []), ev] });
      if (d.demandeId) await changerStatut(d.demandeId, 'devis_envoye', ia ? 'IA (envoi automatique)' : par);
      if (ctx) audit(ctx, 'devis envoyé', 'devis/' + d.id, liste.length > 1 ? `${d.numero} (envoi groupé de ${liste.length})` : d.numero);
    }
    return { liens: liste.map(d => `${SITE}/devis/${d.token}`), ttcCents: liste.reduce((t, d) => t + totaux(d).ttcCents, 0), courrier, parti };
  }
  /* envoi d'un devis au client (bouton « Envoyer le devis », ou envoi automatique par l'IA) */
  async function envoyerDevis(d, { canaux = ['email'], message = '', par = '', ia = false, essaiA = '' } = {}) {
    /* dernier filet (Jean-Luc 2026-12-15) : l'IA n'envoie jamais un devis sans prestation (seulement livraison ou frais) */
    if (ia && !lignesVendues(d.lignes).length) throw new Error('envoi automatique bloqué : ' + SANS_PRESTATION);
    const cl0 = await store.get('clients/' + d.clientId);
    /* mode essai de la Boîte mail : l'e-mail part vers l'expéditeur de l'essai, jamais vers le vrai client, et pas de SMS */
    const cl = essaiA ? { ...cl0, email: essaiA, tel: '' } : cl0;
    if (essaiA) canaux = canaux.filter(x => x === 'email');
    const c = await cat.get(); const R = c.reglages;
    const lien = `${SITE}/devis/${d.token}`;
    const t = totaux(d);
    const now = new Date().toISOString();
    const msg = s(message, 2000);
    const courrier = canaux.includes('email') ? { signature: par || (typeof d.commercial === 'string' ? d.commercial : d.commercial?.nom) || undefined, to: cl.email, name: cl.nom, demandeId: d.demandeId, replyTo: R.email, subject: `${essaiA ? '[ESSAI – non envoyé au client] ' : ''}Votre devis ${d.estimatif ? 'estimatif ' : ''}Magnolia Traiteur ${d.numero}`,
      html: MRL.cadre({ contenu: `<p>Bonjour ${esc((cl.nom || '').split(' ')[0])},</p>${FCHOIX.bandeauHtml(d)}${msg ? `<p>${esc(msg).replace(/\n/g, '<br>')}</p>` : `<p>Voici votre devis pour votre ${esc(String(d.evenement?.type || 'événement').toLowerCase())}${d.evenement?.date ? ' du ' + esc(dateFr(d.evenement.date)) : ''} : <b>${euros(t.ttcCents)} TTC</b>.</p>`}${lieuxMailHtml(c, d)}${photosMailHtml(c, d)}<p><a href="${lien}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">Consulter mon devis</a></p><p>Il est valable jusqu’au ${esc(dateFr(d.validiteJusquau))}.</p>${P4.pourDevis({ ...d, statut: 'envoye' }, { cl: cl0, ttcCents: t.ttcCents }).ok ? P4.mailHtml() : ''}${offreTraiteurMail(c, [d]).html}${LSIM.html(LSIM.duDevis(c, [d]), SITE)}<p>Retrouvez tous vos devis et factures dans <a href="${SITE}/espace-client">votre espace client</a>.</p><p>L’équipe Magnolia Traiteur<br>${esc(R.telephone)}</p>`, R, siteUrl: SITE }),
      text: `Votre devis ${d.numero} : ${lien}` + offreTraiteurMail(c, [d]).texte + LSIM.texte(LSIM.duDevis(c, [d]), SITE) } : null;
    const parti = courrier && await brevo.sendEmail(courrier);
    if (canaux.includes('sms') && cl.tel) await brevo.sendSms({ to: cl.tel, demandeId: d.demandeId, content: d.estimatif ? `Magnolia Traiteur : suite à votre demande, votre devis estimatif ${d.numero} (${euros(t.ttcCents)} TTC) est prêt. Un commercial vous contactera très vite. Consultez-le : ${lien}` : `Magnolia Traiteur : votre devis ${d.numero} (${euros(t.ttcCents)} TTC) est prêt. Consultez-le en ligne : ${lien}` });
    const st = d.statut === 'accepte' ? 'accepte' : 'envoye';
    const envoi = await figerEnvoi(d, { at: now, canaux, par: ia ? 'IA' : par, ...(ia ? { ia: true } : {}), ...(essaiA ? { essai: essaiA } : {}) }, st);
    await store.set('devis/' + d.id, { ...d, statut: st, envoyeLe: d.envoyeLe || now, envois: [...(d.envois || []), envoi] });
    if (d.demandeId) await changerStatut(d.demandeId, 'devis_envoye', ia ? 'IA (envoi automatique)' : par);
    return { lien, ttcCents: t.ttcCents, courrier, parti };
  }
  /* clé du lien interne « /devis-equipe/… » (lecture seule, ne compte pas comme une visite du client) */
  async function cleEquipeDe(d) {
    const cle = d.cleEquipe;
    if (cle && (await store.get('_devisequipe/' + sha(cle)))?.id === d.id) return cle; /* devis dupliqué : sa propre clé */
    const n = require('crypto').randomBytes(18).toString('base64url');
    await store.set('_devisequipe/' + sha(n), { id: d.id });
    return n;
  }
  /* case « M'envoyer une copie » (Jean-Luc 2026-12-24) : après l'envoi au client, le même e-mail part à la personne connectée, à part
     (le client ne le voit pas). Les liens du client y sont remplacés par le lien interne : ouvrir la copie ne marque pas le devis
     « vu » et ne permet ni de le signer ni de le payer. Renvoie l'adresse servie, '' si pas de copie. */
  async function copieDevis(req, liste, { courrier, parti } = {}) {
    const a = String(req.ctx.email || '').trim();
    if (req.body?.copie !== true || !courrier || parti?.error || parti?.skipped || !isEmail(a)) return '';
    try {
      let html = await signer(courrier.html, courrier), text = String(courrier.text || '');
      for (const { id } of liste) {
        const d = await store.get('devis/' + id), cle = await cleEquipeDe(d);
        await store.set('devis/' + id, { ...d, cleEquipe: cle, envois: (d.envois || []).map((e, i, l) => i === l.length - 1 ? { ...e, copie: a } : e) });
        const re = new RegExp(`https?://[^\\s"'<>]*${d.token}[^\\s"'<>]*`, 'g'), lien = `${SITE}/devis-equipe/${cle}`;
        html = html.replace(re, lien); text = text.replace(re, lien);
      }
      const note = `Copie de l’e-mail envoyé à ${courrier.name ? courrier.name + ' ' : ''}(${courrier.to}). Les liens vous montrent le devis en lecture seule : le client n’est pas marqué comme l’ayant ouvert.`;
      const bandeau = `<p style="margin:0 0 16px;padding:10px 14px;background:#f6f1e8;border:1px solid #d9c6a2;border-radius:6px;font-family:Arial,sans-serif;font-size:13px;color:#5d6661">${esc(note)}</p>`;
      html = /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, x => x + bandeau) : bandeau + html;
      const r = await brevo.sendEmail({ equipe: true, to: a, name: req.ctx.name || undefined, replyTo: courrier.replyTo, subject: '[Copie] ' + courrier.subject, html, text: note + '\n\n' + text });
      return r?.error || r?.skipped ? '' : a;
    } catch (e) { log.warn?.('[copie devis]', e.message); return ''; } /* le devis est déjà parti au client : la copie ne doit jamais faire échouer l'envoi */
  }
  A.post('/actions/envoyer-devis/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    const err = controleMarge(d);
    if (err.length) return res.status(400).json({ error: 'Marge négative bloquée : ' + err.join(' ') });
    if (!(d.lignes || []).length) return res.status(400).json({ error: 'Le devis est vide.' });
    const cl = await store.get('clients/' + d.clientId);
    if (!cl?.email) return res.status(400).json({ error: 'Ce devis n’a pas de client avec un e-mail.' });
    const envoi = await envoyerDevis(d, { canaux: req.body?.canaux || ['email'], message: req.body?.message, par: req.ctx.name });
    audit(req.ctx, 'devis envoyé', 'devis/' + d.id, d.numero);
    res.json({ ok: true, lien: envoi.lien, test: !brevo.live, copie: await copieDevis(req, [d], envoi) });
  }));

  /* « 👥 Envoyer à une autre personne » (Jean-Luc 2026-12-18) : le lien du devis par SMS et/ou e-mail à un commercial, un collègue,
     un partenaire… Le devis n'est PAS marqué envoyé au client et le client ne reçoit rien ; l'envoi est noté sur le devis (partages). */
  A.post('/actions/partager-devis/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d || !(await voitDoc(req, 'devis', d.id))) return res.status(404).json({ error: 'Devis introuvable.' });
    if (!(d.lignes || []).length) return res.status(400).json({ error: 'Le devis est vide.' });
    const tel = s(req.body?.tel, 30).trim(), email = s(req.body?.email, 160).trim().toLowerCase(), nom = s(req.body?.nom, 80).trim(), msg = s(req.body?.message, 600).trim();
    if (!tel && !email) return res.status(400).json({ error: 'Indiquez un numéro de portable et/ou une adresse e-mail.' });
    if (email && !isEmail(email)) return res.status(400).json({ error: 'Adresse e-mail invalide.' });
    if (tel && String(tel).replace(/\D/g, '').length < 9) return res.status(400).json({ error: 'Numéro de portable invalide.' });
    const cle = await cleEquipeDe(d);
    const lien = `${SITE}/devis-equipe/${cle}`;
    const cl = d.clientId ? await store.get('clients/' + d.clientId) : null, t = totaux(d), R = (await cat.get()).reglages;
    const quoi = `devis ${d.numero}${cl?.nom ? ' de ' + cl.nom : ''} (${euros(t.ttcCents)} TTC)`, par = req.ctx.name || 'l’équipe';
    const canaux = [];
    if (tel) { await brevo.sendSms({ to: tel, demandeId: d.demandeId, content: `Magnolia Traiteur : ${par} vous transmet le ${quoi}.${msg ? ' ' + msg : ''} ${lien}` }); canaux.push('sms'); }
    if (email) {
      await brevo.sendEmail({ signature: req.ctx, to: email, name: nom || undefined, replyTo: R.email, subject: `Devis ${d.numero}${cl?.nom ? ' · ' + cl.nom : ''} · Magnolia Traiteur`,
        html: `<p>Bonjour${nom ? ' ' + esc(prenomDe(nom)) : ''},</p><p>${esc(par)} vous transmet le ${esc(quoi)}${d.evenement?.date ? ', pour le ' + esc(dateFr(d.evenement.date)) : ''}.</p>${msg ? `<p>${esc(msg).replace(/\n/g, '<br>')}</p>` : ''}<p><a href="${lien}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">Voir le devis</a></p><p style="color:#777;font-size:13px">Lien interne : vous voyez le devis comme le client, sans pouvoir le signer.</p>`,
        text: `${par} vous transmet le ${quoi}.${msg ? '\n' + msg : ''}\n${lien}` });
      canaux.push('email');
    }
    const partage = { at: new Date().toISOString(), par, nom, tel, email, canaux };
    const d2 = await store.get('devis/' + d.id) || d;
    await store.set('devis/' + d.id, { ...d2, cleEquipe: cle, partages: [...(d2.partages || []), partage].slice(-50) });
    audit(req.ctx, 'devis transmis', 'devis/' + d.id, `${d.numero} → ${[nom, tel, email].filter(Boolean).join(' · ')}`);
    res.json({ ok: true, lien, test: !brevo.live });
  }));

  /* « 💳 Renvoyer le devis au client avec lien de paiement » (Jean-Luc, 2026-11-29) : carte, virement et / ou espèces à la livraison */
  A.get('/actions/paiement-devis/:id', wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    const R = (await cat.get()).reglages, t = totaux(d), ac = regleAcompte(t.ttcCents, d, R.tarifs || {}), dispo = PAY.moyensDispo(d, R);
    res.json({ ttcCents: t.ttcCents, acompte: ac, carte: dispo.carte, virement: dispo.virement, plafondEspecesCents: PAY.PLAFOND_ESPECES_CENTS, phraseEspeces: PAY.PHRASE_ESPECES, dernier: d.paiementDemande || null });
  }));
  A.post('/actions/envoyer-paiement/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    if (!(d.lignes || []).length) return res.status(400).json({ error: 'Le devis est vide.' });
    const err = controleMarge(d);
    if (err.length) return res.status(400).json({ error: 'Marge négative bloquée : ' + err.join(' ') });
    const cl = await store.get('clients/' + d.clientId);
    if (!cl) return res.status(400).json({ error: 'Choisissez d’abord le client du devis.' });
    const c = await cat.get(), R = c.reglages, t = totaux(d);
    const p = PAY.demande(req.body || {}, d, R, t.ttcCents);
    if (p.erreur) return res.status(400).json({ error: p.erreur });
    const lien = `${SITE}/devis/${d.token}`;
    const m = PAY.mail(cl, d, R, p, { message: s(req.body?.message, 2000), ttcCents: t.ttcCents, lien });
    if (req.body?.apercu) return res.json({ apercu: true, a: cl.email || '', tel: cl.tel || '', ...m, html: await signer(m.html, { signature: req.ctx }) });
    const canaux = (Array.isArray(req.body?.canaux) ? req.body.canaux : ['email']).filter(k => ['email', 'sms'].includes(k));
    if (!canaux.length) return res.status(400).json({ error: 'Choisissez e-mail et/ou SMS.' });
    if (canaux.includes('email') && !isEmail(cl.email)) return res.status(400).json({ error: 'Ce client n’a pas d’adresse e-mail : complétez sa fiche.' });
    if (canaux.includes('sms') && !cl.tel) return res.status(400).json({ error: 'Ce client n’a pas de téléphone : complétez sa fiche.' });
    const courrier = canaux.includes('email') ? { signature: req.ctx, to: cl.email, name: cl.nom, demandeId: d.demandeId, replyTo: R.email, subject: m.sujet, html: m.html, text: m.text } : null;
    const parti = courrier && await brevo.sendEmail(courrier);
    if (canaux.includes('sms')) await brevo.sendSms({ to: cl.tel, content: m.sms });
    const now = new Date().toISOString();
    const paiementDemande = { ...p, at: now, par: req.ctx.name || '' };
    const st = d.statut === 'accepte' ? 'accepte' : 'envoye', ev = await figerEnvoi({ ...d, paiementDemande }, { at: now, canaux, par: req.ctx.name, paiement: paiementDemande }, st);
    await store.set('devis/' + d.id, { ...d, statut: st, envoyeLe: d.envoyeLe || now, paiementDemande, envois: [...(d.envois || []), ev] });
    if (d.demandeId && d.statut !== 'accepte') await changerStatut(d.demandeId, 'devis_envoye', req.ctx.name);
    audit(req.ctx, 'devis renvoyé avec paiement', 'devis/' + d.id, `${d.numero} · ${PAY.resume(p)}`);
    res.json({ ok: true, lien, test: !brevo.live, copie: await copieDevis(req, [d], { courrier, parti }) });
  }));

  /* ---------- envoi automatique (Jean-Luc, 2026-11-24) : demande du site complète (produits du catalogue avec prix, quantités
     au minimum, choix faits, date, invités, adresse, téléphone) → devis créé et envoyé tout de suite, quel que soit le montant ;
     l'équipe est prévenue pour rappeler le client. Sinon la demande reste dans « Demandes de devis », avec la raison. ---------- */
  const IA_CTX = { uid: 'ia', name: 'IA', email: '' };
  /* raison affichée quand un devis automatique ne contient aucune prestation chiffrée (Jean-Luc 2026-12-15) */
  const SANS_PRESTATION = 'aucune prestation chiffrée dans le devis (seulement la livraison ou des frais) : rappeler le client';
  /* commande directe de plateaux repas (Jean-Luc, 2026-12-01) : la demande devient aussitôt une commande validée (devis 'accepte'),
     la cuisine est prévenue (alerterPlateaux), le client reçoit sa commande et comment la régler */
  const SITE_CTX = { uid: 'site', name: 'Commande en ligne', email: '' };
  async function commanderPlateaux(demande, b = {}) {
    const c = await cat.get(), R = c.reglages, now = new Date().toISOString();
    await store.set('demandes/' + demande.id, { ...demande, priseEnCharge: { at: now, par: '', quoi: 'commande de plateaux repas en ligne' } });
    const horCmd = demande.evenement?.horaire || CMDP.HORAIRE; /* créneau choisi : « Livraison entre 10 h et 11 h » ou « … 11 h et 12 h » */
    /* « 3 plateaux repas et 2 coffrets à partager » (coffrets pris avec les plateaux, Jean-Luc 2026-12-03) */
    const quoi = CMDP.quoiCommande(+demande.evenement?.invites || 0, (demande.lignes || []).filter(l => l.avecPlateaux).reduce((t, l) => t + (+l.qte || 0), 0));
    const id = await devisDepuisDemande({ ...demande, priseEnCharge: true }, SITE_CTX, { commercial: null, titre: 'Commande de plateaux repas', statut: 'accepte', envoyeLe: now, accepteLe: now,
      validiteJusquau: demande.evenement.date, acomptePct: 100,
      intro: `Merci pour votre commande de ${quoi}, livrée le ${dateFr(demande.evenement.date)}, ${horCmd.toLowerCase()}, à l’adresse indiquée.`,
      conditions: demande.commandePlateaux?.paiement === 'bon' ? `Commande ferme, passée en ligne, entièrement offerte par un bon d’achat : rien à régler. ${horCmd} à l’adresse indiquée.` : demande.commandePlateaux?.paiement === 'compte' ? `Commande ferme, passée en ligne par un client en compte. Facture payable à ${COMPTE_DELAI_JOURS} jours. ${horCmd} à l’adresse indiquée.` : demande.commandePlateaux?.paiement === 'especes' ? `Commande ferme, passée en ligne. Règlement de la totalité en espèces à la livraison, au livreur. ${CMDP.APPOINT} ${horCmd} à l’adresse indiquée.` : `Commande ferme, passée en ligne. Règlement de la totalité à la commande, par carte bancaire ou par virement instantané (paiement immédiat). ${horCmd} à l’adresse indiquée.`,
      commandeDirecte: { at: now, paiement: demande.commandePlateaux?.paiement || 'virement', cgv: true, ip: demande.ip || '' } });
    const d = await store.get('devis/' + id), ttcCents = totaux(d).ttcCents;
    const pay = demande.commandePlateaux?.paiement || 'virement', esp = pay === 'especes';
    /* espèces : le montant à encaisser part sur le bon de livraison (sans caution par empreinte de carte pour les plateaux) */
    if (esp) { d.paiementDemande = { especes: true, especesCents: ttcCents, montantCents: 0, cautionCents: 0, sansCaution: true, plateaux: true, at: d.accepteLe || new Date().toISOString(), par: 'Commande en ligne' }; await store.set('devis/' + id, d); }
    const dd = (await store.get('demandes/' + demande.id)) || demande;
    await store.set('demandes/' + demande.id, { ...dd, statut: 'commande', devisAuto: { essaye: now, envoye: true, devisId: id, numero: d.numero, ttcCents, raisons: [], commande: true } });
    audit(SITE_CTX, 'commande de plateaux repas en ligne', 'devis/' + id, d.numero);
    await SPL.decompter(store, id, cat).catch(e => log.error?.('[stock plateaux]', e)); /* stock des plateaux : retiré tout de suite */
    alerterCommande(id, { quoi: 'a commandé des plateaux repas, commande' }); /* la cuisine (CRM › Plateaux repas › Qui prévenir) + SMS « commande validée » */
    const lien = `${SITE}/devis/${d.token}`, ct = demande.contact || {}, e = demande.evenement || {};
    const recap = (d.lignes || []).map(l => `<li>${esc(l.designation)} — ${esc(qteUnite(l.qte, l.unite))} · ${euros(Math.round(l.qte * l.puCents))}</li>`).join('');
    brevo.sendEmail({ to: ct.email, name: ct.nom, replyTo: R.email, subject: `Magnolia Traiteur : votre commande de plateaux repas ${d.numero}`,
      html: `<div style="font-family:Arial,sans-serif;color:#1f2a24;line-height:1.5"><p>Bonjour ${esc(String(ct.nom || '').split(' ')[0])},</p><p>Merci pour votre commande ! Vos ${esc(quoi)} seront livrés le <b>${esc(dateFr(e.date))}</b>, ${esc(horCmd.toLowerCase())}, au ${esc(e.adresse)}, ${esc(e.cp)} ${esc(e.ville)}.</p><ul>${recap}</ul><p>Total : <b>${euros(ttcCents)} TTC</b>.</p>${CMDP.blocHtml(d, R, ttcCents, { mail: true, email: ct.email })}<p><a href="${lien}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">Voir ma commande</a></p><p>À très vite,<br>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p></div>`,
      text: `Merci pour votre commande ${d.numero} : ${euros(ttcCents)} TTC, livrée le ${dateFr(e.date)} ${horCmd.replace(/^Livraison /, '')}.${esp ? ` Règlement en espèces au livreur. ${CMDP.APPOINT}` : ''} Votre commande${esp ? '' : ' et le règlement'} : ${lien}` }).catch(e2 => log.error?.(e2));
    if (ct.tel) brevo.sendSms({ to: ct.tel, content: pay === 'compte' ? `Magnolia Traiteur : merci pour votre commande ${d.numero} (${euros(ttcCents)} TTC), livree le ${dateFr(e.date)} ${horCmd.replace(/^Livraison /, '')}. Client en compte : facture a 30 jours. Details : ${lien}` : esp ? `Magnolia Traiteur : merci pour votre commande ${d.numero}, livree le ${dateFr(e.date)} ${horCmd.replace(/^Livraison /, '')}. A regler en especes au livreur : ${euros(ttcCents)}. Merci de prevoir l'appoint si possible. Details : ${lien}` : `Magnolia Traiteur : merci pour votre commande ${d.numero} (${euros(ttcCents)} TTC), livree le ${dateFr(e.date)} ${horCmd.replace(/^Livraison /, '')}. Reglement et details : ${lien}` }).catch(() => {});
    alerterDemande(demande, { envoye: true, ttcCents }, `🍱 Commande de plateaux repas ${d.numero} : ${ct.nom}${ct.societe ? ' (' + ct.societe + ')' : ''}`,
      `<p><b>${esc(ct.nom)}</b> ${esc(ct.societe || '')} · ${esc(ct.email)} · ${esc(ct.tel)}</p><p>${esc(quoi)} · le ${esc(dateFr(e.date))} · ${esc(horCmd)}<br>${esc(e.adresse)}, ${esc(e.cp)} ${esc(e.ville)}</p><ul>${recap}</ul><p>Total : <b>${euros(ttcCents)} TTC</b> · paiement choisi : <b>${esc(CMDP.nomPaiement(pay))}</b>${pay === 'compte' ? ' (facture à 30 jours, rien à encaisser)' : esp ? ` : <b>${euros(ttcCents)} à encaisser par le livreur</b> (appoint demandé)` : ' (à vérifier à réception)'}</p><p><a href="${SITE}/admin#/devis/${id}">Ouvrir la commande</a></p>`,
      `Magnolia : commande plateaux ${d.numero} de ${ct.nom}, ${quoi} le ${dateFr(e.date)}, ${euros(ttcCents)} (${esp ? 'especes a la livraison' : pay === 'compte' ? 'client en compte' : pay === 'carte' ? 'carte' : 'virement'}).`).catch(() => {});
    return { ok: true, ref: demande.ref, commande: true, numero: d.numero, totalEstimeCents: ttcCents, lien: '/devis/' + d.token };
  }
  const DEVIS_AUTO_SMS = '06 58 22 69 69';
  /* devis des petites péniches en complément (server/peniches-complement.js), rattachés au devis principal ; brouillons, envoyés avec lui.
     lieux = lieux demandés + lieu du devis principal ; renvoie { principal, liste } relus dans la base */
  async function ajouterPeniches({ demande, principal, lieux, invites, ticketId = '' }) {
    const c = await cat.get(), liste = [], now = new Date().toISOString();
    for (const l of PCOMP.choisir(c.lieux, lieux, invites)) {
      const lignes = SECTIONS.ranger([LREMP.ligneLieu(l, LREMP.prixTtcCents(l))], slug => c.bySlug.get(slug));
      if (controleMarge({ lignes }).length) continue;
      const id = await devisDepuisDemande({ ...demande, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true, iaDraft: true, titre: PCOMP.titre(l), separe: 'lieu',
        complementaire: true, devisPrincipal: principal.id, intro: PCOMP.intro(l, +invites) });
      const d = await store.get('devis/' + id);
      /* daté juste avant le devis demandé : celui-ci reste le devis affiché de l'opportunité (« le plus récent ») */
      const createdAt = new Date(Date.parse(principal.createdAt) - 1 - liste.length).toISOString();
      await store.set('devis/' + id, { ...d, lignes, evenement: { ...(d.evenement || {}), lieu: l.nom }, createdAt, updatedAt: now, canal: principal.canal || demande.canal, ...(ticketId ? { ticketId } : {}), ...(principal.offreTraiteur && !principal.offreTraiteur.applique ? { offreTraiteur: principal.offreTraiteur } : {}) });
      liste.push(await store.get('devis/' + id));
    }
    if (!liste.length) return { principal, liste };
    const lieuP = (lieux || []).filter(Boolean).pop(), seul = !(principal.lignes || []).some(l => l.type !== 'titre' && !/^lieu-/.test(l.produit || ''));
    await store.set('devis/' + principal.id, { ...principal, complements: liste.map(d => d.id), titre: principal.titre || (seul ? DSEP.titres(lieuP).lieu : `Votre demande à « ${lieuP.nom} »`) });
    return { principal: await store.get('devis/' + principal.id), liste };
  }
  /* la phrase des compléments vient avant « N'hésitez pas à nous appeler » (ou « Un membre de notre équipe… »), sinon à la fin */
  const avecPeniches = (message, liste) => {
    if (!liste.length) return message;
    const p = PCOMP.phrase(liste.map(d => ({ nom: d.evenement.lieu, ttc: euros(totaux(d).ttcCents) }))), k = message.search(/\n+(N’hésitez pas à nous appeler|Un membre de notre équipe)/);
    return k < 0 ? message + '\n\n' + p : message.slice(0, k) + '\n\n' + p + '\n\n' + message.slice(k).trimStart();
  };
  const alertePeniches = liste => liste.length ? `<p>🛥 En complément, dans le même e-mail : ${liste.map(d => `<a href="${SITE}/admin#/devis/${d.id}">${esc(d.numero)}</a> ${esc(d.evenement.lieu)} (${euros(totaux(d).ttcCents)} TTC)`).join(' et ')}.</p>` : '';
  /* un devis seul, ou le devis demandé + ses compléments dans un seul e-mail (+ un SMS) ; ttcCents = le devis demandé seulement */
  async function envoyerAvecPeniches(dv, liste, { canaux, message, essaiA = '' }) {
    if (!liste.length) return envoyerDevis(dv, { canaux, message, ia: true, essaiA });
    const { liens } = await envoyerDevisGroupe([dv, ...liste], { canaux, message: avecPeniches(message, liste), ia: true, essaiA });
    for (const d of liste) audit(IA_CTX, 'devis envoyé automatiquement (péniche en complément)', 'devis/' + d.id, `${d.numero} · ${d.evenement.lieu}`);
    return { lien: liens[0], ttcCents: totaux(dv).ttcCents };
  }
  /* demande du site pour un lieu fermé (Champs-Élysées → Loft de Tito, Jean-Luc 2026-12-15) : devis du lieu de remplacement envoyé tout de suite
     au client, avec le texte de la fiche du lieu fermé ; mêmes garde-fous que l'envoi automatique (interrupteur, date, invités, prix, marge).
     Sinon le devis reste en brouillon, avec la raison, dans Nouvelles opportunités. */
  async function devisLieuRemplace(demande, rmp) {
    const c = await cat.get(), R = c.reglages, T = R.tarifs || {}, now = new Date().toISOString();
    const auto = { essaye: now, lieuRemplace: true };
    if (R.devisAuto === false) return { ...auto, envoye: false, raisons: ['envoi automatique désactivé dans le back-office'] };
    const cl = await store.get('clients/' + demande.clientId), lieu = rmp.par, prix = LREMP.prixTtcCents(lieu), e = demande.evenement || {};
    const libre = async () => { const dd = (await store.get('demandes/' + demande.id)) || demande; const { priseEnCharge: _p, ...x } = dd; await store.set('demandes/' + demande.id, { ...x, commercial: demande.commercial || '' }); };
    const id = await devisDepuisDemande({ ...demande, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true, iaDraft: true, lieuRemplace: demande.lieuRemplace,
      intro: `Madame, Monsieur, merci pour votre demande. « ${LREMP.nomCourt(rmp.de.nom)} » n’étant pas disponible actuellement, voici notre proposition pour votre ${String(e.type || 'événement').toLowerCase()} à « ${lieu.nom} ».` });
    const d = await store.get('devis/' + id);
    /* dans un de nos lieux : jamais de frais de livraison (règle de la Boîte mail, Jean-Luc 2026-12-09) */
    let lignes = (d.lignes || []).filter(l => !/^lieu-/.test(String(l.produit || '')) && (l.type === 'titre' || !estLivraison(l)));
    lignes.unshift(LREMP.ligneLieu(lieu, prix));
    lignes = SECTIONS.ranger(marquerPersonnel(lignes, c), slug => c.bySlug.get(slug));
    await store.set('devis/' + id, { ...d, lignes, evenement: { ...(d.evenement || {}), lieu: lieu.nom }, updatedAt: now });
    const { principal: dv, liste: comp } = await ajouterPeniches({ demande, principal: await store.get('devis/' + id), lieux: [rmp.de, lieu], invites: e.invites });
    if (comp.length) auto.complements = comp.map(d => d.id);
    const r = [], jours = +(T.devisAutoDelaiJours ?? 2);
    if (!isEmail(cl?.email)) r.push('fiche client sans e-mail');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) r.push('date de l’événement manquante');
    else if ((Date.parse(e.date + 'T12:00:00') - Date.parse(now.slice(0, 10) + 'T12:00:00')) / 86400e3 < jours) r.push(`événement dans moins de ${jours} jours : disponibilité à vérifier`);
    if (!(+e.invites > 0)) r.push('nombre d’invités manquant');
    if (!prix) r.push(`le lieu « ${lieu.nom} » n’a pas de tarif (Back-office › Lieux › Prix affiché)`);
    if (lieu.capacite && +e.invites > +lieu.capacite) r.push(`${e.invites} invités pour « ${lieu.nom} » (${lieu.capacite} personnes maximum)`);
    if ((dv.lignes || []).some(l => l.type !== 'titre' && !l.promo && !(+l.puCents > 0))) r.push('une prestation de la sélection n’a pas de prix (sur devis)');
    if (!lignesVendues(dv.lignes).length) r.push(SANS_PRESTATION);
    r.push(...controleMarge(dv));
    if (r.length) { await libre(); return { ...auto, envoye: false, devisId: id, raisons: [...new Set(r)] }; }
    const ttc0 = totaux(dv).ttcCents;
    const { lien, ttcCents } = await envoyerAvecPeniches(dv, comp, { canaux: ['email', ...(cl.tel ? ['sms'] : [])],
      message: LREMP.message(rmp, { ttc: euros(ttc0), date: e.date ? dateFr(e.date) : '', invites: +e.invites || 0 }) });
    audit(IA_CTX, 'devis envoyé automatiquement (lieu remplacé)', 'devis/' + id, `${dv.numero} · ${rmp.mention}`);
    const ct = demande.contact || {};
    await alerterDemande(demande, { envoye: true, ttcCents }, `🔁 ${rmp.mention} : devis ${dv.numero} envoyé par l’IA à ${ct.nom}`,
      `<p>Le client demandait <b>${esc(LREMP.nomCourt(rmp.de.nom))}</b> : l’IA lui a envoyé le devis <b>${esc(dv.numero)}</b> (${euros(ttcCents)} TTC) pour <b>${esc(lieu.nom)}</b>, avec le message prévu sur la fiche du lieu.</p>${alertePeniches(comp)}<p><b>Merci de rappeler le client</b> : <b>${esc(ct.nom)}</b> ${esc(ct.societe || '')} · <a href="tel:${esc(ct.tel)}">${esc(ct.tel)}</a> · ${esc(ct.email)}</p><p>${esc(e.type)} · ${esc(dateFr(e.date))} · ${e.invites} invités</p>${demande.message ? `<p>Message du client : « ${esc(demande.message)} »</p>` : ''}<p><a href="${SITE}/admin#/devis/${id}">Ouvrir le devis</a> · <a href="${lien}">Voir ce que voit le client</a></p>`,
      `Magnolia : ${rmp.mention}. Devis ${dv.numero} (${euros(ttcCents)}) envoyé par l'IA à ${ct.nom}, ${e.invites} pers. le ${dateFr(e.date)}. Rappelez le client : ${ct.tel}. Devis :`, { lienSms: lien }).catch(() => null);
    await libre();
    return { ...auto, envoye: true, devisId: id, numero: dv.numero, ttcCents, raisons: [] };
  }
  async function devisAutomatique(demande) {
    const c = await cat.get(), R = c.reglages;
    const auto = { essaye: new Date().toISOString() };
    if (R.devisAuto === false) return { ...auto, envoye: false, raisons: ['envoi automatique désactivé dans le back-office'] };
    const raisons = raisonsDevisManuel(demande, c, R.tarifs || {});
    if (raisons.length) return { ...auto, envoye: false, raisons };
    const cl = await store.get('clients/' + demande.clientId);
    if (!cl?.email) return { ...auto, envoye: false, raisons: ['fiche client sans e-mail'] };
    /* la demande reste dans « Nouvelles opportunités » pendant tout l'envoi (plus de passage éclair dans « Opportunités en cours ») */
    const id = await devisDepuisDemande({ ...demande, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true,
      intro: `Madame, Monsieur, merci pour votre demande. Voici notre proposition pour votre ${String(demande.evenement?.type || 'événement').toLowerCase()}, établie aussitôt à partir de votre sélection.` });
    const d = await store.get('devis/' + id);
    const err = [...controleMarge(d), ...(lignesVendues(d.lignes).length ? [] : [SANS_PRESTATION])];
    if (err.length) {
      await store.set('demandes/' + demande.id, { ...demande });
      return { ...auto, envoye: false, devisId: id, raisons: err };
    }
    const { lien, ttcCents } = await envoyerDevis(d, { canaux: ['email', ...(cl.tel ? ['sms'] : [])], ia: true,
      message: `Merci d’avoir pensé à Magnolia Traiteur${demande.evenement?.date ? ' pour votre réception du ' + dateFr(demande.evenement.date) : ''}. Votre devis est prêt : ${euros(totaux(d).ttcCents)} TTC. Vous pouvez le consulter et le signer en ligne dès maintenant.\n\nRien n’est figé : nous pouvons l’ajuster avec vous, selon vos envies, votre budget ou le nombre d’invités. Un membre de notre équipe vous appellera très prochainement pour faire le point et répondre à vos questions.` }); /* seul e-mail du client, reprend l'accusé de réception (Jean-Luc, 2026-12-16) */
    audit(IA_CTX, 'devis envoyé automatiquement', 'devis/' + id, d.numero);
    const ct = demande.contact || {}, e = demande.evenement || {};
    const routage = await alerterDemande(demande, { envoye: true, ttcCents }, `✨ Devis ${d.numero} envoyé par l’IA à ${ct.nom} : à rappeler`,
      `<p>La demande <b>${esc(demande.ref)}</b> était complète : l’IA a créé le devis <b>${esc(d.numero)}</b> (${euros(ttcCents)} TTC) et l’a envoyé tout de suite au client, par e-mail${cl.tel ? ' et SMS' : ''}.</p><p><b>Merci de rappeler le client</b> : <b>${esc(ct.nom)}</b> ${esc(ct.societe || '')} · <a href="tel:${esc(ct.tel)}">${esc(ct.tel)}</a> · ${esc(ct.email)}</p><p>${esc(e.type)} · ${esc(dateFr(e.date))} · ${e.invites} invités · ${esc([e.cp, e.ville].filter(Boolean).join(' '))}</p>${demande.message ? `<p>Message du client : « ${esc(demande.message)} »</p>` : ''}<p><a href="${SITE}/admin#/devis/${id}">Ouvrir le devis</a> · <a href="${lien}">Voir ce que voit le client</a></p>`,
      `Magnolia : devis ${d.numero} (${euros(ttcCents)}) envoyé par l'IA à ${ct.nom}, ${e.invites} pers. le ${dateFr(e.date)}. Rappelez le client : ${ct.tel}. Devis :`, { lienSms: lien }).catch(() => null);
    /* SMS d'avertissement (Jean-Luc, 2026-11-25) : chaque devis parti tout seul est signalé à ce numéro (modifiable dans Demandes de devis) */
    const deja = new Set((routage?.destinataires || []).filter(x => x.canaux.includes('sms')).map(x => String(x.tel).replace(/\D/g, '').slice(-9)).filter(Boolean));
    for (const t of String(R.devisAutoSms ?? DEVIS_AUTO_SMS).split(/[,;]+/).map(x => x.trim()).filter(Boolean)) {
      if (deja.has(t.replace(/\D/g, '').slice(-9))) continue; /* déjà prévenu par les alertes de l'équipe */
      await brevo.sendSms({ to: t, lien: false, equipe: true, demandeId: demande.id, content: `Magnolia Traiteur : demande de devis reçue sur le site, devis envoyé par l'IA. ${ct.nom}, ${euros(ttcCents)} TTC, ${e.invites} pers. le ${dateFr(e.date)}. Tél. client : ${ct.tel}. Devis : ${lien}` }).catch(() => {});
    }
    /* la demande RESTE dans « Demandes de devis » (« devis rempli correctement, envoyé automatiquement ») jusqu'à ce qu'un commercial
       clique « Je prends ce client » : elle passe alors dans son Suivi client (Jean-Luc, 2026-12-01) */
    const dd = (await store.get('demandes/' + demande.id)) || demande; const { priseEnCharge: _p, ...libre } = dd;
    await store.set('demandes/' + demande.id, { ...libre, commercial: demande.commercial || '' });
    return { ...auto, envoye: true, devisId: id, numero: d.numero, ttcCents, raisons: [] };
  }
  /* ---------- Boîte mail partagée (Jean-Luc, 2026-12-09) : server/boite-mail.js ----------
     Une demande de devis reçue par e-mail (ou par un portail : 1001 salles, ABC salles…) devient une demande « E-mail » dans
     Demandes de devis + un devis construit par l'IA (lieu du catalogue avec son tarif, prestations, personnel) ; il part tout seul
     quand il est complet et que la réponse automatique est allumée, sinon il reste en brouillon avec la raison. */
  const BM = require('./boite-mail');
  async function clientParEmail(email) {
    const idx = email ? await store.get('_clientemail/' + sha(String(email).trim().toLowerCase())) : null;
    const cl = idx && await store.get('clients/' + idx.id);
    return cl ? { id: idx.id, ...cl } : null;
  }
  /* distance aller-retour depuis le laboratoire (même calcul que le back-office : vol d'oiseau × 1,3 × 2, 10 km minimum) */
  async function kmServeur(cp, ville, R) {
    if (!/^\d{5}$/.test(String(cp || '')) && !ville) return 0;
    const O = R?.origine?.lat ? R.origine : { lat: 48.692674, lon: 2.212317 };
    try {
      const u = /^\d{5}$/.test(String(cp || '')) ? `https://geo.api.gouv.fr/communes?codePostal=${cp}&fields=nom,centre&format=json` : `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(ville)}&fields=nom,centre&format=json&limit=5`;
      const L = await fetch(u, { signal: AbortSignal.timeout(5000) }).then(x => x.json());
      const sans = t => pourRecherche(String(t || '')).replace(/[^a-z]/g, '');
      const v = (Array.isArray(L) ? L : []).find(x => sans(x.nom) === sans(ville)) || L?.[0], ctr = v?.centre?.coordinates;
      if (!ctr) return 0;
      const r = x => x * Math.PI / 180, lat = ctr[1], lon = ctr[0];
      return Math.max(10, Math.round(2 * 6371 * Math.asin(Math.sqrt(Math.sin(r(lat - O.lat) / 2) ** 2 + Math.cos(r(O.lat)) * Math.cos(r(lat)) * Math.sin(r(lon - O.lon) / 2) ** 2)) * 1.3 * 2));
    } catch { return 0; }
  }
  /* e-mail « petit budget » (devis premiers prix + traiteur), le même pour l'envoi automatique et l'aperçu du ticket */
  const mailPetitBudget = ({ annonce = '', texte: texte0, ...x }) => mailPetitBudget0({ ...x, texte: annonce ? annonce + '\n\n' + texte0 : texte0 }); /* annonce : « la péniche a été déplacée… » (Jean-Luc 2026-12-22) */
  const mailPetitBudget0 = ({ portail, prenom, texte, R, devis = [] }) => ({ subject: `Votre demande sur ${PB.nomPortail(portail)} – Magnolia Traiteur`,
    html: MRL.cadre({ contenu: PB.contenu({ prenom, texte, site: SITE, devis: devis.map(d => ({ ...d, prix: euros(d.ttcCents) + ' TTC' })) }), R, siteUrl: SITE }),
    text: PB.texteBrut({ prenom, texte, site: SITE, devis: devis.map(d => ({ ...d, prix: euros(d.ttcCents) + ' TTC' })) }) });
  /* aperçu du ticket (« 💶 Voir l'e-mail petit budget ») : les 2 lieux premiers prix avec leur prix, liens vers leur page */
  const devisApercuPetitBudget = async (invites = 0) => { const c = await cat.get(); return PB.lieuxPremierPrix(c.lieux, { invites, prix: LREMP.prixTtcCents }).map(l => ({ titre: `Location du lieu « ${l.nom} »`, ttcCents: LREMP.prixTtcCents(l), lien: `${SITE}/lieux/${l.slug}` })); };
  /* devis traiteur COMPLÉMENTAIRE, à titre indicatif, des demandes de salle 1001 Salles / ABC Salles (Jean-Luc 2026-12-16) :
     cocktail selon le nombre d'invités, softs et eaux, gâteau si anniversaire ; champagne offert (bouteille < 1 000 € TTC, sinon magnum) */
  const promptIndicatif = (f, texte) => `Proposition traiteur INDICATIVE pour ${+f.invites || 'les'} invités${f.type ? ' (' + f.type + ')' : ''} : un cocktail adapté au nombre de personnes, les boissons sans alcool (softs, eaux)${/anniv/i.test([f.type, texte].join(' ')) ? ' et un gâteau d’anniversaire' : ''}. Rien d’autre.`;
  async function articlesIndicatifs(f, texte, c, ville) {
    const compact = IA.catalogueCompact(c);
    const rep = IA.json(await ia.demander(IA.promptProduits({ type: f.type, date: f.date, horaire: f.horaire, invites: f.invites, ville: ville || '', budgetTTC: '', precisions: '' }, promptIndicatif(f, texte), compact, c.reglages.tarifs || {}, []), { effort: 'medium', maxTokens: 6000 }));
    return IA.nettoyerArticles(Array.isArray(rep) ? rep : rep?.articles, c, compact.visibles);
  }
  /* ajoute le champagne offert et l'annonce dans la présentation ; renvoie { lignes, intro } */
  function cadeauIndicatif(d, lignes, c) {
    const cad = DSEP.cadeauChampagne(totaux({ ...d, lignes }).ttcCents);
    return { lignes: SECTIONS.ranger([...lignes, cad.ligne], slug => c.bySlug.get(slug)), intro: `${d.intro} Pour vous remercier de votre confiance, nous vous offrons ${cad.texte} : il figure dans ce devis, marqué « offert ».` };
  }
  /* lieu demandé dans un e-mail : un de nos lieux, sinon un lieu fermé masqué qui a une règle de remplacement */
  const lieuDuMail = (c, nom) => nom ? (BM.trouverLieu(c.lieux, nom) || BM.trouverLieu((c.lieux || []).filter(l => l.remplacePar).map(l => ({ ...l, statut: 'visible' })), nom)) : null;
  /* `reprendre` : demande déjà enregistrée (« nom du lieu introuvable ») à compléter avec son devis, au lieu d'en créer une deuxième */
  async function devisDepuisMail({ ticket, an, texte, email, auto, essai = false, petitBudget = null, reprendre = null }) {
    const c = await cat.get(), R = c.reglages, T = R.tarifs || {}, now = new Date().toISOString();
    const evts = R.evenements || [];
    const f = IA.nettoyerFiche(BM.ficheDe(an), evts);
    if (an.evenement?.type && !f.type) f.type = s(an.evenement.type, 80);
    if (!f.email && email) f.email = email;
    if (f.email && !isEmail(f.email)) f.email = '';
    const canal = an.portail || 'E-mail';
    if (an.portail) await SOURCES.ajouter(an.portail).catch(() => {});
    const nom = nomPropre(f.prenom || '', f.nom || '');
    if (!nom && !f.email && !ticket.clientId) return { envoye: false, raisons: ['ni nom ni e-mail du client dans le message'] };
    const clientId = await clientDepuisFiche(f, nom || f.societe || f.email, canal, ticket.clientId || null);
    const cl = await store.get('clients/' + clientId);
    /* petit budget sur 1001 Salles / ABC Salles (Jean-Luc 2026-12-15) : pas de devis du lieu demandé, e-mail « petit budget » avec le lien
       « Demander un devis » ; mêmes interrupteurs (réponse automatique, mode essai) ; étiquette dans Nouvelles opportunités */
    const pb = PB.concerne({ ...an, budget: PB.budgetTotal(an, texte) }, petitBudget);
    if (pb) {
      /* nouvelle règle (Jean-Luc 2026-12-16) : plus de « mairie ». Le budget ne correspond pas à nos lieux ; À TITRE INDICATIF, 2 devis de nos
         premiers prix (la Péniche de Nicolas et la Petite péniche de Sèvres ; s'il y a trop d'invités pour elles, les lieux les moins chers assez grands) ; toujours le bouton « Demander un devis » pour le traiteur,
         avec une bouteille de champagne offerte s'il prend le traiteur chez nous. Sans lieu « premier prix » trouvé : l'e-mail part sans devis. */
      const demande = await demandeCommandeIa({ f, nom: cl?.nom || nom, clientId, canalIa: canal, articles: [], km: 0, texte, ctx: IA_CTX, c, T,
        intro: `Demande reçue par e-mail (${PB.nomPortail(an.portail)}) : `, source: 'E-mail (boîte partagée)' });
      const dvPb = [];
      for (const l of PB.lieuxPremierPrix(c.lieux, { invites: f.invites, prix: LREMP.prixTtcCents })) {
        const prix = LREMP.prixTtcCents(l);
        if (!prix) continue;
        const idL = await devisDepuisDemande({ ...demande, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true, iaDraft: true, titre: `Location du lieu « ${l.nom} » · à titre indicatif`, separe: 'lieu',
          intro: `Madame, Monsieur, voici, simplement à titre indicatif, notre devis pour « ${l.nom} », l’un de nos lieux aux tarifs les plus accessibles${+f.invites ? ', pour ' + f.invites + ' invités' : ''}.` });
        const d0 = await store.get('devis/' + idL);
        await store.set('devis/' + idL, { ...d0, lignes: SECTIONS.ranger([LREMP.ligneLieu(l, prix)], slug => c.bySlug.get(slug)), evenement: { ...(d0.evenement || {}), lieu: l.nom }, ticketId: ticket.id, canal, indicatif: true, premierPrix: true, updatedAt: now });
        dvPb.push(await store.get('devis/' + idL));
      }
      /* lieu déplacé (Petite Péniche en Bas des Champs → Nicolas, Jean-Luc 2026-12-22) : le client est prévenu aussi dans cet e-mail, quand le devis du remplaçant y est joint */
      const rmpPb = LREMP.remplacement(c.lieux, lieuDuMail(c, an.lieu)), annonce = rmpPb && dvPb.some(v => (v.lignes || []).some(l => l.produit === 'lieu-' + rmpPb.par.slug)) ? LREMP.annonce(rmpPb) : '';
      const trace = { ...(annonce ? { annonce } : {}), budgetEur: pb.budgetEur, seuilEur: pb.seuilEur, portail: PB.nomPortail(pb.portail), lieu: an.lieu || '', at: now, ...(dvPb.length ? { devisIndicatifs: dvPb.map(v => v.numero) } : {}) };
      const r = [];
      if (!auto) r.push('réponse automatique coupée dans la Boîte mail');
      if (!isEmail(cl?.email)) r.push('pas d’e-mail du client dans le message');
      const de = String(ticket.de?.email || '').toLowerCase();
      const essaiA = essai ? (isEmail(de) && !BM.noReply(de) ? de : isEmail(R.email) ? R.email : '') : '';
      if (essai && !essaiA) r.push('mode essai : aucune adresse d’essai pour recevoir l’e-mail');
      const fin = async extra => { const dd = (await store.get('demandes/' + demande.id)) || demande; const { priseEnCharge: _p, ...x } = dd;
        await store.set('demandes/' + demande.id, { ...x, commercial: '', ticketId: ticket.id, petitBudget: { ...trace, ...extra }, devisAuto: { essaye: now, envoye: false, raisons: extra.raisons || [], boite: true, petitBudget: true } }); };
      const base = { demandeId: demande.id, ref: demande.ref, clientId, clientNom: cl?.nom || '', petitBudget: trace, ...(dvPb.length ? { devisId: dvPb[0].id, numero: dvPb.map(v => v.numero).join(' et ') } : {}) };
      if (r.length) { await fin({ envoye: false, raisons: r }); return { ...base, envoye: false, raisons: r }; }
      const prenom = String(cl.prenom || prenomDe(cl.nom) || '').trim(), a = essaiA || cl.email;
      /* les devis sont marqués envoyés (historique, suivi), mais l'e-mail est celui du « petit budget », avec leurs boutons */
      const { liens } = dvPb.length ? await envoyerDevisGroupe(dvPb, { canaux: [], ia: true, essaiA }) : { liens: [] };
      const m = mailPetitBudget({ annonce, portail: an.portail, prenom, texte: pb.texte, R, devis: dvPb.map((v, k) => ({ titre: String(v.titre || '').replace(/ · à titre indicatif$/, ''), ttcCents: totaux(v).ttcCents, lien: liens[k] })) });
      await brevo.sendEmail({ to: a, name: cl.nom, demandeId: demande.id, replyTo: R.email, subject: `${essaiA ? '[ESSAI – non envoyé au client] ' : ''}${m.subject}`, html: m.html, text: m.text });
      audit(IA_CTX, 'e-mail petit budget envoyé (boîte mail)', 'demandes/' + demande.id, `${trace.portail} · ${pb.budgetEur} € < ${pb.seuilEur} €${dvPb.length ? ' · devis indicatifs ' + trace.devisIndicatifs.join(', ') : ''}${essaiA ? ' · essai ' + essaiA : ''}`);
      await fin({ envoye: true, a, ...(essaiA ? { essai: essaiA } : {}) });
      return { ...base, envoye: true, a, ...(essaiA ? { essai: essaiA } : {}) };
    }
    /* lieu demandé (portails) : un de nos lieux, avec son tarif */
    /* « une péniche » sans nom de bateau, moins de 50 personnes : celle de Nicolas (Jean-Luc 2026-12-22) */
    const lieuDemande = (PCOMP.sansNom(an.lieu) && PCOMP.parDefaut(c.lieux, f.invites)) || lieuDuMail(c, an.lieu);
    /* lieu fermé (Champs-Élysées → Loft de Tito, Jean-Luc 2026-12-15) : le devis est fait avec le lieu de remplacement, e-mail avec le texte de la fiche */
    const rmp = LREMP.remplacement(c.lieux, lieuDemande), lieuRemplace = rmp ? LREMP.trace(rmp, now) : null;
    /* prix du lieu en TTC, comme toutes les lignes des devis (« À partir de 2 640 € TTC » → 2 640 € TTC sur le devis) */
    const lieu = rmp ? rmp.par : lieuDemande, prixLieu = lieu ? LREMP.prixTtcCents(lieu) : null;
    /* 1001 Salles / ABC Salles = portails de SALLES (Jean-Luc 2026-12-16, Mael Genevois) :
       - le devis principal est TOUJOURS le lieu ; le traiteur n'est jamais déduit de « une salle pour un cocktail » ;
       - le nom du lieu est forcément dans la demande : s'il manque ou n'est pas l'un des nôtres → AUCUN devis, « Nom du lieu introuvable » sur la fiche ;
       - le client n'a pas demandé de traiteur → on peut joindre un devis traiteur COMPLÉMENTAIRE, à titre indicatif (cocktail, boissons,
         gâteau si anniversaire), au cas où il en aurait besoin. */
    const portailSalle = DSEP.portailLieu(BM.nomPortail(an.portail));
    const salleSeule = portailSalle && !DSEP.traiteurExplicite(texte);
    if (salleSeule) { f.serveurs = ''; f.vaisselle = ''; }
    if (portailSalle && !lieu) {
      const pNom = PB.nomPortail(BM.nomPortail(an.portail));
      const raison = an.lieu ? `lieu « ${an.lieu} » introuvable dans nos lieux (si c’est l’un des nôtres, ajoutez ce nom dans « Autres noms » de sa fiche)` : `nom du lieu introuvable dans la demande ${pNom} (il devrait toujours y être) : ouvrir l’e-mail`;
      const demande = await demandeCommandeIa({ f, nom: cl?.nom || nom, clientId, canalIa: canal, articles: [], km: 0, texte, ctx: IA_CTX, c, T,
        intro: `Demande reçue par e-mail (${pNom}) : `, source: 'E-mail (boîte partagée)' });
      const dd = (await store.get('demandes/' + demande.id)) || demande; const { priseEnCharge: _p, ...x } = dd;
      const trace = { portail: pNom, nomLu: an.lieu || '', at: now };
      await store.set('demandes/' + demande.id, { ...x, commercial: '', ticketId: ticket.id, lieuIntrouvable: trace, devisAuto: { essaye: now, envoye: false, raisons: [raison], boite: true } });
      audit(IA_CTX, 'demande portail sans lieu reconnu (aucun devis)', 'demandes/' + demande.id, `${pNom} · ${an.lieu || 'nom du lieu absent'}`);
      const ct = { nom: cl?.nom || nom, tel: cl?.tel || f.tel, email: cl?.email || f.email };
      alerterDemande({ ...demande, contact: ct }, { envoye: false, raisons: [raison] }, `📍 ${pNom} : nom du lieu introuvable (${ct.nom || 'client'})`,
        `<p>Un e-mail de <b>${esc(pNom)}</b> est arrivé${an.lieu ? ` pour « <b>${esc(an.lieu)}</b> », que nous ne trouvons pas dans nos lieux` : ' <b>sans nom de lieu reconnu</b>'}. Aucun devis n’a été fait.</p><p>Client : <b>${esc(ct.nom || '')}</b> ${ct.tel ? '· ' + esc(ct.tel) + ' ' : ''}${ct.email ? '· ' + esc(ct.email) : ''}</p><p><a href="${SITE}/admin#/boite/${ticket.id}">Ouvrir l’e-mail</a></p>`,
        `Magnolia : demande ${pNom} de ${ct.nom || 'un client'}, nom du lieu introuvable, aucun devis fait. Voir l'e-mail dans le back-office.`).catch(() => null);
      return { demandeId: demande.id, ref: demande.ref, clientId, clientNom: cl?.nom || '', envoye: false, raisons: [raison], lieuIntrouvable: true };
    }
    /* prestations demandées : l'IA compose la commande dans le catalogue (comme « Devis avec l'IA ») */
    /* le devis traiteur complémentaire « à titre indicatif » (PR #1473) est REMPLACÉ (Jean-Luc 2026-12-17, « le pavé −10 % seul ») par le pavé
       « Besoin d'un traiteur ? −10 % » de l'e-mail du lieu : le client choisit lui-même ce qu'il veut. Salle seule → aucune prestation chiffrée. */
    const indicatif = false;
    const prestations = salleSeule ? '' : an.prestations;
    let articles = [], manquants = [];
    if (prestations) {
      const compact = IA.catalogueCompact(c);
      const rep = IA.json(await ia.demander(IA.promptProduits({ type: f.type, date: f.date, horaire: f.horaire, invites: f.invites, ville: f.ville || lieu?.ville || '', budgetTTC: indicatif ? '' : f.budget, precisions: indicatif ? '' : f.notes }, indicatif ? prestations : [prestations, texte,
        lieu ? `Le lieu « ${lieu.nom} »${rmp ? ` (à la place de « ${rmp.de.nom} »)` : ''} est DÉJÀ sur le devis : ne mets sa location ni dans "articles" ni dans "introuvables". Une autre salle, du matériel ou un service demandés en plus, et absents de la liste, vont bien dans "introuvables".` : ''].filter(Boolean).join('\n\n'), compact, T, []), { effort: 'medium', maxTokens: 6000 }));
      articles = IA.nettoyerArticles(Array.isArray(rep) ? rep : rep?.articles, c, compact.visibles);
      /* garde-fou (Jean-Luc 2026-12-16, « on va perdre tous nos clients ») : une ligne que l'IA ne rattache à aucune demande écrite
         du client ne part jamais dans le devis. Seule exception : le devis traiteur complémentaire ABC/1001 Salles (indicatif). */
      if (!indicatif) articles = articles.filter(a => a.demande);
      /* la location du lieu déjà sur le devis n'est jamais « introuvable » (Jean-Luc 2026-12-22, Péniche Notre-Dame de Paris) */
      manquants = indicatif ? [] : DSEP.sansLeLieu(IA.introuvables(rep), { acceptes: lieu ? [lieu, lieuDemande] : [], trouver: n => lieuDuMail(c, n) });
    }
    const villeLiv = f.ville || lieu?.ville || '', cpLiv = f.cp || (lieu ? '' : '');
    /* règle Jean-Luc (2026-12-09) : dans un de nos lieux, jamais de frais de livraison */
    const km = !lieu && (articles.length || f.serveurs) ? await kmServeur(cpLiv, villeLiv, R) : 0;
    let demande = await demandeCommandeIa({ f: { ...f, ville: villeLiv }, nom: cl?.nom || nom, clientId, canalIa: canal, articles, km, texte, ctx: IA_CTX, c, T, sauver: !reprendre,
      intro: `Demande reçue par e-mail${an.portail ? ' (' + an.portail + ')' : ''} : `, source: 'E-mail (boîte partagée)' });
    if (reprendre) { const { lieuIntrouvable: _l, ...anc } = reprendre; demande = { ...anc, lignes: demande.lignes, livraison: demande.livraison, sousTotalCents: demande.sousTotalCents, totalEstimeCents: demande.totalEstimeCents }; await store.set('demandes/' + demande.id, demande); }
    const devisId = await devisDepuisDemande({ ...demande, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true, iaDraft: true,
      ...(lieuRemplace ? { lieuRemplace } : {}),
      intro: `Madame, Monsieur, merci pour votre demande${an.portail ? ' reçue par ' + an.portail : ''}. ${rmp ? `« ${LREMP.nomCourt(rmp.de.nom)} » n’étant pas disponible actuellement, voici notre proposition pour votre ${String(f.type || 'événement').toLowerCase()} à « ${lieu.nom} ».` : `Voici notre proposition pour votre ${String(f.type || 'événement').toLowerCase()}${lieu ? ' à « ' + lieu.nom + ' »' : ''}.`}` });
    const d = await store.get('devis/' + devisId);
    let lignes = d.lignes || [];
    if (!articles.length) {
      if (f.serveurs) { const h = Math.max(T.personnel?.minHeures || 4, +f.heures || 0); lignes.push({ designation: T.personnel?.label || 'Personnel de service', detail: `${f.serveurs} pers. × ${h} h`, qte: f.serveurs * h, unite: 'heure', personnel: true, puCents: T.personnel?.heureCents || 4188, coutCents: require('./devis').achatPersonnelService(c), tva: 20 }); }
      const pk = (T.packs || []).find(x => x.id === f.vaisselle);
      if (pk && f.invites) lignes.push({ designation: pk.label, detail: pk.detail, qte: +f.invites, unite: 'personne', puCents: pk.prixCents, coutCents: require('./devis').achatPack(pk, c), tva: 20 });
    }
    if (lieu) lignes.unshift(LREMP.ligneLieu(lieu, prixLieu));
    if (lieu) lignes = lignes.filter(l => l.type === 'titre' || !estLivraison(l));
    lignes = SECTIONS.ranger(marquerPersonnel(lignes, c), slug => c.bySlug.get(slug));
    /* adresse de livraison manquante (Jean-Luc 2026-12-09) : le devis est fait quand même, avec une observation pour le client */
    const sansAdresse = !lieu && (articles.length > 0 || !!f.serveurs) && !(km > 0) && !LIVR.horsZone(f.cp);
    if (sansAdresse) lignes.push({ type: 'titre', note: true, livraisonAVenir: true, designation: 'Frais de livraison : ils seront ajoutés à ce devis dès que vous nous aurez communiqué l’adresse de livraison.' });
    const ev = { ...(d.evenement || {}), ...(lieu ? { lieu: lieu.nom } : an.lieu ? { lieu: an.lieu } : {}) };
    /* 1001 Salles / ABC Salles + du traiteur dans la demande (Jean-Luc 2026-12-15) : DEUX devis, le lieu seul et le traiteur seul,
       envoyés ensemble dans un seul e-mail */
    const sep = DSEP.aSeparer({ portail: BM.nomPortail(an.portail), lieu, lignes, trouver: slug => c.bySlug.get(slug) });
    const typeEv = String(f.type || 'événement').toLowerCase();
    /* 1001 Salles / ABC Salles (Jean-Luc 2026-12-17) : 2 ou 3 lieux du même genre, assez grands et moins chers, montrés dans l'e-mail
       (« Ces lieux pourraient aussi vous plaire »), gardés sur le devis du lieu ; jamais de devis en plus */
    const similaires = portailSalle && lieu ? LSIM.choisir(c.lieux, lieu, { invites: f.invites, exclure: [...(rmp ? [rmp.de] : []), ...PCOMP.choisir(c.lieux, [lieuDemande, lieu], f.invites)] }).map(l => l.slug) : [];
    /* « Besoin d'un traiteur ? −10 % » (Jean-Luc 2026-12-17) : posé sur le devis du lieu, montré dans l'e-mail */
    const offreTraiteur = portailSalle && lieu ? OTS.poser({ lieu, dateEvt: f.date, now }) : null;
    await store.set('devis/' + devisId, { ...d, lignes: sep ? sep.lieu : lignes, evenement: ev, ticketId: ticket.id, canal, updatedAt: now, ...(similaires.length ? { similaires } : {}), ...(offreTraiteur ? { offreTraiteur } : {}),
      ...(sep ? { titre: DSEP.titres(lieu).lieu, separe: 'lieu', intro: d.intro + (indicatif ? ' Nous joignons aussi, à titre indicatif, un devis traiteur complémentaire, au cas où vous auriez besoin d’un traiteur.' : ' Vous recevez en même temps, dans un devis séparé, notre proposition traiteur.') } : {}) });
    let dv = await store.get('devis/' + devisId), dv2 = null;
    if (sep) {
      const id2 = await devisDepuisDemande({ ...demande, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true, iaDraft: true, titre: DSEP.titres(lieu, indicatif).traiteur, separe: 'traiteur',
        intro: indicatif
          ? `Madame, Monsieur, en complément de la location de « ${lieu.nom} », voici, simplement à titre indicatif, un devis traiteur adapté à ${+f.invites ? f.invites + ' invités' : 'votre ' + typeEv}, au cas où vous auriez besoin d’un traiteur. Il est entièrement facultatif et peut être modifié selon vos envies.`
          : `Madame, Monsieur, merci pour votre demande${an.portail ? ' reçue par ' + an.portail : ''}. Voici notre proposition traiteur pour votre ${typeEv} à « ${lieu.nom} ». La location du lieu fait l’objet d’un devis séparé, envoyé en même temps.` });
      const d2 = await store.get('devis/' + id2);
      /* cadeau du devis complémentaire (Jean-Luc 2026-12-16) : moins de 1 000 € TTC → une bouteille de champagne offerte, sinon un magnum,
         sur une ligne à 0 € « offert(e) », annoncé dans la présentation du devis */
      let l2 = sep.traiteur, intro2 = d2.intro;
      if (indicatif) ({ lignes: l2, intro: intro2 } = cadeauIndicatif(d2, l2, c));
      await store.set('devis/' + id2, { ...d2, lignes: l2, intro: intro2, evenement: ev, ticketId: ticket.id, canal, devisLieu: devisId, updatedAt: now, ...(indicatif ? { indicatif: true } : {}) });
      await store.set('devis/' + devisId, { ...dv, devisTraiteur: id2 });
      dv = await store.get('devis/' + devisId); dv2 = await store.get('devis/' + id2);
    }
    /* demande de péniche pour moins de 50 personnes : Nicolas (et Sèvres, moins de 35) en complément, dans le même e-mail (Jean-Luc 2026-12-22) */
    const pen = lieu ? await ajouterPeniches({ demande, principal: dv, lieux: [lieuDemande, lieu], invites: f.invites, ticketId: ticket.id }) : { liste: [] }, comp = pen.liste;
    if (comp.length) dv = pen.principal;
    /* ce qui empêche l'envoi automatique */
    const r = [];
    if (!auto) r.push('réponse automatique coupée dans la Boîte mail');
    if (!isEmail(cl?.email)) r.push('pas d’e-mail du client dans le message');
    const e = demande.evenement || {}, jours = Math.max(+(T.devisAutoDelaiJours ?? 2), DELAI.aDuTraiteur(articles.map(a => a.slug), c.bySlug) ? DELAI.delaiJours(T) : 0); /* du traiteur : 4 jours au moins */
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) r.push('date de l’événement manquante');
    else if ((Date.parse(e.date + 'T12:00:00') - Date.parse(now.slice(0, 10) + 'T12:00:00')) / 86400e3 < jours) r.push(`événement dans moins de ${jours} jours : disponibilité à vérifier`);
    if (!(+e.invites > 0)) r.push('nombre d’invités manquant');
    if (an.lieu && !lieu) { const pr = BM.lieuxProposes(c.lieux, { invites: f.invites, cp: f.cp }, 3); r.push(`lieu « ${an.lieu} » introuvable dans nos lieux (si c’est l’un des nôtres, ajoutez ce nom dans « Autres noms » de sa fiche ; sinon « ✨ Proposer une réponse avec l’IA » propose nos lieux${pr.length ? ' : ' + pr.map(l => l.nom).join(', ') : ''})`); }
    if (lieu && !prixLieu) r.push(`le lieu « ${lieu.nom} » n’a pas de tarif (Back-office › Lieux › Prix affiché)`);
    if (lieu?.capacite && +e.invites > +lieu.capacite) r.push(`${e.invites} invités pour « ${lieu.nom} » (${lieu.capacite} personnes maximum)`);
    if (!lieu && !articles.length) r.push(an.prestations ? 'prestations demandées introuvables dans le catalogue' : 'rien de précis à chiffrer (ni lieu ni prestation)');
    if (articles.some(a => a.prixCents == null)) r.push('une prestation n’a pas de prix (sur devis)');
    if (manquants.length) r.push(`demandé par le client mais introuvable dans notre catalogue : ${manquants.map(x => '« ' + x + ' »').join(', ')}`);
    if (!lieu && LIVR.horsZone(e.cp)) r.push('livraison hors Île-de-France : tarif à proposer au client');
    r.push(...controleMarge(dv));
    if (dv2) r.push(...controleMarge(dv2));
    if (!lignesVendues(dv.lignes).length || (dv2 && !lignesVendues(dv2.lignes).length)) r.push(SANS_PRESTATION);
    const libre = async extra => { const dd = (await store.get('demandes/' + demande.id)) || demande; const { priseEnCharge: _p, ...x } = dd; await store.set('demandes/' + demande.id, { ...x, commercial: '', ticketId: ticket.id, ...(lieuRemplace ? { lieuRemplace } : {}), ...extra }); };
    const deux = { ...(dv2 ? { devis2Id: dv2.id, numero2: dv2.numero, separes: true } : {}), ...(comp.length ? { complements: comp.map(d => d.id), numerosComplements: comp.map(d => d.numero) } : {}) };
    const base = { demandeId: demande.id, ref: demande.ref, devisId, numero: dv2 ? `${dv.numero} (lieu) et ${dv2.numero} (traiteur)` : dv.numero, ...deux, clientId, clientNom: cl?.nom || '', lieu: lieu?.nom || '', ...(lieuRemplace ? { lieuRemplace } : {}) };
    if (r.length) {
      await libre({ devisAuto: { essaye: now, envoye: false, devisId, ...deux, raisons: [...new Set(r)], boite: true } });
      return { ...base, envoye: false, raisons: [...new Set(r)] };
    }
    const prenom = String(cl.prenom || prenomDe(cl.nom) || '').trim();
    /* mode essai : destinataire = l'expéditeur de l'e-mail (la personne qui fait l'essai), sinon l'adresse de l'entreprise */
    const de = String(ticket.de?.email || '').toLowerCase();
    /* l'expéditeur reçoit le devis même s'il s'est mis lui-même comme client (Jean-Luc 2026-12-09 : essai « comme si j'étais le client ») */
    const essaiA = essai ? (isEmail(de) && !BM.noReply(de) ? de : isEmail(R.email) ? R.email : '') : '';
    if (essai && !essaiA) {
      await libre({ devisAuto: { essaye: now, envoye: false, devisId, ...deux, raisons: ['mode essai : aucune adresse d’essai pour recevoir le devis'], boite: true } });
      return { ...base, envoye: false, raisons: ['mode essai : aucune adresse d’essai pour recevoir le devis'] };
    }
    /* les deux devis (lieu + traiteur) dans un seul e-mail + un SMS */
    const envoyerDeux = async () => {
      const t1 = totaux(dv).ttcCents, t2 = totaux(dv2).ttcCents;
      const message = messageDeuxDevis({ rmp, portail: an.portail, lieu, e, t1, t2, indicatif });
      const { liens } = await envoyerDevisGroupe([dv, dv2, ...comp], { canaux: ['email', ...(cl.tel ? ['sms'] : [])], message: avecPeniches(message, comp), ia: true, essaiA }), ttcCents = t1 + t2;
      for (const x of [dv, dv2, ...comp]) audit(IA_CTX, 'devis envoyé automatiquement (boîte mail)', 'devis/' + x.id, `${x.numero} (lieu + traiteur, envoi groupé)`);
      await libre({ devisAuto: { essaye: now, envoye: true, devisId, numero: dv.numero, ...deux, ttcCents, raisons: [], boite: true, ...(essaiA ? { essai: essaiA } : {}) } });
      const ct = { nom: cl.nom, tel: cl.tel, email: cl.email, societe: cl.societe };
      alerterDemande({ ...demande, contact: ct }, { envoye: true, ttcCents }, `✨ E-mail ${an.portail} : 2 devis (lieu ${dv.numero} + traiteur ${dv2.numero}) envoyés par l’IA à ${ct.nom}`,
        `<p>Un e-mail de <b>${esc(an.portail)}</b> demandait le lieu <b>${esc(lieu.nom)}</b>${indicatif ? ' (sans demander de traiteur)' : ' et du traiteur'} : l’IA a fait <b>deux devis séparés</b>, envoyés ensemble au client : <b>${esc(dv.numero)}</b> (lieu seul, ${euros(t1)} TTC) et <b>${esc(dv2.numero)}</b> (traiteur ${indicatif ? 'complémentaire, à titre indicatif' : 'seul'}, ${euros(t2)} TTC).</p>${alertePeniches(comp)}${rmp ? `<p>🔁 <b>${esc(rmp.mention)}</b></p>` : ''}<p><b>Merci de rappeler le client</b> : <b>${esc(ct.nom)}</b> ${ct.tel ? `· <a href="tel:${esc(ct.tel)}">${esc(ct.tel)}</a> ` : ''}· ${esc(ct.email)}</p><p><a href="${SITE}/admin#/boite/${ticket.id}">Ouvrir l’e-mail</a> · <a href="${SITE}/admin#/devis/${devisId}">Devis du lieu</a> · <a href="${SITE}/admin#/devis/${dv2.id}">Devis traiteur</a></p>`,
        `Magnolia : e-mail ${an.portail}, 2 devis (lieu ${dv.numero} + traiteur ${dv2.numero}, ${euros(ttcCents)}) envoyés par l'IA à ${ct.nom}${ct.tel ? '. Tél. : ' + ct.tel : ''}. Devis :`, { lienSms: liens[0] }).catch(() => null);
      return { ...base, envoye: true, ttcCents, ttc: euros(ttcCents) + ' TTC', lien: liens[0], lien2: liens[1], a: essaiA || cl.email, sms: !essaiA && !!cl.tel, ...(essaiA ? { essai: essaiA } : {}) };
    };
    if (dv2) return envoyerDeux();
    const { lien, ttcCents } = await envoyerAvecPeniches(dv, comp, { canaux: ['email', ...(cl.tel ? ['sms'] : [])], essaiA,
      message: rmp ? LREMP.message(rmp, { ttc: euros(totaux(dv).ttcCents), date: e.date ? dateFr(e.date) : '', invites: +e.invites || 0, sansAdresse }) : `${prenom ? '' : ''}Merci pour votre demande${an.portail ? ' reçue par ' + an.portail : ''}${lieu ? ' concernant « ' + lieu.nom + ' »' : ''}${e.date ? ' pour le ' + dateFr(e.date) : ''}${+e.invites ? ' (' + e.invites + ' invités)' : ''}. Votre devis est prêt : ${euros(totaux(dv).ttcCents)} TTC${sansAdresse ? ' (hors frais de livraison, ajoutés dès que nous aurons l’adresse de livraison)' : ''}. Vous pouvez le consulter et le signer en ligne dès maintenant.\nN’hésitez pas à nous appeler pour toute question : nous serons ravis de vous conseiller.` });
    audit(IA_CTX, 'devis envoyé automatiquement (boîte mail)', 'devis/' + devisId, dv.numero);
    await libre({ devisAuto: { essaye: now, envoye: true, devisId, numero: dv.numero, ...deux, ttcCents, raisons: [], boite: true, ...(essaiA ? { essai: essaiA } : {}) } });
    const ct = { nom: cl.nom, tel: cl.tel, email: cl.email, societe: cl.societe };
    alerterDemande({ ...demande, contact: ct }, { envoye: true, ttcCents }, `✨ E-mail${an.portail ? ' ' + an.portail : ''} : devis ${dv.numero} envoyé par l’IA à ${ct.nom}`,
      `<p>Un e-mail${an.portail ? ' de <b>' + esc(an.portail) + '</b>' : ''} demandait un devis : l’IA a créé le devis <b>${esc(dv.numero)}</b> (${euros(ttcCents)} TTC)${lieu ? ' pour <b>' + esc(lieu.nom) + '</b>' : ''} et l’a envoyé au client.</p>${alertePeniches(comp)}${rmp ? `<p>🔁 <b>${esc(rmp.mention)}</b> : le client demandait ce lieu, il a reçu le devis du lieu de remplacement avec le message prévu.</p>` : ''}<p><b>Merci de rappeler le client</b> : <b>${esc(ct.nom)}</b> ${ct.tel ? `· <a href="tel:${esc(ct.tel)}">${esc(ct.tel)}</a> ` : ''}· ${esc(ct.email)}</p><p><a href="${SITE}/admin#/boite/${ticket.id}">Ouvrir l’e-mail</a> · <a href="${SITE}/admin#/devis/${devisId}">Ouvrir le devis</a></p>`,
      `Magnolia : e-mail${an.portail ? ' ' + an.portail : ''}, devis ${dv.numero} (${euros(ttcCents)}) envoyé par l'IA à ${ct.nom}${ct.tel ? '. Tél. : ' + ct.tel : ''}. Devis :`, { lienSms: lien }).catch(() => null);
    return { ...base, envoye: true, ttcCents, ttc: euros(ttcCents) + ' TTC', lien, a: essaiA || cl.email, sms: !essaiA && !!cl.tel, ...(essaiA ? { essai: essaiA } : {}) };
  }
  /* ---------- « Demander un devis » (Jean-Luc, 2026-12-10) : le client qui veut être conseillé reçoit QUAND MÊME un devis ----------
     « Je veux absolument qu'ils reçoivent un devis par rapport à ce qu'ils demandent, au moins un devis estimatif. »
     Après l'envoi du formulaire (en tâche de fond, le client n'attend pas) : l'IA compose la commande dans le catalogue à partir
     de ce qu'il a coché et écrit (comme « Devis avec l'IA »), le devis est intitulé « Devis estimatif », envoyé par e-mail + SMS
     (« Devis envoyé par l'IA »), et le commercial est prévenu pour rappeler. Sinon (IA absente, envoi auto coupé, marge, rien
     à chiffrer…) il reste en brouillon dans Demandes de devis avec la raison, et le commercial est prévenu. */
  /* « pour 2 personnes », « pour 8 à 10 » dans le titre ou au début de la description → nombre de personnes servies (le plus grand) */
  const pourCombien = p => {
    for (const t of [p?.titre, String(p?.description || '').slice(0, 80)]) {
      const m = String(t || '').match(/pour\s+(\d+)(?:\s*(?:à|-)\s*(\d+))?(?:\s*(?:personnes?|pers\.?|convives|invités))?(?=[\s:)),.]|$)/i);
      if (m && +(m[2] || m[1]) <= 50) return +(m[2] || m[1]);
    }
    return 0;
  };
  const CASE_LIEU = 'Lieu de réception';
  const estLieuDemande = x => /\b(lieu|lieux|salle|salles|privatis)/i.test(String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  async function devisConseil(demande, { envies = [], serveurs = 0, pourquoi = [], exclure = [], excuse = '' } = {}) {
    const c = await cat.get(), R = c.reglages, T = R.tarifs || {}, now = new Date().toISOString();
    const e = demande.evenement || {}, ct = demande.contact || {};
    const page = demande.pageOrigine?.nom || (demande.pageOrigine?.chemin === '/' ? 'Accueil' : demande.pageOrigine?.chemin || '');
    const libre = async extra => { const dd = (await store.get('demandes/' + demande.id)) || demande; const { priseEnCharge: _p, ...x } = dd; await store.set('demandes/' + demande.id, { ...x, commercial: dd.commercial || '', ...extra }); };
    const origine = demande.conseil ? `💬 Demande de conseil</b> (bouton « Demander un devis »${page ? ', page ' + esc(page) : ''})` : demande.entreprise ? '🏢 Demande ENTREPRISE</b> (page Entreprises)' : /anniversaire/i.test(demande.sujet || '') ? '🎂 Demande ANNIVERSAIRE</b> (page Anniversaire)' : '📥 Demande de devis du site</b>';
    const quoi = demande.conseil ? 'demande de CONSEIL' : demande.entreprise ? 'demande ENTREPRISE' : /anniversaire/i.test(demande.sujet || '') ? 'demande ANNIVERSAIRE' : 'demande de devis';
    const prevenir = (titre, html, sms, lien) => alerterDemande(demande, null, titre, `<p><b>${origine}${pourquoi.length ? ` · devis exact impossible : ${esc(pourquoi.join(' ; '))}` : ''} : <b>${esc(ct.nom)}</b> · <a href="tel:${esc(ct.tel)}">${esc(ct.tel)}</a> · ${esc(ct.email)}</p><p>${esc(e.type)} · ${esc(dateFr(e.date))} · ${e.invites} invités${e.cp ? ' · ' + esc(e.cp) : ''}${demande.budget ? ' · budget : ' + esc(demande.budget) : ''}</p>${envies.length ? `<p>Envies : ${esc(envies.join(', '))}</p>` : ''}${demande.message ? `<p>Message : « ${esc(demande.message)} »</p>` : ''}${html}<p><a href="${SITE}/admin#/demandes/${demande.id}">Ouvrir la demande</a></p>`, sms, { equipeSeule: true, ...(lien ? { lienSms: lien } : {}) }).catch(() => null); /* équipe seulement : le client a déjà eu le message de la règle à sa demande (Jean-Luc, 2026-12-12 : pas de doublon) */
    /* échec : la demande reste dans Nouvelles opportunités avec ses raisons (celles du devis exact d'abord) ; l'équipe a déjà reçu
       l'alerte « nouvelle demande » : on ne la prévient une 2e fois que si l'IA a vraiment essayé */
    const echec = async raisons => {
      raisons = [...new Set([...pourquoi, ...raisons])];
      await libre({ devisAuto: { essaye: now, envoye: false, raisons, ...(demande.conseil ? { conseil: true } : {}) } });
      if (ia.actif && R.devisAuto !== false) await prevenir(`⚠ ${quoi.charAt(0).toUpperCase() + quoi.slice(1)} ${demande.ref} : ${ct.nom}, devis à préparer à la main`, `<p><b>Devis à préparer à la main :</b> ${esc(raisons.join(' ; '))}.</p><p><b>Merci de rappeler le client.</b></p>`, `Magnolia : ${quoi} ${demande.ref} de ${ct.nom}, ${e.invites} pers. le ${dateFr(e.date)}. Devis à faire à la main, rappelez le client : ${ct.tel}.`);
      return { envoye: false, raisons };
    };
    if (!ia.actif) return echec(['IA non activée (ANTHROPIC_API_KEY)']);
    if (R.devisAuto === false) return echec(['envoi automatique désactivé dans le back-office']);
    let articles = [], manquants = [], idees = [], lieuDansReponse = false;
    try {
      const compact = IA.catalogueCompact(c);
      /* RÈGLE Jean-Luc (2026-12-16, D-2026-0055 : « juste un couscous pour 50 » devenu entrées + libanais + pâtisseries + animation
         + pièce montée + boissons) : le devis ne contient QUE ce que le client a demandé ; les autres idées vont dans l'e-mail.
         Les cases cochées d'office par la page et le budget ne font JAMAIS ajouter de prestation. */
      const precochees = new Set(views.enviesDePage(demande.pageOrigine?.chemin || ''));
      const enviesIa = envies.filter(x => x !== CASE_LIEU); /* le lieu de réception est choisi plus bas dans nos lieux, pas dans le catalogue */
      const cochees = enviesIa.filter(x => !precochees.has(x)), parPage = enviesIa.filter(x => precochees.has(x));
      /* le message enregistré commence par « Envies : … » et « Budget : … » (repris à part ci-dessus) : on garde ses vrais mots */
      const sesMots = String(demande.message || '').split('\n').filter(l => !/^(Envies|Budget) : |^🎁 Offre traiteur/.test(l)).join('\n').trim();
      const texte = [page && page !== 'Accueil' ? `Le client a fait sa demande depuis la page « ${page} » du site (contexte seulement).` : '',
        sesMots ? 'Message du client (c’est SA demande) : ' + sesMots : '',
        cochees.length ? 'Cases que le client a cochées lui-même : ' + cochees.join(', ') + '.' + (cochees.some(x => views.ENVIES_IA[x]) ? ' (' + cochees.filter(x => views.ENVIES_IA[x]).map(x => views.ENVIES_IA[x]).join(' ; ') + ')' : '') : '',
        parPage.length ? (sesMots || cochees.length || (demande.lignes || []).length ? 'Cases déjà cochées par la page (contexte seulement, il a dit lui-même ce qu’il veut) : ' : 'Cases déjà cochées par la page, qu’il a gardées (sans message, c’est sa seule demande : UNE prestation, la plus simple, par case) : ') + parPage.join(', ') + '.' + (parPage.some(x => views.ENVIES_IA[x]) ? ' (' + parPage.filter(x => views.ENVIES_IA[x]).map(x => views.ENVIES_IA[x]).join(' ; ') + ')' : '') : '',
        demande.budget ? (views.BUDGETS_IA[demande.budget] || `Budget indiqué : ${demande.budget} TTC (livraison et personnel compris).`) : '',
        (demande.lignes || []).length ? 'Le client a déjà choisi sur le site (reprends ces prestations, avec des quantités adaptées à ses invités et au minimum de chaque prestation) : ' + demande.lignes.map(l => `${l.slug} × ${l.qte}${l.note ? ' (' + l.note + ')' : ''}`).join(', ') + '.' : '',
        demande.entreprise ? `Demande d'une entreprise${ct.societe ? ' (' + ct.societe + ')' : ''}.` : '',
        'Le lieu de réception (salle, lieu à privatiser) est géré à part par Magnolia : ne le mets ni dans "articles" ni dans "introuvables".',
        'Devis estimatif : mets SEULEMENT ce que le client demande dans son message, dans ses choix sur le site ou dans les cases qu’il a cochées lui-même (une seule prestation, la plus simple, par case). Si son message nomme un plat (ex. « un couscous »), le devis contient ce plat et RIEN d’autre. Tes autres idées vont dans "suggestions", jamais dans "articles".'].filter(Boolean).join('\n');
      const rep = IA.json(await ia.demander(IA.promptProduits({ typeEvenement_PAS_un_produit: e.type, date: e.date, invites: e.invites, ville: e.ville || e.cp || '', budgetTTC: views.BUDGETS_IA[demande.budget] ? '' : (demande.budget || ''), precisions: String(demande.message || '').split('\n').filter(l => !/^🎁 Offre traiteur/.test(l)).join('\n') }, texte, compact, T, []), { effort: 'medium', maxTokens: 6000 }));
      const tous = IA.nettoyerArticles(Array.isArray(rep) ? rep : rep?.articles, c, compact.visibles).filter(a => +a.prixCents > 0);
      /* garde-fou : une ligne que l'IA ne rattache à aucune demande du client n'entre pas dans le devis, elle devient une idée de l'e-mail */
      /* garde-fou du serveur (server/demande-stricte.js) : seulement ce que le client a vraiment demandé ; le reste devient une idée de l'e-mail */
      lieuDansReponse = IA.introuvables(rep).some(estLieuDemande);
      manquants = IA.introuvables(rep).filter(x => !estLieuDemande(x));
      articles = STRICT.garder({ articles: tous, sesMots, envies, lignes: demande.lignes || [], bySlug: c.bySlug }).gardes.filter(a => !exclure.includes(a.slug));
      /* produit « pour N personnes » (plateau pour 2, coffret pour 8 à 10…) : assez pour ses invités, ex. 25 plateaux pour 2 pour 49 invités,
         sauf si le client a écrit lui-même une quantité (Jean-Luc 2026-12-16, plateau de fruits de mer à 95 € pour 49 invités) */
      const nbInv = +e.invites || 0, chiffres = (sesMots.match(/\d+/g) || []).map(Number).filter(n => n !== nbInv);
      if (nbInv && !chiffres.length) articles = articles.map(a => { const n = pourCombien(c.bySlug.get(a.slug)); return n > 1 && a.unite !== 'personne' ? { ...a, qte: Math.max(a.min || 1, Math.ceil(nbInv / n), a.qte) } : a; });
      idees = IA.suggestions({ suggestions: [...(Array.isArray(rep?.suggestions) ? rep.suggestions : []), ...tous.filter(a => !articles.includes(a)).map(a => a.slug)] }, compact.visibles, articles.map(a => a.slug));
    } catch (err) { log.error?.('[conseil]', err.message); return echec(['l’IA n’a pas pu composer le devis' + (err.texte ? ' (' + err.texte + ')' : '')]); }
    /* Lieu de réception (Jean-Luc 2026-12-21, R-2026-0131 / R-2026-0132 : demandes Anniversaire restées sans devis parce que
       « lieu de réception » n'est pas un produit du catalogue) : on choisit nous-mêmes un de NOS lieux (assez grand, même
       département d'abord, avec un tarif) et il entre dans le devis estimatif ; deux autres lieux sont proposés dans l'e-mail. */
    /* le client nomme dans son message un lieu déplacé ou fermé (Petite Péniche en Bas des Champs, Jean-Luc 2026-12-22) : le lieu de remplacement
       entre dans le devis, avec l'explication prévue sur la fiche ; trop d'invités pour lui → l'explication, puis un autre de nos lieux */
    const rmp = LREMP.remplacement(c.lieux, BM.lieuNomme((c.lieux || []).filter(l => l.remplacePar), String(demande.message || '')));
    const rmpOk = rmp && LREMP.prixTtcCents(rmp.par) && !(+rmp.par.capacite > 0 && +e.invites > +rmp.par.capacite);
    if (rmp) excuse = [excuse, rmpOk ? rmp.texte : LREMP.annonce(rmp)].filter(Boolean).join('\n\n');
    /* demande de péniche (Jean-Luc 2026-12-22) : celle de « Ma sélection » ou nommée dans le message ; « une péniche » sans nom, moins de 50 personnes → celle de Nicolas */
    const msgPen = String(demande.message || ''), lieuxNet = (c.lieux || []).filter(l => l.statut !== 'masque' && !l.remplacePar);
    const penVoulue = rmp ? null : (demande.lignes || []).map(l => /^lieu-/.test(l.slug || '') && lieuxNet.find(x => 'lieu-' + x.slug === l.slug)).find(PCOMP.estPeniche) || (PCOMP.cherche(msgPen) ? [BM.lieuNomme(lieuxNet, msgPen)].find(PCOMP.estPeniche) : null)
      || (PCOMP.veutPeniche(msgPen) ? PCOMP.parDefaut(c.lieux, e.invites) : null);
    const penOk = penVoulue && LREMP.prixTtcCents(penVoulue) && !(+penVoulue.capacite > 0 && +e.invites > +penVoulue.capacite);
    if (penOk) manquants = manquants.filter(x => !/p[ée]niche/i.test(x));
    const lieuDemande = !!rmp || !!penOk || envies.includes(CASE_LIEU) || lieuDansReponse;
    const lieuxP = lieuDemande ? BM.lieuxProposes(c.lieux, { invites: e.invites, cp: e.cp }, 6).filter(l => LREMP.prixTtcCents(l)) : [];
    if (rmpOk) lieuxP.splice(0, lieuxP.length, rmp.par, ...lieuxP.filter(l => l.slug !== rmp.par.slug));
    else if (penOk) lieuxP.splice(0, lieuxP.length, penVoulue, ...lieuxP.filter(l => l.slug !== penVoulue.slug));
    const lieuDevis = lieuxP[0] || null, demandesPen = [rmpOk ? rmp.de : null, penOk ? penVoulue : null].filter(Boolean);
    const penEnPlus = lieuDevis && demandesPen.length ? PCOMP.choisir(c.lieux, [...demandesPen, lieuDevis], e.invites) : [];
    const autresLieux = lieuxP.slice(1).filter(l => !penEnPlus.includes(l)).slice(0, penEnPlus.length ? 0 : 2);
    /* produit demandé introuvable (Jean-Luc 2026-12-15, Marina TEP : « appareil à raclette ») : l'IA ne le remplace jamais par autre chose.
       Jean-Luc 2026-12-21 : le client reçoit QUAND MÊME son devis avec ce qui a été trouvé ; ce qui manque est cité dans l'e-mail
       (« nous revenons vers vous ») et dans l'alerte de l'équipe. Rien de trouvé du tout → devis à la main, comme avant. */
    if (!articles.length && !lieuDevis && (!serveurs || manquants.length)) return echec([
      ...(manquants.length ? [`demandé par le client mais introuvable dans notre catalogue : ${manquants.map(x => '« ' + x + ' »').join(', ')}`] : []),
      ...(lieuDemande ? ['lieu de réception demandé : aucun de nos lieux avec un tarif ne convient (' + (+e.invites || '?') + ' invités)'] : []),
      ...(manquants.length || lieuDemande ? [] : ['rien de précis à chiffrer dans la demande'])]);
    const km = articles.length ? await kmServeur(e.cp, e.ville, R) : 0;
    const f = { type: e.type, date: e.date, invites: e.invites, cp: e.cp, ville: e.ville, serveurs, heures: T.personnel?.minHeures || 4 };
    const calc = await demandeCommandeIa({ f, nom: ct.nom, clientId: demande.clientId, canalIa: demande.canal, articles, km, texte: '', ctx: IA_CTX, c, T, sauver: false });
    const base = { ...demande, lignes: calc.lignes, livraison: calc.livraison, sousTotalCents: calc.sousTotalCents, totalEstimeCents: calc.totalEstimeCents };
    const devisId = await devisDepuisDemande({ ...base, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true, iaDraft: true, estimatif: true, titre: 'Devis estimatif suite à votre demande',
      intro: `Madame, Monsieur, merci pour votre demande. Suite à votre demande, voici un devis estimatif pour votre ${String(e.type || 'événement').toLowerCase()}${+e.invites ? ' de ' + e.invites + ' invités' : ''}, préparé d’après ce que vous nous avez indiqué. Un commercial Magnolia va vous contacter très vite pour l’ajuster avec vous : menu, quantités, personnel, boissons.` });
    const d = await store.get('devis/' + devisId);
    let lignes = d.lignes || [];
    if (lieuDevis) lignes.push(LREMP.ligneLieu(lieuDevis, LREMP.prixTtcCents(lieuDevis)));
    /* ce qu'on n'a pas (Jean-Luc 2026-12-21, 05:14 : « il ne faut pas les mettre et dire simplement au client… ») : rien n'est remplacé,
       le devis part avec le reste et le client lit, sur le devis et dans l'e-mail, qu'on revient vers lui à ce sujet */
    const phraseManquants = `Pour ${manquants.map(m => '« ' + m + ' »').join(', ')} : nous revenons vers vous pour vous donner l’information sur ce que vous avez demandé.`;
    if (manquants.length) lignes.push({ type: 'titre', note: true, designation: phraseManquants });
    if (!articles.length && serveurs) { const h = Math.max(T.personnel?.minHeures || 4, 4); lignes.push({ designation: T.personnel?.label || 'Personnel de service', detail: `${serveurs} pers. × ${h} h`, qte: serveurs * h, unite: 'heure', personnel: true, puCents: T.personnel?.heureCents || 4188, coutCents: require('./devis').achatPersonnelService(c), tva: 20 }); }
    lignes = SECTIONS.ranger(marquerPersonnel(lignes, c), slug => c.bySlug.get(slug));
    /* « −10 % sur le traiteur » promis dans l'e-mail du lieu 1001/ABC Salles (Jean-Luc 2026-12-17) : appliqué ligne par ligne
       (jamais sur la livraison ni le personnel), annoncé dans la présentation du devis */
    const offre0T = OTS.valide(demande.offreTraiteur) ? demande.offreTraiteur : null;
    if (offre0T) lignes = OTS.appliquer(lignes, offre0T.pct);
    /* non cumulable (Jean-Luc 2026-12-17) : si une offre promo déjà sur les lignes était plus avantageuse, elle reste seule */
    const offreT = offre0T && lignes.some(l => l.offreTraiteur) ? offre0T : null;
    const sansAdresse = articles.length > 0 && !(km > 0) && !LIVR.horsZone(e.cp);
    if (sansAdresse) lignes.push({ type: 'titre', note: true, livraisonAVenir: true, designation: 'Frais de livraison : ils seront ajoutés à ce devis dès que vous nous aurez communiqué l’adresse de livraison.' });
    await store.set('devis/' + devisId, { ...d, lignes, canal: demande.canal, updatedAt: now, ...(offreT ? { offreTraiteur: { pct: offreT.pct, lieu: offreT.lieu, devisLieu: offreT.devisLieu, applique: true }, intro: d.intro + ` Comme promis, ${OTS.phrase(offreT)} : ils sont déjà déduits sur chaque ligne de ce devis (offre non cumulable avec d’autres promotions).` } : {}) });
    let dv = await store.get('devis/' + devisId), comp = [];
    const r = [...controleMarge(dv)];
    if (!lignesVendues(dv.lignes).length) r.push(SANS_PRESTATION);
    if (!isEmail(ct.email)) r.push('e-mail du client invalide');
    if (r.length) return echec(r);
    if (penEnPlus.length) ({ principal: dv, liste: comp } = await ajouterPeniches({ demande, principal: dv, lieux: [...demandesPen, lieuDevis], invites: e.invites }));
    const ttc = totaux(dv).ttcCents;
    const { lien, ttcCents } = await envoyerAvecPeniches(dv, comp, { canaux: ['email', ...(ct.tel ? ['sms'] : [])],
      /* le SEUL e-mail du client (Jean-Luc, 2026-12-16) : il reprend l'essentiel de l'ancien accusé de réception et le met à l'aise :
         une première proposition, retravaillée avec lui, on le rappelle (pas une commande en ligne) */
      message: `${excuse ? excuse + '\n\n' : ''}Merci d’avoir pensé à Magnolia Traiteur pour votre ${String(e.type || 'réception').toLowerCase()}${e.date ? ' du ' + dateFr(e.date) : ''}${+e.invites ? ' (' + e.invites + ' invités)' : ''}.\n\nVoici une première proposition, établie à partir de ce que vous nous avez indiqué : ${euros(ttc)} TTC${sansAdresse ? ' (hors frais de livraison, ajoutés dès que nous aurons l’adresse de livraison)' : ''}. ${offreT ? ` Vos ${offreT.pct} % de réduction sur le traiteur sont déjà appliqués.` : ''} Ce n’est qu’une base de départ, rien n’est figé : nous allons la retravailler ensemble, selon vos envies, votre budget ou le nombre d’invités.${lieuDevis ? `\n\nPour le lieu de réception, nous vous proposons « ${lieuDevis.nom} »${lieuDevis.ville ? ' (' + lieuDevis.ville + ')' : ''}, présenté en photos sur votre devis.${autresLieux.length ? ` Nous avons aussi d’autres lieux qui pourraient vous plaire :\n${autresLieux.map(l => '- ' + BM.lieuTexte(l, SITE)).join('\n')}` : ''}` : ''}${manquants.length ? '\n\n' + phraseManquants : ''}${idees.length ? `\n\nSi vous le souhaitez, nous pouvons aussi vous proposer : ${idees.join(', ')}. Il suffit de nous le dire.` : ''}\n\nUn membre de notre équipe vous appellera très prochainement pour faire le point avec vous sur votre événement, répondre à vos questions et vous conseiller sur les quantités. Vous pouvez déjà consulter votre devis en ligne.` });
    audit(IA_CTX, 'devis estimatif envoyé (Demander un devis)', 'devis/' + devisId, dv.numero);
    await libre({ ...(rmpOk ? { lieuRemplace: LREMP.trace(rmp, now) } : {}), devisAuto: { essaye: now, envoye: true, devisId, numero: dv.numero, ttcCents, raisons: [], conseil: true, estimatif: true, ...(comp.length ? { complements: comp.map(d => d.id) } : {}), ...(manquants.length ? { aProposer: manquants } : {}) } });
    await prevenir(`✨ Devis estimatif ${dv.numero} envoyé par l’IA à ${ct.nom} : à rappeler`, `<p>L’IA a préparé le devis estimatif <b>${esc(dv.numero)}</b> (${euros(ttcCents)} TTC) et l’a envoyé au client, par e-mail${ct.tel ? ' et SMS' : ''}.</p>${lieuDevis ? `<p>📍 Lieu proposé : <b>${esc(lieuDevis.nom)}</b>${autresLieux.length ? ' (autres idées dans l’e-mail : ' + esc(autresLieux.map(l => l.nom).join(', ')) + ')' : ''}.</p>` : ''}${alertePeniches(comp)}${manquants.length ? `<p>⚠ <b>Pas dans notre catalogue, à proposer au client :</b> ${esc(manquants.join(', '))}.</p>` : ''}<p><b>${demande.conseil ? 'Le client veut être conseillé : merci' : 'Merci'} de le rappeler</b> pour ajuster son devis.</p><p><a href="${SITE}/admin#/devis/${devisId}">Ouvrir le devis</a> · <a href="${lien}">Voir ce que voit le client</a></p>`,
      `Magnolia : ${quoi}, devis estimatif ${dv.numero} (${euros(ttcCents)}) envoyé par l'IA à ${ct.nom}, ${e.invites} pers. le ${dateFr(e.date)}. Rappelez le client : ${ct.tel}. Devis :`, lien);
    return { envoye: true, devisId, numero: dv.numero, ttcCents };
  }
  let RECUES = null; /* factures fournisseurs repérées dans la boîte mail (server/factures-recues.js), branché plus bas */
  const BOITE = BM.routes(app, A, { apresLecture: id => RECUES?.ticketRecu(id).catch(() => {}), store, cat, brevo, ia, SITE, wrap, sameSite, json, audit, log, express, multer, env, sources: SOURCES, clientParEmail, devisDepuisMail, nomPropre, prenomDe, mailPetitBudget, devisApercuPetitBudget, signer,
    creerClient: (f, nom, canal) => clientDepuisFiche(IA.nettoyerFiche(f, []), nom, canal),
    priveDir: path.resolve(env.PRIVATE_DIR || path.join(path.dirname(uploadDir), 'prive')) });
  app.locals.boite = BOITE;
  /* « 📭 Clients qui n'ont pas reçu leur devis » (Jean-Luc 2026-12-16, demandes ABC Salles / 1001 Salles sans devis) : server/devis-non-recus.js.
     Liste des e-mails de demande de devis des derniers jours dont le client n'a rien reçu, avec la raison, et envoi au client en un clic
     quand le devis est prêt (bloqué seulement par le mode essai ou la réponse automatique coupée). */
  const DNR = require('./devis-non-recus');
  const devisDuTicket = async r => {
    if (!r) return [];
    if (r.petitBudget) return r.demandeId ? (await store.list('devis')).map(x => x.data).filter(d => d && d.demandeId === r.demandeId && d.premierPrix && d.statut !== 'annule') : [];
    return (await Promise.all([r.devisId, r.devis2Id, ...(r.complements || [])].filter(Boolean).map(id => store.get('devis/' + id)))).filter(Boolean);
  };
  async function etatNonRecu(t) {
    const r = t.ia?.devis, cid = r?.clientId || t.clientId;
    const [devis, client, demande] = await Promise.all([devisDuTicket(r), cid ? store.get('clients/' + cid) : null, r?.demandeId ? store.get('demandes/' + r.demandeId) : null]);
    return DNR.etatTicket(t, { devis, client, demande });
  }
  A.get('/boite-non-recus', wrap(async (req, res) => {
    const jours = [1, 3, 7, 30].includes(+req.query.jours) ? +req.query.jours : 3;
    const depuis = new Date(Date.now() - jours * 86400e3).toISOString();
    const L = (await store.list('tickets')).map(x => x.data).filter(t => t && !t.supprime && String(t.createdAt || '') >= depuis);
    const liste = (await Promise.all(L.map(etatNonRecu))).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const cf = await BOITE.config();
    /* « 📧 adresses manquantes » (Jean-Luc 2026-12-17) : combien n'ont rien reçu faute d'adresse e-mail, et le bilan de la reprise */
    const m1 = await store.get('_migr/emailsPortails1'), m2 = await store.get('_migr/emailsPortailsEnvoi1');
    const adresses = { manquantes: liste.filter(DNR.sansAdresse).length, retrouvees: (m1?.trouves || []).length, introuvables: (m1?.introuvables || []).length, introuvablesListe: (m1?.introuvables || []).filter(x => x && x.numero),
      envoyes: (m2?.envoyes || []).length, nonEnvoyes: (m2?.nonEnvoyes || []) };
    res.set('Cache-Control', 'no-store').json({ jours, liste, essai: cf.essai !== false, auto: cf.auto !== false, adresses });
  }));
  A.post('/boite-non-recus/:id/envoyer', sameSite, json, wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const t = /^[\w-]{1,40}$/.test(id) ? await store.get('tickets/' + id) : null;
    if (!t) return res.status(404).json({ error: 'E-mail introuvable.' });
    const e = await etatNonRecu(t);
    if (!e) return res.status(409).json({ error: 'Rien à envoyer : le client a déjà reçu son devis, ou l’e-mail a été traité.' });
    if (!e.envoyable) return res.status(409).json({ error: e.manque ? 'Pas d’e-mail du client : ouvrez la demande pour le compléter.' : 'Ce devis doit d’abord être complété : ' + (e.raisons || []).filter(x => !DNR.INTERRUPTEUR.test(x)).join(' ; ') });
    const { texte, devis, envoi } = await envoyerNonRecu(t, { par: req.ctx.name || '', ctx: req.ctx });
    audit(req.ctx, 'devis non reçu envoyé au client', 'tickets/' + t.id, `${e.client} · ${texte}`);
    res.json({ ok: true, a: e.email, texte, copie: await copieDevis(req, devis, envoi) });
  }));
  /* envoi au client du devis (ou de l'e-mail « petit budget ») resté bloqué ; utilisé par le bouton « 📨 Envoyer au client »
     et par la reprise des adresses retrouvées (Jean-Luc 2026-12-17) */
  async function envoyerNonRecu(t, { par = '', ctx = null } = {}) {
    const r = t.ia.devis, devis = await devisDuTicket(r), cl = await store.get('clients/' + (r.clientId || t.clientId));
    const canaux = ['email', ...(cl.tel ? ['sms'] : [])], now = new Date().toISOString();
    let texte, envoi;
    if (r.petitBudget) {
      /* e-mail « petit budget » (2 devis indicatifs de nos premiers prix + « Demander un devis »), comme l'envoi automatique */
      const c = await cat.get(), R = c.reglages, cf = await BOITE.config();
      const { liens } = devis.length ? await envoyerDevisGroupe(devis, { canaux: [], par }) : { liens: [] };
      const m = mailPetitBudget({ annonce: r.petitBudget.annonce, portail: t.portail || r.petitBudget.portail, prenom: String(cl.prenom || prenomDe(cl.nom) || '').trim(), texte: PB.conf(cf.petitBudget).texte, R,
        devis: devis.map((v, k) => ({ titre: String(v.titre || '').replace(/ · à titre indicatif$/, ''), ttcCents: totaux(v).ttcCents, lien: liens[k] })) });
      const courrier = { to: cl.email, name: cl.nom, demandeId: r.demandeId, replyTo: R.email, subject: m.subject, html: m.html, text: m.text };
      envoi = { courrier, parti: await brevo.sendEmail(courrier) };
      texte = `📨 E-mail « petit budget »${devis.length ? ' avec les devis ' + devis.map(d => d.numero).join(' et ') : ''} envoyé au client ${cl.email} par ${par}.`;
    } else if (devis.length > 1) {
      envoi = await envoyerDevisGroupe(devis, { canaux, par, ...(ctx ? { ctx } : {}) });
      texte = `📨 Devis ${devis.map(d => d.numero).join(' et ')} envoyés au client ${cl.email}${canaux.includes('sms') ? ' (+ SMS)' : ''} par ${par}.`;
    } else {
      envoi = await envoyerDevis(devis[0], { canaux, par });
      texte = `📨 Devis ${devis[0].numero} envoyé au client ${cl.email}${canaux.includes('sms') ? ' (e-mail + SMS)' : ''} par ${par}.`;
    }
    const t2 = await store.get('tickets/' + t.id);
    /* devis parti au client = e-mail clôturé tout seul (Jean-Luc 2026-12-17), il revient si le client répond */
    await store.set('tickets/' + t.id, { ...t2, suspens: false, raison: '', statut: 'cloture', updatedAt: now, ia: { ...t2.ia, devis: { ...t2.ia.devis, renvoye: { par, at: now, a: cl.email } } },
      messages: [...(t2.messages || []), { id: require('crypto').randomBytes(4).toString('hex'), at: now, sens: 'systeme', texte: texte + ' ' + BM.CLOTURE_AUTO }] });
    if (r.demandeId) { const dm = await store.get('demandes/' + r.demandeId); if (dm) await store.set('demandes/' + dm.id, { ...dm, devisAuto: { ...(dm.devisAuto || {}), renvoye: { par, at: now, a: cl.email } } }); }
    return { texte, a: cl.email, devis, envoi };
  }
  /* « Déjà traité dans Teamleader » + bascule (Jean-Luc, 2026-12-15) : server/teamleader.js */
  const OPPS = OPV.routes(A, { store, wrap, sameSite, json, audit, peut, multer,
    /* Jean-Luc, 2026-12-24 : « je ne veux pas que le commercial voie les Opps validées des autres personnes » : seul l'administrateur voit tout,
       même si la case « Voir toutes les opportunités » est cochée pour un commercial */
    aMoi: async req => { if (req.ctx.droits?.admin) return () => true; const moi = await nomsDe(req, await store.get('site/reglages')); return x => moi.has(nomCle(x.commercial)); },
    /* « Bon incomplet » : même contrôle que l'écran Bon de commande */
    manquesDe: async () => { const bySlug = (await cat.get()).bySlug; return (bon, devis) => { let p = false; try { p = !!PCMD.estCommandePlateaux(devis, bySlug); } catch { /* */ } return PREP.manquesBon(bon, { plateaux: p, bySlug }) || []; }; } }); /* « Opps validées » + reprise des dossiers signés de Teamleader (Jean-Luc, 2026-12-24) */
  require('./teamleader').routes(A, { store, wrap, sameSite, json, audit, peut });

  /* « Voir ce que le client a reçu » (Jean-Luc, 2026-12-08) : les e-mails et SMS réellement partis vers ce client depuis sa demande,
     relus dans le journal des envois (_outbox), exactement tels que Brevo les a reçus (objet, html, texte du SMS) */
  A.get('/actions/messages-client/:id', wrap(async (req, res) => {
    const dem = await store.get('demandes/' + req.params.id);
    if (!dem) return res.status(404).json({ error: 'Demande introuvable.' });
    const cl = dem.clientId ? await store.get('clients/' + dem.clientId) : null;
    const mails = new Set([dem.contact?.email, cl?.email].filter(Boolean).map(x => String(x).trim().toLowerCase()));
    const tels = new Set([dem.contact?.tel, cl?.tel].map(normPhone).filter(Boolean));
    const depuis = new Date(Date.parse(dem.createdAt || 0) - 120e3).toISOString();
    const devis = (await store.list('devis')).map(x => x.data).filter(d => d && d.demandeId === dem.id && d.statut !== 'brouillon').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    /* seulement CETTE demande (Jean-Luc, 2026-12-08), pas tout l'historique du client : envoi marqué à son nom (demandeId),
       ou, pour les envois d'avant ce marquage, un message qui cite sa référence, le numéro ou le lien de son devis */
    const cles = [dem.ref, ...devis.flatMap(d => [d.numero, d.token])].filter(x => x && String(x).length >= 6);
    /* jamais les alertes de l'équipe, même quand le client a le même numéro qu'elle (essais de Jean-Luc, 2026-12-08) */
    const ALERTE_EQUIPE = /^Magnolia : |devis envoyé par l['’]IA|Rappelez le client|Tél\. client|nouvelle (?:demande|question)|\/admin#\//i;
    /* les alertes de l'équipe sur cette demande restent visibles, mais étiquetées « envoyé à l'équipe » (Jean-Luc, 2026-12-08) */
    const estEquipe = o => !!o.equipe || [o.payload?.subject, o.payload?.content].some(t => t && ALERTE_EQUIPE.test(String(t)));
    const cite = o => [o.payload?.subject, o.payload?.htmlContent, o.payload?.textContent, o.payload?.content].some(t => t && (cles.some(k => String(t).includes(k)) || String(t).includes('/admin#/demandes/' + dem.id)));
    const deCetteDemande = o => o.demandeId ? o.demandeId === dem.id : cite(o);
    const auClient = o => o.kind === 'email' ? (o.payload?.to || []).some(t => mails.has(String(t.email || '').trim().toLowerCase())) : o.kind === 'sms' && tels.has(String(o.payload?.recipient || ''));
    /* ?essai=1 (ticket de la Boîte mail, Jean-Luc 2026-12-15) : aussi les e-mails du mode essai de CETTE demande, partis à l'adresse d'essai */
    const essaiOk = req.query.essai === '1', estEssai = o => essaiOk && o.kind === 'email' && o.demandeId === dem.id && /^\[ESSAI/.test(String(o.payload?.subject || ''));
    const l = (await store.list('_outbox')).map(x => x.data).filter(o => o && String(o.at) >= depuis && deCetteDemande(o) && (estEquipe(o) ? o.kind === 'sms' : auClient(o) || estEssai(o))).map(o => ({ ...o, _equipe: estEquipe(o) }));
    res.json({ email: [...mails][0] || '', tel: dem.contact?.tel || cl?.tel || '', live: brevo.live,
      devis: devis.map(d => ({ id: d.id, numero: d.numero, token: d.token, statut: d.statut, envois: (d.envois || []).map((e, i) => ({ i, at: e.at, fige: !!e.version })) })),
      messages: l.sort((a, b) => String(a.at).localeCompare(String(b.at))).map(o => ({ kind: o.kind, at: o.at, test: !o.live, equipe: o._equipe, essai: /^\[ESSAI/.test(String(o.payload?.subject || '')), erreur: o.result?.error || '',
        ...(o.kind === 'email' ? { a: o.payload.to?.[0]?.email || '', sujet: o.payload.subject || '', html: o.payload.htmlContent || '', texte: o.payload.textContent || '' } : { a: o.payload.recipient, texte: o.payload.content || '' }) })) });
  }));
  /* « 📦 Archiver » les opportunités cochées (Jean-Luc, 2026-12-12) : surtout les essais d'avant la mise en ligne.
     La fiche est seulement cachée du Suivi client, des compteurs et du tableau de bord : jamais effacée, « ↩ Désarchiver » la remet. */
  A.post('/actions/archiver-demandes', sameSite, json, wrap(async (req, res) => {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).filter(x => /^[A-Za-z0-9_-]{1,120}$/.test(x)))].slice(0, 2000);
    if (!ids.length) return res.status(400).json({ error: 'Aucune fiche cochée.' });
    const oui = req.body?.archive !== false, qui = req.ctx.name || req.ctx.email || '';
    let n = 0;
    for (const id of ids) {
      const d = await store.get('demandes/' + id);
      if (!d || !(await voitDoc(req, 'demandes', id))) continue;
      if (oui === !!d.archive) continue;
      const suite = { ...d };
      if (oui) { suite.archive = { at: new Date().toISOString(), par: qui };
        /* depuis la recherche de Nouvelles opportunités (Jean-Luc, 2026-12-21) : elle sort aussi de « Nouvelles » sans passer en « En cours » */
        if (req.body?.classer && !d.classee) { suite.classee = true; suite.classeePar = 'archivée par ' + qui; } }
      else {
        delete suite.archive;
        /* archivée toute seule (date passée) puis remise à la main : plus jamais archivée automatiquement,
           et si elle venait de « Nouvelles opportunités », elle y retourne (Jean-Luc, 2026-12-21) */
        if (d.archive?.auto) { suite.archiveDateNon = true; if (/^automatique/.test(d.classeePar || '')) { delete suite.classee; delete suite.classeePar; } }
      }
      await store.set('demandes/' + id, suite);
      n++;
    }
    audit(req.ctx, oui ? 'opportunités archivées' : 'opportunités désarchivées', 'demandes', n + ' fiche' + (n > 1 ? 's' : ''));
    res.json({ ok: true, n });
  }));
  /* « ↩ Remettre en Nouvelles opportunités » (Jean-Luc, 2026-12-16) : la fiche quitte « Opportunités en cours » et redevient
     une nouvelle opportunité sans commercial. Rien n'est perdu : devis, notes, discussion et historique restent.
     Le champ `remiseNouvelle` la garde dans « Nouvelles opportunités » jusqu'à la prochaine prise en charge. */
  A.post('/actions/remettre-nouvelle/:id', sameSite, wrap(async (req, res) => {
    const d = await store.get('demandes/' + req.params.id);
    if (!d || !(await voitDoc(req, 'demandes', req.params.id))) return res.status(404).json({ error: 'Opportunité introuvable.' });
    if (d.type === 'contact') return res.status(400).json({ error: 'Ce message n’est pas une opportunité.' });
    const qui = req.ctx.name || req.ctx.email || '', now = new Date().toISOString();
    const { priseEnCharge: _p, archive: _a, classee: _c, ...suite } = d;
    suite.remiseNouvelle = { at: now, par: qui, ancienCommercial: d.commercial || '' };
    suite.commercial = '';
    suite.remises = [...(d.remises || []), { at: now, par: qui, ancienCommercial: d.commercial || '' }];
    await store.set('demandes/' + d.id, suite);
    if (d.clientId) {
      const c = await store.get('clients/' + d.clientId);
      if (c) await store.set('clients/' + d.clientId, { ...c, journal: [...(c.journal || []), { id: rid(6), at: now, type: 'note', texte: `↩ Opportunité ${d.ref || ''} remise dans « Nouvelles opportunités »${d.commercial ? ` (elle était suivie par ${d.commercial})` : ''}.`, par: qui }] });
    }
    audit(req.ctx, 'opportunité remise en Nouvelles opportunités', 'demandes/' + d.id, d.ref || '');
    res.json({ ok: true });
  }));
  A.post('/actions/prendre-demande/:id', sameSite, wrap(async (req, res) => {
    const d = await store.get('demandes/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    if (d.priseEnCharge && d.commercial) return res.status(409).json({ error: `Déjà prise par ${d.commercial}.` });
    const qui = req.ctx.name || req.ctx.email || '';
    await store.set('demandes/' + d.id, { ...d, commercial: equipier(d.commercial) || qui, priseEnCharge: { at: new Date().toISOString(), par: qui, quoi: 'client pris en charge' } });
    for (const { id, data: v } of await store.list('devis')) if (v?.demandeId === d.id && !v.commercial) await store.set('devis/' + id, { ...v, commercial: qui });
    audit(req.ctx, 'demande prise en charge', 'demandes/' + d.id, d.ref || '');
    res.json({ ok: true, commercial: d.commercial || qui });
  }));

  /* nom du client pour « Bonjour {prenom} » : jamais un nom fabriqué à partir de l'adresse e-mail (« Tarabernard75 ») */
  const cleNom = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const remplirR = (t, v) => remplir(t, v).replace(/Bonjour ,/g, 'Bonjour,');
  function nomRelance(email, ...noms) {
    const loc = cleNom(String(email || '').split('@')[0]);
    const ok = n => { const k = cleNom(n); return k.length > 1 && !/\d/.test(n) && !(loc && !/\s/.test(n) && k === loc); };
    return noms.map(n => String(n || '').trim()).find(ok) || '';
  }
  /* « Autre » choisi dans la liste : « votre événement du… », jamais « votre autre du… » */
  const typeRelance = d => { const t = String(d.evenement?.type || '').trim().toLowerCase(); return !t || /^autre/.test(t) ? 'événement' : t; };
  const varsRelance = (d, cl, autres = []) => { const nom = nomRelance(cl?.email, ...autres, cl?.nom, d.clientNom); return { prenom: nom.split(' ')[0], nom, numero: d.numero, evenement: typeRelance(d), date: dateFr(d.evenement?.date), lien: `${SITE}/devis/${d.token}`, montant: euros(totaux(d).ttcCents) }; };
  /* 👁 Aperçu d'un modèle d'e-mail / de relance (Jean-Luc, 2026-12-18) : Outils › Modèles, bouton à droite de Supprimer.
     Le texte tapé (même pas encore enregistré) est rempli avec un client d'exemple et habillé avec le MÊME html que l'envoi. */
  const VARS_EXEMPLE = () => { const j = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); return { prenom: 'Marie', nom: 'Marie DUPONT', numero: 'D-2026-0123', evenement: 'anniversaire', date: dateFr(j), invites: '50', lien: SITE + '/devis/exemple', montant: '1 250,00 €' }; };
  A.post('/modeles/apercu', sameSite, json, peut('outils'), wrap(async (req, res) => {
    const vars = VARS_EXEMPLE(), canal = req.body?.canal === 'sms' ? 'sms' : 'email';
    const texte = remplirR(s(req.body?.texte, 5000), vars), sujet = remplirR(s(req.body?.sujet, 200), vars);
    if (canal === 'sms') return res.json({ canal, texte });
    const R = (await cat.get()).reglages || {};
    const lien = /\{lien\}/.test(String(req.body?.texte || '')) ? vars.lien : '';
    res.json({ canal, sujet, html: await signer(MRL.emailHtml({ texte, R, siteUrl: SITE, lien }), { signature: req.ctx }) });
  }));
  /* cadre « Relancer » du Suivi client : les modèles de relance déjà remplis pour ce devis (nom du client, lien, date…) */
  A.get('/actions/relance-modeles/:id', wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    const cl = await store.get('clients/' + d.clientId), vars = varsRelance(d, cl);
    const mods = (await store.list('modeles')).map(x => x.data).filter(m => m && m.id !== 'merci');
    const ordre = m => ({ 'relance-j3': 1, 'relance-j7': 2, 'relance-derniere': 3, 'sms-relance': 9 }[m.id] || (m.canal === 'sms' ? 8 : 5));
    res.json({ email: cl?.email || '', tel: cl?.tel || '', relances: (d.relances || []).length, modeles: mods.sort((a, b) => ordre(a) - ordre(b)).map(m => ({ id: m.id, nom: m.nom, canal: m.canal, sujet: remplirR(m.sujet || '', vars), texte: remplirR(m.texte || '', vars) })) });
  }));
  /* ✨ l'IA réécrit la relance (consigne facultative : « plus court », « proposer un appel »…) */
  A.post('/ia/relance', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const c = req.body?.demandeId ? await cibleRelance(s(req.body.demandeId, 60)) : null;
    const d = c ? (c.devis || { numero: c.dem.ref, evenement: c.dem.evenement, clientId: c.dem.clientId, clientNom: c.dem.contact?.nom, sansDevis: true }) : await store.get('devis/' + s(req.body?.devisId, 60));
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    const sms = req.body?.canal === 'sms', texte = s(req.body?.texte, 4000), sujet = s(req.body?.sujet, 200), consigne = s(req.body?.consigne, 500);
    const v = c ? c.vars : varsRelance(d, await store.get('clients/' + d.clientId));
    const prompt = `Tu es le commercial de Magnolia Traiteur (traiteur événementiel, Villebon-sur-Yvette). Réécris ce message de relance pour un client ${d.sansDevis ? 'dont la demande est en cours (le devis n’est pas encore envoyé)' : 'qui n’a pas encore accepté son devis'}.
Client : ${v.nom || 'inconnu'} · ${v.evenement} du ${v.date} · ${d.sansDevis ? 'demande ' + v.numero : 'devis ' + v.numero + ' de ' + v.montant + ' TTC'}.
Règles : français, vouvoiement, chaleureux et professionnel, sans pression excessive, aucune information inventée (prix, remise, disponibilité) ; garde le lien tel quel : ${v.lien}. ${sms ? 'SMS : 300 caractères maximum, signé « Magnolia Traiteur ».' : 'E-mail court (6 à 10 lignes), signé « L’équipe Magnolia Traiteur » avec le 07 63 66 98 92.'}
${consigne ? 'Consigne du commercial : ' + consigne + '\n' : ''}Message actuel :${sms ? '' : '\nObjet : ' + sujet}
${texte}

Réponds uniquement en JSON : {${sms ? '' : '"sujet": "...", '}"texte": "..."}`;
    try {
      const r = IA.json(await ia.demander(prompt, { effort: 'low', maxTokens: 1500 })) || {};
      const t = String(r.texte || '').trim();
      if (!t) return res.status(502).json({ error: 'L’IA n’a pas proposé de texte. Réessayez.' });
      res.json({ sujet: sms ? '' : String(r.sujet || sujet).slice(0, 200), texte: t.slice(0, sms ? 640 : 4000) });
    } catch (e) { iaErreur(res, e); }
  }));
  A.post('/actions/relancer/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    const m = await store.get('modeles/' + s(req.body?.modele, 60));
    if (!d || !m) return res.status(404).json({ error: 'Devis ou modèle introuvable.' });
    const cl = await store.get('clients/' + d.clientId);
    const vars = varsRelance(d, cl);
    /* texte relu / modifié dans le cadre « Relancer » du Suivi client : il remplace celui du modèle */
    const texte = remplirR(s(req.body?.texte, 5000) || m.texte, vars), sujet = remplirR(s(req.body?.sujet, 200) || m.sujet, vars);
    if (m.canal === 'sms') { if (!cl?.tel) return res.status(400).json({ error: 'Pas de portable sur la fiche du client.' }); await brevo.sendSms({ to: cl.tel, demandeId: d.demandeId, content: texte }); }
    else { if (!cl?.email) return res.status(400).json({ error: 'Pas d’e-mail sur la fiche du client.' }); const R = (await cat.get()).reglages; await brevo.sendEmail({ signature: req.ctx, to: cl.email, name: cl.nom, demandeId: d.demandeId, replyTo: R.email, subject: sujet, html: MRL.emailHtml({ texte, R, siteUrl: SITE, lien: vars.lien }), text: texte }); }
    const now = new Date().toISOString();
    await store.set('devis/' + d.id, { ...d, derniereRelance: now, relances: [...(d.relances || []), { at: now, modele: m.nom, canal: m.canal, sujet: m.canal === 'sms' ? '' : sujet, texte: texte.slice(0, 3000), par: req.ctx.name }] });
    if (d.demandeId) await relanceStatut(d.demandeId, req.ctx.name);
    audit(req.ctx, 'relance envoyée', 'devis/' + d.id, m.nom);
    res.json({ ok: true });
  }));
  /* ---------- relances de devis AUTOMATIQUES au client (Jean-Luc, 2026-12-18) : règles dans server/relances-devis-auto.js ---------- */
  const RDA = require('./relances-devis-auto');
  const rdaConf = async () => ({ actif: true, ...((await store.get('_relancesDevis/reglages')) || {}) });
  const jusquaFr = t => { const x = new Date(t); return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' }).format(x) + ' à ' + new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', minute: '2-digit' }).format(x).replace(':', ' h ').replace(/ h 00$/, ' h'); };
  const refuserSansReponse = async (demId, at) => {
    const dm2 = await store.get('demandes/' + demId);
    if (!dm2 || !['demande', 'devis_envoye', 'relance'].includes(dm2.statut)) return false;
    const motif = `Sans réponse après ${RDA.NB} relances`;
    await store.set('demandes/' + dm2.id, { ...dm2, statut: 'refuse', motifRefus: motif, historique: [...(dm2.historique || []), { at, statut: 'refuse', par: 'IA (relance automatique)', motif }] });
    return true;
  };
  /* fin des 72 h de la dernière offre : devis pas signé → remise retirée du devis, opportunité en « Refusé » si elle est toujours ouverte */
  async function finOffres(now) {
    const fin = [];
    for (const d of (await store.list('devis')).map(x => x.data).filter(x => x?.offreDerniere && !x.offreDerniere.finie)) {
      if (Date.parse(d.offreDerniere.jusqua) > now) continue;
      const at = new Date(now).toISOString(), signe = d.statut === 'accepte';
      await store.set('devis/' + d.id, { ...(signe ? d : RDA.sansOffre(d)), offreDerniere: { ...d.offreDerniere, finie: at, ...(signe ? { utilisee: true } : {}) } });
      if (!signe && d.demandeId) await refuserSansReponse(d.demandeId, at);
      fin.push(d.numero);
    }
    /* un seul magnum par client : dès qu'un des devis de la même relance est signé, il est retiré des autres encore en attente */
    for (const d of (await store.list('devis')).map(x => x.data).filter(x => x?.statut === 'envoye' && x.offreDerniere?.magnum && (x.offreDerniere.groupe || []).length > 1 && !x.offreDerniere.retiree)) {
      let pris = false;
      for (const id of d.offreDerniere.groupe) if (id !== d.id && (await store.get('devis/' + id))?.statut === 'accepte') pris = true;
      if (pris) await store.set('devis/' + d.id, { ...RDA.sansOffre(d), offreDerniere: { ...d.offreDerniere, retiree: new Date(now).toISOString() } });
    }
    if (fin.length) log.log?.(`[dernière offre] terminée : ${fin.join(', ')}`);
    return fin;
  }
  async function tourRelancesDevis(now = Date.now(), { forcer = false } = {}) {
    const finies = await finOffres(now);
    const conf = await rdaConf();
    if (!conf.actif) return { envoyees: 0, coupe: true, finies };
    if (!forcer && !RDA.creneauOk(now, DIF.feries)) return { envoyees: 0, horsCreneau: true, finies };
    const c = await cat.get(), R = c.reglages || {};
    const [dv, dem] = await Promise.all([OPV.sansRepris(store).list('devis'), store.list('demandes')]);
    const demById = new Map(dem.map(x => x.data).filter(Boolean).map(d => [d.id, d]));
    const out = [];
    const ctx = await contexteRelances(dv.map(x => x.data), demById, { bySlug: c.bySlug, now });
    /* un e-mail par CLIENT et par étape, avec tous ses devis en attente (Jean-Luc, 2026-12-24) */
    const faits = new Set();
    for (const { groupe } of ctx.values()) {
      if (out.length >= RDA.PAR_TOUR) break;
      if (faits.has(groupe)) continue;
      faits.add(groupe);
      /* devis relus juste avant l'envoi : un devis signé ou refusé entre-temps n'y figure pas */
      const lot = [];
      for (const id of groupe.ids) {
        const d = await store.get('devis/' + id), x = ctx.get(id);
        const ex = RDA.examiner(d, { ...x, bySlug: c.bySlug, now, groupe });
        if (!ex.raison) lot.push({ d, dm: x.dem, cl: x.client, ex });
      }
      if (!lot.length) continue;
      lot.sort((a, b) => String(a.d.numero).localeCompare(String(b.d.numero), 'fr', { numeric: true }));
      const { cl, ex } = lot[0], plusieurs = lot.length > 1;
      const m = await store.get('modeles/' + ex.modele);
      if (!m || !m.texte || m.canal === 'sms') { log.warn?.('[relance auto devis] modèle absent : ' + ex.modele); continue; }
      const at = new Date(now).toISOString();
      /* dernière relance : « dernière offre » si personne n'a relancé à la main (Jean-Luc, 2026-12-18) ; calculée devis par devis */
      const derniere = ex.etape + 1 >= RDA.NB;
      for (const x of lot) {
        const touteAuto = (x.d.relances || []).every(r => r && r.auto) && !(x.dm?.relancesNotees || []).some(r => r && r.modele);
        x.of = derniere && touteAuto ? RDA.calculOffre(x.d, { bySlug: c.bySlug, conf, marge: require('./devis').marge }) : { raison: 'pas la dernière relance' };
        x.ofOk = !!(x.of.pct || x.of.magnum);
        x.jusqua = x.ofOk ? new Date(now + x.of.dureeH * 36e5).toISOString() : '';
        x.dOffre = x.ofOk ? { ...x.d, lignes: [...(x.d.lignes || []), ...RDA.lignesOffre(x.of, jusquaFr(x.jusqua))] } : x.d;
        x.vars = varsRelance(x.dOffre, cl, lot.map(y => y.dm?.contact?.nom));
      }
      const offerts = lot.filter(x => x.ofOk), of = offerts[0]?.of || lot[0].of, jusqua = offerts[0]?.jusqua || '';
      const nums = lot.map(x => x.d.numero), vars = { ...lot[0].vars };
      let mTexte = m.texte, mSujet = m.sujet || 'Votre devis Magnolia {numero}';
      if (plusieurs) {
        const dates = new Set(lot.map(x => x.d.evenement?.date || '')).size > 1;
        mTexte = RDA.auPluriel(mTexte, { dates }); mSujet = RDA.auPluriel(mSujet, { dates });
        vars.numero = nums.slice(0, -1).join(', ') + ' et ' + nums.at(-1);
        const quoi = d => d.nomProposition || d.titre || ({ T: 'traiteur', L: 'location du lieu', TL: 'lieu et traiteur' }[String(SECTIONS.typeDevis(d, slug => c.bySlug.get(slug), c.lieux) || '').replace(/[^TL]/g, '')] || '');
        vars.lien = lot.map(x => `• Devis ${[x.d.numero, quoi(x.d), dates && x.d.evenement?.date ? `${x.vars.evenement} du ${x.vars.date}` : '', x.vars.montant + ' TTC'].filter(Boolean).join(' · ')} : ${x.vars.lien}`).join('\n');
      }
      let texte = remplirR(mTexte, vars), sujet = remplirR(mSujet, vars);
      if (of.pct) {
        const baisse = x => { const avant = totaux(x.d).ttcCents, apres = totaux(x.dOffre).ttcCents; return { avant, apres }; };
        const { avant, apres } = baisse(offerts[0]);
        const para = plusieurs
          ? `🎁 Notre dernière offre, rien que pour vous, sur la nourriture et les boissons :\n${offerts.map(x => { const b = baisse(x); return `• Devis ${x.d.numero} : −${x.of.pct} %, il passe de ${euros(b.avant)} à ${euros(b.apres)} TTC`; }).join('\n')}\nCette offre est valable ${of.dureeH} heures, jusqu’au ${jusquaFr(jusqua)}. Elle est déjà appliquée : il vous suffit d’accepter en ligne.`
          : `🎁 Notre dernière offre, rien que pour vous : −${of.pct} % sur la nourriture et les boissons de votre devis, soit ${euros(avant - apres)} de moins. Votre devis passe de ${euros(avant)} à ${euros(apres)} TTC.\nCette offre est valable ${of.dureeH} heures, jusqu’au ${jusquaFr(jusqua)}. Elle est déjà appliquée sur votre devis : il vous suffit de l’accepter en ligne.`;
        const parts = texte.split(/\n{2,}/);
        parts.splice(Math.max(1, parts.length - 1), 0, para); /* avant la formule de politesse */
        texte = parts.join('\n\n');
        sujet = `Dernière offre : ${offerts.length > 1 ? 'une remise' : `−${of.pct} %`} pendant ${of.dureeH} h · ` + sujet;
      }
      /* dernière offre « magnum de champagne André Diligent offert » avec sa photo (Jean-Luc, 2026-12-18) */
      let apresTexte = '';
      if (of.magnum) {
        /* texte de la Relance 3 « nous classons votre dossier » + magnum (Jean-Luc, 2026-12-23) : « avant de classer votre dossier,
           une dernière attention… », et le classement annoncé pour la fin de l'offre, pas tout de suite */
        const fin = jusquaFr(jusqua);
        const para = plusieurs
          ? `🍾 Avant de classer votre dossier, une dernière attention : si vous acceptez ${offerts.length > 1 ? 'l’un de vos devis' : `votre devis ${offerts[0].d.numero}`} d’ici le ${fin}, nous vous offrons un magnum de champagne André Diligent (1,5 L), notre champagne de récoltant, livré avec votre commande (un magnum par client).\nIl est déjà ajouté : il vous suffit d’accepter en ligne.`
          : `🍾 Avant de classer votre dossier, une dernière attention : si vous acceptez votre devis d’ici le ${fin}, nous vous offrons un magnum de champagne André Diligent (1,5 L), notre champagne de récoltant, livré avec votre commande.\nIl est déjà ajouté à votre devis : il vous suffit de l’accepter en ligne.`;
        /* ordre : « Sans nouvelles… » → offre « Avant de classer votre dossier… » → « Sans réponse d'ici le …, nous classerons votre dossier » */
        let classe = '';
        texte = texte.replace(/^[ \t]*Nous classons donc votre dossier\.[ \t]*(.*(?:\n• .*)*)$/m, (_, suite) => { classe = `Sans réponse de votre part d’ici le ${fin}, nous classerons votre dossier.${suite ? ' ' + suite : ''}`; return ''; });
        const parts = texte.split(/\n{2,}/);
        const iSans = parts.findIndex(x => /^Sans nouvelles/i.test(x.trim()));
        parts.splice(iSans >= 1 ? iSans + 1 : Math.max(1, parts.length - 1), 0, para, ...(classe ? [classe] : []));
        texte = parts.join('\n\n');
        sujet = /nous classons votre dossier/i.test(sujet) ? sujet.replace(/nous classons votre dossier/i, `un magnum de champagne offert si vous signez sous ${of.dureeH} h`) : `Dernière offre : un magnum de champagne offert pendant ${of.dureeH} h · ` + sujet;
        const ph = photoMagnum(c);
        if (ph) apresTexte = `<p style="margin:6px 0 16px;text-align:center"><img src="${esc(/^https?:/.test(ph.src) ? ph.src : SITE + ph.src)}" alt="${esc(ph.alt)}" width="420" style="max-width:100%;height:auto;border-radius:8px"></p>`;
      }
      const nomCom = x => (typeof x?.commercial === 'string' ? x.commercial : x?.commercial?.nom) || '';
      const sig = lot.map(x => nomCom(x.d) || nomCom(x.dm)).find(Boolean) || undefined;
      const liens = plusieurs ? lot.map(x => ({ lien: x.vars.lien, bouton: 'Consulter le devis ' + x.d.numero })) : [];
      const r = await brevo.sendEmail({ signature: sig, to: cl.email, name: cl.nom, demandeId: lot[0].d.demandeId, replyTo: R.email, subject: sujet, html: MRL.emailHtml({ texte, R, siteUrl: SITE, lien: plusieurs ? '' : vars.lien, liens, apres: apresTexte }), text: texte }).catch(e => ({ error: e.message }));
      if (r?.error) { log.warn?.(`[relance auto devis] ${nums.join(' + ')} : ${r.error}`); continue; }
      /* la relance est notée sur chaque devis du lot */
      const demOffertes = new Set(offerts.map(x => x.d.demandeId));
      for (const { d, dm, of, ofOk, jusqua } of lot) {
        const d2 = await store.get('devis/' + d.id);
        const base2 = ofOk ? { ...d2, lignes: [...(d2.lignes || []), ...RDA.lignesOffre(of, jusquaFr(jusqua))], offreDerniere: { ...(of.magnum ? { magnum: true } : { pct: of.pct, cents: of.cents }), at, jusqua, ...(offerts.length > 1 ? { groupe: offerts.map(x => x.d.id) } : {}) } } : d2;
        const nomOf = of.magnum ? ' + dernière offre : magnum offert' : of.pct ? ` + dernière offre −${of.pct} %` : '';
        await store.set('devis/' + d.id, { ...base2, derniereRelance: at, relances: [...(d2.relances || []), { at, modele: m.nom + nomOf, etape: ex.etape, canal: 'email', sujet, texte: texte.slice(0, 3000), par: 'IA', ia: true, auto: true, ...(plusieurs ? { avec: nums.filter(n => n !== d.numero) } : {}) }] });
        if (dm) {
          await relanceStatut(dm.id, 'IA (relance automatique)');
          /* dernière relance sans offre : « Refusé » tout de suite, comme à la main ; avec offre : à la fin des 72 h (finOffres) */
          if (derniere && !demOffertes.has(dm.id)) await refuserSansReponse(dm.id, at);
        }
        audit({ name: 'IA (relance automatique)' }, 'relance envoyée', 'devis/' + d.id, m.nom + (ofOk ? nomOf : derniere ? ` (sans offre : ${of.raison})` : ''));
      }
      out.push({ id: lot[0].d.id, numero: nums[0], devis: nums, modele: m.nom, offre: of.pct || 0, magnum: !!of.magnum, sansOffre: derniere && !offerts.length ? of.raison : undefined });
    }
    if (out.length) log.log?.(`[relance auto devis] ${out.length} relance(s) : ${out.map(x => x.devis.join(' + ') + ' · ' + x.modele + (x.offre ? ` −${x.offre} %` : '')).join(', ')}`);
    return { envoyees: out.length, liste: out, finies };
  }
  app.locals.tourRelancesDevis = tourRelancesDevis;
  /* photo du magnum : celle de la fiche « champagne André Diligent » dont le nom contient « magnum », sinon sa première photo */
  function photoMagnum(c) {
    const p = c.bySlug?.get('champagne-andre-diligent') || (c.produits || []).find(x => /andr[ée] diligent/i.test(x.titre || ''));
    const ph = (p?.photos || []).map(x => typeof x === 'string' ? { src: x, alt: '' } : x).filter(x => x && x.src);
    const m = ph.find(x => /magnum/i.test(x.src + ' ' + (x.alt || ''))) || ph[0] || { src: '/site/c/cave/andre-diligent-seau.webp' };
    return { src: m.src, alt: m.alt || 'Champagne André Diligent' };
  }
  A.get('/relances-devis-auto', peut('outils'), wrap(async (req, res) => {
    if (req.query.klarna === 'verifier') PC.oublierKlarna();
    res.set('Cache-Control', 'no-store').json({ ...(await rdaConf()), stripe: PC.actif(), klarna: PC.actif() ? await PC.klarnaDispo() : false });
  }));
  A.put('/relances-devis-auto', sameSite, json, peut('outils'), wrap(async (req, res) => {
    const b = req.body || {}, avant = await rdaConf(), n = v => (v === '' || v == null || isNaN(+v) ? null : Math.max(0, Math.min(100, +v)));
    const offre = b.offre ? { actif: b.offre.actif !== false, type: b.offre.type === 'pct' ? 'pct' : b.offre.type === 'magnum' ? 'magnum' : (avant.offre?.type || 'pct'), maxPct: n(b.offre.maxPct), margeMinPct: n(b.offre.margeMinPct), minPct: n(b.offre.minPct) ?? 5, dureeH: b.offre.dureeH === '' || b.offre.dureeH == null ? null : Math.max(1, Math.min(720, +b.offre.dureeH || 0)) || null } : avant.offre;
    const quatreFois = b.quatreFois ? P4.nettoyer(b.quatreFois) : avant.quatreFois;
    const conf = { ...avant, ...('actif' in b ? { actif: !!b.actif } : {}), ...(offre ? { offre } : {}), ...(quatreFois ? { quatreFois } : {}), modifiePar: req.ctx.name || '', modifieLe: new Date().toISOString() };
    await store.set('_relancesDevis/reglages', conf);
    P4.regler(conf);
    audit(req.ctx, conf.actif ? 'relances auto des devis : en marche' : 'relances auto des devis : arrêtées', '_relancesDevis/reglages', conf.offre ? `dernière offre ${conf.offre.actif ? 'oui' : 'non'} · ${conf.offre.type === 'magnum' ? 'magnum offert' : 'remise %'} · max ${conf.offre.maxPct} % · marge min ${conf.offre.margeMinPct} % · ${conf.offre.dureeH} h` : '');
    res.json(conf);
  }));
  /* une relance ne fait jamais reculer une fiche déjà en « Accord » ou « Réservé » */
  async function relanceStatut(demandeId, par) {
    const dm = await store.get('demandes/' + demandeId);
    if (dm && ['demande', 'devis_envoye'].includes(dm.statut)) await changerStatut(demandeId, 'relance', par);
  }
  /* Relance depuis la carte du Suivi client, par la fiche (demande) : avec le devis envoyé s'il y en a un,
     sinon une relance de la demande elle-même (pas encore de devis : le lien mène au site). */
  async function cibleRelance(demId) {
    const dem = await store.get('demandes/' + demId);
    if (!dem) return null;
    const l = (await store.list('devis')).map(x => x.data).filter(x => x && x.demandeId === dem.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const devis = l.find(x => x.statut === 'accepte') || l.find(x => x.statut === 'envoye') || null;
    const cl = await store.get('clients/' + (devis?.clientId || dem.clientId)) || { nom: dem.contact?.nom, email: dem.contact?.email, tel: dem.contact?.tel };
    const nom = nomRelance(cl.email || dem.contact?.email, dem.contact?.nom, cl.nom);
    const vars = devis ? varsRelance(devis, cl, [dem.contact?.nom]) : { prenom: nom.split(' ')[0], nom, numero: dem.ref || '', evenement: String(dem.evenement?.type || 'événement').toLowerCase(), date: dateFr(dem.evenement?.date), lien: SITE, montant: dem.totalEstimeCents ? euros(dem.totalEstimeCents) : '' };
    return { dem, devis, cl, vars };
  }
  const NB_RELANCES = 3; /* même valeur dans public/admin/admin.js */
  const MODELES_SANS_DEVIS = [
    { id: 'demande-suivi', nom: 'Suivi de votre demande (pas encore de devis)', canal: 'email', sujet: 'Votre demande pour votre {evenement} du {date}', texte: 'Bonjour {prenom},\n\nNous avons bien reçu votre demande pour votre {evenement} du {date} et nous préparons votre devis.\nPour qu’il vous ressemble, pouvez-vous nous confirmer le nombre d’invités, l’adresse et l’horaire de livraison ?\nUn simple retour à cet e-mail suffit, ou appelez-nous au 07 63 66 98 92.\n\nBelle journée,\nL’équipe Magnolia Traiteur' },
    { id: 'demande-sms', nom: 'SMS : suivi de votre demande', canal: 'sms', sujet: '', texte: 'Magnolia Traiteur : nous préparons votre devis pour le {date}. Une précision ? Appelez-nous au 07 63 66 98 92. {lien}' },
  ];
  A.get('/actions/relance-modeles-demande/:id', wrap(async (req, res) => {
    const c = await cibleRelance(req.params.id);
    if (!c) return res.status(404).json({ error: 'Fiche introuvable.' });
    const ordre = m => ({ 'relance-j3': 1, 'relance-j7': 2, 'relance-derniere': 3, 'sms-relance': 9 }[m.id] || (m.canal === 'sms' ? 8 : 5));
    const mods = c.devis ? (await store.list('modeles')).map(x => x.data).filter(m => m && m.id !== 'merci').sort((a, b) => ordre(a) - ordre(b)) : MODELES_SANS_DEVIS;
    const nb = (c.devis?.relances || []).length + (c.dem.relancesNotees || []).filter(r => r.modele).length;
    res.json({ email: c.cl.email || '', tel: c.cl.tel || '', relances: nb, devis: c.devis ? { id: c.devis.id, numero: c.devis.numero } : null, ref: c.dem.ref || '',
      modeles: mods.map(m => ({ id: m.id, nom: m.nom, canal: m.canal, sujet: remplirR(m.sujet || '', c.vars), texte: remplirR(m.texte || '', c.vars) })) });
  }));
  A.post('/actions/relancer-demande/:id', sameSite, json, wrap(async (req, res) => {
    const c = await cibleRelance(req.params.id);
    if (!c) return res.status(404).json({ error: 'Fiche introuvable.' });
    const id = s(req.body?.modele, 60);
    const m = c.devis ? await store.get('modeles/' + id) : MODELES_SANS_DEVIS.find(x => x.id === id);
    if (!m) return res.status(404).json({ error: 'Modèle introuvable.' });
    const texte = remplirR(s(req.body?.texte, 5000) || m.texte, c.vars), sujet = remplirR(s(req.body?.sujet, 200) || m.sujet, c.vars);
    /* même html pour l'envoi, l'aperçu et l'essai : l'aperçu est exactement le vrai e-mail */
    const R = (await cat.get()).reglages, html = m.canal === 'sms' ? '' : MRL.emailHtml({ texte, R, siteUrl: SITE, lien: c.devis ? c.vars.lien : '' });
    if (req.body?.apercu) return res.json({ apercu: true, html: await signer(html, { signature: req.ctx }), sujet, texte });
    if (req.body?.essai) {
      if (m.canal === 'sms') return res.status(400).json({ error: 'L’essai ne concerne que les e-mails.' });
      if (!isEmail(req.ctx.email)) return res.status(400).json({ error: 'Votre compte n’a pas d’adresse e-mail.' });
      const r = await brevo.sendEmail({ signature: req.ctx, to: req.ctx.email, name: req.ctx.name, replyTo: R.email, subject: '[Essai] ' + sujet, html, text: texte });
      if (r?.error) return res.status(502).json({ error: 'Envoi refusé : ' + r.error });
      return res.json({ ok: true, essai: true, a: req.ctx.email, test: !!r?.test });
    }
    if (m.canal === 'sms') { if (!c.cl.tel) return res.status(400).json({ error: 'Pas de portable sur la fiche du client.' }); await brevo.sendSms({ to: c.cl.tel, demandeId: c.dem.id, content: texte }); }
    else { if (!c.cl.email) return res.status(400).json({ error: 'Pas d’e-mail sur la fiche du client.' }); await brevo.sendEmail({ signature: req.ctx, to: c.cl.email, name: c.cl.nom, demandeId: c.dem.id, replyTo: R.email, subject: sujet, html, text: texte }); }
    const now = new Date().toISOString(), trace = { at: now, modele: m.nom, canal: m.canal, sujet: m.canal === 'sms' ? '' : sujet, texte: texte.slice(0, 3000), par: req.ctx.name };
    if (c.devis) {
      const d = await store.get('devis/' + c.devis.id);
      await store.set('devis/' + d.id, { ...d, derniereRelance: now, relances: [...(d.relances || []), trace] });
    } else {
      const dm = await store.get('demandes/' + c.dem.id);
      await store.set('demandes/' + dm.id, priseDe({ ...dm, relancesNotees: [...(dm.relancesNotees || []), { ...trace, how: m.canal === 'sms' ? 'SMS' : 'e-mail' }] }, req.ctx.name, 'relance'));
    }
    await relanceStatut(c.dem.id, req.ctx.name);
    audit(req.ctx, 'relance envoyée', c.devis ? 'devis/' + c.devis.id : 'demandes/' + c.dem.id, m.nom);
    /* dernière relance (Jean-Luc, 2026-11-27) : la fiche encore ouverte passe en « Refusé », raison « Sans réponse après N relances » */
    const dm = await store.get('demandes/' + c.dem.id), dv = c.devis ? await store.get('devis/' + c.devis.id) : null;
    const apres = x => !dm.reactiveeLe || String(x.at) > dm.reactiveeLe;
    const n = (dv?.relances || []).filter(apres).length + (dm.relancesNotees || []).filter(r => r.modele && apres(r)).length;
    if (n >= NB_RELANCES && ['demande', 'devis_envoye', 'relance'].includes(dm.statut)) {
      const motif = `Sans réponse après ${NB_RELANCES} relances`, at = new Date().toISOString();
      await store.set('demandes/' + dm.id, { ...dm, statut: 'refuse', motifRefus: motif, historique: [...(dm.historique || []), { at, statut: 'refuse', par: req.ctx.name, motif }] });
      return res.json({ ok: true, refuse: true, relances: n });
    }
    res.json({ ok: true, relances: n });
  }));

  /* ---------- factures (CRM) : règlements en plusieurs acomptes, envoi, relances, archives, avoirs ---------- */
  async function creerFacture(d, type, ctx) {
    const cl = await store.get('clients/' + d.clientId);
    const t = totaux(d);
    const autres = (await store.list('factures')).map(x => x.data).filter(f => f.devisId === d.id && !f.annuleeParAvoir && f.type !== 'avoir');
    const acompteFacture = autres.filter(f => f.type === 'acompte').reduce((s2, f) => s2 + totaux(f).ttcCents, 0);
    let lignes = d.lignes, remiseCents = d.remiseCents || 0, dejaRegleCents = 0;
    const tl = FAC.estRepris(d) ? d.teamleader : null;
    if (tl && type === 'acompte') throw new Error('Dossier repris de Teamleader : l’acompte y a déjà été traité. Créez la facture de solde.');
    if (type === 'acompte') {
      const acR = regleAcompte(t.ttcCents, d, (await cat.get()).reglages.tarifs);
      const montant = acR.cents;
      /* acompte réparti au prorata des taux de TVA du devis */
      lignes = Object.entries(t.tva).map(([taux, tv]) => { const ttc = tv + Math.round(tv / (taux / 100)); return { designation: `Acompte ${acR.pct} % sur devis ${d.numero} (TVA ${taux} %)`, qte: 1, unite: '', puCents: Math.round(montant * ttc / t.ttcCents), tva: +taux }; });
      if (lignes.length) lignes[lignes.length - 1].puCents += montant - lignes.reduce((s2, l) => s2 + l.puCents, 0); /* le centime d'arrondi va sur la dernière ligne */
      remiseCents = 0;
    } else if (type === 'solde' || (type === 'totale' && acompteFacture)) dejaRegleCents = acompteFacture;
    if (tl?.payeCents && tl.encaissePar === 'jlb') {
      /* acompte encaissé par JLB Event : la facture Magnolia ne porte que sur le reste, réparti au prorata des taux de TVA */
      const montant = Math.max(0, t.ttcCents - tl.payeCents);
      if (!montant) throw new Error('Tout a été encaissé par JLB Event : il n’y a rien à facturer par Magnolia.');
      lignes = Object.entries(t.tva).map(([taux, tv]) => { const ttc = +taux ? tv + Math.round(tv / (taux / 100)) : t.ttcCents; return { designation: `Solde de la prestation, devis ${d.numero}, après l’acompte de ${euros(tl.payeCents)} encaissé par JLB Event (TVA ${taux} %)`, qte: 1, unite: '', puCents: Math.round(montant * ttc / t.ttcCents), tva: +taux }; });
      lignes[lignes.length - 1].puCents += montant - lignes.reduce((s2, l) => s2 + l.puCents, 0);
      remiseCents = 0;
    } else if (tl?.payeCents) dejaRegleCents += tl.payeCents;
    const id = 'f_' + rid(8), token = rid(18);
    const numero = await prochainNumero(store, 'facture');
    const f = FAC.resume({ id, numero, token, type, devisId: d.id, devisNumero: d.numero, clientId: d.clientId, client: { nom: cl?.nom || d.clientNom || '', societe: cl?.societe || '', email: cl?.email || '', tel: cl?.tel || '', adresse: [cl?.adresse, [cl?.cp, cl?.ville].filter(Boolean).join(' ')].filter(Boolean).join('\n') },
      objet: `${d.evenement?.type || 'Événement'} du ${dateFr(d.evenement?.date)}`, evenementDate: d.evenement?.date || '', commercial: d.commercial?.nom || '', date: new Date().toISOString().slice(0, 10), lignes, remiseCents, remisePct: remiseCents ? d.remisePct ?? null : null, ...(remiseCents && d.remiseMotif ? { remiseMotif: d.remiseMotif } : {}), dejaRegleCents, ...(tl && dejaRegleCents ? { dejaRegleLibelle: 'Acompte déjà réglé' } : {}), reglements: tl?.reglements || [], payee: false, createdAt: new Date().toISOString(), creePar: ctx.name });
    if (cl?.enCompte && !f.echeance) f.echeance = new Date(Date.now() + COMPTE_DELAI_JOURS * 864e5).toISOString().slice(0, 10); /* client en compte : paiement à 30 jours */
    await store.set('factures/' + id, f);
    await store.set('_facturetoken/' + sha(token), { id });
    if (tl?.reglements?.length) await store.set('devis/' + d.id, { ...d, teamleader: { ...tl, reglements: [], reglementsFactures: tl.reglements } }); /* passés sur la facture : jamais comptés deux fois */
    audit(ctx, 'facture créée', 'factures/' + id, numero);
    return f;
  }
  const tarifs = async () => (await cat.get()).reglages.tarifs || {};
  /* liste enrichie : reste à payer, échéance, statut (à envoyer, non réglée, en retard, réglée, archivée…) */
  A.get('/actions/factures', wrap(async (req, res) => {
    const T = await tarifs();
    const vis = await visibles(req);
    const l = (await store.list('factures')).map(x => x.data).filter(Boolean).filter(f => !vis || vis.factures.has(f.id)).map(f => { const e = FAC.etat(f); return { ...f, lignes: undefined, etat: { dueCents: e.dueCents, regleCents: e.regleCents, resteCents: e.resteCents, ttcCents: e.ttcCents, nb: e.reglements.length }, statutF: FAC.statut(f, T), echeance: FAC.echeance(f, T), reglements: e.reglements }; });
    res.json(l.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
  }));
  /* clients en rouge : événement dans 20 jours ou moins et pas entièrement payé (Jean-Luc, 2026-12-09) */
  A.get('/actions/alertes-paiement', wrap(async (req, res) => {
    const vis = await visibles(req);
    const [dv, fa, dem] = await Promise.all([store.list('devis'), store.list('factures'), store.list('demandes')]);
    const V = dv.map(x => ({ ...x.data, id: x.data?.id || x.id })).filter(v => !vis || vis.devis.has(v.id));
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    res.json(FAC.alertesPaiement(V, fa.map(x => x.data).filter(Boolean), dem.map(x => ({ ...x.data, id: x.data?.id || x.id })), today));
  }));
  A.get('/actions/facture/:id', wrap(async (req, res) => {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Facture introuvable.' });
    const T = await tarifs(), d = f.devisId ? await store.get('devis/' + f.devisId) : null;
    const e = FAC.etat(f);
    res.json({ ...f, etat: { dueCents: e.dueCents, regleCents: e.regleCents, resteCents: e.resteCents, ttcCents: e.ttcCents, tropPercuCents: e.tropPercuCents, rembourseCents: e.rembourseCents }, reglements: FAC.libelles(f), statutF: FAC.statut(f, T), echeance: FAC.echeance(f, T), propose: FAC.montantPropose(f, d, T), moyens: FAC.MOYENS, devis: d ? { id: d.id, numero: d.numero, token: d.token } : null });
  }));
  A.post('/actions/facture-depuis-devis/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    if (d.statut !== 'accepte') return res.status(400).json({ error: 'Le devis doit d’abord être accepté.' });
    const type = ['acompte', 'solde', 'totale'].includes(req.body?.type) ? req.body.type : 'totale';
    if (FAC.estRepris(d) && (await facturesDuDevis(d)).length) return res.status(400).json({ error: 'Une facture existe déjà pour ce dossier.' });
    try { res.json({ ok: true, id: (await creerFacture(d, type, req.ctx)).id }); } catch (e) { if (!FAC.estRepris(d)) throw e; res.status(400).json({ error: e.message }); }
  }));
  /* un règlement du client sur un devis signé : la facture du devis est créée (« à envoyer ») ou complétée */
  /* règlement du client sur un devis accepté : la facture « totale » du devis est créée (« à envoyer ») ou complétée, la fiche passe en « Réservé » */
  async function reglementSurDevis(d, body, ctx, { statut = true } = {}) {
    const r = FAC.nouveauReglement(body, ctx.name, rid);
    const ex = (await store.list('factures')).map(x => x.data).filter(f => f.devisId === d.id && (f.type === 'totale' || (FAC.estRepris(d) && f.type === 'solde')) && !f.annuleeParAvoir).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    if (!ex && FAC.estRepris(d)) return OPPS.noterReglement(d, body, ctx.name); /* repris de Teamleader : noté sur le devis, aucun numéro de facture */
    const f = ex || await creerFacture(d, 'totale', ctx);
    r.at = new Date().toISOString(); /* après la création de la facture, pour l'historique */
    const next = FAC.resume({ ...f, reglements: [...(f.reglements || []), r] });
    await store.set('factures/' + f.id, next);
    if (d.demandeId && statut) await changerStatut(d.demandeId, 'reserve', ctx.name);
    audit(ctx, 'règlement enregistré', 'factures/' + f.id, `${f.numero} · ${euros(r.montantCents)} · ${r.moyen}`);
    return { ok: true, id: f.id, numero: f.numero, cree: !ex, resteCents: next.resteCents, payee: next.payee, regleCents: next.regleCents, totalCents: next.totalCents };
  }
  A.post('/actions/reglement-devis/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Devis introuvable.' });
    if (d.statut !== 'accepte') return res.status(400).json({ error: 'Le devis doit d’abord être signé par le client.' });
    try { res.json(await reglementSurDevis(d, req.body, req.ctx)); } catch (e) { res.status(400).json({ error: e.message }); }
  }));
  /* « Réserver » depuis Suivi client (Jean-Luc, 2026-11-27) : acompte reçu (chèque, virement…) → le devis de la fiche est
     accepté s'il ne l'était pas (accord sans signature en ligne, noté), le règlement est enregistré sur sa facture
     (créée au besoin, avec le reste dû) et la fiche quitte « En cours » pour « Réservé ». */
  A.post('/actions/reserver/:id', sameSite, json, wrap(async (req, res) => {
    const dem = await store.get('demandes/' + req.params.id);
    if (!dem) return res.status(404).json({ error: 'Fiche introuvable.' });
    const l = (await store.list('devis')).map(x => x.data).filter(x => x && x.demandeId === dem.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    let d = l.find(x => x.statut === 'accepte') || l.find(x => x.statut === 'envoye') || l.find(x => x.statut !== 'refuse') || l[0];
    if (!d) d = await store.get('devis/' + await devisDepuisDemande(dem, req.ctx));
    if (!(d.lignes || []).length || !(totaux(d).ttcCents > 0)) return res.status(400).json({ error: `Le devis ${d.numero} est vide : ajoutez d’abord les prestations, puis réservez.` });
    try { FAC.nouveauReglement(req.body, req.ctx.name, rid); } catch (e) { return res.status(400).json({ error: e.message }); }
    if (d.statut !== 'accepte') {
      const now = new Date().toISOString();
      d = { ...d, statut: 'accepte', accordManuel: { at: now, par: req.ctx.name, comment: 'Acompte reçu (' + (FAC.MOYENS.includes(req.body?.moyen) ? req.body.moyen : 'Virement') + ')' }, envoyeLe: d.envoyeLe || null };
      await store.set('devis/' + d.id, d);
      audit(req.ctx, 'devis accepté (acompte reçu)', 'devis/' + d.id, d.numero);
    }
    alerterPlateaux(d.id).catch(e => log.error?.('[plateaux repas]', e));
    const r = await reglementSurDevis(d, req.body, req.ctx);
    res.json({ ...r, devisId: d.id, devisNumero: d.numero, devisTtcCents: totaux(d).ttcCents });
  }));
  A.post('/actions/facture-reglement/:id', sameSite, json, wrap(async (req, res) => {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Facture introuvable.' });
    if (f.type === 'avoir' || f.annuleeParAvoir) return res.status(400).json({ error: 'Cette facture est annulée par un avoir.' });
    if (f.annulation) return res.status(400).json({ error: 'L’opportunité de cette facture est annulée : rouvrez-la d’abord dans Opportunités en cours.' });
    let r; try { r = FAC.nouveauReglement(req.body, req.ctx.name, rid); } catch (e) { return res.status(400).json({ error: e.message }); }
    const base = !(f.reglements || []).length && f.payee ? { ...f, payee: false } : f; /* ancienne facture « payée » sans détail : on repart de zéro */
    const next = FAC.resume({ ...base, reglements: [...(f.reglements || []), r] });
    await store.set('factures/' + f.id, next);
    const d = f.devisId && await store.get('devis/' + f.devisId);
    if (d?.demandeId) await changerStatut(d.demandeId, 'reserve', req.ctx.name);
    audit(req.ctx, 'règlement enregistré', 'factures/' + f.id, `${f.numero} · ${euros(r.montantCents)} · ${r.moyen}`);
    res.json({ ok: true, resteCents: next.resteCents, payee: next.payee });
  }));
  A.post('/actions/facture-reglement-retirer/:id', sameSite, json, wrap(async (req, res) => {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Facture introuvable.' });
    const r = (f.reglements || []).find(x => x.id === req.body?.rid);
    if (!r) return res.status(404).json({ error: 'Règlement introuvable.' });
    const next = FAC.resume({ ...f, archivee: false, reglements: f.reglements.filter(x => x.id !== r.id), reglementsRetires: [...(f.reglementsRetires || []), { ...r, retireLe: new Date().toISOString(), retirePar: req.ctx.name }] });
    await store.set('factures/' + f.id, next);
    await plusRienPaye(next, req.ctx);
    audit(req.ctx, 'règlement retiré', 'factures/' + f.id, `${f.numero} · ${euros(r.montantCents)}`);
    res.json({ ok: true });
  }));
  /* plus aucun règlement sur l'opportunité : elle quitte « Opps validées » et revient dans « Opps en cours » (Jean-Luc, 2026-12-24) */
  async function plusRienPaye(f, ctx) {
    const d = f.devisId && await store.get('devis/' + f.devisId), dem = d?.demandeId && await store.get('demandes/' + d.demandeId);
    if (!dem || dem.statut !== 'reserve') return;
    const V = (await store.list('devis')).map(x => x.data).filter(v => v?.demandeId === dem.id), ids = new Set(V.map(v => v.id));
    if (V.some(v => v.regle || v.commandeDirecte?.payeLe || FAC.payeRepris(v) > 0) || (await store.list('factures')).some(x => ids.has(x.data?.devisId) && x.data.type !== 'avoir' && !x.data.annuleeParAvoir && FAC.etat(x.data).regleCents > 0)) return;
    await changerStatut(dem.id, 'accord', ctx.name);
  }
  /* ancien bouton « Marquer payée » : ajoute un règlement du reste dû */
  A.post('/actions/facture-payee/:id', sameSite, json, wrap(async (req, res) => {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Facture introuvable.' });
    if (f.annulation) return res.status(400).json({ error: 'L’opportunité de cette facture est annulée : rouvrez-la d’abord dans Opportunités en cours.' });
    const e = FAC.etat(f);
    let next;
    if (req.body?.payee) next = FAC.resume({ ...f, reglements: [...(f.reglements || []), FAC.nouveauReglement({ montantCents: e.resteCents || e.dueCents, moyen: req.body?.moyen }, req.ctx.name, rid)] });
    else next = FAC.resume({ ...f, payee: false, archivee: false, reglements: [] });
    await store.set('factures/' + f.id, next);
    const d = await store.get('devis/' + f.devisId);
    if (req.body?.payee && d?.demandeId) await changerStatut(d.demandeId, 'reserve', req.ctx.name);
    if (!req.body?.payee) await plusRienPaye(next, req.ctx);
    audit(req.ctx, req.body?.payee ? 'facture payée' : 'facture non payée', 'factures/' + f.id, f.numero);
    res.json({ ok: true });
  }));
  /* e-mail de la facture : chaque acompte versé avec sa date, puis le solde restant dû */
  function factureMail(f, R, { message = '', relance = false } = {}) {
    const e = FAC.etat(f), regs = FAC.libelles(f), lien = `${SITE}/facture/${f.token}`, prenom = esc(prenomDe(f.client?.nom));
    const ech = FAC.echeance(f, R.tarifs || {});
    const avoir = f.type === 'avoir';
    const ligne = (a, b, gras) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #e7e1d3${gras ? ';font-weight:700' : ''}">${a}</td><td style="padding:6px 10px;border-bottom:1px solid #e7e1d3;text-align:right;white-space:nowrap${gras ? ';font-weight:700' : ''}">${b}</td></tr>`;
    const tableau = avoir ? '' : `<table style="border-collapse:collapse;min-width:300px;margin:12px 0;background:#fbf8f1;border:1px solid #e7e1d3">${ligne('Montant de la facture (TTC)', euros(e.dueCents))}${regs.map(r => ligne(`${esc(r.libelle)} versé le ${esc(dateFr(r.date))} <small style="color:#6b6b6b">(${esc(r.moyen)})</small>`, '− ' + euros(r.montantCents))).join('')}${ligne(e.resteCents ? 'Solde restant dû' : 'Solde', e.resteCents ? euros(e.resteCents) : 'Facture entièrement réglée ✓', true)}</table>`;
    const intro = message ? `<p>${esc(message).replace(/\n/g, '<br>')}</p>`
      : avoir ? `<p>Veuillez trouver votre avoir ${esc(f.numero)} de ${euros(e.ttcCents)} TTC, qui annule la facture ${esc(f.factureNumero || '')}.</p>`
      : relance ? `<p>Sauf erreur de notre part, le solde de votre facture ${esc(f.numero)} (${esc(f.objet || '')}) n’a pas encore été réglé${ech ? ` ; il était attendu au plus tard le ${esc(dateFr(ech))}` : ''}.</p>`
      : `<p>Veuillez trouver votre facture ${esc(f.numero)} pour votre ${esc(String(f.objet || 'événement').toLowerCase())}.</p>`;
    const P = R.paiement || {};
    const payer = e.resteCents && !avoir ? `${/^https:\/\//.test(P.lien || '') ? `<p><a href="${esc((l => l.startsWith('/') ? SITE + l : l)(PC.lien({ base: P.lien, type: 'facture', token: f.token, ref: f.numero, email: f.client?.email })))}" style="background:#b8913a;color:#fff;padding:10px 18px;text-decoration:none;border-radius:4px;display:inline-block">Régler ${euros(e.resteCents)} par carte</a></p>${PC.rappelMontant(e.resteCents, { mail: true })}` : ''}${P.iban ? `<p style="font-size:14px">Par virement : ${esc(P.titulaire || 'Magnolia Traiteur')} · IBAN <b>${esc(P.iban)}</b>${P.bic ? ' · BIC ' + esc(P.bic) : ''} · référence <b>${esc(f.numero)}</b></p>` : ''}${ech && !relance ? `<p>Solde à régler au plus tard le <b>${esc(dateFr(ech))}</b>.</p>` : ''}` : '';
    const html = `<div style="font-family:Arial,sans-serif;color:#1f2a24;line-height:1.5"><p>Bonjour ${prenom},</p>${intro}${tableau}${payer}<p><a href="${lien}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">${avoir ? 'Voir l’avoir' : 'Voir et imprimer la facture'}</a></p><p>${relance ? 'Si votre règlement est déjà parti, merci de ne pas tenir compte de ce message. ' : ''}Merci pour votre confiance,<br>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p></div>`;
    const text = [`Bonjour,`, message || (relance ? `Le solde de votre facture ${f.numero} reste à régler.` : `Votre ${avoir ? 'avoir' : 'facture'} ${f.numero}.`), ...regs.map(r => `${r.libelle} versé le ${dateFr(r.date)} : ${euros(r.montantCents)}`), avoir ? '' : `Solde restant dû : ${euros(e.resteCents)}`, lien].filter(Boolean).join('\n');
    const sujet = relance ? `Rappel : solde de votre facture Magnolia Traiteur ${f.numero}` : `Votre ${avoir ? 'avoir' : 'facture'} Magnolia Traiteur ${f.numero}${!avoir && e.reglements.length && e.resteCents ? ' · solde ' + euros(e.resteCents) : ''}`;
    const sms = relance ? `Magnolia Traiteur : rappel, le solde de ${euros(e.resteCents)} de votre facture ${f.numero} reste a regler. Voir : ${lien}` : `Magnolia Traiteur : votre facture ${f.numero} est disponible${e.resteCents ? `, solde restant du ${euros(e.resteCents)}` : ''}. Voir : ${lien}`;
    return { to: f.client?.email || '', tel: f.client?.tel || '', sujet, html, text, sms, lien };
  }
  async function envoiFacture(req, res, relance) {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Facture introuvable.' });
    if (!f.client?.tel || !f.client?.email) { const cl = f.clientId && await store.get('clients/' + f.clientId); if (cl) f.client = { ...f.client, email: f.client?.email || cl.email || '', tel: f.client?.tel || cl.tel || '' }; }
    const R = (await cat.get()).reglages;
    const m = factureMail(f, R, { message: s(req.body?.message, 3000), relance });
    if (req.body?.apercu) return res.json({ ok: true, ...m });
    const canaux = (Array.isArray(req.body?.canaux) ? req.body.canaux : ['email']).filter(k => ['email', 'sms'].includes(k));
    if (!canaux.length) return res.status(400).json({ error: 'Choisissez e-mail et/ou SMS.' });
    if (canaux.includes('email') && !isEmail(m.to)) return res.status(400).json({ error: 'Ce client n’a pas d’adresse e-mail : complétez sa fiche.' });
    if (canaux.includes('sms') && !m.tel) return res.status(400).json({ error: 'Ce client n’a pas de téléphone : complétez sa fiche.' });
    if (canaux.includes('email')) await brevo.sendEmail({ signature: req.ctx, to: m.to, name: f.client?.nom, replyTo: R.email, subject: m.sujet, html: m.html, text: m.text });
    if (canaux.includes('sms')) await brevo.sendSms({ to: m.tel, content: m.sms });
    const now = new Date().toISOString(), e = FAC.etat(f);
    const trace = { at: now, canaux, par: req.ctx.name, regleCents: e.regleCents, resteCents: e.resteCents };
    await store.set('factures/' + f.id, relance ? { ...f, relances: [...(f.relances || []), trace] } : { ...f, envoyeeLe: f.envoyeeLe || now, envois: [...(f.envois || []), trace] });
    audit(req.ctx, relance ? 'relance facture' : 'facture envoyée', 'factures/' + f.id, f.numero);
    res.json({ ok: true, lien: m.lien, test: !brevo.live });
  }
  A.post('/actions/envoyer-facture/:id', sameSite, json, wrap((req, res) => envoiFacture(req, res, false)));
  A.post('/actions/relancer-facture/:id', sameSite, json, wrap((req, res) => envoiFacture(req, res, true)));
  /* « 👁 Voir la facture » du cadre Envoyer au client (Jean-Luc, 2026-12-09) : l'e-mail avec le message saisi, le SMS
     s'il est coché, puis la facture telle que le client l'ouvrira. Rien n'est envoyé. */
  A.get('/factures/:id/apercu-envoi', wrap(async (req, res) => {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).send('Facture introuvable.');
    if (!f.client?.tel || !f.client?.email) { const cl = f.clientId && await store.get('clients/' + f.clientId); if (cl) f.client = { ...f.client, email: f.client?.email || cl.email || '', tel: f.client?.tel || cl.tel || '' }; }
    const R = (await cat.get()).reglages, relance = req.query.relance === '1';
    const canaux = String(req.query.canaux || 'email').split(',').filter(k => ['email', 'sms'].includes(k));
    const m = factureMail(f, R, { message: s(req.query.message, 3000), relance });
    const avoir = f.type === 'avoir', doc = avoir ? 'l’avoir' : 'la facture';
    const attr = x => esc(String(x)).replace(/"/g, '&quot;');
    const ajuste = "try{var h=this.contentDocument.documentElement.scrollHeight;this.style.height=(h+10)+'px'}catch(e){}";
    res.set('Cache-Control', 'no-store').send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aperçu de l’envoi</title><style>
body{margin:0;background:#f4efe4;font-family:Arial,sans-serif;color:#1f2a24}
.bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px 16px;background:#fff8e6;border-bottom:2px solid #b8955a;font-size:14px}
.bar button{background:#1d3b2f;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}
.w{max-width:900px;margin:0 auto;padding:16px}
.c{background:#fff;border:1px solid #e2d8c3;border-radius:12px;padding:14px 16px;margin:0 0 16px;box-shadow:0 2px 8px rgba(0,0,0,.05)}
.c h2{margin:0 0 8px;font-size:17px;color:#1d3b2f}.c p{margin:4px 0;font-size:14px}.m{color:#6b6b6b;font-size:13px}
.c iframe{width:100%;border:1px solid #e7e1d3;border-radius:8px;background:#fff;display:block;margin-top:10px;min-height:220px}
.sms{background:#e9f7ee;border-radius:14px;padding:10px 14px;max-width:420px;font-size:14px;margin-top:8px;word-break:break-word}
.err{color:#b3261e;font-weight:700}
.dedans .bar{display:none}
</style></head><body><script>if(window.top!==window)document.body.className='dedans'</script><div class="bar"><span><b>👁 Ce que le client va recevoir</b> · rien n’est envoyé.</span><button type="button" onclick="if(window.top!==window){parent.postMessage('mg-fermer-apercu',location.origin)}else{window.close()}">Fermer l’aperçu</button></div><div class="w">
${canaux.includes('email') ? `<section class="c"><h2>✉ L’e-mail</h2><p>À : <b>${m.to ? esc(m.to) : '<span class="err">pas d’adresse e-mail sur la fiche client</span>'}</b></p><p>Objet : <b>${esc(m.sujet)}</b></p><iframe sandbox="allow-same-origin allow-popups" title="E-mail" srcdoc="${attr(`<!doctype html><html><head><meta charset="utf-8"><base target="_blank"></head><body style="margin:12px">${m.html}</body></html>`)}" onload="${ajuste}"></iframe></section>` : ''}
${canaux.includes('sms') ? `<section class="c"><h2>💬 Le SMS</h2><p>À : <b>${m.tel ? esc(m.tel) : '<span class="err">pas de portable sur la fiche client</span>'}</b></p><div class="sms">${esc(m.sms)}</div></section>` : ''}
<section class="c"><h2>🧾 ${avoir ? 'L’avoir' : 'La facture'}</h2><p class="m">C’est ${doc} que le client ouvre avec le bouton du message.</p><iframe title="${avoir ? 'Avoir' : 'Facture'}" src="/api/admin/factures/${encodeURIComponent(f.id)}/apercu?barre=0" onload="${ajuste}" style="min-height:900px"></iframe></section>
</div></body></html>`);
  }));
  A.post('/actions/archiver-facture/:id', sameSite, json, wrap(async (req, res) => {
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Facture introuvable.' });
    const archivee = req.body?.archivee !== false;
    if (archivee && !FAC.etat(f).payee && !f.annuleeParAvoir && f.type !== 'avoir') return res.status(400).json({ error: 'Seule une facture entièrement réglée s’archive : elle reste dans « Non réglées » tant qu’il reste un solde.' });
    await store.set('factures/' + f.id, { ...f, archivee, archiveeLe: archivee ? new Date().toISOString() : null });
    audit(req.ctx, archivee ? 'facture archivée' : 'facture désarchivée', 'factures/' + f.id, f.numero);
    res.json({ ok: true });
  }));
  /* une facture émise ne s'efface pas : l'avoir l'annule (numérotation continue A-année-n°) */
  A.post('/actions/avoir-facture/:id', sameSite, json, wrap(async (req, res) => {
    if (!req.ctx.droits.factures) return refus(res, 'factures');
    const f = await store.get('factures/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Facture introuvable.' });
    if (f.type === 'avoir' || f.annuleeParAvoir) return res.status(400).json({ error: 'Cette facture est déjà annulée.' });
    const a = await creerAvoir(f, s(req.body?.motif, 300), req.ctx);
    res.json({ ok: true, id: a.id, numero: a.numero });
  }));
  async function creerAvoir(f, motif, ctx) {
    const id = 'f_' + rid(8), token = rid(18), numero = await prochainNumero(store, 'avoir');
    const a = { id, numero, token, type: 'avoir', factureId: f.id, factureNumero: f.numero, devisId: f.devisId, devisNumero: f.devisNumero, clientId: f.clientId, client: f.client, objet: `Avoir sur la facture ${f.numero}${motif ? ' · ' + motif : ''}`, motif, date: new Date().toISOString().slice(0, 10), lignes: f.lignes, remiseCents: f.remiseCents || 0, dejaRegleCents: f.dejaRegleCents || 0, reglements: [], createdAt: new Date().toISOString(), creePar: ctx.name };
    a.totalCents = FAC.etat(a).dueCents; a.payee = true;
    await store.set('factures/' + id, a);
    await store.set('_facturetoken/' + sha(token), { id });
    await store.set('factures/' + f.id, { ...f, annuleeParAvoir: { id, numero, le: a.createdAt, par: ctx.name } });
    audit(ctx, 'avoir créé', 'factures/' + id, `${numero} annule ${f.numero}`);
    return a;
  }
  /* « Clôturer » / « Annuler » une opportunité, réglée ou non (Jean-Luc, 2026-12-23, server/cloture.js) */
  const FIN_OPP = require('./cloture').routes(A, { store, sameSite, json, wrap, audit, voitDoc, priseDe, creerAvoir, rid });
  /* factures fournisseurs rattachées à une opportunité, acomptes et soldes payés, marge réelle (Jean-Luc, 2026-12-23, server/depenses.js) */
  const DEPENSES = require('./depenses').routes(A, { store, cat, sameSite, json, wrap, audit, peut, visibles, multer, rid, priveDir: path.resolve(env.PRIVATE_DIR || path.join(path.dirname(uploadDir), 'prive')),
    disque: octets => { const pl = DISQUE.place(uploadDir); if (pl && pl.libre < octets + DISQUE.MARGE_ENVOI) { alerteDisquePlein(); throw Object.assign(new Error(DISQUE.MSG_PLEIN), { saisie: true, status: 507 }); } } });
  /* factures reçues par e-mail : ajoutées toutes seules à l'opportunité quand c'est certain, sinon « à rattacher » (Jean-Luc, 2026-12-23) */
  RECUES = require('./factures-recues').creer(A, { store, cat, ia, iaJson: IA.json, brevo, SITE, sameSite, json, wrap, audit, peut, visibles, rid, log, env, boiteConfig: () => BOITE.config(), depenses: DEPENSES,
    droitsDe: DR.droitsDe, trouverLieu: BM.trouverLieu, priveDir: path.resolve(env.PRIVATE_DIR || path.join(path.dirname(uploadDir), 'prive')) });
  app.locals.facturesRecues = RECUES;

  /* ---------- appels et visios programmés avec un client (fiche client) : agenda des commerciaux, invitation au client, rappel avant l'heure ---------- */
  const parisMs = (date, heure = '09:00') => {
    const [y, m, d] = date.split('-').map(Number), [h, mi] = heure.split(':').map(Number), g = Date.UTC(y, m - 1, d, h, mi);
    const vu = tz => new Date(new Date(g).toLocaleString('en-US', { timeZone: tz }));
    return g - (vu('Europe/Paris') - vu('UTC'));
  };
  const icsDate = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function icsRdv(r, R) {
    const debut = parisMs(r.date, r.heure), fin = debut + (r.duree || 30) * 6e4;
    const t = x => String(x || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
    const quoi = r.type === 'visio' ? 'Visio' : 'Appel';
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Magnolia Traiteur//Back-office//FR', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${r.id}@magnoliatraiteur.fr`, `DTSTAMP:${icsDate(Date.now())}`, `DTSTART:${icsDate(debut)}`, `DTEND:${icsDate(fin)}`,
      `SUMMARY:${t(quoi + ' Magnolia Traiteur' + (r.clientNom ? ' · ' + r.clientNom : ''))}`, `DESCRIPTION:${t([r.motif, r.lien ? 'Lien de la visio : ' + r.lien : '', R?.telephone ? 'Magnolia Traiteur : ' + R.telephone : ''].filter(Boolean).join('\n'))}`,
      ...(r.lien ? [`LOCATION:${t(r.lien)}`, `URL:${r.lien}`] : []), 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Rappel', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  }
  const quandFr = r => `${dateFr(r.date, { weekday: 'long', day: 'numeric', month: 'long' })} à ${r.heure.replace(':', ' h ')}`;
  async function personnesDuRdv(r) {
    const R = (await cat.get()).reglages, P = (R.alertes?.personnes || []).filter(x => x.nom);
    const users = (await store.list('_users')).map(d => d.data).filter(u => !u.disabled);
    const qui = r.commerciaux?.length ? r.commerciaux : [...new Set([...P.map(x => x.nom), ...users.map(u => u.name)])];
    return qui.map(nom => { const p = P.find(x => nomCle(x.nom) === nomCle(nom)) || {}, u = users.find(x => nomCle(x.name) === nomCle(nom)) || {}; return { nom, email: p.email || u.email || '', tel: p.tel || u.portable || '' }; });
  }
  A.post('/actions/rdv-client/:id', sameSite, json, wrap(async (req, res) => {
    const c0 = await store.get('clients/' + req.params.id), c = c0 && { ...c0, id: req.params.id }; /* une fiche créée dans le back-office n'a pas toujours son id dans le document */
    if (!c) return res.status(404).json({ error: 'Client introuvable.' });
    if (String(c.societe || '').trim() && !c.entrepriseId) { /* Société pas encore reliée à sa fiche entreprise (site, import) : on la relie tout de suite */
      const d = { ...c0 }; await ENT.avantClient(d, { ...c0, societe: '' });
      if (d.entrepriseId) { await store.set('clients/' + req.params.id, d); c.entrepriseId = d.entrepriseId; }
    }
    const b = req.body || {}, type = b.type === 'visio' ? 'visio' : 'appel';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || !/^\d{2}:\d{2}$/.test(b.heure || '')) return res.status(400).json({ error: 'Choisissez la date et l’heure.' });
    if (parisMs(b.date, b.heure) < Date.now() - 36e5) return res.status(400).json({ error: 'Cette date est déjà passée.' });
    await prendreEnCharge(demandesDuClient(c), req.ctx.name || req.ctx.email, type === 'visio' ? 'visio programmée' : 'appel programmé');
    const R = (await cat.get()).reglages;
    const id = 'r_' + rid(7), duree = [15, 30, 45, 60, 90].includes(+b.duree) ? +b.duree : 30;
    const perso = /^https:\/\/\S+$/.test(String(b.lienVisio || '').trim()) ? String(b.lienVisio).trim().slice(0, 300) : '';
    const lien = type === 'visio' ? perso || `https://meet.jit.si/MagnoliaTraiteur-${slugify(c.nom || 'client').replace(/-/g, '')}-${rid(6).replace(/[^A-Za-z0-9]/g, '')}` : '';
    const commerciaux = (Array.isArray(b.commerciaux) ? b.commerciaux : []).map(x => s(x, 80)).filter(Boolean).slice(0, 20);
    const reste = parisMs(b.date, b.heure) - Date.now();
    const r = { id, clientId: c.id, clientNom: c.nom || '', type, date: b.date, heure: b.heure, duree, motif: s(b.motif, 600), commerciaux, lien,
      titre: `${b.heure} · ${type === 'visio' ? '🎥 Visio' : '📞 Appel'} ${c.nom || ''}`.trim(), detail: s(b.motif, 600), statut: type, par: req.ctx.name || '', createdAt: new Date().toISOString(), envoye: {}, rappels: Object.fromEntries(RAPPELS.filter(([, ms]) => reste <= ms).map(([k]) => [k, 'inutile'])) };
    const ics = { name: 'rendez-vous-magnolia.ics', content: Buffer.from(icsRdv(r, R)).toString('base64') };
    const prenom = c.prenom || prenomDe(c.nom);
    const avec = commerciaux.length === 1 ? ' avec ' + commerciaux[0] : '';
    if (b.envoyerEmail && c.email) {
      const x = await brevo.sendEmail({ signature: req.ctx, to: c.email, name: c.nom, replyTo: R.email, subject: `Magnolia Traiteur : ${type === 'visio' ? 'notre visio' : 'notre appel'} ${quandFr(r)}`, attachment: [ics],
        html: `<p>Bonjour ${esc(prenom)},</p><p>${type === 'visio' ? `Nous vous proposons un rendez-vous en <b>visio</b>${esc(avec)} <b>${esc(quandFr(r))}</b> (environ ${duree} minutes).` : `Nous vous appellerons${esc(avec)} <b>${esc(quandFr(r))}</b>${c.tel ? ' au ' + esc(c.tel) : ''}.`}</p>${r.motif ? `<p>Objet : ${esc(r.motif)}</p>` : ''}${lien ? `<p><a href="${esc(lien)}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">Rejoindre la visio</a></p><p style="font-size:13px;color:#666">Le lien s’ouvre sur ordinateur, tablette ou téléphone, sans rien installer : ${esc(lien)}</p>` : ''}<p>Le rendez-vous est joint à ce message : ouvrez-le pour l’ajouter à votre agenda.</p><p>À bientôt,<br>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p>`,
        text: `${type === 'visio' ? 'Visio' : 'Appel'} Magnolia Traiteur ${quandFr(r)}. ${r.motif || ''} ${lien}` });
      r.envoye.email = !x?.error && !x?.skipped;
    }
    if (b.envoyerSms && c.tel) {
      const x = await brevo.sendSms({ to: c.tel, content: `Magnolia Traiteur : ${type === 'visio' ? 'visio' : 'appel'}${avec} ${quandFr(r)}.${lien ? ' Lien : ' + lien : ''}`, lien: !lien });
      r.envoye.sms = !x?.error && !x?.skipped;
    }
    await store.set('rdv/' + id, r);
    /* chaque commercial concerné reçoit le rendez-vous pour son propre agenda (Google, iPhone…) */
    for (const p of await personnesDuRdv(r)) if (p.email) brevo.sendEmail({ signature: false, to: p.email, name: p.nom, subject: `${type === 'visio' ? 'Visio' : 'Appel'} avec ${c.nom || 'un client'} ${quandFr(r)}`, attachment: [ics],
      html: `<p>${type === 'visio' ? 'Visio' : 'Appel'} programmé par ${esc(r.par)} avec <b>${esc(c.nom || '')}</b>${c.tel ? ' (' + esc(c.tel) + ')' : ''} <b>${esc(quandFr(r))}</b>.</p>${r.motif ? `<p>Motif : ${esc(r.motif)}</p>` : ''}${lien ? `<p>Lien de la visio : <a href="${esc(lien)}">${esc(lien)}</a></p>` : ''}<p><a href="${SITE}/admin#/clients/${c.id}">Ouvrir la fiche client</a></p>`, text: `${r.titre} ${quandFr(r)} ${lien}` }).catch(() => {});
    await store.set('clients/' + c.id, { ...(await store.get('clients/' + c.id)), derniereActivite: new Date().toISOString() });
    audit(req.ctx, type === 'visio' ? 'visio programmée' : 'appel programmé', 'rdv/' + id, `${c.nom} ${b.date} ${b.heure}`);
    res.json({ ok: true, id, lien, envoye: r.envoye, test: !brevo.live });
  }));
  /* rappels aux commerciaux concernés (règle de Jean-Luc, 2026-11-24) : SMS sur le portable + e-mail, 24 h, 4 h et 1 h avant.
     Vérifié chaque minute ; chaque rappel envoyé est noté sur le rendez-vous (jamais deux fois, même après un redémarrage).
     Rappel manqué (serveur arrêté) : on envoie seulement le plus proche encore utile ; un rendez-vous pris tard n'a que les rappels encore à venir. */
  const RAPPELS = [['24h', 24 * 36e5, 'demain'], ['4h', 4 * 36e5, 'dans 4 h'], ['1h', 36e5, 'dans 1 h']];
  async function rappelsRdv(now = Date.now()) {
    let n = 0;
    for (const { id, data: r } of await store.list('rdv')) {
      if (!r.clientId || !r.type || r.fait || !r.date || !r.heure) continue;
      const t = parisMs(r.date, r.heure); if (t <= now) continue;
      const faits = r.rappels || {}, dus = RAPPELS.filter(([k, ms]) => !faits[k] && t - now <= ms);
      if (!dus.length) continue;
      const [k, , quand] = dus[dus.length - 1];
      const c = await store.get('clients/' + r.clientId) || {};
      const jour = new Date(t).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) === new Date(now).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) ? 'aujourd’hui' : quandFr(r).split(' à ')[0];
      const txt = `Rappel Magnolia (${quand}) : ${r.type === 'visio' ? 'visio' : 'appel'} ${jour} à ${r.heure.replace(':', 'h')} avec ${r.clientNom}${c.tel ? ' ' + c.tel : ''}${r.motif ? '. ' + r.motif.slice(0, 90) : ''}${r.lien ? ' ' + r.lien : ''}`;
      for (const p of await personnesDuRdv(r)) {
        if (p.tel) await brevo.sendSms({ to: p.tel, content: txt, lien: false });
        if (p.email) await brevo.sendEmail({ signature: false, to: p.email, name: p.nom, subject: `Rappel (${quand}) : ${r.type === 'visio' ? 'visio' : 'appel'} avec ${r.clientNom}`, html: `<p>${esc(txt)}</p><p><a href="${SITE}/admin#/clients/${r.clientId}">Ouvrir la fiche client</a></p>`, text: txt });
      }
      const at = new Date(now).toISOString();
      await store.set('rdv/' + id, { ...r, rappels: { ...faits, ...Object.fromEntries(dus.map(([x]) => [x, x === k ? at : 'passé'])) } });
      n++;
    }
    return n;
  }
  app.locals.rappelsRdv = rappelsRdv;
  app.locals.opportuniteDuRappel = opportuniteDuRappel;

  /* ---------- anniversaires des clients : rappel sur le tableau de bord et dans l'agenda, message de vœux par e-mail ou SMS ---------- */
  function prochainAnniv(naissance, ref = new Date()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(naissance || '')) return null;
    const [y, m, d] = naissance.split('-').map(Number), j0 = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
    let a = new Date(j0.getFullYear(), m - 1, d); if (a < j0) a = new Date(j0.getFullYear() + 1, m - 1, d);
    const iso = `${a.getFullYear()}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { date: iso, dans: Math.round((a - j0) / 864e5), age: a.getFullYear() - y };
  }
  async function anniversaires(jours = 14) {
    const out = [];
    for (const { id, data: c } of await store.list('clients')) {
      const a = prochainAnniv(c.naissance); if (!a || a.dans > jours) continue;
      out.push({ id, nom: c.nom, tel: c.tel || '', email: c.email || '', ...a, souhaite: (c.anniversaires || []).includes(a.date.slice(0, 4)), stopEmail: !!c.desinscrit?.email, stopSms: !!c.desinscrit?.sms });
    }
    return out.sort((x, y) => x.dans - y.dans);
  }
  A.get('/actions/anniversaires', wrap(async (req, res) => res.json(await anniversaires(Math.min(366, +req.query.jours || 14)))));
  A.post('/actions/anniversaire/:id', sameSite, json, wrap(async (req, res) => {
    const c0 = await store.get('clients/' + req.params.id), c = c0 && { ...c0, id: req.params.id }; /* une fiche créée dans le back-office n'a pas toujours son id dans le document */
    if (!c) return res.status(404).json({ error: 'Client introuvable.' });
    const canal = req.body?.canal === 'sms' ? 'sms' : 'email', R = (await cat.get()).reglages;
    const prenom = c.prenom || String(c.nom || '').split(' ').filter(w => w !== w.toLocaleUpperCase('fr-FR') || w.length < 2)[0] || String(c.nom || '').split(' ')[0] || '';
    const texte = s(req.body?.texte, 600) || `Joyeux anniversaire ${prenom} ! Toute l’équipe Magnolia Traiteur vous souhaite une très belle journée.`;
    if (canal === 'sms') { if (!c.tel) return res.status(400).json({ error: 'Pas de téléphone sur la fiche.' }); const r = await brevo.sendSms({ to: c.tel, content: texte }); if (r?.error || r?.skipped) return res.status(400).json({ error: 'SMS non parti : ' + (r.error || r.skipped) }); }
    else { if (!c.email) return res.status(400).json({ error: 'Pas d’e-mail sur la fiche.' }); const r = await brevo.sendEmail({ signature: req.ctx, to: c.email, name: c.nom, replyTo: R.email, subject: `Joyeux anniversaire ${prenom} !`, html: `<p>${esc(texte)}</p><p>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p>`, text: texte }); if (r?.error || r?.skipped) return res.status(400).json({ error: 'E-mail non parti : ' + (r.error || r.skipped) }); }
    const now = new Date().toISOString(), an = prochainAnniv(c.naissance, new Date(Date.now() - 3 * 864e5))?.date.slice(0, 4) || now.slice(0, 4);
    await store.set('clients/' + c.id, { ...c, anniversaires: [...new Set([...(c.anniversaires || []), an])], journal: [...(c.journal || []), { id: rid(6), at: now, type: 'note', texte: `🎂 Message d’anniversaire envoyé par ${canal === 'sms' ? 'SMS' : 'e-mail'} : « ${texte} »`, par: req.ctx.name || '' }] });
    audit(req.ctx, 'anniversaire souhaité', 'clients/' + c.id, canal);
    res.json({ ok: true });
  }));

  /* ---------- historique complet d'un client (fiche CRM) : demandes, devis, signatures, factures, règlements, e-mails et SMS, appels, notes ---------- */
  const telCourt = t => { let d = String(t || '').replace(/\D/g, ''); if (d.startsWith('0033')) d = d.slice(4); else if (d.startsWith('33') && d.length === 11) d = d.slice(2); return d.replace(/^0/, ''); };
  A.get('/actions/historique-client/:id', wrap(async (req, res) => {
    const c0 = await store.get('clients/' + req.params.id), c = c0 && { ...c0, id: req.params.id }; /* une fiche créée dans le back-office n'a pas toujours son id dans le document */
    if (!c) return res.status(404).json({ error: 'Client introuvable.' });
    const [dem, dv, fac, out, rdv, camps] = await Promise.all(['demandes', 'devis', 'factures', '_outbox', 'rdv', '_campagnes'].map(k => store.list(k).then(l => l.map(x => x.data))));
    const vis = await visibles(req); /* « seulement ses opportunités » : les dossiers des autres commerciaux n'apparaissent pas */
    const demandes = dem.filter(d => d.clientId === c.id && (!vis || vis.demandes.has(d.id)));
    const devisL = dv.filter(d => (d.clientId === c.id || (d.demandeId && demandes.some(x => x.id === d.demandeId))) && (!vis || vis.devis.has(d.id)));
    const facts = req.ctx.droits.factures ? fac.filter(f => (f.clientId === c.id || devisL.some(d => d.id === f.devisId)) && (!vis || vis.factures.has(f.id))) : [];
    const mails = [c.email, ...demandes.map(d => d.contact?.email)].filter(Boolean).map(x => String(x).trim().toLowerCase());
    const tels = [c.tel, ...demandes.map(d => d.contact?.tel)].map(telCourt).filter(x => x.length >= 8);
    const ev = [];
    const add = (at, type, titre, o = {}) => { if (at) ev.push({ at, type, titre, ...o }); };
    const lbl = { demande: 'Demande', devis_envoye: 'Devis envoyé', relance: 'Relance', discussion: 'En discussion', accord: 'Accord du client', reserve: 'Réservé (acompte reçu)', refuse: 'Refusé', termine: 'Terminé' };
    for (const d of demandes) {
      const e = d.evenement || {};
      add(d.createdAt, 'demande', d.type === 'contact' ? `Message reçu : ${d.sujet || 'question'}` : `Demande de devis ${d.ref || ''}`.trim(), { detail: [e.type, e.date ? dateFr(e.date) : '', e.invites ? e.invites + ' pers.' : '', e.ville].filter(Boolean).join(' · ') + (d.message ? '\n« ' + String(d.message).slice(0, 400) + ' »' : ''), montantCents: d.totalEstimeCents || null, montantLib: 'estimé', par: d.source || (d.lignes?.length ? 'site' : ''), lien: '#/demandes/' + d.id });
      for (const h of (d.historique || []).slice(1)) if (!['devis_envoye', 'relance'].includes(h.statut)) add(h.at, 'statut', 'Étape : ' + (lbl[h.statut] || h.statut) + (h.motif ? ' · motif : ' + h.motif : ''), { par: h.par, ref: d.ref, lien: '#/demandes/' + d.id });
      for (const r of d.relancesNotees || []) add(r.at, r.how === 'appel' ? 'appel' : 'note', r.how === 'appel' ? 'Appel téléphonique' : 'Relance faite (notée)', { par: r.par, ref: d.ref });
      if (d.notes) add(d.updatedAt || d.createdAt, 'note', 'Note sur la demande ' + (d.ref || ''), { detail: d.notes, fixe: true });
    }
    const lies = []; /* envois déjà montrés : on ne répète pas l'e-mail correspondant */
    for (const d of devisL) {
      const t = totaux(d), num = d.numero || '';
      add(d.createdAt, 'devis', `Devis ${num} préparé${d.auto ? ' par l’IA' : ''}`, { montantCents: t.ttcCents, par: d.auto ? '' : d.commercial?.nom || '', lien: '#/devis/' + d.id, statutDevis: d.statut });
      for (const x of d.envois || []) { add(x.at, 'envoi', `Devis ${num} ${x.paiement ? 'renvoyé avec demande de paiement' : 'envoyé'} par ${x.ia ? 'l’IA' : x.par || 'l’équipe'}`, { detail: (x.paiement ? '💳 ' + PAY.resume(x.paiement) + ' · ' : '') + (x.ia ? 'Envoi automatique, aussitôt la demande reçue, ' : '') + 'par ' + (x.canaux || ['email']).map(k => k === 'sms' ? 'SMS' : 'e-mail').join(' et '), montantCents: t.ttcCents, par: x.ia ? '✨ IA' : x.par, lien: d.token ? '/devis/' + d.token : '' }); lies.push([x.at, num]); }
      if (d.vuLe) add(d.vuLe, 'vu', `Le client a ouvert le devis ${num}`);
      for (const r of d.relances || []) { add(r.at, 'relance', `Relance : ${r.modele || ''}`.trim(), { detail: 'Devis ' + num, par: r.par }); lies.push([r.at, num, true]); }
      for (const m of d.commentaires || []) add(m.at, 'commentaire', `Commentaire du client sur le devis ${num}`, { detail: m.texte, lien: '#/devis/' + d.id });
      for (const r of d.rappels || []) { if (!r.smsSeul) add(r.at, 'rappel', `📞 Le client demande à être rappelé suite à son devis ${num}`, { lien: '#/devis/' + d.id }); for (const x of r.sms || []) { add(x.at, 'sms', `SMS envoyé au client pour le rappeler (devis ${num})`, { detail: x.texte, par: x.par }); lies.push([x.at, num, true]); } if (r.traiteLe && !r.smsSeul) add(r.traiteLe, 'appel', `✔ Client rappelé (devis ${num})`, { par: r.traitePar || '' }); }
      if (d.signature) add(d.signature.at, 'signe', `Devis ${num} signé en ligne`, { detail: 'Signé par ' + (d.signature.nom || ''), montantCents: t.ttcCents, lien: d.token ? '/devis/' + d.token : '' });
      if (d.refuseLe) add(d.refuseLe, 'refus', `Devis ${num} refusé par le client`, d.motifRefus ? { detail: 'Raison : ' + d.motifRefus } : {});
    }
    const typeF = { acompte: 'd’acompte', solde: 'de solde', totale: '' };
    for (const f of facts) {
      if (f.type === 'avoir') { add(f.createdAt, 'facture', `Avoir ${f.numero} (annule la facture ${f.factureNumero || ''})`, { montantCents: -(f.totalCents || 0), detail: f.motif || '', par: f.creePar || '', lien: '#/factures/' + f.id }); continue; }
      add(f.createdAt, 'facture', `Facture ${typeF[f.type] || ''} ${f.numero} créée`.replace(/\s+/g, ' '), { montantCents: f.totalCents, detail: f.devisNumero ? 'Devis ' + f.devisNumero : '', par: f.creePar || '', lien: '#/factures/' + f.id });
      const can = x => (x.canaux || ['email']).map(k => k === 'sms' ? 'SMS' : 'e-mail').join(' et ');
      if (f.envois?.length) for (const x of f.envois) { add(x.at, 'envoi', `Facture ${f.numero} envoyée par ${can(x)}`, { detail: x.regleCents ? `Acomptes versés ${euros(x.regleCents)} · solde ${euros(x.resteCents)}` : '', par: x.par, lien: f.token ? '/facture/' + f.token : '' }); lies.push([x.at, f.numero]); }
      else if (f.envoyeeLe) { add(f.envoyeeLe, 'envoi', `Facture ${f.numero} envoyée par e-mail`, { lien: f.token ? '/facture/' + f.token : '' }); lies.push([f.envoyeeLe, f.numero]); }
      for (const x of f.relances || []) { add(x.at, 'relance', `Relance du solde : facture ${f.numero}`, { detail: `par ${can(x)} · solde ${euros(x.resteCents)}`, par: x.par }); lies.push([x.at, f.numero]); }
      if (f.reglements?.length) for (const r of FAC.libelles(f)) add(r.at || r.date, 'paiement', `${r.libelle} reçu le ${dateFr(r.date)} : facture ${f.numero}`, { montantCents: r.montantCents, detail: r.moyen + (r.note ? ' · ' + r.note : ''), par: r.par });
      else if (f.payee && f.payeeLe) add(f.payeeLe, 'paiement', `Règlement reçu : facture ${f.numero}`, { montantCents: f.totalCents, detail: f.moyen || '' });
      for (const r of f.remboursements || []) add(r.at || r.date, 'paiement', `Remboursement au client le ${dateFr(r.date)} : facture ${f.numero}`, { montantCents: -r.montantCents, detail: r.moyen + (r.note ? ' · ' + r.note : ''), par: r.par });
      if (f.annuleeParAvoir) add(f.annuleeParAvoir.le, 'note', `Facture ${f.numero} annulée par l’avoir ${f.annuleeParAvoir.numero}`, { par: f.annuleeParAvoir.par });
      if (f.archiveeLe && f.archivee) add(f.archiveeLe, 'note', `Facture ${f.numero} archivée (réglée)`);
    }
    const proche = (at, txt) => lies.some(([x, num, rel]) => Math.abs(Date.parse(x) - Date.parse(at)) < 120000 && (rel || (num && String(txt).includes(num))));
    for (const o of out) {
      const p = o.payload || {}, ko = o.result?.error ? ' (échec : ' + o.result.error + ')' : o.result === 'test' ? ' (mode essai, non parti)' : '';
      if (o.kind === 'email' && (p.to || []).some(t => mails.includes(String(t.email || '').toLowerCase())) && !proche(o.at, p.subject)) add(o.at, 'email', 'E-mail envoyé : ' + (p.subject || ''), { detail: ko.trim() });
      if (o.kind === 'sms' && tels.length && tels.includes(telCourt(p.recipient)) && !proche(o.at, p.content)) add(o.at, 'sms', 'SMS envoyé', { detail: String(p.content || '').slice(0, 300) + ko });
    }
    for (const cp of camps) if ((cp.ids || []).includes(c.id)) {
      const ko = (cp.echecs || []).find(x => x.id === c.id);
      add(cp.at, cp.canal === 'sms' ? 'sms' : 'email', cp.canal === 'sms' ? 'SMS d’information envoyé' : 'E-mail d’information envoyé : ' + (cp.message?.objet || ''), { par: cp.par, detail: (cp.canal === 'sms' ? String(cp.message?.texte || '').slice(0, 300) : '') + (ko ? ' (échec : ' + ko.raison + ')' : cp.live ? '' : ' (mode essai, non parti)') });
    }
    if (c.desinscrit?.email) add(c.desinscrit.leEmail || c.desinscrit.le, 'note', 'Désinscrit des e-mails d’information');
    if (c.desinscrit?.sms) add(c.desinscrit.leSms || c.desinscrit.le, 'note', 'Ne veut plus de SMS d’information');
    for (const r of rdv) if (r.clientId === c.id) {
      if (r.type) { add(r.createdAt, 'rdv', `${r.type === 'visio' ? 'Visio' : 'Appel'} programmé ${quandFr(r)}`, { detail: [r.motif, r.commerciaux?.length ? 'Avec ' + r.commerciaux.join(', ') : 'Toute l’équipe', r.envoye?.email || r.envoye?.sms ? 'Invitation envoyée au client par ' + [r.envoye.email ? 'e-mail' : '', r.envoye.sms ? 'SMS' : ''].filter(Boolean).join(' et ') : ''].filter(Boolean).join('\n'), par: r.par, lien: r.lien || '' }); continue; }
      add(r.date + 'T' + (/^\d\d:\d\d/.test(r.titre) ? r.titre.slice(0, 5) : '09:00'), 'rdv', 'Rendez-vous : ' + r.titre, { detail: r.detail || '' });
    }
    for (const j of c.journal || []) add(j.at, j.type === 'appel' ? 'appel' : j.type === 'anniv' ? 'email' : 'note', j.ecoute ? 'Appel écouté par Barbara' : j.type === 'appel' ? 'Appel téléphonique' : j.type === 'anniv' ? 'Relance anniversaire' : 'Note', { detail: j.texte, par: j.par, jid: j.id, ...(j.transcription ? { transcription: j.transcription } : {}) });
    if (c.creeLe) add(c.creeLe, 'client', 'Fiche client créée', { par: c.source || '' });
    /* historique commercial de l'ancien CRM (Teamleader) : une ligne par affaire, au jour de la signature (ou du refus) */
    const factTlC = (await facturesTlVisibles(req)).filter(f => f.clientId === c.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    for (const f of factTlC) add(f.date + 'T11:00:00', 'factureTl', `Facture ${f.numero}${f.oppTitre ? ' · ' + f.oppTitre : ''}`, { montantCents: f.netTtcCents, montantLib: 'TTC', detail: [f.entite, HIST.AFFICHER_RESTE_DU ? (f.duCents ? `Reste dû ${euros(f.duCents)}` : f.payeLe ? 'Payée le ' + dateFr(f.payeLe) : 'Payée') : '', f.creditHtCents ? 'avoir ' + euros(f.creditHtCents) + ' HT' : '', 'Ancien CRM (Teamleader)'].filter(Boolean).join(' · ') });
    const affaires = (await affairesVisibles(req)).filter(a => a.clientId === c.id).sort((a, b) => String(b.dateEvt || b.accepteLe).localeCompare(String(a.dateEvt || a.accepteLe)));
    for (const a of affaires) {
      const quoi = [a.evenement || 'Événement', a.age ? a.age + ' ans' : '', a.dateEvt ? 'le ' + dateFr(a.dateEvt) : '', a.invites ? a.invites + ' pers.' : ''].filter(Boolean).join(' · ');
      const detail = [a.lieu ? '📍 ' + a.lieu : '', a.source ? '🧭 ' + a.source : '', a.statut === 'gagnee' && a.facture ? 'Facturé : ' + a.facture : '', a.motif ? 'Motif : ' + a.motif : '', 'Ancien CRM (Teamleader)'].filter(Boolean).join(' · ');
      const jourA = (a.statut === 'perdue' ? a.refuseLe : a.accepteLe) || a.ajouteLe || a.dateEvt;
      add(jourA ? jourA + 'T12:00:00' : '', a.statut === 'perdue' ? 'affairePerdue' : 'affaire', `${a.statut === 'gagnee' ? 'Commande' : a.statut === 'perdue' ? 'Affaire perdue' : 'Affaire en cours'} : ${quoi}`, { montantCents: a.montantHtCents, montantLib: 'HT', detail, par: a.commercial || '' });
    }
    ev.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const signes = devisL.filter(d => d.statut === 'accepte');
    res.json({
      client: { ...c, canalAuto: SRC.canalClient(c) }, events: ev,
      facturesTl: factTlC.length ? { ...HIST.resumeFactures(factTlC), liste: factTlC.map(f => ({ numero: f.numero, entite: f.entite, date: f.date, netHtCents: f.netHtCents, netTtcCents: f.netTtcCents, duCents: f.duCents, payeLe: f.payeLe, oppTitre: f.oppTitre, creditHtCents: f.creditHtCents })) } : null,
      historique: affaires.length ? { ...HIST.resumeClient(affaires), affaires: affaires.map(a => ({ id: a.id, statut: a.statut, evenement: a.evenement, age: a.age, dateEvt: a.dateEvt, accepteLe: a.accepteLe, refuseLe: a.refuseLe, invites: a.invites, lieu: a.lieu, montantHtCents: a.montantHtCents, margeHtCents: a.margeHtCents, facture: a.facture, source: a.source, commercial: a.commercial, motif: a.motif })) } : null,
      rdv: rdv.filter(r => r.clientId === c.id && r.type).sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure)),
      demandes: demandes.map(d => ({ id: d.id, ref: d.ref, statut: d.statut, annulee: !!d.annulee, cloture: !!d.cloture, type: d.type, evenement: d.evenement, createdAt: d.createdAt, commercial: d.commercial || '', canal: SRC.canalDemande(d, c), provenance: d.provenance || SRC.provenance(d.visite) })),
      devis: devisL.map(d => ({ id: d.id, numero: d.numero, statut: d.statut, rappel: (d.rappels || []).find(r => !r.traiteLe) || null, ttcCents: totaux(d).ttcCents, token: d.statut !== 'brouillon' ? d.token : '', evenement: d.evenement, createdAt: d.createdAt, commercial: d.commercial?.nom || '', facture: fac.some(f => f.devisId === d.id) })),
      factures: facts.map(f => { const e = FAC.etat(f); return { id: f.id, numero: f.numero, type: f.type, totalCents: f.totalCents, regleCents: e.regleCents, resteCents: e.resteCents, nbReglements: e.reglements.length, payee: e.payee, annulee: !!(f.annuleeParAvoir || f.annulation), archivee: !!f.archivee, payeeLe: f.payeeLe, moyen: f.moyen }; }),
      resume: { signeCents: signes.reduce((s2, d) => s2 + totaux(d).ttcCents, 0), regleCents: facts.filter(f => f.type !== 'avoir' && !f.annuleeParAvoir).reduce((s2, f) => s2 + FAC.etat(f).regleCents, 0), aEncaisserCents: facts.filter(f => f.type !== 'avoir' && !f.annuleeParAvoir).reduce((s2, f) => s2 + FAC.etat(f).resteCents, 0), nbDevis: devisL.length, nbSignes: signes.length, nbDemandes: demandes.filter(d => d.type !== 'contact').length },
    });
  }));
  /* note ou appel ajouté depuis la fiche client */
  A.post('/actions/client-journal/:id', sameSite, json, wrap(async (req, res) => {
    const c0 = await store.get('clients/' + req.params.id), c = c0 && { ...c0, id: req.params.id }; /* une fiche créée dans le back-office n'a pas toujours son id dans le document */
    if (!c) return res.status(404).json({ error: 'Client introuvable.' });
    const texte = s(req.body?.texte, 2000), type = req.body?.type === 'appel' ? 'appel' : 'note';
    if (req.body?.supprimer) { await store.set('clients/' + c.id, { ...c, journal: (c.journal || []).filter(j => j.id !== req.body.supprimer) }); return res.json({ ok: true }); }
    if (type === 'note' && !texte) return res.status(400).json({ error: 'Écrivez la note.' });
    const now = new Date().toISOString();
    await store.set('clients/' + c.id, { ...c, derniereActivite: now, journal: [...(c.journal || []), { id: rid(6), at: now, type, texte, par: req.ctx.name || req.ctx.email || '' }] });
    await prendreEnCharge(demandesDuClient(c), req.ctx.name || req.ctx.email, type === 'appel' ? 'appel noté' : 'note');
    audit(req.ctx, type === 'appel' ? 'appel noté' : 'note client', 'clients/' + c.id, texte.slice(0, 80));
    res.json({ ok: true });
  }));

  /* « Où en êtes-vous avec votre client ? » (Jean-Luc, 2026-12-08) : observation écrite ou dictée au clic sur « En discussion » ;
     la fiche passe « En discussion » (si elle n'y est pas), l'observation va sur la demande (carte du Suivi client) et dans
     l'historique du client ; si elle parle d'un rappel, la date est lue (IA, sinon lecture simple) et proposée pour l'agenda */
  /* « ✏ Modifier l'événement » depuis la page d'une demande (Jean-Luc, 2026-12-08) : le client change la date, le nombre
     d'invités, l'adresse ou le créneau → la demande ET ses devis non signés suivent (frais de livraison recalculés si la
     commune change), une note dans l'historique du client. Un devis signé n'est jamais touché : on prévient. */
  A.post('/actions/evenement-demande/:id', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('demandes/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    if (!(await voitDoc(req, 'demandes', d.id))) return res.status(404).json({ error: 'Introuvable : ce dossier est suivi par un autre commercial.' });
    const b = req.body || {}, par = req.ctx.name || req.ctx.email || '', now = new Date().toISOString();
    const nv = {};
    if ('type' in b) nv.type = s(b.type, 80);
    if ('date' in b) { if (b.date && !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return res.status(400).json({ error: 'Date incorrecte.' }); nv.date = b.date || ''; }
    if ('invites' in b) nv.invites = Math.min(10000, Math.max(0, +b.invites | 0));
    if ('adresse' in b) nv.adresse = String(b.adresse ?? '').trim().slice(0, 300);
    if ('cp' in b) { nv.cp = s(b.cp, 5).replace(/\D/g, ''); if (nv.cp && nv.cp.length !== 5) return res.status(400).json({ error: 'Le code postal doit avoir 5 chiffres.' }); }
    if ('ville' in b) nv.ville = s(b.ville, 80);
    if ('horaire' in b) nv.horaire = s(b.horaire, 80);
    const tous = (await store.list('devis')).map(x => x.data).filter(v => v && v.demandeId === d.id);
    const ouverts = tous.filter(v => ['brouillon', 'envoye'].includes(v.statut)), signes = tous.filter(v => v.statut === 'accepte');
    const ev0 = { ...(ouverts[0]?.evenement || {}), ...Object.fromEntries(Object.entries(d.evenement || {}).filter(([, v]) => v !== '' && v != null)) };
    const champs = Object.keys(nv).filter(k => String(nv[k] ?? '') !== String(ev0[k] ?? ''));
    if (!champs.length) return res.json({ ok: true, rien: true, signes: signes.map(v => v.numero) });
    const NOMS = { type: 'Type', date: 'Date', invites: 'Nombre d’invités', adresse: 'Adresse', cp: 'Code postal', ville: 'Ville', horaire: 'Créneau' };
    const jour = v => v ? new Date(v + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '—';
    const val = (k, v) => k === 'date' ? jour(v) : k === 'invites' ? (v ? v + ' invités' : '—') : (v === '' || v == null ? '—' : String(v));
    const phrases = champs.map(k => `${NOMS[k]} changé${k === 'date' || k === 'ville' || k === 'adresse' ? 'e' : ''} : ${val(k, ev0[k])} → ${val(k, nv[k])}`);
    /* frais de livraison : seulement si la commune change et qu'une distance a été calculée */
    const km = Math.min(2000, Math.max(0, Math.round(+b.km || 0)));
    const commune = champs.includes('cp') || champs.includes('ville');
    const T = (await cat.get()).reglages?.tarifs || {};
    const modifs = { at: now, par, champs, texte: phrases.join(' · ') };
    let x = { ...d, evenement: { ...(d.evenement || {}), ...Object.fromEntries(champs.map(k => [k, nv[k]])) }, modifsEvenement: [...(d.modifsEvenement || []), modifs] };
    if (commune && d.livraison && km) {
      const hz = LIVR.horsZone(nv.cp ?? x.evenement.cp), sous = d.sousTotalCents || 0, kmC = hz ? 0 : LIVR.kmCents(T, sous), cents = km * kmC;
      x.livraison = { km, kmCents: kmC, cents, ...(km && !hz && kmC === 0 ? { offerte: true } : {}), ...(hz ? { horsZone: true } : {}) };
      x.totalEstimeCents = sous + cents;
    }
    x = priseDe(x, par, 'événement modifié');
    await store.set('demandes/' + d.id, x);
    const majDevis = [];
    for (const v of ouverts) {
      const ev = { ...(v.evenement || {}) };
      for (const k of champs) ev[k] = nv[k];
      let lignes = v.lignes;
      const iL = (lignes || []).findIndex(l => l && (l.livraison || l.unite === 'km'));
      let liv = '';
      if (commune && km && iL >= 0) {
        const cp = ev.cp || '', hz = LIVR.horsZone(cp);
        lignes = lignes.slice();
        if (hz) { lignes[iL] = { designation: 'Livraison hors Île-de-France (sur consultation)', detail: `${ev.ville || ''} · tarif à préciser par l’équipe`, qte: 1, unite: 'forfait', puCents: 0, coutCents: null, tva: 20 }; liv = 'hors Île-de-France, tarif à proposer'; }
        else {
          const horsLiv = lignes.filter((l, i) => i !== iL && l && l.type !== 'titre').reduce((t, l) => t + Math.round((l.puCents || 0) * (+l.qte || 0)), 0);
          const pu = LIVR.kmCents(T, horsLiv), cout = LIVR.coutKmCents(T), base = Math.max(pu, cout), remisePct = base > pu ? Math.round(1000 * (1 - pu / base)) / 10 : 0;
          lignes[iL] = { designation: pu === 0 ? 'Livraison et reprise (offerte)' : 'Livraison et reprise', detail: `${ev.ville || ''} · ${km} km aller-retour${pu === 0 ? '' : remisePct ? ' · remise selon le montant de la commande' : ''}`, qte: km, unite: 'km', puCents: pu, coutCents: cout, tva: 20, livraison: true, ...(remisePct ? { puBaseCents: base, remisePct } : {}) };
          liv = `${km} km × ${euros(pu)} = ${euros(km * pu)}`;
        }
      }
      await store.set('devis/' + v.id, { ...v, evenement: ev, lignes, modifsEvenement: [...(v.modifsEvenement || []), modifs] });
      majDevis.push({ numero: v.numero, statut: v.statut, livraison: liv, livraisonAbsente: commune && iL < 0 });
    }
    if (d.clientId) {
      const c = await store.get('clients/' + d.clientId);
      if (c) await store.set('clients/' + d.clientId, { ...c, derniereActivite: now, journal: [...(c.journal || []), { id: rid(6), at: now, type: 'note', texte: `📅 Événement ${d.ref || ''} modifié : ${phrases.join(' · ')}${majDevis.length ? ` (devis ${majDevis.map(m => m.numero).join(', ')} mis à jour)` : ''}`, par }] });
    }
    audit(req.ctx, 'événement modifié', 'demandes/' + d.id, phrases.join(' · ').slice(0, 120));
    res.json({ ok: true, phrases, devis: majDevis, signes: signes.map(v => v.numero) });
  }));

  A.post('/actions/discussion/:id', sameSite, json, wrap(async (req, res) => {
    const DISC = require('./discussion');
    const d = await store.get('demandes/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    const texte = s(req.body?.texte, 2000).trim(), par = req.ctx.name || req.ctx.email || '', now = new Date().toISOString();
    /* même fenêtre sur « Accord client » (Jean-Luc, 2026-12-08) : comment et quand le client va régler */
    const etape = req.body?.etape === 'accord' ? 'accord' : 'discussion', deja = etape === 'accord' ? ['accord', 'reserve', 'termine'].includes(d.statut) : d.statut === 'discussion';
    if (!texte && deja) return res.status(400).json({ error: etape === 'accord' ? 'Écrivez ou dictez comment le client va régler.' : 'Écrivez ou dictez où vous en êtes avec le client.' });
    if (d.statut === 'termine' && etape === 'discussion') return res.status(400).json({ error: 'Cet événement est terminé.' });
    let x = { ...d, observations: [...(d.observations || []), ...(texte ? [{ id: rid(6), at: now, par, texte, etape }] : [])] };
    if (!deja) { delete x.annulee; delete x.cloture; }
    if (!deja) x = { ...x, statut: etape, ...(d.statut === 'refuse' ? { reactiveeLe: now, motifRefus: '' } : {}), historique: [...(d.historique || []), { at: now, statut: etape, par }] };
    x = priseDe(x, par, etape === 'accord' ? 'accord client' : 'en discussion');
    await store.set('demandes/' + d.id, x);
    if (texte && d.clientId) {
      const c = await store.get('clients/' + d.clientId);
      if (c) await store.set('clients/' + d.clientId, { ...c, derniereActivite: now, journal: [...(c.journal || []), { id: rid(6), at: now, type: 'note', texte: (etape === 'accord' ? '✅ Accord client : ' : '💬 En discussion : ') + texte, par }] });
    }
    audit(req.ctx, etape === 'accord' ? 'accord client' : 'en discussion', 'demandes/' + d.id, texte.slice(0, 80));
    let rappel = null;
    if (texte) {
      if (ia.actif) { try { rappel = DISC.nettoyerRappel(IA.json(await ia.demander(DISC.promptRappel(texte), { effort: 'low', maxTokens: 1500 }))); } catch (e) { log.warn?.('[discussion] IA', e.message); rappel = DISC.lireRappel(texte); } }
      else rappel = DISC.lireRappel(texte);
    }
    res.json({ ok: true, rappel, clientId: d.clientId || '', statut: x.statut });
  }));

  /* ---------- envois groupés : Clients › « Envoyer un e-mail » / « Envoyer un SMS » ----------
     sélection multicritère faite ici (le fichier clients peut compter des dizaines de milliers de fiches),
     rédaction par l'IA, aperçu, envoi d'essai, envoi réel en arrière-plan, une trace par envoi (_campagnes) relue par l'historique client */
  let profilsCache = null;
  async function lesProfils() {
    if (profilsCache && Date.now() - profilsCache.at < 30e3) return profilsCache.l;
    const [cl, dem, dv, fa] = await Promise.all(['clients', 'demandes', 'devis', 'factures'].map(k => store.list(k)));
    const l = DIF.profils({ clients: cl.filter(x => x.data).map(x => ({ ...x.data, id: x.data.id || x.id })), demandes: dem.map(x => x.data), devis: dv.map(x => x.data), factures: fa.map(x => x.data), totaux });
    profilsCache = { at: Date.now(), l };
    return l;
  }
  let secretP = null; /* une seule lecture / création, même si plusieurs envois partent en même temps */
  function secretDesinscription() {
    if (env.UNSUBSCRIBE_SECRET) return Promise.resolve(env.UNSUBSCRIBE_SECRET);
    return (secretP ||= (async () => {
      let x = await store.get('_secret/desinscription');
      if (!x) { x = { v: rid(32) }; await store.set('_secret/desinscription', x); }
      return x.v;
    })().catch(e => { secretP = null; throw e; }));
  }
  const lienDesinscription = async id => SITE + '/desinscription?c=' + encodeURIComponent(id) + '&t=' + DIF.jeton(await secretDesinscription(), id);
  const canalDe = v => (v === 'sms' ? 'sms' : 'email');
  const critDe = b => ({ statut: ['commandes', 'prospects'].includes(b?.statut) ? b.statut : '', montantMin: Math.max(0, Math.round(+b?.montantMin || 0)), deps: (Array.isArray(b?.deps) ? b.deps : []).map(x => s(x, 3)).slice(0, 120), types: (Array.isArray(b?.types) ? b.types : []).map(x => s(x, 60)).slice(0, 40), pro: ['pro', 'part'].includes(b?.pro) ? b.pro : '', accord: !!b?.accord, metiers: (Array.isArray(b?.metiers) ? b.metiers : []).map(x => s(x, 60)).slice(0, 40), dj: (Array.isArray(b?.dj) ? b.dj : []).map(x => s(x, 60)).slice(0, 40), contactDe: (Array.isArray(b?.contactDe) ? b.contactDe : []).map(x => s(x, 80)).slice(0, 60), civ: ['Mme', 'M.'].includes(b?.civ) ? b.civ : '' });
  /* destinataires : mode « critères » (tous ceux qui correspondent, moins ceux décochés) ou « un par un » (seulement ceux cochés) */
  /* mode « recherche » : les contacts trouvés par la recherche multicritère de la liste Contacts (mêmes filtres, côté serveur) */
  const rechercheDe = b => { const r = b && typeof b === 'object' ? b : {}, k = {}; for (const x of CRIT_CLIENTS) if (r.k?.[x]) k[x] = s(r.k[x], 80); return { q: s(r.q, 80), filtre: ['importes', 'autres'].includes(r.filtre) ? r.filtre : '', vue: r.vue === 'clients' ? 'clients' : '', k }; };
  async function idsRecherche(b) {
    /* contacts des opportunités trouvées par la recherche par règles (Jean-Luc, 2026-12-14) : liste d'identifiants */
    if (Array.isArray(b?.ids)) return new Set(b.ids.slice(0, 100000).map(x => String(x).slice(0, 80)));
    const r = rechercheDe(b), { items } = await annuaireServeur();
    let l = filtrerCriteres(filtrerClients(items, r.q), r.k);
    if (r.vue === 'clients') l = l.filter(a => a.acheteur);
    if (r.filtre === 'importes') l = l.filter(a => a.importe); else if (r.filtre === 'autres') l = l.filter(a => !a.importe);
    return new Set(l.map(a => a.id));
  }
  async function destinataires(l, canal, b) {
    if (b?.mode === 'recherche') {
      const ids = await idsRecherche(b.recherche), ex = new Set((b.exclus || []).map(String));
      return DIF.filtrer(l, canal, { q: b.q }).filter(p => ids.has(p.id) && !ex.has(p.id));
    }
    /* un nom tapé dans « Rechercher un client » réduit aussi les destinataires (Jean-Luc, 2026-12-01) : taper « Jean-Luc Bernard » = SMS à lui seul */
    const base = DIF.filtrer(l, canal, { ...critDe(b?.criteres), q: b?.q });
    if (b?.mode === 'manuel') { const ins = new Set((b.inclus || []).map(String)); return DIF.filtrer(l, canal, {}).filter(p => ins.has(p.id)); }
    const ex = new Set((b?.exclus || []).map(String));
    return base.filter(p => !ex.has(p.id));
  }
  A.get('/diffusion/criteres', wrap(async (req, res) => {
    profilsCache = null; /* chaque ouverture de l'écran repart de données fraîches */
    const l = await lesProfils(), deps = new Map(), types = new Map(), mets = new Map(), djs = new Map(), cde = new Map();
    const plus1 = (m, x) => { if (x) m.set(x, (m.get(x) || 0) + 1); };
    for (const p of l) { for (const d of p.deps) plus1(deps, d); for (const t of p.types) plus1(types, t); p.metiers.forEach(x => plus1(mets, x)); p.dj.forEach(x => plus1(djs, x)); plus1(cde, p.contactDe); }
    const parNb = m => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'fr'));
    const R = (await cat.get()).reglages;
    res.json({
      total: l.length, email: DIF.filtrer(l, 'email').length, sms: DIF.filtrer(l, 'sms').length,
      stopEmail: l.filter(p => p.stopEmail).length, stopSms: l.filter(p => p.stopSms).length,
      deps: [...deps].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true })), types: [...types].sort((a, b) => b[1] - a[1]), metiers: parNb(mets), dj: parNb(djs), contactDe: parNb(cde),
      ia: ia.actif, brevo: brevo.live, lienSms: await lienSms(), moi: { email: req.ctx.email || '', tel: String(R.alertes?.sms || '').split(/[,;]/)[0].trim() }, creneauSms: DIF.creneauSms(),
    });
  }));
  A.get('/diffusion/credits', wrap(async (req, res) => { res.set('Cache-Control', 'no-store'); const { titulaire, raison, ...c } = await brevo.compte?.() || { live: brevo.live, sms: null, email: null }; res.json(c); }));
  A.post('/diffusion/selection', sameSite, json, wrap(async (req, res) => {
    const l = await lesProfils(), canal = canalDe(req.body?.canal), b = req.body || {};
    const choisis = await destinataires(l, canal, b), ids = new Set(choisis.map(p => p.id));
    /* liste affichée : en mode critères, ceux qui correspondent ; en mode un par un, tout le fichier joignable ; en mode recherche, les contacts trouvés */
    const k = critDe(b.criteres);
    let trouves = null, nonJoignables = 0;
    if (b.mode === 'recherche') { const tous = await idsRecherche(b.recherche), ok = DIF.filtrer(l, canal, {}); trouves = ok.filter(p => tous.has(p.id)); nonJoignables = tous.size - trouves.length; if (b.q) trouves = DIF.filtrer(trouves, canal, { q: b.q }); }
    let vue = b.mode === 'manuel' ? DIF.filtrer(l, canal, { q: b.q }) : b.mode === 'recherche' ? DIF.filtrer(trouves, canal, { q: b.q }) : DIF.filtrer(l, canal, { ...k, q: b.q });
    if (b.seulementCoches) vue = vue.filter(p => ids.has(p.id));
    vue.sort((a, c) => (c.totalCents - a.totalCents) || String(c.derniere).localeCompare(String(a.derniere)));
    const page = Math.max(0, +b.page | 0), N = 50;
    res.json({
      nb: choisis.length, correspondent: b.mode === 'manuel' ? null : trouves ? trouves.length : DIF.filtrer(l, canal, { ...k, q: b.q }).length, nonJoignables, vue: vue.length, page, pages: Math.ceil(vue.length / N),
      lignes: vue.slice(page * N, page * N + N).map(p => ({ id: p.id, nom: p.nom, societe: p.societe, contact: canal === 'email' ? p.email : p.tel, deps: p.deps, totalCents: p.totalCents, nbCommandes: p.nbCommandes, derniere: p.derniere, coche: ids.has(p.id) })),
    });
  }));
  /* rédaction par l'IA */
  A.post('/ia/diffusion-email', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const infos = s(req.body?.infos, 6000);
    if (infos.length < 5) return res.status(400).json({ error: 'Écrivez d’abord les informations à faire passer.' });
    try { res.json(IA.nettoyerEmail(IA.json(await ia.demander(IA.promptEmail(infos, { ton: s(req.body?.ton, 60), site: SITE }), { effort: 'medium' })), SITE)); }
    catch (e) { iaErreur(res, e); }
  }));
  A.post('/ia/diffusion-sms', sameSite, json, wrap(async (req, res) => {
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    const infos = s(req.body?.infos, 4000), nbSms = Math.min(3, Math.max(1, +req.body?.nbSms | 0 || 1));
    if (infos.length < 5) return res.status(400).json({ error: 'Écrivez d’abord les informations à faire passer.' });
    /* place restante une fois la mention STOP ajoutée (format standard : 160 puis 153 caractères par SMS) */
    const L = await lienSms();
    const max = (nbSms === 1 ? 160 : nbSms * 153) - (DIF.STOP_AFFICHE.length + 1) - (L ? L.length + 1 : 0);
    try {
      let texte = '';
      for (let essai = 0; essai < 2; essai++) {
        texte = DIF.versGsm(s(IA.json(await ia.demander(IA.promptSms(infos, { nbSms, max: max - 8 - essai * 15 }))).texte, 700));
        if (DIF.comptage(DIF.smsFinal(texte, { prenom: 'Alexandra', lien: L })).sms <= nbSms) break;
      }
      res.json({ texte });
    } catch (e) { iaErreur(res, e); }
  }));
  /* message propre, tel qu'il partira */
  function messageDe(b, canal) {
    const m = b?.message || {};
    if (canal === 'sms') return { texte: s(m.texte, 700) };
    const bouton = m.bouton && s(m.bouton.texte, 40) ? { texte: s(m.bouton.texte, 40), lien: s(m.bouton.lien, 300) } : null;
    return { objet: s(m.objet, 150), titre: s(m.titre, 150), corps: s(m.corps, 8000), photo: /^(\/|https:\/\/)/.test(s(m.photo, 400)) ? s(m.photo, 400) : '', bouton };
  }
  const verifier = async (m, canal) => canal === 'sms' ? (!m.texte ? 'Écrivez le SMS.' : DIF.comptage(DIF.smsFinal(m.texte, { prenom: 'Alexandra', lien: await lienSms() })).sms > 3 ? 'Le SMS est trop long : 3 SMS au maximum.' : '') : (!m.objet ? 'Écrivez l’objet de l’e-mail.' : !m.corps ? 'Écrivez le texte de l’e-mail.' : '');
  A.post('/diffusion/apercu', sameSite, json, wrap(async (req, res) => {
    const canal = canalDe(req.body?.canal), m = messageDe(req.body, canal), R = (await cat.get()).reglages;
    const prenom = DIF.prenomDe(req.body?.prenom) || 'Alexandra';
    if (canal === 'sms') { const t = DIF.smsFinal(m.texte, { prenom, lien: await lienSms() }); return res.json({ texte: t.replace(DIF.STOP, DIF.STOP_AFFICHE), ...DIF.comptage(t) }); }
    res.json({ html: await signer(DIF.emailHtml({ ...m, prenom, R, site: SITE, lienDesinscription: SITE + '/desinscription', apercu: true }), { signature: req.ctx }) });
  }));
  async function envoyerUn(canal, m, p, R, extra = {}) {
    const prenom = DIF.prenomDe(p.nom);
    if (canal === 'sms') {
      const t = DIF.smsFinal(m.texte, { prenom }), k = DIF.comptage(t);
      return brevo.sendSms({ to: p.mobile || p.tel, content: t, type: 'marketing', tag: extra.tag || 'information', unicode: k.unicode, journal: extra.journal });
    }
    const lien = p.id ? await lienDesinscription(p.id) : SITE + '/desinscription';
    return brevo.sendEmail({ signature: extra.signature, to: p.email, name: p.nom, subject: m.objet, replyTo: R.email, tags: [extra.tag || 'information'], journal: extra.journal,
      headers: p.id ? { 'List-Unsubscribe': `<${lien}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined,
      html: DIF.emailHtml({ ...m, prenom, R, site: SITE, lienDesinscription: lien }), text: DIF.emailTexte({ ...m, prenom, R, site: SITE, lienDesinscription: lien }) });
  }
  A.post('/diffusion/essai', sameSite, json, wrap(async (req, res) => {
    const canal = canalDe(req.body?.canal), m = messageDe(req.body, canal), R = (await cat.get()).reglages;
    const err = await verifier(m, canal); if (err) return res.status(400).json({ error: err });
    const a = s(req.body?.a, 160);
    if (canal === 'sms') {
      if (!DIF.mobile(a)) return res.status(400).json({ error: 'Indiquez votre numéro de portable (06 ou 07).' });
      const cr = DIF.creneauSms(); if (!cr.ok) return res.status(400).json({ error: cr.raison });
    } else if (!isEmail(a)) return res.status(400).json({ error: 'Indiquez votre adresse e-mail.' });
    const r = await envoyerUn(canal, { ...m, objet: m.objet ? '[ESSAI] ' + m.objet : '' }, { id: '', nom: req.ctx.name || '', email: a, tel: a, mobile: DIF.mobile(a) }, R, { tag: 'essai', signature: req.ctx });
    if (r?.error || r?.skipped) return res.status(502).json({ error: 'L’envoi d’essai a échoué : ' + (r.error || r.skipped) });
    res.json({ ok: true, test: !!r?.test });
  }));
  const campagnesEnCours = new Map();
  A.post('/diffusion/envoyer', sameSite, json, wrap(async (req, res) => {
    const canal = canalDe(req.body?.canal), m = messageDe(req.body, canal), R = (await cat.get()).reglages;
    const err = await verifier(m, canal); if (err) return res.status(400).json({ error: err });
    if (canal === 'sms') { const cr = DIF.creneauSms(); if (!cr.ok) return res.status(400).json({ error: cr.raison }); }
    profilsCache = null;
    const liste = await destinataires(await lesProfils(), canal, req.body);
    if (!liste.length) return res.status(400).json({ error: 'Aucun destinataire sélectionné.' });
    if (canal === 'sms') { const cpt = await brevo.compte?.(), besoin = liste.length * DIF.comptage(DIF.smsFinal(m.texte, { prenom: 'Alexandra', lien: await lienSms() })).sms; if (cpt?.sms != null && besoin > cpt.sms) return res.status(400).json({ error: `Pas assez de crédits SMS : il en faut ${besoin.toLocaleString('fr-FR')}, il en reste ${cpt.sms.toLocaleString('fr-FR')} sur Brevo. Rechargez le compte Brevo ou réduisez la sélection.` }); }
    else { const cpt = await brevo.compte?.(); if (cpt?.email != null && liste.length > cpt.email) return res.status(400).json({ error: `Le forfait Brevo n’autorise plus que ${cpt.email.toLocaleString('fr-FR')} e-mails : réduisez la sélection ou changez de forfait.` }); }
    if (+req.body?.confirme !== liste.length) return res.status(409).json({ error: `Le nombre de destinataires a changé (${liste.length}). Vérifiez puis confirmez à nouveau.`, nb: liste.length });
    const id = 'cp_' + rid(8), now = new Date().toISOString();
    const nbSms = canal === 'sms' ? DIF.comptage(DIF.smsFinal(m.texte, { prenom: 'Alexandra', lien: await lienSms() })).sms : 0;
    const camp = { id, canal, message: m, criteres: critDe(req.body?.criteres), mode: ['manuel', 'recherche'].includes(req.body?.mode) ? req.body.mode : 'criteres', ...(req.body?.mode === 'recherche' ? { recherche: rechercheDe(req.body.recherche) } : {}), nb: liste.length, nbSms, ids: liste.map(p => p.id), envoyes: 0, echecs: [], statut: 'en_cours', live: brevo.live, at: now, par: req.ctx.name || req.ctx.email || '' };
    await store.set('_campagnes/' + id, camp);
    audit(req.ctx, canal === 'sms' ? 'SMS groupé envoyé' : 'e-mail groupé envoyé', '_campagnes/' + id, `${liste.length} destinataires · ${m.objet || m.texte.slice(0, 60)}`);
    res.json({ ok: true, id, nb: liste.length });
    /* envoi en arrière-plan, 5 à la fois pour l'e-mail, un par un pour le SMS ; avancement enregistré régulièrement */
    campagnesEnCours.set(id, camp);
    (async () => {
      const file = [...liste], par = canal === 'sms' ? 1 : 5;
      let n = 0;
      const travail = async () => {
        for (let p = file.shift(); p; p = file.shift()) {
          try { const r = await envoyerUn(canal, m, p, R, { tag: 'campagne-' + id, journal: false, signature: req.ctx }); if (r?.error || r?.skipped) camp.echecs.push({ id: p.id, nom: p.nom, raison: String(r.error || r.skipped).slice(0, 160) }); }
          catch (e) { camp.echecs.push({ id: p.id, nom: p.nom, raison: e.message.slice(0, 160) }); }
          camp.envoyes++;
          if (++n % 25 === 0) await store.set('_campagnes/' + id, camp).catch(() => {});
        }
      };
      await Promise.all(Array.from({ length: par }, travail));
      camp.statut = 'termine'; camp.fini = new Date().toISOString(); camp.echecs = camp.echecs.slice(0, 500);
      await store.set('_campagnes/' + id, camp);
      campagnesEnCours.delete(id);
    })().catch(e => log.error?.('[diffusion]', e.message));
  }));
  const resumeCampagne = c => ({ id: c.id, canal: c.canal, objet: c.message?.objet || '', texte: c.canal === 'sms' ? c.message?.texte || '' : '', nb: c.nb, nbSms: c.nbSms || 0, envoyes: c.envoyes, nbEchecs: (c.echecs || []).length, echecs: (c.echecs || []).slice(0, 20), statut: c.statut, live: c.live, at: c.at, fini: c.fini || '', par: c.par });
  A.get('/diffusion/campagnes', wrap(async (req, res) => {
    const l = (await store.list('_campagnes')).map(x => campagnesEnCours.get(x.id) || x.data).filter(c => !req.query.canal || c.canal === req.query.canal);
    res.json(l.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30).map(resumeCampagne));
  }));
  A.get('/diffusion/campagnes/:id', wrap(async (req, res) => {
    const c = campagnesEnCours.get(req.params.id) || await store.get('_campagnes/' + req.params.id);
    if (!c) return res.status(404).json({ error: 'Envoi introuvable.' });
    res.json(resumeCampagne(c));
  }));

  A.get('/actions/agenda', wrap(async (req, res) => {
    const [dem, rdv, vis] = await Promise.all([store.list('demandes'), store.list('rdv'), visibles(req)]);
    const items = [
      ...dem.map(d => d.data).filter(d => !vis || vis.demandes.has(d.id)).filter(d => d.evenement?.date && d.type !== 'contact' && d.statut !== 'refuse').map(d => ({ id: d.id, type: 'evenement', date: d.evenement.date, titre: `${d.contact?.nom || ''} · ${d.evenement.type || ''}`, detail: `${d.evenement.invites || ''} pers. · ${d.evenement.ville || ''} · ${d.evenement.horaire || ''}`, statut: d.statut, commercial: d.commercial || '', lien: '#/demandes/' + d.id })),
      ...rdv.filter(r => !vis || !(r.data.commerciaux || []).length || r.data.commerciaux.some(n => vis.moi.has(nomCle(n)))).map(r => ({ id: r.id, type: 'rdv', ...r.data, rdv: true, rdvType: r.data.type || 'rdv', visio: r.data.lien || '', lien: '#/agenda/' + String(r.data.date || '').slice(0, 7) + '/' + r.id })), /* le rendez-vous lui-même, pas la fiche client (Jean-Luc, 2026-12-11) */
      /* devis signés : la prestation apparaît dans le Planning dès la signature (Jean-Luc, 2026-12-14), server/planning-signes.js */
      ...await (async () => { try { const [dv, bons, fa] = await Promise.all([store.list('devis'), store.list('prepas'), store.list('factures')]), bySlugS = (await cat.get()).bySlug;
        /* dossier repris de Teamleader : pas de deuxième case si l'import de l'agenda l'a déjà mis au planning */
        const rdvs = rdv.map(r => r.data), aMontrer = x => !FAC.estRepris(x.data) || !OPV.dejaAuPlanning(`${x.data.clientNom} ${x.data.teamleader.societe || ''}`, x.data.evenement?.date, rdvs);
        return require('./planning-signes').prestationsSignees({ devis: dv.filter(x => (!vis || vis.devis.has(x.data?.id || x.id)) && aMontrer(x)), bons, demandes: dem, factures: fa, estPlateaux: d => { try { return !!PCMD.estCommandePlateaux(d, bySlugS); } catch { return false; } } }); } catch (e) { console.error('[planning] devis signés', e.message); return []; } })(),
      ...(await anniversaires(400)).map(a => ({ id: 'anniv-' + a.id, type: 'anniversaire', date: a.date, titre: '🎂 ' + a.nom, detail: `Anniversaire (${a.age} ans)`, statut: 'anniv', lien: '#/clients/' + a.id })),
    ];
    /* livreur de chaque ligne du Planning (Jean-Luc, 2026-12-14) : celui tapé dans le Planning, sinon le 1er livreur du bon de commande */
    const livs = new Map((await store.list('planningLivreurs')).map(x => [x.id, x.data]));
    for (const it of items) { const l = livs.get(it.id); if (l?.nom) it.livreur = { nom: l.nom, tel: l.tel || '' }; else if (it.livreurBon?.nom) it.livreur = it.livreurBon; delete it.livreurBon; }
    /* type (donc couleur) choisi à la main pour un événement (Jean-Luc, 2026-12-14) : il passe avant le titre */
    const typs = new Map((await store.list('planningTypes')).map(x => [x.id, x.data]));
    for (const it of items) { const t = typs.get(it.id); if (t?.type) it.genreChoisi = t.type; }
    res.json(items.sort((a, b) => String(a.date).localeCompare(String(b.date))));
  }));
  /* couleurs du Planning (livraison, récupération, prestation, Click & Collect, tâche), communes à toute l'équipe (Jean-Luc, 2026-12-14) */
  A.get('/planning/couleurs', wrap(async (req, res) => { res.json((await store.get('planningReglages/couleurs')) || {}); }));
  A.post('/planning/couleurs', sameSite, json, wrap(async (req, res) => {
    const c = {}; for (const k of ['livraison', 'retrait', 'partenaire', 'prestation', 'cc', 'materiel', 'tache']) { const v = String(req.body?.[k] || ''); if (/^#[0-9a-f]{6}$/i.test(v)) c[k] = v.toLowerCase(); }
    await store.set('planningReglages/couleurs', c); audit(req.ctx, 'couleurs du planning modifiées', 'planning/couleurs', Object.entries(c).map(([k, v]) => k + ' ' + v).join(', '));
    res.json(c);
  }));
  /* « Ajouter le livreur » depuis le Planning des prestations : nom + téléphone ; aussi recopié sur le bon de commande s'il existe */
  const majLivreurPlanning = async (ctx, id, nom, tel) => {
    if (nom) await store.set('planningLivreurs/' + id, { nom, tel, par: ctx.name || '', at: new Date().toISOString() }); else await store.delete('planningLivreurs/' + id);
    const devisId = id.startsWith('devis-') ? id.slice(6) : '', bon = devisId ? await store.get('prepas/' + devisId) : null;
    if (bon) {
      const autres = (bon.livreurs || []).filter(p => nomCle(p?.nom) !== nomCle(nom) && nomCle(p?.nom) !== nomCle(bon.livreurPlanning || ''));
      await store.set('prepas/' + devisId, { ...bon, livreurs: nom ? [{ nom, tel, email: '' }, ...autres] : autres, livreurPlanning: nom || '', updatedAt: new Date().toISOString(), majPar: ctx.name || '' });
    }
    audit(ctx, nom ? 'livreur ajouté au planning' : 'livreur retiré du planning', 'planning/' + id, nom ? `${nom} · ${tel}` : '');
  };
  /* modifications du Planning en une fois (Barbara après le « Oui », choix du type / couleur d'un événement) : lignes [{ action: modifier | ajouter | supprimer, id, champs }] */
  A.post('/planning/maj', sameSite, json, wrap(async (req, res) => {
    const PM = require('./planning-modifs'), lignes = (Array.isArray(req.body?.lignes) ? req.body.lignes : []).slice(0, 60), faits = [], erreurs = [];
    for (const l of lignes) {
      const action = ['modifier', 'ajouter', 'supprimer'].includes(l?.action) ? l.action : 'modifier', id = String(l?.id || '').slice(0, 120);
      const { champs: c, erreurs: e } = PM.nettoyer(l?.champs || {});
      if (e.length) { erreurs.push(`${id || 'nouvelle ligne'} : ${e.join(', ')} à corriger`); continue; }
      if (action === 'ajouter') {
        if (!c.date || !c.titre) { erreurs.push('nouvelle ligne : jour et titre obligatoires'); continue; }
        const nid = 'bar_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        await store.set('rdv/' + nid, PM.nouveau(c, req.ctx.name));
        if (c.livreurNom) await majLivreurPlanning(req.ctx, nid, nomPropre(c.livreurNom), c.livreurTel);
        if (c.type) await store.set('planningTypes/' + nid, { type: c.type, par: req.ctx.name || '', at: new Date().toISOString() });
        audit(req.ctx, 'ligne ajoutée au planning', 'planning/' + nid, c.date + ' ' + c.titre); faits.push(nid); continue;
      }
      if (!/^[\w-]+$/.test(id)) { erreurs.push('ligne inconnue'); continue; }
      const signe = id.startsWith('devis-'), r = signe ? null : await store.get('rdv/' + id);
      if (!signe && (!r || !PM.estPlanning(r))) { erreurs.push(`${id} : pas dans le planning des prestations`); continue; }
      if (action === 'supprimer') {
        if (signe) { erreurs.push('un devis signé ne s’efface pas du planning : il faut changer le devis'); continue; }
        await store.delete('rdv/' + id); await store.delete('planningLivreurs/' + id); await store.delete('planningTypes/' + id);
        audit(req.ctx, 'ligne effacée du planning', 'planning/' + id, (r.date || '') + ' ' + PM.titreDe(r)); faits.push(id); continue;
      }
      const touche = ['date', 'heure', 'heureFin', 'titre', 'notes', 'lieu'].filter(k => c[k] !== undefined);
      if (signe && touche.length) { erreurs.push('devis signé : le jour, l’heure, le titre et l’adresse se changent sur le devis ou le bon de commande (seuls le livreur et le type se changent ici)'); continue; }
      if (touche.length) { await store.set('rdv/' + id, PM.appliquer(r, c)); audit(req.ctx, 'ligne du planning modifiée', 'planning/' + id, touche.join(', ')); }
      if (c.livreurNom !== undefined) await majLivreurPlanning(req.ctx, id, c.livreurNom ? nomPropre(c.livreurNom) : '', c.livreurTel);
      if (c.type !== undefined) { if (c.type) await store.set('planningTypes/' + id, { type: c.type, par: req.ctx.name || '', at: new Date().toISOString() }); else await store.delete('planningTypes/' + id); audit(req.ctx, 'type du planning choisi', 'planning/' + id, c.type || 'selon le titre'); }
      faits.push(id);
    }
    if (!faits.length && erreurs.length) return res.status(400).json({ error: erreurs.join(' ; ') });
    res.json({ ok: true, n: faits.length, ids: faits, erreurs });
  }));
  A.post('/planning/livreur', sameSite, json, wrap(async (req, res) => {
    const id = String(req.body?.id || '').slice(0, 120), nom = nomPropre(s(req.body?.nom, 80)), tel = s(req.body?.tel, 30);
    if (!/^[\w-]+$/.test(id)) return res.status(400).json({ error: 'Prestation inconnue.' });
    if (nom && !tel) return res.status(400).json({ error: 'Le téléphone du livreur est demandé.' });
    if (nom) await store.set('planningLivreurs/' + id, { nom, tel, par: req.ctx.name || '', at: new Date().toISOString() }); else await store.delete('planningLivreurs/' + id);
    const devisId = id.startsWith('devis-') ? id.slice(6) : '', bon = devisId ? await store.get('prepas/' + devisId) : null;
    if (bon) {
      const autres = (bon.livreurs || []).filter(p => nomCle(p?.nom) !== nomCle(nom) && nomCle(p?.nom) !== nomCle(bon.livreurPlanning || ''));
      await store.set('prepas/' + devisId, { ...bon, livreurs: nom ? [{ nom, tel, email: '' }, ...autres] : autres, livreurPlanning: nom || '', updatedAt: new Date().toISOString(), majPar: req.ctx.name || '' });
    }
    audit(req.ctx, nom ? 'livreur ajouté au planning' : 'livreur retiré du planning', 'planning/' + id, nom ? `${nom} · ${tel}` : '');
    res.json({ ok: true });
  }));

  /* équipe */
  /* fiche d'un membre : Prénom, Nom (en MAJUSCULES) et Portable ; les anciens comptes n'ont qu'un nom complet, découpé à l'affichage */
  const decouperNom = n => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); if (w.length < 2) return { prenom: w[0] || '', nomFamille: '' }; let i = w.findIndex((x, k) => k >= 1 && /\p{L}{2}/u.test(x) && x === x.toLocaleUpperCase('fr-FR')); if (i < 1) i = 1; return { prenom: w.slice(0, i).join(' '), nomFamille: w.slice(i).join(' ') }; };
  const partiesNom = u => { if (u.prenom !== undefined) return { prenom: u.prenom || '', nomFamille: u.nomFamille || '' }; const d = decouperNom(u.name); return { ...d, nomFamille: d.nomFamille.toLocaleUpperCase('fr-FR') }; };
  const portableNet = v => { const t = String(v || '').trim(); if (!t) return { ok: true, tel: '' }; const n = normTel(t); return n?.ok ? { ok: true, tel: n.tel } : { ok: false }; };
  /* dernier e-mail d'accès (invitation, renvoi, mot de passe oublié) de chaque adresse, lu dans le journal d'envoi « _outbox » :
     montre sur la fiche s'il est parti, en mode test, ou refusé par Brevo (Jean-Luc 2026-12-12 : Hermine n'avait rien reçu) */
  const SUJETS_ACCES = /back-office Magnolia|choisir (un nouveau|votre) mot de passe/i;
  async function derniersAcces() {
    const m = new Map();
    for (const d of await store.list('_outbox')) {
      const x = d.data; if (x?.kind !== 'email' || !SUJETS_ACCES.test(x.payload?.subject || '')) continue;
      const to = String(x.payload?.to?.[0]?.email || '').trim().toLowerCase(); if (!to) continue;
      if (!m.has(to) || m.get(to).at < x.at) m.set(to, { at: x.at, sujet: x.payload.subject, etat: x.result === 'test' ? 'test' : x.result?.error ? 'erreur' : 'parti', erreur: x.result?.error || '' });
    }
    return m;
  }
  A.get('/actions/equipe', wrap(async (req, res) => {
    const acc = req.ctx.droits?.equipe ? await derniersAcces().catch(() => new Map()) : new Map();
    res.json((await store.list('_users')).map(d => ({ id: d.id, email: d.data.email, nom: d.data.name, ...partiesNom(d.data), portable: d.data.portable || '', role: d.data.role, droits: DR.droitsDe(d.data), partage: DR.partageDe(d.data), desactive: !!d.data.disabled, creeLe: d.data.createdAt, dernierAcces: acc.get(String(d.data.email || '').toLowerCase()) || null })));
  }));
  A.get('/actions/droits', (req, res) => res.json({ droits: DR.DROITS, modeles: DR.MODELES }));
  /* on ne donne jamais un droit qu'on n'a pas soi-même (sinon : se créer un compte Administrateur) */
  const droitsInterdits = (req, d) => DR.CLES.filter(k => d[k] && !req.ctx.droits[k]);
  const adminsActifs = async sauf => (await store.list('_users')).filter(x => x.id !== sauf && !x.data.disabled && DR.droitsDe(x.data).admin).length;
  async function mailAcces({ email, nom, password }, par) {
    const R = (await cat.get()).reglages || {};
    const lien = SITE + '/admin';
    const prenom = esc(String(nom || '').split(' ')[0]);
    return brevo.sendEmail({ signature: false, to: email, name: nom, subject: 'Vos accès au back-office Magnolia Traiteur',
      html: `<p>Bonjour ${prenom},</p><p>${esc(par || 'L’équipe')} vous a créé un accès au back-office de Magnolia Traiteur.</p><p><b>Adresse :</b> <a href="${esc(lien)}">${esc(lien)}</a><br><b>E-mail :</b> ${esc(email)}<br><b>Mot de passe provisoire :</b> ${esc(password)}</p><p>Après votre première connexion, changez ce mot de passe dans « Équipe &amp; activité › Mon mot de passe ».</p><p>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p>`,
      text: `Bonjour, vos accès au back-office Magnolia Traiteur : ${lien} — e-mail ${email} — mot de passe provisoire ${password}. Changez-le après votre première connexion.` });
  }
  A.post('/actions/equipe', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const b = req.body || {};
    const droits = b.droits ? DR.nettoyer({ stock: true, ...b.droits }) : DR.nettoyer(b.role === 'manager' ? { admin: true } : DR.COLLAB_AVANT); /* stock pour tout le monde par défaut (Jean-Luc 2026-12-11) */
    const trop = droitsInterdits(req, droits); if (trop.length) return refus(res, trop[0]);
    const prenom = String(b.prenom ?? '').trim(), nomF = String(b.nomFamille ?? '').trim();
    const nomComplet = b.prenom !== undefined ? nomPropre(prenom, nomF) : nomPropre(String(b.nom || '').trim());
    if (b.prenom !== undefined && (!prenom || !nomF)) return res.status(400).json({ error: 'Écrivez le prénom et le nom.' });
    if (nomComplet.length < 2) return res.status(400).json({ error: 'Écrivez le prénom et le nom.' });
    const tel = portableNet(b.portable); if (!tel.ok) return res.status(400).json({ error: 'Portable illisible : écrivez-le comme 06 12 34 56 78.' });
    b.nom = nomComplet;
    try {
      const parts = decouperNom(nomComplet);
      const id = await createUser({ email: b.email, name: nomComplet.slice(0, 80), password: b.password, droits, prenom: b.prenom !== undefined ? nomPropre(prenom, '') : parts.prenom, nomFamille: b.prenom !== undefined ? nomF.toLocaleUpperCase('fr-FR') : parts.nomFamille, portable: tel.tel });
      audit(req.ctx, 'compte créé', '_users/' + id, b.email);
      let mail = null;
      if (b.envoyerAcces) { const r = await mailAcces({ email: String(b.email).trim().toLowerCase(), nom: nomPropre(String(b.nom).trim()), password: String(b.password) }, req.ctx.name); mail = { ok: !r?.error, live: brevo.live, erreur: r?.error || '' }; }
      res.json({ ok: true, id, mail });
    } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
  /* « ✉️ Renvoyer ses accès » (Jean-Luc 2026-12-12) : un lien pour choisir soi-même son mot de passe, valable 7 jours,
     jamais de mot de passe écrit dans l'e-mail ; même page que « Mot de passe oublié » (/connexion#reset=…) */
  A.post('/actions/equipe/:id/renvoyer-acces', sameSite, peut('equipe'), wrap(async (req, res) => {
    const u = await store.get('_users/' + req.params.id); if (!u) return res.status(404).json({ error: 'Compte introuvable.' });
    if (u.disabled) return res.status(400).json({ error: 'Ce compte est désactivé : réactivez-le d’abord.' });
    if (!isEmail(u.email)) return res.status(400).json({ error: 'Ce compte n’a pas d’adresse e-mail valable.' });
    const tok = rid(32);
    await store.set('_resets/' + sha(tok), { userId: req.params.id, expires: Date.now() + 7 * 86400e3, invitation: true });
    const lien = `${SITE}/connexion#reset=${tok}`, adresse = SITE + '/admin';
    const R = (await cat.get()).reglages || {};
    const prenom = esc(partiesNom(u).prenom || String(u.name || '').split(' ')[0] || '');
    const r = await brevo.sendEmail({ signature: false, to: u.email, name: u.name, subject: 'Vos accès au back-office Magnolia Traiteur : choisir votre mot de passe',
      html: `<p>Bonjour ${prenom},</p><p>${esc(req.ctx.name || 'L’équipe')} vous renvoie vos accès au back-office de Magnolia Traiteur.</p><p>Cliquez sur ce bouton pour choisir votre mot de passe (10 caractères minimum) :</p><p><a href="${esc(lien)}" style="display:inline-block;background:#1f3d2b;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">Choisir mon mot de passe</a></p><p style="color:#666;font-size:13px">Ce lien est valable 7 jours et ne sert qu’une fois.</p><p>Ensuite, connectez-vous ici : <a href="${esc(adresse)}">${esc(adresse)}</a><br><b>Votre identifiant :</b> ${esc(u.email)}</p><p>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p>`,
      text: `Bonjour, choisissez votre mot de passe du back-office Magnolia Traiteur (lien valable 7 jours) : ${lien} — ensuite connectez-vous sur ${adresse} avec l'identifiant ${u.email}.` });
    const erreur = r?.error || r?.skipped || '';
    audit(req.ctx, erreur ? 'accès renvoyés : échec' : 'accès renvoyés', '_users/' + req.params.id, u.email + (erreur ? ' : ' + erreur : ''));
    res.json({ ok: !erreur, live: brevo.live, erreur, email: u.email });
  }));
  A.patch('/actions/equipe/:id', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const u = await store.get('_users/' + req.params.id); if (!u) return res.status(404).json({ error: 'Compte introuvable.' });
    const b = req.body || {}, moi = req.params.id === req.ctx.uid;
    const avant = DR.droitsDe(u);
    if (avant.admin && !req.ctx.droits.admin) return res.status(403).json({ error: 'Seul un Administrateur peut modifier le compte d’un Administrateur.' });
    let droits = b.droits ? DR.nettoyer(b.droits) : ['manager', 'collab'].includes(b.role) ? DR.nettoyer(b.role === 'manager' ? { admin: true } : DR.COLLAB_AVANT) : null;
    if (droits && JSON.stringify(droits) === JSON.stringify(avant)) droits = null;
    if (moi && (b.desactive || droits)) return res.status(400).json({ error: 'Vous ne pouvez pas changer vos propres droits ni désactiver votre compte : demandez-le à un autre administrateur.' });
    if (droits) { const trop = droitsInterdits(req, droits); if (trop.length) return refus(res, trop[0]); }
    if (avant.admin && !u.disabled && (b.desactive || (droits && !droits.admin)) && !(await adminsActifs(req.params.id))) return res.status(400).json({ error: 'Il doit toujours rester au moins un Administrateur actif.' });
    const next = { ...u };
    if (typeof b.desactive === 'boolean') next.disabled = b.desactive;
    if (droits) { next.droits = droits; next.role = DR.roleDe(droits); }
    let partageChange = null;
    if (Array.isArray(b.partage)) {
      const comptes = new Map((await store.list('_users')).map(d => [d.id, d.data]));
      const p = [...new Set(b.partage.map(String))].filter(id => id !== req.params.id && comptes.has(id));
      if (p.slice().sort().join() !== DR.partageDe(u).sort().join()) { next.partage = p; partageChange = p.map(id => comptes.get(id).name || comptes.get(id).email); }
    }
    if (typeof b.nom === 'string') { const n = b.nom.trim().slice(0, 80); if (n.length < 2) return res.status(400).json({ error: 'Écrivez le prénom et le nom.' }); next.name = n; const pn = decouperNom(n); next.prenom = pn.prenom; next.nomFamille = pn.nomFamille; }
    if (typeof b.prenom === 'string' || typeof b.nomFamille === 'string') {
      const cur = partiesNom(u);
      const pr = nomPropre(String(b.prenom ?? cur.prenom).trim(), ''), nf = String(b.nomFamille ?? cur.nomFamille).trim().toLocaleUpperCase('fr-FR');
      if (!pr || !nf) return res.status(400).json({ error: 'Écrivez le prénom et le nom.' });
      next.prenom = pr; next.nomFamille = nf; next.name = (pr + ' ' + nf).slice(0, 80);
    }
    if (typeof b.portable === 'string') { const t = portableNet(b.portable); if (!t.ok) return res.status(400).json({ error: 'Portable illisible : écrivez-le comme 06 12 34 56 78.' }); next.portable = t.tel; }
    if (b.password) { if (String(b.password).length < 10) return res.status(400).json({ error: 'Mot de passe : 10 caractères minimum.' }); next.passHash = await bcrypt.hash(String(b.password), 11); }
    await store.set('_users/' + req.params.id, next);
    if (partageChange) audit(req.ctx, 'dossiers partagés modifiés', '_users/' + req.params.id, u.email + ' : voit aussi les dossiers de ' + (partageChange.join(', ') || 'personne'));
    if (droits || !partageChange) audit(req.ctx, droits ? 'droits modifiés' : 'compte modifié', '_users/' + req.params.id, u.email + (droits ? ' : ' + (droits.admin ? 'Administrateur' : DR.DROITS.filter(d => droits[d.k]).map(d => d.nom).join(', ') || 'aucun droit') : ''));
    if (b.desactive) for (const d of await store.list('_sessions')) if (d.data?.userId === req.params.id) await store.delete('_sessions/' + d.id); /* compte désactivé : déconnecté tout de suite */
    res.json({ ok: true });
  }));
  /* essai d'envoi : un e-mail à la personne connectée, et un SMS si un numéro est donné */
  /* « Simuler une demande » : qui serait prévenu, avec les règles affichées à l'écran (même pas encore enregistrées) */
  /* ---------- Gestion des alertes (Back-office › Gestion des alertes, Jean-Luc 2026-12-04) ---------- */
  const GA_EXEMPLE = Object.fromEntries(GA.VARIABLES.map(([k, , ex]) => [k, ex]));
  /* lien court d'exemple, de la longueur d'un vrai, pour compter les SMS juste */
  const GA_LIEN_EX = () => SITE + '/d/Ab3dEf7h';
  /* ---------- 📜 Règles d'envoi (Jean-Luc, 2026-12-15, Mon espace perso) ----------
     Résumé en français simple de ce qui part tout seul quand une demande arrive (site ou boîte mail partagée), lu dans les VRAIS
     réglages du moment (interrupteurs allumés/éteints, délais, seuils, lieux remplacés) pour rester à jour sans rien réécrire. */
  /* visible de toute l'équipe (Jean-Luc, 2026-12-15) : aucun prix d'achat ni secret dans la réponse */
  /* 📨 Envois à valider (Jean-Luc, 2026-12-17) : e-mails / SMS des reprises retenus au démarrage, envoyés seulement après « Envoyer » */
  A.get('/envois-a-valider/nombre', wrap(async (req, res) => res.json({ n: req.ctx.droits?.admin ? await EAV.nombre(store) : 0 })));
  A.get('/envois-a-valider', peut('admin'), wrap(async (req, res) => {
    const l = await EAV.lister(store);
    res.json({ attente: l.filter(x => x.statut === 'attente').length, elements: l.slice(0, 300).map(EAV.pourEcran) });
  }));
  A.post('/envois-a-valider/:action(envoyer|refuser)', peut('admin'), json, wrap(async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins un message.' });
    const fait = await EAV.traiter(store, GARDE, ids, { envoyer: req.params.action === 'envoyer', par: req.ctx.name || req.ctx.email || '' });
    res.json({ ok: true, fait, attente: await EAV.nombre(store) });
  }));
  /* 🔎 Lecture seule pour Claude : interrupteur + journal des lectures (Outils) */
  A.get('/diag', peut('admin'), wrap(async (req, res) => res.json({ actif: await DIAG.actif(store, env), coupeParVariable: env.DIAG_OFF === '1', journal: await DIAG.journal(store) })));
  A.post('/diag', peut('admin'), json, wrap(async (req, res) => {
    await store.set('_reglages/diag', { actif: !!req.body?.actif, par: req.ctx.name || '', le: new Date().toISOString() });
    res.json({ ok: true, actif: await DIAG.actif(store, env) });
  }));
  A.get('/regles-envoi', wrap(async (req, res) => {
    const c = await cat.get(), R = c.reglages || {}, T = R.tarifs || {};
    const bx = (await store.get('_boite/config')) || {};
    const gaBrut = await store.get('alertesauto/config'), ga = GA.confNette(gaBrut);
    const nomModele = (L, id) => (L.find(m => m.id === id) || {}).nom || '';
    const regleGa = r => ({ nom: r.nom, actif: !!r.actif, email: nomModele(ga.modeles.emails, r.client.email), sms: nomModele(ga.modeles.sms, r.client.sms), equipe: !!r.equipe?.message });
    const lieuxVis = (c.lieux || []).filter(l => l && l.statut !== 'masque');
    const nomLieu = slug => ((c.lieux || []).find(l => l.slug === slug) || {}).nom || slug;
    res.set('Cache-Control', 'no-store').json({
      ia: !!ia.actif,
      envoiAvis: (await AVIS.reglages()).actif, relancesDevisAuto: (await rdaConf()).actif, derniereOffre: RDA.confOffre(await rdaConf()), quatreFois: P4.conf(await rdaConf()),
      devisAuto: R.devisAuto !== false, devisAutoSms: String(R.devisAutoSms ?? DEVIS_AUTO_SMS), commandeSms: String(R.commandeSms ?? COMMANDE_SMS), delaiJours: +(T.devisAutoDelaiJours ?? 2), delaiTraiteur: DELAI.delaiJours(T), minTraiteurCents: DELAI.minCents(T),
      boite: { auto: bx.auto !== false, essai: bx.essai !== false, boites: (bx.boites || []).map(b => b.adresse).filter(Boolean), petitBudget: PB.conf(bx.petitBudget) },
      alertes: { enregistre: !!gaBrut, actif: ga.actif, regles: ga.regles.map(regleGa), defaut: regleGa(ga.defaut) },
      quiPrevenir: { regles: ROUT.nettes(R.alertes?.regles).map(r => ({ nom: r.nom, actif: r.actif })) },
      lieuxRemplaces: (c.lieux || []).filter(l => l && l.remplacePar).map(l => ({ nom: l.nom, slug: l.slug, par: nomLieu(l.remplacePar), parSlug: l.remplacePar, texte: l.texteRemplacement || '' })),
      lieux: { total: lieuxVis.length, sansPrix: lieuxVis.filter(l => !LREMP.prixTtcCents(l)).length },
      acompte: { seuilCents: T.seuilAcompteCents ?? 80000, pct: T.acomptePct ?? 50, delaiJours: T.delaiDeuxFoisJours ?? 10 },
      livraison: { tranches: LIVR.tranches(T), offerteDesCents: LIVR.offerteDes(T) },
      personnel: { heureCents: T.personnel?.heureCents || 4188, minHeures: T.personnel?.minHeures || 4 },
      bascule: { lots: (await store.list('_bascule')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 5).map(l => ({ id: l.id, at: l.at, par: l.par, avant: l.avant, tickets: (l.tickets || []).length, demandes: (l.demandes || []).length, annule: !!l.annule })) },
    });
  }));
  A.get('/alertes-auto', peut('equipe'), wrap(async (req, res) => {
    const c = await cat.get(), R = c.reglages;
    const users = (await store.list('_users')).map(d => d.data).filter(Boolean);
    const spe = [];
    for (const r of c.rubriques || []) { if (r.statut === 'masque' || r.slug === 'lieux') continue; spe.push({ v: r.slug, nom: r.nom }); for (const x of r.sous || []) if (x.statut !== 'masque') spe.push({ v: r.slug + '/' + x.slug, nom: x.nom, dans: r.nom }); }
    const evenements = [...new Set([...(R.evenements || []), ...(views.EVTS_ENT || [])])];
    res.set('Cache-Control', 'no-store').json({
      conf: await gaConf(), enregistre: !!(await store.get('alertesauto/config')), brevo: brevo.live,
      choix: { evenements, specialites: spe, origines: GA.ORIGINES, situations: GA.SITUATIONS, types: GA.TYPES, personnes: [...ROUT.annuaire(R, users).values()].map(x => ({ nom: x.nom, tel: x.tel, email: x.email })) },
      variables: GA.VARIABLES.map(([k, d, ex]) => ({ k, d, ex })), lienSms: await lienSms().catch(() => ''),
      historique: ((await store.get('alertesauto/historique'))?.items || []).slice(0, 300),
    });
  }));
  A.put('/alertes-auto', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const conf = GA.confNette(req.body?.conf || req.body);
    await store.set('alertesauto/config', { ...conf, updatedAt: new Date().toISOString() });
    audit(req.ctx, 'gestion des alertes modifiée', 'alertesauto/config', `${conf.regles.filter(r => r.actif).length} règle(s) allumée(s)`);
    res.json({ ok: true, conf });
  }));
  /* « Tester » : une demande imaginaire, la règle qui part et les messages tels qu'ils seraient envoyés ; rien n'est envoyé */
  A.post('/alertes-auto/tester', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const t = req.body?.test || {}, conf = GA.confNette(req.body?.conf || (await store.get('alertesauto/config')));
    const c = await cat.get(), R = c.reglages;
    const montant = Math.round((parseFloat(String(t.montant || 0).replace(/\s/g, '').replace(',', '.')) || 0) * 100);
    const sp = String(t.specialite || '');
    const demande = { id: 'essai', ref: 'DEM-ESSAI', type: t.type === 'contact' ? 'contact' : 'devis', canal: t.origine === 'entreprises' ? 'Site · page Entreprises' : t.origine === 'anniversaire' ? 'Site · page Anniversaire' : 'Site',
      contact: { nom: nomPropre(s(t.nom, 80) || 'Marie Dupont'), tel: s(t.tel, 30) || '06 12 34 56 78', email: 'marie.dupont@exemple.fr', societe: t.origine === 'entreprises' ? 'Société Exemple' : '' },
      evenement: { type: s(t.evenement, 60), date: /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') ? t.date : '', invites: Math.max(0, +t.invites | 0), ville: 'Massy' },
      totalEstimeCents: montant, lignes: sp ? [{ slug: '', rubrique: sp.split('/')[0] }] : [] };
    const p = GA.profil(demande, t.situation === 'auto' ? { envoye: true, ttcCents: montant } : { envoye: false }, c);
    if (sp.includes('/') && !p.specialites.includes(sp)) p.specialites.push(sp, 'saveurs-du-monde/' + sp.split('/')[1]);
    const ch = GA.choisir(conf, p, await gaNoms());
    const v = GA.valeurs(demande, { lien: SITE + '/espace-client', lienDevis: GA_LIEN_EX(), lienDemande: SITE + '/admin#/demandes/…', R });
    const out = { profil: p, detail: ch.detail, parDefaut: ch.parDefaut, regle: ch.regle ? { id: ch.regle.id, nom: ch.regle.nom } : null };
    if (ch.regle) {
      const rg = ch.regle, me = ch.conf.modeles.emails.find(m => m.id === rg.client.email), ms = ch.conf.modeles.sms.find(m => m.id === rg.client.sms);
      out.clientBloque = p.situation === 'auto';
      out.email = me ? { modele: me.nom, ...GA.emailClient({ modele: me, v, corpsHtml: DIF.corpsHtml, site: SITE, apres: views.avisMailHtml(await cat.get(), SITE) }) } : null;
      if (ms) { const texte = await gaSmsClient(ms.texte, v); out.sms = { modele: ms.nom, texte, ...DIF.comptage(texte) }; }
      const users = (await store.list('_users')).map(d => d.data).filter(Boolean);
      out.equipe = rg.equipe.message ? { texte: GA.remplir(rg.equipe.message, v).trim(), canal: rg.equipe.canal, destinataires: GA.destinataires(rg.equipe, ROUT.annuaire(R, users)) } : null;
    }
    res.json(out);
  }));
  /* aperçu d'un modèle avec des valeurs d'exemple (Marie DUPONT, mariage…) */
  A.post('/alertes-auto/apercu', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const b = req.body || {}, R = (await cat.get()).reglages, v = { ...GA_EXEMPLE, ...GA.exempleRegle(b.criteres, s(b.nom, 120)), telMagnolia: R.telephone || GA_EXEMPLE.telMagnolia, lien: SITE + '/espace-client', lienDevis: GA_LIEN_EX() };
    if (b.type === 'sms') {
      const texte = b.equipe ? GA.remplir(s(b.texte, 612), v).trim() : DIF.avecLien(DIF.versGsm(GA.remplir(s(b.texte, 612), v).trim()), await lienSms().catch(() => ''), [DIF.lienCourt(SITE)]);
      const cpt = DIF.comptage(texte);
      /* trop long pour un seul SMS : le texte plus court qui partira vraiment */
      return res.json({ texte, ...cpt, lien: await lienSms().catch(() => ''), ...(!b.equipe && cpt.sms > 1 ? { envoye: await gaSmsClient(s(b.texte, 612), v) } : {}) });
    }
    const m = GA.modeleNet(b.modele, 'email', 0);
    res.json(GA.emailClient({ modele: m, v, corpsHtml: DIF.corpsHtml, site: SITE, apres: views.avisMailHtml(await cat.get(), SITE) }));
  }));
  /* essai : le modèle part pour de vrai, avec les valeurs d'exemple, au portable / à l'e-mail tapé */
  A.post('/alertes-auto/essai', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const b = req.body || {}, R = (await cat.get()).reglages, v = { ...GA_EXEMPLE, ...GA.exempleRegle(b.criteres, s(b.nom, 120)), telMagnolia: R.telephone || GA_EXEMPLE.telMagnolia, lien: SITE + '/espace-client', lienDevis: SITE + '/espace-client' };
    if (b.type === 'sms') {
      if (!s(b.tel, 30)) return res.status(400).json({ error: 'Tapez le portable qui recevra l’essai.' });
      const r = await brevo.sendSms({ to: s(b.tel, 30), content: b.equipe ? GA.remplir(s(b.texte, 612), v).trim() : await gaSmsClient(s(b.texte, 612), v), lien: false });
      if (r?.error || r?.skipped) return res.status(400).json({ error: 'SMS non parti : ' + (r.error || r.skipped) });
      return res.json({ ok: true, test: !!r?.test });
    }
    const to = s(b.email, 160) || (await store.get('_users/' + req.ctx.uid))?.email;
    if (!isEmail(to)) return res.status(400).json({ error: 'Tapez l’e-mail qui recevra l’essai.' });
    const m = GA.emailClient({ modele: GA.modeleNet(b.modele, 'email', 0), v, corpsHtml: DIF.corpsHtml, site: SITE, apres: views.avisMailHtml(await cat.get(), SITE) });
    const r = await brevo.sendEmail({ signature: req.ctx, to, subject: '[Essai] ' + m.objet, html: m.html, text: m.text, replyTo: R.email });
    if (r?.error || r?.skipped) return res.status(400).json({ error: 'E-mail non parti : ' + (r.error || r.skipped) });
    res.json({ ok: true, test: !!r?.test, to });
  }));
  A.post('/actions/alertes-simuler', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const b = req.body || {}, t = b.test || {};
    const R0 = (await cat.get()).reglages;
    const R = { ...R0, alertes: { ...(R0.alertes || {}), ...(Array.isArray(b.personnes) ? { personnes: b.personnes.slice(0, 50).map(x => ({ nom: s(x?.nom, 80), tel: s(x?.tel, 30), email: s(x?.email, 160) })) } : {}), regles: ROUT.nettes(b.regles ?? R0.alertes?.regles), defaut: ROUT.defautNet(b.defaut ?? R0.alertes?.defaut) } };
    const users = (await store.list('_users')).map(d => d.data).filter(Boolean);
    const demande = { type: t.question ? 'contact' : 'devis', totalEstimeCents: Math.round((parseFloat(String(t.montant || 0).replace(/\s/g, '').replace(',', '.')) || 0) * 100), evenement: { date: /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') ? t.date : '', invites: Math.max(0, +t.invites | 0) } };
    const p = ROUT.profil(demande, t.situation === 'auto' ? { envoye: true } : { envoye: false, raisons: ['simulation'] });
    res.json({ profil: p, ...ROUT.router(R, users, p) });
  }));
  A.post('/actions/envoi-test', sameSite, json, wrap(async (req, res) => {
    const u = await store.get('_users/' + req.ctx.uid);
    if (!u?.email) return res.status(400).json({ error: 'Compte sans e-mail.' });
    const rMail = await brevo.sendEmail({ signature: false, to: u.email, name: u.name, subject: 'Magnolia : e-mail d’essai', html: '<p>Bonjour,</p><p>Ceci est un e-mail d’essai envoyé depuis le back-office Magnolia. S’il est arrivé, les e-mails partent bien.</p>', text: 'E-mail d’essai du back-office Magnolia.' });
    /* SMS : au numéro saisi, sinon aux portables des « Alertes de l’équipe » */
    const R = (await cat.get()).reglages;
    const tels = (s(req.body?.tel, 30) ? [s(req.body.tel, 30)] : String(R.alertes?.sms || '').split(/[,;]+/).map(x => x.trim()).filter(Boolean)).slice(0, 5);
    const sms = [];
    for (const tel of tels) {
      const r = await brevo.sendSms({ to: tel, content: 'Magnolia : SMS d’essai envoyé depuis le back-office.', lien: false });
      sms.push({ tel, erreur: r?.error || r?.skipped || '' });
    }
    audit(req.ctx, 'envoi d’essai', '', tels.length ? 'e-mail + SMS' : 'e-mail');
    res.json({ ok: true, live: brevo.live, email: u.email, erreurMail: rMail?.error || '', sms });
  }));
  /* ---------- Excel : export (CSV « ; » lisible par Excel en français) et mise à jour des prix ---------- */
  const csv = (rows) => '\ufeff' + rows.map(r => r.map(v => { const x = v == null ? '' : String(v); return /[;"\n\r]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(';')).join('\r\n');
  const eurCsv = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');
  A.get('/actions/export/:quoi', peut('fichiers'), wrap(async (req, res) => {
    const q = req.params.quoi; let rows;
    if (['factures', 'reglements'].includes(q) && !req.ctx.droits.factures) return refus(res, 'factures');
    const vis = await visibles(req), voit = (coll, d) => !vis || vis[coll].has(d.id);
    if (q === 'catalogue') {
      const c = await cat.get(); const rubs = new Map(c.rubriques.map(r => [r.slug, r.nom]));
      rows = [['Code (ne pas modifier)', 'Prestation', 'Rubrique', 'Prix de vente TTC (€)', 'Par', 'Minimum', 'Prix d’achat TTC (€)', 'TVA %', 'Statut (visible / masque)', 'Maison (oui / non)'],
        ...c.produits.map(p => [p.slug, p.titre, rubs.get(p.rubrique) || p.rubrique, eurCsv(p.prixCents), p.unite || '', p.min || '', eurCsv(p.coutCents), p.tva ?? '', p.statut || 'visible', p.maison ? 'oui' : 'non'])];
    } else if (q === 'demandes') {
      rows = [['Réf.', 'Reçue le', 'Type', 'Nom', 'Société', 'E-mail', 'Téléphone', 'Événement', 'Date', 'Invités', 'Code postal', 'Ville', 'Estimé TTC (€)', 'Étape'],
        ...(await store.list('demandes')).map(d => d.data).filter(d => voit('demandes', d)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(d => [d.ref, String(d.createdAt || '').slice(0, 10), d.type, d.contact?.nom, d.contact?.societe, d.contact?.email, d.contact?.tel, d.evenement?.type || d.sujet, d.evenement?.date, d.evenement?.invites, d.evenement?.cp, d.evenement?.ville, eurCsv(d.totalEstimeCents), d.statut])];
    } else if (q === 'clients') {
      rows = [['Nom', 'Société', 'E-mail', 'Téléphone', 'Autre téléphone', 'Adresse', 'Code postal', 'Ville', 'Département', 'Créé le', 'Dernière activité', 'Source', 'Accepte les e-mails', 'Accepte les SMS'],
        ...(await store.list('clients')).map(d => d.data).map(c => [c.nom, c.societe, c.email, c.tel, c.telAutre, c.adresse, c.cp, c.ville, c.departement, String(c.creeLe || '').slice(0, 10), String(c.derniereActivite || '').slice(0, 10), c.source,
          c.desinscrit?.email ? 'non (désinscrit)' : c.consentement?.email ? 'oui' : '', c.desinscrit?.sms ? 'non (STOP)' : c.consentement?.sms ? 'oui' : ''])];
    } else if (q === 'factures') {
      const T = (await cat.get()).reglages.tarifs || {};
      const docs = (await store.list('factures')).map(d => d.data).filter(d => voit('factures', d)).sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
      rows = [['N° facture', 'Type', 'Date', 'Client', 'Société', 'E-mail', 'N° devis', 'Objet', 'Total TTC (€)', 'Total HT (€)', 'Déjà réglé (€)', 'Reste dû (€)', 'Échéance', 'Nombre de règlements', 'Détail des règlements', 'Statut', 'Envoyée le', 'Relances'],
        ...docs.map(f => { const e = FAC.etat(f), t = totaux(f), sg = f.type === 'avoir' ? -1 : 1; return [f.numero, { acompte: 'Acompte', solde: 'Solde', totale: 'Facture', avoir: 'Avoir' }[f.type] || '', f.date, f.client?.nom, f.client?.societe, f.client?.email, f.devisNumero, f.objet, eurCsv(sg * e.dueCents), eurCsv(sg * t.htCents), eurCsv(e.regleCents), eurCsv(f.type === 'avoir' ? 0 : e.resteCents), FAC.echeance(f, T), e.reglements.length, e.reglements.map(r => `${r.date} ${r.moyen} ${eurCsv(r.montantCents)}`).join(' | '), FAC.STATUTS[FAC.statut(f, T)], String(f.envoyeeLe || '').slice(0, 10), (f.relances || []).length]; })];
    } else if (q === 'reglements') {
      const docs = (await store.list('factures')).map(d => d.data).filter(d => voit('factures', d));
      rows = [['Date', 'Montant (€)', 'Moyen de paiement', 'N° facture', 'Client', 'N° devis', 'Note', 'Saisi par'],
        ...[...docs.flatMap(f => FAC.libelles(f).map(r => [r.date, eurCsv(r.montantCents), r.moyen, f.numero, f.client?.nom, f.devisNumero, [r.libelle, r.note].filter(Boolean).join(' · '), r.par])), ...docs.flatMap(f => (f.remboursements || []).map(r => [r.date, eurCsv(-r.montantCents), r.moyen, f.numero, f.client?.nom, f.devisNumero, ['Remboursement', r.note].filter(Boolean).join(' · '), r.par]))].sort((a, b) => String(a[0]).localeCompare(String(b[0])))];
    } else if (q === 'devis') {
      const docs = (await store.list(q)).map(d => d.data).filter(d => voit('devis', d));
      rows = [[q === 'devis' ? 'N° devis' : 'N° facture', 'Client', 'Date', 'Total TTC (€)', 'Total HT (€)', 'Marge HT (€, lignes avec prix d’achat)', 'Statut'],
        ...docs.map(d => { const t = totaux(d); return [d.numero, d.clientNom || d.client?.nom, String(d.envoyeLe || d.date || d.createdAt || '').slice(0, 10), eurCsv(q === 'factures' ? d.totalCents ?? t.ttcCents : t.ttcCents), eurCsv(t.htCents), eurCsv(t.margeCents), q === 'factures' ? (d.payee ? 'payée' : 'à encaisser') : d.statut]; })];
    } else return res.status(404).json({ error: 'Export inconnu.' });
    audit(req.ctx, 'export Excel', '', q);
    res.set('Content-Disposition', `attachment; filename="magnolia-${q}-${new Date().toISOString().slice(0, 10)}.csv"`).type('text/csv; charset=utf-8').send(csv(rows));
  }));
  /* mise à jour par fichier : seules les colonnes prix, minimum, coût, TVA, statut et maison sont reprises ; jamais de création ni de suppression */
  A.post('/actions/import-catalogue', sameSite, express.json({ limit: '2mb' }), peut('fichiers', 'prix'), wrap(async (req, res) => {
    const lignes = Array.isArray(req.body?.lignes) ? req.body.lignes.slice(0, 2000) : [];
    const cents = v => { const x = String(v ?? '').replace(/\s|€/g, '').replace(',', '.'); if (x === '') return null; const n = Math.round(parseFloat(x) * 100); return Number.isFinite(n) && n >= 0 ? n : undefined; };
    let maj = 0; const erreurs = [];
    for (const [i, l] of lignes.entries()) {
      const slug = String(l.code || '').trim(); if (!slug) continue;
      const p = await store.get('produits/' + slug);
      if (!p) { erreurs.push(`Ligne ${i + 2} : code « ${slug} » inconnu.`); continue; }
      const prix = cents(l.prix), cout = cents(l.cout);
      if (prix === undefined || cout === undefined) { erreurs.push(`Ligne ${i + 2} : montant illisible.`); continue; }
      const next = { ...p, prixCents: prix, coutCents: cout };
      if (l.min !== undefined && String(l.min).trim() !== '') next.min = Math.max(1, parseInt(l.min, 10) || 1);
      if ([5.5, 10, 20].includes(parseFloat(String(l.tva || '').replace(',', '.')))) next.tva = parseFloat(String(l.tva).replace(',', '.'));
      if (['visible', 'masque'].includes(String(l.statut || '').trim().toLowerCase())) next.statut = String(l.statut).trim().toLowerCase();
      if (['oui', 'non'].includes(String(l.maison || '').trim().toLowerCase())) next.maison = String(l.maison).trim().toLowerCase() === 'oui';
      if (prix != null && cout != null && prix < cout) { erreurs.push(`Ligne ${i + 2} (${p.titre}) : prix sous le coût, ligne ignorée.`); continue; }
      if (JSON.stringify(next) !== JSON.stringify(p)) { await store.set('produits/' + slug, { ...next, updatedAt: new Date().toISOString() }); maj++; }
    }
    cat.invalidate();
    audit(req.ctx, 'catalogue mis à jour par fichier', 'produits', maj + ' prestation(s)');
    res.json({ ok: true, maj, erreurs });
  }));
  /* prix d'achat et fournisseurs depuis l'Excel de Jean-Luc : 1) analyse et rapprochement par nom, 2) application des lignes cochées */
  A.post('/actions/import-achats/analyser', sameSite, peut('prix'), multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } }).single('fichier'), wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
    const prods = (await store.list('produits')).map(d => d.data);
    try { res.json(ACHATS.analyser(req.file.buffer, req.file.originalname, prods)); } catch (e) { res.status(400).json({ error: e.message }); }
  }));
  /* fournisseurs : combien de fiches en utilisent un ; le supprimer de toutes les fiches (prix d'achat inchangés) */
  const aLeFournisseur = (p, nom) => ACHATS.fournisseursDe(p).some(x => x.toLowerCase() === nom.toLowerCase());
  A.get('/actions/fournisseurs/compter', peut('prix'), wrap(async (req, res) => {
    const nom = String(req.query.nom || '').trim();
    res.json({ n: nom ? (await store.list('produits')).filter(d => aLeFournisseur(d.data, nom)).length : 0 });
  }));
  A.post('/actions/fournisseurs/supprimer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const nom = String(req.body?.nom || '').trim(); if (!nom) return res.status(400).json({ error: 'Nom du fournisseur manquant.' });
    let fiches = 0;
    for (const d of await store.list('produits')) {
      if (!aLeFournisseur(d.data, nom)) continue;
      const { fournisseur, ...p } = d.data;
      await store.set('produits/' + d.id, { ...p, fournisseurs: ACHATS.fournisseursDe(d.data).filter(x => x.toLowerCase() !== nom.toLowerCase()), updatedAt: new Date().toISOString() });
      fiches++;
    }
    cat.invalidate(); audit(req.ctx, 'fournisseur supprimé', 'produits', nom + ' · ' + fiches + ' fiche(s)');
    res.json({ ok: true, fiches });
  }));
  /* mettre un fournisseur sur toute une catégorie (rubrique, ou rubrique › sous-catégorie) ; en option, prix d'achat
     des fiches qui n'en ont pas = prix de vente ÷ (1 + pct %) — les prix d'achat déjà tapés ne changent jamais */
  /* prix d'achat de toute une catégorie : prix d'achat HT = prix de vente HT − pct % (même TVA des deux côtés, gardé en TTC dans coutCents).
     Le pourcentage est tapé dans le back-office : il n'est jamais écrit dans le code. Prix de vente inchangés. */
  /* prix d'achat manquant tapé depuis le point d'exclamation rouge de la marge (server/achat-manquant.js) */
  A.post('/actions/achat-manquant', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const pid = /^[A-Za-z0-9_-]{1,120}$/.test(String(req.body?.produit || '')) ? String(req.body.produit) : '';
    const avantAch = pid ? await store.get('produits/' + pid) : null;
    const r = await require('./achat-manquant').appliquer(store, req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    if (avantAch) JPROD.noter(req.ctx, pid, avantAch, await store.get('produits/' + pid), { origine: 'point rouge de la marge' });
    cat.invalidate(); audit(req.ctx, 'prix d’achat saisi depuis la marge', 'produits', String(req.body?.nom || '').slice(0, 80) + ' · ' + String(req.body?.achatHt || '') + ' € HT');
    res.json(r);
  }));
  A.post('/actions/achats/categorie', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const rubrique = String(req.body?.rubrique || ''), sous = String(req.body?.sous || ''), pct = Number(req.body?.pct), remplacer = req.body?.remplacer !== false;
    if (!rubrique) return res.status(400).json({ error: 'Catégorie manquante.' });
    if (!(pct > 0 && pct < 100)) return res.status(400).json({ error: 'Pourcentage invalide.' });
    let fiches = 0;
    for (const d of await store.list('produits')) {
      const p = d.data; if (!p || p.prixCents == null) continue;
      /* « Tous les produits sans marge » (Jean-Luc 2026-12-18) : la liste du pavé sans marge, toutes rubriques confondues */
      if (rubrique === '__sansmarge') { if (p.statut === 'masque' || (p.coutCents != null && p.coutCents < p.prixCents)) continue; }
      else if ((p.rubrique !== rubrique && !(p.autresRubriques || []).includes(rubrique)) || (sous && p.sous !== sous)) continue;
      if (!remplacer && p.coutCents != null && rubrique !== '__sansmarge') continue;
      await store.set('produits/' + d.id, { ...p, coutCents: Math.round(p.prixCents * (1 - pct / 100)), updatedAt: new Date().toISOString() });
      fiches++;
    }
    cat.invalidate(); audit(req.ctx, 'prix d’achat calculé sur une catégorie', 'produits', (rubrique === '__sansmarge' ? 'tous les produits sans marge' : rubrique) + (sous ? ' › ' + sous : '') + ' · ' + fiches + ' fiche(s)');
    res.json({ ok: true, fiches });
  }));
  A.post('/actions/fournisseurs/appliquer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const nom = String(req.body?.nom || '').trim().slice(0, 80), rubrique = String(req.body?.rubrique || ''), sous = String(req.body?.sous || ''), pct = Number(req.body?.pct) || 0;
    if (!nom) return res.status(400).json({ error: 'Nom du fournisseur manquant.' });
    if (!rubrique) return res.status(400).json({ error: 'Catégorie manquante.' });
    if (pct < 0 || pct >= 1000) return res.status(400).json({ error: 'Pourcentage invalide.' });
    let fiches = 0, couts = 0;
    for (const d of await store.list('produits')) {
      const p0 = d.data; if (p0.rubrique !== rubrique || (sous && p0.sous !== sous)) continue;
      const { fournisseur, ...p } = p0;
      const fourn = [nom, ...ACHATS.fournisseursDe(p0).filter(x => x.toLowerCase() !== nom.toLowerCase())];
      const calc = pct > 0 && p.coutCents == null && p.prixCents != null;
      await store.set('produits/' + d.id, { ...p, fournisseurs: fourn, ...(calc ? { coutCents: Math.round(p.prixCents / (1 + pct / 100)) } : {}), updatedAt: new Date().toISOString() });
      fiches++; if (calc) couts++;
    }
    cat.invalidate(); audit(req.ctx, 'fournisseur sur une catégorie', 'produits', rubrique + (sous ? ' › ' + sous : '') + ' · ' + fiches + ' fiche(s)');
    res.json({ ok: true, fiches, couts });
  }));
  A.post('/actions/import-achats/appliquer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const r = await ACHATS.appliquer(store, req.body?.lignes, { ht: !!req.body?.ht });
    cat.invalidate();
    audit(req.ctx, 'prix d’achat et fournisseurs importés', 'produits', r.maj + ' fiche(s)');
    res.json({ ok: true, ...r });
  }));
  /* journal : vérifié en entier (chaîne intacte), puis filtré par personne et par dates sans rien modifier */
  A.get('/actions/journal', wrap(async (req, res) => {
    const rows = (await store.list('_audit')).map(d => d.data).sort((a, b) => a.n - b.n);
    let prev = '0'.repeat(64), intact = true;
    for (const r of rows) { const { hash, ...rest } = r; if (r.prev !== prev || sha(JSON.stringify(rest)) !== hash) { intact = false; break; } prev = hash; }
    const jourOk = j => /^\d{4}-\d{2}-\d{2}$/.test(j || '');
    let du = jourOk(req.query.du) ? req.query.du : '', au = jourOk(req.query.au) ? req.query.au : '';
    if (du && au && du > au) [du, au] = [au, du];
    const qui = String(req.query.qui || '');
    const cleDe = (uid, who) => uid || 'nom:' + (who || '');
    const dansDates = j => (!du || j >= du) && (!au || j <= au);
    /* personnes : comptes de l'équipe, puis noms vus dans le journal (anciens comptes, actions automatiques) */
    const users = await store.list('_users');
    const pers = new Map(users.map(u => [u.id, { cle: u.id, who: u.data.name || u.data.email || '', actions: 0, minutes: 0, jours: 0, zones: {} }]));
    for (const { data: l } of await store.list('stockLiens')) if (l?.id && !l.compteId) pers.set('stock-' + l.id, { cle: 'stock-' + l.id, who: (l.nom || '') + ' (lien Stock)', actions: 0, minutes: 0, jours: 0, zones: {} });
    const lignes = [];
    for (const r of rows) {
      const cle = cleDe(r.uid, r.who), j = jourParis(r.at);
      if (!pers.has(cle)) pers.set(cle, { cle, who: r.who || 'Système', actions: 0, minutes: 0, jours: 0, zones: {} });
      if (!dansDates(j)) continue;
      pers.get(cle).actions++;
      if (!qui || qui === cle) lignes.push(r);
    }
    let depuis = '';
    for (const { data: d } of await store.list('_presence')) {
      if (!d?.uid || !d.jour) continue;
      if (!depuis || d.jour < depuis) depuis = d.jour;
      if (!dansDates(d.jour)) continue;
      let p = pers.get(d.uid); if (!p) pers.set(d.uid, p = { cle: d.uid, who: d.who || '', actions: 0, minutes: 0, jours: 0, zones: {} });
      const mn = minutesPresence(d);
      if (mn > 0) { p.minutes += mn; p.jours++; }
      for (const [z, ms] of Object.entries(d.zones || {})) p.zones[z] = (p.zones[z] || 0) + ms;
    }
    for (const p of pers.values()) p.zones = Object.fromEntries(Object.entries(p.zones).map(([z, ms]) => [z, Math.round(ms / 60e3)]).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]));
    const personnes = [...pers.values()].sort((a, b) => b.minutes - a.minutes || b.actions - a.actions || a.who.localeCompare(b.who, 'fr'));
    res.json({ intact, total: rows.length, nb: lignes.length, lignes: lignes.slice(-500).reverse(), personnes, depuis, du, au, qui });
  }));
  /* 💶 Estimation des primes T / L / T + L d'un commercial (Jean-Luc, 2026-12-15, Mon espace perso, Administrateur seulement) :
     devis SIGNÉS (statut accepté) dont la DATE DE SIGNATURE (et non celle de l'événement) est entre du et au, heure de Paris.
     Barème par défaut : T = 5 €, L = 5 €, T + L = 10 €, modifiable (store _remuneration/primesTL, en centimes). */
  const PRIMES_TL = { T: 500, L: 500, TL: 1000 };
  const primesTL = async () => { const b = (await store.get('_remuneration/primesTL')) || {}; return Object.fromEntries(Object.entries(PRIMES_TL).map(([k, v]) => [k, Number.isFinite(+b[k]) && +b[k] >= 0 ? Math.round(+b[k]) : v])); };
  const signeLeDevis = v => v?.signature?.at || v?.accordManuel?.at || v?.accepteLe || '';
  A.get('/actions/estimation-com', peut('admin'), wrap(async (req, res) => {
    const jourOk = j => /^\d{4}-\d{2}-\d{2}$/.test(j || '');
    const jourParis = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const auj = jourParis(Date.now());
    let du = jourOk(req.query.du) ? req.query.du : auj.slice(0, 8) + '01', au = jourOk(req.query.au) ? req.query.au : auj;
    if (du > au) [du, au] = [au, du];
    const [dvL, dmL, us, bareme, c] = await Promise.all([OPV.sansRepris(store).list('devis'), store.list('demandes'), store.list('_users'), primesTL(), cat.get()]);
    const dem = new Map(dmL.map(x => [x.data?.id || x.id, x.data]));
    const comDe = v => String((v.commercial === null ? '' : v.commercial?.nom || (typeof v.commercial === 'string' ? v.commercial : '')) || dem.get(v.demandeId)?.commercial || '').trim();
    const signes = dvL.map(x => ({ id: x.id, ...x.data })).filter(v => v && v.statut === 'accepte' && signeLeDevis(v));
    const noms = [...new Set([...us.filter(u => u.data && !u.data.desactive).map(u => u.data.name), ...signes.map(comDe)].map(n => String(n || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    const com = String(req.query.com || '').trim() || noms.find(n => /romain/i.test(n)) || '';
    const L = signes.filter(v => { const j = jourParis(signeLeDevis(v)); return j >= du && j <= au && (com === '*' || nomCle(comDe(v)) === nomCle(com)); })
      .map(v => { const tl = SECTIONS.typeDevis(v, slug => c.bySlug.get(slug), c.lieux); const t = totaux(v);
        return { id: v.id, numero: v.numero || '', client: v.clientNom || dem.get(v.demandeId)?.contact?.nom || '', clientId: v.clientId || '', signeLe: signeLeDevis(v), evenement: v.evenement?.date || '', type: v.evenement?.type || '', commercial: comDe(v), tl, primeCents: bareme[tl] || 0, ttcCents: t.ttcCents, htCents: t.htCents }; })
      .sort((a, b) => String(a.signeLe).localeCompare(String(b.signeLe)));
    const nb = k => L.filter(x => x.tl === k).length;
    res.set('Cache-Control', 'no-store').json({ du, au, com, commerciaux: noms, bareme, lignes: L,
      totaux: { T: nb('T'), L: nb('L'), TL: nb('TL'), sans: nb(''), primeCents: L.reduce((t, x) => t + x.primeCents, 0), ttcCents: L.reduce((t, x) => t + x.ttcCents, 0) } });
  }));
  A.put('/actions/estimation-com/bareme', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const b = req.body || {}, out = {};
    for (const k of Object.keys(PRIMES_TL)) { const v = Math.round(+String(b[k] ?? '').replace(',', '.') * 100); if (!Number.isFinite(v) || v < 0 || v > 1e7) return res.status(400).json({ error: 'Montant non valable.' }); out[k] = v; }
    await store.set('_remuneration/primesTL', { ...out, majLe: new Date().toISOString(), majPar: req.ctx.name || req.ctx.email });
    audit(req.ctx, 'modification', '_remuneration/primesTL', 'Barème des primes T / L');
    res.json({ ok: true, bareme: out });
  }));
  /* Rémunération par action (Jean-Luc, 2026-11-27) : barème € par action + gains de chacun sur la période, d'après le journal */
  A.get('/actions/remuneration', wrap(async (req, res) => {
    const jourOk = j => /^\d{4}-\d{2}-\d{2}$/.test(j || '');
    let du = jourOk(req.query.du) ? req.query.du : '', au = jourOk(req.query.au) ? req.query.au : '';
    if (du && au && du > au) [du, au] = [au, du];
    const bar = (await store.get('_remuneration/bareme')) || {};
    const cents = REM.nettoyerBareme(Object.fromEntries(Object.entries(bar.montants || {}).map(([k, c]) => [k, (+c || 0) / 100])));
    const users = (await store.list('_users')).filter(u => u.data);
    const comptes = new Map(users.map(u => [u.id, u.data.name || u.data.email || '']));
    const parNom = new Map(users.map(u => [nomCle(u.data.name), u.id]));
    const signes = [];
    for (const { id, data: d } of await store.list('devis')) {
      if (!d || d.statut !== 'accepte' || !d.signature?.at) continue;
      const uid = parNom.get(nomCle(d.commercial)); if (!uid) continue;
      signes.push({ uid, at: d.signature.at, resume: `${d.numero || id}${d.clientNom ? ' · ' + d.clientNom : ''}` });
    }
    const rows = (await store.list('_audit')).map(d => d.data).filter(Boolean).sort((a, b) => a.n - b.n);
    const personnes = REM.calculer({ rows, signes, cents, comptes, jourDe: jourParis, dansJour: j => (!du || j >= du) && (!au || j <= au) });
    res.json({ du, au, actions: REM.ACTIONS.map(a => ({ k: a.k, groupe: a.groupe, nom: a.nom, unique: !!a.unique, cents: cents[a.k] })), personnes, majLe: bar.majLe || '', majPar: bar.majPar || '', modifiable: !!req.ctx.droits?.admin });
  }));
  A.put('/actions/remuneration/bareme', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const montants = REM.nettoyerBareme(req.body?.montants || {});
    await store.set('_remuneration/bareme', { montants, majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
    const nb = Object.values(montants).filter(Boolean).length;
    audit(req.ctx, 'barème de rémunération modifié', '_remuneration/bareme', `${nb} action${nb > 1 ? 's' : ''} rémunérée${nb > 1 ? 's' : ''}`);
    res.json({ ok: true, montants });
  }));
  /* signe de vie envoyé par la page du back-office tant que la personne s'en sert */
  A.post('/actions/presence', sameSite, wrap(async (req, res) => { await presence(req.ctx, Date.now(), req.ctx.stockSeul ? 'stocks' : String(req.query.z || '')); res.json({ ok: true }); }));
  A.get('/actions/envois', wrap(async (req, res) => res.json({ live: brevo.live, envois: (await store.list('_outbox')).map(d => d.data).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100) })));

  /* photos et vidéos : envoyées depuis le back-office, rangées hors du dossier de l'application */
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 150 * 1024 * 1024 } });
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v', 'video/webm': 'webm', 'application/pdf': 'pdf' };
  A.post('/actions/upload', sameSite, (req, res, next) => upload.single('fichier')(req, res, err => err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (150 Mo maximum).' : 'Envoi impossible.' }) : next()), wrap(async (req, res) => {
    const f = req.file; if (!f) return res.status(400).json({ error: 'Aucun fichier.' });
    const ext = EXT[f.mimetype]; if (!ext) return res.status(415).json({ error: 'Format non pris en charge (JPG, PNG, WebP, MP4, MOV, PDF).' });
    const nom = slugify(path.parse(f.originalname || 'photo').name).slice(0, 40) + '-' + rid(5).toLowerCase().replace(/[^a-z0-9]/g, '') + '.' + ext;
    /* place libre vérifiée avant d'écrire : un envoi ne doit jamais prendre la place dont la base a besoin (2026-12-10) */
    const pl = DISQUE.place(uploadDir);
    if (pl && pl.libre < f.size + DISQUE.MARGE_ENVOI) { alerteDisquePlein(); return res.status(507).json({ error: DISQUE.MSG_PLEIN, disquePlein: true }); }
    try { fs.writeFileSync(path.join(uploadDir, nom), f.buffer); } catch (e) { try { fs.unlinkSync(path.join(uploadDir, nom)); } catch { /* */ } throw e; }
    await store.set('_assets/' + nom.replace(/\./g, '_'), { nom, type: f.mimetype, octets: f.size, at: new Date().toISOString(), par: req.ctx.name });
    audit(req.ctx, 'fichier envoyé', '/media/' + nom);
    res.json({ ok: true, url: '/media/' + nom });
  }));
  /* Outils › Espace disque (2026-12-10) : ce qui occupe le volume du serveur et nettoyage sans perte */
  const dossiersDisque = () => {
    const racine = path.dirname(uploadDir), prive = path.resolve(env.PRIVATE_DIR || path.join(racine, 'prive'));
    return { racine, uploadDir, boiteDir: path.join(prive, 'boite'), tarifsDir: path.join(prive, 'tarifs'), dbDir: path.dirname(path.resolve(env.DB_FILE || path.join(ROOT, 'var', 'db.json'))) };
  };
  const codeDisque = () => ['server/views.js', 'server/cartes.js', 'public/css/site.css', 'public/js/site.js'].map(f => path.join(ROOT, f));
  A.get('/actions/disque', peut('admin'), wrap(async (req, res) => {
    const e = await DISQUE.etat({ store, dirs: dossiersDisque(), codeFiles: codeDisque() }); delete e._jetables;
    res.json({ ...e, baseErreur: store.erreur || null });
  }));
  A.post('/actions/disque/nettoyer', sameSite, peut('admin'), wrap(async (req, res) => {
    const r = await DISQUE.nettoyer({ store, dirs: dossiersDisque(), codeFiles: codeDisque() });
    audit(req.ctx, 'espace disque nettoyé', '', `${r.n} fichier(s), ${DISQUE.taille(r.octets)} libérés`);
    res.json({ ok: true, ...r, place: DISQUE.alerte(DISQUE.place(uploadDir)) });
  }));
  A.get('/actions/disque/alerte', (req, res) => { const a = DISQUE.alerte(DISQUE.place(uploadDir)); res.json(a && (a.juste || store.erreur) ? { ...a, baseErreur: !!store.erreur } : { ok: true }); });
  A.get('/actions/bandeaux-defaut', (req, res) => res.json(views.BANDEAUX_DEFAUT));
  /* vidéos d'origine des vignettes de l'accueil (posées dans le code) : montrées au back-office quand aucune vidéo n'a été envoyée */
  A.get('/actions/videos-accueil', (req, res) => res.json(Object.fromEntries(Object.entries(views.VIDEOS_ACCUEIL).filter(([, n]) => fs.existsSync(path.join(ROOT, 'public', 'site', 'v', 'accueil', n + '.mp4'))).map(([k, n]) => [k, `/site/v/accueil/${n}.mp4`]))));
  A.get('/actions/medias', wrap(async (req, res) => {
    const envoyes = (await store.list('_assets')).map(d => ({ url: '/media/' + d.data.nom, type: d.data.type, at: d.data.at, ...(d.data.infos ? { infos: d.data.infos, client: d.data.prestation?.client || '', ville: [d.data.prestation?.cp, d.data.prestation?.ville].filter(Boolean).join(' ') } : {}) }));
    const site = [];
    const walk = (dir, base) => { try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, base + '/' + e.name); else if (/\.(webp|jpe?g|png|mp4)$/i.test(e.name)) site.push({ url: base + '/' + e.name, type: /mp4$/i.test(e.name) ? 'video/mp4' : 'image' }); } } catch { /* */ } };
    walk(path.join(PUBLIC, 'site'), '/site');
    const M = await mediasReg(), cache = new Set(M.caches), noms = M.noms;
    const avecNom = x => ({ ...x, nom: noms[x.url] || '' });
    res.json({ envoyes: envoyes.filter(x => !cache.has(x.url)).sort((a, b) => b.at.localeCompare(a.at)).map(avecNom), site: site.filter(x => !cache.has(x.url)).map(avecNom) });
  }));
  /* Médiathèque (Jean-Luc, 2026-11-27) : nommer une image (recherche + texte alternatif pour Google) et supprimer des images */
  const mediasReg = async () => { const d = await store.get('site/medias') || {}; return { noms: d.noms || {}, caches: d.caches || [] }; };
  const mediaOk = u => typeof u === 'string' && /^\/(media|site)\/[^?#<>"]+$/.test(u) && !u.includes('..');
  A.put('/actions/media-nom', sameSite, json, peut('site'), wrap(async (req, res) => {
    const url = req.body?.url, nom = String(req.body?.nom || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!mediaOk(url)) return res.status(400).json({ error: 'Image inconnue.' });
    const M = await mediasReg(); if (nom) M.noms[url] = nom; else delete M.noms[url];
    await store.set('site/medias', M); cat.invalidate(); audit(req.ctx, 'image nommée', url + (nom ? ' → ' + nom : ' (nom retiré)'));
    res.json({ ok: true, nom });
  }));
  /* où une image est encore utilisée : fiches, rubriques, lieux, pages, reportages, réglages du site, et le code du site */
  const usagesMedias = async urls => {
    const [rub, prod, lieux, pages, blog, reg] = await Promise.all([store.list('rubriques'), store.list('produits'), store.list('lieux'), store.list('pages'), store.list('blog'), store.get('site/reglages')]);
    const sources = [
      ...prod.map(d => ['Fiche « ' + (d.data?.titre || d.id) + ' »', d.data]),
      ...rub.map(d => ['Rubrique « ' + (d.data?.titre || d.data?.nom || d.id) + ' »', d.data]),
      ...lieux.map(d => ['Lieu « ' + (d.data?.nom || d.data?.titre || d.id) + ' »', d.data]),
      ...pages.map(d => ['Page ' + (d.data?.url || d.id), d.data]),
      ...blog.map(d => ['Reportage « ' + (d.data?.titre || d.id) + ' »', d.data]),
      ['Photos & textes du site (bandeaux, accueil…)', reg],
    ].map(([lib, o]) => [lib, JSON.stringify(o || '')]);
    for (const f of ['server/views.js', 'server/cartes.js', 'public/css/site.css', 'public/js/site.js']) { try { sources.push(['Mise en page du site', fs.readFileSync(path.join(ROOT, f), 'utf8')]); } catch { /* */ } }
    const out = {};
    for (const u of urls) {
      const re = new RegExp(u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w.-])');
      out[u] = [...new Set(sources.filter(([, t]) => re.test(t)).map(([lib]) => lib))];
    }
    return out;
  };
  A.post('/actions/medias/usages', sameSite, json, peut('site'), wrap(async (req, res) => {
    const urls = (Array.isArray(req.body?.urls) ? req.body.urls : []).filter(mediaOk).slice(0, 500);
    res.json({ usages: await usagesMedias(urls) });
  }));
  A.post('/actions/medias/supprimer', sameSite, json, peut('site'), wrap(async (req, res) => {
    const urls = [...new Set((Array.isArray(req.body?.urls) ? req.body.urls : []).filter(mediaOk))].slice(0, 500);
    if (!urls.length) return res.status(400).json({ error: 'Aucune image choisie.' });
    const M = await mediasReg(); let n = 0;
    for (const u of urls) {
      if (u.startsWith('/media/')) {
        const nom = path.basename(decodeURIComponent(u.slice(7)));
        try { fs.unlinkSync(path.join(uploadDir, nom)); } catch { /* déjà absent */ }
        await store.delete('_assets/' + nom.replace(/\./g, '_'));
      } else if (!M.caches.includes(u)) M.caches.push(u); /* photos reprises du brouillon : retirées de la médiathèque */
      delete M.noms[u]; n++;
    }
    await store.set('site/medias', M); cat.invalidate(); audit(req.ctx, 'images supprimées de la médiathèque', n + ' : ' + urls.slice(0, 5).join(', ') + (urls.length > 5 ? '…' : ''));
    res.json({ ok: true, n });
  }));
  A.post('/actions/reimporter', sameSite, peut('admin'), wrap(async (req, res) => {
    const r = await seed(store, { force: true, log }); await importerAvisAncienSite(store, { log }); await initSousRubriques(store, { log });
    cat.invalidate(); audit(req.ctx, 'catalogue réimporté depuis le brouillon', '');
    res.json({ ok: true, ...r });
  }));
  /* ---------- Prépa de commande (Jean-Luc, 2026-11-27) : bon de préparation pour la cuisine, depuis un devis signé / une facture ----------
     Collection `prepas` (id = id du devis). Jamais de prix. Lien sans connexion /preparation/:token pour la personne qui prépare. */
  const PREP = require('./prepa'), ECH = require('./echeances');
  const txt = (v, n = 3000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
  const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  async function contextePrepa(devisId) {
    const d = await store.get('devis/' + devisId);
    if (!d) return null;
    const [cl, dem, fa, c] = await Promise.all([d.clientId ? store.get('clients/' + d.clientId) : null, d.demandeId ? store.get('demandes/' + d.demandeId) : null, store.list('factures'), cat.get()]);
    const facture = fa.map(x => x.data).filter(f => f && f.devisId === d.id && f.type !== 'avoir' && !f.annuleeParAvoir).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null;
    return { devis: { ...d, id: d.id || devisId }, client: cl, demande: dem, facture, bySlug: c.bySlug, produits: c.produits, R: c.reglages || {} };
  }
  /* noms proposés dans les listes déroulantes : comptes de l'équipe + prestataires (fiches « Prestataire » des contacts) */
  async function personnesPrepa() {
    const [us, cls] = await Promise.all([store.list('_users'), store.list('clients')]);
    const eq = us.filter(u => !u.data.disabled).map(u => { const p = partiesNom(u.data); return { nom: [p.prenom, p.nomFamille].filter(Boolean).join(' ') || u.data.name || u.data.email, tel: u.data.portable || '', email: u.data.email || '', groupe: 'Équipe Magnolia' }; });
    const pr = cls.map(x => x.data).filter(c => c && !c.supprime && (c.genre === 'prestataire' || (c.genre !== 'client' && (c.metiers || []).length))).map(c => ({ nom: c.nom || '', tel: c.tel || '', email: c.email || '', groupe: 'Prestataires', metiers: (c.metiers || []).slice(0, 4) }));
    return [...eq, ...pr].filter(p => p.nom).sort((a, b) => a.groupe.localeCompare(b.groupe) || a.nom.localeCompare(b.nom, 'fr'));
  }
  /* recherche d'une personne dans TOUTE la base (Jean-Luc, 2026-12-01) : équipe, personnes à prévenir, livreurs, prestataires, puis tous les contacts.
     Tous les mots tapés, sans accents ni majuscules, dans n'importe quel ordre (« jean luc », « bernard jean-luc », « jeanluc ») */
  const motsRech = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9@.]+/g, ' ').trim().split(' ').filter(Boolean);
  const correspond = (mots, texte) => { const m = motsRech(texte), colle = m.join(''); return mots.every(w => m.some(x => x.startsWith(w))) || (mots.length && colle.includes(mots.join(''))); };
  async function chercherPersonnes(q, max = 20) {
    const mots = motsRech(q); if (!mots.length) return [];
    const out = [], vus = new Set();
    const pousse = (p, rang) => { const k = motsRech(p.nom).join(' ') + '|' + String(p.tel || '').replace(/\D/g, '').slice(-9); if (!p.nom || vus.has(k)) return; vus.add(k); out.push({ ...p, rang }); };
    const [base, R, livr] = await Promise.all([personnesPrepa(), cat.get().then(c => c.reglages || {}), plLivreurs().catch(() => [])]);
    for (const p of base) if (p.groupe === 'Équipe Magnolia' && correspond(mots, p.nom)) pousse(p, 0);
    for (const p of (R.alertes?.personnes || [])) if (p?.nom && correspond(mots, p.nom)) pousse({ nom: nomPropre(p.nom), tel: p.tel || '', email: p.email || '', groupe: 'Équipe Magnolia' }, 0);
    for (const p of livr) if (p?.nom && correspond(mots, p.nom)) pousse({ nom: nomPropre(p.nom), tel: p.tel || '', email: p.email || '', groupe: 'Livreur' }, 1);
    for (const p of base) if (p.groupe !== 'Équipe Magnolia' && correspond(mots, [p.nom, ...(p.metiers || [])].join(' '))) pousse(p, correspond(mots, p.nom) ? 1 : 3);
    const { items } = await annuaireServeur();
    for (const a of items) {
      const c = a.c; if (!c || c.supprime || !c.nom) continue;
      const surNom = correspond(mots, c.nom);
      if (!surNom && !correspond(mots, [c.nom, c.societe, c.fonction, c.email, ...(c.metiers || [])].join(' '))) continue;
      const presta = c.genre === 'prestataire' || (c.genre !== 'client' && (c.metiers || []).length);
      pousse({ nom: c.nom, tel: c.tel || '', email: c.email || '', groupe: presta ? 'Prestataires' : 'Contacts', metiers: (c.metiers || []).slice(0, 4), societe: c.societe || '', id: a.id }, (surNom ? 2 : 4) + (presta ? 0 : 0.5));
      if (out.length > 400) break;
    }
    /* d'abord les noms où chaque mot tapé est un mot entier (« jean luc » → Jean-Luc avant Jean LUCIANI) */
    const entier = p => { const m = motsRech(p.nom); return mots.every(w => m.includes(w)) ? 0 : 1; };
    return out.sort((x, y) => entier(x) - entier(y) || x.rang - y.rang || String(x.nom).localeCompare(String(y.nom), 'fr')).slice(0, max).map(({ rang, ...p }) => p);
  }
  A.get('/personnes-recherche', wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ personnes: await chercherPersonnes(String(req.query.q || '').slice(0, 80), Math.min(40, +req.query.max || 20)) });
  }));
  /* ---------- Plateaux repas : alerte « commande validée » (Jean-Luc, 2026-12-01) : CRM › Plateaux repas (server/plateaux-commandes.js) ---------- */
  const PCMD = require('./plateaux-commandes');
  const SPL = require('./stock-plateaux'); /* stock des plateaux (Jean-Luc, 2026-12-05) */
  SPL.initDebut(store).catch(e => log.error?.('[stock plateaux]', e));
  const pcReglages = async () => (await store.get('plateauxAlertes/reglages')) || { actif: true, personnes: [] };
  const pcPlateauxCatalogue = c => c.produits.filter(p => PCMD.estPlateau(p) && p.statut !== 'masque' && !(p.moisPlateau || []).includes('aucun') /* retirés du site */).sort((a, b) => String(a.titre).localeCompare(String(b.titre), 'fr'));
  /* début de la fonction : les devis signés avant ne déclenchent rien */
  const pcDebut = async () => { let m = await store.get('_migr/plateauxAlertesDebut'); if (!m) { m = { at: new Date().toISOString() }; await store.set('_migr/plateauxAlertesDebut', m); } return m.at; };
  await pcDebut();
  const pcLien = (token, contenu) => `${SITE}/plateaux-commande/${token}${contenu && contenu !== 'tout' ? '?v=' + contenu : ''}`;
  async function pcCommande(devisId) {
    const x = await contextePrepa(devisId);
    if (!x || !PCMD.estCommandePlateaux(x.devis, x.bySlug)) return null;
    const ent = x.client?.entrepriseId ? await store.get('entreprises/' + x.client.entrepriseId).catch(() => null) : null;
    const cmd = PCMD.commandeDepuis({ ...x, entreprise: ent, menuJour: await pdjMenuCommande(x.devis) });
    return { cmd: { ...cmd, clientId: x.devis.clientId || '', ...(await pcPaiement(x.devis, x.client, cmd)) }, R: x.R, devis: x.devis };
  }
  /* paiement d'une commande de plateaux (Jean-Luc, 2026-12-02) : payée (règlements des factures du devis), client « en compte »
     (paie sur facture), espèces à encaisser à la livraison, ou NON PAYÉE → à encaisser avant de livrer */
  async function pcPaiement(devis, client, cmd) {
    const fs0 = (await store.list('factures')).map(x => x.data).filter(f => f && f.devisId === devis.id && f.type !== 'avoir' && !f.annuleeParAvoir);
    const regleCents = fs0.reduce((t, f) => t + FAC.etat(f).regleCents, 0), resteCents = Math.max(0, cmd.ttcCents - regleCents);
    const factures = fs0.map(f => ({ id: f.id, numero: f.numero, envoyeeLe: f.envoyeeLe || '', payee: FAC.etat(f).payee }));
    const paye = !!(devis.regle || devis.commandeDirecte?.payeLe) || (cmd.ttcCents > 0 && resteCents === 0) || fs0.some(f => FAC.etat(f).payee && f.type !== 'acompte');
    const enCompte = !!client?.enCompte, cp = enCompte && !paye ? await compteClient(devis.clientId) : null;
    /* « 🧾 Paiement après la livraison » (Jean-Luc, 2026-12-03) : client qui règle après coup (virement, chèque…), sans être en compte → on livre, la facture suit */
    const etatPaiement = paye ? 'paye' : enCompte && !cp.bloque ? 'compte' : devis.payeApres ? 'apres' : cmd.encaisserCents > 0 ? 'especes' : 'nonpaye';
    return { paye, enCompte, compteBloque: cp?.bloque ? cp.raison : '', etatPaiement, payeApres: devis.payeApres || null, regleCents, resteCents: paye ? 0 : resteCents, factures };
  }
  /* ---------- plateau du jour (Jean-Luc, 2026-12-01) : composition par date de livraison (server/plateau-du-jour.js) ----------
     La commande garde la composition de sa date, figée dès qu'elle est validée (plateauxCommandes/<devisId>.menuJour). */
  async function pdjMenuCommande(devis) {
    if (!(devis.lignes || []).some(l => l.produit === PDJM.DU_JOUR_SLUG)) return null;
    const date = devis.evenement?.date || '';
    const f = await store.get('plateauxCommandes/' + devis.id);
    if (f?.menuJour && f.menuJour.date === date) return { ...f.menuJour, fige: true };
    const m = PDJM.menuPour(pdjDoc, date);
    if (devis.statut === 'accepte') { const fiche = await pcFiche(devis.id); await store.set('plateauxCommandes/' + devis.id, { ...fiche, menuJour: { ...m, figeLe: new Date().toISOString() } }); return { ...m, fige: true }; }
    return m;
  }
  const PDJM = require('./plateau-du-jour');
  let pdjDoc = await PDJM.lire(store);
  /* catalogue du site : le plateau du jour montre la composition du jour (et ce qui change les jours suivants) */
  const pdjMemo = new WeakMap();
  function pdjCatalogue(c) {
    const p = c.bySlug?.get(PDJM.DU_JOUR_SLUG);
    if (!p) return c;
    const auj = aujourdhui(), cle = auj + JSON.stringify(pdjDoc), m0 = pdjMemo.get(c);
    if (m0?.cle === cle) return m0.c;
    const q = PDJM.appliquer(p, PDJM.menuPour(pdjDoc, auj), PDJM.prochains(pdjDoc));
    const bySlug = new Map(c.bySlug); bySlug.set(q.slug, q);
    const byRub = c.byRub ? new Map([...c.byRub].map(([k, L]) => [k, L.map(x => x === p ? q : x)])) : c.byRub;
    const c2 = { ...c, bySlug, byRub, produits: c.produits.map(x => x === p ? q : x) };
    pdjMemo.set(c, { cle, c: c2 });
    return c2;
  }
  app.locals.pdjCatalogue = pdjCatalogue;
  async function pcFiche(devisId) {
    const f = (await store.get('plateauxCommandes/' + devisId)) || { devisId, token: rid(24), envois: [], creeLe: new Date().toISOString() };
    if (!f.token) f.token = rid(24);
    return f;
  }
  /* envoie la commande aux personnes choisies ; rend la liste des envois */
  async function pcEnvoyer(cmd, { R, fiche = null, personnes = null, par = 'automatique' } = {}) {
    const reg = await pcReglages();
    const P = (personnes || reg.personnes).filter(p => p.actif !== false);
    const out = [];
    for (const p of P) {
      const c = PCMD.pourPersonne(cmd, p);
      if (!c.plateaux.length) continue; /* aucun de « ses » plateaux dans cette commande */
      const lien = fiche ? pcLien(fiche.token, p.contenu) : '';
      if (p.canaux.includes('sms') && p.tel) {
        const r = await brevo.sendSms({ to: p.tel, content: PCMD.sms(c, p.contenu, lien) }).catch(e => ({ error: e.message }));
        out.push({ at: new Date().toISOString(), nom: p.nom, canal: 'sms', a: p.tel, contenu: p.contenu, ok: !r?.error && !r?.skipped, erreur: r?.error || r?.skipped || '', par });
      }
      if (p.canaux.includes('email') && isEmail(p.email)) {
        const r = await brevo.sendEmail({ signature: false, to: p.email, name: p.nom, replyTo: R?.email, subject: PCMD.sujet(c, p.contenu), html: PCMD.emailHtml(c, p.contenu, lien), text: PCMD.smsTexte(c, p.contenu, lien) }).catch(e => ({ error: e.message }));
        out.push({ at: new Date().toISOString(), nom: p.nom, canal: 'email', a: p.email, contenu: p.contenu, ok: !r?.error, erreur: r?.error || '', par });
      }
    }
    return out;
  }
  /* commande validée : une seule alerte par devis (sauf « Renvoyer ») */
  const pcEnCours = new Set(); /* évite deux envois si la signature et le tour régulier arrivent en même temps */
  async function alerterPlateaux(devisId, o = {}) {
    /* commande validée : ses plateaux sortent du stock (une seule fois, server/stock-plateaux.js) */
    await SPL.decompter(store, devisId, cat).catch(e => log.error?.('[stock plateaux]', e));
    if (pcEnCours.has(devisId)) return null;
    pcEnCours.add(devisId);
    try { return await alerterPlateaux0(devisId, o); } finally { pcEnCours.delete(devisId); }
  }
  async function alerterPlateaux0(devisId, { force = false, par = 'automatique' } = {}) {
    const reg = await pcReglages();
    if (!force && reg.actif === false) return null;
    const x = await pcCommande(devisId);
    if (!x || (!force && (x.devis.statut !== 'accepte' || FAC.estRepris(x.devis)))) return null;
    const fiche = await pcFiche(devisId);
    if (fiche.alerteLe && !force) return null;
    const envois = await pcEnvoyer(x.cmd, { R: x.R, fiche, par });
    await store.set('plateauxCommandes/' + devisId, { ...fiche, alerteLe: new Date().toISOString(), envois: [...(fiche.envois || []), ...envois].slice(-200) });
    if (envois.length) log.log?.(`[plateaux repas] ${x.devis.numero} : ${envois.length} message(s)`);
    return envois;
  }
  app.locals.alerterPlateaux = alerterPlateaux;
  /* ---------- capacité de production par jour (Jean-Luc, 2026-12-01) ----------
     Réglages `plateauxCapacite/reglages` : { actif, max (plateaux par jour), fermes: ['AAAA-MM-JJ'] }.
     Compte les plateaux des commandes validées (devis « accepte ») à livrer ce jour-là ; au-delà, le site refuse la commande. */
  /* + capacité PAR PLATEAU (Jean-Luc, 2026-12-02) : parPlateau { slug: max par jour } ; une fois atteinte, ce plateau n'est plus proposé ce jour-là */
  async function pcCapacite() { const c = { actif: false, max: 50, fermes: [], parPlateau: {}, ...((await store.get('plateauxCapacite/reglages')) || {}) }; c.parPlateau ||= {}; return c; }
  async function pcParJourPlateau() {
    const c = await cat.get(), m = new Map();
    for (const { data: d } of await store.list('devis')) {
      if (!d || d.statut !== 'accepte' || !d.evenement?.date || d.plateauxArchive || d.plateauxSupprime) continue;
      for (const l of d.lignes || []) {
        if (!PCMD.estPlateau(c.bySlug.get(l.produit))) continue;
        const n = Number(l.qte) || 0; if (!n) continue;
        if (!m.has(d.evenement.date)) m.set(d.evenement.date, {});
        const j = m.get(d.evenement.date); j[l.produit] = (j[l.produit] || 0) + n;
      }
    }
    return m;
  }
  async function pcParJour() { const m = new Map(); for (const [d, j] of await pcParJourPlateau()) m.set(d, Object.values(j).reduce((t, n) => t + n, 0)); return m; }
  async function pcDisponibilite(date, nb = 0, lignes = []) {
    const cap = await pcCapacite();
    const jour = dateFr(date, { weekday: 'long', day: 'numeric', month: 'long' });
    /* pas de livraison le dimanche ; le samedi, seulement les plateaux du monde (Jean-Luc, 2026-12-02) */
    { const c = await cat.get(), regle = CMDP.regleJour(date, lignes.map(l => c.bySlug.get(l.slug)).filter(p => PCMD.estPlateau(p) || CMDP.coffretAvecPlateaux(p)), p => PCMD.nomPlateau(p.titre)); if (regle) return { ok: false, restants: 0, jour: true, message: regle }; }
    /* plateaux complets ce jour-là (limite par plateau) */
    let completsJour = [];
    const lim = Object.entries(cap.parPlateau || {}).filter(([, m]) => m > 0);
    if (lim.length && !(cap.fermes || []).includes(date)) {
      const c = await cat.get(), deja = (await pcParJourPlateau()).get(date) || {};
      const nom = slug => PCMD.nomPlateau(c.bySlug.get(slug)?.titre || slug);
      completsJour = lim.filter(([sl, m]) => (deja[sl] || 0) >= m).map(([sl]) => sl);
      const voulu = {}; for (const l of lignes) voulu[l.slug] = (voulu[l.slug] || 0) + l.qte;
      for (const [sl, q] of Object.entries(voulu)) {
        const m = cap.parPlateau[sl]; if (!(m > 0) || !q) continue;
        const reste = Math.max(0, m - (deja[sl] || 0));
        if (reste <= 0) return { ok: false, restants: 0, complets: completsJour, plateau: sl, message: `Le ${nom(sl)} n’est plus disponible pour le ${jour} : nous avons atteint notre capacité de production pour ce plateau. Choisissez un autre plateau ou une autre date de livraison.` };
        if (q > reste) return { ok: false, restants: reste, complets: completsJour, plateau: sl, message: `Il ne nous reste que ${reste} ${nom(sl)} pour le ${jour} : nous ne pouvons pas en préparer ${q}. Réduisez la quantité, choisissez un autre plateau ou une autre date de livraison.` };
      }
    }
    const complet = `Nous sommes complets pour le ${jour} : nous ne pouvons plus prendre de commande de plateaux repas pour ce jour-là. Merci de choisir une autre date de livraison.`;
    if ((cap.fermes || []).includes(date)) return { ok: false, ferme: true, restants: 0, message: complet };
    if (!cap.actif || !(cap.max > 0)) return { ok: true, restants: null, complets: completsJour };
    const deja = (await pcParJour()).get(date) || 0, restants = Math.max(0, cap.max - deja);
    if (restants <= 0) return { ok: false, restants: 0, message: complet };
    if (nb > restants) return { ok: false, restants, message: `Il ne nous reste que ${restants} plateau${restants > 1 ? 'x' : ''} disponible${restants > 1 ? 's' : ''} pour le ${jour} : nous ne pouvons pas préparer vos ${nb} plateaux ce jour-là. Merci de choisir une autre date de livraison, ou de réduire votre commande.` };
    return { ok: true, restants, complets: completsJour };
  }
  /* pour le site : jours complets (60 prochains jours) et disponibilité d'une date */
  app.get('/api/plateaux/disponibilite', wrap(async (req, res) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : '';
    const nb = Math.min(10000, Math.max(0, parseInt(req.query.nb, 10) || 0));
    const lignes = String(req.query.pl || '').split(',').slice(0, 40).map(x => { const [slug, q] = x.split(':'); return { slug: String(slug || '').slice(0, 120), qte: Math.max(0, Math.min(10000, +q || 0)) }; }).filter(l => l.slug);
    res.set('Cache-Control', 'no-store').json(date ? { ...(await pcDisponibilite(date, nb, lignes)), menuJour: PDJM.menuPour(pdjDoc, date) } : { ok: true });
  }));
  /* plateaux affichés ou en rupture de stock (Jean-Luc, 2026-12-01) : un clic retire le plateau du site et des commandes */
  A.put('/plateaux/vitrine/:slug', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const c = await cat.get(), p = c.bySlug.get(String(req.params.slug));
    if (!p || !PCMD.estPlateau(p)) return res.status(404).json({ error: 'Plateau introuvable.' });
    const id = (await store.list('produits')).find(d => (d.data?.slug || d.id) === p.slug)?.id || p.slug, f = await store.get('produits/' + id);
    if (!f) return res.status(404).json({ error: 'Plateau introuvable.' });
    const rupture = req.body?.affiche === false;
    /* plateau masqué (ex. gamme resserrée du 2026-12-03) recoché : remis en ligne, sans renvoi de son adresse (Jean-Luc, 2026-12-03) */
    const n = { ...f, rupture, updatedAt: new Date().toISOString() };
    if (!rupture && n.statut === 'masque') { n.statut = 'visible'; delete n.redirigeVers; delete n.avantGamme8; }
    await store.set('produits/' + id, n);
    cat.invalidate(); audit(req.ctx, 'plateaux repas : ' + (rupture ? 'retiré (rupture)' : 'remis en vente'), 'produits/' + id, PCMD.nomPlateau(p.titre));
    res.json({ ok: true, slug: p.slug, rupture });
  }));
  /* gestion des plateaux depuis Plateaux repas (Jean-Luc, 2026-12-03) : remettre sur le site un plateau masqué, le masquer,
     et changer ses étiquettes Halal / Casher / Végétarien / Végan sans ouvrir la fiche */
  A.put('/plateaux/gestion/:slug', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const c = await cat.get(), p = c.bySlug.get(String(req.params.slug));
    if (!p || !(PCMD.estPlateau(p) || CMDP.estCoffret(p))) return res.status(404).json({ error: 'Plateau introuvable.' });
    const id = (await store.list('produits')).find(d => (d.data?.slug || d.id) === p.slug)?.id || p.slug, f = await store.get('produits/' + id);
    if (!f) return res.status(404).json({ error: 'Plateau introuvable.' });
    const b = req.body || {}, n = { ...f }, quoi = [];
    /* coffret : proposé ou non avec les plateaux repas, sans toucher à la rubrique Coffrets & plateaux ni aux devis */
    if (typeof b.avecPlateaux === 'boolean' && CMDP.estCoffret(p)) { n.horsPlateaux = !b.avecPlateaux; quoi.push(b.avecPlateaux ? 'proposé avec les plateaux repas' : 'retiré de la page Plateaux repas'); }
    if (typeof b.halal === 'boolean') { n.halal = b.halal; quoi.push('halal ' + (b.halal ? 'oui' : 'non')); }
    if (typeof b.casher === 'boolean') { n.casher = b.casher; quoi.push('casher ' + (b.casher ? 'oui' : 'non')); }
    if (typeof b.regime === 'string' && ['', 'vegetarien', 'vegan'].includes(b.regime)) { n.regime = b.regime; quoi.push('régime ' + (b.regime || 'aucun')); }
    if (typeof b.afficher === 'boolean') {
      if (b.afficher) { n.statut = 'visible'; n.rupture = false; n.moisPlateau = (f.moisPlateau || []).filter(m => m !== 'aucun'); delete n.redirigeVers; delete n.avantGamme8; if (CMDP.estCoffret(p)) n.horsPlateaux = false; quoi.push('remis sur le site'); }
      else { n.statut = 'masque'; quoi.push('masqué'); }
    }
    if (!quoi.length) return res.status(400).json({ error: 'Rien à changer.' });
    n.updatedAt = new Date().toISOString();
    await store.set('produits/' + id, n);
    cat.invalidate(); audit(req.ctx, 'plateaux repas : ' + quoi.join(', '), 'produits/' + id, PCMD.nomPlateau(p.titre));
    res.json({ ok: true, slug: p.slug });
  }));
  /* stock des plateaux (Jean-Luc, 2026-12-05) : nombre en stock et compteur affiché ou non, depuis Plateaux repas › Gestion des plateaux */
  A.put('/plateaux/stock/:slug', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const c = await cat.get(), p = c.bySlug.get(String(req.params.slug));
    if (!p || !PCMD.estPlateau(p)) return res.status(404).json({ error: 'Plateau introuvable.' });
    const id = (await store.list('produits')).find(d => (d.data?.slug || d.id) === p.slug)?.id || p.slug, f = await store.get('produits/' + id);
    if (!f) return res.status(404).json({ error: 'Plateau introuvable.' });
    const b = req.body || {}, n = { ...f }, quoi = [];
    if ('stock' in b) { n.stock = SPL.normStock(b.stock); n.stockMajLe = new Date().toISOString(); quoi.push(n.stock == null ? 'stock effacé' : 'stock ' + n.stock); }
    if (typeof b.compteur === 'boolean') { n.stockCompteur = b.compteur; quoi.push('compteur ' + (b.compteur ? 'affiché' : 'caché')); }
    if (!quoi.length) return res.status(400).json({ error: 'Rien à changer.' });
    n.updatedAt = new Date().toISOString();
    await store.set('produits/' + id, n);
    cat.invalidate(); audit(req.ctx, 'plateaux repas : ' + quoi.join(', '), 'produits/' + id, PCMD.nomPlateau(p.titre));
    res.json({ ok: true, slug: p.slug, stock: n.stock ?? null, compteur: n.stockCompteur !== false });
  }));
  /* option générale : un plateau sans stock renseigné n'est pas affiché sur le site */
  A.put('/plateaux/sans-stock', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const actif = req.body?.actif === true, before = (await store.get('site/reglages')) || {};
    await store.set('site/reglages', { ...before, plateauxSansStockMasques: actif, updatedAt: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'plateaux repas : plateaux sans stock ' + (actif ? 'masqués du site' : 'affichés'), 'site/reglages');
    res.json({ ok: true, actif });
  }));
  /* paiement en espèces à la livraison proposé ou non sur le site (Jean-Luc, 2026-12-01) */
  A.put('/plateaux/especes', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const actif = req.body?.actif === true, before = (await store.get('site/reglages')) || {};
    await store.set('site/reglages', { ...before, especesPlateaux: actif, updatedAt: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'plateaux repas : paiement en espèces ' + (actif ? 'activé' : 'désactivé'), 'site/reglages');
    res.json({ ok: true, especes: actif });
  }));
  /* paiement par carte bancaire proposé ou non sur le site (Jean-Luc, 2026-12-03), comme le virement et les espèces */
  A.put('/plateaux/carte', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const actif = req.body?.actif === true, before = (await store.get('site/reglages')) || {};
    await store.set('site/reglages', { ...before, cartePlateaux: actif, updatedAt: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'plateaux repas : paiement par carte ' + (actif ? 'activé' : 'désactivé'), 'site/reglages');
    res.json({ ok: true, carte: actif });
  }));
  /* paiement client en compte proposé ou non sur le site (Jean-Luc, 2026-12-05), comme la carte, le virement et les espèces */
  A.put('/plateaux/compte', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const actif = req.body?.actif === true, before = (await store.get('site/reglages')) || {};
    await store.set('site/reglages', { ...before, comptePlateaux: actif, updatedAt: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'plateaux repas : paiement client en compte ' + (actif ? 'activé' : 'désactivé'), 'site/reglages');
    res.json({ ok: true, compte: actif });
  }));
  /* paiement par virement proposé ou non sur le site (Jean-Luc, 2026-12-03), comme les espèces */
  A.put('/plateaux/virement', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const actif = req.body?.actif === true, before = (await store.get('site/reglages')) || {};
    await store.set('site/reglages', { ...before, virementPlateaux: actif, updatedAt: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'plateaux repas : paiement par virement ' + (actif ? 'activé' : 'désactivé'), 'site/reglages');
    res.json({ ok: true, virement: actif });
  }));
  /* clients « en compte » (Jean-Luc, 2026-12-03) : deux façons d'ouvrir un compte, un mandat de prélèvement SEPA signé
     ou un chèque de caution non encaissé (les anciennes règles « 20 commandes » et « 20 plateaux » sont supprimées) */
  const DMSEPA = 'mandatsSepa/', SEPA = require('./mandat-sepa');
  const msListe = async () => (await store.list('mandatsSepa')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  /* le mandat SEPA signé (en vigueur) d'un client : relié à sa fiche, sinon retrouvé par son e-mail */
  async function sepaDe(c) {
    if (!c) return null;
    const mail = String(c.email || '').toLowerCase();
    return (await msListe()).find(m => m.statut === 'signe' && (m.clientId ? m.clientId === c.id : mail && String(m.email || '').toLowerCase() === mail)) || null;
  }
  const codeCompte = () => { const A0 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let x = ''; for (const b of require('crypto').randomBytes(6)) x += A0[b % A0.length]; return x; };
  async function nbCommandesPayees(clientId) {
    if (!clientId) return 0;
    const [dv, fac, aff] = await Promise.all(['devis', 'factures', 'affaires'].map(k => store.list(k)));
    const F = fac.map(x => x.data).filter(f => f && f.clientId === clientId && f.type !== 'avoir' && !f.annuleeParAvoir);
    let n = 0;
    for (const { data: d } of dv) {
      if (!d || d.clientId !== clientId || d.statut !== 'accepte') continue;
      const fs1 = F.filter(f => f.devisId === d.id), regle = fs1.reduce((t, f) => t + FAC.etat(f).regleCents, 0);
      if (d.regle || d.commandeDirecte?.payeLe || (fs1.length && regle >= totaux(d).ttcCents)) n++;
    }
    const anciens = aff.map(x => x.data).filter(a => a && a.clientId === clientId);
    return n + (anciens.length ? HIST.resumeClient(anciens).commandes : 0);
  }
  /* règles validées par Jean-Luc (2026-12-02) : entreprises seulement (SIRET), plafond 1 000 € d'impayés, paiement à 30 jours,
     blocage automatique (retour au paiement immédiat) dès qu'une facture est en retard ou que le plafond est dépassé */
  const COMPTE_PLAFOND_CENTS = 100000, COMPTE_DELAI_JOURS = 30;
  /* caution (Jean-Luc, 2026-12-02) : chèque non encaissé d'au moins 1 000 € ; le plafond du compte = le montant de la caution */
  const CPT = require('./compte-client');
  const cautionDe = c => Math.round(+c?.compte?.cautionCents || 0);
  const plafondDe = c => cautionDe(c) >= CPT.CAUTION_MIN_CENTS ? cautionDe(c) : +c?.compte?.plafondCents >= CPT.CAUTION_MIN_CENTS ? Math.round(+c.compte.plafondCents) : COMPTE_PLAFOND_CENTS; /* mandat SEPA : montant choisi à l'ouverture */
  async function siretClient(c) {
    const e = c?.entrepriseId ? await store.get('entreprises/' + c.entrepriseId).catch(() => null) : null;
    const siret = String(e?.siret || c?.siret || '').replace(/\s/g, '');
    return { entreprise: !!(e || c?.societe), siret: /^\d{14}$/.test(siret) ? siret : '' };
  }
  /* encours (commandes validées pas encore réglées) et retard de paiement d'un client */
  async function compteClient(clientId) {
    const [dv, fac] = await Promise.all(['devis', 'factures'].map(k => store.list(k)));
    const CL = await store.get('clients/' + clientId).catch(() => null), PLAF = plafondDe(CL);
    const F = fac.map(x => x.data).filter(f => f && f.clientId === clientId && f.type !== 'avoir' && !f.annuleeParAvoir);
    const auj = aujourdhui();
    let encoursCents = 0;
    const impayes = [];
    for (const { data: d } of dv) {
      if (!d || d.clientId !== clientId || d.statut !== 'accepte' || d.regle || d.commandeDirecte?.payeLe) continue;
      const fs1 = F.filter(f => f.devisId === d.id), regle = fs1.reduce((t, f) => t + FAC.etat(f).regleCents, 0), reste = Math.max(0, totaux(d).ttcCents - regle);
      if (!reste) continue;
      encoursCents += reste;
      impayes.push({ devisId: d.id, numero: d.numero || '', date: d.evenement?.date || '', resteCents: reste, factures: fs1.map(f => ({ id: f.id, numero: f.numero, echeance: f.echeance || '' })) });
    }
    const retard = F.filter(f => { const e = FAC.etat(f); if (e.payee || e.resteCents <= 0) return false; const ech = f.echeance || (f.date ? new Date(new Date(f.date + 'T12:00:00').getTime() + COMPTE_DELAI_JOURS * 864e5).toISOString().slice(0, 10) : ''); return ech && ech < auj; }).map(f => f.numero);
    const raison = retard.length ? `facture en retard (${retard.join(', ')})` : encoursCents > PLAF ? `plafond de ${euros(PLAF)} d’impayés dépassé (${euros(encoursCents)})` : '';
    return { encoursCents, plafondCents: PLAF, cautionCents: cautionDe(CL), retard, bloque: !!raison, raison, impayes: impayes.sort((a, b) => String(a.date).localeCompare(String(b.date))) };
  }
  /* récapitulatif de l'argent « dehors » : clients en compte, entreprise par entreprise (Jean-Luc, 2026-12-02) */
  A.get('/plateaux/comptes', wrap(async (req, res) => {
    const cls = (await store.list('clients')).map(x => ({ id: x.id, ...x.data })).filter(c => c.enCompte && !c.supprime);
    const G = new Map();
    for (const c of cls) {
      const e = c.entrepriseId ? await store.get('entreprises/' + c.entrepriseId).catch(() => null) : null;
      const k = e ? 'e:' + c.entrepriseId : 's:' + (c.societe || c.nom);
      if (!G.has(k)) G.set(k, { nom: e?.nom || c.societe || c.nom, entrepriseId: e ? c.entrepriseId : '', siret: e?.siret || '', clients: [] });
      G.get(k).clients.push({ id: c.id, nom: c.nom, email: c.email || '', tel: c.tel || '', commandes: await nbCommandesPayees(c.id), ...(await compteClient(c.id)) });
    }
    const entreprises = [...G.values()].map(g => ({ ...g, encoursCents: g.clients.reduce((t, c) => t + c.encoursCents, 0), plafondCents: Math.max(...g.clients.map(c => c.plafondCents)), cautionCents: g.clients.reduce((t, c) => t + (c.cautionCents || 0), 0), retard: g.clients.flatMap(c => c.retard), bloque: g.clients.some(c => c.bloque) })).sort((a, b) => b.encoursCents - a.encoursCents);
    res.set('Cache-Control', 'no-store').json({ totalCents: entreprises.reduce((t, g) => t + g.encoursCents, 0), retardCents: entreprises.reduce((t, g) => t + g.clients.reduce((u, c) => u + c.impayes.filter(i => i.factures.some(f => c.retard.includes(f.numero))).reduce((v, i) => v + i.resteCents, 0), 0), 0), plafondCents: COMPTE_PLAFOND_CENTS, delaiJours: COMPTE_DELAI_JOURS, entreprises });
  }));
  A.get('/clients/:id/en-compte', wrap(async (req, res) => {
    const c = await store.get('clients/' + req.params.id);
    const n = await nbCommandesPayees(req.params.id), sc = await siretClient(c), cp = await compteClient(req.params.id);
    const manque = !sc.entreprise ? 'réservé aux entreprises (indiquez sa société)' : !sc.siret ? 'indiquez le SIRET de son entreprise (14 chiffres)' : '';
    const caution = cautionDe(c) >= CPT.CAUTION_MIN_CENTS, ms = await sepaDe(c ? { id: req.params.id, ...c } : null);
    res.json({ commandes: n, sepa: ms ? { rum: ms.rum, type: ms.type, signeLe: ms.signeLe, token: ms.token } : null, possible: (caution || !!ms) && !manque, siretOk: !!(sc.entreprise && sc.siret), manque, ...cp, delaiJours: COMPTE_DELAI_JOURS, cautionMinCents: CPT.CAUTION_MIN_CENTS, demande: await demandeCompteDe(req.params.id) });
  }));
  /* ---------- demandes d'ouverture de compte (Jean-Luc, 2026-12-02) : lettre + formulaire en ligne, réponse dans le CRM ---------- */
  const DCPT = 'demandesCompte/';
  const dcListe = async () => (await store.list('demandesCompte')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const dcParToken = async t => /^[\w-]{16,40}$/.test(t || '') ? (await dcListe()).find(d => d.token === t) || null : null;
  async function demandeCompteDe(clientId) {
    const d = (await dcListe()).find(x => x.ouverture?.clientId === clientId);
    return d ? { id: d.id, token: d.token, statut: d.statut, rempliLe: d.rempliLe || '' } : null;
  }
  const dcPublic = d => { const { reponse, ...x } = d; return { ...x, reponse: reponse ? { ...reponse, signature: undefined } : null, lien: SITE + '/compte-client/' + d.token }; };
  A.get('/comptes-demandes', wrap(async (req, res) => {
    const L = await dcListe(), M = new Map((await msListe()).map(m => [m.id, m]));
    for (const d of L) if (d.mandat?.id) { const m = M.get(d.mandat.id); d.mandat = { ...d.mandat, signe: m?.statut === 'signe', statut: m?.statut || 'efface' }; }
    res.set('Cache-Control', 'no-store').json({ demandes: L.map(dcPublic), lettre: CPT.LETTRE_DEFAUT, montants: CPT.MONTANTS, minimum: CPT.CAUTION_MIN_CENTS, statuts: CPT.STATUTS, brevo: !!brevo.live });
  }));
  async function dcEnvoyer(d, req) {
    const R = (await cat.get()).reglages || {}, E = R.entreprise || {};
    const lien = SITE + '/compte-client/' + d.token;
    const html = CPT.emailHtml({ texte: d.texte, d, R, lien, expediteur: d.par || req.ctx.name || '', siteUrl: SITE });
    const texte = CPT.lettreTexte(d.texte, d) + '\n\n' + (d.par || '') + '\n\nRemplir et signer la demande : ' + lien;
    const r = await brevo.sendEmail({ signature: req.ctx, to: d.email, name: d.responsable, replyTo: req.ctx.email || E.email || R.email, subject: `Ouverture de votre compte client Magnolia Traiteur${d.entreprise ? ' · ' + d.entreprise : ''}`, html, text: texte }).catch(e => ({ error: e.message }));
    if (r?.error || r?.skipped) return { erreur: 'L’e-mail n’est pas parti : ' + (r.error || r.skipped) };
    d.envois = [...(d.envois || []), { at: new Date().toISOString(), to: d.email, par: req.ctx.name || req.ctx.email || '', test: !brevo.live }];
    await store.set(DCPT + d.id, d);
    return { ok: true };
  }
  A.post('/comptes-demandes', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, e = CPT.nettoyerEnvoi(b); e.responsable = nomPropre(e.responsable);
    const texte = String(b.texte || '').trim().slice(0, 6000) || CPT.LETTRE_DEFAUT;
    if (b.apercu) { const R = (await cat.get()).reglages || {}; return res.json({ ok: true, html: await signer(CPT.emailHtml({ texte, d: e, R, lien: SITE + '/compte-client/apercu', expediteur: req.ctx.name || '', siteUrl: SITE }), { signature: req.ctx }) }); }
    if (!e.entreprise) return res.status(400).json({ error: 'Indiquez le nom de l’entreprise.' });
    if (!e.responsable) return res.status(400).json({ error: 'Indiquez le nom du responsable.' });
    if (!isEmail(e.email)) return res.status(400).json({ error: 'Indiquez une adresse e-mail valide pour le responsable.' });
    const now = new Date().toISOString();
    const d = { id: 'dc_' + rid(8).replace(/[^A-Za-z0-9]/g, 'x'), token: rid(18).replace(/[^\w-]/g, 'x'), statut: 'envoyee', ...e, texte, par: req.ctx.name || '', parId: req.ctx.uid || '', parEmail: req.ctx.email || '', createdAt: now, envois: [] };
    await store.set(DCPT + d.id, d);
    const r = await dcEnvoyer(d, req);
    audit(req.ctx, 'demande d’ouverture de compte envoyée', DCPT + d.id, `${d.entreprise} · ${d.email}`);
    if (r.erreur) return res.status(502).json({ error: r.erreur + ' La demande est gardée : utilisez « Renvoyer ».', demande: dcPublic(d) });
    res.json({ ok: true, demande: dcPublic(d) });
  }));
  A.post('/comptes-demandes/:id/renvoyer', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DCPT + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    if (isEmail(req.body?.email)) d.email = String(req.body.email).trim().toLowerCase();
    const r = await dcEnvoyer(d, req);
    if (r.erreur) return res.status(502).json({ error: r.erreur });
    res.json({ ok: true, demande: dcPublic(d) });
  }));
  A.post('/comptes-demandes/:id/refuser', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DCPT + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    d.statut = req.body?.annuler ? (d.reponse ? 'remplie' : 'envoyee') : 'refusee'; d.refus = req.body?.annuler ? null : { at: new Date().toISOString(), par: req.ctx.name || '' };
    await store.set(DCPT + d.id, d);
    res.json({ ok: true, demande: dcPublic(d) });
  }));
  A.delete('/comptes-demandes/:id', sameSite, wrap(async (req, res) => {
    const d = await store.get(DCPT + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    if (d.statut === 'ouvert') return res.status(400).json({ error: 'Le compte est ouvert : la demande signée est gardée.' });
    await store.delete(DCPT + d.id);
    audit(req.ctx, 'demande d’ouverture de compte effacée', DCPT + d.id, d.entreprise);
    res.json({ ok: true });
  }));
  /* ouvrir le compte à réception du chèque : fiche contact + entreprise (SIRET, TVA, adresse) mises à jour, plafond = caution */
  A.post('/comptes-demandes/:id/ouvrir', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DCPT + req.params.id);
    if (!d) return res.status(404).json({ error: 'Demande introuvable.' });
    const r = d.reponse;
    if (!r) return res.status(400).json({ error: 'L’entreprise n’a pas encore rempli et signé le formulaire.' });
    const b = req.body || {}, parSepa = b.garantie === 'sepa', caution = parSepa ? 0 : Math.round(+b.cautionCents || 0);
    let ms = null, plafondSepa = 0;
    if (parSepa) {
      ms = d.mandat?.id ? await store.get(DMSEPA + d.mandat.id) : null;
      if (!ms || ms.statut !== 'signe') return res.status(400).json({ error: 'Le mandat de prélèvement SEPA n’est pas encore signé par l’entreprise.' });
      plafondSepa = Math.round(+b.plafondCents || r.plafondCents || 0);
      if (!(plafondSepa >= CPT.CAUTION_MIN_CENTS)) return res.status(400).json({ error: `Le montant du compte est d’au moins ${euros(CPT.CAUTION_MIN_CENTS)}.` });
    } else {
      if (!(caution >= CPT.CAUTION_MIN_CENTS)) return res.status(400).json({ error: `Indiquez le montant du chèque de caution reçu (au moins ${euros(CPT.CAUTION_MIN_CENTS)}).` });
      if (caution > CPT.CAUTION_MAX_CENTS) return res.status(400).json({ error: `Caution au-delà de ${euros(CPT.CAUTION_MAX_CENTS)} : vérifiez le montant.` });
    }
    const plafond = parSepa ? plafondSepa : caution;
    const now = new Date().toISOString();
    const { id: cid } = await upsertClient({ nom: nomPropre(r.responsable), email: r.email, tel: r.tel, societe: r.raisonSociale });
    const before = await store.get('clients/' + cid);
    const cl = { ...before, societe: before.societe || r.raisonSociale, fonction: before.fonction || r.fonction, tel: before.tel || r.tel };
    if (!cl.adresse) { const fa = r.factIdentique ? [r.siegeAdresse, r.siegeCp, r.siegeVille] : [r.factAdresse, r.factCp, r.factVille]; cl.adresse = fa[0]; cl.cp = fa[1]; cl.ville = fa[2]; }
    await ENT.avantClient(cl, before);
    if (cl.entrepriseId) {
      const e = (await store.get('entreprises/' + cl.entrepriseId)) || {};
      const rempl = (k, v) => { if (v && !e[k]) e[k] = v; };
      e.siret = r.siret; rempl('tva', r.tva); rempl('adresse', r.siegeAdresse); rempl('cp', r.siegeCp); rempl('ville', r.siegeVille); rempl('tel', r.standard); rempl('email', r.emailFactures); rempl('site', r.siteWeb);
      e.compte = { formeJuridique: r.forme, ape: r.ape, emailFactures: r.emailFactures, compta: { nom: r.comptaNom, tel: r.comptaTel, email: r.comptaEmail }, reglement: r.reglement, bonCommande: r.bonCommande === 'Oui', demandeId: d.id };
      e.updatedAt = now;
      await store.set('entreprises/' + cl.entrepriseId, e);
    } else cl.siret = r.siret;
    cl.enCompte = true;
    cl.compte = parSepa
      ? { ...(before.compte || {}), code: before.compte?.code || codeCompte(), garantie: 'sepa', plafondCents: plafond, sepa: { mandatId: ms.id, rum: ms.rum, type: ms.type, signeLe: ms.signeLe }, demandeId: d.id, ouvertLe: now, ouvertPar: req.ctx.name || '' }
      : { ...(before.compte || {}), code: before.compte?.code || codeCompte(), garantie: 'caution', cautionCents: caution, cheque: String(b.cheque || '').slice(0, 40), banque: String(b.banque || '').slice(0, 60), recueLe: String(b.recueLe || now.slice(0, 10)).slice(0, 10), demandeId: d.id, ouvertLe: now, ouvertPar: req.ctx.name || '' };
    cl.journal = [...(before.journal || []), { id: rid(6), at: now, type: 'note', texte: parSepa ? `💳 Compte client ouvert : mandat de prélèvement SEPA signé (RUM ${ms.rum}), ${euros(plafond)} de commandes autorisées, paiement à ${COMPTE_DELAI_JOURS} jours par prélèvement.` : `💳 Compte client ouvert : caution de ${euros(caution)} reçue (chèque non encaissé${b.cheque ? ' n° ' + String(b.cheque).slice(0, 40) : ''}), ${euros(caution)} de commandes autorisées, paiement à ${COMPTE_DELAI_JOURS} jours.`, par: req.ctx.name || '' }];
    cl.updatedAt = now;
    await store.set('clients/' + cid, cl);
    profilsCache = null;
    d.statut = 'ouvert'; d.ouverture = { at: now, par: req.ctx.name || '', clientId: cid, entrepriseId: cl.entrepriseId || '', garantie: parSepa ? 'sepa' : 'caution', plafondCents: plafond, cautionCents: caution, cheque: cl.compte.cheque || '', banque: cl.compte.banque || '', recueLe: cl.compte.recueLe || '' };
    await store.set(DCPT + d.id, d);
    if (ms && !ms.clientId) { ms.clientId = cid; await store.set(DMSEPA + ms.id, ms); }
    audit(req.ctx, 'compte client ouvert', 'clients/' + cid, `${r.raisonSociale} · ${parSepa ? 'mandat SEPA ' + ms.rum : 'caution ' + euros(caution)}`);
    let prevenu = false;
    if (b.prevenir !== false) {
      const R = (await cat.get()).reglages || {}, M = R.entreprise || {};
      const txt = `Bonjour ${String(r.responsable).split(/\s+/)[0]},\n\nBonne nouvelle : le compte client de ${r.raisonSociale} est ouvert chez Magnolia Traiteur. Vous pouvez commander vos plateaux repas jusqu’à ${euros(plafond)} de commandes en cours ; chaque facture est payable à ${COMPTE_DELAI_JOURS} jours${parSepa ? ', par prélèvement SEPA à son échéance' : ''}.\n\nPour commander sur notre site sans payer à la commande, choisissez « Paiement client en compte » au moment du règlement et tapez votre code : ${cl.compte.code}\n\n${parSepa ? `Vos factures seront prélevées à leur échéance (mandat ${ms.rum}) : vous recevez chaque facture avant son prélèvement.` : 'Nous conservons votre chèque de caution sans l’encaisser.'}\n\nÀ très bientôt,\n${req.ctx.name || 'L’équipe Magnolia Traiteur'}`;
      const x = await brevo.sendEmail({ signature: req.ctx, to: r.email, name: r.responsable, replyTo: req.ctx.email || M.email || R.email, subject: `Votre compte client Magnolia Traiteur est ouvert`, html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d2a24;max-width:640px;font-size:15px;line-height:1.55">${esc(txt).replace(/\n/g, '<br>')}<p><a href="${esc(SITE + '/compte-client/' + d.token)}">Revoir votre demande signée</a></p></div>`, text: txt }).catch(e => ({ error: e.message }));
      prevenu = !x?.error && !x?.skipped;
    }
    res.json({ ok: true, clientId: cid, entrepriseId: cl.entrepriseId || '', prevenu, demande: dcPublic(d) });
  }));
  /* le formulaire en ligne (sans connexion) : l'entreprise le remplit et signe ; ensuite, il montre le document signé */
  app.get('/compte-client/:token', wrap(async (req, res, next) => {
    const R = (await cat.get()).reglages || {};
    if (req.params.token === 'apercu' && isTeam(req)) return res.set('Cache-Control', 'no-store').type('html').send(CPT.pageHtml({ d: { entreprise: 'Entreprise exemple', responsable: 'Prénom NOM' }, R, token: 'apercu', siteUrl: SITE }));
    const d = await dcParToken(req.params.token);
    if (!d) return next();
    if (d.mandat?.id) { const m = await store.get(DMSEPA + d.mandat.id); d.mandat = { ...d.mandat, signe: m?.statut === 'signe' }; }
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(CPT.pageHtml({ d, R, token: d.token, siteUrl: SITE, equipe: isTeam(req) }));
  }));
  app.post('/api/compte-client/:token', sameSite, express.json({ limit: '1mb' }), wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const d = await dcParToken(req.params.token);
    if (!d) return res.status(404).json({ error: 'Ce lien n’est plus valable : appelez-nous.' });
    if (d.reponse) return res.status(409).json({ error: 'Cette demande est déjà signée.' });
    const R0 = (await cat.get()).reglages || {};
    const x = CPT.lireReponse(req.body || {}, { sepa: !!SEPA.icsNet(R0.entreprise?.ics) });
    if (x.erreur) return res.status(400).json({ error: x.erreur });
    x.reponse.responsable = nomPropre(x.reponse.responsable);
    d.reponse = x.reponse; d.statut = 'remplie'; d.rempliLe = new Date().toISOString(); d.rempliIp = req.ip || '';
    /* garantie « prélèvement SEPA » : le mandat est préparé avec ce que l'entreprise vient d'écrire, elle le signe dans la foulée */
    let mandat = null;
    if (x.reponse.garantie === 'sepa') {
      const r = x.reponse, fa = r.factIdentique ? [r.siegeAdresse, r.siegeCp, r.siegeVille] : [r.factAdresse, r.factCp, r.factVille];
      mandat = await msCreer({ entreprise: r.raisonSociale, responsable: r.responsable, tel: r.tel, email: r.email, adresse: fa[0], cp: fa[1], ville: fa[2], type: 'CORE' }, { name: d.par, uid: d.parId, email: d.parEmail }, { demandeId: d.id });
      d.mandat = { id: mandat.id, token: mandat.token, rum: mandat.rum, signe: false };
    }
    await store.set(DCPT + d.id, d);
    log.log?.(`[compte client] demande signée : ${x.reponse.raisonSociale}`);
    /* l'équipe est prévenue (commercial qui a envoyé la demande + alertes de l'équipe) */
    const lien = SITE + '/admin#/plateaux/ouvertures', sms = CPT.alerteTexte(d);
    const html = `<p>${esc(sms)}</p><p><a href="${esc(lien)}">Ouvrir dans le CRM</a> · <a href="${esc(SITE + '/compte-client/' + d.token)}">Voir la demande signée</a></p>`;
    const sujet = `Demande d’ouverture de compte signée : ${x.reponse.raisonSociale}`;
    try {
      if (d.parEmail && isEmail(d.parEmail)) await brevo.sendEmail({ signature: false, to: d.parEmail, name: d.par, subject: sujet, html, text: sms });
      const u = d.parId ? await store.get('_users/' + d.parId).catch(() => null) : null;
      if (u?.portable) await brevo.sendSms({ to: u.portable, content: sms, lien: false });
      await alerterEquipe(sujet, html, sms);
    } catch (e) { log.error?.(e); }
    res.json({ ok: true, ...(mandat ? { mandat: '/mandat-sepa/' + mandat.token } : {}) });
  }));
  /* ---------- prêt gratuit de micro-ondes (Jean-Luc, 2026-12-03) : contrat en ligne signé à distance, suivi pose / restitution ---------- */
  const PMO = require('./pret-micro-ondes');
  const DPMO = 'pretsMicroOndes/';
  const pmoListe = async () => (await store.list('pretsMicroOndes')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const pmoParToken = async t => /^[\w-]{16,40}$/.test(t || '') ? (await pmoListe()).find(d => d.token === t) || null : null;
  const pmoPublic = d => { const { reponse, ...x } = d; return { ...x, reponse: reponse ? { ...reponse, signature: undefined } : null, lien: SITE + '/pret-micro-ondes/' + d.token }; };
  /* commandes de plateaux du client (retrouvé par son e-mail) : nombre et date de la dernière, pour la règle des 3 mois */
  async function pmoCommandes(L) {
    const cls = (await store.list('clients')).map(x => ({ id: x.id, ...x.data })).filter(c => c && !c.supprime && c.email);
    const parMail = new Map(cls.map(c => [String(c.email).toLowerCase(), c]));
    const c = await cat.get(), bySlug = new Map(c.produits.map(p => [p.slug, p]));
    const dv = (await store.list('devis')).map(x => x.data).filter(d => d && d.statut === 'accepte' && (d.lignes || []).some(l => { const p = bySlug.get(l.produit || l.slug); return p && PCMD.estPlateau(p); }));
    const limite = new Date(Date.now() - PMO.MOIS_SANS_COMMANDE * 30.44 * 864e5).toISOString().slice(0, 10);
    return L.map(d => {
      const cl = d.clientId ? cls.find(x => x.id === d.clientId) : parMail.get(String(d.reponse?.email || d.email || '').toLowerCase());
      if (!cl) return pmoPublic(d);
      const mes = dv.filter(x => x.clientId === cl.id), dates = mes.map(x => x.evenement?.date || String(x.createdAt || '').slice(0, 10)).filter(Boolean).sort();
      const derniere = dates[dates.length - 1] || '';
      return { ...pmoPublic(d), client: { id: cl.id, nom: cl.nom, commandes: mes.length, derniere, aReprendre: d.statut === 'installe' && (!derniere || derniere < limite) && (d.pose?.date || '') < limite } };
    });
  }
  A.get('/micro-ondes', wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ prets: await pmoCommandes(await pmoListe()), lettre: PMO.LETTRE_DEFAUT, etats: PMO.ETATS, statuts: PMO.STATUTS, valeurDefautCents: PMO.VALEUR_DEFAUT_CENTS, commandesMin: PMO.COMMANDES_MIN, moisSansCommande: PMO.MOIS_SANS_COMMANDE, brevo: !!brevo.live });
  }));
  async function pmoEnvoyer(d, req) {
    const R = (await cat.get()).reglages || {}, E = R.entreprise || {};
    const lien = SITE + '/pret-micro-ondes/' + d.token;
    const html = PMO.emailHtml({ texte: d.texte, d, R, lien, expediteur: d.par || req.ctx.name || '', siteUrl: SITE });
    const texte = PMO.lettreTexte(d.texte, d) + '\n\n' + (d.par || '') + '\n\nCompléter et signer le contrat de prêt : ' + lien;
    const r = await brevo.sendEmail({ signature: req.ctx, to: d.email, name: d.responsable, replyTo: req.ctx.email || E.email || R.email, subject: `Votre micro-ondes prêté par Magnolia Traiteur${d.entreprise ? ' · ' + d.entreprise : ''}`, html, text: texte }).catch(e => ({ error: e.message }));
    if (r?.error || r?.skipped) return { erreur: 'L’e-mail n’est pas parti : ' + (r.error || r.skipped) };
    d.envois = [...(d.envois || []), { at: new Date().toISOString(), to: d.email, par: req.ctx.name || req.ctx.email || '', test: !brevo.live }];
    await store.set(DPMO + d.id, d);
    return { ok: true };
  }
  A.post('/micro-ondes', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, e = PMO.nettoyerEnvoi(b); e.responsable = nomPropre(e.responsable);
    const texte = String(b.texte || '').trim().slice(0, 6000) || PMO.LETTRE_DEFAUT;
    const R = (await cat.get()).reglages || {};
    if (b.apercu === 'contrat') return res.json({ ok: true, html: PMO.pageHtml({ d: { ...e, entreprise: e.entreprise || 'Entreprise exemple', responsable: e.responsable || 'Prénom NOM' }, R, token: 'apercu', siteUrl: SITE }) });
    if (b.apercu) return res.json({ ok: true, html: await signer(PMO.emailHtml({ texte, d: e, R, lien: SITE + '/pret-micro-ondes/apercu', expediteur: req.ctx.name || '', siteUrl: SITE }), { signature: req.ctx }) });
    if (!e.entreprise) return res.status(400).json({ error: 'Indiquez le nom de l’entreprise.' });
    if (!e.responsable) return res.status(400).json({ error: 'Indiquez le nom du responsable.' });
    if (!isEmail(e.email)) return res.status(400).json({ error: 'Indiquez une adresse e-mail valide pour le responsable.' });
    const now = new Date().toISOString();
    const d = { id: 'mo_' + rid(8).replace(/[^A-Za-z0-9]/g, 'x'), token: rid(18).replace(/[^\w-]/g, 'x'), statut: 'envoye', ...e, clientId: String(b.clientId || '').slice(0, 40), texte, par: req.ctx.name || '', parId: req.ctx.uid || '', parEmail: req.ctx.email || '', createdAt: now, envois: [] };
    await store.set(DPMO + d.id, d);
    const r = await pmoEnvoyer(d, req);
    audit(req.ctx, 'contrat de prêt de micro-ondes envoyé', DPMO + d.id, `${d.entreprise} · ${d.email}`);
    if (r.erreur) return res.status(502).json({ error: r.erreur + ' Le contrat est gardé : utilisez « Renvoyer ».', pret: pmoPublic(d) });
    res.json({ ok: true, pret: pmoPublic(d) });
  }));
  A.post('/micro-ondes/:id/renvoyer', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DPMO + req.params.id);
    if (!d) return res.status(404).json({ error: 'Contrat introuvable.' });
    if (d.reponse) return res.status(400).json({ error: 'Le contrat est déjà signé.' });
    if (isEmail(req.body?.email)) d.email = String(req.body.email).trim().toLowerCase();
    const r = await pmoEnvoyer(d, req);
    if (r.erreur) return res.status(502).json({ error: r.erreur });
    res.json({ ok: true, pret: pmoPublic(d) });
  }));
  /* l'appareil (marque, modèle, n° de série, valeur, photo) : libre avant la signature ; ensuite, seules les cases vides se complètent (à la pose) */
  A.put('/micro-ondes/:id/appareil', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DPMO + req.params.id);
    if (!d) return res.status(404).json({ error: 'Contrat introuvable.' });
    const b = req.body || {}, avant = d.appareil || {};
    if (b.photo && !PMO.photoOk(b.photo)) return res.status(400).json({ error: 'Photo refusée : envoyez une image ou collez l’adresse d’une image (https://…).' });
    const neuf = PMO.nettoyerAppareil(b, avant), verrou = [];
    if (d.reponse) {
      const today = aujourdhui(); d.ajoutsPose = d.ajoutsPose || {};
      for (const k of ['marque', 'modele', 'serie', 'photo', 'accessoires']) {
        if (neuf[k] === avant[k]) continue;
        if (avant[k]) { verrou.push(k); neuf[k] = avant[k]; } else { d.ajoutsPose[k] = today; }
      }
      if (neuf.valeurCents !== avant.valeurCents) { verrou.push('valeur'); neuf.valeurCents = avant.valeurCents; }
      if (neuf.etat !== avant.etat) { d.ajoutsPose.etat = today; }
      if (verrou.length && !Object.keys(neuf).some(k => neuf[k] !== avant[k])) return res.status(400).json({ error: 'Le contrat est signé : ce qui y figure ne peut plus changer. Seules les cases vides se complètent à la pose.' });
    }
    d.appareil = neuf; d.updatedAt = new Date().toISOString();
    await store.set(DPMO + d.id, d);
    audit(req.ctx, 'micro-ondes prêté : appareil', DPMO + d.id, `${d.entreprise} · ${PMO.nomAppareil(neuf)}${neuf.serie ? ' · ' + neuf.serie : ''}`);
    res.json({ ok: true, pret: pmoPublic(d), verrou });
  }));
  /* pose chez le client, restitution (même appareil vérifié), annulation */
  A.post('/micro-ondes/:id/etape', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DPMO + req.params.id);
    if (!d) return res.status(404).json({ error: 'Contrat introuvable.' });
    const b = req.body || {}, now = new Date().toISOString(), date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : aujourdhui();
    const etat = PMO.ETATS.includes(b.etat) ? b.etat : String(b.etat || '').slice(0, 60), note = String(b.note || '').slice(0, 400);
    if (b.etape === 'pose') {
      if (!d.reponse) return res.status(400).json({ error: 'Le contrat n’est pas encore signé : faites-le signer avant la pose.' });
      d.pose = { date, etat, note, par: req.ctx.name || '', at: now }; d.statut = 'installe';
    } else if (b.etape === 'retour') {
      if (d.statut !== 'installe') return res.status(400).json({ error: 'Le micro-ondes n’est pas noté comme installé.' });
      if (!b.memeAppareil) return res.status(400).json({ error: 'Vérifiez que c’est bien le même appareil (n° de série) et cochez la case.' });
      d.retour = { date, etat, note, memeAppareil: true, par: req.ctx.name || '', at: now }; d.statut = 'restitue';
    } else if (b.etape === 'annuler') {
      d.statut = 'annule'; d.annulation = { at: now, par: req.ctx.name || '' };
    } else if (b.etape === 'reprendre') {
      d.statut = d.retour ? 'restitue' : d.pose ? 'installe' : d.reponse ? 'signe' : 'envoye'; d.annulation = null;
    } else return res.status(400).json({ error: 'Étape inconnue.' });
    d.updatedAt = now;
    await store.set(DPMO + d.id, d);
    audit(req.ctx, 'micro-ondes prêté : ' + b.etape, DPMO + d.id, d.entreprise);
    res.json({ ok: true, pret: pmoPublic(d) });
  }));
  A.delete('/micro-ondes/:id', sameSite, wrap(async (req, res) => {
    const d = await store.get(DPMO + req.params.id);
    if (!d) return res.status(404).json({ error: 'Contrat introuvable.' });
    if (d.reponse) return res.status(400).json({ error: 'Le contrat est signé : il est gardé (utilisez « Annuler » si le prêt ne se fait pas).' });
    await store.delete(DPMO + d.id);
    audit(req.ctx, 'contrat de prêt de micro-ondes effacé', DPMO + d.id, d.entreprise);
    res.json({ ok: true });
  }));
  /* le contrat en ligne (sans connexion) : l'entreprise le complète et signe ; ensuite, il montre le contrat signé */
  app.get('/pret-micro-ondes/:token', wrap(async (req, res, next) => {
    const R = (await cat.get()).reglages || {};
    if (req.params.token === 'apercu' && isTeam(req)) return res.set('Cache-Control', 'no-store').type('html').send(PMO.pageHtml({ d: { entreprise: 'Entreprise exemple', responsable: 'Prénom NOM', appareil: PMO.nettoyerAppareil({}) }, R, token: 'apercu', siteUrl: SITE }));
    const d = await pmoParToken(req.params.token);
    if (!d) return next();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(PMO.pageHtml({ d, R, token: d.token, siteUrl: SITE, equipe: isTeam(req) }));
  }));
  app.post('/api/pret-micro-ondes/:token', sameSite, express.json({ limit: '1mb' }), wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const d = await pmoParToken(req.params.token);
    if (!d || d.statut === 'annule') return res.status(404).json({ error: 'Ce lien n’est plus valable : appelez-nous.' });
    if (d.reponse) return res.status(409).json({ error: 'Ce contrat est déjà signé.' });
    const x = PMO.lireReponse(req.body || {});
    if (x.erreur) return res.status(400).json({ error: x.erreur });
    x.reponse.responsable = nomPropre(x.reponse.responsable);
    x.reponse.appareil = { ...(d.appareil || {}) }; /* l'appareil tel qu'il figurait au moment de la signature */
    d.reponse = x.reponse; d.statut = 'signe'; d.rempliLe = new Date().toISOString(); d.rempliIp = req.ip || '';
    await store.set(DPMO + d.id, d);
    log.log?.(`[micro-ondes] contrat signé : ${x.reponse.raisonSociale}`);
    const lien = SITE + '/admin#/plateaux/microondes', sms = PMO.alerteTexte(d);
    const html = `<p>${esc(sms)}</p><p><a href="${esc(lien)}">Ouvrir dans le CRM</a> · <a href="${esc(SITE + '/pret-micro-ondes/' + d.token)}">Voir le contrat signé</a></p>`;
    const sujet = `Contrat de prêt de micro-ondes signé : ${x.reponse.raisonSociale}`;
    try {
      if (d.parEmail && isEmail(d.parEmail)) await brevo.sendEmail({ signature: false, to: d.parEmail, name: d.par, subject: sujet, html, text: sms });
      const u = d.parId ? await store.get('_users/' + d.parId).catch(() => null) : null;
      if (u?.portable) await brevo.sendSms({ to: u.portable, content: sms, lien: false });
      await alerterEquipe(sujet, html, sms);
    } catch (e) { log.error?.(e); }
    res.json({ ok: true });
  }));
  /* ---------- mandats de prélèvement SEPA (Jean-Luc, 2026-12-03) : signés en ligne, prélèvements lancés depuis Qonto ---------- */
  const msParToken = async t => /^[\w-]{16,40}$/.test(t || '') ? (await msListe()).find(d => d.token === t) || null : null;
  const msPublic = d => { const { reponse, ...x } = d; return { ...x, reponse: reponse ? { ...reponse, signature: undefined } : null, lien: SITE + '/mandat-sepa/' + d.token }; };
  async function msCreer(e, ctx = {}, extra = {}) {
    const now = new Date().toISOString();
    const d = { id: 'ms_' + rid(8).replace(/[^A-Za-z0-9]/g, 'x'), token: rid(18).replace(/[^\w-]/g, 'x'), rum: SEPA.rum(), statut: 'envoye', ...SEPA.nettoyerEnvoi(e), texte: e.texte || SEPA.LETTRE_DEFAUT, clientId: String(e.clientId || '').slice(0, 40), par: ctx.name || '', parId: ctx.uid || '', parEmail: ctx.email || '', createdAt: now, envois: [], ...extra };
    d.responsable = nomPropre(d.responsable);
    await store.set(DMSEPA + d.id, d);
    return d;
  }
  async function msEnvoyer(d, req) {
    const R = (await cat.get()).reglages || {}, E = R.entreprise || {};
    const lien = SITE + '/mandat-sepa/' + d.token;
    const html = SEPA.emailHtml({ texte: d.texte, d, R, lien, expediteur: d.par || req.ctx.name || '', siteUrl: SITE });
    const texte = SEPA.lettreTexte(d.texte, d) + '\n\n' + (d.par || '') + '\n\nRemplir et signer le mandat de prélèvement : ' + lien;
    const r = await brevo.sendEmail({ signature: req.ctx, to: d.email, name: d.responsable, replyTo: req.ctx.email || E.email || R.email, subject: `Mandat de prélèvement SEPA · Magnolia Traiteur${d.entreprise ? ' · ' + d.entreprise : ''}`, html, text: texte }).catch(e => ({ error: e.message }));
    if (r?.error || r?.skipped) return { erreur: 'L’e-mail n’est pas parti : ' + (r.error || r.skipped) };
    d.envois = [...(d.envois || []), { at: new Date().toISOString(), to: d.email, par: req.ctx.name || req.ctx.email || '', test: !brevo.live }];
    await store.set(DMSEPA + d.id, d);
    return { ok: true };
  }
  A.get('/mandats-sepa', wrap(async (req, res) => {
    const R = (await cat.get()).reglages || {}, C = SEPA.creancier(R);
    res.set('Cache-Control', 'no-store').json({ mandats: (await msListe()).map(msPublic), lettre: SEPA.LETTRE_DEFAUT, types: SEPA.TYPES, statuts: SEPA.STATUTS, ics: C.ics, icsValide: !!C.ics && SEPA.icsValide(C.ics), brevo: !!brevo.live });
  }));
  /* export des mandats signés (CSV pour Excel ou pour la banque) */
  A.get('/mandats-sepa.csv', wrap(async (req, res) => {
    audit(req.ctx, 'mandats SEPA exportés', 'mandatsSepa');
    res.set('Cache-Control', 'no-store').set('Content-Disposition', `attachment; filename="mandats-sepa-${aujourdhui()}.csv"`).type('text/csv; charset=utf-8').send(SEPA.csv(await msListe()));
  }));
  A.post('/mandats-sepa', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, e = SEPA.nettoyerEnvoi(b); e.responsable = nomPropre(e.responsable);
    const texte = String(b.texte || '').trim().slice(0, 6000) || SEPA.LETTRE_DEFAUT;
    const R = (await cat.get()).reglages || {};
    const ex = { ...e, entreprise: e.entreprise || 'Entreprise exemple', responsable: e.responsable || 'Prénom NOM', rum: 'MAGNOLIA-AAAAMMJJ-XXXXX' };
    if (b.apercu === 'mandat') return res.json({ ok: true, html: SEPA.pageHtml({ d: ex, R, token: 'apercu', siteUrl: SITE }) });
    if (b.apercu) return res.json({ ok: true, html: await signer(SEPA.emailHtml({ texte, d: ex, R, lien: SITE + '/mandat-sepa/apercu', expediteur: req.ctx.name || '', siteUrl: SITE }), { signature: req.ctx }) });
    if (!SEPA.creancier(R).ics) return res.status(400).json({ error: 'Indiquez d’abord votre identifiant créancier SEPA (ICS) dans Mon entreprise › Banque et paiement : il doit figurer sur le mandat.' });
    if (!e.entreprise) return res.status(400).json({ error: 'Indiquez le nom de l’entreprise.' });
    if (!e.responsable) return res.status(400).json({ error: 'Indiquez le nom du responsable.' });
    if (!isEmail(e.email)) return res.status(400).json({ error: 'Indiquez une adresse e-mail valide pour le responsable.' });
    let clientId = String(b.clientId || '').slice(0, 40);
    if (!clientId) { const c = (await store.list('clients')).find(x => x.data && !x.data.supprime && String(x.data.email || '').toLowerCase() === e.email); if (c) clientId = c.id; }
    const d = await msCreer({ ...e, texte, clientId }, req.ctx);
    const r = await msEnvoyer(d, req);
    audit(req.ctx, 'mandat de prélèvement SEPA envoyé', DMSEPA + d.id, `${d.entreprise} · ${d.email} · ${d.rum}`);
    if (r.erreur) return res.status(502).json({ error: r.erreur + ' Le mandat est gardé : utilisez « Renvoyer ».', mandat: msPublic(d) });
    res.json({ ok: true, mandat: msPublic(d) });
  }));
  A.post('/mandats-sepa/:id/renvoyer', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DMSEPA + req.params.id);
    if (!d) return res.status(404).json({ error: 'Mandat introuvable.' });
    if (d.reponse) return res.status(400).json({ error: 'Le mandat est déjà signé.' });
    if (!SEPA.creancier((await cat.get()).reglages || {}).ics) return res.status(400).json({ error: 'Indiquez d’abord votre identifiant créancier SEPA (ICS) dans Mon entreprise.' });
    if (isEmail(req.body?.email)) d.email = String(req.body.email).trim().toLowerCase();
    const r = await msEnvoyer(d, req);
    if (r.erreur) return res.status(502).json({ error: r.erreur });
    res.json({ ok: true, mandat: msPublic(d) });
  }));
  /* suivi : enregistré dans Qonto (oui/non), révoqué par le client, annulé, repris */
  A.post('/mandats-sepa/:id/etape', sameSite, json, wrap(async (req, res) => {
    const d = await store.get(DMSEPA + req.params.id);
    if (!d) return res.status(404).json({ error: 'Mandat introuvable.' });
    const b = req.body || {}, now = new Date().toISOString();
    if (b.etape === 'banque') {
      if (!d.reponse) return res.status(400).json({ error: 'Le mandat n’est pas encore signé.' });
      d.banque = b.fait === false ? null : { at: now, par: req.ctx.name || '' };
    } else if (b.etape === 'revoquer') {
      if (d.statut !== 'signe') return res.status(400).json({ error: 'Seul un mandat signé se révoque.' });
      d.statut = 'revoque'; d.finLe = now; d.finPar = req.ctx.name || ''; d.finNote = String(b.note || '').slice(0, 300);
    } else if (b.etape === 'annuler') {
      if (d.reponse) return res.status(400).json({ error: 'Le mandat est signé : utilisez « Révoquer ».' });
      d.statut = 'annule'; d.finLe = now; d.finPar = req.ctx.name || '';
    } else if (b.etape === 'reprendre') {
      d.statut = d.reponse ? 'signe' : 'envoye'; d.finLe = null;
    } else return res.status(400).json({ error: 'Étape inconnue.' });
    d.updatedAt = now;
    await store.set(DMSEPA + d.id, d);
    audit(req.ctx, 'mandat SEPA : ' + b.etape, DMSEPA + d.id, `${d.entreprise} · ${d.rum}`);
    res.json({ ok: true, mandat: msPublic(d) });
  }));
  A.delete('/mandats-sepa/:id', sameSite, wrap(async (req, res) => {
    const d = await store.get(DMSEPA + req.params.id);
    if (!d) return res.status(404).json({ error: 'Mandat introuvable.' });
    if (d.reponse) return res.status(400).json({ error: 'Le mandat est signé : il est gardé (utilisez « Révoquer » s’il n’est plus valable).' });
    await store.delete(DMSEPA + d.id);
    audit(req.ctx, 'mandat SEPA effacé', DMSEPA + d.id, d.entreprise);
    res.json({ ok: true });
  }));
  /* le mandat en ligne (sans connexion) : l'entreprise le complète et signe ; ensuite, il montre le mandat signé */
  app.get('/mandat-sepa/:token', wrap(async (req, res, next) => {
    const R = (await cat.get()).reglages || {};
    if (req.params.token === 'apercu' && isTeam(req)) return res.set('Cache-Control', 'no-store').type('html').send(SEPA.pageHtml({ d: { entreprise: 'Entreprise exemple', responsable: 'Prénom NOM', rum: 'MAGNOLIA-AAAAMMJJ-XXXXX', type: req.query.type === 'B2B' ? 'B2B' : 'CORE' }, R, token: 'apercu', siteUrl: SITE }));
    const d = await msParToken(req.params.token);
    if (!d) return next();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(SEPA.pageHtml({ d, R, token: d.token, siteUrl: SITE, equipe: isTeam(req) }));
  }));
  app.post('/api/mandat-sepa/:token', sameSite, express.json({ limit: '1mb' }), wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const d = await msParToken(req.params.token);
    if (!d || d.statut === 'annule' || d.statut === 'revoque') return res.status(404).json({ error: 'Ce lien n’est plus valable : appelez-nous.' });
    if (d.reponse) return res.status(409).json({ error: 'Ce mandat est déjà signé.' });
    const R = (await cat.get()).reglages || {}, C = SEPA.creancier(R);
    if (!C.ics) return res.status(409).json({ error: 'Ce mandat n’est pas encore prêt : appelez-nous.' });
    const x = SEPA.lireReponse(req.body || {}, d);
    if (x.erreur) return res.status(400).json({ error: x.erreur });
    x.reponse.creancier = C; /* le créancier tel qu'il figurait au moment de la signature */
    d.reponse = x.reponse; d.statut = 'signe'; d.signeLe = new Date().toISOString(); d.signeIp = req.ip || '';
    await store.set(DMSEPA + d.id, d);
    if (d.demandeId) { const dc = await store.get(DCPT + d.demandeId); if (dc) { dc.mandat = { ...(dc.mandat || {}), id: d.id, token: d.token, rum: d.rum, signe: true }; await store.set(DCPT + dc.id, dc); } }
    if (d.clientId) { const cl = await store.get('clients/' + d.clientId); if (cl) { cl.journal = [...(cl.journal || []), { id: rid(6), at: d.signeLe, type: 'note', texte: `🏦 Mandat de prélèvement SEPA signé en ligne (${d.type}, RUM ${d.rum}).`, par: '' }]; await store.set('clients/' + d.clientId, cl); } }
    log.log?.(`[SEPA] mandat signé : ${x.reponse.raisonSociale}`);
    const lien = SITE + '/admin#/plateaux/sepa', sms = SEPA.alerteTexte(d);
    const html = `<p>${esc(sms)}</p><p><a href="${esc(lien)}">Ouvrir dans le CRM</a> · <a href="${esc(SITE + '/mandat-sepa/' + d.token)}">Voir le mandat signé</a></p>`;
    const sujet = `Mandat de prélèvement SEPA signé : ${x.reponse.raisonSociale}`;
    try {
      if (d.parEmail && isEmail(d.parEmail)) await brevo.sendEmail({ signature: false, to: d.parEmail, name: d.par, subject: sujet, html, text: sms });
      const u = d.parId ? await store.get('_users/' + d.parId).catch(() => null) : null;
      if (u?.portable) await brevo.sendSms({ to: u.portable, content: sms, lien: false });
      await alerterEquipe(sujet, html, sms);
    } catch (e) { log.error?.(e); }
    res.json({ ok: true });
  }));
  /* envoyer la facture de la commande au client (e-mail et/ou SMS) : créée si besoin */
  A.post('/plateaux/:id/facture', sameSite, json, wrap(async (req, res) => {
    if (!req.ctx.droits.factures) return refus(res, 'factures');
    const d = await store.get('devis/' + req.params.id);
    if (!d) return res.status(404).json({ error: 'Commande introuvable.' });
    if (d.statut !== 'accepte') return res.status(400).json({ error: 'La commande n’est pas encore validée : pas de facture pour l’instant.' });
    const ex = (await store.list('factures')).map(x => x.data).filter(f => f && f.devisId === d.id && f.type !== 'avoir' && !f.annuleeParAvoir).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
    const f = ex || await creerFacture(d, 'totale', req.ctx);
    return envoiFacture({ ...req, params: { id: f.id }, body: { canaux: req.body?.canaux } }, res, false);
  }));
  A.put('/plateaux/plateau-du-jour', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const doc = { ...PDJM.nettoyer(req.body || {}, aujourdhui()), majLe: new Date().toISOString(), majPar: req.ctx.name || '' };
    await store.set('plateauDuJour/menus', doc);
    pdjDoc = await PDJM.lire(store);
    audit(req.ctx, 'plateaux repas : plateau du jour', 'plateauDuJour/menus', `${Object.keys(doc.jours).length} jour(s) particulier(s)`);
    res.json({ ok: true, plateauDuJour: pdjDoc });
  }));
  A.put('/plateaux/capacite', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const b = req.body || {}, auj = aujourdhui();
    const cP = await cat.get(), parPlateau = {};
    for (const [sl, m] of Object.entries(b.parPlateau || {}).slice(0, 200)) { const n = parseInt(m, 10); if (n > 0 && PCMD.estPlateau(cP.bySlug.get(sl))) parPlateau[sl] = Math.min(5000, n); }
    const cap = { actif: !!b.actif, max: Math.min(5000, Math.max(1, parseInt(b.max, 10) || 50)), parPlateau, fermes: [...new Set((Array.isArray(b.fermes) ? b.fermes : []).map(String).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x) && x >= auj))].sort().slice(0, 200), majLe: new Date().toISOString(), majPar: req.ctx.name || '' };
    await store.set('plateauxCapacite/reglages', cap);
    audit(req.ctx, 'plateaux repas : capacité', 'plateauxCapacite/reglages', `${cap.actif ? cap.max + ' par jour' : 'sans limite'} · ${Object.keys(parPlateau).length} plateau(x) limité(s) · ${cap.fermes.length} jour(s) fermé(s)`);
    res.json({ ok: true, capacite: cap });
  }));
  /* tour régulier : rattrape tout devis de plateaux validé (signature, accord, acompte, modification à la main…) et envoie le récap de la veille */
  async function tourPlateaux(now = Date.now()) {
    const debut = await pcDebut(), c = await cat.get();
    const faits = new Set((await store.list('plateauxCommandes')).filter(x => x.data?.alerteLe).map(x => x.id));
    for (const { id, data: d } of await store.list('devis')) {
      if (!d || d.statut !== 'accepte' || FAC.estRepris(d) || faits.has(d.id || id) || d.plateauxArchive || d.plateauxSupprime) continue;
      const quand = d.signature?.at || d.accordManuel?.at || d.accepteLe || d.updatedAt || d.createdAt || '';
      if (quand < debut || !PCMD.estCommandePlateaux(d, c.bySlug)) continue;
      await alerterPlateaux(d.id || id).catch(e => log.error?.('[plateaux repas]', e));
    }
    /* récap de la veille, à partir de 14 h 15 (heure de Paris) */
    const ici = new Date(now), heure = ici.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Paris' });
    if (heure < PCMD.RECAP_HEURE) return;
    const demain = new Date(now + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    if (await store.get('plateauxRecap/' + demain)) return;
    const reg = await pcReglages(), P = reg.personnes.filter(p => p.actif !== false && p.recap);
    if (reg.actif === false || !P.length) return;
    const cmds = (await pcListe()).filter(x => x.cmd.statut === 'accepte' && x.cmd.date === demain && !x.cmd.archive).map(x => x.cmd);
    const envois = [];
    if (cmds.length) for (const p of P) {
      const L = cmds.map(k => PCMD.pourPersonne(k, p)).filter(k => k.plateaux.length);
      if (!L.length) continue;
      const lien = `${SITE}/admin#/plateaux`;
      if (p.canaux.includes('sms') && p.tel) { const r = await brevo.sendSms({ to: p.tel, content: PCMD.recapSms(demain, L, p.contenu, lien) }).catch(e => ({ error: e.message })); envois.push({ nom: p.nom, canal: 'sms', ok: !r?.error }); }
      if (p.canaux.includes('email') && isEmail(p.email)) { const r = await brevo.sendEmail({ signature: false, to: p.email, name: p.nom, subject: `Récap plateaux repas de demain · ${dateFr(demain, { weekday: 'long', day: 'numeric', month: 'long' })}`, html: `<div style="font-family:Arial,sans-serif"><p>Voici tous les plateaux repas validés à livrer demain.</p>${L.map(k => PCMD.corpsHtml(k, p.contenu)).join('<br>')}</div>`, text: PCMD.recapSms(demain, L, p.contenu, lien) }).catch(e => ({ error: e.message })); envois.push({ nom: p.nom, canal: 'email', ok: !r?.error }); }
    }
    await store.set('plateauxRecap/' + demain, { at: new Date(now).toISOString(), commandes: cmds.length, envois });
  }
  app.locals.tourPlateaux = tourPlateaux;
  /* toutes les commandes de plateaux (signées ou en attente de signature) */
  async function pcListe() {
    const c = await cat.get();
    const [dv, fiches] = await Promise.all([store.list('devis'), store.list('plateauxCommandes')]);
    const F = new Map(fiches.map(x => [x.id, x.data]));
    const out = [];
    for (const { id, data: d } of dv) {
      if (!d || !['envoye', 'accepte'].includes(d.statut) || d.plateauxSupprime || !PCMD.estCommandePlateaux(d, c.bySlug)) continue;
      const x = await pcCommande(d.id || id);
      if (x) out.push({ cmd: { ...x.cmd, archive: d.plateauxArchive?.le || '' }, fiche: F.get(d.id || id) || null, demandeId: d.demandeId || '' });
    }
    return out.sort((a, b) => String(a.cmd.date || '9999').localeCompare(String(b.cmd.date || '9999')));
  }
  /* fiche de la commande ouverte depuis le SMS / l'e-mail, sans connexion ; ?v=cuisine ou livraison */
  app.get('/plateaux-commande/:token', wrap(async (req, res, next) => {
    if (!/^[\w-]{16,40}$/.test(req.params.token)) return next();
    const f = (await store.list('plateauxCommandes')).map(x => x.data).find(x => x?.token === req.params.token);
    const x = f && await pcCommande(f.devisId);
    if (!x) return next();
    const v = ['cuisine', 'livraison'].includes(req.query.v) ? req.query.v : 'tout';
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(PCMD.pageHtml(x.cmd, v, x.R));
  }));
  A.get('/plateaux', wrap(async (req, res) => {
    const c = await cat.get(), reg = await pcReglages();
    const L = await pcListe(), auj = aujourdhui();
    const jours = new Map();
    for (const x of L) if (x.cmd.statut === 'accepte' && x.cmd.date >= auj && !x.cmd.archive) { if (!jours.has(x.cmd.date)) jours.set(x.cmd.date, []); jours.get(x.cmd.date).push(x.cmd); }
    res.set('Cache-Control', 'no-store').json({
      aujourdhui: auj, reglages: reg, especes: CMDP.especesActif(c.reglages), virement: CMDP.virementActif(c.reglages), carte: CMDP.carteActif(c.reglages), compte: CMDP.compteActif(c.reglages), carteLien: !!CMDP.moyens(c.reglages).carte, sansStockMasques: !!c.reglages.plateauxSansStockMasques,
      vitrine: c.produits.filter(p => PCMD.estPlateau(p) && !(p.moisPlateau || []).includes('aucun')).map(p => ({ slug: p.slug, nom: PCMD.nomPlateau(p.titre), photo: p.photos?.[0]?.src || '', prixCents: p.prixCents ?? null, rupture: !!p.enRupture, masque: p.statut === 'masque' && !p.enRupture })).sort((a, b) => (a.masque - b.masque) || (a.rupture - b.rupture)),
      /* tous les plateaux, en vente, retirés ou masqués, avec leurs étiquettes : bulles de filtres du back-office (Jean-Luc, 2026-12-03) */
      gestion: (FM => c.produits.filter(p => PCMD.estPlateau(p) || CMDP.estCoffret(p)).map(p => ({ id: p.id || p.slug, slug: p.slug, nom: PCMD.nomPlateau(p.titre), photo: p.photos?.[0]?.src || '', prixCents: p.prixCents ?? null,
        /* coffrets et plateaux à partager vendus avec les plateaux repas (Jean-Luc, 2026-12-03) : « rupture » = retiré de la page Plateaux repas seulement */
        type: PCMD.estPlateau(p) ? 'plateau' : CMDP.partageDe(p) === 'coffret' ? 'coffret' : 'partage',
        etat: p.enRupture ? 'rupture' : p.statut === 'masque' || (p.moisPlateau || []).includes('aucun') ? 'masque' : !PCMD.estPlateau(p) && (p.horsPlateaux === true || p.prixCents == null) ? 'rupture' : 'vente', sansPrix: p.prixCents == null, regime: p.regime || '', halal: FM.halalDe(p), casher: FM.casherDe(p), allergenes: p.allergenes || [], sansAllergene: !!p.sansAllergene, allergenesAuto: !!p.allergenesAuto,
        temp: FM.temperatureDe(p), specialite: FM.specialiteDe(p), mois: (p.moisPlateau || []).filter(m => m !== 'aucun'),
        /* stock (Jean-Luc, 2026-12-05) */ stock: PCMD.estPlateau(p) ? SPL.normStock(p.stock) : undefined, stockCompteur: p.stockCompteur !== false, sansStock: !!p.sansStock })))(require('./plateaux-froids-monde')), contenus: PCMD.CONTENUS, capacite: await pcCapacite(), parJour: Object.fromEntries([...(await pcParJour())].filter(([k]) => k >= auj)), parJourPlateau: Object.fromEntries([...(await pcParJourPlateau())].filter(([k]) => k >= auj)), recapHeure: PCMD.RECAP_HEURE, brevo: !!brevo.live,
      plateaux: pcPlateauxCatalogue(c).map(p => ({ slug: p.slug, nom: PCMD.nomPlateau(p.titre), origine: CMDP.origineDe(p) || 'autre' })),
      personnesProposees: await personnesPrepa(),
      recap: [...jours].map(([date, cmds]) => ({ date, ...PCMD.recapJour(cmds) })),
      commandes: L.map(({ cmd, fiche, demandeId }) => ({ ...cmd, demandeId, lien: fiche?.token ? pcLien(fiche.token) : '', lienLivreur: fiche?.token ? plLienLivreur(fiche.token) : '', alerteLe: fiche?.alerteLe || '', envois: (fiche?.envois || []).slice(-20), livreur: fiche?.livreur || null, livreurEnvois: (fiche?.livreurEnvois || []).slice(-10), livreLe: fiche?.livreLe || '' })),
      livreurs: await plLivreurs(),
      plateauDuJour: { ...pdjDoc, champs: PDJM.CHAMPS, slug: PDJM.DU_JOUR_SLUG },
    });
  }));
  /* archiver des commandes cochées, puis les supprimer depuis « Archivées » (Jean-Luc, 2026-12-05).
     Archiver = retirée de la liste, du récap, de la capacité et des alertes ; le devis ne bouge pas, on peut la remettre.
     Supprimer (archivées seulement) : devis pas signé et sans facture → effacé (corbeille) ;
     devis signé ou facturé → gardé pour la compta et l'historique du client, mais plus jamais montré dans Plateaux repas. */
  const pcIds = b => [...new Set((Array.isArray(b?.ids) ? b.ids : []).map(String).filter(x => /^[\w-]{1,80}$/.test(x)))].slice(0, 500);
  A.post('/plateaux/archiver', sameSite, json, wrap(async (req, res) => {
    const ids = pcIds(req.body), on = req.body?.on !== false;
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins une commande.' });
    let n = 0;
    for (const id of ids) {
      const d = await store.get('devis/' + id);
      if (!d || !(await voitDoc(req, 'devis', id))) continue;
      if (on) d.plateauxArchive = { le: new Date().toISOString(), par: req.ctx.name || '' }; else delete d.plateauxArchive;
      await store.set('devis/' + id, d); n++;
      audit(req.ctx, on ? 'plateaux repas : commande archivée' : 'plateaux repas : commande remise', 'devis/' + id, d.numero || '');
    }
    res.json({ ok: true, n });
  }));
  A.post('/plateaux/supprimer', sameSite, json, wrap(async (req, res) => {
    if (!req.ctx.droits.effacerDevis) return refus(res, 'effacerDevis');
    const ids = pcIds(req.body);
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins une commande archivée.' });
    const factures = new Set((await store.list('factures')).map(f => f.data?.devisId).filter(Boolean));
    let effaces = 0, gardes = 0;
    for (const id of ids) {
      const d = await store.get('devis/' + id);
      if (!d || !d.plateauxArchive || !(await voitDoc(req, 'devis', id))) continue;
      if (d.statut === 'accepte' || factures.has(id)) {
        d.plateauxSupprime = { le: new Date().toISOString(), par: req.ctx.name || '' };
        await store.set('devis/' + id, d); gardes++;
        audit(req.ctx, 'plateaux repas : commande supprimée de la liste (devis signé gardé)', 'devis/' + id, d.numero || '');
      } else {
        await store.set('_corbeille/devis-' + id + '-' + Date.now(), { path: 'devis/' + id, data: d, par: req.ctx.name, at: new Date().toISOString() });
        await store.delete('devis/' + id); effaces++;
        audit(req.ctx, 'plateaux repas : commande supprimée (corbeille)', 'devis/' + id, d.numero || '');
      }
    }
    res.json({ ok: true, effaces, gardes });
  }));
  A.put('/plateaux/reglages', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const c = await cat.get();
    const reg = PCMD.nettoyerReglages(req.body || {}, c.produits.filter(p => PCMD.estPlateau(p)));
    await store.set('plateauxAlertes/reglages', { ...reg, majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
    audit(req.ctx, 'plateaux repas : qui prévenir', 'plateauxAlertes/reglages', `${reg.personnes.length} personne(s)`);
    res.json({ ok: true, reglages: reg });
  }));
  /* aperçu des messages, par personne, sur une commande imaginaire (ou la prochaine vraie commande) */
  A.post('/plateaux/apercu', sameSite, json, wrap(async (req, res) => {
    const c = await cat.get(), P = PCMD.nettoyerReglages({ personnes: req.body?.personnes || [] }, c.produits.filter(p => PCMD.estPlateau(p))).personnes;
    const demain = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const L = pcPlateauxCatalogue(c);
    /* commande imaginaire propre à chaque personne : tous SES plateaux (ex. les 3 chinois), sinon le menu type */
    res.json({ apercus: P.map(p => { const cmd = PCMD.exemple(L, demain, p.plateaux), k = PCMD.pourPersonne(cmd, p); const kk = k.plateaux.length ? k : { ...cmd, plateaux: cmd.plateaux.slice(0, 1), nbPlateaux: cmd.plateaux[0]?.qte || 0 }; return { id: p.id, sms: PCMD.sms(kk, p.contenu, `${SITE}/plateaux-commande/exemple`), sujet: PCMD.sujet(kk, p.contenu) }; }) });
  }));
  /* essai : commande imaginaire envoyée aux personnes (toutes, ou une seule) */
  A.post('/plateaux/essai', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const c = await cat.get(), reg = await pcReglages();
    const P = reg.personnes.filter(p => !req.body?.id || p.id === req.body.id);
    if (!P.length) return res.status(400).json({ error: 'Ajoutez d’abord une personne, puis enregistrez.' });
    const demain = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const L = pcPlateauxCatalogue(c), envois = [];
    /* chacun reçoit une commande d'essai avec TOUS les plateaux qu'il a cochés (avant : le même menu type de 2 plateaux
       pour tout le monde, d'où « un seul plateau chinois » pour Frank CHANG, Jean-Luc 2026-12-03) */
    for (const p of P) {
      const cmd = PCMD.exemple(L, demain, p.plateaux);
      envois.push(...await pcEnvoyer(cmd, { R: c.reglages, personnes: [{ ...p, plateaux: cmd.plateaux.some(x => p.plateaux.includes(x.slug)) ? p.plateaux : [] }], par: req.ctx.name }));
    }
    res.json({ ok: true, envois, brevo: !!brevo.live });
  }));
  /* « 🧾 Paiement après la livraison » (Jean-Luc, 2026-12-03) : la commande non payée devient « à régler après la livraison » (ou l'inverse) */
  A.post('/plateaux/:id/paye-apres', sameSite, json, wrap(async (req, res) => {
    const d = await store.get('devis/' + req.params.id); if (!d) return res.status(404).json({ error: 'Commande introuvable.' });
    const on = !!req.body?.on;
    await store.set('devis/' + d.id, { ...d, payeApres: on ? { at: new Date().toISOString(), par: req.ctx.name || '' } : null });
    audit(req.ctx, on ? 'plateaux : paiement après la livraison' : 'plateaux : paiement après la livraison annulé', 'devis/' + d.id, d.numero || '');
    res.json({ ok: true });
  }));
  /* « 🖨 Imprimer le bon de commande » (Jean-Luc, 2026-12-03) : bon A4 de la commande, signée ou pas encore ; ?imprimer=0 = sans lancer l'impression */
  A.get('/plateaux/:id/bon', wrap(async (req, res) => {
    const x = await pcCommande(req.params.id);
    if (!x) return res.status(404).type('text').send('Commande de plateaux introuvable.');
    const f = await store.get('plateauxCommandes/' + x.devis.id);
    let livreur = f?.livreur || null;
    if (livreur) { const l = (await plLivreurs()).find(z => z.id === livreur.id); livreur = { nom: l?.nom || livreur.nom, tel: l?.tel || '' }; }
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(PCMD.bonHtml(x.cmd, { R: x.R, devis: x.devis, livreur, livreLe: f?.livreLe || '', auto: req.query.imprimer !== '0' }));
  }));
  A.post('/plateaux/:id/renvoyer', sameSite, json, wrap(async (req, res) => {
    const envois = await alerterPlateaux(req.params.id, { force: true, par: req.ctx.name });
    if (!envois) return res.status(404).json({ error: 'Commande de plateaux introuvable.' });
    audit(req.ctx, 'plateaux repas : alerte renvoyée', 'devis/' + req.params.id, `${envois.length} message(s)`);
    res.json({ ok: true, envois });
  }));
  /* ---------- livreurs (Jean-Luc, 2026-12-01) : CRM › Plateaux repas › Livreurs ----------
     Liste `plateauxLivreurs/liste` { livreurs: [{id, nom, tel, email, canaux, actif}] }.
     Sur la fiche `plateauxCommandes/<devisId>` : livreur {id, nom}, livreurEnvois[], livreLe, livrePar.
     Attribuer un livreur l'avertit aussitôt (SMS et/ou e-mail) ; sa fiche /livraison-plateaux/:token (sans connexion)
     donne itinéraire, appel du client, montant à encaisser et le bouton « C'est livré ». */
  const plLivreurs = async () => PCMD.nettoyerLivreurs((await store.get('plateauxLivreurs/liste'))?.livreurs || []);
  const plLienLivreur = token => `${SITE}/livraison-plateaux/${token}`;
  async function plPrevenirLivreur(cmd, livreur, { token = '', R = {}, par = '' } = {}) {
    const lien = token ? plLienLivreur(token) : `${SITE}/livraison-plateaux/exemple`, out = [];
    if (livreur.canaux.includes('sms') && livreur.tel) {
      const r = await brevo.sendSms({ to: livreur.tel, content: PCMD.livreurSms(cmd, lien) }).catch(e => ({ error: e.message }));
      out.push({ at: new Date().toISOString(), nom: livreur.nom, canal: 'sms', a: livreur.tel, ok: !r?.error && !r?.skipped, erreur: r?.error || r?.skipped || '', par });
    }
    if (livreur.canaux.includes('email') && isEmail(livreur.email)) {
      const r = await brevo.sendEmail({ signature: false, to: livreur.email, name: livreur.nom, replyTo: R?.email, subject: `${cmd.essai ? 'ESSAI · ' : ''}Livraison plateaux repas · ${dateFr(cmd.date, { weekday: 'long', day: 'numeric', month: 'long' }) || 'date à fixer'} · ${cmd.client.societe || cmd.client.nom}`, html: PCMD.livreurEmailHtml(cmd, lien), text: PCMD.livreurSms(cmd, lien) }).catch(e => ({ error: e.message }));
      out.push({ at: new Date().toISOString(), nom: livreur.nom, canal: 'email', a: livreur.email, ok: !r?.error, erreur: r?.error || '', par });
    }
    return out;
  }
  /* attribue (ou retire) le livreur d'une commande, et le prévient */
  async function plAttribuer(devisId, livreurId, { par = '', prevenir = true } = {}) {
    const x = await pcCommande(devisId);
    if (!x) return { erreur: 'Commande de plateaux introuvable.', code: 404 };
    const fiche = await pcFiche(devisId);
    if (!livreurId) { await store.set('plateauxCommandes/' + devisId, { ...fiche, livreur: null }); return { ok: true, envois: [] }; }
    const l = (await plLivreurs()).find(p => p.id === livreurId);
    if (!l) return { erreur: 'Livreur introuvable : enregistrez-le d’abord dans l’onglet Livreurs.', code: 400 };
    if (!l.tel && !isEmail(l.email)) return { erreur: `Ajoutez le portable ou l’e-mail de ${l.nom}.`, code: 400 };
    const envois = prevenir ? await plPrevenirLivreur(x.cmd, l, { token: fiche.token, R: x.R, par }) : [];
    await store.set('plateauxCommandes/' + devisId, { ...fiche, livreur: { id: l.id, nom: l.nom, le: new Date().toISOString(), par }, livreurEnvois: [...(fiche.livreurEnvois || []), ...envois].slice(-50) });
    return { ok: true, envois, livreur: l };
  }
  A.put('/plateaux/livreurs', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const livreurs = PCMD.nettoyerLivreurs(req.body?.livreurs);
    await store.set('plateauxLivreurs/liste', { livreurs, majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
    audit(req.ctx, 'plateaux repas : livreurs', 'plateauxLivreurs/liste', `${livreurs.length} livreur(s)`);
    res.json({ ok: true, livreurs });
  }));
  A.post('/plateaux/livreurs/essai', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const l = (await plLivreurs()).find(p => p.id === req.body?.id);
    if (!l) return res.status(400).json({ error: 'Enregistrez d’abord ce livreur.' });
    if (!l.tel && !isEmail(l.email)) return res.status(400).json({ error: `Ajoutez le portable ou l’e-mail de ${l.nom}.` });
    const c = await cat.get(), demain = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const cmd = { ...PCMD.exemple(pcPlateauxCatalogue(c), demain), encaisserCents: 18900 };
    const envois = await plPrevenirLivreur(cmd, l, { R: c.reglages, par: req.ctx.name });
    res.json({ ok: true, envois, brevo: !!brevo.live, apercu: PCMD.livreurSms(cmd, `${SITE}/livraison-plateaux/exemple`) });
  }));
  A.post('/plateaux/:id/livreur', sameSite, json, wrap(async (req, res) => {
    const r = await plAttribuer(req.params.id, String(req.body?.livreurId || ''), { par: req.ctx.name || '', prevenir: req.body?.prevenir !== false });
    if (r.erreur) return res.status(r.code).json({ error: r.erreur });
    audit(req.ctx, 'plateaux repas : livreur', 'devis/' + req.params.id, r.livreur ? `${r.livreur.nom} · ${r.envois.length} message(s)` : 'livreur retiré');
    res.json(r);
  }));
  /* « Envoyer la tournée » : chaque livreur reçoit à nouveau ses commandes du jour */
  A.post('/plateaux/tournee', sameSite, json, wrap(async (req, res) => {
    const date = String(req.body?.date || '');
    const L = (await pcListe()).filter(x => x.cmd.statut === 'accepte' && x.cmd.date === date && x.fiche?.livreur?.id);
    let n = 0;
    for (const x of L) { const r = await plAttribuer(x.cmd.devisId, x.fiche.livreur.id, { par: req.ctx.name || '' }); n += r.envois?.length || 0; }
    audit(req.ctx, 'plateaux repas : tournée envoyée', 'plateauxCommandes', `${date} · ${L.length} livraison(s)`);
    res.json({ ok: true, livraisons: L.length, messages: n });
  }));
  /* ---------- Mise à disposition de plateaux chez les restaurateurs (Jean-Luc, 2026-12-03) ----------
     Dépôts, reprises et comptages de plateaux vides par restaurateur, comparés aux plateaux qu'on lui fait remplir (server/plateaux-prets.js) */
  const PPR = require('./plateaux-prets');
  const pprListe = async () => (await store.list('plateauxPrets')).map(x => ({ ...x.data, id: x.data?.id || x.id })).filter(x => x && x.nom).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  /* état d'un restaurateur (pour le SMS envoyé juste après un mouvement) */
  async function pprEtat(p) {
    const c = await cat.get(), reg = await pcReglages(), tous = c.produits.filter(x => PCMD.estPlateau(x));
    const slugs = (p.plateaux || []).length ? p.plateaux : PPR.plateauxAuto(p.nom, tous, reg.personnes || []);
    return PPR.etat(p, (await pcListe()).map(x => x.cmd).filter(k => k.statut === 'accepte'), { slugs, aujourdhui: aujourdhui() });
  }
  /* portable du livreur : la liste des livreurs, sinon la fiche de l'équipe */
  async function pprTelLivreur(nom) {
    const n = PPR.norm(nom); if (!n) return '';
    const l = (await plLivreurs()).find(x => PPR.norm(x.nom) === n);
    if (l?.tel) return l.tel;
    return (await personnesPrepa()).find(x => PPR.norm(x.nom) === n)?.tel || '';
  }
  /* envoie le SMS d'un mouvement au restaurateur et le garde dans ses échanges */
  async function pprSms(id, mid, par = '', { correction = false } = {}) {
    const p = await store.get('plateauxPrets/' + id);
    const m = p && (p.mouvements || []).find(x => x.id === mid);
    if (!m) return { erreur: 'Ligne introuvable.', code: 404 };
    if (!p.tel) return { erreur: `Ajoutez le portable de ${p.nom} dans sa fiche pour lui envoyer le SMS.`, code: 400 };
    const e = await pprEtat(p), h = e.historique.find(x => x.id === m.id);
    const texte = PPR.smsTexte(m, { tel: await pprTelLivreur(m.livreur), attendu: h ? h.solde : null, ecart: h?.ecart ?? null, correction });
    const r = await brevo.sendSms({ to: p.tel, content: texte }).catch(err => ({ error: err.message }));
    const ech = { id: 'sm' + rid(8), at: new Date().toISOString(), canal: 'sms', a: p.tel, texte, mouvementId: m.id, ok: !r?.error && !r?.skipped, erreur: r?.error || r?.skipped || '', test: !brevo.live, par };
    const p2 = (await store.get('plateauxPrets/' + id)) || p;
    await store.set('plateauxPrets/' + id, { ...p2, echanges: [...(p2.echanges || []), ech].slice(-500) });
    return { ok: true, echange: ech };
  }
  A.get('/plateaux/prets', wrap(async (req, res) => {
    const c = await cat.get(), auj = aujourdhui();
    const tous = c.produits.filter(p => PCMD.estPlateau(p));
    const reg = await pcReglages();
    const cmds = (await pcListe()).map(x => x.cmd).filter(k => k.statut === 'accepte');
    const parts = await pprListe();
    const nomsF = [...new Set(tous.flatMap(p => ACHATS.fournisseursDe(p)))];
    const TF = (await store.list('tarifsFournisseurs')).map(x => x.data).filter(Boolean);
    const propositions = [
      ...nomsF.map(n => ({ nom: n, source: 'fiche produit' })),
      ...TF.map(f => ({ nom: f.entreprise || [f.prenom, f.nom].filter(Boolean).join(' '), contact: [f.prenom, f.nom].filter(Boolean).join(' '), tel: f.portable || f.telephone || '', email: f.email || '', source: 'Validation tarifs' })),
      ...(reg.personnes || []).filter(p => p.contenu === 'cuisine' || (p.plateaux || []).length).map(p => ({ nom: p.nom, tel: p.tel || '', email: p.email || '', source: 'Qui prévenir' })),
    ].filter(x => x.nom && !parts.some(p => PPR.norm(p.nom) === PPR.norm(x.nom)))
      .map(x => ({ ...x, plateaux: PPR.plateauxAuto(x.nom, tous, reg.personnes || []) }))
      .filter((x, i, L) => L.findIndex(y => PPR.norm(y.nom) === PPR.norm(x.nom)) === i);
    const livreurs = [...new Set([...(await plLivreurs()).map(l => l.nom), ...(await personnesPrepa()).filter(p => p.groupe !== 'Prestataires').map(p => p.nom)].filter(Boolean))];
    res.set('Cache-Control', 'no-store').json({
      aujourdhui: auj, types: PPR.TYPES, prixDefautCents: PPR.PRIX_DEFAUT_CENTS, bols: CB.BOLS, statutsContrat: CB.STATUTS, tailles: PPR.TAILLES, tailleTxt: PPR.TAILLE_TXT, livreurs, propositions,
      plateaux: tous.map(p => ({ slug: p.slug, nom: PCMD.nomPlateau(p.titre), masque: p.statut === 'masque' || (p.moisPlateau || []).includes('aucun') })).sort((a, b) => (a.masque - b.masque) || a.nom.localeCompare(b.nom, 'fr')),
      partenaires: parts.map(p => {
        const auto = PPR.plateauxAuto(p.nom, tous, reg.personnes || []);
        const slugs = (p.plateaux || []).length ? p.plateaux : auto;
        return { ...p, contrats: (p.contrats || []).map(cbPublic), auto: !(p.plateaux || []).length, slugs, etat: PPR.etat(p, cmds, { slugs, aujourdhui: auj }) };
      }),
    });
  }));
  A.post('/plateaux/prets/dicter', sameSite, json, wrap(async (req, res) => {
    const livreurs = [...new Set([...(await plLivreurs()).map(l => l.nom), ...(await personnesPrepa()).filter(p => p.groupe !== 'Prestataires').map(p => p.nom)].filter(Boolean))];
    res.json(PPR.analyserDictee(String(req.body?.texte || ''), { partenaires: await pprListe(), livreurs, aujourdhui: aujourdhui() }));
  }));
  A.post('/plateaux/prets', sameSite, json, wrap(async (req, res) => {
    const id = String(req.body?.id || '');
    const avant = id ? await store.get('plateauxPrets/' + id) : null;
    if (id && !avant) return res.status(404).json({ error: 'Restaurateur introuvable.' });
    const p = PPR.nettoyerPartenaire(req.body || {}, avant || {});
    if (!p.nom) return res.status(400).json({ error: 'Indiquez le nom du restaurateur.' });
    if ((await pprListe()).some(x => x.id !== p.id && PPR.norm(x.nom) === PPR.norm(p.nom))) return res.status(400).json({ error: `${p.nom} est déjà dans la liste.` });
    await store.set('plateauxPrets/' + p.id, { ...p, majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
    audit(req.ctx, avant ? 'plateaux prêtés : fiche modifiée' : 'plateaux prêtés : restaurateur ajouté', 'plateauxPrets/' + p.id, p.nom);
    res.json({ ok: true, partenaire: p });
  }));
  /* retirer plusieurs restaurateurs d'un coup (Jean-Luc, 2026-12-03) : seulement de ce suivi des plateaux, les fiches contacts / fournisseurs restent */
  A.post('/plateaux/prets/retirer', sameSite, json, peut('equipe'), wrap(async (req, res) => {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String))].slice(0, 200);
    const noms = [];
    for (const id of ids) { const p = await store.get('plateauxPrets/' + id); if (!p) continue; await store.delete('plateauxPrets/' + id); noms.push(p.nom); }
    if (noms.length) audit(req.ctx, 'plateaux prêtés : restaurateurs retirés', 'plateauxPrets', noms.join(', '));
    res.json({ ok: true, retires: noms.length });
  }));
  A.delete('/plateaux/prets/:id', sameSite, peut('equipe'), wrap(async (req, res) => {
    const p = await store.get('plateauxPrets/' + req.params.id);
    if (!p) return res.status(404).json({ error: 'Restaurateur introuvable.' });
    await store.delete('plateauxPrets/' + req.params.id);
    audit(req.ctx, 'plateaux prêtés : restaurateur retiré', 'plateauxPrets/' + req.params.id, p.nom);
    res.json({ ok: true });
  }));
  A.post('/plateaux/prets/:id/mouvements', sameSite, json, wrap(async (req, res) => {
    const p = await store.get('plateauxPrets/' + req.params.id);
    if (!p) return res.status(404).json({ error: 'Restaurateur introuvable.' });
    const m = PPR.nettoyerMouvement(req.body || {}, { par: req.ctx.name || '', aujourdhui: aujourdhui() });
    if (m.erreur) return res.status(400).json({ error: m.erreur });
    await store.set('plateauxPrets/' + p.id, { ...p, mouvements: [...(p.mouvements || []), m].slice(-2000) });
    audit(req.ctx, 'plateaux prêtés : ' + m.type, 'plateauxPrets/' + p.id, `${p.nom} · ${m.date} · ${m.nombre}${m.bols ? ' bols (' + PPR.bolsTxt(m.bols) + ')' : ''}${m.livreur ? ' · ' + m.livreur : ''}`);
    /* SMS automatique au restaurateur (sauf case décochée) : la trace de ce qu'il a reçu */
    const sms = req.body?.sms === false ? null : p.tel ? await pprSms(p.id, m.id, req.ctx.name || '') : { erreur: 'pas de portable' };
    res.json({ ok: true, mouvement: m, sms, brevo: !!brevo.live });
  }));
  A.post('/plateaux/prets/:id/mouvements/:mid/sms', sameSite, json, wrap(async (req, res) => {
    const r = await pprSms(req.params.id, req.params.mid, req.ctx.name || '');
    if (r.erreur) return res.status(r.code).json({ error: r.erreur });
    audit(req.ctx, 'plateaux prêtés : SMS renvoyé', 'plateauxPrets/' + req.params.id, r.echange.texte.slice(0, 120));
    res.json({ ...r, brevo: !!brevo.live });
  }));
  /* corriger une ligne déjà saisie (Jean-Luc, 2026-12-03 : « noté 10 livrés, en fait 5 ») : l'avant / après, qui, quand et pourquoi restent tracés */
  A.put('/plateaux/prets/:id/mouvements/:mid', sameSite, json, wrap(async (req, res) => {
    const p = await store.get('plateauxPrets/' + req.params.id);
    const m = p && (p.mouvements || []).find(x => x.id === req.params.mid);
    if (!m) return res.status(404).json({ error: 'Ligne introuvable.' });
    const n = PPR.nettoyerMouvement({ ...m, ...req.body, type: m.type }, { aujourdhui: aujourdhui(), ancien: !m.bols });
    if (n.erreur) return res.status(400).json({ error: n.erreur });
    const champs = ['date', 'nombre', 'livreur', 'note'], avant = {}, apres = {};
    for (const k of champs) if (String(m[k] ?? '') !== String(n[k] ?? '')) { avant[k] = m[k] ?? ''; apres[k] = n[k]; }
    if (n.bols && JSON.stringify(m.bols || {}) !== JSON.stringify(n.bols)) { avant.bols = m.bols || null; apres.bols = n.bols; }
    if (!Object.keys(apres).length) return res.status(400).json({ error: 'Rien n’a changé.' });
    if (!avant.nombre && avant.nombre !== 0) avant.nombre = m.nombre;
    const corr = { at: new Date().toISOString(), par: req.ctx.name || '', motif: String(req.body?.motif || '').replace(/\s+/g, ' ').trim().slice(0, 200), avant, apres };
    const m2 = { ...m, ...Object.fromEntries(champs.map(k => [k, n[k]])), ...(n.bols ? { bols: n.bols } : {}), corrections: [...(m.corrections || []), corr].slice(-50) };
    await store.set('plateauxPrets/' + p.id, { ...p, mouvements: p.mouvements.map(x => x.id === m.id ? m2 : x) });
    audit(req.ctx, 'plateaux prêtés : ligne corrigée', 'plateauxPrets/' + p.id, `${p.nom} · ${m.type} · ${Object.keys(apres).map(k => k === 'bols' ? `bols ${PPR.bolsTxt(avant.bols) || '—'} → ${PPR.bolsTxt(apres.bols)}` : `${k} ${avant[k]} → ${apres[k]}`).join(', ')}${corr.motif ? ' · ' + corr.motif : ''}`);
    const sms = req.body?.sms && p.tel ? await pprSms(p.id, m.id, req.ctx.name || '', { correction: true }) : null;
    res.json({ ok: true, mouvement: m2, sms, brevo: !!brevo.live });
  }));
  A.delete('/plateaux/prets/:id/mouvements/:mid', sameSite, wrap(async (req, res) => {
    const p = await store.get('plateauxPrets/' + req.params.id);
    const m = p && (p.mouvements || []).find(x => x.id === req.params.mid);
    if (!m) return res.status(404).json({ error: 'Ligne introuvable.' });
    await store.set('plateauxPrets/' + p.id, { ...p, mouvements: p.mouvements.filter(x => x.id !== m.id) });
    audit(req.ctx, 'plateaux prêtés : ligne effacée', 'plateauxPrets/' + p.id, `${p.nom} · ${m.type} ${m.date} · ${m.nombre}`);
    res.json({ ok: true });
  }));
  /* ---------- Contrat de dépôt de bols kraft chez un restaurateur (Jean-Luc, 2026-12-08, server/contrat-bols.js) ----------
     quantités par contenance (500 / 750 / 1 000 ml) saisies ici ; le restaurateur signe en ligne ; figé une fois signé */
  const CB = require('./contrat-bols');
  const cbPublic = c => { const { reponse, ...x } = c; return { ...x, reponse: reponse ? { ...reponse, signature: undefined } : null, lien: SITE + '/depot-bols/' + c.token, total: CB.totalBols(c), valeurCents: CB.valeurCents(c) }; };
  async function cbParToken(t) {
    if (!/^[\w-]{16,40}$/.test(t || '')) return null;
    for (const p of await pprListe()) { const c = (p.contrats || []).find(x => x.token === t); if (c) return { p, c }; }
    return null;
  }
  A.post('/plateaux/prets/:id/contrats', sameSite, json, wrap(async (req, res) => {
    const p = await store.get('plateauxPrets/' + req.params.id);
    if (!p) return res.status(404).json({ error: 'Restaurateur introuvable.' });
    const cid = String(req.body?.cid || ''), avant = cid ? (p.contrats || []).find(x => x.id === cid) : null;
    if (cid && !avant) return res.status(404).json({ error: 'Contrat introuvable.' });
    if (avant?.reponse) return res.status(400).json({ error: 'Ce contrat est signé : il ne peut plus changer. Faites un nouveau contrat pour un nouveau dépôt.' });
    const c = CB.nettoyerContrat(req.body || {}, avant || { email: p.email || '' }, { aujourdhui: aujourdhui() });
    if (!CB.totalBols(c)) return res.status(400).json({ error: 'Indiquez le nombre de bols kraft déposés (au moins une contenance).' });
    if (!avant) { c.par = req.ctx.name || ''; c.parEmail = req.ctx.email || ''; c.parId = req.ctx.uid || ''; }
    const p2 = (await store.get('plateauxPrets/' + p.id)) || p;
    const L = avant ? (p2.contrats || []).map(x => x.id === c.id ? c : x) : [...(p2.contrats || []), c];
    await store.set('plateauxPrets/' + p.id, { ...p2, contrats: L.slice(-100) });
    audit(req.ctx, avant ? 'contrat bols kraft modifié' : 'contrat bols kraft créé', 'plateauxPrets/' + p.id, `${p.nom} · ${CB.resumeBols(c)}`);
    res.json({ ok: true, contrat: cbPublic(c) });
  }));
  A.post('/plateaux/prets/:id/contrats/:cid/envoyer', sameSite, json, wrap(async (req, res) => {
    const p = await store.get('plateauxPrets/' + req.params.id);
    const c = p && (p.contrats || []).find(x => x.id === req.params.cid);
    if (!c) return res.status(404).json({ error: 'Contrat introuvable.' });
    if (c.reponse) return res.status(400).json({ error: 'Ce contrat est déjà signé.' });
    if (c.statut === 'annule') return res.status(400).json({ error: 'Ce contrat est annulé.' });
    const R = (await cat.get()).reglages || {}, E = R.entreprise || {}, lien = SITE + '/depot-bols/' + c.token;
    const email = isEmail(c.email) ? c.email : isEmail(p.email) ? p.email : '';
    if (!email && !p.tel) return res.status(400).json({ error: `Ajoutez l’e-mail ou le portable de ${p.nom} pour lui envoyer le contrat.` });
    const envoi = { at: new Date().toISOString(), par: req.ctx.name || '', test: !brevo.live };
    if (email) {
      const r = await brevo.sendEmail({ signature: req.ctx, to: email, name: p.contact || p.nom, replyTo: req.ctx.email || E.email || R.email, subject: `Contrat de dépôt de bols kraft · ${p.nom}`, html: CB.emailHtml({ c, p, R, lien, expediteur: req.ctx.name || '', siteUrl: SITE }), text: `Bonjour,\n\nContrat de dépôt de ${CB.totalBols(c)} bols kraft (${CB.resumeBols(c)}) à vérifier et signer : ${lien}\n\n${req.ctx.name || ''}` }).catch(e => ({ error: e.message }));
      envoi.email = email; envoi.emailOk = !r?.error && !r?.skipped; if (!envoi.emailOk) envoi.erreur = r?.error || r?.skipped || '';
    }
    if (p.tel && req.body?.sms !== false) {
      const r = await brevo.sendSms({ to: p.tel, content: CB.smsTexte(c, lien), lien: false }).catch(e => ({ error: e.message }));
      envoi.tel = p.tel; envoi.smsOk = !r?.error && !r?.skipped; if (!envoi.smsOk) envoi.erreur = [envoi.erreur, r?.error || r?.skipped].filter(Boolean).join(' · ');
    }
    if (!envoi.emailOk && !envoi.smsOk) return res.status(502).json({ error: 'Le contrat n’est pas parti : ' + (envoi.erreur || 'erreur d’envoi') + '. Vous pouvez copier le lien et l’envoyer vous-même.' });
    const p2 = (await store.get('plateauxPrets/' + p.id)) || p;
    const c2 = { ...c, statut: 'envoye', envois: [...(c.envois || []), envoi].slice(-20) };
    await store.set('plateauxPrets/' + p.id, { ...p2, contrats: (p2.contrats || []).map(x => x.id === c.id ? c2 : x) });
    audit(req.ctx, 'contrat bols kraft envoyé', 'plateauxPrets/' + p.id, `${p.nom} · ${[envoi.email, envoi.tel].filter(Boolean).join(' · ')}`);
    res.json({ ok: true, contrat: cbPublic(c2), envoi, brevo: !!brevo.live });
  }));
  A.delete('/plateaux/prets/:id/contrats/:cid', sameSite, wrap(async (req, res) => {
    const p = await store.get('plateauxPrets/' + req.params.id);
    const c = p && (p.contrats || []).find(x => x.id === req.params.cid);
    if (!c) return res.status(404).json({ error: 'Contrat introuvable.' });
    /* un contrat signé est gardé (annulé seulement) ; un brouillon ou un envoi non signé s'efface */
    const L = c.reponse ? p.contrats.map(x => x.id === c.id ? { ...x, statut: 'annule', annuleLe: new Date().toISOString(), annulePar: req.ctx.name || '' } : x) : p.contrats.filter(x => x.id !== c.id);
    await store.set('plateauxPrets/' + p.id, { ...p, contrats: L });
    audit(req.ctx, c.reponse ? 'contrat bols kraft annulé' : 'contrat bols kraft effacé', 'plateauxPrets/' + p.id, `${p.nom} · ${CB.resumeBols(c)}`);
    res.json({ ok: true });
  }));
  /* aperçu (équipe) d'un contrat type, sans rien enregistrer */
  app.get('/depot-bols/:token', wrap(async (req, res, next) => {
    const R = (await cat.get()).reglages || {};
    if (req.params.token === 'apercu' && isTeam(req)) return res.set('Cache-Control', 'no-store').type('html').send(CB.pageHtml({ c: CB.nettoyerContrat({ bols: { 500: 200, 750: 100, 1000: 50 } }), p: { nom: 'Restaurant exemple', contact: 'Prénom NOM' }, R, token: 'apercu', siteUrl: SITE }));
    const x = await cbParToken(req.params.token);
    if (!x) return next();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(CB.pageHtml({ c: x.c, p: x.p, R, token: x.c.token, siteUrl: SITE, equipe: isTeam(req) }));
  }));
  app.post('/api/depot-bols/:token', sameSite, express.json({ limit: '1mb' }), wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const x = await cbParToken(req.params.token);
    if (!x || x.c.statut === 'annule') return res.status(404).json({ error: 'Ce lien n’est plus valable : appelez-nous.' });
    if (x.c.reponse) return res.status(409).json({ error: 'Ce contrat est déjà signé.' });
    const r = CB.lireReponse(req.body || {});
    if (r.erreur) return res.status(400).json({ error: r.erreur });
    r.reponse.responsable = nomPropre(r.reponse.responsable);
    const p2 = (await store.get('plateauxPrets/' + x.p.id)) || x.p;
    const c2 = { ...x.c, reponse: r.reponse, statut: 'signe', rempliLe: new Date().toISOString(), rempliIp: req.ip || '' };
    await store.set('plateauxPrets/' + x.p.id, { ...p2, contrats: (p2.contrats || []).map(k => k.id === c2.id ? c2 : k) });
    log.log?.(`[bols kraft] contrat signé : ${x.p.nom}`);
    const sms = `Contrat de depot de ${CB.totalBols(c2)} bols kraft signe par ${x.p.nom} (${r.reponse.signNom}).`;
    const html = `<p>${esc(sms)}</p><p><a href="${esc(SITE + '/admin#/plateaux/prets')}">Ouvrir dans le CRM</a> · <a href="${esc(SITE + '/depot-bols/' + c2.token)}">Voir le contrat signé</a></p>`;
    try {
      if (c2.parEmail && isEmail(c2.parEmail)) await brevo.sendEmail({ signature: false, to: c2.parEmail, name: c2.par, subject: `Contrat de dépôt de bols kraft signé : ${x.p.nom}`, html, text: sms });
      const u = c2.parId ? await store.get('_users/' + c2.parId).catch(() => null) : null;
      if (u?.portable) await brevo.sendSms({ to: u.portable, content: sms, lien: false });
    } catch (e) { log.error?.(e); }
    res.json({ ok: true });
  }));
  const plFicheParToken = async token => /^[\w-]{16,40}$/.test(token) ? (await store.list('plateauxCommandes')).map(x => x.data).find(x => x?.token === token) : null;
  app.get('/livraison-plateaux/:token', wrap(async (req, res, next) => {
    const f = await plFicheParToken(req.params.token);
    const x = f && await pcCommande(f.devisId);
    if (!x) return next();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(PCMD.livreurPageHtml(x.cmd, { token: f.token, livreLe: f.livreLe || '', livreur: f.livreur?.nom || '' }));
  }));
  app.post('/api/livraison-plateaux/:token/livre', sameSite, wrap(async (req, res) => {
    const f = await plFicheParToken(req.params.token);
    const x = f && await pcCommande(f.devisId);
    if (!x) return res.status(404).json({ error: 'Livraison introuvable.' });
    if (!f.livreLe) {
      const fiche = { ...((await store.get('plateauxCommandes/' + f.devisId)) || f), livreLe: new Date().toISOString(), livrePar: f.livreur?.nom || 'livreur' };
      await store.set('plateauxCommandes/' + f.devisId, fiche);
      log.log?.(`[plateaux repas] ${x.cmd.numero} livré (${fiche.livrePar})`);
    }
    res.json({ ok: true });
  }));
  /* packs d'organisation (kits de mise en place internes, jamais sur le site) : collection `kits`, remplie une fois depuis server/kits.js */
  const KITS = require('./kits');
  async function kitsListe() {
    let L = (await store.list('kits')).map(x => x.data).filter(Boolean);
    if (!L.length && !(await store.get('_migr/kits'))) { for (const k of KITS.KITS) await store.set('kits/' + k.id, { ...k, creeLe: new Date().toISOString() }); await store.set('_migr/kits', { at: new Date().toISOString() }); L = KITS.KITS; }
    return L.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }
  A.get('/prepa-kits', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ kits: await kitsListe() })));
  A.post('/prepa-kits', sameSite, json, wrap(async (req, res) => {
    const k = KITS.nettoyerKit(req.body || {}, 'k' + rid(8));
    await store.set('kits/' + k.id, { ...k, creeLe: new Date().toISOString(), par: req.ctx.name || '' });
    audit(req.ctx, 'pack d’organisation créé', 'kits/' + k.id, k.nom); res.json({ kit: k });
  }));
  A.put('/prepa-kits/:id', sameSite, json, wrap(async (req, res) => {
    const avant = await store.get('kits/' + req.params.id); if (!avant) return res.status(404).json({ error: 'Pack introuvable.' });
    const k = KITS.nettoyerKit(req.body || {}, avant.id);
    await store.set('kits/' + k.id, { ...avant, ...k, majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
    audit(req.ctx, 'pack d’organisation modifié', 'kits/' + k.id, k.nom); res.json({ kit: k });
  }));
  A.delete('/prepa-kits/:id', sameSite, wrap(async (req, res) => {
    const avant = await store.get('kits/' + req.params.id); if (!avant) return res.status(404).json({ error: 'Pack introuvable.' });
    await store.delete('kits/' + req.params.id); audit(req.ctx, 'pack d’organisation supprimé', 'kits/' + req.params.id, avant.nom); res.json({ ok: true });
  }));
  /* ---------- Gestion des stocks à la voix (Jean-Luc, 2026-12-06) : server/stocks.js ---------- */
  SL.routes({ app, A, store, wrap, sameSite, json, audit, brevo, SITE, setCookie, adminHtml: () => adminHtml(), nomPropre });
  const voixGoogle = require('./voix').routes({ app, A, store, wrap, sameSite, json, limiter, log, env, peutAdmin: req => !!(req.ctx.droits?.admin || req.ctx.role === 'manager') });
  /* avatar réaliste de Barbara : visage Simli + voix ElevenLabs (Jean-Luc, 2026-12-12), server/avatar.js */
  const AVATAR = require('./avatar').routes({ A, store, wrap, sameSite, json, limiter, log, env, estProprio: ctx => CONSO.estProprio(ctx, env), audit, voixGoogle, uploadDir, sante: SANTE });
  /* 🩺 Santé de Barbara (propriétaire, Mon espace) : soucis en cours, minutes Simli, crédits ElevenLabs ; crédits relus toutes les 3 h */
  A.get('/barbara/sante', wrap(async (req, res) => {
    if (!CONSO.estProprio(req.ctx, env)) return res.status(403).json({ error: 'Réservé au propriétaire.' });
    const [soucis, avatar, eleven] = await Promise.all([SANTE.lire(), AVATAR.etat(), AVATAR.abonnementEleven(true)]);
    res.set('Cache-Control', 'no-store').json({ soucis, avatar, eleven, ia: !!ia.actif });
  }));
  if (!opts.noTimers && env.JP_NO_TIMERS !== '1') setInterval(() => AVATAR.abonnementEleven(true).catch(() => {}), 3 * 3600e3).unref?.();
  require('./stocks').routes(A, { store, cat, ia, IAjson: IA.json, wrap, sameSite, json, audit, log, aujourdhui, plateauxMetro: () => metroListe(), kits: () => kitsListe(), peutStock: peut('stock'), photosEnLigne: (!opts.noTimers && env.JP_NO_TIMERS !== '1') || opts.photosEnLigne ? require('./photos-fournisseurs').creer({ ...require('./stocks'), ...(opts.photosEnLigne || {}) }) : null, alerter: alerterEquipe, brevo, apresSortieBarbara,
    plateauxRepas: async () => (await cat.get()).produits.filter(p => SPL.estPlateau(p) && SPL.normStock(p.stock) != null).map(p => ({ slug: p.slug, nom: titreTexte(p.titre || ''), stock: SPL.normStock(p.stock) })) });
  /* ---------- Plateaux des cocktails et buffets (Jean-Luc, 2026-12-03) : server/plateaux-metro.js ----------
     Une liste des plateaux achetés (nom, fournisseur, pièces par plateau : « metro/plateaux ») ; pour chaque formule, les plateaux
     cochés et les pièces par personne (« metroFormules/<slug> ») ; le bon de préparation donne le nombre de plateaux à sortir. */
  const PM = require('./plateaux-metro');
  const metroListe = async () => {
    const d = await store.get('metro/plateaux'); if (!d) return PM.listeDepart();
    /* une seule fois (Jean-Luc, 2026-12-03) : plateaux classés salé / sucré, et 2 plateaux sucrés de test ajoutés s'il n'y en a aucun */
    if (!d.sucres1) {
      const L = PM.netteListe(d.plateaux || []);
      if (!L.some(x => x.type === 'sucre')) L.push(...PM.DEPART_SUCRES().filter(x => !L.some(y => y.id === x.id)));
      await store.set('metro/plateaux', { ...d, plateaux: L, sucres1: new Date().toISOString() });
      return L;
    }
    return PM.netteListe(d.plateaux || []);
  };
  const metroFormule = async p => { const f = await store.get('metroFormules/' + p.slug); return f ? { ...PM.nette(f), enregistree: true, majLe: f.majLe || '', majPar: f.majPar || '' } : PM.depart(p); };
  /* grilles des formules d'un bon (par slug), pour le calcul du nombre de plateaux */
  async function metroGrilles(lignes = [], bySlug = new Map()) {
    const L = await metroListe(), g = {};
    for (const l of lignes || []) {
      if (!l?.produit || g[l.produit]) continue;
      const p = bySlug.get(l.produit); if (!p) continue;
      const f = await store.get('metroFormules/' + l.produit);
      if (!f && !PM.estFormule(p)) continue;
      const gr = PM.grille(f ? PM.nette(f) : PM.depart(p), L);
      /* animations sucrées cochées dans la formule (Jean-Luc, 2026-12-04) : affichées sur la prépa et le bon à préparer */
      const nf = f?.efface ? {} : PM.nette(f || {}), titres = L2 => (L2 || []).map(s => bySlug.get(s)).filter(Boolean).map(a => String(a.titre || '').replace(/\*\*/g, ''));
      gr.animations = titres(nf.animations);
      /* animations salées (Jean-Luc, 2026-12-08) : choix distinct des sucrées */
      gr.animationsSalees = titres(nf.animationsSalees);
      if (gr.plateaux.length || gr.animations.length || gr.animationsSalees.length) g[l.produit] = gr;
    }
    return g;
  }
  const metroBon = async (lignes, bySlug) => PM.pourBon(lignes, await metroGrilles(lignes, bySlug));
  A.get('/metro', wrap(async (req, res) => {
    const prod = (await store.list('produits')).map(d => d.data).filter(Boolean);
    const mf = await store.list('metroFormules'), enr = new Set(mf.map(d => d.id)), effacees = new Set(mf.filter(d => d.data?.efface).map(d => d.id));
    const F = [];
    for (const p of prod.filter(p => p.slug && !effacees.has(p.slug) && (PM.estFormule(p) || enr.has(p.slug))).sort((a, b) => (a.statut === 'masque') - (b.statut === 'masque') || String(a.rubrique).localeCompare(String(b.rubrique)) || (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.titre).localeCompare(String(b.titre), 'fr'))) {
      F.push({ slug: p.slug, id: p.id || p.slug, titre: String(p.titre || '').replace(/\*\*/g, ''), photo: p.photos?.[0]?.src || '', rubrique: p.rubrique, statut: p.statut || 'visible', min: p.min || null, piecesTitre: PM.piecesDuProduit(p), prixCents: p.prixCents ?? null, tva: p.tva ?? 10, unite: p.unite || '', compo: await metroFormule(p) });
    }
    const liste = await metroListe(), deja = new Set(F.map(f => f.slug));
    /* autres fiches du catalogue qu'on peut ajouter à « Vos formules » (Jean-Luc, 2026-12-03 : formule Élégance) */
    const autres = prod.filter(p => p.slug && p.titre && !p.fusionneDans && !deja.has(p.slug)).map(p => ({ slug: p.slug, id: p.id || p.slug, titre: String(p.titre).replace(/\*\*/g, ''), photo: p.photos?.[0]?.src || '', rubrique: p.rubrique, statut: p.statut || 'visible', min: p.min || null, piecesTitre: PM.piecesDuProduit(p) })).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
    /* toutes les animations sucrées du catalogue (rubrique Animations sucrées, section « Nos animations »), à cocher dans une formule */
    const animations = prod.filter(p => p.slug && p.titre && !p.fusionneDans && (p.rubrique === 'douceurs' || (p.autresRubriques || []).includes('douceurs')) && p.rangement === 'animations' && !PM.estFormule(p))
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.titre).localeCompare(String(b.titre), 'fr'))
      .map(p => ({ slug: p.slug, id: p.id || p.slug, titre: String(p.titre).replace(/\*\*/g, ''), photo: p.photos?.[0]?.src || '', prixCents: p.prixCents ?? null, unite: p.unite || '', statut: p.statut || 'visible' }));
    /* toutes les animations salées du catalogue (rubrique Animations salées : bar à saumon, bar à foie gras, bar à huîtres…), Jean-Luc 2026-12-08 */
    const animationsSalees = prod.filter(p => p.slug && p.titre && !p.fusionneDans && (p.rubrique === 'animations-salees' || (p.autresRubriques || []).includes('animations-salees')) && !PM.estFormule(p) && !/^\s*(pack|forfait)\b/i.test(String(p.titre)))
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.titre).localeCompare(String(b.titre), 'fr'))
      .map(p => ({ slug: p.slug, id: p.id || p.slug, titre: String(p.titre).replace(/\*\*/g, ''), photo: p.photos?.[0]?.src || '', prixCents: p.prixCents ?? null, unite: p.unite || '', statut: p.statut || 'visible' }));
    const animCouts = (await store.get('metro/animationsCout'))?.couts || {};
    res.set('Cache-Control', 'no-store').json({ compoMetro: [...require('./metro-compositions'), ...require('./gourmanding-compositions')], animations, animationsSalees, familles: PM.FAMILLES, animCouts, estimations: PM.estimations(liste, F), tvaPlateaux: PM.TVA_PLATEAUX, historique: ((await store.get('metro/historique'))?.lignes || []).slice(0, 500), reprise: await store.get('metro/repriseDescriptions'), allergenesReprise: await store.get('metro/allergenesReprise'), autres, plateaux: liste, formules: F, fournisseurs: [...new Set([...PM.FOURNISSEURS, ...liste.flatMap(x => (x.offres || []).map(o => o.fournisseur)).filter(Boolean)])], depart: !(await store.get('metro/plateaux')) });
  }));
  /* masquer / réafficher / effacer des formules de « Vos formules » (Jean-Luc, 2026-12-04 : « un petit carré devant chaque formule… la masquer, et l'effacer si on veut »)
     effacer = retirée de la liste avec ses plateaux cochés ; la fiche du catalogue n'est pas touchée, on peut la remettre par « Une formule manque ? » */
  A.post('/metro/formules', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const b = req.body || {}, qui = req.ctx.name || '', at = new Date().toISOString(), action = b.action;
    if (!['masquer', 'afficher', 'effacer'].includes(action)) return res.status(400).json({ error: 'Action inconnue.' });
    const slugs = [...new Set((Array.isArray(b.slugs) ? b.slugs : []).filter(s => /^[\w-]{1,160}$/.test(s)))].slice(0, 300);
    const bySlug = new Map((await store.list('produits')).map(d => d.data).filter(p => p?.slug).map(p => [p.slug, p]));
    for (const slug of slugs) {
      const avant = await store.get('metroFormules/' + slug), p = bySlug.get(slug);
      if (action === 'effacer') { await store.set('metroFormules/' + slug, { efface: true, piecesParPers: null, piecesSalees: null, plateaux: [], majLe: at, majPar: qui }); continue; }
      const c = avant && !avant.efface ? PM.nette(avant) : p ? PM.depart(p) : PM.nette({});
      delete c.prerempli; if (action === 'masquer') c.masque = true; else delete c.masque;
      await store.set('metroFormules/' + slug, { ...c, majLe: at, majPar: qui });
    }
    audit(req.ctx, `formules de plateaux : ${action}`, 'metro/formules', slugs.join(', ').slice(0, 300));
    res.json({ ok: true, n: slugs.length });
  }));
  /* « ✨ Cocher d'après la composition » d'un plateau acheté (Jean-Luc, 2026-12-08) : allergènes probables, à vérifier */
  A.post('/metro/allergenes-proposes', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const b = req.body || {};
    res.json({ allergenes: PM.allergenesRecette({ nom: String(b.nom || '').slice(0, 200), composition: String(b.composition || '').slice(0, 4000), type: b.type, famille: b.famille }) });
  }));
  /* mise à jour partielle de plateaux (Barbara, Jean-Luc 2026-12-14) : seulement les cases données, mêmes droits que l'écran
     (Produits ; Modifier les prix pour les prix), historique des prix d'achat comme à l'enregistrement de la liste */
  A.post('/metro/plateaux/maj', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const qui = req.ctx.name || '', at = new Date().toISOString();
    const lignes = (Array.isArray(req.body?.lignes) ? req.body.lignes : []).slice(0, 200);
    if (lignes.some(l => l?.champs && ('venteCents' in l.champs || l.champs.achatCents != null)) && !req.ctx.droits?.prix) return res.status(403).json({ error: 'Il faut le droit « Modifier les prix » pour changer un prix.' });
    const avant = await metroListe(), parId = new Map(avant.map(x => [x.id, x])); let n = 0;
    const apres = avant.map(x => { const l = lignes.find(y => y?.id === x.id); if (!l?.champs) return x; n++; return PM.majPlateau(x, l.champs); });
    if (!n) return res.status(404).json({ error: 'Plateau introuvable.' });
    const nouv = PM.netteListe(apres), ch = PM.changementsPrix(avant, nouv, { at, par: qui });
    await store.set('metro/plateaux', { ...(await store.get('metro/plateaux') || {}), plateaux: nouv, majLe: at, majPar: qui });
    if (ch.length) { const h = (await store.get('metro/historique'))?.lignes || []; await store.set('metro/historique', { lignes: [...ch.reverse(), ...h].slice(0, 3000) }); }
    audit(req.ctx, 'plateaux modifiés', 'metro/plateaux', lignes.map(l => parId.get(l?.id)?.nom).filter(Boolean).join(', ').slice(0, 300));
    if (ch.length) require('./achat-manquant').completerDevis(store).catch(e => log.error?.('[achat plateaux]', e)); /* devis sans prix d'achat : repris du plateau */
    res.json({ ok: true, n });
  }));
  A.put('/metro', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const b = req.body || {}, qui = req.ctx.name || '', at = new Date().toISOString();
    let n = 0;
    if (Array.isArray(b.plateaux)) {
      const avantL = await metroListe(), nouv = PM.netteListe(b.plateaux), ch = PM.changementsPrix(avantL, nouv, { at, par: qui });
      /* un onglet ouvert avant le remplissage automatique des allergènes renvoie des cases vides : on garde ceux proposés,
         sauf si la personne a touché aux cases de ce produit (alTouche, envoyé par le back-office) */
      const touche = new Set(b.plateaux.filter(x => x?.alTouche).map(x => x.id)), avantM = new Map(avantL.map(x => [x.id, x]));
      for (const x of nouv) { const a = avantM.get(x.id); if (!(x.allergenes || []).length && !x.sansAllergene && !touche.has(x.id) && a?.allergenesAuto && (a.allergenes || []).length) { x.allergenes = a.allergenes; x.allergenesAuto = true; } }
      await store.set('metro/plateaux', { plateaux: nouv, majLe: at, majPar: qui, sucres1: at }); n++;
      if (ch.length) { const h = (await store.get('metro/historique'))?.lignes || []; await store.set('metro/historique', { lignes: [...ch.reverse(), ...h].slice(0, 3000) }); }
      if (ch.length) require('./achat-manquant').completerDevis(store).catch(e => log.error?.('[achat plateaux]', e)); /* devis sans prix d'achat : repris du plateau */
    }
    /* coût d'achat HT par personne des animations sucrées (Jean-Luc, 2026-12-04 : seulement les prix par personne, un forfait n'est pas compté) */
    if (b.animCouts && typeof b.animCouts === 'object') {
      const couts = {}; for (const [s, c] of Object.entries(b.animCouts).slice(0, 200)) { const n = Math.round(+c); if (/^[\w-]{1,160}$/.test(s) && c !== null && c !== '' && Number.isFinite(n) && n >= 0) couts[s] = n; }
      await store.set('metro/animationsCout', { couts, majLe: at, majPar: qui }); n++;
    }
    const ids = new Set((await metroListe()).map(x => x.id));
    for (const [slug, f] of Object.entries(b.formules || {}).slice(0, 200)) {
      if (!/^[\w-]{1,160}$/.test(slug)) continue;
      const c = PM.nette(f); c.plateaux = c.plateaux.filter(x => ids.has(x.id));
      await store.set('metroFormules/' + slug, { ...c, majLe: at, majPar: qui }); n++;
    }
    cat.invalidate?.(); /* allergènes des formules recalculés pour le site et les devis */
    audit(req.ctx, 'plateaux des cocktails et buffets enregistrés', 'metro/plateaux', `${n} enregistrement${n > 1 ? 's' : ''}`);
    res.json({ ok: true });
  }));
  A.get('/prepa', wrap(async (req, res) => {
    const [dv, fa, dem, bons, vis, ret, drE] = await Promise.all([store.list('devis'), store.list('factures'), store.list('demandes'), store.list('prepas'), visibles(req), store.list('prepasRetires'), store.list('deroulesEnvois')]);
    /* dernier déroulé envoyé pour chaque devis (écran Déroulé client › À envoyer, Jean-Luc 2026-12-14) */
    const drDe = new Map(); for (const e of drE.map(x => x.data).filter(e => e?.devisId).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) if (e.statut !== 'annule' || !drDe.has(e.devisId)) drDe.set(e.devisId, e);
    const retire = new Set(ret.map(x => x.id)), etats = new Map((await store.list('prepasEtat')).map(x => [x.id, x.data || {}]));
    const cautions = new Map((await store.list('prepasCaution')).map(x => [x.id, x.data || {}]));
    const facDe = new Map(), regDe = new Map(), payeeDe = new Set(); for (const f of fa.map(x => x.data).filter(f => f?.devisId && f.type !== 'avoir' && !f.annuleeParAvoir)) { facDe.set(f.devisId, f.numero); const e = FAC.etat(f); regDe.set(f.devisId, (regDe.get(f.devisId) || 0) + (e.regleCents || 0)); if (e.payee && f.type !== 'acompte') payeeDe.add(f.devisId); }
    /* « Payé » / « À régler » (Jean-Luc, 2026-12-03) : le paiement ne décide pas de l'arrivée dans la liste, il est seulement affiché */
    /* 4 états (Jean-Luc, 2026-12-08) : ✅ Payé · Acompte reçu + Solde à devoir · Aucun règlement (+ « payé après la livraison » si coché) */
    const paiementPrepa = d => {
      const ttc = totaux(d).ttcCents, recu = (regDe.get(d.id) || 0) + FAC.payeRepris(d), reste = Math.max(0, ttc - recu), apres = !!d.payeApres;
      if (d.regle || d.commandeDirecte?.payeLe || payeeDe.has(d.id) || (ttc > 0 && reste === 0)) return { paye: true, etat: 'paye' };
      return recu > 0 ? { paye: false, etat: 'acompte', recuCents: recu, resteCents: reste, partiel: true, apres } : { paye: false, etat: 'aucun', recuCents: 0, resteCents: reste, partiel: false, apres };
    };
    const demSt = new Map(dem.map(x => [x.data?.id || x.id, x.data?.statut]));
    const bonDe = new Map(bons.map(b => [b.id, b.data])), bySlugP = (await cat.get()).bySlug;
    const estPlat = d => { try { return !!PCMD.estCommandePlateaux(d, bySlugP); } catch { return false; } };
    const L = dv.map(x => ({ ...x.data, id: x.data?.id || x.id })).filter(d => !vis || vis.devis.has(d.id)).filter(d => d.statut !== 'refuse').map(d => {
      const b = bonDe.get(d.id), st = demSt.get(d.demandeId);
      const confirme = d.statut === 'accepte' || facDe.has(d.id) || ['accord', 'reserve', 'termine'].includes(st);
      const env = (b?.envois || []).slice(-1)[0];
      return { devisId: d.id, numero: d.numero, client: b?.client?.nom || d.clientNom || '', date: b?.evenement?.date || d.evenement?.date || '', type: d.evenement?.type || '', invites: b?.evenement?.invites || d.evenement?.invites || '', ville: d.evenement?.ville || '', lieu: d.evenement?.lieu || '', statut: d.statut, reserve: st === 'reserve', facture: facDe.get(d.id) || '', confirme, plateaux: estPlat(d), paiement: confirme ? paiementPrepa(d) : null, retire: retire.has(d.id), etat: etats.get(d.id) || {}, caution: cautions.get(d.id) || null, commercial: d.commercial?.nom || (typeof d.commercial === 'string' ? d.commercial : ''), manques: b ? PREP.manquesBon(b, { plateaux: estPlat(d), bySlug: bySlugP }) : null, echeanceBon: ECH.moinsJours(b?.evenement?.date || d.evenement?.date || '', ECH.JOURS_BON), echeanceDeroule: ECH.moinsJours(b?.evenement?.date || d.evenement?.date || '', ECH.JOURS_DEROULE), deroule: drDe.has(d.id) ? { statut: drDe.get(d.id).statut, at: drDe.get(d.id).createdAt, par: drDe.get(d.id).par || '' } : null, bon: b ? { par: b.creePar || b.majPar || '', majPar: b.majPar || '', maj: b.updatedAt || b.creeLe, envoyeLe: env?.at || '', envoyeA: env?.a || '' } : null };
    });
    /* « À réaliser » (J-7) et « À envoyer » (déroulés, J-6) : listes d'identifiants, triées par date de l'événement */
    const E = ECH.echeances(L, aujourdhui()), ids = l => l.map(d => d.devisId);
    res.set('Cache-Control', 'no-store').json({ aujourdhui: aujourdhui(), joursBon: ECH.JOURS_BON, joursDeroule: ECH.JOURS_DEROULE, aRealiser: ids(E.aRealiser), aEnvoyer: ids(E.aEnvoyer), attenteBon: ids(E.attenteBon), urgentBon: ids(E.urgentBon), urgentDeroule: ids(E.urgentDeroule), joursUrgent: ECH.JOURS_URGENT, devis: L.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999'))) });
  }));
  A.get('/prepa/:id', wrap(async (req, res) => {
    const x = await contextePrepa(req.params.id);
    if (!x) return res.status(404).json({ error: 'Devis introuvable.' });
    const avant = await store.get('prepas/' + req.params.id);
    const neuf = PREP.bonDepuis(x);
    /* ?reprendre=1 : on repart des lignes du devis (le reste du bon est gardé) */
    const bon = avant ? (req.query.reprendre ? { ...avant, lignes: neuf.lignes, personnelDevis: neuf.personnelDevis, allergenesProduits: neuf.allergenesProduits } : { ...avant, lignes: PREP.completerLignes(avant.lignes, x.bySlug) }) : neuf;
    const metroG = await metroGrilles(bon.lignes, x.bySlug);
    let platM = false; try { platM = !!PCMD.estCommandePlateaux(x.devis, x.bySlug); } catch { /* */ }
    res.set('Cache-Control', 'no-store').json({ manques: avant ? PREP.manquesBon(bon, { plateaux: platM, bySlug: x.bySlug }) : null, plateaux: platM, metro: metroG, bon, existe: !!avant, etat: (await store.get('prepasEtat/' + req.params.id)) || {}, caution: (await store.get('prepasCaution/' + req.params.id)) || null, devis: { numero: x.devis.numero, statut: x.devis.statut, facture: x.facture?.numero || '' }, personnes: await personnesPrepa(), roles: PREP.ROLES, roleRecup: PREP.ROLE_RECUP, horaires: PREP.HORAIRES, listes: PREP.listesPrepa(x.produits), kits: await kitsListe(), choix: PM.choixAnimations(PREP.choixProduits(bon.lignes, x.bySlug), metroG), accomps: PREP.accompsPour(bon.lignes, x.produits, x.bySlug), accG: PREP.ACC_G, iaActive: ia.actif, message: PREP.messageDefaut(bon, req.ctx.name || ''), catalogue: PREP.catalogueAjout(x.produits, (await cat.get()).rubriques) });
  }));
  /* ajouter au bon un produit du catalogue (Jean-Luc, 2026-12-03) : même ligne que si elle venait du devis (fiche, choix, allergènes, plateaux) ; rien n'est enregistré */
  A.post('/prepa/:id/ligne', sameSite, json, wrap(async (req, res) => {
    const x = await contextePrepa(req.params.id);
    if (!x) return res.status(404).json({ error: 'Devis introuvable.' });
    const p = x.bySlug.get(String(req.body?.produit || ''));
    if (!p || p.fusionneDans) return res.status(400).json({ error: 'Produit introuvable dans le catalogue.' });
    const qte = Number(String(req.body?.qte ?? '').replace(',', '.')) || '';
    const ligne = PREP.lignesDepuisDevis({ lignes: [{ produit: p.slug, designation: p.titre, qte, unite: p.unite || '' }] }, x.bySlug).find(l => l.type !== 'titre');
    const lignes = [...((await store.get('prepas/' + req.params.id))?.lignes || []), ligne];
    const mg = await metroGrilles([ligne], x.bySlug);
    res.json({ ligne, choix: PM.choixAnimations(PREP.choixProduits([ligne], x.bySlug), mg), metro: mg, accomps: PREP.accompsPour(lignes, x.produits, x.bySlug) });
  }));
  A.put('/prepa/:id', sameSite, json, wrap(async (req, res) => {
    const x = await contextePrepa(req.params.id);
    if (!x) return res.status(404).json({ error: 'Devis introuvable.' });
    const avant = (await store.get('prepas/' + req.params.id)) || {};
    const bon = { ...PREP.nettoyer({ ...req.body, devisId: req.params.id }, { id: req.params.id, devisId: req.params.id, creePar: req.ctx.name || '', ...avant }, x.bySlug), updatedAt: new Date().toISOString(), majPar: req.ctx.name || '' };
    await store.set('prepas/' + req.params.id, bon); await store.delete('prepasRetires/' + req.params.id);
    audit(req.ctx, avant.id ? 'bon de préparation modifié' : 'bon de préparation créé', 'prepas/' + req.params.id, `${x.devis.numero || ''} · ${bon.client.nom}`);
    let platM = false; try { platM = !!PCMD.estCommandePlateaux(x.devis, x.bySlug); } catch { /* */ }
    res.json({ ok: true, bon, manques: PREP.manquesBon(bon, { plateaux: platM, bySlug: x.bySlug }) });
  }));
  /* effacer un bon de préparation (le devis et la facture ne sont jamais touchés) : on repart du devis à la prochaine ouverture */
  A.delete('/prepa/:id', sameSite, wrap(async (req, res) => {
    const avant = await store.get('prepas/' + req.params.id), dv = await store.get('devis/' + req.params.id);
    if (!avant && !dv) return res.status(404).json({ error: 'Événement introuvable.' });
    if (avant) await store.delete('prepas/' + req.params.id);
    await store.set('prepasRetires/' + req.params.id, { at: new Date().toISOString(), par: req.ctx.name || '' });
    audit(req.ctx, 'événement retiré de l’écran Bon de commande', 'prepas/' + req.params.id, `${avant?.client?.nom || dv?.clientNom || ''} · ${dv?.numero || ''}`); res.json({ ok: true });
  }));
  /* cases « Bon de commande préparé » / « Bon de livraison préparé » du tableau (Jean-Luc, 2026-11-28) : cochées à la main, en vert */
  A.post('/prepa/:id/etat', sameSite, json, wrap(async (req, res) => {
    const cle = req.body?.cle; if (!['commande', 'livraison'].includes(cle)) return res.status(400).json({ error: 'Case inconnue.' });
    if (!(await store.get('devis/' + req.params.id))) return res.status(404).json({ error: 'Événement introuvable.' });
    const e = (await store.get('prepasEtat/' + req.params.id)) || {};
    if (req.body.ok) e[cle] = { at: new Date().toISOString(), par: req.ctx.name || '' }; else delete e[cle];
    await store.set('prepasEtat/' + req.params.id, e);
    audit(req.ctx, `${cle === 'commande' ? 'bon de commande' : 'bon de livraison'} ${req.body.ok ? 'préparé' : 'décoché'}`, 'prepas/' + req.params.id, ''); res.json({ ok: true, etat: e });
  }));
  /* « Caution à récupérer » Oui / Non (Jean-Luc, 2026-12-08) : par commande, montant et note facultatifs ; encadré sur le bon de commande et le bon de livraison */
  A.post('/prepa/:id/caution', sameSite, json, wrap(async (req, res) => {
    if (!(await store.get('devis/' + req.params.id))) return res.status(404).json({ error: 'Événement introuvable.' });
    const c = PREP.cautionNette(req.body || {});
    const v = { ...c, at: new Date().toISOString(), par: req.ctx.name || '' };
    await store.set('prepasCaution/' + req.params.id, v);
    audit(req.ctx, c.oui ? `caution à récupérer : oui${c.montantCents ? ' · ' + euros(c.montantCents) : ''}` : 'caution à récupérer : non', 'prepas/' + req.params.id, c.note || '');
    res.json({ ok: true, caution: v });
  }));
  /* remettre dans la liste un événement retiré (le bon repart du devis) */
  A.post('/prepa/:id/remettre', sameSite, wrap(async (req, res) => {
    await store.delete('prepasRetires/' + req.params.id);
    audit(req.ctx, 'événement remis dans l’écran Bon de commande', 'prepas/' + req.params.id, ''); res.json({ ok: true });
  }));
  A.get('/prepa/:id/document', wrap(async (req, res) => {
    const x = await contextePrepa(req.params.id);
    if (!x) return res.status(404).send('Devis introuvable.');
    const b0 = (await store.get('prepas/' + req.params.id)) || PREP.bonDepuis(x), bon = { ...b0, lignes: PREP.completerLignes(b0.lignes, x.bySlug) };
    bon.metro = await metroBon(bon.lignes, x.bySlug);
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(PREP.documentHtml({ ...bon, especesCents: x.devis.paiementDemande?.especesCents || 0, cautionCents: x.devis.paiementDemande?.cautionCents || 0, sansCaution: !!x.devis.paiementDemande?.sansCaution, cautionRecup: await store.get('prepasCaution/' + req.params.id) }, { R: x.R, retour: '/admin#/prepa/' + encodeURIComponent(req.params.id), par: bon.majPar || req.ctx.name || '', recup: req.query.recup === '1', liv: req.query.livraison === '1', bySlug: x.bySlug }));
  }));
  /* message à un groupe de l'équipe (régisseurs, livraison, personnel) : modèle, rédaction par l'IA, envoi SMS ou e-mail */
  const ROLE_OK = r => PREP.ROLES_MSG.some(([k]) => k === r);
  A.post('/prepa/:id/ia', sameSite, json, wrap(async (req, res) => {
    const bon = await store.get('prepas/' + req.params.id);
    if (!bon) return res.status(400).json({ error: 'Enregistrez d’abord le bon de préparation.' });
    const role = s(req.body?.role, 20), canal = req.body?.canal === 'sms' ? 'sms' : 'email';
    if (!ROLE_OK(role)) return res.status(400).json({ error: 'Groupe inconnu.' });
    if (req.body?.modele) return res.json({ ...PREP.modeleMessage(bon, role, canal), ia: false });
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    try {
      const r = IA.json(await ia.demander(PREP.promptMessage({ b: bon, role, canal, consigne: s(req.body?.consigne, 800), texte: txt(req.body?.texte, 4000), sujet: s(req.body?.sujet, 200), expediteur: req.ctx.name || '' }), { effort: 'low', maxTokens: 1500 })) || {};
      const tx = String(r.texte || '').trim();
      if (!tx) return res.status(502).json({ error: 'L’IA n’a pas proposé de texte. Réessayez.' });
      res.json({ sujet: canal === 'sms' ? '' : String(r.sujet || '').slice(0, 200), texte: tx.slice(0, canal === 'sms' ? 640 : 4000), ia: true });
    } catch (e) { iaErreur(res, e); }
  }));
  A.post('/prepa/:id/message', sameSite, json, wrap(async (req, res) => {
    const bon = await store.get('prepas/' + req.params.id);
    if (!bon) return res.status(400).json({ error: 'Enregistrez d’abord le bon de préparation.' });
    const b = req.body || {}, role = s(b.role, 20), canal = b.canal === 'sms' ? 'sms' : 'email', texte = txt(b.texte, canal === 'sms' ? 640 : 6000);
    if (!ROLE_OK(role)) return res.status(400).json({ error: 'Groupe inconnu.' });
    if (!texte) return res.status(400).json({ error: 'Le message est vide.' });
    const dest = (Array.isArray(b.a) ? b.a : []).slice(0, 40).map(p => ({ nom: s(p?.nom, 80), email: s(p?.email, 160).toLowerCase(), tel: normTel(p?.tel)?.ok ? normTel(p.tel).tel : '' }));
    /* chaque groupe ne reçoit que ses propres personnes (Jean-Luc, 2026-11-27 : un livreur n'est jamais dans les régisseurs) */
    const duGroupe = new Set((bon[role] || []).map(p => String(p.nom || '').toLowerCase()));
    const ok = dest.filter(p => duGroupe.has(p.nom.toLowerCase())).filter(p => canal === 'sms' ? p.tel : isEmail(p.email));
    if (!ok.length) return res.status(400).json({ error: canal === 'sms' ? 'Aucune des personnes cochées n’a de portable valable.' : 'Aucune des personnes cochées n’a d’e-mail valable.' });
    const R = (await cat.get()).reglages || {};
    const sujet = s(b.sujet, 160) || 'Magnolia Traiteur · ' + PREP.titreBon(bon);
    const sans = dest.filter(p => !ok.includes(p)).map(p => p.nom);
    for (const p of ok) {
      if (canal === 'sms') await brevo.sendSms({ to: p.tel, lien: false, content: texte });
      else await brevo.sendEmail({ signature: false, to: p.email, name: p.nom, replyTo: req.ctx.email || R.email, subject: sujet, html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d2a24;max-width:640px">${esc(texte).replace(/\n/g, '<br>')}</div>`, text: texte });
    }
    const envois = [...(bon.envois || []), { at: new Date().toISOString(), par: req.ctx.name || '', a: ok.map(p => p.nom || p.tel || p.email).join(', '), canaux: [canal], groupe: role, ...(canal === 'email' ? { sujet } : {}), texte, ...(sans.length ? { sans: sans.join(', ') } : {}) }].slice(-300);
    await store.set('prepas/' + req.params.id, { ...bon, envois });
    audit(req.ctx, 'message à l’équipe (bon de commande)', 'prepas/' + req.params.id, `${PREP.NOM_ROLE[role]} · ${canal} · ${ok.length}`);
    res.json({ ok: true, a: ok.map(p => p.nom), sans, envois });
  }));
  A.post('/prepa/:id/envoyer', sameSite, json, wrap(async (req, res) => {
    const bon = await store.get('prepas/' + req.params.id);
    if (!bon) return res.status(400).json({ error: 'Enregistrez d’abord le bon de préparation.' });
    const b = req.body || {}, canaux = [].concat(b.canaux || []).filter(c => c === 'email' || c === 'sms');
    const dest = (Array.isArray(b.a) ? b.a : []).slice(0, 10).map(p => ({ nom: s(p?.nom, 80), email: s(p?.email, 160).toLowerCase(), tel: normTel(p?.tel)?.ok ? normTel(p.tel).tel : '' })).filter(p => p.email || p.tel);
    if (!canaux.length) return res.status(400).json({ error: 'Cochez « E-mail » et / ou « SMS ».' });
    if (!dest.length) return res.status(400).json({ error: 'Choisissez la personne qui reçoit le bon (avec son e-mail ou son portable).' });
    if (canaux.includes('email') && !dest.some(p => isEmail(p.email))) return res.status(400).json({ error: 'Aucune adresse e-mail valable pour l’envoi par e-mail.' });
    if (canaux.includes('sms') && !dest.some(p => p.tel)) return res.status(400).json({ error: 'Aucun numéro de portable valable pour l’envoi par SMS.' });
    const token = bon.token || rid(18);
    const lien = SITE + '/preparation/' + token;
    const R = (await cat.get()).reglages || {};
    const sujet = s(b.sujet, 160) || PREP.titreBon(bon);
    const html = PREP.emailHtml(bon, { message: txt(b.message), lien, R });
    const faits = [];
    for (const p of dest) {
      if (canaux.includes('email') && isEmail(p.email)) { await brevo.sendEmail({ signature: false, to: p.email, name: p.nom, replyTo: req.ctx.email || R.email, subject: sujet, html, text: `${txt(b.message)}\n\nBon de préparation : ${lien}` }); faits.push(p.nom || p.email); }
      if (canaux.includes('sms') && p.tel) { await brevo.sendSms({ to: p.tel, lien: false, content: PREP.smsTexte(bon, lien) }); if (!faits.includes(p.nom || p.tel)) faits.push(p.nom || p.tel); }
    }
    const envois = [...(bon.envois || []), { at: new Date().toISOString(), par: req.ctx.name || '', a: faits.join(', '), canaux, sujet, texte: [txt(b.message), canaux.includes('sms') ? PREP.smsTexte(bon, lien) : ''].filter(Boolean).join('\n\n') }].slice(-300);
    await store.set('prepas/' + req.params.id, { ...bon, token, envois });
    audit(req.ctx, 'bon de préparation envoyé', 'prepas/' + req.params.id, `${faits.join(', ')} (${canaux.join(' + ')})`);
    /* noté dans l'historique du client (Jean-Luc, 2026-12-14 : bon envoyé au régisseur) */
    try { const dv = await store.get('devis/' + req.params.id), c = dv?.clientId ? await store.get('clients/' + dv.clientId) : null; const regs = new Set((bon.regisseurs || []).map(p => p.nom));
      if (c && faits.length) await store.set('clients/' + dv.clientId, { ...c, journal: [...(c.journal || []), { id: rid(6), at: new Date().toISOString(), type: 'note', texte: `📤 Bon de commande (sans prix) envoyé par ${canaux.map(k => k === 'sms' ? 'SMS' : 'e-mail').join(' et ')} à ${faits.map(n => regs.has(n) ? n + ' (régisseur)' : n).join(', ')}`, par: req.ctx.name || '' }] }); } catch (err) { log.error?.(err); }
    res.json({ ok: true, lien, a: faits, envois });
  }));
  /* ---------- Fiches techniques des plateaux repas (Jean-Luc, 2026-12-02) : server/fiches-techniques.js ----------
     Interne : rangées dans « fichesTechniques/<id du produit> », jamais lues par le site. Pré-remplies d'après la composition tant
     qu'elles ne sont pas enregistrées. Document A4 (coûts + fiche cuisine sans prix), PDF sur iPhone. */
  const FT = require('./fiches-techniques');
  const idFiche = id => /^[A-Za-z0-9_-]{1,120}$/.test(String(id || '')) ? String(id) : null;
  const ficheTechDe = async p => { const f = await store.get('fichesTechniques/' + (p.id || p.slug)); return f ? { ...FT.nette(f), majLe: f.majLe || '', majPar: f.majPar || '', prerempli: false } : FT.preRemplir(p); };
  A.get('/fiches-techniques', wrap(async (req, res) => {
    const { produits } = await catalogueBrut();
    const L = [];
    for (const p of produits.filter(FT.estPlateau).sort((a, b) => (a.statut === 'masque') - (b.statut === 'masque') || (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.titre).localeCompare(String(b.titre), 'fr'))) {
      const f = await ficheTechDe(p), C = FT.calculs(f, p);
      L.push({ id: p.id || p.slug, slug: p.slug, titre: p.titre, photo: p.photos?.[0]?.src || '', prixCents: p.prixCents ?? null, statut: p.statut || 'visible', rangement: p.rangement || '', temperature: require('./plateaux-froids-monde').temperatureDe(p),
        enregistree: !f.prerempli, estimee: !!f.estimee, majLe: f.majLe || '', elements: f.elements.length, ingredients: C.nbIngredients, manquants: C.manquants, revientCents: C.revient || null, margePct: C.margeRevient?.pct ?? null, margeAchatPct: C.margeAchat?.pct ?? null });
    }
    res.set('Cache-Control', 'no-store').json({ plateaux: L });
  }));
  /* cahier : toutes les fiches des plateaux en vente, à la suite (avec les prix, ou ?cuisine=1 sans les prix) */
  A.get('/fiches-techniques/cahier', wrap(async (req, res) => {
    const { produits } = await catalogueBrut();
    const L = produits.filter(p => FT.estPlateau(p) && p.statut !== 'masque').sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.titre).localeCompare(String(b.titre), 'fr'));
    const fiches = [];
    for (const p of L) { const id = p.id || p.slug; fiches.push({ p: { ...p, id }, f: await ficheTechDe({ ...p, id }) }); }
    if (!fiches.length) return res.status(404).send('Aucun plateau en vente.');
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(FT.documentHtml({ fiches, R: (await store.get('site/reglages')) || {}, cuisine: !!req.query.cuisine, cahier: true, adresse: '/api/admin/fiches-techniques/cahier' }));
  }));
  A.get('/fiches-techniques/:id', wrap(async (req, res) => {
    const id = idFiche(req.params.id), p = id && await store.get('produits/' + id);
    if (!p) return res.status(404).json({ error: 'Produit introuvable.' });
    const f = req.query.composition ? FT.preRemplir(p) : await ficheTechDe({ ...p, id });
    res.set('Cache-Control', 'no-store').json({ fiche: f, calculs: FT.calculs(f, p), unites: FT.UNITES });
  }));
  A.put('/fiches-techniques/:id', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const id = idFiche(req.params.id), p = id && await store.get('produits/' + id);
    if (!p) return res.status(404).json({ error: 'Produit introuvable.' });
    const f = { ...FT.nette(req.body || {}), id, majLe: new Date().toISOString(), majPar: req.ctx.name || req.ctx.email || '' };
    await store.set('fichesTechniques/' + id, f);
    audit(req.ctx, 'fiche technique enregistrée', 'fichesTechniques/' + id, titreTexte(p.titre || ''));
    res.json({ ok: true, fiche: { ...f, prerempli: false }, calculs: FT.calculs(f, p) });
  }));
  A.get('/fiches-techniques/:id/document', wrap(async (req, res) => {
    const id = idFiche(req.params.id), p = id && await store.get('produits/' + id);
    if (!p) return res.status(404).send('Produit introuvable.');
    const f = await ficheTechDe({ ...p, id });
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(FT.documentHtml({ p: { ...p, id }, f, R: (await store.get('site/reglages')) || {}, cuisine: !!req.query.cuisine, adresse: '/api/admin/fiches-techniques/' + encodeURIComponent(id) + '/document' }));
  }));

  /* ---------- Validation tarifs (Jean-Luc, 2026-11-26) : fiches fournisseurs, document A4 à faire signer, scans signés ----------
     Tout est interne : rien de cela n'est lu par les pages du site. Droit « Modifier les prix » (comme les prix d'achat). */
  const priveDir = path.resolve(env.PRIVATE_DIR || path.join(path.dirname(uploadDir), 'prive'), 'tarifs');
  fs.mkdirSync(priveDir, { recursive: true });
  const catalogueBrut = async () => { const [rub, prod] = await Promise.all([store.list('rubriques'), store.list('produits')]); return { rubriques: rub.map(d => d.data).filter(Boolean), produits: prod.map(d => d.data).filter(Boolean) }; };
  const fournisseursTarifs = async () => (await store.list('tarifsFournisseurs')).map(d => ({ ...d.data, id: d.data?.id || d.id })).sort((a, b) => TAR.libelleFournisseur(a).localeCompare(TAR.libelleFournisseur(b), 'fr'));
  const cleOk = c => /^[a-z0-9-]+$/.test(String(c || ''));
  /* Jean-Luc (2026-11-26) : tarifs garantis 6 mois reconductibles (matières premières), et non 12 : une fois, les choix déjà enregistrés à 12 passent à 6 */
  if (!(await store.get('_migr/tarifs6mois'))) {
    for (const d of await store.list('tarifsSpecialites')) if (d.data?.duree === 12) await store.set('tarifsSpecialites/' + d.id, { ...d.data, duree: TAR.DUREE_DEFAUT });
    await store.set('_migr/tarifs6mois', { at: new Date().toISOString() });
  }
  /* Plusieurs fournisseurs pour une même spécialité (Jean-Luc, 2026-11-26) : une grille par fournisseur (`grilles[id]`, '_' = sans fournisseur) ;
     `fournisseurId` = la grille ouverte à l'écran. Une fois, l'ancienne grille unique devient celle de son fournisseur. */
  const GRILLE = ['exclus', 'quantites', 'habituels', 'accordes', 'duree', 'imprimeLe'];
  const grilleDe = (c, fid = c.fournisseurId) => (c.grilles || {})[fid || '_'] || {};
  if (!(await store.get('_migr/tarifsGrilles'))) {
    for (const d of await store.list('tarifsSpecialites')) {
      const c = d.data || {}; if (c.grilles) continue;
      const g = {}; for (const k of GRILLE) if (c[k] !== undefined) g[k] = c[k];
      await store.set('tarifsSpecialites/' + d.id, { fournisseurId: c.fournisseurId || '', grilles: { [c.fournisseurId || '_']: g }, updatedAt: c.updatedAt || new Date().toISOString() });
    }
    await store.set('_migr/tarifsGrilles', { at: new Date().toISOString() });
  }
  const centsOk = o => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => cleOk(k) && Number.isInteger(v) && v > 0 && v < 1e7));
  /* liste des profils (Restaurant, Traiteur, Poissonnier…) : modifiable depuis la fiche (Jean-Luc, 2026-11-26) ; retirer un profil ne touche pas les fiches qui l'ont */
  const profilsTarifs = async () => { const d = await store.get('tarifsProfils/liste'); return d?.liste ? d.liste : [...TAR.PROFILS]; };
  const majuscule = t => t.charAt(0).toLocaleUpperCase('fr-FR') + t.slice(1);
  A.post('/tarifs/profils', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const nom = majuscule(String(req.body?.nom || '').replace(/\s+/g, ' ').trim().slice(0, 60));
    if (!nom) return res.status(400).json({ error: 'Indiquez le nom du profil.' });
    const l = await profilsTarifs();
    const deja = l.find(x => x.toLowerCase() === nom.toLowerCase());
    if (!deja) { const autre = l.indexOf('Autre'); if (autre >= 0) l.splice(autre, 0, nom); else l.push(nom); await store.set('tarifsProfils/liste', { liste: l }); audit(req.ctx, 'profil fournisseur ajouté', 'tarifsProfils/liste', nom); }
    res.json({ ok: true, nom: deja || nom, profils: l });
  }));
  A.post('/tarifs/profils/retirer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const nom = String(req.body?.nom || '');
    const l = (await profilsTarifs()).filter(x => x !== nom);
    await store.set('tarifsProfils/liste', { liste: l });
    audit(req.ctx, 'profil fournisseur retiré', 'tarifsProfils/liste', nom);
    res.json({ ok: true, profils: l });
  }));
  A.get('/tarifs', peut('prix'), wrap(async (req, res) => {
    const { rubriques, produits } = await catalogueBrut();
    const choix = new Map((await store.list('tarifsSpecialites')).map(d => [d.id, d.data]));
    const F = await fournisseursTarifs(), parId = new Map(F.map(f => [f.id, f]));
    res.set('Cache-Control', 'no-store').json({
      specialites: TAR.specialites(rubriques, produits).map(s => { const c = choix.get(s.cle); const f = c?.fournisseurId && parId.get(c.fournisseurId); const autres = Object.keys(c?.grilles || {}).filter(k => k !== '_' && parId.get(k)); return { ...s, fournisseur: f ? TAR.libelleFournisseur(f) : '', nbFournisseurs: autres.length, imprimeLe: c ? grilleDe(c).imprimeLe || '' : '' }; }),
      fournisseurs: F.map(f => { const der = a => (a || []).reduce((m, x) => !m || x.at > m.at ? x : m, null); return { id: f.id, libelle: TAR.libelleFournisseur(f), entreprise: f.entreprise || '', contact: [f.prenom, f.nom].filter(Boolean).join(' '), profil: f.profil || '', ville: f.ville || '', telephone: f.portable || f.telephone || '', email: f.email || '', scans: (f.scans || []).length, signeLe: der(f.scans)?.at || '', envoyeLe: der(f.envois)?.at || '', specialites: [...choix.entries()].filter(([, c]) => c?.grilles?.[f.id]).map(([k]) => k) }; }),
      profils: await profilsTarifs(), durees: TAR.DUREES,
    });
  }));
  A.get('/tarifs/specialite/:cle', peut('prix'), wrap(async (req, res) => {
    if (!cleOk(req.params.cle)) return res.status(400).json({ error: 'Spécialité inconnue.' });
    const { rubriques, produits } = await catalogueBrut();
    const spe = TAR.specialites(rubriques, produits).find(s => s.cle === req.params.cle);
    const L = spe && TAR.produitsDe(spe.cle, rubriques, produits);
    if (!L) return res.status(404).json({ error: 'Spécialité introuvable.' });
    const c0 = (await store.get('tarifsSpecialites/' + spe.cle)) || {}, c = grilleDe(c0);
    const grilles = Object.entries(c0.grilles || {}).filter(([k]) => k !== '_').map(([id, g]) => ({ id, accordes: Object.keys(g.accordes || {}).length, habituels: Object.keys(g.habituels || {}).length }));
    /* fournisseurs déjà notés sur les fiches produits de cette spécialité (Catalogue) : proposés pour remplir la fiche */
    const bySlug = new Map(produits.map(p => [p.slug, p]));
    const notes = [...new Set(L.flatMap(x => ACHATS.fournisseursDe(bySlug.get(x.slug) || {})))];
    res.set('Cache-Control', 'no-store').json({ spe, produits: L.map(x => ({ ...x, quantite: (c.quantites || {})[x.slug] || x.quantite, quantiteDefaut: x.quantite, habituelCents: (c.habituels || {})[x.slug] ?? null, accordeCents: (c.accordes || {})[x.slug] ?? null, retire: (c.exclus || []).includes(x.slug) })), grilles, choix: { fournisseurId: c0.fournisseurId || '', duree: c.duree || TAR.DUREE_DEFAUT, imprimeLe: c.imprimeLe || '', calcul: c.calcul || null }, fournisseursFiches: notes });
  }));
  const choixSpe = async (cle, b = {}) => {
    const avant = (await store.get('tarifsSpecialites/' + cle)) || { grilles: {} };
    const grilles = { ...(avant.grilles || {}) };
    const fid = String(b.fournisseurId ?? avant.fournisseurId ?? '').slice(0, 40), k = fid || '_';
    /* première fois qu'on ouvre ce fournisseur pour cette spécialité : il reprend la grille « sans fournisseur » si elle existe, sinon les produits cochés et quantités de la grille ouverte (jamais ses prix) */
    if (!grilles[k]) {
      if (fid && grilles._) { grilles[k] = grilles._; delete grilles._; }
      else { const prec = grilles[avant.fournisseurId || '_'] || {}; grilles[k] = { exclus: prec.exclus || [], quantites: prec.quantites || {}, duree: prec.duree }; }
    }
    const g = grilles[k];
    const q = {}; for (const [kk, v] of Object.entries(b.quantites || {})) if (cleOk(kk) && String(v || '').trim()) q[kk] = String(v).trim().slice(0, 80);
    grilles[k] = { ...g, exclus: Array.isArray(b.exclus) ? b.exclus.filter(cleOk).slice(0, 2000) : g.exclus || [], quantites: b.quantites ? q : g.quantites || {}, habituels: b.habituels ? centsOk(b.habituels) : g.habituels || {}, accordes: b.accordes ? centsOk(b.accordes) : g.accordes || {}, duree: TAR.DUREES.includes(+b.duree) ? +b.duree : g.duree || TAR.DUREE_DEFAUT, updatedAt: new Date().toISOString() };
    const c = { ...avant, fournisseurId: fid, grilles, updatedAt: new Date().toISOString() };
    await store.set('tarifsSpecialites/' + cle, c);
    return { fournisseurId: fid, ...grilles[k] };
  };
  A.put('/tarifs/specialite/:cle', sameSite, json, peut('prix'), wrap(async (req, res) => {
    if (!cleOk(req.params.cle)) return res.status(400).json({ error: 'Spécialité inconnue.' });
    res.json({ ok: true, choix: await choixSpe(req.params.cle, req.body) });
  }));
  /* « Tarif client habituel TTC » : liste collée (nom + prix par ligne, ex. la carte du fournisseur) rapprochée des produits de la spécialité */
  A.post('/tarifs/specialite/:cle/habituels', sameSite, json, peut('prix'), wrap(async (req, res) => {
    if (!cleOk(req.params.cle)) return res.status(400).json({ error: 'Spécialité inconnue.' });
    const { rubriques, produits } = await catalogueBrut();
    const L = TAR.produitsDe(req.params.cle, rubriques, produits);
    if (!L) return res.status(404).json({ error: 'Spécialité introuvable.' });
    const lignes = TAR.lireListePrix(req.body?.texte);
    if (!lignes.length) return res.status(400).json({ error: 'Aucune ligne lisible : une ligne par produit, le nom puis le prix (ex. « Chicken Tikka ; 12,50 »).' });
    const r = TAR.rapprocherPrix(lignes, L);
    const c0 = (await store.get('tarifsSpecialites/' + req.params.cle)) || {}, avant = grilleDe(c0);
    await choixSpe(req.params.cle, { fournisseurId: c0.fournisseurId || '', habituels: { ...(avant.habituels || {}), ...r.prix } });
    audit(req.ctx, 'tarifs clients habituels importés', 'tarifs/' + req.params.cle, Object.keys(r.prix).length + ' produit(s)');
    res.json({ ok: true, ...r, sansPrix: L.filter(x => !(x.slug in r.prix) && !(avant.habituels || {})[x.slug]).map(x => x.titre) });
  }));
  /* Calcul de nos prix depuis le « Tarif client habituel TTC » (Jean-Luc, 2026-12-03) : tarif accordé = habituel − remise % (c'est notre prix d'achat TTC),
     prix de vente TTC = achat + marge %, arrondi aux 10 centimes du dessus. Les pourcentages sont tapés à l'écran et gardés dans la grille (jamais dans le code).
     Sans « appliquer » : seulement l'avant / après. Avec : tarifs accordés posés sur la grille (le document à envoyer les montre) + prix d'achat et de vente des fiches. */
  const calculerPrix = async ({ cle, fid, remise, marge, sur = 'achat', appliquer = false, par = '' }) => {
    /* sur = 'achat' : vente = achat + marge % ; sur = 'vente' : la marge est un % du prix de vente (vente = achat ÷ (1 − marge %)) */
    const { rubriques, produits } = await catalogueBrut();
    const L = TAR.produitsDe(cle, rubriques, produits);
    if (!L) return null;
    const c0 = (await store.get('tarifsSpecialites/' + cle)) || {}, k = (fid ?? c0.fournisseurId) || '_', g = (c0.grilles || {})[k] || {}, hab = g.habituels || {};
    const docs = new Map((await store.list('produits')).filter(d => d.data?.slug).map(d => [d.data.slug, d]));
    const lignes = [], sansTarif = [];
    for (const x of L) {
      const h = hab[x.slug]; if (!(h > 0)) { if (!(g.exclus || []).includes(x.slug)) sansTarif.push(x.titre); continue; } /* un tarif tapé compte, même produit décoché */
      const d = docs.get(x.slug); if (!d) continue;
      const achat = Math.round(h * (1 - remise / 100)), vente = Math.ceil(Math.round(sur === 'vente' ? achat / (1 - marge / 100) : achat * (1 + marge / 100)) / 10) * 10;
      lignes.push({ slug: x.slug, titre: x.titre, unite: d.data.unite || '', habituel: h, achatAvant: d.data.coutCents ?? null, venteAvant: d.data.prixCents ?? null, achat, vente, id: d.id });
    }
    /* avant / après : un produit déjà recalculé garde son « avant » d'origine */
    const avantDe = new Map(((g.calcul || {}).lignes || []).map(l => [l.slug, l]));
    const out = lignes.map(({ id, ...l }) => { const a = avantDe.get(l.slug); return a ? { ...l, achatAvant: a.achatAvant, venteAvant: a.venteAvant } : l; });
    if (appliquer) {
      const maintenant = new Date().toISOString();
      for (const l of lignes) { const p = (await store.get('produits/' + l.id)) || docs.get(l.slug).data; await store.set('produits/' + l.id, { ...require('./chiffres-textes').suivreChiffres({ ...p, prixCents: l.vente }, p), coutCents: l.achat, prixCents: l.vente, updatedAt: maintenant }); }
      cat.invalidate?.();
      const accordes = { ...(g.accordes || {}) }; for (const l of lignes) accordes[l.slug] = l.achat;
      await store.set('tarifsSpecialites/' + cle, { ...c0, grilles: { ...(c0.grilles || {}), [k]: { ...g, accordes, calcul: { remise, marge, sur, at: maintenant, par, lignes: out }, updatedAt: maintenant } }, updatedAt: maintenant });
    }
    return { ok: true, appliques: !!appliquer, remise, marge, sur, lignes: out, sansTarif };
  };
  A.post('/tarifs/specialite/:cle/calculer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    if (!cleOk(req.params.cle)) return res.status(400).json({ error: 'Spécialité inconnue.' });
    const pc = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
    const remise = pc(req.body?.remise), marge = pc(req.body?.marge);
    const sur = req.body?.sur === 'vente' ? 'vente' : 'achat';
    if (!(remise >= 0 && remise < 100) || !(marge >= 0 && marge <= (sur === 'vente' ? 90 : 500))) return res.status(400).json({ error: 'Indiquez la remise (entre 0 et 99 %) et la marge (jusqu’à 500 % sur l’achat, 90 % sur le prix de vente).' });
    const r = await calculerPrix({ cle: req.params.cle, remise, marge, sur, appliquer: !!req.body?.appliquer, par: req.ctx.name || '' });
    if (!r) return res.status(404).json({ error: 'Spécialité introuvable.' });
    if (r.appliques) audit(req.ctx, 'prix calculés depuis le tarif client', 'tarifs/' + req.params.cle, r.lignes.length + ' produit(s)');
    res.json(r);
  }));
  /* une seule fois (Jean-Luc, 2026-12-03) : Spécialité chinoise, tarifs clients TTC saisis dans la grille du restaurateur partenaire.
     Tarif accordé (= notre achat TTC) = tarif client − 20 % ; vente TTC = achat + 50 %, arrondie aux 10 c du dessus. On prend la grille qui a le plus de tarifs clients.
     L'avant / après est gardé dans la grille (calcul.lignes) et affiché dans Tarifs partenaires. */
  /* Jean-Luc (2026-12-03, 2e passage) : les tarifs tapés après le 1er calcul (et ceux des produits décochés) sont recalculés aussi.
     Toutes les grilles « chinois » (Saveurs du monde › Buffet chinois et toute autre spécialité chinoise), chacune avec sa grille la plus remplie. */
  if (!(await store.get('_migr/chinoisTarifClient2'))) {
    let n = 0;
    for (const { id: cle, data: c0 } of await store.list('tarifsSpecialites')) {
      if (!/chinois/.test(cle)) continue;
      const G = Object.entries(c0?.grilles || {}).map(([k, g]) => [k, Object.keys(g.habituels || {}).length]).filter(([, x]) => x > 0).sort((x, y) => y[1] - x[1]);
      if (!G.length) continue;
      const r = await calculerPrix({ cle, fid: G[0][0] === '_' ? '' : G[0][0], remise: 20, marge: 50, appliquer: true, par: 'Claude (à la demande de Jean-Luc)' });
      n += r?.lignes.length || 0;
    }
    if (n) { await store.set('_migr/chinoisTarifClient2', { at: new Date().toISOString(), fiches: n }); console.log(`[demarrage] Spécialité chinoise : ${n} fiches recalculées depuis le tarif client (−20 %, +50 %)`); }
  }  /* Jean-Luc (2026-12-03, choix « 45 % du prix de vente », comme l'indien) : vente TTC = achat TTC ÷ 0,55, arrondie aux 10 c du dessus. Une fois. */
  if (!(await store.get('_migr/chinoisMarge45'))) {
    let n = 0;
    for (const { id: cle, data: c0 } of await store.list('tarifsSpecialites')) {
      if (!/chinois/.test(cle)) continue;
      const G = Object.entries(c0?.grilles || {}).map(([k, g]) => [k, Object.keys(g.habituels || {}).length]).filter(([, x]) => x > 0).sort((x, y) => y[1] - x[1]);
      if (!G.length) continue;
      const r = await calculerPrix({ cle, fid: G[0][0] === '_' ? '' : G[0][0], remise: 20, marge: 45, sur: 'vente', appliquer: true, par: 'Claude (à la demande de Jean-Luc)' });
      n += r?.lignes.length || 0;
    }
    if (n) { await store.set('_migr/chinoisMarge45', { at: new Date().toISOString(), fiches: n }); console.log(`[demarrage] Spécialité chinoise : ${n} fiches recalculées depuis le tarif client (−20 %, 45 % de marge sur la vente)`); }
  }
  /* Jean-Luc (2026-12-05) : « Salade de fruits frais » au choix dans « Nos desserts à l'unité » du Buffet chinois, juste après les litchis.
     Reprise de la salade de fruits frais existante (« Salade de 4 fruits de saison (250 g) » de l'africain) : même prix, même achat,
     portion de 250 g, minimum 5. Photo = sa photo du brouillon (salade de fruits frais dans un bol blanc, comme les litchis). Une fois. */
  if (!(await store.get('_migr/chinoisSaladeFruits1'))) {
    const ID = 'salade-de-fruits-frais-chinois';
    if (!(await store.get('produits/' + ID))) {
      const src = (await store.get('produits/salade-de-4-fruits-de-saison-250-g')) || (await store.get('produits/salade-de-4-fruits-de-saison-250-g-antilles')) || {};
      const lit = (await store.get('produits/litchis-au-sirop-chinois')) || {};
      const now = new Date().toISOString();
      const prix = src.prixCents || 590;
      await store.set('produits/' + ID, {
        id: ID, slug: ID, rubrique: 'saveurs-du-monde', autresRubriques: ['traiteur-vegetarien-vegan'], rangements: { 'traiteur-vegetarien-vegan': 'veg-chinois' },
        sous: 'buffet-chinois', rangement: 'desserts', titre: 'Salade de fruits frais',
        prixCents: prix, ...(src.coutCents ? { coutCents: src.coutCents } : {}), unite: 'portion', contenuPortion: '250 g', min: 5,
        minimumTexte: 'Minimum de commande : 5 portions',
        extrait: 'Une salade de fruits frais de saison, coupés le jour même et servie en bol individuel : la touche fraîche pour finir le repas.',
        description: ['Une salade de fruits frais de saison (ananas, fraises, kiwi, orange…), coupés le jour même et servie en bol individuel de 250 g.', 'Les fruits peuvent varier selon la saison.'],
        photos: [{ src: '/site/c/africain-boutique/salade-de-fruits-1.webp.webp', alt: 'Salade de fruits frais servie dans un bol blanc' }],
        video: null, groupes: [], variantes: [], sections: [], details: [], regles: lit.regles || { personnel: 'service', packs: true },
        ordre: (lit.ordre || 416) + 1, statut: 'visible', maison: true, tva: 10, allergenes: [], allergenesAuto: false, regime: 'vegan', aCompleter: false,
        seoTitre: 'Salade de fruits frais – traiteur chinois | Magnolia',
        seoDescription: `Salade de fruits frais de saison en bol individuel par Magnolia Traiteur. ${(prix / 100).toFixed(2).replace('.', ',').replace(',00', '')} € TTC la portion, dès 5. Livraison 7 j/7 en Île-de-France.`,
        createdAt: now, updatedAt: now,
      });
      console.log(`[demarrage] Buffet chinois : « Salade de fruits frais » ajoutée aux desserts à l'unité (${(prix / 100).toFixed(2).replace('.', ',')} € la portion)`);
    }
    await store.set('_migr/chinoisSaladeFruits1', { at: new Date().toISOString() });
  }
  /* Jean-Luc (2026-12-05) : « Nems aux crevettes » et « Nems au poulet » avaient la même photo (deux recadrages du même cliché).
     Nouvelle photo pour les nems aux crevettes : nems coupés en deux, farce aux crevettes visible, sauce et salade
     (Pexels 34767648, recadrée). Seulement si la fiche a encore l'ancienne photo ; une fois. */
  if (!(await store.get('_migr/nemsCrevettesPhoto1'))) {
    const ANC = /\/site\/c\/chinois-menus\/nems-crevettes\.webp/, NEUVE = '/site/c/chinois-menus/nems-crevettes-pexels-34767648.webp';
    let n = 0;
    for (const { id, data: p } of await store.list('produits')) {
      if (!(p.photos || []).some(f => ANC.test(f?.src || ''))) continue;
      await store.set('produits/' + id, { ...p, photos: p.photos.map(f => ANC.test(f?.src || '') ? { ...f, src: NEUVE, alt: 'Nems aux crevettes coupés, farce aux crevettes, sauce et salade' } : f), updatedAt: new Date().toISOString() });
      n++;
    }
    await store.set('_migr/nemsCrevettesPhoto1', { at: new Date().toISOString(), fiches: n });
    if (n) console.log(`[demarrage] Nems aux crevettes : nouvelle photo posée sur ${n} fiche(s)`);
  }

  /* plateaux repris des descriptions des cocktails et buffets (Jean-Luc, 2026-12-03), une seule fois : plateaux manquants créés
     « à vérifier » et cochés dans les formules qui les citent ; le récap est montré en haut de Gestion des plateaux */
  if (!(await store.get('_migr/plateauxDescriptions1'))) {
    try {
      const prod = (await store.list('produits')).map(d => d.data).filter(Boolean);
      const formules = Object.fromEntries((await store.list('metroFormules')).map(d => [d.id, d.data]));
      const r = require('./plateaux-descriptions').depuisDescriptions(prod, await metroListe(), formules);
      const at = new Date().toISOString(), par = 'Claude (à la demande de Jean-Luc)';
      const avant = (await store.get('metro/plateaux')) || {};
      if (r.crees.length || !avant.plateaux) await store.set('metro/plateaux', { ...avant, plateaux: r.liste, majLe: at, majPar: par, sucres1: avant.sucres1 || at });
      for (const [slug, c] of Object.entries(r.formules)) await store.set('metroFormules/' + slug, { ...(formules[slug] || {}), ...c, majLe: at, majPar: par });
      await store.set('metro/repriseDescriptions', { at, crees: r.crees, coches: r.coches });
      await store.set('_migr/plateauxDescriptions1', { at, crees: r.crees.length, formules: r.coches.length });
      console.log(`[demarrage] Plateaux repris des descriptions : ${r.crees.length} créés, ${r.coches.length} formules cochées`);
    } catch (e) { console.error('[demarrage] plateaux des descriptions', e); }
  }

  /* allergènes des plateaux (Jean-Luc, 2026-12-08 : « ajouter à chaque fiche de plateau un champ pour renseigner les allergènes,
     pour que le client connaisse exactement les allergènes ») — une seule fois :
     1) plateaux achetés (Gestion des plateaux) : cochés d'après leur composition quand elle est remplie, « à vérifier » ; les autres restent
        vides et sont listés en haut de Gestion des plateaux (metro/allergenesReprise) ;
     2) plateaux repas, coffrets et plateaux à partager du catalogue encore sans allergènes : cochés d'après le nom et le contenu, « à vérifier ». */
  if (!(await store.get('_migr/plateauxAllergenes1'))) {
    try {
      const at = new Date().toISOString(), avant = await store.get('metro/plateaux');
      let r = { remplis: [], vides: [] };
      if (avant?.plateaux) {
        r = PM.preRemplirAllergenes(await metroListe());
        if (r.remplis.length) await store.set('metro/plateaux', { ...(await store.get('metro/plateaux')), plateaux: r.liste });
      }
      const AL = require('./allergenes'), fiches = [], videsCat = [];
      for (const { id, data: p } of await store.list('produits')) {
        if (!p || !(PCMD.estPlateau(p) || CMDP.estCoffret(p)) || (p.allergenes || []).length || p.sansAllergene) continue;
        const a = AL.allergenesProbables(p);
        if (!a.length) { videsCat.push(String(p.titre || id).replace(/\*\*/g, '')); continue; }
        await store.set('produits/' + id, { ...p, allergenes: a, allergenesAuto: true });
        fiches.push(String(p.titre || id).replace(/\*\*/g, ''));
      }
      await store.set('metro/allergenesReprise', { at, remplis: r.remplis, vides: r.vides, fiches, videsCatalogue: videsCat });
      await store.set('_migr/plateauxAllergenes1', { at, plateaux: r.remplis.length, vides: r.vides.length, fiches: fiches.length });
      if (fiches.length) cat.invalidate?.();
      console.log(`[demarrage] Allergènes des plateaux : ${r.remplis.length} plateaux achetés cochés (${r.vides.length} vides), ${fiches.length} fiches du catalogue`);
    } catch (e) { console.error('[demarrage] allergènes des plateaux', e); }
  }

  /* allergènes de tous les produits (Jean-Luc, 2026-12-10 : « renseigne-moi tous les allergènes des produits des plateaux et des
     salades ») : une seule fois, chaque produit encore vide reçoit ceux de sa composition, sinon de la recette habituelle, « à vérifier » ;
     un produit déjà coché (ou « aucun des 14 ») n'est jamais touché */
  if (!(await store.get('_migr/plateauxAllergenes2'))) {
    try {
      const d = await store.get('metro/plateaux'), at = new Date().toISOString(); let r = { remplis: [], vides: [] };
      if (d?.plateaux) {
        r = PM.remplirAllergenesTous(d.plateaux);
        if (r.remplis.length) await store.set('metro/plateaux', { ...d, plateaux: r.liste });
        await store.set('metro/allergenesReprise', { at, recette: true, remplis: r.remplis, vides: r.vides });
      }
      await store.set('_migr/plateauxAllergenes2', { at, remplis: r.remplis.length, vides: r.vides.length });
      console.log(`[demarrage] Allergènes de tous les plateaux : ${r.remplis.length} produits remplis, ${r.vides.length} sans allergène reconnu`);
    } catch (e) { console.error('[demarrage] allergènes de tous les plateaux', e); }
  }

  /* rubriques Salades / Autres produits de Gestion des plateaux (Jean-Luc, 2026-12-10) : une seule fois, les références restées
     « Plateau » dont le nom dit salade, verrine, cake ou quiche passent dans leur famille ; la liste déroulante permet de corriger */
  if (!(await store.get('_migr/plateauxRubriques1'))) {
    try {
      const d = await store.get('metro/plateaux'); let r = { ranges: [] };
      if (d?.plateaux) { r = PM.rangerFamilles(d.plateaux); if (r.ranges.length) await store.set('metro/plateaux', { ...d, plateaux: r.liste }); }
      await store.set('_migr/plateauxRubriques1', { at: new Date().toISOString(), ranges: r.ranges });
      console.log(`[demarrage] Rubriques des plateaux : ${r.ranges.length} référence(s) rangée(s)`, r.ranges.map(x => x.nom + ' → ' + x.famille).join(', '));
    } catch (e) { console.error('[demarrage] rubriques des plateaux', e); }
  }

  /* prix déjà tapés avant l'historique (Jean-Luc, 2026-12-04 : « qui a mis le prix des plateaux ») : une ligne par prix, avec la
     personne et la date du dernier enregistrement de la liste (le détail plus ancien n'était pas gardé) */
  if (!(await store.get('_migr/historiquePrix1'))) {
    try {
      const d = await store.get('metro/plateaux'), h = (await store.get('metro/historique'))?.lignes || [];
      const L = d ? PM.netteListe(d.plateaux || []).flatMap(x => (x.offres || []).filter(o => o.prixCents != null).map(o => ({ at: d.majLe || new Date().toISOString(), par: d.majPar || '', plateauId: x.id, plateau: x.nom || '', fournisseur: o.fournisseur || '', avant: null, apres: o.prixCents, pieces: o.pieces ?? x.pieces ?? null, deja: true }))) : [];
      if (L.length) await store.set('metro/historique', { lignes: [...h, ...L].slice(0, 3000) });
      await store.set('_migr/historiquePrix1', { at: new Date().toISOString(), prix: L.length });
    } catch (e) { console.error('[demarrage] historique des prix', e); }
  }

  /* Page japonaise (Jean-Luc, 2026-12-05) : ce sont des plateaux en assortiment pour 8 à 40 invités, pas des « plats à l'unité » :
     titre de la section « plats » changé une fois (reste modifiable dans Back-office > Rubriques > Saveurs du monde) */
  if (!(await store.get('_migr/japonaisPlateaux2'))) {
    try {
      const r = await store.get('rubriques/saveurs-du-monde');
      if (r?.sous?.some(x => x.slug === 'specialites-japonaises')) await store.set('rubriques/saveurs-du-monde', { ...r, sous: r.sous.map(x => x.slug === 'specialites-japonaises' ? { ...x, titresSections: { ...(x.titresSections || {}), plats: 'Nos plateaux en assortiment' },
        /* pas de buffet japonais, seulement des plateaux (sushis, makis, californias) : titre de page, nom et titre Google, adresse gardée */
        ...(/buffet/i.test(x.titrePage || '') || !x.titrePage ? { titrePage: 'Plateaux de sushis à partager' } : {}),
        ...(/buffet/i.test(x.nom || '') ? { nom: 'Plateaux de sushis' } : {}),
        ...(/buffet/i.test(x.seoTitre || '') ? { seoTitre: 'Plateaux de sushis à partager, traiteur japonais | Magnolia Traiteur' } : {}),
        ...(/buffet/i.test(x.seoDescription || '') ? { seoDescription: x.seoDescription.replace(/buffets? japonais/gi, 'plateaux de sushis') } : {}) } : x) });
      await store.set('_migr/japonaisPlateaux2', { at: new Date().toISOString() });
    } catch (e) { console.error('[demarrage] titres page japonaise', e); }
  }

  /* Buffet tout sucré (Jean-Luc, 2026-12-04) : fiche créée une fois (server/buffet-tout-sucre.js) */
  /* Formules couscous une viande / mixte / royal + Gris de Boulaouane (Jean-Luc, 2026-12-05) : server/couscous-formules.js */
  try { const AF = require('./antillais-formules'); if ((await AF.creerFormulesAntillaises(store)) | (await AF.renommerBuffetsAntillais(store)) | (await AF.photoPrestigeTabliers(store)) | (await AF.sansSauceChien(store)) | (await AF.aperoCreoleFixe(store)) | (await AF.aperoCreoleGalerie(store)) | (await AF.miniBokit350(store)) | (await AF.aperoCreoleMin5(store)) | (await AF.miniBokitNoel350(store)) | (await AF.plateauBokits65(store)) | (await AF.aperoCreoleApero(store)) | (await AF.antillaisVraiesPhotos(store)) | (await require('./photos-antillaises').antillaisPhotosReelles(store)) | (await require('./photos-antillaises').antillaisSansAccompagnement(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] formules antillaises', e); }
  try { const XF = require('./chinois-formules'); if ((await XF.creerFormulesChinoises(store)) | (await XF.renommerBuffetsChinois(store)) | (await XF.margesFormulesChinoises(store)) | (await XF.perlesCoco(store)) | (await XF.perlesCocoTextes(store)) | (await XF.perlesCocoPortion(store)) | (await XF.prixFormulesPerles(store)) | (await XF.aperoDimSumPhoto(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] formules chinoises', e); }
  try { const IF = require('./indien-formules'); if ((await IF.creerFormulesIndiennes(store)) | (await IF.renommerBuffetsIndiens(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] formules indiennes', e); }
  try { if (await require('./libanais-formules').renommerBuffetsLibanais(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] noms des buffets libanais', e); }
  /* 4 menus servis à table de La carte Magnolia (Jean-Luc, 2026-12-07) : server/carte-menus.js ; prix d'achat recalculé à chaque démarrage */
  try { const CM = require('./carte-menus'); if ((await CM.creerMenusCarte(store)) | (await CM.coutsMenusCarte(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] menus de La carte Magnolia', e); }
  /* Repas servi à table à composer : 6 entrées, 6 plats, 6 desserts au choix (Jean-Luc, 2026-12-08) : server/repas-servi.js */
  try { const RS = require('./repas-servi'); if ((await RS.repasServiChoix(store)) | (await RS.coutRepasServi(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] repas servi à table', e); }
  try { if (await require('./italien-formules').enrichirBuffetItalien(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] buffet italien', e); }
  /* Gamme de 4 buffets africains (Jean-Luc, 2026-12-07) : server/africain-formules.js */
  try { if (await require('./africain-formules').gammeBuffetAfricain(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] buffets africains', e); }
  try { const CF = require('./couscous-formules'); if ((await CF.creerFormulesCouscous(store)) | (await CF.retouchesFormulesCouscous(store)) | (await CF.minimumCouscous(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] formules couscous', e); }
  try { if (await require('./paella-vegetarienne').creerPaellaVegetarienne(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] paëlla végétarienne', e); }
  /* Menus manquants du PDF de Jean-Luc (2026-12-10) : 9 cocktails créés, 2 fiches végétariennes complétées, cocktail végane
     14 pièces remplacé par le 15 pièces (supprimé comme au back-office) : server/menus-pdf.js */
  try { if (await require('./menus-pdf').menusPdf(store, async id => { const p = await store.get('produits/' + id); await store.set('_produitsSupprimes/' + id, { id, at: new Date().toISOString(), par: 'Menus manquants (PDF du 2026-12-10)', lot: 'menusPdf1', titre: p?.titre || '' }); produitsSupprimes.add(id); await store.delete('produits/' + id); })) cat.invalidate?.(); } catch (e) { console.error('[demarrage] menus du PDF', e); }
  /* Tableau des prestations encore « Sur devis » rempli par la direction (Jean-Luc, 2026-12-12) : prix TTC, prix d'achat,
     formats des pièces montées, packs son et lumière, formules de chanteurs. Seulement les fiches encore sans prix : server/prix-sur-devis.js */
  try { const b = await require('./prix-sur-devis').initPrixSurDevis(store); if (b) { cat.invalidate?.(); console.log(`[demarrage] Prix du tableau « Sur devis » : ${b.misAPrix.length} fiches mises à prix ; déjà à prix (non touchées) : ${b.dejaPrix.join(', ') || 'aucune'} ; introuvables : ${b.introuvables.join(', ') || 'aucune'}`); } } catch (e) { console.error('[demarrage] prix du tableau Sur devis', e); }
  /* étuve à 80 € TTC la journée + livraison à part 150 € TTC (3 personnes et un camion), sur devis au-delà de 10 km de Paris (Jean-Luc, 2026-12-12) */
  try { if (await require('./livraison-produit').etuveJournee(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] étuve à la journée', e); }
  try { { const SL = require('./sushi-love'); if ((await SL.sushiLove(store)) | (await SL.sushiGourmet(store)) | (await SL.photoSushiLove(store)) | (await SL.photoSushiGourmet(store))) cat.invalidate?.(); } } catch (e) { console.error('[demarrage] plateau Sushi Love', e); }
  /* 4 photos de Jean-Luc dans la galerie du Menu Élégance (2026-12-08) : server/menu-elegance-photos.js */
  try { if (await require('./menu-elegance-photos').photosMenuElegance(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] photos du Menu Élégance', e); }
  try { const BL = require('./buffets-choix-libres'); if ((await BL.buffetsChoixLibres(store)) | (await BL.chinoisPortionsSansMin(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] buffets choix libres', e); }
  try { const CS = require('./couscous-supplements'); if ((await CS.supplementsCouscous(store)) | (await CS.videoDeuxViandes(store)) | (await CS.sansCreditCouscous(store)) | (await CS.poidsCouscous(store)) | (await CS.photoBarquette(store)) | (await CS.dessertsCouscous(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] suppléments couscous', e); }
  try { if (await require('./pack-eco').textePackEco(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] texte pack éco', e); }
  try { if (await require('./pack-eco').prixPetitPack(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] prix petit pack', e); }
  /* prix écrits dans les descriptions remis au prix de la fiche, puis poids des brochettes à l'unité (2026-12-05) : server/chiffres-textes.js */
  try { const CT = require('./chiffres-textes'); if ((await CT.reprendreTextes(store)) | (await CT.brochettesPoids(store)) | (await CT.boeufCouscous590(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] chiffres des textes / brochettes', e); }
  /* Accueil café ou petit-déjeuner de base (Jean-Luc, 2026-12-07) : vrai prix, minimum 10, description (server/petit-dejeuner-base.js) */
  try { if (await require('./petit-dejeuner-base').petitDejBase(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] petit-déjeuner de base', e); }
  try { const BTS = require('./buffet-tout-sucre'); if ((await BTS.creerBuffetToutSucre(store)) | (await BTS.animateurBuffetToutSucre(store)) | (await BTS.videoBuffetToutSucre(store)) | (await BTS.completerBuffetToutSucre(store)) | (await BTS.dernierBuffetToutSucre(store)) | (await BTS.douceursBuffetToutSucre(store)) | (await BTS.phraseBuffetToutSucre(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] buffet tout sucré', e); }
  /* Cocktail Signature Magnolia, 20 pièces avec cassolette (Jean-Luc, 2026-12-09) : server/cocktail-signature.js */
  /* Plateau de canapés de studio (« fait photo IA », Jean-Luc 2026-12-10) remplacé partout dans les données par la vraie photo de réception, une fois */
  try {
    if (!(await store.get('_migr/canapesEvasionPartout1'))) {
      const VIEUX = '/site/c/cocktail7-photos/canapes-evasion.webp.webp', NEUF = BROCHURE.PHOTO_GRAND_COCKTAIL;
      let n = 0;
      for (const col of ['produits', 'rubriques', 'blog', 'pages']) {
        for (const d of await store.list(col)) {
          const txt = JSON.stringify(d.data || {}); if (!txt.includes(VIEUX)) continue;
          const x = JSON.parse(txt.split(VIEUX).join(NEUF));
          if (Array.isArray(x.photos)) { const vus = new Set(); x.photos = x.photos.filter(p => { const k = p?.src || p; if (vus.has(k)) return false; vus.add(k); return true; }); }
          await store.set(col + '/' + d.id, x); n++;
        }
      }
      for (const k of ['site/reglages', 'site/medias']) { const v = await store.get(k); const txt = v && JSON.stringify(v); if (txt && txt.includes(VIEUX)) { await store.set(k, JSON.parse(txt.split(VIEUX).join(NEUF))); n++; } }
      await store.set('_migr/canapesEvasionPartout1', { at: new Date().toISOString(), n });
      if (n) cat.invalidate?.();
    }
  } catch (e) { console.error('[demarrage] photo canapés partout', e); }
  /* Grand Cocktail Magnolia : vraie photo de réception en tête de la fiche (Jean-Luc, 2026-12-10 : le plateau de studio fait « photo IA »), une fois */
  try {
    if (!(await store.get('_migr/grandCocktailPhoto1'))) {
      const p = await store.get('produits/grand-cocktail-magnolia');
      if (p) {
        const src = BROCHURE.PHOTO_GRAND_COCKTAIL;
        const photos = [{ src, alt: 'Canapés sur planches lors d’une réception Magnolia' }, ...(p.photos || []).filter(x => (x?.src || x) !== src)];
        await store.set('produits/grand-cocktail-magnolia', { ...p, photos, updatedAt: new Date().toISOString() });
        cat.invalidate?.();
      }
      await store.set('_migr/grandCocktailPhoto1', { at: new Date().toISOString() });
    }
  } catch (e) { console.error('[demarrage] photo grand cocktail', e); }
  /* Cocktail 14 pièces : photo de Jean-Luc (canapés au bord d'un lac) en principale et Pexels 36933442 (« fait trop IA », 2026-12-14) retirée de tout le site, une fois */
  /* délai du traiteur (Jean-Luc, 2026-12-23) : les fiches annonçaient 48 h ou 72 h, 4 jours partout */
  try { const n = await DELAI.textesDelai(store); if (n) { cat.invalidate?.(); log.log?.(`[demarrage] délai traiteur : ${n} fiches passées à ${DELAI.JOURS} jours`); } } catch (e) { console.error('[demarrage] délai traiteur', e); }
  try { if (await require('./photo-canapes-lac').photoCanapesLac(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] photo canapés lac', e); }
  /* Stand de sorbet coco sans hôtesse : photo de la sorbetière en bois à manivelle envoyée par Jean-Luc (2026-12-13 ; même photo que la fiche Sorbetière, en 720 px)
     en tête de la fiche, l'ancienne photo principale gardée en 2e, une fois */
  try {
    if (!(await store.get('_migr/sorbetCocoPhoto1'))) {
      const slug = 'stand-de-sorbet-coco-sans-hotesse';
      const p = await store.get('produits/' + slug);
      if (p) {
        const src = '/site/c/douceurs/sorbetiere-bois-manivelle.webp';
        const photos = [{ src, alt: 'Sorbetière à l’ancienne en bois, à manivelle, et bol de sorbet' }, ...(p.photos || []).filter(x => (x?.src || x) !== src)];
        await store.set('produits/' + slug, { ...p, photos, updatedAt: new Date().toISOString() });
        cat.invalidate?.();
      }
      await store.set('_migr/sorbetCocoPhoto1', { at: new Date().toISOString(), fait: !!p });
    }
  } catch (e) { console.error('[demarrage] photo sorbet coco', e); }
  try { if (await require('./bar-a-sucettes').creerBarSucettes(store)) cat.invalidate?.(); if (await require('./bar-a-sucettes').photoBarSucettes2(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] bar à sucettes', e); }
  try { if (await require('./animation-bissap').creerAnimationBissap(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] animation bissap', e); }
  try { if (await require('./danseurs-antillais').creerDanseursAntillais(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] danseurs antillais', e); }
  try { if (await require('./danseurs-antillais').photosDanseurs2(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] photos danseurs antillais', e); }
  try { if (await require('./raclette-party').creerRaclette(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] raclette party', e); }
  try { if (await require('./petits-fours-maison').creerPetitsFoursMaison(store)) cat.invalidate?.(); if (await require('./petits-fours-maison').prixPetitsFoursMaison2(store)) cat.invalidate?.(); } catch (e) { console.error('[demarrage] petits fours maison', e); }
  /* Petit Cocktail Apéritif 8 pièces, copie du 7 pièces × 8/7 (Jean-Luc, 2026-12-18) : server/cocktail-aperitif-8.js */
  try { const CA8 = require('./cocktail-aperitif-8'); if ((await CA8.creerCocktailAperitif8(store)) | (await CA8.sucreSale8(store)) | (await CA8.titre8(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] cocktail aperitif 8', e); }
  try { { const CSG = require('./cocktail-signature'); if ((await CSG.creerCocktailSignature(store)) | (await CSG.corrigerCocktailSignature(store)) | (await CSG.homardDansCassolettes(store)) | (await CSG.photosCassolettes(store))) cat.invalidate?.(); } } catch (e) { console.error('[demarrage] cocktail signature', e); }
  /* Lien du devis dans les SMS client de Gestion des alertes (Jean-Luc, 2026-12-12) : « Votre devis : {lienDevis} » ajouté UNE fois
     aux 5 SMS (Mariage, Anniversaire, Entreprise, Grand événement, Standard) déjà enregistrés, le reste du texte gardé */
  if (!(await store.get('_migr/smsLienDevis1'))) {
    try {
      const conf = await store.get('alertesauto/config'), neuf = conf && GA.migrerLienDevis(conf);
      if (neuf) await store.set('alertesauto/config', { ...neuf, updatedAt: new Date().toISOString() });
      await store.set('_migr/smsLienDevis1', { at: new Date().toISOString(), change: !!neuf });
    } catch (e) { console.error('[demarrage] lien du devis dans les SMS', e); }
  }
  /* Un seul SMS par client (Jean-Luc, 2026-12-12) : les 5 SMS livrés, ou trop longs pour un SMS, prennent le texte court, UNE fois */
  if (!(await store.get('_migr/smsCourt1'))) {
    try {
      const conf = await store.get('alertesauto/config');
      const neuf = conf && GA.raccourcirSms(conf, t => DIF.comptage(DIF.avecLien(DIF.versGsm(t), 'magnoliatraiteur.fr')).sms);
      if (neuf) await store.set('alertesauto/config', { ...neuf, updatedAt: new Date().toISOString() });
      await store.set('_migr/smsCourt1', { at: new Date().toISOString(), change: !!neuf });
    } catch (e) { console.error('[demarrage] SMS courts', e); }
  }
  /* E-mails des portails déjà reçus sans adresse du client (Jean-Luc 2026-12-17) : adresse retrouvée dans l'e-mail, recopiée UNE fois
     (ticket, demande, fiche client, devis) ; rien n'est envoyé. Voir server/emails-portails.js. */
  if (!(await store.get('_migr/emailsPortails1'))) {
    try {
      const R0 = (await cat.get()).reglages || {}, cb = (await store.get('_boite/config')) || {};
      const nous = new Set([R0.email, 'infos@magnoliatraiteur.fr', process.env.MAIL_FROM, ...(cb.boites || []).map(b => b.adresse)].filter(Boolean).map(x => String(x).trim().toLowerCase()));
      const r = await require('./emails-portails').reprendre({ store, nous });
      await store.set('_migr/emailsPortails1', { at: new Date().toISOString(), vus: r.vus, trouves: r.trouves, introuvables: r.introuvables });
      console.log(`[demarrage] e-mails des portails retrouvés : ${r.trouves.length} / ${r.vus} (introuvables : ${r.introuvables.map(x => x.numero || x).join(', ') || 'aucun'})`);
    } catch (e) { console.error('[demarrage] e-mails des portails', e); }
  }
  /* … puis, à la demande de Jean-Luc (2026-12-17 : « quand tu auras mis les adresses, fais partir les mails aux clients qui sont dans
     Nouvelle opportunité »), UNE fois : les devis restés bloqués faute d'adresse partent au client, si la demande est encore dans
     Nouvelles opportunités (personne ne l'a prise, ni classée) et si le devis n'a pas d'autre raison d'attendre (lieu sans tarif…). */
  if (!(await store.get('_migr/emailsPortailsEnvoi1'))) {
    try {
      const m1 = await store.get('_migr/emailsPortails1'), envoyes = [], nonEnvoyes = [];
      for (const x of m1?.trouves || []) {
        const t = (await store.list('tickets')).map(y => y.data).find(y => y && (y.numero === x.numero || y.id === x.numero));
        if (!t) continue;
        const e = await etatNonRecu(t);
        if (!e) continue; /* déjà reçu, traité, clôturé */
        const dm = e.demandeId ? await store.get('demandes/' + e.demandeId) : null;
        if (!dm || dm.priseEnCharge || dm.classee || dm.archivee) { nonEnvoyes.push({ numero: x.numero, client: e.client, raison: dm ? 'opportunité déjà prise par un commercial' : 'pas d’opportunité' }); continue; }
        if (!e.envoyable) { nonEnvoyes.push({ numero: x.numero, client: e.client, raison: (e.raisons || []).filter(r => !DNR.INTERRUPTEUR.test(r)).join(' ; ') || e.texte }); continue; }
        try { const r = await envoyerNonRecu(t, { par: 'IA' }); envoyes.push({ numero: x.numero, client: e.client, a: r.a }); }
        catch (err) { nonEnvoyes.push({ numero: x.numero, client: e.client, raison: 'erreur d’envoi : ' + err.message }); }
      }
      await store.set('_migr/emailsPortailsEnvoi1', { at: new Date().toISOString(), envoyes, nonEnvoyes });
      console.log(`[demarrage] devis envoyés après adresse retrouvée : ${envoyes.length} ; pas envoyés : ${nonEnvoyes.length}`);
    } catch (e) { console.error('[demarrage] envoi après adresse retrouvée', e); }
  }
  /* Correction (Jean-Luc 2026-12-17, 05:32 : « je ne vois plus les opportunités ABC Salles qui étaient dans les nouvelles ») : les envois
     des reprises du 17/12 étaient faits au nom de « l’IA (adresse retrouvée) » / « Jean-Luc (demandé, envoyé par l’IA) ». Ces textes n'étant
     pas reconnus comme « l'IA », l'envoi a PRIS l'opportunité à ce faux commercial : elle a quitté Nouvelles opportunités pour
     Opportunités en cours. Ici, UNE fois : prise en charge et commercial retirés → elles reviennent dans Nouvelles opportunités
     (devis envoyé, à appeler). Les envois suivants se font au nom de « IA » (jamais commercial, signature « L’équipe Magnolia »). */
  if (!(await store.get('_migr/repriseIaPrise1'))) {
    try {
      const FAUX = /^(l’IA \(adresse retrouvée\)|Jean-Luc \(demandé, envoyé par l’IA\))$/;
      const nomC = c => typeof c === 'string' ? c : c?.nom || '';
      const rendues = [];
      for (const { id, data: d } of await store.list('demandes')) {
        if (!d || !(FAUX.test(d.priseEnCharge?.par || '') || FAUX.test(nomC(d.commercial)))) continue;
        const { priseEnCharge, ...reste } = d;
        await store.set('demandes/' + id, { ...reste, commercial: FAUX.test(nomC(d.commercial)) ? '' : d.commercial, ...(FAUX.test(priseEnCharge?.par || '') ? {} : { priseEnCharge }) });
        rendues.push(d.ref || id);
      }
      for (const { id, data: v } of await store.list('devis')) if (v && FAUX.test(nomC(v.commercial))) await store.set('devis/' + id, { ...v, commercial: null });
      for (const { id, data: t } of await store.list('tickets')) if (t && (FAUX.test(t.responsable || '') || FAUX.test(t.suiviOpp || ''))) await store.set('tickets/' + id, { ...t, responsable: FAUX.test(t.responsable || '') ? '' : t.responsable, suiviOpp: FAUX.test(t.suiviOpp || '') ? '' : t.suiviOpp });
      await store.set('_migr/repriseIaPrise1', { at: new Date().toISOString(), rendues });
      console.log(`[demarrage] opportunités rendues à Nouvelles opportunités : ${rendues.join(', ') || 'aucune'}`);
    } catch (e) { console.error('[demarrage] reprise IA prise', e); }
  }
  /* Péniche Notre-Dame de Paris = 200 personnes debout maximum (Jean-Luc 2026-12-17 : « j'ai déjà fait des prestations là-bas ») au lieu des
     140 repris de l'ancien site ; la raison « N invités pour « … » (140 personnes maximum) » disparaît des demandes où N ≤ 200, et le devis
     d'Achille DE CUREL (ABC Salles), que Jean-Luc a demandé d'envoyer, part s'il ne lui manque plus rien. Une seule fois. */
  if (!(await store.get('_migr/capaciteNotreDame200'))) {
    try {
      const L = (await store.list('lieux')).find(x => x.data && (x.data.slug === 'peniche-notre-dame-de-paris' || (/notre[\s-]*dame/i.test(x.data.nom || '') && /p[ée]niche/i.test(x.data.nom || ''))));
      const out = { lieu: L?.data?.slug || null, avant: L?.data?.capacite ?? null, nettoyes: [], envoye: null, pasEnvoye: null };
      if (L) {
        await store.set('lieux/' + L.id, { ...L.data, capacite: 200, capaciteDebout: 200 });
        cat.invalidate?.();
        const nomL = String(L.data.nom || ''), RE = /^(\d+) invités pour « (.+?) » \(\d+ personnes maximum\)$/;
        const vieille = x => { const m = String(x || '').match(RE); return !!m && +m[1] <= 200 && (m[2] === nomL || (/notre[\s-]*dame/i.test(m[2]) && /p[ée]niche/i.test(m[2]))); };
        for (const { id, data: t } of await store.list('tickets')) {
          if (!t || t.supprime || !(t.ia?.devis?.raisons || []).some(vieille)) continue;
          const raisons = t.ia.devis.raisons.filter(x => !vieille(x));
          const pre = (String(t.raison || '').match(/^([^:«]*?)\s:\s/) || [])[1];
          const raison = raisons.length ? (pre ? pre + ' : ' : '') + raisons.join(' ; ') : '';
          await store.set('tickets/' + id, { ...t, raison, ia: { ...t.ia, devis: { ...t.ia.devis, raisons } }, updatedAt: new Date().toISOString() });
          const dm = t.ia.devis.demandeId ? await store.get('demandes/' + t.ia.devis.demandeId) : null;
          if (dm?.devisAuto?.raisons) await store.set('demandes/' + dm.id, { ...dm, devisAuto: { ...dm.devisAuto, raisons: dm.devisAuto.raisons.filter(x => !vieille(x)) } });
          out.nettoyes.push(t.numero || id);
          const t1 = await store.get('tickets/' + id), e = await etatNonRecu(t1);
          if (!e || !/curel/i.test(e.client || t.clientNom || '')) continue;
          const dm1 = e.demandeId ? await store.get('demandes/' + e.demandeId) : null;
          if (dm1 && (dm1.priseEnCharge || dm1.classee || dm1.archivee)) { out.pasEnvoye = { numero: t.numero, raison: 'opportunité déjà prise ou classée' }; continue; }
          if (!e.envoyable) { out.pasEnvoye = { numero: t.numero, raison: e.manque || (e.raisons || []).filter(x => !DNR.INTERRUPTEUR.test(x)).join(' ; ') || e.texte }; continue; }
          try { const x = await envoyerNonRecu(t1, { par: 'IA' }); out.envoye = { numero: t.numero, a: x.a }; }
          catch (err) { out.pasEnvoye = { numero: t.numero, raison: 'erreur d’envoi : ' + err.message }; }
        }
      }
      await store.set('_migr/capaciteNotreDame200', { at: new Date().toISOString(), ...out });
      console.log('[demarrage] Péniche Notre-Dame 200 personnes', JSON.stringify(out));
    } catch (e) { console.error('[demarrage] Péniche Notre-Dame 200', e); }
  }
  /* 2e passage (Jean-Luc 2026-12-17, 05:52 : Achille DE CUREL affichait encore « pas d'e-mail du client ») : la 1re reprise ne retirait pas
     cette raison de la ligne rouge ; ici : raisons nettoyées partout où l'adresse est connue, nouvelle recherche (avec ce qui a été lu, noté
     sur le ticket si rien n'est trouvé), puis envoi au client comme ci-dessus pour tout devis que seule l'adresse bloquait. */
  if (!(await store.get('_migr/emailsPortails2'))) {
    try {
      const EPm = require('./emails-portails'), R0 = (await cat.get()).reglages || {}, cb = (await store.get('_boite/config')) || {};
      const nous = new Set([R0.email, 'infos@magnoliatraiteur.fr', process.env.MAIL_FROM, ...(cb.boites || []).map(b => b.adresse)].filter(Boolean).map(x => String(x).trim().toLowerCase()));
      const r = await EPm.reprendre({ store, nous });
      const nettoyes = await EPm.nettoyer({ store });
      const m1 = await store.get('_migr/emailsPortails1');
      const aEnvoyer = [...new Set([...(m1?.trouves || []).map(x => x.numero), ...r.trouves.map(x => x.numero), ...nettoyes])];
      const envoyes = [], nonEnvoyes = [];
      const tickets = (await store.list('tickets')).map(y => y.data).filter(Boolean);
      for (const num of aEnvoyer) {
        const t = tickets.find(y => y.numero === num || y.id === num);
        if (!t) continue;
        const t1 = await store.get('tickets/' + t.id), e = await etatNonRecu(t1);
        if (!e) continue; /* déjà reçu, traité, clôturé */
        const dm = e.demandeId ? await store.get('demandes/' + e.demandeId) : null;
        if (!dm || dm.priseEnCharge || dm.classee || dm.archivee) { nonEnvoyes.push({ numero: num, client: e.client, raison: dm ? 'opportunité déjà prise par un commercial' : 'pas d’opportunité' }); continue; }
        if (!e.envoyable) { nonEnvoyes.push({ numero: num, client: e.client, raison: e.manque || (e.raisons || []).filter(x => !DNR.INTERRUPTEUR.test(x)).join(' ; ') || e.texte }); continue; }
        try { const x = await envoyerNonRecu(t1, { par: 'IA' }); envoyes.push({ numero: num, client: e.client, a: x.a }); }
        catch (err) { nonEnvoyes.push({ numero: num, client: e.client, raison: 'erreur d’envoi : ' + err.message }); }
      }
      const m0 = (await store.get('_migr/emailsPortailsEnvoi1')) || {};
      const fus = (a, b) => [...(a || []).filter(x => !(b || []).some(y => y.numero === x.numero)), ...(b || [])];
      await store.set('_migr/emailsPortailsEnvoi1', { ...m0, at: new Date().toISOString(), envoyes: [...(m0.envoyes || []), ...envoyes], nonEnvoyes: fus((m0.nonEnvoyes || []).filter(x => !envoyes.some(y => y.numero === x.numero)), nonEnvoyes) });
      await store.set('_migr/emailsPortails1', { ...(m1 || {}), trouves: [...(m1?.trouves || []), ...r.trouves], introuvables: r.introuvables });
      await store.set('_migr/emailsPortails2', { at: new Date().toISOString(), trouves: r.trouves, introuvables: r.introuvables, nettoyes, envoyes, nonEnvoyes });
      console.log(`[demarrage] adresses 2e passage : retrouvées ${r.trouves.length}, nettoyées ${nettoyes.length}, envoyés ${envoyes.length}, pas envoyés ${nonEnvoyes.length}, introuvables ${r.introuvables.length}`);
    } catch (e) { console.error('[demarrage] adresses 2e passage', e); }
  }
  /* Rappels 1001 Salles « Demande en attente d'être statuée » déjà reçus (Jean-Luc, 2026-12-17 : « tout ça, c'est à archiver directement ») :
     archivés UNE fois dans la Boîte mail partagée. Rien d'autre n'est touché (opportunités, devis, fiches), rien n'est envoyé ;
     un fil relié à une demande ou où l'équipe a écrit est laissé tel quel. */
  if (!(await store.get('_migr/rappelsStatuer1'))) {
    try {
      const BMr = require('./boite-mail'), now = new Date().toISOString(), archives = [], laisses = [];
      for (const { id, data: t } of await store.list('tickets')) {
        if (!t || t.supprime || t.archive) continue;
        const m0 = (t.messages || []).find(x => x.sens === 'entrant');
        if (!m0 || !BMr.estRappelAStatuer(BMr.texteMail(m0), m0.sujet || t.sujet)) continue;
        if (t.demandeId || t.ia?.devis || (t.messages || []).some(x => x.sens === 'sortant')) { laisses.push(t.numero || id); continue; }
        await store.set('tickets/' + id, { ...t, categorie: 'notification', suspens: false, raison: '', statut: 'cloture', nonLu: false, archive: true, updatedAt: now,
          messages: [...t.messages, { id: 'rstat1', at: now, sens: 'systeme', texte: '🗄 Rappel « Demande en attente d’être statuée » : le client a déjà eu sa réponse, e-mail archivé automatiquement (aucune opportunité, rien d’envoyé).' }] });
        archives.push(t.numero || id);
      }
      await store.set('_migr/rappelsStatuer1', { at: now, archives, laisses });
      console.log(`[demarrage] rappels « en attente d'être statuée » archivés : ${archives.join(', ') || 'aucun'}`);
    } catch (e) { console.error('[demarrage] rappels à statuer', e); }
  }
  /* Clôture des e-mails déjà traités (Jean-Luc, 2026-12-17 : « ouiiiii ») : e-mails de la boîte dont le devis est VRAIMENT parti au client
     (envoi de l'IA hors essai, ou « 📨 Envoyer au client ») et restés « En attente du client » → clôturés UNE fois. Jamais supprimés,
     toujours reliés à l'opportunité ; rien n'est envoyé ; un e-mail avec « ! », en mode essai ou où le client a réécrit reste ouvert. */
  if (!(await store.get('_migr/clotureDevisEnvoyes1'))) {
    try {
      const now = new Date().toISOString(), clotures = [];
      for (const { id, data: t } of await store.list('tickets')) {
        if (!t || t.supprime || t.archive || t.suspens || t.statut !== 'attente') continue;
        const r = t.ia?.devis;
        if (!r || !((r.envoye && !r.essai) || r.renvoye)) continue;
        await store.set('tickets/' + id, { ...t, statut: 'cloture', updatedAt: now,
          messages: [...(t.messages || []), { id: 'clot1', at: now, sens: 'systeme', texte: '✅ Devis déjà parti au client : ' + BM.CLOTURE_AUTO }] });
        clotures.push(t.numero || id);
      }
      await store.set('_migr/clotureDevisEnvoyes1', { at: now, clotures });
      console.log(`[demarrage] e-mails clôturés (devis parti au client) : ${clotures.join(', ') || 'aucun'}`);
    } catch (e) { console.error('[demarrage] clôture devis envoyés', e); }
  }
  /* Relances 1001 Salles « Vous avez un nouveau message » (Jean-Luc, 2026-12-17 : « oui je veux bien » = archivées aussi) : celles déjà
     reçues et clôturées sont archivées UNE fois. Rien d'autre n'est touché, rien n'est envoyé ; fil où l'équipe a écrit ou relié à une
     opportunité encore ouverte laissé tel quel. */
  if (!(await store.get('_migr/relances1001Archive1'))) {
    try {
      const BMr = require('./boite-mail'), now = new Date().toISOString(), archives = [], laisses = [];
      for (const { id, data: t } of await store.list('tickets')) {
        if (!t || t.supprime || t.archive) continue;
        const m0 = (t.messages || []).find(x => x.sens === 'entrant');
        if (!m0 || !BMr.estRelancePortail(BMr.texteMail(m0), m0.sujet || t.sujet)) continue;
        const dem = t.demandeId && await store.get('demandes/' + t.demandeId);
        if ((t.messages || []).some(x => x.sens === 'sortant') || (dem && !dem.classee)) { laisses.push(t.numero || id); continue; }
        await store.set('tickets/' + id, { ...t, categorie: 'notification', suspens: false, raison: '', statut: 'cloture', nonLu: false, archive: true, updatedAt: now,
          messages: [...t.messages, { id: 'r1001a', at: now, sens: 'systeme', texte: '🗄 Simple relance du portail (message non consulté) : archivée automatiquement, aucune opportunité, rien d’envoyé.' }] });
        archives.push(t.numero || id);
      }
      await store.set('_migr/relances1001Archive1', { at: now, archives, laisses });
      console.log(`[demarrage] relances « nouveau message » archivées : ${archives.join(', ') || 'aucune'}`);
    } catch (e) { console.error('[demarrage] relances nouveau message', e); }
  }
  /* Relances 1001 Salles « message non consulté » (Jean-Luc, 2026-12-15) : celles déjà reçues sont classées UNE fois :
     e-mail clôturé dans la Boîte mail partagée, demande classée (« Déjà traitées »), devis brouillon de l'IA mis à la corbeille */
  if (!(await store.get('_migr/relances1001'))) {
    try {
      const BMr = require('./boite-mail'), now = new Date().toISOString(); let n = 0;
      for (const { id, data: t } of await store.list('tickets')) {
        const m0 = (t?.messages || []).find(x => x.sens === 'entrant');
        if (!m0 || !BMr.estRelancePortail(m0.texte || BMr.htmlVersTexte(m0.html || ''), t.sujet)) continue;
        if (t.statut === 'cloture' && !t.demandeId) continue; /* déjà classée */
        if ((t.messages || []).some(x => x.sens === 'sortant')) continue; /* l'équipe a déjà répondu dans ce fil : on n'y touche pas */
        const dem = t.demandeId && await store.get('demandes/' + t.demandeId);
        if (dem && !dem.priseEnCharge && !dem.classee) {
          for (const { id: vid, data: v } of await store.list('devis')) if (v?.demandeId === dem.id && v.statut === 'brouillon' && !(v.envois || []).length) {
            await store.set('_corbeille/devis-' + vid + '-' + Date.now(), { path: 'devis/' + vid, data: v, par: 'Relance 1001 Salles classée', at: now });
            await store.delete('devis/' + vid);
          }
          await store.set('demandes/' + dem.id, { ...dem, classee: true, classeePar: 'relance du portail (automatique)' });
        }
        await store.set('tickets/' + id, { ...t, categorie: 'notification', suspens: false, raison: '', statut: 'cloture', nonLu: false, updatedAt: now,
          messages: [...t.messages, { id: 'r1001', at: now, sens: 'systeme', texte: '🔕 Simple relance du portail (message non consulté) : classée automatiquement, aucune opportunité.' }] });
        n++;
      }
      await store.set('_migr/relances1001', { at: now, n });
      if (n) console.log(`[demarrage] relances 1001 Salles classées : ${n}`);
    } catch (e) { console.error('[demarrage] relances 1001 Salles', e); }
  }
  /* Classement par prix (Jean-Luc, 2026-12-09) : les numéros d'« Ordre sur le site » déjà posés dans Cocktails & buffets et Végétarien
     sont retirés UNE fois, pour que le prix croissant s'applique (compareRub dans server/catalogue.js) ; un numéro tapé ensuite reste prioritaire */
  /* demandes de rappel déjà en attente sur un devis sans opportunité (Mczillen, D-2026-0065) : opportunité créée une fois (Jean-Luc, 2026-12-17) */
  if (!(await store.get('_migr/rappelsOpp1'))) {
    try {
      let n = 0;
      for (const x of await store.list('devis')) { const d = x.data; if (d && (d.rappels || []).some(r => !r.traiteLe)) { await opportuniteDuRappel(d.id); n++; } }
      await store.set('_migr/rappelsOpp1', { at: new Date().toISOString(), n });
    } catch (e) { console.error('[demarrage] rappels → opportunités', e); }
  }
  /* paiement en plusieurs fois à la Relance 2, à la place de la remise de la dernière offre (Jean-Luc, 2026-12-18) */
  try {
    if (await P4.partoutEtMagnum(store)) console.log('[demarrage] paiement en 3 ou 4 fois sans frais partout ; dernière relance : magnum offert');
    P4.regler((await store.get('_relancesDevis/reglages')) || {});
    if (PC.actif()) PC.klarnaDispo().catch(() => {});
  } catch (e) { console.error('[demarrage] paiement en plusieurs fois', e); }
  if (!(await store.get('_migr/triPrix1'))) {
    try {
      const { RUB_PRIX } = require('./catalogue'); let n = 0;
      for (const d of await store.list('produits')) {
        const p = d.data, o = p?.ordres; if (!o || ![...RUB_PRIX].some(r => r in o)) continue;
        const ordres = { ...o }; for (const r of RUB_PRIX) delete ordres[r];
        await store.set('produits/' + d.id, { ...p, ordres }); n++;
      }
      await store.set('_migr/triPrix1', { at: new Date().toISOString(), fiches: n });
      if (n) cat.invalidate?.();
    } catch (e) { console.error('[demarrage] classement par prix', e); }
  }
  /* Animateur proposé sur les animations vendues au produit, sans « Personnel de service » (Jean-Luc, 2026-12-08) : server/animateurs-animations.js */
  try { const AA = require('./animateurs-animations'); if ((await AA.animateursAnimations(store)) | (await AA.animateursAnimations2(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] animateurs des animations', e); }
  /* plateaux repas en bols kraft (Jean-Luc, 2026-12-07) : textes des fiches, photo d'exemple, fiches techniques, une fois */
  try { const BK = require('./plateaux-bols-kraft'); if ((await BK.bolsKraft(store)) | (await BK.photoSemaine(store)) | (await BK.photoJourVolaille(store)) | (await BK.photoMontmartre(store)) | (await BK.sansCoffret(store)) | (await require("./plateau-charcuteries").composition(store)) | (await require("./plateau-charcuteries").prixSemaine23(store)) | (await require("./plateau-charcuteries").kyoto22(store)) | (await require("./plateau-charcuteries").valence1990(store)) | (await require("./plateau-charcuteries").softs150(store)) | (await require('./achat-manquant').softsAchat(store)) | (await require('./chauffeur').prix(store)) | (await require("./plateau-charcuteries").remuerMiChauffe(store)) | (await require("./plateau-charcuteries").caseCreoleAccras(store)) | (await require("./plateau-charcuteries").bieres3(store)) | (await require("./plateau-charcuteries").beyrouth2290(store)) | (await require("./plateau-charcuteries").kyotoDesserts(store)) | (await require("./plateau-charcuteries").beyrouthSeo(store))) cat.invalidate?.(); } catch (e) { console.error('[demarrage] plateaux en bols kraft', e); }

  /* Comparatif (Jean-Luc, 2026-11-26) : pour chaque produit, les tarifs de chaque fournisseur côte à côte et le meilleur.
     On compare le tarif préférentiel accordé ; à défaut (aucun accordé), le tarif client habituel. */
  A.get('/tarifs/comparatif', peut('prix'), wrap(async (req, res) => {
    const { rubriques, produits } = await catalogueBrut();
    const S = TAR.specialites(rubriques, produits), F = await fournisseursTarifs(), parId = new Map(F.map(f => [f.id, f]));
    const choix = new Map((await store.list('tarifsSpecialites')).map(d => [d.id, d.data]));
    const lignes = [], vus = new Map();
    for (const spe of S) {
      const c = choix.get(spe.cle); if (!c?.grilles) continue;
      const G = Object.entries(c.grilles).filter(([id]) => parId.has(id));
      if (!G.length) continue;
      for (const x of TAR.produitsDe(spe.cle, rubriques, produits) || []) {
        const prix = {};
        for (const [id, g] of G) { const acc = (g.accordes || {})[x.slug] || null, hab = (g.habituels || {})[x.slug] || null; if (acc || hab) prix[id] = { acc, hab }; }
        if (!Object.keys(prix).length) continue;
        const type = Object.values(prix).some(p => p.acc) ? 'acc' : 'hab';
        const cand = Object.entries(prix).filter(([, p]) => p[type]).sort((a, b) => a[1][type] - b[1][type]);
        const l = { spe: spe.cle, speNom: spe.nom, slug: x.slug, titre: x.titre, photo: x.photo, prix, meilleur: { id: cand[0][0], cents: cand[0][1][type], type }, ecart: cand.length > 1 ? cand[1][1][type] - cand[0][1][type] : 0 };
        if (vus.has(x.slug)) { const o = vus.get(x.slug); Object.assign(o.prix, prix); continue; } // un même produit vu dans deux spécialités
        vus.set(x.slug, l); lignes.push(l);
      }
    }
    const utiles = new Set(lignes.flatMap(l => Object.keys(l.prix)));
    res.set('Cache-Control', 'no-store').json({ specialites: S.filter(s => lignes.some(l => l.spe === s.cle)).map(s => ({ cle: s.cle, nom: s.nom })), fournisseurs: F.filter(f => utiles.has(f.id)).map(f => ({ id: f.id, libelle: TAR.libelleFournisseur(f) })), lignes });
  }));
  /* Envoi du document par e-mail au fournisseur : lettre à en-tête (texte modifiable) + le document en PDF joint (fabriqué par le navigateur) ; noté dans son dossier */
  const lettreContexte = async cle => {
    const { rubriques, produits } = await catalogueBrut();
    const spe = TAR.specialites(rubriques, produits).find(s => s.cle === cle);
    if (!spe) return null;
    const c0 = (await store.get('tarifsSpecialites/' + cle)) || {};
    const f = c0.fournisseurId ? await store.get('tarifsFournisseurs/' + c0.fournisseurId) : null;
    return { spe, fid: c0.fournisseurId || '', f: f || {}, R: (await store.get('site/reglages')) || {} };
  };
  A.get('/tarifs/specialite/:cle/lettre', peut('prix'), wrap(async (req, res) => {
    const x = cleOk(req.params.cle) && await lettreContexte(req.params.cle);
    if (!x) return res.status(404).json({ error: 'Spécialité introuvable.' });
    res.set('Cache-Control', 'no-store').json({ ...TAR.lettreDefaut({ fournisseur: x.f, spe: x.spe, R: x.R, expediteur: req.ctx.name }), fournisseur: x.fid ? TAR.libelleFournisseur(x.f) : '', envois: (x.f.envois || []).filter(e => e.specialite === req.params.cle).slice(-3) });
  }));
  A.post('/tarifs/specialite/:cle/envoyer', sameSite, express.json({ limit: '25mb' }), peut('prix'), wrap(async (req, res) => {
    const x = cleOk(req.params.cle) && await lettreContexte(req.params.cle);
    if (!x) return res.status(404).json({ error: 'Spécialité introuvable.' });
    const b = req.body || {};
    const texte = String(b.texte || '').slice(0, 6000);
    const html = TAR.lettreHtml({ texte, R: x.R, fournisseur: x.f, expediteur: req.ctx.name, siteUrl: SITE });
    if (b.apercu) return res.json({ ok: true, html });
    const to = String(b.to || '').trim().toLowerCase();
    if (!isEmail(to)) return res.status(400).json({ error: 'Indiquez l’adresse e-mail du fournisseur.' });
    if (!texte.trim()) return res.status(400).json({ error: 'La lettre est vide.' });
    const pdf = String(b.pdf || '');
    if (!pdf.startsWith('JVBER')) return res.status(400).json({ error: 'Le document PDF n’a pas pu être préparé : réessayez.' });
    const objet = String(b.objet || '').trim().slice(0, 200) || 'Grille de tarifs préférentiels à compléter';
    const E = x.R.entreprise || {};
    const nomFichier = 'tarifs-preferentiels-magnolia-' + slugify(x.spe.nom) + '.pdf';
    const r = await brevo.sendEmail({ signature: req.ctx, to, name: [x.f.prenom, x.f.nom].filter(Boolean).join(' ') || x.f.entreprise || '', replyTo: E.email || x.R.email, subject: objet, html, text: texte, attachment: [{ name: nomFichier, content: pdf }] });
    if (r?.error || r?.skipped) return res.status(502).json({ error: 'L’e-mail n’est pas parti : ' + (r.error || r.skipped) });
    if (x.fid) {
      const f = (await store.get('tarifsFournisseurs/' + x.fid)) || x.f;
      const envoi = { at: new Date().toISOString(), specialite: x.spe.cle, specialiteNom: x.spe.nom, to, objet, par: req.ctx.name || '', test: !brevo.live };
      await store.set('tarifsFournisseurs/' + x.fid, { ...f, email: f.email || to, envois: [...(f.envois || []), envoi].slice(-100) });
    }
    audit(req.ctx, 'grille de tarifs envoyée par e-mail', 'tarifs/' + x.spe.cle, to);
    res.json({ ok: true, live: !!brevo.live });
  }));
  /* le document A4 : enregistre la date d'impression et sert une page autonome (Imprimer / Enregistrer en PDF) */
  A.get('/tarifs/document/:cle', peut('prix'), wrap(async (req, res) => {
    if (!cleOk(req.params.cle)) return res.status(400).send('Spécialité inconnue.');
    const { rubriques, produits } = await catalogueBrut();
    const spe = TAR.specialites(rubriques, produits).find(s => s.cle === req.params.cle);
    const L = spe && TAR.produitsDe(spe.cle, rubriques, produits);
    if (!L) return res.status(404).send('Spécialité introuvable.');
    const c0 = (await store.get('tarifsSpecialites/' + spe.cle)) || {}, c = grilleDe(c0);
    const f = c0.fournisseurId ? await store.get('tarifsFournisseurs/' + c0.fournisseurId) : null;
    const lignes = L.filter(x => !(c.exclus || []).includes(x.slug)).map(x => ({ ...x, quantite: (c.quantites || {})[x.slug] || x.quantite, habituelCents: (c.habituels || {})[x.slug] || null, accordeCents: (c.accordes || {})[x.slug] || null }));
    await store.set('tarifsSpecialites/' + spe.cle, { ...c0, grilles: { ...(c0.grilles || {}), [c0.fournisseurId || '_']: { ...c, imprimeLe: new Date().toISOString() } } });
    audit(req.ctx, 'document tarifs préparé', 'tarifs/' + spe.cle, lignes.length + ' produit(s)');
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(TAR.documentHtml({ spe, lignes, fournisseur: f || {}, R: (await store.get('site/reglages')) || {}, duree: c.duree || TAR.DUREE_DEFAUT, prepareur: req.ctx.name || '' }));
  }));
  A.get('/tarifs/fournisseurs/:id', peut('prix'), wrap(async (req, res) => {
    const f = await store.get('tarifsFournisseurs/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Fiche introuvable.' });
    const specs = (await store.list('tarifsSpecialites')).filter(d => d.data?.grilles?.[req.params.id]).map(d => d.id);
    res.set('Cache-Control', 'no-store').json({ ...f, id: req.params.id, specialites: specs });
  }));
  /* « Voir la grille » (Jean-Luc, 2026-12-01) : en lecture seule, la grille de chaque spécialité du partenaire avec ses tarifs
     (prix accordé = validé, sinon prix habituel noté), et les documents signés qu'il a renvoyés. Ne change rien. */
  A.get('/tarifs/fournisseurs/:id/grille', peut('prix'), wrap(async (req, res) => {
    const f = await store.get('tarifsFournisseurs/' + req.params.id);
    if (!f) return res.status(404).send('Fiche introuvable.');
    const { rubriques, produits } = await catalogueBrut();
    const specs = TAR.specialites(rubriques, produits), id = req.params.id;
    const prix = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const jour = d => d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
    const blocs = [];
    for (const { id: cle, data: c0 } of await store.list('tarifsSpecialites')) {
      const g = c0?.grilles?.[id]; if (!g) continue;
      const spe = specs.find(x => x.cle === cle); const L = spe && TAR.produitsDe(cle, rubriques, produits); if (!L) continue;
      const lignes = L.filter(x => !(g.exclus || []).includes(x.slug)).map(x => ({ ...x, quantite: (g.quantites || {})[x.slug] || x.quantite, acc: (g.accordes || {})[x.slug] || 0, hab: (g.habituels || {})[x.slug] || 0 }));
      const nbAcc = lignes.filter(x => x.acc).length;
      const scans = (f.scans || []).filter(x => !x.specialite || x.specialite === cle);
      blocs.push(`<section><h2>${esc(spe.nom)}</h2><p class="m">${nbAcc ? `✅ ${nbAcc} prix validé${nbAcc > 1 ? 's' : ''} sur ${lignes.length} produit${lignes.length > 1 ? 's' : ''}` : 'Aucun prix validé pour le moment'}${g.duree ? ` · tarifs garantis ${g.duree} mois` : ''}${g.imprimeLe ? ` · grille préparée le ${jour(g.imprimeLe)}` : ''}</p>
        ${scans.length ? `<p class="sc">📎 Grille signée : ${scans.map(x => `<a href="/api/admin/tarifs/fournisseurs/${esc(id)}/scans/${esc(x.nom)}" target="_blank" rel="noopener">${esc(x.original)}</a>${x.signeLe || x.at ? ` <small>(${esc(jour(x.signeLe || x.at))})</small>` : ''}`).join(' · ')}</p>` : ''}
        <table><thead><tr><th>Produit</th><th>Quantité</th><th class="n">Prix habituel</th><th class="n">Prix validé</th></tr></thead><tbody>${lignes.map(x => `<tr${x.acc ? ' class="ok"' : ''}><td>${esc(x.titre)}</td><td>${esc(x.quantite || '')}</td><td class="n">${x.hab ? prix(x.hab) : '—'}</td><td class="n"><b>${x.acc ? prix(x.acc) : '—'}</b></td></tr>`).join('')}</tbody></table></section>`);
    }
    const nom = TAR.libelleFournisseur(f);
    /* grilles remplies à la main puis scannées (Jean-Luc, 2026-12-01) : le scan s'affiche ici, en entier, avec sa date */
    const scanUrl = x => `/api/admin/tarifs/fournisseurs/${esc(id)}/scans/${esc(x.nom)}`;
    const vue = x => /^image\/(jpeg|png|webp|gif)$/.test(x.type || '') ? `<img src="${scanUrl(x)}" alt="Grille scannée">` : x.type === 'application/pdf' ? `<iframe src="${scanUrl(x)}" title="Grille scannée"></iframe>` : `<p><a href="${scanUrl(x)}" target="_blank" rel="noopener">Ouvrir le fichier</a></p>`;
    const scansHtml = (f.scans || []).length ? `<section><h2>📎 Grille${f.scans.length > 1 ? 's' : ''} scannée${f.scans.length > 1 ? 's' : ''}</h2>${f.scans.map(x => `<div class="scan"><p class="m"><b>${esc(x.specialiteNom || x.original)}</b> · scannée le ${esc(jour(x.at))}${x.signeLe ? ` · signée le ${esc(jour(x.signeLe))}` : ''}${x.par ? ` · déposée par ${esc(x.par)}` : ''} · <a href="${scanUrl(x)}" target="_blank" rel="noopener">ouvrir en grand</a></p>${vue(x)}</div>`).join('')}</section>` : '';
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Grille · ${esc(nom)}</title>
<style>body{margin:0;background:#f4efe6;color:#1d2a24;font:15px/1.5 Jost,system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:24px 16px 60px}h1{font-family:Georgia,serif;font-weight:400;color:#1d3b2f;margin:0 0 4px}h2{color:#1d3b2f;margin:0 0 4px;font-size:1.25rem}.top{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:18px}.b{display:inline-block;padding:9px 16px;border-radius:999px;background:#1d3b2f;color:#fff;text-decoration:none;font-weight:600;border:0;cursor:pointer;font:inherit}.b.g{background:#fff;color:#1d3b2f;border:1px solid #d8ccb4}section{background:#fff;border-radius:14px;padding:18px;margin:0 0 18px;box-shadow:0 2px 10px rgba(0,0,0,.05)}.m{color:#6d6456;margin:0 0 10px}.sc{background:#eef5ef;border-radius:10px;padding:8px 12px}.sc a{color:#1d3b2f;font-weight:600}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:.78rem;letter-spacing:.06em;text-transform:uppercase;color:#8a7a5c;border-bottom:2px solid #e6dcc8;padding:6px}td{padding:7px 6px;border-bottom:1px solid #f0e8da}.n{text-align:right;white-space:nowrap}tr.ok td b{color:#2f7a4f}.scan{margin:0 0 16px}.scan img{display:block;max-width:100%;border:1px solid #e6dcc8;border-radius:8px}.scan iframe{width:100%;height:80vh;border:1px solid #e6dcc8;border-radius:8px}.v{color:#6d6456}@media print{.top .b{display:none}body{background:#fff}section{box-shadow:none;border:1px solid #ddd}}</style></head>
<body><main><div class="top"><div><h1>🧾 ${esc(nom)}</h1><p class="v">Grille de tarifs partenaire · interne, jamais visible sur le site</p></div><div><button class="b g" onclick="print()">🖨 Imprimer</button> <a class="b" href="/admin#/tarifs/f/${esc(id)}">Fiche du partenaire ›</a></div></div>
${scansHtml}${blocs.join('') || (scansHtml ? '' : `<section><p>Aucune grille préparée pour ce partenaire.</p></section>`)}</main></body></html>`);
  }));
  /* spécialités d'un fournisseur, cochées sur sa fiche (Jean-Luc, 2026-11-26) : cocher = lui ouvrir une grille, décocher = retirer sa grille */
  A.post('/tarifs/fournisseurs/:id/specialites', sameSite, json, peut('prix'), wrap(async (req, res) => {
    if (!(await store.get('tarifsFournisseurs/' + req.params.id))) return res.status(404).json({ error: 'Fiche introuvable.' });
    const voulues = new Set((Array.isArray(req.body?.cles) ? req.body.cles : []).filter(cleOk));
    const { rubriques, produits } = await catalogueBrut();
    const S = new Set(TAR.specialites(rubriques, produits).map(x => x.cle));
    const ajoutees = [], retirees = [];
    for (const cle of S) {
      const c = (await store.get('tarifsSpecialites/' + cle)) || {};
      const a = !!c.grilles?.[req.params.id];
      if (voulues.has(cle) && !a) { await choixSpe(cle, { fournisseurId: req.params.id }); ajoutees.push(cle); }
      if (!voulues.has(cle) && a) { const g = Object.fromEntries(Object.entries(c.grilles).filter(([k]) => k !== req.params.id)); await store.set('tarifsSpecialites/' + cle, { ...c, grilles: g, fournisseurId: c.fournisseurId === req.params.id ? '' : c.fournisseurId }); retirees.push(cle); }
    }
    if (ajoutees.length || retirees.length) audit(req.ctx, 'spécialités du fournisseur modifiées', 'tarifsFournisseurs/' + req.params.id, `+${ajoutees.length} −${retirees.length}`);
    res.json({ ok: true, ajoutees, retirees });
  }));
  A.post('/tarifs/fournisseurs', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const id = 'f' + rid(8).toLowerCase().replace(/[^a-z0-9]/g, '');
    const f = { ...TAR.ficheFournisseur(req.body), id, scans: [], createdAt: new Date().toISOString(), par: req.ctx.name };
    if (!f.entreprise && !f.nom) return res.status(400).json({ error: 'Indiquez au moins le nom de l’entreprise ou le nom du contact.' });
    await store.set('tarifsFournisseurs/' + id, f);
    audit(req.ctx, 'fiche fournisseur créée', 'tarifsFournisseurs/' + id, TAR.libelleFournisseur(f));
    res.json({ ok: true, fournisseur: f });
  }));
  A.put('/tarifs/fournisseurs/:id', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const avant = await store.get('tarifsFournisseurs/' + req.params.id);
    if (!avant) return res.status(404).json({ error: 'Fiche introuvable.' });
    const f = { ...TAR.ficheFournisseur(req.body, avant), updatedAt: new Date().toISOString() };
    if (!f.entreprise && !f.nom) return res.status(400).json({ error: 'Indiquez au moins le nom de l’entreprise ou le nom du contact.' });
    await store.set('tarifsFournisseurs/' + req.params.id, f);
    audit(req.ctx, 'fiche fournisseur modifiée', 'tarifsFournisseurs/' + req.params.id, TAR.libelleFournisseur(f));
    res.json({ ok: true, fournisseur: { ...f, id: req.params.id } });
  }));
  A.delete('/tarifs/fournisseurs/:id', sameSite, peut('prix'), wrap(async (req, res) => {
    const f = await store.get('tarifsFournisseurs/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Fiche introuvable.' });
    if ((f.scans || []).length) return res.status(409).json({ error: 'Cette fiche contient des documents signés : retirez-les d’abord si vous voulez vraiment la supprimer.' });
    await store.delete('tarifsFournisseurs/' + req.params.id);
    for (const d of await store.list('tarifsSpecialites')) if (d.data?.grilles?.[req.params.id] || d.data?.fournisseurId === req.params.id) { const g = { ...(d.data.grilles || {}) }; delete g[req.params.id]; await store.set('tarifsSpecialites/' + d.id, { ...d.data, grilles: g, fournisseurId: d.data.fournisseurId === req.params.id ? '' : d.data.fournisseurId }); }
    audit(req.ctx, 'fiche fournisseur supprimée', 'tarifsFournisseurs/' + req.params.id, TAR.libelleFournisseur(f));
    res.json({ ok: true });
  }));
  /* scan du document signé (PDF ou photo, depuis l'ordinateur ou l'iPhone) : rangé dans le dossier du fournisseur, jamais public */
  const SCAN_EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
  const uploadScan = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
  A.post('/tarifs/fournisseurs/:id/scans', sameSite, peut('prix'), (req, res, next) => uploadScan.single('fichier')(req, res, err => err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (30 Mo maximum).' : 'Envoi impossible.' }) : next()), wrap(async (req, res) => {
    const f = await store.get('tarifsFournisseurs/' + req.params.id);
    if (!f) return res.status(404).json({ error: 'Fiche introuvable.' });
    const x = req.file; if (!x) return res.status(400).json({ error: 'Aucun fichier.' });
    const ext = SCAN_EXT[x.mimetype] || (/\.(heic|heif)$/i.test(x.originalname || '') ? 'heic' : '');
    if (!ext) return res.status(415).json({ error: 'Format non pris en charge : PDF ou photo (JPG, PNG, HEIC).' });
    const nom = req.params.id + '-' + Date.now().toString(36) + '-' + rid(6).toLowerCase().replace(/[^a-z0-9]/g, '') + '.' + ext;
    fs.writeFileSync(path.join(priveDir, nom), x.buffer);
    const spe = cleOk(req.body?.specialite) ? req.body.specialite : '';
    const scan = { nom, original: String(x.originalname || 'scan.' + ext).slice(0, 120), type: x.mimetype, octets: x.size, at: new Date().toISOString(), par: req.ctx.name || '', specialite: spe, specialiteNom: String(req.body?.specialiteNom || '').slice(0, 80), signeLe: /^\d{4}-\d{2}-\d{2}$/.test(req.body?.signeLe || '') ? req.body.signeLe : '', note: String(req.body?.note || '').slice(0, 300) };
    await store.set('tarifsFournisseurs/' + req.params.id, { ...f, scans: [scan, ...(f.scans || [])] });
    audit(req.ctx, 'document signé déposé', 'tarifsFournisseurs/' + req.params.id, scan.original);
    res.json({ ok: true, scan });
  }));
  A.get('/tarifs/fournisseurs/:id/scans/:nom', peut('prix'), wrap(async (req, res) => {
    const f = await store.get('tarifsFournisseurs/' + req.params.id);
    const s = (f?.scans || []).find(x => x.nom === req.params.nom);
    if (!s || !/^[a-z0-9-]+\.[a-z]+$/.test(s.nom)) return res.status(404).send('Document introuvable.');
    const fic = path.join(priveDir, s.nom);
    if (!fs.existsSync(fic)) return res.status(404).send('Fichier introuvable sur le serveur.');
    res.set('Cache-Control', 'private, no-store').set('X-Robots-Tag', 'noindex');
    if (s.type) res.type(s.type);
    res.set('Content-Disposition', `${'telecharger' in req.query ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(s.original)}`);
    res.sendFile(fic);
  }));
  A.delete('/tarifs/fournisseurs/:id/scans/:nom', sameSite, peut('prix'), wrap(async (req, res) => {
    const f = await store.get('tarifsFournisseurs/' + req.params.id);
    const s = (f?.scans || []).find(x => x.nom === req.params.nom);
    if (!s) return res.status(404).json({ error: 'Document introuvable.' });
    await store.set('tarifsFournisseurs/' + req.params.id, { ...f, scans: f.scans.filter(x => x.nom !== s.nom) });
    try { fs.renameSync(path.join(priveDir, s.nom), path.join(priveDir, 'retire-' + s.nom)); } catch { /* */ }
    audit(req.ctx, 'document signé retiré', 'tarifsFournisseurs/' + req.params.id, s.original);
    res.json({ ok: true });
  }));

  app.use('/api/admin', A);

  /* back-office (application d'une seule page) */
  const adminHtml = () => fs.readFileSync(path.join(PUBLIC, 'admin', 'index.html'), 'utf8').replace(/__V__/g, views.V);
  /* Barbara en application (Jean-Luc, 2026-12-11) : sa propre vignette (sa photo) sur l'écran d'accueil et dans les liens envoyés ;
     c'est le back-office, Barbara s'ouvre toute seule en grand */
  /* icônes : celles du visage Simli quand Barbara a pris ce visage (server/avatar.js), sinon barbara-icon-*.png */
  const iconeBarbara = async n => { try { return await AVATAR.icone(n); } catch (e) { return { fichier: path.join(PUBLIC, `barbara-icon-${n}.png`), v: 'photo' }; } };
  const icUrl = async n => `/barbara/icone-${n}.png?v=${encodeURIComponent((await iconeBarbara(n)).v)}`;
  app.get('/barbara/icone-:n.png', wrap(async (req, res) => {
    const n = [180, 192, 512].includes(+req.params.n) ? +req.params.n : 512;
    res.set('Cache-Control', 'public, max-age=300').sendFile((await iconeBarbara(n)).fichier);
  }));
  app.get('/barbara/manifest.webmanifest', wrap(async (req, res) => res.set('Cache-Control', 'no-store').type('application/manifest+json').send(JSON.stringify({ name: 'Barbara · Magnolia', short_name: 'Barbara', start_url: '/barbara', scope: '/', display: 'standalone', background_color: '#f6f1e6', theme_color: '#1f3b2d', lang: 'fr', icons: await Promise.all([180, 192, 512].map(async n => ({ src: await icUrl(n), sizes: `${n}x${n}`, type: 'image/png' }))) }))));
  app.get('/barbara', wrap(async (req, res) => {
    const site = (env.SITE_URL || (req.protocol + '://' + req.get('host'))).replace(/\/$/, '');
    const [i180, i192, i512] = await Promise.all([icUrl(180), icUrl(192), icUrl(512)]);
    res.set('Cache-Control', 'no-store').type('html').send(adminHtml().replace(/<!--icone-->[\s\S]*?<!--\/icone-->/, '')
      .replace(/<title>[^<]*<\/title>/, '<title>Barbara · Magnolia Traiteur</title>')
      .replace('</head>', `<link rel="manifest" href="/barbara/manifest.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="${i180}"><link rel="icon" type="image/png" sizes="192x192" href="${i192}"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Barbara"><meta name="theme-color" content="#1f3b2d"><meta property="og:title" content="Barbara · votre assistante Magnolia"><meta property="og:description" content="Votre assistante du back-office Magnolia Traiteur."><meta property="og:image" content="${site}${i512}"><meta property="og:image:width" content="512"><meta property="og:image:height" content="512"><meta name="twitter:card" content="summary"></head>`));
  }));
  app.get(['/admin', '/connexion'], (req, res) => res.set('Cache-Control', 'no-store').type('html').send(adminHtml()));

  /* ---------- pages du site ---------- */
  const page = fn => wrap(async (req, res, next) => { const c = app.locals.pdjCatalogue ? app.locals.pdjCatalogue(await cat.get()) : await cat.get(); let html = await fn(c, req, res, next); if (html) { if (apercu(req)) { res.set('X-Robots-Tag', 'noindex').set('Cache-Control', 'no-store'); html = bandeauApercu(html, req._masque); } res.send(html); } });
  /* « Voir la présentation sur le site » depuis le back-office : l'équipe connectée voit la page comme un client, même masquée */
  const apercu = req => 'apercu' in req.query && (req.ctx.role === 'manager' || req.ctx.role === 'collab');
  const bandeauApercu = (html, masque) => html.replace(/(<body[^>]*>)/, `$1<div class="apercu-bo" role="status"><span><b>Aperçu de l’équipe</b> · ${masque ? `cette page est <em>masquée</em> : les clients ne la voient pas encore` : 'voici la page telle que vos clients la voient'}</span><button type="button" onclick="window.close()">Fermer l’aperçu</button></div>`);
  app.get('/', page((c, req) => views.home(c, req)));
  /* « Demander mon devis traiteur −10 % » (e-mail du devis d'un lieu 1001/ABC Salles, Jean-Luc 2026-12-17) : l'accueil, avec la fenêtre
     « Demander un devis » ouverte et déjà remplie (prénom, nom, téléphone, e-mail, événement, date, invités, code postal du lieu).
     Offre expirée : la fenêtre reste remplie, sans la réduction. Jamais indexée (données du client). */
  app.get('/traiteur-salle/:token', page(async (c, req, res, next) => {
    if (!/^[\w-]{8,80}$/.test(req.params.token)) return next();
    const d = await devisParToken(req.params.token);
    const o = d && (OTS.duDevis(c, d) || (d.offreTraiteur && !d.offreTraiteur.applique ? d.offreTraiteur : null)); /* offre expirée : pré-rempli sans réduction */
    if (!o) return next();
    const cl = (d.clientId && await store.get('clients/' + d.clientId)) || {};
    const w = String(cl.nom || '').trim().split(/\s+/).filter(Boolean);
    let i = w.findIndex((x, k) => k >= 1 && /\p{L}{2}/u.test(x) && x === x.toLocaleUpperCase('fr-FR')); if (i < 1) i = Math.min(1, w.length);
    const e = d.evenement || {}, demain = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    const prefill = { prenom: cl.prenom || w.slice(0, i).join(' '), nomFamille: cl.nomFamille || w.slice(i).join(' '), tel: cl.tel || '', email: cl.email || '',
      evenement: e.type || '', date: /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') && e.date >= demain ? e.date : '', invites: +e.invites > 0 ? String(e.invites) : '', cp: o.cp || '' };
    res.set('X-Robots-Tag', 'noindex, nofollow').set('Cache-Control', 'no-store');
    req.conseilSalle = { prefill, offre: OTS.valide(o) ? { token: req.params.token, pct: o.pct, jusqu: o.jusqu, lieu: o.lieu } : null };
    return views.home(c, req);
  }));
  app.get('/boutique', page((c, req, res) => {
    /* plusieurs univers choisis dans le pavé de recherche de l'accueil : /boutique?u=carte-magnolia,douceurs */
    const choix = String(req.query.u || '').split(',').map(x => x.trim()).filter(Boolean);
    const us = views.universListe(c).filter(u => choix.includes(u.slug));
    /* un seul univers présenté en sections (La carte Magnolia) → sa vraie page, avec ses titres Nos entrées, Nos plats… */
    const r1 = us.length === 1 && c.rubriques.find(r => r.slug === us[0].slug && r.parSections);
    if (r1) { const q = new URLSearchParams(req.query); q.delete('u'); return res.redirect(302, '/' + r1.slug + (q.toString() ? '?' + q : '')); }
    if (us.length) {
      const liste = us.flatMap(u => u.prods || []).filter((p, i, a) => a.indexOf(p) === i);
      const chips = `<div class="chips scroll-x">${us.map(u => `<a class="chip on" href="${u.href}">${esc(u.nom)}${u.prods ? ` <small>${u.prods.length}</small>` : ''}</a>`).join('')}</div>`;
      /* paragraphe de présentation adapté aux univers choisis (Jean-Luc, 2026-11-23) */
      const noms = us.map(u => u.nom), liste2 = noms.length > 1 ? noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1] : noms[0];
      const intro = { titre: us.length > 1 ? 'Tous vos univers, réunis sur une seule page' : `Bienvenue dans l’univers ${noms[0]}`,
        texte: `Vous avez choisi ${liste2} : excellent choix ! ${us.length > 1 ? 'Toutes les propositions de ces univers vous attendent ici, côte à côte, pour composer votre événement d’un seul coup d’œil.' : 'Toutes ses propositions vous attendent ici.'}\nFaites votre choix${us.length > 1 ? ' : un clic sur une pastille pour n’afficher qu’un univers' : ''}, ouvrez les fiches pour découvrir photos, prix et détails, puis ajoutez vos coups de cœur à votre sélection. Quand tout vous plaît, demandez votre devis : un seul interlocuteur s’occupe de tout, de la première idée jusqu’au dernier invité.` };
      return views.boutique(c, { intro, titre: 'Vos univers', chapo: us.map(u => u.nom).join(', '), liste, chips, path: '/boutique?u=' + us.map(u => u.slug).join(','), photo: us[0].photo });
    }
    const pg = req.query.q && pageRecherchee(req.query.q, c);
    if (pg) return res.redirect(302, pg.href); /* « zone de livraison » tapé dans la recherche → la page */
    return views.boutique(c, { q: s(req.query.q, 80), titre: req.query.q ? 'Recherche' : 'La boutique' });
  }));
  /* vignette « Lieux » masquée au back-office (Catalogue › Lieux de réception › interrupteur) : les pages Lieux ne sont plus accessibles */
  const lieuxMasques = (c, req) => !apercu(req) && c.rubriques.some(r => r.slug === 'lieux' && r.statut === 'masque');
  app.get('/lieux', page((c, req, res, next) => lieuxMasques(c, req) ? next() : views.lieux(c, req.query)));
  app.get('/lieux/:slug', page((c, req, res, next) => { if (lieuxMasques(c, req)) return next(); const l = c.lieux.find(x => x.slug === req.params.slug && (x.statut !== 'masque' || apercu(req))); if (!l) return next(); req._masque = l.statut === 'masque'; return views.lieu(c, l); }));
  /* la brochure sans prix, avec QR codes (Jean-Luc, 2026-11-27) : voir server/brochure.js */
  const PDF_BROCHURE = path.join(PUBLIC, 'magnolia-traiteur-brochure.pdf');
  const baseBrochure = req => {
    const q = String(req.query.base || '');
    if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(q)) return q;
    const e = String(env.BROCHURE_URL || '').replace(/\/+$/, '');
    if (/^https?:\/\//.test(e)) return e;
    return req.protocol + '://' + req.get('host');
  };
  app.get('/brochure', wrap(async (req, res) => {
    const c = await cat.get();
    const pdf = fs.existsSync(PDF_BROCHURE) ? '/telecharger-la-brochure?v=' + views.V : '';
    const page = BROCHURE.html(c, { base: baseBrochure(req), v: views.V, pdf, barre: !('impression' in req.query), multiple4: 'vistaprint' in req.query, lieuxUrl: env.BROCHURE_LIEUX_URL });
    res.set('X-Robots-Tag', 'noindex').set('Cache-Control', 'no-store').set('Vary', 'Accept-Encoding').type('html');
    /* 1,4 Mo de page (QR codes dessinés) : compressée, elle s'ouvre vite sur téléphone (2026-12-23) */
    if (req.acceptsEncodings('gzip')) return res.set('Content-Encoding', 'gzip').send(await require('util').promisify(require('zlib').gzip)(page));
    res.send(page);
  }));
  app.get('/envoyer-la-brochure', (req, res) => { res.set('X-Robots-Tag', 'noindex').set('Cache-Control', 'no-store').type('html').send(BROCHURE.pageEnvoyer({ base: req.protocol + '://' + req.get('host') })); });
  app.get('/b/:cle', wrap(async (req, res) => { res.set('Cache-Control', 'no-store').redirect(302, BROCHURE.cible(await cat.get(), req.params.cle, await QRM.lire(store))); }));
  app.get(['/telecharger-la-brochure', '/brochure.pdf'], (req, res) => {
    if (!fs.existsSync(PDF_BROCHURE)) return res.redirect(302, '/brochure');
    res.set('Cache-Control', 'no-store, max-age=0').set('X-Robots-Tag', 'noindex'); /* jamais l'ancienne version : le lien du menu change aussi à chaque mise en ligne (?v=) */
    res.set('Content-Disposition', 'inline; filename="Brochure-Magnolia-Traiteur.pdf"');
    res.type('application/pdf').sendFile(PDF_BROCHURE);
  });
  app.get('/ma-selection', page(c => views.selection(c)));
  app.get('/maison', page(c => views.maison(c)));
  app.get('/zone-de-livraison', page(c => views.livraison(c)));
  app.get(['/livraison', '/zones-de-livraison'], (req, res) => res.redirect(301, '/zone-de-livraison'));
  app.get('/comment-commander', page(c => views.commander(c)));
  app.get('/temoignages', page((c, req) => views.temoignages(c, { retour: req.query.retour })));
  app.get('/contact', page(c => views.contact(c)));
  app.get('/entreprises', page(c => views.entreprises(c)));
  app.get(['/entreprise', '/traiteur-entreprise', '/traiteur-entreprises'], (req, res) => res.redirect(301, '/entreprises'));
  /* page d'arrivée Anniversaire (Jean-Luc, 2026-11-30) : hors menu, lien propre pour la publicité Google Ads */
  app.get('/anniversaire', page(c => views.anniversaire(c)));
  app.get(['/anniversaires', '/traiteur-anniversaire', '/fete-anniversaire'], (req, res) => res.redirect(301, '/anniversaire'));
  app.get('/blog', page((c, req) => BLOGV.liste(c, { type: String(req.query.type || '') })));
  app.get(['/reportages', '/nos-reportages'], (req, res) => res.redirect(301, '/blog'));
  app.get('/blog/:slug', page(async (c, req, res, next) => {
    let a = c.blog.find(x => x.slug === req.params.slug);
    if (!a && apercu(req)) a = (await store.list('blog')).map(d => d.data).find(x => x.slug === req.params.slug);
    if (!a) return next();
    req._masque = a.statut !== 'publie';
    return BLOGV.article(c, a);
  }));
  app.get('/cookies', page(c => views.politiqueCookies(c)));
  for (const [u, t] of [['/cgv', 'Conditions générales de vente'], ['/mentions-legales', 'Mentions légales'], ['/confidentialite', 'Confidentialité'], ['/allergenes', 'Allergènes'], ['/conseils', 'Nos conseils'], ['/references', 'Nos références']]) app.get(u, page(c => views.legal(c, u, t)));
  /* pages spécialités du brouillon : gardées pour le référencement */
  const SPECIALITES = { '/buffet-antillais': ['Buffet antillais', 'antillais'], '/buffet-chinois': ['Buffet chinois', 'chinois'], '/buffet-indien': ['Buffet indien', 'indien'], '/paella': ['Paëlla', 'paella'], '/art-de-surprendre': ['L’art de surprendre', 'magicien'] };
  app.get(Object.keys(SPECIALITES), page((c, req, res) => {
    const VERS = { '/buffet-antillais': 'buffet-antillais', '/buffet-chinois': 'buffet-chinois', '/buffet-indien': 'buffet-indien', '/paella': 'paella-party' };
    const sm = c.rubriques.find(x => x.slug === 'saveurs-du-monde');
    if (VERS[req.path] && views.sousVisibles(sm).some(y => y.slug === VERS[req.path])) { res.redirect(301, '/saveurs-du-monde/' + VERS[req.path]); return; }
    const [titre, q] = SPECIALITES[req.path];
    const r = c.rubriques.find(x => x.slug === req.path.slice(1));
    const liste = r ? c.byRub.get(r.slug) : q.split(" ").flatMap(w => cat.search(c, w, 200)).filter((p, i, a) => a.indexOf(p) === i);
    return views.boutique(c, { titre, liste, path: req.path, photo: liste[0]?.photos?.[0]?.src, chapo: r?.chapo || '' });
  }));
  /* page d'une offre promo qui touche plusieurs rubriques, spécialités ou prestations : le bouton du pop-up y mène */
  /* « Nous composons votre buffet végétarien ou végan » (server/composer.js, 2026-11-29) */
  /* fiche produit en fenêtre, pour les compositeurs (public/js/site.js) */
  app.get('/api/apercu-produit/:slug', wrap(async (req, res) => {
    const c = await cat.get();
    const p = c.bySlug.get(String(req.params.slug || ''));
    if (!p || p.statut === 'masque') return res.status(404).json({ erreur: 'Produit introuvable' });
    res.set('Cache-Control', 'public, max-age=300').json({ html: views.apercuProduit(c, p), href: `/${p.rubrique}/${p.slug}` });
  }));
  app.get('/api/composer-buffet', wrap(async (req, res) => {
    const q = req.query || {};
    const budget = Math.round(parseFloat(String(q.budget || '').replace(',', '.')) * 100) || 0;
    res.set('Cache-Control', 'no-store').json(require('./composer').composer(await cat.get(), { regime: String(q.regime || ''), specialite: String(q.specialite || ''), invites: +q.invites || 0, budgetCents: budget > 0 ? budget : 0, budgetTotal: q.budgetType === 'total', essai: +q.essai || 0 }));
  }));
  /* « Nous composons votre cocktail ou buffet français » (server/composer-francais.js, 2026-11-29) */
  app.get('/api/composer-francais', wrap(async (req, res) => {
    const q = req.query || {}, oui = v => v === 'oui' || v === '1' || v === 'true';
    const budget = Math.round(parseFloat(String(q.budget || '').replace(',', '.')) * 100) || 0;
    res.set('Cache-Control', 'no-store').json(require('./composer-francais').composerFrancais(await cat.get(), { /* un seul choix « Votre sélection » : apéritif / dînatoire / buffet (Jean-Luc, 2026-11-29) */ type: q.formule ? (q.formule === 'buffet' ? 'buffet' : /^unite/.test(q.formule) ? 'unite' : 'cocktail') : String(q.type || ''), sansDessert: q.formule === 'unite-ep', sansEntree: q.formule === 'unite-pd', seulesEntrees: q.formule === 'unite-e', fromage: oui(q.fromage), artTable: oui(q.artTable), sansPorc: oui(q.sansPorc), spe: /^[a-z0-9-]{2,60}$/.test(String(q.spe || '')) ? String(q.spe) : '', moment: q.formule && !/^(buffet|unite|unite-ep|unite-pd|unite-e)$/.test(q.formule) ? String(q.formule) : String(q.moment || ''), invites: +q.invites || 0, budgetCents: budget > 0 ? budget : 0, budgetTotal: q.budgetType === 'total', boissons: oui(q.boissons), biere: oui(q.biere), vin: oui(q.vin), planteur: oui(q.planteur), personnel: oui(q.personnel), options: String(q.options || '').split(',').filter(Boolean).slice(0, 40), essai: +q.essai || 0 }));
  }));
  app.get('/offre/:id', page((c, req, res, next) => {
    const p = PROMOS.enCours(c.promos).find(x => x.id === req.params.id);
    if (!p) { res.redirect(302, '/boutique'); return; }
    const t = PROMOS.textes(p, c), liste = PROMOS.produitsConcernes(p, c);
    res.set('X-Robots-Tag', 'noindex');
    return views.boutique(c, { titre: t.titre, chapo: t.texte, liste, path: '/offre/' + p.id, photo: p.photo || liste[0]?.photos?.[0]?.src, seo: { title: t.titre + ' · Magnolia Traiteur', description: t.texte } });
  }));
  app.get('/:rub', page((c, req, res, next) => {
    const r = c.rubriques.find(x => x.slug === req.params.rub && (x.statut !== 'masque' || apercu(req)));
    if (!r) return next();
    req._masque = r.statut === 'masque';
    if (views.sousVisibles(r).length) return views.pageSpecialites(c, r);
    if (r.slug === require('./plateaux-repas').SLUG && r.landing !== false) return views.pagePlateaux(c, r); // page d'arrivée Google Ads « plateau repas » (Jean-Luc, 2026-11-30)
    if (views.LANDINGS[r.slug] && r.landing !== false) return views.pageLanding(c, r, r); // univers en page d'arrivée (Cocktails & buffets français, 2026-11-28)
    const p3 = r.slug === 'grand-large' && r.plateau3d !== false ? views.plateau3dHtml(c, r, c.byRub.get(r.slug)) : '';
    const PR = require('./plateaux-repas'), zonePR = r.slug === PR.SLUG;
    return views.boutique(c, { apres: (zonePR ? PR.zoneHtml() : '') + BLOGV.blocSpecialite(c, r), intro: { titre: r.introTitre, texte: r.introTexte }, rub: r.slug, titre: r.nom, chapo: r.chapo || r.accroche, photo: r.bandeauPhoto || r.photoAccueil || r.photo, path: '/' + r.slug, liste: c.byRub.get(r.slug), sections: views.sectionsRub(r, c.byRub.get(r.slug)), avant: p3, bodyClass: r.slug === require('./noel').SLUG ? 'page-noel' : '' /* fond de Noël et neige (Jean-Luc, 2026-11-29) */, scripts: p3 ? `<script src="/js/plateau.js?v=${views.V}" defer></script>` : zonePR ? `<script src="/js/zone-plateaux.js?v=${views.V}" defer></script>` /* maplibre chargé à l'approche de la carte (audit téléphone 2026-12-10) */ : '' });
  }));
  /* fiche « Matériel traiteur » retirée (2026-11-28) : l'ancienne adresse mène à Les indispensables */
  app.get('/:rub/materiel-traiteur', wrap(async (req, res, next) => {
    const p = (await cat.get()).bySlug.get('materiel-traiteur');
    if (p && p.statut !== 'masque') return next();
    res.redirect(301, '/indispensables');
  }));
  /* Cocktail végane 14 pièces remplacé par le 15 pièces (Jean-Luc, 2026-12-10) : l'ancienne adresse mène au nouveau */
  app.get('/:rub/cocktail-vegane-14-pieces', (req, res) => res.redirect(301, '/traiteur-vegetarien-vegan/cocktail-vegane-15-pieces'));
  app.get('/:rub/:slug', page((c, req, res, next) => {
    const ru = c.rubriques.find(x => x.slug === req.params.rub && (x.statut !== 'masque' || apercu(req)));
    if (ru && views.sousVisibles(ru).length) {
      if (req.params.slug === 'tout') return views.specialite(c, ru, null);
      const x = (apercu(req) ? ru.sous || [] : views.sousVisibles(ru)).find(y => y.slug === req.params.slug);
      if (x) { req._masque = ru.statut === 'masque' || x.statut === 'masque'; return views.specialite(c, ru, x); }
    }
    const p = c.bySlug.get(req.params.slug);
    if (p && p.fusionneDans) { const q = c.bySlug.get(p.fusionneDans); if (q && q.statut !== 'masque') { res.redirect(301, `/${q.rubrique}/${q.slug}`); return; } }
    if (p && p.enRupture && !apercu(req)) { res.redirect(302, '/' + p.rubrique); return; } /* plateau en rupture : retour (temporaire) à la page des plateaux */
    if (p && p.statut === 'masque' && p.redirigeVers && !apercu(req)) { res.redirect(301, p.redirigeVers); return; } /* fiche retirée : son ancienne adresse mène à la page choisie */
    if (!p || (p.statut === 'masque' && !apercu(req))) return next();
    req._masque = p.statut === 'masque';
    /* coffret à partager ouvert depuis la page Plateaux repas : se commande comme les plateaux (Jean-Luc, 2026-12-03) */
    if (req.params.rub === 'plateaux-repas' && p.rubrique !== 'plateaux-repas' && CMDP.coffretAvecPlateaux(p)) return views.produit(c, p, { avecPlateaux: true });
    if (p.rubrique !== req.params.rub && !(p.autresRubriques || []).includes(req.params.rub)) { res.redirect(301, `/${p.rubrique}/${p.slug}`); return; }
    return views.produit(c, p);
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Introuvable.' }));
  /* redirections 301 réglées dans le back-office (bascule de l'ancien site) */
  app.use(wrap(async (req, res, next) => {
    if (req.method !== 'GET') return next();
    const c = await cat.get();
    /* puis les anciennes adresses du site WordPress (server/ancien-site.js), seulement si l'adresse n'existe pas ici */
    const cible = redirectionPour(c.reglages.redirections, req.path) || require('./ancien-site').cibleAncienSite(req.path, c);
    return cible ? res.redirect(301, cible) : next();
  }));
  app.use(wrap(async (req, res) => res.status(404).send(views.erreur(await cat.get()))));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    log.error?.('[erreur]', err);
    /* pour l'équipe connectée, la cause exacte est montrée : on peut la transmettre et corriger vite */
    if (req.path.startsWith('/api') && DISQUE.estPlein(err)) { alerteDisquePlein(); return res.status(507).json({ error: DISQUE.MSG_PLEIN, disquePlein: true }); }
    if (req.path.startsWith('/api')) return res.status(err.status && err.status < 500 ? err.status : 500).json({ error: 'Erreur du serveur. Réessayez.' + (req.ctx && (req.ctx.role === 'manager' || req.ctx.role === 'collab' || req.ctx.stockSeul) ? ` (détail : ${String(err.message || err).slice(0, 200)} · ${req.method} ${req.path})` : '') });
    res.status(500).send('<p style="font-family:sans-serif;padding:2em">Une erreur est survenue. Réessayez dans un instant, ou appelez le 07 63 66 98 92.</p>');
  });

  /* alerte 24 h : vérifiée chaque heure, envoyée seulement de 8 h à 20 h (heure de Paris) */
  async function alerte24h(now = Date.now()) {
    const h = parseInt(new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hour12: false, timeZone: 'Europe/Paris' }).format(new Date(now)), 10) /* « 06 h » : le + donnait NaN */;
    if (h < 8 || h >= 20) return null;
    const a = await preparerAlerte(OPV.sansRepris(store), { site: SITE, esc, bySlug: (await cat.get()).bySlug }, now);
    if (a) { await alerterEquipe(a.sujet, a.html, a.sms); log.log?.(`[alerte 24 h] ${a.demandes} demande(s), ${a.devis} devis`); }
    return a;
  }
  app.locals.alerte24h = alerte24h;
  /* Demandes Anniversaire restées sans réponse (Jean-Luc 2026-12-21) : reprise lancée après le démarrage (les envois du démarrage sont
     retenus pour validation), demande par demande, jamais deux fois (devisAuto.envoye / relance notée), sautée si l'équipe l'a prise en charge.
     - R-2026-0131 Bruno (« Dès que son devis est préparé, envoie-lui ») : fait le 21/12 à 05:25 (D-2026-0172).
     - R-2026-0132 Marine : son devis avait été coupé par une mise en ligne → devis estimatif (lieu + repas), et devis complémentaire
       séparé avec la nouvelle fiche Danseurs et danseuses antillais (« envoie-lui un devis complémentaire avec les danseurs »).
     - R-2026-0076, R-2026-0077, R-2026-0124 (« Envoie une relance aux 3 autres aujourd'hui ») : devis estimatif avec un mot d'excuse
       quand il y a de quoi chiffrer (0124 : lieu), sinon e-mail d'excuse qui demande ce qu'il souhaite (0076) ; événement déjà passé (0077) :
       excuse seulement. */
  /* devis lieu + traiteur restés en brouillon à tort (« location du lieu introuvable »), envoi demandé par Jean-Luc le 2026-12-22 */
  const REFS_LIEU_INTROUVABLE = ['R-2026-0142', 'R-2026-0144', 'R-2026-0145'];
  const REFS_PENICHE_CHAMPS = ['R-2026-0166', 'R-2026-0148']; /* « Aux deux clients » (Jean-Luc, 2026-12-23) */
  const EXCUSE_RETARD = 'Toutes nos excuses pour le délai de notre réponse.';
  let repriseAnnivEnCours = false;
  async function renvoyerAnniv1221() {
    if (repriseAnnivEnCours) return null;
    repriseAnnivEnCours = true;
    try {
      const fait = (await store.get('_migr/anniv1221b')) || { refs: {} };
      if (fait.fini) return null;
      const DANSE = 'danseurs-antillais';
      for (const { id, data: d0 } of await store.list('demandes')) {
        const ref = d0?.ref;
        if (!['R-2026-0132', 'R-2026-0076', 'R-2026-0077', 'R-2026-0124'].includes(ref) || fait.refs[ref]) continue;
        const d = { ...d0, id: d0.id || id }, ct = d.contact || {}, e = d.evenement || {};
        const note = async x => { fait.refs[ref] = { at: new Date().toISOString(), ...x }; await store.set('_migr/anniv1221b', fait); };
        if (d.priseEnCharge) { await note({ saute: 'prise en charge par l’équipe' }); continue; }
        const envies = Array.isArray(d.envies) && d.envies.length ? d.envies : (String(d.message || '').match(/^Envies : (.*)$/m)?.[1] || '').split(',').map(x => x.trim()).filter(Boolean);
        const passe = e.date && e.date < new Date().toISOString().slice(0, 10);
        let r = null;
        if (!passe && !d.devisAuto?.envoye) {
          const serveurs = envies.includes('Personnel de service') ? Math.max(1, Math.ceil((+e.invites || 0) / 25)) : 0;
          r = await devisConseil(d, { envies, serveurs, exclure: ref === 'R-2026-0132' ? [DANSE] : [], excuse: ref === 'R-2026-0132' ? '' : EXCUSE_RETARD }).catch(err => ({ envoye: false, raisons: [err.message] }));
        }
        /* Marine : devis complémentaire séparé, 2 danseurs pour 30 minutes (minimum de la fiche) */
        let r2 = null;
        const c = await cat.get(), pd = c.bySlug.get(DANSE);
        if (ref === 'R-2026-0132' && pd && isEmail(ct.email)) {
          const id2 = await devisDepuisDemande({ ...d, lignes: [], livraison: null, priseEnCharge: true }, IA_CTX, { commercial: null, auto: true, iaDraft: true, estimatif: true, titre: 'Devis complémentaire : danseurs et danseuses antillais',
            intro: `Madame, Monsieur, en complément de votre devis, voici notre proposition pour le groupe de danseurs antillais que vous souhaitiez pour mettre l’ambiance en début de soirée. Le nombre d’artistes (de 2 à 6) et la durée (30 minutes ou 1 heure) sont ajustables.` });
          const dd = await store.get('devis/' + id2);
          const dur = (pd.groupes || []).flatMap(g => g.options || []).find(o => o.id === '30min');
          const pu = (+pd.prixCents || 0) + (+dur?.supCents || 0), cout = pd.coutCents == null ? null : +pd.coutCents + (+dur?.coutCents || 0);
          await store.set('devis/' + id2, { ...dd, canal: d.canal, lignes: SECTIONS.ranger([{ designation: pd.titre, detail: 'Show de 30 minutes en tenue traditionnelle madras, son et musique fournis', qte: Math.max(2, +pd.min || 2), unite: 'danseur', puCents: pu, coutCents: cout, tva: pd.tva ?? 20, produit: DANSE }], slug => c.bySlug.get(slug)) });
          const dv2 = await store.get('devis/' + id2);
          const { lien: l2, ttcCents: t2 } = await envoyerDevis(dv2, { canaux: ['email'], ia: true,
            message: `Comme promis, voici un devis complémentaire pour le groupe de danseurs et danseuses antillais : ${euros(totaux(dv2).ttcCents)} TTC pour 2 artistes et un show de 30 minutes. Il est indépendant de votre premier devis et ajustable (de 2 à 6 artistes, 30 minutes ou 1 heure).\n\nUn membre de notre équipe vous appellera très prochainement pour faire le point avec vous.` });
          r2 = { numero: dv2.numero, ttcCents: t2, lien: l2 };
        }
        /* rien à chiffrer ou événement passé : e-mail d'excuse (relance) */
        let relance = false;
        if (!r?.envoye && isEmail(ct.email)) {
          const R = c.reglages, prenom = prenomDe(ct.nom) || '';
          const corps = passe
            ? `<p>Bonjour ${esc(prenom)},</p><p>Vous nous aviez écrit pour votre ${esc(String(e.type || 'événement').toLowerCase())} du ${esc(dateFr(e.date))}${+e.invites ? ' (' + e.invites + ' invités)' : ''}. Toutes nos excuses : nous n’avons pas pu vous répondre à temps.</p><p>Si vous préparez un autre événement, nous serons ravis de vous aider : traiteur, lieu de réception, personnel. Répondez simplement à cet e-mail ou appelez-nous au ${esc(R.telephone || '07 63 66 98 92')}.</p><p>Bien cordialement,</p>`
            : `<p>Bonjour ${esc(prenom)},</p><p>Merci d’avoir pensé à Magnolia Traiteur pour votre ${esc(String(e.type || 'événement').toLowerCase())}${e.date ? ' du ' + esc(dateFr(e.date)) : ''}${+e.invites ? ' (' + e.invites + ' invités)' : ''}. Toutes nos excuses pour le délai de notre réponse.</p><p>Pour vous envoyer votre devis, dites-nous simplement ce qui vous ferait plaisir : cocktail, buffet (antillais, libanais, paëlla…), repas servi à table, gâteau, boissons, personnel, lieu de réception… Il suffit de répondre à cet e-mail, ou de nous appeler au ${esc(R.telephone || '07 63 66 98 92')}. Vous pouvez aussi composer votre sélection sur notre site : <a href="${SITE}/anniversaire">${esc(SITE.replace(/^https?:\/\//, ''))}/anniversaire</a></p><p>Bien cordialement,</p>`;
          await brevo.sendEmail({ to: ct.email, name: ct.nom, demandeId: d.id, subject: `Magnolia Traiteur : votre demande ${ref}`, replyTo: R.email, html: MRL.cadre({ contenu: corps, R, siteUrl: SITE }), text: corps.replace(/<[^>]+>/g, ' ') });
          relance = true;
          const dd = (await store.get('demandes/' + d.id)) || d;
          await store.set('demandes/' + d.id, { ...dd, historique: [...(dd.historique || []), { at: new Date().toISOString(), statut: dd.statut, par: 'IA', note: passe ? 'e-mail d’excuse (événement passé)' : 'relance : e-mail d’excuse, on lui demande ce qu’il souhaite' }] });
        }
        await note({ envoye: !!r?.envoye, numero: r?.numero || '', raisons: r?.raisons || [], ...(r2 ? { complementaire: r2.numero } : {}), relance });
      }
      fait.fini = new Date().toISOString();
      await store.set('_migr/anniv1221b', fait);
      console.log('[reprise] demandes anniversaire 21/12 :', JSON.stringify(fait.refs));
      return fait.refs;
    } finally { repriseAnnivEnCours = false; }
  }
  app.locals.renvoyerAnniv1221 = renvoyerAnniv1221;
  /* Demandes 1001 Salles restées « nom du lieu introuvable » pour la Petite Péniche en Bas des Champs (Jean-Luc 2026-12-22 : « envoie le devis pour
     la petite péniche de Nicolas à la personne […] qui est en suspens ») : devis du lieu envoyé une fois, sur la même demande, seulement aux
     références choisies par Jean-Luc ; sautée si l'équipe s'en est occupée entre-temps. */
  let reprisePenicheEnCours = false;
  async function renvoyerPenicheChamps(refs = REFS_PENICHE_CHAMPS) {
    if (reprisePenicheEnCours) return null;
    reprisePenicheEnCours = true;
    try {
      const fait = (await store.get('_migr/penicheChampsEnvoi1')) || { refs: {} };
      const reste = refs.filter(r => !fait.refs[r]);
      if (!reste.length) return null;
      const cf = await BOITE.config(), devis = (await store.list('devis')).map(x => x.data);
      for (const { id, data: d } of await store.list('demandes')) {
        if (!reste.includes(d?.ref)) continue;
        /* noté AVANT l'envoi : un redémarrage au mauvais moment ne peut pas envoyer deux fois */
        const note = async x => { fait.refs[d.ref] = { at: new Date().toISOString(), ...x }; await store.set('_migr/penicheChampsEnvoi1', fait); };
        const t = d.ticketId ? await store.get('tickets/' + d.ticketId) : null, an = t?.ia?.analyse, c = await cat.get();
        /* un commercial a pu ouvrir la demande et créer un brouillon encore VIDE : rien n'est parti, le devis part et la demande reste à lui */
        const pourquoi = !d.lieuIntrouvable || d.statut !== 'demande' || d.classee || d.archive || devis.some(v => v?.demandeId === d.id && (v.statut !== 'brouillon' || lignesVendues(v.lignes).length)) ? 'déjà traitée'
          : !an || t.supprime || (t.messages || []).some(m => m.sens === 'sortant') ? 'e-mail déjà traité'
            : lieuDuMail(c, an.lieu)?.slug !== LREMP.SLUG_CHAMPS ? 'autre lieu' : '';
        if (pourquoi) { await note({ saute: pourquoi }); continue; }
        await note({ enCours: true });
        const m = [...(t.messages || [])].reverse().find(x => x.sens === 'entrant') || {};
        /* le lieu seul : c'est ce que Jean-Luc a demandé d'envoyer */
        const r = await devisDepuisMail({ ticket: t, an: { ...an, portail: t.portail || an.portail, prestations: '' }, texte: BM.texteMail(m), email: t.clientEmail || '', auto: cf.auto !== false, essai: cf.essai !== false, petitBudget: null, reprendre: { ...d, id: d.id || id } })
          .catch(err => ({ envoye: false, raisons: [err.message] }));
        if (d.priseEnCharge) { const d2 = await store.get('demandes/' + d.id); if (d2) await store.set('demandes/' + d.id, { ...d2, priseEnCharge: d.priseEnCharge, commercial: d.commercial || '' }); }
        await note({ envoye: !!r.envoye, numero: r.numero || '', raisons: r.raisons || [] });
        const t2 = await store.get('tickets/' + t.id);
        const txt = r.envoye ? `✨ La Petite Péniche en Bas des Champs a été déplacée : devis ${r.numero} de la péniche de Nicolas envoyé au client ${r.a}${r.sms ? ' (e-mail + SMS)' : ''}. ${BM.CLOTURE_AUTO}` : `⚠ Devis de la péniche de Nicolas pas envoyé : ${(r.raisons || []).join(' ; ')}.`;
        await store.set('tickets/' + t.id, { ...t2, ia: { ...t2.ia, devis: r }, ...(r.envoye ? { suspens: false, raison: '', statut: BM.statutApresEnvoi(r) } : { suspens: true, raison: 'Devis pas envoyé : ' + (r.raisons || []).join(' ; ') }), updatedAt: new Date().toISOString(),
          messages: [...(t2.messages || []), { id: require('crypto').randomBytes(4).toString('hex'), at: new Date().toISOString(), sens: 'systeme', texte: txt }] });
      }
      console.log('[reprise] péniche en bas des Champs :', JSON.stringify(fait.refs));
      return fait.refs;
    } finally { reprisePenicheEnCours = false; }
  }
  app.locals.renvoyerPenicheChamps = renvoyerPenicheChamps;
  /* Jean-Luc 2026-12-22 (« OUI envoie tous les devis ») : les 2 devis déjà préparés de chaque demande partent tels quels au client, une seule fois ;
     demande sautée si l'équipe s'en est occupée ou si un devis a changé de statut entre-temps. */
  let repriseLieuEnCours = false;
  async function envoyerBrouillonsLieu(refs = REFS_LIEU_INTROUVABLE) {
    if (repriseLieuEnCours) return null;
    repriseLieuEnCours = true;
    try {
      const fait = (await store.get('_migr/brouillonsLieu1')) || { refs: {} };
      const reste = refs.filter(r => !fait.refs[r]);
      if (!reste.length) return null;
      for (const { id, data: d } of await store.list('demandes')) {
        if (!reste.includes(d?.ref)) continue;
        /* noté AVANT l'envoi : un redémarrage au mauvais moment ne peut pas envoyer deux fois */
        const note = async x => { fait.refs[d.ref] = { at: new Date().toISOString(), ...x }; await store.set('_migr/brouillonsLieu1', fait); };
        const a = d.devisAuto || {}, c = await cat.get(), cl = await store.get('clients/' + d.clientId);
        const dv = a.devisId && await store.get('devis/' + a.devisId), dv2 = a.devis2Id && await store.get('devis/' + a.devis2Id);
        const t = d.ticketId ? await store.get('tickets/' + d.ticketId) : null;
        const lieuDe = n => (c.lieux || []).find(l => l.slug === n) || null;
        const lieu = dv && lieuDe(String((dv.lignes || []).find(l => /^lieu-/.test(l.produit || ''))?.produit || '').replace(/^lieu-/, ''));
        const pourquoi = d.statut !== 'demande' || d.priseEnCharge || d.classee || d.archive || a.envoye ? 'déjà traitée'
          : !dv || !dv2 || dv.statut !== 'brouillon' || dv2.statut !== 'brouillon' || dv.envoyeLe || dv2.envoyeLe || dv.clientId !== d.clientId || dv2.clientId !== d.clientId ? 'devis changés ou déjà envoyés'
            : !lieu ? 'lieu absent du devis' : !isEmail(cl?.email) ? 'pas d’e-mail du client'
              : !t || t.supprime || (t.messages || []).some(m => m.sens === 'sortant') ? 'e-mail déjà traité'
                : [...controleMarge(dv), ...controleMarge(dv2)].join(' ');
        if (pourquoi) { await note({ saute: pourquoi }); continue; }
        await note({ enCours: true });
        try {
          const rmp = d.lieuRemplace ? LREMP.remplacement(c.lieux, lieuDe(d.lieuRemplace.deSlug)) : null;
          const message = messageDeuxDevis({ rmp, portail: d.canal, lieu, e: d.evenement || {}, t1: totaux(dv).ttcCents, t2: totaux(dv2).ttcCents });
          const { ttcCents } = await envoyerDevisGroupe([dv, dv2], { canaux: ['email', ...(cl.tel ? ['sms'] : [])], message, ia: true });
          for (const x of [dv, dv2]) audit(IA_CTX, 'devis envoyé (reprise demandée par Jean-Luc)', 'devis/' + x.id, x.numero);
          const now = new Date().toISOString(), dd = await store.get('demandes/' + id), t2 = await store.get('tickets/' + t.id);
          await store.set('demandes/' + id, { ...dd, devisAuto: { ...a, essaye: now, envoye: true, numero: dv.numero, ttcCents, raisons: [] } });
          await store.set('tickets/' + t.id, { ...t2, ia: { ...t2.ia, devis: { ...(t2.ia?.devis || {}), envoye: true, raisons: [], ttcCents, a: cl.email } }, suspens: false, raison: '', statut: BM.statutApresEnvoi({ envoye: true }), updatedAt: now,
            messages: [...(t2.messages || []), { id: require('crypto').randomBytes(4).toString('hex'), at: now, sens: 'systeme', texte: `✨ Devis ${dv.numero} (lieu) et ${dv2.numero} (traiteur) envoyés au client ${cl.email}${cl.tel ? ' (e-mail + SMS)' : ''}, à la demande de Jean-Luc. ${BM.CLOTURE_AUTO}` }] });
          await note({ envoye: true, numeros: [dv.numero, dv2.numero] });
        } catch (e) { await note({ envoye: false, erreur: e.message }); log.error?.('[reprise brouillons lieu]', d.ref, e); }
      }
      return fait.refs;
    } finally { repriseLieuEnCours = false; }
  }
  app.locals.envoyerBrouillonsLieu = envoyerBrouillonsLieu;
  /* Jean-Luc 2026-12-22 : la Péniche Croisière de Bercy (300 personnes) est trop grande pour les 45 invités de Françoise Cosres → 2e devis,
     sur la même demande, pour la péniche de Nicolas. Le 1er devis reste en place. Réutilisable : ajouter { réf. de la demande : slug du lieu }. */
  const AUTRES_LIEUX = { 'R-2026-0170': 'la-peniche-de-nicolas' };
  let autreLieuEnCours = false;
  async function envoyerAutreLieu(voulus = AUTRES_LIEUX) {
    if (autreLieuEnCours) return null;
    autreLieuEnCours = true;
    try {
      const fait = (await store.get('_migr/autreLieu1')) || { refs: {} };
      const reste = Object.keys(voulus).filter(r => !fait.refs[r]);
      if (!reste.length) return null;
      const c = await cat.get(), devis = (await store.list('devis')).map(x => x.data);
      for (const { id, data: d } of await store.list('demandes')) {
        if (!reste.includes(d?.ref)) continue;
        /* noté AVANT l'envoi : un redémarrage au mauvais moment ne peut pas envoyer deux fois */
        const note = async x => { fait.refs[d.ref] = { at: new Date().toISOString(), ...x }; await store.set('_migr/autreLieu1', fait); };
        const lieu = (c.lieux || []).find(l => l.slug === voulus[d.ref] && l.statut !== 'masque'), prix = lieu && LREMP.prixTtcCents(lieu);
        const e = d.evenement || {}, cl = await store.get('clients/' + d.clientId), siens = devis.filter(v => v?.demandeId === d.id);
        const pourquoi = d.classee || d.archive ? 'demande classée ou archivée'
          : siens.some(v => v.statut === 'accepte') ? 'un devis est déjà signé'
            : siens.some(v => (v.lignes || []).some(l => l.produit === 'lieu-' + voulus[d.ref])) ? 'devis de ce lieu déjà fait'
              : !lieu ? 'lieu introuvable' : !prix ? 'lieu sans tarif' : +lieu.capacite > 0 && +e.invites > +lieu.capacite ? 'trop d’invités pour ce lieu'
                : !isEmail(cl?.email) ? 'pas d’e-mail du client' : '';
        if (pourquoi) { await note({ saute: pourquoi }); continue; }
        await note({ enCours: true });
        try {
          const now = new Date().toISOString(), type = String(e.type || 'événement').toLowerCase();
          const grand = (c.lieux || []).find(l => l.nom === d.lieuDemande);
          const devisId = await devisDepuisDemande({ ...d, id: d.id || id, lignes: [], livraison: null }, IA_CTX, { commercial: d.commercial || null, auto: true, iaDraft: true, canal: d.canal, ...(d.ticketId ? { ticketId: d.ticketId } : {}),
            intro: `Madame, Monsieur, en complément de notre premier devis, voici notre proposition pour votre ${type} à « ${lieu.nom} », un lieu mieux adapté au nombre de vos invités.` });
          const v = await store.get('devis/' + devisId), offre = OTS.poser({ lieu, dateEvt: e.date, now });
          const dv = { ...v, lignes: [LREMP.ligneLieu(lieu, prix)], evenement: { ...v.evenement, lieu: lieu.nom, adresse: '', cp: '', ville: lieu.ville || '' }, ...(offre ? { offreTraiteur: offre } : {}), updatedAt: now };
          await store.set('devis/' + devisId, dv);
          const marge = controleMarge(dv);
          if (marge.length) { await note({ envoye: false, numero: dv.numero, raisons: marge }); continue; }
          const message = `Vous nous avez demandé un devis pour « ${d.lieuDemande || 'un de nos lieux'} »${e.date ? ' le ' + dateFr(e.date) : ''}. ${grand?.capacite ? `Ce lieu accueille jusqu’à ${grand.capacite} personnes : il nous paraît trop grand` : 'Ce lieu nous paraît trop grand'} pour vos ${e.invites} invités.\n\nNous vous proposons donc un lieu plus intime, qui vous conviendra mieux : « ${lieu.nom} »${lieu.ville ? ', à ' + lieu.ville : ''}${lieu.capacite ? ` (jusqu’à ${lieu.capacite} personnes)` : ''}, au tarif de ${euros(prix)} TTC. Vous trouverez le devis ci-dessous.\n\nNotre premier devis reste bien sûr à votre disposition. N’hésitez pas à nous appeler pour toute question : nous serons ravis de vous conseiller.`;
          const { ttcCents } = await envoyerDevis(dv, { canaux: ['email', ...(cl.tel ? ['sms'] : [])], message, ia: true });
          audit(IA_CTX, 'devis d’un autre lieu envoyé (demande de Jean-Luc)', 'devis/' + devisId, dv.numero);
          await note({ envoye: true, numero: dv.numero, ttcCents, sms: !!cl.tel });
        } catch (err) { await note({ envoye: false, erreur: err.message }); log.error?.('[devis autre lieu]', d.ref, err); }
      }
      return fait.refs;
    } finally { autreLieuEnCours = false; }
  }
  app.locals.envoyerAutreLieu = envoyerAutreLieu;
  /* « Archiver les opportunités à date passée » (Jean-Luc, 2026-12-21) : server/archive-dates.js ; une ligne au Journal d'activité */
  async function archiverDatesPassees(now = Date.now()) {
    const faits = await ARCH_DATES.tour(store, now);
    if (faits.length) {
      audit({ name: 'Automatique' }, 'opportunités archivées automatiquement (date de l’événement passée)', 'demandes', faits.length + ' fiche' + (faits.length > 1 ? 's' : '') + ' : ' + faits.slice(0, 30).map(f => `${f.nom || f.ref} (${f.date})`).join(', '));
      log.log?.(`[archive dates passées] ${faits.length} opportunité(s) archivée(s)`);
    }
    return faits;
  }
  app.locals.archiverDatesPassees = archiverDatesPassees;
  if (!opts.noTimers && env.JP_NO_TIMERS !== '1') {
    setTimeout(() => envoyerBrouillonsLieu().catch(e => log.error?.('[reprise brouillons lieu]', e)), 85e3).unref();
    setTimeout(() => envoyerAutreLieu().catch(e => log.error?.('[devis autre lieu]', e)), 70e3).unref();
    setTimeout(() => renvoyerPenicheChamps().catch(e => log.error?.('[reprise péniche Champs]', e)), 80e3).unref();
    setTimeout(() => require('./renvoi-perdu').renvoyer({ store, brevo }).then(r => { if (r.length) log.log?.('[renvoi devis perdu]', JSON.stringify(r)); }).catch(e => log.error?.('[renvoi devis perdu]', e)), 65e3).unref();
    setTimeout(() => renvoyerAnniv1221().catch(e => log.error?.('[reprise anniv 21/12]', e)), 75e3).unref();
    setTimeout(() => alerte24h().catch(e => log.error?.('[alerte 24 h]', e)), 60e3).unref();
    /* opportunités dont la date d'événement est passée : archivées toutes seules (Jean-Luc, 2026-12-21) */
    setTimeout(() => archiverDatesPassees().catch(e => log.error?.('[archive dates passées]', e)), 40e3).unref();
    setInterval(() => archiverDatesPassees().catch(e => log.error?.('[archive dates passées]', e)), 36e5).unref();
    setInterval(() => alerte24h().catch(e => log.error?.('[alerte 24 h]', e)), 36e5).unref();
    setInterval(() => rappelsRdv().catch(e => log.error?.('[rappel rdv]', e)), 6e4).unref();
    setInterval(() => TACHES.tour().catch(e => log.error?.('[rappel tâches]', e)), 6e4).unref();
    setInterval(() => TACHES.tourTodoist().catch(e => log.error?.('[todoist]', e)), 5 * 6e4).unref(); /* nouvelles tâches Todoist (si demandé), au plus toutes les 15 min */
    setInterval(() => GMAIL.tour().catch(e => log.error?.('[gmail]', e)), 5 * 6e4).unref(); /* boîtes Gmail reliées : nouveaux e-mails toutes les 5 min */
    /* espace disque surveillé toutes les 30 min : équipe prévenue avant que le volume soit plein (2026-12-10) */
    const veilleDisque = () => { const a = DISQUE.alerte(DISQUE.place(uploadDir)); if (a?.juste || store.erreur) alerteDisquePlein(); };
    setTimeout(veilleDisque, 45e3).unref(); setInterval(veilleDisque, 30 * 6e4).unref();
    setTimeout(() => rappelBlog().catch(e => log.error?.('[rappel blog]', e)), 90e3).unref();
    setInterval(() => rappelBlog().catch(e => log.error?.('[rappel blog]', e)), 15 * 6e4).unref();
    setTimeout(() => RMK.tour().catch(e => log.error?.('[remarketing]', e)), 120e3).unref();
    setInterval(() => RMK.tour().catch(e => log.error?.('[remarketing]', e)), 10 * 6e4).unref();
    setInterval(() => ANNIV.tour().catch(e => log.error?.('[relance anniversaire]', e)), 30 * 6e4).unref();
    setInterval(() => AVIS.tour().catch(e => log.error?.('[envoi des avis]', e)), 15 * 6e4).unref(); /* demande d'avis après chaque prestation (Jean-Luc, 2026-12-23) */
    setInterval(() => tourRelancesDevis().catch(e => log.error?.('[relance auto devis]', e)), 15 * 6e4).unref(); /* relances de devis automatiques (Jean-Luc, 2026-12-18) */
    setTimeout(() => RECUES.tour().catch(() => {}), 90e3).unref(); setInterval(() => RECUES.tour().catch(() => {}), 10 * 6e4).unref(); /* factures fournisseurs reçues par e-mail (Jean-Luc, 2026-12-23) */
    setInterval(() => tourPlateaux().catch(e => log.error?.('[plateaux repas]', e)), 2 * 6e4).unref();
    setTimeout(() => require('./achat-manquant').completerDevis(store).catch(e => log.error?.('[achat lignes libres]', e)), 60e3).unref(); /* prix d'achat du catalogue sur les lignes libres (personnel, packs…) */
    setInterval(() => DEROULES.tour().catch(e => log.error?.('[déroulés]', e)), 30 * 6e4).unref();
    setInterval(() => BILAN_ADS.tour().catch(e => log.error?.('[bilan ads]', e)), 20 * 6e4).unref(); /* le lundi dès 7 h : bilan Google Ads de la semaine */
    setTimeout(() => BILAN_ADS.tour().catch(e => log.error?.('[bilan ads]', e)), 150e3).unref();
    setInterval(() => PHOTO_PRESTA.tour().catch(e => log.error?.('[photo prestation]', e)), 5 * 6e4).unref();
    setTimeout(() => PHOTO_PRESTA.completerAnciennes().then(n => n && log.log?.(`[photo prestation] ${n} photo(s) complétée(s) : client, lieu, ville`)).catch(e => log.error?.('[photo prestation] anciennes', e)), 20e3).unref();
  }

  GARDE.terminer(); /* fin du démarrage : les envois redeviennent normaux */
  store._surMigr = null;
  app.locals.store = store;
  app.locals.seoIa = () => lancerSeoIa() || Promise.resolve(0);
  app.locals.remplirSeo = remplirSeoCatalogue;
  app.locals.catalogue = cat;
  return app;
}

if (require.main === module) {
  createApp().then(app => {
    const port = +(process.env.PORT || 3000);
    app.listen(port, () => console.log(`Magnolia Traiteur : http://localhost:${port}`));
    /* arrêt demandé par l'hébergeur (mise en ligne) : on termine d'écrire la base avant de quitter */
    for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { Promise.resolve(app.locals.store.flush?.()).catch(e => console.error(e)).finally(() => process.exit(0)); });
  }).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { createApp, redirectionPour };
