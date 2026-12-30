'use strict';
/*
 * Prestations encore gérées dans Teamleader, à ajouter au tableau « Envoi des avis clients » (Jean-Luc, 2026-12-23).
 * Le fichier est l'export Excel des opportunités acceptées ; il est déposé dans le back-office, jamais dans le dépôt (public).
 * Une ligne = une prestation, reconnue par son numéro Teamleader : réimporter le même export met à jour, ne double jamais.
 * Lecture seule ici (fonctions pures) ; l'enregistrement est dans server/envoi-avis.js, collection `avisTl`.
 */
const { nomPropre, prenomDe } = require('./util');
const H = require('./historique');

const net = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const sansAcc = t => net(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const jourCourt = d => (d ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

/* « Grand pack traiteur » = vaisselle, « Bar à cocktails » = barman : ce n'est pas un repas */
const REPAS_RE = /buffet|cocktail|traiteur|paella|couscous|plat\b|coffret|plateau|acras|accras|bokit|samoussa|bar a (?:foie|huitre|saumon)|repas|sushi|menu|mezze|grillade|gateau|burger|raclette/;
const PAS_REPAS_RE = /(?:grand |petit )?pack traiteur[^,]*|bar a cocktails?|table traiteur/g;
const PERSONNEL_RE = /personne de service|serveur|barman|barmaid|maitre d.hotel|chef a domicile|hotesse/;

function genreTl({ titre = '', options = '', lieu = '' }) {
  const t = (sansAcc(options) + (/^traiteur|\btraiteur\b/.test(sansAcc(titre)) ? ', traiteur' : '')).replace(PAS_REPAS_RE, ' ');
  const repas = REPAS_RE.test(t), personnel = PERSONNEL_RE.test(t);
  if (lieu) return repas ? 'complet' : 'lieu';
  if (repas) return personnel ? 'complet' : 'livraison';
  return personnel ? 'personnel' : 'livraison';
}

/* ce que le client a commandé, pour ne poser de question que là-dessus ; options pas encore choisies = rien n'est supposé */
function partsTl({ titre = '', options = '', lieu = '' }) {
  const t = (sansAcc(options) + (/\btraiteur\b/.test(sansAcc(titre)) ? ', traiteur' : '')).replace(PAS_REPAS_RE, ' ');
  return { lieu: !!lieu, repas: REPAS_RE.test(t), personnel: PERSONNEL_RE.test(sansAcc(options)), animation: /\bdj\b|\banimation|magicien|musicien/.test(sansAcc(options)) };
}

const accents = e => e.replace(/^Evenement/, 'Événement').replace(/bapteme/i, m => (m[0] === 'B' ? 'Baptême' : 'baptême')).replace(/^Assemblee generale/, 'Assemblée générale').replace(/^Pacs/, 'PACS');

/* lignes du tableur (la première = titres) → { prestations, ecartes: [{ nom, date, raison }] } */
function lire(lignes, { auj }) {
  const titres = (lignes[0] || []).map(net), pos = H.colonnesDe(titres), cle = titres.map(sansAcc);
  const iNum = cle.findIndex(t => /^n[°o]?$/.test(t) || t === 'numero'), iContact = cle.findIndex((t, i) => t === 'contact' && i !== pos.client), iOptions = cle.findIndex(t => /^(\d+ )?options?$/.test(t));
  const iAdresse = cle.findIndex(t => /^client ?: ?rue/.test(t));
  if (pos.client == null || pos.dateEvt == null || iNum < 0 || (pos.email == null && pos.emailContact == null)) return null;
  const prestations = [], ecartes = [], vus = new Set();
  for (const l of lignes.slice(1)) {
    if (!l || !l.some(v => net(v))) continue;
    const a = H.lireAffaire(l, pos), g = i => (i == null || i < 0 ? '' : net(l[i]));
    const contact = g(iContact), client = g(pos.client), date = a.dateEvt, numero = g(iNum).replace(/\D/g, ''), lieuBrut = g(pos.lieu), titre = g(pos.titre);
    /* société : un contact est indiqué à côté, ou une adresse de société, ou un nom d'un seul mot */
    const societe = contact || g(iAdresse) || !/\s/.test(client) ? client : '';
    const nom = contact ? nomPropre(contact) : societe || nomPropre(client);
    const ecarter = raison => ecartes.push({ nom: nom || client || 'Sans nom', date, raison });
    if (a.statut !== 'gagnee') { ecarter(a.statut === 'perdue' ? 'refusée dans Teamleader' : 'pas encore acceptée dans Teamleader'); continue; }
    if (!numero) { ecarter('pas de numéro Teamleader'); continue; }
    if (!date) { ecarter('pas de date d’événement'); continue; }
    if (date < auj) { ecarter(`événement passé (${jourCourt(date)})`); continue; }
    if (/reporte|en attente|annule/.test(sansAcc(lieuBrut))) { ecarter('notée « reportée / en attente »'); continue; }
    if (/^degustation/.test(sansAcc(titre))) { ecarter('simple dégustation'); continue; }
    /* l'adresse du contact passe avant celle de la société */
    const mails = [a.email, ...a.autresEmails], mc = g(pos.emailContact).toLowerCase(), email = mails.includes(mc) ? mc : a.email;
    if (!email) { ecarter('pas d’e-mail'); continue; }
    if (vus.has(email + date)) { ecarter('déjà dans le fichier, même client et même date'); continue; }
    vus.add(email + date);
    const lieu = /lieu du client|a nous de trouver|non_trouve|abonne/.test(sansAcc(lieuBrut)) ? '' : a.lieu;
    const prenom = societe && !contact ? '' : prenomDe(nom);
    prestations.push({ numero, date, nom, prenom: prenom.length > 1 ? prenom : '', societe, email, tel: a.tel, telE164: a.telE164, evenement: accents(a.evenement), lieu, commercial: a.commercial, parts: partsTl({ titre, options: g(iOptions), lieu }), genre: /a nous de trouver/.test(sansAcc(lieuBrut)) ? 'complet' : genreTl({ titre, options: g(iOptions), lieu }) });
  }
  return { prestations, ecartes };
}

module.exports = { lire, genreTl };
