'use strict';
/* Deux devis séparés, lieu et traiteur (Jean-Luc, 2026-12-15) :
   « Quand on a une demande qui vient de 1001 Salles et d'ABC Salles, et qui a du traiteur dedans […], il faut lui envoyer
   2 propositions. Une proposition uniquement avec le lieu et une proposition uniquement avec le traiteur. »
   1001 Salles et ABC Salles sont des portails de LIEUX (1001 Traiteurs, lui, ne fait que du traiteur : non concerné).
   Le devis du lieu garde la ligne du lieu (et ses suppléments) ; tout le reste (buffets, boissons, personnel, matériel…)
   part dans le devis traiteur. Les deux partent ensemble, dans un seul e-mail (comme « Envoyer les N devis »). */
const SECTIONS = require('../public/js/devis-sections.js');
const { pourRecherche } = require('./util');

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
    const estL = !!l.fraisLieu || SECTIONS.estLieu(l) || k === 'lieu' || (l.supplement && prec === lieu);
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

/* Le lieu demandé n'est pas « introuvable » quand il est déjà sur le devis (Jean-Luc, 2026-12-22, Regis T / Péniche Notre-Dame de Paris).
   La liste donnée à l'IA ne contient que les PRODUITS, pas les lieux : elle répondait « location du lieu (La Péniche de Notre Dame de Paris) »
   introuvable, et le devis restait en brouillon à tort.
   Retire UNE demande qui n'est que la location du lieu. Restent bloquants : un matériel ou un service cité avec (« salle avec micros »),
   une deuxième salle, un autre de nos lieux. acceptes = le lieu du devis + le lieu demandé s'il est remplacé ; trouver(nom) = un de nos lieux. */
const net = x => pourRecherche(String(x || '')).replace(/[^a-z0-9]+/g, ' ').trim();
const QUE_LE_LIEU = /^(la |le |une |un )?(((location|privatisation|reservation|mise a disposition)( (seule|exclusive|complete))?( (de|du|d|des))?( (la|le|l|un|une|votre))? )(lieu|salle|espace|peniche|bateau|loft|appartement|villa|chateau|domaine)|lieu|salle de (reception|seminaire|conference|reunion|mariage))\b/;
const AUTRE_CHOSE = /\b(avec|plus|ainsi|sono\w*|son|micros?|video\w*|projec\w*|ecrans?|wi ?fi|lumieres?|eclairage|mobilier|tables?|chaises?|vaisselle|nappes?|materiel|equipements?|photobooth|scene|piste|dj|hebergement|chambres?|parking|voiturier|vestiaire|traiteur|cuisine|repas|buffet|cocktail|boissons?|personnel|decoration|deux|2|seconde?|deuxieme)\b/;
function sansLeLieu(manquants, { acceptes = [], trouver = () => null } = {}) {
  const ok = new Set(acceptes.filter(Boolean).map(l => l.slug));
  let retire = false;
  return (manquants || []).filter(x => {
    if (retire || !ok.size) return true;
    let autre = false;
    /* nom entre parenthèses ou guillemets : le lieu du devis → on l'oublie ; un autre de nos lieux → vraie demande en plus */
    const reste = net(String(x).replace(/\(([^)]*)\)|«([^»]*)»|"([^"]*)"/g, (tout, a, b, c) => {
      const l = trouver((a || b || c || '').trim());
      if (!l) return tout;
      if (!ok.has(l.slug)) autre = true;
      return ' ';
    }));
    if (autre || !QUE_LE_LIEU.test(reste) || AUTRE_CHOSE.test(reste)) return true;
    retire = true;
    return false;
  });
}

module.exports = { sansLeLieu, cadeauChampagne, SEUIL_MAGNUM_CENTS, portailLieu, traiteurExplicite, couper, aSeparer, titres, PORTAILS_LIEU };
