'use strict';
/* Commande directe des plateaux repas (Jean-Luc, 2026-12-01) : pas de demande de devis pour les plateaux.
   Le client indique sa date, son adresse complète et choisit son paiement (virement dès maintenant ; carte bancaire dès qu'un
   lien de paiement ou Stripe est branché). La commande devient aussitôt un devis « accepté » (statut 'accepte') : la cuisine est
   prévenue (CRM › Plateaux repas, alerterPlateaux) et la page de la commande (/devis/:token) montre comment régler.
   Plus tard : « client en compte » (paiement sur facture), quand il y aura des clients en compte. */
const { esc, euros, dateFr } = require('./util');

/* Créneaux de livraison des plateaux (Jean-Luc, 2026-12-03) : le client choisit 10 h – 11 h ou 11 h – 12 h */
const CRENEAUX = ['Livraison entre 10 h et 11 h', 'Livraison entre 11 h et 12 h'];
const HORAIRE = 'Livraison entre 10 h et 12 h';
const creneau = v => CRENEAUX.includes(v) ? v : HORAIRE;
/* espèces à la livraison (Jean-Luc, 2026-12-01) : le livreur encaisse ; 1 000 € au plus (paiement en espèces à un professionnel) */
const ESPECES = 'Espèces à la livraison';
const APPOINT = 'Merci de prévoir l’appoint si possible.';
const PLAFOND_ESPECES_CENTS = 100000;
const NOMS = { carte: 'carte bancaire', virement: 'virement instantané', especes: 'espèces à la livraison', compte: 'client en compte (facture à 30 jours)', bon: 'bon d’achat (rien à régler)' };
const nomPaiement = k => NOMS[k] || NOMS.virement;
/* interrupteur du back-office (CRM › Plateaux repas, Jean-Luc 2026-12-01) : réglage du site especesPlateaux, activé par défaut */
const especesActif = (R = {}) => R.especesPlateaux !== false;
/* même interrupteur pour le virement (Jean-Luc, 2026-12-03) : réglage virementPlateaux, activé par défaut */
const virementActif = (R = {}) => R.virementPlateaux !== false;
/* carte bancaire (Jean-Luc, 2026-12-03) : interrupteur cartePlateaux, activé par défaut ; proposée seulement s'il y a aussi un lien de paiement */
const carteActif = (R = {}) => R.cartePlateaux !== false;
/* paiement client en compte (Jean-Luc, 2026-12-05) : interrupteur comptePlateaux, activé par défaut ; toujours réservé aux clients en compte (code du compte) */
const compteActif = (R = {}) => R.comptePlateaux !== false;
const HEURE_LIMITE = 12; /* commande la veille avant midi pour le lendemain */
const https = u => /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';

/* première date de livraison possible : demain si on commande avant midi (heure de Paris), sinon après-demain */
/* Jours de livraison des plateaux repas (Jean-Luc, 2026-12-02) : pas de livraison le dimanche ; le samedi, seulement
   les plateaux du monde (origine non française : chinois, indien, libanais, antillais, espagnol, japonais…).
   L'origine vient du champ `origine` du plateau, sinon de la parenthèse à la fin de son nom. Origine inconnue = pas le samedi. */
const JOURS_TEXTE = 'Livraison du lundi au samedi, pas le dimanche. Le samedi, seulement nos plateaux du monde (chinois, indien, libanais, antillais, espagnol, japonais, italien, grec…) et notre plateau de fruits de mer.';
const origineDe = p => String(p?.origine || (String(p?.titre || '').match(/\(([^)]*)\)\s*$/) || [])[1] || '').trim().toLowerCase();
const duMonde = p => { const o = origineDe(p); return !!o && !/fran[cç]ais|france/.test(o); };
/* livré le samedi : plateaux du monde, et les plateaux marqués `samedi: true` (plateau de fruits de mer pour 2, Jean-Luc 2026-12-02) */
/* coffret à partager du monde (antillais, italien, libanais, chinois, sushis…, d'après son nom) : livré aussi le samedi (2026-12-03) */
const COFFRET_MONDE = /antillais|cr[ée]ole|bokit|italien|libanais|chinois|japonais|sushi|mexicain|indien|n[ée]palais|espagnol|grec|oriental|asiatique|tha[iï]/i;
const livreSamedi = p => p?.samedi === true || duMonde(p) || (!!p && (p.rubrique === 'coffrets-plateaux' || (p.autresRubriques || []).includes('coffrets-plateaux')) && COFFRET_MONDE.test(String(p.titre || '')));
const jourSemaine = date => /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? new Date(date + 'T12:00:00Z').getUTCDay() : -1;
/* message d'erreur si ces plateaux ne peuvent pas être livrés ce jour-là ('' sinon) ; nomDe : nom affiché d'un plateau */
function regleJour(date, plateaux = [], nomDe = p => p?.titre || '') {
  const j = jourSemaine(date);
  if (j === 0) return 'Nous ne livrons pas les plateaux repas le dimanche. Merci de choisir un autre jour de livraison (du lundi au samedi).';
  if (j === 6) {
    const fr = plateaux.filter(p => p && !livreSamedi(p));
    if (fr.length) return `Le samedi, nous livrons seulement nos plateaux du monde (chinois, indien, libanais, antillais, espagnol, japonais, italien, grec…) et notre plateau de fruits de mer. ${fr.length > 1 ? 'Ces plateaux ne sont pas livrés' : 'Ce plateau n’est pas livré'} le samedi : ${[...new Set(fr.map(nomDe))].join(', ')}. Choisissez un autre jour de livraison, ou un plateau du monde.`;
  }
  return '';
}
function dateMin(now = Date.now()) {
  const h = +new Date(now).toLocaleTimeString('fr-FR', { hour: '2-digit', hour12: false, timeZone: 'Europe/Paris' }).slice(0, 2);
  const jours = h < HEURE_LIMITE ? 1 : 2;
  return new Date(now + jours * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
}

/* moyens de paiement proposés sur le site */
function moyens(R = {}) {
  const P = R.paiement || {};
  return {
    carte: https(P.lien) || '', /* lien de paiement par carte (SumUp, Stripe…) de Mon entreprise › Banque et paiement */
    virement: { titulaire: P.titulaire || R.entreprise?.raisonSociale || 'Magnolia Traiteur', banque: R.entreprise?.banque || '', iban: P.iban || '', bic: P.bic || '' },
  };
}

/* bloc « Régler ma commande » (page de la commande et e-mail) */
const PC = require('./paiement-carte');
function lienCarte(base, d, email, mail) {
  const l = PC.lien({ base, type: 'devis', token: d.token, ref: d.numero, email });
  return l.startsWith('/') && mail ? PC.site() + l : l;
}
function blocHtml(d, R, ttcCents, { mail = false, email = '' } = {}) {
  const c = d.commandeDirecte; if (!c) return '';
  const M = moyens(R), V = M.virement;
  const S = mail ? {
    box: 'style="border:2px solid #b8913a;border-radius:10px;padding:16px 18px;margin:16px 0;background:#fbf8f1"', h: 'style="margin:0 0 8px;font-size:17px;color:#1d3b2f"',
    btn: 'style="background:#b8913a;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block;font-weight:700"',
    vir: 'style="background:#fff;border:1px solid #e7e1d3;border-radius:8px;padding:10px 12px;margin:10px 0;font-size:14px;line-height:1.6"',
  } : { box: 'class="pay-box" id="bon"', h: 'class="pay-h"', btn: 'class="btn btn-or"', vir: 'class="virement"' };
  /* commande entièrement offerte par un bon d'achat (Jean-Luc, 2026-12-18) : rien à régler */
  if (c.paiement === 'bon' || ttcCents <= 0) return `<div ${S.box}><p ${S.h}><b>🎁 Commande offerte : rien à régler</b></p><p>Votre bon d’achat couvre toute la commande, livraison comprise. Elle est enregistrée pour le <b>${esc(dateFr(d.evenement?.date))}</b>, ${esc((d.evenement?.horaire || HORAIRE).toLowerCase())}.</p></div>`;
  if (d.regle || c.payeLe) return `<div ${S.box}><p ${S.h}><b>✓ Commande réglée</b></p><p>Merci ! Votre règlement de ${euros(ttcCents)} est bien reçu.</p></div>`;
  if (c.paiement === 'compte') return `<div ${S.box}><p ${S.h}><b>💳 Client en compte : ${euros(ttcCents)} TTC</b></p>
    <p>Votre commande est enregistrée pour le <b>${esc(dateFr(d.evenement?.date))}</b>, ${esc((d.evenement?.horaire || HORAIRE).toLowerCase())}. Rien à régler maintenant : la facture vous est envoyée, payable à 30 jours.</p></div>`;
  if (c.paiement === 'especes') return `<div ${S.box}><p ${S.h}><b>💵 Paiement en espèces à la livraison : ${euros(ttcCents)} TTC</b></p>
    <p>Votre commande est enregistrée pour le <b>${esc(dateFr(d.evenement?.date))}</b>, ${esc((d.evenement?.horaire || HORAIRE).toLowerCase())}. Vous réglez <b>${euros(ttcCents)}</b> en espèces au livreur, à la remise des plateaux. <b>${esc(APPOINT)}</b></p></div>`;
  const carte = c.paiement === 'carte' && M.carte;
  const virement = `<div ${S.vir}><p style="margin:0 0 4px"><b>${carte ? 'Ou par virement instantané' : 'Par virement instantané (paiement immédiat)'}</b></p>${V.iban
    ? `Titulaire : <b>${esc(V.titulaire)}</b><br>${V.banque ? `Banque : ${esc(V.banque)}<br>` : ''}IBAN : <b style="font-family:monospace">${esc(V.iban)}</b><br>${V.bic ? `BIC : <b>${esc(V.bic)}</b><br>` : ''}`
    : 'Nos coordonnées bancaires vous sont envoyées par e-mail par notre équipe.<br>'}Référence à indiquer : <b>${esc(d.numero || '')}</b></div>`;
  return `<div ${S.box}><p ${S.h}><b>Règlement de votre commande : ${euros(ttcCents)} TTC</b></p>
    <p>Votre commande est enregistrée pour le <b>${esc(dateFr(d.evenement?.date))}</b>, ${esc((d.evenement?.horaire || HORAIRE).toLowerCase())}.${carte ? ' Réglez-la dès maintenant par carte bancaire ou par virement instantané.' : ' Réglez-la dès maintenant par <b>virement instantané</b> depuis votre banque, avec la référence ci-dessous.'}</p>
    ${carte ? `${mail ? '' : PC.rappelMontant(ttcCents)}<p><a ${S.btn} href="${esc(lienCarte(M.carte, d, email, mail))}" rel="noopener">💳 Payer ${euros(ttcCents)} par carte</a></p>${mail ? PC.rappelMontant(ttcCents, { mail: true }) : ''}` : ''}${virement}</div>`;
}

/* Coffrets et plateaux à partager vendus avec les plateaux repas (Jean-Luc, 2026-12-03) : vus depuis la page Plateaux repas
   (adresse /plateaux-repas/<fiche>), ils se commandent comme les plateaux : même panier, paiement immédiat, même commande,
   même bon de commande, pas de devis. Ailleurs sur le site (rubrique Coffrets & plateaux), ils restent dans le parcours devis.
   Une ligne de « Ma sélection » ajoutée dans ce contexte porte avecPlateaux: true ; le serveur vérifie que la fiche y a droit. */
const RUB_COFFRETS = 'coffrets-plateaux';
const MIN_CMD_COFFRETS = 10000; /* même minimum que les plateaux : 100 € TTC de commande (ou 3 plateaux repas) */
/* coffret de la rubrique Coffrets & plateaux (qu'il soit proposé ou non avec les plateaux repas) */
const estCoffret = p => !!p && !(+p.minCommandeCents > 0) && !p.fusionneDans && (p.rubrique === RUB_COFFRETS || (p.autresRubriques || []).includes(RUB_COFFRETS));
/* Jean-Luc (2026-12-03) : case « Proposé avec les plateaux repas » (champ `horsPlateaux` = retiré de la page Plateaux repas
   seulement ; il reste dans la rubrique Coffrets & plateaux et sur les devis). Géré depuis Back-office › Plateaux repas. */
const coffretAvecPlateaux = p => estCoffret(p) && p.statut !== 'masque' && p.prixCents != null && p.horsPlateaux !== true;
/* coffret ou plateau à partager (d'après l'unité, sinon le nom) */
const partageDe = p => /coffret/i.test(p?.unite || '') || (!/plateau/i.test(p?.unite || '') && /^coffret/i.test(String(p?.titre || '').replace(/\*\*/g, ''))) ? 'coffret' : 'plateau';
/* minimum de commande d'une ligne : celui de la fiche (plateaux), ou celui des plateaux pour un coffret pris avec les plateaux */
const minCmdLigne = (l, p) => +p?.minCommandeCents > 0 ? +p.minCommandeCents : (l && (l.avecPlateaux === true || l.avecPl === true) && coffretAvecPlateaux(p) ? MIN_CMD_COFFRETS : 0);
/* « 3 plateaux repas et 2 coffrets à partager » */
const quoiCommande = (nbPl, nbAutres) => [nbPl ? `${nbPl} plateau${nbPl > 1 ? 'x' : ''} repas` : '', nbAutres ? `${nbAutres} coffret${nbAutres > 1 ? 's' : ''} à partager` : ''].filter(Boolean).join(' et ') || 'votre commande';

/* « Comment devenir client en compte ? » (Jean-Luc, 2026-12-03 : les règles « 20 commandes » et « 20 plateaux » sont supprimées),
   affiché au règlement des plateaux */
const COMPTE_INFO = ['en signant un mandat de prélèvement SEPA : vos factures sont prélevées automatiquement à leur échéance, sans chèque à déposer,', 'ou en déposant à notre service comptabilité un chèque de caution, qui n’est pas encaissé, du montant des commandes que vous souhaitez passer chaque mois (1 000 € minimum).'];
/* plateau À PARTAGER (Jean-Luc, 2026-12-08) : le plateau de fruits de mer pour 2 n'est pas un plateau individuel : il est montré
   dans « Nos coffrets à partager » de la page Plateaux repas et ne demande pas de prénom par sac. */
const A_PARTAGER = ['plateau-fruits-de-mer-pour-2'];
const aPartager = p => !!p && (p.aPartager === true || A_PARTAGER.includes(p.slug || p.id));
/* plateaux repas OU carte événementielle (Jean-Luc, 2026-12-08) : jamais les deux sur une même demande ni un même devis.
   Côté plateaux = plateau repas (minimum de commande) ou coffret pris avec les plateaux. */
const MIXTE = 'Les plateaux repas et notre carte événementielle se commandent séparément : retirez l’un ou l’autre de votre sélection, puis envoyez une demande pour chacun.';
const cotePlateaux = (l, p) => minCmdLigne(l, p) > 0;
const mixte = paires => new Set(paires.filter(([, p]) => p).map(([l, p]) => cotePlateaux(l, p))).size > 1;
module.exports = { MIXTE, cotePlateaux, mixte, A_PARTAGER, aPartager, RUB_COFFRETS, MIN_CMD_COFFRETS, estCoffret, partageDe, coffretAvecPlateaux, minCmdLigne, quoiCommande, CRENEAUX, creneau, COMPTE_INFO, JOURS_TEXTE, origineDe, duMonde, livreSamedi, jourSemaine, regleJour, HORAIRE, HEURE_LIMITE, ESPECES, APPOINT, PLAFOND_ESPECES_CENTS, nomPaiement, especesActif, virementActif, carteActif, compteActif, dateMin, moyens, blocHtml };
