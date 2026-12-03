'use strict';
/* Demande d'ouverture de compte client (Jean-Luc, 2026-12-02) — CRM › Plateaux repas › « Ouvertures de compte ».
   Le commercial pré-remplit l'entreprise, le responsable, son téléphone, son e-mail et le site internet, puis envoie
   une lettre par e-mail avec un lien vers le formulaire en ligne (/compte-client/:token). L'entreprise complète les
   mentions obligatoires (SIRET, TVA, facturation, comptabilité…), choisit son montant de commandes, signe à l'écran :
   la réponse revient dans le CRM, où l'équipe ouvre le compte à réception du chèque de caution.
   Règle de caution : un chèque NON encaissé, conservé par Magnolia, d'au moins 1 000 € ; son montant = le plafond
   de commandes en cours (1 500 € de caution = 1 500 € de commandes, 3 000 € = 3 000 € par mois). */
const { esc, euros } = require('./util');

const CAUTION_MIN_CENTS = 100000, CAUTION_MAX_CENTS = 5000000, DELAI_JOURS = 30, INDEMNITE_EUROS = 40;
const MONTANTS = [100000, 150000, 2000_00, 2500_00, 3000_00, 4000_00, 5000_00];
const FORMES = ['SAS', 'SASU', 'SARL', 'EURL', 'SA', 'SNC', 'SCI', 'Entreprise individuelle / micro-entreprise', 'Profession libérale', 'Association', 'Administration / collectivité', 'Établissement public', 'Autre'];
const REGLEMENTS = ['Virement bancaire', 'Chèque'];

const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());
const net = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const chiffres = s => String(s || '').replace(/\D/g, '');
/* SIRET : 14 chiffres, clé de Luhn (La Poste : somme des chiffres multiple de 5) */
function siretValide(s) {
  const d = chiffres(s);
  if (d.length !== 14) return false;
  if (d.startsWith('356000000')) return d.split('').reduce((t, c) => t + +c, 0) % 5 === 0;
  let t = 0;
  for (let i = 0; i < 14; i++) { let v = +d[13 - i]; if (i % 2) { v *= 2; if (v > 9) v -= 9; } t += v; }
  return t % 10 === 0;
}
const siretJoli = s => chiffres(s).replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, '$1 $2 $3 $4');
const montantFr = c => euros(c, { decimales: false });

/* ce que le commercial pré-remplit */
function nettoyerEnvoi(b = {}) {
  const p = Math.round(+b.plafondCents || 0);
  return {
    entreprise: net(b.entreprise, 120), responsable: net(b.responsable, 120), tel: net(b.tel, 30),
    email: String(b.email || '').trim().toLowerCase().slice(0, 160), site: net(b.site, 160),
    plafondCents: p >= CAUTION_MIN_CENTS ? Math.min(p, CAUTION_MAX_CENTS) : CAUTION_MIN_CENTS,
  };
}

/* la lettre (modifiable avant l'envoi) ; {prenom} {entreprise} {montant} remplacés à l'envoi */
const LETTRE_DEFAUT = `Bonjour {prenom},

Vous souhaitez ouvrir un compte client chez Magnolia Traiteur pour {entreprise} : vos plateaux repas seront livrés sans paiement à la commande, et réglés sur facture à ${DELAI_JOURS} jours.

Pour l'ouvrir, il suffit de remplir notre formulaire en ligne (environ 5 minutes) avec le bouton ci-dessous. Nous avons déjà indiqué ce que nous connaissons : vérifiez-le, complétez le reste (SIRET, adresse de facturation, contact comptabilité…) et signez en bas de la page.

Le compte est garanti, à votre choix, de l'une de ces deux façons :
- un mandat de prélèvement SEPA, signé en ligne juste après le formulaire : vos factures sont prélevées automatiquement à leur échéance, et aucun chèque n'est demandé ;
- ou un chèque de caution à l'ordre de Magnolia Traiteur, déposé à notre service comptabilité, que nous n'encaissons pas : nous le conservons et vous le rendons à la fermeture du compte.

Le montant du compte fixe le montant de commandes que vous pouvez avoir en cours (1 000 € au minimum ; avec la caution, le chèque est du même montant). Pour vous, nous avons prévu {montant} : vous pourrez le changer dans le formulaire.

Votre compte est ouvert dès réception du formulaire signé et, selon votre choix, du mandat SEPA signé ou du chèque de caution.

Je reste à votre disposition pour toute question.

Bien cordialement,`;

function lettreTexte(texte, d = {}) {
  const prenom = String(d.responsable || '').trim().split(/\s+/)[0] || '';
  return String(texte || LETTRE_DEFAUT)
    .replace(/Bonjour \{prenom\},/g, prenom ? `Bonjour ${prenom},` : 'Bonjour,')
    .replace(/\{prenom\}/g, prenom).replace(/\{entreprise\}/g, d.entreprise || 'votre entreprise')
    .replace(/\{montant\}/g, montantFr(d.plafondCents || CAUTION_MIN_CENTS));
}

function coordMagnolia(R = {}, siteUrl = '') {
  const E = R.entreprise || {};
  const nomM = E.raisonSociale || 'Magnolia Traiteur';
  const abs = u => !u ? '' : /^https?:/i.test(u) ? u : String(siteUrl || '').replace(/\/$/, '') + (u.startsWith('/') ? u : '/' + u);
  return {
    E, nomM, logo: abs(E.logo && !/\.svg(\?|$)/i.test(E.logo) ? E.logo : '/brand/monogramme-email.png'),
    tel: E.telephone || R.telephone || '', mail: E.email || R.email || '', adr: E.adresse || R.adresse || '',
    site: String(E.site ?? 'magnoliatraiteur.fr').replace(/^https?:\/\//i, '').replace(/\/$/, ''),
  };
}

/* l'e-mail : lettre à en-tête + gros bouton vers le formulaire */
function emailHtml({ texte = '', d = {}, R = {}, lien = '', expediteur = '', siteUrl = '', maintenant = new Date(), objet = 'ouverture d’un compte client', bouton = '📝 Remplir et signer la demande d’ouverture de compte', encadre = '', lettre = lettreTexte }) {
  const M = coordMagnolia(R, siteUrl);
  const www = /^www\./.test(M.site) ? M.site : 'www.' + M.site;
  const date = maintenant.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  const villeM = (String(M.adr).match(/\d{5}\s+([^,]+)$/) || [])[1] || 'Villebon-sur-Yvette';
  const corps = lettre(texte, d).trim().split(/\n{2,}/).map(p => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const dest = [d.entreprise, d.responsable ? 'À l’attention de ' + d.responsable : ''].filter(Boolean);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#efe9dc;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;color:#22312a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#fffdf8;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.08)">
<tr><td style="padding:26px 34px 16px;border-bottom:3px solid #b08a4f">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
  <td valign="middle" width="70"><img src="${esc(M.logo)}" alt="${esc(M.nomM)}" width="58" style="display:block;max-width:58px;height:auto"></td>
  <td valign="middle"><div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#1d3b2f;letter-spacing:.5px">${esc(M.nomM)}</div><div style="font-size:11px;letter-spacing:2.5px;text-transform:uppercase;color:#b08a4f;margin-top:2px">Traiteur · Événements</div></td>
  <td valign="middle" align="right" style="font-size:12px;line-height:1.55;color:#55605a">${[M.adr && esc(M.adr), M.tel && esc(M.tel), M.mail && `<a href="mailto:${esc(M.mail)}" style="color:#55605a">${esc(M.mail)}</a>`, M.site && `<a href="https://${esc(www)}" style="color:#1d3b2f;font-weight:600">${esc(www)}</a>`].filter(Boolean).join('<br>')}</td>
  </tr></table></td></tr>
<tr><td style="padding:22px 34px 6px;font-size:13px;color:#55605a"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top" style="line-height:1.5">${dest.map((x, i) => i ? esc(x) : `<b style="color:#22312a">${esc(x)}</b>`).join('<br>')}</td><td valign="top" align="right">${esc(villeM)}, le ${esc(date)}</td></tr></table></td></tr>
<tr><td style="padding:10px 34px 0;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;color:#b08a4f;font-weight:600">Objet : ${esc(objet)}</td></tr>
<tr><td style="padding:14px 34px 8px;font-size:15px;line-height:1.6">${corps}
<p style="margin:18px 0 0"><b>${esc(expediteur || M.nomM)}</b><br><span style="color:#55605a">${esc(M.nomM)}${M.tel ? ' · ' + esc(M.tel) : ''}</span></p></td></tr>
<tr><td style="padding:18px 34px 8px" align="center"><a href="${esc(lien || '#')}" style="background:#1d3b2f;color:#fff;padding:15px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:16px">${esc(bouton)}</a></td></tr>
<tr><td style="padding:12px 34px 26px"><div style="border:1px dashed #b08a4f;border-radius:6px;padding:10px 14px;font-size:13px;color:#55605a;background:#fbf6ea;line-height:1.55">${encadre || '<b style="color:#22312a">À préparer :</b> le SIRET de votre entreprise, votre n° de TVA intracommunautaire, l’adresse de facturation et l’e-mail de votre service comptabilité. Si vous choisissez le prélèvement SEPA : l’IBAN et le BIC du compte à prélever.<br><b style="color:#22312a">À nous faire parvenir ensuite :</b> un extrait Kbis de moins de 3 mois et, si vous choisissez la caution, le chèque de caution (non encaissé).'}</div></td></tr>
</table>
<p style="font-size:11px;color:#8a8d85;margin:14px 0 0">${esc(M.nomM)}${M.adr ? ' · ' + esc(M.adr) : ''}</p>
</td></tr></table></body></html>`;
}

/* les conditions du compte, affichées sur le formulaire et acceptées à la signature */
function conditions(R = {}) {
  const nomM = (R.entreprise || {}).raisonSociale || 'Magnolia Traiteur';
  return [
    ['Qui peut ouvrir un compte', `Le compte est réservé aux entreprises, associations et administrations immatriculées (n° SIRET). ${nomM} reste libre d’accepter ou de refuser l’ouverture.`],
    ['La garantie du compte', `Le compte est garanti, au choix de l’entreprise, soit par un mandat de prélèvement SEPA signé au profit de ${nomM} (les factures sont alors prélevées à leur échéance), soit par un chèque de caution à l’ordre de ${nomM}, d’au moins ${montantFr(CAUTION_MIN_CENTS)}, déposé à son service comptabilité. Ce chèque n’est pas encaissé : il est conservé par ${nomM} pendant toute la durée du compte et rendu à sa fermeture, une fois toutes les factures réglées.`],
    ['Le montant de commandes autorisé', `Le montant des commandes livrées et pas encore réglées ne peut pas dépasser le montant du compte choisi dans ce formulaire (au moins ${montantFr(CAUTION_MIN_CENTS)}). Avec la caution, il est égal au montant du chèque : ${montantFr(100000)} de caution permettent ${montantFr(100000)} de commandes, ${montantFr(300000)} permettent ${montantFr(300000)} ; pour l’augmenter, il suffit de remplacer le chèque. Avec le prélèvement SEPA, il peut être revu sur simple demande.`],
    ['Factures et délai de paiement', `Chaque commande est facturée. Les factures sont payables à ${DELAI_JOURS} jours à compter de leur date d’émission, par prélèvement SEPA à l’échéance pour les entreprises ayant signé un mandat, sinon par virement ou par chèque, sans escompte en cas de paiement anticipé.`],
    ['Retard de paiement', `Tout retard entraîne, de plein droit et sans rappel, des pénalités au taux de trois fois le taux d’intérêt légal, ainsi qu’une indemnité forfaitaire pour frais de recouvrement de ${INDEMNITE_EUROS} € par facture (articles L441-10 et D441-5 du Code de commerce), sans préjudice d’une indemnisation complémentaire si les frais réels sont supérieurs.`],
    ['Blocage du compte', `Dès qu’une facture est en retard ou que le montant autorisé est atteint, les nouvelles commandes sont payables à la commande jusqu’au règlement. Si une facture reste impayée 8 jours après une mise en demeure restée sans effet, ${nomM} peut encaisser le chèque de caution à hauteur des sommes dues. Un prélèvement rejeté bloque aussi le compte jusqu’au règlement.`],
    ['Commandes', `Les commandes de plateaux repas se passent la veille avant 14 h. Les conditions générales de vente de ${nomM}, consultables sur son site internet, s’appliquent à toutes les commandes.`],
    ['Durée et fermeture', `Le compte est ouvert sans limite de durée. Chacun peut le fermer à tout moment par écrit ; ${nomM} rend alors le chèque de caution (s’il y en a un) une fois toutes les factures réglées. La révocation du mandat SEPA, sans autre garantie, ferme le compte. Tout changement (adresse, dirigeant, contact comptabilité) doit nous être signalé.`],
    ['Vos données', `Les informations de ce formulaire servent uniquement à gérer votre compte et vos factures. Vous pouvez y accéder ou les faire corriger en écrivant à ${nomM}.`],
  ];
}

/* les cases du formulaire (mentions obligatoires d'une ouverture de compte professionnel) */
const SECTIONS = [
  ['entreprise', '🏢 Votre entreprise', [
    { k: 'raisonSociale', l: 'Raison sociale', req: 1 },
    { k: 'enseigne', l: 'Nom commercial (s’il est différent)' },
    { k: 'forme', l: 'Forme juridique', req: 1, options: FORMES },
    { k: 'siret', l: 'N° SIRET (14 chiffres)', req: 1, mode: 'numeric', ph: '123 456 789 00012' },
    { k: 'ape', l: 'Code APE / NAF', ph: 'ex. 7022Z' },
    { k: 'tva', l: 'N° de TVA intracommunautaire', ph: 'FR12345678901', aide: 'Si votre entreprise est assujettie à la TVA.' },
    { k: 'siteWeb', l: 'Site internet' },
    { k: 'standard', l: 'Téléphone de l’entreprise', mode: 'tel' },
    { k: 'siegeAdresse', l: 'Adresse du siège social', req: 1, large: 1 },
    { k: 'siegeCp', l: 'Code postal', req: 1, mode: 'numeric' },
    { k: 'siegeVille', l: 'Ville', req: 1 },
  ]],
  ['responsable', '👤 Responsable du compte', [
    { k: 'responsable', l: 'Prénom et nom', req: 1 },
    { k: 'fonction', l: 'Fonction', req: 1, ph: 'ex. office manager' },
    { k: 'tel', l: 'Téléphone portable', req: 1, mode: 'tel' },
    { k: 'email', l: 'E-mail', req: 1, mode: 'email' },
  ]],
  ['facturation', '🧾 Facturation et comptabilité', [
    { k: 'factIdentique', l: 'L’adresse de facturation est celle du siège', type: 'check' },
    { k: 'factAdresse', l: 'Adresse de facturation', large: 1, fact: 1 },
    { k: 'factCp', l: 'Code postal', mode: 'numeric', fact: 1 },
    { k: 'factVille', l: 'Ville', fact: 1 },
    { k: 'emailFactures', l: 'E-mail où envoyer les factures', req: 1, mode: 'email' },
    { k: 'comptaNom', l: 'Contact au service comptabilité', req: 1 },
    { k: 'comptaTel', l: 'Téléphone de la comptabilité', mode: 'tel' },
    { k: 'comptaEmail', l: 'E-mail de la comptabilité', req: 1, mode: 'email' },
    { k: 'reglement', l: 'Mode de règlement', req: 1, options: REGLEMENTS },
    { k: 'bonCommande', l: 'Un n° de bon de commande doit-il figurer sur nos factures ?', options: ['Non', 'Oui'] },
  ]],
  ['livraison', '🚚 Livraison habituelle', [
    { k: 'livAdresse', l: 'Adresse de livraison (si différente du siège)', large: 1 },
    { k: 'livCp', l: 'Code postal', mode: 'numeric' },
    { k: 'livVille', l: 'Ville' },
    { k: 'livAcces', l: 'Accès (étage, code, accueil, consignes)', large: 1 },
  ]],
];
const SIGNATURE = [
  { k: 'signNom', l: 'Nom du signataire', req: 1 },
  { k: 'signQualite', l: 'Qualité (fonction)', req: 1, ph: 'ex. gérant, directrice administrative' },
];

/* contrôle de la réponse du client */
function lireReponse(b = {}, { sepa = false } = {}) {
  const r = {}, erreurs = [];
  for (const [, , champs] of SECTIONS) for (const c of [...champs]) r[c.k] = c.type === 'check' ? !!b[c.k] : net(b[c.k], c.large ? 300 : 160);
  for (const c of SIGNATURE) r[c.k] = net(b[c.k], 120);
  r.email = r.email.toLowerCase(); r.emailFactures = r.emailFactures.toLowerCase(); r.comptaEmail = r.comptaEmail.toLowerCase();
  for (const [, , champs] of SECTIONS) for (const c of champs) {
    if (c.req && !r[c.k]) erreurs.push(c.l);
    if (c.options && r[c.k] && !c.options.includes(r[c.k])) r[c.k] = '';
  }
  for (const c of SIGNATURE) if (!r[c.k]) erreurs.push(c.l);
  if (!r.factIdentique && (!r.factAdresse || !r.factCp || !r.factVille)) erreurs.push('Adresse de facturation');
  if (erreurs.length) return { erreur: 'À compléter : ' + erreurs.join(', ') + '.' };
  if (!siretValide(r.siret)) return { erreur: 'Le n° SIRET n’est pas valide : il compte 14 chiffres (vérifiez-le sur votre Kbis ou sur annuaire-entreprises.data.gouv.fr).' };
  r.siret = chiffres(r.siret);
  r.tva = r.tva.replace(/\s/g, '').toUpperCase();
  if (r.tva && !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(r.tva)) return { erreur: 'Le n° de TVA intracommunautaire n’est pas valide (ex. FR12345678901).' };
  for (const k of ['email', 'emailFactures', 'comptaEmail']) if (!isEmail(r[k])) return { erreur: 'Une adresse e-mail n’est pas valide : vérifiez-la.' };
  if (!/^\d{5}$/.test(r.siegeCp)) return { erreur: 'Le code postal du siège doit compter 5 chiffres.' };
  const p = b.plafond === 'autre' ? Math.round(parseFloat(String(b.plafondAutre || '').replace(/\s|€/g, '').replace(',', '.')) * 100) : +b.plafond;
  r.garantie = sepa && b.garantie === 'sepa' ? 'sepa' : 'caution';
  if (!(p >= CAUTION_MIN_CENTS)) return { erreur: `Le montant du compte est d’au moins ${montantFr(CAUTION_MIN_CENTS)}.` };
  if (p > CAUTION_MAX_CENTS) return { erreur: `Au-delà de ${montantFr(CAUTION_MAX_CENTS)}, appelez-nous : nous verrons ensemble.` };
  r.plafondCents = Math.round(p / 100) * 100;
  if (!b.accepte) return { erreur: 'Cochez la case d’acceptation des conditions du compte.' };
  if (!b.habilite) return { erreur: 'Cochez la case qui certifie que vous pouvez engager l’entreprise.' };
  const sig = String(b.signature || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length < 1500) return { erreur: 'Signez dans le cadre prévu (avec le doigt ou la souris).' };
  if (sig.length > 400000) return { erreur: 'La signature est trop lourde : effacez-la et signez à nouveau.' };
  r.signature = sig; r.accepte = true; r.habilite = true;
  return { reponse: r };
}

const STATUTS = { envoyee: 'Envoyée, en attente', remplie: 'Remplie et signée : à valider', ouvert: 'Compte ouvert', refusee: 'Refusée' };

/* page en ligne : le formulaire, ou le document signé (lecture seule) */
function pageHtml({ d = {}, R = {}, token = '', siteUrl = '', equipe = false }) {
  const M = coordMagnolia(R, siteUrl), r = d.reponse || null, lecture = !!r;
  const val = k => r ? r[k] : ({ raisonSociale: d.entreprise, responsable: d.responsable, tel: d.tel, email: d.email, siteWeb: d.site, signNom: d.responsable })[k] || '';
  const champ = c => {
    const v = val(c.k), id = 'f-' + c.k;
    if (lecture) return c.type === 'check' ? '' : `<div class="f${c.large ? ' l' : ''}${c.fact ? ' fact' : ''}"><span>${esc(c.l)}</span><b>${c.k === 'siret' ? esc(siretJoli(v)) : esc(v) || '—'}</b></div>`;
    if (c.type === 'check') return `<label class="ck l"><input type="checkbox" name="${c.k}" id="${id}" checked> ${esc(c.l)}</label>`;
    const lab = `<label for="${id}">${esc(c.l)}${c.req ? ' <i>*</i>' : ''}</label>`;
    if (c.options) return `<div class="f${c.large ? ' l' : ''}">${lab}<select name="${c.k}" id="${id}"${c.req ? ' required' : ''}><option value="">Choisir…</option>${c.options.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
    return `<div class="f${c.large ? ' l' : ''}${c.fact ? ' fact' : ''}">${lab}<input name="${c.k}" id="${id}" value="${esc(v)}"${c.req ? ' required' : ''}${c.mode === 'email' ? ' type="email"' : c.mode === 'tel' ? ' type="tel" inputmode="tel"' : c.mode === 'numeric' ? ' inputmode="numeric"' : ''}${c.ph ? ` placeholder="${esc(c.ph)}"` : ''}${c.k === 'siret' ? ' maxlength="20"' : ''}>${c.aide ? `<small>${esc(c.aide)}</small>` : ''}</div>`;
  };
  const sec = ([k, titre, champs]) => {
    if (lecture && k === 'facturation' && r.factIdentique) champs = champs.filter(c => !c.fact).concat([{ k: '_fi', l: 'Adresse de facturation', large: 1 }]);
    if (lecture && k === 'livraison' && !champs.some(c => r[c.k])) return '';
    return `<section class="c"><h2>${titre}</h2><div class="g">${champs.map(c => c.k === '_fi' ? `<div class="f l"><span>Adresse de facturation</span><b>Celle du siège</b></div>` : champ(c)).join('')}</div></section>`;
  };
  const choixP = d.plafondCents || CAUTION_MIN_CENTS, autreP = !MONTANTS.includes(choixP);
  /* deux garanties (Jean-Luc, 2026-12-03) : mandat SEPA (si Magnolia a son identifiant créancier) ou chèque de caution */
  const sepaOk = !!String((R.entreprise || {}).ics || '').trim(), sepaR = lecture && r.garantie === 'sepa';
  const garantie = lecture ? '' : sepaOk ? `<h3 class="h3">1. Comment garantir votre compte ?</h3><div class="ga">
      <label class="gc"><input type="radio" name="garantie" value="sepa" checked><span><b>🏦 Prélèvement SEPA</b><small>Vos factures sont prélevées à leur échéance. Pas de chèque. Le mandat se signe en ligne juste après ce formulaire (préparez votre RIB).</small></span></label>
      <label class="gc"><input type="radio" name="garantie" value="caution"><span><b>🧾 Chèque de caution</b><small>Un chèque du montant du compte, déposé à notre service comptabilité. Il n’est pas encaissé et vous est rendu à la fermeture du compte.</small></span></label></div><h3 class="h3">2. Le montant du compte</h3>` : '';
  const caution = lecture
    ? `<section class="c gold"><h2>💳 Montant du compte et garantie</h2><p class="big">${montantFr(r.plafondCents)}</p><p>de commandes en cours au maximum, ${sepaR ? `garanties par un <b>mandat de prélèvement SEPA</b> au profit de ${esc(M.nomM)} (factures prélevées à leur échéance).` : `garanties par un chèque de caution de <b>${montantFr(r.plafondCents)}</b> à l’ordre de ${esc(M.nomM)}, non encaissé.`}</p></section>`
    : `<section class="c gold"><h2>💳 Garantie et montant du compte</h2>${garantie}<p>Choisissez le montant de commandes que vous souhaitez pouvoir avoir en cours.${sepaOk ? ' Avec la caution, <b>le chèque est du même montant</b>.' : ' <b>Le chèque de caution est du même montant</b> : il n’est pas encaissé, nous le conservons et vous le rendons à la fermeture du compte.'}</p>
      <div class="mt">${MONTANTS.map(m => `<label class="mo"><input type="radio" name="plafond" value="${m}"${!autreP && m === choixP ? ' checked' : ''}><span><b>${montantFr(m)}</b><small${sepaOk ? ' data-cau' : ''}>caution ${montantFr(m)}</small></span></label>`).join('')}<label class="mo"><input type="radio" name="plafond" value="autre"${autreP ? ' checked' : ''}><span><b>Autre</b><small>au moins ${montantFr(CAUTION_MIN_CENTS)}</small></span></label></div>
      <div class="f" id="autreW"${autreP ? '' : ' hidden'}><label for="f-autre">Autre montant (€)</label><input id="f-autre" name="plafondAutre" inputmode="decimal" value="${autreP ? Math.round(choixP / 100) : ''}"></div>
      <p class="ex" id="exP"></p></section>`;
  const conds = `<section class="c"><h2>📜 Conditions du compte</h2><ol class="cd">${conditions(R).map(([t, x]) => `<li><b>${esc(t)}.</b> ${esc(x)}</li>`).join('')}</ol></section>`;
  const signe = lecture
    ? `<section class="c"><h2>✍️ Signature</h2><div class="g"><div class="f"><span>Signataire</span><b>${esc(r.signNom)}</b></div><div class="f"><span>Qualité</span><b>${esc(r.signQualite)}</b></div></div>
      <p class="ok">☑ « J’ai lu et j’accepte les conditions du compte » · ☑ « Je certifie être habilité(e) à engager l’entreprise »</p>
      <p>Signé en ligne le ${esc(new Date(d.rempliLe || Date.now()).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' }))}${equipe && d.rempliIp ? ` <small class="mu">(adresse IP ${esc(d.rempliIp)})</small>` : ''}</p>
      <img class="sig" src="${esc(r.signature)}" alt="Signature"></section>`
    : `<section class="c"><h2>✍️ Signature</h2><div class="g">${SIGNATURE.map(champ).join('')}</div>
      <label class="ck"><input type="checkbox" name="accepte" required> J’ai lu et j’accepte les conditions du compte ci-dessus, ainsi que les conditions générales de vente de ${esc(M.nomM)}.</label>
      <label class="ck"><input type="checkbox" name="habilite" required> Je certifie être habilité(e) à engager l’entreprise et que les informations données sont exactes.</label>
      <p class="mu">Signez dans le cadre, avec le doigt ou la souris :</p>
      <div class="pad"><canvas id="pad" width="600" height="190" aria-label="Cadre de signature"></canvas><button type="button" id="padX" class="lnk">Effacer</button></div></section>
      <p id="err" class="err" role="alert" hidden></p>
      <button type="submit" class="bt" id="go">✍️ Signer et envoyer ma demande</button>
      <p class="mu c2" id="apresEnvoi">Après l’envoi, faites-nous parvenir le chèque de caution et un extrait Kbis de moins de 3 mois${M.adr ? ` : ${esc(M.nomM)}, ${esc(M.adr)}` : ''}.</p>`;
  const mandatLien = d.mandat?.token ? '/mandat-sepa/' + d.mandat.token : '';
  const etapeSepa = !sepaR ? '' : d.mandat?.signe ? `<p>✅ <b>Mandat de prélèvement SEPA signé</b>${d.mandat.rum ? ` (référence ${esc(d.mandat.rum)})` : ''}.</p>` : mandatLien ? `<p><b>Dernière étape : signez le mandat de prélèvement SEPA</b> (2 minutes, préparez votre RIB).</p><p><a class="bt" style="text-align:center;text-decoration:none" href="${esc(mandatLien)}">🏦 Signer le mandat de prélèvement</a></p>` : '';
  const apres = lecture ? `<section class="c ${d.statut === 'ouvert' ? 'okc' : 'gold'}">${d.statut === 'ouvert' ? `<h2>✅ Compte ouvert</h2><p>Le compte est ouvert depuis le ${esc(new Date(d.ouverture?.at || Date.now()).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' }))}, pour ${montantFr(d.ouverture?.plafondCents || d.ouverture?.cautionCents || r.plafondCents)} de commandes.</p>` : d.statut === 'refusee' ? '<h2>Demande non retenue</h2>' : sepaR ? `<h2>📬 Et maintenant ?</h2><p>Votre demande est bien arrivée chez ${esc(M.nomM)}.</p>${etapeSepa}<p>Envoyez-nous aussi un <b>extrait Kbis de moins de 3 mois</b> (par e-mail${M.mail ? ` à ${esc(M.mail)}` : ''}). Votre compte est ouvert dès que tout est reçu : nous vous prévenons par e-mail.</p>` : `<h2>📬 Et maintenant ?</h2><p>Votre demande est bien arrivée chez ${esc(M.nomM)}. Déposez ou envoyez à notre service comptabilité le <b>chèque de caution de ${montantFr(r.plafondCents)}</b> à l’ordre de ${esc(M.nomM)} (il ne sera pas encaissé) et un <b>extrait Kbis de moins de 3 mois</b>${M.adr ? `, à l’adresse : ${esc(M.adr)}` : ''}. Votre compte est ouvert dès réception : nous vous prévenons par e-mail.</p>`}</section>` : '';
  const titre = lecture ? 'Demande d’ouverture de compte signée' : 'Demande d’ouverture de compte client';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(titre)} · ${esc(M.nomM)}</title>
<style>
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#f4eee2;font-family:Jost,Poppins,-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#22312a;font-size:16px}
main{max-width:860px;margin:0 auto;padding:18px 14px 60px}
.hd{background:#1d3b2f;color:#fff;border-radius:16px;padding:22px 24px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.hd img{width:54px;height:54px;border-radius:50%;background:#fff;padding:4px}.hd h1{font-family:Georgia,serif;font-weight:400;font-size:26px;margin:0}.hd p{margin:4px 0 0;color:#e8d6a8;font-size:14px}
.intro{margin:14px 4px 0;line-height:1.55}
.c{background:#fff;border:1px solid #e6dcc6;border-radius:14px;padding:18px 20px;margin-top:14px}
.c h2{font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:#8a6a2f;margin:0 0 12px}
.gold{background:#fffaf0;border-color:#e2c98f}.okc{background:#eef6f0;border-color:#a9cdb4}
.g{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px}.f{display:flex;flex-direction:column;gap:5px;min-width:0}.f.l{grid-column:1/-1}
.f label,.f span{font-size:13.5px;font-weight:600;color:#3d4a43}.f i{color:#b3402f;font-style:normal}.f small{color:#7a7f78;font-size:12.5px}
.f b{font-weight:500;background:#f8f4ea;border-radius:8px;padding:9px 11px;min-height:40px;word-break:break-word}
input,select{font:inherit;font-size:16px;padding:11px 12px;border:1.5px solid #cdbf9f;border-radius:10px;background:#fffdf8;color:#22312a;width:100%}
input:focus,select:focus{outline:none;border-color:#1d3b2f;box-shadow:0 0 0 3px rgba(29,59,47,.15)}
.ck{display:flex;gap:10px;align-items:flex-start;margin:12px 0 0;line-height:1.45;font-size:15px}.ck input{width:22px;height:22px;flex:0 0 22px;margin-top:1px;accent-color:#1d3b2f}
.mt{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.mo{position:relative;cursor:pointer}.mo input{position:absolute;opacity:0}
.mo span{display:flex;flex-direction:column;align-items:center;border:1.5px solid #d8c9a6;border-radius:12px;padding:11px 6px;background:#fff;text-align:center}.mo b{font-size:17px;color:#1d3b2f}.mo small{font-size:12px;color:#7a6a4f}
.mo input:checked+span{background:#1d3b2f;border-color:#1d3b2f}.mo input:checked+span b,.mo input:checked+span small{color:#fff}.mo input:focus-visible+span{box-shadow:0 0 0 3px rgba(176,138,79,.5)}
.ex{margin:6px 0 0;color:#5d5444}.h3{font-size:15px;margin:4px 0 10px;color:#1d3b2f}.ga{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 16px}.gc{position:relative;cursor:pointer}.gc input{position:absolute;opacity:0}.gc span{display:flex;flex-direction:column;gap:4px;height:100%;border:1.5px solid #d8c9a6;border-radius:12px;padding:12px 14px;background:#fff}.gc b{font-size:16px;color:#1d3b2f}.gc small{font-size:13px;color:#5d5444;line-height:1.4}.gc input:checked+span{border-color:#1d3b2f;box-shadow:0 0 0 2px #1d3b2f;background:#f3f8f4}.gc input:focus-visible+span{box-shadow:0 0 0 3px rgba(176,138,79,.5)}.big{font-size:30px;font-weight:700;color:#1d3b2f;margin:0}
.cd{margin:0;padding-left:20px;line-height:1.55;font-size:14.5px}.cd li{margin:0 0 8px}
.pad{position:relative;border:1.5px dashed #b08a4f;border-radius:12px;background:#fff;touch-action:none}.pad canvas{display:block;width:100%;height:190px;border-radius:12px;cursor:crosshair}
.lnk{position:absolute;right:8px;top:8px;background:#fff;border:1px solid #d8c9a6;border-radius:8px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}
.bt{display:block;width:100%;margin-top:16px;background:#1d3b2f;color:#fff;border:0;border-radius:14px;padding:17px;font:inherit;font-size:18px;font-weight:700;cursor:pointer}.bt:disabled{opacity:.6}
.err{background:#fdecea;border:1px solid #e8b4ae;color:#8a1f17;border-radius:10px;padding:12px 14px;margin:14px 0 0;font-weight:600}
.mu{color:#6d736c;font-size:14px}.c2{text-align:center;margin-top:10px}.ok{color:#1d5b34;font-weight:600}.sig{max-width:320px;width:100%;border-bottom:1px solid #cdbf9f;display:block;margin-top:6px}
.pr{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}.pr button{font:inherit;border:1.5px solid #1d3b2f;background:#fff;color:#1d3b2f;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:600}
@media (max-width:640px){.g{grid-template-columns:1fr}.ga{grid-template-columns:1fr}.mt{grid-template-columns:repeat(2,1fr)}.hd h1{font-size:22px}.c{padding:16px 14px}}
@media print{body{background:#fff}.pr,.c2{display:none}.c{break-inside:avoid;border-color:#ccc}.hd{background:#fff;color:#1d3b2f;border:2px solid #1d3b2f}.hd p{color:#8a6a2f}}
</style></head><body><main>
<header class="hd"><img src="${esc(M.logo)}" alt=""><div><h1>${esc(titre)}</h1><p>${esc(M.nomM)} · plateaux repas livrés, réglés sur facture à ${DELAI_JOURS} jours</p></div></header>
${lecture ? `<div class="pr"><button type="button" onclick="window.print()">🖨 Imprimer / PDF</button></div>` : `<p class="intro">Bonjour${d.responsable ? ' ' + esc(String(d.responsable).split(/\s+/)[0]) : ''}, merci de compléter ce formulaire pour ouvrir le compte de <b>${esc(d.entreprise || 'votre entreprise')}</b>. Les cases marquées d’une <b style="color:#b3402f">*</b> sont obligatoires. Comptez environ 5 minutes.</p>`}
${lecture ? apres : ''}
<form id="fm" novalidate>
${SECTIONS.map(sec).join('')}
${caution}
${conds}
${signe}
</form>
<p class="mu c2" style="margin-top:22px">${esc(M.nomM)}${M.adr ? ' · ' + esc(M.adr) : ''}${M.tel ? ' · ' + esc(M.tel) : ''}${M.mail ? ' · ' + esc(M.mail) : ''}</p>
</main>
${lecture ? '' : `<script>
(function(){
var fm=document.getElementById('fm'),err=document.getElementById('err'),go=document.getElementById('go');
var eur=function(c){return Math.round(c/100).toLocaleString('fr-FR')+' €';};
/* montant choisi : exemple en clair */
var autreW=document.getElementById('autreW'),fa=document.getElementById('f-autre'),ex=document.getElementById('exP');
function montant(){var r=fm.querySelector('input[name=plafond]:checked');if(!r)return 0;if(r.value==='autre'){autreW.hidden=false;var v=parseFloat(String(fa.value).replace(/\\s|€/g,'').replace(',','.'));return isNaN(v)?0:Math.round(v*100);}autreW.hidden=true;return +r.value;}
function sepa(){var g=fm.querySelector('input[name=garantie]:checked');return !!(g&&g.value==='sepa');}
var apE=document.getElementById('apresEnvoi'),apC=apE?apE.innerHTML:'';
function majEx(){var m=montant(),s=sepa();[].forEach.call(fm.querySelectorAll('[data-cau]'),function(x){x.hidden=s;});if(apE)apE.innerHTML=s?'Après l’envoi, vous signez le mandat de prélèvement SEPA (préparez votre RIB), puis vous nous envoyez un extrait Kbis de moins de 3 mois.':apC;ex.innerHTML=m>=${CAUTION_MIN_CENTS}?'Vous pourrez avoir jusqu’à <b>'+eur(m)+'</b> de commandes en cours, '+(s?'avec vos factures prélevées à leur échéance (pas de chèque).':'avec un chèque de caution de <b>'+eur(m)+'</b> (non encaissé).'):'Le montant est d’au moins ${montantFr(CAUTION_MIN_CENTS).replace(/'/g, '')}.';}
fm.addEventListener('change',majEx);fa.addEventListener('input',majEx);majEx();
/* adresse de facturation = siège */
var fi=document.getElementById('f-factIdentique');function majFact(){document.querySelectorAll('.fact').forEach(function(x){x.hidden=fi.checked;});}fi.addEventListener('change',majFact);majFact();
/* signature */
var cv=document.getElementById('pad'),cx=cv.getContext('2d'),trace=0,dessine=false,last=null;
function taille(){var r=cv.getBoundingClientRect(),k=window.devicePixelRatio||1;var img=trace?cv.toDataURL():null;cv.width=r.width*k;cv.height=r.height*k;cx.setTransform(k,0,0,k,0,0);cx.lineWidth=2.4;cx.lineCap='round';cx.lineJoin='round';cx.strokeStyle='#14233a';if(img){var i=new Image();i.onload=function(){cx.drawImage(i,0,0,r.width,r.height);};i.src=img;}}
taille();window.addEventListener('resize',taille);
function pt(e){var r=cv.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
cv.addEventListener('pointerdown',function(e){dessine=true;last=pt(e);cv.setPointerCapture(e.pointerId);e.preventDefault();});
cv.addEventListener('pointermove',function(e){if(!dessine)return;var p=pt(e);cx.beginPath();cx.moveTo(last.x,last.y);cx.lineTo(p.x,p.y);cx.stroke();trace+=Math.abs(p.x-last.x)+Math.abs(p.y-last.y);last=p;e.preventDefault();});
['pointerup','pointercancel','pointerleave'].forEach(function(t){cv.addEventListener(t,function(){dessine=false;});});
document.getElementById('padX').onclick=function(){cx.clearRect(0,0,cv.width,cv.height);trace=0;};
function montre(m){err.textContent=m;err.hidden=false;err.scrollIntoView({behavior:'smooth',block:'center'});}
fm.addEventListener('submit',async function(e){e.preventDefault();err.hidden=true;
  var manque=[].slice.call(fm.querySelectorAll('[required]')).filter(function(x){if(x.closest('[hidden]'))return false;return x.type==='checkbox'?!x.checked:!String(x.value).trim();});
  if(manque.length){manque[0].focus();return montre(manque[0].type==='checkbox'?'Cochez les deux cases au-dessus de la signature.':'Complétez les cases obligatoires (marquées *).');}
  if(!fi.checked&&[].slice.call(document.querySelectorAll('.fact input')).some(function(x){return !x.value.trim();}))return montre('Indiquez l’adresse de facturation, ou cochez « celle du siège ».');
  if(montant()<${CAUTION_MIN_CENTS})return montre('Le montant du compte est d’au moins ${montantFr(CAUTION_MIN_CENTS).replace(/'/g, '')}.');
  if(trace<60)return montre('Signez dans le cadre prévu, avec le doigt ou la souris.');
  var o={};new FormData(fm).forEach(function(v,k){o[k]=v;});o.factIdentique=fi.checked;o.accepte=!!fm.accepte.checked;o.habilite=!!fm.habilite.checked;o.signature=cv.toDataURL('image/png');
  go.disabled=true;go.textContent='Envoi…';
  try{var r=await fetch('/api/compte-client/${esc(token)}',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify(o)});var j=await r.json().catch(function(){return{};});
    if(!r.ok)throw new Error(j.error||'Envoi impossible : réessayez.');if(j.mandat){location.href=j.mandat;return;}location.reload();}
  catch(x){go.disabled=false;go.textContent='✍️ Signer et envoyer ma demande';montre(x.message||'Pas de réseau : réessayez.');}
});
})();
</script>`}
</body></html>`;
}

/* alerte à l'équipe quand le client a signé */
function alerteTexte(d) {
  const r = d.reponse || {};
  return `Demande d'ouverture de compte signee : ${r.raisonSociale || d.entreprise} (${r.responsable}, ${r.tel}), ${montantFr(r.plafondCents).replace(/ | /g, ' ')} de commandes. A valider dans le CRM > Plateaux repas > Ouvertures de compte, ${r.garantie === 'sepa' ? 'des que le mandat SEPA est signe' : 'a reception du cheque de caution'}.`;
}

module.exports = { CAUTION_MIN_CENTS, CAUTION_MAX_CENTS, DELAI_JOURS, MONTANTS, FORMES, LETTRE_DEFAUT, STATUTS, SECTIONS, siretValide, siretJoli, coordMagnolia, nettoyerEnvoi, lettreTexte, emailHtml, conditions, lireReponse, pageHtml, alerteTexte };
