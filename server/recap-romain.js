'use strict';
/*
 * Récapitulatif pour Romain (Jean-Luc, 2026-12-27 : « je veux bien que tu envoies un mail à Romain pour le prévenir de tout ce qui a été
 * fait ») : les clients à qui l'on a écrit en son nom et qui peuvent l'appeler dès lundi. Un seul e-mail, à l'adresse de son compte de
 * l'équipe, et seulement le 27/12/2026 (le texte dit « demain »). Résultat : _migr/recapRomain1.
 *
 * Le dépôt est PUBLIC : ici, seulement des identifiants internes ; noms et téléphones sont lus sur le site au moment de l'envoi.
 */
const { esc, isEmail } = require('./brevo');
const NDR = require('./nouveaux-devis-romain');
const MR = require('./message-romain');

const CLE = '_migr/recapRomain1';
const JOUR = '2026-12-27';
const OBJET = 'À lire avant demain : les clients qui peuvent vous appeler dès lundi';
/* total de l'ancien devis automatique, en centimes, et point à savoir, par devis */
const DEVIS = {
  'D-2026-0351': { avant: 192860, note: 'Le « coffret boudins et acras » demandé est chiffré avec le coffret antillais « Saveurs pays » à 75,90 €.' },
  'D-2026-0353': { avant: 192700 },
  'D-2026-0354': { avant: 238450 },
  'D-2026-0355': { avant: 200490, note: 'Le prix monte : l’ancien devis comptait le ti punch pour 1 personne au lieu de 60. Le « coffret boudins et acras » est chiffré avec le coffret antillais « Saveurs pays » à 75,90 €. Livraison offerte si c’est en Île-de-France.' },
  'D-2026-0356': { avant: 1757800, note: 'A reçu deux e-mails de votre part aujourd’hui : ce devis, et l’e-mail de 15 h 02 (voir plus bas). Livraison offerte si c’est en Île-de-France.' },
  'D-2026-0357': { avant: 253300 },
  'D-2026-0358': { avant: 103390 },
};
/* mêmes clients et même ordre que MR.CIBLES ; ev = événement, quand il n'y a pas d'opportunité sur le site */
const ANCIENS = {
  't_1rq4IJiOkwM': { urgent: true, ev: { date: '2027-01-13', invites: 25 }, nom: 'kSEqcNjRjMPK+WM4iSG5cSR+fHEKZL43qAswNM6mJbh2EKPJzDlxuMN043VSeHv+mRZll/4Aow==' },
  't_37xvSspY-VM': { urgent: true, ev: { type: 'Anniversaire', date: '2027-01-16' } },
  't_I-R_KlwzBW4': { ev: { type: 'Anniversaire', date: '2027-05-06' } },
  'd_YsAn745-1JI': { note: 'Déjà dans la première liste : même dossier.' },
};
const NON_ENVOYES = [
  ['R-2026-0243', 'son projet n’est pas encore prêt, le client nous recontactera.'],
  ['R-2026-0244', 'demande de lieu pour ce soir même, trop tard.'],
];
const PIZZA = { demande: 'd_MaIH3yG3zlQ', numero: 'D-2026-0381' };

const jour = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^1 /, '1er ');
const evenement = e => {
  const t = String(e?.type || '').trim();
  return [!t || /^autre$/i.test(t) ? 'Événement' : t, e?.date ? 'le ' + jour(e.date) : '', e?.invites ? e.invites + ' personnes' : '', e?.ville || ''].filter(Boolean).join(', ');
};

/* contenu : { devis: [...], anciens: [...], non: [[nom, raison]], pizza } */
async function rassembler({ store, parEmail, telFr }) {
  const refs = (await store.get(NDR.CLE))?.refs || {}, r = { devis: [], anciens: [], non: [], pizza: null };
  const fiche = async (demandeId, d) => {
    const o = demandeId ? await store.get('demandes/' + demandeId) : null, cid = o?.clientId || d?.clientId, c = cid ? await store.get('clients/' + cid) : null;
    const tel = o?.contact?.tel || c?.tel || '';
    return { nom: o?.contact?.nom || c?.nom || '', societe: o?.contact?.societe || c?.societe || '', tel: tel ? telFr(tel) : '', email: o?.contact?.email || c?.email || '', ev: o?.evenement, demandeId };
  };
  for (const c of NDR.CIBLES) {
    const x = refs[c.numero], d = await store.get('devis/' + c.id);
    if (!x?.envoye || !d) continue;
    r.devis.push({ ...await fiche(d.demandeId, d), ev: d.evenement, numero: c.numero, ttc: x.ttcCents, ...DEVIS[c.numero], livraison: NDR.livraisonAVenir(d) });
  }
  r.devis.sort((a, b) => String(a.ev?.date).localeCompare(String(b.ev?.date)));
  const partis = (await store.get(MR.CLE))?.refs || {};
  for (const c of MR.CIBLES) {
    const id = c.demande || c.ticket || 'chiffre', plus = ANCIENS[id] || {};
    if (!partis[id]?.envoye) continue;
    const a = await MR.destinataire(store, c), cl = await parEmail(a.email), f = c.demande ? await fiche(c.demande) : {};
    const nom = plus.nom ? MR.dechiffrer(plus.nom, await store.get(MR.SOURCE_CLE)).nom : f.nom || cl?.nom || a.nom;
    r.anciens.push({ societe: cl?.societe || '', tel: cl?.tel ? telFr(cl.tel) : '', ...f, nom, email: a.email, ev: plus.ev || f.ev, urgent: plus.urgent, note: plus.note });
  }
  const demandes = (await store.list('demandes')).map(x => x.data);
  for (const [ref, raison] of NON_ENVOYES) { const o = demandes.find(x => x?.ref === ref); if (o) r.non.push([o.contact?.nom || ref, raison]); }
  if (await store.get('demandes/' + PIZZA.demande)) r.pizza = { ...await fiche(PIZZA.demande), numero: PIZZA.numero };
  return r;
}

function message(r, { prenom, euros, siteUrl }) {
  const p = (t, s = '') => `<p style="margin:0 0 14px;${s}">${t}</p>`, h = t => `<h2 style="margin:28px 0 10px;font-size:19px;line-height:1.3;color:#1f4a38">${esc(t)}</h2>`;
  const carte = (x, lignes) => {
    const contact = x.tel ? `📞 <a href="tel:${esc(x.tel.replace(/[^+\d]/g, ''))}" style="color:#1f4a38;font-weight:bold">${esc(x.tel)}</a>` : `Pas de téléphone chez nous. ✉ <a href="mailto:${esc(x.email)}" style="color:#1f4a38">${esc(x.email)}</a>`;
    return `<div style="margin:0 0 12px;padding:14px 16px;background:#faf7f0;border:1px solid #d9c6a2;border-radius:8px;font-size:15px;line-height:1.55"><b style="font-size:17px">${esc(x.nom)}</b>${x.societe ? ' · ' + esc(x.societe) : ''}<br>${[x.ev ? esc(evenement(x.ev)) : '', contact, ...lignes, x.note ? esc(x.note) : '', x.demandeId ? `<a href="${siteUrl}/admin#/demandes/${esc(x.demandeId)}" style="color:#8a6a1f;font-weight:bold">Ouvrir le dossier</a>` : ''].filter(Boolean).join('<br>')}</div>`;
  };
  const livrees = r.devis.filter(x => !x.livraison).map(x => x.nom);
  const html = [
    p(`Bonjour ${esc(prenom)},`),
    p('À la demande de Jean-Luc, nous avons écrit aujourd’hui en votre nom à des clients qui attendaient une réponse. Tous ont votre numéro et peuvent vous appeler <b>dès demain, lundi 28 décembre</b>.'),
    r.anciens.some(x => x.urgent) ? p(`<b>À appeler en premier</b>, car leur événement est mi-janvier : ${esc(r.anciens.filter(x => x.urgent).map(x => x.nom).join(' et '))} (partie 2).`) : '',
    h(`1. ${r.devis.length} nouveaux devis envoyés ce soir à 19 h 46`),
    p('Ces clients avaient reçu un devis automatique de l’ancien site. Ils ont maintenant un nouveau devis, avec un mot d’excuse signé de vous. Les dossiers sont à votre nom.'),
    ...r.devis.map(x => carte(x, [`Ancien devis : ${euros(x.avant)}`, `<b style="white-space:nowrap">Nouveau : ${euros(x.ttc)} TTC</b>`, x.livraison ? 'Livraison à ajouter' : 'Livraison comprise'])),
    p(`<b>À savoir avant d’appeler</b><br>• La livraison reste à ajouter${livrees.length ? ` pour tous, sauf ${esc(livrees.join(', '))}` : ''} : il nous faut l’adresse. Les clients peuvent déjà signer leur devis sans attendre.<br>• Le service n’est pas compris, et c’est écrit sur chaque devis.`),
    r.non.length ? p('<b>N’ont rien reçu</b><br>' + r.non.map(([n, q]) => `• ${esc(n)} : ${esc(q)}`).join('<br>')) : '',
    h(`2. ${r.anciens.length} clients à qui vous proposez de vous appeler`),
    p('Ils avaient répondu à une ancienne boîte mail que personne ne lisait. Un e-mail d’excuse signé de vous est parti aujourd’hui à 15 h 02, sans devis.'),
    ...r.anciens.map(x => carte(x, x.urgent ? ['<b style="color:#a33a1f">À appeler en premier</b>'] : [])),
    r.pizza ? h('3. Pour information : une demande de pizzaïolo') + carte(r.pizza, [`Devis ${esc(r.pizza.numero)} : <b>1 364,40 € TTC</b>`, 'Devis corrigé envoyé ce soir à 19 h 09. Nous lui avons demandé une photo de son four et annoncé un contact dès demain. Aucun commercial n’est encore désigné : Jean-Luc dira qui l’appelle.']) : '',
    p('Bonne soirée,<br>Magnolia Traiteur', 'margin-top:24px'),
  ].filter(Boolean).join('');
  const text = html.replace(/<a href="(https?:[^"]+)"[^>]*>([^<]*)<\/a>/g, '$2 : $1').replace(/<br>/g, '\n').replace(/<\/(p|h2|div)>/g, '\n\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, '’').replace(/&quot;/g, '"').trim();
  return { html, text };
}

/* cadre(html) → e-mail complet aux couleurs de la maison */
async function envoyer({ store, brevo, parEmail, telFr, nomCle, euros, siteUrl, cadre, log = console, now = new Date() }) {
  if (now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) !== JOUR || (await store.get(CLE))) return null;
  const u = (await store.list('_users')).map(x => x.data).find(x => x && !x.disabled && nomCle(x.name) === nomCle(NDR.SIGNATAIRE));
  if (!isEmail(u?.email)) { log.warn?.('[récap Romain] adresse introuvable : rien envoyé'); return null; }
  const r = await rassembler({ store, parEmail, telFr }), nombres = { devis: r.devis.length, anciens: r.anciens.length };
  if (!r.devis.length || !r.anciens.length) { log.warn?.('[récap Romain] données incomplètes : rien envoyé'); return null; }
  await store.set(CLE, { at: new Date().toISOString(), nombres }); /* noté AVANT : jamais envoyé deux fois */
  const m = message(r, { prenom: u.prenom || 'Romain', euros, siteUrl });
  let res;
  try {
    const x = await brevo.sendEmail({ equipe: true, to: u.email, name: u.name, subject: OBJET, html: cadre(m.html), text: m.text, tags: ['recap-romain'] });
    res = x?.messageId ? { envoye: true, a: u.email, messageId: x.messageId } : { envoye: false, raison: x?.error || x?.skipped || (x?.retenu ? 'retenu' : 'mode test') };
  } catch (e) { res = { envoye: false, raison: e.message }; }
  await store.set(CLE, { at: new Date().toISOString(), nombres, ...res });
  return res;
}

module.exports = { envoyer, rassembler, message, CLE, OBJET };
