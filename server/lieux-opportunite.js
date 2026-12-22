'use strict';
/* Lieux affichés en haut des cartes d'opportunités (Jean-Luc, 2026-12-17) :
   « Lieu choisi par le client » = le lieu qu'il a demandé (sélection du site, e-mail 1001 Salles / ABC Salles, compte rendu d'appel…)
   « Lieu envoyé » = les lieux présents dans les devis déjà envoyés (calculés par lieuxDuDevis, comme la carte du lieu sur le devis). */
const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* nom écrit par le client → nom de notre fiche lieu quand on la reconnaît, sinon le nom tel quel */
function nomPropreLieu(nom, lieux = [], trouver = null) {
  const q = norm(nom);
  if (q.length < 3) return '';
  const l = (trouver && trouver(nom)) || lieux.find(x => norm(x.nom) === q)
    || lieux.find(x => { const m = norm(x.nom); return m.length >= 6 && (' ' + q + ' ').includes(' ' + m + ' '); })
    || lieux.find(x => q.length >= 6 && (' ' + norm(x.nom) + ' ').includes(' ' + q + ' '));
  return l ? l.nom : String(nom).trim().slice(0, 120);
}

function sansDoublons(noms) {
  const vus = new Set(), out = [];
  for (const n of noms) { const k = norm(n); if (k && !vus.has(k)) { vus.add(k); out.push(n); } }
  return out;
}

/* d = demande ; devisDem = devis de cette demande ; lieux = fiches lieux ; trouver(nom) = recherche par nom ou « Autres noms » (boîte mail) */
function lieuxChoisis(d, devisDem = [], lieux = [], trouver = null) {
  const noms = [];
  const parSlug = slug => (lieux.find(l => l.slug === slug) || {}).nom;
  for (const l of d.lignes || []) { const m = /^lieu-(.+)$/.exec(String(l.slug || l.produit || '')); if (m) noms.push(parSlug(m[1]) || l.titre || ''); }
  /* lieu fermé remplacé : le client avait choisi l'ancien */
  if (d.lieuRemplace?.de) noms.push(d.lieuRemplace.de);
  if (d.lieuDemande) noms.push(d.lieuDemande);
  if (d.evenement?.lieu) noms.push(d.evenement.lieu);
  if (d.lieuIntrouvable?.nomLu) noms.push(d.lieuIntrouvable.nomLu);
  if (d.petitBudget?.lieu) noms.push(d.petitBudget.lieu);
  /* anciennes demandes reçues par e-mail (avant le champ lieuDemande) : le devis de l'IA porte le lieu demandé dans « lieu de l'événement » */
  if (!noms.length && !d.lieuRemplace) {
    for (const v of devisDem) if (v.ticketId && !v.premierPrix && !v.complementaire && v.separe !== 'traiteur' && v.evenement?.lieu) { noms.push(v.evenement.lieu); break; }
  }
  return sansDoublons(noms.map(n => nomPropreLieu(n, lieux, trouver)).filter(Boolean));
}

const devisEnvoye = v => !!v && (v.statut && v.statut !== 'brouillon' || !!v.envoyeLe);

module.exports = { lieuxChoisis, nomPropreLieu, devisEnvoye, sansDoublons, norm };
