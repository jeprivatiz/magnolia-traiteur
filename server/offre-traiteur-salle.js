'use strict';
/*
 * « Besoin d'un traiteur ? −10 % » (Jean-Luc, 2026-12-17) : dans l'e-mail du devis de LIEU envoyé aux clients 1001 Salles / ABC Salles,
 * un pavé accrocheur propose notre traiteur avec 10 % de réduction et un bouton « Demander mon devis traiteur ».
 * Le bouton ouvre le formulaire « Demander un devis » du site, déjà rempli (prénom, nom, téléphone, e-mail, date, invités, code postal du lieu) ;
 * le client coche ce qu'il veut (ou l'écrit) et reçoit son devis comme tous les clients du site, avec les 10 % déjà appliqués.
 * L'offre est posée sur le devis du lieu (champ `offreTraiteur` : pct, jusqu'au, lieu) et vaut 30 jours (jamais après la date de l'événement).
 * Plus une ligne de réassurance : note Google 4,9 et « plus de 650 avis de nos clients » (avis du SITE, jamais présentés comme Google).
 */
const PCT = 10;
const JOURS = 30;

const jour = d => new Date(d).toISOString().slice(0, 10);
/* offre posée sur le devis du lieu : 30 jours, et jamais après l'événement (une date passée ou absente ne la raccourcit pas) */
function poser({ lieu, dateEvt, now = new Date() }) {
  const max = jour(+new Date(now) + JOURS * 864e5), auj = jour(now);
  const jusqu = /^\d{4}-\d{2}-\d{2}$/.test(dateEvt || '') && dateEvt >= auj && dateEvt < max ? dateEvt : max;
  return { pct: PCT, jusqu, lieu: String(lieu?.nom || '').slice(0, 120), cp: String(lieu?.cp || '').replace(/\s/g, '').slice(0, 5), posee: new Date(now).toISOString() };
}
const valide = (o, now = new Date()) => !!(o && +o.pct > 0 && /^\d{4}-\d{2}-\d{2}$/.test(o.jusqu || '') && o.jusqu >= jour(now));

/* lignes du devis traiteur : −pct % sur la nourriture, les boissons et le matériel ; jamais sur la livraison, le personnel,
   un lieu ni un cadeau. PROMOTIONS NON CUMULABLES (Jean-Luc 2026-12-17) : si des lignes portent déjà une offre promo, on garde
   SEULEMENT la plus avantageuse des deux (l'offre promo telle quelle, ou −pct % partout à la place). */
const eligible = l => l && l.type !== 'titre' && !l.livraison && !l.personnel && !l.cadeau && !/^lieu-/.test(l.produit || '') && +(l.puBaseCents ?? l.puCents) > 0;
function appliquer(lignes, pct) {
  const L = lignes || [], q = l => Number(l.qte) || 0;
  const remisee = l => eligible(l) && +l.remisePct > 0 && l.puBaseCents != null;
  const promoTot = L.filter(remisee).reduce((t, l) => t + (l.puBaseCents - l.puCents) * q(l), 0);
  const otsTot = L.filter(eligible).reduce((t, l) => t + Math.round((l.puBaseCents ?? l.puCents) * pct / 100) * q(l), 0);
  if (promoTot > 0 && promoTot >= otsTot) return L;
  return L.map(l => {
    if (!eligible(l)) return l;
    const { promo, ...x } = l, base = l.puBaseCents ?? l.puCents;
    return { ...x, puBaseCents: base, remisePct: pct, puCents: Math.round(base * (1 - pct / 100)), offreTraiteur: true };
  });
}

const esc = t => String(t ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const dateFr = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
const lien = (site, token) => `${String(site || '').replace(/\/$/, '')}/traiteur-salle/${encodeURIComponent(token)}`;

/* ligne de réassurance : note Google seule, avis du site à part (PR #449) */
const avisLigne = ({ note = '4,9', nbAvis = '', site = '' }) => `<p style="margin:14px 0 0;font:13px/1.5 Arial,Helvetica,sans-serif;color:#33413a"><span style="color:#d4a017;font-size:15px;letter-spacing:1px">★★★★★</span> <b>${esc(note)}</b> sur Google${nbAvis ? ` · <a href="${esc(String(site).replace(/\/$/, ''))}/temoignages" style="color:#1d3b2f"><b>${esc(nbAvis.replace(/^p/, 'P'))} avis</b> de nos clients</a>` : ''} : ils nous recommandent.</p>`;

/* pavé de l'e-mail du lieu */
function html(o, { token, site, note, nbAvis }) {
  if (!valide(o) || !token) return '';
  const href = lien(site, token);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;background:#1d3b2f;border-radius:10px;border-collapse:separate"><tr><td style="padding:20px 22px;color:#fff">`
    + `<p style="margin:0;font:11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#e0c48f">Le lieu est trouvé, place au menu</p>`
    + `<p style="margin:6px 0 8px;font:700 22px/1.3 Georgia,'Times New Roman',serif;color:#fff">Besoin d’un traiteur ? <span style="color:#e0c48f">−${o.pct} % pour vous</span></p>`
    + `<p style="margin:0 0 10px;font:14px/1.55 Arial,Helvetica,sans-serif;color:#eef2ef">Cocktail dînatoire, buffets antillais, libanais, italien ou chinois, plateaux de fruits de mer, gâteaux, open bar et personnel de service : nous livrons et installons tout${o.lieu ? ` à « ${esc(o.lieu)} »` : ''}, vous n’avez plus qu’à profiter de vos invités.</p>`
    + `<p style="margin:0 0 16px;font:14px/1.55 Arial,Helvetica,sans-serif;color:#eef2ef">Parce que vous réservez votre lieu chez nous, <b style="color:#fff">${o.pct} % de réduction sur le traiteur</b>, jusqu’au ${esc(dateFr(o.jusqu))}. Cochez ce qui vous fait envie : votre devis arrive aussitôt, réduction déjà appliquée.</p>`
    + `<p style="margin:0 0 14px;font:12px/1.4 Arial,Helvetica,sans-serif;color:#c9d6cf">Offre non cumulable avec d’autres promotions.</p><a href="${esc(href)}" style="background:#b08a4f;color:#fff;padding:13px 22px;text-decoration:none;border-radius:6px;display:inline-block;font:700 15px Arial,Helvetica,sans-serif">Demander mon devis traiteur −${o.pct} %</a>`
    + `</td></tr></table>${avisLigne({ note, nbAvis, site })}`;
}
const texte = (o, { token, site, note, nbAvis }) => valide(o) && token
  ? `\n\nBesoin d’un traiteur ? ${o.pct} % de réduction sur le traiteur jusqu’au ${dateFr(o.jusqu)}. Offre non cumulable avec d’autres promotions. Demandez votre devis : ${lien(site, token)}\n★★★★★ ${note || '4,9'} sur Google${nbAvis ? ' · ' + nbAvis.replace(/^p/, 'P') + ' avis de nos clients' : ''}.`
  : '';

/* phrase des devis traiteur et des alertes */
const phrase = o => `${o.pct} % de réduction sur le traiteur, offerts parce que vous avez réservé ${o.lieu ? '« ' + o.lieu + ' »' : 'votre lieu'} chez nous`;

module.exports = { PCT, JOURS, poser, valide, appliquer, html, texte, phrase, lien, avisLigne };
