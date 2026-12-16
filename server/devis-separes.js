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

/* Le client a-t-il LUI-MÊME demandé du traiteur ? (Jean-Luc, 2026-12-16, Mael Genevois / ABC Salles : « elle demande normalement
   qu'une salle ») 1001 Salles et ABC Salles ne proposent pas de traiteur : sur ces portails, l'IA ne compose une commande que si
   le client écrit lui-même « traiteur », « restauration », « nourriture »… Les lignes « non », « pas de », « sans », « aucun »
   (cases du formulaire du portail) et les pieds de page du portail ne comptent pas. */
const MOTS_TRAITEUR = /\b(traiteurs?|restauration|catering|prestations?\s+culinaires?|nourriture|plateaux?[\s-]repas)\b/i;
/* « une salle pour un cocktail / un dîner / un repas » décrit l'ÉVÉNEMENT, pas une demande de traiteur (Jean-Luc 2026-12-16) :
   ces mots ne comptent pas, seuls « traiteur », « restauration », « nourriture »… écrits par le client comptent. */
const NEGATION = /\b(non|aucune?|pas\s+(de|d['’]|besoin)|sans|ni|n['’]?\s*\S+\s+pas|inutile|d[ée]j[àa]\s+(un|une|le|notre|mon))\b|:\s*(-|—|0|non)\s*$/i;
const PIED_PORTAIL = /(1001|abc)[\s.-]*(salles|traiteurs?)|abcsalles|d[ée]sinscri|newsletter|conditions\s+g[ée]n[ée]rales|trouvez|d[ée]couvrez/i;
function traiteurExplicite(texte) {
  return String(texte || '').split(/\r?\n|(?<=[.!?])\s+/).some(l => MOTS_TRAITEUR.test(l) && !NEGATION.test(l) && !PIED_PORTAIL.test(l));
}

/* indicatif : le client n'a demandé que la salle ; le devis traiteur est un complément facultatif (Jean-Luc 2026-12-16) */
const titres = (lieu, indicatif = false) => ({ lieu: `Location du lieu « ${lieu.nom} »`, traiteur: indicatif ? 'Devis traiteur complémentaire, à titre indicatif' : 'Proposition traiteur' });

/* champagne offert avec le devis traiteur complémentaire (Jean-Luc 2026-12-16) : < 1 000 € TTC → bouteille, sinon magnum */
const SEUIL_MAGNUM_CENTS = 100000;
function cadeauChampagne(ttcCents) {
  const magnum = +ttcCents >= SEUIL_MAGNUM_CENTS;
  const nom = magnum ? 'Magnum de champagne André Diligent (1,5 L)' : 'Bouteille de champagne André Diligent (75 cl)';
  return { magnum, texte: magnum ? 'un magnum de champagne' : 'une bouteille de champagne',
    ligne: { designation: `🍾 ${nom} · offert${magnum ? '' : 'e'}`, detail: 'Cadeau de Magnolia Traiteur', qte: 1, unite: 'cadeau', puCents: 0, coutCents: null, tva: 20, cadeau: true } };
}

module.exports = { cadeauChampagne, SEUIL_MAGNUM_CENTS, portailLieu, traiteurExplicite, couper, aSeparer, titres, PORTAILS_LIEU };
