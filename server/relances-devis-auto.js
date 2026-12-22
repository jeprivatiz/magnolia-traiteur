'use strict';
/*
 * Relances de devis AUTOMATIQUES au client (Jean-Luc, 2026-12-18 : « oui je le veux ! ») :
 * un devis envoyé sans réponse ni action de l'équipe depuis 48 h reçoit tout seul la relance suivante,
 * avec les modèles d'Outils › Modèles d'e-mails et de relance :
 *   Relance 1 (relance-j3) → 48 h après le devis, Relance 2 (relance-j7) → 48 h après, Relance 3 · dernière (relance-derniere).
 * Les relances faites à la main comptent : après une relance manuelle, l'automatique envoie la suivante 48 h plus tard.
 *
 * Jamais de relance automatique quand :
 *  - l'interrupteur est coupé (Outils › Modèles, `_relancesDevis/reglages`) ;
 *  - le devis n'est plus « envoyé » (signé, refusé, brouillon…) ou n'a jamais vraiment été envoyé au client
 *    (envoi de la boîte mail en mode essai, devis repris de l'ancien CRM) ;
 *  - l'opportunité est archivée ou n'est plus à « Devis envoyé » / « Relancé » (en discussion, accord, réservé, refusé, terminé) ;
 *  - un membre de l'équipe a agi sur le devis depuis moins de 48 h (modification, envoi, relance, note) ;
 *  - plateaux repas (server/sans-relance.js), date de l'événement passée ou dans moins de 2 jours ;
 *  - client sans e-mail, « ne pas contacter » ou désinscrit des e-mails ;
 *  - 3 relances déjà faites, ou plus de 30 jours sans nouvelle (dossier abandonné).
 * Envois seulement de 9 h à 19 h (heure de Paris), du lundi au samedi, hors jours fériés.
 */
const { derniereAction } = require('./relances');
const SR = require('./sans-relance');

const H48 = 48 * 36e5, J30 = 30 * 864e5;
const NB = 3;
const ETAPES = ['relance-j3', 'relance-j7', 'relance-derniere'];
const OUVERTES = new Set(['devis_envoye', 'relance']);
const PAR_TOUR = 25; /* garde-fou : au plus 25 relances par passage (toutes les 15 min) */

function heureParis(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { h: parseInt(p.hour, 10), dimanche: /^dim/i.test(p.weekday || ''), jour: `${p.year}-${p.month}-${p.day}` };
}
/* créneau d'envoi : 9 h – 19 h, lundi → samedi, hors jours fériés */
function creneauOk(now, feries = () => []) {
  const t = heureParis(now);
  if (t.dimanche || t.h < 9 || t.h >= 19) return false;
  return !feries(+t.jour.slice(0, 4)).includes(t.jour);
}

const vraiEnvoi = d => (d.envois || []).some(e => e && e.at && !e.essai);
/* relances qui comptent : celles du devis + celles notées sur l'opportunité, depuis sa dernière réactivation */
function nbRelances(d, dem) {
  const apres = x => !dem?.reactiveeLe || String(x?.at) > dem.reactiveeLe;
  return (d.relances || []).filter(apres).length + (dem?.relancesNotees || []).filter(r => r && r.modele && apres(r)).length;
}

/* raison de ne pas relancer (texte) ou null si la relance peut partir ; `etape` = index du modèle à envoyer */
function examiner(d, { dem, client, bySlug = new Map(), now = Date.now() } = {}) {
  if (!d || d.statut !== 'envoye') return { raison: 'devis pas à l’état « envoyé »' };
  if (d.complementaire) return { raison: 'péniche en complément : la relance part sur le devis demandé' };
  if (!vraiEnvoi(d)) return { raison: 'jamais envoyé au vrai client' };
  if (dem && (dem.archive || !OUVERTES.has(dem.statut))) return { raison: 'opportunité fermée ou en cours de discussion' };
  if (SR.devisSansRelance(d, bySlug, now)) return { raison: 'plateaux repas' };
  const date = String(d.evenement?.date || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= SR.jourParis(now + 2 * 864e5)) return { raison: 'événement passé ou dans moins de 2 jours' };
  if (!client?.email) return { raison: 'pas d’e-mail' };
  if (client.nePasContacter || client.desinscrit?.email) return { raison: 'client désinscrit' };
  const n = nbRelances(d, dem);
  if (n >= NB) return { raison: 'relances terminées' };
  const t = Date.parse(derniereAction(d) || '');
  if (isNaN(t) || now - t < H48) return { raison: 'action de moins de 48 h' };
  if (now - t > J30) return { raison: 'plus de 30 jours sans nouvelle' };
  return { etape: n, modele: ETAPES[n] };
}

/* ---------- Dernière offre sur la Relance 3 (Jean-Luc, 2026-12-18) ----------
 * Remise sur la NOURRITURE et les BOISSONS seulement (jamais livraison, personnel, lieux, matériel, musique),
 * calculée devis par devis : la plus grande possible jusqu'au plafond, arrondie aux 5 % du dessous, tant que la marge HT
 * du devis APRÈS remise reste au moins égale à la marge minimum. Plafond, marge minimum, remise la plus petite et durée
 * sont des réglages du back-office (Outils), jamais écrits ici. Pas d'offre si un prix d'achat manque (marge invérifiable),
 * si une relance a été faite à la main (l'équipe s'en occupe) ou si le devis a déjà une offre. */
const NON_ALIM = new Set(['personnel', 'musique-animations', 'lieux', 'indispensables']); /* même liste que server/allergenes.js */
const ID_OFFRE = 'derniere-offre';
const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);
function confOffre(c = {}) {
  const o = c.offre || {};
  return { actif: o.actif !== false, type: o.type === 'magnum' ? 'magnum' : 'pct', maxPct: num(o.maxPct), margeMinPct: num(o.margeMinPct), minPct: num(o.minPct) ?? 5, dureeH: num(o.dureeH) };
}
function ligneAlim(l, bySlug) {
  if (!l || l.type === 'titre' || l.promo || l.cadeau || l.personnel || l.livraison || l.unite === 'km' || !(+l.puCents > 0) || !(+l.qte > 0)) return false;
  const slug = String(l.produit || l.slug || '');
  if (!slug || /^lieu-/.test(slug)) return false;
  const p = bySlug.get(slug);
  return !!p && !NON_ALIM.has(p.rubrique) && !p.lieu;
}
function calculOffre(d, { bySlug = new Map(), conf = {}, marge } = {}) {
  const C = confOffre(conf);
  if (!C.actif) return { raison: 'dernière offre coupée' };
  if ((d.lignes || []).some(l => l?.promo?.id === ID_OFFRE)) return { raison: 'offre déjà faite' };
  /* magnum de champagne André Diligent offert (Jean-Luc, 2026-12-18 : à la place de la remise en %) */
  if (C.type === 'magnum') return C.dureeH == null ? { raison: 'durée de la dernière offre à remplir (Outils)' } : { magnum: true, dureeH: C.dureeH };
  if (C.maxPct == null || C.margeMinPct == null || C.dureeH == null) return { raison: 'réglages de la dernière offre à remplir (Outils)' };
  const m = marge(d);
  if (!m.venteHtCents || (m.manquants || []).length) return { raison: 'prix d’achat manquant : marge invérifiable' };
  const parTaux = new Map(); let alimHt = 0;
  for (const l of d.lignes || []) {
    if (!ligneAlim(l, bySlug)) continue;
    const ttc = Math.round(l.puCents * l.qte), taux = Number(l.tva ?? 10);
    parTaux.set(taux, (parTaux.get(taux) || 0) + ttc);
    alimHt += ttc / (1 + taux / 100);
  }
  if (!alimHt) return { raison: 'pas de nourriture ni de boissons' };
  const k = C.margeMinPct / 100;
  /* marge après remise p : (V − p·E − A) / (V − p·E) ≥ k  ⇔  p ≤ (V(1−k) − A) / (E(1−k)) */
  const pMax = (m.venteHtCents * (1 - k) - m.achatHtCents) / (alimHt * (1 - k)) * 100;
  const pct = Math.floor(Math.min(C.maxPct, pMax) / 5) * 5;
  if (!(pct >= C.minPct) || pct <= 0) return { raison: 'marge trop faible pour une remise' };
  const lignes = [...parTaux].map(([tva, ttc]) => ({ tva, cents: Math.round(ttc * pct / 100) })).filter(x => x.cents > 0);
  return { pct, cents: lignes.reduce((a, x) => a + x.cents, 0), lignes, dureeH: C.dureeH };
}
/* lignes négatives ajoutées au devis (hors remise globale, prix d'achat 0 → comptées dans la marge) ; magnum : une ligne cadeau à 0 € */
const NOM_MAGNUM = 'Magnum de champagne André Diligent (1,5 L)';
function lignesOffre(o, jusquaTexte) {
  if (o.magnum) return [{ designation: `🍾 ${NOM_MAGNUM} · offert`, detail: `Dernière offre : cadeau si vous signez avant le ${jusquaTexte}`, qte: 1, unite: 'cadeau', puCents: 0, coutCents: null, tva: 20, cadeau: true, promo: { id: ID_OFFRE, nom: 'Dernière offre : magnum offert' }, derniereOffre: true }];
  return o.lignes.map(x => ({ designation: `Dernière offre : −${o.pct} % sur la nourriture et les boissons`, detail: `Valable jusqu’au ${jusquaTexte}${o.lignes.length > 1 ? ` (TVA ${x.tva} %)` : ''}`, qte: 1, unite: 'forfait', puCents: -x.cents, coutCents: 0, tva: x.tva, promo: { id: ID_OFFRE, nom: `Dernière offre −${o.pct} %` }, derniereOffre: true }));
}
const sansOffre = d => ({ ...d, lignes: (d.lignes || []).filter(l => l?.promo?.id !== ID_OFFRE) });

module.exports = { examiner, creneauOk, nbRelances, vraiEnvoi, ETAPES, NB, PAR_TOUR, H48, calculOffre, lignesOffre, sansOffre, confOffre, ligneAlim, ID_OFFRE, NOM_MAGNUM };
