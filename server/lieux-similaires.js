'use strict';
/*
 * « Ces lieux pourraient aussi vous plaire » (Jean-Luc, 2026-12-17 : « très bonne idée, on fonce ») :
 * demande 1001 Salles / ABC Salles pour un de nos lieux → dans l'e-mail du devis, 2 ou 3 lieux du MÊME genre
 * (« si c'est une péniche, c'est une péniche »), assez grands pour le nombre d'invités et MOINS CHERS que le lieu demandé,
 * pour que le client ait plus de choix. Pas de devis en plus : photo, nom, capacité, « à partir de X € TTC », lien vers la page.
 * Exclus : lieux masqués, « Lieu indisponible » (remplacePar), sans prix, le lieu demandé lui-même. Aucun ne convient → pas de cadre.
 * Les slugs choisis sont gardés sur le devis (champ `similaires`) : le cadre revient si le commercial renvoie le devis.
 */
const { prixTtcCents } = require('./lieu-remplace');

/* genres de lieux : même type d'abord, puis même famille (une péniche à quai et une péniche navigante restent des bateaux) */
const FAMILLES = [
  ['Péniche à quai', 'Bateau navigant'],
  ['Loft', 'Appartement'],
  ['Demeure', 'Jardin ou domaine'],
  ['Salle de réception', 'Restaurant', 'Rooftop'],
];
const famille = t => FAMILLES.find(f => f.includes(t)) || (t ? [t] : []);
const N = 4;
/* « dans les mêmes tarifs, voire un peu moins cher » (Jean-Luc 2026-12-17, devis de Lou-Anne LE BIHAN) : jusqu'à 25 % au-dessus du lieu demandé */
const MARGE = 1.25;

/* lieux proposés à la place de `lieu` (déjà le lieu final du devis) ; exclure = lieux à ne jamais proposer (ex. lieu fermé demandé) */
function choisir(lieux, lieu, { invites = 0, exclure = [], n = N } = {}) {
  if (!lieu || !lieu.type) return [];
  const ref = prixTtcCents(lieu);
  if (!(ref > 0)) return [];
  const fam = famille(lieu.type), hors = new Set([lieu.slug, ...exclure.map(l => l?.slug || l)].filter(Boolean));
  const ok = (lieux || []).filter(l => l && l.slug && !hors.has(l.slug) && l.statut !== 'masque' && !l.remplacePar && fam.includes(l.type)
    && prixTtcCents(l) > 0 && prixTtcCents(l) <= ref * MARGE
    && (!(+invites > 0) || +l.capacite >= +invites));
  /* même type avant même famille, puis du moins cher au plus cher (le plus de choix de prix) */
  return ok.sort((a, b) => (a.type === lieu.type ? 0 : 1) - (b.type === lieu.type ? 0 : 1) || prixTtcCents(a) - prixTtcCents(b)).slice(0, n);
}

const esc = t => String(t ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const euros = c => (Math.round(c / 100)).toLocaleString('fr-FR').replace(/\u202f/g, ' ') + ' €';

/* page du devis (/devis/:token et aperçu) : vignettes cliquables, chacune ouvre la page du lieu */
function pageHtml(L) {
  if (!L?.length) return '';
  const carte = l => { const ph = (l.photos || []).find(Boolean);
    return `<a class="ls-c" href="/lieux/${esc(l.slug)}" target="_blank" rel="noopener">${ph ? `<img src="${esc(ph)}" alt="${esc(l.nom)}" loading="lazy">` : '<span class="ls-v"></span>'}<span class="ls-t"><b>${esc(l.nom)}</b><small>${[l.ville, +l.capacite ? 'jusqu’à ' + l.capacite + ' pers.' : ''].filter(Boolean).map(esc).join(' · ')}</small><span>À partir de <b>${euros(prixTtcCents(l))} TTC</b></span><i>Découvrir ce lieu →</i></span></a>`; };
  return `<section class="ls-sim noprint" aria-label="Ces lieux pourraient aussi vous plaire"><p class="eyebrow">Pour vous donner plus de choix</p><h2>Ces lieux pourraient aussi vous plaire</h2><p>Dans le même esprit, pour votre nombre d’invités, à des tarifs proches ou plus doux. Cliquez pour les découvrir ; il suffit de nous répondre pour recevoir leur devis.</p><div class="ls-g">${L.map(carte).join('')}</div></section>`;
}

/* cadre de l'e-mail : une ligne par lieu (photo à gauche, texte à droite), lien vers la page du lieu */
function html(L, site) {
  if (!L?.length) return '';
  const base = String(site || '').replace(/\/$/, '');
  const abs = u => /^https?:\/\//.test(u) ? u : base + (String(u).startsWith('/') ? '' : '/') + u;
  const ligne = l => {
    const href = `${base}/lieux/${l.slug}`, ph = (l.photos || []).find(Boolean);
    return `<tr><td width="132" valign="top" style="padding:8px 12px 8px 0">${ph ? `<a href="${esc(href)}"><img src="${esc(abs(ph))}" alt="${esc(l.nom)}" width="132" height="96" style="display:block;width:132px;height:96px;object-fit:cover;border:0;border-radius:6px"></a>` : ''}</td>`
      + `<td valign="top" style="padding:8px 0"><p style="margin:0 0 3px;font-size:16px;color:#1d3b2f"><b>${esc(l.nom)}</b></p>`
      + `<p style="margin:0 0 3px;color:#5d6661;font-size:13px">${[l.ville, +l.capacite ? 'jusqu’à ' + l.capacite + ' personnes' : ''].filter(Boolean).map(esc).join(' · ')}</p>`
      + `<p style="margin:0 0 6px;font-size:14px">À partir de <b>${euros(prixTtcCents(l))} TTC</b></p>`
      + `<a href="${esc(href)}" style="color:#a8741a;font-size:14px;text-decoration:underline">Découvrir ce lieu</a></td></tr>`;
  };
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;background:#f6f1e8;border:1px solid #e3d9c4;border-radius:10px;border-collapse:separate"><tr><td style="padding:14px 16px">`
    + `<p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#b08a4f">Pour vous donner plus de choix</p>`
    + `<p style="margin:4px 0 4px;font-family:Georgia,serif;font-size:20px;color:#1d3b2f">Ces lieux pourraient aussi vous plaire</p>`
    + `<p style="margin:0 0 6px;color:#5d6661;font-size:13px">Dans le même esprit, pour votre nombre d’invités, à des tarifs proches ou plus doux. Il suffit de nous répondre pour recevoir leur devis.</p>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${L.map(ligne).join('')}</table></td></tr></table>`;
}
const texte = (L, site) => L?.length ? '\n\nCes lieux pourraient aussi vous plaire :\n' + L.map(l => `- ${l.nom}${+l.capacite ? ' (jusqu’à ' + l.capacite + ' pers.)' : ''}, à partir de ${euros(prixTtcCents(l))} TTC : ${String(site || '').replace(/\/$/, '')}/lieux/${l.slug}`).join('\n') : '';

/* lieux gardés sur les devis (slugs) → fiches actuelles, toujours visibles, disponibles et avec un prix.
   Devis 1001 / ABC Salles fait AVANT cette règle (pas de champ `similaires`) : choisis à la volée d'après sa ligne de lieu. */
const PORTAILS = ['1001 salles', 'abc salles'];
function calcules(c, d) {
  if (!d || d.complementaire || d.complements?.length || d.statut === 'accepte' || d.statut === 'refuse' || d.separe === 'traiteur' || !PORTAILS.includes(String(d.canal || '').trim().toLowerCase().replace(/\s+/g, ' '))) return [];
  const ln = (d.lignes || []).find(l => /^lieu-/.test(l.produit || '')), lieu = ln && (c.lieux || []).find(x => 'lieu-' + x.slug === ln.produit);
  return lieu ? choisir(c.lieux, lieu, { invites: +d.evenement?.invites || 0, exclure: [d.lieuRemplace?.deSlug] }).map(l => l.slug) : [];
}
const duDevis = (c, liste) => {
  const vus = new Set(), out = [];
  for (const slug of (liste || []).flatMap(d => d?.similaires || calcules(c, d))) {
    const l = (c.lieux || []).find(x => x.slug === slug);
    if (l && !vus.has(slug) && l.statut !== 'masque' && !l.remplacePar && prixTtcCents(l) > 0) { vus.add(slug); out.push(l); }
  }
  return out.slice(0, N);
};

module.exports = { choisir, html, pageHtml, calcules, texte, duDevis, MARGE, famille, FAMILLES };
