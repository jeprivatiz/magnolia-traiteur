'use strict';
/*
 * Envoyer une offre par e-mail et/ou SMS à une partie du fichier (Jean-Luc, 2026-12-27) : CRM > Offre promo > « 📣 Envoyer une offre ».
 * « On a 40 000 clients, je ne veux pas l'envoyer aux 40 000 […] sélectionner les clients par mois de commande […] savoir qui a déjà
 *   reçu la première offre […] relancer soit par mail, soit par SMS, soit par les deux », puis « le montant validé, traiteur / lieu /
 *   les deux, homme ou femme, le profil de l'événement », puis « un ancien client qui a commandé ou un prospect qui n'a pas validé ».
 *
 * - Commandes = affaires signées de l'ancien CRM (`affaires`), devis signés sur le site, et factures de l'ancien CRM pour les clients
 *   qui n'ont aucune affaire. Tous les critères de commande (mois, montant, événement, prestation) portent sur LA MÊME commande.
 * - Ancien client = au moins une commande. Prospect = une demande ou un devis sur le site, sans aucune commande. Les autres contacts
 *   importés sont « aucune commande retrouvée » : l'ancien CRM n'a donné que les affaires signées, rien ne dit s'ils ont demandé un devis.
 * - Ce qui n'est pas écrit dans le fichier est rangé dans « pas précisé », jamais deviné.
 * - Jamais : désinscrits, « ne pas contacter », prestataires ; une adresse ou un portable présent sur deux fiches ne reçoit qu'un message,
 *   et une désinscription vaut pour toutes les fiches qui ont la même adresse.
 * - Un envoi = `_mailings/<id>` (une ligne par destinataire, écrite par le tour d'envoi seulement) + `_mailingsEtat/<id>` (en cours,
 *   en pause, arrêté, terminé). Le tour passe chaque minute et respecte la limite par jour ; il reprend après un redémarrage.
 *   Une ligne est notée « envoi » avant de partir : si le serveur s'arrête à cet instant, elle devient « doute » et n'est JAMAIS renvoyée.
 */
const crypto = require('crypto');
const DIF = require('./diffusion');
const PROMOS = require('./promos');
const { estRepris } = require('./opps-validees');
const { rid, prenomDe, pourRecherche, sansEspaces, motsRecherche, motTrouve } = require('./util');

const J = 864e5;
const RECENT_J = 60; /* demande ou devis de moins de 60 jours : un commercial est déjà dessus */
const CANAUX = ['email', 'sms', 'deux'];
const PAR_JOUR = [50, 100, 300, 500, 1000, 2000];
const LOT = 20; /* messages par canal à chaque tour (une minute) */
const TYPES = [['anniversaire', 'Anniversaire'], ['entreprise', 'Entreprise'], ['mariage', 'Mariage, PACS, fiançailles'], ['bapteme', 'Baptême, communion, bar-mitsva'], ['fete', 'Cocktail, fête, soirée'], ['autre', 'Autre'], ['inconnu', 'Pas précisé']];
const PRESTAS = [['T', 'Traiteur (chez le client)'], ['TL', 'Lieu + traiteur'], ['L', 'Lieu (traiteur pas précisé)'], ['inconnu', 'Pas précisé']];
const GENRES = [['F', 'Femmes'], ['H', 'Hommes'], ['inconnu', 'Pas précisé']];

const s = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const net = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();
const jourOk = d => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? String(d).slice(0, 10) : '');
const jourParis = d => { const t = Date.parse(d || ''); return Number.isFinite(t) ? DIF.heureParis(new Date(t)).jour : ''; };
const cleMail = e => String(e || '').trim().toLowerCase();

/* famille d'événement */
function typeDe(v) {
  const t = net(v);
  if (!t || /non trouve|bloque|inconnu/.test(t)) return 'inconnu';
  if (/anniv/.test(t)) return 'anniversaire';
  if (/mariage|\bpacs\b|fiancail|vin d honneur|henne/.test(t)) return 'mariage';
  if (/bapt|communion|mitz|mitsv/.test(t)) return 'bapteme';
  if (/entreprise|corporate|professionnel|seminaire|after ?work|team ?building|pot de depart|lancement|conference|assemblee|remise de prix|congres|inauguration|salon|arbre de noel|plateaux? repas/.test(t)) return 'entreprise';
  if (/cocktail|fete|soiree|brunch|diner|dejeuner|reunion familiale|buffet/.test(t)) return 'fete';
  return 'autre';
}
/* affaire de l'ancien CRM : le lieu dit si c'était chez le client (traiteur) ou dans un lieu loué ; le traiteur en plus du lieu
   n'est connu que si le titre d'une facture du même client, à la même période, le dit */
const RE_TRAITEUR = /traiteur|buffet|paella|couscous|street ?food/;
function prestaAffaire(a, factures = []) {
  const l = net(a.lieu);
  if (!l || /options|creer le lieu|a nous de trouver/.test(l)) return 'inconnu';
  if (/lieu du client|click ?& ?collect/.test(l)) return 'T';
  const de = Date.parse(a.accepteLe || a.dateEvt) - 60 * J, a_ = Date.parse(a.dateEvt || a.accepteLe) + 60 * J;
  return factures.some(f => { const t = Date.parse(f.date); return t >= de && t <= a_ && RE_TRAITEUR.test(net(f.oppTitre)); }) ? 'TL' : 'L';
}

/* une personne par fiche : { …profil, genre, prenom, commandes: [{ jour, evt, ht, type, presta }], contact } */
function personnes({ clients, demandes = [], devis = [], factures = [], affaires = [], facturesTl = [], avisTl = [], totaux, typeDevis = () => '', aujourdHui }) {
  const profils = DIF.profils({ clients, demandes, devis, factures, totaux });
  const cde = new Map(), dems = new Map(), enCours = new Map(), factDe = new Map(), demDe = new Map(demandes.map(d => [d.id, d]));
  const ajoute = (id, c, dans = cde) => { if (!id) return; if (!dans.has(id)) dans.set(id, []); dans.get(id).push(c); };
  const occupe = (id, quoi) => { if (id && !enCours.has(id)) enCours.set(id, quoi); };
  const limite = new Date(Date.parse(aujourdHui + 'T12:00:00Z') - RECENT_J * J).toISOString().slice(0, 10);
  for (const f of facturesTl) if (f.clientId) { if (!factDe.has(f.clientId)) factDe.set(f.clientId, []); factDe.get(f.clientId).push(f); }
  const avecAffaire = new Set();
  for (const a of affaires) {
    if (!a.clientId || a.statut !== 'gagnee') continue;
    avecAffaire.add(a.clientId);
    ajoute(a.clientId, { jour: jourOk(a.accepteLe) || jourOk(a.ajouteLe), evt: jourOk(a.dateEvt), ht: a.montantHtCents || 0, type: typeDe(a.evenement), presta: prestaAffaire(a, factDe.get(a.clientId)) });
    if (jourOk(a.dateEvt) >= aujourdHui) occupe(a.clientId, 'Événement à venir');
  }
  for (const [id, L] of factDe) if (!avecAffaire.has(id)) for (const f of L) if (f.netHtCents > 0) {
    const t = net(f.oppTitre);
    ajoute(id, { jour: jourOk(f.date), evt: '', ht: f.netHtCents, type: typeDe(t), presta: /^traiteur/.test(t) ? 'T' : 'inconnu' });
  }
  const avecDevis = new Set();
  for (const v of devis) {
    const d = demDe.get(v.demandeId), id = v.clientId || d?.clientId;
    if (!id) continue;
    const evt = jourOk(v.evenement?.date || d?.evenement?.date);
    const x = { jour: jourParis(v.signature?.at || v.accordManuel?.at || v.createdAt), evt, ht: totaux(v).htCents, type: typeDe(v.evenement?.type || d?.evenement?.type), presta: typeDevis(v) || 'inconnu' };
    if (v.statut !== 'accepte') { if (v.statut !== 'brouillon') { ajoute(id, { ...x, jour: jourParis(d?.createdAt || v.createdAt) }, dems); if (d) avecDevis.add(d.id); } }
    else if (!estRepris(v) || !avecAffaire.has(id)) ajoute(id, x); /* dossier repris de Teamleader : déjà compté avec les affaires */
    if (v.statut === 'accepte' && evt >= aujourdHui) occupe(id, 'Événement à venir');
    else if (v.statut !== 'refuse' && jourParis(v.createdAt) >= limite) occupe(id, 'Devis en cours');
  }
  for (const d of demandes) if (d.type !== 'contact' && !avecDevis.has(d.id)) ajoute(d.clientId, { jour: jourParis(d.createdAt), evt: jourOk(d.evenement?.date), ht: 0, type: typeDe(d.evenement?.type), presta: 'inconnu' }, dems);
  for (const d of demandes) if (d.type !== 'contact' && !['refuse'].includes(d.statut) && jourParis(d.createdAt) >= limite) occupe(d.clientId, 'Demande en cours');
  for (const x of avisTl) if (jourOk(x.date) >= aujourdHui) occupe(x.clientId, 'Événement à venir');
  const parId = new Map(clients.map(c => [c.id, c]));
  const stopMail = new Set(), stopTel = new Set();
  for (const p of profils) { if (p.stopEmail && p.email) stopMail.add(cleMail(p.email)); if (p.stopSms && p.mobile) stopTel.add(p.mobile); }
  return profils.map(p => {
    const c = parId.get(p.id) || {};
    const presta = c.genre === 'prestataire' || (c.genre !== 'client' && p.metiers.length > 0) || /responsable.*salle/i.test(c.fonction || '');
    return {
      id: p.id, nom: p.nom, societe: p.societe, email: p.email.trim(), tel: p.tel, mobile: p.mobile, pro: p.pro, prenom: prenomSur(c),
      genre: p.civ === 'Mme' ? 'F' : p.civ === 'M.' ? 'H' : 'inconnu', commandes: cde.get(p.id) || [], demandes: cde.has(p.id) ? [] : dems.get(p.id) || [], enCours: enCours.get(p.id) || '',
      accord: !!(c.consentement && (c.consentement.email || c.consentement.sms) && !c.consentement.base),
      okEmail: !presta && p.emailOk && !p.stopEmail && !stopMail.has(cleMail(p.email)), okSms: !presta && !!p.mobile && !p.stopSms && !stopTel.has(p.mobile),
      prestataire: presta, stop: p.stopEmail && p.stopSms,
    };
  });
}
/* prénom seulement quand c'est vraiment une personne (« CIC EST » n'a pas de prénom) */
function prenomSur(c) {
  const nom = s(c.nom), p = s(c.prenom, 40);
  if (p.length > 1) return p;
  if (!/\s/.test(nom) || nom === nom.toLocaleUpperCase('fr-FR') || net(nom) === net(c.societe)) return '';
  const x = prenomDe(nom); return x.length > 1 && !/[\d@&]/.test(x) ? x : '';
}

/* critères propres, tels que l'écran les envoie */
function criteres(b = {}) {
  const liste = (v, ok) => [...new Set(Array.isArray(v) ? v.map(String) : [])].filter(ok);
  const dans = L => x => L.some(([k]) => k === x);
  const cents = v => Math.max(0, Math.round((parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0) * 100));
  return {
    canal: CANAUX.includes(b.canal) ? b.canal : 'email',
    base: ['commandes', 'prospects', 'sans', 'tous'].includes(b.base) ? b.base : 'commandes',
    dateSur: b.dateSur === 'evt' ? 'evt' : 'jour',
    mois: liste(b.mois, x => /^\d{4}-(0[1-9]|1[0-2])$/.test(x)).slice(0, 400),
    min: cents(b.min), max: cents(b.max),
    types: liste(b.types, dans(TYPES)), prestas: liste(b.prestas, dans(PRESTAS)), genres: liste(b.genres, dans(GENRES)),
    pro: ['pro', 'part'].includes(b.pro) ? b.pro : '', q: s(b.q, 80),
    recu: b.recu === 'deja' || b.recu === 'tous' || /^(sauf_)?ml_[\w-]{4,20}$/.test(b.recu || '') ? b.recu : 'jamais',
    repos: [0, 7, 15, 30, 60, 90].includes(+b.repos) && b.repos !== '' && b.repos != null ? +b.repos : 15,
    enCours: b.enCours === true, /* true = écrire aussi à ceux qui ont un dossier en cours */
    nbMax: Math.min(100000, Math.max(0, Math.round(+b.nbMax || 0))),
  };
}
const critereCommande = k => k.mois.length || k.min || k.max || k.types.length || k.prestas.length;

/* qui a déjà reçu quoi : par fiche, par adresse et par portable → [{ id envoi, at, canal }] */
const RECU = new Set(['ok', 'doute', 'envoi']), PREVU = new Set(['attente']);
function dejaRecus(envois, parId) {
  const m = new Map(), prevus = new Set();
  const note = (cles, x) => { for (const c of cles) if (c) { if (!m.has(c)) m.set(c, []); m.get(c).push(x); } };
  for (const E of envois) {
    if (!E.live) continue;
    for (const d of E.dests || []) {
      const p = parId.get(d.id), cles = ['i:' + d.id, p?.email ? 'e:' + cleMail(p.email) : '', p?.mobile ? 't:' + p.mobile : ''];
      const can = [RECU.has(d.e) ? 'email' : '', RECU.has(d.s) ? 'sms' : ''].filter(Boolean);
      if (can.length) note(cles, { id: E.id, nom: E.nom || '', at: d.at || E.at, canaux: can });
      if (['en_cours', 'pause'].includes(E.etat) && (PREVU.has(d.e) || PREVU.has(d.s))) for (const c of cles) if (c) prevus.add(c);
    }
  }
  const cles = p => ['i:' + p.id, p.email ? 'e:' + cleMail(p.email) : '', p.mobile ? 't:' + p.mobile : ''].filter(Boolean);
  return {
    de: p => { const vus = new Map(); for (const c of cles(p)) for (const x of m.get(c) || []) vus.set(x.id, x); return [...vus.values()].sort((a, b) => String(b.at).localeCompare(String(a.at))); },
    prevu: p => cles(p).some(c => prevus.has(c)),
  };
}

/* sélection : [{ p, e: bool, s: bool, cde, recus }], du client le plus récent au plus ancien */
function selection(P, k, recus, now = Date.now()) {
  const mois = new Set(k.mois), avecCde = !!critereCommande(k), out = [];
  const mots = motsRecherche(k.q), ecarte = { enCours: 0, deja: 0 };
  for (const p of P) {
    if (!(k.canal === 'email' ? p.okEmail : k.canal === 'sms' ? p.okSms : p.okEmail || p.okSms)) continue;
    let L = k.base === 'prospects' ? p.demandes : p.commandes; /* prospects : les mêmes critères portent sur leur demande */
    if (avecCde || k.base === 'commandes' || k.base === 'prospects') { if (!L.length) continue; } else if (k.base === 'sans' && (L.length || p.demandes.length)) continue;
    if (k.base === 'sans' && avecCde) continue;
    if (avecCde) {
      L = L.filter(c => (!mois.size || mois.has(String(c[k.dateSur] || '').slice(0, 7))) && (!k.min || c.ht >= k.min) && (!k.max || c.ht <= k.max)
        && (!k.types.length || k.types.includes(c.type)) && (!k.prestas.length || k.prestas.includes(c.presta)));
      if (!L.length) continue;
    }
    if (k.genres.length && !k.genres.includes(p.genre)) continue;
    if (k.pro && (k.pro === 'pro') !== p.pro) continue;
    if (mots.length) { const t = [p.nom, p.societe, p.email, p.tel, String(p.tel).replace(/\D/g, '')].join(' '), h = pourRecherche(t), hc = sansEspaces(t); if (!mots.every(w => motTrouve(h, hc, w))) continue; }
    const r = recus.de(p);
    if (!k.enCours && p.enCours) { ecarte.enCours++; continue; }
    if (recus.prevu(p) || (k.recu === 'jamais' && r.length)) { ecarte.deja++; continue; }
    if (k.recu === 'deja' && !r.length) continue;
    if (k.recu.startsWith('sauf_') && r.some(x => x.id === k.recu.slice(5))) { ecarte.deja++; continue; } /* tout le monde, sauf ceux qui ont reçu cette offre-là */
    if (k.recu.startsWith('ml_') && !r.some(x => x.id === k.recu)) continue;
    if (k.recu !== 'jamais' && k.repos && r.length && now - Date.parse(r[0].at) < k.repos * J) { ecarte.deja++; continue; }
    const cde = L.reduce((a, c) => (!a || String(c.jour) > String(a.jour) ? c : a), null);
    out.push({ p, cde, recus: r });
  }
  out.sort((a, b) => String(b.cde?.jour || '').localeCompare(String(a.cde?.jour || '')) || a.p.id.localeCompare(b.p.id));
  const mails = new Set(), tels = new Set(), fin = [];
  for (const x of out) {
    const m = cleMail(x.p.email);
    x.e = k.canal !== 'sms' && x.p.okEmail && !mails.has(m); x.s = k.canal !== 'email' && x.p.okSms && !tels.has(x.p.mobile);
    if (!x.e && !x.s) continue;
    if (x.e) mails.add(m); if (x.s) tels.add(x.p.mobile);
    fin.push(x);
  }
  return { liste: fin, ecarte };
}

/* ---------- message ---------- */
const TEXTE_DEFAUT = {
  email: {
    objet: '{prenom}, découvrez le nouveau site Magnolia Traiteur', titre: 'Notre nouveau site est en ligne',
    corps: 'Bonjour {prenom},\n\nVous nous avez déjà fait confiance, et nous vous en remercions. Nous avons le plaisir de vous présenter **notre nouveau site**.\n\nVous y trouverez toutes nos prestations avec leurs prix :\n- buffets et cocktails, saveurs du monde (antillais, libanais, indien, italien…)\n- plateaux repas, coffrets à partager, animations salées et sucrées\n- personnel de service, vaisselle, musique et lieux de réception\n\nVous composez votre sélection en quelques clics et vous recevez votre devis.{offre}\n\nUne question ? Répondez simplement à cet e-mail : nous vous conseillons avec plaisir.',
    photo: '', bouton: { texte: 'Découvrir le site', lien: '/' },
  },
  sansCommande: 'Bonjour {prenom},\n\nNous avons le plaisir de vous présenter **notre nouveau site**.\n\n',
  sms: { texte: 'Magnolia Traiteur : Bonjour {prenom}, découvrez notre nouveau site{offre} {site}' },
  remise: { objet: '{prenom}, {remise} pour découvrir notre nouveau site', titre: '{remise}, rien que pour vous', bouton: 'Profiter de ma remise',
    email: '\n\nPour l’occasion, nous vous offrons **{remise}**, jusqu’au **{date_fin}**. La remise s’applique toute seule dans votre sélection quand vous passez par le bouton ci-dessous. Offre personnelle, valable une fois, non cumulable avec d’autres promotions.',
    sms: 'Magnolia Traiteur : {prenom}, {remise} jusqu’au {date_fin} sur notre nouveau site {site}' },
};
function offreTexte(p, c) {
  if (!p) return { email: '', sms: '' };
  const t = PROMOS.textes(p, c), fin = p.fin ? ' jusqu’au ' + PROMOS.dateLongue(p.fin) : '', mini = p.minCents ? ` dès ${Math.round(p.minCents / 100)} € de commande` : '';
  return { email: `\n\n**${t.remise} ${t.portee}**${mini}${fin}. La remise s’applique toute seule dans votre sélection.`, sms: ` : ${t.remise.replace('−', '-').replace(/ %/, '%')}${mini}${p.fin ? ' jusqu’au ' + p.fin.slice(8, 10) + '/' + p.fin.slice(5, 7) : ''} !` };
}
function propre(b = {}, k) {
  const e = b.email || {}, m = b.sms || {}, out = {};
  if (k !== 'sms') out.email = { objet: s(e.objet, 150), titre: s(e.titre, 150), corps: s(e.corps, 8000), photo: /^(\/(?!\/)|https:\/\/)/.test(s(e.photo, 400)) ? s(e.photo, 400) : '', bouton: s(e.bouton?.texte, 40) && /^(\/(?!\/)|https?:\/\/)/.test(s(e.bouton?.lien, 300)) ? { texte: s(e.bouton.texte, 40), lien: s(e.bouton.lien, 300) } : null };
  if (k !== 'email') out.sms = { texte: s(m.texte, 700) };
  return out;
}
/* ---------- remise choisie dans l'écran d'envoi (Jean-Luc, 2026-12-27 : « choisir le pourcentage […] ou un montant, que je puisse taper ») ----------
   Réservée aux personnes qui reçoivent le message : chacune a son lien (code « AM » + envoi + secret), la remise s'applique toute seule dans
   « Ma sélection » et sur le devis (même mécanisme que la Relance anniversaire), jusqu'à la date choisie, une seule commande signée par personne,
   jamais cumulée avec une offre du site ou un bon d'achat. */
const eur = c => (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : String(c / 100).replace(/\B(?=(\d{3})+$)/g, ' ')) + ' €';
const pctTxt = v => String(v).replace('.', ',') + ' %';
const remiseTexte = (o, sms) => `${o.type === 'pct' ? pctTxt(o.valeur) + ' de remise' : eur(o.valeur) + ' offerts'}${o.minCents ? ` dès ${eur(o.minCents)}${sms ? '' : ' de commande'}` : sms ? '' : ' sur votre commande'}`; /* SMS court : un seul crédit par personne */
const PCT_MAX = 50, EUR_MAX = 1000 * 100;
/* dernier instant du jour choisi, heure de Paris */
const finDuJour = j => ['+01:00', '+02:00'].map(z => new Date(`${j}T23:59:59${z}`)).find(d => { const h = DIF.heureParis(d); return h.jour === j && h.heure === 23; });
function lireRemise(b, aujourdHui) {
  if (!b || !['pct', 'eur'].includes(b.type)) return { offre: null, erreur: '' };
  const num = v => { const x = parseFloat(String(v ?? '').replace(/[\s\u202f%€]/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
  const valeur = b.type === 'pct' ? Math.round(num(b.valeur) * 10) / 10 : Math.round(num(b.valeur) * 100), minCents = Math.max(0, Math.round(num(b.min) * 100)), fin = jourOk(b.fin);
  const erreur = !(valeur > 0) ? (b.type === 'pct' ? 'Indiquez le pourcentage de remise.' : 'Indiquez le montant offert.')
    : b.type === 'pct' && valeur > PCT_MAX ? `La remise ne peut pas dépasser ${PCT_MAX} %.` : b.type === 'eur' && valeur > EUR_MAX ? `Le montant offert ne peut pas dépasser ${eur(EUR_MAX)}.`
      : b.type === 'eur' && minCents < valeur * 2 ? `Avec ${eur(valeur)} offerts, indiquez une commande minimum d’au moins ${eur(valeur * 2)}.`
        : !fin || !finDuJour(fin) ? 'Indiquez jusqu’à quand la remise est valable.' : fin <= aujourdHui ? 'La remise doit rester valable au moins jusqu’à demain.' : '';
  return { offre: erreur ? null : { type: b.type, valeur, minCents, fin, jusquau: finDuJour(fin).toISOString() }, erreur };
}
/* {remise} et {date_fin} sont écrits une fois pour toutes dans le message */
const RE_REMISE = /\{(remise|date_fin)\}/i;
function avecRemise(m, o) {
  if (!o) return m;
  const f = (t, sms) => String(t || '').replace(/\{remise\}/gi, remiseTexte(o, sms)).replace(/\{date_fin\}/gi, sms ? o.fin.slice(8, 10) + '/' + o.fin.slice(5, 7) : PROMOS.dateLongue(o.fin));
  return { ...m, ...(m.email ? { email: { ...m.email, objet: f(m.email.objet), titre: f(m.email.titre), corps: f(m.email.corps) } } : {}), ...(m.sms ? { sms: { texte: f(m.sms.texte, true) } } : {}) };
}
const ALPHA = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const secret = n => Array.from({ length: n }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('');
const codeDe = (id, k) => 'AM' + id.slice(3) + k;
const CODE_VIDE = 'AM' + 'x'.repeat(18);

/* « {prenom}, découvrez… » sans prénom → « Découvrez… » */
const remplir = (t, prenom) => { const x = String(t || '').replace(/\{prenom\}/gi, prenom || '').replace(/ +([,.])/g, '$1').replace(/^\s*,\s*/, '').trim(); return prenom ? x : x.charAt(0).toLocaleUpperCase('fr-FR') + x.slice(1); };

/* erreurs de Brevo qui concernent tout le monde (crédits, clé, forfait) : inutile de continuer */
const BLOCAGE = /\b(401|402|403|429)\b|credit|crédit|quota|unauthori[sz]ed/i;
const emailOuvert = now => { const h = DIF.heureParis(new Date(now)); return h.heure >= 8 && h.heure < 20; };

function creerMailing({ store, cat, brevo, ia, iaErreur, IA, SITE, totaux, typeDevis, isEmail, lienDesinscription, signer, signataire, lienSms, log = console, auto = true, SITE_COURT = DIF.lienCourt(SITE) }) {
  const data = async k => (await store.list(k)).map(x => x.data && { ...x.data, id: x.data.id || x.id }).filter(Boolean);
  let cache = null;
  const aujourdhui = (now = Date.now()) => DIF.heureParis(new Date(now)).jour;
  async function lesPersonnes(frais) {
    if (!frais && cache && Date.now() - cache.at < 60e3) return cache.P;
    const [clients, demandes, devis, factures, affaires, facturesTl, avisTl] = await Promise.all(['clients', 'demandes', 'devis', 'factures', 'affaires', 'facturesTl', 'avisTl'].map(data));
    const c = await cat.get();
    const P = personnes({ clients, demandes, devis, factures, affaires, facturesTl, avisTl, totaux, typeDevis: v => typeDevis(v, c), aujourdHui: aujourdhui() });
    cache = { at: Date.now(), P };
    return P;
  }
  async function lesEnvois() {
    const [L, E] = await Promise.all([store.list('_mailings'), store.list('_mailingsEtat')]), etat = new Map(E.map(x => [x.id, x.data]));
    return L.filter(x => !x.data?.essai).map(x => ({ ...x.data, etat: etat.get(x.id)?.statut || 'pause', raison: etat.get(x.id)?.raison || '' }));
  }
  const choisir = async (b, frais) => {
    const P = await lesPersonnes(frais), k = criteres(b?.criteres), envois = await lesEnvois();
    const r = selection(P, k, dejaRecus(envois, new Map(P.map(p => [p.id, p])))), ex = new Set((Array.isArray(b?.exclus) ? b.exclus : []).map(String));
    const vus = r.liste, gardes = vus.filter(x => !ex.has(x.p.id));
    return { k, ex, vus, choisis: k.nbMax ? gardes.slice(0, k.nbMax) : gardes, ecarte: r.ecarte };
  };
  const nbSmsDe = async (m, liste, code) => { if (!m?.texte) return { parSms: 0, total: 0 }; const L = await lienSms(); let total = 0, max = 0; const memo = new Map(); for (const x of liste) if (x.s) { const n = memo.get(x.p.prenom) ?? DIF.comptage(smsTexte(m, x.p.prenom, L, code)).sms; memo.set(x.p.prenom, n); total += n; max = Math.max(max, n); } return { parSms: max || DIF.comptage(smsTexte(m, 'Alexandra', L, code)).sms, total }; };
  /* l'adresse du nouveau site est déjà dans le texte : pas de deuxième lien ; sinon c'est elle qu'on ajoute */
  const HOTE = String(SITE).replace(/^https?:\/\//, '').replace(/\/$/, '');
  const smsTexte = (m, prenom, L, code) => { const site = code ? `${HOTE}/a/${code}` : SITE_COURT; return DIF.smsFinal(m.texte.replace(/\{site\}/gi, site), { prenom: DIF.versGsm(prenom), lien: /\{site\}/i.test(m.texte) || !site ? '' : site || L }); };
  const lienSuivi = (lien, id, code) => { try { const u = new URL(lien, SITE); if (u.origin !== new URL(SITE).origin) return u.href; u.searchParams.set('utm_source', 'mailing'); u.searchParams.set('utm_medium', 'email'); u.searchParams.set('utm_campaign', id); if (code) u.searchParams.set('offre', code); return u.href; } catch { return SITE; } };
  const htmlDe = async (m, prenom, desinsc, apercu, id = 'apercu', code = '') => ({ objet: remplir(m.objet, prenom), titre: remplir(m.titre, prenom), corps: m.corps.replace(/Bonjour \{prenom\}/gi, prenom ? 'Bonjour {prenom}' : 'Bonjour'), photo: m.photo, bouton: m.bouton && { texte: m.bouton.texte, lien: lienSuivi(m.bouton.lien, id, code) }, prenom, R: (await cat.get()).reglages, site: SITE, lienDesinscription: desinsc, apercu });
  async function envoyerEmail(m, { id = '', email, nom, prenom }, extra) {
    const lien = id ? await lienDesinscription(id) : SITE + '/desinscription', x = await htmlDe(m, prenom, lien, false, extra.envoi || 'essai', extra.code);
    return brevo.sendEmail({ signature: extra.signature, fromName: extra.fromName, to: email, name: nom, subject: (extra.essai ? '[ESSAI] ' : '') + x.objet, replyTo: extra.repondre || x.R.email, tags: [extra.envoi || 'essai'], journal: !!extra.essai,
      headers: id ? { 'List-Unsubscribe': `<${lien}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined, html: DIF.emailHtml(x), text: DIF.emailTexte(x) });
  }
  async function envoyerSms(m, { mobile, prenom }, extra) {
    const t = smsTexte(m, prenom, await lienSms(), extra.code);
    return brevo.sendSms({ to: mobile, content: t, type: 'marketing', tag: extra.envoi || 'essai', unicode: DIF.comptage(t).unicode, journal: !!extra.essai });
  }
  const lienInterne = l => { try { return new URL(l, SITE).origin === new URL(SITE).origin; } catch { return false; } };
  const verifier = (m, canal, offre) => (!offre && RE_REMISE.test(JSON.stringify(m)) ? 'Votre texte parle d’une remise ({remise} ou {date_fin}) : choisissez-la, ou retirez ces mots.'
    : offre && canal !== 'sms' && !(m.email.bouton && lienInterne(m.email.bouton.lien)) ? 'Gardez le bouton de l’e-mail avec un lien vers le site : c’est lui qui donne la remise.' : '') || verifierTexte(m, canal, offre);
  const verifierTexte = (m, canal, offre) => canal !== 'sms' && !m.email.objet ? 'Écrivez l’objet de l’e-mail.' : canal !== 'sms' && !m.email.corps ? 'Écrivez le texte de l’e-mail.' : canal !== 'email' && !m.sms.texte ? 'Écrivez le SMS.' : canal !== 'email' && DIF.comptage(smsTexte(m.sms, 'Maximilienne', '', offre && CODE_VIDE)).sms > 3 ? 'Le SMS est trop long : 3 SMS au maximum.' : '';

  /* ---------- de la part de qui (Jean-Luc, 2026-12-27 : « je ne suis pas commercial […] infos@, ou le nom d'un commercial ») ----------
     L'e-mail part toujours de l'adresse vérifiée chez Brevo (infos@…) ; on choisit le nom et le téléphone montrés, et la boîte des réponses. */
  async function expediteurs() {
    const R = (await cat.get()).reglages, L = (await data('_users')).filter(u => !u.disabled);
    const equipe = await Promise.all(L.map(async u => { const q = (await signataire(u.id)).qui; return { id: u.id, nom: q?.nom || u.name || '', prenom: u.prenom || prenomDe(u.name || ''), tel: q?.portable || '', email: isEmail(u.email) ? cleMail(u.email) : '' }; }));
    return { maison: { nom: 'L’équipe Magnolia Traiteur', tel: R.telephone || R.tel || '', email: R.email || '' }, equipe: equipe.filter(u => u.nom).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) };
  }
  /* { signature, fromName, repondre } ; sans choix : Magnolia Traiteur, jamais la personne connectée */
  async function lireDe(b = {}) {
    const X = await expediteurs(), u = X.equipe.find(x => x.id === b.de), rep = cleMail(b.repondre);
    return { signature: u ? u.id : '', fromName: u ? `${u.prenom || u.nom} de Magnolia Traiteur` : '', repondre: X.equipe.some(x => x.email && x.email === rep) ? rep : '' };
  }

  /* ---------- tour d'envoi ---------- */
  let enTour = false;
  async function tour(now = Date.now()) {
    if (enTour) return 0; enTour = true;
    let n = 0;
    try {
      const jour = aujourdhui(now), ouvert = { e: emailOuvert(now), s: DIF.creneauSms(new Date(now)).ok };
      for (const { id, data: et } of await store.list('_mailingsEtat')) {
        if (et?.statut !== 'en_cours') continue;
        const E = await store.get('_mailings/' + id); if (!E) continue;
        const etat = async () => (await store.get('_mailingsEtat/' + id))?.statut;
        if (E.offre && Date.parse(E.offre.jusquau) < now) { await store.set('_mailingsEtat/' + id, { statut: 'arrete', raison: 'La remise annoncée est terminée : les messages restants ne sont pas partis.', at: new Date(now).toISOString() }); continue; }
        let blocage = '';
        for (const d of E.dests) for (const c of ['e', 's']) if (d[c] === 'envoi') d[c] = 'doute';
        if (E.jour?.d !== jour) E.jour = { d: jour, e: 0, s: 0 };
        for (const c of ['e', 's']) {
          if (!ouvert[c] || blocage) continue;
          const place = Math.min(LOT, E.parJour ? E.parJour - E.jour[c] : LOT), lot = E.dests.filter(d => d[c] === 'attente').slice(0, Math.max(0, place));
          if (!lot.length) continue;
          let suite = 0;
          for (const d of lot) {
            if (blocage || (await etat()) !== 'en_cours') break;
            const cl = await store.get('clients/' + d.id), stop = cl?.desinscrit || {};
            const email = s(cl?.email, 200), mobile = DIF.mobile(cl?.telE164 || cl?.tel);
            const non = !cl || cl.supprime ? 'fiche effacée' : cl.nePasContacter ? 'ne pas contacter' : c === 'e' ? (stop.email ? 'désinscrit' : !isEmail(email) ? 'e-mail non valable' : '') : stop.sms ? 'ne veut plus de SMS' : !mobile ? 'pas de portable' : '';
            if (non) { d[c] = 'saute'; d.err = non; continue; }
            d[c] = 'envoi'; await store.set('_mailings/' + id, E); await store.flush?.(); /* noté sur le disque avant de partir */
            const extra = { envoi: id, signature: E.signature, fromName: E.fromName, repondre: E.repondre, code: E.offre && d.k ? codeDe(id, d.k) : '' }, prenom = prenomSur(cl);
            let r; try { r = c === 'e' ? await envoyerEmail(E.message.email, { id: d.id, email, nom: cl.nom, prenom }, extra) : await envoyerSms(E.message.sms, { mobile, prenom }, extra); } catch (e) { r = { error: e.message }; }
            const err = r?.error || r?.skipped;
            if (err && BLOCAGE.test(err)) { d[c] = 'attente'; blocage = /402|credit|crédit/i.test(err) ? `Crédits ${c === 's' ? 'SMS' : 'e-mail'} épuisés sur Brevo : rechargez le compte puis cliquez sur Reprendre.` : 'Brevo refuse les envois : ' + s(err, 160); break; }
            d.at = new Date(now).toISOString();
            if (err) { d[c] = 'echec'; d.err = s(err, 160); if (++suite >= 5) blocage = 'Cinq échecs de suite, l’envoi s’est mis en pause : ' + s(err, 160); }
            else { d[c] = 'ok'; suite = 0; E.jour[c]++; n++; }
          }
        }
        await store.set('_mailings/' + id, E);
        if ((await etat()) !== 'en_cours') continue;
        if (blocage) await store.set('_mailingsEtat/' + id, { statut: 'pause', raison: blocage, at: new Date(now).toISOString() });
        else if (!E.dests.some(d => d.e === 'attente' || d.s === 'attente')) await store.set('_mailingsEtat/' + id, { statut: 'termine', at: new Date(now).toISOString() });
      }
    } finally { enTour = false; }
    return n;
  }

  /* chiffres d'un envoi + ce qu'il a rapporté (demandes de ces clients depuis qu'ils ont reçu le message) */
  function resume(E, demandes, devis) {
    const n = (c, v) => E.dests.filter(d => d[c] === v).length, at = new Map(E.dests.filter(d => RECU.has(d.e) || RECU.has(d.s)).map(d => [d.id, d.at || E.at]));
    const dem = demandes.filter(d => d.type !== 'contact' && at.has(d.clientId) && String(d.createdAt) > at.get(d.clientId)), ids = new Set(dem.map(d => d.id));
    const signes = devis.filter(v => v.statut === 'accepte' && ids.has(v.demandeId));
    const canal = c => ({ total: E.dests.filter(d => d[c]).length, ok: n(c, 'ok') + n(c, 'doute'), attente: n(c, 'attente'), echec: n(c, 'echec'), saute: n(c, 'saute') });
    return { id: E.id, nom: E.nom, at: E.at, par: E.par, canal: E.canal, resume: E.resume, promoNom: E.promo?.nom || '', remise: E.offre ? remiseTexte(E.offre) + ' jusqu’au ' + PROMOS.dateLongue(E.offre.fin) : '', nb: E.dests.length, email: canal('e'), sms: canal('s'), parJour: E.parJour, etat: E.etat, raison: E.raison, live: E.live, objet: E.message.email?.objet || '', texteSms: E.message.sms?.texte || '',
      demandes: dem.length, signes: signes.length, caCents: signes.reduce((t, v) => t + totaux(v).ttcCents, 0), erreurs: [...new Set(E.dests.filter(d => d.err).map(d => d.err))].slice(0, 4) };
  }
  const resumes = async () => { const [L, dem, dv] = await Promise.all([lesEnvois(), data('demandes'), data('devis')]); return L.sort((a, b) => String(b.at).localeCompare(String(a.at))).map(E => resume(E, dem, dv)); };

  /* chiffres du fichier : ce qui est vraiment renseigné */
  function chiffres(P, recus) {
    const C = P.filter(p => p.commandes.length), J_ = C.filter(p => p.okEmail || p.okSms), compte = (L, f) => L.reduce((m, p) => { for (const x of new Set([].concat(f(p)))) m[x] = (m[x] || 0) + 1; return m; }, {});
    const D = P.filter(p => p.demandes.length && !p.prestataire), JD = D.filter(p => p.okEmail || p.okSms);
    const aRecu = recus ? new Set(P.filter(p => recus.de(p).length).map(p => p.id)) : new Set(), R_ = J_.filter(p => aRecu.has(p.id)); /* déjà une offre reçue, quelle qu'elle soit */
    const grille = (q, L = J_, l = 'commandes') => compte(L, p => p[l].map(c => String(c[q] || '').slice(0, 7)).filter(Boolean));
    return { total: P.length, clients: C.length, email: J_.filter(p => p.okEmail).length, sms: J_.filter(p => p.okSms).length, prospects: { nb: D.length, types: compte(JD, p => p.demandes.map(c => c.type)), prestas: compte(JD, p => p.demandes.map(c => c.presta)), genres: compte(JD, p => p.genre), grille: { jour: grille('jour', JD, 'demandes'), evt: grille('evt', JD, 'demandes') }, recus: { jour: grille('jour', JD.filter(p => aRecu.has(p.id)), 'demandes'), evt: grille('evt', JD.filter(p => aRecu.has(p.id)), 'demandes') } },
      recus: { jour: grille('jour', R_), evt: grille('evt', R_) }, dejaRecu: aRecu.size,
      sans: P.filter(p => !p.commandes.length && !p.demandes.length && !p.prestataire).length, sansEmail: P.filter(p => !p.commandes.length && p.okEmail).length, sansSms: P.filter(p => !p.commandes.length && p.okSms).length,
      accord: P.filter(p => p.accord).length, stop: P.filter(p => p.stop).length, montant: C.filter(p => p.commandes.some(c => c.ht > 0)).length, enCours: C.filter(p => p.enCours).length,
      types: compte(J_, p => p.commandes.map(c => c.type)), prestas: compte(J_, p => p.commandes.map(c => c.presta)), genres: compte(J_, p => p.genre), grille: { jour: grille('jour'), evt: grille('evt') } };
  }

  /* ---------- lien personnel de la remise (/a/<code> ou ?offre=<code>), lu par server/remarketing.js ---------- */
  async function lireCode(code) {
    const m = /^AM([\w-]{11})([a-zA-Z2-9]{7})$/.exec(String(code || '')); if (!m) return null;
    const id = 'ml_' + m[1], E = await store.get('_mailings/' + id), d = E?.offre && E.dests.find(x => x.k === m[2]);
    return d ? { offre: E.offre, clientId: d.id, panierId: `ml:${id}:${d.id}` } : null;
  }
  async function offreValable(code, now = Date.now()) {
    const x = await lireCode(code); if (!x || Date.parse(x.offre.jusquau) < now) return null;
    const [dem, dv] = await Promise.all([data('demandes'), data('devis')]), ids = new Set(dem.filter(d => d.relance?.panierId === x.panierId).map(d => d.id));
    if (ids.size && dv.some(v => v.statut === 'accepte' && ids.has(v.demandeId))) return null; /* déjà utilisée sur une commande signée */
    return { ...x.offre, nom: x.offre.type === 'pct' ? `Offre personnelle −${pctTxt(x.offre.valeur)}` : `Offre personnelle : ${eur(x.offre.valeur)} offerts`, panierId: x.panierId };
  }
  async function reprise(code) {
    const x = await lireCode(code); if (!x) return null;
    const o = await offreValable(code), c = x.clientId ? await store.get('clients/' + x.clientId) : null;
    return { lignes: [], contact: c ? { nom: c.nom || '', email: c.email || '', tel: c.tel || '', societe: c.societe || '' } : {}, evenement: null, cle: '',
      offre: o ? { type: o.type, valeur: o.valeur, minCents: o.minCents, texte: remiseTexte(o), jusquau: o.jusquau, fin: PROMOS.dateLongue(o.fin), anniversaire: true, mailing: true } : null };
  }

  function routes(A, { sameSite, json, wrap, audit, limiteIa = () => true }) {
    const B = '/promos/mailing';
    A.get(B, wrap(async (req, res) => {
      const c = await cat.get(), P = await lesPersonnes(true), offres = (await data('promos')).map(p => ({ p, e: PROMOS.etat(p) })).filter(x => x.e !== 'terminee');
      res.set('Cache-Control', 'no-store').json({
        chiffres: chiffres(P, dejaRecus(await lesEnvois(), new Map(P.map(p => [p.id, p])))), envois: await resumes(), listes: { TYPES, PRESTAS, GENRES, PAR_JOUR }, texte: TEXTE_DEFAUT, siteCourt: SITE_COURT,
        expediteurs: await expediteurs(),
        offres: offres.map(({ p, e }) => ({ id: p.id, nom: PROMOS.textes(p, c).titre, etat: e, lien: PROMOS.lien(p, c), photo: PROMOS.photoDe(p, PROMOS.produitsConcernes(p, c), c), ...offreTexte(p, c) })),
        ia: ia.actif, brevo: brevo.live, creneauSms: DIF.creneauSms(), moi: { email: req.ctx.email || '', tel: s(c.reglages.alertes?.sms, 200).split(/[,;]/)[0].trim() },
      });
    }));
    A.get(B + '/envois', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await resumes())));
    A.post(B + '/selection', sameSite, json, wrap(async (req, res) => {
      const { k, ex, vus, choisis, ecarte } = await choisir(req.body), N = 50, page = Math.max(0, +req.body?.page | 0), dedans = new Set(choisis.map(x => x.p.id));
      const { offre } = lireRemise(req.body?.remise, aujourdhui()), m = avecRemise(propre(req.body?.message, k.canal), offre);
      res.json({ nb: choisis.length, email: choisis.filter(x => x.e).length, sms: choisis.filter(x => x.s).length, trouves: vus.length, ecarte, smsTotal: await nbSmsDe(m.sms, choisis, offre && CODE_VIDE), page, pages: Math.ceil(vus.length / N),
        lignes: vus.slice(page * N, page * N + N).map(x => ({ id: x.p.id, nom: x.p.nom, societe: x.p.societe, e: x.e, s: x.s, genre: x.p.genre, cde: x.cde, prospect: x.p.demandes.length > 0, nbCdes: x.p.commandes.length, recus: x.recus.length, offresRecues: x.recus.slice(0, 3).map(o => ({ nom: o.nom, at: o.at, canaux: o.canaux })), enCours: x.p.enCours, coche: !ex.has(x.p.id), dedans: dedans.has(x.p.id) })) });
    }));
    A.post(B + '/rediger', sameSite, json, wrap(async (req, res) => {
      if (!limiteIa(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
      const infos = s(req.body?.infos, 6000), canal = CANAUX.includes(req.body?.canal) ? req.body.canal : 'email';
      if (infos.length < 5) return res.status(400).json({ error: 'Écrivez d’abord ce que vous voulez dire.' });
      try {
        const [e, m] = await Promise.all([
          canal === 'sms' ? null : ia.demander(IA.promptEmail(infos, { site: SITE }), { effort: 'medium' }).then(t => IA.nettoyerEmail(IA.json(t), SITE)),
          canal === 'email' ? null : ia.demander(IA.promptSms(infos, { nbSms: 1, max: 150 - DIF.STOP_AFFICHE.length - SITE_COURT.length })).then(t => ({ texte: DIF.versGsm(s(IA.json(t).texte, 700)) + ' {site}' }))]);
        res.json({ ...(e ? { email: e } : {}), ...(m ? { sms: m } : {}) });
      } catch (err) { iaErreur(res, err); }
    }));
    A.post(B + '/apercu', sameSite, json, wrap(async (req, res) => {
      const { offre, erreur } = lireRemise(req.body?.remise, aujourdhui()); if (erreur) return res.status(400).json({ error: erreur });
      const m = avecRemise(propre(req.body?.message, 'deux'), offre), prenom = 'Alexandra', t = smsTexte(m.sms, prenom, await lienSms(), offre && CODE_VIDE);
      const x = await htmlDe(m.email, prenom, SITE + '/desinscription', true);
      res.json({ objet: x.objet, html: await signer(DIF.emailHtml(x), { signature: (await lireDe(req.body)).signature }), sms: m.sms.texte ? { texte: t.replace(DIF.STOP, DIF.STOP_AFFICHE), ...DIF.comptage(t) } : null });
    }));
    A.post(B + '/essai', sameSite, json, wrap(async (req, res) => {
      const canal = criteres(req.body?.criteres).canal, { offre, erreur } = lireRemise(req.body?.remise, aujourdhui()), m = avecRemise(propre(req.body?.message, canal), offre), err = erreur || verifier(m, canal, offre); if (err) return res.status(400).json({ error: err });
      const email = s(req.body?.email, 160), mobile = DIF.mobile(s(req.body?.tel, 30)), prenom = prenomDe(req.ctx.name || ''), extra = { essai: true, ...await lireDe(req.body) }, fait = [];
      /* l'essai porte une vraie remise, pour pouvoir la vérifier sur le site */
      if (offre) { const id = 'ml_' + rid(8), k = secret(7); await store.set('_mailings/' + id, { id, essai: true, at: new Date().toISOString(), par: req.ctx.name || '', nom: 'Essai', live: false, offre, message: m, dests: [{ id: '', k }] }); extra.code = codeDe(id, k); }
      if (canal !== 'sms') { if (!isEmail(email)) return res.status(400).json({ error: 'Indiquez votre e-mail pour l’essai.' }); const r = await envoyerEmail(m.email, { email, nom: req.ctx.name, prenom }, extra); if (r?.error || r?.skipped) return res.status(502).json({ error: 'E-mail d’essai non parti : ' + (r.error || r.skipped) }); fait.push('e-mail'); }
      if (canal !== 'email') { if (!mobile) return res.status(400).json({ error: (fait.length ? 'E-mail d’essai parti. ' : '') + 'Indiquez votre portable pour l’essai du SMS.' }); const cr = DIF.creneauSms(); if (!cr.ok) return res.status(400).json({ error: (fait.length ? 'E-mail d’essai parti. ' : '') + cr.raison }); const r = await envoyerSms(m.sms, { mobile, prenom }, extra); if (r?.error || r?.skipped) return res.status(502).json({ error: (fait.length ? 'E-mail d’essai parti. ' : '') + 'SMS d’essai non parti : ' + (r.error || r.skipped) }); fait.push('SMS'); }
      res.json({ ok: true, fait, test: !brevo.live });
    }));
    let creation = false;
    A.post(B + '/envoyer', sameSite, json, wrap(async (req, res) => {
      if (creation) return res.status(409).json({ error: 'Un envoi est déjà en train d’être préparé.' });
      creation = true;
      try {
        const { k, choisis } = await choisir(req.body, true), { offre, erreur } = lireRemise(req.body?.remise, aujourdhui()), m = avecRemise(propre(req.body?.message, k.canal), offre), err = erreur || verifier(m, k.canal, offre);
        if (err) return res.status(400).json({ error: err });
        if (!choisis.length) return res.status(400).json({ error: 'Aucun destinataire.' });
        if (+req.body?.confirme !== choisis.length) return res.status(409).json({ error: `Le nombre de destinataires a changé (${choisis.length}). Vérifiez puis confirmez à nouveau.`, nb: choisis.length });
        const id = 'ml_' + rid(8), at = new Date().toISOString(), promo = req.body?.promoId ? await store.get('promos/' + s(req.body.promoId, 40).replace(/\//g, '')) : null;
        const parJour = PAR_JOUR.includes(+req.body?.parJour) ? +req.body.parJour : req.body?.parJour === 0 ? 0 : 300;
        const pris = new Set(), secrets = () => { let k; do k = secret(7); while (pris.has(k)); pris.add(k); return k; };
        const E = { id, at, par: req.ctx.name || req.ctx.email || '', ...await lireDe(req.body), nom: s(req.body?.nom, 100) || (promo ? PROMOS.textes(promo, await cat.get()).titre : 'Découverte du nouveau site'), promo: promo ? { id: promo.id, nom: PROMOS.textes(promo, await cat.get()).titre } : null, canal: k.canal, criteres: k, resume: s(req.body?.resume, 400), message: m, ...(offre ? { offre } : {}), parJour, live: brevo.live,
          dests: choisis.map(x => ({ id: x.p.id, ...(x.e ? { e: 'attente' } : {}), ...(x.s ? { s: 'attente' } : {}), ...(offre ? { k: secrets() } : {}) })) };
        await store.set('_mailings/' + id, E); await store.set('_mailingsEtat/' + id, { statut: 'en_cours', at });
        audit(req.ctx, 'offre envoyée à une partie du fichier', '_mailings/' + id, `${E.nom} · ${choisis.length} destinataires`);
        res.json({ ok: true, id, nb: choisis.length });
        if (auto) tour().catch(e => log.error?.('[mailing]', e));
      } finally { creation = false; }
    }));
    A.post(B + '/:id/:action(pause|reprendre|arreter)', sameSite, json, wrap(async (req, res) => {
      const p = '_mailingsEtat/' + req.params.id, et = await store.get(p);
      if (!et) return res.status(404).json({ error: 'Envoi introuvable.' });
      if (['termine', 'arrete'].includes(et.statut)) return res.status(400).json({ error: 'Cet envoi est déjà fini.' });
      const statut = { pause: 'pause', reprendre: 'en_cours', arreter: 'arrete' }[req.params.action];
      await store.set(p, { statut, at: new Date().toISOString() });
      audit(req.ctx, { pause: 'envoi d’offre mis en pause', reprendre: 'envoi d’offre repris', arreter: 'envoi d’offre arrêté' }[req.params.action], '_mailings/' + req.params.id);
      res.json({ ok: true });
      if (auto && statut === 'en_cours') tour().catch(e => log.error?.('[mailing]', e));
    }));
  }
  /* lignes pour l'historique d'un client */
  async function historique(clientId) {
    const out = [];
    for (const { data: E } of await store.list('_mailings')) {
      const d = E?.dests?.find(x => x.id === clientId); if (!d) continue;
      for (const c of ['e', 's']) if (['ok', 'doute', 'echec'].includes(d[c])) out.push({ at: d.at || E.at, canal: c === 'e' ? 'email' : 'sms', titre: `🎁 Offre ${d[c] === 'echec' ? 'non partie' : 'envoyée'} par ${c === 'e' ? 'e-mail' : 'SMS'} : ${E.nom}`, detail: (c === 'e' ? E.message.email?.objet || '' : E.message.sms?.texte || '') .replace(/\{prenom\},?\s*/gi, '').replace(/\{site\}/gi, SITE_COURT) + (d[c] === 'echec' ? ' (échec : ' + (d.err || '') + ')' : E.live ? '' : ' (mode essai, non parti)'), par: E.par });
    }
    return out;
  }
  return { routes, tour, historique, offreValable, reprise, chiffres: async () => chiffres(await lesPersonnes(true)) };
}

module.exports = { creerMailing, lireRemise, remiseTexte, personnes, selection, dejaRecus, criteres, typeDe, prestaAffaire, prenomSur, TYPES, PRESTAS, GENRES };
