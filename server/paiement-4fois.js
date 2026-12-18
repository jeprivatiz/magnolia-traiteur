'use strict';
/*
 * Paiement en plusieurs fois sans frais, proposé SEULEMENT en promotion (Jean-Luc, 2026-12-18 :
 * « si jamais ils n'ont pas signé, on dit voilà, on vous propose de payer en 4 fois sans frais »).
 *
 * - L'offre part avec une relance automatique de devis (Relance 1, 2 ou 3 au choix, Outils › Modèles) et dure N heures.
 * - Pendant l'offre, la page du devis l'annonce ; une fois signé (pendant l'offre), le client voit le bouton
 *   « Payer en plusieurs fois sans frais » : Stripe Checkout avec Klarna seul, pour la TOTALITÉ qui reste à régler.
 *   Klarna paie Magnolia tout de suite et encaisse le client en 3 ou 4 fois (c'est Klarna qui choisit, selon le client).
 * - Klarna n'accepte que les particuliers (pas de paiement d'entreprise) et, en France, de 1 € à 4 500 € TTC.
 * - Il faut la clé Stripe (STRIPE_SECRET_KEY) ET Klarna activé dans Stripe (Paramètres › Moyens de paiement).
 * Les réglages (oui/non, quelle relance, durée, montant minimum) sont dans le back-office, jamais écrits ici.
 */
const { esc, euros } = require('./util');

const KLARNA_MAX_CENTS = 450000; /* plafond Klarna « Pay in 3/4 » en France (docs Stripe, décembre 2026) */
const KLARNA_MIN_CENTS = 100;
const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);

/* réglages `_relancesDevis/reglages.quatreFois` */
function conf(c = {}) {
  const o = c.quatreFois || {};
  const etape = [1, 2, 3].includes(+o.etape) ? +o.etape : 2;
  return { actif: o.actif === true, etape, dureeH: num(o.dureeH), minCents: num(o.minCents) };
}
function nettoyer(b = {}) {
  const d = num(b.dureeH), m = num(b.minEuros ?? (b.minCents != null ? b.minCents / 100 : null));
  return { actif: b.actif === true || b.actif === 'oui', etape: [1, 2, 3].includes(+b.etape) ? +b.etape : 2,
    dureeH: d == null ? null : Math.max(1, Math.min(720, Math.round(d))), minCents: m == null || m <= 0 ? null : Math.round(Math.min(m, KLARNA_MAX_CENTS / 100) * 100) };
}

/* client d'entreprise : Klarna refuse les paiements B2B */
const estEntreprise = cl => !!(cl && (String(cl.societe || '').trim() || cl.entrepriseId));

/* faut-il ajouter l'offre à CETTE relance automatique ? (etape = 0, 1, 2 comme dans relances-devis-auto) */
function aProposer(d, { cl, conf: c0 = {}, etape, ttcCents, stripe = false, klarna = null } = {}) {
  const C = conf(c0);
  if (!C.actif) return { raison: 'paiement en plusieurs fois coupé' };
  if (C.dureeH == null) return { raison: 'durée de l’offre à remplir (Outils)' };
  if (etape + 1 !== C.etape) return { raison: 'pas la relance choisie' };
  if (!stripe) return { raison: 'clé Stripe absente' };
  if (klarna === false) return { raison: 'Klarna pas activé dans Stripe' };
  if (d.offre4x) return { raison: 'déjà proposé' };
  if (d.commandeDirecte) return { raison: 'commande directe' };
  if (estEntreprise(cl)) return { raison: 'client entreprise (Klarna : particuliers seulement)' };
  if (!(ttcCents >= KLARNA_MIN_CENTS) || ttcCents > KLARNA_MAX_CENTS) return { raison: 'montant hors des limites de Klarna (1 € à 4 500 €)' };
  if (C.minCents && ttcCents < C.minCents) return { raison: 'devis sous le montant minimum' };
  return { ok: true, dureeH: C.dureeH };
}

/* l'offre vaut-elle encore pour ce devis ? signé pendant l'offre = bouton gardé jusqu'au paiement */
function valable(d, now = Date.now()) {
  const o = d && d.offre4x;
  if (!o || o.annulee || !o.jusqua) return false;
  const fin = Date.parse(o.jusqua);
  if (isNaN(fin)) return false;
  if (d.statut === 'accepte') { const s = Date.parse(d.signature?.at || d.accordManuel?.at || ''); return !isNaN(s) && s <= fin; }
  return d.statut === 'envoye' && now <= fin;
}

/* paragraphe ajouté à l'e-mail de relance */
function paragraphe(jusquaTexte) {
  return `💳 Offre spéciale : jusqu’au ${jusquaTexte}, vous pouvez régler votre commande en plusieurs fois sans frais (3 ou 4 fois) avec Klarna. Magnolia s’occupe de tout, vous payez en douceur, sans aucun frais.\nIl suffit d’accepter votre devis en ligne, puis de choisir « Payer en plusieurs fois sans frais ».`;
}

/* encadré sur la page du devis */
function blocHtml(d, { token = '', resteCents = 0, jusquaTexte = '', signe = false, apercu = false } = {}) {
  if (!signe) return `<div class="p4x"><p class="p4x-t">💳 Offre spéciale : payez en plusieurs fois sans frais</p><p>Jusqu’au <b>${esc(jusquaTexte)}</b>, réglez votre commande <b>en 3 ou 4 fois sans frais</b> avec Klarna. Signez votre devis ci-dessous, puis choisissez « Payer en plusieurs fois sans frais ».</p></div>`;
  if (!(resteCents > 0) || resteCents > KLARNA_MAX_CENTS) return '';
  return `<div class="p4x"><p class="p4x-t">💳 Payez en plusieurs fois sans frais</p><p>Grâce à notre offre spéciale, réglez la totalité, soit <b>${esc(euros(resteCents))}</b>, <b>en 3 ou 4 fois sans frais</b> avec Klarna. Votre date est réservée dès le premier versement.</p><p><a class="btn btn-or"${apercu ? ' aria-disabled="true"' : ` href="/payer/devis/${esc(encodeURIComponent(token))}?mode=klarna"`} rel="noopener">Payer en plusieurs fois sans frais</a></p><p class="small">Paiement sécurisé par Klarna via Stripe, réservé aux particuliers. Klarna vous indique l’échéancier avant de valider.</p></div>`;
}

module.exports = { KLARNA_MAX_CENTS, KLARNA_MIN_CENTS, conf, nettoyer, estEntreprise, aProposer, valable, paragraphe, blocHtml };

/* choix de Jean-Luc (2026-12-18) : « On le proposera en 4 fois sans frais à la 2e relance, à la place des pourcentages » :
   une fois, paiement en plusieurs fois en marche sur la Relance 2 et remise de la dernière offre coupée (réglages gardés, modifiables dans Outils) */
async function relance2SansRemise(store, now = new Date().toISOString()) {
  if (await store.get('_migr/quatreFoisRelance2')) return false;
  const r = (await store.get('_relancesDevis/reglages')) || {};
  const q = r.quatreFois || {};
  const conf = { actif: true, ...r, offre: { ...(r.offre || {}), actif: false },
    quatreFois: { actif: true, etape: 2, dureeH: q.dureeH ?? 72, minCents: q.minCents ?? null }, modifiePar: 'Choix de Jean-Luc (paiement en plusieurs fois à la Relance 2)', modifieLe: now };
  await store.set('_relancesDevis/reglages', conf);
  await store.set('_migr/quatreFoisRelance2', { at: now });
  return true;
}
module.exports.relance2SansRemise = relance2SansRemise;
