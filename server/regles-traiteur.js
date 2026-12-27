'use strict';
/* Règles de commande du traiteur (Jean-Luc, 2026-12-23) : délai de 4 jours et minimum de commande hors frais de livraison (plus bas).
   Délai : « il ne peut pas passer la commande la veille pour le lendemain, sauf pour les
   plateaux repas ; pour le reste, en traiteur, il nous faut au moins 4 jours ». Commande le lundi → livraison le vendredi au plus tôt.
   - concernés : tout ce qui se mange ou se boit. Les plateaux repas gardent leur propre règle (la veille avant midi, commande-plateaux.js) ;
   - pas concernés, quand ils sont commandés SEULS : personnel, musique, location de matériel, indispensables, lieux.
   Un client trop tardif n'est pas perdu : on lui donne la première date possible et le téléphone. */
const PCMD = require('./plateaux-commandes');

const JOURS = 4;
const HORS_TRAITEUR = ['personnel', 'musique-animations', 'mobilier-a-la-location', 'indispensables', 'lieux'];

const delaiJours = (T = {}) => Math.max(0, Math.round(+(T.delaiTraiteurJours ?? JOURS)));
/* produit du catalogue soumis au délai ; ligne libre ou produit inconnu : on ne peut pas savoir, pas de blocage */
const estTraiteur = p => !!p && !HORS_TRAITEUR.includes(p.rubrique) && !PCMD.estPlateau(p);
/* produits du catalogue jamais concernés : envoyés à la page « Ma sélection », qui applique la même règle */
const slugsHors = produits => (produits || []).filter(p => p.statut !== 'masque' && !estTraiteur(p)).map(p => p.slug);
const aDuTraiteur = (slugs, bySlug) => (slugs || []).some(x => estTraiteur(bySlug.get(x)));

const jourParis = now => new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const ecart = (date, depuis) => Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(depuis + 'T12:00:00Z')) / 864e5);
/* première date de livraison possible (AAAA-MM-JJ), heure de Paris */
function dateMin(T, now = Date.now()) {
  const d = new Date(jourParis(now) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + delaiJours(T));
  return d.toISOString().slice(0, 10);
}
const tropTard = (date, T, now = Date.now()) => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && ecart(date, jourParis(now)) < delaiJours(T);
const dateLongue = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const message = (T, tel, now = Date.now()) => `Pour nos prestations traiteur, il nous faut au moins ${delaiJours(T)} jours : première date possible le ${dateLongue(dateMin(T, now))}. Pour une date plus proche, appelez-nous${tel ? ' au ' + tel : ''} : nous regardons ensemble ce qui est possible.`;

/* signature d'un devis : trop tard si l'événement est dans moins de 4 jours et qu'il contient du traiteur. Sauf si l'équipe a elle-même
   envoyé ce devis alors que la date était déjà aussi proche : elle a donné son accord, le client peut signer. */
function signatureTropTard(d, bySlug, T, now = Date.now()) {
  const date = d?.evenement?.date;
  if (d?.commandeDirecte || !tropTard(date, T, now)) return false;
  if (!aDuTraiteur((d.lignes || []).filter(l => l.type !== 'titre').map(l => l.produit), bySlug)) return false;
  return !(d.envois || []).some(e => e && !e.ia && !e.essai && e.at && tropTard(date, T, Date.parse(e.at)));
}

/* MINIMUM DE COMMANDE : 300 € TTC pour les particuliers, 150 € pour les entreprises (Jean-Luc 2026-12-27 ; 400 € du 23 au 27 décembre) hors frais de livraison dès qu'il y a du traiteur (tout le reste de la commande compte), calculé AVANT les
   remises. Aucun minimum avec un bon cadeau (Jean-Luc 2026-12-27 : « on laisse ouvert pour les clients qui ont un cadeau »), mais minimum normal avec le bon de 10 % des demandes d'avis. Plateaux repas : leur propre minimum. Une prestation « sur devis » : total inconnu, pas de blocage. */
const MIN_CENTS = 30000, MIN_PRO_CENTS = 15000, DEPUIS = '2026-12-23';
const minCents = (T = {}, pro = false) => Math.max(0, Math.round(+(pro ? T.minTraiteurProCents ?? MIN_PRO_CENTS : T.minTraiteurCents ?? MIN_CENTS)));
/* entreprise = le client a donné le nom de sa société (même règle dans public/js/site.js, estPro) */
const estPro = societe => { const t = String(societe || '').trim(); return /[\p{L}\d].*[\p{L}\d]/u.test(t) && !/^(non|aucune?|n[ée]ant|particuliers?|priv[ée]e?|perso(nnel)?|sans|rien|n\/?a)$/i.test(t); };
const eur = n => (n / 100).toLocaleString('fr-FR', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
/* lignes d'une demande chiffrées par estimerLigne (avant offre promo) : ce qui manque, en centimes (0 = bon) */
function manqueCents(lignes, bySlug, T, pro = false) {
  if (!aDuTraiteur(lignes.map(l => l.slug), bySlug) || lignes.some(l => l.surDevis)) return 0;
  return Math.max(0, minCents(T, pro) - lignes.reduce((t, l) => t + (l.totalCents || 0), 0));
}
const messageMin = (T, manque, fin = 'ajoutez des prestations à votre sélection.', pro = false) => `Commande minimum ${eur(minCents(T, pro))} TTC pour le traiteur${pro ? ' (entreprises)' : ''}, hors frais de livraison. Il manque ${eur(manque)} : ${fin}${pro ? '' : ` Pour une entreprise, le minimum est de ${eur(minCents(T, true))} : indiquez le nom de votre société.`}`;
/* signature : devis partis tout seuls depuis la règle ; un devis envoyé par l'équipe, ou d'avant la règle, reste signable tel quel */
function manqueDevis(d, bySlug, T, pro = false) {
  if (d?.commandeDirecte || String(d?.createdAt || '') < DEPUIS || (d.envois || []).some(e => e && !e.ia && !e.essai)) return 0;
  const { estLivraison } = require('./devis');
  const L = (d.lignes || []).filter(l => l.type !== 'titre' && !estLivraison(l));
  if (L.some(l => l.bon && !l.avecMin) || !aDuTraiteur(L.map(l => l.produit), bySlug)) return 0; /* bon cadeau : pas de minimum */
  return Math.max(0, minCents(T, pro) - L.reduce((t, l) => t + Math.max(0, Math.round((l.puBaseCents || l.puCents || 0) * (+l.qte || 0))), 0));
}
/* ce qui empêche le client de signer en ligne : message, ou '' ; client : sa fiche, pour savoir si c'est une entreprise */
function blocageSignature(d, bySlug, R = {}, client = null, now = Date.now()) {
  const T = R.tarifs || {}, tel = R.telephone, pro = estPro(client?.societe);
  if (signatureTropTard(d, bySlug, T, now)) return message(T, tel, now);
  const m = manqueDevis(d, bySlug, T, pro);
  return m ? messageMin(T, m, `appelez-nous${tel ? ' au ' + tel : ''} ou laissez un commentaire ci-dessous, nous complétons votre devis avec vous.`, pro) : '';
}

/* fiches et textes qui annonçaient 48 h ou 72 h : même délai partout (une seule fois au démarrage) */
const corrige = v => typeof v === 'string' ? v.replace(/(Commande à (?:passer|prévoir) )(?:48|72) ?h( minimum)? à l([’'])avance/g, (_, a, m, q) => `${a}${m ? 'au moins ' : ''}${JOURS} jours à l${q}avance`)
  : Array.isArray(v) ? v.map(corrige) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, corrige(x)])) : v;
async function textesDelai(store) {
  if (await store.get('_migr/delaiTraiteur4j')) return 0;
  let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || !estTraiteur(p)) continue;
    const q = corrige(p);
    if (JSON.stringify(q) !== JSON.stringify(p)) { await store.set('produits/' + id, { ...q, updatedAt: new Date().toISOString() }); n++; }
  }
  await store.set('_migr/delaiTraiteur4j', { at: new Date().toISOString(), fiches: n });
  return n;
}

module.exports = { JOURS, HORS_TRAITEUR, delaiJours, estTraiteur, slugsHors, aDuTraiteur, dateMin, tropTard, message, signatureTropTard, minCents, estPro, eur, manqueCents, messageMin, manqueDevis, blocageSignature, corrige, textesDelai };
