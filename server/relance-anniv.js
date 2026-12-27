'use strict';
/*
 * Relance anniversaire (Jean-Luc, 2026-11-30) : Back-office > CRM > Relance anniversaire.
 * Un client qui a fêté un anniversaire avec Magnolia (affaire « Anniversaire » de l'ancien CRM Teamleader, demande du site
 * de type anniversaire) ou dont la date de naissance est sur la fiche reçoit, quand la date revient, un e-mail (et/ou un SMS)
 * « Bientôt votre anniversaire… notre nouveau site… 10 % offerts ». Délais, textes, offre et envoi automatique réglables
 * dans `_relanceAnniv/reglages` ; LIVRÉ ARRÊTÉ (actif:false) : rien ne part tout seul tant que Jean-Luc n'a pas choisi « Oui ».
 *
 * - date retenue : la date de naissance si elle est sur la fiche, sinon la date de la DERNIÈRE fête d'anniversaire connue
 *   (même jour, même mois, l'année suivante) ;
 * - pas de relance : « ne pas contacter », désinscrit, déjà une demande ou un devis récent (90 jours) ou un événement à venir,
 *   relance arrêtée à la main pour ce client ;
 * - l'offre est attachée à un lien personnel /a/<code> : le client arrive sur le site, l'offre le suit jusqu'à « Ma sélection »
 *   et s'applique toute seule à sa demande (même mécanisme que le Remarketing : demande.relance, promoMontants id 'relance') ;
 * - chaque envoi est noté sur la fiche client (`relanceAnniv[<date>]` + une ligne dans l'historique) ;
 * - e-mails et SMS entre 8 h et 21 h ; SMS jamais le dimanche ni un jour férié ; lien « Se désinscrire » dans chaque e-mail.
 */
const DIF = require('./diffusion');
const RMK = require('./remarketing');
const { totaux } = require('./devis');
const { rid } = require('./util');

const J = 864e5;
const DELAIS = [[1, '1 jour avant'], [3, '3 jours avant'], [7, '7 jours avant (une semaine)'], [10, '10 jours avant'], [15, '15 jours avant'], [21, '3 semaines avant'], [30, '1 mois avant'], [45, '6 semaines avant'], [60, '2 mois avant']];
const CANAUX = [['email', 'E-mail seulement'], ['email+sms', 'E-mail et SMS'], ['sms', 'SMS seulement']];
const OFFRES = RMK.OFFRES;
const PCTS = [5, 10, 15, 20];
const EURS = [10, 15, 20, 30, 50, 80, 100];
const MINS = [0, 200, 300, 500, 800, 1000, 1500];
const VALIDITES = [15, 30, 45, 60, 90];
const RECENT_J = 90; /* une demande ou un devis de moins de 90 jours : le client est déjà en contact, pas de relance */
const ECART_J = 3; /* au moins 3 jours entre deux relances d'un même client */
const FENETRE_J = 7; /* une relance prévue « 30 jours avant » part au plus tard 23 jours avant (site éteint, envoi mis en marche tard) : jamais « bientôt » la veille */

const DEFAUT = {
  actif: false,
  sources: { naissance: true, affaires: true, demandes: true },
  offre: { type: 'pct', valeur: 10, minCents: 0, jours: 45 },
  etapes: [
    {
      actif: true, delaiJ: 30, canaux: 'email',
      objet: '{prenom}, bientôt votre anniversaire 🎂',
      titre: 'Bientôt votre anniversaire !',
      corps: 'Bonjour {prenom},\n\n{souvenir}Votre anniversaire approche ({date_anniv}) : et si nous le fêtions ensemble ?\n\nNous avons ouvert notre nouveau site : buffet antillais et saveurs du monde, cocktails, plateaux, animations, personnel de service… Tout se prépare en quelques clics, à des tarifs préférentiels pour nos clients.\n\nPour fêter votre anniversaire, nous vous offrons **{offre}**, jusqu’au {date_fin}. L’offre s’applique toute seule quand vous envoyez votre demande depuis le bouton ci-dessous.\n\nUne question ? Répondez simplement à cet e-mail ou appelez-nous : nous vous conseillons avec plaisir.',
      bouton: 'Découvrir le nouveau site',
      sms: '{prenom}, bientot votre anniversaire ! Magnolia Traiteur vous offre {offre} sur son nouveau site, jusqu\'au {date_fin} : {lien}',
    },
    {
      actif: true, delaiJ: 10, canaux: 'email',
      objet: '{prenom}, votre cadeau d’anniversaire vous attend',
      titre: 'Plus que quelques jours',
      corps: 'Bonjour {prenom},\n\nVotre anniversaire arrive très vite ({date_anniv}). Il est encore temps d’organiser une belle fête : nous livrons 7 j/7.\n\nPetit rappel : **{offre}** vous attend sur notre nouveau site, jusqu’au {date_fin}.\n\nSi votre fête est déjà prévue, aucun souci : nous vous souhaitons par avance un très joyeux anniversaire !',
      bouton: 'Profiter de mon offre',
      sms: '{prenom}, plus que quelques jours avant votre anniversaire ! {offre} chez Magnolia Traiteur jusqu\'au {date_fin} : {lien}',
    },
  ],
};

const s = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const parmi = (v, liste, d) => (liste.includes(v) ? v : d);
const oui = v => v === true || v === 'oui';

function normaliser(b = {}) {
  const o = b.offre || DEFAUT.offre;
  const type = parmi(o.type, OFFRES.map(x => x[0]), DEFAUT.offre.type);
  const offre = {
    type, valeur: type === 'pct' ? Math.min(50, Math.max(1, +o.valeur || 10)) : type === 'eur' ? Math.min(100000, Math.max(100, Math.round(+o.valeur || 0) || 2000)) : 0,
    minCents: Math.max(0, Math.round(+o.minCents || 0)), jours: VALIDITES.includes(+o.jours) ? +o.jours : DEFAUT.offre.jours,
  };
  const src = b.sources || DEFAUT.sources;
  const etapes = DEFAUT.etapes.map((d, i) => {
    const e = (Array.isArray(b.etapes) ? b.etapes[i] : null) || {};
    return {
      actif: e.actif == null ? d.actif : oui(e.actif),
      delaiJ: DELAIS.some(x => x[0] === +e.delaiJ) ? +e.delaiJ : d.delaiJ,
      canaux: parmi(e.canaux, CANAUX.map(x => x[0]), d.canaux),
      objet: e.objet == null ? d.objet : s(e.objet, 150), titre: e.titre == null ? d.titre : s(e.titre, 150),
      corps: e.corps == null ? d.corps : s(e.corps, 4000), bouton: e.bouton == null ? d.bouton : s(e.bouton, 40), sms: e.sms == null ? d.sms : s(e.sms, 500),
    };
  });
  return {
    actif: oui(b.actif), offre, etapes,
    sources: { naissance: src.naissance == null ? true : oui(src.naissance), affaires: src.affaires == null ? true : oui(src.affaires), demandes: src.demandes == null ? true : oui(src.demandes) },
    majLe: b.majLe || '', majPar: b.majPar || '',
  };
}

/* ---------- dates ---------- */
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const estJour = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
/* prochaine fois que revient le jour/mois `d` à partir de `ref` (aujourd'hui compris) ; le 29 février devient le 28 */
function prochaineDate(d, ref) {
  const [, m, j] = d.split('-').map(Number), r = new Date(ref + 'T12:00:00Z');
  const fab = y => { const jj = m === 2 && j === 29 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 28 : j; return new Date(Date.UTC(y, m - 1, jj, 12)); };
  let x = fab(r.getUTCFullYear()); if (x < r) x = fab(r.getUTCFullYear() + 1);
  return { date: x.toISOString().slice(0, 10), dans: Math.round((x - r) / J) };
}
const ajoute = (jour, n) => new Date(Date.parse(jour + 'T12:00:00Z') + n * J).toISOString().slice(0, 10);
/* « l’an dernier », « en mars 2023 » */
function quand(dateEvt, prochaine) {
  const y = +dateEvt.slice(0, 4), yp = +prochaine.slice(0, 4);
  return y === yp - 1 ? 'l’an dernier' : `en ${MOIS[+dateEvt.slice(5, 7) - 1]} ${y}`;
}

/* ---------- candidats : un client = une prochaine date d'anniversaire ---------- */
/* clients : Map id -> fiche ; affaires (Teamleader) ; demandes et devis du site. Fonction pure (testée). */
function calculer({ clients, affaires = [], demandes = [], devis = [], R = DEFAUT, aujourdHui, horizon = 400 }) {
  const parClient = new Map();
  const ajout = (id, x) => { if (!id || !clients.has(id)) return; if (!parClient.has(id)) parClient.set(id, []); parClient.get(id).push(x); };
  if (R.sources.affaires !== false) for (const a of affaires) if (a && a.clientId && /anniv/i.test(a.evenement || '') && a.statut !== 'perdue' && estJour(a.dateEvt) && a.dateEvt < aujourdHui) ajout(a.clientId, { date: a.dateEvt, age: +a.age || 0, source: 'Ancien CRM (Teamleader)' });
  if (R.sources.demandes !== false) for (const d of demandes) if (d && d.clientId && /anniv/i.test(d.evenement?.type || '') && estJour(d.evenement?.date) && d.evenement.date < aujourdHui) ajout(d.clientId, { date: d.evenement.date, age: 0, source: 'Demande du site' });
  /* contacts récents (demande ou devis de moins de 90 jours) et événements à venir : déjà en contact, pas de relance */
  const recent = new Map(), limite = ajoute(aujourdHui, -RECENT_J);
  const note = (id, quoi) => { if (id && !recent.has(id)) recent.set(id, quoi); };
  for (const d of demandes) if (d?.clientId && (String(d.createdAt || '').slice(0, 10) >= limite || (d.evenement?.date || '') >= aujourdHui)) note(d.clientId, d.evenement?.date >= aujourdHui ? `Événement prévu le ${d.evenement.date}` : 'Demande récente');
  for (const v of devis) if (v?.clientId && (String(v.createdAt || v.creeLe || '').slice(0, 10) >= limite || (v.evenement?.date || v.dateEvt || '') >= aujourdHui)) note(v.clientId, 'Devis récent ou en cours');
  for (const a of affaires) if (a?.clientId && a.statut !== 'perdue' && (a.dateEvt || '') >= aujourdHui) note(a.clientId, `Événement prévu le ${a.dateEvt}`);

  const out = [];
  const ids = new Set([...parClient.keys()]);
  if (R.sources.naissance !== false) for (const [id, c] of clients) if (estJour(c.naissance)) ids.add(id);
  for (const id of ids) {
    const c = clients.get(id); if (!c) continue;
    let p = null, base = null;
    if (R.sources.naissance !== false && estJour(c.naissance)) {
      p = prochaineDate(c.naissance, aujourdHui);
      base = { source: 'Date de naissance', age: +p.date.slice(0, 4) - +c.naissance.slice(0, 4), dateEvt: '' };
    } else {
      const L = (parClient.get(id) || []).sort((x, y) => y.date.localeCompare(x.date));
      const der = L[0]; if (!der) continue;
      p = prochaineDate(der.date, aujourdHui);
      const avecAge = L.find(x => x.age > 0 && x.age < 110);
      const age = avecAge ? avecAge.age + (+p.date.slice(0, 4) - +avecAge.date.slice(0, 4)) : 0;
      base = { source: der.source, age: age > 0 && age < 115 ? age : 0, dateEvt: der.date, fetes: L.length };
    }
    if (p.dans > horizon) continue;
    const nom = c.nom || [c.prenom, c.nomFamille].filter(Boolean).join(' ');
    const bloque = c.nePasContacter ? 'Ne pas contacter' : c.relanceAnnivStop ? 'Relance arrêtée pour ce client' : recent.get(id) || '';
    out.push({
      id, nom, prenom: c.prenom || DIF.prenomDe(nom), societe: c.societe || '', email: c.email || '', tel: c.tel || '',
      date: p.date, dans: p.dans, ...base, bloque,
      stopEmail: !!(c.desinscrit?.email), stopSms: !!(c.desinscrit?.sms), suivi: (c.relanceAnniv || {})[p.date] || null,
    });
  }
  return out.sort((a, b) => a.dans - b.dans || String(a.nom).localeCompare(String(b.nom), 'fr'));
}

/* étape due pour un candidat : délai atteint depuis moins de 7 jours, pas encore faite ; si plusieurs, la plus proche de la date */
function etapeDue(x, R) {
  const faites = x.suivi?.envois || {};
  const dues = R.etapes.map((e, i) => ({ e, i })).filter(({ e, i }) => e.actif && x.dans <= e.delaiJ && x.dans >= Math.max(0, e.delaiJ - FENETRE_J) && !faites[i]);
  if (!dues.length) return null;
  dues.sort((a, b) => a.e.delaiJ - b.e.delaiJ); /* si plusieurs sont dues (relances activées tard), on n'envoie que la plus récente */
  return { ...dues[0], sautees: dues.slice(1).map(d => d.i) };
}
/* date prévue de la prochaine relance (pour la liste) : aujourd'hui si une étape est due, sinon la plus proche à venir */
function prochaineRelance(x, R) {
  if (x.dans < 0) return null;
  const d = etapeDue(x, R);
  if (d) return { etape: d.i + 1, le: ajoute(x.date, -x.dans), due: true };
  const faites = x.suivi?.envois || {};
  const L = R.etapes.map((e, i) => ({ e, i })).filter(({ e, i }) => e.actif && !faites[i] && e.delaiJ < x.dans).sort((a, b) => b.e.delaiJ - a.e.delaiJ);
  return L.length ? { etape: L[0].i + 1, le: ajoute(x.date, -L[0].e.delaiJ), due: false } : null;
}

/* ---------- textes ---------- */
function message(etape, x, { offre, lien, finOffre }) {
  const prenom = x.prenom && x.prenom.length > 1 ? x.prenom : '';
  const v = {
    prenom, date_anniv: RMK.dateLongue(x.date), offre: RMK.texteOffre(offre), date_fin: finOffre ? RMK.dateLongue(finOffre) : '', lien,
    souvenir: x.dateEvt ? `Vous aviez fêté votre anniversaire avec Magnolia Traiteur ${quand(x.dateEvt, x.date)}, et nous vous en remercions encore. ` : '',
    age: x.age ? `vos ${x.age} ans` : 'votre anniversaire',
  };
  const remplir = t => String(t || '').replace(/\{(prenom|date_anniv|offre|date_fin|lien|souvenir|age)\}/gi, (m, k) => v[k.toLowerCase()] ?? '')
    .replace(/Bonjour\s+,/i, 'Bonjour,').replace(/^\s*,\s*/, '').replace(/ +([,.])/g, '$1').replace(/\n\n +/g, '\n\n');
  const premiere = t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  const vs = { ...v, offre: RMK.texteOffre(offre, true) };
  return {
    email: { objet: premiere(remplir(etape.objet).trim()), titre: premiere(remplir(etape.titre).trim()), corps: remplir(etape.corps) + (offre && offre.type !== 'aucune' ? '\n\nOffre non cumulable avec d’autres promotions.' : ''), bouton: etape.bouton ? { texte: etape.bouton, lien } : null, photo: '' },
    sms: String(etape.sms || '').replace(/\{(prenom|date_anniv|offre|date_fin|lien|souvenir|age)\}/gi, (m, k) => (k.toLowerCase() === 'souvenir' ? '' : vs[k.toLowerCase()] ?? '')).replace(/^\s*,\s*/, '').trim(),
  };
}
const nomOffre = o => (o.type === 'cadeau' ? `Cadeau : ${String(o.cadeau || 'cadeau offert').replace(/^une? /, '')}` : o.type === 'pct' ? `Offre anniversaire −${String(o.valeur).replace('.', ',')} %` : o.type === 'eur' ? `Offre anniversaire ${DIF.euros(o.valeur)} offerts` : 'Livraison offerte (offre anniversaire)');

/* ======================================================================== */
function creerRelanceAnniv({ store, cat, brevo, SITE, isEmail, lienDesinscription, affairesToutes, log = console, photo = () => '' }) {
  const reglages = async () => normaliser((await store.get('_relanceAnniv/reglages')) || DEFAUT);
  const lienOffre = code => `${SITE}/a/${code}`;

  async function donnees() {
    const [cl, dem, dv] = await Promise.all(['clients', 'demandes', 'devis'].map(k => store.list(k)));
    const clients = new Map(cl.map(x => [x.id, x.data ? { ...x.data, id: x.id } : null]).filter(x => x[1]));
    return { clients, demandes: dem.map(x => x.data).filter(Boolean), devis: dv.map(x => x.data).filter(Boolean), affaires: await affairesToutes() };
  }
  const aujourdhui = (now = Date.now()) => DIF.heureParis(new Date(now)).jour;
  async function candidats({ now = Date.now(), horizon = 400 } = {}) {
    const R = await reglages(), D = await donnees();
    return { R, D, liste: calculer({ ...D, R, aujourdHui: aujourdhui(now), horizon }) };
  }

  /* ---------- envoi d'une étape à un client ---------- */
  async function envoyer(x, i, R, { now = Date.now(), par = '', essai = null, sautees = [] } = {}) {
    const e = R.etapes[i], Rs = (await cat.get()).reglages;
    const c0 = essai ? null : await store.get('clients/' + x.id);
    if (c0?.relanceAnnivStop) return { email: 'retiré des relances anniversaire' }; /* retiré pendant un envoi en cours */
    const suivi = essai ? {} : { ...((c0?.relanceAnniv || {})[x.date] || {}) };
    /* une seule offre (et un seul lien) par client et par anniversaire, gardée pour la relance suivante */
    let code = suivi.code, offre = suivi.offre;
    if (!essai && !code) { code = 'A' + rid(9); }
    if (!offre && R.offre.type !== 'aucune') offre = { ...R.offre, jusquau: ajoute(aujourdhui(now), R.offre.jours) + 'T21:59:59Z' };
    const lien = essai ? lienOffre('EXEMPLE') : lienOffre(code);
    const m = message(e, x, { offre, lien, finOffre: offre?.jusquau });
    const veut = { email: e.canaux !== 'sms', sms: e.canaux !== 'email' };
    const r = {};
    if (veut.email) {
      const to = essai ? essai.email : x.email;
      if (!to || !isEmail(to)) r.email = 'pas d’e-mail';
      else if (!essai && (x.stopEmail || c0?.desinscrit?.email || c0?.nePasContacter)) r.email = 'désinscrit';
      else {
        const lStop = essai ? SITE + '/desinscription' : await lienDesinscription(x.id);
        const html = DIF.emailHtml({ ...m.email, photo: photo(), prenom: '', R: Rs, site: SITE, lienDesinscription: lStop }).replace('Vous recevez cet e-mail car vous êtes client ou avez demandé un devis à Magnolia Traiteur.', 'Vous recevez cet e-mail car vous avez déjà fait appel à Magnolia Traiteur.');
        const res = await brevo.sendEmail({ to, name: x.nom, subject: (essai ? '[ESSAI] ' : '') + m.email.objet, replyTo: Rs.email, tags: ['relance-anniversaire'],
          headers: { 'List-Unsubscribe': `<${lStop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }, html, text: DIF.emailTexte({ ...m.email, prenom: '', R: Rs, site: SITE, lienDesinscription: lStop }) }).catch(err => ({ error: err.message }));
        if (res?.error || res?.skipped) r.email = 'non parti : ' + (res.error || res.skipped); else r.emailAt = new Date(now).toISOString();
      }
    }
    if (veut.sms) {
      const to = DIF.mobile(essai ? essai.tel : x.tel);
      if (!to) r.sms = 'pas de portable';
      else if (!essai && (x.stopSms || c0?.desinscrit?.sms || c0?.nePasContacter)) r.sms = 'désinscrit';
      else if (!DIF.creneauSms(new Date(now)).ok) r.sms = DIF.creneauSms(new Date(now)).raison;
      else {
        const t = DIF.smsFinal(m.sms, { prenom: '' }), k = DIF.comptage(t);
        const res = await brevo.sendSms({ to, content: t, type: 'marketing', tag: 'relance-anniversaire', unicode: k.unicode }).catch(err => ({ error: err.message }));
        if (res?.error || res?.skipped) r.sms = 'non parti : ' + (res.error || res.skipped); else r.smsAt = new Date(now).toISOString();
      }
    }
    if (essai) return { email: r.emailAt ? 'envoyé' : r.email || '—', sms: r.smsAt ? 'envoyé' : r.sms || '—' };
    const parti = !!(r.emailAt || r.smsAt);
    const envois = { ...(suivi.envois || {}), [i]: { ...r, par: par || 'automatique' } };
    for (const k of sautees) if (!envois[k]) envois[k] = { email: 'pas envoyée (une relance plus proche de la date est partie)', par: 'automatique' };
    const c = await store.get('clients/' + x.id); if (!c) return r;
    const nouveau = { ...suivi, code: parti ? code : suivi.code, offre: parti ? offre : suivi.offre, envois, date: x.date };
    const canaux = [r.emailAt ? 'e-mail' : '', r.smsAt ? 'SMS' : ''].filter(Boolean).join(' et ');
    const journal = parti ? [...(c.journal || []), { id: rid(6), at: new Date(now).toISOString(), type: 'anniv', texte: `🎂 Relance anniversaire ${i + 1} envoyée par ${canaux}${offre ? ` : ${RMK.texteOffre(offre)} jusqu’au ${RMK.dateLongue(offre.jusquau)}` : ''} (anniversaire du ${RMK.dateLongue(x.date)}). Objet : « ${m.email.objet} »`, par: par || 'Envoi automatique' }] : c.journal;
    await store.set('clients/' + x.id, { ...c, relanceAnniv: { ...(c.relanceAnniv || {}), [x.date]: nouveau }, ...(journal ? { journal } : {}) });
    if (parti && code) await store.set('_annivcode/' + code, { code, clientId: x.id, date: x.date, offre, creeLe: new Date(now).toISOString(), clics: 0 });
    return r;
  }

  /* ---------- passage automatique (toutes les 30 minutes) ---------- */
  async function tour(now = Date.now()) {
    const R = await reglages();
    if (!R.actif) return { envoyes: 0 };
    const h = DIF.heureParis(new Date(now));
    if (h.heure < 9 || h.heure >= 20) return { envoyes: 0 }; /* en journée seulement */
    const { liste } = await candidats({ now, horizon: Math.max(...R.etapes.map(e => e.delaiJ)) + 1 });
    let n = 0;
    for (const x of liste) {
      if (n >= 80) break; /* étalé sur plusieurs passages */
      if (x.bloque) continue;
      const d = etapeDue(x, R); if (!d) continue;
      const der = Object.values(x.suivi?.envois || {}).flatMap(e => [e.emailAt, e.smsAt]).filter(Boolean).sort().pop();
      if (der && now - Date.parse(der) < ECART_J * J) continue;
      try { const r = await envoyer(x, d.i, R, { now, sautees: d.sautees }); if (r.emailAt || r.smsAt) n++; }
      catch (e) { log.error?.('[relance anniversaire]', e); }
    }
    if (n) log.log?.(`[relance anniversaire] ${n} relance(s) envoyée(s)`);
    return { envoyes: n };
  }

  /* ---------- lien de l'offre /a/<code> ---------- */
  async function lireCode(code) {
    if (!/^A[\w-]{5,19}$/.test(String(code || ''))) return null;
    return store.get('_annivcode/' + code);
  }
  async function reprise(code) {
    const k = await lireCode(code); if (!k) return null;
    await store.set('_annivcode/' + code, { ...k, clics: (k.clics || 0) + 1, clicLe: new Date().toISOString() });
    const c = await store.get('clients/' + k.clientId);
    const o = k.offre && k.offre.type !== 'aucune' && Date.parse(k.offre.jusquau) > Date.now() ? { type: k.offre.type, valeur: k.offre.valeur, minCents: k.offre.minCents, ...(k.offre.cadeau ? { cadeau: k.offre.cadeau } : {}), texte: RMK.texteOffre(k.offre), jusquau: k.offre.jusquau, fin: RMK.dateLongue(k.offre.jusquau), anniversaire: true } : null;
    return { lignes: [], contact: c ? { nom: c.nom || '', email: c.email || '', tel: c.tel || '', societe: c.societe || '' } : {}, evenement: { type: 'Anniversaire', date: k.date }, offre: o, cle: '' };
  }
  async function offreValable(code, now = Date.now()) {
    const k = await lireCode(code);
    if (!k || !k.offre || k.offre.type === 'aucune' || Date.parse(k.offre.jusquau) < now) return null;
    return { ...k.offre, nom: nomOffre(k.offre), panierId: (k.unAn ? 'unan:' : 'anniv:') + k.clientId };
  }

  /* ---------- statistiques ---------- */
  async function statistiques(D) {
    const env = [...D.clients.values()].flatMap(c => Object.values(c.relanceAnniv || {}).map(r => ({ c, r })));
    const envoyes = env.filter(({ r }) => Object.values(r.envois || {}).some(e => e.emailAt || e.smsAt));
    const codes = (await store.list('_annivcode')).map(x => x.data).filter(Boolean);
    const dem = D.demandes.filter(d => String(d.relance?.panierId || '').startsWith('anniv:')); /* « unan: » = relance Un an après, comptée à part */
    const ids = new Set(dem.map(d => d.id));
    const signes = D.devis.filter(v => v.statut === 'accepte' && ids.has(v.demandeId));
    return {
      relances: envoyes.length, emails: envoyes.reduce((t, { r }) => t + Object.values(r.envois || {}).filter(e => e.emailAt).length, 0),
      sms: envoyes.reduce((t, { r }) => t + Object.values(r.envois || {}).filter(e => e.smsAt).length, 0),
      clics: codes.filter(k => k.clics).length, demandes: dem.length, demandesCents: dem.reduce((t, d) => t + (d.totalEstimeCents || 0), 0),
      signes: signes.length, signesCents: signes.reduce((t, v) => t + totaux(v).ttcCents, 0),
    };
  }

  /* ---------- routes ---------- */
  function routes(app, A, { sameSite, json, wrap, audit, peut }) {
    app.get('/a/:code', (req, res) => res.redirect(302, '/?offre=' + encodeURIComponent(s(req.params.code, 20))));
    A.get('/relance-anniv', wrap(async (req, res) => {
      const { R, D, liste } = await candidats({ horizon: 400 });
      res.set('Cache-Control', 'no-store').json({
        reglages: R, aujourdHui: aujourdhui(),
        candidats: liste.map(x => ({ ...x, prochaine: x.bloque ? null : prochaineRelance(x, R) })),
        stats: await statistiques(D), sansDate: { affaires: D.affaires.filter(a => /anniv/i.test(a.evenement || '') && !a.clientId).length },
        listes: { DELAIS, CANAUX, OFFRES, PCTS, EURS, MINS, VALIDITES }, brevo: brevo.live, creneauSms: DIF.creneauSms(new Date()),
        moi: { email: req.ctx.email || '', tel: String((await cat.get()).reglages.alertes?.sms || '').split(/[,;]/)[0].trim() },
      });
    }));
    A.put('/relance-anniv/reglages', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const R = normaliser({ ...(req.body || {}), majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
      await store.set('_relanceAnniv/reglages', R);
      audit(req.ctx, 'réglages', '_relanceAnniv/reglages', R.actif ? 'relance anniversaire automatique activée' : 'relance anniversaire automatique arrêtée');
      res.json({ ok: true, reglages: R });
    }));
    const exemple = () => { const d = ajoute(aujourdhui(), 30); return { id: 'exemple', nom: 'Alexandra MARTIN', prenom: 'Alexandra', date: d, dans: 30, dateEvt: ajoute(d, -365), age: 41, source: 'Ancien CRM (Teamleader)' }; };
    const lire = b => { const R = normaliser({ ...b.reglages }); const i = Math.min(R.etapes.length - 1, Math.max(0, +b.i | 0)); return { R, i }; };
    A.post('/relance-anniv/apercu', sameSite, json, wrap(async (req, res) => {
      const { R, i } = lire(req.body || {});
      let x = exemple();
      if (req.body?.client) { const { liste } = await candidats(); x = liste.find(y => y.id === s(req.body.client, 40)) || x; }
      const offre = R.offre.type !== 'aucune' ? { ...R.offre, jusquau: ajoute(aujourdhui(), R.offre.jours) + 'T21:59:59Z' } : null;
      const m = message(R.etapes[i], x, { offre, lien: lienOffre('EXEMPLE'), finOffre: offre?.jusquau });
      const Rs = (await cat.get()).reglages, t = DIF.smsFinal(m.sms, { prenom: '' });
      res.json({
        objet: m.email.objet,
        html: DIF.emailHtml({ ...m.email, photo: photo(), prenom: '', R: Rs, site: SITE, lienDesinscription: SITE + '/desinscription', apercu: true }).replace('Vous recevez cet e-mail car vous êtes client ou avez demandé un devis à Magnolia Traiteur.', 'Vous recevez cet e-mail car vous avez déjà fait appel à Magnolia Traiteur.'),
        sms: { texte: t.replace(DIF.STOP, DIF.STOP_AFFICHE), ...DIF.comptage(t) }, lien: lienOffre('EXEMPLE'), exemple: x.nom,
      });
    }));
    A.post('/relance-anniv/essai', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const { R, i } = lire(req.body || {});
      const email = s(req.body?.email, 160), tel = s(req.body?.tel, 30);
      if (!isEmail(email) && !DIF.mobile(tel)) return res.status(400).json({ error: 'Indiquez votre e-mail ou votre portable pour recevoir l’essai.' });
      R.etapes[i].canaux = isEmail(email) && DIF.mobile(tel) ? R.etapes[i].canaux : isEmail(email) ? 'email' : 'sms';
      res.json({ ok: true, ...(await envoyer(exemple(), i, R, { essai: { email, tel } })), brevo: brevo.live });
    }));
    /* envoi à la main aux clients cochés (après confirmation dans le back-office) */
    A.post('/relance-anniv/envoyer', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(x => s(x, 40)).slice(0, 2000));
      if (!ids.size) return res.status(400).json({ error: 'Cochez au moins un client.' });
      const { R, liste } = await candidats();
      const i = Math.min(R.etapes.length - 1, Math.max(0, +req.body?.etape | 0));
      const bilan = { envoyes: 0, emails: 0, sms: 0, ignores: [] };
      for (const x of liste.filter(y => ids.has(y.id))) {
        if (x.bloque) { bilan.ignores.push(`${x.nom} : ${x.bloque}`); continue; }
        if (x.suivi?.envois?.[i]?.emailAt || x.suivi?.envois?.[i]?.smsAt) { bilan.ignores.push(`${x.nom} : relance ${i + 1} déjà envoyée`); continue; }
        const r = await envoyer(x, i, R, { par: req.ctx.name || req.ctx.email || '' });
        if (r.emailAt) bilan.emails++; if (r.smsAt) bilan.sms++;
        if (r.emailAt || r.smsAt) bilan.envoyes++; else bilan.ignores.push(`${x.nom} : ${[r.email, r.sms].filter(Boolean).join(', ')}`);
      }
      audit(req.ctx, 'relance anniversaire', '_relanceAnniv', `relance ${i + 1} envoyée à la main à ${bilan.envoyes} client(s)`);
      res.json({ ok: true, ...bilan, brevo: brevo.live });
    }));
    /* « Ne plus relancer » (Jean-Luc, 2026-12-27) : un client, ou tous les clients cochés, sortent des relances anniversaire
       ET de « Un an après ». La fiche client reste ; « Relancer de nouveau » annule. Noté dans l'historique de la fiche. */
    async function arreter(ctx, id, stop) {
      const c = await store.get('clients/' + id);
      if (!c) return false;
      if (!!c.relanceAnnivStop === stop) return true;
      await store.set('clients/' + id, { ...c, relanceAnnivStop: stop, journal: [...(c.journal || []), { id: rid(6), at: new Date().toISOString(), type: 'note', texte: stop ? '🚫 Retiré des relances anniversaire : ne plus le relancer pour son anniversaire' : '▶ Remis dans les relances anniversaire', par: ctx.name || '' }] });
      audit(ctx, 'relance anniversaire', 'clients/' + id, stop ? 'relance arrêtée' : 'relance reprise');
      return true;
    }
    A.post('/relance-anniv/client/:id', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      if (!(await arreter(req.ctx, s(req.params.id, 40), req.body?.quoi === 'stop'))) return res.status(404).json({ error: 'Client introuvable.' });
      res.json({ ok: true });
    }));
    A.post('/relance-anniv/retirer', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(x => s(x, 40)).filter(Boolean))].slice(0, 2000);
      if (!ids.length) return res.status(400).json({ error: 'Cochez au moins un client.' });
      let retires = 0;
      for (const id of ids) if (await arreter(req.ctx, id, true)) retires++;
      res.json({ ok: true, retires });
    }));
  }

  return { reglages, candidats, tour, routes, reprise, offreValable, envoyer };
}

module.exports = { nomOffre, creerRelanceAnniv, calculer, normaliser, message, etapeDue, prochaineRelance, prochaineDate, DEFAUT, DELAIS };
