'use strict';
/* Photo prestation (Jean-Luc, 2026-12-07)
   Pendant une prestation (bateau, péniche, salle…), une personne désignée (régisseur, serveur, intervenant extérieur sans compte)
   reçoit un SMS avec le lien d'une mini-application téléphone : 10 photos à faire, envoyées une par une PENDANT l'événement.
   Chaque photo arrive aussitôt dans le back-office (Prépa de commande › l'événement › cadre « 📸 Photo prestation ») et sur le
   portable de Jean-Luc (SMS avec le lien de la galerie). Prime de 15 € si les 9 photos de l'événement sont faites ET envoyées au fur et à mesure,
   + bonus de 5 € pour la photo bonus (20 € en tout, Jean-Luc 2026-12-07).
   2026-12-11 (Jean-Luc) : « les clients n'aiment pas être pris en photo » : liste recentrée sur le buffet (2 avant, 2 pendant la mise en place,
   2 après = buffet terminé, 2 au choix, 1 ambiance avec les invités) ; le bonus = toute l'équipe en tablier devant le buffet, AVANT l'arrivée des invités.
   Les reportages qui avaient déjà des photos gardent l'ancienne liste (modele: 1, posé une fois au démarrage).
   Rangé dans la collection `photoPresta/<id du devis>` ; les photos vont dans les médias (/media/pp-…jpg), visibles aussi dans la Médiathèque. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { esc, nomPropre, slugify } = require('./util');
const { normTel } = require('./import-clients');

const PRIME_CENTS = 1500; /* les 8 photos de l'événement (9 dans les anciennes listes) */
const BONUS_CENTS = 500; /* + la photo bonus (Jean-Luc, 2026-12-07) : 20 € en tout ; depuis le 2026-12-11 : l'équipe devant le buffet */
const RETARD_MAX = 30; /* minutes : une photo doit arriver au plus 30 min après avoir été prise */
const ECART_MIN = 90; /* minutes : entre la 1re et la dernière photo (ou la moitié de l'événement si elle est plus courte) */
const MAX_RAPPELS = 5;

/* ANCIENNE liste (jusqu'au 2026-12-10), gardée pour les reportages déjà faits : les 10 photos, dans l'ordre de l'événement : les 7 demandées par Jean-Luc (buffet, groupe, soirée, organisateur, 2 originales, fin)
   + 3 qui complètent logiquement (détail gourmand, le lieu, l'équipe en service) */
const PHOTOS_V1 = [
  { cle: 'buffet', titre: 'Le buffet dressé', conseil: 'Avant l’arrivée des invités : tout le buffet, bien rangé, de face, sans personne devant.' },
  { cle: 'detail', titre: 'Un détail gourmand', conseil: 'Gros plan sur quelques pièces ou un plat : on doit avoir envie de goûter.' },
  { cle: 'lieu', titre: 'Le lieu', conseil: 'La salle, la péniche ou le bateau avec la déco en place, ou la vue (la Seine, la tour Eiffel…).' },
  { cle: 'equipe', titre: 'L’équipe Magnolia en service', conseil: 'Un serveur, le chef ou le barman en action, souriant, en tenue.' },
  { cle: 'soiree', titre: 'L’événement', conseil: 'Les invités qui se servent, trinquent, discutent : de l’ambiance, des sourires.' },
  { cle: 'groupe', titre: 'La photo de groupe', conseil: 'Tous les invités ou une belle tablée : demandez-leur de se regrouper et de sourire.' },
  { cle: 'originale1', titre: 'Photo originale n° 1', conseil: 'Une idée à vous : vue insolite, coucher de soleil, reflet sur l’eau, verres qui trinquent…' },
  { cle: 'originale2', titre: 'Photo originale n° 2', conseil: 'Une autre idée, différente de la première.' },
  { cle: 'fin', titre: 'La fin de l’événement', conseil: 'La piste de danse, le dernier verre, l’ambiance de la fin (pas le rangement).' },
  /* bonus de 5 € (Jean-Luc, 2026-12-07) : la personne qui a organisé l'événement, qu'on pourra citer ou à qui on demandera son avis ; toujours en dernier */
  /* 2026-12-08 (Jean-Luc) : SELFIE de la personne avec l'organisateur·rice ou la personne qui fête l'événement ; LE PLUS IMPORTANT = le tablier avec le logo Magnolia bien visible */
  { cle: 'organisateur', titre: 'Selfie avec l’organisateur ou l’organisatrice', bonus: true, conseil: 'Un selfie de vous avec le ou la responsable de l’événement (ou la personne qui fête son événement), avec son accord. LE PLUS IMPORTANT : on doit bien voir votre TABLIER avec le LOGO MAGNOLIA. Pose libre : pouce levé, sourire, trinquer… C’est cette personne qu’on citera et à qui on demandera son avis : profitez-en pour lui demander si tout lui plaît.' },
];
/* NOUVELLE liste (Jean-Luc, 2026-12-11) : axée sur le buffet ; « les clients n'aiment pas être pris en photo »
   2 avant (à l'arrivée), 2 pendant (la mise en place), 2 après (le buffet terminé), puis le bonus (l'équipe devant le buffet,
   à faire AVANT l'arrivée des invités : après c'est trop tard), 2 au choix, 1 ambiance avec les invités.
   Sens (Jean-Luc, 2026-12-11) : toutes en PORTRAIT, sauf les 2 du buffet terminé en PAYSAGE (bandeaux du blog). */
const PHOTOS_V2 = [
  { cle: 'avant1', sens: 'portrait', titre: 'Avant n° 1 : à votre arrivée', moment: 'avant', conseil: 'Dès que vous arrivez, avant de préparer : la salle ou l’emplacement du buffet, encore vide.' },
  { cle: 'avant2', sens: 'portrait', titre: 'Avant n° 2', moment: 'avant', conseil: 'Une 2e photo avant la préparation : un autre angle de la salle, les tables nues, le matériel qui arrive.' },
  { cle: 'pendant1', sens: 'portrait', titre: 'Pendant n° 1 : la mise en place', moment: 'pendant', conseil: 'L’équipe qui installe le buffet : nappes, présentoirs, plats qu’on dispose.' },
  { cle: 'pendant2', sens: 'portrait', titre: 'Pendant n° 2', moment: 'pendant', conseil: 'Une autre photo de la mise en place, un peu plus tard ou à un autre bout du buffet.' },
  { cle: 'apres1', sens: 'paysage', titre: 'Après n° 1 : le buffet terminé', moment: 'après', conseil: 'Tout le buffet (ou le cocktail) prêt, en entier, de face, bien rangé, sans personne devant. Téléphone À L’HORIZONTALE : elle servira de bandeau sur le blog.' },
  { cle: 'apres2', sens: 'paysage', titre: 'Après n° 2', moment: 'après', conseil: 'Le buffet (ou le cocktail) terminé sous un autre angle, ou en enfilade. Téléphone À L’HORIZONTALE : elle servira de bandeau sur le blog.' },
  { cle: 'staff', sens: 'portrait', titre: 'Toute l’équipe devant le buffet', bonus: true, avantInvites: true, conseil: '⏰ À FAIRE AVANT L’ARRIVÉE DES INVITÉS (après, c’est trop tard) : tout le staff présent, en TABLIER avec le LOGO MAGNOLIA bien visible, debout devant le buffet terminé. Sourire !' },
  { cle: 'choix1', sens: 'portrait', titre: 'Photo au choix n° 1', moment: 'au choix', conseil: 'Ce qui vous plaît : un détail gourmand, la décoration, la vue, les verres… Pas de gros plan sur les invités.' },
  { cle: 'choix2', sens: 'portrait', titre: 'Photo au choix n° 2', moment: 'au choix', conseil: 'Une autre idée, différente de la première.' },
  { cle: 'ambiance', sens: 'portrait', titre: 'L’ambiance avec les invités', moment: 'pendant la réception', conseil: 'Les invités qui se servent ou trinquent, de loin ou de dos : les clients n’aiment pas être pris en photo de près.' },
];
/* liste du 2026-12-14 (Jean-Luc) : 2 avant, 2 pendant, UNE seule du buffet terminé (paysage, bandeau du blog), le bonus de l'équipe en tablier
   AVANT l'arrivée des invités, 1 au choix, 2 d'ambiance avec les invités de loin ou de dos : 8 photos (prime 15 €) + le bonus (5 €).
   Les reportages qui avaient déjà des photos gardent leur liste (modele: 2 = liste du 2026-12-11, modele: 1 = la toute première). */
const PHOTOS = [
  { cle: 'avant1', sens: 'portrait', titre: 'Avant n° 1 : à votre arrivée', moment: 'avant', conseil: 'Dès que vous arrivez, avant de préparer : la salle ou l’emplacement du buffet, encore vide.' },
  { cle: 'avant2', sens: 'portrait', titre: 'Avant n° 2', moment: 'avant', conseil: 'Une 2e photo avant la préparation : un autre angle de la salle, les tables nues, le matériel qui arrive.' },
  { cle: 'pendant1', sens: 'portrait', titre: 'Pendant n° 1 : la mise en place', moment: 'pendant', conseil: 'L’équipe qui installe le buffet : nappes, présentoirs, plats qu’on dispose.' },
  { cle: 'pendant2', sens: 'portrait', titre: 'Pendant n° 2', moment: 'pendant', conseil: 'Une autre photo de la mise en place, un peu plus tard ou à un autre bout du buffet.' },
  { cle: 'apres1', sens: 'paysage', titre: 'Le buffet terminé', moment: 'après', conseil: 'Tout le buffet (ou le cocktail) prêt, en entier, de face, bien rangé, sans personne devant. Téléphone À L’HORIZONTALE : elle servira de bandeau sur le blog.' },
  { cle: 'staff', sens: 'portrait', titre: 'Toute l’équipe devant le buffet', bonus: true, avantInvites: true, conseil: '⏰ À FAIRE AVANT L’ARRIVÉE DES INVITÉS (après, c’est trop tard) : tout le staff présent, en TABLIER avec le LOGO MAGNOLIA bien visible, debout devant le buffet terminé. Sourire !' },
  { cle: 'choix1', sens: 'portrait', titre: 'Photo au choix', moment: 'au choix', conseil: 'Ce qui vous plaît : un détail gourmand, la décoration, la vue, les verres… Pas de gros plan sur les invités.' },
  { cle: 'ambiance', sens: 'portrait', titre: 'Ambiance n° 1 : les invités', moment: 'pendant la réception', conseil: 'Les invités qui se servent ou trinquent, de loin ou de dos : les clients n’aiment pas être pris en photo de près.' },
  { cle: 'ambiance2', sens: 'portrait', titre: 'Ambiance n° 2', moment: 'pendant la réception', conseil: 'Une autre photo d’ambiance, plus tard dans la réception, toujours de loin ou de dos.' },
];
/* liste du reportage : l'ancienne pour ceux qui avaient déjà des photos le 2026-12-11 (modele: 1), sinon la nouvelle */
const listeDe = rec => (rec?.modele === 1 ? PHOTOS_V1 : rec?.modele === 2 ? PHOTOS_V2 : PHOTOS);
const nbDe = rec => listeDe(rec).filter(p => !p.bonus).length; /* 8 (liste actuelle) ou 9 (anciennes listes) */
const clesDe = rec => listeDe(rec).map(p => p.cle);
const baseDe = rec => listeDe(rec).filter(p => !p.bonus).map(p => p.cle);
const bonusDe = rec => listeDe(rec).find(p => p.bonus).cle;
const CLES = PHOTOS.map(p => p.cle);
const BASE = PHOTOS.filter(p => !p.bonus).map(p => p.cle);
const NB = BASE.length; /* 8 dans la liste actuelle (2026-12-14) */
const titreDe = (cle, rec) => (listeDe(rec).find(p => p.cle === cle) || [...PHOTOS, ...PHOTOS_V2, ...PHOTOS_V1].find(p => p.cle === cle))?.titre || cle;
/* l'IA a jugé que la photo ne correspond pas à ce qui était demandé (Jean-Luc, 2026-12-08), et personne ne l'a acceptée à la main */
const horsSujet = f => !!(f?.src && f.verif && f.verif.ok === false && !f.verif.force);
const valide = f => !!f?.src && !horsSujet(f);

/* heure tapée dans les Horaires du bon (« 19 h 30 », « 19 h », « 19:30 ») → minutes ; null si vide */
function minutesHeure(v) {
  const m = /^\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?\s*$/i.exec(String(v || ''));
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return null;
  return +m[1] * 60 + +(m[2] || 0);
}
/* début et fin de l'événement, en minutes depuis minuit du jour de l'événement ; par défaut 19 h → minuit */
function horairesSoiree(bon = {}) {
  const h = bon.horaires || {};
  const debut = minutesHeure(h.debut) ?? minutesHeure(h.livraison) ?? 19 * 60;
  let fin = minutesHeure(h.fin);
  if (fin == null) fin = debut + 5 * 60; else if (fin <= debut) fin += 24 * 60;
  return { debut, fin, connus: minutesHeure(h.debut) != null && minutesHeure(h.fin) != null };
}
/* minutes écoulées depuis minuit (heure de Paris) du jour `date` (AAAA-MM-JJ) */
function minutesDepuis(date, quand = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(quand)).map(x => [x.type, x.value]));
  const jours = Math.round((Date.parse(`${p.year}-${p.month}-${p.day}T12:00:00Z`) - Date.parse(date + 'T12:00:00Z')) / 864e5);
  return jours * 1440 + +p.hour * 60 + +p.minute;
}
const hParis = iso => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ');
const dureeTxt = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : '') : r + ' min'; };

/* bilan de la prime : toutes les photos de la liste (8 + bonus depuis le 2026-12-14), aucune envoyée plus de 30 min après la prise, et étalées sur l'événement.
   La décision du manager (« accordée » / « refusée ») passe avant le calcul. */
function bilan(rec = {}, bon = {}, now = Date.now()) {
  const ph = rec.photos || {}, NB = nbDe(rec);
  const retardDe = k => Math.max(0, (Date.parse(ph[k].recuLe) - Date.parse(ph[k].prisLe || ph[k].recuLe)) / 6e4);
  const faites = baseDe(rec).filter(k => valide(ph[k]));
  const refusees = clesDe(rec).filter(k => horsSujet(ph[k]));
  const liste = faites.map(k => ({ cle: k, ...ph[k], retard: retardDe(k) }));
  const retards = liste.filter(x => x.retard > RETARD_MAX);
  const t = liste.map(x => Date.parse(x.prisLe || x.recuLe)).filter(Boolean).sort((a, b) => a - b);
  const ecart = t.length > 1 ? (t[t.length - 1] - t[0]) / 6e4 : 0;
  const h = horairesSoiree(bon);
  const requis = Math.min(ECART_MIN, Math.round((h.fin - h.debut) / 2));
  const raisons = [];
  if (faites.length < NB) raisons.push(`il manque ${NB - faites.length} photo${NB - faites.length > 1 ? 's' : ''} sur ${NB}`);
  if (refusees.length) raisons.push(`${refusees.length} photo${refusees.length > 1 ? 's ne correspondent' : ' ne correspond'} pas à ce qui était demandé (${refusees.map(k => titreDe(k, rec)).join(', ')})`);
  if (retards.length) raisons.push(`${retards.length} photo${retards.length > 1 ? 's' : ''} envoyée${retards.length > 1 ? 's' : ''} plus de ${RETARD_MAX} min après avoir été prise${retards.length > 1 ? 's' : ''} (${retards.map(x => titreDe(x.cle, rec)).join(', ')})`);
  if (faites.length >= 2 && ecart < requis) raisons.push(`photos toutes prises en ${dureeTxt(ecart)} : il faut au moins ${dureeTxt(requis)} entre la première et la dernière`);
  const calcul = faites.length === NB && !retards.length && ecart >= requis;
  /* bonus (l'organisateur·rice jusqu'au 2026-12-10, puis l'équipe devant le buffet), envoyé lui aussi moins de 30 min après avoir été pris */
  const kb = bonusDe(rec), bonusPhoto = valide(ph[kb]), bonusRetard = bonusPhoto && retardDe(kb) > RETARD_MAX;
  const decision = rec.prime?.decision || '';
  const acquise = decision === 'accordee' ? true : decision === 'refusee' ? false : calcul;
  /* événement fini (2 h après la fin prévue, ou lien coupé) : un bilan non acquis devient définitif */
  const date = rec.date || bon.evenement?.date || '';
  const finie = !!rec.coupe || (date ? minutesDepuis(date, now) > h.fin + 120 : false);
  const etat = acquise ? 'acquise' : decision === 'refusee' || finie ? 'non' : 'encours';
  const bonus = decision !== 'refusee' && bonusPhoto && !bonusRetard;
  const montantCents = (acquise ? PRIME_CENTS : 0) + (bonus ? BONUS_CENTS : 0);
  return { faites: faites.length, total: NB, recues: clesDe(rec).filter(k => ph[k]?.src).length, retards: retards.length, ecartMin: Math.round(ecart), requisMin: requis, calcul, decision, acquise, etat, raisons, refusees, bonus, bonusPhoto, bonusRetard, montantCents, primeCents: PRIME_CENTS, bonusCents: BONUS_CENTS, payee: !!rec.prime?.payee && montantCents > 0, payeeLe: rec.prime?.payeeLe || '' };
}
const primeTexte = b => (b.acquise ? `Prime de 15 € acquise${b.bonus ? ' + bonus de 5 € = 20 €' : ''}` : b.etat === 'encours' ? `En cours : ${b.faites}/${b.total} photos${b.bonus ? ' + bonus' : ''}` : `Prime de 15 € non acquise${b.raisons.length ? ' : ' + b.raisons.join(' ; ') : ''}${b.bonus ? ' · bonus de 5 € acquis' : ''}`);

/* prochaine photo conseillée : la première de la liste qui manque */
const prochaine = rec => listeDe(rec).find(p => !valide(rec.photos?.[p.cle])) || null;

/* rappel SMS à envoyer maintenant (ou null). Vérifié toutes les 5 minutes.
   - jour J, 10 h : si le lien a été envoyé un autre jour
   - 30 min avant le début (l'arrivée des invités) : la photo de l'équipe devant le buffet et le buffet terminé, MAINTENANT (Jean-Luc, 2026-12-11)
   - pendant l'événement : si rien n'est arrivé depuis 60 min (au plus toutes les 70 min)
   - 30 min avant la fin : les photos qui manquent */
function rappelDu(rec = {}, bon = {}, now = Date.now()) {
  const NB = nbDe(rec);
  const date = rec.date || bon.evenement?.date;
  if (!rec.token || rec.coupe || rec.sansSms || !date || !rec.personne?.tel) return null; /* personne enregistrée sans SMS : pas de rappel */
  const B = bilan(rec, bon, now);
  if (B.faites >= NB && B.bonusPhoto) return null;
  const faits = rec.rappels || [];
  if (faits.length >= MAX_RAPPELS) return null;
  const n = minutesDepuis(date, now), h = horairesSoiree(bon);
  const deja = type => faits.some(r => r.type === type);
  const dernierRappel = Math.max(0, ...faits.map(r => Date.parse(r.at) || 0));
  const derniere = Math.max(Date.parse(rec.envoyeLe) || 0, ...Object.values(rec.photos || {}).map(p => Date.parse(p.recuLe) || 0));
  const prenom = String(rec.personne.nom || '').split(' ')[0];
  const reste = NB - B.faites, suiv = prochaine(rec);
  const lien = rec.lien || '';
  const ph = rec.photos || {}, v1 = rec.modele === 1;
  if (n >= 600 && n < h.debut - 30 && !deja('jourJ') && minutesDepuis(date, rec.envoyeLe) < 0)
    return { type: 'jourJ', texte: `Magnolia Traiteur : bonjour ${prenom}, c'est aujourd'hui ! Faites les ${NB} photos au fil de la prestation (avant, pendant la mise en place, buffet terminé) et envoyez-les au fur et à mesure : prime de 15 €. Bonus de 5 € : toute l'équipe en tablier devant le buffet, AVANT l'arrivée des invités : ${lien}` };
  if (!v1 && n >= h.debut - 30 && n < h.debut + 15 && !deja('debut') && !(valide(ph.staff) && valide(ph.apres1)))
    return { type: 'debut', texte: `Magnolia Traiteur : ${prenom}, les invités arrivent dans 30 min ! C'est MAINTENANT : ${rec.modele === 2 ? 'les 2 photos' : 'la photo'} du buffet terminé, téléphone à l'horizontale${valide(ph.staff) ? '' : ' et la photo de toute l\'équipe en tablier devant le buffet (bonus de 5 €, après ce sera trop tard)'}. Envoyez-les tout de suite : ${lien}` };
  if (v1 && n >= h.debut - 15 && n < h.debut + 30 && !deja('debut') && !ph.buffet?.src)
    return { type: 'debut', texte: `Magnolia Traiteur : ${prenom}, c'est parti dans 15 min ! 1re photo : le buffet dressé, avant l'arrivée des invités. Envoyez-la tout de suite : ${lien}` };
  if (n >= h.fin - 30 && n < h.fin + 30 && !deja('fin') && reste > 0)
    return { type: 'fin', texte: `Magnolia Traiteur : ${prenom}, l'événement se termine dans 30 min. Il reste ${reste} photo${reste > 1 ? 's' : ''} à envoyer. Envoyez-les maintenant pour la prime de 15 € : ${lien}` };
  if (n >= h.debut + 45 && n < h.fin - 30 && now - derniere >= 60 * 6e4 && now - dernierRappel >= 70 * 6e4)
    return { type: 'milieu', texte: `Magnolia Traiteur : ${prenom}, vous en êtes à ${B.faites}/${NB} photos. Prochaine conseillée : ${suiv ? suiv.titre.replace(/’/g, "'") : 'une photo au choix'}. Envoyez-la dès qu'elle est prise : ${lien}` };
  return null;
}

/* qui / où, posé sur chaque photo reçue (Jean-Luc, 2026-12-07 : « on saura quelle photo récupérer » pour le blog ou la demande d'avis) :
   nom du client du bon, lieu (marqué « notre lieu » si c'est un de nos lieux à privatiser), adresse, code postal et ville, date */
const sansAcc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function infosPrestation(bon = {}, nosLieux = []) {
  const e = bon.evenement || {}, c = bon.client || {};
  const lieuTxt = String(e.lieu || '').trim(), k = sansAcc(lieuTxt);
  const notre = k ? nosLieux.find(n => { const x = sansAcc(n); return x && (k.includes(x) || x.includes(k)); }) : null;
  const date = /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : '';
  const i = { client: String(c.nom || '').trim(), societe: String(c.societe || '').trim(), lieu: notre || lieuTxt, notreLieu: !!notre, adresse: String(e.adresse || '').trim(), cp: String(e.cp || '').trim(), ville: String(e.ville || '').trim(), date };
  const cpVille = [i.cp, i.ville].filter(Boolean).join(' ');
  const dateFr = date ? new Date(date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
  i.texte = [i.client + (i.societe && i.societe !== i.client ? ' (' + i.societe + ')' : ''), i.lieu ? i.lieu + (i.notreLieu ? ' (notre lieu)' : '') : '', [i.adresse, cpVille].filter(Boolean).join(', '), dateFr].filter(Boolean).join(' · ');
  return i;
}
const nomFichierPhoto = (i, cle, rnd, ext) => 'pp-' + [i.client, i.cp, i.ville, i.notreLieu ? i.lieu : '', cle].map(x => slugify(x || '').slice(0, 30)).filter(x => x && x !== 'sans-titre').join('-').slice(0, 110) + '-' + rnd + '.' + ext;

/* ---------- vérification par l'IA (Jean-Luc, 2026-12-08 : « si la photo ne correspond pas à ce qu'on a demandé… ») ----------
   Claude regarde la photo (aperçu 800 px fait par le téléphone) et dit si elle montre ce qui était demandé.
   Tolérant : « non » seulement si c'est clairement autre chose (photo noire, floue au point d'être inutilisable, capture d'écran, sujet sans rapport). */
const ATTENDU = {
  /* nouvelle liste (2026-12-11) */
  avant1: 'le lieu ou l’emplacement du buffet AVANT l’installation : salle, tables vides ou nues, arrivée de l’équipe ou du matériel',
  avant2: 'le lieu ou l’emplacement du buffet AVANT l’installation : salle, tables vides ou nues, arrivée de l’équipe ou du matériel',
  pendant1: 'la mise en place du buffet en cours : nappes, plats, présentoirs qu’on installe, personnel qui dispose les plats (un buffet presque fini convient aussi)',
  pendant2: 'la mise en place du buffet en cours : nappes, plats, présentoirs qu’on installe, personnel qui dispose les plats (un buffet presque fini convient aussi)',
  apres1: 'le buffet terminé et prêt (tables garnies de plats, plateaux, pièces cocktail ou desserts), vu en entier ou en grande partie',
  apres2: 'le buffet terminé : vu sous un autre angle, ou un gros plan sur des plats ou des pièces cocktail',
  ambiance2: 'l’ambiance de la réception avec des invités : des invités qui se servent au buffet, trinquent ou discutent (de loin ou de dos convient très bien)',
  staff: 'plusieurs membres du personnel (au moins deux) qui posent ensemble devant ou derrière le buffet, en TABLIER ; le logo Magnolia (« MT » / « Magnolia ») doit être visible sur au moins un tablier. Pas besoin d’invités. Une photo sans personnel en tablier, ou d’une seule personne, ne convient pas',
  choix1: 'une photo libre de la prestation (buffet, détail gourmand, décoration, lieu, vue, verres) : tout ce qui se rapporte à la réception convient',
  choix2: 'une photo libre de la prestation (buffet, détail gourmand, décoration, lieu, vue, verres) : tout ce qui se rapporte à la réception convient',
  ambiance: 'l’ambiance de la réception avec des invités : des invités qui se servent au buffet, trinquent ou discutent (de loin ou de dos convient très bien)',
  /* ancienne liste */
  buffet: 'un buffet de traiteur dressé (tables avec plats, plateaux ou pièces cocktail), vu en entier ou en grande partie',
  detail: 'un gros plan sur de la nourriture : quelques pièces cocktail, un plat, des desserts',
  lieu: 'le lieu de la réception : salle, péniche, bateau, jardin, décoration, ou la vue depuis le lieu',
  equipe: 'du personnel de service en action (serveur, chef, barman) pendant la réception',
  soiree: 'l’ambiance de l’événement : des invités qui se servent, trinquent ou discutent',
  groupe: 'une photo de groupe : plusieurs invités réunis, posant ensemble, ou une grande tablée',
  originale1: 'une photo libre de l’événement (vue insolite, coucher de soleil, verres qui trinquent, décor…) : tout ce qui se rapporte à la réception convient',
  originale2: 'une photo libre de l’événement (vue insolite, coucher de soleil, verres qui trinquent, décor…) : tout ce qui se rapporte à la réception convient',
  fin: 'la fin de l’événement : piste de danse, derniers verres, invités qui s’amusent, ambiance de fin de fête (pas seulement du rangement)',
  organisateur: 'un SELFIE (photo prise à bout de bras par l’une des personnes) où l’on voit au moins deux personnes, dont un membre du personnel qui porte un TABLIER avec le LOGO MAGNOLIA bien visible (logo « MT » / « Magnolia » sur le tablier). C’EST LE CRITÈRE LE PLUS IMPORTANT : si on ne voit pas le tablier avec le logo, la photo ne convient pas. La pose est libre (pouce levé, sourire, verre levé…). Une photo d’une seule personne, ou sans tablier Magnolia visible, ne convient pas',
};
function promptVerif(cle, inf = {}, rec = null) {
  const p = listeDe(rec).find(x => x.cle === cle) || {};
  return `Tu vérifies une photo envoyée par un membre du personnel de Magnolia Traiteur pendant une réception${inf.lieu ? ' (' + inf.lieu + ')' : ''}.
On lui a demandé : « ${p.titre} ». Consigne donnée : « ${p.conseil} »
Ce qui est attendu : ${ATTENDU[cle] || p.titre}.

Sois tolérant : la photo vient d'un téléphone, pendant le service, la lumière peut être faible. Réponds "correspond": false SEULEMENT si la photo ne montre clairement pas ce qui est demandé : sujet sans rapport, photo noire ou floue au point qu'on ne voit rien, capture d'écran, photo d'un document, photo du sol ou du plafond par erreur${cle === 'organisateur' ? ', si ce n\'est pas un selfie à deux personnes au moins, ou SURTOUT si on ne voit pas le tablier avec le logo Magnolia (dans ce cas, dis-le clairement dans la raison)' : cle === 'staff' ? ', si on ne voit pas au moins deux membres du personnel en tablier, ou si aucun logo Magnolia n\'est visible sur les tabliers (dans ce cas, dis-le clairement dans la raison)' : ''}.
Réponds UNIQUEMENT en JSON, sans rien d'autre : {"correspond": true ou false, "raison": "une phrase courte et simple en français, qui s'adresse à la personne avec « vous », qui dit ce qu'on voit et, si ça ne va pas, ce qu'il faut photographier à la place"}`;
}
const lireVerif = t => { const x = String(t || ''), a = x.indexOf('{'), b = x.lastIndexOf('}'); if (a < 0 || b < a) return null; try { const j = JSON.parse(x.slice(a, b + 1)); return typeof j.correspond === 'boolean' ? { ok: j.correspond, raison: String(j.raison || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '').slice(0, 240) } : null; } catch { return null; } };

/* ---------- mini-application téléphone (/photos/<jeton>) ---------- */
const CSS = `:root{--vert:#1f3b2d;--vert2:#2d5640;--creme:#f6f1e6;--or:#b8913a;--txt:#1d2a22;--gris:#5d6a62;--rouge:#b3261e}
*{box-sizing:border-box}[hidden]{display:none!important}html,body{margin:0}body{background:var(--creme);color:var(--txt);font:16px/1.45 Poppins,system-ui,sans-serif;padding:env(safe-area-inset-top) 0 calc(24px + env(safe-area-inset-bottom))}
header{background:var(--vert);color:#fff;padding:20px 18px 16px;border-bottom:3px solid var(--or)}header small{color:#e8d7a9;letter-spacing:.08em;text-transform:uppercase;font-size:12px}header h1{font:600 23px/1.2 Jost,sans-serif;margin:4px 0 2px}header p{margin:0;color:#dfe9e2;font-size:14px}
main{padding:14px;max-width:560px;margin:0 auto}.carte{background:#fff;border-radius:16px;padding:14px 16px;box-shadow:0 2px 10px rgba(31,59,45,.08);margin-bottom:14px}
h2{font:600 18px Jost,sans-serif;margin:0 0 8px;color:var(--vert)}
.prime{display:flex;gap:12px;align-items:center;background:#fbf4e2;border:2px solid #e3d3a8}.prime .m{font:700 26px Jost,sans-serif;color:var(--or);flex:none}.prime b{color:var(--vert)}.prime p{margin:2px 0 0;font-size:14px;color:#5b5034}
.prime.ok{background:#e5f2e8;border-color:#9cc7a8}.prime.ok .m{color:#1f5130}.prime.non{background:#fbe9e6;border-color:#e6b3ab}.prime.non .m{color:var(--rouge)}
.barre{height:12px;border-radius:99px;background:#e9e1cc;overflow:hidden;margin:10px 0 4px}.barre i{display:block;height:100%;background:linear-gradient(90deg,var(--vert2),var(--or));transition:width .4s}
.regles{margin:0;padding-left:18px;font-size:14px;color:var(--gris)}.regles li{margin:3px 0}
.ph{display:grid;grid-template-columns:34px 1fr;gap:10px;padding:12px 0;border-top:1px solid #ece6d6}.ph:first-of-type{border-top:0}
.num{width:34px;height:34px;border-radius:50%;background:#efe6cf;color:var(--vert);font:600 16px Jost,sans-serif;display:flex;align-items:center;justify-content:center}.ph.fait .num{background:var(--vert);color:#fff}
.ph h3{margin:4px 0 2px;font:600 17px Jost,sans-serif;color:var(--vert)}.ph .c{margin:0;font-size:14px;color:var(--gris)}
.ph .etat{font-size:14px;margin-top:6px;font-weight:500}.ph.fait .etat{color:#1f5130}.ph .etat.late{color:var(--rouge)}
.ph img{display:block;width:100%;max-height:220px;object-fit:cover;border-radius:12px;margin-top:8px;background:#eee}
.bts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.bt{display:flex;align-items:center;justify-content:center;gap:6px;font:600 15px Poppins,sans-serif;border-radius:12px;padding:13px 8px;background:var(--vert);color:#fff;border:0;text-align:center;cursor:pointer}
.bt.g{background:#fff;color:var(--vert);border:2px solid #cfd8d2}.bt input{display:none}
.ph.fait .bt{background:#fff;color:var(--vert);border:2px solid #cfd8d2;font-size:14px;padding:10px 6px}
.ph.suiv{background:#fffaf0;margin:0 -16px;padding:12px 16px;border-left:4px solid var(--or)}
.envoi{font-size:14px;color:var(--vert2);margin-top:8px;font-weight:500}.envoi.err{color:var(--rouge)}
.astuce{font-size:13px;color:var(--gris);text-align:center;margin:10px 0 0}
.ph.hs{background:#fbe9e6;margin:0 -16px;padding:12px 16px;border-left:4px solid var(--rouge)}.ph.hs .num{background:var(--rouge);color:#fff}.ph .ko{color:var(--rouge);font-size:15px;font-weight:600;margin:8px 0 0}.ph.hs .bt:first-child{background:var(--rouge);color:#fff;border-color:var(--rouge)}
.ph.bonus{background:#fbf4e2;margin:0 -16px;padding:12px 16px;border-left:4px solid var(--or);border-top:2px dashed #e3d3a8}.ph.bonus .num{background:var(--or);color:#fff}.ph.bonus.hs{background:#fbe9e6;border-left-color:var(--rouge)}.ph.bonus.hs .num{background:var(--rouge)}.sens{display:inline-block;margin:4px 0 0 6px;font:600 12px Poppins,sans-serif;color:var(--gris);border:1px solid #d7dfd9;border-radius:99px;padding:1px 9px}.sens.pay{background:var(--vert);color:#fff;border-color:var(--vert)}.ph .sensko{color:#9a5b00;background:#fff3dc;border-radius:10px;padding:6px 10px;font-size:14px;font-weight:600;margin:8px 0 0}
.mom{display:inline-block;background:#e5efe8;color:var(--vert2);font:600 12px Poppins,sans-serif;border-radius:99px;padding:1px 9px;margin-top:4px;text-transform:uppercase;letter-spacing:.04em}.bon{display:inline-block;background:var(--or);color:#fff;font:600 13px Poppins,sans-serif;border-radius:99px;padding:2px 10px;margin-top:4px}`;
function pageMobile({ jeton = '', invalide = false, titre = '' } = {}) {
  const tete = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Photo prestation · Magnolia</title>
<meta name="theme-color" content="#1f3b2d"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Photos"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="apple-touch-icon" sizes="180x180" href="/heures-icon-180.png">
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@500;600;700&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet"><style>${CSS}</style></head><body>`;
  if (invalide) return tete + `<header><small>Magnolia Traiteur</small><h1>Lien coupé</h1></header><main><div class="carte"><p>Ce lien n’existe pas ou n’est plus actif. Demandez à votre responsable de vous renvoyer le lien par SMS.</p></div></main></body></html>`;
  return tete + `<header><small>Magnolia Traiteur · Photo prestation</small><h1 id="titre">${esc(titre || 'Vos photos de l’événement')}</h1><p id="sous"></p></header>
<main>
<div class="carte prime" id="prime"><span class="m" id="primeM">20 €</span><div><b id="primeT">Jusqu’à 20 € : 15 € + bonus de 5 €</b><p id="primeD">15 € pour les photos envoyées au fil de l’événement, + 5 € de bonus pour la photo de toute l’équipe en tablier devant le buffet, AVANT l’arrivée des invités.</p></div></div>
<div class="carte"><h2>Comment faire</h2><div class="barre"><i id="barre" style="width:0"></i></div><p id="compte" style="margin:0 0 8px;font-weight:600;color:var(--vert)"></p>
<ul class="regles"><li>Le plus important, c’est <b>le buffet</b> : avant, pendant la mise en place et terminé.</li><li>Prenez chaque photo <b>au bon moment</b> et envoyez-la <b>tout de suite</b> (pas toutes à la fin).</li><li>⏰ La photo de <b>toute l’équipe devant le buffet</b> se fait <b>avant l’arrivée des invités</b> : après, c’est trop tard.</li><li>🤫 <b>Soyez discret</b> : prenez les photos sans déranger notre client ni ses invités. Les clients n’aiment pas être pris en photo : <b>pas de gros plan sur les invités</b>, de loin ou de dos seulement.</li><li>📱 Téléphone <b>à la verticale (portrait)</b> pour toutes les photos, <b>SAUF <span id="payTxt">la photo du buffet terminé</span> : à l’horizontale (paysage)</b>, pour le bandeau du blog. Sans flash si possible.</li><li>Pas de réseau sur le bateau ? Prenez la photo quand même : elle partira toute seule dès que le réseau revient (laissez cette page ouverte).</li></ul></div>
<div class="carte" id="liste"><p>Chargement…</p></div>
<p class="astuce">Sur iPhone : Partager puis « Sur l’écran d’accueil » pour retrouver cette page en un geste.</p>
</main>
<script>
(function(){
var API='/api/photos/${esc(jeton)}',$=function(s){return document.querySelector(s)};
var S={photos:{},liste:[],file:{}};
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function hh(iso){var d=new Date(iso);return d.getHours()+' h '+String(d.getMinutes()).padStart(2,'0')}
/* heure de prise lue dans la photo (EXIF DateTimeOriginal) ; sinon la date du fichier */
function exifDate(buf){try{var v=new DataView(buf),o=2;if(v.getUint16(0)!==0xFFD8)return null;while(o<v.byteLength-4){var m=v.getUint16(o),l=v.getUint16(o+2);if(m===0xFFE1&&v.getUint32(o+4)===0x45786966){var t=o+10,le=v.getUint16(t)===0x4949;var u16=function(p){return v.getUint16(p,le)},u32=function(p){return v.getUint32(p,le)};
var lire=function(ifd,tags){var n=u16(t+ifd),r={};for(var i=0;i<n;i++){var e=t+ifd+2+i*12,tag=u16(e);if(tags.indexOf(tag)>=0){if(tag===0x8769)r[tag]=u32(e+8);else{var off=t+u32(e+8),s='';for(var k=0;k<19;k++)s+=String.fromCharCode(v.getUint8(off+k));r[tag]=s}}}return r};
var i0=lire(u32(t+4),[0x8769,0x0132]),dt=null;if(i0[0x8769]){var ex=lire(i0[0x8769],[0x9003]);dt=ex[0x9003]}dt=dt||i0[0x0132];var p=/^(\\d{4}):(\\d\\d):(\\d\\d) (\\d\\d):(\\d\\d):(\\d\\d)/.exec(dt||'');if(!p)return null;return new Date(+p[1],+p[2]-1,+p[3],+p[4],+p[5],+p[6])}
if((m&0xFF00)!==0xFF00)break;o+=2+l}}catch(e){}return null}
function reduire(file){return new Promise(function(ok,ko){var u=URL.createObjectURL(file),im=new Image();im.onload=function(){var M=2000,w=im.naturalWidth,h=im.naturalHeight,k=Math.min(1,M/Math.max(w,h));var c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(function(b){if(!b)return ko(new Error('photo illisible'));b.w=c.width;b.h=c.height;var a=document.createElement('canvas'),k2=Math.min(1,800/Math.max(c.width,c.height));a.width=Math.round(c.width*k2);a.height=Math.round(c.height*k2);a.getContext('2d').drawImage(c,0,0,a.width,a.height);a.toBlob(function(ap){b.apercu=ap;ok(b)},'image/jpeg',.7)},'image/jpeg',.86)};im.onerror=function(){URL.revokeObjectURL(u);ko(new Error('Photo illisible : reprenez-la avec l’appareil photo.'))};im.src=u})}
function charger(){return fetch(API,{cache:'no-store'}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Erreur');return j})}).then(function(j){S=Object.assign(S,j);dessiner()}).catch(function(e){$('#liste').innerHTML='<p class="envoi err">'+esc(e.message)+'</p>'})}
function bonne(f){return f&&!f.horsSujet}
function dessiner(){var p=S.photos||{},n=S.liste.filter(function(x){return bonne(p[x.cle])}).length,NX=S.liste.filter(function(x){return !x.bonus}).length,TX=S.liste.length,PX=S.liste.filter(function(x){return x.sens==='paysage'}).length,suiv=S.liste.filter(function(x){return !bonne(p[x.cle])})[0];
$('#sous').textContent=S.sous||'';$('#barre').style.width=Math.round(n*100/TX)+'%';$('#compte').textContent=n+' photo'+(n>1?'s':'')+' envoyée'+(n>1?'s':'')+' sur '+TX+' ('+NX+' + le bonus)';if($('#payTxt'))$('#payTxt').textContent=PX>1?'les '+PX+' photos du buffet terminé':'la photo du buffet terminé';
var B=S.bilan||{},pr=$('#prime');pr.className='carte prime'+(B.acquise?' ok':B.etat==='non'?' non':'');$('#primeM').textContent=B.montantCents?(B.montantCents/100)+' €':'20 €';
$('#primeT').textContent=B.acquise?(B.bonus?'Bravo : 15 € + bonus de 5 € = 20 € !':'Bravo, prime de 15 € acquise !'):B.etat==='non'?(B.bonus?'Bonus de 5 € acquis, prime de 15 € non acquise':'Prime non acquise'):(B.bonus?'Bonus de 5 € acquis !':'Jusqu’à 20 € : 15 € + bonus de 5 €');
var BX=(S.liste.filter(function(x){return x.bonus})[0]||{}).titre||'la photo bonus';
$('#primeD').textContent=B.acquise?(B.bonus?'Les '+NX+' photos et la photo bonus sont arrivées. Merci !':'Les '+NX+' photos sont arrivées au fil de l’événement. Merci !'):(B.raisons&&B.raisons.length&&(B.etat==='non'||B.retards)?B.raisons.join(' ; ')+'.':B.bonus?'Encore 15 € à gagner : envoyez les '+NX+' photos au fur et à mesure.':'15 € pour les '+NX+' photos envoyées au fil de l’événement, + 5 € de bonus : '+BX.charAt(0).toLowerCase()+BX.slice(1)+'.');
var nn=0;$('#liste').innerHTML='<h2>Vos '+NX+' photos + la photo bonus</h2>'+S.liste.map(function(x){var i=x.bonus?-1:nn++;var f=p[x.cle],q=S.file[x.cle];var hs=f&&f.horsSujet;return '<div class="ph'+(f&&!hs?' fait':'')+(hs?' hs':'')+(x.bonus?' bonus':'')+(suiv&&suiv.cle===x.cle&&!hs?' suiv':'')+'" id="ph-'+x.cle+'"><span class="num">'+(hs?'!':f?'✓':x.bonus?'★':i+1)+'</span><div>'+(x.bonus?'<span class="bon">⭐ Bonus + 5 €</span>':x.moment?'<span class="mom">'+esc(x.moment)+'</span>':'')+(x.sens?'<span class="sens'+(x.sens==='paysage'?' pay':'')+'">'+(x.sens==='paysage'?'↔ À L’HORIZONTALE (paysage)':'↕ À la verticale (portrait)')+'</span>':'')+'<h3>'+esc(x.titre)+'</h3><p class="c">'+esc(x.conseil)+'</p>'+
(hs?'<p class="ko">⚠ Cette photo ne correspond pas à ce qui est demandé'+(f.raison?' : '+esc(f.raison):'')+'.</p><p class="c"><b>Refaites-la</b> avec le bouton ci-dessous : sinon elle ne compte pas pour la prime.</p><img src="'+esc(f.src)+'" alt="" loading="lazy">':f?'<p class="etat'+(f.retard?' late':'')+'">✓ Envoyée à '+hh(f.recuLe)+(f.retard?' (prise à '+hh(f.prisLe)+' : envoyée trop tard)':'')+'</p>'+(x.sens&&f.sens&&f.sens!==x.sens?'<p class="sensko">⚠ Elle est '+(f.sens==='paysage'?'à l’horizontale':'à la verticale')+' : il la faut '+(x.sens==='paysage'?'À L’HORIZONTALE (paysage), pour le bandeau du blog':'à la verticale (portrait)')+'. Refaites-la en tournant le téléphone.</p>':'')+'<img src="'+esc(f.src)+'" alt="" loading="lazy">':'')+
(q?'<p class="envoi'+(q.err?' err':'')+'">'+esc(q.msg)+'</p>':'')+
'<div class="bts"><label class="bt">📷 '+(f?'Refaire':'Prendre la photo')+'<input type="file" accept="image/*" capture="environment" data-k="'+x.cle+'"></label><label class="bt g">🖼 '+(f?'Remplacer':'Mes photos')+'<input type="file" accept="image/*" data-k="'+x.cle+'"></label></div></div></div>'}).join('')}
document.addEventListener('change',function(e){var i=e.target;if(!i.dataset||!i.dataset.k||!i.files||!i.files[0])return;var k=i.dataset.k,f=i.files[0];i.value='';preparer(k,f)});
function preparer(k,f){S.file[k]={msg:'Préparation de la photo…'};dessiner();
f.slice(0,262144).arrayBuffer().then(function(b){var d=exifDate(b);var pris=d&&!isNaN(d)?d:new Date(f.lastModified||Date.now());return reduire(f).then(function(bl){S.file[k]={msg:'Envoi en cours… on vérifie la photo',blob:bl,ap:bl.apercu,sens:bl.w>bl.h?'paysage':'portrait',pris:pris.toISOString(),src:d?'photo':'fichier'};dessiner();envoyer(k)})}).catch(function(e){S.file[k]={msg:e.message,err:true};dessiner()})}
function envoyer(k){var q=S.file[k];if(!q||!q.blob||q.enCours)return;q.enCours=true;var fd=new FormData();fd.append('cle',k);fd.append('prisLe',q.pris);fd.append('source',q.src);if(q.sens)fd.append('sens',q.sens);fd.append('photo',q.blob,k+'.jpg');if(q.ap)fd.append('apercu',q.ap,k+'-apercu.jpg');
fetch(API,{method:'POST',headers:{'x-mg':'1'},body:fd}).then(function(r){return r.json().then(function(j){if(!r.ok){var e=new Error(j.error||'Erreur');e.definitif=r.status<500;throw e}return j})}).then(function(j){delete S.file[k];S=Object.assign(S,j);dessiner();var el=document.getElementById('ph-'+k);if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'center'})})
.catch(function(e){q.enCours=false;if(e.definitif){S.file[k]={msg:e.message,err:true}}else{q.msg='Pas de réseau : la photo est gardée, elle partira toute seule dès que le réseau revient. Laissez cette page ouverte.';q.err=true}dessiner()})}
setInterval(function(){for(var k in S.file)if(S.file[k].blob&&!S.file[k].enCours)envoyer(k)},20000);
addEventListener('online',function(){for(var k in S.file)if(S.file[k].blob)envoyer(k)});
document.addEventListener('visibilitychange',function(){if(!document.hidden)charger()});
charger();
})();
</script></body></html>`;
}

/* ---------- galerie (lien envoyé à Jean-Luc par SMS, /galerie-prestation/<jeton>) ---------- */
function pageGalerie({ rec, bon = {}, B, invalide = false }) {
  const tete = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Photos de la prestation · Magnolia</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@500;600;700&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet"><style>${CSS}
.gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;max-width:1100px;margin:0 auto}.gal figure{margin:0;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px rgba(31,59,45,.08)}.gal img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover}.gal figcaption{padding:8px 12px 10px;font-size:14px}.gal figcaption b{display:block;color:var(--vert);font-family:Jost,sans-serif;font-size:16px}.gal .vide{aspect-ratio:4/3;display:flex;align-items:center;justify-content:center;background:#efe9da;color:var(--gris)}.late{color:var(--rouge)}main.l{max-width:1100px}</style></head><body>`;
  if (invalide) return tete + '<header><small>Magnolia Traiteur</small><h1>Lien inconnu</h1></header></body></html>';
  const ph = rec.photos || {}, e = bon.evenement || {};
  const date = e.date ? new Date(e.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
  return tete + `<header><small>Magnolia Traiteur · Photo prestation</small><h1>${esc(bon.client?.nom || 'Prestation')}${date ? ' · ' + esc(date) : ''}</h1><p>${esc([e.lieu, e.ville].filter(Boolean).join(', '))}${rec.personne?.nom ? ' · photos de ' + esc(rec.personne.nom) : ''}</p></header>
<main class="l"><div class="carte prime${B.acquise ? ' ok' : B.etat === 'non' ? ' non' : ''}"><span class="m">${B.recues}/${B.total + 1}</span><div><b>${esc(primeTexte(B))}</b><p>Mise à jour à chaque photo : rechargez la page pour voir les nouvelles.</p></div></div>
<div class="gal">${listeDe(rec).map(p => { const f = ph[p.cle]; if (!f?.src) return `<figure><div class="vide">Pas encore reçue</div><figcaption><b>${p.bonus ? '⭐ ' : ''}${esc(p.titre)}</b>${p.bonus ? 'Bonus + 5 €' : ''}</figcaption></figure>`;
    const r = (Date.parse(f.recuLe) - Date.parse(f.prisLe || f.recuLe)) / 6e4 > RETARD_MAX;
    return `<figure><a href="${esc(f.src)}" target="_blank"><img src="${esc(f.src)}" alt="${esc(p.titre)}" loading="lazy"></a><figcaption><b>${p.bonus ? '⭐ ' : ''}${esc(p.titre)}${p.bonus ? ' · bonus 5 €' : ''}</b>Prise à ${esc(hParis(f.prisLe || f.recuLe))} · reçue à ${esc(hParis(f.recuLe))}${r ? ' <span class="late">(en retard)</span>' : ''}${horsSujet(f) ? `<br><span class="late">⚠ Ne correspond pas à la demande${f.verif.raison ? ' : ' + esc(f.verif.raison) : ''}</span>` : ''}</figcaption></figure>`; }).join('')}</div>
<p class="astuce">Sur iPhone : appuyez longuement sur une photo puis « Enregistrer dans Photos ».</p></main></body></html>`;
}

/* ---------- routes ---------- */
function routes(app, A, { sameSite, json, wrap, audit, store, brevo, SITE, uploadDir, multer, log = console, ia = null, delaiIa = 20000 }) {
  const COL = 'photoPresta';
  /* nouvelle liste de photos (Jean-Luc, 2026-12-11) : les reportages qui ont déjà des photos gardent l'ancienne liste. Une seule fois. */
  const migrer = (async () => {
    if (await store.get('_migr/photosBuffet')) return;
    let n = 0;
    for (const { id, data: rec } of await store.list(COL)) if (rec && !rec.modele && Object.values(rec.photos || {}).some(f => f?.src)) { await store.set(COL + '/' + id, { ...rec, modele: 1 }); n++; }
    await store.set('_migr/photosBuffet', { at: new Date().toISOString(), n });
  })().then(async () => {
    /* liste du 2026-12-14 (8 photos + bonus) : les reportages qui ont déjà des photos gardent la liste du 2026-12-11 (modele: 2). Une seule fois. */
    if (await store.get('_migr/photosBuffet3')) return;
    let n = 0;
    for (const { id, data: rec } of await store.list(COL)) if (rec && !rec.modele && Object.values(rec.photos || {}).some(f => f?.src)) { await store.set(COL + '/' + id, { ...rec, modele: 2 }); n++; }
    await store.set('_migr/photosBuffet3', { at: new Date().toISOString(), n });
  }).catch(e => log.error?.('[photo prestation] migration', e.message));
  const jeton = () => crypto.randomBytes(18).toString('base64url');
  const lienDe = t => SITE + '/photos/' + t;
  const galerieDe = t => SITE + '/galerie-prestation/' + t;
  const idOk = id => /^[\w-]{1,80}$/.test(String(id || ''));
  const noStore = res => res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').set('Referrer-Policy', 'no-referrer');
  async function contexte(id) {
    await migrer;
    const [rec, bon, dv] = await Promise.all([store.get(COL + '/' + id), store.get('prepas/' + id), store.get('devis/' + id)]);
    /* reportage photo SANS bon de commande (Jean-Luc, 2026-12-09 : prestation de dernière minute, visite d'un client ou d'un traiteur) :
       les infos tapées dans l'écran Reportage photo (rec.libre) tiennent lieu de bon */
    const b = bon || (rec?.libre ? bonLibre(rec.libre) : !dv && rec?.bonArchive ? rec.bonArchive /* bon et devis effacés par « Repartir de zéro » (2026-12-14) */ : { client: { nom: dv?.clientNom || '' }, evenement: { ...(dv?.evenement || {}) }, horaires: {} });
    return { rec, bon: b, devis: dv };
  }
  const equipe = async () => { const L = []; for (const { data: u } of await store.list('_users')) { const n = u?.name || [u?.prenom, u?.nomFamille].filter(Boolean).join(' '); if (u && n && u.portable && !u.stockSeul && !L.some(g => g.nom === n)) L.push({ nom: n, tel: u.portable, role: 'Équipe' }); } return L; };
  const bonLibre = l => ({ client: { nom: l.client || '' }, evenement: { type: l.motif || '', date: l.date || '', lieu: l.lieu || '', adresse: l.adresse || '', cp: l.cp || '', ville: l.ville || '' }, horaires: { debut: l.debut || '', fin: l.fin || '' } });
  const MOTIFS = ['Événement anniversaire', 'Événement corporate', 'Prestation de dernière minute', 'Visite d’un client', 'Visite d’un traiteur', 'Autre'] /* « événement » et non « soirée » : ça peut être en journée (Jean-Luc, 2026-12-09) */;
  const lireLibre = (b = {}) => {
    const t = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const h = v => (minutesHeure(v) != null ? t(v, 10) : '');
    return { motif: MOTIFS.includes(b.motif) ? b.motif : 'Autre', client: t(b.client, 100) /* gardé tel quel : « Visite traiteur partenaire » n'est pas un nom de personne */, date: /^\d{4}-\d\d-\d\d$/.test(b.date || '') ? b.date : '', lieu: t(b.lieu), adresse: t(b.adresse, 160), cp: t(b.cp, 10), ville: t(b.ville, 80), debut: h(b.debut), fin: h(b.fin) };
  };
  /* ce que voit le back-office */
  const vue = (rec, bon) => rec?.personne ? { /* reportage sans bon tout juste créé : personne pas encore choisie → formulaire */
    personne: rec.personne, notifier: rec.notifier || {}, envoyeLe: rec.envoyeLe, envoyePar: rec.envoyePar, coupe: !!rec.coupe, lien: rec.token ? lienDe(rec.token) : '', galerie: rec.gtoken ? galerieDe(rec.gtoken) : '',
    photos: rec.photos || {}, rappels: rec.rappels || [], finSms: rec.finSms && !rec.finSms.ancien ? rec.finSms : null, bilan: bilan(rec, bon), envois: (rec.envois || []).slice(-30),
  } : null;
  const sousTitre = bon => { const e = bon.evenement || {}; const d = e.date ? new Date(e.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : ''; return [d, e.lieu || e.ville].filter(Boolean).join(' · '); };

  /* heure du reportage pour l'historique (Jean-Luc, 2026-12-10) : celle de la 1re photo prise (heure de Paris),
     sinon le début prévu (bon ou reportage sans bon), sinon l'heure d'envoi du lien */
  const heureParis = iso => { const t = Date.parse(iso || ''); if (!t) return ''; const [hh, mm] = new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Paris' }).split(':').map(Number); return `${hh} h${mm ? ' ' + String(mm).padStart(2, '0') : ''}`; };
  const heureReportage = (rec = {}, bon = {}) => {
    const t = Object.values(rec.photos || {}).map(p => Date.parse(p?.prisLe || p?.recuLe || '')).filter(Boolean).sort((a, b) => a - b)[0];
    if (t) return heureParis(new Date(t).toISOString());
    const d = bon.horaires?.debut || bon.horaires?.service || '';
    if (minutesHeure(d) != null) return String(d);
    return heureParis(rec.envoyeLe);
  };
  /* « en cours » (Jean-Luc, 2026-12-10) : lien pas coupé et événement pas fini (jusqu'à 2 h après la fin prévue), à venir compris ; sans date = en cours */
  const enCours = (rec = {}, bon = {}, now = Date.now()) => { if (rec.coupe) return false; const date = rec.date || bon.evenement?.date || ''; return !date || minutesDepuis(date, now) <= horairesSoiree(bon).fin + 120; };
  /* personnes qui reçoivent, à la FIN de chaque reportage, un SMS avec le lien de toutes ses photos (Jean-Luc, 2026-12-11 : Hermine ;
     « le mieux, c'est d'envoyer les photos à la fin de la prestation »). Réglable dans Reportage photo ; tant que rien n'est enregistré : Hermine. */
  const SMS_TOUS_DEFAUT = [{ nom: 'Hermine', tel: '07 68 63 35 39' }];

  /* ---------- brouillon de blog automatique (Jean-Luc, 2026-12-12 : « que les photos faites aillent directement dans la partie blog
     reportage et que le blog soit pré-rempli avec les photos qui arrivent ») : dès la 1re photo reçue, un article BROUILLON est créé dans
     Blog · reportages avec le client, le type d'événement, la date, le lieu, les invités et ce qui a été servi ; chaque photo qui arrive
     s'y ajoute. Il ne reste qu'à donner les thèmes à l'IA. JAMAIS publié tout seul. Article publié ou effacé par l'équipe : on n'y touche plus.
     Repère `_ppBlog/<id>` : { blogId, srcs (photos déjà versées, pour ne pas remettre une photo retirée du brouillon) } */
  const BLOG = require('./blog');
  const verrous = new Map();
  const enFile = (id, fn) => { const p = (verrous.get(id) || Promise.resolve()).then(fn, fn); verrous.set(id, p.catch(() => {})); return p; };
  const nrm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function brouillonDe(rec, bon, srcs, devis = null) {
    const e = bon.evenement || {}, c = bon.client || {}, l = rec.libre || {};
    const date = /^\d{4}-\d\d-\d\d$/.test(e.date || rec.date || '') ? (e.date || rec.date) : '';
    const dateFr = date ? new Date(date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
    const type = String(e.type || '').trim(), kt = nrm(type);
    const typeEvenement = BLOG.TYPES.find(t => nrm(t) === kt) || (/anniversaire/.test(kt) ? 'Anniversaire' : /corporate|entreprise/.test(kt) ? 'Cocktail d’entreprise' : '');
    const categorie = c.societe || /corporate|entreprise|seminaire|convention|lancement|inauguration|affaires/.test(kt) ? 'entreprise' : 'particulier';
    const lieu = [e.lieu, e.ville && !nrm(e.lieu).includes(nrm(e.ville)) ? e.ville : ''].filter(Boolean).join(', ');
    const servi = [...new Set((bon.lignes?.length ? bon.lignes : devis?.lignes || []).filter(x => x?.type !== 'titre' && x?.designation).map(x => String(x.designation).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()).filter(x => !/^(livraison|frais|remise|acompte)/i.test(x)))].slice(0, 30);
    const notes = [
      `Reportage photo de l'événement${c.nom ? ' de ' + c.nom : ''}${c.societe && c.societe !== c.nom ? ' (' + c.societe + ')' : ''}.`,
      type ? `Type d'événement : ${type}.` : '',
      dateFr ? `Date : ${dateFr}.` : '',
      lieu ? `Lieu : ${lieu}${e.cp ? ' (' + e.cp + ')' : ''}.` : '',
      e.invites ? `Nombre d'invités : ${e.invites}.` : '',
      servi.length ? `Ce qui a été servi ou fourni : ${servi.join(' ; ')}.` : '',
      rec.personne?.nom ? `Photos prises par ${rec.personne.nom}${l.motif && !type ? ' (' + l.motif + ')' : ''}.` : '',
    ].filter(Boolean).join('\n');
    return {
      titre: `Reportage photo · ${c.societe || c.nom || l.motif || 'événement'}${dateFr ? ' · ' + dateFr.replace(/^\S+ /, '') : ''}`,
      categorie, typeEvenement, lieu, invites: e.invites || null, dateEvenement: date, notes,
      photos: srcs.map(src => ({ src, legende: '' })), statut: 'brouillon', reportageId: rec.devisId || '',
    };
  }
  /* force : bouton du back-office → recrée le brouillon même s'il avait été effacé */
  const brouillonBlog = (id, { force = false } = {}) => enFile(id, async () => {
    const { rec, bon, devis } = await contexte(id);
    if (!rec) return null;
    const srcs = listeDe(rec).map(x => rec.photos?.[x.cle]).filter(f => f?.src && !horsSujet(f)).map(f => f.src);
    if (!srcs.length && !force) return null;
    const rep = (await store.get('_ppBlog/' + id)) || {};
    let a = rep.blogId ? await store.get('blog/' + rep.blogId) : null, blogId = rep.blogId;
    if (!a) { const d = (await store.list('blog')).find(x => x.data?.reportageId === id); if (d) { a = d.data; blogId = d.id; } }
    if (a?.statut === 'publie') return { id: blogId, statut: 'publie', titre: a.titre };
    if (!a && rep.blogId && !force) return null; /* effacé par l'équipe : on ne le recrée pas */
    const now = new Date().toISOString();
    if (!a) {
      blogId = 'b_pp_' + crypto.randomBytes(5).toString('hex');
      const art = BLOG.nettoyerArticle({ ...brouillonDe(rec, bon, srcs, devis), reportageId: id });
      const pris = new Set((await store.list('blog')).map(d => d.data?.slug));
      let slug = art.slug || 'reportage', k = 2; while (pris.has(slug)) slug = `${art.slug}-${k++}`;
      a = { ...art, slug, id: blogId, createdAt: now, creePar: 'Reportage photo', ia: null, updatedAt: now };
      await store.set('blog/' + blogId, a);
      await store.set('_ppBlog/' + id, { blogId, srcs, at: now });
      log.info?.('[photo prestation] brouillon de blog créé', id, blogId);
      return { id: blogId, statut: 'brouillon', titre: a.titre, cree: true };
    }
    /* photos nouvelles : une photo refaite remplace l'ancienne à sa place ; une photo retirée du brouillon n'y revient pas */
    const deja = new Set(rep.srcs || []), ph = [...(a.photos || [])];
    let change = false;
    for (const r of rec.remplacees || []) { const i = ph.findIndex(p => p.src === r.src), nv = rec.photos?.[r.cle]?.src; if (i >= 0 && nv && nv !== r.src && !ph.some(p => p.src === nv) && srcs.includes(nv)) { ph[i] = { ...ph[i], src: nv }; deja.add(nv); change = true; } }
    for (const src of srcs) if (!deja.has(src) && !ph.some(p => p.src === src) && ph.length < BLOG.MAX_PHOTOS) { ph.push({ src, legende: '' }); change = true; }
    if (change) await store.set('blog/' + blogId, { ...a, photos: ph, updatedAt: now });
    await store.set('_ppBlog/' + id, { blogId, srcs: [...new Set([...deja, ...srcs])], at: now });
    return { id: blogId, statut: a.statut || 'brouillon', titre: a.titre };
  });
  const blogDe = async id => {
    const rep = await store.get('_ppBlog/' + id);
    const a = rep?.blogId ? await store.get('blog/' + rep.blogId) : null;
    return a ? { id: rep.blogId, statut: a.statut, titre: a.titre, photos: (a.photos || []).length } : null;
  };
  A.post('/photo-prestation/:id/blog', sameSite, json, wrap(async (req, res) => {
    if (!idOk(req.params.id)) return res.status(400).json({ error: 'Événement inconnu.' });
    const b = await brouillonBlog(req.params.id, { force: true });
    if (!b) return res.status(404).json({ error: 'Aucun reportage photo sur cet événement.' });
    if (b.cree) audit(req.ctx, 'création', 'blog/' + b.id, b.titre);
    res.json({ ok: true, blog: b });
  }));
  const smsTous = async () => { const r = await store.get('_reglages/photoPrestaSms'); return Array.isArray(r?.gens) ? r.gens : SMS_TOUS_DEFAUT; };
  A.post('/photo-prestation-sms', sameSite, json, wrap(async (req, res) => {
    const gens = [];
    for (const g of (Array.isArray(req.body?.gens) ? req.body.gens : []).slice(0, 10)) {
      const nom = nomPropre(String(g?.nom || '').trim().slice(0, 80)); if (!nom && !String(g?.tel || '').trim()) continue;
      const t = normTel(g?.tel);
      if (!t?.ok) return res.status(400).json({ error: `Le portable de ${nom || 'la personne'} n’est pas valable.` });
      if (!gens.some(x => x.tel === t.tel)) gens.push({ nom, tel: t.tel });
    }
    await store.set('_reglages/photoPrestaSms', { gens, majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
    audit(req.ctx, 'reportage photo : qui reçoit toutes les photos', '_reglages/photoPrestaSms', gens.map(g => g.nom + ' ' + g.tel).join(', ') || 'personne');
    res.json({ ok: true, smsTous: gens });
  }));
  /* liste de toutes les prestations photographiées (écran CRM › Photo prestation) */
  A.get('/photo-prestation', wrap(async (req, res) => {
    await migrer;
    const L = [];
    for (const { id, data: rec } of await store.list(COL)) {
      if (!rec) continue;
      const { bon } = await contexte(id);
      const B = bilan(rec, bon), ph = rec.photos || {};
      const ev = bon.evenement || {};
      L.push({ devisId: id, libre: !!rec.libre && !rec.devisLie, motif: rec.libre?.motif || '', client: bon.client?.nom || '', date: ev.date || '', lieu: ev.lieu || ev.ville || '', ville: ev.lieu && ev.ville && ev.ville !== ev.lieu ? ev.ville : '', heure: heureReportage(rec, bon), enCours: enCours(rec, bon), personne: rec.personne, envoyeLe: rec.envoyeLe, coupe: !!rec.coupe, galerie: rec.gtoken ? galerieDe(rec.gtoken) : '', bilan: B, apercu: clesDe(rec).map(k => ph[k]?.src).filter(Boolean).slice(0, 4) });
    }
    /* historique (Jean-Luc, 2026-12-10) : le plus récent en haut, le même jour par heure */
    L.sort((a, b) => String(b.date).localeCompare(String(a.date)) || (minutesHeure(b.heure) ?? -1) - (minutesHeure(a.heure) ?? -1));
    const moi = req.ctx.uid ? await store.get('_users/' + req.ctx.uid) : null;
    noStore(res).json({ apercuSms: apercuSms(), liste: L, effaces: req.ctx.droits?.admin ? await require('./remise-zero').reportagesEffaces(store) : [], smsTous: await smsTous(), photos: PHOTOS, primeCents: PRIME_CENTS, bonusCents: BONUS_CENTS, equipe: await equipe(), notifierDefaut: { nom: req.ctx.name || '', tel: moi?.portable || '' }, sms: smsTexte({ nom: '{prénom}' }, { evenement: {} }, '{lien}') });
  }));

  /* nouveau reportage photo sans bon de commande ni devis : id « rp-… » */
  A.post('/photo-prestation/libre', sameSite, json, wrap(async (req, res) => {
    const l = lireLibre(req.body || {});
    if (!l.client && !l.lieu) return res.status(400).json({ error: 'Indiquez au moins le client (ou le nom de la visite) ou le lieu.' });
    if (!l.date) return res.status(400).json({ error: 'Choisissez la date.' });
    const id = 'rp-' + crypto.randomBytes(6).toString('hex');
    await store.set(COL + '/' + id, { devisId: id, libre: l, date: l.date, creeLe: new Date().toISOString(), creePar: req.ctx.name || '', photos: {}, rappels: [], prime: {} });
    audit(req.ctx, 'reportage photo créé (sans bon de commande)', COL + '/' + id, [l.motif, l.client, l.lieu].filter(Boolean).join(' · '));
    res.json({ ok: true, id });
  }));
  /* corriger les infos d'un reportage sans bon (client, date, lieu, horaires) */
  A.post('/photo-prestation/:id/infos', sameSite, json, wrap(async (req, res) => {
    const id = req.params.id; if (!idOk(id)) return res.status(400).json({ error: 'Reportage inconnu.' });
    const rec = await store.get(COL + '/' + id);
    if (!rec?.libre) return res.status(404).json({ error: 'Reportage introuvable.' });
    const l = lireLibre(req.body || {});
    if (!l.client && !l.lieu) return res.status(400).json({ error: 'Indiquez au moins le client (ou le nom de la visite) ou le lieu.' });
    if (!l.date) return res.status(400).json({ error: 'Choisissez la date.' });
    rec.libre = l; rec.date = l.date; await store.set(COL + '/' + id, rec);
    audit(req.ctx, 'reportage photo modifié', COL + '/' + id, [l.motif, l.client, l.lieu].filter(Boolean).join(' · '));
    res.json({ ok: true, libre: l });
  }));
  /* effacer un reportage sans bon (les photos restent dans la Médiathèque) */
  A.delete('/photo-prestation/:id', sameSite, wrap(async (req, res) => {
    const id = req.params.id; if (!idOk(id)) return res.status(400).json({ error: 'Reportage inconnu.' });
    const rec = await store.get(COL + '/' + id);
    /* tout reportage s'efface (Jean-Luc, 2026-12-11), celui d'un bon de commande aussi : le bon n'est pas touché, les photos restent dans la Médiathèque */
    if (!rec) return res.status(404).json({ error: 'Reportage introuvable.' });
    await store.delete(COL + '/' + id);
    audit(req.ctx, 'reportage photo effacé', COL + '/' + id, [rec.libre?.client, rec.libre?.lieu, rec.personne?.nom].filter(Boolean).join(' · '));
    res.json({ ok: true });
  }));

  A.get('/photo-prestation/:id', wrap(async (req, res) => {
    if (!idOk(req.params.id)) return res.status(400).json({ error: 'Événement inconnu.' });
    const { rec, bon } = await contexte(req.params.id);
    const moi = req.ctx.uid ? await store.get('_users/' + req.ctx.uid) : null;
    /* personnes proposées : celles du bon (régisseurs d'abord), avec leur portable */
    const gens = [];
    for (const [k, lab] of [['regisseurs', 'Régisseur'], ['personnel', 'Personnel'], ['livreurs', 'Livraison']]) for (const p of bon[k] || []) if (p.nom && !gens.some(g => g.nom === p.nom)) gens.push({ nom: p.nom, tel: p.tel || '', role: lab });
    /* sans bon de commande : on propose l'équipe (comptes du back-office qui ont un portable) */
    if (rec?.libre) for (const g of await equipe()) if (!gens.some(x => x.nom === g.nom)) gens.push(g);
    noStore(res).json({ blog: await blogDe(req.params.id), libre: rec?.libre || null, evenement: { client: bon.client?.nom || '', ...(bon.evenement || {}) }, photo: vue(rec, bon), photos: listeDe(rec), gens, notifierDefaut: { nom: req.ctx.name || '', tel: moi?.portable || '' }, horaires: horairesSoiree(bon), sms: smsTexte({ nom: '{prénom}' }, bon, '{lien}') });
  }));

  const smsTexte = (pers, bon, lien) => { const e = bon.evenement || {}; const d = e.date ? new Date(e.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : 'la prestation'; return `Magnolia Traiteur : bonjour ${String(pers.nom || '').split(' ')[0]}, pour la prestation du ${d}${bon.client?.nom ? ' (' + bon.client.nom + ')' : ''}, merci de faire ${NB} photos, surtout du BUFFET (avant, pendant la mise en place, terminé), téléphone à la verticale sauf la photo du buffet terminé à l'horizontale, et de les envoyer au fur et à mesure avec ce lien (la liste, les conseils et le bon moment pour chacune y sont) : ${lien} Prime de 15 € si les ${NB} photos arrivent au fil de l'événement, + 5 € de bonus pour la photo de toute l'équipe en tablier devant le buffet, à faire AVANT l'arrivée des invités. Soyez discret : prenez les photos sans déranger notre client ni ses invités (pas de gros plan sur eux). Merci !`; };
  /* aperçu de TOUS les SMS (Jean-Luc, 2026-12-14 : « montre-moi ce que vont recevoir les gens par SMS ») : les vrais textes, calculés par les
     mêmes fonctions que les envois, sur un exemple (Romain, 19 h → 23 h, lien d'exemple) */
  function apercuSms() {
    const date = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const bon = { client: { nom: 'Sophie MARTIN' }, evenement: { date, lieu: 'Péniche Le Calife' }, horaires: { debut: '19 h', fin: '23 h' } };
    const lien = SITE + '/photos/exemple', t0 = Date.parse(date + 'T00:00:00Z'), m0 = minutesDepuis(date, t0);
    const a = min => t0 + (min - m0) * 6e4;
    const rec = { token: 'exemple', date, lien, personne: { nom: 'Romain GOUJON', tel: '06 00 00 00 00' }, envoyeLe: new Date(a(-600)).toISOString(), photos: {}, rappels: [] };
    const r = (min, extra = {}) => rappelDu({ ...rec, ...extra }, bon, a(min))?.texte || '';
    const recMilieu = { photos: { avant1: { src: '/x', prisLe: new Date(a(17 * 60)).toISOString(), recuLe: new Date(a(17 * 60)).toISOString() } }, envoyeLe: new Date(a(17 * 60)).toISOString() };
    return {
      exemple: 'Exemple : Romain, prestation de 19 h à 23 h (Début et Fin du bon) pour Sophie MARTIN, Péniche Le Calife.',
      personne: [
        { quand: 'Quand on clique sur « Envoyer le SMS »', texte: smsTexte({ nom: 'Romain' }, bon, lien) },
        { quand: 'Le jour J à 10 h (si le lien a été envoyé les jours d’avant)', texte: r(600) },
        { quand: '30 min avant le début (arrivée des invités), si le buffet terminé ou la photo de l’équipe manquent', texte: r(19 * 60 - 30) },
        { quand: 'Pendant l’événement, si aucune photo n’est arrivée depuis 1 h', texte: r(21 * 60, recMilieu) },
        { quand: '30 min avant la fin, s’il manque des photos', texte: r(23 * 60 - 30) },
      ].filter(x => x.texte),
      fin: { quand: 'À la fin du reportage (toutes les photos reçues, lien coupé, ou 30 min après la fin)', texte: smsFin({ ...rec, gtoken: 'exemple', photos: Object.fromEntries(clesDe(rec).map(k => [k, { src: '/x' }])) }, bon) },
      maxRappels: MAX_RAPPELS,
    };
  }

  /* désigner la personne + envoyer le SMS (une nouvelle personne = nouveau lien ; les photos déjà reçues restent) */
  A.post('/photo-prestation/:id/envoyer', sameSite, json, wrap(async (req, res) => {
    const id = req.params.id; if (!idOk(id)) return res.status(400).json({ error: 'Événement inconnu.' });
    const { rec: avant, bon, devis } = await contexte(id);
    if (!devis && !avant) return res.status(404).json({ error: 'Événement introuvable.' });
    const b = req.body || {}, nom = nomPropre(String(b.nom || '').trim().slice(0, 80)), t = normTel(b.tel);
    /* « 💾 Enregistrer sans SMS » (Jean-Luc, 2026-12-10) : noter la personne d'un reportage déjà fait, sans rien lui envoyer ; portable facultatif */
    const sansSms = !!b.sansSms;
    if (!nom) return res.status(400).json({ error: 'Choisissez la personne qui fera les photos.' });
    if (sansSms && b.tel && !t?.ok) return res.status(400).json({ error: 'Le portable n’est pas valable (ou laissez-le vide).' });
    if (!sansSms && !t?.ok) return res.status(400).json({ error: 'Il faut un numéro de portable valable pour lui envoyer le SMS.' });
    const nt = normTel(b.notifierTel);
    if (b.notifierTel && !nt?.ok) return res.status(400).json({ error: 'Le portable qui reçoit les photos n’est pas valable.' });
    const tel = t?.ok ? t.tel : '';
    const memePers = avant?.personne?.tel === tel && !avant?.coupe;
    const rec = { ...(avant || {}), devisId: id, date: bon.evenement?.date || avant?.date || '', personne: { nom, tel }, notifier: { nom: s80(b.notifierNom) || req.ctx.name || '', tel: nt?.ok ? nt.tel : '' },
      token: (memePers || sansSms) && avant?.token ? avant.token : jeton(), gtoken: avant?.gtoken || jeton(), envoyeLe: sansSms ? avant?.envoyeLe || '' : new Date().toISOString(), envoyePar: sansSms ? avant?.envoyePar || '' : req.ctx.name || '', coupe: sansSms ? !!avant?.coupe : false, sansSms,
      photos: avant?.photos || {}, rappels: memePers ? avant.rappels || [] : [], prime: avant?.prime || {} };
    rec.lien = lienDe(rec.token);
    if (sansSms) {
      await store.set(COL + '/' + id, rec);
      audit(req.ctx, 'photo prestation : personne enregistrée sans SMS', COL + '/' + id, [nom, tel].filter(Boolean).join(' · '));
      return res.json({ ok: true, photo: vue(rec, bon) });
    }
    const texte = String(b.texte || '').trim() ? String(b.texte).replace(/\{prénom\}/g, nom.split(' ')[0]).replace(/\{lien\}/g, rec.lien).slice(0, 600) : smsTexte({ nom }, bon, rec.lien);
    if (!texte.includes(rec.lien)) return res.status(400).json({ error: 'Le message doit garder le lien {lien}.' });
    const r = await brevo.sendSms({ to: t.tel, content: texte, tag: 'photo-prestation' }).catch(e => ({ error: e.message }));
    if (r?.error || r?.skipped) return res.status(502).json({ error: 'SMS non envoyé : ' + (r.error || r.skipped) });
    rec.envois = [...(avant?.envois || []), { at: rec.envoyeLe, par: req.ctx.name || '', a: nom + ' · ' + t.tel, texte }].slice(-50);
    await store.set(COL + '/' + id, rec);
    audit(req.ctx, 'photo prestation : lien envoyé par SMS', COL + '/' + id, `${nom} · ${t.tel}`);
    res.json({ ok: true, photo: vue(rec, bon), test: !!r?.test });
  }));
  const s80 = v => String(v || '').trim().slice(0, 80);
  const nosLieux = async () => (await store.list('lieux')).map(d => d.data?.nom || d.data?.titre || '').filter(Boolean);
  /* ce que la Médiathèque garde avec la photo : recherche, filtres Client / Ville, ligne sous la vignette */
  const assetInfos = (inf, devisId, cle, rec) => ({ prestation: { devisId, client: inf.client, societe: inf.societe, lieu: inf.lieu, notreLieu: inf.notreLieu, adresse: inf.adresse, cp: inf.cp, ville: inf.ville, date: inf.date, photo: titreDe(cle, rec), par: rec.personne?.nom || '' }, infos: inf.texte + ' · ' + titreDe(cle, rec) });
  /* photos déjà reçues avant le 2026-12-07 soir : on leur pose client / lieu / ville (les fichiers gardent leur nom, ils peuvent déjà servir ailleurs).
     Refait à chaque démarrage, sans effet si c'est déjà fait ; suit aussi une correction du bon (client, ville…). */
  async function completerAnciennes() {
    const lieux = await nosLieux();
    let n = 0;
    for (const { id, data: rec } of await store.list(COL)) {
      if (!rec) continue;
      const { bon } = await contexte(id), inf = infosPrestation(bon, lieux);
      const toutes = [...Object.entries(rec.photos || {}), ...(rec.remplacees || []).map(x => [x.cle, x])];
      for (const [cle, f] of toutes) {
        const nomF = String(f?.src || '').replace(/^\/media\//, ''); if (!nomF) continue;
        const k = '_assets/' + nomF.replace(/\./g, '_'), a = await store.get(k); if (!a) continue;
        const x = assetInfos(inf, id, cle, rec);
        if (a.infos === x.infos) continue;
        await store.set(k, { ...a, ...x }); n++;
      }
    }
    return n;
  }


  /* portable qui reçoit chaque photo (sans renvoyer le SMS à la personne) */
  A.post('/photo-prestation/:id/notifier', sameSite, json, wrap(async (req, res) => {
    const { rec, bon } = await contexte(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Envoyez d’abord le lien à la personne.' });
    const nt = normTel(req.body?.tel);
    if (req.body?.tel && !nt?.ok) return res.status(400).json({ error: 'Numéro de portable non valable.' });
    rec.notifier = { nom: s80(req.body?.nom) || rec.notifier?.nom || '', tel: nt?.ok ? nt.tel : '' };
    await store.set(COL + '/' + req.params.id, rec);
    res.json({ ok: true, photo: vue(rec, bon) });
  }));

  /* prime : accordée / refusée à la main (ou retour au calcul automatique), payée */
  A.post('/photo-prestation/:id/prime', sameSite, json, wrap(async (req, res) => {
    const { rec, bon } = await contexte(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Aucune photo prestation sur cet événement.' });
    const b = req.body || {}, p = { ...(rec.prime || {}) };
    if ('decision' in b) p.decision = ['accordee', 'refusee'].includes(b.decision) ? b.decision : '';
    if ('payee' in b) { p.payee = !!b.payee; p.payeeLe = b.payee ? new Date().toISOString() : ''; p.payeePar = b.payee ? req.ctx.name || '' : ''; }
    rec.prime = p; await store.set(COL + '/' + req.params.id, rec);
    audit(req.ctx, 'photo prestation : prime', COL + '/' + req.params.id, `${rec.personne?.nom || ''} · ${p.decision || 'calcul auto'}${p.payee ? ' · payée' : ''}`);
    res.json({ ok: true, photo: vue(rec, bon) });
  }));

  /* couper le lien (la personne ne peut plus envoyer) / retirer une photo */
  A.post('/photo-prestation/:id/couper', sameSite, json, wrap(async (req, res) => {
    const { rec, bon } = await contexte(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Rien à couper.' });
    rec.coupe = !req.body?.rouvrir; await store.set(COL + '/' + req.params.id, rec);
    audit(req.ctx, rec.coupe ? 'photo prestation : lien coupé' : 'photo prestation : lien rouvert', COL + '/' + req.params.id, rec.personne?.nom || '');
    res.json({ ok: true, photo: vue(rec, bon) });
  }));
  /* « Elle convient quand même » : la photo jugée hors sujet par l'IA compte pour la prime (ou de nouveau hors prime) */
  A.post('/photo-prestation/:id/photo/:cle/verif', sameSite, json, wrap(async (req, res) => {
    const { rec, bon } = await contexte(req.params.id);
    const f = rec?.photos?.[req.params.cle];
    if (!f?.verif) return res.status(404).json({ error: 'Photo introuvable.' });
    const force = !!req.body?.force;
    f.verif = { ...f.verif, force, forcePar: force ? req.ctx.name || '' : '', forceLe: force ? new Date().toISOString() : '' };
    await store.set(COL + '/' + req.params.id, rec);
    audit(req.ctx, force ? 'photo prestation : photo acceptée malgré l’IA' : 'photo prestation : photo remise hors prime', COL + '/' + req.params.id, titreDe(req.params.cle, rec));
    res.json({ ok: true, photo: vue(rec, bon) });
  }));
  A.delete('/photo-prestation/:id/photo/:cle', sameSite, wrap(async (req, res) => {
    const { rec, bon } = await contexte(req.params.id);
    if (!rec?.photos?.[req.params.cle]) return res.status(404).json({ error: 'Photo introuvable.' });
    delete rec.photos[req.params.cle]; await store.set(COL + '/' + req.params.id, rec);
    audit(req.ctx, 'photo prestation : photo retirée', COL + '/' + req.params.id, titreDe(req.params.cle, rec));
    res.json({ ok: true, photo: vue(rec, bon) });
  }));

  /* ---------- côté téléphone, sans connexion : le jeton suffit ---------- */
  const parJeton = async t => {
    if (!/^[\w-]{20,40}$/.test(String(t || ''))) return null;
    await migrer;
    const d = (await store.list(COL)).find(x => x.data?.token === t);
    return d && !d.data.coupe ? { id: d.id, rec: d.data } : null;
  };
  const etatTel = async (id, rec) => {
    const { bon } = await contexte(id);
    const ph = {};
    for (const k of clesDe(rec)) { const f = rec.photos?.[k]; if (f?.src) ph[k] = { src: f.src, sens: f.sens || '', prisLe: f.prisLe, recuLe: f.recuLe, retard: (Date.parse(f.recuLe) - Date.parse(f.prisLe || f.recuLe)) / 6e4 > RETARD_MAX, horsSujet: horsSujet(f), raison: horsSujet(f) ? f.verif.raison || '' : '', verifiee: !!f.verif }; }
    return { liste: listeDe(rec), photos: ph, bilan: bilan(rec, bon), sous: sousTitre(bon) };
  };
  app.get('/photos/:t', wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    noStore(res).type('html');
    if (!p) return res.status(404).send(pageMobile({ invalide: true }));
    res.send(pageMobile({ jeton: req.params.t, titre: `Bonjour ${String(p.rec.personne?.nom || '').split(' ')[0]}, vos photos de l’événement` }));
  }));
  app.get('/api/photos/:t', wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien coupé : demandez un nouveau lien à votre responsable.' });
    noStore(res).json(await etatTel(p.id, p.rec));
  }));
  const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
  const envoisParLien = new Map();
  app.post('/api/photos/:t', sameSite, (req, res, next) => up.fields([{ name: 'photo', maxCount: 1 }, { name: 'apercu', maxCount: 1 }])(req, res, err => err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Photo trop lourde (15 Mo maximum).' : 'Envoi impossible.' }) : next()), wrap(async (req, res) => {
    const p = await parJeton(req.params.t);
    if (!p) return res.status(404).json({ error: 'Lien coupé : demandez un nouveau lien à votre responsable.' });
    const cle = String(req.body?.cle || ''), f = req.files?.photo?.[0], ap = req.files?.apercu?.[0];
    if (!clesDe(p.rec).includes(cle)) return res.status(400).json({ error: 'Photo inconnue.' });
    if (!f || !/^image\/(jpeg|png|webp)$/.test(f.mimetype) || f.size < 2000) return res.status(400).json({ error: 'Ce fichier n’est pas une photo.' });
    const n = (envoisParLien.get(p.id) || 0) + 1; envoisParLien.set(p.id, n);
    if (n > 80) return res.status(429).json({ error: 'Trop d’envois sur ce lien.' });
    const rec = (await store.get(COL + '/' + p.id)) || p.rec;
    const hash = crypto.createHash('sha1').update(f.buffer).digest('hex');
    const autre = Object.entries(rec.photos || {}).find(([k, x]) => k !== cle && x?.hash === hash);
    if (autre) return res.status(400).json({ error: `Cette photo a déjà été envoyée pour « ${titreDe(autre[0], rec)} » : prenez-en une autre.` });
    const maintenant = new Date(), recu = maintenant.toISOString();
    /* heure de prise : celle de la photo, jamais dans le futur ni plus de 2 jours avant */
    let pris = Date.parse(req.body?.prisLe);
    if (!pris || pris > maintenant.getTime() + 2 * 6e4 || pris < maintenant.getTime() - 2 * 864e5) pris = maintenant.getTime();
    const ext = f.mimetype === 'image/png' ? 'png' : f.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const { bon: bon0 } = await contexte(p.id);
    const inf = infosPrestation(bon0, await nosLieux());
    const nom = nomFichierPhoto(inf, cle, crypto.randomBytes(3).toString('hex'), ext);
    fs.writeFileSync(path.join(uploadDir, nom), f.buffer);
    await store.set('_assets/' + nom.replace(/\./g, '_'), { nom, type: f.mimetype, octets: f.size, at: recu, par: 'Photo prestation · ' + (rec.personne?.nom || ''), ...assetInfos(inf, p.id, cle, rec) });
    /* l'IA regarde la photo (aperçu JPEG du téléphone, sinon la photo si c'est un JPEG). Sans réponse dans les 20 s : la photo est gardée
       sans avis, et l'avis est posé dès qu'il arrive (l'appli le montre à son prochain affichage). Erreur de l'IA : photo acceptée sans avis. */
    const vue64 = ap && ap.mimetype === 'image/jpeg' && ap.size < 3e6 ? ap.buffer : f.mimetype === 'image/jpeg' ? f.buffer : null;
    let verif = null, suite = null;
    if (ia?.actif && vue64) {
      const q = ia.demander(promptVerif(cle, inf, rec), { images: [vue64.toString('base64')], effort: 'low', maxTokens: 400 }).then(t => { const v = lireVerif(t); return v ? { ...v, at: new Date().toISOString() } : null; }).catch(e => { log.error?.('[photo prestation] vérification IA', e.message); return null; });
      verif = await Promise.race([q, new Promise(ok => setTimeout(() => ok('attente'), delaiIa).unref?.())]);
      if (verif === 'attente') { verif = null; suite = q; }
    }
    const ancienne = rec.photos?.[cle];
    rec.photos = { ...(rec.photos || {}), [cle]: { src: '/media/' + nom, prisLe: new Date(pris).toISOString(), source: String(req.body?.source || '').slice(0, 10), ...(/^(portrait|paysage)$/.test(req.body?.sens || '') ? { sens: req.body.sens } : {}), recuLe: recu, hash, octets: f.size, ...(verif ? { verif } : {}) } };
    if (suite) suite.then(async v => { if (!v) return; const r2 = await store.get(COL + '/' + p.id); if (r2?.photos?.[cle]?.hash !== hash) return; r2.photos[cle].verif = v; await store.set(COL + '/' + p.id, r2); }).catch(() => {});
    if (ancienne?.src) rec.remplacees = [...(rec.remplacees || []), { cle, ...ancienne, remplaceeLe: recu }].slice(-30);
    const { bon } = await contexte(p.id);
    const B = bilan(rec, bon);
    if (B.faites === B.total && !rec.complet) rec.complet = recu;
    await store.set(COL + '/' + p.id, rec);
    await brouillonBlog(p.id).catch(e => log.error?.('[photo prestation] brouillon de blog', e.message));
    audit({ name: rec.personne?.nom || 'téléphone', uid: '' }, 'photo prestation reçue', COL + '/' + p.id, `${titreDe(cle, rec)} (${B.recues}/${B.total + 1})${verif && !verif.ok ? ' · ne correspond pas selon l’IA' : ''}`);
    /* la photo arrive tout de suite sur le portable du responsable */
    if (rec.notifier?.tel) {
      const prenom = String(rec.personne?.nom || '').split(' ')[0];
      const fin = B.faites === B.total && rec.complet === recu ? ` Les ${B.total} photos sont arrivées : ${B.acquise ? 'prime de 15 € acquise' : 'prime NON acquise'}${B.bonus ? ' + bonus 5 €' : ''}.` : cle === bonusDe(rec) ? ` Bonus : ${B.bonus ? '5 € acquis' : 'envoyée trop tard'}.` : '';
      const hs = verif && !verif.ok ? ` ATTENTION : selon l'IA, elle ne correspond pas à la demande${verif.raison ? ' (' + verif.raison.replace(/’/g, "'").slice(0, 120) + ')' : ''}.` : '';
      brevo.sendSms({ to: rec.notifier.tel, content: `Magnolia : photo ${B.recues}/${B.total + 1} de ${prenom} (${bon.client?.nom || 'prestation'}) : ${titreDe(cle, rec).replace(/’/g, "'")}.${hs}${fin} Voir : ${galerieDe(rec.gtoken)}`, tag: 'photo-prestation' }).catch(e => log.error?.('[photo prestation] sms', e.message));
    }
    noStore(res).json({ ok: true, ...(await etatTel(p.id, rec)) });
  }));
  app.get('/galerie-prestation/:g', wrap(async (req, res) => {
    noStore(res).type('html');
    const g = String(req.params.g || '');
    const d = /^[\w-]{20,40}$/.test(g) ? (await store.list(COL)).find(x => x.data?.gtoken === g) : null;
    if (!d) return res.status(404).send(pageGalerie({ invalide: true }));
    const { bon } = await contexte(d.id);
    res.send(pageGalerie({ rec: d.data, bon, B: bilan(d.data, bon) }));
  }));

  /* rappels SMS pendant l'événement (toutes les 5 minutes) */
  /* fin du reportage : les 10 photos sont là, le lien est coupé, ou 30 min après la fin prévue → un SMS avec le lien de la galerie */
  const finieA = (rec, bon, now) => { const date = rec.date || bon.evenement?.date || ''; return clesDe(rec).every(k => rec.photos?.[k]?.src) || !!rec.coupe || (!!date && minutesDepuis(date, now) >= horairesSoiree(bon).fin + 30); };
  const aPhotos = rec => Object.values(rec?.photos || {}).some(f => f?.src);
  const smsFin = (rec, bon) => { const e = bon.evenement || {}; const d = e.date ? new Date(e.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : ''; const n = clesDe(rec).filter(k => rec.photos?.[k]?.src).length;
    return `Magnolia Traiteur : reportage photo terminé${bon.client?.nom ? ' · ' + bon.client.nom : ''}${d ? ' · ' + d : ''}${e.lieu || e.ville ? ' · ' + (e.lieu || e.ville) : ''}${rec.personne?.nom ? ' (photos de ' + rec.personne.nom + ')' : ''}. ${n} photo${n > 1 ? 's' : ''} : ${galerieDe(rec.gtoken)}`; };
  /* les reportages déjà finis le jour de la mise en ligne ne déclenchent pas de SMS. Une seule fois. */
  const migrerFin = (async () => {
    await migrer;
    if (await store.get('_migr/photosFinSms')) return;
    let n = 0; const now = Date.now();
    for (const { id, data: rec } of await store.list(COL)) { if (!rec || rec.finSms || !aPhotos(rec)) continue; const { bon } = await contexte(id); if (finieA(rec, bon, now)) { await store.set(COL + '/' + id, { ...rec, finSms: { at: new Date(now).toISOString(), ancien: true } }); n++; } }
    await store.set('_migr/photosFinSms', { at: new Date(now).toISOString(), n });
  })().catch(e => log.error?.('[photo prestation] migration fin', e.message));
  async function tour(now = Date.now()) {
    let n = 0;
    await migrerFin;
    const tous = await smsTous();
    for (const { id, data: rec } of await store.list(COL)) {
      if (!rec || rec.finSms || !aPhotos(rec) || !rec.gtoken) continue;
      const { bon } = await contexte(id);
      if (!finieA(rec, bon, now)) continue;
      const texte = smsFin(rec, bon), envois = [];
      for (const g of tous) { const x = await brevo.sendSms({ to: g.tel, content: texte, tag: 'photo-prestation' }).catch(e => ({ error: e.message })); envois.push({ nom: g.nom, tel: g.tel, ...(x?.error || x?.skipped ? { erreur: x.error || x.skipped } : {}) }); }
      await store.set(COL + '/' + id, { ...rec, finSms: { at: new Date(now).toISOString(), texte, envois } }); n++;
    }
    for (const { id, data: rec } of await store.list(COL)) {
      if (!rec?.token || rec.coupe) continue;
      const { bon, devis } = await contexte(id);
      if (devis?.statut === 'refuse') continue; /* prestation annulée (2026-12-23) : pas de rappel */
      const r = rappelDu({ ...rec, lien: lienDe(rec.token) }, bon, now);
      if (!r) continue;
      const x = await brevo.sendSms({ to: rec.personne.tel, content: r.texte, tag: 'photo-prestation' }).catch(e => ({ error: e.message }));
      rec.rappels = [...(rec.rappels || []), { at: new Date(now).toISOString(), type: r.type, texte: r.texte, ...(x?.error || x?.skipped ? { erreur: x.error || x.skipped } : {}) }];
      await store.set(COL + '/' + id, rec); n++;
    }
    return n;
  }
  return { tour, completerAnciennes };
}

module.exports = { infosPrestation, nomFichierPhoto, PHOTOS, PHOTOS_V2, PHOTOS_V1, nbDe, listeDe, CLES, BASE, PRIME_CENTS, BONUS_CENTS, RETARD_MAX, minutesHeure, horairesSoiree, minutesDepuis, bilan, rappelDu, primeTexte, pageMobile, pageGalerie, routes };
