'use strict';
/*
 * « Suivi du temps » du back-office (Jean-Luc, 2026-12-31) : comme dans Teamleader, que Stéphanie et Hermine utilisent depuis longtemps,
 * « en amélioré ». Même nom, mêmes repères : jour / semaine / mois, chronomètre, client, type de travail, gel, rapport du matin.
 * PAS de temps facturable ni de tarif horaire (Jean-Luc, 2026-12-31 : « on n'a pas besoin de facturer du temps client, elles le feront jamais »).
 * UNE seule réserve de fiches (heuresSup), celle de l'application téléphone « Heures de travail » (server/heures-sup.js) : ce qui est saisi
 * d'un côté se voit de l'autre, et le contrôle des chevauchements empêche de compter une heure deux fois.
 * Chacun voit et corrige les siennes. Seul le PROPRIÉTAIRE voit tout le monde (Jean-Luc, 2026-12-31 : « il n'y a que moi qui peux voir tous
 * les suivis du temps ») : être administrateur ne suffit pas.
 * Collections : tempsChrono/<uid> (chronomètre en marche), _temps/types, _temps/reglages, _temps/rapport.
 */
const { horairesTxt: horairesDe, duree, quoiDe, bornes } = require('./heures-sup');
const AUTO = require('./temps-auto');
/* temps du site ajouté tout seul : des moments éparpillés, on dit seulement entre quelle heure et quelle heure */
const horairesTxt = x => x.depuis === 'auto' ? `entre ${x.debut.replace(':', ' h ')} et ${x.fin.replace(':', ' h ')}` : horairesDe(x);
const TYPES = require('./temps-types');
const BILAN = require('./temps-bilan');
const MAIL = require('./temps-mail');
const { ecrireXlsx } = require('./tableur');
const { esc, isEmail } = require('./brevo');

const jourPlus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !isNaN(Date.parse(d + 'T12:00:00Z'));
const sem = d => new Date(d + 'T12:00:00Z').getUTCDay();
const dateFr = d => d.split('-').reverse().join('/');
const jourFr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/* réglages repris de l'écran Teamleader de Jean-Luc : gel après 7 jours, rapport quotidien.
   supprimerSoi = non, sa règle du 2026-11-27 (« seul le manager supprime ») */
const DEFAUT = { gel: true, gelJours: 7, kmCents: 0, rapport: true, supprimerSoi: false, siteAuto: true, heuresJour: 8, diversMax: 5, personnes: {}, ...BILAN.DEFAUT };
const AIDE_ALERTES = 'À chaque fin de semaine, la personne cochée voit un message : félicitations, ou avertissement si elle dépasse. Vous recevez un SMS à partir de la 3e semaine dépassée dans le mois, et quand le maximum du mois est dépassé.';
const borne = (v, min, max, d) => { const n = Number(String(v ?? '').replace(',', '.')); return v === '' || v == null || !Number.isFinite(n) ? d : Math.min(max, Math.max(min, n)); };
function lireReglages(b, avant = DEFAUT) {
  const o = { ...DEFAUT, ...avant, divers5: true };
  for (const k of ['gel', 'rapport', 'supprimerSoi', 'siteAuto']) if (typeof b?.[k] === 'boolean') o[k] = b[k];
  if ('gelJours' in (b || {})) o.gelJours = Math.round(borne(b.gelJours, 1, 365, o.gelJours));
  if ('kmCents' in (b || {})) o.kmCents = Math.round(borne(b.kmCents, 0, 1000, o.kmCents));
  if ('heuresJour' in (b || {})) o.heuresJour = borne(b.heuresJour, 0, 24, o.heuresJour);
  if ('diversMax' in (b || {})) o.diversMax = borne(b.diversMax, 0, 100, o.diversMax);
  if ('semMax' in (b || {})) o.semMax = borne(b.semMax, 1, 168, o.semMax);
  if ('moisMax' in (b || {})) o.moisMax = borne(b.moisMax, 1, 744, o.moisMax);
  if ('alerteTel' in (b || {})) { const t = String(b.alerteTel || '').replace(/[^\d+]/g, '').slice(0, 16); if (!t || t.replace(/\D/g, '').length >= 9) o.alerteTel = t; }
  if (b?.alertes && typeof b.alertes === 'object') o.alertes = Object.fromEntries(Object.entries(b.alertes).filter(([k, v]) => /^[\w-]{3,40}$/.test(k) && typeof v === 'boolean').slice(0, 200));
  if (b?.bilans && typeof b.bilans === 'object') o.bilans = Object.fromEntries(Object.entries(b.bilans).filter(([k, v]) => /^[\w-]{3,40}$/.test(k) && (v === '' || BILAN.METIERS.includes(v))).slice(0, 200));
  if (b?.personnes && typeof b.personnes === 'object') o.personnes = Object.fromEntries(Object.entries(b.personnes).filter(([k, v]) => /^[\w-]{3,40}$/.test(k) && v !== '' && v != null).slice(0, 200).map(([k, v]) => [k, borne(v, 0, 24, o.heuresJour)]));
  return o;
}

const fraisDe = x => (x.frais || []).reduce((s, f) => s + (f.cents || 0), 0) + Math.round((x.km || 0) * (x.kmCents || 0));

/* totaux d'une liste de fiches ; une fiche à plusieurs types partage son temps à parts égales entre eux */
function statistiques(liste, F) {
  const idx = TYPES.index(F), famille = new Map(F.flatMap(f => f.types.map(t => [t.nom, f.nom])));
  const m = { types: new Map(), familles: new Map(), personnes: new Map(), clients: new Map(), jours: new Map() };
  const plus = (map, k, min, extra = {}) => { const t = map.get(k) || { nom: k, minutes: 0, nb: 0, ...extra }; t.minutes += min; t.nb++; map.set(k, t); };
  let minutes = 0, frais = 0;
  for (const x of liste) {
    const min = x.minutes || 0;
    minutes += min; frais += fraisDe(x);
    const L = (x.taches || []).length ? x.taches : ['Sans type de travail'];
    for (const t of L) { const n = idx.get(TYPES.cleT(t)) || t, f = famille.get(n) || x.famille || 'Anciens types'; plus(m.types, n, min / L.length, { famille: f }); plus(m.familles, f, min / L.length); }
    plus(m.personnes, x.uid || x.nom, min, { nom: x.nom, uid: x.uid });
    if (x.precision) plus(m.clients, x.demandeId || TYPES.cleT(x.precision), min, { nom: x.precision, clientId: x.clientId || '', demandeId: x.demandeId || '' });
    plus(m.jours, x.date, min);
  }
  const tri = map => [...map.values()].map(t => ({ ...t, minutes: Math.round(t.minutes) })).sort((a, b) => b.minutes - a.minutes || a.nom.localeCompare(b.nom, 'fr'));
  const divers = [...m.types.values()].filter(t => /^divers\b/i.test(t.nom)).reduce((s, t) => s + t.minutes, 0);
  return { minutes, frais, nb: liste.length, jours: m.jours.size, diversPct: minutes ? Math.round(divers / minutes * 1000) / 10 : 0, types: tri(m.types), familles: tri(m.familles), personnes: tri(m.personnes), clients: tri(m.clients) };
}

/* rapport du matin : ce que chacun a noté la veille, et qui n'a rien noté alors qu'il se sert du suivi ; null = rien à dire */
function rapport({ jour, fiches, reglages, ferie = false }) {
  const J = fiches.filter(x => x.date === jour), recents = new Map();
  for (const x of fiches) if (x.date >= jourPlus(jour, -14) && x.date <= jour && !x.exterieur) recents.set(x.uid, x.nom);
  const ouvre = ![0, 6].includes(sem(jour)) && !ferie;
  const vides = ouvre ? [...recents].filter(([uid]) => !J.some(x => x.uid === uid)).map(([, nom]) => nom) : [];
  if (!J.length && !vides.length) return null;
  const P = new Map(); for (const x of J) P.set(x.uid, [...(P.get(x.uid) || []), x]);
  const personnes = [...P.values()].map(L => ({ nom: L[0].nom, minutes: L.reduce((s, x) => s + x.minutes, 0), prevu: L[0].exterieur || !ouvre ? 0 : (reglages.personnes?.[L[0].uid] ?? reglages.heuresJour) * 60, fiches: L.sort((a, b) => a.debut.localeCompare(b.debut)) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return { jour, personnes, vides, minutes: J.reduce((s, x) => s + x.minutes, 0) };
}
function rapportHtml(r, lien) {
  const p = r.personnes.map(x => `<h3 style="margin:20px 0 6px;color:#1f3b2d;font-size:16px">${esc(x.nom)} : ${duree(x.minutes)}${x.prevu ? ` <span style="font-weight:normal;color:#5d6a62">sur ${duree(x.prevu)} prévues</span>` : ''}</h3>
<ul style="margin:0;padding-left:18px">${x.fiches.map(f => `<li style="margin:3px 0">${esc(horairesTxt(f))} (${duree(f.minutes)}) : ${esc(f.quoi || 'sans type de travail')}</li>`).join('')}</ul>`).join('');
  return `<div style="font-family:Arial,sans-serif;color:#1d2a22;font-size:15px;line-height:1.5"><p>Bonjour,</p><p>Voici le suivi du temps du <b>${esc(jourFr(r.jour))}</b> : <b>${duree(r.minutes)}</b> au total.</p>${p}
${r.vides.length ? `<p style="margin-top:20px"><b>N’ont rien noté :</b> ${esc(r.vides.join(', '))}.</p>` : ''}<p style="margin-top:22px"><a href="${esc(lien)}" style="color:#1f3b2d;font-weight:bold">Ouvrir le Suivi du temps</a></p>
<p style="color:#5d6a62;font-size:13px">Pour ne plus recevoir cet e-mail : Suivi du temps › Réglages › Rapport du matin.</p></div>`;
}

function routes(A, { H, sameSite, json, wrap, audit, store, brevo, SITE = '', destinataire = '', feries = () => [], estProprio = () => false, voitOpp = async () => false, visibles = async () => null, portable = async () => '' }) {
  const gere = req => estProprio(req.ctx);
  /* « Divers » : 5 % maximum (Jean-Luc, 2026-12-31) ; l'ancien 2 % déjà enregistré suit, sauf s'il est choisi de nouveau ensuite */
  const reglages = async () => { const r = (await store.get('_temps/reglages')) || {}; return { ...DEFAUT, ...r, ...(r.diversMax === 2 && !r.divers5 ? { diversMax: 5 } : {}) }; };
  const gelee = (R, date) => !!R.gel && date < jourPlus(H.parisAuj(), -R.gelJours);
  const peutModifier = (req, R, x) => gere(req) || (x.uid === req.ctx.uid && !gelee(R, x.date));
  const peutSupprimer = (req, R, x) => gere(req) || (R.supprimerSoi && peutModifier(req, R, x));
  const feriesEntre = (du, au) => { const L = []; for (let y = +du.slice(0, 4); y <= +au.slice(0, 4) && L.length < 200; y++) L.push(...feries(y)); return L.filter(j => j >= du && j <= au); };
  const manager = (req, res, next) => gere(req) ? next() : res.status(403).json({ error: 'Réservé au responsable.' });
  const nomDe = d => d.data.name || d.data.email;
  /* temps passé sur le site, pour le seul compte du responsable (Jean-Luc, 2027-01-01 : « juste pour moi… mais pas pour les autres ») */
  const auto = AUTO.creer({ store, email: destinataire, bornes });
  const avecAuto = async (du, au, R, now) => { const T = await H.tout(); return R.siteAuto ? [...T, ...await auto.fiches(du, au, T, now)] : T; };

  /* champs en plus de l'application téléphone : client relié, frais, kilomètres (au coût du jour, gardé sur la fiche) */
  /* opportunité choisie : seulement une que la personne a le droit de voir (ou celle déjà écrite sur la fiche) */
  const oppOk = async (req, id, avant) => /^[\w-]{3,60}$/.test(String(id || '')) && (id === avant || (!!(await store.get('demandes/' + id)) && await voitOpp(req, id)));
  async function extras(req, b, R, avant) {
    const o = {};
    if (await oppOk(req, b.demandeId, avant?.demandeId)) o.demandeId = String(b.demandeId);
    if (/^[\w-]{3,60}$/.test(String(b.clientId || '')) && await store.get('clients/' + b.clientId)) o.clientId = String(b.clientId);
    const frais = (Array.isArray(b.frais) ? b.frais : []).slice(0, 10).map(f => ({ nom: String(f?.nom || '').trim().slice(0, 80) || 'Frais', cents: Math.round(borne(f?.cents, 0, 1e7, 0)) })).filter(f => f.cents > 0);
    if (frais.length) o.frais = frais;
    const km = Math.round(borne(b.km, 0, 3000, 0) * 10) / 10;
    if (km) { o.km = km; o.kmCents = avant?.km && avant.kmCents != null ? avant.kmCents : R.kmCents; }
    return o;
  }
  async function cibleDe(req, uid) {
    if (!uid || uid === req.ctx.uid) return { uid: req.ctx.uid, nom: req.ctx.name || req.ctx.email };
    if (!gere(req)) return null;
    const d = (await H.toutesPers()).find(x => x.id === uid);
    return d && !d.data.disabled ? { uid, nom: nomDe(d), exterieur: H.estExt(uid) } : null;
  }
  const filtre = async (req, q) => {
    const du = dateOk(q.du) ? q.du : H.parisAuj(), au = dateOk(q.au) && q.au >= du ? q.au : du, qui = gere(req) ? String(q.qui || '') : req.ctx.uid;
    const liste = (gere(req) ? await avecAuto(du, au, await reglages()) : await H.tout()).filter(x => x.date >= du && x.date <= au && (!qui || x.uid === qui))
      .sort((a, b) => b.date.localeCompare(a.date) || String(a.debut).localeCompare(String(b.debut)));
    return { du, au, qui, liste };
  };

  A.get('/temps', wrap(async (req, res) => {
    const [f, F, R, pers, chrono] = await Promise.all([filtre(req, req.query || {}), H.types.lire(), reglages(), H.toutesPers(), store.get('tempsChrono/' + req.ctx.uid)]);
    const g = gere(req), chronos = g ? (await store.list('tempsChrono')).filter(d => d.data?.debut && !d.data.fin && d.id !== req.ctx.uid) : [];
    const toutes = await H.tout(), depuis = jourPlus(H.parisAuj(), -120);
    const noms = new Map(pers.map(d => [d.id, nomDe(d)]));
    const personnes = pers.filter(d => (g || d.id === req.ctx.uid) && (!d.data.disabled || f.liste.some(x => x.uid === d.id)))
      .map(d => ({ uid: d.id, nom: nomDe(d), exterieur: H.estExt(d.id), inactif: !!d.data.disabled, habituels: TYPES.habituels(nomDe(d), toutes.filter(x => x.uid === d.id), F, depuis), heures: H.estExt(d.id) ? 0 : R.personnes[d.id] ?? R.heuresJour, ...(g ? { alerte: !H.estExt(d.id) && BILAN.suivi(R, d.id), bilan: H.estExt(d.id) ? '' : BILAN.bilanDe(R, d.id) } : {}) }))
      .sort((a, b) => a.exterieur - b.exterieur || String(a.nom).localeCompare(String(b.nom), 'fr'));
    const { personnes: _p, alertes: _a, alerteTel: _t, bilans: _b, siteAuto: _s, ...Rmoi } = R; /* personnes suivies et portable prévenu : responsable seulement */
    res.set('Cache-Control', 'no-store').json({ gere: g, moi: req.ctx.uid, auj: H.parisAuj(), du: f.du, au: f.au, qui: f.qui, types: F, reglages: g ? { ...R, telDefaut: await portable(), aideAlertes: AIDE_ALERTES } : Rmoi, feries: feriesEntre(f.du, f.au), personnes,
      liste: f.liste.map(x => ({ ...x, fraisCents: fraisDe(x), modifiable: x.depuis !== 'auto' && peutModifier(req, R, x), supprimable: x.depuis !== 'auto' && peutSupprimer(req, R, x) })),
      stats: statistiques(f.liste, F), chrono: chrono || null, enCours: chronos.map(d => ({ nom: noms.get(d.id) || 'Quelqu’un', debut: d.data.debut, type: d.data.type || '' })) });
  }));

  A.get('/temps/export.xlsx', wrap(async (req, res) => {
    const f = await filtre(req, req.query || {}), F = await H.types.lire(), S = statistiques(f.liste, F), h = m => Math.round(m / 60 * 100) / 100, e = c => Math.round(c) / 100;
    const L = [...f.liste].sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut));
    const x = ecrireXlsx([
      { nom: 'Détail', largeurs: [22, 12, 24, 10, 12, 44, 44, 28, 40, 12], lignes: [
        ['Personne', 'Date', 'Horaires', 'Durée', 'Heures (décimal)', 'Type de travail', 'Détail', 'Client ou événement', 'Observation', 'Frais'],
        ...L.map(r => [r.nom, dateFr(r.date), horairesTxt(r), duree(r.minutes), h(r.minutes), (r.taches || []).join(', '), Object.values(r.details || {}).join(' ; '), r.precision || '', r.observation || '', e(fraisDe(r))]),
        [], ['Total', '', '', duree(S.minutes), h(S.minutes), '', '', '', '', e(S.frais)]] },
      { nom: 'Par personne', largeurs: [30, 12, 16, 10], lignes: [['Personne', 'Durée', 'Heures (décimal)', 'Fiches'], ...S.personnes.map(t => [t.nom, duree(t.minutes), h(t.minutes), t.nb])] },
      { nom: 'Par type de travail', largeurs: [30, 48, 12, 16], lignes: [['Famille', 'Type de travail', 'Durée', 'Heures (décimal)'], ...S.types.map(t => [t.famille, t.nom, duree(t.minutes), h(t.minutes)])] },
      { nom: 'Par client', largeurs: [44, 12, 16], lignes: [['Client ou événement', 'Durée', 'Heures (décimal)'], ...S.clients.map(t => [t.nom, duree(t.minutes), h(t.minutes)])] },
    ]);
    audit(req.ctx, 'suivi du temps exporté', 'heuresSup', `du ${dateFr(f.du)} au ${dateFr(f.au)} : ${f.liste.length} fiche(s)`);
    res.set('Cache-Control', 'no-store').set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="suivi-du-temps-${f.du}-au-${f.au}.xlsx"`).send(x);
  }));

  /* une ou plusieurs fiches (« Ajouter plusieurs ») : chaque ligne est vérifiée à part, celles qui passent sont gardées */
  A.post('/temps', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, cible = await cibleDe(req, String(b.uid || ''));
    if (!cible) return res.status(403).json({ error: 'Vous ne pouvez noter que votre propre temps.' });
    const R = await reglages(), plusieurs = Array.isArray(b.lignes), out = [];
    for (const l of plusieurs ? b.lignes.slice(0, 30) : [b]) {
      const r = await H.creer(req.ctx, cible, { ...l, depuis: l.chrono ? 'chrono' : '', chrono: !!l.chrono }, await extras(req, l, R));
      out.push(r.erreur ? { error: r.erreur } : { ok: true, ...r });
    }
    if (plusieurs) return res.json({ ok: out.every(x => x.ok), resultats: out });
    if (out[0].error) return res.status(400).json({ error: out[0].error });
    res.json(out[0]);
  }));

  A.patch('/temps/:id', sameSite, json, wrap(async (req, res) => {
    const x = await store.get('heuresSup/' + req.params.id), R = await reglages();
    if (!x || (!gere(req) && x.uid !== req.ctx.uid)) return res.status(404).json({ error: 'Fiche introuvable.' });
    if (!peutModifier(req, R, x)) return res.status(403).json({ error: `Cette fiche a plus de ${R.gelJours} jours : elle est gelée. Demandez au responsable de la corriger.` });
    const b = req.body || {}, p = await H.preparer({ uid: x.uid, nom: x.nom, exterieur: x.exterieur }, b, req.params.id, x.taches);
    if (p.erreur) return res.status(400).json({ error: p.erreur });
    if (!gere(req) && gelee(R, p.fiche.date)) return res.status(400).json({ error: `On ne peut pas déplacer une fiche à plus de ${R.gelJours} jours en arrière.` });
    const y = { ...p.fiche, ...await extras(req, b, R, x), createdAt: x.createdAt, par: x.par, ...(x.depuis ? { depuis: x.depuis } : {}), modifieLe: new Date().toISOString(), modifiePar: req.ctx.name || req.ctx.email };
    await store.set('heuresSup/' + req.params.id, y);
    audit(req.ctx, 'suivi du temps modifié', 'heuresSup/' + req.params.id, `${x.nom} : ${dateFr(x.date)} ${horairesTxt(x)} (${duree(x.minutes)}) → ${dateFr(y.date)} ${horairesTxt(y)} (${duree(y.minutes)})`);
    res.json({ ok: true, id: req.params.id, ...y });
  }));

  A.delete('/temps/:id', sameSite, wrap(async (req, res) => {
    const x = await store.get('heuresSup/' + req.params.id), R = await reglages();
    if (!x || (!gere(req) && x.uid !== req.ctx.uid)) return res.status(404).json({ error: 'Fiche introuvable.' });
    if (!peutSupprimer(req, R, x)) return res.status(403).json({ error: 'Seul le responsable peut supprimer cette fiche.' });
    await store.delete('heuresSup/' + req.params.id);
    audit(req.ctx, 'suivi du temps supprimé', 'heuresSup/' + req.params.id, `${x.nom} : ${dateFr(x.date)} ${horairesTxt(x)} (${duree(x.minutes)}) · ${x.quoi || ''}`);
    res.json({ ok: true });
  }));

  /* « Dire mon temps » : la phrase remplit la fenêtre, ouverte à toute l'équipe (rien n'est enregistré) */
  A.post('/temps/dictee', sameSite, json, wrap(H.dictee));

  /* opportunités à choisir (Jean-Luc, 2026-12-31 : « choisir l'opportunité sur laquelle elles vont travailler ») : celles que la personne a le
     droit de voir ; sans recherche, les dernières de ses fiches, puis les siennes, puis les plus récentes */
  A.get('/temps/opps', wrap(async (req, res) => {
    const mots = TYPES.cleT(String(req.query?.q || '').slice(0, 80)).split(' ').filter(Boolean), vis = await visibles(req), moi = TYPES.cleT(req.ctx.name);
    let D = (await store.list('demandes')).map(x => ({ ...x.data, id: x.data?.id || x.id })).filter(d => d.type !== 'contact' && !d.supprime && !d.archive && (!vis || vis.demandes.has(d.id)));
    const soc = d => String(d.contact?.societe || d.societe || ''), jour = d => dateOk(d.evenement?.date) ? dateFr(d.evenement.date) : '';
    if (mots.length) D = D.filter(d => { const k = TYPES.cleT([d.contact?.nom, soc(d), d.ref, d.numero, d.evenement?.type, d.evenement?.ville, d.evenement?.lieu, jour(d)].join(' ')); return mots.every(m => k.includes(m)); });
    else D = D.filter(d => !['refuse', 'annule', 'termine'].includes(d.statut));
    const rang = new Map(); if (!mots.length) (await H.tout()).filter(x => x.uid === req.ctx.uid && x.demandeId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).forEach(x => { if (!rang.has(x.demandeId)) rang.set(x.demandeId, rang.size); });
    const sien = d => { const c = d.commercial?.nom || d.commercial; return !!moi && TYPES.cleT(c) === moi; };
    D.sort((a, b) => (rang.get(a.id) ?? 1e6) - (rang.get(b.id) ?? 1e6) || sien(b) - sien(a) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.set('Cache-Control', 'no-store').json({ opps: D.slice(0, 8).map(d => ({ id: d.id, clientId: d.clientId || '', nom: d.contact?.nom || soc(d) || 'Sans nom', detail: [d.contact?.nom ? soc(d) : '', d.evenement?.type, jour(d), d.evenement?.ville || d.evenement?.lieu].filter(x => x && typeof x === 'string').join(' · ') })) });
  }));

  /* chronomètre : une seule marche par personne ; l'arrêter ouvre la fiche à vérifier, il n'est effacé qu'à l'enregistrement */
  A.get('/temps/chrono', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ chrono: await store.get('tempsChrono/' + req.ctx.uid) || null })));
  A.post('/temps/chrono', sameSite, json, wrap(async (req, res) => {
    const cle = 'tempsChrono/' + req.ctx.uid, b = req.body || {};
    if (b.annuler || b.arreter || b.reprendre) return res.json(await H.chronoGeste(req.ctx.uid, b));
    const s = (v, n) => String(v || '').trim().slice(0, n);
    const avant = await store.get(cle), sur = { type: s(b.type, 60), precision: s(b.precision, 300), clientId: s(b.clientId, 60), demandeId: await oppOk(req, b.demandeId, avant?.demandeId) ? String(b.demandeId) : '' };
    const c = avant ? (b.modifier ? { ...avant, ...sur } : avant) : { debut: new Date().toISOString(), ...sur };
    await store.set(cle, c);
    res.json({ ok: true, chrono: c });
  }));

  /* bilan de la semaine par e-mail, avec camembert ; aperçu réservé au responsable */
  const mail = MAIL.creer({ store, brevo, H, reglages, SITE, destinataire });
  A.get('/temps/bilan-mail/:uid', manager, wrap(async (req, res) => {
    const d = (await H.toutesPers()).find(x => x.id === req.params.uid); if (!d || H.estExt(d.id)) return res.status(404).json({ error: 'Personne introuvable.' });
    const m = await mail.apercu(d.id, d.data.prenom || d.data.name);
    res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(m.sujet)}</title><body style="margin:0;background:#f6f1e6">${SITE ? m.html.replace(SITE + '/camembert/', '/camembert/') : m.html}</body></html>`);
  }));
  /* bilan de la semaine et du mois : chacun ne lit que le sien */
  A.get('/temps/bilan', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ messages: await H.bilan.aMontrer(req.ctx.uid, req.ctx.name) })));
  A.post('/temps/bilan', sameSite, json, wrap(async (req, res) => { await H.bilan.vu(req.ctx.uid, req.ctx.name, String(req.body?.cle || '')); res.json({ ok: true }); }));

  A.put('/temps/reglages', sameSite, json, manager, wrap(async (req, res) => {
    const R = lireReglages(req.body, await reglages());
    await store.set('_temps/reglages', R);
    audit(req.ctx, 'réglages du suivi du temps', '_temps/reglages', `gel ${R.gel ? R.gelJours + ' j' : 'non'}, rapport du matin ${R.rapport ? 'oui' : 'non'}`);
    res.json({ ok: true, reglages: R });
  }));

  /* liste des types : un nom corrigé (`ancien`) est corrigé aussi sur les fiches déjà faites ; un type retiré reste écrit sur les siennes */
  A.put('/temps/types', sameSite, json, manager, wrap(async (req, res) => {
    const n = TYPES.nettoyer(req.body?.familles);
    if (n.erreur) return res.status(400).json({ error: n.erreur });
    const avant = new Set((await H.types.lire()).flatMap(f => f.types.map(t => t.nom)));
    const renom = new Map();
    for (const t of (req.body.familles || []).flatMap(f => f?.types || [])) { const a = String(t?.ancien || ''), nv = TYPES.nomTache(t?.nom); if (a && nv && a !== nv && avant.has(a)) renom.set(a, nv); }
    await H.types.enregistrer(n.familles, req.ctx.name || req.ctx.email);
    let corrigees = 0;
    if (renom.size) for (const x of await H.tout()) {
      if (!(x.taches || []).some(t => renom.has(t))) continue;
      const { id, ...d } = x, taches = [...new Set(x.taches.map(t => renom.get(t) || t))];
      const details = Object.fromEntries(Object.entries(x.details || {}).map(([k, v]) => [renom.get(k) || k, v]));
      await store.set('heuresSup/' + id, { ...d, taches, ...(Object.keys(details).length ? { details } : {}), quoi: quoiDe(taches, x.precision, details) });
      corrigees++;
    }
    audit(req.ctx, 'types de travail modifiés', '_temps/types', [...renom].map(([a, b]) => `${a} → ${b}`).join(', ') || `${n.familles.length} familles`);
    res.json({ ok: true, types: await H.types.lire(), corrigees });
  }));

  /* chaque matin dès 7 h 30 : e-mail à l'administrateur sur la veille, une seule fois (réglage « Rapport du matin ») */
  async function tour(now = new Date()) {
    const auj = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }), h = now.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
    if (h < '07:30' || h > '12:00' || !isEmail(destinataire)) return null;
    const R = await reglages();
    if (!R.rapport || (await store.get('_temps/rapport'))?.jour === auj) return null;
    await store.set('_temps/rapport', { jour: auj, at: now.toISOString() }); /* noté AVANT : jamais envoyé deux fois */
    const jour = jourPlus(auj, -1), r = rapport({ jour, fiches: await avecAuto(jour, jour, R, +now), reglages: R, ferie: feries(+jour.slice(0, 4)).includes(jour) });
    if (!r) return null;
    const html = rapportHtml(r, SITE + '/admin#/temps');
    await brevo.sendEmail({ equipe: true, to: destinataire, subject: `⏱ Suivi du temps du ${jourFr(jour)} : ${duree(r.minutes)}`, html, text: html.replace(/<li[^>]*>/g, '- ').replace(/<\/(p|h3|li)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&#39;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), tags: ['suivi-temps'] });
    return r;
  }
  return { tour, alertes: H.bilan.sms, mails: mail.tour };
}

module.exports = { routes, statistiques, rapport, rapportHtml, lireReglages, DEFAUT };
