'use strict';
/*
 * Relances de devis AUTOMATIQUES au client (Jean-Luc, 2026-12-18 : « oui je le veux ! ») :
 * un devis envoyé sans réponse ni action de l'équipe depuis 48 h reçoit tout seul la relance suivante,
 * avec les modèles d'Outils › Modèles d'e-mails et de relance :
 *   Relance 1 (relance-j3) → 48 h après le devis, Relance 2 (relance-j7) → 48 h après, Relance 3 · dernière (relance-derniere).
 * Les relances faites à la main comptent : après une relance manuelle, l'automatique envoie la suivante 48 h plus tard.
 *
 * Jamais de relance automatique quand :
 *  - l'interrupteur est coupé (Outils › Modèles, `_relancesDevis/reglages`) ;
 *  - le devis n'est plus « envoyé » (signé, refusé, brouillon…) ou n'a jamais vraiment été envoyé au client
 *    (envoi de la boîte mail en mode essai, devis repris de l'ancien CRM) ;
 *  - l'opportunité est archivée ou n'est plus à « Devis envoyé » / « Relancé » (en discussion, accord, réservé, refusé, terminé) ;
 *  - un membre de l'équipe a agi sur le devis depuis moins de 48 h (modification, envoi, relance, note) ;
 *  - plateaux repas (server/sans-relance.js), date de l'événement passée ou dans moins de 2 jours ;
 *  - client sans e-mail, « ne pas contacter » ou désinscrit des e-mails ;
 *  - 3 relances déjà faites, ou plus de 30 jours sans nouvelle (dossier abandonné).
 * Envois seulement de 9 h à 19 h (heure de Paris), du lundi au samedi, hors jours fériés.
 */
const { derniereAction } = require('./relances');
const SR = require('./sans-relance');

const H48 = 48 * 36e5, J30 = 30 * 864e5;
const NB = 3;
const ETAPES = ['relance-j3', 'relance-j7', 'relance-derniere'];
const OUVERTES = new Set(['devis_envoye', 'relance']);
const PAR_TOUR = 25; /* garde-fou : au plus 25 relances par passage (toutes les 15 min) */

function heureParis(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { h: parseInt(p.hour, 10), dimanche: /^dim/i.test(p.weekday || ''), jour: `${p.year}-${p.month}-${p.day}` };
}
/* créneau d'envoi : 9 h – 19 h, lundi → samedi, hors jours fériés */
function creneauOk(now, feries = () => []) {
  const t = heureParis(now);
  if (t.dimanche || t.h < 9 || t.h >= 19) return false;
  return !feries(+t.jour.slice(0, 4)).includes(t.jour);
}

const vraiEnvoi = d => (d.envois || []).some(e => e && e.at && !e.essai);
/* relances qui comptent : celles du devis + celles notées sur l'opportunité, depuis sa dernière réactivation */
function nbRelances(d, dem) {
  const apres = x => !dem?.reactiveeLe || String(x?.at) > dem.reactiveeLe;
  return (d.relances || []).filter(apres).length + (dem?.relancesNotees || []).filter(r => r && r.modele && apres(r)).length;
}

/* raison de ne pas relancer (texte) ou null si la relance peut partir ; `etape` = index du modèle à envoyer */
function examiner(d, { dem, client, bySlug = new Map(), now = Date.now() } = {}) {
  if (!d || d.statut !== 'envoye') return { raison: 'devis pas à l’état « envoyé »' };
  if (!vraiEnvoi(d)) return { raison: 'jamais envoyé au vrai client' };
  if (dem && (dem.archive || !OUVERTES.has(dem.statut))) return { raison: 'opportunité fermée ou en cours de discussion' };
  if (SR.devisSansRelance(d, bySlug, now)) return { raison: 'plateaux repas' };
  const date = String(d.evenement?.date || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= SR.jourParis(now + 2 * 864e5)) return { raison: 'événement passé ou dans moins de 2 jours' };
  if (!client?.email) return { raison: 'pas d’e-mail' };
  if (client.nePasContacter || client.desinscrit?.email) return { raison: 'client désinscrit' };
  const n = nbRelances(d, dem);
  if (n >= NB) return { raison: 'relances terminées' };
  const t = Date.parse(derniereAction(d) || '');
  if (isNaN(t) || now - t < H48) return { raison: 'action de moins de 48 h' };
  if (now - t > J30) return { raison: 'plus de 30 jours sans nouvelle' };
  return { etape: n, modele: ETAPES[n] };
}

module.exports = { examiner, creneauOk, nbRelances, vraiEnvoi, ETAPES, NB, PAR_TOUR, H48 };
