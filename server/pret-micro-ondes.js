'use strict';
/* Contrat de prêt gratuit de micro-ondes (Jean-Luc, 2026-12-03) — CRM › Plateaux repas › « Micro-ondes prêtés ».
   Le site promet : « Après 10 commandes (5 jusqu’au 2026-12-08), nous vous prêtons un micro-ondes, gratuitement, tant que vous commandez ;
   repris après 3 mois sans commande. » Même parcours que l'ouverture de compte (server/compte-client.js) :
   le commercial pré-remplit l'entreprise et l'appareil (marque, modèle, n° de série, valeur, photo), envoie une lettre
   par e-mail avec un lien vers le contrat en ligne (/pret-micro-ondes/:token) ; l'entreprise complète, signe à l'écran ;
   le CRM suit l'envoi, la signature, la pose et la restitution (même appareil : n° de série vérifié).
   Juridiquement : prêt à usage, gratuit (commodat, articles 1875 et suivants du Code civil). */
const { esc, euros } = require('./util');
const { siretValide, siretJoli, coordMagnolia } = require('./compte-client');

const COMMANDES_MIN = 10, MOIS_SANS_COMMANDE = 3, VALEUR_DEFAUT_CENTS = 15000, DELAI_REPRISE_JOURS = 15;
const ETATS = ['Neuf', 'Très bon état', 'Bon état', 'État d’usage'];
const STATUTS = { envoye: 'Envoyé, en attente de signature', signe: 'Signé : à installer', installe: 'Installé chez le client', restitue: 'Rendu', annule: 'Annulé' };

const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());
const net = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const montantFr = c => euros(c, { decimales: false });
const photoOk = u => typeof u === 'string' && (/^\/(media|site)\/[^?#<>"\s]+$/.test(u) && !u.includes('..') || /^https:\/\/[^\s<>"]{4,500}$/i.test(u));
const absolu = (u, siteUrl) => !u ? '' : /^https?:/i.test(u) ? u : String(siteUrl || '').replace(/\/$/, '') + u;
const dateLongue = x => x ? new Date(String(x).length === 10 ? x + 'T12:00:00' : x).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';

/* l'appareil, saisi par Magnolia (back-office) */
function nettoyerAppareil(b = {}, avant = {}) {
  const v = Math.round(+b.valeurCents);
  const a = {
    marque: net(b.marque ?? avant.marque, 60), modele: net(b.modele ?? avant.modele, 80), serie: net(b.serie ?? avant.serie, 60),
    valeurCents: Number.isFinite(v) && v > 0 ? Math.min(v, 300000) : (avant.valeurCents || VALEUR_DEFAUT_CENTS),
    etat: ETATS.includes(b.etat) ? b.etat : (avant.etat || ETATS[0]),
    photo: b.photo === '' ? '' : photoOk(b.photo) ? b.photo : (avant.photo || ''),
    accessoires: net(b.accessoires ?? avant.accessoires, 160),
  };
  return a;
}
/* ce que le commercial pré-remplit pour l'entreprise */
function nettoyerEnvoi(b = {}) {
  return {
    entreprise: net(b.entreprise, 120), responsable: net(b.responsable, 120), tel: net(b.tel, 30),
    email: String(b.email || '').trim().toLowerCase().slice(0, 160),
    adresse: net(b.adresse, 200), cp: net(b.cp, 10), ville: net(b.ville, 80),
    appareil: nettoyerAppareil(b.appareil || {}),
  };
}
const nomAppareil = a => [a?.marque, a?.modele].filter(Boolean).join(' ') || 'un micro-ondes';

const LETTRE_DEFAUT = `Bonjour {prenom},

Merci pour votre fidélité : vous avez déjà commandé plusieurs fois nos plateaux repas. Comme promis, Magnolia Traiteur met gratuitement à votre disposition un micro-ondes ({appareil}), que nous livrons et installons chez vous, pour réchauffer vos plats à l'heure du déjeuner.

Ce micro-ondes vous est prêté gratuitement, tant que vous continuez à commander vos plateaux chez nous. Il reste la propriété de Magnolia Traiteur.

Pour le recevoir, il suffit de compléter et signer en ligne le contrat de prêt (2 minutes) avec le bouton ci-dessous. Nous vous appelons ensuite pour convenir du jour de la pose.

Je reste à votre disposition pour toute question.

Bien cordialement,`;

function lettreTexte(texte, d = {}) {
  const prenom = String(d.responsable || '').trim().split(/\s+/)[0] || '';
  return String(texte || LETTRE_DEFAUT)
    .replace(/Bonjour \{prenom\},/g, prenom ? `Bonjour ${prenom},` : 'Bonjour,')
    .replace(/\{prenom\}/g, prenom).replace(/\{entreprise\}/g, d.entreprise || 'votre entreprise')
    .replace(/ \(\{appareil\}\)/g, d.appareil?.marque || d.appareil?.modele ? ` (${nomAppareil(d.appareil)})` : '')
    .replace(/\{appareil\}/g, nomAppareil(d.appareil));
}

/* l'e-mail : lettre à en-tête + photo de l'appareil + gros bouton vers le contrat */
function emailHtml({ texte = '', d = {}, R = {}, lien = '', expediteur = '', siteUrl = '', maintenant = new Date() }) {
  const M = coordMagnolia(R, siteUrl), a = d.appareil || {};
  const www = /^www\./.test(M.site) ? M.site : 'www.' + M.site;
  const date = maintenant.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  const villeM = (String(M.adr).match(/\d{5}\s+([^,]+)$/) || [])[1] || 'Villebon-sur-Yvette';
  const corps = lettreTexte(texte, d).trim().split(/\n{2,}/).map(p => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const dest = [d.entreprise, d.responsable ? 'À l’attention de ' + d.responsable : ''].filter(Boolean);
  const app = a.marque || a.modele || a.photo ? `<tr><td style="padding:4px 34px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf6ea;border:1px solid #e2c98f;border-radius:8px"><tr>${a.photo ? `<td width="130" style="padding:10px"><img src="${esc(absolu(a.photo, siteUrl))}" alt="Micro-ondes prêté" width="120" style="display:block;width:120px;height:auto;border-radius:6px;background:#fff"></td>` : ''}<td style="padding:10px 14px;font-size:14px;line-height:1.55"><b style="color:#1d3b2f">Le micro-ondes prêté</b><br>${esc(nomAppareil(a))}${a.serie ? `<br>N° de série : ${esc(a.serie)}` : ''}<br><span style="color:#55605a">Prêt gratuit · livré et installé par nos soins</span></td></tr></table></td></tr>` : '';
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
<tr><td style="padding:10px 34px 0;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;color:#b08a4f;font-weight:600">Objet : prêt gratuit d’un micro-ondes</td></tr>
<tr><td style="padding:14px 34px 8px;font-size:15px;line-height:1.6">${corps}
<p style="margin:18px 0 0"><b>${esc(expediteur || M.nomM)}</b><br><span style="color:#55605a">${esc(M.nomM)}${M.tel ? ' · ' + esc(M.tel) : ''}</span></p></td></tr>
${app}
<tr><td style="padding:18px 34px 26px" align="center"><a href="${esc(lien || '#')}" style="background:#1d3b2f;color:#fff;padding:15px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:16px">✍️ Compléter et signer le contrat de prêt</a></td></tr>
</table>
<p style="font-size:11px;color:#8a8d85;margin:14px 0 0">${esc(M.nomM)}${M.adr ? ' · ' + esc(M.adr) : ''}</p>
</td></tr></table></body></html>`;
}

/* les clauses du contrat (prêt à usage gratuit) */
function conditions(R = {}, a = {}) {
  const nomM = (R.entreprise || {}).raisonSociale || 'Magnolia Traiteur';
  const valeur = montantFr(a.valeurCents || VALEUR_DEFAUT_CENTS);
  return [
    ['Objet', `${nomM} (le prêteur) prête gratuitement à l’entreprise signataire (l’emprunteur) le micro-ondes décrit dans ce contrat, identifié par sa marque, son modèle, son numéro de série et sa photo. Ce prêt est un prêt à usage, régi par les articles 1875 et suivants du Code civil.`],
    ['Propriété', `Le micro-ondes reste la propriété de ${nomM}. L’emprunteur ne peut ni le vendre, ni le prêter, ni le louer, ni le déplacer hors de l’adresse d’installation sans l’accord écrit de ${nomM}.`],
    ['Gratuité', `Le prêt est gratuit. Il est consenti parce que l’emprunteur commande régulièrement des plateaux repas à ${nomM} (au moins ${COMMANDES_MIN} commandes déjà passées). Il ne crée aucune obligation d’achat minimum.`],
    ['Livraison et installation', `${nomM} livre et installe gratuitement le micro-ondes, en bon état de marche, à l’adresse indiquée par l’emprunteur. La date de pose et l’état de l’appareil sont notés à la pose sur ce contrat.`],
    ['Utilisation', 'Le micro-ondes sert à réchauffer les repas, en particulier les plateaux repas, dans le cadre d’un usage normal de bureau, en suivant la notice du fabricant. Il est branché sur une prise électrique conforme et posé sur un support stable, à l’abri de l’eau.'],
    ['Entretien et pannes', `L’emprunteur le nettoie régulièrement, à l’intérieur comme à l’extérieur, sans produit abrasif. Il ne l’ouvre pas et ne le fait pas réparer lui-même. En cas de panne, il prévient ${nomM}, qui le répare ou le remplace gratuitement si la panne vient de l’usure normale.`],
    ['Responsabilité', `L’emprunteur est responsable du micro-ondes tant qu’il est chez lui (article 1880 du Code civil). En cas de casse due à une mauvaise utilisation, de perte ou de vol, il rembourse à ${nomM} sa valeur de remplacement, fixée à ${valeur} TTC, ou le coût de la réparation s’il est moins élevé. Il lui est conseillé de vérifier que son assurance couvre le matériel confié.`],
    ['Durée et restitution', `Le prêt dure tant que l’emprunteur commande ses plateaux repas à ${nomM}. ${nomM} peut reprendre le micro-ondes sur simple demande écrite (e-mail), après ${MOIS_SANS_COMMANDE} mois sans commande, ou si ce contrat n’est pas respecté ; l’emprunteur peut aussi le rendre quand il le souhaite. ${nomM} vient le chercher sur rendez-vous, dans les ${DELAI_REPRISE_JOURS} jours.`],
    ['Même appareil', `L’emprunteur rend le même micro-ondes que celui qui lui a été livré (même marque, même modèle, même numéro de série), propre et en bon état, l’usure normale exceptée. Un autre appareil ne peut pas être rendu à sa place. S’il n’est pas rendu, ou rendu cassé par mauvaise utilisation, sa valeur de remplacement de ${valeur} TTC est facturée.`],
    ['Vos données', `Les informations de ce contrat servent uniquement à gérer le prêt. Vous pouvez y accéder ou les faire corriger en écrivant à ${nomM}.`],
  ];
}

/* les cases que remplit l'entreprise */
const CHAMPS = [
  ['entreprise', '🏢 Votre entreprise', [
    { k: 'raisonSociale', l: 'Raison sociale', req: 1 },
    { k: 'siret', l: 'N° SIRET (14 chiffres)', req: 1, mode: 'numeric', ph: '123 456 789 00012' },
    { k: 'adresse', l: 'Adresse où installer le micro-ondes', req: 1, large: 1 },
    { k: 'cp', l: 'Code postal', req: 1, mode: 'numeric' },
    { k: 'ville', l: 'Ville', req: 1 },
    { k: 'emplacement', l: 'Emplacement (étage, pièce, code, accueil…)', large: 1, ph: 'ex. 3e étage, cuisine de l’équipe' },
  ]],
  ['contact', '👤 La personne à contacter', [
    { k: 'responsable', l: 'Prénom et nom', req: 1 },
    { k: 'fonction', l: 'Fonction', req: 1, ph: 'ex. office manager' },
    { k: 'tel', l: 'Téléphone portable', req: 1, mode: 'tel' },
    { k: 'email', l: 'E-mail', req: 1, mode: 'email' },
  ]],
];
const SIGNATURE = [
  { k: 'signNom', l: 'Nom du signataire', req: 1 },
  { k: 'signQualite', l: 'Qualité (fonction)', req: 1, ph: 'ex. gérant, directrice administrative' },
];

function lireReponse(b = {}) {
  const r = {}, erreurs = [];
  for (const [, , champs] of CHAMPS) for (const c of champs) r[c.k] = net(b[c.k], c.large ? 300 : 160);
  for (const c of SIGNATURE) r[c.k] = net(b[c.k], 120);
  r.email = r.email.toLowerCase();
  for (const c of [...CHAMPS.flatMap(x => x[2]), ...SIGNATURE]) if (c.req && !r[c.k]) erreurs.push(c.l);
  if (erreurs.length) return { erreur: 'À compléter : ' + erreurs.join(', ') + '.' };
  if (!siretValide(r.siret)) return { erreur: 'Le n° SIRET n’est pas valide : il compte 14 chiffres (vérifiez-le sur votre Kbis ou sur annuaire-entreprises.data.gouv.fr).' };
  r.siret = String(r.siret).replace(/\D/g, '');
  if (!isEmail(r.email)) return { erreur: 'L’adresse e-mail n’est pas valide : vérifiez-la.' };
  if (!/^\d{5}$/.test(r.cp)) return { erreur: 'Le code postal doit compter 5 chiffres.' };
  if (!b.accepte) return { erreur: 'Cochez la case d’acceptation du contrat de prêt.' };
  if (!b.habilite) return { erreur: 'Cochez la case qui certifie que vous pouvez engager l’entreprise.' };
  const sig = String(b.signature || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length < 1500) return { erreur: 'Signez dans le cadre prévu (avec le doigt ou la souris).' };
  if (sig.length > 400000) return { erreur: 'La signature est trop lourde : effacez-la et signez à nouveau.' };
  r.signature = sig; r.accepte = true; r.habilite = true;
  return { reponse: r };
}

/* la fiche de l'appareil, telle qu'elle apparaît dans le contrat */
function appareilHtml(a = {}, siteUrl = '', { ajouts = {} } = {}) {
  const ligne = (t, v, k) => `<div class="f"><span>${t}</span><b>${v ? esc(v) : '<i class="mu">à compléter à la pose</i>'}${ajouts[k] ? ` <small class="mu">(noté à la pose le ${esc(dateLongue(ajouts[k]))})</small>` : ''}</b></div>`;
  return `<section class="c gold"><h2>🔌 Le micro-ondes prêté</h2><div class="ap">
    ${a.photo ? `<figure><img src="${esc(absolu(a.photo, siteUrl))}" alt="Photo du micro-ondes prêté"><figcaption>Photo de l’appareil prêté${ajouts.photo ? ` · ajoutée à la pose le ${esc(dateLongue(ajouts.photo))}` : ''}</figcaption></figure>` : ''}
    <div class="g">${ligne('Marque', a.marque, 'marque')}${ligne('Modèle', a.modele, 'modele')}${ligne('N° de série', a.serie, 'serie')}${ligne('État à la livraison', a.etat, 'etat')}${a.accessoires ? ligne('Fourni avec', a.accessoires, 'accessoires') : ''}<div class="f"><span>Valeur de remplacement</span><b>${montantFr(a.valeurCents || VALEUR_DEFAUT_CENTS)} TTC</b></div></div></div>
    <p class="mu" style="margin:10px 0 0">Prêt gratuit. Seul cet appareil (même marque, même modèle, même n° de série) peut nous être rendu.</p></section>`;
}

/* la page en ligne : le contrat à remplir, ou le contrat signé (lecture seule) */
function pageHtml({ d = {}, R = {}, token = '', siteUrl = '', equipe = false }) {
  const M = coordMagnolia(R, siteUrl), r = d.reponse || null, lecture = !!r, a = d.appareil || {};
  const val = k => r ? r[k] : ({ raisonSociale: d.entreprise, responsable: d.responsable, tel: d.tel, email: d.email, adresse: d.adresse, cp: d.cp, ville: d.ville, signNom: d.responsable })[k] || '';
  const champ = c => {
    const v = val(c.k), id = 'f-' + c.k;
    if (lecture) return `<div class="f${c.large ? ' l' : ''}"><span>${esc(c.l)}</span><b>${c.k === 'siret' ? esc(siretJoli(v)) : esc(v) || '—'}</b></div>`;
    return `<div class="f${c.large ? ' l' : ''}"><label for="${id}">${esc(c.l)}${c.req ? ' <i>*</i>' : ''}</label><input name="${c.k}" id="${id}" value="${esc(v)}"${c.req ? ' required' : ''}${c.mode === 'email' ? ' type="email"' : c.mode === 'tel' ? ' type="tel" inputmode="tel"' : c.mode === 'numeric' ? ' inputmode="numeric"' : ''}${c.ph ? ` placeholder="${esc(c.ph)}"` : ''}${c.k === 'siret' ? ' maxlength="20"' : ''}></div>`;
  };
  const sec = ([, titre, champs]) => `<section class="c"><h2>${titre}</h2><div class="g">${champs.filter(c => !lecture || c.req || val(c.k)).map(champ).join('')}</div></section>`;
  const conds = `<section class="c"><h2>📜 Conditions du prêt</h2><ol class="cd">${conditions(R, a).map(([t, x]) => `<li><b>${esc(t)}.</b> ${esc(x)}</li>`).join('')}</ol></section>`;
  const signe = lecture
    ? `<section class="c"><h2>✍️ Signature</h2><div class="g"><div class="f"><span>Signataire</span><b>${esc(r.signNom)}</b></div><div class="f"><span>Qualité</span><b>${esc(r.signQualite)}</b></div></div>
      <p class="ok">☑ « J’ai lu et j’accepte le contrat de prêt » · ☑ « Je certifie être habilité(e) à engager l’entreprise »</p>
      <p>Signé en ligne le ${esc(new Date(d.rempliLe || Date.now()).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' }))}${equipe && d.rempliIp ? ` <small class="mu">(adresse IP ${esc(d.rempliIp)})</small>` : ''}</p>
      <img class="sig" src="${esc(r.signature)}" alt="Signature"></section>`
    : `<section class="c"><h2>✍️ Signature</h2><div class="g">${SIGNATURE.map(champ).join('')}</div>
      <label class="ck"><input type="checkbox" name="accepte" required> J’ai lu et j’accepte le contrat de prêt ci-dessus : le micro-ondes reste la propriété de ${esc(M.nomM)} et je rendrai le même appareil.</label>
      <label class="ck"><input type="checkbox" name="habilite" required> Je certifie être habilité(e) à engager l’entreprise et que les informations données sont exactes.</label>
      <p class="mu">Signez dans le cadre, avec le doigt ou la souris :</p>
      <div class="pad"><canvas id="pad" width="600" height="190" aria-label="Cadre de signature"></canvas><button type="button" id="padX" class="lnk">Effacer</button></div></section>
      <p id="err" class="err" role="alert" hidden></p>
      <button type="submit" class="bt" id="go">✍️ Signer le contrat de prêt</button>
      <p class="mu c2">Nous vous appelons ensuite pour convenir du jour de la pose.</p>`;
  const suivi = !lecture ? '' : d.statut === 'restitue'
    ? `<section class="c okc"><h2>↩️ Micro-ondes rendu</h2><p>Repris le ${esc(dateLongue(d.retour?.date))}${d.retour?.etat ? `, état : ${esc(d.retour.etat)}` : ''}${d.retour?.memeAppareil ? ' · n° de série vérifié : c’est bien l’appareil prêté' : ''}.</p></section>`
    : d.statut === 'installe' ? `<section class="c okc"><h2>✅ Micro-ondes installé</h2><p>Posé le ${esc(dateLongue(d.pose?.date))}${d.pose?.etat ? `, état : ${esc(d.pose.etat)}` : ''}${d.pose?.par ? `, par ${esc(d.pose.par)}` : ''}.</p></section>`
    : d.statut === 'annule' ? '<section class="c"><h2>Prêt annulé</h2></section>'
    : `<section class="c gold"><h2>📬 Et maintenant ?</h2><p>Votre contrat est bien arrivé chez ${esc(M.nomM)}. Nous vous appelons pour convenir du jour où nous livrons et installons votre micro-ondes.</p></section>`;
  const titre = lecture ? 'Contrat de prêt de micro-ondes signé' : 'Contrat de prêt gratuit de micro-ondes';
  const parties = `<section class="c"><h2>🤝 Entre</h2><p style="margin:0;line-height:1.6"><b>${esc(M.nomM)}</b>${M.E.forme ? ', ' + esc(M.E.forme) : ''}${M.E.siret ? ', SIRET ' + esc(siretJoli(M.E.siret) || M.E.siret) : ''}${M.adr ? ', ' + esc(M.adr) : ''}, le prêteur,<br>et <b>${esc(val('raisonSociale') || d.entreprise || 'l’entreprise signataire')}</b>, l’emprunteur, représentée par la personne qui signe ce contrat.</p></section>`;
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
.g{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px;flex:1;min-width:0}.f{display:flex;flex-direction:column;gap:5px;min-width:0}.f.l{grid-column:1/-1}
.f label,.f span{font-size:13.5px;font-weight:600;color:#3d4a43}.f i{color:#b3402f;font-style:normal}.f i.mu{color:#8a7a5a;font-style:italic;font-weight:400}
.f b{font-weight:500;background:#f8f4ea;border-radius:8px;padding:9px 11px;min-height:40px;word-break:break-word}
.ap{display:flex;gap:18px;align-items:flex-start}.ap figure{margin:0;flex:0 0 220px}.ap figure img{width:220px;max-height:220px;object-fit:contain;background:#fff;border:1px solid #e6dcc6;border-radius:12px;display:block}.ap figcaption{font-size:12.5px;color:#6d736c;margin-top:6px;text-align:center}
input{font:inherit;font-size:16px;padding:11px 12px;border:1.5px solid #cdbf9f;border-radius:10px;background:#fffdf8;color:#22312a;width:100%}
input:focus{outline:none;border-color:#1d3b2f;box-shadow:0 0 0 3px rgba(29,59,47,.15)}
.ck{display:flex;gap:10px;align-items:flex-start;margin:12px 0 0;line-height:1.45;font-size:15px}.ck input{width:22px;height:22px;flex:0 0 22px;margin-top:1px;accent-color:#1d3b2f}
.cd{margin:0;padding-left:20px;line-height:1.55;font-size:14.5px}.cd li{margin:0 0 8px}
.pad{position:relative;border:1.5px dashed #b08a4f;border-radius:12px;background:#fff;touch-action:none}.pad canvas{display:block;width:100%;height:190px;border-radius:12px;cursor:crosshair}
.lnk{position:absolute;right:8px;top:8px;background:#fff;border:1px solid #d8c9a6;border-radius:8px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}
.bt{display:block;width:100%;margin-top:16px;background:#1d3b2f;color:#fff;border:0;border-radius:14px;padding:17px;font:inherit;font-size:18px;font-weight:700;cursor:pointer}.bt:disabled{opacity:.6}
.err{background:#fdecea;border:1px solid #e8b4ae;color:#8a1f17;border-radius:10px;padding:12px 14px;margin:14px 0 0;font-weight:600}
.mu{color:#6d736c;font-size:14px}.c2{text-align:center;margin-top:10px}.ok{color:#1d5b34;font-weight:600}.sig{max-width:320px;width:100%;border-bottom:1px solid #cdbf9f;display:block;margin-top:6px}
.pr{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}.pr button{font:inherit;border:1.5px solid #1d3b2f;background:#fff;color:#1d3b2f;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:600}
@media (max-width:640px){.g{grid-template-columns:1fr}.hd h1{font-size:22px}.c{padding:16px 14px}.ap{flex-direction:column;align-items:stretch}.ap figure{flex:none}.ap figure img{width:100%;max-height:260px}}
@media print{body{background:#fff}.pr,.c2{display:none}.c{break-inside:avoid;border-color:#ccc}.hd{background:#fff;color:#1d3b2f;border:2px solid #1d3b2f}.hd p{color:#8a6a2f}}
</style></head><body><main>
<header class="hd"><img src="${esc(M.logo)}" alt=""><div><h1>${esc(titre)}</h1><p>${esc(M.nomM)} · micro-ondes prêté gratuitement à nos clients plateaux repas</p></div></header>
${lecture ? `<div class="pr"><button type="button" onclick="window.print()">🖨 Imprimer / PDF</button></div>` : `<p class="intro">Bonjour${d.responsable ? ' ' + esc(String(d.responsable).split(/\s+/)[0]) : ''}, merci de vérifier et compléter ce contrat pour recevoir votre micro-ondes chez <b>${esc(d.entreprise || 'votre entreprise')}</b>. Les cases marquées d’une <b style="color:#b3402f">*</b> sont obligatoires. Comptez 2 minutes.</p>`}
${suivi}
${parties}
${appareilHtml(a, siteUrl, { ajouts: d.ajoutsPose || {} })}
<form id="fm" novalidate>
${CHAMPS.map(sec).join('')}
${conds}
${signe}
</form>
<p class="mu c2" style="margin-top:22px">${esc(M.nomM)}${M.adr ? ' · ' + esc(M.adr) : ''}${M.tel ? ' · ' + esc(M.tel) : ''}${M.mail ? ' · ' + esc(M.mail) : ''}</p>
</main>
${lecture ? '' : `<script>
(function(){
var fm=document.getElementById('fm'),err=document.getElementById('err'),go=document.getElementById('go');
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
  var manque=[].slice.call(fm.querySelectorAll('[required]')).filter(function(x){return x.type==='checkbox'?!x.checked:!String(x.value).trim();});
  if(manque.length){manque[0].focus();return montre(manque[0].type==='checkbox'?'Cochez les deux cases au-dessus de la signature.':'Complétez les cases obligatoires (marquées *).');}
  if(trace<60)return montre('Signez dans le cadre prévu, avec le doigt ou la souris.');
  var o={};new FormData(fm).forEach(function(v,k){o[k]=v;});o.accepte=!!fm.accepte.checked;o.habilite=!!fm.habilite.checked;o.signature=cv.toDataURL('image/png');
  go.disabled=true;go.textContent='Envoi…';
  try{var r=await fetch('/api/pret-micro-ondes/${esc(token)}',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify(o)});var j=await r.json().catch(function(){return{};});
    if(!r.ok)throw new Error(j.error||'Envoi impossible : réessayez.');location.reload();}
  catch(x){go.disabled=false;go.textContent='✍️ Signer le contrat de prêt';montre(x.message||'Pas de réseau : réessayez.');}
});
})();
</script>`}
</body></html>`;
}

function alerteTexte(d) {
  const r = d.reponse || {};
  return `Contrat de pret de micro-ondes signe : ${r.raisonSociale || d.entreprise} (${r.responsable}, ${r.tel}), ${r.adresse} ${r.cp} ${r.ville}. Pose a programmer : CRM > Plateaux repas > Micro-ondes pretes.`;
}

module.exports = { COMMANDES_MIN, MOIS_SANS_COMMANDE, VALEUR_DEFAUT_CENTS, ETATS, STATUTS, LETTRE_DEFAUT, CHAMPS, photoOk, nettoyerAppareil, nettoyerEnvoi, nomAppareil, lettreTexte, emailHtml, conditions, lireReponse, appareilHtml, pageHtml, alerteTexte };
