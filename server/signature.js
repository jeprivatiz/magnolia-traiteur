'use strict';
/*
 * Signature commune de TOUS les e-mails envoyés aux clients (Jean-Luc, 2026-12-12) :
 * sous le nom du commercial (Prénom NOM) et son portable, le logo Magnolia (Mon entreprise › logo),
 * cliquable vers le site (Mon entreprise › Site internet, magnoliatraiteur.fr).
 * Le logo est en adresse complète (SITE_URL) pour s'afficher dans Gmail, Outlook, l'iPhone…
 * Sans commercial connu : « L’équipe Magnolia Traiteur » + le téléphone de Magnolia, puis le logo.
 *
 * Utilisation : le wrapper de brevo.sendEmail (server/index.js) signe chaque e-mail, sauf `equipe: true` ou `signature: false`.
 * Un gabarit peut indiquer où mettre la signature avec <!--signature--> ; sinon elle va à la fin du message
 * (avant </body>), et l'ancienne signature « L’équipe Magnolia Traiteur (+ téléphone) » en fin de paragraphe est retirée.
 */
const { coordMagnolia } = require('./compte-client');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MARQUE = '<!--mg-signature-->';
const PLACE = '<!--signature-->';
/* MT doré sur fond transparent (Jean-Luc 2026-12-12 : le logo de Mon entreprise a un fond blanc, « pas beau » sur le crème) */
const LOGO = '/brand/monogramme-or.png';

/* 06 12 34 56 78 (ou +33 6 12 34 56 78 → 06 12 34 56 78) */
function telFr(t) {
  let d = String(t || '').replace(/[^\d+]/g, '');
  if (/^\+33\d{9}$/.test(d)) d = '0' + d.slice(3);
  else if (/^0033\d{9}$/.test(d)) d = '0' + d.slice(4);
  return /^0\d{9}$/.test(d) ? d.replace(/(\d{2})(?=\d)/g, '$1 ') : String(t || '').trim();
}

/* adresse du site affichée et lien du logo */
function siteDe(M) {
  const s = M.site || 'magnoliatraiteur.fr';
  const www = /^www\./i.test(s) ? s : 'www.' + s;
  return { www, url: 'https://' + www };
}

/* qui = { nom, portable } d'un membre de l'équipe, ou null (l'équipe) */
function blocHtml(qui, { R = {}, siteUrl = '' } = {}) {
  const M = coordMagnolia(R, siteUrl), S = siteDe(M);
  const nom = qui?.nom ? String(qui.nom).trim() : '';
  const tel = telFr(nom ? (qui.portable || M.tel) : M.tel);
  const lignes = [
    `<div style="font-size:16px;font-weight:700;color:#1d3b2f">${esc(nom || 'L’équipe ' + M.nomM)}</div>`,
    nom ? `<div style="font-size:13px;color:#b08a4f;letter-spacing:.5px">${esc(M.nomM)}</div>` : '',
    tel ? `<div style="font-size:14px;margin-top:2px"><a href="tel:${esc(tel.replace(/\s/g, ''))}" style="color:#1d3b2f;text-decoration:none;font-weight:600">${nom && qui.portable ? '📱' : '📞'} ${esc(tel)}</a></div>` : '',
  ].filter(Boolean).join('');
  return `${MARQUE}<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;line-height:1.45;color:#22312a"><tr><td style="padding:0 0 10px">${lignes}</td></tr><tr><td><a href="${esc(S.url)}" target="_blank" title="${esc(M.nomM)} · ${esc(S.www)}" style="text-decoration:none"><img src="${esc(String(siteUrl || '').replace(/\/$/, '') + LOGO)}" alt="${esc(M.nomM)} · ${esc(S.www)}" width="72" height="61" style="display:block;width:72px;max-width:72px;height:61px;border:0;background:transparent"></a></td></tr><tr><td style="padding-top:4px"><a href="${esc(S.url)}" target="_blank" style="font-size:12px;color:#1d3b2f;font-weight:600;text-decoration:none">${esc(S.www)}</a></td></tr></table>`;
}

function blocTexte(qui, { R = {}, siteUrl = '' } = {}) {
  const M = coordMagnolia(R, siteUrl), S = siteDe(M);
  const nom = qui?.nom ? String(qui.nom).trim() : '';
  const tel = telFr(nom ? (qui.portable || M.tel) : M.tel);
  return ['--', nom || 'L’équipe ' + M.nomM, nom ? M.nomM : '', tel, S.url].filter(Boolean).join('\n');
}

/* ancienne signature « L’équipe Magnolia Traiteur » (+ téléphone) en fin de paragraphe : remplacée par la nouvelle */
const VIEILLE_HTML = /(?:<br\s*\/?>\s*)?L[’']équipe Magnolia Traiteur\s*(?:<br\s*\/?>\s*(?:<(?:a|b|strong|span)\b[^>]*>\s*)*(?:📞\s*)?\+?\d[\d .]{8,17}\d(?:\s*<\/(?:a|b|strong|span)>)*)?\s*(?=<\/p>|<\/div>\s*$|$)/g;
const VIEILLE_TEXTE = /\n+L[’']équipe Magnolia Traiteur(?:\n\**\+?\d[\d .]{8,17}\d\**)?\s*$/;

function sansVieille(html) {
  return String(html).replace(VIEILLE_HTML, '').replace(/<p\b[^>]*>\s*<\/p>/g, '');
}

/* pose la signature dans un e-mail html déjà prêt (une seule fois) */
function inserer(html, bloc) {
  const h = String(html || '');
  if (!h || h.includes(MARQUE)) return h;
  if (h.includes(PLACE)) return sansVieille(h.split(PLACE)[0]) + bloc + h.split(PLACE).slice(1).join('');
  const s = sansVieille(h);
  /* gabarit en cadre (MRL.cadre…) : dans la carte, juste avant le pied de page */
  const pied = s.indexOf('<!--pied-->');
  if (pied >= 0) return s.slice(0, pied) + bloc + s.slice(pied);
  const fin = s.lastIndexOf('</body>');
  if (fin >= 0) return s.slice(0, fin) + `<div style="max-width:640px;margin:0 auto;padding:0 34px">${bloc}</div>` + s.slice(fin);
  return s + bloc;
}

function insererTexte(texte, bloc) {
  const t = String(texte || '');
  if (!t || t.includes('\n--\n')) return t;
  return t.replace(VIEILLE_TEXTE, '') + '\n\n' + bloc;
}

module.exports = { blocHtml, blocTexte, inserer, insererTexte, sansVieille, telFr, MARQUE, PLACE };
