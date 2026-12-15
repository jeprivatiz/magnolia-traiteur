'use strict';
/* Deux devis séparés, lieu et traiteur (Jean-Luc, 2026-12-15) :
   « Quand on a une demande qui vient de 1001 Salles et d'ABC Salles, et qui a du traiteur dedans […], il faut lui envoyer
   2 propositions. Une proposition uniquement avec le lieu et une proposition uniquement avec le traiteur. »
   1001 Salles et ABC Salles sont des portails de LIEUX (1001 Traiteurs, lui, ne fait que du traiteur : non concerné).
   Le devis du lieu garde la ligne du lieu (et ses suppléments) ; tout le reste (buffets, boissons, personnel, matériel…)
   part dans le devis traiteur. Les deux partent ensemble, dans un seul e-mail (comme « Envoyer les N devis »). */
const SECTIONS = require('../public/js/devis-sections.js');

const PORTAILS_LIEU = new Set(['1001 salles', 'abc salles']);
/* nom du portail déjà normalisé par nomPortail de boite-mail.js (« 1001 Salles » → « 1001 salles ») */
const portailLieu = p => PORTAILS_LIEU.has(String(p || '').trim().toLowerCase().replace(/\s+/g, ' '));

/* coupe les lignes d'un devis en { lieu, traiteur } ; trouver(slug) = fiche du catalogue */
function couper(lignes, trouver) {
  const lieu = [], traiteur = [];
  let prec = null;
  for (const l of lignes || []) {
    if (SECTIONS.estTitre(l)) continue; /* les titres sont refaits par ranger() */
    const k = SECTIONS.sectionDe(l, trouver);
    const estL = SECTIONS.estLieu(l) || k === 'lieu' || (l.supplement && prec === lieu);
    const dest = SECTIONS.estNote(l) ? (prec || traiteur) : estL ? lieu : traiteur;
    dest.push(l);
    if (!SECTIONS.estNote(l)) prec = dest;
  }
  return { lieu: SECTIONS.ranger(lieu, trouver), traiteur: SECTIONS.ranger(traiteur, trouver) };
}
const aDesLignes = L => (L || []).some(l => l && l.type !== 'titre');

/* faut-il deux devis ? portail de lieux + un de nos lieux + au moins une ligne traiteur */
function aSeparer({ portail, lieu, lignes, trouver }) {
  if (!lieu || !portailLieu(portail)) return null;
  const c = couper(lignes, trouver);
  return aDesLignes(c.lieu) && aDesLignes(c.traiteur) ? c : null;
}

const titres = lieu => ({ lieu: `Location du lieu « ${lieu.nom} »`, traiteur: 'Proposition traiteur' });

module.exports = { portailLieu, couper, aSeparer, titres, PORTAILS_LIEU };
