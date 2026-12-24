'use strict';
/* Conversions hors ligne Google Ads (lancement du nouveau site, 2026-12-13).
   Chaque demande venue d'une annonce garde l'identifiant de clic Google (gclid, champ `visite` de la demande, envoyé
   seulement avec l'accord « publicité » du visiteur). Quand le devis de cette demande est signé — en ligne, accord par
   le commercial ou acompte reçu — on peut le renvoyer à Google Ads : Google sait alors quelle campagne a vraiment vendu.
   Fichier CSV au modèle de Google Ads (Objectifs › Conversions › Importer › Fichier CSV), une ligne par devis signé.
   gbraid / wbraid (clics iPhone sans gclid) : non acceptés par ce modèle de fichier, comptés à part. */

const ENTETE = ['Google Click ID', 'Conversion Name', 'Conversion Time', 'Conversion Value', 'Conversion Currency'];
const NOM_DEFAUT = 'Devis signé – nouveau site';
const JOURS_MAX = 90; /* Google refuse une conversion importée plus de 90 jours après le clic */

/* « 2026-12-13 14:05:00 » à l'heure de Paris (le fuseau est donné en tête du fichier) */
function heureParis(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('sv-SE', { timeZone: 'Europe/Paris', hour12: false }).replace('T', ' ').slice(0, 19);
}
const cellule = v => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const dateSignature = v => v?.signature?.at || v?.accordManuel?.at || v?.accepteLe || '';

/* devis signés dont la demande vient d'un clic Google Ads
   → { lignes: [{ gclid, nom, quand, valeur, numero, client, campagne, entree }], sansGclid, tropVieux } */
function conversionsHorsLigne({ devis = [], demandes = [], totaux, nom = NOM_DEFAUT, depuis = '', maintenant = Date.now() }) {
  const dem = new Map(require('./opps-jointes').recues(demandes.filter(Boolean)).map(d => [d.id, d]));
  const lignes = [], vus = new Set();
  let sansGclid = 0, tropVieux = 0;
  for (const v of devis) {
    if (!v || v.statut !== 'accepte') continue;
    const quand = dateSignature(v);
    if (!quand || (depuis && quand.slice(0, 10) < depuis)) continue;
    const d = (v.demandeOrigine && dem.get(v.demandeOrigine)) || (v.demandeId ? dem.get(v.demandeId) : null), vis = d?.visite || {};
    if (!vis.gclid) { if (vis.gbraid || vis.wbraid) sansGclid++; continue; }
    const clic = d.createdAt ? new Date(d.createdAt).getTime() : NaN;
    if (Number.isFinite(clic) && (new Date(quand).getTime() - clic > JOURS_MAX * 864e5 || maintenant - clic > JOURS_MAX * 864e5)) { tropVieux++; continue; }
    const cle = vis.gclid + '|' + (v.id || v.numero);
    if (vus.has(cle)) continue;
    vus.add(cle);
    lignes.push({ gclid: vis.gclid, nom, quand: heureParis(quand), valeur: (totaux(v).ttcCents / 100).toFixed(2), numero: v.numero || v.id || '', client: v.clientNom || '', campagne: vis.utm_campaign || '', entree: vis.entree || '' });
  }
  lignes.sort((a, b) => a.quand.localeCompare(b.quand));
  return { lignes, sansGclid, tropVieux };
}

/* texte du fichier CSV, au format attendu par Google Ads */
function csv(lignes) {
  return ['Parameters:TimeZone=Europe/Paris', ENTETE.join(','), ...lignes.map(l => [l.gclid, l.nom, l.quand, l.valeur, 'EUR'].map(cellule).join(','))].join('\r\n') + '\r\n';
}

module.exports = { conversionsHorsLigne, csv, heureParis, NOM_DEFAUT, JOURS_MAX };
