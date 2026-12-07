'use strict';
/* Pages du site activées / désactivées (Jean-Luc, 2026-12-07) : Back-office › Pages du site.
   - pages fixes (La boutique, Entreprises, La maison…) : liste `pagesOff` des réglages du site (site/reglages) ;
   - univers du catalogue (Lieux, Saveurs du monde…) : le statut de la rubrique (« masque »), le même que l'interrupteur du Catalogue.
   Une page désactivée disparaît des menus (ordinateur + téléphone), du pied de page, de l'accueil et de la recherche ;
   son adresse mène à l'accueil. L'équipe connectée la voit encore avec ?apercu (bouton « Voir » du back-office). */

const PAGES = [
  { chemin: '/boutique', nom: 'La boutique', ou: 'Menu du haut, pied de page' },
  { chemin: '/entreprises', nom: 'Entreprises', ou: 'Menu du haut, menu du téléphone, pied de page, accueil' },
  { chemin: '/maison', nom: 'La maison', ou: 'Menu du haut, menu du téléphone, pied de page, accueil' },
  { chemin: '/temoignages', nom: 'Avis clients', ou: 'Menu du haut, menu du téléphone, pied de page' },
  { chemin: '/zone-de-livraison', nom: 'Nos zones de livraison', ou: 'Menu du haut, menu du téléphone, pied de page' },
  { chemin: '/comment-commander', nom: 'Comment commander', ou: 'Menu du téléphone, pied de page, accueil' },
  { chemin: '/blog', nom: 'Nos reportages (blog)', ou: 'Menu du téléphone, pied de page' },
  { chemin: '/contact', nom: 'Contact', ou: 'Menu du téléphone, pied de page' },
  { chemin: '/brochure', nom: 'La brochure', ou: 'Bandeau du haut, menu du téléphone' },
  { chemin: '/anniversaire', nom: 'Anniversaire', ou: 'Hors menu (page de publicité Google Ads)' },
];
const CHEMINS = new Set(PAGES.map(p => p.chemin));

const seg = href => { const h = String(href || '').trim(); if (!h.startsWith('/') || h.startsWith('//')) return ''; return h.split(/[?#]/)[0].split('/')[1] || ''; };
/* liste nettoyée des pages fixes désactivées */
const pagesOff = R => [...new Set((Array.isArray(R?.pagesOff) ? R.pagesOff : []).filter(x => CHEMINS.has(x)))];
const rubriqueOff = (c, s) => !!s && !!c?.rubriques?.some(r => r.slug === s && r.statut === 'masque');
/* page fixe désactivée : toute l'adresse et ses sous-pages (/blog/…, /brochure, /telecharger-la-brochure…) */
function fixeOff(c, href) {
  const s = seg(href); if (!s) return false;
  const off = pagesOff(c?.reglages);
  if (off.includes('/' + s)) return true;
  if (off.includes('/brochure') && /^(telecharger-la-brochure|brochure\.pdf|envoyer-la-brochure)$/.test(s)) return true;
  if (off.includes('/entreprises') && /^(entreprise|traiteur-entreprises?)$/.test(s)) return true;
  if (off.includes('/anniversaire') && /^(anniversaires|traiteur-anniversaire|fete-anniversaire)$/.test(s)) return true;
  return false;
}
/* lien vers une page désactivée (page fixe, ou univers masqué et tout ce qui est dessous : ancienne règle de lienMasque) */
const lienOff = (c, href) => fixeOff(c, href) || rubriqueOff(c, seg(href));

/* adresse demandée par un visiteur → renvoyée vers l'accueil ? (pages fixes seulement : un univers masqué garde
   sa page « introuvable » d'avant, server/index.js, et ses fiches produits restent ouvertes) */
function redirigeVersAccueil(c, chemin) {
  const p = String(chemin || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return p !== '/' && fixeOff(c, p);
}
/* page fermée aux visiteurs (plan du site) : page fixe désactivée, univers masqué, ou tout /lieux si Lieux est masqué */
function fermee(c, chemin) {
  const p = String(chemin || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/', parts = p.split('/').filter(Boolean);
  if (redirigeVersAccueil(c, p)) return true;
  if (parts[0] === 'lieux') return rubriqueOff(c, 'lieux');
  return parts.length === 1 && rubriqueOff(c, parts[0]);
}

/* les liens restants vers les pages désactivées sont retirés de la page envoyée au visiteur :
   ligne de liste (<li>) ou bouton/vignette → retiré ; lien dans une phrase → le texte reste, sans lien */
const RETIRER = /\b(btn|nav-l|nav-pr|nav-sel|tile|chip|drawer-ent|drawer-broch|top-broch|lnk|u-card|card)\b/;
function retirerLiens(c, html) {
  const off = pagesOff(c?.reglages), rubs = (c?.rubriques || []).filter(r => r.statut === 'masque').map(r => r.slug);
  if (!off.length && !rubs.length) return html;
  const vise = href => fixeOff(c, href) || (() => { const p = String(href).split(/[?#]/)[0].replace(/\/+$/, ''), s = seg(p); return !!s && rubs.includes(s) && (p === '/' + s || s === 'lieux'); })();
  let h = String(html).replace(/<li>\s*<a\b[^>]*\bhref="([^"]*)"[^>]*>[\s\S]*?<\/a>\s*<\/li>/g, (m, href) => vise(href) ? '' : m);
  h = h.replace(/<a\b([^>]*)\bhref="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (m, a1, href, a2, inner) => {
    if (!vise(href)) return m;
    const cls = ((a1 + a2).match(/\bclass="([^"]*)"/) || [])[1] || '';
    return RETIRER.test(cls) || /<(img|video|picture|svg)\b/.test(inner) ? '' : inner;
  });
  return h;
}

module.exports = { PAGES, CHEMINS, pagesOff, fixeOff, lienOff, redirigeVersAccueil, fermee, retirerLiens, seg };
