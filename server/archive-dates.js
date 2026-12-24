'use strict';
/*
 * Archivage automatique des opportunités dont la date d'événement est passée (Jean-Luc, 2026-12-21) :
 * « si on a dans les nouvelles opportunités ou dans les opportunités en cours des dates d'événements dépassées,
 *   il faut les retirer et les classer automatiquement », avec un avertissement AVANT (« dans 4 jours, ces dates seront déplacées »).
 *
 * Règle :
 *  - concernées : opportunités encore ouvertes (Demande, Devis envoyé, Relance, En discussion, Accord), Nouvelles ou En cours.
 *    Jamais les Réservé, Terminé ni les refusées : ce sont de vraies prestations / des dossiers déjà classés.
 *  - le lendemain de la date de l'événement (heure de Paris), la fiche est archivée (`archive.auto = 'date'`) ;
 *    si elle était encore dans « Nouvelles opportunités », elle y passe aussi en « Déjà traitées » (classee).
 *  - un client signé qui paie par Chorus (après la prestation) reste dans Opps validées jusqu'à son paiement (Jean-Luc, 2026-12-24).
 *  - rien n'est effacé ni envoyé ; « ↩ Désarchiver » la remet, et elle n'est plus jamais archivée toute seule (`archiveDateNon`).
 *  - avertissement : les opportunités concernées dont l'événement tombe dans les 7 prochains jours (aujourd'hui compris).
 */
const OUVERTS = ['demande', 'devis_envoye', 'relance', 'discussion', 'accord']; /* Accord (attente d'acompte) ajouté par Jean-Luc le 2026-12-21 */
const AVANT_JOURS = 7;

const jourParis = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const dateEvt = d => { const x = String(d?.evenement?.date || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : ''; };
const plusJours = (jour, n) => { const t = new Date(jour + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/* opportunité encore ouverte, qui peut être archivée toute seule */
function concernee(d) {
  return !!d && d.type !== 'contact' && !d.supprime && !d.archive && !d.archiveDateNon && !(d.chorus && d.statut === 'accord') && OUVERTS.includes(d.statut || 'demande') && !!dateEvt(d);
}
const aArchiver = (d, auj = jourParis()) => concernee(d) && dateEvt(d) < auj;
/* celles qui seront archivées dans les AVANT_JOURS prochains jours : [{ d, date, jours }] (jours = 0 → archivée demain matin) */
function bientot(L, auj = jourParis(), n = AVANT_JOURS) {
  const fin = plusJours(auj, n - 1);
  return (L || []).filter(d => concernee(d) && dateEvt(d) >= auj && dateEvt(d) <= fin)
    .map(d => ({ d, date: dateEvt(d), jours: Math.round((Date.parse(dateEvt(d)) - Date.parse(auj)) / 864e5) + 1 }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/* un passage : archive toutes les opportunités dont l'événement est passé ; renvoie les fiches archivées */
async function tour(store, now = Date.now()) {
  const auj = jourParis(now), at = new Date(now).toISOString(), faits = [];
  for (const x of await store.list('demandes')) {
    const d = x.data;
    if (!aArchiver(d, auj)) continue;
    const nouvelle = !d.priseEnCharge && !d.classee;
    const suite = { ...d, archive: { at, par: 'Automatique', auto: 'date', dateEvenement: dateEvt(d) } };
    if (nouvelle) Object.assign(suite, { classee: true, classeePar: 'automatique (date de l’événement passée)' });
    await store.set('demandes/' + d.id, suite);
    faits.push({ id: d.id, ref: d.ref || '', nom: d.contact?.nom || '', date: dateEvt(d), nouvelle });
  }
  return faits;
}

module.exports = { OUVERTS, AVANT_JOURS, jourParis, plusJours, dateEvt, concernee, aArchiver, bientot, tour };
