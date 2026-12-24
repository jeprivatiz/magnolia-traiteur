'use strict';
/*
 * E-mail de relance habillé Magnolia (Jean-Luc, 2026-12-08) : en-tête avec logo, couleurs vert foncé / crème / or,
 * bouton vers le devis et pied avec les coordonnées. Le MÊME html sert à l'envoi (Brevo) et à l'aperçu
 * « Le mail tel que le client le recevra » du Suivi client : ce que l'équipe voit est exactement ce que le client reçoit.
 */
const { coordMagnolia } = require('./compte-client');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const URL_RE = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/g;

/* paragraphe : texte échappé, retours à la ligne, adresses web cliquables */
function paragraphe(p, lien, liens = []) {
  const parts = []; let i = 0;
  for (const m of p.matchAll(URL_RE)) {
    parts.push(esc(p.slice(i, m.index)));
    const u = m[0], devis = lien && u === lien;
    parts.push(`<a href="${esc(u)}" style="color:#1d3b2f;font-weight:600;text-decoration:underline">${devis ? 'consulter votre devis en ligne' : liens.some(x => x.lien === u) ? 'consulter ce devis en ligne' : esc(u)}</a>`);
    i = m.index + u.length;
  }
  parts.push(esc(p.slice(i)));
  return `<p style="margin:0 0 14px">${parts.join('').replace(/\n/g, '<br>')}</p>`;
}

/* cadre Magnolia autour d'un contenu html déjà prêt (logo, en-tête, pied) : relances, devis, accusé de réception */
function cadre({ contenu = '', R = {}, siteUrl = '' } = {}) {
  const M = coordMagnolia(R, siteUrl);
  const www = /^www\./.test(M.site) ? M.site : 'www.' + M.site;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#efe9dc;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;color:#22312a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#fffdf8;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.08)">
<tr><td style="padding:24px 34px 16px;border-bottom:3px solid #b08a4f">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
  <td valign="middle" width="70"><img src="${esc(M.logo)}" alt="${esc(M.nomM)}" width="58" style="display:block;max-width:58px;height:auto"></td>
  <td valign="middle"><div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#1d3b2f;letter-spacing:.5px">${esc(M.nomM)}</div><div style="font-size:11px;letter-spacing:2.5px;text-transform:uppercase;color:#b08a4f;margin-top:2px">Traiteur · Événements</div></td>
  </tr></table></td></tr>
<tr><td style="padding:24px 34px 8px;font-size:15px;line-height:1.6">${contenu}<!--pied--></td></tr>
<tr><td style="padding:16px 34px 20px;border-top:1px solid #eadfc8;font-size:12px;line-height:1.6;color:#55605a" align="center">${[M.tel && `📞 <a href="tel:${esc(M.tel.replace(/\s/g, ''))}" style="color:#1d3b2f;text-decoration:none;font-weight:600">${esc(M.tel)}</a>`, M.mail && `<a href="mailto:${esc(M.mail)}" style="color:#55605a">${esc(M.mail)}</a>`, M.site && `<a href="https://${esc(www)}" style="color:#1d3b2f;font-weight:600">${esc(www)}</a>`].filter(Boolean).join(' &nbsp;·&nbsp; ')}</td></tr>
</table>
<p style="font-size:11px;color:#8a8d85;margin:14px 0 0">${esc(M.nomM)} · Livraison sur Paris et toute l’Île-de-France</p>
</td></tr></table></body></html>`;
}

/* texte = message relu dans le cadre « Relancer » ; lien = adresse du devis (bouton) si la relance porte sur un devis */
function emailHtml({ texte = '', R = {}, siteUrl = '', lien = '', bouton = 'Consulter mon devis', apres = '', liens = [] } = {}) {
  const corps = String(texte || '').replace(/\r/g, '').trim().split(/\n{2,}/).map(p => paragraphe(p, lien, liens)).join('');
  /* `liens` : relance qui porte sur plusieurs devis, un bouton chacun [{ lien, bouton }] */
  const un = (lien, bouton) => `<p style="margin:22px 0 14px;text-align:center"><a href="${esc(lien)}" style="background:#1d3b2f;color:#fff;padding:14px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:16px">${esc(bouton)}</a></p>`;
  const btn = liens.length ? liens.map(x => un(x.lien, x.bouton)).join('') : lien ? un(lien, bouton) : '';
  return cadre({ contenu: corps + apres + btn, R, siteUrl }); /* apres : html déjà prêt (photo du cadeau de la dernière offre) */
}

module.exports = { emailHtml, cadre };
