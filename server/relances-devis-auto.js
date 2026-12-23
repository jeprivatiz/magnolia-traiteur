'use strict';
/*
 * Relances de devis AUTOMATIQUES au client (Jean-Luc, 2026-12-18 : « oui je le veux ! ») :
 * un devis envoyé sans réponse ni action de l'équipe reçoit tout seul la relance suivante,
 * avec les modèles d'Outils › Modèles d'e-mails et de relance :
 *   Relance 1 (relance-j3) → 24 h après le devis (Jean-Luc, 2026-12-23 ; 48 h avant), Relance 2 (relance-j7) → 48 h après la Relance 1,
 *   Relance 3 · dernière (relance-derniere) → 72 h après la Relance 2 (« nous classons votre dossier »). Délais comptés depuis la dernière action sur le devis.
 * RÈGLE (Jean-Luc, 2026-12-23) : dès que l'équipe a fait quelque chose sur le dossier après l'envoi du devis, les relances
 * automatiques s'arrêtent pour ce devis (voir actionApresEnvoi) : c'est le commercial qui suit le client.
 *
 * Jamais de relance automatique quand :
 *  - l'interrupteur est coupé (Outils › Modèles, `_relancesDevis/reglages`) ;
 *  - le devis n'est plus « envoyé » (signé, refusé, brouillon…) ou n'a jamais vraiment été envoyé au client
 *    (envoi de la boîte mail en mode essai, devis repris de l'ancien CRM) ;
 *  - l'opportunité est archivée ou n'est plus à « Devis envoyé » / « Relancé » (en discussion, accord, réservé, refusé, terminé) ;
 *  - l'équipe a agi après l'envoi du devis : devis modifié ou renvoyé, relance à la main, note / appel / rendez-vous / information
 *    sur la fiche client ou l'opportunité, étape changée ; ou le client a laissé un commentaire sur son devis ;
 *  - plateaux repas (server/sans-relance.js), date de l'événement passée ou dans moins de 2 jours ;
 *  - client sans e-mail, « ne pas contacter » ou désinscrit des e-mails ;
 *  - 3 relances déjà faites, ou plus de 30 jours sans nouvelle (dossier abandonné).
 * Envois seulement de 9 h à 19 h (heure de Paris), du lundi au samedi, hors jours fériés.
 */
const { derniereAction } = require('./relances');
const SR = require('./sans-relance');

const H48 = 48 * 36e5, J30 = 30 * 864e5;
const DELAIS_H = [24, 48, 72]; /* délai avant chaque relance, depuis l'étape précédente (Jean-Luc, 2026-12-23 : 24 h, 48 h, 72 h) */
const NB = 3;
const ETAPES = ['relance-j3', 'relance-j7', 'relance-derniere'];
const OUVERTES = new Set(['devis_envoye', 'relance']);
const PAR_TOUR = 25; /* garde-fou : au plus 25 relances par passage (toutes les 15 min) */

const FMT_PARIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' });
function heureParis(now) {
  const p = Object.fromEntries(FMT_PARIS.formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { h: parseInt(p.hour, 10), dimanche: /^dim/i.test(p.weekday || ''), jour: `${p.year}-${p.month}-${p.day}` };
}
/* créneau d'envoi : 9 h – 19 h, lundi → samedi, hors jours fériés */
function creneauOk(now, feries = () => []) {
  const t = heureParis(now);
  if (t.dimanche || t.h < 9 || t.h >= 19) return false;
  return !feries(+t.jour.slice(0, 4)).includes(t.jour);
}
/* premier moment où l'envoi est permis à partir de `t` : dans la journée, sinon le prochain jour ouvert à 9 h */
function prochainCreneau(t, feries = () => []) {
  for (let i = 0; i < 20 && !creneauOk(t, feries); i++) {
    const { h } = heureParis(t), avant = h % 24 < 9 && creneauOk(t + (9 - h % 24) * 36e5, feries);
    t = t - t % 36e5 + (avant ? 9 - h % 24 : 33 - h % 24) * 36e5; /* 9 h aujourd'hui, ou 9 h le lendemain */
  }
  return t;
}

const vraiEnvoi = d => (d.envois || []).some(e => e && e.at && !e.essai);
/* relances qui comptent : celles du devis + celles notées sur l'opportunité, depuis sa dernière réactivation */
function nbRelances(d, dem) {
  const apres = x => !dem?.reactiveeLe || String(x?.at) > dem.reactiveeLe;
  return (d.relances || []).filter(apres).length + (dem?.relancesNotees || []).filter(r => r && r.modele && apres(r)).length;
}

/* première action humaine sur le dossier APRÈS le premier vrai envoi du devis (texte) ou '' (Jean-Luc, 2026-12-23 :
   « s'il y a une action sur la fiche du client, une information mise…, le mail de relance ne part pas »).
   Les écritures de l'IA (relances automatiques, « IA … ») ne comptent pas ; 2 min de marge après l'envoi. */
/* même contenu, à l'ordre des clés et aux cases vides près (dates de modification ignorées). Le formulaire du back-office
   complète une fiche ancienne à son premier enregistrement (cases vides, 0, « genre », prénom / NOM tirés du nom) :
   ce n'est pas une modification faite par l'équipe. */
const IGNORE = new Set(['updatedAt', 'modifieLe']);
const DEDUITS = new Set(['genre', 'prenom', 'nomFamille']); /* remplis tout seuls par le formulaire quand ils manquaient */
function net(v) {
  if (Array.isArray(v)) { const a = v.map(net).filter(x => x !== undefined); return a.length ? a : undefined; }
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) { if (IGNORE.has(k)) continue; const x = net(v[k]); if (x !== undefined) o[k] = x; } return Object.keys(o).length ? o : undefined; }
  if (v === null || v === undefined || v === '' || v === false || v === 0) return undefined;
  return typeof v === 'number' ? v : String(v);
}
function memeContenu(a, b) {
  const A = net(a) || {}, B = net(b) || {};
  for (const k of DEDUITS) if (!(k in A)) delete B[k];
  return JSON.stringify(A) === JSON.stringify(B);
}
const estIa = par => /^ia\b/i.test(String(par || '').trim());
function actionApresEnvoi(d, dem, client) {
  const e = (d.envois || []).filter(x => x && x.at && !x.essai).map(x => Date.parse(x.at)).filter(x => !isNaN(x)).sort((a, b) => a - b)[0];
  if (!e) return '';
  const apres = at => { const t = Date.parse(at || ''); return !isNaN(t) && t > e + 2 * 6e4; };
  if ((d.relances || []).some(r => r && !r.auto && apres(r.at))) return 'relance faite à la main';
  if ((d.envois || []).some(x => x && !x.essai && !x.ia && !estIa(x.par) && apres(x.at))) return 'devis renvoyé';
  if (apres(d.modifieLe)) return 'devis modifié';
  if ((d.commentaires || []).some(c => apres(c?.at))) return 'commentaire du client';
  if (dem) {
    if ((dem.relancesNotees || []).some(r => r && apres(r.at))) return 'relance notée sur l’opportunité';
    if ((dem.historique || []).some(h => h && !estIa(h.par) && apres(h.at))) return 'étape de l’opportunité changée';
    if (apres(dem.modifieLe)) return 'opportunité modifiée';
  }
  if (client) {
    if ((client.journal || []).some(j => j && !estIa(j.par) && apres(j.at))) return 'note, appel ou rendez-vous sur la fiche client';
    if (apres(client.modifieLe)) return 'fiche client modifiée';
  }
  return '';
}

/* ce qui empêche toute relance, sans tenir compte des délais : { raison, court } (court = texte de la frise) ou null */
function blocage(d, { dem, client, bySlug = new Map(), now = Date.now() } = {}) {
  if (!d || d.statut !== 'envoye') return { raison: 'devis pas à l’état « envoyé »', court: 'devis pas en attente' };
  if (d.complementaire) return { raison: 'péniche en complément : la relance part sur le devis demandé', court: 'péniche en complément' };
  if (!vraiEnvoi(d)) return { raison: 'jamais envoyé au vrai client', court: 'devis pas envoyé au client par le site' };
  if (dem && (dem.archive || !OUVERTES.has(dem.statut))) return { raison: 'opportunité fermée ou en cours de discussion', court: dem.archive ? 'opportunité archivée' : 'opportunité fermée ou en discussion' };
  if (SR.devisSansRelance(d, bySlug, now)) return { raison: 'plateaux repas', court: 'plateaux repas' };
  if (tropProche(d, now)) return { raison: 'événement passé ou dans moins de 2 jours', court: 'événement trop proche' };
  if (!client?.email) return { raison: 'pas d’e-mail', court: 'pas d’e-mail' };
  if (client.nePasContacter || client.desinscrit?.email) return { raison: 'client désinscrit', court: 'client désinscrit' };
  if (nbRelances(d, dem) >= NB) return { raison: 'relances terminées', court: 'relances terminées' };
  const act = actionApresEnvoi(d, dem, client);
  if (act) return { raison: 'action de l’équipe après l’envoi (' + act + ') : relances automatiques arrêtées', court: act };
  return null;
}
function tropProche(d, now) {
  const date = String(d.evenement?.date || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= SR.jourParis(now + 2 * 864e5);
}
/* délai compté depuis le premier envoi du devis, puis depuis la relance automatique précédente */
const depart = d => [...(d.envois || []).filter(x => x && !x.essai).map(x => x.at), ...(d.relances || []).filter(r => r && r.auto).map(r => r.at), d.envoyeLe]
  .filter(Boolean).map(x => Date.parse(x)).filter(x => !isNaN(x)).sort((a, b) => b - a)[0];

/* raison de ne pas relancer (texte) ou null si la relance peut partir ; `etape` = index du modèle à envoyer */
function examiner(d, { dem, client, bySlug = new Map(), now = Date.now() } = {}) {
  const b = blocage(d, { dem, client, bySlug, now });
  if (b) return { raison: b.raison };
  const n = nbRelances(d, dem), t = depart(d);
  const delai = (DELAIS_H[n] ?? 48) * 36e5;
  if (!t || now - t < delai) return { raison: `action de moins de ${DELAIS_H[n] ?? 48} h` };
  if (now - t > J30) return { raison: 'plus de 30 jours sans nouvelle' };
  return { etape: n, modele: ETAPES[n] };
}

/* relances encore à venir, pour la frise des opportunités (Jean-Luc, 2026-12-23) : pour chaque numéro restant, la vraie date
   d'envoi prévue (`prevue`, 9 h – 19 h, ni dimanche ni jour férié) ou la raison pour laquelle elle ne partira pas (`non`).
   Mêmes règles que l'envoi (blocage, délais) : la frise ne peut pas annoncer autre chose que ce qui part. */
function planRelances(d, { dem, client, bySlug = new Map(), now = Date.now(), feries = () => [], actif = true } = {}) {
  const out = [];
  let non = actif ? blocage(d, { dem, client, bySlug, now })?.court || '' : 'relances automatiques arrêtées', t = depart(d);
  if (!non && !t) non = 'date d’envoi inconnue';
  for (let n = nbRelances(d, dem); n < NB; n++) {
    if (!non) {
      const du = prochainCreneau(Math.max(now, t + DELAIS_H[n] * 36e5), feries);
      if (du - t > J30) non = 'plus de 30 jours sans nouvelle';
      else if (tropProche(d, du)) non = 'événement trop proche';
      else { out.push({ n: n + 1, prevue: new Date(du).toISOString() }); t = du; continue; }
    }
    out.push({ n: n + 1, non });
  }
  return out;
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

module.exports = { memeContenu, actionApresEnvoi, examiner, planRelances, prochainCreneau, creneauOk, nbRelances, vraiEnvoi, ETAPES, NB, PAR_TOUR, H48, DELAIS_H, calculOffre, lignesOffre, sansOffre, confOffre, ligneAlim, ID_OFFRE, NOM_MAGNUM };
