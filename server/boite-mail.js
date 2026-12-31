'use strict';
/*
 * Boîte mail partagée (Jean-Luc, 2026-12-09), sur le modèle de Teamleader.
 * Les e-mails de infos@magnoliatraiteur.fr (et des autres boîtes branchées) sont transférés par Gmail vers une adresse
 * de réception <boîte>@<sous-domaine> dont les MX pointent chez Brevo (« Inbound parsing ») ; Brevo envoie chaque e-mail
 * en JSON à /api/boite/recevoir/<clé secrète>. Les MX principaux de magnoliatraiteur.fr (Google) ne bougent pas.
 *
 * Chaque e-mail devient un « ticket » (collection `tickets`) : fil d'activité (e-mails reçus, réponses, transferts, notes internes),
 * pièces jointes, client relié, responsable, statut, tâches. L'IA lit chaque e-mail reçu :
 *  - demande de devis (y compris 1001 Salles, ABC Salles… qui donnent le nom d'un lieu) → demande + devis construits et envoyés
 *    au client si tout est complet et si l'interrupteur « Réponse automatique » est allumé ; la demande va dans Demandes de devis ;
 *  - sinon l'e-mail est classé (question, réponse d'un client, fournisseur, pub…).
 * Un e-mail qui attend une réponse que l'IA n'a pas pu donner porte un point d'exclamation (`suspens`) jusqu'à ce qu'on y réponde.
 */
const fs = require('fs');
const path = require('path');
const { esc, rid, sha, pourRecherche } = require('./util');

const API = 'https://api.brevo.com/v3';
const COL = 'tickets';
/* relance automatique d'un portail (« Nous vous rappelons que vous avez reçu un message… », 1001 Salles) : simple rappel d'une demande
   déjà reçue, à laquelle l'équipe répond toujours → classée d'office, jamais d'opportunité (Jean-Luc, 2026-12-15) */
const estRelancePortail = (texte, sujet = '') => {
  const t = String(texte || '') + ' ' + String(sujet || '');
  return /vous rappelons que vous avez re[çc]u un message/i.test(t) || /non consult[ée] depuis plus de 24/i.test(t);
};
/* rappel 1001 Salles « Demande en attente d'être statuée » (« Nous vous rappelons que vous avez reçu une demande pour un(e) … prévu(e)
   pour le … il y a 72 heures ») : l'équipe a déjà répondu au client → archivé d'office, sans IA, sans opportunité, sans recherche
   d'adresse, sans aucun envoi (Jean-Luc, 2026-12-17) */
const estRappelAStatuer = (texte, sujet = '') => /en attente d[’']?\s*[êe]tre statu[ée]e/i.test(String(sujet || ''))
  || /vous rappelons que vous avez re[çc]u une demande pour/i.test(String(texte || ''));

/* portails qui nous transmettent des demandes : nom = valeur de la liste « Origine du contact » quand elle existe */
const PORTAILS = [
  { nom: '1001 salles', re: /1001[\s.-]*salles/i },
  { nom: 'ABC salles', re: /abc[\s.-]*salles/i },
  { nom: 'Mariages.net', re: /mariages\.net/i },
  { nom: 'Zankyou', re: /zankyou/i },
  { nom: 'Bedouk', re: /bedouk/i },
  { nom: 'Kactus', re: /kactus/i },
  { nom: 'Privateaser', re: /privateaser/i },
  { nom: 'Funbooker', re: /funbooker/i },
  { nom: 'Click&Boat', re: /click\s*(?:&|and)\s*boat/i },
  { nom: 'Lieux.com', re: /\blieux\.com/i },
];
const CATEGORIES = {
  devis: '💶 Demande de devis', reponse: '↩ Réponse d’un client', question: '❓ Question d’un client', commande: '🧾 Commande / modification',
  fournisseur: '🚚 Fournisseur', prospection: '📣 Prospection / pub', notification: '🔔 Notification', spam: '🚫 Indésirable', interne: '🏠 Interne', autre: '✉ Autre',
};
const STATUTS = { nouveau: 'Nouveau', en_cours: 'En cours', attente: 'En attente du client', cloture: 'Clôturé' };
/* Clôture automatique (Jean-Luc, 2026-12-17 : « une demande traitée qui est déjà dans Nouvelles opportunités, pourquoi la garder
   dans la boîte ? ») : quand le devis est VRAIMENT parti au client (pas en mode essai), l'e-mail est clôturé tout seul, jamais supprimé :
   il reste relié à l'opportunité et se retrouve avec « Voir les clôturés » ou la recherche. Devis pas parti ou simple question : il reste
   ouvert avec son « ! ». Le client répond dans le fil : le ticket se rouvre tout seul (recevoir()). */
const CLOTURE_AUTO = 'E-mail clôturé tout seul : la suite se fait dans « Nouvelles opportunités ». Il revient dans la boîte si le client répond.';
const ARCHIVE_OPP = '🗄 La demande est dans « Nouvelles opportunités » : e-mail archivé tout seul (rien de supprimé). Il revient dans la boîte si le client répond.';
const ARCHIVE_INTERNE = '🗄 Copie de notre alerte : la demande est déjà dans « Nouvelles opportunités », e-mail archivé tout seul (rien de supprimé).';
/* La boîte ne montre que les e-mails à traiter (Jean-Luc, 2026-12-24 : « il faudrait voir que les 8 qui sont à traiter, les autres en archivé
   automatiquement ») : ce qui n'attend pas de réponse (alerte de sécurité, newsletter, avis d'un service, copie d'un e-mail envoyé par l'équipe,
   « merci, bien reçu »…) est archivé tout seul, jamais supprimé. Un doute = l'e-mail reste à traiter. */
const ARCHIVE_RIEN = '🗄 Rien à répondre : e-mail archivé tout seul (rien de supprimé). Il revient dans « À traiter » si la personne réécrit.';
const ARCHIVE_COPIE = '🗄 Copie d’un e-mail envoyé par l’équipe : rien à répondre, archivée toute seule. Elle revient dans « À traiter » si le client répond.';
const statutApresEnvoi = r => r && r.envoye && !r.essai ? 'cloture' : 'attente';
const A_REPONDRE = ['devis', 'reponse', 'question', 'commande'];

const str = (v, n = 200) => (v == null ? '' : String(v).trim().slice(0, n));
const lower = v => str(v, 200).toLowerCase();
const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());
const noReply = e => /(?:^|[._-])(?:no-?reply|ne-?pas-?repondre|mailer-daemon|notifications?|postmaster|bounce)/i.test(String(e || '').split('@')[0]);

/* ce que la personne vient d'écrire, sans l'e-mail cité en dessous */
const sansCitation = t => String(t || '').split(/\n\s*(?:>|-{3,}\s*(?:Forwarded|Message d|Original)|_{10,}|(?:De|From)\s*:\s|(?:Le|On)\s[^\n]{5,120}(?:\n[^\n]{0,120})?\s*(?:a\s+écrit|wrote)\s*:)/i)[0];
/* une personne qui attend quelque chose, même si l'IA a répondu « rien à faire » : question, accord, rappel demandé, règlement… */
const RE_SUITE = /\brappel(?:ez|er|le)\b|\bje (?:valide|confirme|signe|choisis|prends|souhait|voudrai|voulai)|\b(?:validons|confirmons|souhait(?:e|ons|erai[ts]?|erions)|aimerai[ts]?|aimerions|voudrai[ts]?|voudrions)\b|d['’ ]accord (?:pour|avec)|\bacompte\b|\bvirement\b|\brib\b|pouvez[- ]vous|pourriez|pourrait-on|merci de (?:me|nous|bien)|dans l['’]attente de/i;
/* le client renonce : rien à répondre */
const RE_ABANDON = /\bannul|\babandon|\bpas\s+(?:y\s+)?(?:de\s+)?(?:donner\s+)?suite|sans suite|(?:choisi|retenu|trouvé|opté pour|tourn\S+ vers|partis? sur) un[e ]?\s*autre|\brenonc|ne (?:pas )?(?:faire|ferons|ferai) (?:pas )?appel|n['’]avons pas retenu/i;
/* avis automatique qui parle d'argent ou de coupure : on ne l'archive pas tout seul */
const RE_ARGENT = /paiement\s+(?:\S+\s+){0,3}(?:refus|échou|rejet)|prélèvement\s+(?:\S+\s+){0,3}(?:refus|échou|rejet)|payment\s+(?:\S+\s+){0,3}(?:failed|declined|unsuccessful|overdue)|failed payment|past due|impayé|unable to charge|(?:sera|will be|has been|a été) (?:suspend|désactiv|coup[ée])|litige|chargeback|dispute/i;
const attendSuite = m => { const x = sansCitation(texteMail(m)).replace(/https?:\/\/\S+|<[^>\n]*>/g, ' '); return /\?/.test(x) || RE_SUITE.test(x) && !RE_ABANDON.test(x); }; /* une question compte toujours */
const cleQui = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter(Boolean).sort().join(' ');
/* copie d'un e-mail que quelqu'un de l'équipe a envoyé à un client depuis sa propre messagerie (la boîte n'est qu'en copie) */
const copieEquipe = (m, equipe, nous) => !!m && m.sens === 'entrant' && !!m.de && (equipe.has(lower(m.de.email)) || equipe.has(cleQui(m.de.nom))) && (m.a || []).length > 0 && !(m.a || []).some(e => nous.has(lower(e)));
/* newsletter ou avis d'un service (lien de désinscription, noreply), pas une personne */
const avisAuto = m => !!m && (!!m.liste || !!m.auto || noReply(m.de?.email));

/* HTML d'un e-mail → texte lisible (pour l'IA, la recherche et l'aperçu) */
function htmlVersTexte(html) {
  return String(html || '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a\b[^>]*href\s*=\s*["']?\s*mailto:([^"'?\s>]+)[^>]*>([\s\S]*?)<\/a>/gi, (m, e, l) => (/@/.test(l) ? l : l + ' (' + e + ')'))
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d|table)>/gi, '\n').replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
    .replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
/* texte d'un e-mail lisible pour l'IA (Jean-Luc 2026-12-17, demandes ABC Salles sans e-mail) : la version « texte » de certains portails
   commence par leurs règles CSS (« #outlook a { padding:0; } body {…} ») et met des dizaines de lignes vides entre chaque ligne ;
   l'IA ne lisait que les 12 000 premiers caractères, l'adresse « Coordonnées du demandeur › Email : » pouvait se trouver au-delà.
   → CSS retiré, blancs resserrés, entités HTML décodées.
   Depuis, ABC Salles écrit « <br /> » en toutes lettres au bout de chaque ligne, des centaines de fois (Jean-Luc 2026-12-24) :
   une ligne qui ne contient que « <br /> » est supprimée, le texte des autres lignes est gardé. */
const BR = /<br\s*\/?\s*>/gi;
const sansBr = t => t.split('\n').flatMap(l => {
  if (l.search(BR) < 0) return [l];
  const r = l.replace(BR, '\n').replace(/\s+$/, '');
  return r.trim() ? [r] : [];
}).join('\n');
/* reste d'un « @import url(…wght@400;600;700&display=swap); » coupé à son premier « ; » par l'ancienne version de ce nettoyage */
const RESTE_IMPORT = /^[ \t]*(?:\d{3};)*\d{3}&(?:amp;)?display=swap\);?[ \t]*$/gm;
function texteNet(t) {
  let x = sansBr(String(t || '').replace(/\r\n?/g, '\n')).replace(RESTE_IMPORT, '');
  x = x.replace(/@import\s+(?:url\([^)\n]*\)|"[^"\n]*"|'[^'\n]*')[^;\n]*;/gi, ' ');
  x = x.replace(/@(?:media|supports|font-face|-ms-viewport|import)[^{};\n]*\{(?:[^{}]|\{[^{}]*\})*\}/gi, ' ').replace(/@import[^;\n]*;/gi, ' ');
  for (let i = 0; i < 4; i++) x = x.replace(/(^|\n)[ \t]*[@#.:\w \t,*>+~\[\]="'()%-]{1,300}\{[^{}]*\}/g, (m, d) => (/[:;]|\{\s*\}/.test(m) ? d : m));
  x = x
    .replace(/&nbsp;/gi, ' ').replace(/&copy;/gi, '©').replace(/&middot;/gi, '·').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n));
  return sansBr(x) /* « &lt;br /&gt; » une fois décodé */
    .replace(/[ \t\u00a0\u200b]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const RE_MAIL = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const mailsDe = t => [...new Set((String(t || '').match(RE_MAIL) || []).map(e => e.toLowerCase()))].filter(e => !/\.(png|jpe?g|gif|webp|svg|css|js)$/.test(e));
/* texte d'un message reçu pour l'IA et les devis : la version texte nettoyée, ou celle tirée du HTML si elle est plus complète
   (adresses e-mail qu'on ne trouve que dans le HTML, ou texte trop court) */
function texteMail(m) {
  const t = texteNet(m?.texte), h = texteNet(htmlVersTexte(m?.html));
  if (!h) return t; if (!t) return h;
  const mt = mailsDe(t), plusDansHtml = mailsDe(h).some(e => !mt.includes(e));
  return plusDansHtml || t.length < h.length * 0.5 ? h : t;
}
/* adresses génériques des portails et des sites (contact@, noreply@, support@…) : jamais celle du client */
const GENERIQUE = /^(?:no-?reply|ne-?pas-?repondre|donotreply|mailer-daemon|postmaster|bounces?|notifications?|contact|info|infos|support|service|serviceclient|service-client|hello|bonjour|commercial|pro|pros|partenaires?|equipe|team|admin|webmaster|newsletter|news|marketing|aide|help|dpo|rgpd|privacy|abuse|reservations?|demandes?|devis|messagerie)$/i;
const domaineDe = e => String(e || '').split('@')[1] || '';
/* l'adresse du CLIENT d'un e-mail reçu, et où on l'a trouvée (vérifiable dans l'e-mail) :
   1) celle que l'IA a lue dans le message ; hors portail : l'adresse « Répondre à » puis l'expéditeur ;
   2) la ligne « Email : … » / « E-mail : » / « Courriel : » du message ; 3) un lien mailto: du HTML ;
   4) l'adresse « Répondre à » (Reply-To) ; 5) une autre adresse écrite dans le message (pas la nôtre, pas celle du portail ni une adresse générique).
   Une adresse relais du portail (ex. reponse-123@portail.com) n'est prise qu'en dernier, marquée `relais`. */
function emailClient({ m = {}, an = {}, portail = '', nous = new Set() }) {
  const de = lower(m.de?.email), rdom = domaineDe(de);
  const exclus = new Set([...nous, ...(portail ? [de] : []), ...(m.a || []), ...(m.cc || [])].map(lower).filter(Boolean));
  const portailDom = d => !!d && (d === rdom || PORTAILS.some(p => p.re.test(d.replace(/[.-]/g, ' ')) || p.re.test(d)));
  const ok = e => isEmail(e) && !exclus.has(e) && !noReply(e) && !GENERIQUE.test(e.split('@')[0]) && !/\.(png|jpe?g|gif|webp|svg)$/.test(e);
  const tx = texteMail(m), html = String(m.html || '');
  const cands = [];
  const add = (e, source) => { e = lower(String(e || '').replace(/^mailto:/i, '').replace(/[.,;:)>\]]+$/, '')); if (ok(e) && !cands.some(c => c.email === e)) cands.push({ email: e, source, relais: portail ? portailDom(domaineDe(e)) : false }); };
  add(an?.client?.email, 'lu par l’IA dans le message');
  /* e-mail écrit directement par une personne : c'est elle le client (ou son adresse « Répondre à ») */
  if (!portail) { add(m.replyTo, 'adresse « Répondre à » de l’e-mail'); add(de, 'expéditeur'); }
  for (const x of tx.matchAll(/(?:e-?\s?mail|courriel|adresse\s+(?:e-?mail|électronique|electronique|mail))\s*(?:du\s+(?:client|demandeur|contact))?\s*[:：]\s*(?:<\s*)?(?:mailto:)?([^\s<>]+@[^\s<>]+)/gi)) add(x[1], 'ligne « Email : » du message');
  for (const x of html.matchAll(/href\s*=\s*["']?\s*mailto:([^"'?\s>]+)/gi)) { let e = x[1]; try { e = decodeURIComponent(e); } catch (_) {} add(e, 'lien e-mail du message'); }
  add(m.replyTo, 'adresse « Répondre à » de l’e-mail');
  for (const e of mailsDe(tx)) add(e, 'adresse écrite dans le message');
  return cands.find(c => !c.relais) || cands[0] || null;
}
/* téléphone écrit après « Téléphone : » / « Tél : » / « Portable : » (secours si l'IA ne l'a pas lu) */
function telDuTexte(t) {
  const x = String(t || '').match(/(?:t[ée]l[ée]phone|t[ée]l\.?|portable|mobile)\s*[:：]\s*(\+?[\d][\d .\-()]{7,20}\d)/i);
  return x ? x[1].replace(/\s+/g, ' ').trim() : '';
}
/* texte tapé dans le back-office → HTML de l'e-mail */
const texteVersHtml = t => String(t || '').trim().split(/\n{2,}/).map(p => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const sujetNu = s => String(s || '').replace(/^\s*((re|tr|fw|fwd|réf|ref)\s*(\[\d+\])?\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();

function portailDe({ de = {}, sujet = '', texte = '' }) {
  const tete = [de.email, de.nom, sujet].join(' ');
  return (PORTAILS.find(p => p.re.test(tete)) || PORTAILS.find(p => p.re.test(String(texte).slice(0, 4000))) || {}).nom || '';
}
/* nom de portail donné par l'IA → nom de la liste (« 1001 Salles » → « 1001 salles ») */
const nomPortail = n => { const x = str(n, 60); if (!x) return ''; return (PORTAILS.find(p => p.re.test(x)) || {}).nom || x; };

/* lieux de Magnolia : correspondance par nom ou « autres noms » (noms des portails, vrais noms des bateaux…) */
const normL = x => pourRecherche(String(x || '')).replace(/[^a-z0-9 ]/g, ' ').replace(/\b(le|la|les|l|du|de|des|d)\b/g, ' ').replace(/\s+/g, ' ').trim();
const nomsLieu = l => [l.nom, ...String(l.autresNoms || '').split(/[\n,;]+/)].map(normL).filter(x => x.length >= 3);
function trouverLieu(lieux, nom) {
  const q = normL(nom); if (q.length < 3) return null;
  const L = (lieux || []).filter(l => l.statut !== 'masque');
  return L.find(l => nomsLieu(l).includes(q)) || L.find(l => nomsLieu(l).some(m => (m.length >= 5 && q.includes(m)) || (q.length >= 5 && m.includes(q)))) || null;
}
/* lieu cité dans un texte libre (message du formulaire du site) : nom entier du lieu, ou l'un de ses « autres noms » */
function lieuNomme(lieux, texte) {
  const t = ' ' + normL(texte) + ' ';
  return (lieux || []).find(l => nomsLieu(l).some(m => m.includes(' ') && t.includes(' ' + m + ' '))) || null;
}
/* nos lieux à proposer quand le lieu demandé sur un portail n'est pas chez nous (comme Romain dans Teamleader, Jean-Luc 2026-12-09) :
   lieux visibles assez grands, ceux du même département d'abord, puis ceux qui ont un tarif */
function lieuxProposes(lieux, { invites = 0, cp = '', departement = '' } = {}, n = 4) {
  const dep = String(departement || cp || '').slice(0, 2);
  return (lieux || []).filter(l => l && l.statut !== 'masque' && (!+invites || !+l.capacite || +l.capacite >= +invites))
    .map(l => ({ l, s: (dep && String(l.departement || '').slice(0, 2) === dep ? 2 : 0) + (prixLieuCents(l) ? 1 : 0) }))
    .sort((a, b) => b.s - a.s || (+a.l.capacite || 999) - (+b.l.capacite || 999)).slice(0, n).map(x => x.l);
}
const lieuTexte = (l, site) => `${l.nom}${l.ville ? ' (' + l.ville + ')' : ''}${+l.capacite ? ', jusqu’à ' + l.capacite + ' personnes' : ''}${prixLieuCents(l) ? ', ' + String(l.prixTexte || '').trim() : ', tarif sur demande'}${site ? ' : ' + site + '/lieux/' + l.slug : ''}`;

/* tarif HT d'un lieu : « 1 500 € » → 150000 ; « 2 388 € TTC » → 199000 ; « Sur devis » → null (même lecture que la ligne du devis, server/lieu-remplace.js) */
const prixLieuCents = l => require('./lieu-remplace').prixHtCents(l);

/* ---------- vrais correspondants (Jean-Luc 2026-12-13 : la réponse de Grégoire Boniek, son prestataire Google Ads, classée en pub) ----------
   Une réponse à un échange, ou une personne déjà connue (client, équipe, prestataire, quelqu'un à qui on a déjà écrit),
   n'est JAMAIS rangée en prospection / pub, notification ou indésirable, quoi que dise l'IA : au pire « Autre », à lire. */
const estReponse = ({ sujet, references, inReplyTo } = {}) => /^\s*(re|tr|fw|fwd|réf|ref|aw|wg)\s*(\[\d+\])?\s*:/i.test(String(sujet || '')) || !!String(references || inReplyTo || '').trim();
function proteger(an, { reponse = false, connu = false } = {}) {
  if (!an || !(reponse || connu)) return an;
  if (!['prospection', 'spam', 'notification'].includes(an.categorie)) return an;
  return { ...an, categorie: 'autre', aRepondre: true, protege: reponse ? 'réponse à un échange' : 'correspondant connu', resume: an.resume || '' };
}

/* ---------- formulaire de l'ancien site (Jean-Luc, 2026-12-27) ----------
   devis.magnoliatraiteur.fr envoie tout seul au client un e-mail « Voici notre devis… » avec un ancien devis en PDF (devis-MAG-…),
   contact@jlbevent.com en copie. Cette copie est la SEULE trace de la demande chez nous : elle était prise pour un e-mail écrit par
   Romain et archivée. C'est une demande de devis ; le client est le destinataire. Renvoie { email, pdf } ou null. */
const ANCIEN_SITE = 'Ancien site';
const RE_PDF_ANCIEN = /^devis-MAG-\d{4}-\d+\.pdf$/i;
function demandeAncienSite(m, nous = new Set()) {
  if (!m || m.sens !== 'entrant' || !/@magnoliaforevent\.fr$/i.test(m.de?.email || '') || estReponse(m)) return null;
  const pdf = (m.pj || []).find(p => RE_PDF_ANCIEN.test(p?.nom || ''));
  const email = (m.a || []).map(lower).find(e => isEmail(e) && !nous.has(e) && !/@magnoliaforevent\.fr$/.test(e));
  return pdf && email ? { email, pdf } : null;
}
const CONSIGNE_ANCIEN_SITE = `

CAS PARTICULIER : cet e-mail est parti tout seul du formulaire de devis de notre ancien site ; il est adressé AU CLIENT, et Magnolia n'est qu'en copie. C'est donc une NOUVELLE demande de devis (categorie "devis", aRepondre true). Le devis PDF joint reprend ce que le client a choisi : prends-y son nom, son prénom, son téléphone, sa société, son code postal, sa ville, le lieu choisi, et mets dans "prestations" les prestations traiteur et les options choisies, avec les quantités. Les coordonnées de Magnolia (Romain Goujon, Camille, 07 63 66 98 92, 01 59 48 03 34, magnoliaforevent.fr, Villebon-sur-Yvette) ne sont JAMAIS celles du client. Dans "resume", écris ce que le client demande, sans parler de copie d'e-mail.`;

/* ---------- l'IA lit l'e-mail ---------- */
function promptAnalyse({ de, a, replyTo = '', sujet, texte, portail, evenements = [], lieux = [], aujourdhui, fil = '', connu = '' }) {
  const L = (lieux || []).filter(l => l.statut !== 'masque').map(l => [l.nom, l.autresNoms ? String(l.autresNoms).replace(/\s*\n\s*/g, ', ') : '', l.ville, l.capacite ? l.capacite + ' pers.' : ''].filter(Boolean).join(' | '));
  return `Tu tries la boîte mail partagée de Magnolia Traiteur : traiteur événementiel à Villebon-sur-Yvette (91), livraison 7 j/7 à Paris et dans toute l'Île-de-France, cuisines du monde, cocktails, buffets, plateaux repas, personnel de service, et lieux de réception à privatiser. Aujourd'hui : ${aujourdhui}.
Lis l'e-mail ci-dessous et réponds UNIQUEMENT avec un objet JSON, sans texte autour (chaîne vide, 0 ou null si l'info n'est pas donnée ; n'invente rien) :
{"categorie":"une valeur parmi devis, reponse, question, commande, fournisseur, prospection, notification, spam, autre","resume":"ce que veut l'expéditeur, en une phrase de 25 mots maximum","portail":"nom du site ou portail qui a transmis la demande (1001 Salles, ABC Salles, Mariages.net…) ou \\"\\"","aRepondre":true ou false (une personne attend-elle une réponse de Magnolia ?),"client":{"prenom":"","nom":"","email":"","tel":"","societe":""},"evenement":{"type":${evenements.length ? `une valeur EXACTE de ${JSON.stringify(evenements)} ou ""` : '""'},"date":"AAAA-MM-JJ (si l'année manque : la prochaine occurrence)","horaire":"","invites":0,"cp":"","ville":"","adresse":""},"lieu":"nom du lieu ou de la salle demandé, tel qu'écrit dans l'e-mail, sinon \\"\\"","prestations":"ce que le client demande en traiteur, boissons, animations ou matériel (une phrase), ou \\"\\" s'il ne demande qu'un lieu ; n'en déduis JAMAIS du type d'événement (« une salle pour un cocktail, un dîner, un repas » = une salle seule), du nombre d'invités ni d'une case cochée par le portail ; 1001 Salles et ABC Salles ne proposent que des salles : \\"\\" sauf si le client écrit lui-même qu'il veut du traiteur, des boissons ou du personnel","serveurs":0,"heures":0,"vaisselle":"","budget":"budget TOTAL annoncé par le client, en euros (nombre seul, ex. 600) ; un budget PAR PERSONNE (ex. 45 € par personne) est multiplié par le nombre d'invités ; null s'il n'en donne pas","notes":"précisions utiles pour le devis (message du client, allergies, horaires, accès)"}

Catégories :
- devis : toute demande de prix, de devis, de tarif ou de disponibilité d'un lieu ou d'une prestation pour un événement, y compris transmise par un portail ;
- reponse : un client répond à un devis ou à un échange déjà en cours ;
- question : question d'un client ou d'un futur client, sans demande de devis ;
- commande : confirmation, modification, annulation ou paiement d'une commande ;
- fournisseur : fournisseur, facture d'achat, livraison de marchandise ;
- prospection : démarchage NON sollicité envoyé à beaucoup de monde, publicité, newsletter ;
- notification : message automatique (notification d'un site, accusé de réception, alerte de sécurité, avis technique, limite de stockage, changement de conditions d'un service, code de vérification) : aRepondre false, sauf paiement refusé ou service sur le point d'être coupé ;
- spam : indésirable, arnaque ;
- autre.
aRepondre : true dès qu'un client pose une question, demande un rappel ou un changement, donne son accord, parle de règlement, ou si tu hésites ; false s'il abandonne ou annule une simple demande de devis, s'il remercie sans rien demander, ou si l'e-mail est la copie d'un message envoyé par l'équipe de Magnolia à un client.
RÈGLE ABSOLUE (une erreur ici fait perdre un e-mail important) : un e-mail écrit personnellement par une vraie personne qui s'adresse à Magnolia, ou une réponse à un échange en cours (« Re : », suite d'une conversation), n'est JAMAIS « prospection », « notification » ni « spam », même s'il parle de publicité, de Google Ads, de site internet, de marketing ou de partenariat : c'est un client, un prestataire ou un contact de travail → la catégorie métier qui convient, sinon « autre », avec aRepondre true. En cas de doute entre « prospection » et une autre catégorie : choisis l'autre catégorie.
${connu ? 'Cet expéditeur est déjà connu de Magnolia (' + connu + ') : ce n’est donc pas de la prospection.\n' : ''}Le client est la personne qui organise l'événement : si l'e-mail vient d'un portail ou d'une adresse « noreply », prends les coordonnées du client écrites DANS le message (souvent sous « Coordonnées du demandeur » : Nom, Prénom, Email, Téléphone), jamais celles du portail (contact@, noreply@…). Cherche-les dans TOUT le message, jusqu'à la fin. S'il n'y en a vraiment pas, laisse vide.
${L.length ? `Nos lieux à privatiser (nom | autres noms | ville | capacité) : si le lieu demandé est l'un d'eux, écris son nom exact comme dans cette liste.
${L.join('\n')}
` : ''}${fil ? `Échanges précédents de ce dossier (du plus ancien au plus récent) :
"""${String(fil).slice(0, 6000)}"""
` : ''}
E-mail reçu :
De : ${de?.nom || ''} <${de?.email || ''}>
À : ${(a || []).join(', ')}
${replyTo ? `Répondre à : ${replyTo}
` : ''}Objet : ${sujet || ''}
${portail ? `Portail repéré : ${portail}\n` : ''}Texte :
"""${String(texte || '').slice(0, 12000)}"""`;
}
function nettoyerAnalyse(j, evenements = []) {
  const n = v => Math.max(0, Math.round(+v || 0));
  const c = j?.client || {}, e = j?.evenement || {};
  const cat = Object.keys(CATEGORIES).includes(j?.categorie) ? j.categorie : 'autre';
  return {
    categorie: cat, resume: str(j?.resume, 300), portail: nomPortail(j?.portail), aRepondre: j?.aRepondre === true || (j?.aRepondre !== false && A_REPONDRE.includes(cat)),
    client: { prenom: str(c.prenom, 60), nom: str(c.nom, 80), email: lower(c.email).slice(0, 160), tel: str(c.tel, 30), societe: str(c.societe, 120) },
    evenement: { type: evenements.includes(e.type) ? e.type : str(e.type, 60), date: /^\d{4}-\d{2}-\d{2}$/.test(str(e.date)) ? str(e.date) : '', horaire: str(e.horaire, 60),
      invites: Math.min(10000, n(e.invites)) || '', cp: /^\d{5}$/.test(str(e.cp)) ? str(e.cp) : '', ville: str(e.ville, 80), adresse: str(e.adresse, 200) },
    lieu: str(j?.lieu, 120), prestations: str(j?.prestations, 1500), serveurs: Math.min(50, n(j?.serveurs)) || '', heures: Math.min(24, n(j?.heures)) || '',
    vaisselle: ['petit', 'grand'].includes(j?.vaisselle) ? j.vaisselle : '', budget: n(j?.budget) || '', notes: str(j?.notes, 1500),
  };
}
/* analyse → fiche au format du « Devis avec l'IA » (IA.nettoyerFiche) */
const ficheDe = an => ({ ...an.client, ...an.evenement, serveurs: an.serveurs, heures: an.heures, vaisselle: an.vaisselle, budget: an.budget, notes: an.notes, lieu: an.lieu });

function promptReponse({ fil, client, consigne, signature, lieux = '' }) {
  return `Tu rédiges, pour l'équipe de Magnolia Traiteur (traiteur événementiel, Villebon-sur-Yvette, livraison 7 j/7 à Paris et dans toute l'Île-de-France ; ton chaleureux, élégant, simple, vouvoiement), la réponse à envoyer au client ${client ? `« ${client} »` : ''}.
Écris seulement le texte de l'e-mail (sans objet), commence par « Bonjour Prénom, » (prénom du client s'il est connu, sinon « Bonjour, »), réponds précisément à sa dernière demande, n'invente ni prix ni disponibilité : si une information manque, propose de l'appeler ou demande la précision. Termine par :
${signature}
${lieux ? `Nos lieux (si le client cherche un lieu ou si le lieu demandé n'est pas chez nous, propose 2 ou 3 de ces lieux adaptés, avec leur lien ; ne propose jamais un lieu qui n'est pas dans cette liste) :\n${lieux}\n` : ''}${consigne ? `Consigne de l'équipe : ${consigne}\n` : ''}Réponds UNIQUEMENT avec un objet JSON : {"texte":"…"}
Échanges (du plus ancien au plus récent) :
"""${String(fil).slice(0, 10000)}"""`;
}

/* compteurs par portail sur une période (moteur demandé par Jean-Luc, 2026-12-09) */
/* script Google Apps Script de la réception directe depuis Gmail */
function scriptGmail(url) {
  return `// Magnolia Traiteur : envoie les e-mails de cette boîte Gmail dans la Boîte mail partagée du back-office.
// 1) Collez tout ce texte dans un nouveau projet sur script.google.com (connecté à la boîte Gmail à brancher).
// 2) Enregistrez, choisissez la fonction « installer » en haut, cliquez sur Exécuter et autorisez.
// C'est tout : toutes les minutes, les nouveaux e-mails partent dans le back-office.
var URL_MAGNOLIA = ${JSON.stringify(url)};

function installer() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('envoyer').timeBased().everyMinutes(1).create();
  PropertiesService.getScriptProperties().setProperty('depuis', String(Date.now() - 2 * 3600 * 1000));
  envoyer();
}

function adresse(s) {
  var m = String(s || '').match(/^\\s*"?([^"<]*)"?\\s*<([^>]+)>/);
  return m ? { Name: m[1].trim(), Address: m[2].trim() } : { Name: '', Address: String(s || '').trim() };
}
function liste(s) { return String(s || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(adresse).filter(function (x) { return x.Address; }); }

function envoyer() {
  var props = PropertiesService.getScriptProperties();
  var depuis = Number(props.getProperty('depuis') || (Date.now() - 2 * 3600 * 1000));
  var debut = Date.now(), moi = Session.getEffectiveUser().getEmail(), items = [], taille = 0;
  var fils = GmailApp.search('in:inbox after:' + Math.floor((depuis - 10 * 60 * 1000) / 1000), 0, 50);
  fils.forEach(function (fil) {
    fil.getMessages().forEach(function (m) {
      var d = m.getDate().getTime();
      if (d < depuis - 10 * 60 * 1000 || m.isInTrash()) return;
      var pj = [];
      m.getAttachments({ includeInlineImages: false }).slice(0, 10).forEach(function (a) {
        var b = a.copyBlob(), o = b.getBytes();
        if (o.length > 10 * 1024 * 1024 || taille > 30 * 1024 * 1024) { pj.push({ Name: a.getName(), ContentType: a.getContentType(), ContentLength: o.length }); return; }
        taille += o.length;
        pj.push({ Name: a.getName(), ContentType: a.getContentType(), ContentLength: o.length, Content: Utilities.base64Encode(o) });
      });
      items.push({ MessageId: m.getHeader('Message-ID') || ('<' + m.getId() + '@gmail.magnolia>'), InReplyTo: m.getHeader('In-Reply-To') || '',
        Headers: { References: m.getHeader('References') || '', 'Auto-Submitted': m.getHeader('Auto-Submitted') || '', 'List-Unsubscribe': m.getHeader('List-Unsubscribe') || '' },
        From: adresse(m.getFrom()), To: liste(m.getTo()), Cc: liste(m.getCc()), ReplyTo: adresse(m.getReplyTo()), Recipients: [moi],
        Subject: m.getSubject(), RawHtmlBody: m.getBody(), RawTextBody: m.getPlainBody(), SentAtDate: m.getDate().toUTCString(), Attachments: pj });
    });
  });
  for (var i = 0; i < items.length; i += 5) {
    var r = UrlFetchApp.fetch(URL_MAGNOLIA, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ items: items.slice(i, i + 5) }), muteHttpExceptions: true });
    if (r.getResponseCode() >= 300) throw new Error('Back-office Magnolia : ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  }
  props.setProperty('depuis', String(debut));
}
`;
}

/* expéditeurs récurrents ajoutés comme « portails » (Jean-Luc 2026-12-09) : { nom, motif } ; motif = adresse ou domaine de l'expéditeur */
const persoDe = (t, perso = []) => { const e = String(t.de?.email || '').toLowerCase(); if (!e) return ''; const p = perso.find(x => x.motif && (e === x.motif || e.endsWith('@' + x.motif) || e.endsWith('.' + x.motif))); return p ? p.nom : ''; };
const portailEff = (t, perso) => t.portail || persoDe(t, perso);
const CAT_CLIENT = new Set(['devis', 'reponse', 'question', 'commande']);
/* « e-mail direct d'un client » : sans portail, écrit par un client (demande, question, réponse, commande) */
const estDirect = (t, perso) => !portailEff(t, perso) && CAT_CLIENT.has(t.categorie);
function statsPortails(tickets, du, au, perso = []) {
  const dans = t => { const d = String(t.createdAt || '').slice(0, 10); return (!du || d >= du) && (!au || d <= au); };
  const L = tickets.filter(t => t && !t.supprime && dans(t)).map(t => portailEff(t, perso) === (t.portail || '') ? t : { ...t, portail: portailEff(t, perso) });
  const parP = new Map();
  for (const t of L.filter(x => x.portail)) {
    const p = parP.get(t.portail) || { portail: t.portail, recus: 0, devis: 0, envoyes: 0, suspens: 0 };
    p.recus++; if (t.categorie === 'devis') p.devis++; if (t.ia?.devis?.envoye) p.envoyes++; if (t.suspens) p.suspens++;
    parP.set(t.portail, p);
  }
  const parC = {}; for (const t of L) parC[t.categorie || 'autre'] = (parC[t.categorie || 'autre'] || 0) + 1;
  return { total: L.length, portails: [...parP.values()].sort((a, b) => b.recus - a.recus), sansPortail: L.filter(t => !t.portail).length, categories: parC,
    devisEnvoyes: L.filter(t => t.ia?.devis?.envoye).length, suspens: L.filter(t => t.suspens).length, directs: L.filter(t => estDirect(t, perso)).length };
}
/* moteur de recherche des e-mails reçus (Jean-Luc 2026-12-09) : texte, portail / expéditeur, catégorie, dates, devis envoyés par l'IA */
function rechercheBoite(tickets, { du, au, q, portail, cat, envoye, suspens } = {}, perso = []) {
  const mots = pourRecherche(String(q || '')).split(/\s+/).filter(Boolean);
  const dans = t => { const d = String(t.createdAt || '').slice(0, 10); return (!du || d >= du) && (!au || d <= au); };
  return tickets.filter(t => t && !t.supprime && dans(t)).filter(t => {
    const p = portailEff(t, perso);
    if (portail === '__sans' ? p : portail === '__direct' ? !estDirect(t, perso) : portail && p !== portail) return false;
    if (cat && (t.categorie || 'autre') !== cat) return false;
    if (envoye && !t.ia?.devis?.envoye) return false;
    if (suspens && !t.suspens) return false;
    if (mots.length) { const h = pourRecherche([t.numero, t.sujet, t.de?.nom, t.de?.email, t.clientNom, p, t.ia?.resume, ...(t.messages || []).map(m => m.texte || '')].join(' ')); if (!mots.every(w => h.includes(w))) return false; }
    return true;
  }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(t => ({ ...t, portail: portailEff(t, perso) }));
}

/* résumé d'un ticket pour la liste */
/* chronomètre de traitement (Jean-Luc, 2026-12-15) : part de l'arrivée de l'e-mail, s'arrête à la première action qui le règle
   (réponse envoyée, devis envoyé par l'IA, clôturé, en attente du client, archivé, indésirable, « ! » retiré) ; un nouvel e-mail du client relance un tour */
const REGLE_RE = /statut « (Clôturé|En attente du client) »|a archivé ce ticket|en indésirable|retiré le point d’exclamation|a pris l’opportunité/; /* opportunité prise par un commercial = chronomètre arrêté (Jean-Luc 2026-12-16) */
const regle = m => m.sens === 'sortant' || (m.sens === 'systeme' && ((m.par && REGLE_RE.test(m.texte || '')) || /a pris l’opportunité/.test(m.texte || '') || (m.devis && /l’a envoyé/.test(m.texte || ''))));
function chronoTicket(t) {
  let ouvert = null, dernier = null;
  for (const m of t.messages || []) {
    if (m.sens === 'entrant') { if (!ouvert) ouvert = m.at; }
    else if (ouvert && regle(m)) { dernier = { de: ouvert, a: m.at }; ouvert = null; }
  }
  const aTraiter = !t.archive && !['spam', 'prospection', 'notification'].includes(t.categorie) && (t.suspens || ['nouveau', 'en_cours'].includes(t.statut));
  if (ouvert && aTraiter) return { depuis: ouvert };
  return dernier;
}
/* ---------- fiche du client sur chaque ligne de la liste (Jean-Luc 2026-12-17) ----------
   « On ne sait pas ce qu'il y a sans ouvrir » : nom du client, téléphone à appeler, contenu de sa demande, devis faits
   (montant, envoyé ou non) avec l'œil qui ouvre le devis TEL QU'ENVOYÉ (copie figée du dernier envoi).
   Pour nos propres alertes (« Interne », expéditeur Magnolia Traiteur), le client est celui de l'opportunité reliée, jamais Magnolia. */
/* dernier envoi du devis fait par quelqu'un de l'équipe, vraiment parti par e-mail (ni essai, ni envoi automatique, ni raté) */
const envoiEquipe = env => env.filter(e => e && e.at && !e.ia && !e.essai && !e.renvoi && !e.echec && (e.canaux || []).includes('email')).map(e => e.at).sort().pop() || '';
const resumeDevis = (d, factures = new Set()) => {
  const env = d.envois || [];
  let n = -1; for (let i = env.length - 1; i >= 0; i--) if (env[i]?.version) { n = i; break; }
  let ttc = 0; try { ttc = require('./devis').totaux(d).ttcCents; } catch (_) { /* devis abîmé : montant inconnu */ }
  return { id: d.id, numero: d.numero || '', ttcCents: ttc, statut: d.statut || '', facture: factures.has(d.id), envoye: !!(env.length || d.envoyeLe), envoyeLe: (env[env.length - 1] || {}).at || d.envoyeLe || '', envoi: n, reponduLe: envoiEquipe(env),
    lieu: d.evenement?.lieu || '', genre: genreDevis(d) };
};
/* « Lieu » (privatisation seule), « Traiteur », « Lieu + traiteur » : pour lire d'un coup d'œil les 2 devis séparés des portails */
function genreDevis(d) {
  const L = (d.lignes || []).filter(l => l.type !== 'titre' && !l.fraisLieu && (l.puCents || l.produit)); /* nettoyage et régisseur du lieu : toujours « Lieu » */
  const lieu = L.filter(l => /^lieu-/.test(l.produit || '') || /^Privatisation\b/.test(l.designation || '')).length;
  return !L.length ? '' : lieu === L.length ? 'Lieu' : lieu ? 'Lieu + traiteur' : 'Traiteur';
}
const TEL_RE = /(?:\+33\s?|0)[1-9](?:[\s.\-]?\d{2}){4}/;
/* texte d'une de nos alertes, sans les liens du bas ni la ligne « Vous recevez cette alerte… » */
function texteAlerte(tx) {
  return String(tx || '').replace(/\s+/g, ' ').replace(/\s*(Merci de rappeler le client|Ouvrir l’e-mail|Ouvrir la demande|Vous recevez cette alerte)[\s\S]*$/i, '').replace(/\s+([,.)])/g, '$1').replace(/\(\s+/g, '(').trim();
}
function ficheTicket(t, d, devisL, nous) {
  const an = t.ia?.analyse || {}, c = an.client || {}, ev = { ...(an.evenement || {}), ...Object.fromEntries(Object.entries(d?.evenement || {}).filter(([, v]) => v)) };
  const interne = t.categorie === 'interne';
  const entrant = (t.messages || []).find(m => m.sens === 'entrant') || {};
  const brut = entrant.texte || entrant.extrait || (typeof entrant.html === 'string' ? htmlVersTexte(entrant.html) : '');
  const pasNous = e => e && !(nous || new Set()).has(lower(e)) && !/magnolia/i.test(e) ? e : '';
  const nomIa = [c.prenom, c.nom].filter(Boolean).join(' ').trim();
  const nom = d?.contact?.nom || (interne ? '' : t.clientNom || nomIa) || (interne ? (String(t.sujet || '').match(/(?:à|:)\s+([A-ZÀ-Ý][\wÀ-ÿ'’-]+(?:\s+[A-ZÀ-Ý][\wÀ-ÿ'’-]+){1,3})\s*(?:[:,]|$)/) || [])[1] || '' : '');
  const tel = d?.contact?.tel || c.tel || (interne || t.portail ? ((brut.match(TEL_RE) || [])[0] || '') : '');
  const email = pasNous(d?.contact?.email) || pasNous(t.clientEmail) || pasNous(c.email) || (interne ? mailsDe(brut).find(pasNous) : '') || '';
  let demande = interne ? texteAlerte(brut) : (t.ia?.resume || '');
  if (!demande && d?.message) demande = String(d.message).split(/\n\s*\n|Demande reçue par e-mail/)[0].replace(/\s+/g, ' ').trim();
  if (demande.length > 420) demande = demande.slice(0, 417).replace(/\s+\S*$/, '') + '…';
  const lieu = an.lieu || (devisL || []).map(x => x.lieu).find(Boolean) || '';
  const fiche = { nom: str(nom, 120), tel: str(tel, 40), email: str(email, 200), demande, oppId: d?.id || '', ref: d?.ref || '', enCours: !!(d?.priseEnCharge && !d.classee && !d.archive), commercial: d?.commercial || '',
    type: str(ev.type, 60), date: str(ev.date, 10), invites: +ev.invites || 0, lieu: str(lieu, 120), prestations: str(an.prestations, 200), devis: (devisL || []).slice(0, 20) };
  return fiche.nom || fiche.tel || fiche.demande || fiche.devis.length ? fiche : null;
}
/* le client a eu sa réponse : e-mail envoyé d'ici après son dernier message, ou devis parti (« ➡ Passer en opportunité en cours » passe au vert) */
const repondu = t => { const M = t.messages || [], k = M.map(m => m.sens).lastIndexOf('entrant'); return t.statut === 'attente' || M.slice(k + 1).some(m => m.sens === 'sortant' && !m.test && !m.mauvaiseAdresse) || !!(t.ia?.devis?.envoye && !t.ia.devis.essai); };
/* « ✨ Construire le devis avec l'IA » demandé et pas encore fini (Jean-Luc, 2026-12-25 : 6 devis créés en cliquant plusieurs fois).
   Au-delà de 5 min (site redémarré pendant la création), on considère que c'est interrompu : on peut redemander. */
const PREPA_MAX = 5 * 60e3;
const recent = at => !!at && Date.now() - Date.parse(at) < PREPA_MAX;
const devisEnPrepa = t => !!t.enCours && recent(t.devisDemandeLe);
const ligneListe = t => ({
  chrono: chronoTicket(t),
  id: t.id, numero: t.numero, createdAt: t.createdAt, updatedAt: t.updatedAt, statut: t.statut, sujet: t.sujet, de: t.de, clientId: t.clientId || null, clientNom: t.clientNom || '',
  boite: t.boite, responsable: t.responsable || '', categorie: t.categorie || '', portail: t.portail || '', suspens: !!t.suspens, raison: t.raison || '', nonLu: !!t.nonLu, archive: !!t.archive, teamleader: t.teamleader ? { par: t.teamleader.par, at: t.teamleader.at } : null,
  resume: t.ia?.resume || '', devis: t.ia?.devis ? { envoye: !!t.ia.devis.envoye, numero: t.ia.devis.numero || '', devisId: t.ia.devis.devisId || '', ...(t.ia.devis.essai ? { essai: t.ia.devis.essai } : {}) } : null,
  repondu: repondu(t),
  nb: (t.messages || []).length, pj: (t.messages || []).reduce((n, m) => n + (m.pj || []).length, 0), taches: (t.taches || []).filter(x => !x.fait).length, enCours: !!t.enCours, prepa: devisEnPrepa(t),
});

function routes(app, A, deps) {
  const { store, cat, brevo, ia, SITE, wrap, sameSite, json, audit, log = console, express, multer, priveDir, env = {}, sources, clientParEmail, devisDepuisMail, creerClient, nomPropre, prenomDe, mailPetitBudget, signer, apresLecture } = deps;
  const pjDir = path.join(priveDir, 'boite');
  fs.mkdirSync(pjDir, { recursive: true });
  const key = env.BREVO_API_KEY || '';
  const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 10 } });
  const idOk = id => /^[\w-]{1,40}$/.test(String(id || ''));

  /* ---------- réglages : boîtes branchées, adresse de réception, réponse automatique ---------- */
  const DOMAINE_DEFAUT = 'recu.magnoliatraiteur.fr';
  async function config() {
    let c = await store.get('_boite/config');
    if (!c) { c = { secret: rid(24), domaine: DOMAINE_DEFAUT, auto: true, boites: [{ adresse: 'ia.contact.magnolia@gmail.com', nom: 'Boîte d’essai', principale: true }] /* infos@magnoliatraiteur.fr sera branchée à la bascule du site (Jean-Luc, 2026-12-09) */, createdAt: new Date().toISOString() }; await store.set('_boite/config', c); }
    return c;
  }
  const localDe = a => String(a || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'boite';
  const adresseRecu = (c, b) => localDe(b.adresse) + '@' + c.domaine;
  const vueConfig = c => ({ petitBudget: require('./petit-budget').conf(c.petitBudget), domaine: c.domaine, auto: c.auto !== false, essai: c.essai !== false, webhook: c.webhook || null, url: SITE + '/api/boite/recevoir/' + c.secret, brevo: !!key,
    boites: (c.boites || []).map(b => ({ ...b, recu: adresseRecu(c, b) })), dernierRecu: c.dernierRecu || null });

  /* ---------- enregistrement ---------- */
  let chaine = Promise.resolve();
  const plusTard = fn => { chaine = chaine.then(fn).catch(e => log.error?.('[boîte mail]', e)); return chaine; };
  const numero = () => require('./devis').chacunSonTour(store, async () => { const c = (await store.get('compteurs/ticket')) || { n: 1000 }; c.n += 1; await store.set('compteurs/ticket', c); return c.n; }); /* un numéro à la fois, comme les devis */
  const lireT = id => store.get(COL + '/' + id);
  const ecrireT = t => store.set(COL + '/' + t.id, { ...t, updatedAt: new Date().toISOString() });
  const nomFichier = n => String(n || 'piece-jointe').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(-90) || 'piece-jointe';
  function sauverPj(ticketId, nom, buf, type) {
    const dir = path.join(pjDir, ticketId); fs.mkdirSync(dir, { recursive: true });
    const fichier = rid(5) + '-' + nomFichier(nom);
    fs.writeFileSync(path.join(dir, fichier), buf);
    return { nom: nomFichier(nom), fichier, type: str(type, 80) || 'application/octet-stream', taille: buf.length };
  }
  async function telechargerPj(ticketId, atts) {
    const out = [];
    for (const x of (atts || []).slice(0, 12)) {
      /* pièce jointe envoyée directement (script Gmail) : contenu en base64 */
      if (x?.Content) { try { out.push(sauverPj(ticketId, x.Name, Buffer.from(String(x.Content), 'base64'), x.ContentType)); } catch (e) { out.push({ nom: nomFichier(x.Name), type: str(x.ContentType, 80), taille: 0, manquante: true }); } continue; }
      if (!x?.DownloadToken || !key) { out.push({ nom: nomFichier(x?.Name), type: str(x?.ContentType, 80), taille: +x?.ContentLength || 0, manquante: true }); continue; }
      try {
        const r = await fetch(API + '/inbound/attachments/' + encodeURIComponent(x.DownloadToken), { headers: { 'api-key': key } });
        if (!r.ok) throw new Error('Brevo ' + r.status);
        out.push(sauverPj(ticketId, x.Name, Buffer.from(await r.arrayBuffer()), x.ContentType));
      } catch (e) { log.warn?.('[boîte mail] pièce jointe', e.message); out.push({ nom: nomFichier(x.Name), type: str(x.ContentType, 80), taille: +x.ContentLength || 0, manquante: true }); }
    }
    return out;
  }
  const entete = (item, n) => { const h = item?.Headers || {}; const k = Object.keys(h).find(x => x.toLowerCase() === n.toLowerCase()); const v = k ? h[k] : ''; return Array.isArray(v) ? v.join(' ') : String(v || ''); };
  const ids = s => String(s || '').match(/<[^<>\s]+>/g) || [];

  /* un e-mail reçu (JSON de Brevo, ou ajouté à la main) → ticket ; l'analyse se fait ensuite */
  async function recevoir(item, { manuel = null } = {}) {
    const c = await config();
    const mid = str(item.MessageId, 300) || `<${rid(12)}@manuel.magnolia>`;
    const kMid = '_boitemid/' + sha(mid.toLowerCase());
    if (await store.get(kMid)) return { doublon: true };
    const de = { nom: str(item.From?.Name, 120), email: lower(item.From?.Address) };
    const a = (item.To || []).map(x => lower(x?.Address)).filter(Boolean), cc = (item.Cc || []).map(x => lower(x?.Address)).filter(Boolean);
    const rcpt = (item.Recipients || []).map(x => lower(x?.Address || x)).filter(Boolean);
    const boites = c.boites || [];
    const boite = (boites.find(b => [...a, ...cc].includes(lower(b.adresse))) || boites.find(b => rcpt.some(r => r.split('@')[0] === localDe(b.adresse))) || boites.find(b => b.principale) || {}).adresse || a[0] || '';
    const sujet = str(item.Subject, 300) || '(sans objet)';
    const html = String(item.RawHtmlBody || '').slice(0, 400000);
    /* blancs resserrés AVANT la coupe à 60 000 caractères : un texte de portail plein de lignes vides perdait sa fin (les coordonnées) */
    const texte = str(texteNet(item.RawTextBody) || htmlVersTexte(html), 60000);
    const at = (() => { const d = Date.parse(item.SentAtDate || ''); return Number.isNaN(d) ? new Date().toISOString() : new Date(d).toISOString(); })();
    const refs = [...ids(item.InReplyTo), ...ids(entete(item, 'References'))];
    let t = null;
    for (const r of refs.reverse()) { const x = await store.get('_boitemid/' + sha(r.toLowerCase())); if (x?.ticketId) { t = await lireT(x.ticketId); if (t) break; } }
    /* même expéditeur + même objet : rattaché seulement si c'est une vraie réponse (« Re : … ») ; deux e-mails « demande de devis » sont deux demandes (Jean-Luc 2026-12-09) */
    if (!t && de.email && sujetNu(sujet).length > 3 && /^\s*(re|aw|sv|réf|ref)\s*(\[\d+\])?\s*:/i.test(sujet)) {
      const depuis = new Date(Date.now() - 60 * 86400e3).toISOString(), sn = sujetNu(sujet);
      t = (await store.list(COL)).map(x => x.data).filter(x => x && !x.supprime && x.updatedAt >= depuis && sujetNu(x.sujet) === sn && (x.de?.email === de.email || x.clientEmail === de.email)).sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt)))[0] || null;
    }
    const now = new Date().toISOString();
    const spam = +(item.Spam?.Score ?? item.SpamScore ?? 0) || 0;
    const msg = { id: rid(6), at, recuLe: now, sens: 'entrant', de, a, cc, replyTo: lower(item.ReplyTo?.Address), sujet, html, texte, extrait: str(item.ExtractedMarkdownMessage, 20000), messageId: mid, pj: [], spam,
      auto: /^auto-(?:replied|generated)/i.test(entete(item, 'Auto-Submitted')) || !!entete(item, 'X-Autoreply') || /^(?:réponse automatique|automatic reply|out of office|absence)/i.test(sujet), liste: !!entete(item, 'List-Unsubscribe'), ...(manuel ? { par: manuel } : {}) };
    if (!t) {
      t = { id: 't_' + rid(8), numero: await numero(), createdAt: now, statut: 'nouveau', sujet, de, boite, responsable: '', categorie: '', portail: portailDe({ de, sujet, texte }), messages: [], taches: [], nonLu: true, enCours: true };
    } else {
      t = { ...t, nonLu: true, enCours: true, archive: false, classeMain: '', ...(t.statut === 'cloture' || t.statut === 'attente' ? { statut: 'en_cours' } : {}) };
    }
    t.messages = [...(t.messages || []), msg];
    await ecrireT(t);
    await store.set(kMid, { ticketId: t.id });
    await store.set('_boite/config', { ...(await config()), dernierRecu: now });
    const suite = async () => {
      if ((item.Attachments || []).length) { const pj = await telechargerPj(t.id, item.Attachments); const x = await lireT(t.id); const m = x.messages.find(y => y.id === msg.id); if (m) { m.pj = pj; await ecrireT(x); } }
      await traiter(t.id, msg.id);
      if (msg.sens === 'entrant' && (item.Attachments || []).length) apresLecture?.(t.id); /* facture d'un fournisseur ? (server/factures-recues.js), sans faire attendre les e-mails suivants */
    };
    if (manuel) await suite(); else plusTard(suite);
    return { ok: true, ticketId: t.id, numero: t.numero };
  }

  /* ---------- l'IA lit l'e-mail, relie le client, construit le devis ---------- */
  const filTexte = (t, sauf) => (t.messages || []).filter(m => m.id !== sauf && m.sens !== 'systeme').slice(-6).map(m => `[${m.sens === 'entrant' ? 'Reçu de ' + (m.de?.nom || m.de?.email || '') : m.sens === 'note' ? 'Note interne de ' + (m.par || '') : 'Envoyé par Magnolia'} · ${String(m.at).slice(0, 10)}] ${m.sujet ? 'Objet : ' + m.sujet + '\n' : ''}${String(m.extrait || m.texte || htmlVersTexte(m.html)).slice(0, 2500)}`).join('\n\n');
  async function traiter(ticketId, msgId, { forcerDevis = false } = {}) {
    let t = await lireT(ticketId); if (!t) return;
    const m = (t.messages || []).find(x => x.id === msgId) || [...(t.messages || [])].reverse().find(x => x.sens === 'entrant');
    if (!m) return;
    const c0 = await config(), C = await cat.get(), R = C.reglages || {};
    const nous = new Set([lower(R.email), 'infos@magnoliatraiteur.fr', lower(env.MAIL_FROM), ...(c0.boites || []).map(b => lower(b.adresse))].filter(Boolean));
    const maj = async (patch, sys) => {
      t = await lireT(ticketId);
      t = { ...t, ...patch, enCours: false };
      if (sys) t.messages = [...t.messages, { id: rid(6), at: new Date().toISOString(), sens: 'systeme', texte: sys.texte, ...(sys.lien ? { lien: sys.lien } : {}), ...(sys.devis ? { devis: sys.devis } : {}) }];
      await ecrireT(t);
    };
    /* sans IA : messages évidents classés tout seuls, le reste attend l'équipe */
    if (nous.has(m.de?.email)) return maj({ categorie: t.categorie || 'interne', suspens: false, raison: '' });
    /* confirmation du transfert Gmail : jamais en indésirable, code mis en évidence (branchement d'une boîte, 2026-12-09) */
    if (/^forwarding-noreply@google\.com$/i.test(m.de?.email || '')) {
      const code = ((m.texte || htmlVersTexte(m.html) || '') + ' ' + (t.sujet || '')).match(/(?:code|#)\D{0,40}?(\d{6,12})/i)?.[1] || (t.sujet || '').match(/#(\d{6,12})/)?.[1] || '';
      return maj({ categorie: 'notification', suspens: true, archive: false, raison: code ? `Code de confirmation Gmail : ${code} (à recopier dans Gmail › Transfert)` : 'Confirmation du transfert Gmail : ouvrir et cliquer sur le lien' }, { texte: code ? `🔑 Code de confirmation du transfert Gmail : ${code}. Recopiez-le dans Gmail › Paramètres › Transfert et POP/IMAP, ou cliquez sur le lien de confirmation ci-dessous.` : '🔑 E-mail de confirmation du transfert Gmail : cliquez sur le lien de confirmation ci-dessous.' });
    }
    /* vrai correspondant : réponse dans un fil où Magnolia a déjà écrit, « Re : », ou expéditeur déjà client */
    const reponse = estReponse({ sujet: m.sujet }) || (t.messages || []).some(x => x.sens === 'sortant');
    const clConnu = !nous.has(m.de?.email) && !noReply(m.de?.email) && m.de?.email ? (t.clientId ? { nom: t.clientNom } : await clientParEmail(m.de.email).catch(() => null)) : null;
    const connu = clConnu ? 'fiche client' + (clConnu.nom ? ' « ' + clConnu.nom + ' »' : '') : '';
    if (m.spam >= 7 && !reponse && !connu) return maj({ categorie: 'spam', suspens: false, raison: '', archive: true });
    if (m.auto) return maj({ categorie: t.categorie || 'notification', suspens: !!t.suspens, raison: t.raison || '' });
    if (!forcerDevis && estRappelAStatuer(texteMail(m), m.sujet)) {
      const note = { texte: `🗄 Rappel « Demande en attente d’être statuée »${t.portail ? ' de ' + nomPortail(t.portail) : ''} : le client a déjà eu sa réponse, e-mail archivé automatiquement (aucune opportunité, rien d’envoyé).` };
      if (t.demandeId || t.ia?.devis) return maj({}, note);
      return maj({ categorie: 'notification', suspens: false, raison: '', statut: 'cloture', nonLu: false, archive: true }, note);
    }
    if (!forcerDevis && estRelancePortail(texteMail(m), m.sujet)) {
      const note = { texte: `🔕 Simple relance${t.portail ? ' de ' + nomPortail(t.portail) : ' du portail'} (message non consulté) : archivée automatiquement, aucune opportunité créée.` };
      /* relance arrivée dans le fil d'une vraie demande : le fil garde son état */
      if (t.demandeId || t.ia?.devis) return maj({}, note);
      return maj({ categorie: 'notification', suspens: false, raison: '', statut: 'cloture', nonLu: false, archive: true }, note);
    }
    const ancien = !t.demandeId && (t.messages || []).filter(x => x.sens !== 'systeme').length === 1 ? demandeAncienSite(m, nous) : null;
    let pdfAncien = [];
    if (ancien?.pdf.fichier && !ancien.pdf.manquante) { try { pdfAncien = ['pdf:' + fs.readFileSync(path.join(pjDir, t.id, ancien.pdf.fichier)).toString('base64')]; } catch (e) { log.warn?.('[boîte mail] devis de l’ancien site', e.message); } }
    let an;
    if (!ia?.actif) an = { categorie: 'autre', resume: '', portail: t.portail || '', aRepondre: true, client: {}, evenement: {}, sansIa: true };
    else {
      try {
        an = nettoyerAnalyse(JSON.parse(String(await ia.demander(promptAnalyse({ de: m.de, a: m.a, replyTo: m.replyTo, sujet: m.sujet, texte: m.extrait && t.messages.length > 1 ? m.extrait : texteMail(m), portail: t.portail, evenements: R.evenements || [], lieux: C.lieux, aujourdhui: new Date().toISOString().slice(0, 10), fil: !ancien && t.messages.length > 1 ? filTexte(t, m.id) : '', connu }) + (ancien ? CONSIGNE_ANCIEN_SITE : ''), { effort: 'low', maxTokens: 3000, ...(pdfAncien.length ? { images: pdfAncien } : {}) })).replace(/^[^{]*/, '').replace(/[^}]*$/, '')), R.evenements || []);
      } catch (e) { log.error?.('[boîte mail] analyse', e.message); an = { categorie: 'autre', resume: '', portail: t.portail || '', aRepondre: true, client: {}, evenement: {}, erreur: e.texte || e.message }; }
    }
    an = proteger(an, { reponse, connu: !!connu });
    /* l'adresse du client est celle à qui l'ancien site a écrit, jamais une adresse lue dans le PDF */
    if (ancien) an = { ...an, categorie: 'devis', aRepondre: true, portail: ANCIEN_SITE, client: { ...(an.client || {}), email: ancien.email } };
    const portail = ancien ? ANCIEN_SITE : t.portail || an.portail || '';
    /* client : celui écrit dans le message (portails), sinon l'expéditeur */
    /* adresse du client : lue par l'IA, sinon retrouvée dans le message (ligne « Email : », lien, « Répondre à »…) — avant le 2026-12-17,
       pour un portail, seule l'adresse lue par l'IA comptait : une demande ABC Salles dont l'IA n'avait pas vu l'adresse restait sans e-mail */
    const trouve = ancien ? { email: ancien.email, source: 'destinataire de l’e-mail de l’ancien site' } : emailClient({ m, an, portail, nous });
    const emailCl = trouve?.email || '';
    if (trouve && trouve.email !== lower(an.client?.email)) an = { ...an, client: { ...(an.client || {}), email: trouve.email } };
    if (!an.client?.tel && !ancien) { const tel = telDuTexte(texteMail(m)); if (tel) an = { ...an, client: { ...(an.client || {}), tel } }; }
    /* nouvelle demande de devis dans un fil déjà traité (autre client, autre date ou autre lieu) : nouvelle demande + nouveau devis, client à retrouver */
    const anc = t.ia?.analyse || {}, norm1 = x => String(x || '').trim().toLowerCase();
    const autreDemande = !forcerDevis && an.categorie === 'devis' && !!(t.ia?.devis || t.demandeId) && (
      (isEmail(an.client?.email) && norm1(an.client.email) !== norm1(anc.client?.email || t.clientEmail)) ||
      (an.evenement?.date && anc.evenement?.date && an.evenement.date !== anc.evenement.date) ||
      (norm1(an.lieu) && norm1(an.lieu) !== norm1(anc.lieu)));
    const memeClient = !autreDemande || !isEmail(an.client?.email) || norm1(an.client.email) === norm1(t.clientEmail);
    let clientId = memeClient ? t.clientId || null : null, clientNom = memeClient ? t.clientNom || '' : '';
    if (!clientId && emailCl) { const cl = await clientParEmail(emailCl); if (cl) { clientId = cl.id; clientNom = cl.nom || ''; } }
    const categorie = forcerDevis ? 'devis' : an.categorie;
    /* une vraie personne qui écrit (question, réponse, commande) et qu'on ne connaît pas encore : sa fiche client est créée */
    if (!clientId && emailCl && ['question', 'reponse', 'commande'].includes(categorie) && creerClient) {
      try { const nomC = nomPropre(an.client?.prenom || '', an.client?.nom || '') || nomPropre(m.de?.nom || '') || emailCl; clientId = await creerClient({ ...ficheDe(an), email: emailCl }, nomC, portail || 'E-mail'); clientNom = nomC; }
      catch (e) { log.warn?.('[boîte mail] fiche client', e.message); }
    }
    const premiere = (!t.ia?.devis && !t.demandeId) || autreDemande;
    let patch = { categorie, portail, clientEmail: emailCl || t.clientEmail || '', ...(trouve ? { clientEmailSource: trouve.source + (trouve.relais ? ' (adresse relais du portail)' : '') } : {}), ...(clientId ? { clientId, clientNom } : {}),
      ia: { ...(t.ia || {}), resume: an.resume || t.ia?.resume || '', analyse: an, at: new Date().toISOString(), ...(an.erreur ? { erreur: an.erreur } : {}), ...(an.sansIa ? { sansIa: true } : {}) } };
    if (categorie === 'devis' && premiere) {
      let r;
      try { r = await devisDepuisMail({ ticket: { ...t, ...patch, ...(autreDemande ? { clientId: clientId || null } : {}) }, an: { ...an, portail }, texte: texteMail(m), email: emailCl, auto: c0.auto !== false, essai: c0.essai !== false, petitBudget: c0.petitBudget || null,
        ...(ancien ? { retenir: 'l’ancien site a déjà envoyé son devis automatique au client : l’appeler, puis envoyer celui-ci' } : {}) }); }
      catch (e) { log.error?.('[boîte mail] devis', e); r = { envoye: false, raisons: ['erreur pendant la préparation du devis : ' + (e.texte || e.message)] }; }
      patch = { ...patch, ...(r.clientId ? { clientId: r.clientId, clientNom: r.clientNom || clientNom } : {}), demandeId: r.demandeId || null, ia: { ...patch.ia, devis: r, ...(autreDemande && t.ia?.devis ? { devisPrecedents: [...(t.ia.devisPrecedents || []), t.ia.devis] } : {}) } };
      if (r.petitBudget) { const pbT = `💶 Petit budget sur ${r.petitBudget.portail} (${r.petitBudget.budgetEur} €, moins de ${r.petitBudget.seuilEur} €) : pas de devis de lieu.`;
        if (r.envoye) return maj({ ...patch, suspens: false, raison: '', statut: statutApresEnvoi(r) }, { texte: `${pbT} L’IA a envoyé l’e-mail « petit budget »${r.petitBudget.devisIndicatifs?.length ? ` avec, à titre indicatif, les devis de nos premiers prix (${r.petitBudget.devisIndicatifs.join(', ')})` : ''} et le lien « Demander un devis » pour le traiteur ${r.essai ? `à ${r.essai} (🧪 mode essai), PAS au client` : `au client ${r.a}`}. La demande est dans « Nouvelles opportunités ».${r.essai ? '' : ' ' + CLOTURE_AUTO}` });
        return maj({ ...patch, suspens: true, raison: 'Petit budget, e-mail pas envoyé : ' + (r.raisons || []).join(' ; ') }, { texte: `${pbT} E-mail « petit budget » pas envoyé : ${(r.raisons || []).join(' ; ')}.` }); }
      if (r.envoye) return maj({ ...patch, suspens: false, raison: '', statut: statutApresEnvoi(r) }, { texte: (r.separes ? (r.essai ? `🧪 Mode essai : l’IA a fait 2 devis séparés, ${r.numero} (${r.ttc} en tout), et les a envoyés dans un seul e-mail à ${r.essai}, PAS au client. La demande est dans « Nouvelles opportunités ».` : `✨ L’IA a fait 2 devis séparés, ${r.numero} (${r.ttc} en tout), et les a envoyés dans un seul e-mail au client ${r.a}${r.sms ? ' (+ SMS)' : ''}. La demande est dans « Nouvelles opportunités ».`) : r.essai ? `🧪 Mode essai : l’IA a construit le devis ${r.numero} (${r.ttc}) et l’a envoyé à ${r.essai}, PAS au client. La demande est dans « Nouvelles opportunités ».` : `✨ L’IA a construit le devis ${r.numero} (${r.ttc}) et l’a envoyé au client ${r.a}${r.sms ? ' (e-mail + SMS)' : ' par e-mail'}. La demande est dans « Nouvelles opportunités ».`) + (r.numerosComplements?.length ? ` 🛥 Petite${r.numerosComplements.length > 1 ? 's' : ''} péniche${r.numerosComplements.length > 1 ? 's' : ''} en complément, dans le même e-mail : ${r.numerosComplements.join(' et ')}.` : '') + (r.essai ? '' : ' ' + CLOTURE_AUTO), devis: { id: r.devisId, numero: r.numero, lien: r.lien, ...(r.essai ? { essai: r.essai } : {}) } });
      return maj({ ...patch, suspens: true, raison: (r.devisId ? 'Devis préparé, pas envoyé : ' : 'Devis à faire : ') + (r.raisons || []).join(' ; ') }, { texte: r.devisId ? `✨ L’IA a préparé ${r.separes ? '2 devis séparés, ' : 'le devis '}${r.numero} (brouillon, rien n’est parti). À compléter puis envoyer : ${(r.raisons || []).join(' ; ')}.` : `✨ Demande de devis repérée, mais l’IA n’a rien pu préparer : ${(r.raisons || []).join(' ; ')}.`, ...(r.devisId ? { devis: { id: r.devisId, numero: r.numero } } : {}) });
    }
    const argent = categorie === 'notification' && RE_ARGENT.test([m.sujet, texteMail(m)].join(' ')); /* paiement refusé, service coupé : quelqu'un doit regarder */
    const attend = argent || an.aRepondre && A_REPONDRE.concat('autre').includes(categorie);
    return maj({ ...patch, suspens: attend, raison: attend ? (argent ? 'Avis de paiement ou de coupure : à vérifier' : an.sansIa ? 'IA non activée : à lire et à traiter' : an.erreur ? 'L’IA n’a pas pu lire cet e-mail : à traiter' : categorie === 'reponse' ? 'Le client a répondu : réponse à faire' : 'Réponse à faire par l’équipe') : '', ...(['spam', 'prospection', 'notification'].includes(categorie) && !attend && t.messages.length === 1 && t.statut === 'nouveau' ? { statut: 'cloture' } : {}) });
  }

  /* ---------- réception Brevo (webhook public, protégé par la clé secrète de l'adresse) ---------- */
  app.post('/api/boite/recevoir/:cle', express.json({ limit: '40mb' }), wrap(async (req, res) => {
    const c = await config();
    if (String(req.params.cle) !== c.secret) return res.status(404).json({ error: 'introuvable' });
    const items = Array.isArray(req.body?.items) ? req.body.items : req.body?.MessageId ? [req.body] : [];
    for (const it of items.slice(0, 50)) await recevoir(it).catch(e => log.error?.('[boîte mail] réception', e));
    res.json({ ok: true, recus: items.length });
  }));

  /* ---------- back-office ---------- */
  const aFaire = t => !t.archive && !!(t.suspens || t.enCours);
  const SEGMENTS = {
    /* « Toute la boîte » = e-mails ouverts seulement ; les clôturés se voient avec « Voir les clôturés » (Jean-Luc 2026-12-09) */
    /* « À traiter » = la vue de départ, exactement le nombre du compteur ; un e-mail que l'IA est en train de lire y est aussi */
    actifs: t => !t.archive && t.statut !== 'cloture', suspens: aFaire, nonlus: t => t.nonLu && !t.archive, devis: t => t.categorie === 'devis' && !t.archive, portails: t => !!t.portail && !t.archive, /* archivés : seulement dans « Archivés » et « Tout » */
    nouveau: t => t.statut === 'nouveau' && !t.archive, en_cours: t => t.statut === 'en_cours' && !t.archive && !aFaire(t), attente: t => t.statut === 'attente' && !t.archive, cloture: t => t.statut === 'cloture' && !t.archive,
    archives: t => t.archive && t.categorie !== 'spam', spam: t => t.categorie === 'spam' || t.categorie === 'prospection', tous: () => true,
  };
  /* « Suivi par » (Jean-Luc 2026-12-16) : dès qu'un commercial prend l'opportunité née de ce ticket (Nouvelles opportunités → en cours),
     son nom s'inscrit tout seul dans « Suivi par », y compris pour les anciens tickets ; si l'opportunité change de commercial, le ticket suit.
     L'IA n'est jamais comptée comme commerciale. `suiviOpp` retient le dernier nom recopié : un changement fait à la main sur le ticket
     est gardé tant que l'opportunité ne change pas de commercial. */
  const equipier = n => { n = String(n || '').trim(); return n && !/^(site|client|IA)\b/i.test(n) ? n : ''; };
  /* opportunité d'un ticket, pour TOUS les genres de tickets (Jean-Luc 2026-12-16, tickets 1121 et 1122) :
     1) la demande que le ticket a créée (demandeId) ;
     2) une référence écrite dans l'e-mail : lien « admin#/demandes/<id> » ou « #/devis/<id> », lien client « /devis/<jeton> »,
        n° de devis D-2026-0052 (alertes équipe, copies des devis envoyés, transferts) ;
     3) sinon une adresse e-mail du fil (expéditeur, destinataires, copie, fiche client reliée) = e-mail du client d'une opportunité
        (copie d'un devis envoyé depuis Teamleader ou Gmail, sans lien vers le back-office). Plusieurs opportunités pour ce client :
        celle dont la date d'événement est écrite dans l'e-mail, sinon la plus récente. Nos propres adresses ne comptent pas.
     Les références écrites sont lues une fois par nouveau message (`oppRefs`) ; le rapprochement, lui, est refait à chaque lecture,
     pour suivre une opportunité créée ou reprise après l'arrivée de l'e-mail. */
  const MOIS_FR = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  const p2 = n => String(n).padStart(2, '0');
  function refsDe(t) {
    const M = (t.messages || []).filter(m => m.sens !== 'systeme');
    const txt = [t.sujet, ...M.map(m => [m.sujet, m.texte, m.extrait, typeof m.html === 'string' ? m.html : ''].join(' '))].join(' ');
    const tous_ = re => [...new Set([...txt.matchAll(re)].map(x => x[1]))].slice(0, 20);
    const nu = txt.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const dates = new Set();
    for (const x of nu.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) dates.add(x[2] + '-' + x[3]);
    for (const x of nu.matchAll(/\b(\d{1,2})[\/.](\d{1,2})(?:[\/.]\d{2,4})?\b/g)) if (+x[1] <= 31 && +x[2] >= 1 && +x[2] <= 12) dates.add(p2(x[2]) + '-' + p2(x[1]));
    for (const x of nu.matchAll(new RegExp(String.raw`\b(\d{1,2})(?:er)?\s+(${MOIS_FR.join('|')})`, 'g'))) dates.add(p2(MOIS_FR.indexOf(x[2]) + 1) + '-' + p2(x[1]));
    /* les destinataires de nos réponses ne comptent pas quand le client est connu : une réponse partie à la mauvaise adresse reliait l'e-mail au dossier d'un autre (2026-12-25) */
    /* nos alertes « Interne » : l'e-mail du client est écrit dans le texte, pas dans l'en-tête */
    const mails = new Set([...(t.categorie === 'interne' ? mailsDe(M.map(m => texteMail(m)).join('\n')) : []), t.clientEmail, t.de?.email, ...M.filter(m => m.sens !== 'sortant' || !t.clientEmail && m.type !== 'transfert').flatMap(m => [m.de?.email, m.replyTo, ...(m.a || []), ...(m.cc || [])])].map(lower).filter(e => /@/.test(e)));
    return { v: 3, n: M.length, ids: tous_(/#\/demandes\/([\w-]{1,40})/g), dvIds: tous_(/#\/devis\/([\w-]{1,40})/g), tokens: tous_(/(?<!#)\/devis\/([\w-]{8,80})/g),
      nums: tous_(/\b(D-\d{4}-\d{2,6})\b/g), refs: tous_(/\b(R-\d{4}-\d{2,6})\b/g), mails: [...mails].slice(0, 30), dates: [...dates].slice(0, 40) };
  }
  /* tout ce qu'il faut pour relier les tickets aux opportunités, préparé une fois par lecture de la liste */
  let indexCache = null; /* gardé 5 s : la liste et son compteur se rechargent souvent */
  const indexOpp = () => { if (!indexCache || Date.now() - indexCache.at > 5000) indexCache = { at: Date.now(), p: construireIndexOpp().catch(e => { indexCache = null; throw e; }) }; return indexCache.p; };
  async function construireIndexOpp() {
    const C = await cat.get().catch(() => ({})), R = C?.reglages || {}, c = await config();
    const nous = new Set([lower(R.email), 'infos@magnoliatraiteur.fr', lower(env.MAIL_FROM), ...(c.boites || []).map(b => lower(b.adresse))].filter(Boolean));
    const dem = new Map((await store.list('demandes')).map(x => x.data).filter(d => d && d.id).map(d => [d.id, d]));
    const dvs = (await store.list('devis')).map(x => x.data).filter(d => d && d.demandeId);
    const parRef = new Map([...dem.values()].filter(d => d.ref).map(d => [d.ref, d.id])); /* « R-2026-0084 » écrit dans nos alertes (Jean-Luc 2026-12-17) */
    const parNum = new Map(dvs.map(d => [d.numero, d.demandeId])), parTok = new Map(dvs.filter(d => d.token).map(d => [d.token, d.demandeId])), parId = new Map(dvs.map(d => [d.id, d.demandeId]));
    const parMail = new Map();
    for (const d of dem.values()) {
      if (d.type === 'contact' || d.archive || d.classee) continue;
      /* e-mail de la fiche client lu seulement pour les opportunités ouvertes (le fichier clients peut faire 60 000 fiches) */
      const ecl = d.clientId ? lower((await store.get('clients/' + d.clientId))?.email) : '';
      for (const e of new Set([lower(d.contact?.email), ecl].filter(Boolean))) { if (!parMail.has(e)) parMail.set(e, []); parMail.get(e).push(d); }
    }
    const equipe = new Set((await store.list('_users')).map(x => x.data).filter(Boolean).flatMap(u => [lower(u.email), cleQui(u.name)]).filter(Boolean));
    /* devis de chaque opportunité, pour la fiche de la liste (Jean-Luc 2026-12-17 : 👁 le devis envoyé au client) */
    const parDem = new Map(), factures = new Set((await store.list('factures')).map(x => x.data?.devisId).filter(Boolean));
    for (const d of dvs) { if (!parDem.has(d.demandeId)) parDem.set(d.demandeId, []); parDem.get(d.demandeId).push(resumeDevis(d, factures)); }
    for (const l of parDem.values()) l.sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
    return { nous, equipe, dem, parNum, parTok, parId, parMail, parDem, parRef };
  }
  function oppDe(t, r, I) {
    if (t.demandeId && I.dem.has(t.demandeId)) return t.demandeId;
    for (const id of r.ids) if (I.dem.has(id)) return id;
    for (const k of r.dvIds) if (I.parId.has(k)) return I.parId.get(k);
    for (const k of r.tokens) if (I.parTok.has(k)) return I.parTok.get(k);
    for (const k of r.nums) if (I.parNum.has(k)) return I.parNum.get(k);
    for (const k of r.refs || []) if (I.parRef.has(k)) return I.parRef.get(k);
    const cand = [...new Map(r.mails.filter(e => !I.nous.has(e)).flatMap(e => I.parMail.get(e) || []).map(d => [d.id, d])).values()];
    if (!cand.length) return '';
    const date = d => String(d.evenement?.date || '').slice(5, 10);
    const bonne = cand.filter(d => date(d) && r.dates.includes(date(d)));
    return ((bonne.length ? bonne : cand).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0] || {}).id || '';
  }
  /* écrit un petit changement sur la version la plus fraîche du ticket (jamais par-dessus une analyse en cours) */
  const retoucher = async (id, f) => { const x = await lireT(id); if (!x) return null; const n = f(x); await store.set(COL + '/' + id, n); return n; };
  /* archive tout seul ce qui n'attend rien de l'équipe, et rattrape ce que l'IA aurait classé « rien à faire » par erreur.
     Restent en place : à traiter (« ! »), en attente du client, confié à la main à quelqu'un. Une décision prise par l'équipe n'est jamais refaite. */
  async function ranger(t, I, d) {
    if (t.archive || t.enCours || t.statut === 'attente' && !t.suspens) return t;
    const M = t.messages || [], recus = M.filter(m => m.sens === 'entrant'), der = recus[recus.length - 1];
    if (!der) return t;
    const main = M.slice(M.indexOf(der) + 1).some(m => m.sens !== 'entrant' && m.par && !/ a pris l’opportunité : /.test(m.texte || '')); /* quelqu'un a déjà décidé */
    const copie = copieEquipe(der, I.equipe, I.nous), client = A_REPONDRE.includes(t.categorie);
    const sys = texte => ({ id: rid(6), at: new Date().toISOString(), sens: 'systeme', texte });
    const archiver = (x, texte) => ({ ...x, archive: true, archiveAuto: new Date().toISOString(), nonLu: false, suspens: false, raison: '', messages: [...(x.messages || []), sys(texte)] });
    const poser = async f => (await retoucher(t.id, x => x.archive || x.enCours || (x.messages || []).length !== M.length ? x : f(x))) || t;
    if (t.suspens) {
      if (main || t.demandeId || t.portail) return t;
      if (copie) return poser(x => recus.length > 1 ? { ...x, statut: 'attente', suspens: false, raison: '', messages: [...x.messages, sys('↩ L’équipe a répondu au client depuis sa propre messagerie : en attente du client.')] } : archiver(x, ARCHIVE_COPIE));
      if (t.categorie === 'autre' && recus.length === 1 && !t.clientId && !t.oppId && t.ia?.analyse && !t.ia.erreur && !t.ia.sansIa && avisAuto(der) && !RE_ARGENT.test([t.sujet, texteMail(der)].join(' '))) return poser(x => archiver(x, ARCHIVE_RIEN));
      return t;
    }
    if (t.statut === 'en_cours' && t.responsable && t.responsable !== t.suiviOpp) return t; /* confié à la main */
    if (!main && !copie && client && t.statut !== 'cloture' && !avisAuto(der) && (attendSuite(der) || ['accord', 'reserve'].includes(d?.statut) && (t.categorie === 'commande' || RE_ABANDON.test(sansCitation(texteMail(der))))) /* un client qui a signé et qui annule ne disparaît jamais */)
      return poser(x => ({ ...x, suspens: true, raison: 'Le client a écrit : à vérifier avant d’archiver' }));
    return poser(x => archiver(x, copie ? ARCHIVE_COPIE : ARCHIVE_RIEN));
  }
  /* Jean-Luc, 2026-12-25 : « on lui a envoyé un nouveau devis, pourquoi est-ce toujours dans la boîte mail ? » : le devis envoyé au client APRÈS son dernier
     message vaut réponse, son e-mail quitte « À traiter ». Un message arrivé après l'envoi, une remise « à traiter » faite à la main ou une réponse à renvoyer restent visibles. */
  async function devisVautReponse(t, devisL) {
    if (t.archive || t.enCours || t.aRenvoyer || !A_REPONDRE.includes(t.categorie) || t.statut === 'attente' && !t.suspens) return t;
    const der = (t.messages || []).filter(m => m.sens === 'entrant').pop(), recu = der ? [der.at, der.recuLe].filter(Boolean).sort().pop() : '';
    const dv = recu && devisL.filter(d => d.reponduLe > recu).sort((a, b) => a.reponduLe.localeCompare(b.reponduLe)).pop();
    if (!dv || /^(Marqué « à traiter »|Sorti des archives|Rouvert) par /.test(t.raison || '')) return t;
    const le = new Date(dv.reponduLe).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), now = new Date().toISOString();
    const n = (t.messages || []).length;
    return (await retoucher(t.id, x => x.archive || x.enCours || (x.messages || []).length !== n ? x : { ...x, archive: true, archiveAuto: now, statut: 'attente', suspens: false, raison: '', nonLu: false,
      messages: [...x.messages, { id: rid(6), at: now, sens: 'systeme', texte: `📨 Devis ${dv.numero} envoyé au client le ${le} : e-mail archivé tout seul, il revient dans « À traiter » si le client répond.` }] })) || t;
  }
  async function suiviOpportunite(t, I) {
    if (!t || t.supprime || t.enCours) return t;
    const nb = (t.messages || []).filter(m => m.sens !== 'systeme').length;
    if (t.oppRefs?.n !== nb || t.oppRefs.v !== 3) { const r = refsDe(t); t = (await retoucher(t.id, x => ({ ...x, oppRefs: r }))) || { ...t, oppRefs: r }; }
    const id = oppDe(t, t.oppRefs, I);
    if (id !== (t.oppId || '')) t = (await retoucher(t.id, x => ({ ...x, oppId: id }))) || t;
    /* copie de NOTRE alerte équipe (« Interne ») reliée à une opportunité : la demande est déjà dans « Nouvelles opportunités »,
       l'alerte est archivée toute seule pour ne pas voir le même client dans les deux listes (Jean-Luc 2026-12-17, cas Irmine BARLAGNE).
       Une seule fois (`archiveAuto`) : si quelqu'un la désarchive, elle reste. Jamais supprimée. */
    /* Jean-Luc 2026-12-17 (soir) : « ce qui est dans Nouvelle opportunité doit être archivé », Non lus compris. La demande de devis
       elle-même (e-mail du portail, devis parti ou brouillon à compléter) est aussi archivée : le travail se fait dans l'opportunité.
       Seulement tant que le client n'a pas réécrit (un seul e-mail reçu) ; s'il répond, l'e-mail revient (recevoir()) et y reste. */
    const seulDemande = (t.messages || []).filter(m => m.sens === 'entrant').length <= 1;
    if (id && seulDemande && ['interne', 'devis'].includes(t.categorie) && !t.archive && !t.archiveAuto && !t.enCours)
      t = (await retoucher(t.id, x => ({ ...x, archive: true, archiveAuto: new Date().toISOString(), nonLu: false,
        messages: [...(x.messages || []), { id: rid(6), at: new Date().toISOString(), sens: 'systeme', texte: x.categorie === 'interne' ? ARCHIVE_INTERNE : ARCHIVE_OPP }] }))) || t;
    t = await devisVautReponse(t, id ? I.parDem.get(id) || [] : []);
    t = await ranger(t, I, id ? I.dem.get(id) : null);
    const d = id ? await store.get('demandes/' + id) : null; /* toujours la version du moment (l'index peut avoir 5 s) */
    const qui = d && d.priseEnCharge && !d.classee ? equipier(d.commercial) : '';
    if (!qui || qui === (t.suiviOpp || '')) return t;
    /* updatedAt inchangé : l'ordre de la liste ne bouge pas ; la ligne du fil (par = le commercial) arrête aussi le chronomètre */
    return (await retoucher(t.id, x => ({ ...x, responsable: qui, suiviOpp: qui, ...(x.statut === 'nouveau' ? { statut: 'en_cours' } : {}),
      messages: [...(x.messages || []), { id: rid(6), at: new Date().toISOString(), sens: 'systeme', texte: `${qui} a pris l’opportunité : « Suivi par » mis à jour tout seul`, par: qui }] }))) || t;
  }
  const tous = async () => { const L = (await store.list(COL)).map(x => x.data).filter(t => t && !t.supprime); const I = await indexOpp(); return Promise.all(L.map(t => suiviOpportunite(t, I))); };
  const cherche = (t, q) => { const h = pourRecherche([t.numero, t.sujet, t.de?.nom, t.de?.email, t.clientNom, t.clientEmail, t.boite, t.responsable, t.portail, t.ia?.resume, CATEGORIES[t.categorie], ...(t.messages || []).map(m => (m.texte || '').slice(0, 3000) + ' ' + (m.de?.email || ''))].join(' ')); return q.every(w => h.includes(w)); };
  A.get('/boite', wrap(async (req, res) => {
    const c = await config(), L = await tous();
    const seg = SEGMENTS[req.query.seg] ? String(req.query.seg) : 'actifs';
    const q = pourRecherche(str(req.query.q, 120)).split(/\s+/).filter(Boolean);
    const moi = String(req.ctx.name || '').trim();
    let l = L.filter(SEGMENTS[seg]);
    if (req.query.moi === '1') l = l.filter(t => t.responsable === moi);
    if (req.query.boite) l = l.filter(t => t.boite === String(req.query.boite));
    if (q.length) l = l.filter(t => cherche(t, q));
    /* ouverts : en suspens en haut, puis nouveaux, en cours, en attente du client ; clôturés tout en bas ; du plus récent au plus ancien */
    const rang = t => t.suspens && !t.archive ? 0 : ({ nouveau: 1, en_cours: 2, attente: 3, cloture: 5 })[t.statut] ?? 4;
    l.sort((a, b) => rang(a) - rang(b) || String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    const par = [10, 20, 50, 100].includes(+req.query.par) ? +req.query.par : 20, pages = Math.max(1, Math.ceil(l.length / par)), pg = Math.min(pages, Math.max(1, +req.query.page || 1));
    const actifs = L.filter(t => !t.archive);
    const I = await indexOpp(), avecFiche = t => ({ ...ligneListe(t), fiche: ficheTicket(t, t.oppId ? I.dem.get(t.oppId) : null, t.oppId ? I.parDem.get(t.oppId) : [], I.nous) });
    res.set('Cache-Control', 'no-store').json({ liste: l.slice((pg - 1) * par, pg * par).map(avecFiche), total: l.length, page: pg, pages, par,
      compteurs: { clotures: actifs.filter(t => t.statut === 'cloture').length, suspens: actifs.filter(aFaire).length, nonlus: actifs.filter(t => t.nonLu).length, nouveau: actifs.filter(t => t.statut === 'nouveau').length, en_cours: actifs.filter(SEGMENTS.en_cours).length, archives: L.filter(SEGMENTS.archives).length, attente: actifs.filter(t => t.statut === 'attente').length, total: L.length },
      config: vueConfig(c), categories: CATEGORIES, statuts: STATUTS });
  }));
  /* « ✉ E-mails du client » dans l'opportunité (Jean-Luc, 2026-12-27, cas Rafi MELLUL : e-mail archivé après la réponse, introuvable depuis l'opportunité).
     Archivés compris ; nos propres alertes « Interne » et les e-mails supprimés n'y sont pas. Lecture seule : rien n'est marqué lu. */
  A.get('/boite/opportunite/:id', wrap(async (req, res) => {
    const id = String(req.params.id);
    const emails = !idOk(id) ? [] : (await store.list(COL)).map(x => x.data).filter(t => t && !t.supprime && t.categorie !== 'interne' && (t.demandeId || t.oppId) === id).map(t => {
      const M = (t.messages || []).filter(m => m.sens === 'entrant' || m.sens === 'sortant' && !m.test), der = M[M.length - 1];
      return { id: t.id, sujet: t.sujet || '', archive: !!t.archive, suspens: !!t.suspens, nb: M.length, at: der?.at || t.createdAt || '',
        dernier: der ? { sens: der.sens, qui: der.sens === 'sortant' ? der.par || '' : der.de?.nom || der.de?.email || '', texte: str(texteMail(der).replace(/\s+/g, ' '), 220) } : null };
    }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    res.set('Cache-Control', 'no-store').json({ emails });
  }));
  A.get('/boite/compte', wrap(async (req, res) => { const L = (await tous()).filter(t => !t.archive); res.set('Cache-Control', 'no-store').json({ suspens: L.filter(aFaire).length, nonlus: L.filter(t => t.nonLu).length }); }));
  A.get('/boite/stats', wrap(async (req, res) => {
    const d = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
    const perso = (await config()).portailsPerso || [];
    res.set('Cache-Control', 'no-store').json({ du: d(req.query.du), au: d(req.query.au), ...statsPortails(await tous(), d(req.query.du), d(req.query.au), perso), categoriesNoms: CATEGORIES, perso, connus: PORTAILS.map(p => p.nom) });
  }));
  A.get('/boite/recherche', wrap(async (req, res) => {
    const d = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '', Q = req.query;
    const perso = (await config()).portailsPerso || [];
    const L = rechercheBoite(await tous(), { du: d(Q.du), au: d(Q.au), q: String(Q.q || '').slice(0, 200), portail: String(Q.portail || '').slice(0, 80), cat: String(Q.cat || '').slice(0, 30), envoye: Q.envoye === '1', suspens: Q.suspens === '1' }, perso);
    res.set('Cache-Control', 'no-store').json({ total: L.length, liste: L.slice(0, 300).map(ligneListe) });
  }));
  /* expéditeur récurrent ajouté comme portail (nom + adresse ou domaine) */
  A.post('/boite/portails-perso', sameSite, json, wrap(async (req, res) => {
    const c = await config(), nom = String(req.body?.nom || '').trim().slice(0, 60);
    let motif = String(req.body?.motif || '').trim().toLowerCase().replace(/^.*<|>.*$/g, '').replace(/^@/, '').slice(0, 120);
    if (req.body?.supprimer) { await store.set('_boite/config', { ...c, portailsPerso: (c.portailsPerso || []).filter(x => x.nom !== nom) }); return res.json({ ok: true }); }
    if (!nom || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$|^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(motif)) return res.status(400).json({ error: 'Indiquez un nom et une adresse e-mail (ou un domaine, ex. : salles-a-louer.fr).' });
    const L = (c.portailsPerso || []).filter(x => x.nom !== nom && x.motif !== motif);
    await store.set('_boite/config', { ...c, portailsPerso: [...L, { nom, motif, par: req.ctx.name || '', at: new Date().toISOString() }] });
    audit(req.ctx, 'boîte mail : expéditeur récurrent ajouté', '_boite/config', nom + ' · ' + motif);
    res.json({ ok: true });
  }));
  A.get('/boite/reglages', wrap(async (req, res) => res.json(vueConfig(await config()))));
  A.post('/boite/reglages', sameSite, json, wrap(async (req, res) => {
    const c = await config(), b = req.body || {};
    if (typeof b.auto === 'boolean') c.auto = b.auto;
    if (b.petitBudget && typeof b.petitBudget === 'object') { const P = b.petitBudget, seuil = Math.round(+P.seuilEur || 0); if (!(seuil > 0 && seuil < 100000)) return res.status(400).json({ error: 'Indiquez un budget minimum en euros, par exemple 800.' }); c.petitBudget = { actif: P.actif !== false, seuilEur: seuil, texte: str(P.texte, 3000) }; } /* petit budget 1001 Salles / ABC Salles (Jean-Luc 2026-12-15) */
    if (typeof b.essai === 'boolean') c.essai = b.essai; /* mode essai : les devis automatiques partent vers l'expéditeur de l'e-mail, jamais vers le client (Jean-Luc, 2026-12-09) */
    if (Array.isArray(b.boites)) {
      const L = b.boites.map(x => ({ adresse: lower(x?.adresse).slice(0, 160), nom: str(x?.nom, 60) })).filter(x => isEmail(x.adresse));
      if (!L.length) return res.status(400).json({ error: 'Indiquez au moins une adresse e-mail valide.' });
      const vus = new Set(), locs = new Set();
      for (const x of L) { if (vus.has(x.adresse)) return res.status(400).json({ error: `L’adresse ${x.adresse} est en double.` }); if (locs.has(localDe(x.adresse))) return res.status(400).json({ error: `Deux boîtes commencent par « ${localDe(x.adresse)}@ » : l’adresse de réception serait la même. Changez l’une des deux.` }); vus.add(x.adresse); locs.add(localDe(x.adresse)); }
      const p = lower(b.principale) || L[0].adresse;
      c.boites = L.map(x => ({ ...x, principale: x.adresse === p }));
      if (!c.boites.some(x => x.principale)) c.boites[0].principale = true;
    }
    if (b.domaine !== undefined) { const dm = lower(b.domaine).replace(/^@/, ''); if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dm)) return res.status(400).json({ error: 'Sous-domaine de réception invalide (ex. recu.magnoliatraiteur.fr).' }); if (dm !== c.domaine) { c.domaine = dm; c.webhook = null; } }
    await store.set('_boite/config', c);
    audit(req.ctx, 'boîte mail : réglages', '_boite/config', `${c.auto !== false ? 'réponse auto allumée' : 'réponse auto coupée'}${c.essai !== false ? ' (mode essai)' : ''} · ${(c.boites || []).map(x => x.adresse).join(', ')}`);
    res.json(vueConfig(c));
  }));
  /* « Brancher la réception chez Brevo » : crée le webhook « inbound » (une fois les 2 MX ajoutés chez OVH) */
  /* réception directe depuis Gmail, sans Brevo (2026-12-09) : petit script Google Apps Script à coller une fois dans la boîte Gmail.
     Toutes les minutes, il envoie les nouveaux e-mails de la boîte de réception à /api/boite/recevoir/<clé> (doublons ignorés par Message-ID). */
  A.get('/boite/script-gmail', wrap(async (req, res) => {
    const c = await config(), url = SITE + '/api/boite/recevoir/' + c.secret;
    res.set('Cache-Control', 'no-store').type('text/plain; charset=utf-8').send(scriptGmail(url));
  }));
  /* état réel chez Brevo (diagnostic du branchement, 2026-12-09) : webhooks de réception + domaines du compte */
  A.get('/boite/brevo-etat', wrap(async (req, res) => {
    if (!key) return res.json({ cle: false });
    const c = await config(), url = SITE + '/api/boite/recevoir/' + c.secret, h = { 'api-key': key, accept: 'application/json' };
    const lire = async u => { try { const r = await fetch(API + u, { headers: h }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = { message: t }; } return r.ok ? d : { erreur: (d?.message || 'erreur ' + r.status) }; } catch (e) { return { erreur: e.message }; } };
    const [w, d] = await Promise.all([lire('/webhooks?type=inbound'), lire('/senders/domains')]);
    const masque = u => String(u || '').replace(/(recevoir\/)[^/?#]+/, '$1•••');
    res.set('Cache-Control', 'no-store').json({ cle: true, domaine: c.domaine,
      webhooks: w.erreur ? { erreur: w.erreur } : (w.webhooks || []).map(x => ({ id: x.id, url: masque(x.url), nous: x.url === url, domaine: x.domain || '', evenements: x.events || [], creeLe: x.createdAt || '' })),
      domaines: d.erreur ? { erreur: d.erreur } : (d.domains || []).map(x => ({ nom: x.domain_name || x.domain || '', authentifie: !!x.authenticated, verifie: !!x.verified })) });
  }));
  A.post('/boite/activer', sameSite, json, wrap(async (req, res) => {
    if (!key) return res.status(400).json({ error: 'La clé Brevo (BREVO_API_KEY) n’est pas dans Railway.' });
    const c = await config(), url = SITE + '/api/boite/recevoir/' + c.secret;
    if (!/^https:\/\//.test(url)) return res.status(400).json({ error: 'L’adresse du site (SITE_URL) doit commencer par https:// pour que Brevo puisse envoyer les e-mails.' });
    const h = { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' };
    try {
      const l = await fetch(API + '/webhooks?type=inbound', { headers: h }).then(r => r.json()).catch(() => ({}));
      const deja = (l.webhooks || []).find(w => w.url === url);
      if (deja && deja.domain && deja.domain !== c.domaine) { await fetch(API + '/webhooks/' + deja.id, { method: 'DELETE', headers: h }).catch(() => {}); }
      else if (deja) { c.webhook = { id: deja.id, at: new Date().toISOString(), domaine: c.domaine }; await store.set('_boite/config', c); return res.json({ ok: true, deja: true, ...vueConfig(c) }); }
      const r = await fetch(API + '/webhooks', { method: 'POST', headers: h, body: JSON.stringify({ type: 'inbound', events: ['inboundEmailProcessed'], url, domain: c.domaine, description: 'Magnolia : boîte mail partagée du back-office' }) });
      const t = await r.text(); let d = null; try { d = JSON.parse(t); } catch { d = { message: t }; }
      if (!r.ok && /not authorized|unauthori[sz]ed|permission/i.test(String(d?.message || ''))) return res.status(400).json({ error: 'Le compte Brevo n’autorise pas la réception des e-mails (« ' + (d?.message || r.status) + ' »). Utilisez plutôt la réception directe depuis Gmail, juste en dessous : rien à faire chez Brevo ni chez OVH.' });
      if (!r.ok) return res.status(400).json({ error: 'Brevo a refusé : ' + (d?.message || r.status) + '. Vérifiez que les 2 lignes MX du sous-domaine ' + c.domaine + ' sont bien enregistrées chez OVH (cela peut prendre quelques heures), puis réessayez.' });
      c.webhook = { id: d?.id || null, at: new Date().toISOString(), domaine: c.domaine };
      await store.set('_boite/config', c);
      audit(req.ctx, 'boîte mail : réception branchée chez Brevo', '_boite/config', c.domaine);
      res.json({ ok: true, ...vueConfig(c) });
    } catch (e) { res.status(502).json({ error: 'Brevo ne répond pas : ' + e.message }); }
  }));

  /* ajouter un e-mail à la main (« Ajouter ticket » de Teamleader) : collé depuis la messagerie, avec ses pièces jointes */
  A.post('/boite/nouveau', sameSite, up.array('pj', 10), wrap(async (req, res) => {
    const b = req.body || {}, email = lower(b.email), texte = str(b.texte, 60000);
    if (!isEmail(email)) return res.status(400).json({ error: 'Indiquez l’e-mail de l’expéditeur.' });
    if (texte.length < 3) return res.status(400).json({ error: 'Collez le texte de l’e-mail.' });
    const c = await config(), bx = (c.boites || []).find(x => x.adresse === lower(b.boite)) || (c.boites || []).find(x => x.principale) || {};
    const r = await recevoir({ From: { Name: str(b.nom, 120), Address: email }, To: [{ Address: bx.adresse || 'infos@magnoliatraiteur.fr' }], Subject: str(b.sujet, 300), RawTextBody: texte, SentAtDate: new Date().toUTCString() }, { manuel: req.ctx.name || 'équipe' });
    if (req.files?.length) { const t = await lireT(r.ticketId); const m = t.messages[t.messages.length - 1].sens === 'entrant' ? t.messages[t.messages.length - 1] : t.messages.find(x => x.sens === 'entrant'); m.pj = req.files.map(f => sauverPj(t.id, f.originalname, f.buffer, f.mimetype)); await ecrireT(t); }
    audit(req.ctx, 'boîte mail : e-mail ajouté à la main', COL + '/' + r.ticketId, '');
    res.json(r);
  }));

  /* à qui répondre : le client, jamais le collègue dont l'e-mail est arrivé en copie */
  async function destinataire(t, cl) {
    const I = await indexOpp(), nous = e => !e || I.nous.has(lower(e)) || I.equipe.has(lower(e));
    const recus = [...(t.messages || [])].reverse().filter(m => m.sens === 'entrant'), der = recus.find(m => !copieEquipe(m, I.equipe, I.nous));
    const copie = !der && recus[0], expeCopie = lower(copie?.de?.email);
    if (cl?.email && !nous(cl.email)) return cl.email;
    if (!nous(t.clientEmail) && lower(t.clientEmail) !== expeCopie) return t.clientEmail;
    if (der) return der.replyTo || der.de?.email || '';
    return (copie?.a || []).find(e => !nous(e)) || '';
  }
  async function vue(t, req) {
    const L = (await tous()).filter(SEGMENTS[SEGMENTS[req.query.seg] ? req.query.seg : 'actifs']).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const i = L.findIndex(x => x.id === t.id);
    const cl = t.clientId ? await store.get('clients/' + t.clientId) : null;
    const dem = t.demandeId ? await store.get('demandes/' + t.demandeId) : null;
    const opp = t.oppId || t.demandeId ? await store.get('demandes/' + (t.oppId || t.demandeId)) : null;
    const devisListe = opp ? (await indexOpp()).parDem.get(opp.id) || [] : [];
    /* devis préparé effacé depuis : le plus récent de ceux qui restent pour cette opportunité */
    const reste = devisListe[devisListe.length - 1];
    const dv = (t.ia?.devis?.devisId ? await store.get('devis/' + t.ia.devis.devisId) : null) || (t.ia?.devis?.devisId && reste ? await store.get('devis/' + reste.id) : null);
    return { ...t, messages: (t.messages || []).map(m => ({ ...m, html: m.html ? true : false })), prec: i > 0 ? L[i - 1].id : null, suiv: i >= 0 && i < L.length - 1 ? L[i + 1].id : null,
      prepa: devisEnPrepa(t), devisListe,
      client: cl ? { id: t.clientId, nom: cl.nom, email: cl.email, tel: cl.tel, societe: cl.societe } : null, repondu: repondu(t), destinataire: await destinataire(t, cl), opp: opp ? { id: opp.id, ref: opp.ref || '', enCours: !!(opp.priseEnCharge && !opp.classee && !opp.archive), commercial: opp.commercial || '' } : null, demande: dem ? { id: dem.id, ref: dem.ref, statut: dem.statut } : null,
      devisDoc: dv ? { id: dv.id, numero: dv.numero, statut: dv.statut, token: dv.token, lien: SITE ? String(SITE).replace(/\/$/, '') + '/devis/' + dv.token : '', evenement: { type: dv.evenement?.type || '', date: dv.evenement?.date || '', invites: dv.evenement?.invites || '' }, ttcCents: require('./devis').totaux(dv).ttcCents } : null, categories: CATEGORIES, statuts: STATUTS, config: vueConfig(await config()) };
  }
  A.get('/boite/:id', wrap(async (req, res) => {
    if (!idOk(req.params.id)) return res.status(404).json({ error: 'Ticket introuvable.' });
    let t = await lireT(req.params.id);
    if (t && !t.supprime) t = await suiviOpportunite(t, await indexOpp());
    if (!t || (t.supprime && !req.ctx.droits?.admin)) return res.status(404).json({ error: 'Ticket introuvable.' });
    /* ticket supprimé : l'Administrateur le lit (Équipe & activité › Supprimés), sans le marquer lu */
    if (t.supprime) return res.set('Cache-Control', 'no-store').json({ ...(await vue(t, req)), supprime: true, supprimePar: t.supprimePar || '', supprimeLe: t.supprimeLe || '' });
    if (t.nonLu) { t = { ...t, nonLu: false, luPar: req.ctx.name || '', luLe: new Date().toISOString() }; await store.set(COL + '/' + t.id, t); }
    res.set('Cache-Control', 'no-store').json(await vue(t, req));
  }));
  /* « 💶 Voir l'e-mail petit budget » (Jean-Luc 2026-12-15, ticket de Tori Le Pape) : montre l'e-mail « mairie + partie traiteur »
     que la règle enverrait à ce client, avec son prénom, et dit si la règle s'applique et pourquoi. Rien n'est envoyé au client. */
  async function apercuPetitBudget(t) {
    const PB = require('./petit-budget');
    const c0 = await config(), k = PB.conf(c0.petitBudget), an = t.ia?.analyse || {}, R = (await cat.get()).reglages || {};
    const portail = t.portail || an.portail || '';
    const texte = (t.messages || []).filter(m => m.sens === 'entrant').map(m => m.texte || htmlVersTexte(m.html)).join('\n\n');
    const budgetIa = Math.round(+an.budget || 0), budget = PB.budgetTotal(an, texte), budgetTxt = budget && budget !== budgetIa ? budget : 0;
    const surPortail = PB.PORTAILS.includes(String(portail).trim().toLowerCase());
    const raison = !k.actif ? 'la règle « Petit budget » est coupée dans les réglages de la Boîte mail'
      : !surPortail ? 'cet e-mail ne vient ni de 1001 Salles ni d’ABC Salles'
      : !(budget > 0) ? 'aucun budget trouvé dans l’e-mail'
      : budget >= k.seuilEur ? `le budget (${budget} €) n’est pas sous les ${k.seuilEur} €` : '';
    const cl = t.clientId ? await store.get('clients/' + t.clientId) : null;
    const prenom = String(cl?.prenom || prenomDe(cl?.nom || '') || an.client?.prenom || prenomDe(t.clientNom || an.client?.nom || t.de?.nom || '') || '').trim();
    const m = mailPetitBudget({ portail: portail || '1001 salles', prenom, texte: k.texte, R, devis: deps.devisApercuPetitBudget ? await deps.devisApercuPetitBudget(+an.evenement?.invites || 0) : [] });
    const a = cl?.email || an.client?.email || t.clientEmail || '';
    const dv = t.ia?.devis?.petitBudget ? t.ia.devis : null, deja = dv ? (dv.envoye ? 'envoye' : 'bloque') : '', bloque = dv && !dv.envoye ? (dv.raisons || []).join(' ; ') : '';
    return { concerne: !raison, raison, budgetEur: budget, source: budgetIa ? 'ia' : budgetTxt ? 'texte' : '', seuilEur: k.seuilEur, actif: k.actif,
      portail: PB.nomPortail(portail), a, deja, bloque, sujet: m.subject, html: await signer(m.html, {}), text: m.text };
  }
  A.get('/boite/:id/petit-budget', wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    if (!t || (t.supprime && !req.ctx.droits?.admin)) return res.status(404).json({ error: 'Ticket introuvable.' });
    res.set('Cache-Control', 'no-store').json(await apercuPetitBudget(t));
  }));
  /* essai : l'e-mail part UNIQUEMENT à la personne connectée, jamais au client */
  A.post('/boite/:id/petit-budget/essai', wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable.' });
    const moi = String(req.ctx.email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(moi)) return res.status(400).json({ error: 'Votre compte n’a pas d’adresse e-mail.' });
    const v = await apercuPetitBudget(t);
    await brevo.sendEmail({ to: moi, name: req.ctx.name || '', equipe: true, subject: '[ESSAI – non envoyé au client] ' + v.sujet, html: v.html, text: v.text });
    audit(req.ctx, 'essai e-mail petit budget', COL + '/' + t.id, moi);
    res.json({ ok: true, a: moi });
  }));
  /* HTML d'origine d'un e-mail, affiché dans un cadre isolé (sandbox, sans script) */
  A.get('/boite/:id/html/:mid', wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id), m = t && (t.messages || []).find(x => x.id === req.params.mid);
    if (!m) return res.status(404).send('Introuvable');
    res.set('Cache-Control', 'no-store').set('Content-Security-Policy', "default-src 'none'; img-src * data: cid:; style-src 'unsafe-inline' *; font-src *; sandbox").set('X-Frame-Options', 'SAMEORIGIN')
      .type('html').send(`<!doctype html><meta charset="utf-8"><base target="_blank"><style>body{font-family:Arial,sans-serif;font-size:14px;color:#1f2a24;margin:10px;word-wrap:break-word}img{max-width:100%;height:auto}</style>${m.html || `<pre style="white-space:pre-wrap;font-family:inherit">${esc(m.texte || '')}</pre>`}`);
  }));
  A.get('/boite/:id/pj/:fichier', wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    const p = t && (t.messages || []).flatMap(m => m.pj || []).find(x => x.fichier === req.params.fichier);
    if (!p) return res.status(404).send('Pièce jointe introuvable');
    const f = path.join(pjDir, t.id, p.fichier);
    if (!fs.existsSync(f)) return res.status(404).send('Fichier introuvable');
    res.set('Cache-Control', 'private, max-age=3600').set('X-Content-Type-Options', 'nosniff');
    const vu = /^image\/(png|jpe?g|gif|webp)$|^application\/pdf$/i.test(p.type) && req.query.dl !== '1';
    res.type(p.type || 'application/octet-stream');
    res.set('Content-Disposition', `${vu ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(p.nom)}`);
    fs.createReadStream(f).pipe(res);
  }));

  /* `classeMain` = clôturé, archivé ou mis en indésirable par quelqu'un de l'équipe (pas par le rangement automatique) :
     l'e-mail quitte aussi le cadre « 📭 Demandes de devis dont le client n'a rien reçu » (Jean-Luc 2026-12-22) */
  /* actions sur un ou plusieurs tickets : statut, responsable, archiver, indésirable, lu / non lu, client, supprimer, relancer l'IA */
  async function agir(t, quoi, v, ctx) {
    const par = ctx.name || 'équipe', now = new Date().toISOString();
    const trace = texte => ({ id: rid(6), at: now, sens: 'systeme', texte, par });
    switch (quoi) {
      case 'statut': if (!STATUTS[v]) throw Object.assign(new Error('Statut inconnu.'), { status: 400 }); return { ...t, statut: v, classeMain: v === 'cloture' ? now : '', ...(v === 'cloture' ? { suspens: false } : t.archive || t.statut === 'cloture' ? { archive: false, ...(v === 'attente' ? {} : { suspens: true, raison: 'Rouvert par ' + par }) } : {}), messages: [...t.messages, trace(`${par} : statut « ${STATUTS[v]} »`)] };
      case 'responsable': return { ...t, responsable: str(v, 80), ...(str(v, 80) && t.statut === 'nouveau' ? { statut: 'en_cours' } : {}), ...(str(v, 80) && t.archive ? { archive: false, classeMain: '', statut: 'en_cours' } : {}), messages: [...t.messages, trace(str(v, 80) ? `${par} a confié ce ticket à ${str(v, 80)}` : `${par} a retiré le responsable`)] };
      case 'archiver': return { ...t, archive: true, classeMain: now, suspens: false, messages: [...t.messages, trace(`${par} a archivé ce ticket`)] };
      case 'desarchiver': return { ...t, archive: false, classeMain: '', suspens: true, raison: 'Sorti des archives par ' + par, ...(t.statut === 'cloture' ? { statut: 'en_cours' } : {}), messages: [...t.messages, trace(`${par} a sorti ce ticket des archives`)] };
      case 'spam': return { ...t, categorie: 'spam', archive: true, classeMain: now, suspens: false, statut: 'cloture', messages: [...t.messages, trace(`${par} a classé ce ticket en indésirable`)] };
      case 'categorie': if (!CATEGORIES[v]) throw Object.assign(new Error('Catégorie inconnue.'), { status: 400 }); return { ...t, categorie: v, messages: [...t.messages, trace(`${par} : classé « ${CATEGORIES[v]} »`)] };
      case 'lu': return { ...t, nonLu: false };
      case 'nonlu': return { ...t, nonLu: true };
      case 'suspens': return { ...t, suspens: !!v, ...(v && t.archive ? { archive: false, classeMain: '' } : {}), raison: v ? 'Marqué « à traiter » par ' + par : '', messages: [...t.messages, trace(v ? `${par} a remis le point d’exclamation (à traiter)` : `${par} a retiré le point d’exclamation (traité)`)] };
      case 'client': { const cl = v ? await store.get('clients/' + str(v, 40)) : null; if (v && !cl) throw Object.assign(new Error('Client introuvable.'), { status: 404 }); return { ...t, clientId: cl ? str(v, 40) : null, clientNom: cl?.nom || '', messages: [...t.messages, trace(cl ? `${par} a relié ce ticket à la fiche de ${cl.nom}` : `${par} a détaché la fiche client`)] }; }
      case 'supprimer': return { ...t, supprime: true, supprimeLe: now, supprimePar: par };
      default: throw Object.assign(new Error('Action inconnue.'), { status: 400 });
    }
  }
  A.post('/boite/lot', sameSite, json, wrap(async (req, res) => {
    const L = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter(idOk).slice(0, 500);
    let n = 0;
    for (const id of L) { const t = await lireT(id); if (!t) continue; await ecrireT(await agir(t, str(req.body.quoi, 20), req.body.valeur, req.ctx)); if (req.body.quoi === 'responsable') await versOppAuto(id, req.ctx); n++; }
    audit(req.ctx, 'boîte mail : action groupée', COL, `${req.body?.quoi} × ${n}`);
    res.json({ ok: true, n });
  }));
  /* toutes les adresses qui font partie de cet échange (reçues, ou de la fiche client) */
  async function adressesDe(t) {
    const cl = t.clientId ? await store.get('clients/' + t.clientId) : null, E = (t.messages || []).filter(m => m.sens === 'entrant');
    return new Set([t.clientEmail, cl?.email, t.de?.email, t.ia?.analyse?.client?.email, ...E.flatMap(m => [m.de?.email, m.replyTo, ...(m.a || []), ...(m.cc || []), ...mailsDe(texteMail(m))])].map(lower).filter(Boolean));
  }
  /* reprise unique (2026-12-25) : réponses parties à l'adresse du client ouvert juste avant. L'e-mail revient dans « À traiter », le texte déjà écrit est prêt
     à renvoyer à la bonne adresse ; rien n'est envoyé d'ici. Si l'autre client répond, sa réponse n'arrive plus dans ce dossier. */
  async function reprendreMauvaisesAdresses() {
    const faits = [];
    for (const t of (await store.list(COL)).map(x => x.data)) {
      if (!t || t.supprime) continue;
      const k = (t.messages || []).map(m => m.sens).lastIndexOf('entrant'), rep = (t.messages || []).slice(k + 1).filter(m => m.sens === 'sortant' && m.type === 'reponse' && !m.test);
      const connus = rep.length ? await adressesDe(t) : null;
      if (!rep.length || rep.some(m => (m.a || []).some(x => connus.has(lower(x))))) continue;
      const m = rep[rep.length - 1], le = new Date(m.at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      const nom = t.clientNom || 'ce client', raison = `Votre réponse du ${le} est partie par erreur à une autre adresse (${(m.a || []).join(', ')}) : ${nom} n’a rien reçu. Le texte est prêt à renvoyer.`;
      await retoucher(t.id, x => ({ ...x, archive: false, classeMain: '', suspens: true, raison, ...(x.statut === 'attente' || x.statut === 'cloture' ? { statut: 'en_cours' } : {}), aRenvoyer: { texte: m.texte || '' },
        messages: [...x.messages.map(y => rep.some(z => z.id === y.id) ? { ...y, mauvaiseAdresse: true } : y), { id: rid(6), at: new Date().toISOString(), sens: 'systeme', texte: '⚠ ' + raison }] }));
      for (const z of rep) if (z.messageId) await store.delete('_boitemid/' + sha(String(z.messageId).toLowerCase()));
      faits.push(t.numero);
    }
    return faits;
  }
  /* « ➡ Passer en opportunité en cours » (Jean-Luc, 2026-12-24) : une fois le client répondu, son e-mail devient (ou rejoint) une opportunité suivie
     par un commercial. Jamais de doublon : l'opportunité du client est retrouvée d'abord ; aucune → on demande avant de la créer. Rien n'est envoyé. */
  async function versOpp(id, ctx, { creer = false } = {}) {
    indexCache = null;
    const I = await indexOpp(), t = await suiviOpportunite(await lireT(id), I);
    const d = t.oppId ? I.dem.get(t.oppId) : null, fiche = ficheTicket(t, d, [], I.nous) || {};
    /* le dernier message du CLIENT, pas la copie d'un e-mail de l'équipe */
    const recus = [...(t.messages || [])].reverse().filter(m => m.sens === 'entrant'), der = recus.find(m => !copieEquipe(m, I.equipe, I.nous)) || recus[0] || {};
    const interne = t.categorie === 'interne', copie = copieEquipe(der, I.equipe, I.nous);
    const nom = fiche.nom || (interne || copie ? '' : t.clientNom || der.de?.nom) || '', email = fiche.email || (interne || copie || I.nous.has(der.de?.email) || noReply(der.de?.email) ? '' : der.de?.email) || '';
    const an = t.ia?.analyse || {};
    const r = await deps.passerEnCours({ oppId: t.oppId || '', clientId: t.clientId || '', qui: equipier(t.responsable), creer, ctx, canal: t.portail || 'E-mail', ticketId: t.id,
      fiche: { ...ficheDe(an), email }, nom, dates: t.oppRefs?.dates || [], texte: texteMail(der), resume: t.ia?.resume || '' });
    if (r.erreur) return r;
    if (r.aCreer) return { aCreer: true, nom: nom || email, date: an.evenement?.date || '', invites: +an.evenement?.invites || 0, type: an.evenement?.type || '' };
    const now = new Date().toISOString(), par = ctx.name || 'équipe';
    await retoucher(t.id, x => ({ ...x, demandeId: r.demandeId, oppId: r.demandeId, ...(r.clientId && !x.clientId ? { clientId: r.clientId, clientNom: r.clientNom || x.clientNom || '' } : {}), responsable: r.commercial || x.responsable || '', suiviOpp: r.commercial || x.suiviOpp || '',
      archive: true, archiveAuto: now, classeMain: now, suspens: false, raison: '', nonLu: false,
      messages: [...(x.messages || []), { id: rid(6), at: now, sens: 'systeme', par, texte: `➡ ${par} a passé ce client en « Opportunités en cours »${r.ref ? ' (' + r.ref + ')' : ''} : e-mail archivé, il revient dans « À traiter » si le client répond.` }] }));
    indexCache = null;
    audit(ctx, 'boîte mail : passé en opportunité en cours', COL + '/' + t.id, r.ref || '');
    return { ok: true, nom: d?.contact?.nom || nom || r.clientNom || '', ...r };
  }
  A.post('/boite/:id/en-cours', sameSite, json, wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    if (!t || t.supprime) return res.status(404).json({ error: 'Ticket introuvable.' });
    if (t.enCours) return res.status(409).json({ error: 'L’IA lit encore cet e-mail : réessayez dans quelques secondes.' });
    const r = await versOpp(t.id, req.ctx, { creer: req.body?.creer === true });
    if (r.erreur) return res.status(409).json({ error: r.erreur, demandeId: r.demandeId || '' });
    res.json(r);
  }));
  /* Client à qui on a répondu et qui a un propriétaire → « Opportunités en cours » tout seul (Jean-Luc, 2026-12-25 : « je ne la retrouve plus »).
     Seulement les e-mails de clients (devis, réponse, question, commande), jamais un fournisseur, une pub ou une alerte. Un souci ici n'empêche jamais la réponse. */
  async function versOppAuto(id, ctx) {
    try {
      const t = await lireT(id);
      if (!t || t.supprime || t.enCours || !equipier(t.responsable) || !A_REPONDRE.includes(t.categorie)) return null;
      const M = t.messages || [], k = M.map(m => m.sens).lastIndexOf('entrant');
      if (!M.slice(k + 1).some(m => m.sens === 'sortant' && m.type === 'reponse' && !m.mauvaiseAdresse)) return null;
      const r = await versOpp(id, ctx, { creer: true });
      return r.ok ? r : null;
    } catch (e) { log.error?.('[boîte mail] passage en opportunité', e); return null; }
  }
  const enTravail = new Set(); /* tickets dont l'IA s'occupe en ce moment : un 2e clic n'en relance pas une autre */
  A.post('/boite/:id/action', sameSite, json, wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable.' });
    const quoi = str(req.body?.quoi, 20);
    if (quoi === 'reanalyser' || quoi === 'devis') {
      if (!ia?.actif) return res.status(503).json({ error: 'L’IA n’est pas activée (variable ANTHROPIC_API_KEY dans Railway).' });
      if (quoi === 'devis' && (t.ia?.devis?.devisId || t.demandeId)) return res.status(409).json({ error: 'Un devis a déjà été préparé pour ce ticket.' });
      if (enTravail.has(t.id) || (t.enCours && recent(t.updatedAt))) return res.status(409).json({ error: devisEnPrepa(t) || quoi === 'devis' ? 'Le devis est déjà en cours de création : patientez quelques secondes, il s’affiche tout seul.' : 'L’IA lit déjà cet e-mail : patientez quelques secondes.', enCours: true });
      enTravail.add(t.id);
      try {
        const t = await lireT(req.params.id); /* relu une fois la place prise : le clic précédent vient peut-être de finir */
        if (quoi === 'devis' && (t.ia?.devis?.devisId || t.demandeId)) return res.status(409).json({ error: 'Un devis a déjà été préparé pour ce ticket.' });
        await ecrireT({ ...t, enCours: true, devisDemandeLe: quoi === 'devis' ? new Date().toISOString() : '' });
        await traiter(t.id, null, { forcerDevis: quoi === 'devis' });
      } finally {
        enTravail.delete(t.id); indexCache = null;
        await retoucher(t.id, x => ({ ...x, enCours: false, devisDemandeLe: '' }));
      }
      audit(req.ctx, quoi === 'devis' ? 'boîte mail : devis demandé à l’IA' : 'boîte mail : nouvelle analyse IA', COL + '/' + t.id, String(t.numero));
      return res.json(await vue(await lireT(t.id), req));
    }
    const n = await agir(t, quoi, req.body?.valeur, req.ctx);
    if (quoi === 'supprimer') { await store.set(COL + '/' + t.id, n); audit(req.ctx, 'boîte mail : ticket supprimé', COL + '/' + t.id, String(t.numero)); return res.json({ ok: true, supprime: true }); }
    await ecrireT(n);
    const passe = quoi === 'responsable' ? await versOppAuto(t.id, req.ctx) : null;
    res.json({ ...(await vue(await lireT(t.id), req)), ...(passe ? { passe } : {}) });
  }));

  /* note interne, réponse au client, ou transfert (Teamleader : NOTE INTERNE / RÉPONSE PUBLIQUE / TIERS) */
  /* la signature (Prénom NOM, portable, logo cliquable) est ajoutée à l'envoi (server/signature.js) : l'IA s'arrête à la formule de politesse */
  const signature = () => 'Bien cordialement,\n(n’écris rien après cette formule : la signature avec le nom, le téléphone et le logo est ajoutée automatiquement)';
  A.post('/boite/:id/message', sameSite, up.array('pj', 10), wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable.' });
    const b = req.body || {}, type = ['note', 'reponse', 'transfert'].includes(b.type) ? b.type : 'note', texte = str(b.texte, 20000);
    const R = (await cat.get()).reglages || {}, par = req.ctx.name || req.ctx.email || 'équipe', now = new Date().toISOString();
    const liste = v => String(v || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    const a = liste(b.a), cc = liste(b.cc);
    if (type !== 'note' && (!a.length || !a.every(isEmail))) return res.status(400).json({ error: type === 'transfert' ? 'Indiquez l’adresse à qui transférer.' : 'Indiquez l’adresse du client.' });
    if (cc.some(x => !isEmail(x))) return res.status(400).json({ error: 'Une adresse en copie n’est pas valide.' });
    if (!texte && type !== 'transfert') return res.status(400).json({ error: 'Écrivez votre message.' });
    /* dernier filet (2026-12-25 : deux réponses parties chez un autre client) : une réponse à une adresse absente de cet échange est refusée tant qu'on ne confirme pas */
    if (type === 'reponse' && b.confirme !== '1') {
      const connus = await adressesDe(t), autres = a.filter(x => !connus.has(x));
      if (autres.length) return res.status(409).json({ error: `L’adresse ${autres.join(', ')} n’apparaît pas dans cet échange${t.clientNom ? ' avec ' + t.clientNom : ''}. Rien n’est parti.`, autreAdresse: true });
    }
    const pj = (req.files || []).map(f => sauverPj(t.id, f.originalname, f.buffer, f.mimetype));
    /* pièces jointes du ticket à joindre (transfert : toutes celles de l'e-mail transféré par défaut) */
    const reprises = [].concat(b.pjTicket || []).map(String).map(f => (t.messages || []).flatMap(m => m.pj || []).find(x => x.fichier === f)).filter(x => x && !x.manquante);
    const toutes = [...pj, ...reprises];
    const msg = { id: rid(6), at: now, sens: type === 'note' ? 'note' : 'sortant', type, par, texte, pj: toutes, ...(type !== 'note' ? { a, cc } : {}) };
    if (type !== 'note') {
      const orig = [...t.messages].reverse().find(m => m.sens === 'entrant') || {};
      const base = (b.sujet ? str(b.sujet, 300) : '') || (type === 'transfert' ? 'TR : ' : 'RE : ') + String(t.sujet || '').replace(/^\s*((re|tr|fw|fwd)\s*:\s*)+/i, '');
      const cite = type === 'transfert' || b.citer === '1' ? `<br><div style="border-left:3px solid #c9a96a;padding-left:12px;color:#555;margin-top:16px"><p style="margin:0 0 8px;font-size:13px">---------- ${type === 'transfert' ? 'Message transféré' : 'Message d’origine'} ----------<br>De : ${esc(orig.de?.nom || '')} &lt;${esc(orig.de?.email || '')}&gt;<br>Date : ${esc(new Date(orig.at || now).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }))}<br>Objet : ${esc(orig.sujet || t.sujet || '')}</p>${texteVersHtml(orig.texte || htmlVersTexte(orig.html)).slice(0, 60000)}</div>` : '';
      const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2a24;line-height:1.5">${texteVersHtml(texte)}${cite}</div>`;
      const attachment = toutes.slice(0, 10).map(x => { try { return { name: x.nom, content: fs.readFileSync(path.join(pjDir, t.id, x.fichier)).toString('base64') }; } catch { return null; } }).filter(Boolean);
      const refs = [...new Set((t.messages || []).map(m => m.messageId).filter(Boolean))].slice(-10);
      const r = await brevo.sendEmail({ signature: req.ctx, to: a[0], subject: base, html, text: texte, replyTo: R.email || (await config()).boites?.find(x => x.principale)?.adresse, cc: [...a.slice(1), ...cc], attachment,
        headers: type === 'reponse' && orig.messageId ? { 'In-Reply-To': orig.messageId, References: refs.join(' ') } : undefined });
      if (r?.error) return res.status(502).json({ error: 'L’e-mail n’est pas parti : ' + r.error });
      msg.sujet = base; msg.html = html; msg.messageId = r?.messageId || `<${rid(12)}@test.magnolia>`; msg.test = !!r?.test;
      await store.set('_boitemid/' + sha(String(msg.messageId).toLowerCase()), { ticketId: t.id });
    }
    let n = { ...t, messages: [...t.messages, msg], nonLu: false };
    if (type === 'reponse') n = { ...n, aRenvoyer: null, suspens: false, raison: '', statut: STATUTS[b.statut] ? b.statut : 'attente', clientEmail: t.clientEmail || a[0] };
    else if (STATUTS[b.statut]) n.statut = b.statut;
    if (b.responsable !== undefined && str(b.responsable, 80) !== (t.responsable || '')) n = await agir(n, 'responsable', b.responsable, req.ctx);
    if (!n.responsable && type === 'reponse') n.responsable = par;
    await ecrireT(n);
    audit(req.ctx, type === 'note' ? 'boîte mail : note interne' : type === 'reponse' ? 'boîte mail : réponse au client' : 'boîte mail : e-mail transféré', COL + '/' + t.id, `${t.numero}${a.length ? ' → ' + a.join(', ') : ''}`);
    const passe = type === 'reponse' ? await versOppAuto(t.id, req.ctx) : null;
    res.json({ ...(await vue(await lireT(t.id), req)), test: !!msg.test, ...(passe ? { passe } : {}) });
  }));
  /* ✨ l'IA propose le texte de la réponse (rien n'est envoyé) */
  A.post('/boite/:id/ia-reponse', sameSite, json, wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable.' });
    if (!ia?.actif) return res.status(503).json({ error: 'L’IA n’est pas activée (variable ANTHROPIC_API_KEY dans Railway).' });
    const C = await cat.get(), R = C.reglages || {}, an = t.ia?.analyse || {};
    const lx = an.lieu || t.portail || t.categorie === 'devis' ? lieuxProposes(C.lieux, { invites: an.evenement?.invites, cp: an.evenement?.cp }, 8).map(l => '- ' + lieuTexte(l, SITE)).join('\n') : '';
    try {
      const r = String(await ia.demander(promptReponse({ fil: filTexte(t), client: t.clientNom || t.de?.nom || '', consigne: str(req.body?.consigne, 600), signature: signature(R, req.ctx), lieux: lx }), { effort: 'low', maxTokens: 3000 }));
      let texte = ''; try { texte = JSON.parse(r.replace(/^[^{]*/, '').replace(/[^}]*$/, '')).texte; } catch { texte = r; }
      res.json({ texte: str(texte, 8000) });
    } catch (e) { res.status(502).json({ error: e.texte || 'L’IA n’a pas répondu. Réessayez.' }); }
  }));
  /* tâches du ticket */
  A.post('/boite/:id/tache', sameSite, json, wrap(async (req, res) => {
    const t = idOk(req.params.id) && await lireT(req.params.id);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable.' });
    const b = req.body || {}, L = [...(t.taches || [])];
    if (b.tacheId) {
      const i = L.findIndex(x => x.id === b.tacheId); if (i < 0) return res.status(404).json({ error: 'Tâche introuvable.' });
      if (b.supprimer) L.splice(i, 1); else L[i] = { ...L[i], fait: !!b.fait, faitLe: b.fait ? new Date().toISOString() : null, faitPar: b.fait ? req.ctx.name || '' : '' };
    } else {
      const titre = str(b.titre, 200); if (!titre) return res.status(400).json({ error: 'Écrivez le titre de la tâche.' });
      L.push({ id: rid(6), titre, echeance: /^\d{4}-\d{2}-\d{2}$/.test(str(b.echeance)) ? str(b.echeance) : '', responsable: str(b.responsable, 80), fait: false, creeLe: new Date().toISOString(), creePar: req.ctx.name || '' });
    }
    await ecrireT({ ...t, taches: L });
    res.json(await vue(await lireT(t.id), req));
  }));

  /* demandes de l'ancien site archivées comme « copie d'un e-mail de l'équipe » : relues une fois, rien n'est envoyé au client */
  /* `numeros` : seulement ces tickets (demandes plus anciennes choisies une par une), avec leur propre `cle` */
  async function reprendreAncienSite(depuis, { cle = '_migr/ancienSite1', numeros = null } = {}) {
    const fait = (await store.get(cle)) || { at: new Date().toISOString(), vus: {} };
    if (fait.fini || !ia?.actif) return null;
    const c = await config(), nous = new Set(['infos@magnoliatraiteur.fr', ...(c.boites || []).map(b => lower(b.adresse))]);
    for (const { data: t } of await store.list(COL)) {
      if (!t || t.supprime || fait.vus[t.id] || t.demandeId || t.oppId || (numeros ? !numeros.includes(t.numero) : !(t.createdAt >= depuis))) continue;
      const M = (t.messages || []).filter(x => x.sens !== 'systeme');
      const dem = M.length === 1 ? demandeAncienSite(M[0], nous) : null;
      if (!dem) continue;
      /* ce client a déjà une opportunité : pas de doublon */
      if ((await store.list('demandes')).some(x => lower(x.data?.contact?.email) === dem.email)) continue;
      fait.vus[t.id] = t.numero; await store.set(cle, fait); /* noté avant : jamais deux opportunités */
      await ecrireT({ ...t, archive: false, archiveAuto: '' });
      await traiter(t.id, M[0].id);
    }
    await store.set(cle, { ...fait, fini: true });
    return fait.vus;
  }

  return { reprendreAncienSite, reprendreMauvaisesAdresses, recevoir, traiter, config, oublierIndex: () => { indexCache = null; }, prenomDe, nomPropre, sources };
}

module.exports = { ANCIEN_SITE, demandeAncienSite, attendSuite, copieEquipe, avisAuto, ARCHIVE_RIEN, ARCHIVE_COPIE, sansBr, CLOTURE_AUTO, ARCHIVE_INTERNE, ARCHIVE_OPP, statutApresEnvoi, ficheTicket, resumeDevis, texteAlerte, texteNet, texteMail, emailClient, telDuTexte, mailsDe, chronoTicket, estRelancePortail, estRappelAStatuer, estReponse, proteger, lieuxProposes, lieuNomme, lieuTexte, scriptGmail, routes, PORTAILS, CATEGORIES, STATUTS, portailDe, nomPortail, trouverLieu, prixLieuCents, htmlVersTexte, texteVersHtml, sujetNu, promptAnalyse, nettoyerAnalyse, ficheDe, statsPortails, rechercheBoite, promptReponse, noReply };
