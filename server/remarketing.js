'use strict';
/*
 * Remarketing (Jean-Luc, 2026-11-29) : Back-office > CRM > Remarketing.
 * Un visiteur prépare « Ma sélection », laisse son e-mail ou son téléphone, puis part sans envoyer sa demande :
 * la sélection est gardée (collection `paniers`), listée dans le back-office, et relancée toute seule
 * (par défaut le lendemain un rappel, puis 3 jours après avec une offre), selon les réglages `_remarketing/reglages`.
 *
 * Règles : e-mails et SMS seulement entre 8 h et 21 h (heure de Paris) ; SMS jamais le dimanche ni un jour férié
 * (creneauSms de server/diffusion.js) et seulement aux personnes qui ont coché la case des offres (sauf réglage contraire) ;
 * chaque message a un lien « ne plus recevoir » ; un désinscrit ou un « ne pas contacter » n'est jamais relancé ;
 * une sélection est effacée 90 jours après (RGPD : durée de conservation limitée).
 */
const DIF = require('./diffusion');
const { totaux } = require('./devis');
const { rid, sha, esc, euros, nomPropre, titreTexte } = require('./util');
const SR = require('./sans-relance'); /* plateaux repas : jamais de relance (Jean-Luc, 2026-12-06) */

const H = 36e5, J = 864e5;
const CONSERVATION_J = 90; /* jours */
const FENETRE_H = 72; /* une relance en retard de plus de 72 h (site éteint, relances activées tard) n'est plus envoyée */

const DELAIS = [[1, '1 heure après'], [3, '3 heures après'], [6, '6 heures après'], [12, '12 heures après'], [24, 'Le lendemain (24 h après)'], [48, '2 jours après'], [72, '3 jours après'], [120, '5 jours après'], [168, '7 jours après'], [240, '10 jours après'], [336, '14 jours après']];
const CANAUX = [['email+sms', 'E-mail et SMS'], ['email', 'E-mail seulement'], ['sms', 'SMS seulement']];
const OFFRES = [['aucune', 'Aucune offre (simple rappel)'], ['pct', 'Remise en %'], ['eur', 'Montant offert en €'], ['livraison', 'Livraison offerte']];
const PCTS = [3, 5, 7, 10, 15, 20];
const EURS = [10, 15, 20, 30, 50, 80, 100];
const MINS = [0, 200, 300, 500, 800, 1000, 1500];
const VALIDITES = [3, 5, 7, 10, 14, 30];

const DEFAUT = {
  actif: false,
  smsSansCase: false,
  etapes: [
    {
      actif: true, delaiH: 24, canaux: 'email+sms', offre: { type: 'aucune', valeur: 0, minCents: 0, jours: 7 },
      objet: '{prenom}, votre sélection Magnolia vous attend',
      titre: 'Votre sélection est toujours là',
      corps: 'Bonjour {prenom},\n\nVous avez commencé à préparer votre événement sur notre site{evenement}, sans envoyer votre demande. Nous avons gardé votre sélection : un clic suffit pour la retrouver et l’envoyer.\n\nUne question sur les quantités, les allergies ou la livraison ? Répondez simplement à cet e-mail ou appelez-nous : nous vous conseillons avec plaisir.',
      bouton: 'Retrouver ma sélection',
      sms: 'Bonjour {prenom}, votre sélection Magnolia Traiteur vous attend : {lien}',
    },
    {
      actif: true, delaiH: 72, canaux: 'email+sms', offre: { type: 'pct', valeur: 10, minCents: 0, jours: 7 }, /* −10 % (Jean-Luc, 2026-12-06 ; avant −5 %) */
      objet: '{prenom}, un petit cadeau pour votre événement',
      titre: '{offre}, rien que pour vous',
      corps: 'Bonjour {prenom},\n\nVotre sélection{evenement} est toujours prête. Pour vous aider à vous décider, nous vous offrons **{offre}**, jusqu’au {date_fin}.\n\nL’offre s’applique toute seule quand vous envoyez votre demande depuis le bouton ci-dessous.',
      bouton: 'Profiter de l’offre',
      sms: '{prenom}, Magnolia Traiteur vous offre {offre} jusqu’au {date_fin} : {lien}',
    },
    {
      actif: false, delaiH: 168, canaux: 'email', offre: { type: 'pct', valeur: 10, minCents: 0, jours: 3 },
      objet: 'Dernier rappel : {offre} jusqu’au {date_fin}',
      titre: 'Votre offre se termine bientôt',
      corps: 'Bonjour {prenom},\n\nPetit rappel : votre sélection{evenement} vous attend toujours, avec **{offre}** jusqu’au {date_fin}.\n\nSi vous avez déjà trouvé votre bonheur ailleurs, aucun souci : nous ne vous relancerons plus pour cette sélection.',
      bouton: 'Envoyer ma demande',
      sms: 'Dernier rappel {prenom} : {offre} chez Magnolia Traiteur, jusqu’au {date_fin}. {lien}',
    },
  ],
};

const s = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const parmi = (v, liste, d) => (liste.includes(v) ? v : d);

function normaliserOffre(o = {}, d = {}) {
  const type = parmi(o.type, OFFRES.map(x => x[0]), d.type || 'aucune');
  const valeur = type === 'pct' ? Math.min(50, Math.max(1, +o.valeur || d.valeur || 5)) : type === 'eur' ? Math.min(100000, Math.max(100, Math.round(+o.valeur || 0) || 2000)) : 0;
  return { type, valeur, minCents: Math.max(0, Math.round(+o.minCents || 0)), jours: Math.min(60, Math.max(1, +o.jours | 0 || d.jours || 7)) };
}
function normaliser(b = {}) {
  const base = DEFAUT;
  const etapes = base.etapes.map((d, i) => {
    const e = (Array.isArray(b.etapes) ? b.etapes[i] : null) || {};
    return {
      actif: e.actif == null ? d.actif : e.actif === true || e.actif === 'oui',
      delaiH: DELAIS.some(x => x[0] === +e.delaiH) ? +e.delaiH : d.delaiH,
      canaux: parmi(e.canaux, CANAUX.map(x => x[0]), d.canaux),
      offre: normaliserOffre(e.offre || d.offre, d.offre),
      objet: e.objet == null ? d.objet : s(e.objet, 150), titre: e.titre == null ? d.titre : s(e.titre, 150),
      corps: e.corps == null ? d.corps : s(e.corps, 4000), bouton: e.bouton == null ? d.bouton : s(e.bouton, 40), sms: e.sms == null ? d.sms : s(e.sms, 500),
    };
  });
  return { actif: b.actif === true || b.actif === 'oui', smsSansCase: b.smsSansCase === true || b.smsSansCase === 'oui', etapes, majLe: b.majLe || '', majPar: b.majPar || '' };
}

/* ---------- textes ---------- */
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function dateLongue(x) {
  const d = typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? new Date(x + 'T12:00:00Z') : new Date(x);
  if (isNaN(d)) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'long' }).formatToParts(d).map(k => [k.type, k.value]));
  return `${p.weekday} ${+p.day === 1 ? '1er' : +p.day} ${MOIS[+p.month - 1]}`;
}
/* « −5 % sur votre commande », « 20 € offerts dès 300 € », « la livraison offerte » */
function texteOffre(o, sms = false) {
  if (!o || o.type === 'aucune') return '';
  const moins = sms ? '-' : '−';
  const min = o.minCents ? ` dès ${euros(o.minCents)} de commande` : '';
  if (o.type === 'pct') return `${moins}${String(o.valeur).replace('.', ',')} % sur votre commande${min}`;
  if (o.type === 'eur') return `${euros(o.valeur)} offerts sur votre commande${min}`;
  return `la livraison offerte${min}`;
}
const nomOffre = o => o.type === 'pct' ? `Offre spéciale −${String(o.valeur).replace('.', ',')} %` : o.type === 'eur' ? `Offre spéciale ${euros(o.valeur)} offerts` : 'Livraison offerte (offre spéciale)';
function texteEvenement(p) {
  const e = p.evenement || {};
  const type = s(e.type, 40).toLowerCase();
  const date = e.date ? dateLongue(e.date) : '';
  if (!type && !date) return '';
  return ` pour votre ${type || 'événement'}${date ? ' du ' + date : ''}`;
}
function remplir(t, v) {
  return String(t || '').replace(/\{(prenom|offre|date_fin|evenement|lien|montant)\}/gi, (m, k) => v[k.toLowerCase()] ?? '')
    .replace(/Bonjour\s+,/i, 'Bonjour,').replace(/^\s*,\s*/, '').replace(/ +([,.])/g, '$1');
}
/* contenu d'une relance (e-mail + SMS) pour une sélection et une étape */
function message(etape, p, { site, lien, finOffre }) {
  const prenom = DIF.prenomDe(p.contact?.nom);
  const v = { prenom, offre: texteOffre(etape.offre), date_fin: finOffre ? dateLongue(finOffre) : '', evenement: texteEvenement(p), lien, montant: p.totalCents ? euros(p.totalCents) : '' };
  const vs = { ...v, offre: texteOffre(etape.offre, true) };
  const premiere = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  const titre = premiere(remplir(etape.titre, v).trim());
  const resume = (p.resume || []).slice(0, 6).map(l => `- ${titreTexte(l.titre)}${l.qte ? ` : ${l.qte} ${l.unite || ''}`.trimEnd() : ''}`).join('\n');
  const corps = remplir(etape.corps, v) + (resume ? `\n\n**Votre sélection${p.totalCents ? ` (${euros(p.totalCents)} TTC estimés)` : ''}**\n${resume}` : '');
  return {
    email: { objet: premiere(remplir(etape.objet, v).trim()), titre, corps, bouton: etape.bouton ? { texte: etape.bouton, lien } : null, photo: (p.resume || []).find(l => l.photo)?.photo || '' },
    sms: remplir(etape.sms, vs).trim(),
    site,
  };
}

/* ---------- état d'une sélection ---------- */
function prochaine(p, R, now = Date.now()) {
  if (p.statut !== 'ouvert') return null;
  const age = now - Date.parse(p.majLe || p.creeLe);
  for (let i = 0; i < R.etapes.length; i++) {
    const e = R.etapes[i];
    if (!e.actif) continue;
    const fait = p.envois?.[i];
    if (fait && fait.fini) continue;
    const quand = Date.parse(p.majLe || p.creeLe) + e.delaiH * H;
    return { i, etape: e, quand, du: age >= e.delaiH * H, tropTard: age > (e.delaiH + FENETRE_H) * H, enCours: fait || null };
  }
  return null;
}
function heureParis(now) { return DIF.heureParis ? DIF.heureParis(new Date(now)) : null; }

/* ---------- statistiques ---------- */
function statistiques({ paniers, demandes, devis, jours = 30, now = Date.now() }) {
  const depuis = jours ? now - jours * J : 0;
  const L = paniers.filter(p => Date.parse(p.creeLe) >= depuis);
  const relances = L.filter(p => Object.values(p.envois || {}).some(e => e.emailAt || e.smsAt));
  const convApres = L.filter(p => p.statut === 'converti' && p.apresRelance);
  const convSeuls = L.filter(p => p.statut === 'converti' && !p.apresRelance);
  const demById = new Map(demandes.map(d => [d.id, d]));
  const signes = new Map();
  for (const v of devis) if (v.statut === 'accepte' && v.demandeId) signes.set(v.demandeId, (signes.get(v.demandeId) || 0) + totaux(v).ttcCents);
  const montant = l => l.reduce((t, p) => t + (signes.get(p.demandeId) || 0), 0);
  const demandeEur = l => l.reduce((t, p) => t + (demById.get(p.demandeId)?.totalEstimeCents || 0), 0);
  const nbEnvois = k => relances.reduce((t, p) => t + Object.values(p.envois || {}).filter(e => e[k]).length, 0);
  const offres = convApres.filter(p => demById.get(p.demandeId)?.relance?.offre).length;
  return {
    jours, enregistres: L.length, ouverts: L.filter(p => p.statut === 'ouvert').length, relances: relances.length,
    emails: nbEnvois('emailAt'), sms: nbEnvois('smsAt'), clics: L.filter(p => p.clics).length,
    demandesApres: convApres.length, demandesSeules: convSeuls.length, avecOffre: offres,
    taux: relances.length ? Math.round(1000 * convApres.length / relances.length) / 10 : 0,
    demandesCents: demandeEur(convApres), signesCents: montant(convApres), signesNb: convApres.filter(p => signes.get(p.demandeId)).length,
    perduCents: L.filter(p => p.statut === 'ouvert' || p.statut === 'expire' || p.statut === 'stop').reduce((t, p) => t + (p.totalCents || 0), 0),
  };
}

/* ======================================================================== */
function creerRemarketing({ store, cat, brevo, SITE, isEmail, limiter, secret, log = console, estimerLigne, externe = () => null }) {
  /* autres liens à offre qui passent par le même chemin (Relance anniversaire : /a/<code>, server/relance-anniv.js) */
  const reglages = async () => normaliser((await store.get('_remarketing/reglages')) || { ...DEFAUT, etapes: DEFAUT.etapes });
  const tous = async () => (await store.list('paniers')).map(x => x.data).filter(Boolean);
  const jetonStop = async id => DIF.jeton(await secret(), 'panier|' + id);
  const lienStop = async p => `${SITE}/relance/stop?p=${encodeURIComponent(p.id)}&t=${await jetonStop(p.id)}`;
  const lienReprise = p => `${SITE}/r/${p.code}`;
  const clientDe = async email => { if (!email) return null; const idx = await store.get('_clientemail/' + sha(email)); return idx ? store.get('clients/' + idx.id) : null; };
  const telPareil = (a, b) => { const x = DIF.mobile(a), y = DIF.mobile(b); return !!x && x === y; };

  /* ---------- enregistrement depuis « Ma sélection » ---------- */
  async function enregistrer(b, ip) {
    const cle = s(b.cle, 40);
    if (!/^[\w-]{12,40}$/.test(cle)) return { ok: false, raison: 'cle' };
    const email = s(b.email, 160).toLowerCase(), tel = s(b.tel, 30);
    const emailOk = isEmail(email), mob = DIF.mobile(tel);
    if (!emailOk && !mob) return { ok: false, raison: 'coordonnees' };
    const lignesIn = Array.isArray(b.lignes) ? b.lignes.slice(0, 60) : [];
    if (!lignesIn.length) return { ok: false, raison: 'vide' };
    const c = await cat.get(), T = c.reglages.tarifs || {};
    const resume = lignesIn.map(l => {
      const pr = c.bySlug.get(s(l.slug, 120));
      const est = estimerLigne ? estimerLigne(l, pr, T) : { qte: +l.qte || 1, totalCents: 0 };
      return { slug: pr ? pr.slug : s(l.slug, 120), titre: titreTexte(pr ? pr.titre : s(l.titre, 160)), qte: est.qte, unite: pr?.unite || s(l.unite, 40), totalCents: est.surDevis ? null : est.totalCents, photo: pr?.photos?.[0]?.src || (/^\/[\w/.-]+$/.test(String(l.photo || '')) ? l.photo : '') };
    });
    const lignes = JSON.parse(JSON.stringify(lignesIn));
    if (JSON.stringify(lignes).length > 60000) return { ok: false, raison: 'trop' };
    const id = 'pa_' + sha('panier|' + cle).slice(0, 16);
    const now = new Date().toISOString();
    const avant = await store.get('paniers/' + id);
    /* une sélection déjà envoyée (demande reçue) qui revient : nouvelle sélection, les relances repartent de zéro */
    const neuf = !avant || avant.statut === 'converti' || avant.statut === 'expire';
    if (avant && avant.statut === 'stop') return { ok: true, id }; /* la personne a demandé à ne plus être relancée */
    const p = {
      ...(neuf ? {} : avant), id, code: (!neuf && avant.code) || rid(10), cle,
      creeLe: neuf ? now : avant.creeLe, majLe: now, statut: 'ouvert',
      contact: { nom: nomPropre(s(b.nom, 120)), email: emailOk ? email : '', tel: s(tel, 30), societe: s(b.societe, 120), cp: s(b.cp, 5), ville: s(b.ville, 80) },
      evenement: { type: s(b.evenement, 40), date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '', invites: Math.min(10000, Math.max(0, +b.invites | 0)) },
      consentement: b.offres === true || b.offres === '1' || b.offres === 'on' || !!(neuf ? false : avant.consentement),
      lignes, resume, totalCents: resume.reduce((t, l) => t + (l.totalCents || 0), 0),
      envois: neuf ? {} : avant.envois || {}, ip: s(ip, 60),
      ...(neuf ? { demandeId: '', convertiLe: '', apresRelance: false, offre: null, clics: 0 } : {}),
    };
    await store.set('paniers/' + id, p);
    return { ok: true, id };
  }

  /* ---------- demande envoyée : la sélection n'est plus « abandonnée » ---------- */
  async function converti({ cle, email, tel, demandeId, at = new Date().toISOString() }) {
    const id = /^[\w-]{12,40}$/.test(String(cle || '')) ? 'pa_' + sha('panier|' + cle).slice(0, 16) : '';
    const l = await tous();
    for (const p of l) {
      if (p.statut !== 'ouvert') continue;
      if (p.id !== id && !(email && p.contact?.email === email) && !telPareil(tel, p.contact?.tel)) continue;
      const apres = Object.values(p.envois || {}).some(e => e.emailAt || e.smsAt);
      await store.set('paniers/' + p.id, { ...p, statut: 'converti', demandeId, convertiLe: at, apresRelance: apres });
    }
  }

  /* offre valable pour un lien de relance (« /r/<code> ») au moment où la demande part */
  async function offreValable(code, now = Date.now()) {
    if (!/^[\w-]{6,20}$/.test(String(code || ''))) return null;
    const p = (await tous()).find(x => x.code === code);
    if (!p && externe()) return externe().offreValable(code, now);
    if (!p || !p.offre || p.offre.type === 'aucune') return null;
    if (Date.parse(p.offre.jusquau) < now) return null;
    return { ...p.offre, nom: nomOffre(p.offre), panierId: p.id };
  }
  async function reprise(code) {
    if (!/^[\w-]{6,20}$/.test(String(code || ''))) return null;
    const p = (await tous()).find(x => x.code === code);
    if (!p) return externe() ? externe().reprise(code) : null;
    await store.set('paniers/' + p.id, { ...p, clics: (p.clics || 0) + 1, clicLe: new Date().toISOString() });
    const o = p.offre && p.offre.type !== 'aucune' && Date.parse(p.offre.jusquau) > Date.now() ? { type: p.offre.type, valeur: p.offre.valeur, minCents: p.offre.minCents, texte: texteOffre(p.offre), jusquau: p.offre.jusquau, fin: dateLongue(p.offre.jusquau) } : null;
    return { lignes: p.statut === 'converti' ? [] : p.lignes, contact: p.contact, evenement: p.evenement, offre: o, cle: p.cle };
  }

  /* ---------- envoi d'une étape à une sélection ---------- */
  async function bloque(p) {
    const cl = await clientDe(p.contact?.email);
    return { email: !!(p.stopEmail || cl?.nePasContacter || cl?.desinscrit?.email), sms: !!(p.stopSms || cl?.nePasContacter || cl?.desinscrit?.sms) };
  }
  async function envoyerEtape(p, i, etape, R, { now = Date.now(), force = false, essai = null } = {}) {
    const Rs = (await cat.get()).reglages;
    const fait = { ...(p.envois?.[i] || {}) };
    const offre = etape.offre.type !== 'aucune' ? { ...etape.offre, jusquau: (fait.offre?.jusquau) || new Date(now + etape.offre.jours * J).toISOString() } : null;
    const lien = lienReprise(p);
    const m = message(etape, p, { site: SITE, lien, finOffre: offre?.jusquau });
    const veut = { email: etape.canaux !== 'sms', sms: etape.canaux !== 'email' };
    const stop = essai ? { email: false, sms: false } : await bloque(p);
    const lStop = await lienStop(p);
    if (veut.email && !fait.emailAt && !fait.email) {
      const to = essai?.email || p.contact?.email;
      if (!to || !isEmail(to)) fait.email = 'pas d’e-mail';
      else if (stop.email) fait.email = 'désinscrit';
      else {
        const r = await brevo.sendEmail({ to, name: p.contact?.nom, subject: (essai ? '[ESSAI] ' : '') + m.email.objet, replyTo: Rs.email, tags: ['remarketing'],
          headers: { 'List-Unsubscribe': `<${lStop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          html: DIF.emailHtml({ ...m.email, prenom: '', R: Rs, site: SITE, lienDesinscription: lStop }).replace('Vous recevez cet e-mail car vous êtes client ou avez demandé un devis à Magnolia Traiteur.', 'Vous recevez cet e-mail car vous avez préparé une sélection sur notre site.').replace('vous ne recevrez plus nos e-mails d’information', 'nous ne vous relancerons plus'),
          text: DIF.emailTexte({ ...m.email, prenom: '', R: Rs, site: SITE, lienDesinscription: lStop }) }).catch(e => ({ error: e.message }));
        if (r?.error || r?.skipped) fait.email = 'non parti : ' + (r.error || r.skipped); else fait.emailAt = new Date(now).toISOString();
      }
    } else if (!veut.email) fait.email = fait.email || 'non prévu';
    let smsAttente = false;
    if (veut.sms && !fait.smsAt && !fait.sms) {
      const to = essai?.tel || p.contact?.tel;
      if (!DIF.mobile(to)) fait.sms = 'pas de portable';
      else if (stop.sms) fait.sms = 'désinscrit';
      else if (!essai && !p.consentement && !R.smsSansCase) fait.sms = 'case des offres non cochée';
      else if (!force && !DIF.creneauSms(new Date(now)).ok) smsAttente = true;
      else {
        const t = DIF.smsFinal(m.sms, { prenom: '' }), k = DIF.comptage(t);
        const r = await brevo.sendSms({ to: DIF.mobile(to), content: t, type: 'marketing', tag: 'remarketing', unicode: k.unicode }).catch(e => ({ error: e.message }));
        if (r?.error || r?.skipped) fait.sms = 'non parti : ' + (r.error || r.skipped); else fait.smsAt = new Date(now).toISOString();
      }
    } else if (!veut.sms) fait.sms = fait.sms || 'non prévu';
    if (essai) return { email: fait.emailAt ? 'envoyé' : fait.email || '', sms: fait.smsAt ? 'envoyé' : smsAttente ? DIF.creneauSms(new Date(now)).raison : fait.sms || '' };
    fait.fini = !smsAttente;
    if (fait.emailAt || fait.smsAt) fait.offre = offre;
    const p2 = { ...p, envois: { ...(p.envois || {}), [i]: fait } };
    if (offre && (fait.emailAt || fait.smsAt)) p2.offre = offre;
    await store.set('paniers/' + p.id, p2);
    return fait;
  }

  /* ---------- passage automatique (toutes les 10 minutes) ---------- */
  async function tour(now = Date.now()) {
    const R = await reglages();
    const l = await tous();
    const bilan = { envoyes: 0, convertis: 0, expires: 0, effaces: 0 };
    /* demandes reçues depuis : la sélection n'est plus abandonnée (même e-mail ou même portable) */
    const dem = (await store.list('demandes')).map(x => x.data).filter(d => d && d.type !== 'contact');
    for (const p of l) {
      const age = now - Date.parse(p.creeLe);
      if (age > CONSERVATION_J * J) { await store.delete('paniers/' + p.id); bilan.effaces++; continue; }
      if (p.statut !== 'ouvert') continue;
      const d = dem.find(x => Date.parse(x.createdAt) >= Date.parse(p.creeLe) - 60e3 && ((p.contact?.email && x.contact?.email === p.contact.email) || telPareil(x.contact?.tel, p.contact?.tel)));
      if (d) { await store.set('paniers/' + p.id, { ...p, statut: 'converti', demandeId: d.id, convertiLe: d.createdAt, apresRelance: Object.values(p.envois || {}).some(e => e.emailAt || e.smsAt) }); bilan.convertis++; continue; }
      if (now - Date.parse(p.majLe || p.creeLe) > 30 * J) { await store.set('paniers/' + p.id, { ...p, statut: 'expire' }); bilan.expires++; }
    }
    if (!R.actif) return bilan;
    const h = DIF.heureParis(new Date(now));
    if (h.heure < 8 || h.heure >= 21) return bilan; /* jamais la nuit, même par e-mail */
    let n = 0;
    const bySlug = (await cat.get()).bySlug;
    for (const p0 of await tous()) {
      if (n >= 60) break; /* étalé sur plusieurs passages */
      if (p0.statut === 'ouvert' && SR.selectionSansRelance(p0, bySlug, now)) continue; /* plateaux repas : pas de relance */
      let p = p0, x = prochaine(p, R, now);
      if (!x || !x.du) continue;
      /* sauter les étapes trop anciennes (relances activées longtemps après l'abandon) */
      while (x && x.du && x.tropTard) {
        p = { ...p, envois: { ...(p.envois || {}), [x.i]: { ...(x.enCours || { email: 'trop tard' }), fini: true, ...(x.enCours?.smsAt ? {} : { sms: 'trop tard' }) } } };
        await store.set('paniers/' + p.id, p);
        x = prochaine(p, R, now);
      }
      if (!x || !x.du) continue;
      /* au moins 12 h entre deux relances d'une même sélection */
      const dernier = Object.values(p.envois || {}).flatMap(e => [e.emailAt, e.smsAt]).filter(Boolean).sort().pop();
      if (dernier && !x.enCours && now - Date.parse(dernier) < 12 * H) continue;
      try { const f = await envoyerEtape(p, x.i, x.etape, R, { now }); if (f.emailAt || f.smsAt) { n++; bilan.envoyes++; } }
      catch (e) { log.error?.('[remarketing]', e); }
    }
    if (bilan.envoyes) log.log?.(`[remarketing] ${bilan.envoyes} relance(s) envoyée(s)`);
    return bilan;
  }

  /* ---------- routes ---------- */
  function routes(app, A, { sameSite, json, wrap, audit, peut, views }) {
    const ecrire = limiter(80, 10 * 60e3);
    app.post('/api/paniers', sameSite, json, wrap(async (req, res) => {
      if (!ecrire(req.ip)) return res.json({ ok: false });
      res.json(await enregistrer(req.body || {}, req.ip).catch(e => { log.error?.('[panier]', e); return { ok: false }; }));
    }));
    app.get('/r/:code', (req, res) => res.redirect(302, '/ma-selection?reprise=' + encodeURIComponent(s(req.params.code, 20))));
    app.get('/api/paniers/reprise/:code', wrap(async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const r = await reprise(s(req.params.code, 20));
      return r ? res.json(r) : res.status(404).json({ error: 'Cette sélection n’existe plus.' });
    }));
    const pageStop = async (req, res, faire) => {
      const id = s(req.query.p, 40), t = s(req.query.t, 40);
      const p = id ? await store.get('paniers/' + id) : null;
      const ok = p && DIF.jetonOk(await secret(), 'panier|' + id, t);
      const R = (await cat.get()).reglages;
      if (ok && faire) {
        await store.set('paniers/' + id, { ...p, statut: 'stop', stopEmail: true, stopSms: true, stopLe: new Date().toISOString() });
        const cl = await clientDe(p.contact?.email);
        if (cl) await store.set('clients/' + cl.id, { ...cl, desinscrit: { ...(cl.desinscrit || {}), email: true, le: new Date().toISOString(), leEmail: new Date().toISOString() } });
      }
      const html = DIF.pageDesinscription({ etat: !ok ? 'invalide' : faire ? 'fait' : 'demander', action: '/relance/stop?p=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(t), R })
        .replace('Ne plus recevoir nos e-mails d’information ?', 'Ne plus recevoir de rappel ?')
        .replace('Vous ne recevrez plus nos nouveautés et offres par e-mail. Vos devis, factures et confirmations de commande continueront d’arriver normalement.', 'Nous ne vous enverrons plus de rappel au sujet de votre sélection, ni nos offres par e-mail. Vos devis et confirmations continueront d’arriver normalement.')
        .replace('Vous ne recevrez plus nos e-mails d’information.', 'Vous ne recevrez plus de rappel ni d’offre de notre part.');
      res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(html);
    };
    app.get('/relance/stop', wrap((req, res) => pageStop(req, res, false)));
    app.post('/relance/stop', wrap((req, res) => pageStop(req, res, true)));

    /* ---------- back-office ---------- */
    const vue = async (p, R, now, bySlug) => {
      const type = SR.classer(p.lignes, bySlug), sansRel = p.statut === 'ouvert' && SR.sansRelance(type, p.evenement?.date, now);
      const x = sansRel ? null : prochaine(p, R, now);
      return {
        id: p.id, creeLe: p.creeLe, majLe: p.majLe, statut: p.statut, contact: p.contact, evenement: p.evenement, resume: p.resume, totalCents: p.totalCents,
        consentement: !!p.consentement, envois: p.envois || {}, offre: p.offre || null, clics: p.clics || 0, demandeId: p.demandeId || '', apresRelance: !!p.apresRelance,
        clientId: (await store.get('_clientemail/' + sha(p.contact?.email || '')))?.id || '',
        prochaine: x ? { etape: x.i + 1, quand: new Date(x.quand).toISOString() } : null, lien: lienReprise(p),
        type, sansRelance: sansRel ? (type === 'plateaux' ? 'Plateaux repas : pas de relance' : 'Plateaux repas pour une date trop proche : pas de relance') : '',
      };
    };
    A.get('/remarketing', wrap(async (req, res) => {
      const R = await reglages(), now = Date.now();
      const jours = [7, 30, 90, 0].includes(+req.query.jours) ? +req.query.jours : 30;
      const [l, dem, dv] = await Promise.all([tous(), store.list('demandes'), store.list('devis')]);
      l.sort((a, b) => String(b.majLe).localeCompare(String(a.majLe)));
      const paniers = [], bySlug = (await cat.get()).bySlug;
      for (const p of l) paniers.push(await vue(p, R, now, bySlug));
      res.set('Cache-Control', 'no-store').json({
        reglages: R, paniers, stats: statistiques({ paniers: l, demandes: dem.map(x => x.data).filter(Boolean), devis: dv.map(x => x.data).filter(Boolean), jours, now }),
        listes: { DELAIS, CANAUX, OFFRES, PCTS, EURS, MINS, VALIDITES }, brevo: brevo.live, creneauSms: DIF.creneauSms(new Date(now)),
        moi: { email: req.ctx.email || '', tel: String((await cat.get()).reglages.alertes?.sms || '').split(/[,;]/)[0].trim() },
      });
    }));
    A.put('/remarketing/reglages', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const R = normaliser({ ...(req.body || {}), majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
      await store.set('_remarketing/reglages', R);
      audit(req.ctx, 'réglages', '_remarketing/reglages', R.actif ? 'remarketing activé' : 'remarketing arrêté');
      res.json({ ok: true, reglages: R });
    }));
    /* aperçu d'une étape (pas encore enregistrée), sur une vraie sélection ou un exemple */
    const exemple = () => ({ id: 'pa_exemple', code: 'EXEMPLE', contact: { nom: 'Alexandra MARTIN', email: '', tel: '' }, evenement: { type: 'Anniversaire', date: new Date(Date.now() + 20 * J).toISOString().slice(0, 10) }, resume: [{ titre: 'Buffet antillais', qte: 30, unite: 'personnes', photo: '' }, { titre: 'Plateau de 20 mini bokits', qte: 2, unite: 'plateaux' }], totalCents: 74500 });
    A.post('/remarketing/apercu', sameSite, json, wrap(async (req, res) => {
      const R = normaliser({ etapes: [0, 1, 2].map(k => (+req.body?.i === k ? req.body.etape : null)) });
      const i = Math.min(2, Math.max(0, +req.body?.i | 0)), e = R.etapes[i];
      const p0 = req.body?.panier ? await store.get('paniers/' + s(req.body.panier, 40)) : null;
      const p = p0 || exemple();
      const fin = e.offre.type !== 'aucune' ? new Date(Date.now() + e.offre.jours * J).toISOString() : '';
      const m = message(e, p, { site: SITE, lien: lienReprise(p), finOffre: fin });
      const Rs = (await cat.get()).reglages;
      const t = DIF.smsFinal(m.sms, { prenom: '' });
      res.json({
        objet: m.email.objet,
        html: DIF.emailHtml({ ...m.email, prenom: '', R: Rs, site: SITE, lienDesinscription: SITE + '/relance/stop', apercu: true }).replace('Vous recevez cet e-mail car vous êtes client ou avez demandé un devis à Magnolia Traiteur.', 'Vous recevez cet e-mail car vous avez préparé une sélection sur notre site.').replace('vous ne recevrez plus nos e-mails d’information', 'nous ne vous relancerons plus'),
        sms: { texte: t.replace(DIF.STOP, DIF.STOP_AFFICHE), ...DIF.comptage(t) }, lien: lienReprise(p),
      });
    }));
    A.post('/remarketing/essai', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const R = normaliser({ etapes: [0, 1, 2].map(k => (+req.body?.i === k ? req.body.etape : null)) });
      const i = Math.min(2, Math.max(0, +req.body?.i | 0)), e = { ...R.etapes[i] };
      const email = s(req.body?.email, 160), tel = s(req.body?.tel, 30);
      if (!isEmail(email) && !DIF.mobile(tel)) return res.status(400).json({ error: 'Indiquez votre e-mail ou votre portable pour recevoir l’essai.' });
      e.canaux = isEmail(email) && DIF.mobile(tel) ? e.canaux : isEmail(email) ? 'email' : 'sms';
      const r = await envoyerEtape(exemple(), i, e, R, { essai: { email, tel } });
      res.json({ ok: true, ...r, brevo: brevo.live });
    }));
    A.post('/remarketing/:id/action', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const p = await store.get('paniers/' + s(req.params.id, 40));
      if (!p) return res.status(404).json({ error: 'Sélection introuvable.' });
      const quoi = s(req.body?.quoi, 20);
      if (quoi === 'stop') { await store.set('paniers/' + p.id, { ...p, statut: 'stop', stopLe: new Date().toISOString(), stopPar: req.ctx.name }); audit(req.ctx, 'remarketing', 'paniers/' + p.id, 'relances arrêtées'); return res.json({ ok: true }); }
      if (quoi === 'reprendre') { await store.set('paniers/' + p.id, { ...p, statut: 'ouvert', stopEmail: false, stopSms: false, majLe: p.statut === 'expire' ? new Date().toISOString() : p.majLe }); return res.json({ ok: true }); }
      if (quoi === 'effacer') { await store.delete('paniers/' + p.id); audit(req.ctx, 'remarketing', 'paniers/' + p.id, 'sélection effacée'); return res.json({ ok: true }); }
      if (quoi === 'relancer') {
        if (p.statut !== 'ouvert') return res.status(400).json({ error: 'Cette sélection n’est plus à relancer.' });
        if (SR.selectionSansRelance(p, (await cat.get()).bySlug)) return res.status(400).json({ error: 'Sélection de plateaux repas : on ne relance pas (commandes pour le jour même ou les 2 jours suivants).' });
        const R = await reglages();
        const x = prochaine({ ...p, majLe: '1970-01-01T00:00:00Z' }, R) || null;
        if (!x) return res.status(400).json({ error: 'Toutes les relances prévues sont déjà parties.' });
        const f = await envoyerEtape(p, x.i, x.etape, R, {});
        audit(req.ctx, 'remarketing', 'paniers/' + p.id, 'relance ' + (x.i + 1) + ' envoyée à la main');
        return res.json({ ok: true, etape: x.i + 1, email: f.emailAt ? 'envoyé' : f.email || '', sms: f.smsAt ? 'envoyé' : f.fini ? f.sms || '' : 'en attente du prochain créneau autorisé (8 h – 22 h, pas le dimanche)' });
      }
      res.status(400).json({ error: 'Action inconnue.' });
    }));
    void views;
  }

  return { reglages, enregistrer, converti, offreValable, reprise, tour, routes, envoyerEtape };
}

module.exports = { creerRemarketing, normaliser, message, texteOffre, nomOffre, prochaine, statistiques, dateLongue, DEFAUT, DELAIS, CANAUX, OFFRES, heureParis };
