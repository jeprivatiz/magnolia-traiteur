'use strict';
/* Contrat de dépôt de bols kraft chez les restaurateurs partenaires (Jean-Luc, 2026-12-08) — CRM › Plateaux repas ›
   « Plateaux chez les restaurateurs » › chaque restaurateur › « 📜 Contrat de dépôt des bols kraft ».
   Les plateaux repas sont servis en bols kraft (PR #1042) : Magnolia dépose chez le restaurateur qui prépare nos plats
   un stock de bols kraft vides, par contenance (500 ml, 750 ml, 1 000 ml), saisi dans le back-office. Le restaurateur
   complète et signe en ligne (/depot-bols/:token), comme le contrat de prêt de micro-ondes (server/pret-micro-ondes.js).
   Les quantités sont figées dans le contrat au moment de la signature (un nouveau dépôt = un nouveau contrat).
   Juridiquement : dépôt de marchandises appartenant à Magnolia, à n'utiliser que pour nos commandes. */
const { esc, euros, rid } = require('./util');
const { siretValide, siretJoli, coordMagnolia } = require('./compte-client');

/* les contenances (Jean-Luc, 2026-12-08) ; prix HT d'un bol vide avec couvercle = valeur facturée s'il disparaît (estimation, modifiable) */
const BOLS = [
  { k: '500', l: 'Bol kraft 500 ml', usage: 'entrées, viandes et poissons', prixCents: 25 },
  { k: '750', l: 'Bol kraft 750 ml', usage: 'accompagnements', prixCents: 30 },
  { k: '1000', l: 'Bol kraft 1 000 ml', usage: 'plats complets', prixCents: 35 },
];
const STATUTS = { brouillon: 'Pas encore envoyé', envoye: 'Envoyé, en attente de signature', signe: 'Signé', annule: 'Annulé' };
const DELAI_RESTITUTION_JOURS = 15;

const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());
const net = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const estDate = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
const dateLongue = x => x ? new Date(String(x).length === 10 ? x + 'T12:00:00' : x).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
const nb = n => Number(n || 0).toLocaleString('fr-FR');
const entier = (v, max = 100000) => { const n = Math.round(Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'))); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const cents = (v, def) => { if (v === '' || v == null) return def; const n = Math.round(Number(String(v).replace(/\s/g, '').replace(',', '.').replace('€', '')) * 100); return Number.isFinite(n) && n >= 0 && n < 100000 ? n : def; };

/* ce que Magnolia saisit dans le back-office : quantités par contenance, prix d'un bol, date du dépôt */
function nettoyerContrat(b = {}, avant = {}, { aujourdhui = new Date().toISOString().slice(0, 10) } = {}) {
  const q = b.bols || {}, p = b.prix || {}, qa = avant.bols || {}, pa = avant.prix || {};
  const bols = {}, prix = {};
  for (const x of BOLS) {
    bols[x.k] = q[x.k] !== undefined ? entier(q[x.k]) : entier(qa[x.k]);
    prix[x.k] = p[x.k] !== undefined ? cents(p[x.k], pa[x.k] ?? x.prixCents) : (pa[x.k] ?? x.prixCents);
  }
  const date = estDate(b.date) ? b.date : estDate(avant.date) ? avant.date : aujourdhui;
  return {
    ...avant,
    id: avant.id || 'cb' + rid(8),
    token: avant.token || rid(24),
    date, bols, prix,
    email: String(b.email ?? avant.email ?? '').trim().toLowerCase().slice(0, 160),
    statut: avant.statut || 'brouillon',
    creeLe: avant.creeLe || new Date().toISOString(),
  };
}
const totalBols = c => BOLS.reduce((t, x) => t + (Number(c?.bols?.[x.k]) || 0), 0);
const valeurCents = c => BOLS.reduce((t, x) => t + (Number(c?.bols?.[x.k]) || 0) * (Number(c?.prix?.[x.k] ?? x.prixCents) || 0), 0);
const resumeBols = c => BOLS.filter(x => Number(c?.bols?.[x.k]) > 0).map(x => `${nb(c.bols[x.k])} × ${x.k === '1000' ? '1 000' : x.k} ml`).join(', ');

/* les clauses */
function conditions(R = {}, c = {}) {
  const nomM = (R.entreprise || {}).raisonSociale || 'Magnolia Traiteur';
  return [
    ['Objet', `${nomM} (le déposant) met à la disposition du restaurateur signataire (le dépositaire), qui prépare des plats pour ses clients, le stock de bols kraft vides décrit dans ce contrat (nombre de bols par contenance). Ces bols servent uniquement à préparer et conditionner les plats que ${nomM} lui commande.`],
    ['Propriété', `Les bols kraft restent la propriété de ${nomM} tant qu’ils ne sont pas remplis pour une commande de ${nomM}. Le dépositaire ne peut ni les vendre, ni les céder, ni les utiliser pour ses propres clients ou pour un autre donneur d’ordre.`],
    ['Gratuité', `La mise à disposition est gratuite. Le dépositaire ne paie pas les bols utilisés pour les commandes de ${nomM}.`],
    ['Stockage', 'Le dépositaire range les bols dans leurs cartons, dans un endroit propre, sec et à l’abri des nuisibles, conformément aux règles d’hygiène applicables aux emballages alimentaires, et les garde séparés de ses propres emballages.'],
    ['Suivi du stock', `Chaque commande de ${nomM} préparée par le dépositaire est déduite du stock. ${nomM} peut compter les bols restants lors de ses passages, ou demander au dépositaire de les compter ; chaque dépôt, reprise ou comptage lui est confirmé par SMS.`],
    ['Bols manquants', `Si, au comptage, il manque des bols par rapport au stock attendu (dépôts moins les commandes de ${nomM}), ou en cas de perte, de casse ou de vol, ${nomM} facture au dépositaire les bols manquants au prix indiqué dans ce contrat pour chaque contenance.`],
    ['Réassort', `${nomM} complète le stock quand il le juge utile ; chaque nouveau dépôt fait l’objet d’un nouveau contrat ou d’un bon de dépôt confirmé par SMS.`],
    ['Durée et restitution', `Le contrat dure tant que le dépositaire prépare des plats pour ${nomM}. Chacun peut y mettre fin par simple e-mail. Les bols restants sont alors rendus à ${nomM}, ou repris par lui sur rendez-vous, dans les ${DELAI_RESTITUTION_JOURS} jours ; les bols non rendus sont facturés au prix indiqué.`],
    ['Vos données', `Les informations de ce contrat servent uniquement à gérer le dépôt. Vous pouvez y accéder ou les faire corriger en écrivant à ${nomM}.`],
  ];
}

/* les cases que remplit le restaurateur */
const CHAMPS = [
  ['entreprise', '🏪 Votre restaurant', [
    { k: 'raisonSociale', l: 'Raison sociale', req: 1 },
    { k: 'siret', l: 'N° SIRET (14 chiffres)', req: 1, mode: 'numeric', ph: '123 456 789 00012' },
    { k: 'adresse', l: 'Adresse où sont stockés les bols', req: 1, large: 1 },
    { k: 'cp', l: 'Code postal', req: 1, mode: 'numeric' },
    { k: 'ville', l: 'Ville', req: 1 },
  ]],
  ['contact', '👤 La personne à contacter', [
    { k: 'responsable', l: 'Prénom et nom', req: 1 },
    { k: 'tel', l: 'Téléphone portable', req: 1, mode: 'tel' },
    { k: 'email', l: 'E-mail', req: 1, mode: 'email' },
  ]],
];
const SIGNATURE = [
  { k: 'signNom', l: 'Nom du signataire', req: 1 },
  { k: 'signQualite', l: 'Qualité (fonction)', req: 1, ph: 'ex. gérant' },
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
  if (!b.accepte) return { erreur: 'Cochez la case d’acceptation du contrat.' };
  if (!b.recu) return { erreur: 'Cochez la case qui confirme le nombre de bols reçus.' };
  const sig = String(b.signature || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length < 1500) return { erreur: 'Signez dans le cadre prévu (avec le doigt ou la souris).' };
  if (sig.length > 400000) return { erreur: 'La signature est trop lourde : effacez-la et signez à nouveau.' };
  r.signature = sig; r.accepte = true; r.recu = true;
  return { reponse: r };
}

/* le tableau des bols, tel qu'il figure dans le contrat (une ligne par contenance, total en bas) */
function bolsHtml(c = {}) {
  const lignes = BOLS.map(x => {
    const q = Number(c.bols?.[x.k]) || 0, pu = Number(c.prix?.[x.k] ?? x.prixCents) || 0;
    return `<tr${q ? '' : ' class="zero"'}><td><b>${esc(x.l)}</b><br><small class="mu">${esc(x.usage)}</small></td><td class="n"><b>${nb(q)}</b></td><td class="n">${euros(pu)} HT</td></tr>`;
  }).join('');
  return `<section class="c gold"><h2>🥣 Les bols kraft mis à disposition</h2>
    <p style="margin:0 0 10px">Déposés le <b>${esc(dateLongue(c.date))}</b>, vides, avec leurs couvercles.</p>
    <div class="tw"><table class="bt-t"><thead><tr><th>Contenance</th><th class="n">Nombre de bols</th><th class="n">Prix d’un bol manquant</th></tr></thead>
    <tbody>${lignes}</tbody><tfoot><tr><td>Total</td><td class="n"><b>${nb(totalBols(c))} bols</b></td><td class="n">${euros(valeurCents(c))} HT</td></tr></tfoot></table></div>
    <p class="mu" style="margin:10px 0 0">Mise à disposition gratuite. Les bols restent la propriété de Magnolia Traiteur et ne servent qu’à nos commandes.</p></section>`;
}

/* l'e-mail : court, avec le bouton vers le contrat */
function emailHtml({ c = {}, p = {}, R = {}, lien = '', expediteur = '', siteUrl = '' }) {
  const M = coordMagnolia(R, siteUrl);
  const prenom = String(p.contact || '').trim().split(/\s+/)[0];
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#efe9dc;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;color:#22312a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fffdf8;border-radius:6px">
<tr><td style="padding:24px 30px 14px;border-bottom:3px solid #b08a4f"><img src="${esc(M.logo)}" alt="" width="50" style="vertical-align:middle"> <span style="font-family:Georgia,serif;font-size:22px;color:#1d3b2f;vertical-align:middle">${esc(M.nomM)}</span></td></tr>
<tr><td style="padding:20px 30px 6px;font-size:15px;line-height:1.6">
<p style="margin:0 0 12px">Bonjour${prenom ? ' ' + esc(prenom) : ''},</p>
<p style="margin:0 0 12px">Comme convenu, ${esc(M.nomM)} met à votre disposition un stock de bols kraft pour préparer nos plats : <b>${esc(resumeBols(c) || '—')}</b>, soit <b>${nb(totalBols(c))} bols</b>.</p>
<p style="margin:0 0 12px">Merci de vérifier, compléter et signer en ligne le contrat de dépôt (2 minutes) avec le bouton ci-dessous.</p>
<p style="margin:16px 0 0"><b>${esc(expediteur || M.nomM)}</b><br><span style="color:#55605a">${esc(M.nomM)}${M.tel ? ' · ' + esc(M.tel) : ''}</span></p></td></tr>
<tr><td style="padding:18px 30px 26px" align="center"><a href="${esc(lien || '#')}" style="background:#1d3b2f;color:#fff;padding:15px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:16px">✍️ Vérifier et signer le contrat de dépôt</a></td></tr>
</table></td></tr></table></body></html>`;
}
const smsTexte = (c, lien) => `Magnolia Traiteur : contrat de depot de ${totalBols(c)} bols kraft (${resumeBols(c)}) a verifier et signer : ${lien}`;

/* la page en ligne : à remplir, ou signée (lecture seule) */
function pageHtml({ c = {}, p = {}, R = {}, token = '', siteUrl = '', equipe = false }) {
  const M = coordMagnolia(R, siteUrl), r = c.reponse || null, lecture = !!r;
  const val = k => r ? r[k] : ({ raisonSociale: p.nom, responsable: p.contact, tel: p.tel, email: c.email || p.email, signNom: p.contact })[k] || '';
  const champ = f => {
    const v = val(f.k), id = 'f-' + f.k;
    if (lecture) return `<div class="f${f.large ? ' l' : ''}"><span>${esc(f.l)}</span><b>${f.k === 'siret' ? esc(siretJoli(v)) : esc(v) || '—'}</b></div>`;
    return `<div class="f${f.large ? ' l' : ''}"><label for="${id}">${esc(f.l)}${f.req ? ' <i>*</i>' : ''}</label><input name="${f.k}" id="${id}" value="${esc(v)}"${f.req ? ' required' : ''}${f.mode === 'email' ? ' type="email"' : f.mode === 'tel' ? ' type="tel" inputmode="tel"' : f.mode === 'numeric' ? ' inputmode="numeric"' : ''}${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}></div>`;
  };
  const sec = ([, titre, champs]) => `<section class="c"><h2>${titre}</h2><div class="g">${champs.map(champ).join('')}</div></section>`;
  const conds = `<section class="c"><h2>📜 Conditions du dépôt</h2><ol class="cd">${conditions(R, c).map(([t, x]) => `<li><b>${esc(t)}.</b> ${esc(x)}</li>`).join('')}</ol></section>`;
  const signe = lecture
    ? `<section class="c"><h2>✍️ Signature</h2><div class="g"><div class="f"><span>Signataire</span><b>${esc(r.signNom)}</b></div><div class="f"><span>Qualité</span><b>${esc(r.signQualite)}</b></div></div>
      <p class="ok">☑ « J’ai lu et j’accepte le contrat de dépôt » · ☑ « Je confirme avoir reçu ${nb(totalBols(c))} bols kraft »</p>
      <p>Signé en ligne le ${esc(new Date(c.rempliLe || Date.now()).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' }))}${equipe && c.rempliIp ? ` <small class="mu">(adresse IP ${esc(c.rempliIp)})</small>` : ''}</p>
      <img class="sig" src="${esc(r.signature)}" alt="Signature"></section>`
    : `<section class="c"><h2>✍️ Signature</h2><div class="g">${SIGNATURE.map(champ).join('')}</div>
      <label class="ck"><input type="checkbox" name="recu" required> Je confirme avoir reçu ${esc(resumeBols(c) || 'les bols indiqués')}, soit ${nb(totalBols(c))} bols kraft.</label>
      <label class="ck"><input type="checkbox" name="accepte" required> J’ai lu et j’accepte le contrat de dépôt : les bols restent la propriété de ${esc(M.nomM)} et ne servent qu’à ses commandes.</label>
      <p class="mu">Signez dans le cadre, avec le doigt ou la souris :</p>
      <div class="pad"><canvas id="pad" width="600" height="190" aria-label="Cadre de signature"></canvas><button type="button" id="padX" class="lnk">Effacer</button></div></section>
      <p id="err" class="err" role="alert" hidden></p>
      <button type="submit" class="bt" id="go">✍️ Signer le contrat de dépôt</button>`;
  const titre = lecture ? 'Contrat de dépôt de bols kraft signé' : 'Contrat de dépôt de bols kraft';
  const parties = `<section class="c"><h2>🤝 Entre</h2><p style="margin:0;line-height:1.6"><b>${esc(M.nomM)}</b>${M.E.forme ? ', ' + esc(M.E.forme) : ''}${M.E.siret ? ', SIRET ' + esc(siretJoli(M.E.siret) || M.E.siret) : ''}${M.adr ? ', ' + esc(M.adr) : ''}, le déposant,<br>et <b>${esc(val('raisonSociale') || 'le restaurant signataire')}</b>, le dépositaire${lecture && r.signNom ? `, représenté par ${esc(r.signNom)} (${esc(r.signQualite)})` : ''}.</p></section>`;
  const annule = c.statut === 'annule' ? '<section class="c"><h2>Contrat annulé</h2><p>Ce contrat a été annulé par Magnolia Traiteur.</p></section>' : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(titre)} · ${esc(M.nomM)}</title>
<style>
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#f4eee2;font-family:Jost,Poppins,-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#22312a;font-size:16px}
main{max-width:860px;margin:0 auto;padding:18px 14px 60px}
.hd{background:#1d3b2f;color:#fff;border-radius:16px;padding:22px 24px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.hd img{width:54px;height:54px;border-radius:50%;background:#fff;padding:4px}.hd h1{font-family:Georgia,serif;font-weight:400;font-size:26px;margin:0}.hd p{margin:4px 0 0;color:#e8d6a8;font-size:14px}
.intro{margin:14px 4px 0;line-height:1.55}
.c{background:#fff;border:1px solid #e6dcc6;border-radius:14px;padding:18px 20px;margin-top:14px}
.c h2{font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:#8a6a2f;margin:0 0 12px}
.gold{background:#fffaf0;border-color:#e2c98f}
.g{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px}.f{display:flex;flex-direction:column;gap:5px;min-width:0}.f.l{grid-column:1/-1}
.f label,.f span{font-size:13.5px;font-weight:600;color:#3d4a43}.f i{color:#b3402f;font-style:normal}
.f b{font-weight:500;background:#f8f4ea;border-radius:8px;padding:9px 11px;min-height:40px;word-break:break-word}
.tw{overflow-x:auto}.bt-t{width:100%;border-collapse:collapse;font-size:15px;background:#fff;border-radius:10px;overflow:hidden}
.bt-t th,.bt-t td{padding:10px 12px;border-bottom:1px solid #eee3cc;text-align:left;vertical-align:top}.bt-t th{font-size:12.5px;text-transform:uppercase;letter-spacing:.05em;color:#6d5a33;background:#f6edda}
.bt-t .n{text-align:right;white-space:nowrap}.bt-t tr.zero td{color:#9a9a92}.bt-t tfoot td{background:#1d3b2f;color:#fff;font-weight:700;border:0}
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
@media (max-width:640px){.g{grid-template-columns:1fr}.hd h1{font-size:22px}.c{padding:16px 14px}.bt-t th,.bt-t td{padding:9px 6px;font-size:13.5px}.bt-t th.n{white-space:normal}}
@media print{body{background:#fff}.pr{display:none}.c{break-inside:avoid;border-color:#ccc}.hd{background:#fff;color:#1d3b2f;border:2px solid #1d3b2f}.hd p{color:#8a6a2f}}
</style></head><body><main>
<header class="hd"><img src="${esc(M.logo)}" alt=""><div><h1>${esc(titre)}</h1><p>${esc(M.nomM)} · bols kraft déposés chez nos restaurateurs partenaires</p></div></header>
${lecture ? `<div class="pr"><button type="button" onclick="window.print()">🖨 Imprimer / PDF</button></div>` : `<p class="intro">Bonjour${p.contact ? ' ' + esc(String(p.contact).split(/\s+/)[0]) : ''}, merci de vérifier le nombre de bols kraft déposés chez vous, de compléter et de signer ce contrat. Les cases marquées d’une <b style="color:#b3402f">*</b> sont obligatoires.</p>`}
${annule}
${parties}
${bolsHtml(c)}
<form id="fm" novalidate>
${CHAMPS.map(sec).join('')}
${conds}
${signe}
</form>
<p class="mu c2" style="margin-top:22px">${esc(M.nomM)}${M.adr ? ' · ' + esc(M.adr) : ''}${M.tel ? ' · ' + esc(M.tel) : ''}${M.mail ? ' · ' + esc(M.mail) : ''}</p>
</main>
${lecture || c.statut === 'annule' || token === 'apercu' ? '' : `<script>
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
  var o={};new FormData(fm).forEach(function(v,k){o[k]=v;});o.accepte=!!fm.accepte.checked;o.recu=!!fm.recu.checked;o.signature=cv.toDataURL('image/png');
  go.disabled=true;go.textContent='Envoi…';
  try{var r=await fetch('/api/depot-bols/${esc(token)}',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify(o)});var j=await r.json().catch(function(){return{};});
    if(!r.ok)throw new Error(j.error||'Envoi impossible : réessayez.');location.reload();}
  catch(x){go.disabled=false;go.textContent='✍️ Signer le contrat de dépôt';montre(x.message||'Pas de réseau : réessayez.');}
});
})();
</script>`}
</body></html>`;
}

module.exports = { BOLS, STATUTS, nettoyerContrat, totalBols, valeurCents, resumeBols, conditions, lireReponse, bolsHtml, emailHtml, smsTexte, pageHtml };
