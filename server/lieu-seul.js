'use strict';
/* Lieu seul (Jean-Luc, 2026-12-30) : « il ne faut pas mettre dans l'agenda automatiquement ou faire un bon de commande pour un client
   lorsqu'il a payé un lieu, qu'on n'a pas de personnel dessus, ni de livraison, ni de traiteur, et qu'il n'y a rien ».
   Un devis est « lieu seul » quand il contient un lieu et rien que Magnolia doive préparer, livrer ou faire faire par quelqu'un.
   Restent dans le lieu : nettoyage, heure supplémentaire de la salle, croisière, caution, remise, et le régisseur DU LIEU
   (« RÉGISSEUR LIEU », « RÉGISSEUR PÉNICHE »). Un régisseur Magnolia, un vigile, un cadeau à apporter comptent comme une prestation.
   Dans le doute la réponse est non : un bon de trop vaut mieux qu'une prestation oubliée.
   La demande d'avis (server/envoi-avis.js) ne passe pas par ici : elle part pour tout le monde, lieu seul compris. */
const S = require('../public/js/devis-sections.js');
const { norm } = require('./util');

const net = t => norm(String(t || '').replace(/\*\*/g, '')).replace(/[^a-z0-9]+/g, ' ').trim().replace(/^((offerte?|remise|option)s? )+/, '');
/* quelque chose à préparer, à livrer ou quelqu'un à envoyer, même écrit à la main dans une ligne de lieu */
const TRAVAIL = /\b(livraisons?|livre[er]?s?|recuperation|traiteur|buffets?|cocktails?|repas|menus?|plateaux?|canapes?|petits? fours?|desserts?|gateaux?|boissons?|softs?|vins?|champagnes?|bieres?|glacons?|brunch|dejeuners?|diners?|aperitif|open bar|serveu(r|se)s?|personnels?|personnes? de service|barman|barmen|maitres? d hotel|hotes?|hotesses?|cuisiniers?|vigiles?|securite|dj|animations?|photobooth|photographe|magicien|decorat(ion|eur|rice)|vaisselle|nappes?|nappage|mobilier|tables?|chaises?|mange debout|sono|sonorisation|enceintes?|micros?|videoprojecteur|ecran|pack)\b/;
const REGISSEUR_LIEU = /^regisseurs? (du |de la |de l )?(lieu|peniche|bateau|salle|loft|espace)\b/;
const INCLUS = /\b(nettoyage|menage|croisiere|escale|navigation|a quai|caution|depot de garantie|frais de dossier|arrondi|heures? supp(lementaires?)?)\b/;
const NOM_LIEU = /^(l |la |le |les )?(belle |petite? )?(peniche|loft|manoir|villa|yacht|bateau)\b|\bprivatisation\b|\blocation (de |d |du |des )?(la |une |un |l )?(salle|lieu|espace|peniche|bateau|loft)\b/;

/* noms de nos lieux, avec et sans article */
const nomsLieux = lieux => [...new Set((lieux || []).flatMap(l => { const n = net(l?.nom); return [n, n.replace(/^(le|la|les|l) /, '')]; }).filter(n => n.length >= 6))];

/* 'lieu' | 'inclus' | 'autre' ; noms = nomsLieux(...) */
function genreLigne(l, noms) {
  if (S.estLieu(l)) return 'lieu';
  if (l.personnel || l.livraison || l.unite === 'km' || l.cadeau || l.produit || l.slug) return 'autre';
  const t = net(l.designation);
  if (REGISSEUR_LIEU.test(t)) return 'inclus';
  if (/\bregisseurs?\b/.test(t)) return 'autre';
  const nom = noms.some(n => ` ${t} `.includes(` ${n} `));
  /* « Tarif sans traiteur - Le Loft… » est bien la location du lieu */
  if (TRAVAIL.test(t.replace(/\b(sans|hors) traiteur\b/g, ' '))) return 'autre';
  if (INCLUS.test(t)) return nom && !/^(frais|heures?|croisiere|escale|\d)/.test(t) ? 'lieu' : 'inclus';
  if (nom || NOM_LIEU.test(t)) return 'lieu';
  return Number(l.puCents) < 0 ? 'inclus' : 'autre';
}
/* noms de personnes ou bon rempli à la main : quelqu'un travaille sur cet événement */
const aDuMonde = bon => !!bon && ['regisseurs', 'livreurs', 'personnel', 'recuperateurs'].some(k => (bon[k] || []).some(p => p?.nom));

function lieuSeul(devis, { noms = [], bon = null } = {}) {
  if (!devis || devis.commandeDirecte || aDuMonde(bon)) return false;
  const G = (devis.lignes || []).filter(l => l && l.type !== 'titre').map(l => genreLigne(l, noms));
  return G.includes('lieu') && !G.includes('autre');
}
/* lieu d'un devis = un de nos lieux (péniche, loft…) : son adresse n'est pas celle du client */
const chezNous = (lieu, noms) => { const t = net(lieu); return !!t && noms.some(n => ` ${t} `.includes(` ${n} `)); };
module.exports = { chezNous, genreLigne, lieuSeul, nomsLieux, aDuMonde };
