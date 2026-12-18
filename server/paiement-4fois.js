'use strict';
/*
 * Paiement en plusieurs fois sans frais avec Klarna (via Stripe).
 * 2026-12-18 : d'abord proposé en promotion avec une relance, puis Jean-Luc : « mets-le en premier, sur le site, sur les devis,
 * un peu partout pour que les clients puissent être rassurés et choisir s'ils le désirent ». Il est donc PERMANENT :
 *  - accueil, pages d'arrivée, fiches produits, Ma sélection, bandeau du haut : mention « Paiement en 3 ou 4 fois sans frais » ;
 *  - tous les devis des particuliers (page + e-mail) : encadré ; une fois signé, bouton « Payer en plusieurs fois sans frais »
 *    (Stripe Checkout avec Klarna seul, pour la TOTALITÉ qui reste à régler).
 * Klarna paie Magnolia tout de suite et encaisse le client en 3 ou 4 fois (c'est Klarna qui choisit, selon le client).
 * Limites Klarna en France : particuliers seulement (pas d'entreprise) et 1 € à 4 500 € TTC.
 * Il faut la clé Stripe (STRIPE_SECRET_KEY) ET Klarna activé dans Stripe. Réglage oui/non + montant minimum dans Outils.
 */
const { esc, euros } = require('./util');
const PC = require('./paiement-carte');

const KLARNA_MAX_CENTS = 450000; /* plafond Klarna « Pay in 3/4 » en France (docs Stripe, décembre 2026) */
const KLARNA_MIN_CENTS = 100;
const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);
const TEXTE = 'Paiement en 3 ou 4 fois sans frais';

/* réglages `_relancesDevis/reglages.quatreFois` : en marche par défaut (affiché seulement si Stripe est branché) */
function conf(c = {}) {
  const o = c.quatreFois || {};
  return { actif: o.actif !== false, minCents: num(o.minCents) };
}
function nettoyer(b = {}) {
  const m = num(b.minEuros ?? (b.minCents != null ? b.minCents / 100 : null));
  return { actif: !(b.actif === false || b.actif === 'non'), minCents: m == null || m <= 0 ? null : Math.round(Math.min(m, KLARNA_MAX_CENTS / 100) * 100) };
}

/* état gardé en mémoire (lu au démarrage et à chaque enregistrement) : les pages du site n'ont pas à relire les réglages */
let ETAT = { actif: true, minCents: null };
const regler = c => { ETAT = conf(c); };
const affiche = () => ETAT.actif && PC.actif() && PC.klarnaConnu() !== false;

/* client d'entreprise : Klarna refuse les paiements B2B */
const estEntreprise = cl => !!(cl && (String(cl.societe || '').trim() || cl.entrepriseId));

/* le devis peut-il être payé en plusieurs fois ? */
function pourDevis(d, { cl, ttcCents } = {}) {
  if (!affiche()) return { raison: 'coupé, ou Stripe / Klarna pas prêts' };
  if (!d || d.commandeDirecte) return { raison: 'commande directe' };
  if (!['envoye', 'accepte'].includes(d.statut)) return { raison: 'devis ni envoyé ni signé' };
  if (estEntreprise(cl)) return { raison: 'client entreprise (Klarna : particuliers seulement)' };
  if (!(ttcCents >= KLARNA_MIN_CENTS) || ttcCents > KLARNA_MAX_CENTS) return { raison: 'montant hors des limites de Klarna (1 € à 4 500 €)' };
  if (ETAT.minCents && ttcCents < ETAT.minCents) return { raison: 'devis sous le montant minimum' };
  return { ok: true };
}

/* encadré sur la page du devis */
function blocHtml(d, { token = '', resteCents = 0, signe = false, apercu = false } = {}) {
  if (!signe) return `<div class="p4x"><p class="p4x-t">💳 Payez en 3 ou 4 fois sans frais</p><p>Vous pouvez régler votre commande <b>en 3 ou 4 fois sans frais</b> avec Klarna : signez votre devis ci-dessous, puis choisissez « Payer en plusieurs fois sans frais ». Vous pouvez aussi régler par carte ou par virement, comme vous préférez.</p></div>`;
  if (!(resteCents > 0) || resteCents > KLARNA_MAX_CENTS) return '';
  return `<div class="p4x"><p class="p4x-t">💳 Payez en 3 ou 4 fois sans frais</p><p>Réglez la totalité, soit <b>${esc(euros(resteCents))}</b>, <b>en 3 ou 4 fois sans frais</b> avec Klarna. Votre date est réservée dès le premier versement.</p><p><a class="btn btn-or"${apercu ? ' aria-disabled="true"' : ` href="/payer/devis/${esc(encodeURIComponent(token))}?mode=klarna"`} rel="noopener">Payer en plusieurs fois sans frais</a></p><p class="small">Paiement sécurisé par Klarna via Stripe, réservé aux particuliers. Klarna vous indique l’échéancier avant de valider. Ou réglez ci-dessous par carte ou par virement.</p></div>`;
}

/* ligne de l'e-mail du devis */
const mailHtml = () => `<p style="margin:0 0 14px;padding:10px 14px;border:1px solid #c9a227;border-radius:8px;background:#fffaf0">💳 <b>Payez en 3 ou 4 fois sans frais</b> avec Klarna : après avoir signé votre devis en ligne, choisissez « Payer en plusieurs fois sans frais ».</p>`;

/* mentions sur le site (seulement si c'est en marche et que Stripe est branché) ; un clic ouvre la fenêtre « Comment ça marche ? »
   (Jean-Luc 2026-12-18 : « j'essaie de cliquer… on ne peut pas cliquer dessus… à quel moment ils peuvent y accéder ? ») */
const btn = (cls, html, tag = 'button') => `<${tag === 'p' ? 'p' : 'span'} class="${cls}"><button type="button" class="p4-lien" data-p4-info aria-haspopup="dialog">${html}</button></${tag === 'p' ? 'p' : 'span'}>`;
function site(ou) {
  if (!affiche()) return '';
  if (ou === 'barre') return btn('top-bar-4x', `💳 ${TEXTE}`);
  if (ou === 'accueil') return btn('hero-4x', `<span>💳 ${TEXTE}</span>`, 'p');
  if (ou === 'confiance') return btn('conf-4x', `💳 ${TEXTE}`);
  if (ou === 'landing') return btn('lp-livr lp-4x', `${TEXTE} <u>· comment ?</u>`, 'p');
  if (ou === 'fiche') return btn('fiche-4x', `💳 <b>${TEXTE}</b> avec Klarna <small>(particuliers, jusqu’à 4 500 € TTC) · <u>Comment ça marche ?</u></small>`, 'p');
  if (ou === 'selection') return btn('sel-4x', `💳 <b>${TEXTE}</b> avec Klarna, proposé sur votre devis <small>(particuliers, jusqu’à 4 500 € TTC) · <u>Comment ça marche ?</u></small>`, 'p');
  if (ou === 'fenetre') return `<div class="p4-fen" data-p4-fen hidden role="dialog" aria-modal="true" aria-labelledby="p4-fen-t"><div class="p4-fen-b"><button type="button" class="p4-fen-x" data-p4-x aria-label="Fermer">×</button>
<h2 id="p4-fen-t">💳 Payez en 3 ou 4 fois sans frais</h2>
<ol><li><b>Composez votre événement</b> et demandez votre devis : vous le recevez par e-mail.</li>
<li><b>Signez votre devis en ligne</b>, en un clic, depuis l’e-mail.</li>
<li>Sur votre devis signé, touchez <b>« Payer en plusieurs fois sans frais »</b> : Klarna vous montre l’échéancier (3 ou 4 versements) avant de valider.</li></ol>
<p>Votre date est réservée dès le premier versement. Aucun frais, aucun intérêt. Vous pouvez aussi régler par carte ou par virement.</p>
<p class="p4-fen-s">Réservé aux particuliers, pour une commande de 1 € à 4 500 € TTC, sous réserve d’acceptation par Klarna.</p>
<p class="p4-fen-a"><a class="btn btn-or" href="/boutique">Composer mon événement</a><button type="button" class="btn btn-line" data-p4-x>Fermer</button></p></div></div>`;
  return '';
}

/* reprise unique (Jean-Luc, 2026-12-18) : paiement en plusieurs fois partout, et la dernière relance offre un magnum de champagne
   André Diligent (72 h) à la place de la remise en % ; réglages gardés et modifiables dans Outils, jamais réécrits ensuite */
async function partoutEtMagnum(store, now = new Date().toISOString()) {
  if (await store.get('_migr/quatreFoisPartout')) return false;
  const r = (await store.get('_relancesDevis/reglages')) || {};
  const o = r.offre || {}, q = r.quatreFois || {};
  await store.set('_relancesDevis/reglages', { actif: true, ...r,
    offre: { ...o, actif: true, type: 'magnum', dureeH: o.dureeH ?? 72 },
    quatreFois: { actif: true, minCents: q.minCents ?? null },
    modifiePar: 'Choix de Jean-Luc (4 fois sans frais partout, magnum à la dernière relance)', modifieLe: now });
  await store.set('_migr/quatreFoisPartout', { at: now });
  return true;
}

module.exports = { KLARNA_MAX_CENTS, KLARNA_MIN_CENTS, TEXTE, conf, nettoyer, regler, affiche, estEntreprise, pourDevis, blocHtml, mailHtml, site, partoutEtMagnum };
