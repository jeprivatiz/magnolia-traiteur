'use strict';
/* Mandat de prélèvement SEPA (Jean-Luc, 2026-12-03) — CRM › Plateaux repas › « Mandats SEPA ».
   Deuxième façon de devenir client en compte (avec le chèque de caution non encaissé) : l'entreprise signe en ligne
   un mandat de prélèvement SEPA récurrent ; ses factures à 30 jours sont ensuite prélevées à l'échéance.
   Même parcours que l'ouverture de compte et le prêt de micro-ondes : le commercial pré-remplit l'entreprise,
   envoie une lettre par e-mail avec un lien vers le mandat en ligne (/mandat-sepa/:token) ; l'entreprise complète
   ses coordonnées, son IBAN et son BIC, signe à l'écran ; le CRM suit l'envoi et la signature.
   Les prélèvements se lancent depuis la banque de Magnolia (Qonto) : ce site ne parle pas à la banque.
   Mentions : règlement (UE) n° 260/2012 et rulebooks SEPA (CORE et B2B) de l'EPC ; l'identifiant créancier SEPA (ICS)
   se saisit dans Back-office › Mon entreprise ; il est copié dans le mandat au moment de la signature. */
const { esc } = require('./util');
const CPT = require('./compte-client');

const TYPES = {
  CORE: { nom: 'Prélèvement SEPA standard (CORE)', court: 'CORE', aide: 'Le mandat habituel, accepté par toutes les banques. Votre client peut contester un prélèvement auprès de sa banque pendant 8 semaines.' },
  B2B: { nom: 'Prélèvement SEPA interentreprises (B2B)', court: 'B2B', aide: 'Réservé aux entreprises : pas de remboursement possible après le prélèvement. Le client doit remettre le mandat signé à sa banque, qui doit l’enregistrer avant le premier prélèvement.' },
};
const STATUTS = { envoye: 'Envoyé, en attente de signature', signe: 'Signé', revoque: 'Révoqué', annule: 'Annulé' };
/* pays de la zone SEPA (codes IBAN) */
const PAYS_SEPA = 'AD AT BE BG CH CY CZ DE DK EE ES FI FR GB GI GR HR HU IE IS IT LI LT LU LV MC MT NL NO PL PT RO SE SI SK SM VA'.split(' ');
const PAYS = ['France', 'Belgique', 'Luxembourg', 'Monaco', 'Suisse', 'Allemagne', 'Espagne', 'Italie', 'Pays-Bas', 'Portugal', 'Autre pays de la zone SEPA'];

const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());
const net = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const compact = s => String(s || '').replace(/[\s.-]/g, '').toUpperCase();

/* IBAN : pays SEPA, longueur, clé modulo 97 (ISO 13616) */
function ibanValide(s) {
  const i = compact(s);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(i) || !PAYS_SEPA.includes(i.slice(0, 2))) return false;
  if (i.startsWith('FR') && i.length !== 27) return false;
  const r = (i.slice(4) + i.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let m = 0; for (const ch of r) m = (m * 10 + +ch) % 97;
  return m === 1;
}
const ibanJoli = s => compact(s).replace(/(.{4})/g, '$1 ').trim();
/* IBAN masqué pour la page publique : FR76 •••• … 1234 */
const ibanMasque = s => { const i = compact(s); return i ? `${i.slice(0, 4)} •••• •••• •••• ${i.slice(-4)}` : ''; };
const bicValide = s => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(compact(s));
/* identifiant créancier SEPA : FR + 2 chiffres de clé + 3 caractères (souvent ZZZ) + 6 caractères */
const icsNet = s => compact(s);
const icsValide = s => /^[A-Z]{2}\d{2}[A-Z0-9]{3}[A-Z0-9]{1,28}$/.test(icsNet(s)) && icsNet(s).length >= 8 && icsNet(s).length <= 35;
/* référence unique du mandat (RUM) : 35 caractères au plus, lettres, chiffres, tirets */
function rum(now = new Date(), alea = require('crypto').randomBytes(5)) {
  const A0 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let x = '';
  for (const b of alea) x += A0[b % A0.length];
  return `MAGNOLIA-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${x}`;
}

/* ce que le commercial pré-remplit */
function nettoyerEnvoi(b = {}) {
  return {
    entreprise: net(b.entreprise, 120), responsable: net(b.responsable, 120), tel: net(b.tel, 30),
    email: String(b.email || '').trim().toLowerCase().slice(0, 160),
    adresse: net(b.adresse, 200), cp: net(b.cp, 10), ville: net(b.ville, 80),
    type: TYPES[b.type] ? b.type : 'CORE',
  };
}

/* le créancier, tel qu'il figure sur le mandat */
function creancier(R = {}) {
  const E = R.entreprise || {};
  return { nom: E.raisonSociale || 'Magnolia Traiteur', ics: icsNet(E.ics), adresse: E.adresse || R.adresse || '' };
}

/* la lettre (modifiable avant l'envoi) ; {prenom} {entreprise} remplacés à l'envoi */
const LETTRE_DEFAUT = `Bonjour {prenom},

Pour que {entreprise} puisse commander ses plateaux repas sans payer à la commande, nous vous proposons de régler vos factures par prélèvement SEPA : chaque facture, payable à 30 jours, est prélevée automatiquement à son échéance. Vous n'avez plus de virement ni de chèque à faire, et aucun chèque de caution n'est demandé.

Il suffit de remplir et de signer en ligne le mandat de prélèvement avec le bouton ci-dessous (2 minutes). Préparez l'IBAN et le BIC du compte à prélever : ils figurent sur votre RIB.

Avant chaque prélèvement, vous recevez la facture avec son montant et sa date d'échéance.

Je reste à votre disposition pour toute question.

Bien cordialement,`;

function lettreTexte(texte, d = {}) {
  const prenom = String(d.responsable || '').trim().split(/\s+/)[0] || '';
  return String(texte || LETTRE_DEFAUT)
    .replace(/Bonjour \{prenom\},/g, prenom ? `Bonjour ${prenom},` : 'Bonjour,')
    .replace(/\{prenom\}/g, prenom).replace(/\{entreprise\}/g, d.entreprise || 'votre entreprise');
}

function encadre(d = {}) {
  const b2b = d.type === 'B2B';
  return `<b style="color:#22312a">À préparer :</b> l’IBAN et le BIC du compte à prélever (sur votre RIB), l’adresse de l’entreprise.`
    + (b2b ? `<br><b style="color:#22312a">Important (mandat interentreprises B2B) :</b> une fois signé, transmettez une copie du mandat à votre banque et demandez-lui de l’enregistrer : sans cela, votre banque refusera nos prélèvements.` : '');
}

function emailHtml({ texte = '', d = {}, R = {}, lien = '', expediteur = '', siteUrl = '' }) {
  return CPT.emailHtml({ texte, d, R, lien, expediteur, siteUrl, objet: 'mandat de prélèvement SEPA', bouton: '✍️ Remplir et signer le mandat de prélèvement', encadre: encadre(d), lettre: lettreTexte });
}

/* le texte légal du mandat (rulebooks EPC) */
function mentions(type, nomM) {
  const autorise = `En signant ce formulaire de mandat, vous autorisez (A) ${nomM} à envoyer des instructions à votre banque pour débiter votre compte, et (B) votre banque à débiter votre compte conformément aux instructions de ${nomM}.`;
  if (type === 'B2B') return [autorise,
    'Ce mandat est destiné uniquement aux paiements interentreprises. Vous n’avez pas droit à un remboursement après que votre compte a été débité, mais vous pouvez demander à votre banque de ne pas débiter votre compte jusqu’au jour où le paiement est dû.',
    'Vous devez transmettre ce mandat à votre banque, qui doit l’enregistrer avant le premier prélèvement. Vos droits concernant le présent mandat sont expliqués dans un document que vous pouvez obtenir auprès de votre banque.'];
  return [autorise,
    'Vous bénéficiez du droit d’être remboursé par votre banque selon les conditions décrites dans la convention que vous avez passée avec elle. Une demande de remboursement doit être présentée dans les 8 semaines suivant la date de débit de votre compte pour un prélèvement autorisé.',
    'Vos droits concernant le présent mandat sont expliqués dans un document que vous pouvez obtenir auprès de votre banque.'];
}
function conditions(R = {}) {
  const nomM = creancier(R).nom;
  return [
    ['Ce qui est prélevé', `Les factures de ${nomM} (plateaux repas et autres commandes) émises au nom de l’entreprise, à leur date d’échéance (30 jours après la facture).`],
    ['Information avant chaque prélèvement', `La facture, envoyée par e-mail, indique le montant et la date du prélèvement. ${nomM} l’envoie au moins 2 jours ouvrés avant le prélèvement : le débiteur accepte ce délai de pré-notification réduit.`],
    ['Durée', `Le mandat est récurrent et sans limite de durée. Il devient caduc s’il n’est utilisé pour aucun prélèvement pendant 36 mois.`],
    ['Changement ou révocation', `Le débiteur peut révoquer le mandat à tout moment en prévenant ${nomM} par écrit et sa banque. Tout changement de compte bancaire se fait par la signature d’un nouveau mandat.`],
    ['Rejet', `En cas de rejet d’un prélèvement (provision insuffisante, compte clos…), la facture reste due : les frais bancaires de rejet peuvent être refacturés et le compte client est bloqué jusqu’au règlement.`],
    ['Vos données', `Les informations de ce mandat servent uniquement à la gestion des prélèvements. Elles sont conservées pendant la durée du mandat, puis le temps exigé par la loi, et peuvent être consultées ou corrigées en écrivant à ${nomM}.`],
  ];
}

/* contrôle de la réponse du client */
const CHAMPS = [
  { k: 'raisonSociale', l: 'Raison sociale (nom du débiteur)', req: 1 },
  { k: 'adresse', l: 'Adresse', req: 1, large: 1 },
  { k: 'cp', l: 'Code postal', req: 1, mode: 'numeric' },
  { k: 'ville', l: 'Ville', req: 1 },
  { k: 'pays', l: 'Pays', req: 1, options: PAYS },
  { k: 'titulaire', l: 'Titulaire du compte bancaire', req: 1, aide: 'Le nom écrit sur votre RIB.' },
  { k: 'iban', l: 'IBAN', req: 1, large: 1, ph: 'FR76 3000 6000 0112 3456 7890 189' },
  { k: 'bic', l: 'BIC', req: 1, ph: 'ex. AGRIFRPP' },
  { k: 'banqueNom', l: 'Nom de votre banque', aide: 'Facultatif.' },
];
const SIGNATURE = [
  { k: 'signNom', l: 'Nom du signataire', req: 1 },
  { k: 'signQualite', l: 'Qualité (fonction)', req: 1, ph: 'ex. gérant, directrice financière' },
  { k: 'lieu', l: 'Fait à (ville)', req: 1 },
];
function lireReponse(b = {}, d = {}) {
  const r = {}, erreurs = [];
  for (const c of [...CHAMPS, ...SIGNATURE]) r[c.k] = net(b[c.k], c.large ? 300 : 160);
  for (const c of [...CHAMPS, ...SIGNATURE]) {
    if (c.req && !r[c.k]) erreurs.push(c.l);
    if (c.options && r[c.k] && !c.options.includes(r[c.k])) r[c.k] = '';
  }
  if (erreurs.length) return { erreur: 'À compléter : ' + erreurs.join(', ') + '.' };
  r.iban = compact(r.iban); r.bic = compact(r.bic);
  if (!ibanValide(r.iban)) return { erreur: 'L’IBAN n’est pas valide : recopiez-le depuis votre RIB (il commence par FR76 pour un compte en France).' };
  if (!bicValide(r.bic)) return { erreur: 'Le BIC n’est pas valide : 8 ou 11 caractères, sur votre RIB (ex. AGRIFRPP).' };
  if (r.pays === 'France' && !/^\d{5}$/.test(r.cp)) return { erreur: 'Le code postal doit compter 5 chiffres.' };
  if (!b.autorise) return { erreur: 'Cochez la case qui autorise les prélèvements.' };
  if (!b.habilite) return { erreur: 'Cochez la case qui certifie que vous pouvez engager l’entreprise.' };
  if (d.type === 'B2B' && !b.banqueB2b) return { erreur: 'Cochez la case par laquelle vous vous engagez à transmettre le mandat à votre banque.' };
  const sig = String(b.signature || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length < 1500) return { erreur: 'Signez dans le cadre prévu (avec le doigt ou la souris).' };
  if (sig.length > 400000) return { erreur: 'La signature est trop lourde : effacez-la et signez à nouveau.' };
  r.signature = sig; r.autorise = true; r.habilite = true; if (d.type === 'B2B') r.banqueB2b = true;
  return { reponse: r };
}

const dateFr = x => new Date(x || Date.now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

/* page en ligne : le mandat à remplir, ou le mandat signé (lecture seule, imprimable en PDF) */
function pageHtml({ d = {}, R = {}, token = '', siteUrl = '', equipe = false }) {
  const M = CPT.coordMagnolia(R, siteUrl), r = d.reponse || null, lecture = !!r;
  const C = lecture && r.creancier ? r.creancier : creancier(R), T = TYPES[d.type] || TYPES.CORE;
  const val = k => r ? r[k] : ({ raisonSociale: d.entreprise, adresse: d.adresse, cp: d.cp, ville: d.ville, pays: 'France', titulaire: d.entreprise, signNom: d.responsable })[k] || '';
  const montre = (k, v) => k === 'iban' ? (equipe ? ibanJoli(v) : ibanMasque(v)) : v;
  const champ = c => {
    const v = val(c.k), id = 'f-' + c.k;
    if (lecture) return `<div class="f${c.large ? ' l' : ''}"><span>${esc(c.l)}</span><b>${esc(montre(c.k, v)) || '—'}</b></div>`;
    const lab = `<label for="${id}">${esc(c.l)}${c.req ? ' <i>*</i>' : ''}</label>`;
    if (c.options) return `<div class="f${c.large ? ' l' : ''}">${lab}<select name="${c.k}" id="${id}"${c.req ? ' required' : ''}>${c.options.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
    return `<div class="f${c.large ? ' l' : ''}">${lab}<input name="${c.k}" id="${id}" value="${esc(v)}"${c.req ? ' required' : ''}${c.mode === 'numeric' ? ' inputmode="numeric"' : ''}${c.k === 'iban' || c.k === 'bic' ? ' autocapitalize="characters" spellcheck="false" autocomplete="off"' : ''}${c.ph ? ` placeholder="${esc(c.ph)}"` : ''}>${c.aide ? `<small>${esc(c.aide)}</small>` : ''}</div>`;
  };
  const enTete = `<section class="c gold"><h2>🏦 Mandat de prélèvement SEPA</h2><div class="g">
    <div class="f"><span>Référence unique du mandat (RUM)</span><b>${esc(d.rum || '')}</b></div>
    <div class="f"><span>Type de paiement</span><b>Récurrent · ${esc(T.nom)}</b></div>
    <div class="f"><span>Créancier</span><b>${esc(C.nom)}${C.adresse ? '<br>' + esc(C.adresse) : ''}</b></div>
    <div class="f"><span>Identifiant créancier SEPA (ICS)</span><b>${esc(C.ics) || '<em style="color:#b3402f">à compléter par Magnolia</em>'}</b></div></div></section>`;
  const deb = `<section class="c"><h2>🏢 Le débiteur et son compte</h2><div class="g">${CHAMPS.filter(c => !lecture || c.k !== 'banqueNom' || r.banqueNom).map(champ).join('')}</div>${lecture ? '' : '<p class="mu" id="ibanEx"></p>'}</section>`;
  const leg = `<section class="c"><h2>📜 Mentions du mandat</h2>${mentions(d.type, C.nom).map(p => `<p class="lg">${esc(p)}</p>`).join('')}<ol class="cd">${conditions(R).map(([t, x]) => `<li><b>${esc(t)}.</b> ${esc(x)}</li>`).join('')}</ol></section>`;
  const b2b = d.type === 'B2B';
  const signe = lecture
    ? `<section class="c"><h2>✍️ Signature</h2><div class="g"><div class="f"><span>Signataire</span><b>${esc(r.signNom)}</b></div><div class="f"><span>Qualité</span><b>${esc(r.signQualite)}</b></div><div class="f"><span>Fait à</span><b>${esc(r.lieu)}</b></div><div class="f"><span>Le</span><b>${esc(dateFr(d.signeLe))}</b></div></div>
      <p class="ok">☑ « J’autorise les prélèvements » · ☑ « Je certifie être habilité(e) à engager l’entreprise »${b2b ? ' · ☑ « Je transmets ce mandat à ma banque »' : ''}</p>
      <p class="mu">Signé en ligne le ${esc(new Date(d.signeLe || Date.now()).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' }))}${equipe && d.signeIp ? ` (adresse IP ${esc(d.signeIp)})` : ''}</p>
      <img class="sig" src="${esc(r.signature)}" alt="Signature"></section>`
    : `<section class="c"><h2>✍️ Signature</h2><div class="g">${SIGNATURE.map(champ).join('')}<div class="f"><span>Date</span><b>${esc(dateFr())}</b></div></div>
      <label class="ck"><input type="checkbox" name="autorise" required> J’autorise ${esc(C.nom)} à prélever sur ce compte les factures de l’entreprise, selon les mentions ci-dessus.</label>
      <label class="ck"><input type="checkbox" name="habilite" required> Je certifie être habilité(e) à engager l’entreprise et que les informations données sont exactes.</label>
      ${b2b ? `<label class="ck"><input type="checkbox" name="banqueB2b" required> Je m’engage à transmettre ce mandat interentreprises à ma banque pour qu’elle l’enregistre avant le premier prélèvement.</label>` : ''}
      <p class="mu">Signez dans le cadre, avec le doigt ou la souris :</p>
      <div class="pad"><canvas id="pad" width="600" height="190" aria-label="Cadre de signature"></canvas><button type="button" id="padX" class="lnk">Effacer</button></div></section>
      <p id="err" class="err" role="alert" hidden></p>
      <button type="submit" class="bt" id="go">✍️ Signer le mandat</button>`;
  const apres = !lecture ? '' : d.statut === 'revoque' || d.statut === 'annule'
    ? `<section class="c"><h2>Mandat ${d.statut === 'revoque' ? 'révoqué' : 'annulé'}</h2><p>Ce mandat n’est plus utilisé depuis le ${esc(dateFr(d.finLe))}.</p></section>`
    : `<section class="c okc"><h2>✅ Mandat signé</h2><p>Merci ! Gardez ce document : bouton « Imprimer / PDF » ci-dessus. Vos factures seront prélevées à leur échéance ; chacune vous est envoyée avant le prélèvement.</p>${b2b ? '<p><b>Dernière étape :</b> transmettez ce mandat à votre banque (agence ou espace en ligne, rubrique « mandats de prélèvement interentreprises / B2B ») pour qu’elle l’enregistre. Sans cela, elle refusera nos prélèvements.</p>' : ''}</section>`;
  const titre = lecture ? 'Mandat de prélèvement SEPA signé' : 'Mandat de prélèvement SEPA';
  const pasIcs = !lecture && !C.ics;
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
#f-iban{letter-spacing:.06em;font-variant-numeric:tabular-nums}
.ck{display:flex;gap:10px;align-items:flex-start;margin:12px 0 0;line-height:1.45;font-size:15px}.ck input{width:22px;height:22px;flex:0 0 22px;margin-top:1px;accent-color:#1d3b2f}
.lg{margin:0 0 10px;line-height:1.55;font-size:14.5px}.cd{margin:12px 0 0;padding-left:20px;line-height:1.55;font-size:14px;color:#3d4a43}.cd li{margin:0 0 7px}
.pad{position:relative;border:1.5px dashed #b08a4f;border-radius:12px;background:#fff;touch-action:none}.pad canvas{display:block;width:100%;height:190px;border-radius:12px;cursor:crosshair}
.lnk{position:absolute;right:8px;top:8px;background:#fff;border:1px solid #d8c9a6;border-radius:8px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}
.bt{display:block;width:100%;margin-top:16px;background:#1d3b2f;color:#fff;border:0;border-radius:14px;padding:17px;font:inherit;font-size:18px;font-weight:700;cursor:pointer}.bt:disabled{opacity:.6}
.err{background:#fdecea;border:1px solid #e8b4ae;color:#8a1f17;border-radius:10px;padding:12px 14px;margin:14px 0 0;font-weight:600}
.mu{color:#6d736c;font-size:14px}.c2{text-align:center;margin-top:10px}.ok{color:#1d5b34;font-weight:600}.sig{max-width:320px;width:100%;border-bottom:1px solid #cdbf9f;display:block;margin-top:6px}
.pr{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}.pr button{font:inherit;border:1.5px solid #1d3b2f;background:#fff;color:#1d3b2f;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:600}
@media (max-width:640px){.g{grid-template-columns:1fr}.hd h1{font-size:22px}.c{padding:16px 14px}}
@media print{body{background:#fff;font-size:13px}main{padding:0}.pr,.c2,.okc{display:none}.c{break-inside:avoid;border-color:#ccc;padding:10px 14px;margin-top:8px}.hd{background:#fff;color:#1d3b2f;border:2px solid #1d3b2f;padding:12px 16px}.hd p{color:#8a6a2f}.f b{background:none;padding:2px 0;min-height:0}}
</style></head><body><main>
<header class="hd"><img src="${esc(M.logo)}" alt=""><div><h1>${esc(titre)}</h1><p>${esc(M.nomM)} · factures prélevées à leur échéance</p></div></header>
${lecture ? `<div class="pr"><button type="button" onclick="window.print()">🖨 Imprimer / PDF</button></div>${apres}` : `<p class="intro">Bonjour${d.responsable ? ' ' + esc(String(d.responsable).split(/\s+/)[0]) : ''}, ce mandat permet à ${esc(M.nomM)} de prélever les factures de <b>${esc(d.entreprise || 'votre entreprise')}</b> à leur échéance. Préparez votre RIB : comptez 2 minutes. Les cases marquées d’une <b style="color:#b3402f">*</b> sont obligatoires.</p>`}
${pasIcs ? `<p class="err">Ce mandat n’est pas encore prêt : ${esc(M.nomM)} doit d’abord y indiquer son identifiant créancier SEPA. Merci de nous appeler${M.tel ? ' au ' + esc(M.tel) : ''}.</p>` : ''}
<form id="fm" novalidate>
${enTete}
${deb}
${leg}
${pasIcs ? '' : signe}
</form>
<p class="mu c2" style="margin-top:22px">${esc(M.nomM)}${M.adr ? ' · ' + esc(M.adr) : ''}${M.tel ? ' · ' + esc(M.tel) : ''}${M.mail ? ' · ' + esc(M.mail) : ''}</p>
</main>
${lecture || pasIcs ? '' : `<script>
(function(){
var fm=document.getElementById('fm'),err=document.getElementById('err'),go=document.getElementById('go');
/* IBAN : groupé par 4 pendant la frappe, contrôle de la clé */
var ib=document.getElementById('f-iban'),ex=document.getElementById('ibanEx');
function cle(i){if(!/^[A-Z]{2}\\d{2}[A-Z0-9]{10,30}$/.test(i))return false;var r=(i.slice(4)+i.slice(0,4)).replace(/[A-Z]/g,function(c){return String(c.charCodeAt(0)-55);}),m=0;for(var k=0;k<r.length;k++)m=(m*10+(+r[k]))%97;return m===1;}
function majIban(){var i=ib.value.replace(/[\\s.-]/g,'').toUpperCase();if(!i){ex.textContent='';return;}ex.textContent=cle(i)&&(i.slice(0,2)!=='FR'||i.length===27)?'✅ IBAN valide':(i.length<15?'':'⚠ Cet IBAN ne semble pas juste : vérifiez-le sur votre RIB.');}
ib.addEventListener('input',majIban);ib.addEventListener('blur',function(){ib.value=ib.value.replace(/[\\s.-]/g,'').toUpperCase().replace(/(.{4})/g,'$1 ').trim();majIban();});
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
  var manque=[].slice.call(fm.querySelectorAll('[required]')).filter(function(x){return x.type==='checkbox'?!x.checked:!String(x.value).trim();});
  if(manque.length){manque[0].focus();return montre(manque[0].type==='checkbox'?'Cochez les cases au-dessus de la signature.':'Complétez les cases obligatoires (marquées *).');}
  if(!cle(ib.value.replace(/[\\s.-]/g,'').toUpperCase())){ib.focus();return montre('L’IBAN n’est pas valide : recopiez-le depuis votre RIB.');}
  if(trace<60)return montre('Signez dans le cadre prévu, avec le doigt ou la souris.');
  var o={};new FormData(fm).forEach(function(v,k){o[k]=v;});o.autorise=!!fm.autorise.checked;o.habilite=!!fm.habilite.checked;o.banqueB2b=!!(fm.banqueB2b&&fm.banqueB2b.checked);o.signature=cv.toDataURL('image/png');
  go.disabled=true;go.textContent='Envoi…';
  try{var r=await fetch('/api/mandat-sepa/${esc(token)}',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify(o)});var j=await r.json().catch(function(){return{};});
    if(!r.ok)throw new Error(j.error||'Envoi impossible : réessayez.');location.reload();}
  catch(x){go.disabled=false;go.textContent='✍️ Signer le mandat';montre(x.message||'Pas de réseau : réessayez.');}
});
})();
</script>`}
</body></html>`;
}

function alerteTexte(d) {
  const r = d.reponse || {};
  return `Mandat de prelevement SEPA signe : ${r.raisonSociale || d.entreprise} (${d.type || 'CORE'}, RUM ${d.rum}). A enregistrer dans Qonto : CRM > Plateaux repas > Mandats SEPA.`;
}

/* export pour la banque (une ligne par mandat signé) */
function csv(L) {
  const q = v => /[";\n]/.test(String(v ?? '')) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v ?? '');
  const lignes = [['RUM', 'Date de signature', 'Type', 'Débiteur', 'Adresse', 'Code postal', 'Ville', 'Pays', 'Titulaire du compte', 'IBAN', 'BIC', 'E-mail', 'Signataire', 'Statut']];
  for (const d of L) if (d.reponse) { const r = d.reponse; lignes.push([d.rum, String(d.signeLe || '').slice(0, 10), d.type || 'CORE', r.raisonSociale, r.adresse, r.cp, r.ville, r.pays, r.titulaire, r.iban, r.bic, d.email, r.signNom, STATUTS[d.statut] || d.statut]); }
  return '﻿' + lignes.map(l => l.map(q).join(';')).join('\r\n') + '\r\n';
}

module.exports = { TYPES, STATUTS, PAYS, LETTRE_DEFAUT, ibanValide, ibanJoli, ibanMasque, bicValide, icsNet, icsValide, rum, nettoyerEnvoi, creancier, lettreTexte, emailHtml, mentions, conditions, lireReponse, pageHtml, alerteTexte, csv };
