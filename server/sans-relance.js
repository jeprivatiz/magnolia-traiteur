'use strict';
/*
 * Pas de relance pour les plateaux repas (Jean-Luc, 2026-12-06) : ils se commandent pour le jour même, le lendemain
 * ou le surlendemain, une relance n'y sert à rien. On ne relance que les sélections et devis ÉVÉNEMENTIELS.
 *
 * Une sélection (ou un devis) est classée :
 *  - « plateaux »  : seulement des plateaux repas (et ce qui se prend avec : coffrets de la page Plateaux repas,
 *                    sac isotherme, boissons) → JAMAIS de relance ;
 *  - « mixte »     : plateaux repas + prestations événementielles (buffet, cocktail, personnel…) → relance comme un
 *                    événement, SAUF si la date est déjà passée ou dans les 2 jours (choix de Claude, dit à Jean-Luc) ;
 *  - « evenement » : rien des plateaux repas → relance normale.
 * Concerne : relances automatiques « Ma sélection » (Remarketing), alerte « devis à relancer » de l'équipe (48 h)
 * et liste « Devis à relancer » du tableau de bord.
 */
const PCMD = require('./plateaux-commandes');
const CMDP = require('./commande-plateaux');

const RUB_PLATEAUX = 'plateaux-repas';
const NEUTRES = new Set(['boissons']); /* une boisson ne fait pas d'une commande de plateaux un événement */
const SAC = /^sac-isotherme/;

function estLignePlateau(l, p) {
  if (!p) return false;
  if (PCMD.estPlateau(p) || SAC.test(p.slug || '')) return true;
  if (p.rubrique === RUB_PLATEAUX || (p.autresRubriques || []).includes(RUB_PLATEAUX)) return true;
  return CMDP.minCmdLigne(l || {}, p) > 0;
}

/* lignes : [{ slug | produit, … }], bySlug : Map slug → produit */
function classer(lignes = [], bySlug = new Map(), { commandeDirecte = false } = {}) {
  let pl = 0, ev = 0;
  for (const l of lignes || []) {
    const slug = l && (l.slug || l.produit);
    if (!slug) continue; /* ligne libre (livraison, remise…) */
    const p = bySlug.get(slug);
    if (!p) continue;
    if (estLignePlateau(l, p)) pl++;
    else if (!NEUTRES.has(p.rubrique)) ev++;
  }
  if (commandeDirecte && !ev) return 'plateaux';
  return pl && ev ? 'mixte' : pl ? 'plateaux' : 'evenement';
}

function jourParis(t) {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}

/* vrai = ne pas relancer */
function sansRelance(type, date, now = Date.now()) {
  if (type === 'plateaux') return true;
  if (type === 'mixte' && /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return date <= jourParis(now + 2 * 864e5);
  return false;
}

const selectionSansRelance = (p, bySlug, now) => sansRelance(classer(p?.lignes, bySlug), p?.evenement?.date, now);
const devisSansRelance = (d, bySlug, now) => sansRelance(classer(d?.lignes, bySlug, { commandeDirecte: !!d?.commandeDirecte }), d?.evenement?.date, now);

module.exports = { classer, sansRelance, selectionSansRelance, devisSansRelance, estLignePlateau, jourParis };
