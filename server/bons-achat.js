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
const CHAMPAGNE = require('./champagne-formats');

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
const MONNAIE = 'Le bon s’utilise en une seule fois et ne rend pas la monnaie : si votre commande est inférieure au montant du bon, la différence n’est pas remboursée. Vous pouvez commander davantage et ne payer que la différence.';
/* lettres types (Jean-Luc 2026-12-18 : « nous vous remercions de nous avoir fait confiance pour votre événement… nous vous offrons
   ce bon d'achat d'une valeur de X € à utiliser jusqu'au… ») : le texte garde ses repères {…}, remplis à l'affichage (messageRendu) */
const LETTRES_TYPES = [
  { id: 'merci', nom: 'Remerciement après un événement', texte: 'Nous vous remercions de nous avoir fait confiance pour votre {evenement}{date_evenement}. Ce fut un plaisir de vous accompagner, et nous restons à votre entière disposition pour vos prochains événements.\n\nEn attendant, et afin de vous faire découvrir de nouveaux produits, nous avons le plaisir de vous offrir ce bon d’achat d’une valeur de {montant}, à utiliser jusqu’au {fin}, en remerciement de votre confiance.' },
  { id: 'fidelite', nom: 'Fidélité et découverte de nos nouveautés', texte: 'Vous nous avez fait confiance et nous vous en remercions sincèrement. Pour vous faire découvrir nos nouveautés, toute l’équipe Magnolia Traiteur a le plaisir de vous offrir ce bon d’achat d’une valeur de {montant}, valable jusqu’au {fin}.\n\nNous restons à votre entière disposition pour vos prochains événements et nous réjouissons de vous retrouver très bientôt.' },
];
const monnaie = x => x.mode !== 'pct' || x.montantCents > 0;
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; /* sans O/0 ni I/1, pour une dictée au téléphone sans erreur */
/* photo du bon : corbeille de fruits, champagne, paquets rouges et sacs kraft Magnolia, image fournie par Jean-Luc (2026-12-27), avec la
   vraie bouteille André Diligent. Les anciennes (cadeau-ruban, cadeaux-rouges, cadeaux-fruits-champagne) restent en place : les e-mails
   déjà envoyés les affichent encore. */
const PHOTO = '/site/bon/cadeaux-champagne-andre-diligent.jpg';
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
    deLaPart: s(b.deLaPart, 80), message: s(b.message, 1500), idees: s(b.idees === undefined ? avant.idees : b.idees, 3000), lettre: LETTRES_TYPES.some(l => l.id === b.lettre) ? b.lettre : '',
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

/* bon cadeau : aucun minimum de commande. Bon de 10 % envoyé avec la demande d'avis (server/envoi-avis.js) : minimum normal
   (Jean-Luc 2026-12-27 : « on garde un minimum de 300 € aussi pour eux ») */
const PAR_AVIS = 'Envoi des avis clients';
const sansMinimum = x => x.creePar !== PAR_AVIS;
const tout = x => !(x.rubriques || []).length && !(x.specialites || []).length;
/* lignes « produits précis » de « Sur quoi ? », en plus des rubriques et spécialités (Jean-Luc 2026-12-27 : « une ligne corbeille de
   fruits frais ») : les fiches, rangées dans plusieurs rubriques, sont reconnues à leur titre ; gardées dans `specialites` */
const FAMILLES = [
  { slug: 'corbeilles-fruits-frais', ico: '🍎', nom: 'Corbeille de fruits frais', texte: 'les corbeilles de fruits frais', lien: '/boutique?q=corbeille',
    est: p => /^corbeilles?\b/i.test(String(p.titre || '').replace(/\*\*/g, '').trim()) && !/pain|viennoiserie/i.test(p.titre) },
  /* bouteille, magnum et jéroboam, réunis sur la même fiche (server/champagne-formats.js) */
  { slug: 'champagne-andre-diligent', ico: '🍾', nom: 'Champagne André Diligent', texte: 'le champagne André Diligent', lien: '/boissons/champagne-andre-diligent', rubrique: 'boissons',
    est: p => [CHAMPAGNE.SLUG, CHAMPAGNE.MAGNUM, CHAMPAGNE.JEROBOAM].includes(p.slug) },
];
/* une fiche est-elle couverte par le bon ? (rubriques cochées, ou spécialités cochées ; rien de coché = tout le site) */
function concerne(x, prod) {
  if (!prod || prod.lieu) return false;
  if (tout(x)) return true;
  const rubs = [prod.rubrique, ...(prod.autresRubriques || [])], sous = [prod.sous, ...(prod.autresSous || [])].filter(Boolean);
  return rubs.some(r => x.rubriques.includes(r)) || sous.some(r => x.specialites.includes(r)) || FAMILLES.some(f => x.specialites.includes(f.slug) && f.est(prod));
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
  const noms = [...x.rubriques.map(s => (c.rubriques || []).find(r => r.slug === s)?.nom), ...x.specialites.map(s => specialites(c).find(y => y.slug === s)).filter(s => s && !x.rubriques.includes(s.rubrique)).map(s => s.nom), ...FAMILLES.filter(f => x.specialites.includes(f.slug) && !x.rubriques.includes(f.rubrique)).map(f => f.texte)].filter(Boolean); /* les spécialités d'une rubrique cochée sont déjà dites */
  if (!noms.length) return 'sur toute la carte';
  return 'sur ' + (noms.length === 1 ? noms[0] : noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1]);
}
/* ce que le bon offre, en une phrase */
function offreTxt(x) {
  if (x.mode === 'pct') return `${pctTxt(x.pct)} % offerts${x.montantCents ? ` (jusqu’à ${eur(x.montantCents)})` : ''}`;
  return `${eur(x.montantCents)} offerts${x.mode === 'offert' ? ', livraison comprise' : ' (la livraison reste à votre charge)'}`;
}
/* ce que la personne paie : la même phrase dans l'e-mail et sur la page, la même mention sur le bon (Jean-Luc 2026-12-27 : « si on marque
   livraison offerte, il faut marquer livraison offerte ; livraison à payer, livraison à payer ») */
const paieTxt = x => x.mode === 'offert' ? 'Vous n’avez rien à payer : les prestations et la livraison sont offertes, dans la limite du montant du bon.' : x.mode === 'livraison' ? 'Les prestations sont offertes, dans la limite du montant du bon : seule la livraison reste à votre charge.' : `La remise de ${pctTxt(x.pct)} % s’applique toute seule${x.montantCents ? `, jusqu’à ${eur(x.montantCents)} offerts` : ''}.`;
const livraisonTxt = x => (x.mode === 'offert' ? 'livraison offerte' : 'livraison à payer');
const maj = t => t.charAt(0).toUpperCase() + t.slice(1);
/* le petit mot ou la lettre type, repères remplis : {prenom} {evenement} {date_evenement} {montant} {fin} {sur_quoi} {livraison} */
function messageRendu(x, c = {}) {
  const ev = x.evenement ? x.evenement.replace(/^(votre|vos|le|la|les|un|une)\s+/i, '') : 'événement';
  return String(x.message || '').replace(/\{prenom\}/g, x.beneficiaire?.prenom || '').replace(/\{evenement\}/g, ev)
    .replace(/\{date_evenement\}/g, x.dateEvenement ? ' du ' + dateLongue(x.dateEvenement) : '')
    .replace(/\{montant\}/g, x.mode === 'pct' ? `${pctTxt(x.pct)} % sur votre prochaine commande${x.montantCents ? ` (jusqu’à ${eur(x.montantCents)})` : ''}` : eur(x.montantCents || 0))
    .replace(/\{fin\}/g, dateLongue(x.fin)).replace(/\{sur_quoi\}/g, libellePortee(x, c)).replace(/\{livraison\}/g, livraisonTxt(x)).replace(/[ \t]+\n/g, '\n').trim();
}
/* ✨ lettre rédigée par l'IA d'après des idées en vrac (Jean-Luc 2026-12-27 : « on le met en vrac et l'IA la rédige ») :
   le montant et la date restent des repères {…}, pour suivre le bon s'il est corrigé ensuite */
const REPERES = ['prenom', 'evenement', 'date_evenement', 'montant', 'fin', 'sur_quoi', 'livraison'];
/* phrases écrites en toutes lettres (et non par un repère) sur ce que couvre le bon ou sur la livraison : elles ne suivent pas
   le bon quand il est corrigé ensuite (cas du 2026-12-27 : « sur toute notre carte » sur un bon limité à deux rubriques) */
const DIT_TOUT = /\b(?:toute|toutes|tout|ensemble de)\s+(?:l['’]\s*)?(?:notre|nos|votre|vos|la|le|les)?\s*(?:carte|site|catalogue|prestations|rubriques|spécialités|produits)\b/i;
const DIT_OFFERTE = /livraison\s+(?:(?:est|sera|étant|aussi|également|vous|t['’]est|y)\s+){0,3}(?:comprise|offerte|incluse|gratuite)|rien\s+(?:du tout\s+)?à\s+(?:régler|payer|débourser)/i;
const DIT_PAYER = /livraison\s+(?:(?:est|sera|reste|restera|étant)\s+)?(?:à\s+(?:votre|ta)\s+charge|à\s+(?:payer|régler)|en\s+(?:plus|supplément)|non\s+(?:comprise|offerte|incluse))|(?:hors|sauf|excepté)\s+(?:la\s+)?livraison/i;
/* ce que la lettre dit de contraire au bon : signalé dans le formulaire, bloque l'envoi */
function ecarts(x, c) {
  const t = String(x.message || ''), e = [];
  if (!tout(x) && DIT_TOUT.test(t)) e.push(`La lettre dit « ${t.match(DIT_TOUT)[0]} », mais le bon marche seulement ${libellePortee(x, c)}.`);
  if (x.mode !== 'offert' && DIT_OFFERTE.test(t)) e.push(`La lettre dit « ${t.match(DIT_OFFERTE)[0]} », mais sur le bon la livraison est à payer${x.mode === 'pct' ? ', et le reste après la remise' : ''}.`);
  if (x.mode === 'offert' && DIT_PAYER.test(t)) e.push(`La lettre dit « ${t.match(DIT_PAYER)[0]} », mais sur le bon la livraison est offerte.`);
  const j = t.match(/jusqu['’]au\s+(\d{1,2}(?:er)?\s+[a-zéû]+\s+\d{4})/i);
  if (j && j[1].toLowerCase() !== dateLongue(x.fin)) e.push(`La lettre dit « ${j[0]} », mais le bon est valable jusqu’au ${dateLongue(x.fin)}.`);
  const m = t.match(/(?:bon|valeur|montant)[^.\n{}]{0,40}?\b(\d[\d\s]*(?:,\d{1,2})?)\s*(?:€|euros)/i);
  if (m && x.mode !== 'pct' && Math.round(parseFloat(m[1].replace(/\s/g, '').replace(',', '.')) * 100) !== x.montantCents) e.push(`La lettre dit « ${m[1].trim()} € », mais le bon est de ${eur(x.montantCents)}.`);
  return e;
}
const figee = t => DIT_TOUT.test(t) || DIT_OFFERTE.test(t) || DIT_PAYER.test(t);
function promptLettre(x, c, { corriger = false } = {}) {
  const val = x.mode === 'pct' || x.montantCents > 0;
  return `Tu rédiges, pour Magnolia Traiteur (traiteur événementiel à Villebon-sur-Yvette), la lettre qui accompagne un bon d'achat offert à un client. Elle est lue dans un e-mail et sur la page du bon.
Règles strictes :
- Français impeccable, vouvoiement (tutoiement seulement si l'équipe tutoie la personne dans ses idées), ton chaleureux, élégant et sincère. 2 à 4 courts paragraphes séparés par une ligne vide, 1100 caractères au maximum en tout.
- Reprends toutes les idées de l'équipe, remises en ordre et bien écrites. N'invente RIEN : aucun fait, souvenir, plat, prix, remise, date ou promesse qui n'est pas donné ci-dessous.
- Ne commence pas par « Bonjour » et ne termine ni par une formule de politesse ni par une signature : elles sont ajoutées automatiquement. Le code du bon et le bouton pour l'utiliser sont affichés sous la lettre : n'en parle pas.
- Repères à recopier tels quels, accolades comprises, jamais remplacés par leur valeur :
${val ? `  {montant} : ce qui est offert, il sera remplacé par « ${messageRendu({ ...x, message: '{montant}' })} » (construis la phrase pour que ce texte s'y lise bien)` : '  (le montant du bon n’est pas encore choisi : ne parle d’aucun montant)'}
  {fin} : date de fin de validité, à écrire « jusqu'au {fin} »
  {sur_quoi} : ce que le bon permet de commander, à écrire « utilisable {sur_quoi} » ; il sera remplacé par exemple par « ${libellePortee(x, c)} »
  {livraison} : la livraison est-elle offerte, à écrire par exemple « utilisable {sur_quoi} ({livraison}) » ; il sera remplacé par « ${livraisonTxt(x)} »
${x.evenement ? `  {evenement}{date_evenement} : l'événement remercié, collés l'un à l'autre, à écrire « votre {evenement}{date_evenement} » ; il sera remplacé par « ${messageRendu({ ...x, message: 'votre {evenement}{date_evenement}' })} »
` : ''}- Cite ${val ? '{montant} et {fin}' : '{fin}'} une seule fois, {sur_quoi} et {livraison} une fois au plus.
- Le bon peut encore changer après ta lettre. N'écris donc JAMAIS en toutes lettres ce que le bon couvre (« toute notre carte », le nom des rubriques où il marche…), ni si la livraison est offerte, comprise ou à payer, ni « rien à régler » : seulement les repères {sur_quoi} et {livraison}. Une phrase juste sous le bon explique déjà ce que la personne paie.
- Si les idées donnent un autre montant, une autre date, d'autres rubriques ou une autre règle de livraison que le bon, c'est le bon qui a raison.
- Pas d'emoji, pas de markdown, pas de titre, pas de liste.
Réponds UNIQUEMENT avec un objet JSON, sans texte autour : {"lettre":"les paragraphes séparés par \\n\\n"}

Le bon :
prénom du client : ${x.beneficiaire?.prenom || '-'}
offert par : ${x.deLaPart || 'Magnolia Traiteur'}

Idées de l'équipe, en vrac :
"""${x.idees}"""${corriger ? `

Lettre actuelle, à corriger : garde son texte et son ton, change seulement ce qui parle du montant, de la validité, de ce que couvre le bon et de la livraison, avec les repères ci-dessus.
"""${x.message}"""` : ''}`;
}
/* lettre prête à poser dans la case, ou '' si la réponse ne convient pas */
function lettreValide(v) {
  const t = String(v ?? '').replace(/\r/g, '').replace(/\*\*/g, '').replace(/^\s*bonjour[^\n]{0,80}(\n+|$)/i, '').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length < 40 || t.length > 1500) return '';
  return [...t.matchAll(/\{([^}]*)\}/g)].every(m => REPERES.includes(m[1])) && !figee(t) ? t : '';
}
const parasHtml = t => String(t).split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
function titre(x) { return x.mode === 'pct' ? `Bon d’achat −${pctTxt(x.pct)} %` : `Bon d’achat de ${eur(x.montantCents)}`; }
/* pages des produits offerts, dans l'ordre d'arrivée : rubriques cochées, puis spécialités (sauf celles d'une rubrique cochée), puis
   lignes de FAMILLES ; vide quand le bon marche sur tout le site */
function pagesChoix(x, c) {
  const vu = y => y && y.statut !== 'masque', rub = s => (c.rubriques || []).find(r => r.slug === s && vu(r));
  return [
    ...(x.rubriques || []).map(rub).filter(Boolean).map(r => ({ nom: r.nom, lien: '/' + r.slug })),
    ...(c.rubriques || []).filter(r => vu(r) && !(x.rubriques || []).includes(r.slug)).flatMap(r => (r.sous || []).filter(s => vu(s) && (x.specialites || []).includes(s.slug)).map(s => ({ nom: s.nom || s.slug, lien: `/${r.slug}/${s.slug}` }))),
    ...FAMILLES.filter(f => (x.specialites || []).includes(f.slug)).map(f => ({ nom: f.nom, lien: f.lien })),
  ];
}
/* page où la personne arrive : la première des pages offertes, sinon la boutique (Jean-Luc 2026-12-27 : « si on propose paëlla et
   coffrets à partager, qu'il arrive sur coffrets à partager ») ; un clic mène aux autres (bandeau du bon, public/js/site.js) */
const lienChoix = (x, c) => pagesChoix(x, c)[0]?.lien || '/boutique';
const avecBon = (lien, code) => `${lien}${lien.includes('?') ? '&' : '?'}bon=${encodeURIComponent(code)}`;
const nomBenef = x => [x.beneficiaire?.prenom, x.beneficiaire?.nomFamille].filter(Boolean).join(' ');

/* ce que reçoit le navigateur (GET /api/bons/:code) : le calcul est refait à l'identique dans « Ma sélection » */
function pourSite(x, c) {
  return {
    code: x.code, prenom: x.beneficiaire?.prenom || '', deLaPart: x.deLaPart || '', mode: x.mode, pct: x.pct, montantCents: x.montantCents,
    fin: x.fin, finTxt: dateLongue(x.fin), duree: dureeTxt(x.dureeMois), monnaie: monnaie(x), sansMin: sansMinimum(x), titre: titre(x), offre: offreTxt(x), portee: libellePortee(x, c), lien: lienChoix(x, c), pages: pagesChoix(x, c),
    tout: tout(x), slugs: tout(x) ? null : (c.produits || []).filter(p => p.statut !== 'masque' && concerne(x, p)).map(p => p.slug),
  };
}

/* ---------- messages au bénéficiaire ---------- */
function emailHtml(x, c, { lien, R = {}, site = '' }) {
  const p = x.beneficiaire?.prenom || '', de = x.deLaPart || 'Magnolia Traiteur', portee = libellePortee(x, c);
  const paie = paieTxt(x);
  return `<div style="font-family:Arial,sans-serif;color:#1f2a24;line-height:1.55;max-width:560px;margin:0 auto">
<img src="${esc(site + PHOTO)}" alt="Un cadeau pour vous" width="560" style="display:block;width:100%;max-width:560px;height:auto;border-radius:14px;margin:0 0 18px">
<p>Bonjour${p ? ' ' + esc(p) : ''},</p>
${x.message ? parasHtml(messageRendu(x, c)) : `<p><b>${esc(de)}</b> vous offre un bon d’achat chez Magnolia Traiteur.</p>`}
<div style="border:2px solid #b8913a;border-radius:14px;padding:22px;margin:18px 0;background:#1d3b2f;color:#f7f1e3;text-align:center">
<p style="margin:0;letter-spacing:.18em;font-size:12px;color:#d9bf7f">MAGNOLIA TRAITEUR · BON D’ACHAT</p>
<p style="margin:10px 0 4px;font-size:30px;font-weight:700;color:#fff">${esc(x.mode === 'pct' ? '−' + pctTxt(x.pct) + ' %' : eur(x.montantCents))}</p>
<p style="margin:0 0 12px;font-size:15px">${esc(portee.charAt(0).toUpperCase() + portee.slice(1))}<br><b>${maj(livraisonTxt(x))}</b></p>
<p style="margin:0;font-size:13px;color:#d9bf7f">Code</p><p style="margin:2px 0 10px;font-size:22px;font-weight:700;letter-spacing:.12em;color:#fff">${esc(x.code)}</p>
<p style="margin:0;font-size:13px">Valable ${x.dureeMois ? esc(dureeTxt(x.dureeMois)) + ', ' : ''}jusqu’au ${esc(dateLongue(x.fin))}</p></div>
<p>${esc(paie)} Choisissez vos prestations sur notre site : le bon s’applique tout seul à votre sélection.</p>
<p style="text-align:center;margin:22px 0"><a href="${esc(lien)}" style="background:#b8913a;color:#fff;padding:13px 24px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700">Utiliser mon bon d’achat</a></p>
${monnaie(x) ? `<p style="background:#fbf8f1;border:1px solid #e7e1d3;border-radius:8px;padding:10px 12px;font-size:14px">${esc(MONNAIE)}</p>` : ''}
<p style="font-size:13px;color:#5d6b63">Bon valable une fois, ${sansMinimum(x) ? 'sans minimum de commande, ' : ''}non remboursable et non cumulable avec d’autres promotions. Une question ? Appelez-nous${R.telephone ? ' au ' + esc(R.telephone) : ''}.</p>
<p>À très vite,<br>L’équipe Magnolia Traiteur</p></div>`;
}
function emailTexte(x, c, { lien }) {
  return `Bonjour ${x.beneficiaire?.prenom || ''},\n${x.deLaPart || 'Magnolia Traiteur'} vous offre un bon d'achat Magnolia Traiteur : ${offreTxt(x)} ${libellePortee(x, c)}.\nCode : ${x.code} · valable ${x.dureeMois ? dureeTxt(x.dureeMois) + ', ' : ''}jusqu'au ${dateLongue(x.fin)}.\n${monnaie(x) ? MONNAIE.replace(/’/g, "'") + '\n' : ''}${x.message ? messageRendu(x) + '\n' : ''}Utiliser mon bon : ${lien}`;
}
function smsTexte(x, c, { lien }) {
  const p = x.beneficiaire?.prenom ? x.beneficiaire.prenom + ', ' : '';
  return `Magnolia Traiteur : ${p}${x.deLaPart && x.deLaPart !== 'Magnolia Traiteur' ? x.deLaPart + ' vous offre' : 'nous vous offrons'} un bon d'achat : ${offreTxt(x)} ${libellePortee(x, c)}. Code ${x.code}, valable jusqu'au ${dateLongue(x.fin)}${monnaie(x) ? ', en une fois, sans rendu de monnaie' : ''}. ${lien}`;
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

/* page publique /bon/<code> : la carte cadeau, et le bouton qui garde le bon dans le navigateur */
function pageHtml(x, c, { etatBon }) {
  const ok = etatBon === 'valable', ps = ok ? pourSite(x, c) : null;
  const msg = { utilise: 'Ce bon d’achat a déjà été utilisé.', annule: 'Ce bon d’achat n’est plus valable.', expire: `Ce bon d’achat a expiré le ${dateLongue(x.fin)}.` }[etatBon] || '';
  const paie = paieTxt(x);
  return `<section class="wrap bon-page">
  <div class="bon-photo"><img src="${PHOTO}" alt="Vos cadeaux : corbeille de fruits, champagne André Diligent, paquets rouges et sacs Magnolia Traiteur" width="1120" height="690"></div>
  <div class="bon-carte"><p class="bon-sur">Magnolia Traiteur · Bon d’achat</p>
    ${x.beneficiaire?.prenom ? `<p class="bon-pour">Pour ${esc(x.beneficiaire.prenom)}${x.deLaPart ? `, de la part de ${esc(x.deLaPart)}` : ''}</p>` : ''}
    <p class="bon-val">${esc(x.mode === 'pct' ? '−' + pctTxt(x.pct) + ' %' : eur(x.montantCents))}</p>
    <p class="bon-portee">${esc(libellePortee(x, c).replace(/^sur /, 'Sur '))}<br><b>${maj(livraisonTxt(x))}</b></p>
    <p class="bon-code"><small>Code</small><b>${esc(x.code)}</b></p>
    <p class="bon-fin">Valable ${x.dureeMois ? esc(dureeTxt(x.dureeMois)) + ', ' : ''}jusqu’au ${esc(dateLongue(x.fin))}</p></div>
  ${x.message ? `<div class="bon-msg">${x.beneficiaire?.prenom ? `<p>Bonjour ${esc(x.beneficiaire.prenom)},</p>` : ''}${parasHtml(messageRendu(x, c))}</div>` : ''}
  ${ok ? `<p class="bon-txt">${esc(paie)} Choisissez vos prestations : le bon s’applique tout seul à votre sélection, puis à votre devis.</p>
  ${ps.pages.length > 1 ? `<p class="bon-txt bon-ou"><b>Où voulez-vous choisir ?</b></p>
  <p class="bon-pages">${ps.pages.map(g => `<a class="btn btn-or" href="${esc(avecBon(g.lien, x.code))}">${esc(g.nom)}</a>`).join('')}</p>` : `<p class="center"><a class="btn btn-or" href="${esc(avecBon(ps.lien, x.code))}" data-bon-go="${esc(x.code)}">Choisir mes prestations</a></p>`}
  ${monnaie(x) ? `<p class="bon-monnaie">💡 ${esc(MONNAIE)}</p>` : ''}
  <p class="small center">Bon valable une fois, ${sansMinimum(x) ? 'sans minimum de commande, ' : ''}non remboursable, non cumulable avec d’autres promotions.</p>` : `<p class="bon-txt bon-ko">${esc(msg)} Appelez-nous${c.reglages?.telephone ? ` au <a href="tel:${esc(String(c.reglages.telephone).replace(/\s/g, ''))}">${esc(c.reglages.telephone)}</a>` : ''} : nous trouverons une solution.</p>`}
</section>`;
}

/* ---------- routes ---------- */
function routes(app, A, { store, cat, brevo, SITE, wrap, json, sameSite, audit, peut, limiter, views, ia, iaLimit = () => true, iaErreur, isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v || ''), log = console }) {
  const lire = async () => (await store.list('bons')).map(r => r.data).filter(Boolean);
  const parCode = async code => { const k = codePropre(code); return k ? (await lire()).find(x => x.code === k) || null : null; };
  const lienBon = x => `${SITE}/bon/${encodeURIComponent(x.code)}`;
  /* lien de l'e-mail et du SMS : tout droit sur la page des produits offerts, bon actif ; bon sur tout le site = page du bon.
     L'adresse passe par /bon/<code>/choisir : elle suit le bon s'il est corrigé après l'envoi. */
  const lienDirect = (x, c) => lienBon(x) + (pagesChoix(x, c).length ? '/choisir' : '');
  const infos = (x, c) => ({ etat: etat(x), titre: titre(x), offre: offreTxt(x), portee: libellePortee(x, c), lien: lienBon(x), finTxt: dateLongue(x.fin), nom: nomBenef(x) });

  A.get('/bons', wrap(async (req, res) => {
    const c = await cat.get();
    const bons = (await lire()).sort((a, b) => String(b.creeLe || '').localeCompare(String(a.creeLe || ''))).map(x => ({ ...x, infos: infos(x, c) }));
    const nb = r => (c.produits || []).filter(p => p.statut !== 'masque' && (p.rubrique === r || (p.autresRubriques || []).includes(r))).length;
    const rubriques = (c.rubriques || []).filter(r => r.statut !== 'masque').map(r => ({ slug: r.slug, nom: r.nom, nb: nb(r.slug), sous: (r.sous || []).filter(s => s.statut !== 'masque').map(s => ({ slug: s.slug, nom: s.nom || s.slug })) }));
    let familles = FAMILLES.map(f => { const l = (c.produits || []).filter(p => p.statut !== 'masque' && f.est(p)); return { slug: f.slug, ico: f.ico, nom: f.nom, nb: l.length, produits: l.map(p => ({ titre: String(p.titre).replace(/\*\*/g, ''), prixCents: p.prixCents ?? null })) }; }).filter(f => f.nb);
    /* marges : seulement pour qui a le droit « Prix » */
    let classees = { rubriques, meilleures: [] };
    if (req.ctx.droits?.prix) {
      const estimes = new Set((await store.list('fichesTechniques')).filter(f => f.data?.estimee).map(f => f.data?.id || f.id));
      classees = require('./marges-rubriques').classer(rubriques, c.produits || [], estimes);
      familles = familles.map(f => ({ ...f, marge: require('./marges-rubriques').margeDe((c.produits || []).filter(FAMILLES.find(y => y.slug === f.slug).est), estimes) }));
    }
    res.set('Cache-Control', 'no-store').json({ bons, ...classees, familles, aujourdhui: jourParis(), dansUnAn: dansUnAn(), modes: MODES, pcts: PCTS, durees: DUREES, monnaie: MONNAIE, lettres: LETTRES_TYPES });
  }));
  A.post('/bons/apercu', sameSite, json, wrap(async (req, res) => {
    const c = await cat.get(), x = { code: 'MAG-XXXX-XXXX', ...normaliser(req.body || {}) };
    res.json({ ...infos(x, c), message: messageRendu(x, c), livraison: maj(livraisonTxt(x)), arrivee: pagesChoix(x, c).map(g => g.nom), erreurs: erreurs(x), ecarts: ecarts(x, c), nbProduits: (c.produits || []).filter(p => p.statut !== 'masque' && concerne(x, p)).length });
  }));
  /* 👁 ce que la personne recevra (Jean-Luc 2026-12-18) : e-mail, SMS et page du bon, sans rien envoyer */
  A.post('/bons/apercu-envoi', sameSite, json, wrap(async (req, res) => {
    const c = await cat.get(), R = c.reglages || {}, b = req.body || {}, avant = b.id ? await store.get('bons/' + String(b.id).slice(0, 40)) : null;
    const x = { code: avant?.code || 'MAG-XXXX-XXXX', ...normaliser(b, avant || {}) };
    if (!x.deLaPart) x.deLaPart = 'Magnolia Traiteur';
    const lien = lienDirect(x, c), doc = h => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:18px;background:#f4f1ea">${h}</body></html>`;
    res.json({ sujet: `🎁 ${x.beneficiaire.prenom ? x.beneficiaire.prenom + ', ' : ''}un bon d’achat Magnolia Traiteur vous est offert`, email: doc(emailHtml(x, c, { lien, R, site: SITE })), sms: smsTexte(x, c, { lien }),
      page: views.layout(c, { title: titre(x), body: pageHtml(x, c, { etatBon: 'valable' }), path: '/bon/apercu', bodyClass: 'p-bon' }), destinataire: { email: x.beneficiaire.email, tel: x.beneficiaire.tel } });
  }));
  /* ✨ rédige la lettre (rien n'est enregistré ni envoyé : elle est posée dans la case, à relire) */
  A.post('/bons/lettre-ia', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const x = normaliser(req.body || {}), corriger = req.body?.corriger === true && x.message.length > 20;
    if (!corriger && x.idees.length < 5) return res.status(400).json({ error: 'Écrivez ou dictez d’abord vos idées en vrac.' });
    if (!iaLimit(req.ctx.uid)) return res.status(429).json({ error: 'Trop de demandes : réessayez dans une minute.' });
    try {
      const c = await cat.get(), prompt = promptLettre(x, c, { corriger });
      let lettre = '';
      /* deuxième essai si la lettre écrit en toutes lettres ce qui doit rester un repère */
      for (let i = 0; i < 2 && !lettre; i++) lettre = lettreValide(require('./ia').json(await ia.demander(i ? prompt + '\n\nAttention : ta réponse précédente ne respectait pas les règles sur les repères ou sur la longueur.' : prompt, { effort: 'medium', maxTokens: 6000, usage: 'Bons d’achat : lettre' }))?.lettre);
      if (!lettre) return res.status(502).json({ error: 'La lettre proposée par l’IA ne convenait pas. Réessayez.' });
      res.json({ lettre });
    } catch (e) { iaErreur(res, e); }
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
    /* « Enregistrer et envoyer » : une lettre qui contredit le bon ne part pas (Jean-Luc 2026-12-27 : « il faut que le mail corresponde à l'offre ») */
    if (b.envoi === true) { const k = ecarts(x, await cat.get()); if (k.length) return res.status(400).json({ error: 'Rien n’est envoyé. ' + k.join(' ') + ' Corrigez la lettre.', ecarts: k }); }
    await store.set('bons/' + id, x);
    audit(req.ctx, avant ? 'bon d’achat modifié' : 'bon d’achat créé', 'bons/' + id, `${x.code} · ${nomBenef(x)}`);
    res.json({ ok: true, id, bon: { ...x, infos: infos(x, await cat.get()) } });
  }));
  A.post('/bons/:id/envoyer', sameSite, json, peut('prix'), wrap(async (req, res) => {
    const x = await store.get('bons/' + req.params.id); if (!x) return res.status(404).json({ error: 'Bon introuvable.' });
    if (etat(x) !== 'valable') return res.status(400).json({ error: 'Ce bon n’est plus valable : rien n’a été envoyé.' });
    const c = await cat.get(), R = c.reglages || {}, lien = lienDirect(x, c), b = req.body || {}, out = {};
    const contraire = ecarts(x, c); if (contraire.length) return res.status(400).json({ error: 'Rien n’est envoyé. ' + contraire.join(' ') + ' Corrigez la lettre.', ecarts: contraire });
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
  app.get('/bon/:code/choisir', wrap(async (req, res, next) => {
    const x = await parCode(req.params.code); if (!x) return next();
    const c = await cat.get();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex');
    /* bon utilisé, annulé ou expiré : sa page l'explique */
    res.redirect(302, etat(x) === 'valable' && pagesChoix(x, c).length ? avecBon(lienChoix(x, c), x.code) : '/bon/' + x.code);
  }));

  /* demande du site : bon valable pour ce code, ou null */
  async function valable(code) { const x = await parCode(code); return x && etat(x) === 'valable' ? x : null; }
  async function marquerUtilise(id, u) { const x = await store.get('bons/' + id); if (x && !x.utilise) await store.set('bons/' + id, { ...x, utilise: { at: new Date().toISOString(), ...u } }); }
  /* bon créé par le site lui-même (demande d'avis après une prestation : server/envoi-avis.js) */
  async function creer(b, par) {
    const pris = new Set((await lire()).map(x => x.code)); let code; do code = nouveauCode(); while (pris.has(code));
    const id = 'bon_' + crypto.randomBytes(5).toString('hex'), at = new Date().toISOString();
    const x = { ...normaliser(b), id, code, statut: 'actif', creeLe: at, creePar: par, majLe: at, majPar: par };
    x.deLaPart = x.deLaPart || 'Magnolia Traiteur';
    const e = erreurs(x); if (e.length) throw new Error(e.join(' '));
    await store.set('bons/' + id, x);
    return { ...x, lien: lienBon(x) };
  }
  return { valable, marquerUtilise, parCode, creer };
}

module.exports = { PAR_AVIS, sansMinimum, LETTRES_TYPES, messageRendu, promptLettre, lettreValide, ecarts, MODES, PCTS, DUREES, MONNAIE, monnaie, dureeTxt, nouveauCode, codePropre, normaliser, erreurs, etat, concerne, calculer, totalLigne, libellePortee, offreTxt, titre, pagesChoix, lienChoix, pourSite, emailHtml, smsTexte, pageHtml, dateLongue, routes };
