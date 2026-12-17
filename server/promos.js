'use strict';
/* Offres promo (Jean-Luc, 2026-11-29) : « −10 % sur le traiteur jusqu'au vendredi 14 ».
   Créées dans Back-office > CRM > Offre promo. Chaque offre a une portée (tout le site, des rubriques, des spécialités
   ou des produits), une remise (pourcentage, ou montant en euros TTC sur la commande), des dates et un pop-up sur le site.
   La remise s'applique toute seule dans « Ma sélection » (public/js/site.js, même calcul) et se retrouve sur le devis :
   - pourcentage : chaque ligne concernée garde son prix barré (puBaseCents) et sa remise (remisePct), comme une remise de ligne ;
   - montant : une ligne « Offre promo » en négatif, hors remise globale du devis.
   Le personnel (prix réservés à l'administrateur) et la livraison ne sont jamais remisés, sauf si la rubrique Personnel
   est choisie expressément. Une seule remise en pourcentage par ligne : la plus forte. */

const RUB_PERSONNEL = 'personnel';
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const PORTEES = ['tout', 'rubriques', 'specialites', 'produits'];
/* pages où le pop-up peut s'ouvrir : partout, l'accueil, les pages des prestations en promo, ou les deux */
const PAGES_POPUP = ['partout', 'accueil', 'concernees', 'accueil-concernees'];

const jourParis = (now = new Date()) => new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const dateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
/* « vendredi 14 décembre » */
function dateLongue(d) {
  if (!dateOk(d)) return '';
  const x = new Date(d + 'T12:00:00Z');
  return `${JOURS[x.getUTCDay()]} ${x.getUTCDate() === 1 ? '1er' : x.getUTCDate()} ${MOIS[x.getUTCMonth()]}`;
}
const pctTxt = v => String(Math.round(v * 10) / 10).replace('.', ',');
const eurTxt = c => (c % 100 ? (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(c / 100)).replace(/\s/g, ' ') + ' €';

/* nettoyage d'une offre envoyée par le back-office */
function normaliser(b = {}, avant = {}) {
  const s = (v, n = 200) => String(v ?? '').trim().slice(0, n);
  const type = b.type === 'eur' ? 'eur' : 'pct';
  const num = v => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
  const valeur = type === 'pct' ? Math.min(90, Math.max(0, Math.round(num(b.valeur) * 10) / 10)) : Math.max(0, Math.round(num(b.valeur) * 100));
  const portee = PORTEES.includes(b.portee) ? b.portee : 'tout';
  const cibles = portee === 'tout' ? [] : [...new Set((Array.isArray(b.cibles) ? b.cibles : []).map(x => s(x, 120)).filter(Boolean))].slice(0, 500);
  return {
    ...avant,
    nom: s(b.nom, 120), statut: b.statut === 'active' ? 'active' : 'brouillon',
    type, valeur, minCents: Math.max(0, Math.round(num(b.min) * 100)),
    debut: dateOk(b.debut) ? b.debut : '', fin: dateOk(b.fin) ? b.fin : '',
    portee, cibles,
    titre: s(b.titre, 90), texte: s(b.texte, 220), bouton: s(b.bouton, 40), photo: s(b.photo, 300),
    popup: b.popup !== false && b.popup !== '0',
    /* réglages du pop-up (Jean-Luc, 2026-11-29) ; valeurs par défaut = recommandations de Claude */
    pages: PAGES_POPUP.includes(b.pages) ? b.pages : 'partout',
    parVisite: [1, 2].includes(+b.parVisite) ? +b.parVisite : 1,
    maxAffichages: [1, 2, 3, 5, 10, 0].includes(+b.maxAffichages) && b.maxAffichages !== '' && b.maxAffichages != null ? +b.maxAffichages : 3,
    reposJours: [0, 1, 3, 7].includes(+b.reposJours) && b.reposJours !== '' && b.reposJours != null ? +b.reposJours : 3,
    delaiSec: [5, 10, 20, 30].includes(+b.delaiSec) ? +b.delaiSec : 10,
  };
}

/* erreurs bloquantes avant d'activer une offre */
function erreurs(p) {
  const e = [];
  if (!(p.valeur > 0)) e.push(p.type === 'pct' ? 'Indiquez le pourcentage de remise.' : 'Indiquez le montant de la remise.');
  if (!p.debut || !p.fin) e.push('Indiquez la date de début et la date de fin.');
  else if (p.fin < p.debut) e.push('La date de fin est avant la date de début.');
  if (p.portee !== 'tout' && !p.cibles.length) e.push('Choisissez au moins une ' + ({ rubriques: 'rubrique', specialites: 'spécialité', produits: 'prestation' }[p.portee]) + '.');
  return e;
}

/* état d'une offre aujourd'hui : brouillon, a-venir, en-cours, terminee */
function etat(p, now = new Date()) {
  if (p.statut !== 'active') return 'brouillon';
  const j = jourParis(now);
  if (p.debut && j < p.debut) return 'a-venir';
  if (p.fin && j > p.fin) return 'terminee';
  return 'en-cours';
}
const enCours = (liste, now) => (liste || []).filter(p => etat(p, now) === 'en-cours' && p.valeur > 0).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(b.creeLe || '').localeCompare(String(a.creeLe || '')));

/* toutes les spécialités du site (sous-rubriques), avec leur rubrique */
const specialites = c => (c.rubriques || []).flatMap(r => (r.sous || []).map(x => ({ slug: x.slug, nom: x.nom || x.slug, rubrique: r.slug, rubriqueNom: r.nom, statut: x.statut })));

/* une fiche est-elle concernée ? */
function concerne(p, prod) {
  if (!prod) return false;
  const rubs = [prod.rubrique, ...(prod.autresRubriques || [])];
  if (p.portee === 'tout') return !rubs.includes(RUB_PERSONNEL) && !prod.lieu;
  if (p.portee === 'rubriques') return rubs.some(r => p.cibles.includes(r));
  if (p.portee === 'specialites') return [prod.sous, ...(prod.autresSous || [])].some(x => x && p.cibles.includes(x));
  if (p.portee === 'produits') return p.cibles.includes(prod.slug);
  return false;
}
const produitsConcernes = (p, c) => (c.produits || []).filter(x => x.statut !== 'masque' && concerne(p, x));

/* « sur toute la carte », « sur le Buffet antillais », « sur Cocktails & buffets français et Douceurs » */
function libellePortee(p, c) {
  if (p.portee === 'tout') return 'sur toute la carte';
  const et = l => l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1];
  if (p.portee === 'rubriques') return 'sur ' + et(p.cibles.map(s => (c.rubriques || []).find(r => r.slug === s)?.nom).filter(Boolean));
  if (p.portee === 'specialites') { const sp = specialites(c); return 'sur ' + et(p.cibles.map(s => sp.find(x => x.slug === s)?.nom).filter(Boolean).map(n => /^(buffet|plateau|cocktail)/i.test(n) ? 'le ' + n.charAt(0).toLowerCase() + n.slice(1) : n)); }
  const l = p.cibles.map(s => c.bySlug?.get(s)).filter(Boolean);
  return l.length === 1 ? 'sur ' + String(l[0].titre).replace(/\*\*/g, '') : `sur une sélection de ${l.length} prestations`;
}
const remiseTxt = p => p.type === 'pct' ? `−${pctTxt(p.valeur)} %` : `${eurTxt(p.valeur)} offerts`;
/* textes du pop-up : ceux tapés dans le back-office, sinon écrits tout seuls */
function textes(p, c) {
  const portee = libellePortee(p, c);
  const titre = p.titre || `${remiseTxt(p)} ${portee}`;
  const quand = p.fin ? `jusqu’au ${dateLongue(p.fin)}` : '';
  const mini = p.minCents ? `dès ${eurTxt(p.minCents)} de commande` : '';
  const texte = p.texte || [quand ? quand.charAt(0).toUpperCase() + quand.slice(1) : '', mini].filter(Boolean).join(', ') + '. La remise s’applique automatiquement dans votre sélection.';
  return { titre, texte, portee, remise: remiseTxt(p), quand, bouton: p.bouton || 'J’en profite', badge: p.type === 'pct' ? `−${pctTxt(p.valeur)} %` : `−${eurTxt(p.valeur)}` };
}
/* page qui montre les produits concernés */
function lien(p, c) {
  if (p.portee === 'tout') return '/boutique';
  if (p.portee === 'rubriques' && p.cibles.length === 1) return '/' + p.cibles[0];
  if (p.portee === 'specialites' && p.cibles.length === 1) { const x = specialites(c).find(y => y.slug === p.cibles[0]); if (x) return `/${x.rubrique}/${x.slug}`; }
  if (p.portee === 'produits' && p.cibles.length === 1) { const x = c.bySlug?.get(p.cibles[0]); if (x) return `/${x.rubrique}/${x.slug}`; }
  return '/offre/' + p.id;
}

/* photo du pop-up (Jean-Luc, 2026-11-30 : « jamais une photo qui fait IA ») : celle choisie dans l'offre, sinon une photo
   déjà validée comme vraie photo : vignette ou bandeau de la rubrique / de la spécialité (data/credits-photos-univers.md),
   bandeau de la boutique pour « tout le site ». Les photos des fiches ne servent qu'en dernier recours (certaines viennent du brouillon). */
const estImage = u => !!u && !/\.(mp4|mov|webm)(\?|$)/i.test(u);
function photoDe(p, L, c = {}) {
  if (p.photo) return p.photo;
  const rubs = c.rubriques || [], cands = [];
  if (p.portee === 'tout') cands.push(c.reglages?.bandeaux?.boutique?.photo);
  if (p.portee === 'rubriques') for (const s of p.cibles || []) { const r = rubs.find(x => x.slug === s); if (r) cands.push(r.photoAccueil, r.bandeauPhoto, r.photo); }
  if (p.portee === 'specialites') for (const s of p.cibles || []) { const x = specialites(c).find(y => y.slug === s), r = rubs.find(y => y.slug === x?.rubrique), so = (r?.sous || []).find(y => y.slug === s); if (so) cands.push(so.photoVignette, so.photo, so.bandeauPhoto); }
  if (p.portee === 'produits') for (const s of p.cibles || []) cands.push(c.bySlug?.get(s)?.photos?.[0]?.src);
  const prods = L.map(x => x.photos?.[0]?.src).filter(Boolean);
  cands.push(...prods.filter(u => /pexels|unsplash|-client-|client-\d/i.test(u)), ...prods);
  return cands.find(estImage) || '';
}
/* adresses des pages « concernées » : fiches des prestations, rubriques / spécialités choisies, page de l'offre */
function pagesConcernees(p, c, L) {
  const out = new Set([lien(p, c), '/offre/' + p.id]);
  for (const x of L) out.add(`/${x.rubrique}/${x.slug}`);
  if (p.portee === 'rubriques') for (const r of p.cibles) out.add('/' + r);
  if (p.portee === 'specialites') for (const x of specialites(c)) if (p.cibles.includes(x.slug)) out.add(`/${x.rubrique}/${x.slug}`);
  return [...out];
}
/* ce que reçoit le navigateur (window.MG.promos) : le calcul y est le même qu'ici */
function pourSite(c, now) {
  return enCours(c.promos, now).map(p => {
    const t = textes(p, c);
    const sauf = p.portee === 'tout' ? (c.produits || []).filter(x => !concerne(p, x)).map(x => x.slug) : null;
    const L = produitsConcernes(p, c);
    return { id: p.id, type: p.type, valeur: p.valeur, minCents: p.minCents || 0, fin: p.fin, popup: p.popup !== false, photo: photoDe(p, L, c), lien: lien(p, c), ...t,
      tout: p.portee === 'tout', sauf, slugs: p.portee === 'tout' ? null : L.map(x => x.slug),
      reglage: { parVisite: p.parVisite ?? 1, max: p.maxAffichages ?? 3, repos: p.reposJours ?? 3, delai: p.delaiSec ?? 10, accueil: /accueil|partout/.test(p.pages || 'partout'),
        pages: !p.pages || p.pages === 'partout' || (p.portee === 'tout' && /concernees/.test(p.pages)) ? null : /concernees/.test(p.pages) ? pagesConcernees(p, c, L) : [] } };
  });
}

/* ---------- calcul de la remise d'une sélection ----------
   lignes : lignes de « Ma sélection » (slug, qte, prixCents, supCents, supplements, lieu)
   Renvoie { lignes: [{ promo, pct, remiseCents } | null], montants: [{ id, nom, cents, tva }], totalCents } */
const baseLigne = l => l.prixCents == null ? 0 : (l.prixCents + (l.supCents || 0)) * (Number(l.qte) || 0) + (l.supplements || []).reduce((s, x) => s + x.n * x.puCents, 0);
const apresPct = (l, pct) => Math.round((l.prixCents + (l.supCents || 0)) * (1 - pct / 100)) * (Number(l.qte) || 0) + (l.supplements || []).reduce((s, x) => s + x.n * Math.round(x.puCents * (1 - pct / 100)), 0);
/* PROMOTIONS NON CUMULABLES (Jean-Luc 2026-12-17 : « s'il y a 10 % sur les cocktails et qu'on offre 10 % à un client, il ne peut pas
   avoir 20 % ») : une seule offre promo par commande, celle qui fait gagner le plus au client ; jamais deux offres additionnées. */
function calculer(lignes, promos, c) {
  const vise = (p, l) => !l.lieu && l.prixCents != null && concerne(p, c.bySlug.get(l.slug));
  const assiette = p => lignes.reduce((s, l) => s + (vise(p, l) ? baseLigne(l) : 0), 0);
  const ok = p => !p.minCents || assiette(p) >= p.minCents;
  const seule = p => {
    if (p.type === 'pct') {
      const parLigne = lignes.map(l => {
        if (!vise(p, l)) return null;
        const remiseCents = baseLigne(l) - apresPct(l, p.valeur);
        return remiseCents > 0 ? { promo: { id: p.id, nom: textes(p, c).titre }, pct: p.valeur, remiseCents } : null;
      });
      return { lignes: parLigne, montants: [], totalCents: parLigne.reduce((s, x) => s + (x?.remiseCents || 0), 0) };
    }
    const vis = lignes.filter(l => vise(p, l)), cents = Math.min(p.valeur, assiette(p));
    const m = cents > 0 ? [{ id: p.id, nom: textes(p, c).titre, cents, tva: c.bySlug.get(vis[0]?.slug)?.tva ?? 10 }] : [];
    return { lignes: lignes.map(() => null), montants: m, totalCents: m.reduce((s, x) => s + x.cents, 0) };
  };
  let best = { lignes: lignes.map(() => null), montants: [], totalCents: 0 };
  for (const p of promos.filter(p => (p.type === 'pct' || p.type === 'eur') && ok(p))) { const r = seule(p); if (r.totalCents > best.totalCents) best = r; }
  return best;
}

/* une offre promo du site ET une offre personnelle (relance, anniversaire, traiteur −10 %…) : on garde seulement la plus avantageuse
   pour le client. promoCents = remise de l'offre promo ; perso = { type: pct|eur|livraison|cadeau, cents } (cents = valeur en euros,
   frais de livraison épargnés pour « livraison » ; un cadeau n'a pas de montant : une vraie remise passe devant). Renvoie 'promo' ou 'perso'. */
function meilleureOffre(promoCents, perso) {
  if (!perso) return 'promo';
  if (!(promoCents > 0)) return 'perso';
  if (perso.type === 'cadeau') return 'promo';
  return (perso.cents || 0) > promoCents ? 'perso' : 'promo';
}
const NON_CUMULABLE = 'Offre non cumulable avec d’autres promotions.';

module.exports = { meilleureOffre, NON_CUMULABLE, PAGES_POPUP, pagesConcernees, photoDe, normaliser, erreurs, etat, enCours, specialites, concerne, produitsConcernes, libellePortee, textes, lien, pourSite, calculer, dateLongue, jourParis, baseLigne };
