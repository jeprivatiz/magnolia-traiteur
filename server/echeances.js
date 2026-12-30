'use strict';
/* Échéances des bons de commande et des déroulés clients (Jean-Luc, 2026-12-14) :
   - « À réaliser » (écran Bon de commande) : chaque événement confirmé apparaît 7 jours avant sa date
     (événement le 17 janvier → à faire le 10), tant que son bon de commande n'est pas rempli (enregistré) ;
   - « À envoyer » (écran Déroulé client) : dès que le bon est rempli, le client passe dans le déroulé à vérifier et envoyer,
     échéance 6 jours avant (un jour de décalage). L'envoi au client reste TOUJOURS un clic humain après relecture.
   Les commandes de plateaux repas ne sont pas concernées (elles ont leur propre écran), ni un lieu seul (server/lieu-seul.js,
   Jean-Luc, 2026-12-30) : rien à préparer, donc rien à faire, sauf si la case est cochée à la main dans « Opps validées ». */
const JOURS_BON = 7, JOURS_DEROULE = 6, JOURS_URGENT = 3; /* urgent (rouge qui clignote) à J-3 et moins (Jean-Luc, 2026-12-14) */
const estDate = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
function moinsJours(date, n) {
  if (!estDate(date)) return '';
  const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}
/* nombre de jours entre deux dates AAAA-MM-JJ (b − a) */
const ecart = (a, b) => estDate(a) && estDate(b) ? Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5) : 0;
const enJeu = (d, auj) => d && d.confirme && !d.retire && (!d.plateaux || d.etat?.demande || d.etat?.deroule) && estDate(d.date) && d.date >= auj;
const parDate = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.client || '').localeCompare(String(b.client || ''), 'fr');
/* liste = lignes de GET /api/admin/prepa (devisId, date, confirme, retire, plateaux, bon, deroule) ; auj = AAAA-MM-JJ (heure de Paris) */
function echeances(liste = [], auj) {
  const aRealiser = [], aEnvoyer = [], attenteBon = [];
  for (const d of liste) {
    if (!enJeu(d, auj)) continue;
    const eb = moinsJours(d.date, JOURS_BON), ed = moinsJours(d.date, JOURS_DEROULE);
    /* cases d'« Opps validées » (Jean-Luc, 2026-12-24) : demande = bon mis à faire sans attendre J-7 ; deroule = déroulé mis à envoyer sans attendre le bon ;
       derouleFait = déjà fait hors du site ; commande = « Bon de commande préparé » coché à la main */
    const e = d.etat || {}, bonFait = !!d.bon || !!e.commande, drFait = !!e.derouleFait || (!!d.deroule && d.deroule.statut !== 'annule');
    if (!bonFait && (e.demande || (!d.plateaux && !d.lieuSeul && eb <= auj))) aRealiser.push(d);
    if (drFait) continue;
    if (e.deroule || (bonFait && !d.plateaux && (!d.lieuSeul || d.bon))) aEnvoyer.push(d);
    else if (!bonFait && !d.plateaux && !d.lieuSeul && ed <= auj) attenteBon.push(d);
  }
  const urgent = d => ecart(auj, d.date) <= JOURS_URGENT;
  return { aRealiser: aRealiser.sort(parDate), aEnvoyer: aEnvoyer.sort(parDate), attenteBon: attenteBon.sort(parDate), urgentBon: aRealiser.filter(urgent), urgentDeroule: aEnvoyer.filter(urgent) };
}
/* texte de l'échéance : « À faire aujourd'hui », « En retard de 2 jours », « À faire avant le … » (retard = rouge) */
function etatEcheance(echeance, auj) {
  const n = ecart(echeance, auj);
  return { echeance, retard: n > 0 ? n : 0, aujourdhui: n === 0, avance: n < 0 ? -n : 0 };
}
module.exports = { JOURS_URGENT, JOURS_BON, JOURS_DEROULE, moinsJours, ecart, echeances, etatEcheance };
