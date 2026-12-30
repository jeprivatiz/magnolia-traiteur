'use strict';
/* Droits détaillés des membres de l'équipe (Jean-Luc, 2026-11-24).
   Chaque compte a des cases à cocher ; « Administrateur » donne tout.
   Les anciens comptes gardent ce qu'ils pouvaient faire avant : Manager = Administrateur, Collaborateur = droits courants. */

const DROITS = [
  { k: 'admin', nom: 'Administrateur', aide: 'Peut tout faire, y compris gérer l’équipe et les droits de chacun.' },
  { k: 'toutes', nom: 'Voir toutes les opportunités', aide: 'Sinon, la personne ne voit que ses propres demandes, devis et factures, plus les nouvelles demandes du site que personne n’a encore prises.' },
  { k: 'validees', nom: 'Voir les Opps validées de tout le monde', aide: 'Pour la personne qui prépare les commandes. Marche avec « Voir toutes les opportunités ». Sinon, l’écran Opps validées ne montre que ses propres clients. À ne pas cocher pour un commercial.' },
  { k: 'produits', nom: 'Gérer les produits', aide: 'Catalogue et rubriques : créer, modifier, masquer, supprimer des fiches et leurs photos. (Lieux : le propriétaire choisit les personnes sur l’onglet Lieux.)' },
  { k: 'prix', nom: 'Modifier les prix', aide: 'Prix de vente et coûts de revient du catalogue, tarifs de livraison, de personnel et de vaisselle.' },
  { k: 'fichiers', nom: 'Imports et exports de fichiers', aide: 'Télécharger les fichiers Excel, importer des clients, mettre le catalogue à jour par fichier.' },
  { k: 'diffusion', nom: 'Envois groupés e-mail et SMS', aide: 'Envoyer un e-mail ou un SMS à plusieurs clients d’un coup.' },
  { k: 'factures', nom: 'Factures et règlements', aide: 'Créer et envoyer les factures, noter les paiements, faire un avoir.' },
  { k: 'effacerDevis', nom: 'Effacer des devis', aide: 'Mettre des devis à la corbeille (jamais un devis signé ou facturé).' },
  { k: 'effacerContacts', nom: 'Effacer des contacts et des entreprises', aide: 'Cocher des contacts dans Contacts et les effacer (jamais un contact qui a une demande, un devis ou une facture, annulable), et supprimer une fiche entreprise (ses contacts sont gardés).' },
  { k: 'devisSignes', nom: 'Modifier un devis signé', aide: 'Changer un devis déjà signé par le client.' },
  { k: 'site', nom: 'Photos et textes du site', aide: 'Avis clients et médiathèque. (Photos & textes du site, Pages du site et Blog sont dans « Mon espace perso », réservés à l’Administrateur.)' },
  { k: 'entreprise', nom: 'Mon entreprise', aide: 'SIRET, assurance, banque et IBAN, logo des devis et factures. Réservé à l’Administrateur.', adminSeul: true },
  { k: 'stock', nom: 'Gérer le stock', aide: 'Gestion des stocks : dire ou saisir les entrées et sorties, retours, inventaires, voir l’état du stock et l’historique.' },
  { k: 'outils', nom: 'Modèles de relance et CGV', aide: 'Écran Outils : modèles de relance, CGV et pages légales.' },
  { k: 'equipe', nom: 'Gérer l’équipe', aide: 'Équipe & activité : comptes, droits, alertes, journal, heures de travail. Réservé à l’Administrateur.', adminSeul: true },
];
const CLES = DROITS.map(d => d.k);
/* ce que pouvait faire un « Collaborateur » avant les droits détaillés */
const COLLAB_AVANT = { toutes: true, produits: true, prix: true, diffusion: true, factures: true, site: true, outils: true, stock: true };
/* modèles proposés dans « + Ajouter une personne » */
const MODELES = {
  commercial: { nom: 'Commercial', droits: { diffusion: true, stock: true } },
  produits: { nom: 'Responsable produits', droits: { toutes: true, produits: true, prix: true, site: true, fichiers: true, stock: true } },
  bureau: { nom: 'Assistante / comptabilité', droits: { toutes: true, factures: true, fichiers: true, outils: true, stock: true } },
  admin: { nom: 'Administrateur', droits: { admin: true } },
};

const tout = () => Object.fromEntries(CLES.map(k => [k, true]));
function nettoyer(d) {
  const o = Object.fromEntries(CLES.map(k => [k, !!(d && d[k] === true)]));
  if (o.admin) return tout();
  /* Équipe & activité et Mon entreprise : seulement l'Administrateur (le manager), Jean-Luc 2026-11-27 */
  for (const x of DROITS) if (x.adminSeul) o[x.k] = false;
  return o;
}
/* droits réels d'un compte */
function droitsDe(u) {
  if (!u) return nettoyer({});
  if (u.droits && typeof u.droits === 'object') return nettoyer(u.droits);
  return u.role === 'manager' ? tout() : nettoyer(COLLAB_AVANT);
}
/* comptes dont la personne voit aussi les dossiers (Jean-Luc, 2026-12-23) : identifiants de comptes, sans effet si elle voit déjà tout */
const partageDe = u => (Array.isArray(u?.partage) ? u.partage.filter(x => typeof x === 'string' && x) : []);
const roleDe = d => (d.admin ? 'manager' : 'collab');

module.exports = { DROITS, CLES, MODELES, droitsDe, nettoyer, roleDe, partageDe, COLLAB_AVANT };
