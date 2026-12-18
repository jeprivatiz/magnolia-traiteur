'use strict';
/* Bons d'achat offerts (Jean-Luc, 2026-12-18) : « offrir à des personnes des bons d'achat sur notre site, on fixe le montant,
   on coche les rubriques (spécialité, cocktail français, champagne…) ; la personne n'a rien à payer, ou seulement la livraison,
   ou on lui offre un pourcentage (30, 40, 50 %) ».
   Back-office › CRM › Bons d'achat (#/bons) : création, envoi par e-mail / SMS, annulation. Collection store `bons`.
   Le bénéficiaire reçoit un code (MAG-XXXX-XXXX) et un lien /bon/<code> : le bon est gardé dans son navigateur (mg_bon)
   et s'applique tout seul dans « Ma sélection » (même calcul dans public/js/site.js, bonCalc) puis sur la demande et le devis :
   une ligne « Bon d'achat » en négatif (hors remise globale), et une ligne pour la livraison offerte quand tout est offert.
   Un bon sert UNE fois (marqué « utilisé » avec la demande) et n'est jamais cumulable avec une offre promo ou une offre
   personnelle (règle du 2026-12-17) : le bon passe devant. */
const crypto = require('crypto');

const MODES = [
  ['offert', 'Rien du tout : tout est offert, livraison comprise'],
  ['livraison', 'Seulement la livraison : les prestations sont offertes'],
  ['pct', 'Une partie : on offre un pourcentage (30 %, 40 %, 50 %…)'],
];
const PCTS = [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100];
/* durée de validité (Jean-Luc 2026-12-18 : « il faut indiquer une durée pour le bon d'achat ») : 1 an par défaut */
const DUREES = [[1, '1 mois'], [2, '2 mois'], [3, '3 mois'], [6, '6 mois'], [12, '1 an'], [24, '2 ans']];
const dureeTxt = m => (DUREES.find(d => d[0] === +m) || [])[1] || '';
/* pas de rendu de monnaie (Jean-Luc 2026-12-18 : « bon de 200 €, commande de 150 € : on ne rend pas la monnaie ; ils peuvent commander plus ») */
/* Jean-Luc 2026-12-18 : bien écrit sur le bon, l'e-mail et le SMS */
const CUMUL = 'Ce bon d’achat n’est pas utilisable avec une autre offre promotionnelle.';
const MONNAIE = 'Le bon s’utilise en une seule fois et ne rend pas la monnaie : si votre commande est inférieure au montant du bon, la différence n’est pas remboursée. Vous pouvez commander davantage et ne payer que la différence.';
/* lettres types (Jean-Luc 2026-12-18 : « nous vous remercions de nous avoir fait confiance pour votre événement… nous vous offrons
   ce bon d'achat d'une valeur de X € à utiliser jusqu'au… ») : le texte garde ses repères {…}, remplis à l'affichage (messageRendu) */
const LETTRES_TYPES = [
  { id: 'merci', nom: 'Remerciement après un événement', texte: 'Nous vous remercions de nous avoir fait confiance pour votre {evenement}{date_evenement}. Ce fut un plaisir de vous accompagner, et nous restons à votre entière disposition pour vos prochains événements.\n\nEn attendant, et afin de vous faire découvrir de nouveaux produits, nous avons le plaisir de vous offrir ce bon d’achat d’une valeur de {montant}, à utiliser jusqu’au {fin}, en remerciement de votre confiance.' },
  { id: 'fidelite', nom: 'Fidélité et découverte de nos nouveautés', texte: 'Vous nous avez fait confiance et nous vous en remercions sincèrement. Pour vous faire découvrir nos nouveautés, toute l’équipe Magnolia Traiteur a le plaisir de vous offrir ce bon d’achat d’une valeur de {montant}, valable jusqu’au {fin}.\n\nNous restons à votre entière disposition pour vos prochains événements et nous réjouissons de vous retrouver très bientôt.' },
];
const monnaie = x => x.mode !== 'pct' || x.montantCents > 0;
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; /* sans O/0 ni I/1, pour une dictée au téléphone sans erreur */
/* photo du bon (Jean-Luc 2026-12-18 : « une photo de cadeau avec un gros ruban ») : Pexels 5485173, kaboompics, licence Pexels */
const PHOTO = '/site/bon/cadeau-ruban.jpg';
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const jourParis = (now = new Date()) => new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const dateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const dateLongue = d => { if (!dateOk(d)) return ''; const x = new Date(d + 'T12:00:00Z'); return `${x.getUTCDate() === 1 ? '1er' : x.getUTCDate()} ${MOIS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const eur = c => (c % 100 ? (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : (c / 100).toLocaleString('fr-FR')).replace(/\s/g, ' ') + ' €';
const pctTxt = v => String(Math.round(v * 10) / 10).replace('.', ',');

function nouveauCode() {
  const bloc = () => Array.from({ length: 4 }, () => LETTRES[crypto.randomInt(LETTRES.length)]).join('');
  return `MAG-${bloc()}-${bloc()}`;
}
/* « mag x7k2 pq9d » tapé n'importe comment → « MAG-X7K2-PQ9D » */
function codePropre(v) {
  const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const corps = s.startsWith('MAG') ? s.slice(3) : s;
  return corps.length === 8 ? `MAG-${corps.slice(0, 4)}-${corps.slice(4)}` : '';
}
const dansUnAn = (now = new Date()) => { const d = new Date(now); d.setFullYear(d.getFullYear() + 1); return jourParis(d); };

/* nettoyage d'un bon envoyé par le back-office */
function normaliser(b = {}, avant = {}) {
  const s = (v, n = 200) => String(v ?? '').trim().slice(0, n);
  const num = v => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
  const mode = MODES.some(m => m[0] === b.mode) ? b.mode : 'offert';
  const liste = v => [...new Set((Array.isArray(v) ? v : []).map(x => s(x, 120)).filter(Boolean))].slice(0, 200);
  const be = b.beneficiaire || {};
  return {
    ...avant,
    beneficiaire: { prenom: s(be.prenom, 60), nomFamille: s(be.nomFamille, 60).toUpperCase(), email: s(be.email, 160).toLowerCase(), tel: s(be.tel, 30), societe: s(be.societe, 120) },
    deLaPart: s(b.deLaPart, 80), message: s(b.message, 1500), lettre: LETTRES_TYPES.some(l => l.id === b.lettre) ? b.lettre : '',
    evenement: s(b.evenement, 80), dateEvenement: dateOk(b.dateEvenement) ? b.dateEvenement : '',
    montantCents: Math.max(0, Math.min(5000000, Math.round(num(b.montant) * 100))),
    mode, pct: mode === 'pct' ? Math.min(100, Math.max(1, Math.round(num(b.pct)) || 30)) : null,
    rubriques: liste(b.rubriques), specialites: liste(b.specialites),
    fin: dateOk(b.fin) ? b.fin : (avant.fin || dansUnAn()),
    dureeMois: DUREES.some(d => d[0] === +b.dureeMois) ? +b.dureeMois : null, /* null = date choisie à la main */
    note: s(b.note, 300),
  };
}
function erreurs(x) {
  const e = [];
  if (!x.beneficiaire?.prenom && !x.beneficiaire?.nomFamille) e.push('Indiquez le prénom ou le nom de la personne.');
  if (x.mode !== 'pct' && !(x.montantCents > 0)) e.push('Indiquez le montant du bon d’achat.');
  if (x.mode === 'pct' && !(x.pct > 0)) e.push('Choisissez le pourcentage offert.');
  if (!dateOk(x.fin)) e.push('Indiquez la date de fin de validité.');
  return e;
}
/* valable · utilise · annule · expire */
function etat(x, now = new Date()) {
  if (x.statut === 'annule') return 'annule';
  if (x.utilise) return 'utilise';
  if (x.fin && jourParis(now) > x.fin) return 'expire';
  return 'valable';
}

const tout = x => !(x.rubriques || []).length && !(x.specialites || []).length;
/* une fiche est-elle couverte par le bon ? (rubriques cochées, ou spécialités cochées ; rien de coché = tout le site) */
function concerne(x, prod) {
  if (!prod || prod.lieu) return false;
  if (tout(x)) return true;
  const rubs = [prod.rubrique, ...(prod.autresRubriques || [])], sous = [prod.sous, ...(prod.autresSous || [])].filter(Boolean);
  return rubs.some(r => x.rubriques.includes(r)) || sous.some(r => x.specialites.includes(r));
}
/* prix d'une ligne de sélection, personnel et pack compris (comme lineTotal de public/js/site.js) */
function totalLigne(l, T = {}) {
  if (l.prixCents == null) return 0;
  let t = (l.prixCents + (l.supCents || 0)) * (Number(l.qte) || 0) + (l.supplements || []).reduce((s, x) => s + x.n * x.puCents, 0);
  if (l.personnel?.nb) t += (T.personnel?.heureCents || 0) * l.personnel.nb * l.personnel.heures;
  const pk = l.pack?.id && (T.packs || []).find(p => p.id === l.pack.id); if (pk) t += pk.prixCents * (l.pack.nb || l.qte);
  return t;
}
/* montant offert par le bon : prestations couvertes, puis livraison (seulement « tout offert »), dans la limite du montant */
function calculer(x, lignes, c, T = {}, livraisonCents = 0) {
  const assietteCents = (lignes || []).reduce((s, l) => s + (!l.lieu && concerne(x, c.bySlug.get(l.slug)) ? totalLigne(l, T) : 0), 0);
  const plafond = x.montantCents > 0 ? x.montantCents : Infinity;
  const produitsCents = Math.max(0, Math.min(plafond, x.mode === 'pct' ? Math.round(assietteCents * x.pct / 100) : assietteCents));
  const livCents = x.mode === 'offert' ? Math.max(0, Math.min(livraisonCents || 0, plafond - produitsCents)) : 0;
  return { assietteCents, produitsCents, livraisonCents: livCents, totalCents: produitsCents + livCents };
}

function specialites(c) { return (c.rubriques || []).flatMap(r => (r.sous || []).map(s => ({ slug: s.slug, nom: s.nom || s.slug, rubrique: r.slug }))); }
/* « sur toute la carte », « sur Cocktails & buffets français et le Buffet antillais » */
function libellePortee(x, c) {
  if (tout(x)) return 'sur toute la carte';
  const noms = [...x.rubriques.map(s => (c.rubriques || []).find(r => r.slug === s)?.nom), ...x.specialites.map(s => specialites(c).find(y => y.slug === s)?.nom)].filter(Boolean);
  if (!noms.length) return 'sur toute la carte';
  return 'sur ' + (noms.length === 1 ? noms[0] : noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1]);
}
/* Jean-Luc 2026-12-18 : bien dire, sous « Utiliser mon bon d’achat », que la gratuité ou le % ne vaut que pour les prestations du bon */
function seulementSur(x, c) {
  const quoi = x.mode === 'pct' ? `La remise de ${pctTxt(x.pct)} %` : 'La gratuité';
  const sur = libellePortee(x, c);
  if (sur === 'sur toute la carte') return `${quoi} s’applique à toute la carte Magnolia Traiteur, sauf les lieux à privatiser.`;
  const noms = sur.replace(/^sur /, '');
  return `${quoi} s’applique uniquement ${/ et /.test(noms) ? 'aux prestations suivantes' : 'à la prestation suivante'} : ${noms}. Toute autre prestation ajoutée à votre commande est facturée au prix normal.`;
}
/* ce que le bon offre, en une phrase */
function offreTxt(x) {
  if (x.mode === 'pct') return `${pctTxt(x.pct)} % offerts${x.montantCents ? ` (jusqu’à ${eur(x.montantCents)})` : ''}`;
  return `${eur(x.montantCents)} offerts${x.mode === 'offert' ? ', livraison comprise' : ' (la livraison reste à votre charge)'}`;
}
/* le petit mot ou la lettre type, repères remplis : {prenom} {evenement} {date_evenement} {montant} {fin} */
function messageRendu(x) {
  const ev = x.evenement ? x.evenement.replace(/^(votre|vos|le|la|les|un|une)\s+/i, '') : 'événement';
  return String(x.message || '').replace(/\{prenom\}/g, x.beneficiaire?.prenom || '').replace(/\{evenement\}/g, ev)
    .replace(/\{date_evenement\}/g, x.dateEvenement ? ' du ' + dateLongue(x.dateEvenement) : '')
    .replace(/\{montant\}/g, x.mode === 'pct' ? `${pctTxt(x.pct)} % sur votre prochaine commande${x.montantCents ? ` (jusqu’à ${eur(x.montantCents)})` : ''}` : eur(x.montantCents || 0))
    .replace(/\{fin\}/g, dateLongue(x.fin)).replace(/[ \t]+\n/g, '\n').trim();
}
const parasHtml = t => String(t).split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
function titre(x) { return x.mode === 'pct' ? `Bon d’achat −${pctTxt(x.pct)} %` : `Bon d’achat de ${eur(x.montantCents)}`; }
/* page où la personne choisit : la rubrique ou la spécialité cochée s'il n'y en a qu'une, sinon la boutique */
function lienChoix(x, c) {
  if (x.rubriques.length === 1 && !x.specialites.length) return '/' + x.rubriques[0];
  if (x.specialites.length === 1 && !x.rubriques.length) { const s = specialites(c).find(y => y.slug === x.specialites[0]); if (s) return `/${s.rubrique}/${s.slug}`; }
  return '/boutique';
}
const nomBenef = x => [x.beneficiaire?.prenom, x.beneficiaire?.nomFamille].filter(Boolean).join(' ');

/* ce que reçoit le navigateur (GET /api/bons/:code) : le calcul est refait à l'identique dans « Ma sélection » */
function pourSite(x, c) {
  return {
    code: x.code, prenom: x.beneficiaire?.prenom || '', deLaPart: x.deLaPart || '', mode: x.mode, pct: x.pct, montantCents: x.montantCents,
    fin: x.fin, finTxt: dateLongue(x.fin), duree: dureeTxt(x.dureeMois), monnaie: monnaie(x), titre: titre(x), offre: offreTxt(x), portee: libellePortee(x, c), lien: lienChoix(x, c),
    tout: tout(x), slugs: tout(x) ? null : (c.produits || []).filter(p => p.statut !== 'masque' && concerne(x, p)).map(p => p.slug),
  };
}

/* ---------- messages au bénéficiaire ---------- */
function emailHtml(x, c, { lien, R = {}, site = '' }) {
  const p = x.beneficiaire?.prenom || '', de = x.deLaPart || 'Magnolia Traiteur', portee = libellePortee(x, c);
  const paie = x.mode === 'offert' ? 'Vous n’avez rien à payer : les prestations et la livraison sont offertes.' : x.mode === 'livraison' ? 'Les prestations sont offertes : seule la livraison reste à votre charge.' : `La remise de ${pctTxt(x.pct)} % s’applique toute seule à votre commande.`;
  return `<div style="font-family:Arial,sans-serif;color:#1f2a24;line-height:1.55;max-width:560px;margin:0 auto">
<img src="${esc(site + PHOTO)}" alt="Un cadeau pour vous" width="560" style="display:block;width:100%;max-width:560px;height:auto;border-radius:14px;margin:0 0 18px">
<p>Bonjour${p ? ' ' + esc(p) : ''},</p>
${x.message ? parasHtml(messageRendu(x)) : `<p><b>${esc(de)}</b> vous offre un bon d’achat chez Magnolia Traiteur.</p>`}
<div style="border:2px solid #b8913a;border-radius:14px;padding:22px;margin:18px 0;background:#1d3b2f;color:#f7f1e3;text-align:center">
<p style="margin:0;letter-spacing:.18em;font-size:12px;color:#d9bf7f">MAGNOLIA TRAITEUR · BON D’ACHAT</p>
<p style="margin:10px 0 4px;font-size:30px;font-weight:700;color:#fff">${esc(x.mode === 'pct' ? '−' + pctTxt(x.pct) + ' %' : eur(x.montantCents))}</p>
<p style="margin:0 0 12px;font-size:15px">${esc(portee.charAt(0).toUpperCase() + portee.slice(1))}</p>
<p style="margin:0;font-size:13px;color:#d9bf7f">Code</p><p style="margin:2px 0 10px;font-size:22px;font-weight:700;letter-spacing:.12em;color:#fff">${esc(x.code)}</p>
<p style="margin:0;font-size:13px">Valable ${x.dureeMois ? esc(dureeTxt(x.dureeMois)) + ', ' : ''}jusqu’au ${esc(dateLongue(x.fin))}</p>
<p style="margin:12px 0 0;padding-top:10px;border-top:1px solid rgba(217,191,127,.5);font-size:14px;font-weight:700;color:#f3e2b3">⚠ ${esc(CUMUL)}</p></div>
<p>${esc(paie)} Choisissez vos prestations sur notre site : le bon s’applique tout seul à votre sélection.</p>
<p style="text-align:center;margin:22px 0"><a href="${esc(lien)}" style="background:#b8913a;color:#fff;padding:13px 24px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700">Utiliser mon bon d’achat</a></p>
<p style="background:#fff7e6;border:1px solid #e2c495;border-radius:8px;padding:10px 12px;font-size:14px"><b>Important :</b> ${esc(seulementSur(x, c))}</p>
${monnaie(x) ? `<p style="background:#fbf8f1;border:1px solid #e7e1d3;border-radius:8px;padding:10px 12px;font-size:14px">${esc(MONNAIE)}</p>` : ''}
<p style="font-size:13px;color:#5d6b63">Bon valable une fois et non remboursable. ${esc(CUMUL)} Une question ? Appelez-nous${R.telephone ? ' au ' + esc(R.telephone) : ''}.</p>
<p>À très vite,<br>L’équipe Magnolia Traiteur</p></div>`;
}
function emailTexte(x, c, { lien }) {
  return `Bonjour ${x.beneficiaire?.prenom || ''},\n${x.deLaPart || 'Magnolia Traiteur'} vous offre un bon d'achat Magnolia Traiteur : ${offreTxt(x)} ${libellePortee(x, c)}.\nCode : ${x.code} · valable ${x.dureeMois ? dureeTxt(x.dureeMois) + ', ' : ''}jusqu'au ${dateLongue(x.fin)}.\n${seulementSur(x, c).replace(/’/g, "'")}\n${CUMUL.replace(/’/g, "'")}\n${monnaie(x) ? MONNAIE.replace(/’/g, "'") + '\n' : ''}${x.message ? messageRendu(x) + '\n' : ''}Utiliser mon bon : ${lien}`;
}
function smsTexte(x, c, { lien }) {
  const p = x.beneficiaire?.prenom ? x.beneficiaire.prenom + ', ' : '';
  return `Magnolia Traiteur : ${p}${x.deLaPart && x.deLaPart !== 'Magnolia Traiteur' ? x.deLaPart + ' vous offre' : 'nous vous offrons'} un bon d'achat : ${offreTxt(x)} ${tout(x) || libellePortee(x, c) === 'sur toute la carte' ? libellePortee(x, c) : 'uniquement ' + libellePortee(x, c)}. Code ${x.code}, valable jusqu'au ${dateLongue(x.fin)}${monnaie(x) ? ', en une fois, sans rendu de monnaie' : ''}. Non cumulable avec une autre offre promo. ${lien}`;
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

/* page publique /bon/<code> : la carte cadeau, et le bouton qui garde le bon dans le navigateur */
function pageHtml(x, c, { etatBon }) {
  const ok = etatBon === 'valable', ps = ok ? pourSite(x, c) : null;
  const msg = { utilise: 'Ce bon d’achat a déjà été utilisé.', annule: 'Ce bon d’achat n’est plus valable.', expire: `Ce bon d’achat a expiré le ${dateLongue(x.fin)}.` }[etatBon] || '';
  const paie = x.mode === 'offert' ? 'Vous n’avez rien à payer : les prestations et la livraison sont offertes, dans la limite du montant du bon.' : x.mode === 'livraison' ? 'Les prestations sont offertes, dans la limite du montant du bon : seule la livraison reste à votre charge.' : `La remise de ${pctTxt(x.pct)} % s’applique toute seule${x.montantCents ? `, jusqu’à ${eur(x.montantCents)} offerts` : ''}.`;
  return `<section class="wrap bon-page">
  <div class="bon-photo"><img src="${PHOTO}" alt="Un cadeau pour vous, noué d’un gros ruban" width="1600" height="720"></div>
  <div class="bon-carte"><p class="bon-sur">Magnolia Traiteur · Bon d’achat</p>
    ${x.beneficiaire?.prenom ? `<p class="bon-pour">Pour ${esc(x.beneficiaire.prenom)}${x.deLaPart ? `, de la part de ${esc(x.deLaPart)}` : ''}</p>` : ''}
    <p class="bon-val">${esc(x.mode === 'pct' ? '−' + pctTxt(x.pct) + ' %' : eur(x.montantCents))}</p>
    <p class="bon-portee">${esc(libellePortee(x, c).replace(/^sur /, 'Sur '))}</p>
    <p class="bon-code"><small>Code</small><b>${esc(x.code)}</b></p>
    <p class="bon-fin">Valable ${x.dureeMois ? esc(dureeTxt(x.dureeMois)) + ', ' : ''}jusqu’au ${esc(dateLongue(x.fin))}</p>
    <p class="bon-cumul">⚠ ${esc(CUMUL)}</p></div>
  ${x.message ? `<div class="bon-msg">${x.beneficiaire?.prenom ? `<p>Bonjour ${esc(x.beneficiaire.prenom)},</p>` : ''}${parasHtml(messageRendu(x))}</div>` : ''}
  ${ok ? `<p class="bon-txt">${esc(paie)} Choisissez vos prestations : le bon s’applique tout seul à votre sélection, puis à votre devis.</p>
  <p class="center"><a class="btn btn-or" href="${esc(ps.lien)}?bon=${encodeURIComponent(x.code)}" data-bon-go="${esc(x.code)}">Choisir mes prestations</a></p>
  <p class="bon-seul"><b>Important :</b> ${esc(seulementSur(x, c))}</p>
  ${monnaie(x) ? `<p class="bon-monnaie">💡 ${esc(MONNAIE)}</p>` : ''}
  <p class="small center">Bon valable une fois et non remboursable.</p>` : `<p class="bon-txt bon-ko">${esc(msg)} Appelez-nous${c.reglages?.telephone ? ` au <a href="tel:${esc(String(c.reglages.telephone).replace(/\s/g, ''))}">${esc(c.reglages.telephone)}</a>` : ''} : nous trouverons une solution.</p>`}
</section>`;
}

/* ---------- routes ---------- */
function routes(app, A, { store, cat, brevo, SITE, wrap, json, sameSite, audit, peut, limiter, views, isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v || ''), log = console }) {
  const lire = async () => (await store.list('bons')).map(r => r.data).filter(Boolean);
  const parCode = async code => { const k = codePropre(code); return k ? (await lire()).find(x => x.code === k) || null : null; };
  const lienBon = x => `${SITE}/bon/${encodeURIComponent(x.code)}`;
  const infos = (x, c) => ({ etat: etat(x), titre: titre(x), offre: offreTxt(x), portee: libellePortee(x, c), lien: lienBon(x), finTxt: dateLongue(x.fin), nom: nomBenef(x) });

  A.get('/bons', wrap(async (req, res) => {
    const c = await cat.get();
    const bons = (await lire()).sort((a, b) => String(b.creeLe || '').localeCompare(String(a.creeLe || ''))).map(x => ({ ...x, infos: infos(x, c) }));
    const nb = r => (c.produits || []).filter(p => p.statut !== 'masque' && (p.rubrique === r || (p.autresRubriques || []).includes(r))).length;
    const rubriques = (c.rubriques || []).filter(r => r.statut !== 'masque').map(r => ({ slug: r.slug, nom: r.nom, nb: nb(r.slug), sous: (r.sous || []).filter(s => s.statut !== 'masque').map(s => ({ slug: s.slug, nom: s.nom || s.slug })) }));
    res.set('Cache-Control', 'no-store').json({ bons, rubriques, aujourdhui: jourParis(), dansUnAn: dansUnAn(), modes: MODES, pcts: PCTS, durees: DUREES, monnaie: MONNAIE, cumul: CUMUL, lettres: LETTRES_TYPES });
  }));
  A.post('/bons/apercu', sameSite, json, wrap(async (req, res) => {
    const c = await cat.get(), x = { code: 'MAG-XXXX-XXXX', ...normaliser(req.body || {}) };
    res.json({ ...infos(x, c), message: messageRendu(x), erreurs: erreurs(x), nbProduits: (c.produits || []).filter(p => p.statut !== 'masque' && concerne(x, p)).length });
  }));
  /* 👁 ce que la personne recevra (Jean-Luc 2026-12-18) : e-mail, SMS et page du bon, sans rien envoyer */
  A.post('/bons/apercu-envoi', sameSite, json, wrap(async (req, res) => {
    const c = await cat.get(), R = c.reglages || {}, b = req.body || {}, avant = b.id ? await store.get('bons/' + String(b.id).slice(0, 40)) : null;
    const x = { code: avant?.code || 'MAG-XXXX-XXXX', ...normaliser(b, avant || {}) };
    if (!x.deLaPart) x.deLaPart = 'Magnolia Traiteur';
    const lien = lienBon(x), doc = h => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:18px;background:#f4f1ea">${h}</body></html>`;
    res.json({ sujet: `🎁 ${x.beneficiaire.prenom ? x.beneficiaire.prenom + ', ' : ''}un bon d’achat Magnolia Traiteur vous est offert`, email: doc(emailHtml(x, c, { lien, R, site: SITE })), sms: smsTexte(x, c, { lien }),
      page: views.layout(c, { title: titre(x), body: pageHtml(x, c, { etatBon: 'valable' }), path: '/bon/apercu', bodyClass: 'p-bon' }), destinataire: { email: x.beneficiaire.email, tel: x.beneficiaire.tel } });
  }));
  A.post('/bons', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const b = req.body || {}, id = /^bon_[\w-]{6,30}$/.test(b.id || '') ? b.id : 'bon_' + crypto.randomBytes(5).toString('hex');
    const avant = (await store.get('bons/' + id)) || null;
    if (avant && etat(avant) === 'utilise') return res.status(400).json({ error: 'Ce bon a déjà été utilisé : il ne peut plus être modifié.' });
    let code = avant?.code;
    if (!code) { const pris = new Set((await lire()).map(x => x.code)); do code = nouveauCode(); while (pris.has(code)); }
    const x = { ...normaliser(b, avant || {}), id, code, statut: avant?.statut || 'actif', creeLe: avant?.creeLe || new Date().toISOString(), creePar: avant?.creePar || req.ctx.name, majLe: new Date().toISOString(), majPar: req.ctx.name };
    if (!x.deLaPart) x.deLaPart = 'Magnolia Traiteur';
    const e = erreurs(x); if (e.length) return res.status(400).json({ error: e.join(' ') });
    await store.set('bons/' + id, x);
    audit(req.ctx, avant ? 'bon d’achat modifié' : 'bon d’achat créé', 'bons/' + id, `${x.code} · ${nomBenef(x)}`);
    res.json({ ok: true, id, bon: { ...x, infos: infos(x, await cat.get()) } });
  }));
  A.post('/bons/:id/envoyer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const x = await store.get('bons/' + req.params.id); if (!x) return res.status(404).json({ error: 'Bon introuvable.' });
    if (etat(x) !== 'valable') return res.status(400).json({ error: 'Ce bon n’est plus valable : rien n’a été envoyé.' });
    const c = await cat.get(), R = c.reglages || {}, lien = lienBon(x), b = req.body || {}, out = {};
    const veutMail = b.email !== false, veutSms = b.sms !== false;
    if (veutMail) {
      if (!isEmail(x.beneficiaire.email)) out.email = 'pas d’e-mail';
      else { const r = await brevo.sendEmail({ to: x.beneficiaire.email, name: nomBenef(x), replyTo: R.email, tags: ['bon-achat'], subject: `🎁 ${x.beneficiaire.prenom ? x.beneficiaire.prenom + ', ' : ''}un bon d’achat Magnolia Traiteur vous est offert`, html: emailHtml(x, c, { lien, R, site: SITE }), text: emailTexte(x, c, { lien }) }).catch(e => ({ error: e.message }));
        out.email = r?.error || r?.skipped ? 'non parti : ' + (r.error || r.skipped) : 'envoyé'; }
    }
    if (veutSms) {
      if (String(x.beneficiaire.tel || '').replace(/\D/g, '').length < 9) out.sms = 'pas de portable';
      else { const r = await brevo.sendSms({ to: x.beneficiaire.tel, content: smsTexte(x, c, { lien }) }).catch(e => ({ error: e.message }));
        out.sms = r?.error || r?.skipped ? 'non parti : ' + (r.error || r.skipped) : 'envoyé'; }
    }
    const x2 = { ...x, envois: [...(x.envois || []), { at: new Date().toISOString(), par: req.ctx.name, ...out }].slice(-20) };
    await store.set('bons/' + x.id, x2);
    audit(req.ctx, 'bon d’achat envoyé', 'bons/' + x.id, `${x.code} · e-mail : ${out.email || 'non'} · SMS : ${out.sms || 'non'}`);
    res.json({ ok: true, ...out });
  }));
  A.post('/bons/:id/statut', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const x = await store.get('bons/' + req.params.id); if (!x) return res.status(404).json({ error: 'Bon introuvable.' });
    const annuler = req.body?.statut === 'annule';
    /* « Rendre à nouveau utilisable » : un bon utilisé pour une demande abandonnée redevient valable */
    const x2 = annuler ? { ...x, statut: 'annule', annuleLe: new Date().toISOString(), annulePar: req.ctx.name } : { ...x, statut: 'actif', utilise: null, ...(x.utilise ? { anciennesUtilisations: [...(x.anciennesUtilisations || []), x.utilise] } : {}) };
    await store.set('bons/' + x.id, x2);
    audit(req.ctx, annuler ? 'bon d’achat annulé' : 'bon d’achat réactivé', 'bons/' + x.id, x.code);
    res.json({ ok: true });
  }));
  A.post('/bons/:id/supprimer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const x = await store.get('bons/' + req.params.id); if (!x) return res.status(404).json({ error: 'Bon introuvable.' });
    if (x.utilise) return res.status(400).json({ error: 'Ce bon a été utilisé : annulez-le plutôt, pour garder la trace.' });
    await store.delete('bons/' + x.id);
    audit(req.ctx, 'bon d’achat supprimé', 'bons/' + x.id, x.code);
    res.json({ ok: true });
  }));

  /* site : vérifier un code (« Ma sélection », lien du bon) */
  const essais = limiter ? limiter(60, 10 * 60e3) : () => true;
  app.get('/api/bons/:code', wrap(async (req, res) => {
    if (!essais('bon|' + req.ip)) return res.status(429).json({ error: 'Trop d’essais. Réessayez dans quelques minutes ou appelez-nous.' });
    const x = await parCode(req.params.code), c = await cat.get();
    res.set('Cache-Control', 'no-store');
    if (!x) return res.status(404).json({ error: 'Ce code de bon d’achat n’existe pas. Vérifiez-le (il commence par MAG-).' });
    const e = etat(x);
    if (e !== 'valable') return res.status(410).json({ error: { utilise: 'Ce bon d’achat a déjà été utilisé.', annule: 'Ce bon d’achat n’est plus valable.', expire: `Ce bon d’achat a expiré le ${dateLongue(x.fin)}.` }[e] });
    res.json({ ok: true, bon: pourSite(x, c) });
  }));
  app.get('/bon/:code', wrap(async (req, res, next) => {
    const x = await parCode(req.params.code); if (!x) return next();
    const c = await cat.get();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex');
    res.send(views.layout(c, { title: titre(x) + ' · Magnolia Traiteur', body: pageHtml(x, c, { etatBon: etat(x) }), path: '/bon/' + x.code, bodyClass: 'p-bon' }));
  }));

  /* demande du site : bon valable pour ce code, ou null */
  async function valable(code) { const x = await parCode(code); return x && etat(x) === 'valable' ? x : null; }
  async function marquerUtilise(id, u) { const x = await store.get('bons/' + id); if (x && !x.utilise) await store.set('bons/' + id, { ...x, utilise: { at: new Date().toISOString(), ...u } }); }
  return { valable, marquerUtilise, parCode };
}

module.exports = { LETTRES_TYPES, messageRendu, MODES, PCTS, DUREES, MONNAIE, CUMUL, seulementSur, monnaie, dureeTxt, nouveauCode, codePropre, normaliser, erreurs, etat, concerne, calculer, totalLigne, libellePortee, offreTxt, titre, lienChoix, pourSite, emailHtml, smsTexte, pageHtml, dateLongue, routes };
