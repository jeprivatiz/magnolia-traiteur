'use strict';
const { ordreDans, allergenesTous, compareRub, parPrix } = require('./catalogue');
/* Interlocuteurs : prénom seul sur le site et la brochure (Jean-Luc, 2026-12-11) — « Stéphanie de Campos » → « Stéphanie » */
const prenomSeul = nom => String(nom || '').trim().split(/\s+/)[0] || '';
const _fs = require('fs'), _path = require('path');
const _logos = new Map();

/* polices Jost + EB Garamond hébergées sur le site (audit téléphone, Jean-Luc 2026-12-10) : avant, chargées chez Google, elles bloquaient
   l'affichage ~0,8 s sur téléphone. Fichiers public/fonts (latin + latin-ext, copiés depuis Google Fonts, licence OFL), déclarations ci-dessous. */
const POLICES = "@font-face{font-family:'EB Garamond';font-style:italic;font-weight:400;font-display:swap;src:url(/fonts/eb-garamond-italic-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'EB Garamond';font-style:italic;font-weight:400;font-display:swap;src:url(/fonts/eb-garamond-italic-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'EB Garamond';font-style:italic;font-weight:500;font-display:swap;src:url(/fonts/eb-garamond-italic-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'EB Garamond';font-style:italic;font-weight:500;font-display:swap;src:url(/fonts/eb-garamond-italic-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'EB Garamond';font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/eb-garamond-normal-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'EB Garamond';font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/eb-garamond-normal-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'EB Garamond';font-style:normal;font-weight:500;font-display:swap;src:url(/fonts/eb-garamond-normal-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'EB Garamond';font-style:normal;font-weight:500;font-display:swap;src:url(/fonts/eb-garamond-normal-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'EB Garamond';font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/eb-garamond-normal-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'EB Garamond';font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/eb-garamond-normal-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'Jost';font-style:normal;font-weight:300;font-display:swap;src:url(/fonts/jost-normal-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'Jost';font-style:normal;font-weight:300;font-display:swap;src:url(/fonts/jost-normal-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'Jost';font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/jost-normal-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'Jost';font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/jost-normal-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'Jost';font-style:normal;font-weight:500;font-display:swap;src:url(/fonts/jost-normal-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'Jost';font-style:normal;font-weight:500;font-display:swap;src:url(/fonts/jost-normal-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'Jost';font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/jost-normal-latin-ext.woff2)  format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}@font-face{font-family:'Jost';font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/jost-normal-latin.woff2)  format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}";
/* audit téléphone (Jean-Luc 2026-12-10) : une vidéo de bandeau /site/…/x.mp4 qui a une version légère x-tel.mp4 la donne aux téléphones */
function telDe(src) { const b = String(src || '').split('?')[0]; if (!/^\/site\/.+\.mp4$/.test(b)) return ''; const t = b.replace(/\.mp4$/, '-tel.mp4'); return logoExiste(t) ? t : ''; }
function vSrc(src) { const t = telDe(src); return t ? { a: '', i: `<source src="${esc(versionne(t))}" type="video/mp4" media="(max-width: 700px)"><source src="${esc(src)}" type="video/mp4">` } : { a: ` src="${esc(src)}"`, i: '' }; }
function logoExiste(src) { if (!src) return false; if (!src.startsWith('/site/')) return true; if (!_logos.has(src)) _logos.set(src, _fs.existsSync(_path.join(__dirname, '..', 'public', src))); return _logos.get(src); }
/* Pages publiques, rendues par le serveur (rapides et bien référencées par Google). */
const { nomFichier } = require('./facture-pdf');
const { esc, euros, dateFr, titreHtml, titreTexte, avecPortion, prenomDe, accordUnite, qteUnite } = require('./util');
const DT_V = require('./regles-traiteur');
const LIVR = require('../public/js/livraison-paliers');
const _euros = euros;
const { prixCourt } = require('./catalogue');
const { regleAcompte } = require('./devis');
const PAY = require('./paiement-devis');
const PC = require('./paiement-carte');
const P4 = require('./paiement-4fois');
const ADR_V = require('./devis-adresses');
const AVN = require('./devis-avenant');
const FAC = require('./factures');
const PROMOS = require('./promos');
const DPH = require('./devis-photos');

const PIZZ = require('../public/js/pizzaiolo.js');
const V = (process.env.RAILWAY_GIT_COMMIT_SHA || '').slice(0, 8) || Date.now().toString(36); /* change à chaque mise en ligne : force le rechargement du CSS et du JS */
const MONO = '<img class="mono" src="/brand/monogramme.svg" alt="" width="40" height="34">';
/* Touche de Noël de l'accueil (Jean-Luc 2026-12-11) : petit bonnet sur le logo, fine neige dorée sur le bandeau vidéo
   vœux discrets et petit Père Noël sur son traîneau entre les spécialités du bandeau vert (à la place des ✳),
   du 1er décembre au 4 janvier inclus (heure de Paris) : tout est retiré le 5 janvier (Jean-Luc), sans intervention.
   Aperçu d'un autre jour : /?jour=AAAA-MM-JJ (même paramètre que la banque d'images). */
const BONNET = '<span class="fetes-bonnet" aria-hidden="true"><svg viewBox="0 0 44 34"><defs><linearGradient id="bnR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c8333b"/><stop offset="1" stop-color="#8e1c24"/></linearGradient></defs>'
  + '<path d="M5 25C7 15 13 6.5 23 4.5C30 3 36 6 38 12.5C35 10.5 31.5 10.8 29.6 13.6C31.6 17 33.5 20.5 34.5 23Z" fill="url(#bnR)"/>'
  + '<path d="M23 4.5C30 3 36 6 38 12.5C35 10.5 31.5 10.8 29.6 13.6C27 9.5 25 7 23 4.5Z" fill="#000" opacity=".12"/>'
  + '<rect x="2.5" y="21" width="35" height="8" rx="4" transform="rotate(-7 20 25)" fill="#fbf6ec"/>'
  + '<rect x="2.5" y="21" width="35" height="3" rx="1.5" transform="rotate(-7 20 25)" fill="#fff" opacity=".7"/>'
  + '<circle cx="38.5" cy="14" r="4.2" fill="#fbf6ec"/><circle cx="37.3" cy="12.8" r="1.6" fill="#fff"/></svg></span>';
function noelAccueil(jour) {
  const j = /^\d{4}-\d{2}-\d{2}$/.test(jour || '') ? jour : jourParis();
  const m = +j.slice(5, 7), d = +j.slice(8, 10);
  if (m === 12) return { voeux: d <= 25 ? 'Joyeux Noël et belles fêtes de fin d’année' : 'Belles fêtes de fin d’année' };
  if (m === 1 && d <= 4) return { voeux: `Bonne et heureuse année ${j.slice(0, 4)}` };
  return null;
}

const icon = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  bag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12H6.2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18M3 12h18M3 17h18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
};

/* Instagram (Jean-Luc 2026-11-27) : logo visible en en-tête, sur l'accueil et en pied de page ; lien = Photos & textes › Coordonnées › Instagram */
const IG_GLYPHE = '<rect x="3" y="3" width="18" height="18" rx="5.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.3" cy="6.7" r="1.15" fill="currentColor"/>';
icon.insta = `<svg viewBox="0 0 24 24" aria-hidden="true">${IG_GLYPHE}</svg>`;
/* logo en couleurs officielles (dégradé) */
const igCouleur = (id = 'igd') => `<svg class="ig-logo" viewBox="0 0 24 24" aria-hidden="true"><defs><radialGradient id="${id}" cx="30%" cy="107%" r="150%"><stop offset="0" stop-color="#fdf497"/><stop offset=".05" stop-color="#fdf497"/><stop offset=".45" stop-color="#fd5949"/><stop offset=".6" stop-color="#d6249f"/><stop offset=".9" stop-color="#285AEB"/></radialGradient></defs><rect width="24" height="24" rx="6" fill="url(#${id})"/><g transform="translate(2.4 2.4) scale(.8)" color="#fff">${IG_GLYPHE}</g></svg>`;
const igCompte = url => '@' + (String(url || '').replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() || 'magnoliatraiteur');
const igLien = (R, cls, contenu, label = true) => R.instagram ? `<a class="${cls}" href="${esc(R.instagram)}" target="_blank" rel="noopener"${label ? ` aria-label="Instagram ${esc(igCompte(R.instagram))} (nouvel onglet)"` : ''}>${contenu}</a>` : '';
const rubHref = r => '/' + r.slug;
const prodHref = p => p.formatDe ? `/${p.rubrique}/${p.formatDe}?format=${p.slug}` : '/' + p.rubrique + '/' + p.slug;
/* effet « vidéo » (zoom lent) sur les photos des grands bandeaux ; 3 mouvements différents selon la page. Réglage : Photos & textes du site */
/* Jean-Luc (2026-12-02) : petit drapeau du pays à droite de l'origine, dans la parenthèse du nom des plateaux
   (« Plateau Fiesta de Valence (espagnol 🇪🇸) »). Dessinés en SVG : les drapeaux emoji ne s'affichent pas sur Windows.
   Antillais : drapeau français (Antilles françaises). */
const DRAP = (() => {
  const b = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
  const fr = b(0, 0, 1, 2, '#002395') + b(1, 0, 1, 2, '#fff') + b(2, 0, 1, 2, '#ED2939');
  return {
    français: fr, antillais: fr,
    espagnol: b(0, 0, 3, 2, '#AA151B') + b(0, .5, 3, 1, '#F1BF00'),
    japonais: b(0, 0, 3, 2, '#fff') + '<circle cx="1.5" cy="1" r=".6" fill="#BC002D"/>',
    chinois: b(0, 0, 3, 2, '#DE2910') + '<path d="M.5 .25l.12.37h.38l-.31.23.12.37-.31-.23-.31.23.12-.37-.31-.23h.38z" fill="#FFDE00"/>',
    indien: b(0, 0, 3, .67, '#FF9933') + b(0, .67, 3, .66, '#fff') + b(0, 1.33, 3, .67, '#138808') + '<circle cx="1.5" cy="1" r=".2" fill="none" stroke="#000080" stroke-width=".05"/>',
    /* Népal : drapeau à deux pointes (seul drapeau non rectangulaire), centré, avec la lune et le soleil blancs */
    népalais: '<path d="M.8 .08 2.22 .98H1.36L2.22 1.92H.8z" fill="#DC143C" stroke="#003893" stroke-width=".1" stroke-linejoin="round"/><circle cx="1.12" cy=".62" r=".14" fill="#fff"/><circle cx="1.14" cy="1.5" r=".17" fill="#fff"/>',
    /* plateaux froids du monde (Jean-Luc, 2026-12-02) */
    italien: b(0, 0, 1, 2, '#009246') + b(1, 0, 1, 2, '#fff') + b(2, 0, 1, 2, '#CE2B37'),
    grec: [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => b(0, i * 2 / 9, 3, 2 / 9, i % 2 ? '#fff' : '#0D5EAF')).join('') + b(0, 0, 10 / 9, 10 / 9, '#0D5EAF') + b(4 / 9, 0, 2 / 9, 10 / 9, '#fff') + b(0, 4 / 9, 10 / 9, 2 / 9, '#fff'),
    américain: [0, 1, 2, 3, 4, 5, 6].map(i => b(0, i * 4 / 13, 3, 2 / 13, '#B22234')).join('') + [0, 1, 2, 3, 4, 5].map(i => b(0, (i * 4 + 2) / 13, 3, 2 / 13, '#fff')).join('') + b(0, 0, 1.2, 14 / 13, '#3C3B6E'),
    thaïlandais: b(0, 0, 3, 2, '#A51931') + b(0, 1 / 3, 3, 4 / 3, '#F4F5F8') + b(0, 2 / 3, 3, 2 / 3, '#2D2A4A'),
    marocain: b(0, 0, 3, 2, '#C1272D') + '<path d="M1.5 .55l.26.8-.68-.5h.84l-.68.5z" fill="none" stroke="#006233" stroke-width=".07" stroke-linejoin="round"/>',
    norvégien: b(0, 0, 3, 2, '#BA0C2F') + b(.75, 0, .5, 2, '#fff') + b(0, .75, 3, .5, '#fff') + b(.875, 0, .25, 2, '#00205B') + b(0, .875, 3, .25, '#00205B'),
    libanais: b(0, 0, 3, 2, '#ED1C24') + b(0, .5, 3, 1, '#fff') + '<path d="M1.5 .62l.32.55h-.2l.26.3H1.14l.26-.3h-.2z" fill="#00A651"/>',
  };
})();
const drapeau = o => DRAP[o] ? ` <svg class="drap${o === 'népalais' ? ' drap-np' : ''}" viewBox="${o === 'népalais' ? '.72 0 1.58 2' : '0 0 3 2'}" width="${o === 'népalais' ? 10 : 18}" height="12" role="img" aria-label="drapeau ${esc(o)}"><title>${esc(o)}</title>${DRAP[o]}</svg>` : '';
const avecDrapeau = html => String(html).replace(/\((français|antillais|espagnol|japonais|chinois|indien|libanais|népalais|italien|grec|américain|thaïlandais|marocain|norvégien)\)/g, (m, o) => `<span class="orig">(${o}${drapeau(o)})</span>`);
const kb = (c, photo, cle = '') => photo && c.reglages?.effetBandeaux !== false ? ` kb kb${[...String(cle)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 3 + 1}` : '';
/* « Description sous la photo » : **gras**, lignes « - … » = puces (groupées en une liste), ligne vide = petit espace */
const PUCE = /^[-•]\s+/;
/* pluriel d'une unité : « 3 plateaux », « 5 gâteaux », « 4 pièces » ; « lot de 6 » et mots déjà au pluriel inchangés */
const plurUnite = (u, n) => accordUnite(n, u);
/* contenu de portion qui n'est qu'un poids (« 250 g ») : « par portion de 250 g » après le prix ; sinon entre parenthèses */
const poidsSeul = t => /^\d+(,\d+)?\s*(g|kg|gr|cl|l)$/i.test(String(t || '').trim());
const { texteSousPhoto } = require('./fiches-sans-texte');
function sousPhotoHtml(lignes) {
  const fort = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*\*/g, '');
  let h = '', puces = [];
  const ferme = () => { if (puces.length) h += `<ul class="sp-puces">${puces.map(t => `<li>${fort(t)}</li>`).join('')}</ul>`; puces = []; };
  for (const t of lignes || []) {
    if (PUCE.test(t)) { puces.push(t.replace(PUCE, '')); continue; }
    ferme();
    h += t ? `<p>${fort(t)}</p>` : '<p class="sp-vide" aria-hidden="true"></p>';
  }
  ferme();
  return h;
}

const img = (src, alt = '', cls = '', attrs = '') => src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async"${cls ? ` class="${cls}"` : ''} ${attrs}>` : `<div class="noimg ${cls}" aria-hidden="true">${MONO}</div>`;

/* Google Ads : Google Consent Mode v2 (Jean-Luc, 2026-12-04). Sur chaque page, AVANT tout le reste : tout est « refusé » par défaut ;
   un choix déjà fait (6 mois) est appliqué aussitôt. La balise gtag.js elle-même n'est téléchargée par site.js qu'après « Accepter ». */
const ADS_RE = /^AW-\d{6,14}$/, LAB_RE = /^[A-Za-z0-9_-]{4,64}$/;
/* conversions Google Ads réglables dans Back-office › Photos & textes : [clé du réglage, attribut data-conv-…, libellé] */
const CONVERSIONS = [
  ['conversionDemande', 'demande', 'Demande de devis envoyée (et commande de plateaux repas)'],
  ['conversionContact', 'contact', 'Message envoyé depuis la page Contact'],
  ['conversionAppel', 'appel', 'Clic sur le numéro de téléphone'],
  ['conversionEmail', 'email', 'Clic sur l’adresse e-mail'],
  ['conversionSignature', 'signature', 'Devis signé en ligne (avec son montant TTC)'],
  ['conversionAjout', 'ajout', 'Ajout d’une prestation à « Ma sélection »'],
];
const CONSENT_HEAD = `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',functionality_storage:'granted',security_storage:'granted',wait_for_update:500});gtag('set','ads_data_redaction',true);try{var mgc=JSON.parse(localStorage.getItem('mg_consent'));if(mgc&&Date.now()-mgc.at<157248e5){var mgp=!!(mgc.v===2?mgc.pub:mgc.ads),mgm=!!(mgc.v===2?mgc.mesure:mgc.ads);gtag('consent','update',{ad_storage:mgp?'granted':'denied',ad_user_data:mgp?'granted':'denied',ad_personalization:mgp?'granted':'denied',analytics_storage:mgm?'granted':'denied'})}}catch(e){}</script>`;
function adsTag() { return CONSENT_HEAD; }
function adsConv(R) {
  const S = R.suivi || {}, id = S.googleAdsId;
  if (!ADS_RE.test(id || '')) return '';
  return ` data-ads="${id}"` + CONVERSIONS.map(([k, a]) => LAB_RE.test(S[k] || '') ? ` data-conv-${a}="${id}/${S[k]}"` : '').join('');
}

/* Jean-Luc (2026-11-23) : « plateau de fruits de mer » ne doit jamais être coupé en deux lignes → espaces insécables partout */
const INSECABLES = [[/\b(plateaux?) (de) (fruits) (de) (mer)\b/gi, '$1\u00a0$2\u00a0$3\u00a0$4\u00a0$5'], [/\b(fruits) (de) (mer)\b/gi, '$1\u00a0$2\u00a0$3']];
const insecables = html => INSECABLES.reduce((h, [re, r]) => h.replace(re, r), String(html));
/* Médiathèque (Jean-Luc, 2026-11-27) : une image sans texte alternatif reçoit le nom donné dans la médiathèque (lu par Google) */
const altMedias = (html, noms) => !noms || !Object.keys(noms).length ? html : html.replace(/<img\b[^>]*>/g, tag => {
  const src = (tag.match(/\ssrc="([^"]+)"/) || [])[1]; if (!src || /aria-hidden/.test(tag)) return tag;
  const nom = noms[src.replace(/&amp;/g, '&').split(/[?#]/)[0]]; if (!nom) return tag;
  if (/\salt="[^"]+"/.test(tag)) return tag;
  return /\salt=""/.test(tag) ? tag.replace(/\salt=""/, ` alt="${esc(nom)}"`) : tag.replace(/^<img\b/, `<img alt="${esc(nom)}"`);
});
/* pages désactivées au back-office (server/pages-site.js) : leurs liens sont retirés de toutes les pages */
function layout(...args) { return accelerer(require('./pages-site').retirerLiens(args[0], insecables(altMedias(layoutBrut(...args), args[0]?.medias?.noms)))); }
/* Vitesse sur téléphone (Jean-Luc 2026-12-11, seuil Google LCP < 2,5 s) : rien ne doit passer avant l'image du haut de page.
   1) vidéos de bandeau (data-autoplay) : l'image fixe (poster) s'affiche tout de suite et est préchargée en priorité ;
      le fichier vidéo n'est demandé qu'une fois la page chargée (public/js/site.js « vidéos lancées après le chargement »).
   2) vignettes vidéo et fonds vidéo : leur image fixe n'est chargée qu'à l'approche (vignettes) ou après le chargement (fonds).
   Les vidéos restent toutes : seul le moment où elles se chargent change. */
function accelerer(html) {
  let lcp = '';
  html = html.replace(/<video\b[^>]*>[\s\S]*?<\/video>/g, v => {
    const tag = v.match(/^<video\b[^>]*>/)[0];
    if (/\sdata-autoplay\b/.test(tag) && !/\sdata-suite\b/.test(tag)) {
      const grand = (tag.match(/\sposter="([^"]+)"/) || [])[1] || '';
      /* téléphone : photo = première image de la vidéo légère x-tel.mp4 (x-tel.jpg, 15 à 90 Ko au lieu de 50 à 270 Ko) */
      const telMp4 = (v.match(/<source\s+src="([^"?]+-tel\.mp4)[^"]*"[^>]*max-width: 700px/) || [])[1] || '';
      const telJpg = telMp4 && grand ? telMp4.replace(/\.mp4$/, '.jpg') : '';
      const avecTel = telJpg && logoExiste(telJpg);
      if (!lcp) lcp = avecTel ? { grand, tel: versionne(telJpg) } : grand;
      let out = v.replace(/^<video\b[^>]*>/, t => t.replace(/\sautoplay\b(="")?/, '').replace(/\spreload="[^"]*"/, '').replace(/\ssrc="/, ' data-src="').replace(/>$/, ' preload="none" data-tard>'))
        .replace(/<source\s+src="/g, '<source data-src="');
      if (avecTel) {
        out = out.replace(/^<video\b[^>]*>/, t => t.replace(/\sposter="[^"]*"/, ` data-pg="${grand}" data-pt="${versionne(telJpg)}"`))
          + `<script>(function(v){v.poster=matchMedia('(max-width: 700px)').matches?v.dataset.pt:v.dataset.pg})(document.currentScript.previousElementSibling)</script>`;
      }
      return out;
    }
    if (/\s(data-vignette|data-mer|data-hero-poster)\b/.test(tag)) return v.replace(/^<video\b[^>]*>/, t => t.replace(/\sposter="/, ' data-poster="'));
    return v;
  });
  const hero = html.match(/<a class="hero-p mid"[^>]*>\s*<video[^>]*\sposter="([^"]+)"/);
  if (hero) lcp = hero[1];
  const pre = !lcp ? '' : typeof lcp === 'object'
    ? `<link rel="preload" as="image" href="${lcp.tel}" media="(max-width: 700px)" fetchpriority="high"><link rel="preload" as="image" href="${lcp.grand}" media="(min-width: 701px)" fetchpriority="high">`
    : /^data:/.test(lcp) ? '' : `<link rel="preload" as="image" href="${lcp}" fetchpriority="high">`;
  if (pre) html = html.replace('<link rel="stylesheet" href="/css/site.css', `${pre}\n<link rel="stylesheet" href="/css/site.css`);
  return html;
}
function layoutBrut(c, { title, description = '', body, path = '/', schema = null, bodyClass = '', image = '', head = '', scripts = '', partage = '', conseil = {} }) {
  const R = c.reglages;
  /* « Demander un devis » sur presque toutes les pages (Jean-Luc 2026-12-10) : en haut de l'écran (ordinateur) et dans le menu (téléphone),
     jamais sur Plateaux repas, Ma sélection, l'espace client ni la page d'un devis */
  const avecConseil = conseil !== false && !/^\/(plateaux-repas|ma-selection|espace-client|devis|desinscription|r\/|b\/)/.test(path);
  /* un titre Google qui porte déjà la marque (« … | Magnolia Traiteur ») n'est pas doublé */
  const fullTitle = title ? (/\|\s*Magnolia\b/i.test(title) ? title : `${title} · ${R.nom || 'Magnolia Traiteur'}`) : `${R.nom || 'Magnolia Traiteur'} · Traiteur événementiel`;
  const site = (process.env.SITE_URL || 'https://www.magnoliatraiteur.fr').replace(/\/$/, '');
  const rubs = c.rubriques.filter(r => r.statut !== 'masque' && !r.discret && r.slug !== 'lieux');
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description || R.accueil?.sousTitre || '')}">
<link rel="canonical" href="${esc(site + path)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(partage || description)}">
${image ? `<meta property="og:image" content="${esc(/^https?:\/\//.test(image) ? image : site + image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(partage || description)}">
${image ? `<meta name="twitter:image" content="${esc(/^https?:\/\//.test(image) ? image : site + image)}">` : ''}
<meta name="theme-color" content="#1d3b2f"><meta name="color-scheme" content="light only">
<link rel="icon" href="/brand/monogramme.svg" type="image/svg+xml">
<link rel="apple-touch-icon" sizes="180x180" href="/site-icon-180.png"><meta name="apple-mobile-web-app-title" content="Magnolia Traiteur">
<link rel="preload" href="/fonts/jost-normal-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/eb-garamond-normal-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/eb-garamond-italic-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>${POLICES}</style>
<link rel="stylesheet" href="/css/site.css?v=${V}">
${head}
${process.env.SITE_NOINDEX === '1' ? '<meta name="robots" content="noindex, nofollow">' : ''}
${adsTag(R)}
${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body class="${bodyClass}"${adsConv(R)}>
<a class="skip" href="#contenu">Aller au contenu</a>
<header class="top" data-top>
  <div class="top-bar"><div class="top-bar-in"><span class="top-bar-l">Livraison 7 j/7 sur Paris et toute l’Île-de-France</span>${/^\/entreprises/.test(path) ? '' : P4.site('barre')}
${avecConseil ? `    <button type="button" class="top-devis" data-conseil-ouvrir>${pic('M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5')}<span>Demander un devis</span></button>
` : ''}    <a class="top-broch" href="/brochure">${icon.doc}<span>Télécharger notre brochure</span></a>
    <a class="top-tel" href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${icon.phone}<span>${esc(R.telephone)}</span></a></div></div>
  <div class="top-in">
    <button class="burger" type="button" aria-label="Ouvrir le menu" data-open-menu>${icon.menu}</button>
    <a class="brand" href="/" aria-label="${esc(R.nom)}, accueil">${/\bfetes\b/.test(bodyClass) ? BONNET : ''}${MONO}<span class="brand-txt">Magnolia<small>${esc(R.sousNom || 'Traiteur · Événementiel')}</small></span></a>
    <nav class="nav" aria-label="Principal">
      <button type="button" class="nav-l" data-open-search>${icon.search}<span>Rechercher</span></button>
      <a class="nav-l" href="/boutique">La boutique</a>
      ${lienMasque(c, '/plateaux-repas') ? '' : '<a class="nav-l nav-pr" href="/plateaux-repas">Plateaux repas</a>'}
      <a class="nav-l" href="/entreprises">Entreprises</a>
      <a class="nav-l" href="/lieux">Lieux</a>
      <a class="nav-l" href="/maison">La maison</a>
      <a class="nav-l" href="/temoignages">Avis clients</a>
      <a class="nav-l" href="/zone-de-livraison">Nos zones de livraison</a>
      <a class="nav-l" href="/espace-client" aria-label="Mon espace">${icon.user}<span>Mon espace</span></a>
      ${igLien(R, 'nav-l nav-ig', icon.insta)}
      <a class="nav-sel" href="/ma-selection">${icon.bag}<span>Ma sélection</span><b class="badge" data-sel-count hidden>0</b></a>
    </nav>
  </div>
</header>
<div class="drawer" data-menu hidden>
  <div class="drawer-in" role="dialog" aria-modal="true" aria-label="Menu">
    <div class="drawer-h"><span class="brand-txt">Magnolia<small>${esc(R.sousNom || '')}</small></span><button type="button" class="x" data-close-menu aria-label="Fermer">×</button></div>
    ${avecConseil ? `<button type="button" class="drawer-devis" data-conseil-ouvrir data-close-menu><span><b>Demander un devis</b>Dites-nous ce que vous souhaitez : devis estimatif tout de suite</span></button>` : ''}
    <a class="drawer-broch" href="/brochure">${icon.doc}<span><b>Télécharger notre brochure</b>À feuilleter, imprimer ou télécharger en PDF</span></a>
    <form class="drawer-s" action="/boutique" role="search"><input type="search" name="q" placeholder="Paëlla, DJ, fruits de mer…" aria-label="Rechercher"><button aria-label="Rechercher">${icon.search}</button></form>
    <a class="drawer-ent" href="/entreprises"><span><b>Vous êtes une entreprise ?</b>Cocktails, coffrets à partager, séminaires : votre page</span>${icon.arrow}</a>
    <p class="eyebrow">Nos univers</p>
    <ul class="drawer-l">${rubs.map(r => `<li><a href="${rubHref(r)}">${esc(r.nom)}<span>${c.byRub.get(r.slug)?.length || ''}</span></a></li>`).join('')}${lienMasque(c, '/lieux') ? '' : `<li><a href="/lieux">Lieux de réception<span>${c.lieux.filter(l => l.statut !== 'masque').length}</span></a></li>`}</ul>
    <p class="eyebrow">Magnolia</p>
    <ul class="drawer-l small"><li><a href="/maison">La maison</a></li><li><a href="/comment-commander">Comment commander</a></li><li><a href="/temoignages">Avis clients</a></li>${c.blog?.some(a => !a.specialite) ? '<li><a href="/blog">Nos reportages</a></li>' : ''}<li><a href="/zone-de-livraison">Nos zones de livraison</a></li><li><a href="/contact">Contact</a></li><li><a href="/espace-client">Mon espace client</a></li></ul>
    <a class="drawer-ent drawer-anniv" href="/anniversaire"><span><b>🎂 Votre anniversaire</b>Buffets, gâteau, boissons, serveurs et DJ : tout pour votre fête</span>${icon.arrow}</a>
    ${igLien(R, 'drawer-ig', `${igCouleur('igm')}<span><b>Suivez-nous sur Instagram</b>${esc(igCompte(R.instagram))}</span>`, false)}
    <a class="btn btn-or wide" href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${icon.phone} ${esc(R.telephone)}</a>
  </div>
</div>
<div class="searchlay" data-search hidden>
  <div class="searchlay-in" role="dialog" aria-modal="true" aria-label="Recherche">
    <form action="/boutique" role="search" class="bigsearch" data-live-search>
      ${icon.search}<input type="search" name="q" placeholder="Que recherchez-vous ?" aria-label="Que recherchez-vous ?" autocomplete="off">
      <button type="button" class="mic" data-dictee aria-label="Dicter ma recherche">${icon.mic}</button>
      <button type="button" class="x" data-close-search aria-label="Fermer">×</button>
    </form>
    ${aideRech(R)}
    <div class="sugg-lay" data-sugg><p class="eyebrow">Idées de recherche</p>${suggChips(R, '', c)}</div>
    <div class="live" data-live-results></div>
    ${avecConseil ? rechCons() : /^\/plateaux-repas/.test(path) ? "" : rechCons(false)}
  </div>
</div>
<main id="contenu">${body}</main>
<footer class="foot">
  <div class="foot-in">
    <div class="foot-brand"><a class="brand foot-logo" href="/" aria-label="${esc(R.nom)}, accueil">${MONO}<span class="brand-txt">Magnolia<small>${esc(R.sousNom || 'Traiteur · Événementiel')}</small></span></a><p class="slogan">${esc(R.slogan || '')}</p>
      <a class="btn btn-ghost-light" href="/ma-selection">Composer mon événement</a></div>
    <div><h2>Nos univers</h2><ul>${rubs.map(r => `<li><a href="${rubHref(r)}">${esc(r.nom)}</a></li>`).join('')}<li><a href="/lieux">Lieux de réception</a></li></ul></div>
    <div><h2>Magnolia</h2><ul><li><a href="/boutique">La boutique</a></li><li><a href="/entreprises">Traiteur pour les entreprises</a></li><li><a href="/anniversaire">Traiteur pour votre anniversaire</a></li><li><a href="/ma-selection">Ma sélection</a></li><li><a href="/comment-commander">Comment commander</a></li><li><a href="/zone-de-livraison">Nos zones de livraison</a></li><li><a href="/temoignages">Témoignages</a></li>${c.blog?.some(a => !a.specialite) ? '<li><a href="/blog">Nos reportages (blog)</a></li>' : ''}<li><a href="/maison">La maison Magnolia</a></li><li><a href="/contact">Contact</a></li><li><a href="/espace-client">Mon espace client</a></li></ul></div>
    <div><h2>Nous joindre</h2><ul class="contact"><li><a href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${esc(R.telephone)}</a></li><li><a href="mailto:${esc(R.email)}">${esc(R.email)}</a></li><li>${esc(R.adresse)}</li><li>${esc(R.horaires)}</li></ul>${igLien(R, 'foot-ig', `${igCouleur('igf')}<span>Suivez-nous<b>${esc(igCompte(R.instagram))}</b></span>`, false)}</div>
  </div>
  <div class="foot-bas"><p>${esc(R.mentionPied || '')}</p><p><a href="/mentions-legales">Mentions légales</a> · <a href="/confidentialite">Confidentialité</a> · <a href="/cgv">CGV</a> · <a href="/allergenes">Allergènes</a> · <a href="/cookies">Politique cookies</a> · <a href="#cookies" data-cookies>Gérer mes cookies</a> · © ${new Date().getFullYear()} ${esc(R.nom)}</p></div>
</footer>
${path === '/' ? '' : `<button type="button" class="retour" data-retour aria-label="Revenir à la page précédente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Page précédente</span></button>`}
${/^\/(espace-client|ma-selection)/.test(path) ? '' : `<button type="button" class="partage" data-partage aria-label="Partager cette page">${icon.share}<span>Partager</span></button>`}
${avecConseil ? conseilModal(c, { page: path, nom: conseil?.nom || '', evenement: conseil?.evenement || '', prefill: conseil?.prefill || null, offre: conseil?.offre || null }) : ''}
${P4.site('fenetre')}<div class="toast" data-toast role="status" aria-live="polite"></div>
<script>window.MG=${JSON.stringify({ tel: R.telephone, tarifs: { ...(R.tarifs || {}), livraisonPaliers: LIVR.paliers(R.tarifs), packs: (R.tarifs?.packs || []).map(({ coutCents, ...pk }) => pk) /* prix d'achat des packs jamais côté client */ }, origine: R.origine, evenements: R.evenements, promos: PROMOS.pourSite(c), pizzaiolo: pizzaioloSite(c) }).replace(/</g, '\\u003c')};</script>
<script src="/js/livraison-paliers.js?v=${V}" defer></script>
<script src="/js/pizzaiolo.js?v=${V}" defer></script>
<script src="/js/gateaux.js?v=${V}" defer></script>
<script src="/js/site.js?v=${V}" defer></script>
<script src="/js/voix.js?v=${V}" defer></script>
<script src="/js/vocal.js?v=${V}" defer></script>
${scripts}
</body>
</html>`;
}

/* étiquette Végan / Végétarien (champ produit regime, server/vegetarien.js) */
function regimeTag(p, cls = '') {
  const t = require('./vegetarien').regimeNom(p?.regime);
  return t ? `<span class="regime regime-${esc(p.regime)}${cls ? ' ' + cls : ''}">${p.regime === 'vegan' ? '🌱 ' : '🌿 '}${t}</span>` : '';
}
/* « Nous composons votre buffet végétarien ou végan » (server/composer.js, public/js/site.js « compo ») */
function composerHtml() {
  const { SPECIALITES } = require('./composer');
  return `<details class="compo" data-compo>
    <summary><span class="compo-ico">✨</span><span><b>Nous composons votre buffet végétarien ou végan</b><small>Indiquez le nombre d’invités et votre budget : nous vous proposons un buffet complet en quelques secondes.</small></span><span class="compo-go">Essayer</span><span class="compo-ann-h compo-ann-s" role="button" tabindex="0" data-compo-annuler>✕ Annuler</span></summary>
    <form class="compo-f" data-compo-f novalidate>
      <fieldset class="compo-reg"><legend>Votre buffet</legend>
        <label><input type="radio" name="regime" value="vegan"> 🌱 Végan</label>
        <label><input type="radio" name="regime" value="vegetarien" checked> 🌿 Végétarien</label>
      </fieldset>
      <fieldset class="compo-spe"><legend>Spécialités <small>(une ou plusieurs, aucune = toutes)</small></legend>${SPECIALITES.filter(([v]) => v).map(([v, t]) => `<label><input type="checkbox" name="specialite" value="${esc(v)}"><span>${esc(t)}</span></label>`).join('')}</fieldset>
      <label>Nombre d’invités<input type="number" name="invites" min="10" max="1000" inputmode="numeric" value="20" required></label>
      <div class="compo-bud"><label>Budget TTC<input type="number" name="budget" min="0" step="1" inputmode="decimal" placeholder="ex. 25"></label>
        <label class="compo-bt"><span class="sr">Budget</span><select name="budgetType"><option value="pers">€ par personne</option><option value="total">€ au total</option></select></label></div>
      <div class="compo-bs"><button type="submit" class="btn btn-or compo-b">Composer mon buffet</button><button type="button" class="btn btn-line compo-ann compo-ann-f" data-compo-annuler>✕ Annuler</button></div>
    </form>
    <div class="compo-share"><button type="button" class="compo-share-b" data-compo-partage>📤 Partager ce moteur par SMS, e-mail ou WhatsApp</button></div>
    <div class="compo-r" data-compo-r hidden></div>
  </details>`;
}
/* « Nous composons votre cocktail ou buffet français » (Jean-Luc, 2026-11-29) : même encadré doré que le végétarien,
   options en bandeau défilant tirées de la rubrique Les indispensables (server/composer-francais.js, public/js/site.js « compo ») */
/* spe : page d'une spécialité (Buffet antillais, Jean-Luc 2026-11-29) : « Votre sélection » = Buffet ou Produits à l'unité */
function composerFrancaisHtml(c, { spe = '' } = {}) {
  const CF = require('./composer-francais');
  const cuisine = spe.replace(/^buffet-/, '').replace(/-/g, ' ');
  const carte = spe === CF.CARTE; /* La carte Magnolia (2026-11-30) : repas à l'assiette, pas de buffet */
  const ENT = CF.MOT_ENTREE[spe] || 'Entrée'; /* libanais : « Mezzés » à la place d'« Entrée » (Jean-Luc, 2026-11-30) */
  const CHOIX_SPE = { buffet: `🍽️ Buffet <small>(nos formules ${esc(cuisine)}${/ien$/.test(cuisine) ? 'nes' : 'es'})</small>`, unite: `🥘 ${ENT}, plat, dessert <small>(produits à l’unité)</small>`,
    'unite-ep': `🍛 ${ENT} + plat <small>(produits à l’unité)</small>`, 'unite-pd': '🍰 Plat + dessert <small>(produits à l’unité)</small>', 'unite-e': '🥟 Entrées en assortiment <small>(produits à l’unité)</small>' };
  const choixSpe = CF.ORDRE_CHOIX[spe] || ['buffet', 'unite', 'unite-ep', 'unite-pd', ...(CF.AVEC_ASSORTIMENT.has(spe) ? ['unite-e'] : [])];
  const O = CF.options(c);
  const ouiNon = (name, t, aide) => `<fieldset class="compo-on"><legend>${t}${aide ? ` <small>${aide}</small>` : ''}</legend><label><input type="radio" name="${name}" value="oui"> Oui</label><label><input type="radio" name="${name}" value="non" checked> Non</label></fieldset>`;
  const chip = (p, k) => `<label class="compo-opt" data-href="${esc(prodHref(p))}"${k ? ' aria-hidden="true"' : ''}><input type="checkbox" ${k ? 'tabindex="-1" data-jumeau' : 'name="options"'} value="${esc(p.slug)}">${p.photos?.[0]?.src ? `<img src="${esc(p.photos[0].src)}" alt="" loading="lazy">` : ''}<span><b>${esc(titreTexte(p.titre))}</b><small>${esc(euros(p.prixCents))} / ${esc(p.unite || 'unité')}</small></span></label>`;
  return `<details class="compo compo-fr" data-compo data-compo-api="/api/composer-francais" id="composer">
    <summary><span class="compo-ico">✨</span><span><b>${carte ? 'Nous composons votre menu Magnolia en quelques secondes' : spe ? `Nous composons votre buffet ${esc(cuisine)} en quelques secondes` : 'Nous composons votre cocktail ou buffet français en quelques secondes'}</b><small>Indiquez le nombre d’invités et votre budget : nous vous proposons une réception complète. À vous ensuite de l’enrichir ou de l’alléger à votre goût : c’est simple, rapide, et vous gardez la main sur votre budget.</small></span><span class="compo-go">Essayer</span><span class="compo-ann-h compo-ann-s" role="button" tabindex="0" data-compo-annuler>✕ Annuler</span></summary>
    <form class="compo-f" data-compo-f novalidate>
      <fieldset class="compo-reg compo-sel"><legend>Votre sélection</legend>${carte ? `<input type="hidden" name="spe" value="${esc(spe)}">
        <label><input type="radio" name="formule" value="unite" checked> 🍽️ Entrée, plat, dessert</label>
        <label><input type="radio" name="formule" value="unite-ep"> 🥗 Entrée + plat</label>
        <label><input type="radio" name="formule" value="unite-pd"> 🍰 Plat + dessert</label>
        <label class="compo-sp compo-fro"><input type="checkbox" name="fromage" value="oui" checked> 🧀 Avec fromage <small>(entre le plat et le dessert)</small></label>
        <label class="compo-sp"><input type="checkbox" name="sansPorc" value="oui" data-sans-porc> 🚫 Sans porc</label>` : spe ? `<input type="hidden" name="spe" value="${esc(spe)}">
${choixSpe.map((v, i) => `
        <label><input type="radio" name="formule" value="${v}"${i ? '' : ' checked'}> ${CHOIX_SPE[v]}</label>`).join('')}${CF.AVEC_SANS_PORC.has(spe) ? `
        <label class="compo-sp"><input type="checkbox" name="sansPorc" value="oui" data-sans-porc> 🚫 Sans porc <small>(avec les choix à l’unité)</small></label>` : ''}` : `
        <label><input type="radio" name="formule" value="aperitif"> 🥂 Cocktail apéritif <small>(avant un repas)</small></label>
        <label><input type="radio" name="formule" value="dinatoire" checked> 🍸 Cocktail dînatoire <small>(15 pièces et plus)</small></label>
        <label><input type="radio" name="formule" value="buffet"> 🍽️ Buffet</label>`}
      </fieldset>
      <label>Nombre d’invités<input type="number" name="invites" min="10" max="2000" inputmode="numeric" value="30" required></label>
      <div class="compo-bud"><label>Budget TTC<input type="number" name="budget" min="0" step="1" inputmode="decimal" placeholder="ex. 40"></label>
        <label class="compo-bt"><span class="sr">Budget</span><select name="budgetType"><option value="pers">€ par personne</option><option value="total">€ au total</option></select></label></div>
      ${carte ? `<fieldset class="compo-art"><legend>🍽️ Art de la table <small>assiettes, couverts et verres pour chaque invité : idéal pour un mariage</small></legend><label><input type="radio" name="artTable" value="oui" checked> Oui, une belle table complète</label><label><input type="radio" name="artTable" value="non"> Non merci</label></fieldset>` : ''}
      <div class="compo-ons">${ouiNon('boissons', 'Boissons', '(softs)')}${CF.BIERE_SPE[spe] ? ouiNon('biere', '🍺 Bière', `(${CF.BIERE_NOM[spe]})`) : ''}${CF.AVEC_PLANTEUR.has(spe) ? ouiNon('planteur', '🍹 Planteur', '(maison, 1 litre)') : ''}${ouiNon('vin', 'Vin')}${ouiNon('personnel', 'Personnel', '(service)')}</div>
      ${O.length ? `<fieldset class="compo-opts"><legend>Options <small>touchez une option pour la découvrir et l’ajouter (Les indispensables)</small></legend><div class="compo-defile" data-compo-defile><div class="compo-defile-t">${O.map(p => chip(p, 0)).join('')}${O.map(p => chip(p, 1)).join('')}</div></div></fieldset>` : ''}
      <div class="compo-bs"><button type="submit" class="btn btn-or compo-b">Composer ma réception</button><button type="button" class="btn btn-line compo-ann compo-ann-f" data-compo-annuler>✕ Annuler</button></div>
    </form>
    <div class="compo-share"><button type="button" class="compo-share-b" data-compo-partage>📤 Partager ce moteur par SMS, e-mail ou WhatsApp</button></div>
    <div class="compo-r" data-compo-r hidden></div>
  </details>`;
}
/* stock des plateaux repas (Jean-Luc, 2026-12-05, server/stock-plateaux.js) : épuisé, compteur à 10 et moins, alerte clignotante à 5 et moins */
function stockHtml(p, cls = 'stk') {
  const SP = require('./stock-plateaux'), e = SP.etat(p);
  if (!e || !(e.epuise || e.compteur)) return '';
  /* plateau de la semaine : « Plus que [N] plateaux à la vente », le nombre dans un petit carré */
  if (e.semaine && !e.epuise) return `<p class="${cls} stk-sem${e.alerte ? ' stk-alerte' : ''}" role="status">Plus que <b class="stk-n">${e.restants}</b> ${e.restants > 1 ? 'plateaux' : 'plateau'} à la vente</p>`;
  return `<p class="${cls}${e.epuise ? ' stk-epuise' : e.alerte ? ' stk-alerte' : ''}" role="status"><span aria-hidden="true">${e.epuise ? '⛔' : e.alerte ? '🔥' : '📦'}</span> ${esc(SP.texte(e))}</p>`;
}
function card(p, c, { rubNom = true, vedette = false, diapo = false, pave = '', href = '' } = {}) {
  const r = c.rubriques.find(x => x.slug === p.rubrique);
  /* plateau « bientôt disponible » (champ `bientot`, ex. le plateau népalais en attendant sa carte) : pas de prix */
  const { prix, unite } = p.bientot ? { prix: 'Bientôt disponible', unite: '' } : prixCourt(p, euros);
  const ph = p.photos?.[0];
  /* carte « en vedette » (notre champagne André Diligent sur La cave de Magnolia) : grande photo et texte complet */
  if (vedette) return `<a class="card card-vedette" href="${prodHref(p)}" data-card data-rub="${esc([p.rubrique, ...(p.autresRubriques || [])].join(' '))}" data-prix="${p.prixCents ?? ''}" data-ordre="${p.ordre ?? 0}" data-titre="${esc(p.titre || '')}">
    <div class="card-img">${img(ph?.src, ph?.alt || titreTexte(p.titre))}</div>
    <div class="card-b"><p class="eyebrow">Notre champagne de récoltant</p><h3>${titreHtml(p.titre)}</h3>${(p.description?.length ? p.description : [p.extrait]).filter(Boolean).slice(0, 3).map(l => `<p>${esc(l)}</p>`).join('')}
    <div class="card-f"><span class="prix">${esc(prix)} <small>${esc(unite)}</small>${require('./champagne-formats').formatsDe(c, p).filter(f => f.slug !== p.slug).map(f => `<span class="prix-fmt">${esc(euros(f.prixCents))} <small>/ ${esc(f.unite)}${f.contenance ? ` (${esc(f.contenance)})` : ''}</small></span>`).join('')}</span><span class="btn btn-or">Découvrir et commander ${icon.arrow}</span></div></div>
  </a>`;
  return `<a class="card${require('./stock-plateaux').etat(p)?.epuise ? ' card-off' : ''}" href="${esc(href || prodHref(p))}" data-card${p.regime ? ` data-regime="${esc(p.regime)}"` : ''} data-rub="${esc([p.rubrique, ...(p.autresRubriques || [])].join(' '))}" data-prix="${p.prixCents ?? ''}" data-ordre="${p.ordre ?? 0}" data-titre="${esc(p.titre || '')}">
    <div class="card-img">${pave ? `<span class="card-pave">${esc(pave)}</span>` : ''}${p.video?.src ? `<video class="card-v" muted loop playsinline preload="none" disablepictureinpicture aria-label="${esc(titreTexte(p.titre))}" poster="${esc(p.video.poster || ph?.src || '')}" data-vignette="${esc(p.video.src)}"></video>` : diapo || p.diapo ? cardDiapo(p, ph) : img(ph?.src, ph?.alt || titreTexte(p.titre))}${rubNom && r ? `<span class="tag">${esc(r.nom)}</span>` : ''}${regimeTag(p)}${require('./stock-plateaux').etat(p)?.epuise ? '<span class="card-epuise">Tous nos plateaux ont été commandés</span>' : ''}</div>
    <div class="card-b"><h3>${p.rubrique === 'plateaux-repas' ? avecDrapeau(titreHtml(p.titre)) : titreHtml(p.titre)}</h3><p>${esc(trunc(p.extrait, 110))}</p>${stockHtml(p)}
    <div class="card-f"><span class="prix">${esc(prix)} <small>${esc(unite)}</small></span><span class="more">Découvrir ${icon.arrow}</span></div></div>
  </a>`;
}
/* Carte « formule » (page Couscous party, Jean-Luc 2026-12-05) : grande photo, badge, deux cases (viandes, idéal pour), prix TTC
   et bouton ; la formule vedette (le royal) en vert. Champ produit `formule` { badge, cases: [[titre, texte]], bouton, vedette }. */
function cardFormule(p) {
  const F = p.formule || {}, ph = p.photos?.[0];
  const { prix, unite } = prixCourt(p, euros);
  return `<a class="cf${F.vedette ? ' cf-vedette' : ''}" href="${esc(prodHref(p))}" data-card data-titre="${esc(p.titre || '')}">
    <div class="cf-img">${p.video?.src ? `<video class="card-v" muted loop playsinline preload="none" disablepictureinpicture aria-label="${esc(titreTexte(p.titre))}" poster="${esc(p.video.poster || ph?.src || '')}" data-vignette="${esc(p.video.src)}"></video>` : img(ph?.src, ph?.alt || titreTexte(p.titre))}${F.badge ? `<span class="cf-badge">${esc(F.badge)}</span>` : ''}${regimeTag(p)}</div>
    <div class="cf-b"><h3>${titreHtml(p.titre)}</h3>
    <div class="cf-cases">${(F.cases || []).map(([t, x]) => `<div><b>${esc(t)}</b><span>${esc(x)}</span></div>`).join('')}</div>
    ${F.poids ? `<p class="cf-poids">Environ <b>${esc(F.poids)}</b> par personne</p>` : ''}
    <p class="cf-prix"><b>${esc(prix)}</b> <small>${esc(unite)}</small>${p.min > 1 ? `<span>dès ${p.min} personnes</span>` : ''}</p>
    <span class="btn ${F.vedette ? 'btn-or' : 'btn-vert'} cf-btn">${esc(F.bouton || 'Découvrir')} ${icon.arrow}</span></div>
  </a>`;
}
/* Vignettes animées (Jean-Luc, 2026-11-29, page Cocktails & buffets français) : les vraies photos de la fiche (4 au plus)
   se succèdent en fondu, chacune avec un zoom lent (public/js/site.js « diaporama des vignettes », site.css « .diapo »).
   Une seule photo : le zoom lent seul. Pas de vidéo générée, pas d'effet gadget. */
function cardDiapo(p, ph) {
  const L = (p.photos || []).filter(x => x?.src && !/photo-a-venir|\.svg/.test(x.src)).filter((x, i, a) => a.findIndex(y => y.src === x.src) === i).slice(0, 4);
  if (L.length < 2) return img(ph?.src, ph?.alt || titreTexte(p.titre));
  return `<span class="diapo" data-diapo>${L.map((x, i) => img(x.src, i ? '' : (x.alt || titreTexte(p.titre)), i ? '' : 'on', i ? 'aria-hidden="true"' : '')).join('')}</span>`;
}
const trunc = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };

/* liste des univers dans l'ordre du back-office (Lieux à la place de sa rubrique) : choix « Nos univers » du pavé de recherche sur téléphone */
function universListe(c) {
  const lieux = { slug: 'lieux', nom: 'Lieux de réception', href: '/lieux', photo: c.lieux[0]?.photos?.[0] };
  /* un univers à spécialités (Saveurs du monde) est remplacé par ses spécialités : Paëlla party, Buffet libanais… (un seul clic pour le client) */
  const l = c.rubriques.filter(r => r.statut !== 'masque' && !r.discret).flatMap(r => r.slug === 'lieux' ? [lieux]
    : sousVisibles(r).length ? sousVisibles(r).map(x => ({ slug: r.slug + '/' + x.slug, nom: String(x.nom || '').split(' · ')[0], href: `/${r.slug}/${x.slug}`, photo: x.photo, prods: prodsDeSous(c, r, x.slug) }))
    : [{ slug: r.slug, nom: r.nom, href: rubHref(r), photo: r.photoAccueil || r.photo || r.bandeauPhoto, prods: c.byRub.get(r.slug) || [] }]);
  return l.some(u => u.slug === 'lieux') || c.rubriques.some(r => r.slug === 'lieux' && r.statut === 'masque') ? l : [...l, lieux];
}
/* Vignette « La carte Magnolia » : sur une table ronde de mariage, un menu en carton se relève, s'ouvre sur
   « Entrée · Plat · Dessert », se referme et se repose, en boucle (Jean-Luc, 2026-11-24). Dessiné en HTML/CSS (pas d'image),
   animé en CSS (public/css/site.css, bloc « cm- »), mis en pause hors de l'écran (public/js/site.js), fixe et ouvert si animations réduites. */
const FLEUR_MENU = '<svg viewBox="0 0 40 40" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M20 30c-3-5-3-12 0-19 3 7 3 14 0 19z"/><path d="M20 30c-6-2-10-7-11-14 6 2 10 7 11 14z"/><path d="M20 30c6-2 10-7 11-14-6 2-10 7-11 14z"/><path d="M20 30c-5 1-10-1-13-5 5-1 10 1 13 5z"/><path d="M20 30c5 1 10-1 13-5-5-1-10 1-13 5z"/><path d="M20 30v5"/></g></svg>';
const MENU_TABLE = `<span class="cm-scene" aria-hidden="true"><span class="cm-ombre"></span><span class="cm-livre">
<span class="cm-page cm-dedans"><span class="cm-cadre"><i class="cm-l">Entrée</i><i class="cm-sep"></i><i class="cm-l">Plat</i><i class="cm-sep"></i><i class="cm-l">Dessert</i></span></span>
<span class="cm-couv"><span class="cm-page cm-avant"><span class="cm-cadre">${FLEUR_MENU}<b>Menu</b><small>Magnolia</small></span></span><span class="cm-page cm-arriere"><span class="cm-cadre"><small>Le repas</small><b>servi à table</b>${FLEUR_MENU}</span></span></span>
</span></span>`;
/* Vignettes d'univers vivantes (Jean-Luc, 2026-11-24) : une courte vidéo en boucle, muette, par-dessus la photo de la vignette.
   Vraies vidéos libres de droits (sources : data/credits-videos-accueil.md), jamais d'IA. Fichiers dans public/site/v/accueil :
   <nom>.mp4 (H.264, 4:5, sans son) et <nom>.jpg (image d'attente). Chargées et jouées seulement quand la vignette est à l'écran
   (public/js/site.js, « vignettes vidéo ») ; image fixe si l'utilisateur a demandé moins d'animations. Une vignette sans fichier garde sa photo. */
const VIDEOS_ACCUEIL = {
  'cocktails-buffets': 'cocktail', boissons: 'boissons', 'traiteur-vegetarien-vegan': 'vegetarien', 'animations-salees': 'barbecue',
  personnel: 'personnel', indispensables: 'photobooth', 'petits-dejeuners': 'petit-dejeuner', douceurs: 'churros',
  'musique-animations': 'dj', lieux: 'soiree-dansante', 'grand-large': 'huitres', 'coffrets-plateaux': 'coffrets', 'plateaux-repas': 'plateaux-repas', 'mobilier-a-la-location': 'mobilier',
  /* Saveurs du monde = galerie de 10 cuisiniers d'âge mûr qui défilent, un par traiteur (« Dix traiteurs, une seule maison »), en cuisine (Jean-Luc 2026-11-27) */
  'saveurs-du-monde': 'saveurs-chefs',
  /* pas une rubrique : grande vignette de la page /anniversaire (voir univers()) */
  anniversaire: 'anniversaire',
};
const _empreintes = new Map();
/* ?v= change dès que le fichier change : sinon téléphones et navigateurs gardent l'ancienne vidéo 30 jours en cache */
function versionne(f) { if (!_empreintes.has(f)) { try { _empreintes.set(f, `${f}?v=${require('crypto').createHash('md5').update(_fs.readFileSync(_path.join(__dirname, '..', 'public', f))).digest('hex').slice(0, 8)}`); } catch { _empreintes.set(f, f); } } return _empreintes.get(f); }
/* vidéo envoyée par Jean-Luc au back-office (Catalogue › rubrique › « Vidéo de la vignette », 2026-11-27) : passe devant celle du code ; vide = vidéo d'origine */
const videoPerso = r => { const u = String(r?.videoVignette || '').trim(); return /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u) ? u : ''; };
function videoAccueil(slug, r) {
  const perso = videoPerso(r);
  if (perso) return `<video class="tile-v" muted loop playsinline preload="metadata" disablepictureinpicture aria-hidden="true" src="${esc(perso)}#t=0.1" data-vignette="${esc(perso)}"></video>`;
  const n = VIDEOS_ACCUEIL[slug], src = n && `/site/v/accueil/${n}.mp4`;
  if (!src || !logoExiste(src)) return '';
  const v = versionne;
  return `<video class="tile-v" muted loop playsinline preload="none" disablepictureinpicture aria-hidden="true" poster="${v(`/site/v/accueil/${n}.jpg`)}" data-vignette="${v(src)}"></video>`;
}
function univers(c) {
  /* vignette vidéo = la vidéo seule, son image d'attente vient de la vidéo (pas de photo dessous, Jean-Luc 2026-11-24) */
  /* vignette sans photo d'accueil : la photo du bandeau de la rubrique (Mobilier et matériel à la location, Jean-Luc 2026-11-25) ; une vidéo d'accueil passe toujours devant */
  /* la vignette Lieux prend la place de la rubrique « lieux » (ordre du back-office) */
  const vLieux = videoAccueil('lieux', c.rubriques.find(r => r.slug === 'lieux'));
  const lieux = `<a class="tile" href="/lieux">${vLieux || img(c.lieux[0]?.photos?.[0], '')}<span class="tile-t"><b>Lieux de réception</b><small>${c.lieux.filter(l => l.statut !== 'masque').length} lieux à privatiser</small></span></a>`;
  const rubs = c.rubriques.filter(r => r.statut !== 'masque' && !r.discret);
  /* Saveurs du monde : seule vignette animée, un petit globe qui tourne sur fond de verdure (Jean-Luc, 2026-11-24) */
  /* depuis le 2026-11-27, la vidéo des cuisiniers passe avant le globe (le globe reste si le fichier manque) */
  /* provenance de chaque cuisinier, en petit en haut à droite, changée au milieu de chaque fondu (vidéo de 26 s : un visage toutes les 2,6 s, Jean-Luc 2026-11-27) */
  /* ordre des visages (Jean-Luc 2026-12-05) : libanais, antillais, chinois d'abord, le français en dernier ; doit suivre l'ordre de saveurs-chefs.mp4 */
  const TAGS_CHEFS = ['Traiteur libanais', 'Traiteur antillais', 'Traiteur chinois', 'Traiteur espagnol', 'Traiteur maghrébin', 'Traiteur indien', 'Traiteur népalais', 'Traiteur africain', 'Traiteur italien', 'Traiteur japonais', 'Traiteur français'];
  const globe = r => { if (videoAccueil(r.slug, r)) return `<a class="tile" href="${rubHref(r)}">${videoAccueil(r.slug, r)}${videoPerso(r) ? '' : `<span class="tile-tag" data-tags='${esc(JSON.stringify(TAGS_CHEFS))}' data-pas="2.6">${TAGS_CHEFS[0]}</span>`}<span class="tile-t"><b>${esc(r.nom)}</b><small>${esc(r.accroche || 'Dix traiteurs, une seule maison')}</small></span></a>`;
    const ids = sousVisibles(r).map(x => (lieuDe(x)?.[2] || []).map(String)).filter(g => g.length).concat([['250']]); // un groupe de pays par spécialité (France en dernier)
    return `<a class="tile vg" href="${rubHref(r)}" data-vg='${esc(JSON.stringify(ids))}'>${img('/site/c/paysages/antilles.webp', '')}<canvas aria-hidden="true"></canvas><span class="tile-t"><b>${esc(r.nom)}</b><small>${esc(r.accroche || 'Dix traiteurs, une seule maison')}</small></span></a>`; };
  /* vignette Anniversaire (Jean-Luc 2026-12-09) : même taille que les autres, juste avant « Les indispensables » (la nourriture d'abord) ;
     vidéo = adultes qui soufflent leurs bougies entourés d'amis, ambiance soirée (public/site/v/accueil/anniversaire.mp4, sources dans data/credits-videos-anniversaire.md) */
  const vAnniv = videoAccueil('anniversaire', null);
  const anniv = vAnniv ? `<a class="tile" href="/anniversaire">${vAnniv}<span class="tile-t"><b>Votre anniversaire</b><small>Tout pour fêter votre anniversaire</small></span></a>` : '';
  const iAnniv = anniv ? (i => i < 0 ? rubs.length : i)(rubs.findIndex(r => r.slug === 'indispensables')) : -1;
  /* photo du plateau sushi (soja au milieu) en vignette de Coffrets et plateaux à partager, animée : lent zoom vers le soja puis
     visite des cases, en boucle (Jean-Luc 2026-12-10) ; elle remplace la vidéo « coffrets » de la vignette. Classe posée d'après le fichier :
     une autre photo choisie au back-office rend la vignette d'avant (vidéo ou photo fixe) */
  const kb = r => /plateau-sushi-vignette/.test(r.photoAccueil || '') ? ' kb-sushi' : '';
  return rubs.map((r, i) => (i === iAnniv ? anniv : '') + (r.slug === 'lieux' ? lieux : r.slug === 'saveurs-du-monde' ? globe(r) : `<a class="tile${kb(r)}" href="${rubHref(r)}">
    ${r.slug === 'carte-magnolia' && !videoPerso(r) ? img(r.photoAccueil || r.photo, '') + MENU_TABLE : kb(r) ? img(r.photoAccueil, '') : videoAccueil(r.slug, r) || img(r.photoAccueil || r.photo || r.bandeauPhoto, '')}<span class="tile-t"><b>${esc(r.nom).replace(/^(Plateaux?) (?=de fruits de mer)/i, '$1<br class="br-m"> ')}</b>${r.accroche ? `<small>${esc(r.accroche)}</small>` : `<small>${c.byRub.get(r.slug)?.length || 0} prestations</small>`}</span></a>`)).join('') + (iAnniv === rubs.length ? anniv : '')
    + (rubs.some(r => r.slug === 'lieux') ? '' : lieux);
}

/* bandeau défilant des logos clients (page Avis clients, et accueil avec lien vers l'avis) */
function bandeLogos(c, { lien = false, titre = '' } = {}) {
  const logos = (c.reglages.logosClients || []).filter(l => logoExiste(l.src));
  if (!logos.length) return '';
  const ids = new Set(c.avis.map(a => a.id));
  return `<section class="bande-clients${titre ? ' accueil' : ''}" aria-label="Ils nous ont fait confiance">${titre ? `<p class="eyebrow center">${esc(titre)}</p>` : ''}<div class="marquee"><div class="marquee-t">${[0, 1].map(k => logos.map(l => {
    /* vitesse (2026-12-11) : petite version du logo (108 px de haut, public/site/avis/x-mini.webp) quand elle existe */
    const mini = /^\/site\/avis\/[^/]+\.(png|jpe?g|webp)$/i.test(l.src) && !/-mini\.webp$/.test(l.src) ? l.src.replace(/\.[a-z]+$/i, '-mini.webp') : '';
    const im = `<img src="${esc(mini && logoExiste(mini) ? mini : l.src)}" alt="${k ? '' : esc(l.nom)}" title="${esc(l.nom)}" loading="lazy" decoding="async">`;
    const href = l.avisId && ids.has(l.avisId) ? (lien ? '/temoignages' : '') + '#avis-' + l.avisId : (lien ? '/temoignages' : '');
    return href ? `<a href="${esc(href)}"${!lien ? ` data-avis-lien="${esc(l.avisId)}"` : ''}${k ? ' tabindex="-1" aria-hidden="true"' : ''}>${im}</a>` : `<span${k ? ' aria-hidden="true"' : ''}>${im}</span>`;
  }).join('')).join('')}</div></div></section>`;
}

/* nombre d'avis clients publiés sur le site (recueillis par Magnolia, pas Google), arrondi : 693 → « plus de 650 » (Jean-Luc, 2026-11-28) */
const nbAvisSite = c => { const n = (c.avis || []).filter(a => a.statut !== 'masque').length; return n >= 100 ? `plus de ${Math.floor(n / 50) * 50}` : String(n); };
/* société du client, comme sur l'ancien site ; sans les cases mal remplies (« Particulier », « - », « 1978 »…) ni la répétition du nom */
const societeAvis = a => { const x = String(a.societe || '').trim(); return /^(particulier|priv[ée]|perso|anniversaire|magnolia|[\W\d_]*)$/i.test(x) || x.toLowerCase() === String(a.auteur || '').toLowerCase() ? '' : x; };
const signatureAvis = a => [a.auteur, a.evenement].filter(Boolean).join(' · ');
function avisBloc(c, { temoignagesDabord = false } = {}) {
  const R = c.reglages, a = c.avis.filter(x => x.statut === 'vedette').slice(0, 3);
  const g = R.avisGoogle || {};
  return `<section class="avis band-creme"><div class="wrap avis-in">
    <div class="avis-note"><p class="eyebrow">Avis clients</p><p class="note">${esc(g.note || '4,9')}<small>/5</small></p><p class="stars" aria-label="5 étoiles">★★★★★</p>
    <p>${esc(nbAvisSite(c).replace(/^p/, 'P'))} avis clients vérifiés : mariages, anniversaires et réceptions d’entreprise.</p>
    ${temoignagesDabord /* La maison (Jean-Luc 2026-12-07) : « Voir nos centaines de témoignages » au-dessus, « Lire nos avis Google » en dessous */
    ? `<p class="avis-tem"><a class="lnk" href="/temoignages">Voir nos centaines de témoignages ${icon.arrow}</a></p><p class="row"><a class="btn btn-line" href="${esc(g.url || '#')}" rel="noopener">Lire nos avis Google</a></p></div>`
    : `<p class="row"><a class="btn btn-line" href="${esc(g.url || '#')}" rel="noopener">Lire nos avis Google</a><a class="lnk" href="/temoignages">Tous les témoignages ${icon.arrow}</a></p></div>`}
    <div class="avis-l">${a.map((x, i) => `<figure class="quote${i === 0 ? ' big' : ''}"><blockquote>« ${esc(trunc(x.texte, i === 0 ? 320 : 180))} »</blockquote><figcaption>${esc(signatureAvis(x))}</figcaption></figure>`).join('')}</div>
  </div>
  <div class="logos"><p class="eyebrow center">Ils nous font confiance</p><div class="marquee" aria-label="Clients"><div class="marquee-t">${[0, 1].map(k => (R.logosClients || []).map(l => logoExiste(l.src) ? `<img src="${esc(l.src)}" alt="${k ? '' : esc(l.nom)}" loading="lazy">` : `<span class="logo-nom"${k ? ' aria-hidden="true"' : ''}>${esc(l.nom)}</span>`).join('')).join('')}</div></div></div></section>`;
}

/* ---------- « Demander un devis » : pour le client qui veut être conseillé (Jean-Luc, 2026-12-10) ----------
   À côté de « Composer » sur l'accueil et sur les pages d'arrivée (spécialités, univers), jamais sur Plateaux repas.
   Le bouton ouvre une fenêtre avec un formulaire court ; la demande arrive dans Demandes de devis (conseil: true),
   traitée par un commercial, JAMAIS de devis automatique ; la page d'origine est notée (champ pageOrigine). */
const titreTexteLp = t => String(t || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
/* Budget en mots, pas en tranches chiffrées (Jean-Luc 2026-12-10 : un chiffre limite le devis) ; consigne donnée à l'IA du devis estimatif */
const BUDGETS_IA = { /* le budget choisit seulement la GAMME de ce que le client demande : il n'ajoute JAMAIS de prestation (Jean-Luc 2026-12-16, D-2026-0055) */
  'Je ne sais pas encore': 'Budget non fixé : pour ce qu’il demande, prends une formule de milieu de gamme. N’ajoute rien d’autre.',
  'Petit budget': 'Petit budget : pour ce qu’il demande, prends la formule la plus économique et des quantités justes. N’ajoute rien d’autre.',
  'Au prix du marché': 'Budget au prix du marché : pour ce qu’il demande, prends une formule de milieu de gamme. N’ajoute rien d’autre.',
  'J’ai le budget nécessaire': 'Le client a le budget nécessaire : pour ce qu’il demande, tu peux prendre une formule de bonne gamme, mais n’ajoute AUCUNE autre prestation (ni entrée, ni dessert, ni boisson, ni personnel, ni animation) qu’il n’a pas demandée.',
  'Je verrai selon le devis': 'Le client décidera selon le devis : pour ce qu’il demande, prends une formule de milieu de gamme. N’ajoute rien d’autre.'
};
const BUDGETS_CONSEIL = Object.keys(BUDGETS_IA); /* choix affiché d'office : « Je verrai selon le devis » (Jean-Luc 2026-12-10) */
/* ce que le client souhaite : l'IA s'en sert pour composer le devis estimatif (server/index.js, devisConseil) */
const ENVIES_CONSEIL = ['Cocktail (pièces salées et sucrées)', 'Buffet', 'Antillais', 'Paëlla', 'Chinois', 'Libanais', 'Couscous', 'Traiteur du monde', 'Repas servi à table', 'Plateaux de fruits de mer', 'Animations culinaires', 'Gâteau et desserts', 'Boissons et open bar', 'Personnel de service', 'DJ et animation', 'Lieu de réception'];
/* précision donnée à l'IA pour les bulles de spécialités (server/index.js, devisConseil) */
const ENVIES_IA = { 'Antillais': 'Antillais = notre buffet antillais / spécialités antillaises', 'Paëlla': 'Paëlla = notre paëlla party (paëlla royale ou de la mer)', 'Chinois': 'Chinois = notre buffet chinois / spécialités chinoises', 'Libanais': 'Libanais = notre buffet libanais / spécialités libanaises', 'Couscous': 'Couscous = notre couscous party', 'Traiteur du monde': 'Traiteur du monde = nos Saveurs du monde (cuisines du monde)' };
/* pages Anniversaire et Entreprises (Jean-Luc 2026-12-17, demande R-2026-0076 arrivée vide) : le client DOIT cocher au moins une envie,
   sinon pas de vrai premier devis possible. Même liste que « Demander un devis », plus le petit-déjeuner pour les entreprises. */
ENVIES_IA['Petit-déjeuner ou pause café'] = 'Petit-déjeuner ou pause café = nos petits-déjeuners (viennoiseries, boissons chaudes, jus)';
const ENVIES_ANNIV = ENVIES_CONSEIL;
const ENVIES_ENT = ['Petit-déjeuner ou pause café', 'Cocktail (pièces salées et sucrées)', 'Buffet', 'Repas servi à table', 'Traiteur du monde', 'Antillais', 'Paëlla', 'Chinois', 'Libanais', 'Animations culinaires', 'Gâteau et desserts', 'Boissons et open bar', 'Personnel de service', 'DJ et animation', 'Lieu de réception'];
const ENVIES_FORMULAIRES = [...new Set([...ENVIES_CONSEIL, ...ENVIES_ENT])];
/* « Que souhaitez-vous ? » obligatoire + budget en mots + précisions, dans les formulaires Anniversaire et Entreprises.
   La question reprend en direct le nombre d'invités et la date déjà tapés (site.js, data-env-q). */
function choixEnviesHtml(liste, { qui = 'invités', exemple = '' } = {}) {
  return `<fieldset class="cons-envies env-obl" data-envies><legend><span data-env-q data-qui="${esc(qui)}">Que souhaitez-vous pour votre événement ?</span> <i class="obl">*</i><small>Cochez au moins une case, plusieurs choix possibles : c’est ce qui nous permet de vous envoyer un vrai premier devis.</small></legend><div>${liste.map(e => `<label class="cons-env"><input type="checkbox" name="envies" value="${esc(e)}"><span>${esc(e)}</span></label>`).join('')}</div><p class="cons-err env-err" data-env-err role="alert"></p></fieldset>
    <label>Budget<select name="budget">${BUDGETS_CONSEIL.map(b => `<option${b === 'Je verrai selon le devis' ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
    <label>Précisez si vous le souhaitez <small class="muted">(plats, ambiance, allergies…)</small><textarea name="message" rows="3" maxlength="3000" placeholder="${esc(exemple)}"></textarea></label>
    <p class="env-soi">Vous préférez choisir vous-même vos plats, avec les prix tout de suite ? <a class="lnk" href="/boutique">Composer ma sélection ${icon.arrow}</a></p>`;
}
/* anciennes demandes : « Cuisine du monde » devient « Traiteur du monde » */
const ENVIES_ANCIENNES = { 'Cuisine du monde': 'Traiteur du monde' };
/* cases déjà cochées selon la page d'arrivée */
function enviesDePage(chemin) {
  const m = [[/^\/saveurs-du-monde\/buffet-antillais/, ['Buffet', 'Antillais']], [/^\/saveurs-du-monde\/paella/, ['Paëlla']], [/^\/saveurs-du-monde\/buffet-chinois/, ['Buffet', 'Chinois']], [/^\/saveurs-du-monde\/buffet-libanais/, ['Buffet', 'Libanais']], [/^\/saveurs-du-monde\/couscous/, ['Couscous']], [/^\/saveurs-du-monde\//, ['Buffet', 'Traiteur du monde']], [/^\/cocktails-buffets/, ['Cocktail (pièces salées et sucrées)', 'Buffet']], [/^\/carte-magnolia/, ['Repas servi à table']], [/^\/grand-large/, ['Plateaux de fruits de mer']],
    [/^\/animations-salees/, ['Animations culinaires']], [/^\/douceurs/, ['Gâteau et desserts']], [/^\/personnel/, ['Personnel de service']], [/^\/coffrets-plateaux/, ['Cocktail (pièces salées et sucrées)']], [/^\/petits-dejeuners/, ['Buffet']]];
  return (m.find(([re]) => re.test(chemin || '')) || [0, []])[1];
}
const btnConseil = (cls = 'btn-ghost-light') => `<button type="button" class="btn ${cls} btn-conseil" data-conseil-ouvrir>${pic('M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5')}<span>Demander un devis</span></button>`;
/* « Vous ne trouvez pas ? » + Demander un devis : accueil, fenêtre Rechercher, page de résultats (Jean-Luc 2026-12-10) ;
   sur une page sans la fenêtre (Ma sélection, Plateaux repas…), le bouton mène à l'accueil qui l'ouvre */
const rechCons = (avec = true) => `<p class="rech-cons"><span>Vous ne trouvez pas ? Dites-nous simplement ce que vous voulez.</span>${avec ? btnConseil('btn-vert') : `<a class="btn btn-vert btn-conseil" href="/#demander-un-devis">${pic('M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5')}<span>Demander un devis</span></a>`}</p>`;
/* rappel des règles de commande (Jean-Luc, 2026-12-23), sur les formulaires de demande de devis */
const reglesTraiteurHtml = (R, c) => `<p class="small regles-tr">ℹ️ Traiteur : commande minimum <b>${DT_V.eur(DT_V.minCents(R.tarifs))} TTC pour les particuliers, ${DT_V.eur(DT_V.minCents(R.tarifs, true))} TTC pour les entreprises</b>, hors frais de livraison, au moins <b>${DT_V.delaiJours(R.tarifs)} jours à l’avance</b>${c && lienMasque(c, '/plateaux-repas') ? '' : ' (plateaux repas à part)'}.</p>`;
/* prefill : formulaire déjà rempli (lien « Demander mon devis traiteur −10 % » de l'e-mail d'un lieu 1001/ABC Salles, Jean-Luc 2026-12-17) ;
   offre : { token, pct, jusqu, lieu } → bandeau doré + champ caché, la fenêtre s'ouvre toute seule */
function conseilModal(c, { page = '', nom = '', evenement = '', prefill = null, offre = null } = {}) {
  const R = c.reglages, tel = (R.telephone || '').replace(/\s/g, '');
  const evts = R.evenements || [];
  const P = prefill || {}, v = k => P[k] ? ` value="${esc(P[k])}"` : '';
  if (P.evenement && evts.includes(P.evenement)) evenement = P.evenement;
  return `<dialog class="cons" data-conseil aria-labelledby="cons-t"${prefill ? ' data-conseil-auto' : ''}><div class="cons-in">
  <button type="button" class="cons-x" data-conseil-fermer aria-label="Fermer">×</button>
  <div class="cons-h"><p class="eyebrow">Être conseillé</p><h2 id="cons-t">Demander un devis</h2><p>Plusieurs prestations, une grande réception, ou simplement envie d’en parler ? Dites-nous ce qui vous ferait plaisir : vous recevez tout de suite un devis estimatif par e-mail, puis un commercial Magnolia vous contacte pour l’ajuster avec vous.</p>${offre ? `<p class="cons-offre">🎁 <b>−${esc(offre.pct)} % sur votre traiteur</b> pour votre réception, jusqu’au ${esc(new Date(offre.jusqu + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }))}. Vos coordonnées sont déjà remplies : cochez ce qui vous fait envie, la réduction sera appliquée sur votre devis. Offre non cumulable avec d’autres promotions.</p>` : ''}</div>
  <form class="card-form cons-f" data-conseil-form novalidate>
    <div class="f2 cons-2"><label>Prénom <i class="obl">*</i><input name="prenom" required maxlength="60" autocomplete="given-name" data-nom2 data-lib="votre prénom"${v('prenom')}></label><label>Nom <i class="obl">*</i><input name="nomFamille" data-lib="votre nom" required maxlength="60" autocomplete="family-name" data-nom2${v('nomFamille')}></label></div><input type="hidden" name="nom">
    <div class="f2"><label>Téléphone <i class="obl">*</i><input type="tel" name="tel" required autocomplete="tel" data-lib="votre téléphone"${v('tel')}></label><label>E-mail <i class="obl">*</i><input type="email" name="email" required autocomplete="email" data-lib="un e-mail valide"${v('email')}></label></div>
    <div class="f2 cons-2"><label>Type d’événement <i class="obl">*</i><select name="evenement" required data-lib="le type d’événement"><option value="">Choisissez…</option>${evts.map(e => `<option${e === evenement ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select></label><label>Date <i class="obl">*</i><input type="date" name="date" required data-lib="la date"${v('date')}></label></div>
    <div class="f2 cons-2"><label>Invités <i class="obl">*</i><input type="number" name="invites" inputmode="numeric" min="1" max="5000" placeholder="50" required aria-label="Nombre d’invités" data-lib="le nombre d’invités"${v('invites')}></label><label>Code postal du lieu <i class="obl">*</i><input name="cp" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="75015" autocomplete="postal-code" required data-lib="le code postal du lieu (5 chiffres)" title="Code postal à 5 chiffres, pour calculer les frais de livraison"${v('cp')}></label></div>
    <div class="cons-projet"><span class="cons-projet-t">Dites-nous en quelques mots ce que vous souhaitez<button type="button" class="mic cons-mic" data-dictee data-cible="message" aria-label="Dicter ce que vous souhaitez">${icon.mic}<span>Dicter</span></button></span><small>Écrivez ou dictez : c’est ce qui nous sert à préparer votre premier devis estimatif.</small><small class="cons-aide" data-dictee-aide hidden>🎤 Touchez le micro du clavier (en bas, à droite de la barre d’espace), puis parlez.</small><textarea name="message" id="cons-msg" aria-label="Dites-nous en quelques mots ce que vous souhaitez" rows="4" maxlength="3000" placeholder="${esc(nom ? `Ex. : ${nom.toLowerCase().startsWith('buffet') ? 'un ' + nom.toLowerCase() : nom} pour 60 invités, avec des serveurs et les boissons.` : 'Ex. : mariage de 120 invités, cocktail puis buffet, serveurs, DJ et boissons.')}"></textarea></div>
    <label>Budget<select name="budget">${BUDGETS_CONSEIL.map(b => `<option${b === 'Je verrai selon le devis' ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
    <fieldset class="cons-envies"><legend>Ce qui vous ferait plaisir <small class="muted">(plusieurs choix possibles)</small></legend><div>${ENVIES_CONSEIL.map(e => `<label class="cons-env"><input type="checkbox" name="envies" value="${esc(e)}"${enviesDePage(page).includes(e) ? ' checked' : ''}><span>${esc(e)}</span></label>`).join('')}</div></fieldset>
    <input type="hidden" name="page" value="${esc(page)}"><input type="hidden" name="pageNom" value="${esc(nom)}">${offre ? `<input type="hidden" name="offre" value="${esc(offre.token)}">` : ''}
    <label class="check"><input type="checkbox" name="offres" value="1"><span>J’accepte de recevoir les nouveautés et offres de Magnolia par e-mail et SMS (désinscription en un clic).</span></label>
    <input name="site" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
    <p class="cons-err" data-cons-err role="alert"></p>
    ${reglesTraiteurHtml(R, c)}
    <button class="btn btn-vert wide" data-send>${offre ? `Recevoir mon devis traiteur −${esc(offre.pct)} %` : 'Recevoir mon devis estimatif'}</button>
    <p class="cons-tel">Ou appelez-nous : <a href="tel:${esc(tel)}">${icon.phone}<b>${esc(R.telephone || '')}</b></a></p>
  </form></div></dialog>`;
}

function etapes(c) {
  return `<section class="wrap etapes-sec"><div class="etapes-txt"><p class="eyebrow">Devis en quelques minutes</p><h2>Comment commander</h2>
    <ol class="etapes"><li><b>Composez</b><span>Choisissez vos formules et vos plats, avec les prix TTC, les unités et les minimums.</span></li>
    <li><b>Précisez</b><span>Date, nombre d’invités, lieu de livraison : quelques champs suffisent.</span></li>
    <li><b>Validons ensemble</b><span>L’équipe vérifie les disponibilités et le montant, puis vous envoie votre devis à signer en ligne.</span></li></ol>
    <div class="row conseil-row"><a class="btn btn-vert" href="/boutique">Composer mon événement</a>${btnConseil('btn-line')}</div></div>
    <div class="etapes-img">${img(c.reglages.accueil?.photoCommande, 'Cliente qui compose sa commande traiteur en ligne depuis son bureau')}</div></section>`;
}

/* Bandeau du haut de l'accueil : banque de 12 photos/vidéos au plus (Jean-Luc, 2026-12-11), Back-office › Photos & textes.
   Chaque jour (heure de Paris) les 3 panneaux changent :
   - les entrées « toujours affichées » (📌, 3 au plus) sont là tous les jours ; les autres places prennent la banque à tour de rôle,
     une nouvelle photo par jour ;
   - puis les positions tournent : la 1re entrée (les 3 serveurs) est au milieu le lundi 14/12/2026, à droite le lendemain,
     à gauche le surlendemain, puis de nouveau au milieu, etc. (cycle de 3 jours).
   ?jour=AAAA-MM-JJ sur l'accueil montre un autre jour (aperçu du back-office). */
const JOUR0_HERO = Date.UTC(2026, 11, 14);
const jourParis = d => new Date(d || Date.now()).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
function banqueAccueil(A) {
  const b = Array.isArray(A?.banque) && A.banque.length ? A.banque : (A?.videos || []);
  return b.filter(v => v && (v.src || v.poster) && v.actif !== false).slice(0, 12);
}
function heroDuJour(A, jour) {
  const b = banqueAccueil(A);
  const j = /^\d{4}-\d{2}-\d{2}$/.test(jour || '') ? jour : jourParis();
  const d = Math.round((Date.UTC(+j.slice(0, 4), +j.slice(5, 7) - 1, +j.slice(8, 10)) - JOUR0_HERO) / 864e5);
  const mod = (a, n) => ((a % n) + n) % n;
  const fixes = b.filter(v => v.epingle).slice(0, 3);
  const autres = b.filter(v => !fixes.includes(v));
  const k = Math.min(3 - fixes.length, autres.length);
  const L = [...fixes, ...Array.from({ length: k }, (_, i) => autres[mod(d + i, autres.length)])];
  if (L.length < 3) return L;
  const base = [L[1], L[0], L[2]];
  return [0, 1, 2].map(p => base[mod(p - d, 3)]);
}

function home(c, req) {
  const R = c.reglages, A = R.accueil || {};
  const vids = heroDuJour(A, req?.query?.jour);
  const noel = noelAccueil(req?.query?.jour);
  const inc = (A.incontournables || []).map(s => c.bySlug.get(s)).filter(p => p && p.statut !== 'masque');
  const body = `
<section class="hero" data-hero>
  <div class="hero-v">${vids.map((v, i) => `<a class="hero-p${i === 1 ? ' mid' : ''}" href="${esc(v.lien || '#')}" data-hero-panel="${i}">
      ${v.src ? `<video muted loop playsinline preload="${i === 1 ? 'auto' : 'none'}" poster="${esc(v.poster || '')}" data-src="${esc(v.src)}" aria-hidden="true"${i === 1 ? '' : ' data-hero-poster'}></video>` : `<img src="${esc(v.poster)}" alt="${esc(v.titre || '')}"${i === 1 ? ' fetchpriority="high"' : ''}>`}
      <span class="hero-lab">${icon.play}${esc(v.titre || '')}</span></a>`).join('')}</div>
  <div class="hero-shade"></div>
  ${noel ? '<div class="fetes-neige" aria-hidden="true"></div>' : ''}
  <div class="hero-c wrap">
    ${noel ? `<p class="fetes-voeux"><i aria-hidden="true">✦</i>${esc(noel.voeux)}<i aria-hidden="true">✦</i></p>` : ''}
    <p class="eyebrow light">${esc(A.surtitre || '')}</p>
    <h1>${String(A.titre === 'Vos plus beaux moments ont du goût' ? 'Vos plus beaux moments\nont du goût' : (A.titre || '')).split('\n').map(l => esc(l.trim())).filter(Boolean).join('<br>')}</h1>
    <p class="lead">${esc(A.sousTitre || '')}</p>
    <form class="pave" action="/boutique" data-pave autocomplete="off">
      <label><span>Événement</span><select name="evt">${(R.evenements || []).map(e => `<option>${esc(e)}</option>`).join('')}</select></label>
      <label><span>Date</span><input type="date" name="date" required></label>
      <label><span>Invités</span><input type="number" name="invites" inputmode="numeric" pattern="[0-9]*" min="1" max="5000" step="1" placeholder="30" required aria-label="Nombre exact d’invités"></label>
      <details class="pave-u" data-pave-u><summary><span>Nos univers</span><b data-pave-u-txt>Choisir (plusieurs possibles)</b></summary>
        <div class="pave-u-l">${universListe(c).map(u => `<label><input type="checkbox" name="u" value="${esc(u.slug)}">${img(u.photo, '')}<span>${esc(u.nom)}</span></label>`).join('')}</div></details>
      <button class="btn btn-or">Composer ${icon.arrow}</button>
    </form>
    <p class="hero-cons"><span>Vous préférez être conseillé ?</span>${btnConseil('btn-blanc')}</p>
    ${P4.site('accueil')}<a class="hero-g" href="${esc(R.avisGoogle?.url || '#')}" rel="noopener"><span class="stars">★★★★★</span> ${esc(R.avisGoogle?.note || '4,9')}/5 sur Google${R.avisGoogle?.nombre ? ` · ${esc(R.avisGoogle.nombre)} avis` : ''}</a>
  </div>
  <div class="hero-dots" aria-hidden="true">${vids.map((_, i) => `<i data-dot="${i}"></i>`).join('')}</div>
</section>
<div class="marquee band-vert" aria-label="Nos spécialités du monde"><div class="marquee-t">${[0, 1].map(k => (A.bandeau || []).map(t => lienMot(c, t)).map(({ t, href }) => `<span${k ? ' aria-hidden="true"' : ''}><a href="${esc(href)}"${k ? ' tabindex="-1"' : ''}>${esc(t)}</a>${noel ? '<i class="fetes-traineau"></i>' : '<i>✳\uFE0E</i>'}</span>`).join('')).join('')}</div></div>
${bandeLogos(c, { lien: true, titre: 'Particuliers et entreprises : ils nous font confiance' })}
<p class="lien-ent"><a href="/entreprises"><b>Vous êtes une entreprise ?</b> Cocktails, coffrets à partager, séminaires : découvrez notre offre ${icon.arrow}</a></p>
<section class="chiffres wrap${R.instagram ? ' avec-ig' : ''}">${(() => {
  const l = (A.chiffres || []).map(x => {
    const v = x.valeur; // chiffres fixes, saisis dans Photos & textes (Jean-Luc, 2026-11-22)
    return `<div><b>${esc(v)}</b>${/\/\s*5\s*$/.test(v || '') ? '<i class="etoiles" aria-hidden="true">★★★★★</i>' : ''}<span>${esc(x.label === 'prestations en ligne, prix TTC' ? 'prestations en ligne' : x.label)}</span></div>`;
  });
  /* Instagram au milieu des chiffres, entre « 800 » et « 7 j/7 » (Jean-Luc 2026-11-27) */
  if (R.instagram) {
    const i800 = (A.chiffres || []).findIndex(x => /^800\b/.test(String(x.valeur || '').trim()));
    const pos = i800 >= 0 ? i800 + 1 : Math.ceil(l.length / 2);
    l.splice(pos, 0, igLien(R, 'ch-ig', `${igCouleur('igc')}<strong>${esc(igCompte(R.instagram))}</strong><span>Suivez-nous sur Instagram</span>`, false));
  }
  return l.join('');
})()}</section>
<section class="recherche wrap">
  <h2 class="center">Que recherchez-vous ?</h2><p class="eyebrow center sous-titre">Entrez ou dictez votre envie</p>
  <form class="bigsearch inline" action="/boutique" role="search" data-live-search>${icon.search}<input type="search" name="q" placeholder="Paëlla, DJ, fruits de mer, personnel…" aria-label="Que recherchez-vous ?" autocomplete="off"><button type="button" class="mic" data-dictee aria-label="Dicter ma recherche">${icon.mic}<span>Dicter</span></button></form>
  ${aideRech(R, 'center')}
  <div class="live" data-live-results></div>
  ${suggChips(R, 'center', c)}
  ${rechCons()}
</section>
<section class="wrap"><div class="sec-h"><div><p class="eyebrow">Tout pour le plaisir de recevoir</p><h2>Nos univers</h2></div><p>Cocktails, buffets du monde, animations, personnel et lieux : toute la brochure, avec ses prix.</p></div>
  <div class="tiles">${univers(c)}</div></section>
${inc.length ? `<section class="wrap"><div class="sec-h"><div><p class="eyebrow">À partager, à savourer, à célébrer</p><h2>Les incontournables</h2></div><a class="lnk" href="/boutique">Voir toute la boutique ${icon.arrow}</a></div>
  <div class="cards scroller">${inc.map(p => card(p, c)).join('')}</div></section>` : ''}
${etapes(c)}
${require('./blog-pages').encart(c)}
<section class="maison band-vert"><div class="wrap maison-in"><div><p class="eyebrow light">La maison Magnolia</p><h2>Le plaisir de recevoir, le goût de partager</h2>
  <p>Anniversaire, mariage, fête de famille ou réception professionnelle : cocktails, buffets, spécialités du monde, animations, personnel, matériel, artistes et lieux, réunis dans une seule demande.</p>
  <a class="btn btn-ghost-light" href="/maison">Découvrir la maison</a></div>${img(A.photoMaison, 'L’équipe Magnolia devant un buffet')}</div></section>
${avisBloc(c)}
<section class="cta wrap"><h2>Votre événement commence ici</h2><div class="row"><a class="btn btn-vert" href="/boutique">Composer mon événement</a>${btnConseil('btn-line')}<a class="lnk" href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">ou appelez le ${esc(R.telephone)}</a></div></section>`;
  const schema = { '@context': 'https://schema.org', '@type': 'Caterer', '@id': '#magnolia', name: R.nom, telephone: R.telephone, email: R.email, address: { '@type': 'PostalAddress', streetAddress: '15 rue de Norvège', postalCode: '91140', addressLocality: 'Villebon-sur-Yvette', addressCountry: 'FR' }, areaServed: 'Île-de-France', aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.9', reviewCount: 800 } };
  return layout(c, { body, schema, bodyClass: noel ? 'home fetes' : 'home', description: A.sousTitre, image: vids[0]?.poster, scripts: `<script src="/js/vignette-globe.js?v=${V}" defer></script>`, ...(req?.conseilSalle ? { conseil: req.conseilSalle } : {}) });
}

/* Grand bandeau photo en haut des pages d'arrivée (publicité Google Ads) : photo ou vidéo, titre, texte, boutons, ligne de confiance.
   Tout se change dans le back-office › Photos & textes du site › Bandeaux des pages. */
const BANDEAUX_DEFAUT = {
  boutique: { photo: '/site/c/accueil/website-home-cocktail-20261110.webp', video: '', titre: 'La boutique Magnolia', chapo: 'Buffets, cocktails, spécialités du monde, boissons, personnel et animations : plus de 350 prestations, livrées 7 jours sur 7.', bouton: 'Voir les prestations', ancre: '#prestations',
    introTitre: 'Toutes nos idées pour votre événement', introTexte: 'Sur cette page, vous retrouvez tous les produits de Magnolia : buffets, cocktails, spécialités du monde, plateaux, boissons, personnel et animations. C’est une source d’idées pour composer la partie traiteur de votre événement. Classez-les par ordre alphabétique ou par prix, choisissez un univers ou cherchez un plat, puis ajoutez vos choix à votre sélection pour recevoir votre devis.' },
  lieux: { photo: '/site/v/lieux-ambiances.jpg', video: '', titre: 'Lieux de réception', chapo: 'Lofts, péniches, demeures et salons à privatiser. Associez votre lieu et votre traiteur dans une seule demande.', bouton: 'Voir les lieux', ancre: '#lieux' },
  temoignages: { photo: '/site/v/temoignages-table.jpg', video: '/site/v/temoignages-table.mp4', titre: 'Avis clients', chapo: 'Mariages, anniversaires, séminaires, fêtes de famille : ils nous ont confié leur événement et le racontent.', bouton: 'Lire les avis', ancre: '#avis' },
  /* page d'arrivée des entreprises (publicité Google Ads « traiteur entreprise », Jean-Luc 2026-11-28) */
  /* seulement la scène de soirée, en boucle sans coupure (Jean-Luc, 2026-11-28) */
  entreprises: { photo: '/site/v/entreprises/soiree.jpg', video: '/site/v/entreprises/soiree.mp4', titre: 'Magnolia Traiteur\nle partenaire des entreprises', chapo: 'Petits-déjeuners, plateaux repas, cocktails, séminaires et soirées d’entreprise : un seul interlocuteur pour tout votre événement, du café d’accueil au dernier verre.', bouton: 'Recevoir mon devis en quelques minutes', ancre: '#devis-entreprise',
    fiches: ['cocktail-corporate-magnolia', 'petit-dejeuner-classique', 'pause-cafe', 'coffret-italien-mamma-mia', 'plateau-japonais-38-pieces', 'grand-cocktail-magnolia', 'repas-servi-a-table-elabore-par-le-chef', 'open-bar-vins-et-champagnes'],
    introTitre: 'Tout ce dont votre entreprise a besoin, au même endroit', introTexte: 'Réunion du matin, déjeuner de travail, séminaire, inauguration, pot de départ ou soirée de fin d’année : choisissez votre besoin ci-dessous, vous arrivez directement sur nos propositions, avec leurs prix TTC. Vous pouvez aussi nous décrire votre projet en quelques lignes : votre devis vous arrive en quelques minutes, au nom de votre société.' },
  /* page d'arrivée des anniversaires, particuliers (publicité Google Ads « traiteur anniversaire », Jean-Luc 2026-11-30).
     Photo Pexels 32333375 (licence Pexels, usage commercial libre) : femme qui souffle les bougies entourée de ses amis, voir data/credits-photos-univers.md */
  anniversaire: { photo: 'https://images.pexels.com/photos/32333375/pexels-photo-32333375.jpeg?auto=compress&cs=tinysrgb&w=2400', video: '', position: 'center 40%', alt: 'Une femme souffle les bougies de son gâteau d’anniversaire, entourée de ses amis',
    surtitre: 'Traiteur anniversaire · par Magnolia Traiteur', titre: 'Votre anniversaire\nmérite une vraie fête', chapo: 'Buffets du monde, cocktails, coffrets à partager, gâteau, boissons, serveurs et DJ : nous préparons tout, vous profitez de vos invités.', bouton: 'Recevoir mon devis en quelques minutes', ancre: '#devis-anniversaire',
    fiches: ['grand-cocktail-magnolia', 'buffet-antillais-entree-plat-dessert', 'buffet-libanais-6-mezzes-1-plat', 'paella-royale', 'coffret-italien-mamma-mia', 'buffet-italien-entree-plat-dessert', 'pizzaiolo-a-domicile', 'nos-open-bars'],
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', '18 ans · 30 ans · 40 ans · 50 ans · 60 ans', 'Buffet, gâteau, boissons, serveurs et DJ', 'Livraison 7 j/7', 'Votre devis en quelques minutes'],
    introTitre: 'Une fête à votre image, sans rien avoir à gérer', introTexte: 'Les 18 ans de votre fille, vos 50 ans, les 70 ans de votre père ou une soirée surprise : chaque anniversaire est unique. Choisissez vos idées ci-dessous, avec leurs prix TTC, ou décrivez-nous simplement votre fête : votre devis vous arrive en quelques minutes, du buffet jusqu’au gâteau.' },
  maison: { photo: '/site/c/personnel80-client-20261102.webp.webp', video: '', titre: 'La maison Magnolia', chapo: 'Votre événement commence ici.', bouton: 'Découvrir nos propositions', ancre: '/boutique' },
};
function bandeauDe(c, cle) {
  const R = c.reglages, d = BANDEAUX_DEFAUT[cle] || {}, b = R.bandeaux?.[cle] || {};
  const o = { ...d };
  for (const k of Object.keys(b)) if (b[k] || (k === 'video' && b[k] === '')) o[k] = b[k];
  /* le champ « Titre » du back-office était sur une ligne : en enregistrant, le retour à la ligne du titre d'origine disparaissait
     (« Votre anniversairemérite une vraie fête », Jean-Luc 2026-12-09) → titre collé reconnu = titre d'origine */
  if (typeof b.titre === 'string' && /\n/.test(d.titre || '') && !/[\n|]/.test(b.titre) && b.titre.trim() === d.titre.split('\n').join('')) o.titre = d.titre;
  /* « devis sous 24 h » remplacé partout par « en quelques minutes » (PR #1140) : les textes enregistrés avant gardaient l'ancienne phrase */
  for (const k of ['bouton', 'chapo', 'introTexte']) if (typeof o[k] === 'string' && /sous 24\s?h/i.test(o[k])) o[k] = d[k] && !/sous 24\s?h/i.test(d[k]) ? d[k] : o[k].replace(/sous 24\s?h/gi, 'en quelques minutes');
  if (cle === 'maison' && !o.photo) o.photo = R.accueil?.photoMaison || '';
  return o;
}
function bandeau(c, cle, { fil, titre } = {}) {
  const B = bandeauDe(c, cle);
  return bandeauHtml(c, { ...B, titre: titre || B.titre }, fil);
}
/* titre de bandeau sur deux lignes : retour à la ligne ou « | » (ex. « Magnolia Traiteur | le partenaire des entreprises ») */
const titreParts = t => String(t || '').split(/\s*(?:\n|\|)\s*/).filter(Boolean);
const titreSimple = t => titreParts(t).join(', ');
const titreLignes = (t, egales) => { const [a, ...r] = titreParts(t); if (egales) return [a, ...r].filter(Boolean).map(x => `<span class="h1-eg">${esc(x)}</span>`).join(''); return r.length ? `${esc(a)}<span class="h1-l2">${esc(r.join(' '))}</span>` : esc(a || ''); };
function bandeauHtml(c, B, fil) {
  const R = c.reglages;
  const tel = (R.telephone || '').replace(/\s/g, '');
  const G = R.avisGoogle || {};
  const media = B.video
    ? `<video${vSrc(B.video).a} poster="${esc(B.poster || B.photo || '')}"${B.position ? ` style="object-position:${esc(B.position)}"` : ''} autoplay muted loop playsinline preload="metadata" aria-hidden="true" data-autoplay>${vSrc(B.video).i}</video>`
    : img(B.photo, '', '', `fetchpriority="high"${B.position ? ` style="object-position:${esc(B.position)}"` : ''}`).replace(' loading="lazy"', '');
  return `<section class="phero land${kb(c, B.video ? '' : B.photo, B.titre)}">${media}<div class="phero-c wrap">${crumbs(fil || [[titreSimple(B.titre)]])}<h1${B.lignesEgales ? ' class="h1-lignes"' : ''}>${titreLignes(B.titre, B.lignesEgales)}</h1>${B.signature ? `<p class="phero-sig">${esc(B.signature)}</p>` : ''}${B.chapo ? `<p class="lead">${esc(B.chapo)}</p>` : ''}
  <div class="row land-cta"><a class="btn btn-or" href="${esc(B.ancre || '/boutique')}">${esc(B.bouton || 'Découvrir')}</a><a class="btn btn-ghost-light" href="tel:${esc(tel)}">${icon.phone}<span>${esc(R.telephone || '')}</span></a></div>
  <p class="confiance"><span><span class="etoiles" aria-hidden="true">★★★★★</span> <b>${esc(G.note || '4,9')}/5</b> sur Google${G.nombre ? `, ${esc(G.nombre)} avis` : ''}</span><span>Livraison 7 j/7 sur Paris et toute l’Île-de-France</span>${P4.site('confiance')}</p></div></section>`;
}

/* suggestions de recherche (petits rectangles) : texte simple ou { label, lien } ; sans lien = recherche du mot */
/* lien vers une vignette d'univers masquée au back-office (ex. /plateaux-repas, /lieux) : la bulle n'est pas affichée */
const lienMasque = (c, href) => require('./pages-site').lienOff(c, href); /* univers masqué ou page désactivée (Back-office › Pages du site) */
const suggestions = (R, c) => (R.accueil?.suggestions || []).map(x => typeof x === 'string' ? { label: x, lien: '' } : x).filter(x => x && x.label && !lienMasque(c, x.lien))
  .map(x => ({ label: x.label, href: x.lien || '/boutique?q=' + encodeURIComponent(x.label) }));
const AIDE_RECH = 'Écrivez ou dites un mot ou deux pour trouver ce que vous voulez. Exemples : paëlla, couscous, libanais.';
const aideRech = (R, cls = '') => { const t = R.accueil?.aideRecherche ?? AIDE_RECH; return t ? `<p class="aide-rech ${cls}">${esc(t)}</p>` : ''; };
const suggChips = (R, cls = '', c = null) => `<div class="chips sugg ${cls}">${suggestions(R, c).map(x => `<a class="chip" href="${esc(x.href)}">${esc(x.label)}</a>`).join('')}</div>`;
/* ---------- pages d'atterrissage des spécialités (publicité Google Ads) ---------- */
const { SPE_TEXTES, RANGEMENTS, rangementDe } = require('./seed');
const { carteSvg, lieuDe } = require('./cartes');
const speTitre = x => x.titrePage || SPE_TEXTES[x.slug]?.[0] || x.nom;
const speChapo = x => x.chapo || SPE_TEXTES[x.slug]?.[1] || `${x.pays ? x.pays + ' : ' : ''}toutes nos propositions, préparées par Magnolia Traiteur et livrées 7 jours sur 7.`;
/* mots du bandeau défilant de l'accueil → page de la spécialité (ou de l'univers), sinon recherche */
const sansAccent = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function lienMot(c, t) {
  const m = String(t).match(/^(.*?)\s*[|=]\s*(\/\S*)$/);
  if (m) return { t: m[1], href: m[2] };
  const k = sansAccent(t);
  const rubs = c.rubriques.filter(r => r.statut !== 'masque' && !r.discret);
  const r0 = rubs.find(r => sansAccent(r.nom) === k || sansAccent(r.slug) === k);
  if (r0) return { t, href: '/' + r0.slug };
  for (const r of rubs) for (const x of sousVisibles(r)) {
    if ([x.nom, x.slug.replace(/-/g, ' '), x.pays].some(v => sansAccent(v).split(' ').some(w => w === k || (k.length > 4 && w.startsWith(k.slice(0, -1)))))) return { t, href: `/${r.slug}/${x.slug}` };
  }
  return { t, href: '/boutique?q=' + encodeURIComponent(t) };
}

/* ---------- univers à spécialités (ex. Saveurs du monde → Paëlla, Libanais, Chinois…) ---------- */
const sousVisibles = r => (r?.sous || []).filter(x => x.statut !== 'masque').sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
const prodsDeSous = (c, r, sl) => (c.byRub.get(r.slug) || []).filter(p => p.sous === sl || (p.autresSous || []).includes(sl));
function introHtml(titre, texte) {
  return texte ? `<div class="shop-intro">${titre ? `<h2>${esc(titre)}</h2>` : ''}${String(texte).split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => `<p>${esc(l)}</p>`).join('')}</div>` : '';
}
/* centre des lieux dont les pays sont trop petits ou trop nombreux pour un calcul automatique [lon, lat] */
/* photo d'ambiance du pays derrière le globe (Pexels, licence libre, voir data/credits-photos.md) */
const PHOTOS_PAYS = { france: 1, afrique: 1, antilles: 1, chine: 1, espagne: 1, inde: 1, italie: 1, japon: 1, liban: 1, maghreb: 1, nepal: 1 };
/* phrase de présentation de chaque cuisine, sous le nom du pays (modifiable par spécialité : champ phraseGlobe) */
const PHRASES_GLOBE = {
  espagne: 'Le soleil de l’Espagne à votre table : paëlla préparée par nos cuisiniers et livrée dans sa grande poêle, safran, fruits de mer et chorizo.',
  liban: 'La générosité libanaise : mezzés colorés, houmous, taboulé, grillades parfumées et douceurs à la fleur d’oranger.',
  chine: 'Les saveurs de la Chine : bouchées vapeur, nems croustillants, wok parfumé et sauces aigres-douces.',
  afrique: 'Une cuisine africaine chaleureuse et épicée : mafé, yassa, poulet braisé, alloco et plats mijotés.',
  maghreb: 'L’hospitalité du Maghreb : couscous, tajines, pastillas et pâtisseries au miel et aux amandes.',
  italie: 'L’Italie gourmande : antipasti, pâtes fraîches, charcuteries fines, mozzarella et tiramisu.',
  antilles: 'Le goût des Antilles : accras, colombo, boudin créole, poulet boucané et douceurs coco.',
  inde: 'Les mille épices de l’Inde : currys, tandoori, biryanis, naans et samoussas.',
  nepal: 'La cuisine du Népal : momos vapeur, chow chow, daal bhaat et agneau aux épices des montagnes.',
  japon: 'L’élégance japonaise : sushis, makis, sashimis et bouchées délicates, préparés avec précision.',
  france: 'L’art de recevoir à la française : petits fours, verrines, pièces cocktail, fromages affinés et buffets raffinés.',
};
/* ordre des pavés du globe (Jean-Luc, 2026-11-23) : les autres pays suivent, la France ferme la liste */
const ORDRE_GLOBE = ['antilles', 'espagne', 'chine', 'maghreb', 'inde', 'nepal', 'liban', 'afrique', 'italie', 'japon'];
const CENTRES_GLOBE = { france: [2.4, 46.6], antilles: [-61.3, 15.4], afrique: [17, 4], maghreb: [2, 31.5], reunion: [55.5, -21.1], polynesie: [-149.4, -17.6] };
/* Saveurs du monde : globe 3D interactif (Jean-Luc, 2026-11-22) — pavés des spécialités à gauche, flèche vers le pays, image du pays en fond */
function pageGlobe(c, r) {
  const S = sousVisibles(r);
  const tous = c.byRub.get(r.slug) || [];
  const R = c.reglages;
  const rang = x => { const l = lieuDe(x), k = l ? ORDRE_GLOBE.indexOf(l[0]) : -1; return k < 0 ? 99 : k; };
  const items = S.slice().sort((a, b) => rang(a) - rang(b)).map(x => {
    const L = prodsDeSous(c, r, x.slug).slice().sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
    const vedette = L.find(p => rangementDe(p) === 'buffets' && p.prixCents != null) || L.find(p => p.prixCents != null) || L[0];
    const lieu = lieuDe(x);
    return { slug: x.slug, nom: x.nom, pays: x.pays || (lieu ? lieu[1] : ''), n: L.length, href: `/${r.slug}/${x.slug}`, photo: x.photoGlobe || (lieu && PHOTOS_PAYS[lieu[0]] ? `/site/pays/${lieu[0]}.jpg` : x.bandeauPhoto || x.photo || ''), vignette: vedette?.photos?.[0]?.src || x.photo || '',
      phrase: x.phraseGlobe || (lieu && PHRASES_GLOBE[lieu[0]]) || speChapo(x), lieu: lieu ? lieu[0] : '', ids: lieu ? lieu[2].map(Number) : [], centre: lieu ? CENTRES_GLOBE[lieu[0]] || null : null };
  });
  /* la France, en dernier : elle mène au Buffet & cocktail français (Jean-Luc, 2026-11-23) */
  const fr = c.rubriques.find(x => x.slug === 'cocktails-buffets' && x.statut !== 'masque');
  if (fr) items.push({ slug: 'france', nom: 'Cocktail et buffet français', pays: 'France', n: (c.byRub.get(fr.slug) || []).filter(p => p.statut !== 'masque').length, href: '/' + fr.slug,
    photo: fr.photoGlobe || '/site/pays/france.jpg' /* vue de Paris, la tour Eiffel au bord de la Seine (Jean-Luc 2026-11-28 : plus de plateau de produits) */, vignette: fr.photo || '', phrase: fr.phraseGlobe || PHRASES_GLOBE.france, lieu: 'france', ids: [250], centre: CENTRES_GLOBE.france });
  const body = `${bandeauHtml(c, { /* vidéo : une brochette de chefs de tous horizons qui sourient face caméra (Jean-Luc, 2026-11-24), dont cuisiniers africain et indien (la photo antillaise « fait danseuse » : retirée) ; sources : data/credits-videos-monde.md */
    photo: items[0]?.photo || '/site/pays/antilles.jpg' /* plus la vidéo des chefs en dessous (Jean-Luc 2026-11-30 : on voyait encore les têtes avant les villes) : directement la photo de la 1re spécialité */, signature: r.signature ?? 'par la Maison Magnolia' /* Jean-Luc, 2026-11-24 */, titre: r.titrePage || r.nom, chapo: r.chapo || r.accroche || 'Choisissez votre spécialité : chaque cuisine a ses buffets, ses plats et ses douceurs.', bouton: 'Choisir ma spécialité', ancre: '#specialites' }, [['La boutique', '/boutique'], [r.nom]])}
<section class="sm-globe sm-plat" id="specialites" data-sm data-sm-paris="[2.35,48.86]">
  <div class="sm-map" data-sm-map aria-label="Globe des saveurs du monde : faites-le tourner, touchez un pays"></div>
  <svg class="sm-fleche" data-sm-fleche aria-hidden="true"><defs><marker id="sm-pointe" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#e2c495"/></marker><linearGradient id="sm-grad" x1="0" x2="1"><stop offset="0" stop-color="#e2c495" stop-opacity=".25"/><stop offset="1" stop-color="#e2c495"/></linearGradient></defs><mask id="sm-masque-fleche" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="8000" height="8000"><path data-sm-revele d="" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/></mask><path data-sm-trait d="" fill="none" stroke="#c9a46a" stroke-width="3" stroke-linecap="round" stroke-dasharray="0.1 8" mask="url(#sm-masque-fleche)"/></svg>
  <div class="sm-tete" data-sm-tete>
    <p class="eyebrow">Un voyage à votre table</p>
    <h2 data-sm-titre>Choisissez votre destination culinaire</h2>
    <p class="sm-sous" data-sm-sous>Dix traiteurs, une seule maison : le meilleur de chaque cuisine, réuni pour vos événements, quel que soit le nombre de personnes.</p>
    <p class="sm-phrase" data-sm-phrase>Touchez un pays à gauche ou sur la carte pour découvrir sa cuisine.</p>
  </div>
  <ul class="sm-paves" data-sm-paves>${items.map((x, i) => `<li><a class="sm-pave" href="${esc(x.href)}" data-sm-i="${i}"><span><i>${esc(x.pays)}</i><b>${esc(x.nom)}</b><small>${x.n} prestation${x.n > 1 ? 's' : ''}</small></span></a></li>`).join('')}</ul>
  <div class="zl-ctrl sm-ctrl" data-sm-ctrl hidden><p class="sm-aide" aria-hidden="true" data-sm-aide>Touchez un pays sur la carte</p><button type="button" data-sm-act="3d" aria-pressed="false">Vue 3D</button><button type="button" data-sm-act="tour" aria-pressed="true" hidden>Rotation</button><button type="button" data-sm-act="reset">Recentrer</button></div>
  <script type="application/json" data-sm-data>${JSON.stringify(items).replace(/</g, '\\u003c')}</script>
</section>`;
  return layout(c, { title: r.seoTitre || r.titrePage || r.nom, description: r.seoDescription || r.chapo || '', body, path: '/' + r.slug, /* vignette de partage : 5 cuisiniers adultes côte à côte, européen, africain, métisse, asiatique, indien (photos Pexels, voir data/credits-videos-monde.md) avec « Dix traiteurs, une seule maison. » écrit dessus (Jean-Luc, 2026-11-25) */
    image: '/site/partage/saveurs-du-monde-chefs.jpg', bodyClass: 'sm-page',
    /* aperçu au partage (SMS, WhatsApp…) sous le titre (Jean-Luc, 2026-11-23) */
    partage: r.partageTexte || 'Dix traiteurs, une seule maison.',
    head: '<link rel="stylesheet" href="/vendor/maplibre5/maplibre-gl.css">', scripts: `<script src="/vendor/maplibre5/maplibre-gl.js" defer></script><script src="/js/globe.js?v=${V}" defer></script>` });
}
function pageSpecialites(c, r) {
  if (r.slug === 'saveurs-du-monde' && r.styleVignettes !== 'photo') return pageGlobe(c, r);
  const S = sousVisibles(r);
  const tous = c.byRub.get(r.slug) || [];
  const autres = tous.filter(p => !S.some(x => x.slug === p.sous));
  const styleV = r.styleVignettes || (r.slug === 'saveurs-du-monde' ? 'carte' : 'photo');
  const tuile = x => {
    const n = prodsDeSous(c, r, x.slug).length;
    const carte = styleV === 'carte' ? carteSvg(x) : '';
    if (carte) return `<a class="tile spe carte-v" href="/${esc(r.slug)}/${esc(x.slug)}">${carte}<span class="tile-t">${x.pays ? `<i class="pays">${esc(x.pays)}</i>` : ''}<b>${esc(x.nom)}</b><small>${n} prestation${n > 1 ? 's' : ''}</small><span class="voir">Voir nos propositions ${icon.arrow}</span></span></a>`;
    return `<a class="tile spe" href="/${esc(r.slug)}/${esc(x.slug)}">${img(x.photo, x.nom)}${x.video ? `<video src="${esc(x.video)}" muted loop playsinline preload="none" aria-hidden="true" data-survol></video>` : ''}<span class="tile-t">${x.pays ? `<i class="pays">${esc(x.pays)}</i>` : ''}<b>${esc(x.nom)}</b><small>${n} prestation${n > 1 ? 's' : ''}</small><span class="voir">Voir nos propositions ${icon.arrow}</span></span></a>`;
  };
  const body = `${bandeauHtml(c, { photo: r.bandeauPhoto || r.photoAccueil || r.photo, video: r.bandeauVideo || '', poster: r.bandeauPoster || '', position: r.bandeauPosition || '', titre: r.titrePage || r.nom, chapo: r.chapo || r.accroche || 'Choisissez votre spécialité : chaque cuisine a ses buffets, ses plats et ses douceurs.', bouton: 'Choisir ma spécialité', ancre: '#specialites' }, [['La boutique', '/boutique'], [r.nom]])}
  <section class="wrap apres-bandeau" id="specialites">${introHtml(r.introTitre, r.introTexte)}<p class="eyebrow">Un voyage à votre table</p><h2>Choisissez votre spécialité</h2>
  <div class="tiles specialites">${S.map(tuile).join('')}${autres.length ? `<a class="tile spe autres" href="/${esc(r.slug)}/tout"><span class="tile-t"><b>Autres saveurs</b><small>${autres.length} prestation${autres.length > 1 ? 's' : ''}</small><span class="voir">Voir ${icon.arrow}</span></span></a>` : ''}</div>
  <p class="center tout-voir"><a class="lnk" href="/${esc(r.slug)}/tout">Voir les ${tous.length} prestations ${esc(r.nom.toLowerCase())} ensemble</a></p></section>`;
  return layout(c, { title: r.seoTitre || r.titrePage || r.nom, description: r.seoDescription || r.chapo || '', body, path: '/' + r.slug, image: r.bandeauPhoto || r.photoAccueil || r.photo });
}
function specialite(c, r, x) {
  const S = sousVisibles(r);
  const liste = x ? prodsDeSous(c, r, x.slug) : (c.byRub.get(r.slug) || []);
  const chips = `<div class="chips scroll-x spe-chips">${S.map(y => `<a class="chip${x && y.slug === x.slug ? ' on' : ''}" href="/${esc(r.slug)}/${esc(y.slug)}">${esc(y.nom)}</a>`).join('')}${(() => { const m = r.slug === 'saveurs-du-monde' && c.rubriques.find(z => z.slug === 'grand-large' && z.statut !== 'masque'); return m ? `<a class="chip" href="/${esc(m.slug)}">${esc(m.nom)}</a>` : ''; })()}<a class="chip${!x ? ' on' : ''}" href="/${esc(r.slug)}/tout">Tout</a></div>`;
  const fil = [['La boutique', '/boutique'], [r.nom, '/' + r.slug], [x ? x.nom : 'Tout']];
  const hero = x ? bandeauHtml(c, { photo: x.bandeauPhoto || x.photo, video: x.bandeauVideo ?? x.video ?? '', poster: x.bandeauPoster || '', position: x.bandeauPosition || '', titre: speTitre(x), chapo: speChapo(x), bouton: x.bouton || 'Voir les propositions', ancre: '#prestations' }, fil) : '';
  if (x && x.parSections && LANDINGS[x.slug] && x.landing !== false) return pageLanding(c, r, x);
  if (x && x.parSections) return pageSections(c, r, x, chips, hero);
  return boutique(c, { intro: x ? { titre: x.introTitre, texte: x.introTexte } : { titre: r.introTitre, texte: r.introTexte }, rub: r.slug, titre: x ? speTitre(x) : r.nom, chapo: x ? speChapo(x) : r.chapo, photo: x ? (x.bandeauPhoto || x.photo) : (r.photoAccueil || r.photo), path: `/${r.slug}/${x ? x.slug : 'tout'}`, liste, fil, chips, hero, apres: x ? require('./blog-pages').blocSpecialite(c, x) : '', seo: x ? { title: x.seoTitre || speTitre(x), description: x.seoDescription || speChapo(x) } : null });
}

/* Têtes de rubrique sur téléphone (Jean-Luc, 2026-11-25) : une page de plus de 20 produits rangés en sections
   commence, sur portable seulement, par une vignette photo par section ; un toucher n'affiche que cette section
   (adresse #section, le bouton retour du téléphone ramène aux vignettes). Ordinateur : rien ne change. */
const RUBM_SEUIL = 20;
function photoSection(L) {
  for (const p of L) { const s = p.photos?.find(x => x?.src)?.src || p.video?.poster; if (s) return s; }
  return '';
}
function rubmActif(blocs) { return blocs.length > 1 && blocs.reduce((n, b) => n + b[2].length, 0) > RUBM_SEUIL; }
function rubmTuiles(blocs) {
  if (!rubmActif(blocs)) return '';
  return `<nav class="rubm-tuiles" aria-label="Nos rubriques"><p class="rubm-q">Que souhaitez-vous découvrir ?</p><div class="rubm-grille${blocs.length % 2 ? ' impair' : ''}">${blocs.map(([k, t, L]) => `<a class="rubm-t" href="#${esc(k)}" data-rubm-go="${esc(k)}">${img(photoSection(L), t)}<span><b>${esc(String(t).replace(/\s+à l’unité$/, ''))}</b><small>${L.length} produit${L.length > 1 ? 's' : ''}${/à l’unité$/.test(t) ? ' à l’unité' : ''}</small></span></a>`).join('')}</div></nav>`;
}
const rubmRetour = (bas = false) => `<button type="button" class="rubm-retour${bas ? ' bas' : ''}" data-rubm-retour>${bas ? 'Voir les autres rubriques' : '← Toutes les rubriques'}</button>`;

/* ---------- page de spécialité présentée en sections (modèle : Buffet chinois) ---------- */
function pageSections(c, r, x, chips, hero) {
  const liste = prodsDeSous(c, r, x.slug).slice().sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const blocs = RANGEMENTS.map(([k, t]) => [k, (x.titresSections || {})[k] || t, (L => k === 'buffets' ? parPrix(L) : L)(liste.filter(p => rangementDe(p) === k))]).filter(b => b[2].length);
  const body = `${hero}
<section class="wrap shop spe-sections" id="prestations"${rubmActif(blocs) ? ' data-rubm' : ''}>
  <div class="shop-bar">${chips}${rubmActif(blocs) ? rubmRetour() : ''}</div>
  ${x.introTexte ? `<div class="spe-intro">${x.introTitre ? `<h2>${esc(x.introTitre)}</h2>` : ''}${String(x.introTexte).split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => `<p>${esc(l)}</p>`).join("")}</div>` : ''}
  ${rubmTuiles(blocs)}${blocs.map(([k, t, L]) => `<div class="spe-bloc" id="${k}" data-rubm-bloc><h2>${esc(t)}</h2><p class="count">${L.length} prestation${L.length > 1 ? 's' : ''} · tarifs TTC</p><div class="cards grid${k === 'buffets' ? ' kb-anim' : ''}">${L.map(p => card(p, c, { rubNom: false })).join('')}</div>${rubmActif(blocs) ? rubmRetour(true) : ''}</div>`).join('')}
</section>
${require('./blog-pages').blocSpecialite(c, x)}`;
  return layout(c, { title: x.seoTitre || speTitre(x), description: x.seoDescription || speChapo(x), body, path: `/${r.slug}/${x.slug}`, image: x.bandeauPhoto || x.photo });
}

/* ---------- spécialité en « page d'arrivée » Google Ads (Jean-Luc, 2026-11-28 : essai sur l'antillais avant les autres) ----------
   Grand bandeau vidéo, bande défilante chaleureuse, bouton Avis Google, nos buffets tout de suite, avis clients
   de la spécialité, l'équipe en vidéo, Instagram, puis les produits à l'unité (structure habituelle).
   Désactivable par spécialité : champ `landing: false`. Pour l'étendre : ajouter une entrée à LANDINGS. */
const LANDINGS = {
  'buffet-antillais': {
    surtitre: 'Traiteur antillais · par Magnolia Traiteur',
    composer: 'specialite', // encadré « Nous composons votre buffet antillais » : Buffet ou Produits à l'unité (Jean-Luc, 2026-11-29)
    uniteApresBuffets: true, // entrées, plats… à l'unité juste sous « Nos buffets », avant les avis (Jean-Luc, 2026-11-30)
    signature: 'Les Antilles s’invitent à votre table',
    /* suite: [[vidéo, image]] = vidéos jouées après celle du bandeau, en fondu (option). Antillais : les mariés sont
       désormais dans la vidéo du bandeau elle-même (buffet-antillais-mariage.mp4), plus fiable sur iPhone. */
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Le spécialiste de la cuisine antillaise sur Paris et l’Île-de-France', 'Accras, boudins, colombo : la vraie cuisine des îles', 'Livraison 7 j/7', 'Mariages · anniversaires · baptêmes · entreprises'],
    /* avis du site actuel qui parlent du buffet antillais (ids mt_ = data/avis-magnolia.json) */
    avis: ['mt_26884', 'mt_24710', 'mt_51780', 'mt_28562', 'mt_27254', 'mt_57508'],
    avisTitre: 'Ils ont voyagé aux Antilles avec nous',
    equipe: {
      video: '/site/v/antillais-serveurs.mp4', poster: '/site/v/antillais-serveurs.jpg',
      surtitre: 'Notre maison antillaise',
      titre: 'Une équipe dédiée à la cuisine des îles',
      texte: ['Notre département « Le Traiteur Antillais » cuisine pour vous accras, boudins, colombos, fricassées et douceurs au coco, avec les recettes et les épices des Antilles.', 'Nos camions livrent 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet, le réchauffent et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Chafing-dish pour servir chaud', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/antilles-menus/equipe-3-serveurs-mt.webp', 'Nos serveurs en tablier Magnolia devant un buffet antillais'] /* image tirée de la vidéo antillais-boucle : le logo sur les tabliers (Jean-Luc, 2026-11-28) */,
      ['/site/c/antilles-menus/accras-client-20261101.webp.webp', 'Accras de morue'],
      ['/site/c/antilles-menus/christophines-client-20261101.webp.webp', 'Gratin de christophines'] /* buffet-complet et colombo sont désormais en tête du Festin et du Prestige (2026-12-07) : pas deux fois sur la page */,
      ['/site/c/antilles-menus/dombres-crevettes-client-20261101.webp.webp', 'Dombrés aux crevettes'],
      ['/site/flotte/camion-traiteur-antillais.jpg', 'Livraison du Traiteur Antillais'],
      ['/site/c/antilles-vraies/grand-assortiment.webp', 'Accras de morue et sauce piquante'],
    ],
    fin: 'Prêt à faire voyager vos invités ?',
    /* fond « marché antillais » (Jean-Luc, 2026-12-07 : un marché antillais en noir et blanc en fond, plans enchaînés) :
       halle aux fruits, étal de bananes et canne, ananas, papayes, noix de coco à la machette ; même mécanique que /grand-large
       (.mer-fond + video[data-mer]) ; sources data/credits-videos-marche-antillais.md. Le bandeau et la vidéo des 3 serveurs ne changent pas. */
    mer: { video: '/site/v/antillais/fond-marche.mp4', tel: '/site/v/antillais/fond-marche-tel.mp4', poster: '/site/v/antillais/fond-marche.jpg', classe: 'page-marche' },
    noel: 'menu-de-noel', /* petit pavé animé « Menu de Noël » sous la bande défilante (Jean-Luc, 2026-11-28) ; disparaît avec la rubrique le 5 janvier 2027 */
  },
  /* même présentation pour le chinois et le libanais (Jean-Luc, 2026-11-28) ; fournisseurs jamais nommés */
  'buffet-chinois': {
    surtitre: 'Traiteur chinois · par Magnolia Traiteur',
    /* fond noir et blanc : marché chinois (lanternes, marmites fumantes, paniers vapeur, canards laqués) ; le cuisinier qui pétrit a été refusé par Jean-Luc (2026-12-07). Sources data/credits-videos-chinois.md */
    mer: { video: '/site/v/saveurs/fond-chinois-marche.mp4', tel: '/site/v/saveurs/fond-chinois-marche-tel.mp4', poster: '/site/v/saveurs/fond-chinois-marche.jpg', classe: 'page-moisson' },
    instaApresUnite: true, // bandeau Instagram (6 photos) après tous les produits à l'unité, après les desserts : moins de texte avant les produits (Jean-Luc, 2026-12-04)
    composer: 'specialite', // même compositeur que le Buffet antillais, sans planteur (Jean-Luc, 2026-11-30)
    signature: 'Les saveurs de la Chine à votre table',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur chinois sur Paris et l’Île-de-France', 'Nems, bouchées vapeur, wok parfumé', 'Livraison 7 j/7', 'Anniversaires · baptêmes · séminaires · Nouvel An chinois'],
    avis: ['mt_44310', 'mt_51604', 'mt_59271', 'mt_56173', 'mt_53738', 'mt_53558'],
    avisTitre: 'Ils ont goûté nos saveurs de Chine',
    equipe: {
      /* vidéo Adobe Stock 2008871409 (Jean-Luc, 2026-12-05) ; ancienne : /site/v/chinois/buffet-chafing-plats.mp4/.jpg */
      video: '/site/v/chinois/buffet-restaurant.mp4', poster: '/site/v/chinois/buffet-restaurant.jpg', format: 'paysage',
      surtitre: 'Servi chaud, chez vous',
      titre: 'Un buffet chinois comme au restaurant',
      texte: ['Bouchées vapeur, nems croustillants, poulet aux noix de cajou, porc laqué, nouilles sautées et riz : chacun compose son assiette, comme au restaurant.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet, le gardent au chaud et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Chafing-dish pour servir chaud', 'Serveurs et maîtres d’hôtel sur demande', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/chinois-menus/buffet-chafing-video.webp', 'Buffet chinois en chafing-dish'],
      ['/site/c/chinois-menus/ha-kao.webp.webp', 'Ha kao, bouchées vapeur aux crevettes'],
      ['/site/c/chinois-menus/nems-crevettes-pexels-34767648.webp', 'Nems aux crevettes'],
      ['/site/c/chinois-menus/brochettes-yakitori.webp.webp', 'Brochettes yakitori'],
      ['/site/c/chinois-menus/raviolis-crevettes.webp.webp', 'Raviolis aux crevettes en panier vapeur'],
      ['/site/c/chinois-menus/perles-coco.webp.webp', 'Perles de coco'],
    ],
    fin: 'Prêt à faire voyager vos invités ?',
  },
  'buffet-libanais': {
    surtitre: 'Traiteur libanais · par Magnolia Traiteur',
    /* fond noir et blanc : cuisiniers libanais qui tranchent le chawarma, cuisent le pain saj, hachent le persil, grillent les brochettes, dressent les mezzés (Jean-Luc, 2026-12-07), sources data/credits-videos-libanais.md */
    mer: { video: '/site/v/saveurs/fond-libanais.mp4', tel: '/site/v/saveurs/fond-libanais-tel.mp4', poster: '/site/v/saveurs/fond-libanais.jpg', classe: 'page-moisson' },
    instaApresUnite: true, // bandeau Instagram juste après les produits à l'unité (mezzés, plats, accompagnements, desserts) (Jean-Luc, 2026-11-30)
    composer: 'specialite', // même compositeur que le Buffet antillais, avec « Sans porc », sans planteur (Jean-Luc, 2026-11-30)
    signature: 'La générosité libanaise à votre table',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur libanais sur Paris et l’Île-de-France', 'Mezzés, grillades et douceurs orientales', 'Livraison 7 j/7', 'Mariages · anniversaires · baptêmes · entreprises'],
    avis: ['mt_56616', 'mt_54332', 'mt_43443', 'mt_26919', 'mt_53782', 'mt_59271'],
    avisTitre: 'Ils ont partagé nos mezzés',
    equipe: {
      /* photo de table de mezzés à la place de la vidéo d'huile sur le houmous (« trop d'huile », Jean-Luc 2026-11-28) */
      photo: '/site/c/libanais-mezzes.webp.webp',
      surtitre: 'L’art du partage',
      titre: 'Des mezzés à partager, comme au Liban',
      texte: ['Houmous, moutabal, taboulé, falafels, feuilles de vigne, puis chich taouk, kefta et chawarma : une table colorée où chacun se sert et partage.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs dressent le buffet et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Végétariens et vegans faciles à servir', 'Serveurs et maîtres d’hôtel sur demande', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/libanais-produits/houmous-sans-logo-20261106.webp.webp', 'Houmous'],
      ['/site/c/libanais-produits/fattouche.webp.webp', 'Fattouche'],
      ['/site/c/libanais-produits/taboule.webp.webp', 'Taboulé'],
      ['/site/c/libanais-produits/falafel.webp.webp', 'Falafels'],
      ['/site/c/libanais-produits/taouk.webp.webp', 'Chich taouk'],
      ['/site/c/libanais-produits/baklawa.webp.webp', 'Baklawas'],
    ],
    fin: 'Prêt à régaler vos invités ?',
  },
  /* toutes les autres spécialités (Jean-Luc, 2026-11-28) : photos Instagram prises automatiquement dans les fiches de la page (instaAuto) */
  'paella-party': {
    /* fond vidéo « paëlla géante qu'on prépare » (Jean-Luc, 2026-12-07 : noir et blanc, ralenti, fondu enchaîné), même mécanique que /grand-large ;
       sources data/credits-videos-paella-couscous.md */
    mer: { video: '/site/v/saveurs/fond-paella.mp4', tel: '/site/v/saveurs/fond-paella-tel.mp4', poster: '/site/v/saveurs/fond-paella.jpg', classe: 'page-moisson' },
    surtitre: 'Traiteur paëlla · par Magnolia Traiteur',
    signature: 'Le soleil de l’Espagne à votre table',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur paëlla sur Paris et l’Île-de-France', 'Matériel fourni pour la présentation', 'Livraison 7 j/7', 'Anniversaires · mariages · fêtes d’été · entreprises'],
    avis: ['mt_59319', 'mt_46691', 'mt_45477', 'mt_51410', 'mt_59295', 'mt_53738'],
    avisTitre: 'Ils se sont régalés de notre paëlla',
    equipe: {
      photo: '/site/c/paella-royale/client-1.webp.webp',
      /* vidéo de paëlla fumante (Adobe Stock 1371902464, Jean-Luc 2026-12-05) à la place de la photo ; pour revenir à la photo, retirer video/poster */
      video: '/site/v/bandeaux/paella-presentation.mp4', poster: '/site/v/bandeaux/paella-presentation.jpg',
      surtitre: 'Préparée par nos cuisiniers, livrée chez vous',
      titre: 'Une paëlla de 10 à plus de 300 personnes',
      texte: ['Safran, fruits de mer, poulet et chorizo : nous préparons votre paëlla et nous vous la livrons dans une grande poêle ou en chafing dish, pour le plus grand bonheur de vos invités.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/paella-royale/client-1.webp.webp', 'Paëlla royale'],
      ['/site/c/paella-mer/client-1.webp.webp', 'Paëlla aux fruits de mer'],
      ['/site/c/paella-royale/client-2.webp.webp', 'Paëlla royale servie chez un client'],
      ['/site/c/paella-mer/client-2.webp.webp', 'Paëlla aux fruits de mer'],
      ['/site/c/paella-royale/client-3.webp.webp', 'Paëlla géante'],
      ['/site/c/paella-mer/client-3.webp.webp', 'Paëlla aux fruits de mer'],
    ],
    fin: 'Prêt à régaler vos invités ?',
  },
  'buffet-africain': {
    /* fond vidéo « cuisine africaine typique » (Jean-Luc, 2026-12-07 : cuisinier·ère noir·e, pas métis, scènes typiques, noir et blanc classe, fondu enchaîné) :
       foufou pilé, beignets, poisson braisé, sauce mijotée, foyer en terre ; même mécanique que /grand-large ;
       jamais les chafing dishes du bandeau du haut ; sources data/credits-videos-cuisine-africaine.md */
    mer: { video: '/site/v/saveurs/fond-cuisine-africaine.mp4', tel: '/site/v/saveurs/fond-cuisine-africaine-tel.mp4', poster: '/site/v/saveurs/fond-cuisine-africaine.jpg', classe: 'page-moisson' },
    surtitre: 'Traiteur africain · par Magnolia Traiteur',
    composer: 'specialite', // même compositeur que le Buffet antillais (Buffet ou Produits à l'unité), sans planteur ni bière (Jean-Luc, 2026-11-30)
    signature: 'La chaleur de l’Afrique à votre table',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur africain sur Paris et l’Île-de-France', 'Mafé, yassa, alloco, attiéké', 'Livraison 7 j/7', 'Mariages · baptêmes · anniversaires · entreprises'],
    avis: ['mt_51616', 'mt_59271', 'mt_56173', 'mt_53738', 'mt_53558', 'mt_55632'],
    avisTitre: 'Ils ont goûté notre cuisine africaine',
    equipe: {
      photo: '/site/c/africain-boutique/buffet-africain.webp.webp',
      surtitre: 'Généreux et épicé',
      titre: 'Une cuisine africaine qui réchauffe le cœur',
      texte: ['Mafé, yassa, poulet braisé, kedjenou, alloco et attiéké : des plats mijotés, parfumés et généreux, à partager en famille ou entre collègues.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    fin: 'Prêt à faire voyager vos invités ?',
  },
  'couscous-party': {
    /* fond vidéo « couscous qu'on prépare et qu'on sert » (Jean-Luc, 2026-12-07 : noir et blanc, ralenti, fondu enchaîné), même mécanique que /grand-large ;
       sources data/credits-videos-paella-couscous.md */
    mer: { video: '/site/v/saveurs/fond-couscous-3.mp4', tel: '/site/v/saveurs/fond-couscous-3-tel.mp4', poster: '/site/v/saveurs/fond-couscous-3.jpg', classe: 'page-moisson' },
    surtitre: 'Traiteur couscous · par Magnolia Traiteur',
    formules: true, formulesTitre: 'Nos formules couscous', /* cartes de formules (Jean-Luc, 2026-12-05) */
    signature: 'L’hospitalité du Maghreb à votre table',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur couscous sur Paris et l’Île-de-France', 'Couscous royal, aux légumes et pâtisseries', 'Livraison 7 j/7', 'Anniversaires · cousinades · fêtes · entreprises'],
    avis: ['mt_56035', 'mt_53702', 'mt_49826', 'mt_23021', 'mt_40713', 'mt_44947'],
    avisTitre: 'Ils ont adoré notre couscous',
    equipe: {
      photo: '/site/c/couscous-menus/couscous-royal-sans-logo-20261106.webp.webp',
      surtitre: 'Le plat du partage',
      titre: 'Un couscous comme à la maison',
      texte: ['Semoule fine, légumes fondants, bouillon parfumé, merguez, poulet et agneau : un plat généreux qui rassemble toute la table.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/couscous-menus/couscous-royal-sans-logo-20261106.webp.webp', 'Couscous royal'],
      ['/site/v/bandeaux/couscous-party-2.jpg', 'Couscous aux sept légumes'],
      ['/site/c/couscous-menus/couscous-vegetarien-sans-logo-20261106.webp.webp', 'Couscous végétarien'],
    ],
    fin: 'Prêt à régaler vos invités ?',
  },
  'buffet-italien': {
    /* fond vidéo « cuisinier italien qui travaille ses produits » (Jean-Luc, 2026-12-07 : noir et blanc, très classe, fondu enchaîné),
       même mécanique que /grand-large ; ne reprend ni le bandeau ni les pâtes flambées ; sources data/credits-videos-italien.md */
    mer: { video: '/site/v/saveurs/fond-italien.mp4', tel: '/site/v/saveurs/fond-italien-tel.mp4', poster: '/site/v/saveurs/fond-italien.jpg', classe: 'page-moisson' },
    surtitre: 'Traiteur italien · par Magnolia Traiteur',
    signature: 'La dolce vita à votre table',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur italien sur Paris et l’Île-de-France', 'Antipasti, lasagnes, burrata', 'Livraison 7 j/7', 'Anniversaires · mariages · séminaires · entreprises'],
    avis: ['mt_46181', 'mt_39801', 'mt_39762', 'mt_50859', 'mt_59271', 'mt_56173'],
    avisTitre: 'Ils ont savouré notre Italie',
    equipe: {
      video: '/site/v/animations/pates-flambees.mp4', poster: '/site/v/animations/pates-flambees.jpg', format: 'paysage',
      surtitre: 'Buon appetito',
      titre: 'Toute l’Italie sur un buffet',
      texte: ['Antipasti, charcuterie, mozzarella et tomates, lasagnes, pâtes et douceurs : les saveurs italiennes que tout le monde aime, à partager.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/italien22-produits/buffet-menu.webp.webp', 'Buffet italien'],
      ['/site/c/burrata-client-20261101.webp.webp', 'Burrata'],
      ['/site/c/italien22-produits/belle-toscane-sans-logo-20261106.webp.webp', 'Plateau de la belle Toscane'],
      ['/site/c/bar-a-pates-chef.webp', 'Bar à pâtes'],
      ['/site/c/italien22-produits/mini-pennes.webp.webp', 'Mini pennes'],
      ['/site/c/pates44-nouveau.jpg.webp', 'Pâtes fraîches'],
    ],
    fin: 'Prêt à faire voyager vos invités ?',
  },
  'buffet-indien': {
    surtitre: 'Traiteur indien · par Magnolia Traiteur',
    /* fond vidéo noir et blanc (gris clair), cuisiniers indiens qui travaillent leurs produits, fondus enchaînés (Jean-Luc, 2026-12-07) ;
       jamais le plan du bandeau du haut (Pexels 8811071) ; sources : data/credits-videos-indien.md */
    mer: { video: '/site/v/saveurs/fond-indien.mp4', tel: '/site/v/saveurs/fond-indien-tel.mp4', poster: '/site/v/saveurs/fond-indien.jpg', classe: 'page-moisson' },
    instaApresUnite: true, // bandeau Instagram après tous les produits à l'unité (après les desserts), pour arriver plus vite aux produits (Jean-Luc, 2026-12-03)
    composer: 'specialite', // même compositeur que le Buffet antillais, avec « Sans porc », sans planteur (Jean-Luc, 2026-11-30)
    signature: 'Les épices de l’Inde à votre table',
    minCommande: 'Sans minimum par plat · commande minimum 150 € TTC', // Jean-Luc 2026-12-02 : comme le népalais
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur indien sur Paris et l’Île-de-France', 'Tandoori, tikka massala, naans et biryani', 'Livraison 7 j/7', 'Mariages · anniversaires · séminaires · entreprises'],
    avis: ['mt_49756', 'mt_59271', 'mt_56173', 'mt_53738', 'mt_53558', 'mt_56169'],
    avisTitre: 'Ce que nos clients disent de nous',
    equipe: {
      photo: '/site/c/indien-menus/chicken-tandoori.webp.webp',
      surtitre: 'Épicé, parfumé, coloré',
      titre: 'Un voyage en Inde, sans quitter la table',
      texte: ['Samoussas et pakoras, poulet tandoori, tikka massala, curry d’agneau, riz basmati et naans, puis lassi et gulab jamun : un buffet aux mille parfums.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    fin: 'Prêt à faire voyager vos invités ?',
  },
  /* Spécialités népalaises (Jean-Luc, 2026-12-02) : plats à l'unité (pas de formule buffet), desserts indiens aussi affichés.
     Le plateau repas népalais « Saveurs de Katmandou » est en lien en bas de page. */
  'specialites-nepalaises': {
    surtitre: 'Traiteur népalais · par Magnolia Traiteur',
    signature: 'Les saveurs du Népal à votre table',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur népalais sur Paris et l’Île-de-France', 'Momos, chow chow et daal bhaat', 'Livraison 7 j/7', 'Mariages · anniversaires · séminaires · entreprises'],
    avis: ['mt_49756', 'mt_59271', 'mt_56173', 'mt_53738', 'mt_53558', 'mt_56169'],
    avisTitre: 'Ce que nos clients disent de nous',
    equipe: {
      photo: '/site/c/plateaux-repas/himalaya-hd/thali-curries-naan.webp',
      surtitre: 'Parfumé, généreux, réconfortant',
      titre: 'Un voyage au Népal, sans quitter la table',
      texte: ['Momos vapeur, chicken 65, côtelettes d’agneau grillées, bhutuwa et chow chow : des plats à partager, à marier avec nos currys indiens pour un grand buffet.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs installent le buffet et le servent si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    /* fond « cuisinier népalais » (Jean-Luc, 2026-12-07) : vraie vidéo noir et blanc en gris clair derrière toute la page, comme /grand-large
       et la page antillaise (momos plissés à la main, marmites en terre au feu de bois) ; sources data/credits-videos-nepalais.md ;
       classe page-moisson : présentation et titres sur fond blanc ; fondu d'arrivée automatique */
    mer: { video: '/site/v/saveurs/fond-nepal.mp4', tel: '/site/v/saveurs/fond-nepal-tel.mp4', poster: '/site/v/saveurs/fond-nepal.jpg', classe: 'page-moisson' },
    uniteApresBuffets: true, // pas de formule : les plats tout de suite sous la présentation
    minCommande: 'Sans minimum par plat · commande minimum 150 € TTC', // Jean-Luc 2026-12-02 : visible dès le haut de la page
    uniteSurtitre: 'À la carte',
    fin: 'Prêt à faire voyager vos invités ?',
    autre: ['/plateaux-repas/plateau-repas-saveurs-de-katmandou', 'Découvrir aussi notre plateau repas népalais'],
  },
  'specialites-japonaises': {
    surtitre: 'Traiteur japonais · par Magnolia Traiteur',
    instaApresUnite: true, // bandeau Instagram (6 photos) juste sous les produits à l'unité (Jean-Luc, 2026-11-30)
    avisAvantInsta: true, // avis clients sous les plateaux et produits, juste avant Instagram (Jean-Luc, 2026-12-05)
    uniteSurtitre: 'À partager', // ce sont des plateaux en assortiment pour 8 à 40 invités, pas un menu (Jean-Luc, 2026-12-05)
    uniteTitre: 'Choisissez vos plateaux pour 8 à 40 invités',
    signature: 'Le Japon à votre table',
    /* fond « invités qui dégustent des sushis » (Jean-Luc, 2026-12-07) : baguettes, sushi trempé dans la sauce soja, noir et blanc éclairci,
       fondus enchaînés comme /grand-large ; JAMAIS de couteau ni le sushiman du bandeau du haut (sources data/credits-videos-sushi.md) */
    mer: { video: '/site/v/saveurs/fond-sushi.mp4', tel: '/site/v/saveurs/fond-sushi-tel.mp4', poster: '/site/v/saveurs/fond-sushi.jpg', classe: 'page-moisson' },
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur japonais sur Paris et l’Île-de-France', 'Sushis, makis et plateaux à partager', 'Livraison 7 j/7', 'Cocktails · anniversaires · séminaires · entreprises'],
    avis: ['mt_59271', 'mt_56173', 'mt_53738', 'mt_53558', 'mt_56169', 'mt_55207'],
    avisTitre: 'Ce que nos clients disent de nous',
    equipe: {
      video: '/site/v/animations/sushi.mp4', poster: '/site/v/animations/sushi.jpg', format: 'paysage',
      surtitre: 'Préparé avec précision',
      titre: 'Sushis et makis, faits avec soin',
      texte: ['Sushis, makis, california rolls et sashimis : des bouchées fines et colorées, en plateaux à partager ou préparées devant vos invités par un sushiman.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; vos plateaux arrivent prêts à poser sur la table, et nos serveurs peuvent les présenter si vous le souhaitez.'],
      points: ['Plateaux livrés prêts à présenter', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    fin: 'Prêt à faire voyager vos invités ?',
  },
  /* univers entier (pas une spécialité) : Cocktails & buffets français (Jean-Luc, 2026-11-28) ; vidéo du haut = celle du back-office */
  'cocktails-buffets': {
    surtitre: 'Traiteur français · par Magnolia Traiteur',
    signature: 'L’art de recevoir à la française',
    blocTitre: 'Nos cocktails et buffets',
    uniteBloc: 'Nos produits à l’unité', uniteBlocSuite: 'en complément d’un buffet ou d’un cocktail', // sous les formules : mini bagels, mini cassolettes… (Jean-Luc, 2026-12-30)
    composer: 'francais', // encadré « Nous composons votre cocktail ou buffet français » (2026-11-29)
    anime: true, // toutes les photos de la page bougent doucement : vignettes en fondu + zoom lent, photos Instagram (Jean-Luc, 2026-11-29)
    /* fond « réception petits fours » (Jean-Luc, 2026-12-07) : vraie vidéo en gris clair derrière toute la page, comme /grand-large et /entreprises
       (serveur au plateau au milieu des invités, invités en costume qui prennent des petits fours ; sources data/credits-videos-cocktails-buffets.md) ;
       classe page-cbf : contenu qui apparaît en fondu par-dessus la vidéo (fin de public/css/site.css) */
    mer: { video: '/site/v/cocktails/fond-petits-fours.mp4', tel: '/site/v/cocktails/fond-petits-fours-tel.mp4', poster: '/site/v/cocktails/fond-petits-fours.jpg', classe: 'page-cbf' },
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Votre traiteur français sur Paris et l’Île-de-France', 'Canapés, verrines, mini-burgers et petits fours', 'Livraison 7 j/7', 'Anniversaires · mariages · cocktails d’entreprise'],
    avis: ['mt_44818', 'mt_45461', 'mt_55647', 'mt_45061', 'mt_46233', 'mt_41523'],
    avisTitre: 'Ils ont trinqué avec nous',
    equipe: {
      video: '/site/v/accueil/cocktail.mp4', poster: '/site/v/accueil/cocktail.jpg',
      surtitre: 'Du cocktail au dîner',
      titre: 'Des pièces fines pour recevoir avec élégance',
      texte: ['Canapés, verrines, mini-burgers, plateaux à partager, buffet froid ou chaud, puis mignardises : des bouchées soignées, à la française, pour 10 ou 500 invités.', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France ; nos serveurs et maîtres d’hôtel dressent le buffet et servent vos invités si vous le souhaitez.'],
      points: ['Livraison et installation du buffet', 'Serveurs et maîtres d’hôtel sur demande', 'Végétariens et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/cocktail7-photos/canapes-buffet-lac.webp', 'Canapés du cocktail Magnolia'],
      ['/site/c/cocktail10-client-20261104.jpg.webp', 'Cocktail servi chez un client'],
      ['/site/v/accueil/cocktail.jpg', 'Cocktail servi en réception'],
      ['/site/c/cocktail7-photos/mini-clubs.webp.webp', 'Mini clubs sandwichs'],
      ['/site/c/page19-burger-poster.jpg.webp', 'Mini-burgers'],
      ['/site/c/cocktail7-photos/assortiment-sucre.webp.webp', 'Assortiment de petits fours sucrés'],
    ],
    fin: 'Prêt à recevoir vos invités ?',
  },
  /* La carte Magnolia en page d'arrivée Google Ads (Jean-Luc, 2026-12-02) : univers entier, présenté par sections
     (entrées, plats, fromages, desserts, menus) juste sous le bandeau, puis avis, cuisine du chef, Instagram */
  'carte-magnolia': {
    surtitre: 'Cuisine française · par Magnolia Traiteur',
    signature: 'Les grands classiques français, servis à votre table',
    chapo: 'Entrées, plats, fromages et desserts de la tradition française, cuisinés dans notre laboratoire et commandés à la portion, dès 5 parts.',
    sections: true, // les sections de la rubrique (sectionsRub) au lieu d'un seul bloc de formules
    /* 4 menus servis à table en grandes cartes en tête de page (Jean-Luc, 2026-12-07, server/carte-menus.js) */
    formules: true, formulesTitre: 'Nos menus servis à table', formulesMot: ['menu', 'menus'], formulesTexte: 'servis à table, le même menu pour tous vos invités',
    /* fond « service à table » (Jean-Luc, 2026-12-07) : vraie vidéo de serveurs qui servent des invités à table, en gris clair derrière toute la page
       (même mécanique que la mer de /grand-large ; sources data/credits-videos-carte-magnolia.md) */
    mer: { video: '/site/v/carte/fond-service.mp4', tel: '/site/v/carte/fond-service-tel.mp4', poster: '/site/v/carte/fond-service.jpg' },
    composer: 'specialite',
    uniteApresBuffets: true,
    uniteSurtitre: 'Notre carte',
    uniteTitre: 'Composez votre repas : entrée, plat, dessert',
    voir: 'Voir la carte',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Cuisine française préparée à Villebon-sur-Yvette', 'Bœuf bourguignon, blanquette, magret, Saint-Jacques', 'À la portion, dès 5 parts', 'Livraison 7 j/7'],
    /* avis du site qui parlent de repas, de mariages, de communions et de baptêmes (ids mt_ = data/avis-magnolia.json) */
    avis: ['mt_49389', 'mt_59324', 'mt_51843', 'mt_55207', 'mt_59255', 'mt_44855'],
    avisTitre: 'Ils se sont mis à table avec nous',
    equipe: {
      photo: '/site/c/carte-magnolia-chef-toque.webp', format: 'paysage', /* chef en toque et veste blanche, manches baissées, qui finit les assiettes avant le service (Jean-Luc 2026-12-07 : jamais de bras nu poilu ; Pexels 16018410) */
      surtitre: 'Notre cuisine',
      titre: 'Des plats de chef, prêts à servir',
      texte: ['Carpaccios, foie gras aux figues, bœuf bourguignon, blanquette de veau, magret de canard, Paris-Brest : nos chefs cuisinent les grands classiques français dans notre laboratoire de Villebon-sur-Yvette.', 'Pour un déjeuner d’entreprise, un dîner de famille, une communion ou un mariage, nous livrons prêt à servir, ou nous dressons et servons à table avec notre personnel.'],
      points: ['Livraison 7 j/7, prêt à servir', 'Service à table sur demande', 'Sans porc et allergies : dites-le-nous', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/carte-magnolia-photos/boeuf-bourguignon.webp.webp', 'Bœuf bourguignon de la carte Magnolia'],
      ['/site/c/carte-magnolia-photos/entree-carpaccio-de-tomates-avec-burrata-et-basilic.webp.webp', 'Carpaccio de tomates et burrata'],
      ['/site/c/carte-magnolia-photos/souris-dagneau-confite.webp.webp', 'Souris d’agneau confite'],
      ['/site/c/carte-magnolia-photos/entree-foie-gras-douceur-de-figues.webp.webp', 'Foie gras et douceur de figues'],
      ['/site/c/carte-magnolia-photos/magret-de-canard-et-sa-sauce.webp.webp', 'Magret de canard et sa sauce'],
      ['/site/c/carte-magnolia-photos/dessert-paris-brest-praline.webp.webp', 'Paris-Brest praliné'],
    ],
    autre: ['/cocktails-buffets', 'Découvrir aussi nos cocktails et buffets'],
    fin: 'Prêt à passer à table ?',
  },
  /* Coffrets et plateaux à partager en page d'arrivée Google Ads (Jean-Luc, 2026-12-05 : « Coffrets et plateaux à partager »
     dans le titre ; adresse /coffrets-plateaux gardée). Deux sections : coffrets, puis plateaux (selon l'unité de la fiche). */
  'coffrets-plateaux': {
    surtitre: 'Coffrets et plateaux · par Magnolia Traiteur',
    signature: 'Prêts à poser sur la table, chacun se sert',
    chapo: 'Coffrets du monde, plateaux de mini-burgers, de wraps, de fromages ou de charcuteries : livrés prêts à partager, sans service ni installation.',
    groupes: liste => {
      const coffret = p => /coffret/i.test(p.unite || '') || (!/plateau/i.test(p.unite || '') && /^coffret/i.test(String(p.titre || '').replace(/<[^>]*>/g, '')));
      return [['coffrets-a-partager', 'Nos coffrets à partager', liste.filter(coffret)], ['plateaux-a-partager', 'Nos plateaux à partager', liste.filter(p => !coffret(p))]].filter(b => b[2].length);
    },
    uniteApresBuffets: true,
    uniteSurtitre: 'À partager',
    uniteTitre: 'Choisissez vos coffrets et vos plateaux',
    /* fond « déjeuner d'équipe » (Jean-Luc, 2026-12-07) : collègues d'origines variées qui mangent autour de plateaux posés au milieu de la table,
       au bureau ou en séminaire (remplace l'apéro entre amis sur un canapé, jugé trop « famille ») ; vraie vidéo en gris très clair derrière la page,
       comme /grand-large (sources data/credits-videos-bureau-coffrets.md) */
    mer: { classe: 'page-apero', video: '/site/v/coffrets/fond-bureau.mp4', tel: '/site/v/coffrets/fond-bureau-tel.mp4', poster: '/site/v/coffrets/fond-bureau.jpg' },
    voir: 'Voir nos coffrets et plateaux',
    logos: 'Particuliers et entreprises : ils nous font confiance',
    chiffres: [['800', 'prestations par an'], ['4,9/5', 'sur Google'], ['7 j/7', 'livraison en Île-de-France'], ['{n}', 'coffrets et plateaux']],
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Coffrets antillais, italien, libanais, chinois', 'Mini-burgers, wraps, fromages, charcuteries', 'Livrés prêts à partager', 'Livraison 7 j/7'],
    /* avis du site sur les coffrets et les plateaux (ids mt_ = data/avis-magnolia.json) ; 51532 cite les coffrets Magnolia */
    avis: ['mt_51532', 'mt_45722', 'mt_41523', 'mt_40514', 'mt_27756', 'mt_51852'],
    avisTitre: 'Ils ont partagé nos coffrets',
    equipe: {
      photo: '/site/c/coffret-bois-9-cases.webp',
      surtitre: 'Sans service ni installation',
      titre: 'Le buffet, déjà prêt dans sa boîte',
      texte: ['Chaque coffret est garni à la main dans notre laboratoire de Villebon-sur-Yvette : on l’ouvre, on le pose sur la table, et chacun se sert. Nos plateaux de mini-burgers, de wraps, de mini-clubs, de fromages ou de charcuteries suivent la même idée.', 'Pour une réunion, un séminaire, un anniversaire ou un apéritif entre amis, nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France.'],
      points: ['Livrés prêts à servir', 'Pour 8 à 12 personnes par coffret', 'À marier avec nos buffets et nos plateaux repas', 'Devis en quelques minutes'],
    },
    autre: ['/plateaux-repas', 'Découvrir aussi nos plateaux repas individuels'],
    fin: 'Prêt à régaler vos invités ?',
  },
  /* Animations salées en page d'arrivée Google Ads (Jean-Luc, 2026-12-05) */
  'animations-salees': {
    surtitre: 'Animations culinaires · par Magnolia Traiteur',
    signature: 'Le chef cuisine devant vos invités',
    chapo: 'Pizzaïolo et son four, pâtes flambées dans la meule de parmesan, barbecue, chef sushi, bar à huîtres, Saint-Jacques à la plancha : le repas devient un spectacle.',
    blocTitre: 'Nos animations salées',
    /* fond « animation barbecue » (Jean-Luc, 2026-12-07, remplace l'animation burger) : vraie vidéo noir et blanc derrière toute la page,
       qui s'ouvre TOUT DE SUITE sur les flammes et une brochette, puis le cuisinier au barbecue qui retourne ses brochettes
       (sources data/credits-videos-barbecue.md) */
    mer: { video: '/site/v/animations/fond-barbecue.mp4', tel: '/site/v/animations/fond-barbecue-tel.mp4', poster: '/site/v/animations/fond-barbecue.jpg' },
    voir: 'Voir nos animations',
    logos: 'Particuliers et entreprises : ils nous font confiance',
    chiffres: [['800', 'prestations par an'], ['4,9/5', 'sur Google'], ['7 j/7', 'en Île-de-France'], ['{n}', 'animations salées']],
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Pizzaïolo, barbecue, chef sushi, plancha', 'Cuisiné sous les yeux de vos invités', 'Livraison 7 j/7', 'Mariages · anniversaires · soirées d’entreprise'],
    /* avis du site qui parlent d'animations, de pizzas et de soirées (ids mt_ = data/avis-magnolia.json) ; 50859 = pizza party */
    avis: ['mt_50859', 'mt_40864', 'mt_40718', 'mt_59529', 'mt_51888', 'mt_51843'],
    avisTitre: 'Ils ont vu le chef en action',
    equipe: {
      video: '/site/v/animations/show.mp4', poster: '/site/v/animations/show.jpg',
      surtitre: 'Le spectacle dans l’assiette',
      titre: 'Un chef qui cuisine sous vos yeux',
      texte: ['Nos cuisiniers arrivent avec leur matériel (four à pizza, barbecue, plancha, meule de parmesan) et préparent tout devant vos invités, qui se servent chaud et échangent avec le chef.', 'Nous intervenons 7 jours sur 7 sur Paris et toute l’Île-de-France, pour un mariage, un anniversaire, un séminaire ou une soirée d’entreprise.'],
      points: ['Chef et matériel compris', 'Servi chaud, à volonté selon la formule', 'À marier avec un cocktail ou un buffet', 'Devis en quelques minutes'],
    },
    autre: ['/douceurs', 'Découvrir aussi nos animations sucrées'],
    fin: 'Prêt à mettre le feu à votre soirée ?',
  },
  /* Animations sucrées & desserts en page d'arrivée Google Ads (Jean-Luc, 2026-12-05) : les sections de la rubrique
     dans leur ordre (animations, corbeilles, pièces montées, desserts…), buffets compris, juste sous le bandeau */
  douceurs: {
    surtitre: 'Animations sucrées · par Magnolia Traiteur',
    signature: 'Le sucré en spectacle',
    chapo: 'Fontaine à chocolat, crêpes, gaufres, barbe à papa, churros, pièces montées et corbeilles de fruits : la fête se termine en beauté.',
    sections: true,
    /* fond « barbe à papa » (Jean-Luc, 2026-12-07) : vraie vidéo en gris clair derrière toute la page, le bâton tourne et la barbe à papa
       se forme, plans enchaînés en fondu (sources data/credits-videos-barbe-a-papa.md) ; même mécanique que la mer de /grand-large */
    mer: { video: '/site/v/douceurs/fond-barbe.mp4', tel: '/site/v/douceurs/fond-barbe-tel.mp4', poster: '/site/v/douceurs/fond-barbe.jpg' },
    buffetsDansSections: true, // « Nos buffets » reste à sa place parmi les sections (pas en tête de page)
    uniteApresBuffets: true,
    uniteSurtitre: 'Nos douceurs',
    uniteTitre: 'Animations, desserts et pièces montées',
    voir: 'Voir nos douceurs',
    logos: 'Particuliers et entreprises : ils nous font confiance',
    chiffres: [['800', 'prestations par an'], ['4,9/5', 'sur Google'], ['7 j/7', 'en Île-de-France'], ['{n}', 'douceurs au choix']],
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Crêpes, gaufres, barbe à papa, fontaine à chocolat', 'Pièces montées et corbeilles de fruits', 'Livraison 7 j/7', 'Mariages · anniversaires · baptêmes · entreprises'],
    /* avis du site qui parlent de desserts et de gâteaux (ids mt_ = data/avis-magnolia.json) */
    avis: ['mt_53702', 'mt_46691', 'mt_25466', 'mt_49845', 'mt_53575', 'mt_51604'],
    avisTitre: 'Ils ont fini la fête en douceur',
    equipe: {
      video: '/site/v/animations/crepes.mp4', poster: '/site/v/animations/crepes.jpg',
      surtitre: 'Pour les petits et les grands',
      titre: 'Des douceurs préparées devant vos invités',
      texte: ['Crêpes et gaufres minute, barbe à papa, churros, pop-corn ou fontaine à chocolat : nos animations sucrées sont installées et servies par notre équipe, au milieu de vos invités.', 'Nos desserts et pièces montées arrivent prêts à être découpés. Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France.'],
      points: ['Animateur et matériel compris', 'Desserts prêts à découper', 'Pièces montées pour mariages et baptêmes', 'Devis en quelques minutes'],
    },
    autre: ['/animations-salees', 'Découvrir aussi nos animations salées'],
    fin: 'Prêt à régaler vos invités ?',
  },
  /* Plateaux de fruits de mer en page d'arrivée Google Ads (Jean-Luc, 2026-12-02) : sous le bandeau, la sélection
     habituelle avec la photo du présentoir (plateau3dHtml, présentoir FIXE : animation retirée le 2026-12-06), fond « ambiance mer » (L.mer), puis avis, écailler, Instagram */
  'grand-large': {
    surtitre: 'Écailler traiteur · par Magnolia Traiteur',
    signature: 'Ouvert le jour même, livré sur glace',
    chapo: 'Huîtres, homard, langoustines, crevettes, tourteau et caviar : choisissez vos produits à l’unité, nous ouvrons et dressons votre plateau le jour même.',
    p3: true, // la sélection avec la photo du présentoir (plateau3dHtml) remplace les vignettes
    /* fond « ambiance mer » (Jean-Luc, 2026-12-06) : vraie vidéo sous-marine en gris clair derrière toute la page (sources data/credits-videos-mer.md) */
    mer: { video: '/site/v/mer/fond-mer.mp4', poster: '/site/v/mer/fond-mer.jpg' },
    voir: 'Composer mon plateau',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Ouvert et dressé le jour même', 'Huîtres Gillardeau, homard de Bretagne, caviar', 'Sur glace pilée, avec citrons et rince-doigts', 'Livraison 7 j/7'],
    /* avis du site sur la fraîcheur et la qualité des produits (ids mt_ = data/avis-magnolia.json) ; 51843 cite les huîtres */
    avis: ['mt_51843', 'mt_56173', 'mt_49389', 'mt_45281', 'mt_49904', 'mt_55207'],
    avisTitre: 'Ils ont goûté notre fraîcheur',
    equipe: {
      photo: '/site/c/seafood30/homard.webp.webp', format: 'paysage',
      surtitre: 'Notre écailler',
      titre: 'Ouvert le jour même, livré prêt à poser',
      texte: ['Huîtres Gillardeau, Utah Beach ou pleine mer, homard de Bretagne, langoustines, crevettes, bulots, praires et caviar : nous ouvrons et dressons votre plateau le jour même, pour garder tout l’iode et la fraîcheur.', 'Il arrive sur un lit de glace pilée, avec citrons et rince-doigts, emballé comme un grand paquet cadeau : en plateau à partager, en bar à huîtres ou en complément d’un buffet.'],
      points: ['Dressage, glace, citrons et emballage compris', 'Livraison 7 j/7 en Île-de-France', 'Écailler sur place sur demande', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/seafood30/gillardeau.webp.webp', 'Huîtres Gillardeau sur glace'],
      ['/site/c/seafood30/langoustines-nature-20261110.webp.webp', 'Langoustines cuites'],
      ['/site/c/seafood30/caviar-nature-20261110.webp.webp', 'Caviar Impérial français'],
      ['/site/c/seafood30/oursins.webp.webp', 'Oursins'],
      ['/site/c/seafood30/demi-homard.webp.webp', 'Demi-homard de Bretagne'],
      ['/site/c/seafood30/utah-beach.webp.webp', 'Huîtres Utah Beach'],
    ],
    autre: ['/carte-magnolia', 'Découvrir aussi la carte Magnolia'],
    fin: 'Prêt à faire venir la mer ?',
  },  /* Mobilier et matériel à la location en page d'arrivée Google Ads (Jean-Luc, 2026-12-05) : univers entier, présenté par
     sections (mobilier, vaisselle, cuisine, machines, son, jeux, souvenirs) ; logos clients et chiffres sous la bande défilante.
     Bandeau (photo ou vidéo), titre, textes et Google : Back-office › Catalogue › rubrique › Page d'atterrissage. */
  'mobilier-a-la-location': {
    surtitre: 'Location de matériel · par Magnolia Traiteur',
    signature: 'Votre réception clé en main : livrée, installée, reprise',
    sections: true,
    uniteApresBuffets: true,
    uniteSurtitre: 'À la location',
    uniteTitre: 'Choisissez votre matériel',
    /* fond « mise en place » (Jean-Luc, 2026-12-07) : la brigade prépare la réception (nappe posée, verres disposés,
       salle de tables rondes prête), vraie vidéo en gris clair au ralenti derrière la page, comme /grand-large (sources data/credits-videos-mise-en-place.md) */
    mer: { video: '/site/v/mobilier/fond-mise-en-place.mp4', tel: '/site/v/mobilier/fond-mise-en-place-tel.mp4', poster: '/site/v/mobilier/fond-mise-en-place.jpg' },
    voir: 'Voir le matériel',
    logos: 'Particuliers et entreprises : ils nous font confiance',
    chiffres: [['800', 'prestations par an'], ['4,9/5', 'sur Google'], ['7 j/7', 'livraison et reprise'], ['{n}', 'articles à louer']],
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Livré, installé et repris après la fête', 'Tables, chaises, tentes, vaisselle, sono, jeux', 'Livraison 7 j/7', 'Mariages · anniversaires · séminaires · fêtes'],
    /* avis du site qui parlent de location : matériel, tireuse, tentes, sono, nappes et verres, chafing-dish (ids mt_ = data/avis-magnolia.json) */
    avis: ['mt_45427', 'mt_26352', 'mt_28524', 'mt_19965', 'mt_25115', 'mt_23021'],
    avisTitre: 'Ils ont loué leur matériel chez nous',
    equipe: {
      photo: '/site/c/materiel/verres-tumbler-buffet.webp',
      surtitre: 'Livré, installé, repris',
      titre: 'Vous recevez, nous nous occupons du reste',
      texte: ['Tables, chaises, mange-debout, nappes, tente de réception, vaisselle, verres, chafing-dish, sono, écrans, jeux et photobooth : tout le matériel de votre fête, au même endroit, avec un seul interlocuteur.', 'Nos équipes livrent 7 jours sur 7, installent si vous le souhaitez, puis reprennent tout après l’événement : vous n’avez rien à transporter ni à laver.'],
      points: ['Livraison avec votre traiteur ou seule', 'Installation sur demande', 'Rien à transporter, rien à laver', 'Devis en quelques minutes'],
    },
    /* photos de Jean-Luc et du catalogue, sans texte ni logo */
    insta: [
      ['/site/c/materiel/chaises-velours-bordeaux-salon.webp', 'Chaises en velours bordeaux dans un salon doré'],
      ['/site/c/materiel/tente-4x4.webp', 'Tentes de réception éclairées le soir'],
      ['/site/c/materiel/decoration.webp', 'Tables rondes dressées et décorées pour un mariage'],
      ['/site/c/materiel/flutes-a-champagne.webp', 'Flûtes à champagne prêtes pour le cocktail'],
      ['/site/c/materiel/grand-pack.webp', 'Table dressée avec vaisselle en dur'],
      ['/site/c/materiel/chafing-dish.webp', 'Buffet chaud en chafing-dish'],
    ],
    autre: ['/cocktails-buffets', 'Ajouter un cocktail ou un buffet à votre location'],
    fin: 'Prêt à recevoir vos invités ?',
  },
  /* Produits végétariens et véganes en page d'arrivée Google Ads (Jean-Luc, 2026-12-05) : rubrique entière (adresse gardée),
     compositeur végétarien, nos buffets végétariens, puis toutes les spécialités avec les boutons Végan / Végétarien.
     Bandeau = photo Pexels 41063196 (bruschettas aux légumes) prise en 2400 px ; photo du bloc équipe = Pexels 32121345 (bar à crudités). */
  'traiteur-vegetarien-vegan': {
    surtitre: 'Végétarien, végan, halal · par Magnolia Traiteur',
    titre: 'Traiteur végétarien, végan et halal',
    signature: 'Tout le goût, pour tous vos invités',
    chapo: 'Buffets, cocktails et plus de 120 recettes sans viande ni poisson, venues d’Inde, du Liban, de Chine, des Antilles, d’Italie… et des cocktails aux viandes halal. Des tables colorées et généreuses, pour que chaque invité se régale.',
    seo: ['Traiteur végétarien, végan et halal | Magnolia Traiteur', 'Buffets et cocktails végétariens et végans, plus de 120 recettes du monde, et cocktails halal. Livraison 7 j/7 en Île-de-France.'], // textes Google, sauf si un texte a été tapé à la main dans le back-office
    seoAncien: ['Produits végétariens et véganes | Magnolia Traiteur', 'Buffets végétariens et produits véganes de nos spécialités du monde : indien, libanais, africain, chinois, antillais. Livraison 7 j/7 en Île-de-France.'], // anciens textes automatiques, remplacés
    chapoFixe: true, // ce texte d'accroche plutôt que le chapô de la rubrique (fait pour la publicité)
    sections: true,
    apart: 'veg-halal', // « Nos cocktails halal » juste sous les buffets végétariens, hors des recettes sans viande et de leurs filtres (Jean-Luc, 2026-12-31)
    buffetsCle: 'veg-formules', // « Nos buffets et cocktails végétariens » en tête, comme « Nos buffets » des spécialités
    composer: 'vegetarien', // « Nous composons votre buffet végétarien ou végan » (server/composer.js)
    /* fond « champ de blé » (Jean-Luc, 2026-12-08 : à la place de la vidéo du tracteur, un champ de blé en noir et blanc ; avant : moisson du 2026-12-07),
       même mécanique que la mer de /grand-large ; sources data/credits-videos-ble.md */
    mer: { video: '/site/v/vegetarien/fond-ble.mp4', tel: '/site/v/vegetarien/fond-ble-tel.mp4', poster: '/site/v/vegetarien/fond-ble.jpg', classe: 'page-moisson' },
    logos: 'Particuliers et entreprises : ils nous font confiance',
    chiffres: [['800', 'prestations par an'], ['4,9/5', 'sur Google'], ['7 j/7', 'livraison en Île-de-France'], ['{n}', 'recettes sans viande ni poisson']],
    regimes: true, // boutons « Végan uniquement / Végétarien / Les deux » au-dessus des spécialités
    uniteApresBuffets: true,
    uniteSurtitre: 'Par spécialité',
    uniteTitre: 'Toutes nos recettes végétariennes et véganes',
    voir: 'Voir nos buffets végétariens',
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Plus de 120 recettes sans viande ni poisson', 'Cocktails aux viandes halal', 'Indien · libanais · chinois · antillais · italien · africain', '🌱 Végan et 🌿 végétarien signalés sur chaque produit', 'Livraison 7 j/7', 'Mariages · anniversaires · séminaires · entreprises'],
    /* avis du site sur des buffets variés, libanais (mezzés) et « tout le monde s'est régalé » (ids mt_ = data/avis-magnolia.json) */
    avis: ['mt_56616', 'mt_27762', 'mt_45455', 'mt_39996', 'mt_54332', 'mt_43443'],
    avisTitre: 'Tous leurs invités se sont régalés',
    equipe: {
      photo: 'https://images.pexels.com/photos/32121345/pexels-photo-32121345.jpeg?auto=compress&cs=tinysrgb&w=1600', format: 'paysage',
      surtitre: 'Pour tous vos invités',
      titre: 'Un buffet où personne n’est mis de côté',
      texte: ['Houmous, falafels, taboulé, samoussas, palak paneer, nems et raviolis aux légumes, gratins antillais, mini pennes à la mozzarella, Paris-Brest : des recettes du monde entier, sans viande ni poisson, que tous vos invités ont envie de goûter.', 'Pour une fête entièrement végétarienne, ou pour compléter un buffet classique : chaque produit porte son étiquette 🌱 Végan ou 🌿 Végétarien, et nous vous conseillons pour les allergies.'],
      points: ['Végan et végétarien signalés sur chaque produit', 'Livraison et installation du buffet, 7 j/7', 'Serveurs et maîtres d’hôtel sur demande', 'Devis en quelques minutes'],
    },
    insta: [
      ['/site/c/libanais-produits/houmous-sans-logo-20261106.webp.webp', 'Houmous'],
      ['/site/c/indien-menus/samossas-legumes.webp.webp', 'Samoussas aux légumes'],
      ['/site/c/libanais-produits/taboule.webp.webp', 'Taboulé'],
      ['/site/c/couscous-menus/couscous-vegetarien-sans-logo-20261106.webp.webp', 'Couscous végétarien'], /* nems sur fond noir, trop petits (2026-12-05) */
      ['/site/c/carte-magnolia-photos/entree-carpaccio-de-tomates-avec-burrata-et-basilic.webp.webp', 'Carpaccio de tomates et burrata'],
      ['/site/c/libanais-produits/falafel.webp.webp', 'Falafels'],
    ],
    autre: ['/saveurs-du-monde', 'Découvrir aussi nos saveurs du monde'],
    fin: 'Prêt à régaler tous vos invités ?',
  },
  /* Personnel de réception en page d'arrivée Google Ads (Jean-Luc, 2026-12-07) : univers entier ; bandeau = photo Pexels 3769740
     (serveur souriant au plateau) ; derrière la page, vraie vidéo de service en noir et blanc au ralenti (plateaux de flûtes,
     maître d'hôtel à table), sources data/credits-videos-service-personnel.md ; fondu d'arrivée automatique (.mer-fond). */
  personnel: {
    surtitre: 'Personnel de réception · par Magnolia Traiteur',
    signature: 'Vous recevez, nous servons',
    chapo: 'Maîtres d’hôtel, serveurs, régisseur, grilladin et pizzaïolo : une équipe élégante et souriante qui sert vos invités, pour que vous profitiez de votre soirée.',
    blocTitre: 'Notre personnel de réception',
    voir: 'Voir notre personnel',
    mer: { video: '/site/v/service/fond-service.mp4', poster: '/site/v/service/fond-service.jpg', tel: '/site/v/service/fond-service-tel.mp4' },
    logos: 'Particuliers et entreprises : ils nous font confiance',
    chiffres: [['800', 'prestations par an'], ['4,9/5', 'sur Google'], ['7 j/7', 'en Île-de-France'], ['4 h', 'minimum par personne']],
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Maîtres d’hôtel, serveurs, régisseur', 'Service au plateau, buffet et cocktail', 'Tenue élégante, sourire compris', 'Livraison 7 j/7', 'Mariages · anniversaires · soirées d’entreprise'],
    /* avis du site qui parlent des serveurs et du personnel (ids mt_ = data/avis-magnolia.json) */
    avis: ['mt_59466', 'mt_59482', 'mt_53943', 'mt_49360', 'mt_28520', 'mt_41795'],
    avisTitre: 'Leurs invités ont été servis comme des rois',
    equipe: {
      photo: '/site/c/personnel80-client-20261102.webp.webp', // serveuse qui passe un plateau de pièces cocktail (photo Magnolia)
      surtitre: 'Le service à la française',
      titre: 'Une équipe qui connaît nos buffets par cœur',
      texte: ['Nos serveurs et maîtres d’hôtel arrivent avant vos invités : ils installent le buffet, dressent les tables et préparent le bar. Pendant la réception, ils passent les plateaux, servent le champagne, réapprovisionnent les plats et débarrassent au fil de la soirée.', 'Votre régisseur, en costume, reste à vos côtés : il accueille vos invités, vérifie la liste à l’entrée et donne les consignes à l’équipe. En fin de soirée, tout est rangé.'],
      points: ['Tenue soignée et élégante', 'Installation, service et rangement', '4 heures minimum, heures en plus au même tarif', 'Devis en quelques minutes'],
    },
    autre: ['/cocktails-buffets', 'Ajouter un cocktail ou un buffet à votre réception'],
    fin: 'Prêt à profiter de votre soirée ?',
  },
  /* Petits-déjeuners et pauses café en page d'arrivée Google Ads (Jean-Luc, 2026-12-07) : univers entier (adresse /petits-dejeuners),
     bandeau photo (Pexels 27083015, homme en costume, tasse à la main devant un petit-déjeuner), et derrière toute la page
     une vraie vidéo en gris clair (café versé, pause café d'entreprise, viennoiseries) : sources data/credits-videos-petits-dejeuners.md */
  'petits-dejeuners': {
    surtitre: 'Petit-déjeuner d’entreprise · par Magnolia Traiteur',
    titre: 'Petits-déjeuners et pauses café',
    signature: 'Bien commencer la journée de vos équipes',
    chapo: 'Café chaud, thés, jus de fruits et viennoiseries : pour une réunion, un séminaire ou l’accueil de vos clients, livrés tôt le matin et installés avant l’arrivée de vos invités.',
    chapoFixe: true,
    blocTitre: 'Nos petits-déjeuners et pauses café',
    mer: { video: '/site/v/petits-dejeuners/fond-cafe.mp4', poster: '/site/v/petits-dejeuners/fond-cafe.jpg', tel: '/site/v/petits-dejeuners/fond-cafe-tel.mp4' },
    voir: 'Voir nos formules',
    logos: 'Les entreprises nous font confiance',
    chiffres: [['800', 'prestations par an'], ['4,9/5', 'sur Google'], ['7 j/7', 'livré tôt le matin'], ['{n}', 'formules au choix']],
    defile: ['Plus de 800 prestations par an', '★★★★★ 4,9/5 sur Google', '{avis} avis clients vérifiés', 'Café, thés, jus de fruits et viennoiseries', 'Livré et installé avant vos invités', 'Réunions · séminaires · formations · accueil clients', 'Livraison 7 j/7'],
    /* avis du site laissés par des entreprises : ponctualité, organisation, équipes (ids mt_ = data/avis-magnolia.json) */
    avis: ['mt_59299', 'mt_56169', 'mt_41879', 'mt_26352', 'mt_28562', 'mt_45480'],
    avisTitre: 'Ce que disent les entreprises',
    equipe: {
      photo: '/site/c/bandeaux-lp/petits-dejeuners-croissants.webp', format: 'paysage',
      surtitre: 'Dès le matin',
      titre: 'Vos invités arrivent, le café est prêt',
      texte: ['Nous livrons tôt le matin et nous installons tout : thermos de café et d’eau chaude, sélection de thés, jus de fruits, viennoiseries, tasses et serviettes. Vos invités n’ont plus qu’à se servir.', 'Pour une réunion, une formation, un séminaire ou l’accueil de vos clients, nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France.'],
      points: ['Livré et installé avant l’arrivée de vos invités', 'Café, thés, jus de fruits et viennoiseries', 'Facture et virement pour les entreprises', 'Devis en quelques minutes'],
    },
    autre: ['/entreprises', 'Découvrir toutes nos offres pour les entreprises'],
    fin: 'Prêt à bien commencer la journée ?',
  },
};
const G_LOGO = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
/* bouton « 4,9 ★★★★★ Avis Google » des pages d'arrivée */
function gBadge(c, cls = '') {
  const G = c.reglages.avisGoogle || {};
  return `<a class="g-badge ${cls}" href="${esc(G.url || '/temoignages')}" target="_blank" rel="noopener">${G_LOGO}<span class="g-n">${esc(G.note || '4,9')}</span><span class="g-s"><i aria-hidden="true">★★★★★</i><small>${G.nombre ? `${esc(G.nombre)} avis Google` : 'Avis Google'}</small></span><span class="g-go">Lire les avis ${icon.arrow}</span></a>`;
}
/* photo de bandeau Pexels en 2400 px : version 1200 px sur téléphone. Sinon l'iPhone n'affiche pas la photo animée
   (trop grande pour le zoom lent du bandeau : bandeau gris, vu sur Mobilier et matériel à la location, 2026-12-05) */
const pexelsSrcset = src => /^https:\/\/images\.pexels\.com\/.*[?&]w=\d+/.test(src || '') ? ` srcset="${esc(src.replace(/([?&]w=)\d+/, '$11200'))} 1200w, ${esc(src.replace(/([?&]w=)\d+/, '$12400'))} 2400w" sizes="100vw"` : ''
/* même chose pour nos bandeaux copiés en local (Coffrets, Animations salées et sucrées, 2026-12-05) : fichier -1200.webp à côté */
const bandeauSrcset = src => /^\/site\/c\/(bandeaux-lp\/[\w-]+|personnel-bandeau-serveur)\.webp$/.test(src || '') && !/-1200\.webp$/.test(src) ? ` srcset="${esc(src.replace(/\.webp$/, '-1200.webp'))} 1200w, ${esc(src)} 2600w" sizes="100vw"` : pexelsSrcset(src);
/* produit à l'unité d'une rubrique de formules (option uniteBloc) : section « Produits divers à l'unité » choisie dans sa fiche,
   sinon, sans section choisie, tout produit vendu à la pièce ou à la portion */
const alUnite = (p, slug) => { const k = (p.rangements || {})[slug] || p.rangement; return k ? k === 'divers' : /^(pièce|portion)$/.test(p.unite || ''); };
function pageLanding(c, r, x) {
  const rub = x === r; // univers entier en page d'arrivée (ex. Cocktails & buffets français)
  const L = LANDINGS[x.slug], R = c.reglages, G = R.avisGoogle || {};
  const tel = (R.telephone || '').replace(/\s/g, '');
  const liste = (rub ? (c.byRub.get(r.slug) || []) : prodsDeSous(c, r, x.slug)).slice().sort((a, b) => rub ? compareRub(a, b, r.slug) : (a.ordre ?? 0) - (b.ordre ?? 0));
  const tous = L.p3 ? [] : rub && L.groupes ? L.groupes(liste) : rub && L.sections ? (sectionsRub(r, liste) || [['prestations-carte', r.nom, liste]]).map(b => L.buffetsCle && b[0] === L.buffetsCle ? ['buffets', b[1], b[2]] : b) : rub ? [['buffets', L.blocTitre || 'Nos formules', L.uniteBloc ? liste.filter(p => !alUnite(p, r.slug)) : liste]] : RANGEMENTS.map(([k, t]) => [k, (x.titresSections || {})[k] || t, (L => k === 'buffets' ? parPrix(L) : L)(liste.filter(p => rangementDe(p) === k))]).filter(b => b[2].length);
  const buffets = L.buffetsDansSections ? null : tous.find(b => b[0] === 'buffets');
  const ancre = L.p3 ? '#composer' : buffets ? '#nos-buffets' : '#prestations', voirTxt = L.voir ? L.voir : rub ? 'Voir nos formules' : buffets ? 'Voir nos buffets' : 'Voir nos propositions';
  const unites = rub && L.uniteBloc ? liste.filter(p => alUnite(p, r.slug)) : [];
  const apart = L.apart ? tous.find(b => b[0] === L.apart) : null;
  const blocs = tous.filter(b => (b[0] !== 'buffets' || L.buffetsDansSections) && b !== apart);
  const titreX = rub ? (L.titre || r.titrePage || r.nom) : speTitre(x), chapoX = L.chapoFixe && L.chapo ? L.chapo : rub ? (r.chapo || r.accroche || L.chapo || '') : speChapo(x);
  const gUrl = G.url || '/temoignages';
  const gLogo = G_LOGO;
  const gBouton = (cls = '') => `<a class="g-badge ${cls}" href="${esc(gUrl)}" target="_blank" rel="noopener">${gLogo}<span class="g-n">${esc(G.note || '4,9')}</span><span class="g-s"><i aria-hidden="true">★★★★★</i><small>${G.nombre ? `${esc(G.nombre)} avis Google` : 'Avis Google'}</small></span><span class="g-go">Lire les avis ${icon.arrow}</span></a>`;
  const B = { photo: /* photo Pexels du bandeau prise en 2400 px (nette sur grand écran) */ String(x.bandeauPhoto || x.photo || x.photoAccueil || '').replace(/^(https:\/\/images\.pexels\.com\/.*[?&]w=)1[0-9]{3}\b/, '$12400'), video: x.bandeauVideo ?? x.video ?? '', poster: x.bandeauPoster || '', position: x.bandeauPosition || '' };
  const media = B.video
    ? `<video${vSrc(B.video).a} poster="${esc(B.poster || B.photo || '')}"${B.position ? ` style="object-position:${esc(B.position)}"` : ''} autoplay muted${L.suite?.length ? '' : ' loop'} playsinline preload="metadata" aria-hidden="true" data-autoplay>${vSrc(B.video).i}</video>${(L.suite || []).map(([v, p]) => `<video class="lp-suite" src="${esc(v)}" poster="${esc(p || '')}" muted playsinline preload="metadata" aria-hidden="true" data-suite></video>`).join('')}`
    : img(B.photo, '', '', 'fetchpriority="high"' + bandeauSrcset(B.photo)).replace(' loading="lazy"', '');
  const hero = `<section class="phero land lp-hero${kb(c, B.video ? '' : B.photo, x.slug)}">${media}<div class="phero-c wrap">
    <p class="lp-sur">${esc(L.surtitre)}</p><h1>${titreLignes(titreX)}</h1>${L.signature ? `<p class="phero-sig">${esc(L.signature)}</p>` : ''}<p class="lead">${esc(chapoX)}</p>${L.minCommande ? `<p class="lp-min">${esc(L.minCommande)}</p>` : ''}
    <div class="row land-cta"><a class="btn btn-or" href="${ancre}">${voirTxt}</a>${btnConseil('btn-blanc')}<a class="btn btn-ghost-light" href="tel:${esc(tel)}">${icon.phone}<span>${esc(R.telephone || '')}</span></a></div>
    <div class="lp-conf">${gBouton('clair')}<p class="lp-livr">Livraison 7 j/7 sur Paris et toute l’Île-de-France</p>${P4.site('landing')}</div></div></section>`;
  const defile = `<div class="marquee lp-defile" aria-label="${esc(L.defile.join(' · ').replace('{avis}', nbAvisSite(c)))}"><div class="marquee-t">${[0, 1].map(k => L.defile.map(t => t.replace('{avis}', nbAvisSite(c).replace(/^p/, 'P'))).map(t => `<span${k ? ' aria-hidden="true"' : ''}>${esc(t)}<i>✳\uFE0E</i></span>`).join('')).join('')}</div></div>`;
  const bloc = ([k, t, P], extra = '') => k === 'buffets' && L.formules && P.length && P.every(p => p.formule) ? `<div class="spe-bloc" id="nos-buffets"><h2>${esc(L.formulesTitre || t)}</h2><p class="count">${P.length} ${(L.formulesMot || ['formule', 'formules'])[P.length > 1 ? 1 : 0]} · tarifs TTC${L.formulesTexte ? ' · ' + esc(L.formulesTexte) : ''}</p><div class="cf-grid">${P.map(p => cardFormule(p)).join('')}</div></div>`
    : `<div class="spe-bloc" id="${k === 'buffets' ? 'nos-buffets' : k}"${extra}${L.regimes && k !== 'buffets' ? ' data-bloc' : ''}><h2>${esc(t)}${k === 'produits-a-l-unite' && L.uniteBlocSuite ? ` <small class="h2-suite">${esc(L.uniteBlocSuite)}</small>` : ''}</h2><p class="count">${P.length} ${k === 'produits-a-l-unite' ? 'produit' : 'prestation'}${P.length > 1 ? 's' : ''} · tarifs TTC</p><div class="cards grid${k === 'buffets' || L.anime ? ' kb-anim' : ''}">${P.map(p => card(p, c, { rubNom: false, diapo: !!L.anime })).join('')}</div>${extra && rubmActif(blocs) ? rubmRetour(true) : ''}</div>`;
  const avis = (L.avis || []).map(id => c.avis.find(a => a.id === id && a.statut !== 'masque')).filter(Boolean);
  const titreAvis = t => { t = t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; return t.charAt(0).toUpperCase() + t.slice(1); };
  const avisHtml = avis.length ? `<section class="lp-avis band-creme" id="avis"><div class="wrap">
    <div class="lp-avis-h"><div><p class="eyebrow">Avis clients</p><h2>${esc(L.avisTitre)}</h2></div>${gBouton()}</div>
    <div class="lp-av">${avis.map(a => `<figure class="ent-q">${+a.note ? `<p class="stars" aria-label="${+a.note} sur 5">${'★'.repeat(+a.note)}</p>` : ''}${a.titre ? `<h3>${esc(titreAvis(a.titre))}</h3>` : ''}<blockquote>« ${esc(trunc(String(a.texte).replace(/\s*\n+\s*/g, ' ').replace(/\s*Avis (du )?client.*$|\s*Avis reçu.*$/i, ''), 240))} »</blockquote><figcaption>${esc(a.auteur || (a.lieu ? a.lieu.charAt(0).toUpperCase() + a.lieu.slice(1).toLowerCase() : 'Client Magnolia'))}${a.date ? `<small>${esc(a.date)}</small>` : ''}</figcaption></figure>`).join('')}</div>
    <p class="center lp-avis-tous"><a class="lnk" href="/temoignages">Lire tous nos avis clients ${icon.arrow}</a></p></div></section>` : '';
  const E = L.equipe;
  const equipe = E ? `<section class="wrap lp-eq${E.format === 'paysage' ? ' paysage' : ''}"><div class="lp-eq-v">${E.video ? `<video src="${esc(E.video)}" poster="${esc(E.poster)}" muted loop playsinline autoplay preload="metadata" aria-hidden="true" data-autoplay></video>` : img(E.photo, E.titre)}</div>
    <div class="lp-eq-t"><p class="eyebrow">${esc(E.surtitre || '')}</p><h2>${esc(E.titre)}</h2>${E.texte.map(t => `<p>${esc(t)}</p>`).join('')}<ul class="ent-ok">${E.points.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <div class="row"><a class="btn btn-vert" href="${ancre}">${L.voir || (buffets ? 'Composer mon buffet' : 'Voir nos propositions')}</a>${btnConseil('btn-line')}<a class="lnk" href="tel:${esc(tel)}">ou appelez le ${esc(R.telephone || '')}</a></div></div></section>` : '';
  /* photos Instagram : liste choisie, sinon les premières vraies photos des fiches de la page (une par fiche, sans image d'attente) */
  const instaL = L.insta?.length ? L.insta : liste.map(p => [p.photos?.find(ph => ph?.src && /^\/site\//.test(ph.src) && !/photo-a-venir|\.svg/.test(ph.src))?.src, p.titre]).filter(([s]) => s).filter((v, i, a) => a.findIndex(w => w[0] === v[0]) === i).slice(0, 6);
  const insta = R.instagram && instaL.length >= 3 ? `<section class="wrap lp-ig"><a class="lp-ig-h" href="${esc(R.instagram)}" target="_blank" rel="noopener">${igCouleur('iglp')}<span><b>${esc(igCompte(R.instagram))}</b><small>Nos buffets, nos équipes, vos fêtes : suivez-nous sur Instagram</small></span><span class="btn btn-line">Suivre</span></a>
    <div class="lp-ig-g${instaL.length < 6 ? ' n3' : ''}${L.anime ? ' kb-ig' : ''}">${instaL.map(([src, alt]) => `<a href="${esc(R.instagram)}" target="_blank" rel="noopener" aria-label="${esc(alt)} · Instagram">${img(src, alt)}</a>`).join('')}</div></section>` : '';
  /* produits à l'unité (entrées, plats, accompagnements, desserts, divers) ; juste sous « Nos buffets » si L.uniteApresBuffets
     (page antillaise, Jean-Luc 2026-11-30), sinon après les avis, l'équipe et Instagram */
  /* boutons Végan / Végétarien / Les deux (Produits végétariens et véganes) : filtre de public/js/site.js (« boutique », data-shop) */
  const prodsU = blocs.flatMap(b => b[2]);
  const regimes = L.regimes ? `<div class="regimes" role="group" aria-label="Choisir les produits"><p class="regimes-q">Que recherchez-vous ?</p>
    <div class="regimes-b"><button type="button" data-regime-f="vegan" aria-pressed="false">🌱 Végan uniquement <b class="nb">${prodsU.filter(p => p.regime === 'vegan').length}</b></button><button type="button" data-regime-f="vegetarien" aria-pressed="false">🌿 Végétarien <small>(lait, œufs, fromage)</small> <b class="nb">${prodsU.filter(p => p.regime === 'vegetarien').length}</b></button><button type="button" class="on" data-regime-f="" aria-pressed="true">Les deux <b class="nb">${prodsU.length}</b></button></div></div>` : '';
  const alaCarte = blocs.length ? `<section class="wrap shop spe-sections" id="prestations"${rubmActif(blocs) ? ' data-rubm' : ''}${L.regimes ? ' data-shop' : ''}><div class="shop-bar lp-unite-h"><p class="eyebrow">${esc(L.uniteSurtitre || 'À la carte')}</p><h2>${esc(L.uniteTitre || 'Composez votre menu à l’unité')}</h2>${rubmActif(blocs) ? rubmRetour() : ''}</div>
  ${regimes}${rubmTuiles(blocs)}${blocs.map(b => bloc(b, ' data-rubm-bloc')).join('')}</section>\n` : '';
  /* logos clients et chiffres sous la bande défilante (option L.logos / L.chiffres ; {n} = nombre de prestations de la page) */
  const chiffresHtml = L.chiffres ? `<section class="chiffres wrap lp-chiffres">${L.chiffres.map(([v, t]) => { v = v.replace('{n}', String(liste.length - (apart ? apart[2].length : 0))); return `<div><b>${esc(v)}</b>${/\/\s*5\s*$/.test(v) ? '<i class="etoiles" aria-hidden="true">★★★★★</i>' : ''}<span>${esc(t)}</span></div>`; }).join('')}</section>` : '';
  /* fond « ambiance mer » : vidéo fixe derrière tout le contenu ; image seule si animations réduites ou économie de données (public/js/site.js, data-mer) */
  /* L.mer.tel : version téléphone (portrait, recadrée) servie sous 700 px de large, comme /plateaux-repas et /entreprises */
  const mer = L.mer ? `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${esc(L.mer.poster)}">${L.mer.tel ? `<source src="${esc(L.mer.tel)}?v=${V}" type="video/mp4" media="(max-width: 700px)">` : ''}<source src="${esc(L.mer.video)}?v=${V}" type="video/mp4"></video></div>` : '';
  const body = `${mer}${hero}${defile}${L.logos ? bandeLogos(c, { lien: true, titre: L.logos }) : ''}${paveNoel(c, L.noel)}
${L.p3 ? plateau3dHtml(c, r, liste) : `<section class="wrap shop spe-sections lp-top">${L.composer === 'vegetarien' ? composerHtml() : L.composer === 'francais' ? composerFrancaisHtml(c) : L.composer === 'specialite' ? composerFrancaisHtml(c, { spe: x.slug }) : ''}${x.introTexte ? `<div class="spe-intro">${x.introTitre ? `<h2>${esc(x.introTitre)}</h2>` : ''}${String(x.introTexte).split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => `<p>${esc(l)}</p>`).join('')}</div>` : ''}${buffets ? bloc(buffets) : ''}${apart ? bloc(apart) : ''}${unites.length ? bloc(['produits-a-l-unite', L.uniteBloc, unites]) : ''}</section>`}
${chiffresHtml}${L.uniteApresBuffets ? alaCarte + avisHtml + equipe + insta : L.instaApresUnite ? (L.avisAvantInsta ? equipe + alaCarte + avisHtml + insta : avisHtml + equipe + alaCarte + insta) : avisHtml + equipe + insta + alaCarte}
${require('./blog-pages').blocSpecialite(c, x)}
<section class="cta wrap lp-fin"><h2>${esc(L.fin)}</h2><div class="row"><a class="btn btn-vert" href="${ancre}">${voirTxt}</a>${btnConseil('btn-line')}<a class="lnk" href="tel:${esc(tel)}">ou appelez le ${esc(R.telephone || '')}</a></div>${gBouton()}<p class="lp-autres">${L.autre ? `<a class="lnk" href="${esc(L.autre[0])}">${esc(L.autre[1])} ${icon.arrow}</a>` : rub ? `<a class="lnk" href="/saveurs-du-monde">Découvrir nos saveurs du monde ${icon.arrow}</a>` : `<a class="lnk" href="/${esc(r.slug)}">Découvrir nos autres saveurs du monde ${icon.arrow}</a>`}</p></section>`;
  const SA = x.seoAuto || {}, aLaMain = (v, a, i) => v && v !== a && v !== (L.seoAncien || [])[i]; /* texte tapé dans le back-office : il gagne toujours */
  return layout(c, { title: aLaMain(x.seoTitre, SA.titre, 0) || !L.seo ? x.seoTitre || titreX : L.seo[0], description: aLaMain(x.seoDescription, SA.description, 1) || !L.seo ? x.seoDescription || chapoX : L.seo[1], body, path: rub ? '/' + r.slug : `/${r.slug}/${x.slug}`, conseil: { nom: titreTexteLp(titreX), evenement: L.evenement || '' }, image: x.bandeauPhoto || x.photo || x.photoAccueil, bodyClass: L.mer ? 'page-lp page-mer' + (L.mer.classe ? ' ' + L.mer.classe : '') : 'page-lp', scripts: L.p3 ? `<script src="/js/plateau.js?v=${V}" defer></script>` : '' });
}

/* ---------- Plateaux repas en page d'arrivée Google Ads (Jean-Luc, 2026-11-30 : « plateau repas » dans le 91) ----------
   Bandeau vidéo + promesse, bande défilante, nos atouts, comment commander, nos plateaux (fixes puis ceux du mois,
   avec leurs textes), avis d'entreprises, le déjeuner de bureau, carte de livraison (8 km), questions fréquentes,
   appel final ; barre « Choisir mes plateaux / Appeler » en bas de l'écran sur téléphone. */
const LP_PLATEAUX = {
  surtitre: 'Plateaux repas · Essonne (91), Paris et Île-de-France',
  signature: 'Le déjeuner de bureau, livré et à déguster', /* Jean-Luc, 2026-12-03 */
  /* présentation sous le titre (Jean-Luc, 2026-12-07) : bols kraft éco-responsables, micro-ondes, parts généreuses */
  bols: 'Livrés dans des bols kraft éco-responsables, qui passent au micro-ondes, avec des parts généreusement servies.',
  defile: ['★★★★★ 4,9/5 sur Google', 'Plateaux chinois, antillais, indien et libanais faits maison', 'Livraison offerte à 8 km dès 3 plateaux', 'Commandez la veille avant midi pour le lendemain', 'Livré le matin, entre 10 h et 12 h', 'Massy · Palaiseau · Saclay · Courtabœuf · Les Ulis · Orsay', 'Réunions · séminaires · formations'],
  atouts: [
    ['🚚', 'Livraison offerte', 'Dès 3 plateaux ou 100 € de commande autour de Villebon : Massy, Palaiseau, Saclay, Courtabœuf, Les Ulis, Orsay…'],
    ['⏰', 'Commande la veille avant midi', 'Une réunion demain ? Commandez avant midi : vos plateaux sont livrés le lendemain matin.'],
    ['🕙', 'Livré entre 10 h et 12 h', 'Vous choisissez votre créneau : 10 h – 11 h ou 11 h – 12 h. Livraison en caisses frigorifiques pour garder la fraîcheur.'],
    ['🥗', 'Un vrai repas complet', 'Entrée, plat, fromage, dessert et pain, chacun dans son bol kraft : plateaux froids prêts à déguster, ou plat chaud à réchauffer 2 minutes au micro-ondes, en remuant à mi-chauffe.'],
    /* Jean-Luc (2026-12-02) : à la place de la caisse réfrigérée, montrer qu'il n'y a pas que du français */
    ['🌍', 'Le tour du monde à midi', 'Pas que du français : chinois, libanais, antillais, indien… Changez de saveurs chaque jour avec nos plateaux du monde.'],
    ['🎁', 'Micro-ondes offert', 'Après 10 commandes, nous vous prêtons un micro-ondes, gratuitement, tant que vous commandez ; repris après 3 mois sans commande.'],
  ],
  etapes: [
    ['Choisissez vos plateaux', 'Le plateau de la semaine, ou l’un de nos plateaux repas : à composer, froids ou avec un plat chaud à réchauffer. Boissons sans alcool en supplément : 1,50 €.'],
    ['Envoyez votre demande', 'Ajoutez vos plateaux à votre sélection et validez votre commande, la veille avant midi pour le lendemain. Vous réglez directement en ligne, sans attendre de devis.'],
    ['Nous livrons le matin', 'Vos plateaux arrivent dans le créneau choisi, entre 10 h et 11 h ou entre 11 h et 12 h, prêts à déguster, avec couverts, serviette et pain.'],
  ],
  /* avis du site qui parlent de déjeuners d'entreprise (ids mt_ = data/avis-magnolia.json) */
  avis: ['mt_45992', 'mt_28562', 'mt_26529', 'mt_41879', 'mt_24244', 'mt_41660'],
  avisTitre: 'Les entreprises nous font confiance',
  equipe: {
    /* Jean-Luc (2026-12-09) : des collègues qui déjeunent ensemble en réunion, avec leurs boîtes kraft (Pexels 8518842, recadrée
       pour retirer le tableau blanc écrit) ; remplace la paella du plateau Fiesta de Valence (photoPlateau retiré) */
    photo: '/site/c/plateaux-repas/dejeuner-reunion-collegues.webp',
    photoAlt: 'Trois collègues qui déjeunent ensemble autour de la table de réunion, avec leurs boîtes kraft',
    surtitre: 'Pour vos équipes',
    titre: 'Le déjeuner de réunion, sans souci',
    texte: ['Réunion, comité de direction, formation, séminaire ou simple déjeuner d’équipe : chaque plateau est un vrai repas, servi dans des bols kraft à couvercle transparent, livré avec couverts, serviette, condiments et la carte du menu.', 'Commande et paiement en ligne en quelques minutes, facture envoyée par e-mail, et une équipe joignable au téléphone pour vos changements de dernière minute.'],
    points: ['Livrés le matin, en caisses frigorifiques', 'Allergènes indiqués sur notre site pour chaque plateau', 'Paiement en ligne, facture par e-mail', 'Un interlocuteur au 07 63 66 98 92'],
  },
  faq: [
    ['Où livrez-vous vos plateaux repas ?', 'À moins de 8 km de notre laboratoire de Villebon-sur-Yvette (Massy, Palaiseau, Saclay, Courtabœuf, Les Ulis, Orsay, Villebon…), la livraison est offerte dès 3 plateaux ou 100 € de commande. De 8 à 15 km : 15 € TTC, offerte dès 250 €. De 15 à 25 km : 29 € TTC, offerte dès 600 €. Au-delà de 25 km : sur devis, faites-nous une demande.'],
    ['Quand faut-il commander ?', 'La veille avant midi, pour une livraison le lendemain matin. Pour un grand nombre de plateaux ou un séminaire, prévenez-nous quelques jours avant : nous nous organisons.'],
    ['Livrez-vous le week-end ?', 'Nous livrons du lundi au samedi, pas le dimanche. Le samedi, seulement nos plateaux du monde (chinois, indien, libanais, antillais, espagnol et japonais) et notre plateau de fruits de mer. Les autres plateaux français, dont le plateau du jour, sont livrés du lundi au vendredi.'],
    ['À quelle heure sont livrés les plateaux ?', 'Le matin, dans le créneau que vous choisissez à la commande : entre 10 h et 11 h, ou entre 11 h et 12 h. Ils voyagent en caisses frigorifiques ; gardez-les ensuite au frais jusqu’au déjeuner.'],
    ['Les plateaux sont-ils livrés froids ?', 'Oui : tous nos plateaux sont livrés froids, le matin, au frais, en caisses frigorifiques. Les plateaux froids sont prêts à déguster ; les plateaux à réchauffer ont un plat à passer 2 minutes au micro-ondes, dans son bol kraft, couvercle retiré, en remuant à mi-chauffe.'],
    ['Comment sont présentés les plateaux ?', 'Chaque plat a son bol kraft à couvercle transparent : l’entrée en bol de 500 ml, la viande ou le poisson en 500 ml, l’accompagnement en 750 ml, et le dessert dans une barquette kraft. Nous vous livrons le tout avec couverts, serviette, condiments et la carte du menu. Un vrai repas, loin du plateau de cantine.'],
    ['Y a-t-il un minimum de commande ?', 'La livraison se fait dès 3 plateaux ou 100 € de commande. Vous pouvez mélanger les plateaux comme vous le souhaitez.'],
    ['La boisson et le pain sont-ils compris ?', 'Le petit pain individuel est compris dans chaque plateau. Les boissons sont en supplément : 1,50 € TTC les boissons sans alcool (Coca-Cola, Coca-Cola Zéro, Evian, San Pellegrino, jus d’orange), 3 € TTC les bières (Heineken, et selon le plateau la bière chinoise Tsingtao, japonaise Asahi ou indienne Kingfisher). Un petit pain de plus : 1 € TTC.'],
    ['Avez-vous des plateaux végétariens ou sans porc ?', 'Oui : le Jardin potager est végétarien, et aucun de nos plateaux froids ne contient de porc. Pour une allergie, appelez-nous : nous vous conseillons.'],
    /* plateaux repas = commande directe, pas de devis ni d'acompte (Jean-Luc, 2026-12-08 : la règle 800 € / 50 % est celle du traiteur) */
    ['Comment payer ?', 'Directement en ligne, au moment de la commande : par carte bancaire. Vous êtes client en compte ? Réglez sur facture, avec votre code client. Vous pouvez aussi payer en espèces au livreur, à la livraison (1 000 € au plus, merci de prévoir l’appoint).'],
  ],
  fin: 'Votre prochaine réunion mérite un bon déjeuner',
};
/* pavé « Plat à réchauffer » sur les vignettes (Jean-Luc, 2026-12-01) : Prestige, Soleil des îles, Jardin de Canton, Bistrot du chef, Palais de Jaipur */
const PAVE_CHAUD = new Set(['plateau-repas-prestige', 'plateau-repas-soleil-des-iles', 'plateau-repas-soleil-accras', 'plateau-repas-case-creole', 'plateau-repas-marche-creole', 'plateau-repas-jardin-de-canton', 'plateau-repas-bistrot-du-chef', 'plateau-repas-palais-de-jaipur', 'plateau-repas-saveurs-de-beyrouth', 'plateau-repas-fiesta-de-valence', 'plateau-repas-panier-de-bambou']);
/* camionnettes de livraison Magnolia Traiteur, dessinées en SVG avec un effet 3D (Jean-Luc, 2026-12-01) : elles traversent
   le pavé « Zones de livraison » de la page Plateaux repas, l'une après l'autre, en boucle (styles « rz- » dans site.css) */
/* vraie camionnette blanche au logo Magnolia Traiteur (Jean-Luc, 2026-12-08) : le logo est dans l'image elle-même, donc fixe sur la carrosserie. */
// Scooter retiré pour l’instant (Jean-Luc 2026-12-08) : remettre SCOOTER_PHOTO() dans la piste .rz-b.
const SCOOTER_PHOTO = () => `<img class="rz-van rz-scoot" src="${versionne('/site/c/plateaux-repas/scooter-magnolia.webp')}" alt="" width="300" height="269" loading="lazy" decoding="async">`;
const CAMION_PHOTO = () => `<img class="rz-van" src="${versionne('/site/c/plateaux-repas/camionnette-magnolia.webp')}" alt="" width="480" height="201" loading="lazy" decoding="async">`;
function camionSvg(k) {
  const C = k === 'creme'
    ? { h: '#fffaf0', m: '#f3ead6', b: '#d9ccb0', toit: '#ffffff', face: '#c9b993', txt: '#1d3b2f', sous: '#b8913a', fil: '#1d3b2f' }
    : { h: '#3a6b55', m: '#1d3b2f', b: '#11261d', toit: '#4d8069', face: '#0d1f17', txt: '#fbf3e2', sous: '#d8b45e', fil: '#b8913a' };
  const g = 'rz' + k;
  const roue = x => `<g transform="translate(${x} 53)"><circle r="11" fill="#1b1b1b"/><circle r="10" fill="#2b2b2b"/><g class="rz-w"><circle r="5.6" fill="url(#${g}j)"/><path d="M0-5.6V5.6M-5.6 0H5.6M-4 -4 4 4M-4 4 4-4" stroke="#8d8d8d" stroke-width="1"/><circle r="1.8" fill="#5a5a5a"/></g></g>`;
  return `<svg viewBox="0 0 172 70" width="150" height="61" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="${g}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.h}"/><stop offset=".55" stop-color="${C.m}"/><stop offset="1" stop-color="${C.b}"/></linearGradient>
    <linearGradient id="${g}v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9f3f6"/><stop offset=".5" stop-color="#9fc0cc"/><stop offset="1" stop-color="#5b7f8c"/></linearGradient>
    <radialGradient id="${g}j" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#9a9a9a"/></radialGradient>
    <linearGradient id="${g}p" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff3c4" stop-opacity=".75"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient>
    <radialGradient id="${g}o" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="80" cy="63" rx="74" ry="5" fill="url(#${g}o)"/>
    <path class="rz-phare" d="M151 44 172 38V56L151 50Z" fill="url(#${g}p)"/>
    <g class="rz-caisse">
      <path d="M10 9 16 4H108L104 9Z" fill="${C.toit}"/>
      <rect x="6" y="9" width="100" height="44" rx="5" fill="url(#${g}c)"/>
      <path d="M106 19H128Q137 19 143 30L150 40Q153 44 153 49V53H106Z" fill="url(#${g}c)"/>
      <path d="M150 40 155 43Q157 46 157 50V54L153 53V49Q153 44 150 40Z" fill="${C.face}"/>
      <path d="M110 22H127Q133 22 137 30L141 37H110Z" fill="url(#${g}v)"/>
      <path d="M114 22H119L112 33V25Z" fill="#fff" opacity=".55"/>
      <rect x="106" y="19" width="2.2" height="34" fill="${C.b}" opacity=".5"/>
      <rect x="122" y="40" width="7" height="1.6" rx=".8" fill="${C.fil}"/>
      <rect x="6" y="41" width="150" height="2.6" fill="${C.fil}"/>
      <rect x="150" y="44" width="5" height="4" rx="1.2" fill="#fff6cf"/>
      <rect x="5" y="15" width="2.4" height="8" rx="1" fill="#d9442f"/>
      <g transform="translate(26 25)"><g fill="${C.sous}"><ellipse cx="0" cy="-4.2" rx="2.4" ry="4.4"/><ellipse cx="0" cy="-4.2" rx="2.4" ry="4.4" transform="rotate(72)"/><ellipse cx="0" cy="-4.2" rx="2.4" ry="4.4" transform="rotate(144)"/><ellipse cx="0" cy="-4.2" rx="2.4" ry="4.4" transform="rotate(216)"/><ellipse cx="0" cy="-4.2" rx="2.4" ry="4.4" transform="rotate(288)"/></g><circle r="1.8" fill="${C.txt}"/></g>
      <text x="67" y="27" text-anchor="middle" font-family="Jost, Poppins, Arial, sans-serif" font-size="15" font-weight="600" fill="${C.txt}">Magnolia</text>
      <text x="67" y="37" text-anchor="middle" font-family="Jost, Poppins, Arial, sans-serif" font-size="7.4" font-weight="600" letter-spacing="2.6" fill="${C.sous}">TRAITEUR</text>
      <path d="M8 11H104" stroke="#fff" stroke-opacity=".35" stroke-width="1.4"/>
    </g>
    <path d="M22 53A12 12 0 0 1 46 53" fill="${C.b}"/><path d="M112 53A12 12 0 0 1 136 53" fill="${C.b}"/>
    ${roue(34)}${roue(124)}
    <g class="rz-fumee" fill="#b9b3a6"><circle cx="2" cy="50" r="2.6"/><circle cx="-4" cy="47" r="2"/></g></svg>`;
}
/* aperçu du lien = plateau Case créole en bols kraft, titre écrit sur la photo (Jean-Luc, 2026-12-08) */
const PARTAGE_PLATEAUX = '/site/c/plateaux-repas/partage-plateaux-case-creole.jpg';
/* coffret à partager vu depuis la page Plateaux repas (Jean-Luc, 2026-12-03) : sa fiche s'ouvre à /plateaux-repas/<fiche>
   et se commande comme les plateaux (server/commande-plateaux.js, coffretAvecPlateaux) ; adresse canonique inchangée */
const hrefAvecPlateaux = p => require('./commande-plateaux').coffretAvecPlateaux(p) ? '/plateaux-repas/' + p.slug : prodHref(p);
function pagePlateaux(c, r) {
  const L = LP_PLATEAUX, R = c.reglages, PR = require('./plateaux-repas');
  const tel = (R.telephone || '').replace(/\s/g, '');
  const liste = c.byRub.get(r.slug) || [];
  const sections = (sectionsRub(r, liste) || [['plateaux-repas', 'Nos plateaux repas', liste]]).slice();
  const ancre = '#' + (sections[0]?.[0] || 'prestations');
  const B = { photo: r.bandeauPhoto || r.photo, video: r.bandeauVideo || '', poster: r.bandeauPoster || '', position: r.bandeauPosition || '' };
  const media = B.video
    ? `<video${vSrc(B.video).a} poster="${esc(B.poster || B.photo || '')}"${B.position ? ` style="object-position:${esc(B.position)}"` : ''} autoplay muted loop playsinline preload="metadata" aria-hidden="true" data-autoplay>${vSrc(B.video).i}</video>`
    : img(B.photo, '', '', 'fetchpriority="high"').replace(' loading="lazy"', '');
  /* Jean-Luc (2026-12-01) : bandeau = sa photo du plateau kraft vu de dessus, animée (fond flou qui glisse + photo nette en cadre
     qui zoome lentement sur ordinateur ; plein écran avec zoom lent sur téléphone). Styles « lpk- » dans site.css. */
  const BK = '/site/c/plateaux-repas/bandeau-plateau-kraft.webp';
  const mediaK = `<img class="lpk-fond" src="/site/c/plateaux-repas/bandeau-plateau-fond.webp" alt="" aria-hidden="true"><div class="lpk-cadre"><img src="${BK}" alt="Plateau repas Magnolia vu de dessus : rouget, brie, pain, œufs et tartine, dans son coffret kraft" width="509" height="708" fetchpriority="high"></div>`;
  void media;
  /* Jean-Luc (2026-12-01, 2e demande) : la vidéo Adobe Stock qu'il a fournie remplace la photo animée, en plein bandeau */
  const VB = '/site/v/plateaux-repas/bandeau-plateaux';
  /* ?v= (versionne) : sinon les téléphones gardent l'ancienne vidéo en cache (bandeau changé le 2026-12-08) */
  const mediaV = `<video poster="${versionne(VB + '.jpg')}" autoplay muted loop playsinline preload="auto" aria-hidden="true" data-autoplay><source src="${versionne(VB + '-tel.mp4')}" type="video/mp4" media="(max-width: 700px)"><source src="${versionne(VB + '.mp4')}" type="video/mp4"></video>`;
  void mediaK;
  /* « À partir de … le plateau » (Jean-Luc, 2026-12-03) : le plus petit prix des plateaux en vente sur la page */
  const prixMin = Math.min(...liste.filter(p => /plateau/i.test(p.unite || '') && +p.prixCents > 0 && !p.rupture).map(p => +p.prixCents)); const prixMinOk = isFinite(prixMin) ? prixMin : 0;
  const hero = `<section class="phero land lp-hero lpv">${mediaV}<div class="phero-c wrap">
    <p class="lp-sur">${esc(L.surtitre)}</p><h1>${titreLignes(r.titrePage || r.nom)}</h1><p class="phero-sig">${esc(L.signature)}</p>
    <p class="lp-bols"><span aria-hidden="true">🌿</span> ${esc(L.bols)}</p>
    <div class="row land-cta"><a class="btn btn-or" href="${ancre}">Choisir mes plateaux</a><a class="btn btn-ghost-light" href="tel:${esc(tel)}">${icon.phone}<span>${esc(R.telephone || '')}</span></a></div>
    <div class="lp-conf">${gBadge(c, 'clair')}${prixMinOk ? `<p class="lp-livr lp-prix">À partir de ${esc(euros(prixMinOk))} le plateau</p>` : ''}<p class="lp-livr lp-cmdmin">Commande minimum : ${LIVR.MIN_PLATEAUX} plateaux ou 100 €</p><p class="lp-livr">Livraison offerte à 8 km de Villebon-sur-Yvette</p></div></div></section>`;
  const defile = `<div class="marquee lp-defile" aria-label="${esc(L.defile.join(' · '))}"><div class="marquee-t">${[0, 1].map(k => L.defile.map(t => `<span${k ? ' aria-hidden="true"' : ''}>${esc(t)}<i>✳\uFE0E</i></span>`).join('')).join('')}</div></div>`;
  const atouts = `<section class="wrap lpp-atouts" aria-label="Nos atouts"><p class="eyebrow center">Pourquoi Magnolia</p><h2 class="center">Des plateaux repas copieux, livrés à l’heure</h2>
    <div class="lpp-at">${L.atouts.map(([i, t, x]) => `<div class="lpp-a"><span class="lpp-i" aria-hidden="true">${i}</span><h3>${esc(t)}</h3><p>${esc(x)}</p></div>`).join('')}</div></section>`;
  const etapes = `<section class="lpp-etapes band-creme"><div class="wrap"><p class="eyebrow center">Comment commander</p><h2 class="center">Simple comme un déjeuner</h2>
    <ol class="lpp-et">${L.etapes.map(([t, x], i) => `<li><span class="lpp-n">${i + 1}</span><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ol>
    <p class="center"><a class="btn btn-vert" href="${ancre}">Choisir mes plateaux</a></p></div></section>`;
  const moisT = x => String(x).replace(/\{mois\}/g, PR.moisLibelle());
  /* plateau Prestige mis en avant (Jean-Luc, 2026-11-30) : grande photo, composition, prix, bouton vers sa fiche */
  const prestigeHtml = (t, P) => P.map(p => `<div class="spe-bloc lpp-prestige" id="plateaux-prestige"${cuisineDe(p) ? ` data-cuisine="${esc(cuisineDe(p))}"` : ''}${(FM => ` data-temp="${FM.temperatureDe(p)}"${FM.halalDe(p) ? ' data-halal="1"' : ''}${FM.vegeDe(p) ? ' data-vege="1"' : ''}${FM.veganDe(p) ? ' data-vegan="1"' : ''}${FM.casherDe(p) ? ' data-casher="1"' : ''}`)(require('./plateaux-froids-monde'))}><div class="lpp-pr">
    <a class="lpp-pr-ph" href="${esc(prodHref(p))}">${img(p.photos?.[0]?.src, p.photos?.[0]?.alt || p.titre)}<span class="lpp-pr-badge">✦ De la semaine</span></a>
    <div class="lpp-pr-t"><p class="eyebrow">Livré le matin</p><h2>${avecDrapeau(esc(t))}${p.origine && !/\(/.test(t) ? ` <span class="lpp-pr-o">${avecDrapeau(`(${esc(p.origine)})`)}</span>` : ''}</h2><p class="lpp-pr-date" data-jour-paris>${esc(PR.jourLibelle())}</p><p class="lead">${esc(String(p.sousPhoto?.[0] || p.extrait || '').replace(/\s*:$/, '.'))}</p>
    <ul class="lpp-pr-l">${(p.sousPhoto || []).slice(0, (i => i < 0 ? undefined : i)((p.sousPhoto || []).findIndex(l => /^\*\*Les prochains jours/.test(l)))).filter(l => /^- \*\*/.test(l) && !/^- \*\*Boisson en supplément/.test(l)).map(l => { const m = l.match(/^- \*\*(.+?)\*\*\s*:\s*(.*)$/); return m ? `<li><b>${esc(m[1])}</b> ${esc(m[2])}</li>` : ''; }).join('')}${(p.sousPhoto || []).some(l => /^- \*\*Boisson en supplément/.test(l)) ? '<li><b>Boissons</b> en supplément, 1 €</li>' : ''}</ul>
    <p class="lpp-pr-prix"><b>${esc(euros(p.prixCents))}</b> TTC le plateau</p>${stockHtml(p)}
    <div class="row">${require('./stock-plateaux').etat(p)?.epuise ? '' : `<a class="btn btn-or" href="${esc(prodHref(p))}">Commander mon plateau de la semaine</a>`}<a class="lnk" href="#plateaux-jour">ou voir tous nos plateaux repas</a></div></div></div></div>`).join('');
  /* Jean-Luc (2026-11-30) : tous nos coffrets à partager, sous les plateaux du mois (ils restent dans leur rubrique) */
  const coffrets = (c.byRub.get('coffrets-plateaux') || []).filter(p => p.statut !== 'masque' && p.horsPlateaux !== true).slice().sort((a, b) => ordreDans(a, 'coffrets-plateaux') - ordreDans(b, 'coffrets-plateaux'));
  /* Jean-Luc (2026-12-01) : on simplifie : une seule grille « Nos plateaux repas » (ex « Nos incontournables, disponibles toute l'année »),
     les plateaux du mois à la suite, sans leur titre ni leur texte d'intro. Le pavé « Prêt à déguster » (ex « Plateau froid ») reste sur ces plateaux. */
  const iJ = sections.findIndex(x => x[0] === 'plateaux-jour'), iF = sections.findIndex(x => x[0] === 'plateaux-froids');
  if (iJ >= 0 && iF >= 0) { sections[iJ] = ['plateaux-jour', 'Nos plateaux repas', [...sections[iJ][2], ...sections[iF][2]], ' ']; sections.splice(iF, 1); }
  else if (iJ >= 0) sections[iJ] = ['plateaux-jour', 'Nos plateaux repas', sections[iJ][2], ' '];
  /* plateau de fruits de mer pour 2 : avec les coffrets à partager, pas dans les plateaux individuels (Jean-Luc, 2026-12-08) */
  const aPart = [];
  for (const sx of sections) { const garde = []; for (const p of sx[2]) (CMDP_V.aPartager(p) ? aPart : garde).push(p); sx[2] = garde; }
  for (let i = sections.length - 1; i >= 0; i--) if (!sections[i][2].length) sections.splice(i, 1);
  coffrets.unshift(...aPart);
  if (coffrets.length) sections.push(['coffrets-a-partager', 'Nos coffrets à partager', coffrets, 'Pour un déjeuner convivial à plusieurs, en réunion ou en séminaire : nos coffrets et plateaux à partager, prêts à poser au centre de la table.']);
  /* Filtre des plateaux (Jean-Luc, 2026-12-02 puis 2026-12-03) : petits boutons à droite de la mention « barquettes micro-ondables » :
     Tous / À réchauffer / Prêt à déguster / Halal / Végétarien, combinables (ex. À réchauffer + Halal). Champs `temperature`, `halal`
     et `regime` de chaque plateau (back-office). Tri sur la page sans recharger (bloc « Filtre des plateaux » de public/js/site.js).
     Lien direct : ?plateaux=froids, ?plateaux=chauds,halal… */
  const FM = require('./plateaux-froids-monde'), temp = FM.temperatureDe;
  /* Jean-Luc (2026-12-03) : bulle « Cuisine » : liste de nos cuisines (antillaise, chinoise, indienne…), d'après l'origine du plateau */
  const ORIG = require('./plateaux-repas').ORIGINES || {};
  const cuisineDe = p => String(p.origine || ORIG[p.slug] || (titreTexte(p.titre || '').match(/\(([^)]+)\)\s*$/) || [])[1] || '').trim().toLowerCase().split(/\s+/)[0];
  const cuisineNom = o => { const f = o === 'grec' ? 'grecque' : /ien$/.test(o) ? o + 'ne' : /s$/.test(o) ? o + 'e' : /e$/.test(o) ? o : o + 'e'; return f.charAt(0).toUpperCase() + f.slice(1); };
  const fAttrs = p => `${cuisineDe(p) ? ` data-cuisine="${esc(cuisineDe(p))}"` : ''} data-temp="${temp(p)}"${FM.halalDe(p) ? ' data-halal="1"' : ''}${FM.vegeDe(p) ? ' data-vege="1"' : ''}${FM.veganDe(p) ? ' data-vegan="1"' : ''}${FM.casherDe(p) ? ' data-casher="1"' : ''}`;
  const tousPl = sections.filter(x => x[0] !== 'coffrets-a-partager').flatMap(x => x[2]);
  const nbF = f => tousPl.filter(f).length;
  const choixF = [['chaud', '🔥', 'À réchauffer', p => temp(p) === 'chaud'], ['froid', '🥗', 'Prêt à déguster', p => temp(p) === 'froid'],
    ['halal', '', 'Halal', FM.halalDe], ['casher', '', 'Casher', FM.casherDe], ['vege', '🌿', 'Végétarien', FM.vegeDe], ['vegan', '🌱', 'Végan', FM.veganDe]].filter(([, , , f]) => nbF(f) > 0);
  /* Jean-Luc (2026-12-03) : deux bulles de plus, « Coffrets à partager » et « Plateaux à partager » : elles n'affichent que ces
     produits (rubrique Coffrets & plateaux, partagée selon l'unité coffret / plateau), qui remontent juste sous les bulles. */
  const partageDe = p => /coffret/i.test(p.unite || '') || (!/plateau/i.test(p.unite || '') && /^coffret/i.test(titreTexte(p.titre || ''))) ? 'coffret' : 'plateau';
  const nbP = k => coffrets.filter(p => partageDe(p) === k).length;
  const choixP = [['coffret', '📦', 'Coffrets à partager'], ['plateau', '🧺', 'Plateaux à partager']].filter(([k]) => nbP(k) > 0);
  const cuisines = [...tousPl.reduce((m, p) => { const o = cuisineDe(p); if (o) m.set(o, (m.get(o) || 0) + 1); return m; }, new Map())].sort((x, y) => cuisineNom(x[0]).localeCompare(cuisineNom(y[0]), 'fr'));
  /* plusieurs cuisines à la fois (Jean-Luc : « chinois et thaïlandais, ou chinois et italien ») : bulle qui ouvre des cases à cocher */
  /* activable / désactivable au back-office : Catalogue › Plateaux repas › « Bulle Cuisines » (Jean-Luc, 2026-12-03 ; affichée par défaut) */
  const choixC = r.filtreCuisines !== 'non' && cuisines.length >= 2 ? `<button type="button" class="lpp-cuis" aria-expanded="false" aria-controls="lpp-cuis-p" data-cuis-btn><span aria-hidden="true">🌍</span> <span data-cuis-t>Cuisines</span> <i aria-hidden="true"></i></button>` : '';
  const panneauC = choixC ? `<div class="lpp-cuis-p" id="lpp-cuis-p" data-cuis-p hidden><p class="lpp-cuis-h">Choisissez une ou plusieurs cuisines</p><div class="lpp-cuis-l">${cuisines.map(([o, n]) => `<label><input type="checkbox" value="${esc(o)}" data-cuis> ${esc(cuisineNom(o))} <small>${n}</small></label>`).join('')}</div><div class="lpp-cuis-a"><button type="button" class="lnk" data-cuis-effacer>Effacer</button><button type="button" class="btn btn-vert" data-cuis-ok>Voir les plateaux</button></div></div>` : '';
  /* tri par prix (Jean-Luc, 2026-12-08) : « pour que les clients puissent choisir un plateau le moins cher » ; un 2e clic revient à l'ordre de la maison */
  const triPrix = `<span class="lpp-tri" role="group" aria-label="Trier par prix"><button type="button" aria-pressed="false" data-tri="asc" title="Du moins cher au plus cher">Prix croissant <span aria-hidden="true">↑</span></button><button type="button" aria-pressed="false" data-tri="desc" title="Du plus cher au moins cher">Prix décroissant <span aria-hidden="true">↓</span></button></span>`;
  const filtre = choixF.length + choixP.length >= 2 ? `<div class="lpp-filtre" role="group" aria-label="Filtrer les plateaux" data-temp-barre>
    <button type="button" class="on" aria-pressed="true" data-f="">Tous</button>${choixF.map(([k, i, t]) => `<button type="button" aria-pressed="false" data-f="${k}">${i ? `<span aria-hidden="true">${i}</span> ` : ''}${t}</button>`).join('')}${choixC}${choixP.map(([k, i, t]) => `<button type="button" aria-pressed="false" data-f="${k}">${i ? `<span aria-hidden="true">${i}</span> ` : ''}${t}</button>`).join('')}${triPrix}${panneauC}</div>` : '';
  const filtreVide = filtre ? '<p class="lpp-f-vide" data-f-vide hidden>Aucun plateau ne correspond à ce choix. <button type="button" class="lnk" data-f="">Voir tous nos plateaux</button></p>' : '';
  const aJour = sections.some(x => x[0] === 'plateaux-jour');
  const blocs = `<section class="wrap shop spe-sections lpp-plateaux" id="prestations">${aJour ? '' : filtre + filtreVide}${sections.map(([k, t, P, txt]) => k === 'plateaux-prestige' ? prestigeHtml(t, P) : `<div class="spe-bloc" id="${esc(k)}"><h2${k === 'coffrets-a-partager' ? ` data-t-coffret="${esc(t)}" data-t-plateau="Nos plateaux à partager"` : ''}>${esc(t)}</h2>${k === 'plateaux-jour' ? `<div class="lpp-mo-l"><p class="lpp-mo"><span aria-hidden="true">🔥</span> ${esc(PR.MENTION_MICRO_ONDES)}</p>${filtre}</div>${filtreVide}` : ''}${(txt || (r.textesSections || {})[k] || '').trim() ? `<div class="bloc-intro">${String(String(txt || '').trim() || r.textesSections[k]).split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => `<p>${esc(moisT(l))}</p>`).join('')}</div>` : ''}<div class="cards grid kb-anim">${P.map(p => k === 'coffrets-a-partager' ? card(p, c, { rubNom: false, diapo: true, href: hrefAvecPlateaux(p) }).replace(' data-card', ` data-card data-partage="${partageDe(p)}"${p.prixCents != null ? ` data-prix="${+p.prixCents}"` : ''}`) : card(p, c, { rubNom: false, diapo: true, pave: temp(p) === 'chaud' ? 'Plat à réchauffer' : 'Prêt à déguster' }).replace(' data-card', ` data-card${fAttrs(p)}${p.prixCents != null ? ` data-prix="${+p.prixCents}"` : ''}`)).join('')}</div></div>`).join('')}</section>`;
  const avis = L.avis.map(id => c.avis.find(a => a.id === id && a.statut !== 'masque')).filter(Boolean);
  const titreAvis = t => { t = t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; return t.charAt(0).toUpperCase() + t.slice(1); };
  const avisHtml = avis.length ? `<section class="lp-avis band-creme" id="avis"><div class="wrap">
    <div class="lp-avis-h"><div><p class="eyebrow">Avis clients</p><h2>${esc(L.avisTitre)}</h2></div>${gBadge(c)}</div>
    <div class="lp-av">${avis.map(a => `<figure class="ent-q">${+a.note ? `<p class="stars" aria-label="${+a.note} sur 5">${'★'.repeat(+a.note)}</p>` : ''}${a.titre ? `<h3>${esc(titreAvis(a.titre))}</h3>` : ''}<blockquote>« ${esc(trunc(String(a.texte).replace(/\s*\n+\s*/g, ' ').replace(/\s*Avis (du )?client.*$|\s*Avis reçu.*$/i, ''), 240))} »</blockquote>${a.auteur ? `<figcaption>${esc(a.auteur)}</figcaption>` : ''}</figure>`).join('')}</div>
    <p class="center lp-avis-tous"><a class="lnk" href="/temoignages">Lire tous nos avis clients ${icon.arrow}</a></p></div></section>` : '';
  const E = L.equipe;
  const pE = E.photoPlateau && c.bySlug?.get(E.photoPlateau), phE = pE?.photos?.find(y => y?.src);
  const equipe = `<section class="wrap lp-eq paysage"><div class="lp-eq-v">${phE ? img(phE.src, phE.alt || titreTexte(pE.titre)) : img(E.photo, E.photoAlt || 'Plateau repas Magnolia')}</div>
    <div class="lp-eq-t"><p class="eyebrow">${esc(E.surtitre)}</p><h2>${esc(E.titre)}</h2>${E.texte.map(t => `<p>${esc(t)}</p>`).join('')}<ul class="ent-ok">${E.points.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <div class="row"><a class="btn btn-vert" href="${ancre}">Choisir mes plateaux</a><a class="lnk" href="tel:${esc(tel)}">ou appelez le ${esc(R.telephone || '')}</a></div></div></section>`;
  const faq = `<section class="wrap lpp-faq" id="questions"><p class="eyebrow center">Questions fréquentes</p><h2 class="center">Tout savoir sur nos plateaux repas</h2>
    <div class="lpp-fq">${L.faq.map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></section>`;
  const schema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: L.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  const fin = `<section class="cta wrap lp-fin"><h2>${esc(L.fin)}</h2><div class="row"><a class="btn btn-vert" href="${ancre}">Choisir mes plateaux</a><a class="lnk" href="tel:${esc(tel)}">ou appelez le ${esc(R.telephone || '')}</a></div>${gBadge(c)}</section>`;
  /* logos des entreprises clientes sous la bande défilante orange (Jean-Luc, 2026-11-30 : la page s'adresse aux entreprises) */
  /* Jean-Luc (2026-12-01) : arriver plus vite aux plateaux : petit rappel des zones de livraison juste avant le plateau du jour
     (lien vers la carte), puis plateaux ; avis entreprises, puis « Pourquoi Magnolia » collé à la carte des zones, sous les plateaux */
  /* Jean-Luc (2026-12-01) : deux pavés juste avant « Nos coffrets à partager » : micro-ondes prêté après 10 commandes (Jean-Luc 2026-12-08, avant 5), caisse réfrigérée à 15 € */
  const pavesPlus = `<div class="lpp-plus">
    <article class="lpp-off"><div class="lpp-off-v"><img src="/site/c/plateaux-repas/micro-ondes-pret.webp" alt="Micro-ondes blanc posé sur un plan de travail" loading="lazy" width="1200" height="900"><span class="lpp-off-b">Offert</span></div>
      <div class="lpp-off-t"><p class="eyebrow">Clients fidèles</p><h2>Un micro-ondes offert chez vous</h2>
      <p>Après 10 commandes de plateaux repas, nous installons <b>gratuitement</b> un micro-ondes dans vos locaux, si vous le souhaitez : pratique pour nos plats à réchauffer.</p>
      <p>Il reste chez vous tant que vous commandez. Sans commande pendant 3 mois, nous passons simplement le récupérer : chaque nouvelle commande repousse ce délai.</p>
      <ul class="ent-ok"><li>Prêt gratuit, sans engagement</li><li>Installé et repris par nos livreurs</li></ul>
      <p class="lpp-off-a"><a class="lnk" href="tel:${esc(tel)}">Demandez-le au ${esc(R.telephone || '')} ${icon.arrow}</a></p></div></article></div>`; /* caisse réfrigérée retirée de la page (Jean-Luc, 2026-12-02 : « ils le verront bien assez vite » ; elle reste proposée sur la fiche de chaque plateau) */
  const rappelZone = `<div class="wrap lpp-rz"><a href="#zone-de-livraison"><span class="lpp-rz-i" aria-hidden="true">📍</span><span class="lpp-rz-t"><h2 class="lpp-rz-h">Zones de livraison et conditions</h2><span class="lpp-rz-v1">Villebon, Massy, Palaiseau, Saclay, Courtabœuf, Les Ulis, Orsay…</span><span class="lpp-rz-s">Commande minimum : 3 plateaux ou 100 €. Livraison offerte à 8 km · 15 € de 8 à 15 km · 29 € de 15 à 25 km. Commande la veille avant midi pour le lendemain.</span></span><span class="lpp-rz-v">Voir où nous livrons ${icon.arrow}</span><span class="rz-route" aria-hidden="true">${['Villebon', 'Massy', 'Palaiseau', 'Les Ulis', 'Saclay', 'Orsay'].map((v, i) => `<span class="rz-pan" style="left:${6 + i * 16}%"><b><i>${v}</i></b></span>`).join('')}<span class="rz-piste rz-a">${CAMION_PHOTO()}</span><span class="rz-piste rz-b">${CAMION_PHOTO()}</span></span></a></div>`;
  const blocsPlus = blocs.includes('<div class="spe-bloc" id="coffrets-a-partager">') ? blocs.replace('<div class="spe-bloc" id="coffrets-a-partager">', pavesPlus + '<div class="spe-bloc" id="coffrets-a-partager">') : blocs.replace(/<\/section>$/, pavesPlus + '</section>');
  /* fond « livraison » (Jean-Luc, 2026-12-06), comme l'ambiance mer de /grand-large : vraie vidéo en gris très clair derrière toute la page,
     camionnette qui roule puis livreur qui remet le sac (sources data/credits-videos-livraison.md ; logo incrusté retiré le 2026-12-07).
     Même mécanique que la mer : div .mer-fond + video[data-mer] (public/js/site.js), image seule si animations réduites ou économie de données. */
  const FL = '/site/v/livraison/fond-livraison-2'; /* sans logo incrusté (Jean-Luc, 2026-12-07 : le logo « tremble », « fait trop IA ») */
  const fondLivr = `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FL}.jpg"><source src="${FL}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FL}.mp4?v=1" type="video/mp4"></video></div>`;
  const body = `${fondLivr}${hero}${defile}${bandeLogos(c, { lien: true, titre: 'Ils nous confient les déjeuners de leurs équipes' })}${atouts}${rappelZone}${blocsPlus}${bolsKraftHtml(tel, R, ancre, liste)}${avisHtml}${PR.zoneHtml()}${etapes}${equipe}${faq}
${require('./blog-pages').blocSpecialite(c, r)}${fin}`; /* sur téléphone : bulles habituelles Retour / Partager, plus de barre « Choisir / Appeler » (Jean-Luc, 2026-12-01) */
  return layout(c, { title: r.seoTitre || r.titrePage || r.nom, description: r.seoDescription || r.chapo || '', body, path: '/' + r.slug, /* aperçu quand on envoie le lien (SMS, WhatsApp, e-mail) : photo de plateau 1200 × 630, ?v= pour que les applications reprennent la nouvelle image (Jean-Luc, 2026-12-01) */
    image: logoExiste(PARTAGE_PLATEAUX) ? versionne(PARTAGE_PLATEAUX) : (r.bandeauPoster || r.photoAccueil || r.photo), bodyClass: 'page-lp page-lpp page-livr', schema,
    scripts: `<script src="/js/zone-plateaux.js?v=${V}" defer></script>` }); /* maplibre chargé par zone-plateaux.js à l'approche de la carte (audit téléphone 2026-12-10) */
}

/* Cadre « bols kraft » de la page Plateaux repas (Jean-Luc, 2026-12-07) : fini les plateaux à compartiments (« trop cantine »),
   chaque plat dans son bol kraft à couvercle transparent, réunis dans un coffret kraft au logo. Contenances choisies avec
   Jean-Luc ; bols pas encore achetés, donc aucune marque. Photos Pexels d'exemple (data/credits-photos-bols-kraft.md),
   à remplacer par ses photos quand les bols seront arrivés. Styles « lbk- » dans site.css. */
const BOLS_KRAFT = [
  ['L’entrée', '150 à 200 g, en bol kraft de 500 ml'], /* Jean-Luc (2026-12-09) : grammages ajoutés ; « 150 ml » dicté lu comme 500 ml (150-200 g n'y tiendraient pas) */
  ['La viande ou le poisson', '200 à 250 g, en bol kraft de 500 ml'],
  ['L’accompagnement', '300 à 350 g, en bol kraft de 750 ml'],
  ['Le dessert', '100 à 150 g, en barquette kraft d’environ 750 ml, pour une belle part de tarte'],
];
/* Jean-Luc (2026-12-09) : la grande photo = la 1re photo de la fiche Plateau Case créole (accras + colombo en bols kraft),
   lue sur la fiche : si elle change au back-office, elle change ici aussi. Ancienne photo (bœuf et riz) en secours. */
function bolsKraftHtml(tel, R, ancre, liste = []) {
  const D = '/site/c/plateaux-repas/bols-kraft/';
  const cc = liste.find(p => p.slug === 'plateau-repas-case-creole' && p.statut !== 'masque')?.photos?.[0];
  const grande = cc?.src
    ? `<img class="lbk-g" src="${esc(cc.src)}" alt="Plateau Case créole : accras de morue et colombo de poulet dans leurs bols kraft" loading="lazy">`
    : `<img class="lbk-g" src="${D}bol-kraft-plat-boeuf-riz.webp" alt="Plat chaud et riz dans un bol kraft" loading="lazy" width="1600" height="1067">`;
  return `<section class="wrap lbk" id="bols-kraft" aria-label="Nos bols kraft">
  <div class="lbk-ph">
    ${grande}
    <img src="${D}bol-kraft-salade.webp" alt="Salade composée servie dans un bol kraft" loading="lazy" width="1600" height="2400">
    <img src="${D}sac-kraft-bol-magnolia.webp" alt="Bol kraft à couvercle transparent devant un sac kraft à l’autocollant Magnolia Traiteur" loading="lazy" width="1600" height="2400">
  </div>
  <div class="lbk-t"><p class="eyebrow">Fini le plateau de cantine</p><h2>Chaque plat dans son bol kraft</h2>
    <p>Dans nos plateaux repas, chaque plat a son propre bol kraft, fermé par un couvercle transparent, pour voir tout de suite ce qu’il y a dedans. Rien ne se mélange, tout reste beau jusqu’au déjeuner.</p>
    <ul class="lbk-l">${BOLS_KRAFT.map(([t, x]) => `<li><b>${t}</b><span>${x}</span></li>`).join('')}</ul>
    <p>Nous vous livrons vos plateaux avec couverts, serviettes, condiments et la carte du menu. Les plats à réchauffer passent 2 minutes au micro-ondes, dans leur bol, couvercle retiré, en remuant à mi-chauffe.</p>
    <div class="row"><a class="btn btn-vert" href="${ancre}">Choisir mes plateaux</a><a class="lnk" href="tel:${esc(tel)}">ou appelez le ${esc(R.telephone || '')}</a></div></div>
</section>`;
}

/* Petit pavé « Menu de Noël » (Jean-Luc, 2026-11-28) : un sapin dont les guirlandes scintillent, de la neige qui tombe,
   et un lien vers la rubrique des fêtes. Rien n'est affiché si la rubrique est masquée ou terminée (champ finLe). */
function paveNoel(c, slug) {
  const r = slug && c.rubriques.find(z => z.slug === slug && z.statut !== 'masque');
  const n = r ? (c.byRub.get(r.slug) || []).length : 0;
  if (!r || !n) return '';
  const flocons = Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${6 + (i * 7) % 6}s;--r:${(i * 13) % 9}s;--t:${3 + (i % 3) * 2}px"></i>`).join('');
  const lumieres = [[50, 30], [44, 44], [57, 47], [38, 60], [52, 62], [64, 64], [33, 77], [46, 79], [60, 80], [70, 78]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="2.6" style="--k:${(i % 4) * .45}s"/>`).join('');
  return `<section class="wrap noel-w"><a class="noel" href="/${esc(r.slug)}" aria-label="Découvrir notre menu de Noël antillais">
  <span class="fetes-neige" aria-hidden="true">${flocons}</span>
  <svg class="noel-sapin" viewBox="0 0 100 100" aria-hidden="true">
    <rect x="45" y="86" width="10" height="10" rx="2" class="tronc"/>
    <path d="M50 14 L74 50 H62 L80 72 H64 L86 90 H14 L36 72 H20 L38 50 H26 Z" class="vert"/>
    <path d="M37 52 Q52 58 66 49 M30 72 Q50 82 72 70" class="guirlande"/>
    <g class="lum">${lumieres}</g>
    <path d="M50 3 l3.2 6.6 7.2 1 -5.2 5 1.3 7.2 -6.5 -3.4 -6.5 3.4 1.3 -7.2 -5.2 -5 7.2 -1 z" class="etoile"/>
  </svg>
  <span class="noel-t"><small>Nouveau · Noël et Nouvel An</small><b>Menu de Noël antillais</b><span>Bokits, pâtés salés, jambon de Noël, bûche coco-passion, punchs… ${n} gourmandises des fêtes à commander dès maintenant.</span></span>
  <span class="btn btn-or noel-go">Découvrir le menu ${icon.arrow}</span>
</a></section>`;
}

function crumbs(list) {
  return `<nav class="crumbs" aria-label="Fil d’Ariane"><a href="/">Accueil</a>${list.map(([t, h]) => h ? ` / <a href="${h}">${esc(t)}</a>` : ` / <span>${esc(t)}</span>`).join('')}</nav>`;
}

/* rubrique présentée en sections (ex. La carte Magnolia : entrées, plats, fromages, desserts) */
function sectionsRub(r, liste) {
  if (!r || !r.parSections) return null;
  const L = (liste || []).slice().sort((a, b) => compareRub(a, b, r.slug));
  /* ordre des sections propre à la rubrique (Animations sucrées : animations, corbeilles, pièces montées, desserts, location) */
  const ordre = (r.ordreSections || []).filter(k => RANGEMENTS.some(([x]) => x === k));
  const R = [...ordre.map(k => RANGEMENTS.find(([x]) => x === k)), ...RANGEMENTS.filter(([x]) => !ordre.includes(x))];
  /* un produit venu d'une autre rubrique peut avoir sa section propre à celle-ci (champ produit rangements[slug]) :
     ex. le château gonflable, « Pour les enfants » dans Musique & spectacles, « Jeux & loisirs » dans Mobilier et matériel à la location */
  const sec = p => { const k = (p.rangements || {})[r.slug]; return RANGEMENTS.some(([x]) => x === k) ? k : rangementDe(p); };
  /* Produits végétariens et véganes : dans chaque spécialité, entrées, plats, accompagnements puis desserts */
  const rang = p => { const i = RANGEMENTS.findIndex(([x]) => x === rangementDe(p)); return i < 0 ? 99 : i; };
  /* « {mois} » dans un titre de section = mois en cours (« Nos plateaux de décembre 2026 », Plateaux repas, Jean-Luc 2026-11-30) */
  const moisT = x => String(x).replace(/\{mois\}/g, require('./plateaux-repas').moisLibelle());
  return R.map(([k, t]) => { const P = L.filter(p => sec(p) === k); return [k, moisT((r.titresSections || {})[k] || t), k.startsWith('veg-') && k !== 'veg-formules' /* formules : prix croissant (2026-12-09) */ ? P.sort((a, b) => rang(a) - rang(b)) : P]; }).filter(b => b[2].length);
}
/* La cave de Magnolia (Jean-Luc, 2026-11-25) : la page s'ouvre sur ses catégories, une photo chacune. On touche une catégorie :
   seule celle-ci reste affichée (public/js/site.js, « catégories »), pour ne pas faire défiler toute la cave sur téléphone. */
function tuilesSections(r, sections) {
  const ph = r.photosSections || {};
  return `<nav class="cats" id="categories" data-cats aria-label="Catégories">${sections.map(([k, t, L]) => {
    const src = ph[k] || L[0]?.photos?.[0]?.src || '';
    return `<a class="cat" href="#${esc(k)}" data-cat="${esc(k)}">${img(src, t)}<span class="cat-t">${esc(t)}<small>${L.length} produit${L.length > 1 ? 's' : ''}</small></span></a>`;
  }).join('')}</nav>`;
}
function boutique(c, { q = '', rub = '', titre, chapo, photo, path = '/boutique', liste = null, fil = null, chips = '', hero = '', seo = null, intro = null, sections = null, avant = '', apres = '', scripts = '', bodyClass = '' }) {
  const rubs = c.rubriques.filter(r => r.statut !== 'masque' && r.slug !== 'lieux');
  const prods = liste || (q ? c.search(c, q, 400) : c.produits.filter(p => p.statut !== 'masque' && !p.formatDe));
  const r = rubs.find(x => x.slug === rub);
  /* têtes de rubrique sur téléphone, sauf si la rubrique a déjà ses propres vignettes (La cave de Magnolia) */
  const rubm = !!sections && !r?.tuilesSections && rubmActif(sections);
  /* fond « barman » de La cave de Magnolia (Jean-Luc, 2026-12-07) : barman en nœud papillon derrière son bar, lors d'une réception chic,
     qui prépare un cocktail élaboré et le sert ; vraie vidéo en gris très clair derrière toute la page (sources data/credits-videos-cave.md).
     Même mécanique que /grand-large, /plateaux-repas et /entreprises : div .mer-fond + video[data-mer] (public/js/site.js) ; fondu d'arrivée automatique (site.css). */
  /* même fond vidéo pour Les indispensables (invités qui posent au photobooth ; le DJ du 07/12 était trop « stroboscopique ») et Musique & spectacles (une DJ femme sur ses platines),
     Jean-Luc 2026-12-07 : noir et blanc / gris clair, au ralenti, fondu d'arrivée ; sources data/credits-videos-dj.md */
  const FONDS_RUB = { boissons: ['/site/v/cave/fond-bar', 'page-cave'], indispensables: ['/site/v/musique/fond-photobooth', 'page-cave page-dj'], 'musique-animations': ['/site/v/musique/fond-dj-femme', 'page-cave page-dj'] };
  const fr = r && path === '/' + r.slug ? FONDS_RUB[r.slug] : null;
  const FB = fr?.[0];
  const fondCave = fr ? `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FB}.jpg"><source src="${FB}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FB}.mp4?v=1" type="video/mp4"></video></div>` : '';
  if (fr) bodyClass = (bodyClass ? bodyClass + ' ' : '') + fr[1];
  /* fond « soirée dansante » de la boutique (Jean-Luc, 2026-12-07) : gens bien habillés à une soirée chic, ambiance corporate,
     en gris très clair derrière toute la page, comme /grand-large, /plateaux-repas et /entreprises (.mer-fond + video[data-mer], public/js/site.js).
     Sources : data/credits-videos-boutique.md. Le fondu d'arrivée de 2 s est automatique (fin de public/css/site.css). */
  const btq = path === '/boutique';
  const FBT = '/site/v/boutique/fond-soiree';
  const fondBtq = btq ? `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FBT}.jpg"><source src="${FBT}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FBT}.mp4?v=1" type="video/mp4"></video></div>` : '';
  const body = `${fondCave}${fondBtq}
${hero || (path === '/boutique' && !q ? bandeau(c, 'boutique') : photo ? bandeauHtml(c, { photo: r?.bandeauPhoto || photo, video: r?.bandeauVideo || '', poster: r?.bandeauPoster || '', position: r?.bandeauPosition || '', titre: r?.titrePage || titre, chapo, bouton: 'Voir les prestations', ancre: '#prestations' }, fil || (r ? [['La boutique', '/boutique'], [r.nom]] : [[titre]]))
    : `<section class="wrap page-h">${crumbs([[titre]])}<h1>${esc(titre)}</h1><p class="lead">${esc(chapo || 'Toute la brochure, avec ses prix. Ajoutez vos choix à votre sélection, puis demandez votre devis.')}</p></section>`)}
${avant}<section class="wrap shop" id="prestations" data-shop${rubm ? ' data-rubm' : ''}>
  ${intro && !avant ? introHtml(intro.titre, intro.texte) : ''}${avant ? '<h2 class="p3-titre-liste">Tous nos produits en détail</h2>' : ''}
  ${path === '/boutique' && !q ? (B => B.introTitre || B.introTexte ? `<div class="shop-intro">${B.introTitre ? `<h2>${esc(B.introTitre)}</h2>` : ''}${B.introTexte ? `<p>${esc(B.introTexte)}</p>` : ''}</div>` : '')(bandeauDe(c, 'boutique')) : ''}
  <div class="shop-bar">
    ${chips}<div class="chips scroll-x" role="tablist"${chips ? ' hidden' : ''}>${liste ? '' : `<a class="chip${!rub ? ' on' : ''}" href="/boutique" data-filter="">Tout <small>${c.produits.filter(p => p.statut !== 'masque' && !p.formatDe).length}</small></a>`}${liste ? '' : rubs.filter(x => !x.discret).map(x => /* chaque bulle d'univers ouvre la page de l'univers, jamais un simple filtre (Jean-Luc, 2026-12-13 : « Cocktails & buffets… ne s'ouvre pas, ça reste bloqué ») */ `<a class="chip${x.slug === rub ? ' on' : ''}" href="/${x.slug}" data-lien>${esc(x.nom)} <small>${c.byRub.get(x.slug)?.length || 0}</small></a>`).join('')}</div>
    <div class="shop-tools">
      <form class="shop-q" action="/boutique" role="search">${icon.search}<input type="search" name="q" value="${esc(q)}" placeholder="Paëlla, DJ, fruits de mer…" aria-label="Rechercher dans la boutique" data-shop-q></form>
      <label class="tri"><span class="sr">Trier</span><select data-sort><option value="ordre">Classement</option><option value="az">Ordre alphabétique (A à Z)</option><option value="asc">Prix croissant</option><option value="desc">Prix décroissant</option></select></label>
    </div>${rubm ? rubmRetour() : ''}
  </div>
${r?.slug === require('./vegetarien').SLUG ? `<div class="regimes" role="group" aria-label="Choisir les produits">
    <p class="regimes-q">Que recherchez-vous ?</p>
    <div class="regimes-b"><button type="button" data-regime-f="vegan" aria-pressed="false">🌱 Végan uniquement <b class="nb">${prods.filter(p => p.regime === 'vegan').length}</b></button><button type="button" data-regime-f="vegetarien" aria-pressed="false">🌿 Végétarien <small>(lait, œufs, fromage)</small> <b class="nb">${prods.filter(p => p.regime === 'vegetarien').length}</b></button><button type="button" class="on" data-regime-f="" aria-pressed="true">Les deux <b class="nb">${prods.length}</b></button></div>
  </div>
  ${composerHtml()}` : ''}${r?.slug === 'carte-magnolia' ? composerFrancaisHtml(c, { spe: 'carte-magnolia' }) : ''}
  <p class="count"><span data-count>${prods.length}</span> prestations · tarifs TTC${q ? ` pour « ${esc(q)} »` : ''}</p>
  ${sections && r?.tuilesSections ? tuilesSections(r, sections) : ''}${sections && rubm ? rubmTuiles(sections) : ''}${sections ? sections.map(([k, t, L]) => { const ved = (r?.sectionsVedette || []).includes(k); return `<div class="spe-bloc${ved ? ' bloc-vedette' : ''}" id="${k}" data-bloc${rubm ? ' data-rubm-bloc' : ''}><h2>${esc(t)}</h2>${(r?.textesSections || {})[k] ? `<div class="bloc-intro">${String(r.textesSections[k]).split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => `<p>${esc(l.replace(/\{mois\}/g, require('./plateaux-repas').moisLibelle()))}</p>`).join('')}</div>` : ''}${r?.tuilesSections ? '<a class="cat-retour" href="#categories" data-cat="">← Toutes les catégories</a>' : ''}<div class="cards grid${ved ? ' cards-vedette' : ''}" data-grid>${L.map(p => card(p, c, { rubNom: false, vedette: ved })).join('')}</div>${rubm ? rubmRetour(true) : ''}</div>`; }).join('')
    : `<div class="cards grid" data-grid>${prods.map(p => card(p, c, { rubNom: !rub })).join('')}</div>`}
  ${!prods.length ? `<div class="empty"><p>Aucune prestation ne correspond à « ${esc(q)} ».</p><p>Appelez-nous au <a href="tel:${esc(c.reglages.telephone)}">${esc(c.reglages.telephone)}</a> : nous trouvons toujours une solution.</p></div>` : ''}
  ${q ? rechCons().replace('class="rech-cons"', 'class="rech-cons rech-cons-carte"') : ''}
</section>${apres}`;
  return layout(c, { title: seo?.title || (r && path === '/' + r.slug && r.seoTitre) || titre, description: seo?.description || (r && path === '/' + r.slug && r.seoDescription) || chapo || (path === '/boutique' && !q ? bandeauDe(c, 'boutique').chapo : ''), body, path, scripts, bodyClass: [bodyClass, btq ? 'page-btq' : ''].filter(Boolean).join(' '), image: path === '/boutique' && !q ? bandeauDe(c, 'boutique').photo : photo });
}

/* Plateau de fruits de mer (Jean-Luc, 2026-11-23) : le client choisit ses produits à l'unité, nous les dressons.
   Photo fixe du plateau (fournie par Jean-Luc) à gauche, sélection à droite (public/js/plateau.js) ; textes modifiables dans la rubrique (introTitre, introTexte). */
const FAMILLES_MER = [['Huîtres & coquillages', /hu[iî]tre|praire|bulot|oursin|palourde|bigorneau/i], ['Crustacés', /homard|tourteau|crabe|langoustine|crevette|gambas/i], ['Pour accompagner', /./]];
function plateau3dHtml(c, r, liste) {
  const L = (liste || []).filter(p => p.statut !== 'masque' && p.prixCents != null && !(p.groupes || []).length && !(p.variantes || []).length).slice().sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  if (!L.length) return '';
  const contenu = p => String(p.extrait || '').split(' · ').slice(1).filter(x => !/vendu/i.test(x)).join(' · ');
  const fam = FAMILLES_MER.map(([t, re]) => [t, []]);
  for (const p of L) fam[FAMILLES_MER.findIndex(([, re]) => re.test(p.titre))][1].push(p);
  const prods = L.map(p => ({ slug: p.slug, titre: p.titre, prixCents: p.prixCents, unite: p.unite || '', min: p.min || 1, photo: p.photos?.[0]?.src || '', rubrique: r.nom }));
  const titre = r.introTitre || 'Composez votre plateau, nous le dressons';
  return `<section class="p3" data-p3 id="composer">
  <div class="p3-in">
    <div class="p3-scene-col">
      <div class="p3-photo"><span class="p3-flot"><img src="/site/plateau-fruits-de-mer.webp" alt="Plateau de fruits de mer Magnolia sur présentoir à deux étages : huîtres, langoustines, crevettes, tourteau, homard, bulots et citrons" width="1169" height="1464" fetchpriority="high"></span></div>
    </div>
    <div class="p3-texte">
      <p class="eyebrow">Votre plateau sur mesure</p>
      <h2>${esc(titre)}</h2>
      <p class="p3-lead">Vous choisissez vos produits à l’unité, nous les dressons pour vous sur un grand plateau, sur un lit de glace pilée, avec citrons et rince-doigts. Le tout est emballé de papier glacé, comme un grand paquet cadeau, prêt à poser sur votre buffet.</p>
      <ol class="p3-etapes">
        <li><b>1</b><span>Choisissez vos produits ci-dessous : huîtres, crustacés, caviar…</span></li>
        <li><b>2</b><span>Nous ouvrons et dressons tout le jour même sur glace, avec citrons et rince-doigts.</span></li>
        <li><b>3</b><span>Livré emballé comme un cadeau : vous n’avez plus qu’à le poser sur la table.</span></li>
      </ol>
      <div class="p3-compo">
        ${fam.filter(f => f[1].length).map(([t, P]) => `<h3>${esc(t)}</h3><ul>${P.map(p => { const { prix, unite } = prixCourt(p, euros); return `<li data-p3-ligne="${esc(p.slug)}"><a href="${prodHref(p)}" class="p3-l">${p.photos?.[0]?.src ? `<img src="${esc(p.photos[0].src)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<span class="p3-ph"></span>'}<span><b>${esc(p.titre)}</b><small>${esc(prix)} ${esc(unite)}${contenu(p) ? ' · ' + esc(contenu(p)) : ''}</small></span></a><span class="p3-qty"><button type="button" data-p3-moins aria-label="Retirer un ${esc(p.titre)}" disabled>−</button><output data-p3-q>0</output><button type="button" data-p3-plus aria-label="Ajouter un ${esc(p.titre)}">+</button></span></li>`; }).join('')}</ul>`).join('')}
      </div>
      <div class="p3-pied" data-p3-pied hidden><span>Votre plateau <b data-p3-total></b></span><a class="btn btn-or" href="/ma-selection">Demander mon devis</a></div>
      <p class="small p3-note">Tarifs TTC. Dressage, glace, citrons, rince-doigts et emballage compris. Merci de nous contacter pour parler des produits qui vous sont contre-indiqués avant validation de votre devis.</p>
    </div>
  </div>
  <script type="application/json" data-p3-produits>${JSON.stringify(prods).replace(/</g, '\\u003c')}</script>
</section>`;
}
/* bloc « Allergènes » de la fiche : les cases cochées dans le back-office (fiche › Allergènes), en pastilles ;
   rien de coché sur un produit alimentaire = « sur demande ». Les services (personnel, musique, lieux, matériel à 20 %) n'ont pas ce bloc. */
function allergenesHtml(p) {
  const l = allergenesTous(p);
  if (!l.length && (p.tva || 10) !== 10) return '';
  /* `sansAllergene` (case « Aucun des 14 allergènes » du back-office) : la recette n'en contient aucun, on le dit clairement */
  return `<section class="allerg-f" aria-label="Allergènes"><h2>Allergènes</h2>${l.length
    ? `<p class="pastilles">${l.map(a => `<span>${esc(a)}</span>`).join('')}</p>`
    : p.sansAllergene ? '<p class="pastilles"><span class="aucun">Aucun des 14 allergènes réglementaires dans la recette</span></p>'
    : '<p class="small">Liste détaillée sur simple demande.</p>'}<p class="small">Préparé dans un laboratoire qui travaille aussi les 14 allergènes réglementaires : des traces sont possibles. <a href="/allergenes">En savoir plus</a></p><p class="allerg-contact">Merci de nous contacter pour parler des produits qui vous sont contre-indiqués avant validation de votre devis.</p></section>`;
}
/* allergènes de chaque produit du devis (Jean-Luc, 2026-12-08 : « que le client connaisse exactement les allergènes ») : fiche + plateaux
   de la formule ; les services (personnel, lieux, matériel…) sont laissés de côté. Même phrase que sur les fiches du site. */
const estBoisson = (p, l = {}) => p.rubrique === 'boissons' || (p.autresRubriques || []).includes('boissons') || /gla[cç]ons?\b/i.test(String(p.titre || '') + ' ' + String(l.designation || ''));
function devisAllergenesHtml(c, d) {
  const vus = new Set(), L = [];
  for (const l of d.lignes || []) {
    if (l.type === 'titre' || !l.produit || vus.has(l.produit)) continue;
    const p = c.bySlug?.get(l.produit); if (!p) continue;
    /* boissons (rubrique La cave de Magnolia : sodas, jus, eaux, vins, alcools, glaçons…) jamais dans ce tableau (Jean-Luc, 2026-12-09) :
       seulement la nourriture (plats, gâteaux…) */
    if (estBoisson(p, l)) continue;
    const a = allergenesTous(p);
    if (!a.length && ((p.tva || 10) !== 10 || /^(personnel|musique-animations|lieux|indispensables|mobilier)/.test(p.rubrique || ''))) continue;
    vus.add(l.produit);
    L.push({ nom: String(p.titre || l.designation || '').replace(/\*\*/g, '').split('\n')[0], a, sans: !a.length && p.sansAllergene, adapte: !!require('./regimes').adaptationsDe(l).length });
  }
  if (!L.length) return '';
  return `<section class="allerg-f doc-allerg" aria-label="Allergènes"><h2>Allergènes de votre commande</h2><table class="tab-al">${L.map(x => `<tr><td>${esc(x.nom)}${x.adapte ? '<br><small>Recette d’origine, avant l’adaptation à votre demande</small>' : ''}</td><td><p class="pastilles">${x.a.length ? x.a.map(a => `<span>${esc(a)}</span>`).join('') : x.sans ? '<span class="aucun">Aucun des 14 allergènes réglementaires</span>' : '<small>Liste détaillée sur simple demande</small>'}</p></td></tr>`).join('')}</table><p class="small">Préparé dans un laboratoire qui travaille aussi les 14 allergènes réglementaires : des traces sont possibles.</p><p class="allerg-contact">Merci de nous contacter pour parler des produits qui vous sont contre-indiqués avant validation de votre devis.</p></section>`;
}
/* Fiches liées (Jean-Luc, 2026-11-25, modèle : Open bar vins et champagnes) : au lieu d'afficher le prix des barmans ou des verres,
   une vignette mène à la fiche correspondante, où le client choisit lui-même (nombre de barmans et d'heures, verres) et l'ajoute à sa demande.
   Champ produit `liees` : [{ slug, titre?, texte }]. */
function fichesLiees(c, p) {
  const L = (p.liees || []).map(l => ({ l, x: c.produits.find(y => y.slug === l.slug && y.statut !== 'masque') })).filter(o => o.x);
  if (!L.length) return '';
  return `<div class="liees">${L.map(({ l, x }) => { const ph = x.photos?.find(y => y?.src) || (x.video?.poster ? { src: x.video.poster } : null); return `<a class="liee" href="${prodHref(x)}">${img(ph?.src, ph?.alt || titreTexte(x.titre))}<span><b>${esc(l.titre || titreTexte(x.titre))}</b><small>${esc(l.texte || '')}</small><em>Choisir ${icon.arrow}</em></span></a>`; }).join('')}</div>`;
}
/* Autres propositions (Jean-Luc, 2026-11-25) : encadrés choisis dans le back-office pour CE produit (ex. Bar à cocktail →
   « Mobilier pour bar à cocktail »). Le client coche les produits proposés et ils s'ajoutent à sa sélection, chacun sur sa ligne.
   Un produit proposé qui a des choix obligatoires (formules, options) renvoie vers sa fiche. Les produits masqués ne sont pas montrés. */
/* fiche Pizzaïolo envoyée à « Ma sélection » (sans prix d'achat) : toujours ajoutée avec les pizzas (public/js/pizzaiolo.js) */
function pizzaioloSite(c) {
  const f = c?.produits?.find(x => x.slug === PIZZ.PERS && x.statut !== 'masque' && x.prixCents > 0);
  return f ? { slug: f.slug, titre: f.titre, photo: f.photos?.[0]?.src || '', rubrique: f.rubrique, unite: f.unite || 'heure', min: f.min || 4, prixCents: f.prixCents } : null;
}
function propositionsDe(c, p, ctxPl = false) {
  const CMDP = require('./commande-plateaux');
  return require('./animation-bissap').propositionsAvecBissap(p).map(b => ({
    titre: String(b.titre || '').trim() || 'Nous vous proposons aussi',
    ...(p.slug === PIZZ.PIZZAS && (b.slugs || []).includes(PIZZ.PERS) ? { titre: 'Le pizzaïolo de votre animation', coche: true, requis: true } : b.coche ? { coche: true } : {}), /* requis : pizzaïolo obligatoire avec les pizzas ; proposition déjà cochée (animateur du Buffet tout sucré) */
    items: (b.slugs || []).map(sl => c.produits.find(y => y.slug === sl && y.statut !== 'masque' && y.slug !== p.slug)).filter(Boolean).map(x => {
      const rr = c.rubriques.find(y => y.slug === x.rubrique) || { nom: '' };
      return { slug: x.slug, titre: x.titre, nom: titreTexte(x.titre), photo: x.photos?.[0]?.src || x.video?.poster || '', prixCents: x.prixCents ?? null, prixAffiche: x.prixAffiche || null, unite: x.unite || '', min: x.min || 1, contenuPortion: x.contenuPortion || '', rubrique: rr.nom, href: prodHref(x),
        /* dans le parcours des plateaux repas, une proposition garde le même parcours (plateau, ou coffret pris avec les plateaux) */
        ...(ctxPl && +x.minCommandeCents > 0 ? { minCmd: +x.minCommandeCents } : ctxPl && CMDP.coffretAvecPlateaux(x) ? { minCmd: CMDP.MIN_CMD_COFFRETS, avecPl: true, href: hrefAvecPlateaux(x) } : {}),
        choix: (x.variantes || []).length > 0 || (x.groupes || []).some(g => !g.facultatif && !g.compris && (g.options || []).length),
        /* personnel à l'heure (animateur, pizzaïolo, grilladin… Jean-Luc 2026-12-08) : le client choisit le nombre de personnes et d'heures */
        ...(/^heures?$/i.test(String(x.unite || '').trim()) && x.prixCents != null ? { horaire: true, persNom: titreTexte(x.titre).split(/\s+·\s+/)[0].replace(/\s*[-–]\s*personnel$/i, '').toLowerCase() } : {}) };
    }),
  })).filter(b => b.items.length);
}
/* fiches dont la grande photo bouge doucement (zoom lent) et passe seule à la suivante toutes les 6 s, jusqu'au premier geste (Jean-Luc, 2026-11-29) */
const GAL_ANIMEE = ['cocktails-buffets'];
/* … et, fiche par fiche, celles qui portent galAnimee: true ; diapo: true = vignette en fondu de ses photos partout (Buffet apéro créole, 2026-12-05) */
/* fiche produit en fenêtre (compositeurs, Jean-Luc 2026-11-29) : photos, prix, description, allergènes, sans quitter la page */
function apercuProduit(c, p) {
  const photos = (p.photos || []).slice(0, 8);
  const prix = p.prixCents == null ? (p.prixAffiche || 'Sur devis') : euros(p.prixCents);
  return `<div class="apz-gal">${photos.length ? `<img class="apz-img" src="${esc(photos[0].src)}" alt="${esc(photos[0].alt || titreTexte(p.titre))}" data-apz-img>` : '<div class="apz-img noimg"></div>'}
  ${photos.length > 1 ? `<div class="apz-th">${photos.map((ph, i) => `<button type="button" data-apz-go="${esc(ph.src)}"${i ? '' : ' class="on"'} aria-label="Photo ${i + 1}"><img src="${esc(ph.src)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}</div>
  <div class="apz-txt">
    <h2 id="apz-titre">${titreHtml(p.titre)}</h2>${regimeTag(p, 'regime-fiche')}
    <p class="fiche-prix"><b>${esc(prix)}</b>${p.prixCents != null ? ` <span>TTC${p.unite ? ' par ' + esc(p.unite) : ''}${p.contenuPortion ? (poidsSeul(p.contenuPortion) ? ` de ${esc(p.contenuPortion)}` : ` (${esc(p.contenuPortion)})`) : ''}</span>` : ''}${p.min > 1 ? `<span class="min"> · dès ${p.min} ${esc(p.unite || '')}</span>` : ''}</p>
    ${p.prixCents != null && p.rubrique !== 'plateaux-repas' ? P4.site('fiche') : ''}
    ${texteSousPhoto(p).length ? `<div class="sous-photo"><div class="sp-txt">${sousPhotoHtml(texteSousPhoto(p))}</div></div>` : ''}
    ${(p.details || []).length ? `<ul class="details">${p.details.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
    ${allergenesHtml(p)}
  </div>`;
}

function produit(c, p, { avecPlateaux = false } = {}) {
  const CMDP = require('./commande-plateaux');
  avecPlateaux = !!(avecPlateaux && CMDP.coffretAvecPlateaux(p));
  const r = c.rubriques.find(x => x.slug === p.rubrique) || { nom: '', slug: p.rubrique };
  /* coffret pris avec les plateaux repas : on reste dans la rubrique Plateaux repas (fil d'Ariane, retour, fiches voisines) */
  const rPl = avecPlateaux ? (c.rubriques.find(x => x.slug === 'plateaux-repas') || { nom: 'Plateaux repas', slug: 'plateaux-repas' }) : null;
  const R = c.reglages, T = R.tarifs || {};
  const photos = p.photos || [];
  const proches = avecPlateaux ? (c.byRub.get(CMDP.RUB_COFFRETS) || []).filter(x => x.slug !== p.slug && CMDP.coffretAvecPlateaux(x)).slice(0, 8)
    : (c.byRub.get(p.rubrique) || []).filter(x => x.slug !== p.slug).slice(0, 8);
  const ctxPl = avecPlateaux || p.rubrique === 'plateaux-repas'; /* parcours « commande directe » des plateaux repas */
  const stk = require('./stock-plateaux').etat(p), epuise = !!stk?.epuise; /* stock des plateaux (Jean-Luc, 2026-12-05) */
  const prixTxt = p.bientot ? 'Bientôt disponible' : p.prixCents == null ? (p.prixAffiche || 'Sur devis') : euros(p.prixCents);
  /* prix selon la contenance (corbeilles) : fourchette « 78,00 € – 156,00 € » */
  const gR = (p.groupes || []).find(g => g.radio && (g.options || []).length > 1);
  const prixMax = gR && p.prixCents != null ? p.prixCents + Math.max(...gR.options.map(o => o.supCents || 0)) : null;
  const prixHaut = prixMax && prixMax !== p.prixCents ? `${euros(p.prixCents)} – ${euros(prixMax)}` : prixTxt;
  /* formats vendus sur la même fiche (champagne : bouteille, magnum, jéroboam) : un prix et un compteur par format */
  const formats = avecPlateaux ? [] : require('./champagne-formats').formatsDe(c, p);
  const media = `
  <div class="gal${GAL_ANIMEE.includes(p.rubrique) || p.galAnimee ? ' gal-kb' : ''}" data-gal${(GAL_ANIMEE.includes(p.rubrique) || p.galAnimee) && photos.length + (p.video ? 1 : 0) > 1 ? ' data-gal-auto' : ''}>
    <div class="gal-main">${p.video ? `<video src="${esc(p.video.src)}" poster="${esc(p.video.poster || '')}" muted loop playsinline autoplay preload="metadata" data-gal-item></video>` : ''}
      ${photos.map((ph, i) => `<img src="${esc(ph.src)}" alt="${esc(ph.alt || titreTexte(p.titre))}" ${i || p.video ? 'loading="lazy" hidden' : ''} data-gal-item>`).join('')}
      ${!photos.length && !p.video ? img('', '') : ''}
      ${photos.length + (p.video ? 1 : 0) > 1 ? '<button class="gal-nav prev" type="button" data-gal-prev aria-label="Photo précédente">‹</button><button class="gal-nav next" type="button" data-gal-next aria-label="Photo suivante">›</button>' : ''}</div>
    ${photos.length + (p.video ? 1 : 0) > 1 ? `<div class="gal-th">${p.video ? `<button type="button" data-gal-go="0" class="on vid">${icon.play}</button>` : ''}${photos.map((ph, i) => `<button type="button" data-gal-go="${i + (p.video ? 1 : 0)}"${!i && !p.video ? ' class="on"' : ''}><img src="${esc(ph.src)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
  </div>`;
  const sections = (p.sections || []).map(s => `<section class="compo"><h2>${esc(s.titre || '')}</h2>${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}${(s.items || []).length ? `<ul class="items">${s.items.map(it => `<li>${esc(avecPortion(it))}</li>`).join('')}</ul>` : ''}${(s.paragraphes || []).map(t => `<p>${esc(t)}</p>`).join('')}${s.apres ? `<p class="note">${esc(s.apres)}</p>` : ''}</section>`).join('');
  const conf = { slug: p.slug, titre: p.titre, prixCents: p.prixCents, unite: p.unite, min: p.min || 1, ...(stk ? { stock: stk.restants } : {}), delai: p.delaiCommande || '', minCmd: p.minCommandeCents || (avecPlateaux ? CMDP.MIN_CMD_COFFRETS : 0), ...(avecPlateaux ? { avecPl: true } : {}), ...(CMDP.aPartager(p) ? { partage: true } : {}), minSpe: p.minCommandeSpeCents || 0, speNom: p.minCommandeSpeCents ? (p.minCommandeSpeNom || '') : '', ...(formats.length ? { formats } : {}), groupes: (p.groupes || []).map(g => ({ ...g, options: (g.options || []).map(({ coutCents, ...o }) => o) })) /* prix d'achat des options : jamais envoyé au navigateur du client */, variantes: p.variantes || [], regles: avecPlateaux ? { ...(p.regles || {}), personnel: false, packs: false } /* pas de personnel ni de pack dans une commande de plateaux */ : p.regles || {}, photo: photos[0]?.src || p.video?.poster || '', rubrique: r.nom, prixAffiche: p.prixAffiche || null, propositions: propositionsDe(c, p, ctxPl) };
  const body = `
<section class="wrap fiche">
  ${rPl ? crumbs([['La boutique', '/boutique'], [rPl.nom, '/' + rPl.slug + '#coffrets-a-partager'], [titreTexte(p.titre)]]) : crumbs([['La boutique', '/boutique'], [r.nom, '/' + r.slug], ...(() => { const x = sousVisibles(c.rubriques.find(y => y.slug === p.rubrique)).find(y => y.slug === p.sous); return x ? [[x.nom, `/${p.rubrique}/${x.slug}`]] : []; })(), [titreTexte(p.titre)]])}
  <div class="fiche-g">
    <div class="fiche-media">${media}${/* aucun texte entre le paiement et la quantité (Jean-Luc, 2026-12-27) : tout est sous la photo (server/fiches-sans-texte.js) */ texteSousPhoto(p).length ? `<div class="sous-photo" data-sp><div class="sp-txt">${sousPhotoHtml(texteSousPhoto(p))}</div><button type="button" class="sp-plus" data-sp-plus hidden>Voir plus</button></div>` : ''}${ctxPl ? require('./plateaux-repas').matinHtml() : ''}</div>
    <div class="fiche-info">
      <p class="eyebrow">${rPl ? `<a href="/${esc(rPl.slug)}#coffrets-a-partager">${esc(rPl.nom)} · nos coffrets à partager</a>` : `<a href="/${esc(r.slug)}">${esc(r.nom)}</a>`}</p>
      <h1>${p.rubrique === 'plateaux-repas' ? avecDrapeau(titreHtml(p.titre)) : titreHtml(p.titre)}</h1>${regimeTag(p, 'regime-fiche')}
      ${formats.length ? formats.map(f => `<p class="fiche-prix fiche-fmt"><b>${esc(euros(f.prixCents))}</b> <span>TTC ${esc(f.article)} ${esc(f.unite)}${f.contenance ? ` <strong class="portion">de ${esc(f.contenance)}</strong>` : ''}</span></p>`).join('') : `<p class="fiche-prix"><b>${esc(prixHaut)}</b>${p.prixCents != null ? ` <span>TTC${p.unite ? ' par ' + esc(p.unite) : ''}${p.contenuPortion ? (poidsSeul(p.contenuPortion) ? ` <strong class="portion">de ${esc(p.contenuPortion)}</strong>` : ` <strong class="portion">(${esc(p.contenuPortion)})</strong>`) : ''}</span>` : ''}${p.min > 1 ? `<span class="min">· dès ${p.min} ${esc(plurUnite(p.unite || '', p.min))}</span>` : ''}</p>`}
      ${p.prixCents != null && p.rubrique !== 'plateaux-repas' ? P4.site('fiche') : ''}
      ${fichesLiees(c, p)}
      ${stockHtml(p, 'stk stk-fiche')}${epuise ? `<div class="bientot stk-fin"><p><b>Tous nos plateaux ont été commandés.</b> Ce plateau n’est plus disponible pour le moment : revenez très vite, ou choisissez un autre de nos plateaux repas.</p><p>Une question ? Appelez-nous au <a href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${esc(R.telephone)}</a>.</p><a class="btn btn-line" href="/${esc(r.slug)}">Voir nos autres plateaux ${icon.arrow}</a></div>` : p.bientot ? `<div class="bientot"><p><b>Bientôt disponible.</b> Ce plateau est en cours de préparation : sa composition et son prix arrivent très bientôt.</p><p>Envie d’en savoir plus ou d’être prévenu dès sa sortie ? Appelez-nous au <a href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${esc(R.telephone)}</a>${R.email ? ` ou écrivez-nous à <a href="mailto:${esc(R.email)}">${esc(R.email)}</a>` : ''}.</p><a class="btn btn-line" href="/${esc(r.slug)}">Voir nos autres plateaux ${icon.arrow}</a></div>` : `<form class="conf" data-conf='${esc(JSON.stringify(conf))}' novalidate>
        <div data-conf-body></div>
        <div class="conf-tot"><span>Total estimé</span><b data-conf-total>${esc(prixTxt)}</b></div>
        ${p.minCommandeSpeCents ? `<p class="conf-minspe">Commande minimum <b>${esc(LIVR.eur(p.minCommandeSpeCents)).replace(',00', '')} TTC</b> pour ${esc(p.minCommandeSpeNom || 'cette spécialité')}, sans minimum par plat : prenez 1, 2 ou 10 portions, à votre goût.</p>` : ''}
        ${p.rubrique === 'plateaux-repas' ? `<p class="small" data-livr-plateaux>TTC.${p.unite === 'plateau' && p.rangement !== 'plateaux-mer' ? ` <b class="pr-min">Commande minimum : ${LIVR.MIN_PLATEAUX} plateaux ou ${esc(LIVR.eur(p.minCommandeCents || 10000)).replace(',00', '')}.</b>` : ''} Livraison dès ${p.unite === 'plateau' && p.rangement !== 'plateaux-mer' ? `${LIVR.MIN_PLATEAUX} plateaux ou ` : ''}${esc(LIVR.eur(p.minCommandeCents || 10000)).replace(',00', '')} de commande, <a href="/plateaux-repas#zone-de-livraison">offerte à moins de 8 km de notre laboratoire</a> ; 15 € de 8 à 15 km (offerte dès 250 €) ; 29 € de 15 à 25 km (offerte dès 400 €) ; au-delà, sur devis. À commander la veille avant midi pour le lendemain, livré le matin entre 10 h et 11 h ou entre 11 h et 12 h (au choix), ${require('./commande-plateaux').livreSamedi(p) ? 'du lundi au samedi (pas le dimanche)' : 'du lundi au vendredi (pas le week-end : le samedi, nous livrons seulement nos plateaux du monde)'}.</p>` : avecPlateaux ? `<p class="small" data-livr-plateaux>TTC. <b class="pr-min">Se commande avec nos plateaux repas, sans devis : vous payez à la commande.</b> Commande minimum : ${LIVR.MIN_PLATEAUX} plateaux repas ou ${esc(LIVR.eur(CMDP.MIN_CMD_COFFRETS)).replace(',00', '')} de commande, coffrets compris. Livraison <a href="/plateaux-repas#zone-de-livraison">offerte à moins de 8 km de notre laboratoire</a> ; 15 € de 8 à 15 km (offerte dès 250 €) ; 29 € de 15 à 25 km (offerte dès 400 €) ; au-delà, sur devis. À commander la veille avant midi pour le lendemain, livré le matin entre 10 h et 11 h ou entre 11 h et 12 h (au choix), ${CMDP.livreSamedi(p) ? 'du lundi au samedi (pas le dimanche)' : 'du lundi au vendredi'}.</p>` : `
<p class="small">TTC, hors livraison (de ${esc(LIVR.eur(LIVR.paliers(T)[0].kmCents))} à ${esc(LIVR.eur(Math.min(...LIVR.paliers(T).map(x => x.kmCents).filter(Boolean))))} TTC du km aller-retour selon le montant de la commande${LIVR.offerteDes(T) != null ? `, <a href="/zone-de-livraison">offerte au-delà de ${esc(LIVR.eur(LIVR.offerteDes(T)))} TTC</a>` : ''} ; hors Île-de-France : nous consulter).</p>`}
        <div class="conf-act"><button class="btn btn-line" type="submit" name="go" value="add">Ajouter à ma sélection</button><button class="btn btn-vert" type="submit" name="go" value="devis">${ctxPl ? 'Ajouter et passer commande' : 'Ajouter et demander mon devis'}</button></div>
      </form>`}
      ${(p.details || []).length ? `<ul class="details">${p.details.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
      ${allergenesHtml(p)}
      <p class="aide">${icon.phone} Une question ? <a href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${esc(R.telephone)}</a></p>
    </div>
  </div>
  ${sections ? `<div class="compos">${sections}</div>` : ''}
</section>
${proches.length ? `<section class="wrap"><div class="sec-h"><h2>${rPl ? 'Nos autres coffrets à partager' : 'Dans la même rubrique'}</h2><a class="lnk" href="/${esc(rPl ? rPl.slug + '#coffrets-a-partager' : r.slug)}">${esc(rPl ? rPl.nom : r.nom)} ${icon.arrow}</a></div><div class="cards scroller">${proches.map(x => card(x, c, { rubNom: false, ...(rPl ? { href: hrefAvecPlateaux(x) } : {}) })).join('')}</div></section>` : ''}
${p.creditPhotos ? `<p class="wrap credit-ph credit-bas">${esc(p.creditPhotos)}</p>` : '' /* crédit des photos libres : discret, en bas de page (Jean-Luc, 2026-12-05) */}
${p.bientot || epuise ? '' : `<div class="stickybar" data-sticky><span><b>${esc(prixTxt)}</b>${p.unite && p.prixCents != null ? ' / ' + esc(p.unite) : ''}</span><button class="btn btn-vert" type="button" data-scroll-conf>Choisir</button></div>`}`;
  const site = (process.env.SITE_URL || 'https://www.magnoliatraiteur.fr').replace(/\/$/, '');
  const schema = { '@context': 'https://schema.org', '@type': 'Product', name: titreTexte(p.titre), description: p.extrait, category: r.nom, image: photos.map(x => (/^https?:/.test(x.src) ? "" : site) + x.src), brand: { '@type': 'Brand', name: R.nom }, ...(p.prixCents != null ? { offers: { '@type': 'Offer', price: (p.prixCents / 100).toFixed(2), priceCurrency: 'EUR', availability: epuise ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', eligibleQuantity: { '@type': 'QuantitativeValue', minValue: p.min || 1 } } } : {}) };
  return layout(c, { title: p.seoTitre || titreTexte(p.titre), description: p.seoDescription || p.extrait, body, path: prodHref(p), schema, image: photos[0]?.src, bodyClass: 'p-fiche' });
}

/* ---------- page Lieux + recherche multicritère (localisation, type d'événement, type de lieu, convives, mot-clé) ---------- */
const _nrm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function filtrerLieux(L, f) {
  const mots = _nrm(f.q).split(/[^a-z0-9]+/).filter(m => m.length > 1);
  return L.filter(l => (!f.loc || l.departement === f.loc)
    && (!f.ev || (l.evenements || []).includes(f.ev))
    && (!f.type || l.type === f.type)
    && (!f.n || !l.capacite || l.capacite >= f.n)
    && (!mots.length || (h => mots.every(m => h.includes(m)))(_nrm([l.nom, l.ville, l.adresse, l.type, l.description, ...(l.equipements || []), ...(l.evenements || [])].join(' ')))));
}
function lieux(c, query = {}) {
  const { TYPES_LIEU, EVENEMENTS_LIEU, DEPARTEMENTS_LIEU } = require('./seed');
  const tous = c.lieux.filter(l => l.statut !== 'masque');
  const RL = c.rubriques.find(r => r.slug === 'lieux') || {};
  const un = v => String(Array.isArray(v) ? v[0] : v || '').trim().slice(0, 80);
  const f = { loc: un(query.loc), ev: un(query.ev), type: un(query.type), n: Math.max(0, parseInt(un(query.n), 10) || 0), q: un(query.q) };
  /* regroupements (Jean-Luc, 2026-12-09) : vignettes Croisières sur la Seine, Péniches à quai… (server/lieux-groupes.js) ; clic = ?groupe=<slug> */
  const LGR = require('./lieux-groupes'), GR = (RL.groupesLieux || []).filter(g => g.statut !== 'masque').map(g => ({ ...g, L: LGR.lieuxDuGroupe(g, tous) })).filter(g => g.L.length);
  const grp = GR.find(g => g.slug === un(query.groupe)) || null;
  const actif = !!(f.loc || f.ev || f.type || f.n || f.q || grp);
  const L = actif ? filtrerLieux(grp ? grp.L : tous, f) : tous;
  /* listes remplies d'après les fiches : seulement ce qui existe, dans l'ordre du back-office */
  const depts = [...new Set(tous.map(l => l.departement).filter(Boolean))].sort((a, b) => (a === '75' ? -1 : b === '75' ? 1 : a.localeCompare(b)));
  const evs = [...new Set(tous.flatMap(l => l.evenements || []))].sort((a, b) => (EVENEMENTS_LIEU.indexOf(a) + 1 || 99) - (EVENEMENTS_LIEU.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const types = [...new Set(tous.map(l => l.type).filter(Boolean))].sort((a, b) => (TYPES_LIEU.indexOf(a) + 1 || 99) - (TYPES_LIEU.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const opts = (list, cur, lab = x => x) => list.map(x => `<option value="${esc(x)}"${x === cur ? ' selected' : ''}>${esc(lab(x))}</option>`).join('');
  const deptLab = d => DEPARTEMENTS_LIEU[d] ? (d === '75' ? 'Paris' : `${DEPARTEMENTS_LIEU[d]} (${d})`) : d;
  const form = `<form class="lsearch" action="/lieux#resultats" method="get" role="search" aria-label="Rechercher un lieu">
    <label class="ls-f"><span>Localisation</span><select name="loc"><option value="">Toutes</option>${opts(depts, f.loc, deptLab)}</select></label>
    <label class="ls-f"><span>Type d’événement</span><select name="ev"><option value="">Tous</option>${opts(evs, f.ev)}</select></label>
    <label class="ls-f"><span>Type de lieu</span><select name="type"><option value="">Tous</option>${opts(types, f.type)}</select></label>
    <label class="ls-f ls-n"><span>Convives</span><input type="number" name="n" min="1" max="2000" inputmode="numeric" placeholder="Nombre" value="${f.n || ''}"></label>
    <label class="ls-f ls-q"><span>Par mot-clé</span><input type="search" name="q" placeholder="Terrasse, Seine…" value="${esc(f.q)}" enterkeyhint="search"></label>
    ${grp ? `<input type="hidden" name="groupe" value="${esc(grp.slug)}">` : ''}<button class="btn btn-or ls-go">Rechercher</button>
  </form>`;
  const tuileG = g => `<a class="tile spe lg-t" href="/lieux?groupe=${esc(g.slug)}#resultats">${img(g.photo || g.L.find(l => l.photos?.[0])?.photos[0], g.nom)}<span class="tile-t"><b>${esc(g.nom)}</b><small>${g.L.length} lieu${g.L.length > 1 ? 'x' : ''}</small><span class="voir">Voir les lieux ${icon.arrow}</span></span></a>`;
  const groupesHtml = !GR.length ? '' : actif ? `<div class="chips scroll-x spe-chips lg-chips">${GR.map(g => `<a class="chip${grp === g ? ' on' : ''}" href="/lieux?groupe=${esc(g.slug)}#resultats">${esc(g.nom)}</a>`).join('')}<a class="chip${grp ? '' : ' on'}" href="/lieux#resultats">Tous les lieux</a></div>` : `<div class="tiles specialites lg-tiles">${GR.map(tuileG).join('')}</div>`;
  const pers = n => n > 1 ? 's' : '';
  const resume = actif ? `<p class="ls-res" id="resultats" role="status">${grp && !(f.loc || f.ev || f.type || f.n || f.q) ? `<b>${esc(grp.nom)}</b> : ${L.length} lieu${L.length > 1 ? 'x' : ''}` : L.length ? `<b>${L.length} lieu${L.length > 1 ? 'x' : ''}</b> correspond${L.length > 1 ? 'ent' : ''} à votre recherche${grp ? ` dans « ${esc(grp.nom)} »` : ''}` : '<b>Aucun lieu</b> ne correspond à tous ces critères'}${f.n ? ` pour ${f.n} convive${pers(f.n)}` : ''}. <a class="lnk" href="/lieux#resultats">Voir tous les lieux</a></p>` : '<span id="resultats"></span>';
  const vide = actif && !L.length ? `<div class="ls-vide"><p>Essayez d’enlever un critère, ou appelez-nous : nous connaissons aussi d’autres lieux, hors de cette sélection.</p><p class="row"><a class="btn btn-vert" href="/lieux#resultats">Voir tous les lieux</a><a class="btn" href="tel:+33763669892">07 63 66 98 92</a><a class="btn" href="/contact">Nous écrire</a></p></div>` : '';
  /* fond « péniche sur la Seine » (Jean-Luc, 2026-12-07) : vraie vidéo en noir et blanc très clair derrière toute la page, tour Eiffel,
     comme /grand-large, /plateaux-repas et /entreprises (mécanique .mer-fond + video[data-mer], sources data/credits-videos-seine-lieux.md) ;
     le fondu d'arrivée de 2 s est automatique (main:has(> .mer-fond) dans site.css) */
  const FS = '/site/v/lieux/fond-seine';
  const fondSeine = `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FS}.jpg"><source src="${FS}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FS}.mp4?v=1" type="video/mp4"></video></div>`;
  const body = `${fondSeine}${bandeau(c, 'lieux')}
  <section class="wrap ls-wrap" id="lieux">${form}${actif ? '' : introHtml(RL.introTitre, RL.introTexte)}${groupesHtml}${resume}${actif || !GR.length ? '' : `<div class="ls-tous"><p class="eyebrow">Tous nos lieux</p><h2>${L.length} lieux à privatiser</h2><p>Lofts, péniches, demeures et salles : touchez un lieu pour voir ses photos, sa capacité et son prix, puis associez-le à votre traiteur dans une seule demande.</p></div>`}${vide}<div class="cards grid">${L.map(l => `<a class="card" href="/lieux/${esc(l.slug)}"><div class="card-img">${img(l.photos?.[0], l.nom)}${l.capacite ? `<span class="tag">Jusqu’à ${l.capacite} pers.</span>` : ''}</div><div class="card-b">${l.type ? `<p class="card-type">${esc(l.type)}</p>` : ''}<h3>${esc(l.nom)}</h3><p>${esc(l.ville || '')}</p><p>${esc(trunc(l.description, 110))}</p><div class="card-f"><span class="prix">${esc(l.prixTexte || 'Sur devis')}</span><span class="more">Découvrir ${icon.arrow}</span></div></div></a>`).join('')}</div></section>`;
  const B = bandeauDe(c, 'lieux');
  return layout(c, { title: B.titre, description: B.chapo, body, path: '/lieux', image: B.photo, bodyClass: 'page-lieuxf' });
}

function lieu(c, l) {
  const conf = { slug: 'lieu-' + l.slug, titre: l.nom, prixCents: null, unite: 'location', min: 1, groupes: [], variantes: [], regles: {}, photo: l.photos?.[0] || '', rubrique: 'Lieux de réception', lieu: true };
  const body = `<section class="wrap fiche">${crumbs([['Lieux de réception', '/lieux'], [l.nom]])}
  <div class="fiche-g"><div class="fiche-media"><div class="gal" data-gal><div class="gal-main">${(l.photos || []).map((s, i) => `<img src="${esc(s)}" alt="${esc(l.nom)}" ${i ? 'loading="lazy" hidden' : ''} data-gal-item>`).join('')}${(l.photos || []).length > 1 ? '<button class="gal-nav prev" type="button" data-gal-prev aria-label="Photo précédente">‹</button><button class="gal-nav next" type="button" data-gal-next aria-label="Photo suivante">›</button>' : ''}</div>
  ${(l.photos || []).length > 1 ? `<div class="gal-th">${l.photos.map((s, i) => `<button type="button" data-gal-go="${i}"${!i ? ' class="on"' : ''}><img src="${esc(s)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}</div>${String(l.description || '').trim() ? `<div class="sous-photo" data-sp><div class="sp-txt">${String(l.description).split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('')}</div><button type="button" class="sp-plus" data-sp-plus hidden>Voir plus</button></div>` : ''}</div>
  <div class="fiche-info"><p class="eyebrow"><a href="/lieux">Lieux de réception</a></p><h1>${esc(l.nom)}</h1>
  <p class="fiche-prix"><b>${esc(l.prixTexte || 'Sur devis')}</b>${l.capacite ? `<span class="min">· jusqu’à ${l.capacite} personnes</span>` : ''}</p>
  ${P4.site('fiche')}
  ${[+l.capaciteAssis && `${l.capaciteAssis} places assises`, +l.capaciteDebout && `${l.capaciteDebout} debout`, +l.surface && `${l.surface} m²`].filter(Boolean).length ? `<p class="small">${[+l.capaciteAssis && `${l.capaciteAssis} places assises`, +l.capaciteDebout && `${l.capaciteDebout} debout`, +l.surface && `${l.surface} m²`].filter(Boolean).join(' · ')}</p>` : ''}
  <p class="small">${esc(l.ville || '')}</p>
  <form class="conf" data-conf='${esc(JSON.stringify(conf))}' novalidate><div data-conf-body></div><div class="conf-act"><button class="btn btn-vert" type="submit" name="go" value="devis">Ajouter ce lieu à ma demande</button></div></form>
  ${(l.equipements || []).length ? `<h2 class="h3">Sur place</h2><ul class="tags">${l.equipements.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
  </div></div>
  ${(l.avis || []).length ? `<div class="compos">${l.avis.slice(0, 4).map(a => `<figure class="quote"><blockquote>« ${esc(trunc(a.texte, 300))} »</blockquote><figcaption>${esc(a.auteur)}</figcaption></figure>`).join('')}</div>` : ''}</section>`;
  return layout(c, { title: l.nom, description: l.description, body, path: '/lieux/' + l.slug, image: l.photos?.[0] });
}

const CMDP_V = require('./commande-plateaux');
function selection(c) {
  const R = c.reglages;
  /* petite étoile = case obligatoire (Jean-Luc, 2026-12-03) ; paiement : le premier moyen proposé est coché d’office */
  const ET = '<b class="req" aria-hidden="true">*</b>', VIR = CMDP_V.virementActif(R), CARTE = CMDP_V.carteActif(R) && !!CMDP_V.moyens(R).carte, ESP = CMDP_V.especesActif(R), CPT = CMDP_V.compteActif(R);
  const coche = k => (VIR ? 'virement' : CARTE ? 'carte' : ESP ? 'especes' : CPT ? 'compte' : '') === k ? ' checked' : '';
  const body = `<section class="wrap page-h">${crumbs([['Ma sélection']])}<h1>Ma sélection</h1><p class="lead"><span data-ev>Ajustez les quantités, puis envoyez votre demande : l’équipe valide avec vous avant toute commande. Aucun paiement sur le site.</span><span data-pl hidden>Vérifiez vos plateaux, indiquez votre adresse de livraison et passez commande : pas de devis à attendre.</span></p></section>
<section class="wrap sel" data-selection>
  <div class="sel-l" data-sel-list></div>
  <aside class="sel-r">
    <form class="card-form" data-demande data-min-traiteur="${DT_V.minCents(R.tarifs)}" data-min-pro="${DT_V.minCents(R.tarifs, true)}" data-delai-jours="${DT_V.delaiJours(R.tarifs)}" data-hors-delai="${esc(DT_V.slugsHors(c.produits).join(' '))}" novalidate>
      <p class="sel-rmk" data-sel-rmk-b hidden></p>
      <h2 data-ev>Votre événement</h2>
      <h2 data-pl hidden>Votre commande de plateaux repas</h2>
      <p class="pl-info" data-pl hidden>🍱 <b data-pl-nb></b>, livrés <b>entre 9 h et midi</b> à votre adresse. Commande la veille avant midi pour le lendemain. <b>Pas de livraison le dimanche</b> ; le samedi, seulement nos plateaux du monde (chinois, indien, libanais, antillais, espagnol, japonais, italien, grec…) et notre plateau de fruits de mer.</p>
      <div class="f2"><label data-ev>Type d’événement${ET}<select name="evenement" required>${(R.evenements || []).map(e => `<option>${esc(e)}</option>`).join('')}</select></label>
      <label><span data-ev>Date</span><span data-pl hidden>Date de livraison</span>${ET}<input type="date" name="date" required></label></div>
      <p class="small sel-delai" data-delai-info hidden>⏰ Traiteur : commande au moins <b>${DT_V.delaiJours(R.tarifs)} jours à l’avance</b>.</p>
      <p class="pl-dispo" data-delai role="alert" hidden></p>
      <p class="pl-dispo" data-pl-dispo role="alert" hidden></p>
      <div class="pl-menujour" data-pl-menu hidden></div>
      <div class="f2" data-ev><label>Nombre d’invités${ET}<input type="number" name="invites" inputmode="numeric" pattern="[0-9]*" min="1" max="10000" step="1" placeholder="Ex. : 35" required></label>
      <label>Horaire de livraison<select name="horaire">${['Matin (8 h – 12 h)', 'Midi (11 h – 13 h)', 'Après-midi (13 h – 17 h)', 'Soir (17 h – 20 h)', 'À préciser avec l’équipe'].map(h => `<option>${h}</option>`).join('')}</select></label></div>
      <label data-adr>Adresse de livraison${ET} <small>(numéro et rue)</small><input name="adresse" autocomplete="street-address" maxlength="200" placeholder="Ex. : 12 avenue de la Baltique" required></label>
      <label data-adr>Complément d’adresse <small>(société, bâtiment, étage, digicode)</small><input name="complement" maxlength="200"></label>
      <div class="f2"><label>Code postal<span data-ev> du lieu</span>${ET}<input name="cp" inputmode="numeric" maxlength="5" pattern="\\d{5}" required data-cp></label>
      <label>Ville${ET}<select name="ville" required data-ville><option value="">D’abord le code postal</option></select></label></div>
      <label data-pl hidden>Créneau de livraison${ET}<select name="creneau" required><option value="">Choisissez votre créneau</option>${CMDP_V.CRENEAUX.map(h => `<option>${esc(h)}</option>`).join('')}</select></label>
      <p class="livr sel-min" data-pl hidden><b>🧾 Commande minimum : ${LIVR.MIN_PLATEAUX} plateaux ou 100 €</b> (l’un ou l’autre suffit).</p>
      <p class="livr" data-pl hidden>🎁 Livraison offerte à moins de 8 km de notre laboratoire de Villebon-sur-Yvette, dès 3 plateaux ou 100 € de commande. De 8 à 15 km : 15 € TTC (offerte dès 250 €). De 15 à 25 km : 29 € TTC (offerte dès 600 €). Au-delà : sur devis. Les frais s’affichent dès que vous indiquez votre ville.</p>
      <p class="livr" data-livr data-ev>Frais de livraison au km aller-retour depuis ${esc(R.origine?.nom || '')}, d’autant moins chers que votre commande est importante : ${esc(LIVR.tranches(R.tarifs).map(t => `${t.libelle.toLowerCase()} : ${t.prix.toLowerCase()}`).join(' · '))}. Hors Île-de-France : nous consulter.</p>
      <h2>Vos coordonnées</h2>
      <div class="f2"><label>Prénom${ET}<input name="prenom" required autocomplete="given-name" data-nom2></label><label>Nom${ET}<input name="nomFamille" required autocomplete="family-name" data-nom2></label></div><input type="hidden" name="nom"><label>Société <small>(facultatif<span data-ev> ; pour une entreprise, minimum de ${DT_V.eur(DT_V.minCents(R.tarifs, true))} au lieu de ${DT_V.eur(DT_V.minCents(R.tarifs))}</span>)</small><input name="societe" autocomplete="organization"></label>
      <div class="f2"><label>E-mail${ET}<input type="email" name="email" autocomplete="email" required></label><label>Téléphone${ET}<input type="tel" name="tel" autocomplete="tel" required></label></div>
      <p class="small sel-garde">Votre sélection est gardée dès que vous écrivez votre e-mail ou votre téléphone, pour pouvoir vous la renvoyer si vous n’avez pas le temps de terminer. Vous pouvez refuser en un clic dans chaque message (<a href="/confidentialite">confidentialité</a>).</p>
      <label>Votre message <small><span data-ev>(allergies, déroulé, accès…)</span><span data-pl hidden>(allergies, accès, personne à prévenir…)</span></small><textarea name="message" rows="3"></textarea></label>
      <div data-pl hidden><h2>Votre règlement${ET}</h2>
      <div class="pl-pay" data-pl-pay>${VIR ? `<label class="check"><input type="radio" name="paiement" value="virement"${coche('virement')} required><span><b>Virement instantané</b> <small>(paiement immédiat)</small><br><small>À faire tout de suite depuis votre banque, en virement instantané : coordonnées bancaires et référence affichées dès la validation de votre commande.</small></span></label>` : ''}
      ${CARTE ? `<label class="check"><input type="radio" name="paiement" value="carte"${coche('carte')} required><span><b>Carte bancaire</b><br><small>Paiement sécurisé en ligne, juste après la commande.</small></span></label>` : CMDP_V.carteActif(R) ? `<label class="check pl-off"><input type="radio" name="paiement" value="carte" disabled><span><b>Carte bancaire</b><br><small>Bientôt disponible.</small></span></label>` : ''}
      ${ESP ? `<label class="check"><input type="radio" name="paiement" value="especes"${coche('especes')} required><span><b>Espèces à la livraison</b><br><small>Vous réglez le livreur à la remise des plateaux. Merci de prévoir l’appoint si possible.</small></span></label>` : ''}
      ${!VIR && !CARTE && !ESP && !CPT ? `<p class="small">Le paiement en ligne n’est pas disponible pour le moment : appelez-nous${R.telephone ? ` au <a href="tel:${esc(String(R.telephone).replace(/\s/g, ''))}">${esc(R.telephone)}</a>` : ''} pour passer votre commande.</p>` : ''}
      ${CPT ? `<div class="pl-cpt"><label class="check"><input type="radio" name="paiement" value="compte"${coche('compte')} required data-pl-cpt><span><b>Paiement client en compte</b><br><small>Réservé à nos clients en compte : facture payable à 30 jours. Votre code vous est donné à l’ouverture du compte.</small></span></label>
      <label class="pl-code" data-pl-code hidden>Votre code client en compte${ET}<input name="codeCompte" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="Ex. : K7M2QX"></label>
      <details class="pl-info"><summary><span aria-hidden="true">ℹ️</span> Comment devenir client en compte ?</summary><p>Être client en compte, c’est commander sans payer à la commande : vous recevez la facture, payable à 30 jours. Le compte est réservé aux entreprises, et il s’ouvre de deux façons :</p><ul>${CMDP_V.COMPTE_INFO.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p>Pour en faire la demande, appelez-nous${R.telephone ? ` au <a href="tel:${esc(String(R.telephone).replace(/\s/g, ''))}">${esc(R.telephone)}</a>` : ''} ou écrivez-nous${R.email ? ` à <a href="mailto:${esc(R.email)}">${esc(R.email)}</a>` : ''} : nous vous envoyons le formulaire d’ouverture de compte.</p></details></div>` : ''}</div>
      <label class="check"><input type="checkbox" name="cgv" value="1" required><span>J’accepte les <a href="/cgv" target="_blank">conditions générales de vente</a> et je passe une commande ferme.${ET}</span></label></div>
      <label class="check"><input type="checkbox" name="rgpd" required><span>J’accepte que Magnolia Traiteur utilise ces informations pour répondre à ma demande (<a href="/confidentialite">confidentialité</a>).${ET}</span></label>
      <label class="check"><input type="checkbox" name="offres" value="1"><span>J’accepte de recevoir les nouveautés et offres de Magnolia par e-mail et SMS (désinscription en un clic).</span></label>
      <div class="sel-bon" data-sel-bon></div>
      ${P4.site('selection')}<div class="sel-tot"><div><span>Sélection</span><b data-sel-sub>0 €</b></div><div class="sel-promo" data-sel-promo hidden><span>🎁 Offre promo</span><b data-sel-promo-v></b></div><div class="sel-promo" data-sel-rmk hidden><span>🎁 Votre offre</span><b data-sel-rmk-v></b></div><div><span>Livraison estimée</span><b data-sel-livr>—</b></div><div class="sel-promo" data-sel-bonl hidden><span>🎁 Bon d’achat</span><b data-sel-bon-v></b></div><div class="tot"><span>Total estimé TTC</span><b data-sel-total>0 €</b></div></div><p class="small sel-offerte" data-sel-offerte></p>
      <p class="small sel-min-info" data-min-info hidden>ℹ️ Commande minimum : <b>${DT_V.eur(DT_V.minCents(R.tarifs))} TTC pour les particuliers, ${DT_V.eur(DT_V.minCents(R.tarifs, true))} TTC pour les entreprises</b>, hors frais de livraison.</p>
      <p class="small req-leg"><b class="req" aria-hidden="true">*</b> Champ obligatoire</p>
      <button class="btn btn-vert wide" data-send>Envoyer ma demande de devis</button>
      <p class="small center" data-ev>Votre envoi est une demande à étudier, pas une commande. Réponse rapide, du lundi au samedi.</p>
      <p class="small center" data-pl hidden>Votre commande est enregistrée tout de suite : vous recevez aussitôt sa confirmation et le moyen de la régler.</p>
    </form>
  </aside>
</section>
<section class="wrap done" data-done hidden></section>`;
  return layout(c, { title: 'Ma sélection', body, path: '/ma-selection', bodyClass: 'p-sel' });
}

function texte(c, { titre, chapo = '', html, path, photo = '', land = '', image = '', large = false, bodyClass = '', fond = '' }) {
  const body = `${fond}${land ? bandeau(c, land) : photo ? `<section class="phero${kb(c, photo, titre)}">${img(photo, '')}<div class="phero-c wrap">${crumbs([[titre]])}<h1>${esc(titre)}</h1>${chapo ? `<p class="lead">${esc(chapo)}</p>` : ''}</div></section>` : `<section class="wrap page-h">${crumbs([[titre]])}<h1>${esc(titre)}</h1>${chapo ? `<p class="lead">${esc(chapo)}</p>` : ''}</section>`}
  <section class="wrap prose${large ? ' prose-l' : ''}">${html}</section>`;
  return layout(c, { title: titre, description: chapo, body, path, image: image || photo, bodyClass });
}

/* texte brut (pages reprises du brouillon) → paragraphes ; les lignes courtes deviennent des intertitres */
function textToHtml(t) {
  return String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => (l.length < 60 && !/[.:;,]$/.test(l) ? `<h2>${esc(l)}</h2>` : `<p>${esc(l)}</p>`)).join('\n');
}

function maison(c) {
  const R = c.reglages;
  const html = `<div class="cols2"><div><h2>Une seule maison, une seule demande</h2><p>Anniversaire, mariage, fête de famille ou réception professionnelle : Magnolia Traiteur vous propose des idées et des prestations pour construire votre événement.</p><p>Cocktails, buffets, spécialités du monde, repas à composer, animations culinaires, boissons et douceurs ; mais aussi le personnel, le matériel, les artistes et les lieux de la brochure.</p><p>Toutes nos commandes partent de notre laboratoire de Villebon-sur-Yvette, en partenariat avec nos traiteurs sélectionnés. Nous livrons 7 jours sur 7, partout en Île-de-France.</p><p class="row"><a class="btn btn-vert" href="/boutique">Découvrir nos propositions</a></p></div>${img(R.accueil?.photoMaisonIntro || '/site/c/staff81/maitre-hotel.webp.webp', 'Réception d’entreprise : invités en tenue de soirée qui discutent, une coupe à la main')}</div>
  <h2>Vos interlocuteurs</h2><div class="equipe">${(R.equipe || []).map(e => `<figure class="membre">${e.photo ? img(e.photo, e.nom) : `<div class="avatar">${esc((e.nom || '?')[0])}</div>`}<figcaption><b>${esc(prenomSeul(e.nom))}</b><span>${esc(e.role)}</span>${e.citation ? `<blockquote>${esc(e.citation)}${e.auteur ? `<cite>${esc(e.auteur)}</cite>` : ''}</blockquote>` : ''}</figcaption></figure>`).join('')}</div>`;
  const B = bandeauDe(c, 'maison');
  /* fond vidéo (Jean-Luc 2026-12-07) : des gens qui font la fête à une soirée d'entreprise (trinquent, dansent) ; la réunion d'équipe
     essayée d'abord était « beaucoup trop austère, un conseil d'administration de banque ». Gris clair, fondus enchaînés,
     même mécanique que les pages d'arrivée (.mer-fond + video[data-mer], public/js/site.js) ; sources data/credits-videos-maison.md.
     Le bandeau du haut reste la photo (en couleur depuis ce jour). */
  const FM = '/site/v/maison/fond-fete';
  const fond = `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FM}.jpg"><source src="${FM}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FM}.mp4?v=1" type="video/mp4"></video></div>`;
  return texte(c, { titre: B.titre, chapo: B.chapo, html: html + '</section>' + etapes(c) + avisBloc(c, { temoignagesDabord: true }) + '<section>', path: '/maison', land: 'maison', image: B.photo, large: true, bodyClass: 'p-maison page-mer', fond });
}

/* ---------- page Zone de livraison (carte 3D de l'Île-de-France, flotte, tarifs) ---------- */
const DEPS_IDF = [['75', 'Paris'], ['92', 'Hauts-de-Seine'], ['93', 'Seine-Saint-Denis'], ['94', 'Val-de-Marne'], ['91', 'Essonne'], ['78', 'Yvelines'], ['95', 'Val-d’Oise'], ['77', 'Seine-et-Marne']];
/* villes d'exemple : [nom, département, lat, lon] */
const VILLES_EXEMPLES = [
  ['Massy', '91', 48.7309, 2.2713], ['Versailles', '78', 48.8049, 2.1204], ['Boulogne-Billancourt', '92', 48.8397, 2.2399], ['Paris', '75', 48.8566, 2.3522],
  ['Évry-Courcouronnes', '91', 48.6290, 2.4410], ['Créteil', '94', 48.7904, 2.4556], ['Nanterre', '92', 48.8924, 2.2069], ['Saint-Denis', '93', 48.9362, 2.3574],
  ['Saint-Germain-en-Laye', '78', 48.8989, 2.0938], ['Roissy-en-France', '95', 49.0039, 2.5167], ['Cergy', '95', 49.0364, 2.0761], ['Melun', '77', 48.5421, 2.6554],
  ['Chessy (Val d’Europe)', '77', 48.8722, 2.7832], ['Rambouillet', '78', 48.6436, 1.8295], ['Fontainebleau', '77', 48.4047, 2.7016], ['Meaux', '77', 48.9601, 2.8788],
];
/* même calcul que le site (public/js/site.js) : route ≈ 1,3 × vol d'oiseau, aller-retour, 10 km minimum */
function kmAllerRetour(o, lat, lon) {
  const rad = x => x * Math.PI / 180;
  const d = 2 * 6371 * Math.asin(Math.sqrt(Math.sin(rad(lat - o.lat) / 2) ** 2 + Math.cos(rad(o.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lon - o.lon) / 2) ** 2));
  return Math.max(10, Math.round(d * 1.3 * 2));
}
/* carte de secours (dessinée par le serveur) : visible avant le chargement de la carte 3D, ou si le navigateur ne sait pas l'afficher */
let _idfSvg = null;
function carteSecours(o) {
  if (_idfSvg) return _idfSvg;
  let geo; try { geo = JSON.parse(_fs.readFileSync(_path.join(__dirname, '..', 'public', 'data', 'idf.json'), 'utf8')); } catch { return ''; }
  const [x0, x1, y0, y1] = [1.42, 3.58, 48.10, 49.26], k = Math.cos(48.7 * Math.PI / 180), W = 1000, H = Math.round(W * (y1 - y0) / ((x1 - x0) * k));
  const P = ([lon, lat]) => `${((lon - x0) / (x1 - x0) * W).toFixed(1)},${((y1 - lat) / (y1 - y0) * H).toFixed(1)}`;
  const ring = r => 'M' + r.map(P).join('L') + 'Z';
  const paths = geo.features.map(f => { const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates; return `<path class="d${f.properties.code === '91' ? ' maison' : ''}" d="${polys.map(p => p.map(ring).join('')).join('')}"><title>${esc(f.properties.code + ' · ' + f.properties.nom)}</title></path>`; }).join('');
  const [ox, oy] = P([o.lon, o.lat]).split(',');
  _idfSvg = `<svg class="zl-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Carte des huit départements d’Île-de-France livrés par Magnolia">${paths}<circle class="o" cx="${ox}" cy="${oy}" r="9"/></svg>`;
  return _idfSvg;
}

function livraison(c) {
  const R = c.reglages, T = R.tarifs || {};
  const o = { lat: 48.692674, lon: 2.212317, nom: 'Villebon-sur-Yvette', ...(R.origine || {}) };
  const PAL = LIVR.paliers(T), km = PAL[0].kmCents, seuil = LIVR.offerteDes(T) ?? 0, tranches = LIVR.tranches(T); /* paliers (Jean-Luc, 2026-11-25) */
  const kmMin = Math.min(...PAL.map(x => x.kmCents).filter(Boolean)) || km;
  const dernier = PAL.length > 1 ? PAL[PAL.length - 2].jusquaCents : 0, curseurMax = Math.max(150000, Math.round(dernier * 1.2 / 10000) * 10000);
  const euros = c => (c % 100 ? _euros(c) : _euros(c).replace(/,00(?=\s?€)/, '')); /* « 1 € », « 700 € » */
  const tel = (R.telephone || '').replace(/\s/g, '');
  const offerteTxt = seuil > 0 ? `offerte au-delà de ${euros(seuil)} TTC de commande` : '';
  const villes = VILLES_EXEMPLES.map(([nom, dep, lat, lon]) => ({ nom, dep, lat, lon, km: kmAllerRetour(o, lat, lon) })).sort((a, b) => a.km - b.km);
  const flotte = [
    ['/site/flotte/fourgon-livraison-paris.jpg', 'Fourgon de livraison Magnolia en plein cœur de Paris', 'Nos fourgons de livraison', 'Pour les buffets, le matériel et les grandes réceptions, livrés et installés.'],
    ['/site/flotte/camion-refrigere.jpg', 'Camion réfrigéré ouvert, chargé de sacs de glaçons', 'Nos camions réfrigérés', 'La chaîne du froid respectée, du laboratoire jusqu’à votre lieu.'],
    ['/site/flotte/camion-traiteur-antillais.jpg', 'Livreur du Traiteur Antillais déchargeant un sac de glaçons de 20 kg', 'Le Traiteur Antillais', 'Notre département antillais et africain, avec ses propres véhicules.'],
    ['/site/flotte/fourgon-magnolia.jpg', 'Fourgon Magnolia aux couleurs de la maison', 'Aux couleurs de Magnolia', 'Des véhicules à nos couleurs, des livreurs de la maison.'],
  ];
  const faq = [
    ['Comment les frais sont-ils calculés ?', `Par la distance aller-retour entre notre laboratoire de ${o.nom} et la commune de votre événement. Le prix du kilomètre baisse avec le montant de votre commande : ${tranches.map(t => `${t.libelle.toLowerCase()} : ${t.prix.toLowerCase()}`).join(', ')} (TTC). L’estimation en ligne est confirmée dans votre devis.`],
    ...(seuil > 0 ? [['À partir de quel montant la livraison est-elle offerte ?', `Au-delà de ${euros(seuil)} TTC de commande, la livraison et la reprise sont offertes, partout en Île-de-France.`]] : []),
    ['Livrez-vous le week-end et les jours fériés ?', 'Oui, 7 jours sur 7. Indiquez l’horaire souhaité dans votre demande : nous convenons ensemble du créneau exact.'],
    ['Et en dehors de l’Île-de-France ?', `Nous consulter : c’est souvent possible, selon votre événement : contactez-nous au ${R.telephone} ou par le formulaire de contact, nous vous faisons une proposition.`],
    ['La reprise du matériel est-elle comprise ?', 'Oui, le prix au kilomètre comprend l’aller et le retour. Le devis précise la livraison et la récupération pour chaque prestation (matériel, animations, packs).'],
  ];
  const schema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  const body = `
<section class="zl-hero" data-zl data-zl-origine="${esc(JSON.stringify({ lat: o.lat, lon: o.lon, nom: o.nom }))}" data-zl-km="${km}" data-zl-seuil="${seuil}" data-zl-paliers="${esc(JSON.stringify(PAL))}">
  <div class="zl-map" data-zl-map aria-label="Carte 3D de nos zones de livraison : faites-la tourner, cliquez sur une ville">${carteSecours(o)}</div>
  <div class="zl-glow" aria-hidden="true"></div>
  <div class="zl-panel">
    ${crumbs([['Nos zones de livraison']])}
    <p class="eyebrow">Livraison 7 jours sur 7</p>
    <h1>Nos zones de livraison</h1>
    <p class="lead">Les huit départements d’Île-de-France, livrés depuis notre laboratoire de ${esc(o.nom)} par nos propres véhicules.</p>
    <ul class="zl-cles"><li><b>${esc(euros(km))}</b><span>TTC du km A/R<br>${esc(LIVR.jusqua(PAL[0].jusquaCents ?? 0)).replace(/(\d)\s(?=\d|€)/g, '$1&nbsp;')}</span></li>${seuil > 0 ? `<li class="or"><b>Offerte</b><span>au-delà de ${esc(euros(seuil))}<br>TTC de commande</span></li>` : kmMin < km ? `<li class="or"><b>${esc(euros(kmMin))}</b><span>TTC du km A/R<br>au-delà de ${esc(euros(dernier)).replace(/\s/g, '&nbsp;')}</span></li>` : ''}<li><b>Hors IDF</b><span>nous<br>consulter</span></li></ul>
    <form class="zl-sim" data-zl-form autocomplete="off" onsubmit="return false">
      <label for="zl-q">Où a lieu votre événement ?</label>
      <div class="zl-q"><input id="zl-q" type="search" placeholder="Code postal ou ville (ex. Versailles)" data-zl-q aria-describedby="zl-aide"><ul class="zl-sugg" data-zl-sugg role="listbox" hidden></ul></div>
      <p class="small" id="zl-aide">Ou cliquez directement sur la carte.</p>
      <label for="zl-m">Montant de votre commande : <output data-zl-mout>${esc(euros(40000))}</output> TTC</label>
      <input id="zl-m" type="range" min="0" max="${curseurMax}" step="1000" value="40000" data-zl-m>
      <div class="zl-jauge" aria-hidden="true">${PAL.filter(x => x.jusquaCents != null).map(x => `<span style="left:${Math.min(100, Math.round(x.jusquaCents / curseurMax * 100))}%">${esc(euros(x.jusquaCents % 100 === 99 ? x.jusquaCents + 1 : x.jusquaCents))}</span>`).join('')}</div>
      <div class="zl-res" data-zl-res aria-live="polite"><p>Choisissez une ville pour voir le trajet et les frais de livraison.</p></div>
    </form>
  </div>
  <div class="zl-ctrl" data-zl-ctrl hidden><button type="button" data-zl-act="3d" aria-pressed="true">Vue 3D</button><button type="button" data-zl-act="tour" aria-pressed="true">Rotation</button><button type="button" data-zl-act="reset">Recentrer</button></div>
</section>

<section class="wrap zl-tarifs">
  <article><p class="eyebrow">Le tarif</p><p class="zl-big zl-big-2">${esc(euros(kmMin))}<small> à </small>${esc(euros(km))}</p><h2>du kilomètre aller-retour</h2><p>Depuis ${esc(o.nom)}, pour la livraison et la reprise. Plus votre commande est importante, moins le kilomètre est cher. Le montant exact figure dans votre devis.</p></article>
  <article class="or"><p class="eyebrow">Selon le montant de la commande (TTC)</p><table class="zl-paliers">${tranches.map(t => `<tr${t.kmCents === 0 ? ' class="off"' : ''}><th>${esc(t.libelle)}</th><td>${esc(t.prix)}</td></tr>`).join('')}</table></article>
  <article><p class="eyebrow">Hors Île-de-France</p><p class="zl-big zl-big-t">Nous consulter</p><h2>pour une livraison plus loin</h2><p>Province, grand événement, horaire particulier : appelez-nous, nous trouvons une solution.</p><p class="row"><a class="btn btn-vert" href="tel:${esc(tel)}">${icon.phone}<span>${esc(R.telephone)}</span></a><a class="btn btn-line" href="/contact">Nous écrire</a></p></article>
</section>

<section class="zl-flotte">
  <div class="wrap">
    <div class="zl-flotte-h"><div><p class="eyebrow">Notre flotte</p><h2>Des véhicules prêts à partir, 7 jours sur 7</h2></div>
    <p>Fourgons, camions réfrigérés, véhicules du Traiteur Antillais : nos livreurs chargent au laboratoire, respectent la chaîne du froid et installent tout sur place. Vous n’avez rien à transporter.</p></div>
    <ul class="zl-chiffres"><li><b data-zl-count="800">800</b><span>prestations par an</span></li><li><b>7 j/7</b><span>y compris le week-end</span></li><li><b data-zl-count="8">8</b><span>départements livrés</span></li><li><b>${seuil > 0 ? '0 €' : esc(euros(kmMin))}</b><span>${seuil > 0 ? `de livraison au-delà de ${esc(euros(seuil))}` : `TTC du km au-delà de ${esc(euros(dernier))} de commande`}</span></li></ul>
    <div class="zl-photos">${flotte.map(([src, alt, t, d], i) => `<figure class="zl-ph${i === 0 ? ' big' : ''}">${img(src, alt)}<figcaption><b>${esc(t)}</b><span>${esc(d)}</span></figcaption></figure>`).join('')}</div>
  </div>
</section>

<section class="wrap zl-villes">
  <p class="eyebrow">Exemples de frais</p><h2>Combien coûte la livraison chez vous ?</h2>
  <p class="lead">Estimations aller-retour depuis ${esc(o.nom)}, pour une commande ${esc(LIVR.jusqua(PAL[0].jusquaCents ?? 0))} TTC (le km baisse ensuite). Touchez une ville pour voir le trajet sur la carte.</p>
  <div class="zl-vgrid">${villes.map(v => `<button type="button" class="zl-v" data-zl-ville="${esc(JSON.stringify({ nom: v.nom, dep: v.dep, lat: v.lat, lon: v.lon }))}"><span class="zl-v-n">${esc(v.nom)}<small>${esc(v.dep)}</small></span><span class="zl-v-k">${v.km} km A/R</span><b>${esc(euros(v.km * km))}</b>${PAL.length > 1 ? '<em>' + esc(PAL.filter(x => x.kmCents).slice(1).map(x => euros(v.km * x.kmCents)).join(' · ')) + (seuil > 0 ? ' · offerte' : '') + ' selon la commande</em>' : ''}</button>`).join('')}</div>
  <ul class="deps">${DEPS_IDF.map(([n, t]) => `<li><b>${n}</b>${esc(t)}</li>`).join('')}</ul>
</section>

<section class="wrap zl-faq prose">
  <h2>Questions fréquentes</h2>
  ${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n  ')}
</section>

<section class="zl-cta"><div class="wrap"><h2>Votre événement, livré là où vous le fêtez</h2><p>Composez votre sélection en quelques clics : la livraison est calculée automatiquement${seuil > 0 ? ` et ${esc(offerteTxt)}` : ''}.</p>
  <p class="row"><a class="btn btn-or" href="/boutique">Composer ma sélection</a><a class="btn btn-ghost-light" href="tel:${esc(tel)}">${icon.phone}<span>${esc(R.telephone)}</span></a></p></div></section>`;
  return layout(c, {
    title: 'Nos zones de livraison', path: '/zone-de-livraison', bodyClass: 'zl-page', schema, image: '/site/flotte/fourgon-livraison-paris.jpg',
    description: `Livraison 7 j/7 dans les 8 départements d’Île-de-France depuis Villebon-sur-Yvette : de ${euros(km)} à ${euros(kmMin)} TTC du km aller-retour selon la commande${seuil > 0 ? `, ${offerteTxt}` : ''}. Hors Île-de-France : nous consulter.`,
    body, head: `<link rel="stylesheet" href="/vendor/maplibre/maplibre-gl.css">`, scripts: `<script src="/vendor/maplibre/maplibre-gl.js" defer></script><script src="/js/zone.js?v=${V}" defer></script>`,
  });
}

/* ---------- page Entreprises : page d'arrivée de la publicité « traiteur entreprise » (Jean-Luc, 2026-11-28) ----------
   Elle ne recrée aucun produit : chaque vignette mène aux univers du catalogue. Bandeau, présentation et formules mises en avant
   se changent dans le back-office › Photos & textes du site › Bandeaux des pages › Entreprises. Le formulaire crée une demande
   marquée « Entreprise » (POST /api/demandes, entreprise: true). */
const BESOINS_ENT = [
  ['Petit-déjeuner & réunion', 'Accueil café, viennoiseries, pause du matin', '/petits-dejeuners'],
  /* photo fixe choisie par Jean-Luc (2026-11-28) : son coffret bois 9 cases, recadré sans le logo ni les points Instagram */
  ['Plateaux repas & coffrets', 'Déjeuners de travail, livrés prêts à servir', '/coffrets-plateaux', '/site/c/entreprises/coffret-bois-9-cases.webp'],
  ['Cocktail d’entreprise', 'Pièces salées et sucrées, debout ou en buffet', '/cocktails-buffets'],
  ['Séminaire & buffets du monde', 'Dix traiteurs, une seule maison', '/saveurs-du-monde'],
  /* deux rubriques dans la même vignette (Jean-Luc, 2026-11-28) : moitié gauche salée, moitié droite sucrée, deux boutons */
  ['Pot de départ & inauguration', 'Animations culinaires salées et sucrées devant vos invités', ['/animations-salees', '/douceurs'], '', ['Salées', 'Sucrées']],
  /* vraie cave à tonneaux en vidéo, rien de festif (Jean-Luc, 2026-11-28) ; son image d'attente cave.jpg servira aussi pour la brochure */
  ['La cave & les open bars', 'Champagnes, vins, softs et barmen', '/boissons', '/site/v/entreprises/cave.mp4'],
  ['Personnel de réception', 'Maîtres d’hôtel, serveurs, barmen', '/personnel'],
  /* mange-debout dans un lieu d'entreprise, plus de photo de mariage (Jean-Luc, 2026-11-28) */
  ['Mobilier & matériel', 'Mange-debout, nappes, vaisselle, buffets', '/mobilier-a-la-location', '/site/c/entreprises/mange-debout.webp'],
  /* titre voulu par Jean-Luc (2026-11-28) */
  ['Personnel pour animation', 'DJ, musiciens, animations et spectacles', '/musique-animations'],
  ['Lieux pour vos événements', 'Péniches, lofts, salons à privatiser', '/lieux'],
];
/* avis d'entreprises (repérés par une phrase de leur texte, la liste des avis vient du back-office) */
const AVIS_ENT = [/repas de nos équipes/i, /vos collaborateurs étaient/i, /Barmen sympathiques/i, /nos invités étaient ravis/i];
const FICHES_ENT = BANDEAUX_DEFAUT.entreprises.fiches;
const EVTS_ENT = ['Petit-déjeuner / réunion', 'Plateaux repas / déjeuner', 'Cocktail', 'Séminaire', 'Soirée d’entreprise', 'Pot de départ', 'Inauguration', 'Arbre de Noël', 'Salon / congrès', 'Autre'];
const PAIEMENTS_ENT = ['Virement', 'Chorus Pro', 'Carte bancaire', 'À voir'];
const pic = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ATOUTS_ENT = [
  [pic('M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5'), 'Devis et facture au nom de la société', 'Raison sociale, SIRET, TVA et bon de commande : vos documents sont prêts pour la comptabilité.'],
  [pic('M3 10h18M5 10V8l7-4 7 4v2M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18'), 'Virement ou Chorus Pro', 'Paiement par virement bancaire. Administrations et établissements publics : nous déposons la facture sur Chorus Pro.'],
  [pic('M3 7h11v9H3zM14 10h4l3 3v3h-7M7 18.5a1.5 1.5 0 1 0 0-.01M17 18.5a1.5 1.5 0 1 0 0-.01'), 'Livraison 7 j/7', 'Sur Paris et toute l’Île-de-France, tôt le matin comme en soirée, avec installation et reprise du matériel.'],
  [pic('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.4-4 4.4-6 8-6s6.6 2 8 6M17 4l1.5 1.5L21 3'), 'Un interlocuteur dédié', 'Une seule personne suit votre dossier, de la première idée jusqu’au jour J : vous savez toujours qui appeler.'],
  [pic('M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5 6.8 15M17.2 9l2.6-1.5M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'), 'Devis en quelques minutes', 'Votre devis détaillé, en euros TTC, à signer en ligne en un clic.'],
  [pic('M12 21s-7-4.5-7-11a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 6.5-7 11-7 11z'), 'Tous les régimes', 'Menus végétariens et vegan, allergènes indiqués sur chaque fiche : chacun de vos invités est servi.'],
];
const FAQ_ENT = [
  ['Quel est le délai pour commander ?', 'Idéalement une à deux semaines avant pour un cocktail ou un séminaire, au moins 4 jours avant pour tout le traiteur (petits-déjeuners compris), et la veille avant midi pour des plateaux repas. Appelez-nous pour une demande urgente.'],
  ['Pouvez-vous facturer au nom de notre société ?', 'Oui. Le devis et la facture portent la raison sociale, l’adresse de facturation et, si vous le souhaitez, votre numéro de bon de commande.'],
  ['Comment payer ?', 'Par virement bancaire. Pour une commande de moins de 800 € TTC, la totalité est réglée à la validation ; au-delà, un acompte de 50 % réserve la date et le solde est réglé au plus tard 10 jours avant l’événement. Les administrations et établissements publics peuvent régler via Chorus Pro.'],
  ['Livrez-vous en dehors de l’Île-de-France ?', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France. Pour un événement en province, contactez-nous : nous étudions chaque demande.'],
  ['Pouvez-vous fournir le personnel et le matériel ?', 'Oui : maîtres d’hôtel, serveurs, barmen, mange-debout, nappage, vaisselle et buffets. Nous installons et nous reprenons tout après l’événement.'],
];
/* Plateaux repas fermés (rubrique masquée, Jean-Luc 2026-12-28, réouverture prévue en septembre 2027) : la page Entreprises n'en parle
   plus nulle part. Rien n'est supprimé : tout revient seul dès que la rubrique est de nouveau affichée au back-office. */
const sansPlateauxRepas = t => String(t || '').replace(/,\s*plateaux[ \u00a0]repas(?=\s*[,.:]|\s+et\b)/gi, '').replace(/plateaux[ \u00a0]repas,\s*(\S)/gi, (m, l) => /^P/.test(m) ? l.toUpperCase() : l);
function entreprises(c) {
  const avecPR = !lienMasque(c, '/plateaux-repas'), txt = t => avecPR ? t : sansPlateauxRepas(t);
  const faqEnt = avecPR ? FAQ_ENT : FAQ_ENT.map(([q, r]) => [q, r.replace(', et la veille avant midi pour des plateaux repas', '').replace('séminaire, au moins', 'séminaire, et au moins')]);
  const evtsEnt = avecPR ? EVTS_ENT : EVTS_ENT.map(e => e === 'Plateaux repas / déjeuner' ? 'Déjeuner de travail' : e);
  /* fond « cocktail champagne » (Jean-Luc, 2026-12-06), comme l'ambiance mer de /grand-large et la livraison de /plateaux-repas :
     vraie vidéo en gris très clair derrière toute la page (sources data/credits-videos-cocktail-entreprises.md) ; mécanique .mer-fond + video[data-mer] */
  const FC = '/site/v/entreprises/fond-cocktail';
  const fondEnt = `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FC}.jpg"><source src="${FC}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FC}.mp4?v=1" type="video/mp4"></video></div>`;
  /* anciens titres remplacés par le titre du moment, même s'ils restent enregistrés (Jean-Luc, 2026-11-28 : « Magnolia Traiteur » / « le partenaire des entreprises ») */
  const ANCIENS_TITRES_ENT = new Set(['Traiteur pour les entreprises', 'Magnolia|le traiteur des entreprises']);
  const R = c.reglages, B0 = bandeauDe(c, 'entreprises'), B = { ...B0, chapo: txt(B0.chapo), introTexte: txt(B0.introTexte) }, A = R.accueil || {};
  /* le plateau de mini-clubs (photo du coffret depuis la brochure) devient le Coffret italien (Jean-Luc, 2026-11-28) */
  const fiches = ((R.bandeaux?.entreprises?.fiches || []).length ? R.bandeaux.entreprises.fiches : FICHES_ENT).map(s => s === 'plateau-de-80-mini-clubs' ? 'coffret-italien-mamma-mia' : s).map(s => c.bySlug.get(s)).filter(p => p && p.statut !== 'masque');
  const rubVue = new Set(c.rubriques.filter(r => r.statut !== 'masque').map(r => '/' + r.slug).concat('/lieux'));
  const tuiles = BESOINS_ENT.map(([t, sous, href, photo, noms]) => {
    if (!avecPR && t === 'Plateaux repas & coffrets') { t = 'Coffrets à partager'; sous = 'Pour vos réunions, livrés prêts à servir'; }
    if (Array.isArray(href)) {
      const duo = href.map((h, i) => ({ h, nom: noms?.[i] || '', r: c.rubriques.find(x => '/' + x.slug === h) })).filter(x => rubVue.has(x.h));
      if (!duo.length) return null;
      if (duo.length === 1) href = duo[0].h;
      else return `<div class="tile tile-duo">${duo.map(x => `<a class="duo-a" href="${esc(x.h)}" aria-label="${esc((x.r?.nom || x.nom))}">${img(x.r?.photoAccueil || x.r?.photo || x.r?.bandeauPhoto, '')}</a>`).join('')}<span class="tile-t"><b>${esc(t)}</b><small>${esc(sous)}</small><span class="duo-b">${duo.map(x => `<a href="${esc(x.h)}">${esc(x.nom)} →</a>`).join('')}</span></span></div>`;
    }
    if (!rubVue.has(href)) return null;
    const r = c.rubriques.find(x => '/' + x.slug === href);
    const film = /\.mp4$/.test(photo || '') && logoExiste(photo) ? `<video class="tile-v" muted loop playsinline preload="none" disablepictureinpicture aria-hidden="true" poster="${versionne(photo.replace(/\.mp4$/, '.jpg'))}" data-vignette="${versionne(photo)}"></video>` : '';
    if (/\.mp4$/.test(photo || '')) photo = '';
    const v = film || (photo ? '' : videoAccueil(href === '/lieux' ? 'lieux' : r?.slug, r));
    const ph = photo || (href === '/lieux' ? c.lieux[0]?.photos?.[0] : (r?.photoAccueil || r?.photo || r?.bandeauPhoto));
    return `<a class="tile" href="${esc(href)}">${v || img(ph, '')}<span class="tile-t"><b>${esc(t)}</b><small>${esc(sous)}</small></span></a>`;
  }).filter(Boolean).join('');
  const tel = (R.telephone || '').replace(/\s/g, '');
  const G = R.avisGoogle || {};
  const avisEnt = AVIS_ENT.map(re => c.avis.find(a => a.statut !== 'masque' && re.test(a.texte || ''))).filter(Boolean).slice(0, 3);
  const titreAvis = t => t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
  const chiffres = (A.chiffres || []).filter(x => x.valeur).map(x => `<div><b>${esc(x.valeur)}</b>${/\/\s*5\s*$/.test(x.valeur || '') ? '<i class="etoiles" aria-hidden="true">★★★★★</i>' : ''}<span>${esc(x.label === 'prestations en ligne, prix TTC' ? 'prestations en ligne' : x.label)}</span></div>`).join('');
  /* titre en 3 lignes de même taille (Jean-Luc, 2026-12-06) : « Magnolia Traiteur » / « le partenaire » / « des entreprises ».
     Le titre enregistré en ligne était devenu « Magnolia Traiteurle partenaire… » (retour à la ligne perdu) : on le reconnaît sans espaces ni séparateurs. */
  const cleTitreEnt = String(B.titre || '').toLowerCase().replace(/[\s|]+/g, '');
  const titreEnt = ANCIENS_TITRES_ENT.has(String(B.titre || '').replace(/\s*[|\n]\s*/g, '|').trim()) || cleTitreEnt === 'magnoliatraiteurlepartenairedesentreprises' || !cleTitreEnt
    ? { titre: 'Magnolia Traiteur|le partenaire|des entreprises', lignesEgales: true } : { titre: B.titre };
  const body = `${fondEnt}${bandeauHtml(c, { ...B, ...titreEnt }, [['Traiteur pour les entreprises']])}
${bandeLogos(c, { lien: true, titre: 'Ils nous confient leurs événements d’entreprise' })}
<section class="wrap ent-intro">${introHtml(B.introTitre, B.introTexte)}</section>
<section class="wrap" id="besoins"><div class="sec-h"><div><p class="eyebrow">Vos besoins</p><h2>Que préparez-vous ?</h2></div><p>Un clic sur votre besoin : vous arrivez sur nos propositions, avec photos, compositions et prix TTC.</p></div>
  <div class="tiles ent-tiles">${tuiles}</div></section>
${fiches.length ? `<section class="wrap"><div class="sec-h"><div><p class="eyebrow">Les plus demandés par les entreprises</p><h2>Nos formules entreprises</h2></div><a class="lnk" href="/boutique">Voir toute la boutique ${icon.arrow}</a></div>
  <div class="cards scroller ent-cards">${fiches.map(p => card(p, c)).join('')}</div></section>` : ''}
<section class="band-creme ent-atouts"><div class="wrap"><p class="eyebrow center">Pensé pour les entreprises</p><h2 class="center">Simple à commander, simple à régler</h2>
  <div class="ent-a">${ATOUTS_ENT.map(([ic, t, x]) => `<div class="ent-a-i"><span class="ent-ic">${ic}</span><h3>${esc(t)}</h3><p>${esc(x)}</p></div>`).join('')}</div></div></section>
${avisEnt.length ? `<section class="wrap ent-avis"><div class="sec-h"><div><p class="eyebrow">Ils en parlent</p><h2>La parole à nos clients entreprises</h2></div><a class="lnk" href="/temoignages">Tous les avis ${icon.arrow}</a></div>
  <div class="ent-av">${avisEnt.map(a => `<figure class="ent-q"><p class="stars" aria-label="5 sur 5">★★★★★</p>${a.titre ? `<h3>${esc(titreAvis(a.titre))}</h3>` : ''}<blockquote>« ${esc(trunc(String(a.texte).replace(/\s*\n+\s*/g, ' '), 260))} »</blockquote><figcaption>${esc([a.auteur, a.lieu].filter(Boolean).join(' · ') || 'Client entreprise')}${a.date ? `<small>${esc(a.date)}</small>` : ''}</figcaption></figure>`).join('')}</div></section>` : ''}
${require('./blog-pages').encart(c, { entreprises: true })}
${chiffres ? `<section class="chiffres wrap ent-chiffres">${chiffres}</section>` : ''}
<section class="wrap ent-form" id="devis-entreprise"><div class="ent-form-in">
  <div class="ent-form-t"><p class="eyebrow">Devis entreprise</p><h2>Décrivez-nous votre événement</h2><p class="lead">Quelques champs suffisent : votre devis en quelques minutes, au nom de votre société.</p>
    <ul class="ent-ok"><li>Sans engagement</li><li>Facture au nom de la société, virement ou Chorus Pro</li><li>Livraison 7 j/7 sur Paris et toute l’Île-de-France</li></ul>
    <p class="ent-tel">Pressé ? <a href="tel:${esc(tel)}">${icon.phone}<b>${esc(R.telephone || '')}</b></a></p>
    <a class="hero-g ent-g" href="${esc(G.url || '#')}" rel="noopener"><span class="stars">★★★★★</span> ${esc(G.note || '4,9')}/5 sur Google${G.nombre ? ` · ${esc(G.nombre)} avis` : ''}</a>
    <div class="ent-ph">${img(B.photoForm || '/site/c/entreprises/soiree-champagne.webp', 'Soirée d’entreprise : collègues qui trinquent au champagne')}</div></div>
  <form class="card-form" data-entreprise novalidate>
    <label>Société<input name="societe" required maxlength="120" autocomplete="organization"></label><div class="f2"><label>Prénom <i class="obl">*</i><input name="prenom" required maxlength="60" autocomplete="given-name" data-nom2 data-lib="votre prénom"></label><label>Nom <i class="obl">*</i><input name="nomFamille" data-lib="votre nom" required maxlength="60" autocomplete="family-name" data-nom2></label></div><input type="hidden" name="nom">
    <div class="f2"><label>E-mail professionnel<input type="email" name="email" required autocomplete="email"></label><label>Téléphone<input type="tel" name="tel" required autocomplete="tel"></label></div>
    <label>Type d’événement<select name="evenement">${evtsEnt.map(e => `<option>${esc(e)}</option>`).join('')}</select></label>
    <div class="f2 ent-2"><label>Personnes<input type="number" name="invites" inputmode="numeric" min="1" max="5000" placeholder="50" required aria-label="Nombre de personnes"></label><label>Date<input type="date" name="date" required></label></div>
    <div class="f2 ent-2"><label>Code postal du lieu<input name="cp" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="75008"></label><label>Paiement souhaité<select name="paiement">${PAIEMENTS_ENT.map(x => `<option>${esc(x)}</option>`).join('')}</select></label></div>
    ${choixEnviesHtml(ENVIES_ENT, { qui: 'personnes', exemple: 'Ex. : cocktail à 18 h 30, avec 2 serveurs et du champagne.' })}
    <label class="check"><input type="checkbox" name="offres" value="1"><span>J’accepte de recevoir les nouveautés et offres de Magnolia par e-mail et SMS (désinscription en un clic).</span></label>
    <input name="site" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
    <p class="cons-err" data-cons-err role="alert"></p>
    ${reglesTraiteurHtml(R, c)}
    <button class="btn btn-vert wide" data-send>Recevoir mon devis en quelques minutes</button>
  </form></div></section>
<section class="wrap prose ent-faq"><h2>Questions fréquentes des entreprises</h2>${faqEnt.map(([q, r]) => `<details><summary>${esc(q)}</summary><p>${esc(r)}</p></details>`).join('')}</section>
<section class="cta wrap"><h2>Votre prochain événement d’entreprise commence ici</h2><div class="row"><a class="btn btn-vert" href="#devis-entreprise">Demander mon devis</a><a class="lnk" href="tel:${esc(tel)}">ou appelez le ${esc(R.telephone || '')}</a></div></section>`;
  const schema = [{ '@context': 'https://schema.org', '@type': 'Service', name: 'Traiteur pour les entreprises', serviceType: 'Traiteur événementiel pour entreprises', provider: { '@type': 'Caterer', name: R.nom, telephone: R.telephone }, areaServed: 'Île-de-France' },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqEnt.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) }];
  return layout(c, { title: avecPR ? 'Traiteur entreprise : cocktails, plateaux repas, séminaires' : 'Traiteur entreprise : cocktails, buffets, séminaires', description: B.chapo, body, path: '/entreprises', schema, image: B.photo, bodyClass: 'page-ent page-entc' });
}

/* ---------- page Anniversaire : page d'arrivée de la publicité « traiteur anniversaire » pour les particuliers (Jean-Luc, 2026-11-30) ----------
   Les anniversaires font environ 60 % du chiffre d'affaires. Page hors menu, lien propre /anniversaire (redirections /anniversaires,
   /traiteur-anniversaire). Même principe que la page Entreprises : elle ne recrée aucun produit, chaque vignette mène aux univers
   du catalogue. Bandeau, présentation et formules se changent dans le back-office › Photos & textes du site › Bandeaux des pages ›
   Anniversaire. La carte Magnolia (surtout pour les mariages) n'y est qu'en simple lien. Le formulaire crée une demande marquée
   « Anniversaire » (POST /api/demandes, anniversaire: true). */
const BESOINS_ANNIV = [
  ['Buffets du monde', 'Antillais, libanais, italien, paëlla… dix traiteurs, une seule maison', '/saveurs-du-monde'],
  ['Cocktails & buffets', 'Pièces salées et sucrées pour un apéritif dînatoire', '/cocktails-buffets'],
  ['Coffrets et plateaux à partager', 'Prêts à poser sur la table, à picorer entre amis', '/coffrets-plateaux'],
  ['Plateaux de fruits de mer', 'Huîtres, crevettes, homard : la touche de fête', '/grand-large'],
  ['Animations salées', 'Pizzaïolo, barbecue, bar à burrata devant vos invités', '/animations-salees'],
  ['Gâteaux & animations sucrées', 'Le gâteau, les macarons, la fontaine à chocolat', '/douceurs'],
  ['La cave & les open bars', 'Champagne, vins, cocktails et barmen', '/boissons'],
  ['Personnel de réception', 'Serveurs, maîtres d’hôtel : profitez de votre fête', '/personnel'],
  ['DJ, musique & spectacles', 'DJ, musiciens, magicien pour faire danser vos invités', '/musique-animations'],
  ['Décoration & matériel', 'Photo booth, décoration, vaisselle, mange-debout', '/indispensables'],
  ['Végétarien, vegan & halal', 'Des buffets pensés pour tous vos invités', '/traiteur-vegetarien-vegan'],
  ['Lieux à privatiser', 'Péniches, lofts, rooftops pour votre soirée', '/lieux'],
];
/* avis du site qui parlent d'anniversaires (ids mt_ = data/avis-magnolia.json) */
const AVIS_ANNIV = ['mt_53920', 'mt_46166', 'mt_46649', 'mt_53582', 'mt_40693', 'mt_51532'];
const GATEAUX_ANNIV = ['fraisier-32-parts', 'framboisine-32-parts', 'gateau-chocolat-32-parts', 'croquant-caramel-16-parts', 'macarons-36-pieces', 'croquembouche-50-parts-200-choux'];
const AGES_ANNIV = ['Anniversaire', '18 ans', '20 ans', '30 ans', '40 ans', '50 ans', '60 ans', '70 ans et plus', 'Anniversaire d’enfant', 'Anniversaire surprise', 'Anniversaire de mariage'];
const ATOUTS_ANNIV = [
  [pic('M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5 6.8 15M17.2 9l2.6-1.5M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'), 'Votre devis en quelques minutes', 'Détaillé, en euros TTC, à signer en ligne en un clic. Sans engagement.'],
  [pic('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.4-4 4.4-6 8-6s6.6 2 8 6M17 4l1.5 1.5L21 3'), 'Un conseiller pour votre fête', 'Une seule personne vous accompagne, de la première idée jusqu’au jour J : vous savez toujours qui appeler.'],
  [pic('M4 7h16M4 12h16M4 17h10'), 'Tout au même endroit', 'Buffet, gâteau, boissons, serveurs, DJ, décoration et même le lieu : une seule demande, un seul devis.'],
  [pic('M3 7h11v9H3zM14 10h4l3 3v3h-7M7 18.5a1.5 1.5 0 1 0 0-.01M17 18.5a1.5 1.5 0 1 0 0-.01'), 'Livraison 7 j/7', 'Sur Paris et toute l’Île-de-France, le samedi comme le dimanche, avec installation et reprise du matériel.'],
  [pic('M12 21s-7-4.5-7-11a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 6.5-7 11-7 11z'), 'Tous vos invités servis', 'Plats végétariens, sans porc, allergènes indiqués sur chaque fiche : personne n’est oublié.'],
  [pic('M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5'), 'Un paiement simple', 'Moins de 800 € TTC : réglé à la validation. Au-delà : 50 % d’acompte, le solde 10 jours avant la fête.'],
];
const FAQ_ANNIV = [
  ['Combien de temps à l’avance faut-il réserver ?', 'Idéalement deux à quatre semaines avant, surtout pour un samedi soir ou si vous voulez du personnel, un DJ ou un lieu. Pour un buffet ou des coffrets livrés, quelques jours peuvent suffire selon nos disponibilités : appelez-nous.'],
  ['À partir de combien de personnes ?', 'Nos buffets du monde (antillais, africain, libanais, italien, indien, chinois) se commandent à partir de 5 personnes, nos buffets et cocktails français à partir de 10 personnes, et nos pièces à l’unité à partir de 5 pièces. Petit dîner en famille ou grande soirée de 150 invités : nous adaptons les quantités à votre fête.'],
  ['Pouvez-vous fournir le gâteau d’anniversaire ?', 'Oui : fraisier, framboisine, gâteau au chocolat, croquembouche ou pyramide de macarons, pour 10 à 50 personnes et plus. Indiquez-nous l’âge et le prénom à fêter dans votre demande.'],
  ['Pouvez-vous aussi fournir les serveurs, le DJ et la décoration ?', 'Oui. Serveurs et maîtres d’hôtel, barmen, DJ, musiciens, photo booth, décoration, vaisselle et mobilier : nous installons et nous reprenons tout après la fête. Vous profitez de vos invités.'],
  ['Vous n’avez pas encore de salle ?', 'Nous vous proposons des péniches, lofts et salons à privatiser en Île-de-France, avec le traiteur dans la même demande.'],
  ['Livrez-vous en dehors de l’Île-de-France ?', 'Nous livrons 7 jours sur 7 sur Paris et toute l’Île-de-France. Pour une fête en province, contactez-nous : nous étudions chaque demande.'],
  ['Comment se passe le paiement ?', 'Après votre demande, vous recevez votre devis par e-mail. Pour une commande de moins de 800 € TTC, la totalité est réglée à la validation ; au-delà, un acompte de 50 % réserve la date et le solde est réglé au plus tard 10 jours avant la fête.'],
];
function anniversaire(c) {
  const R = c.reglages, B = bandeauDe(c, 'anniversaire'), A = R.accueil || {};
  const tel = (R.telephone || '').replace(/\s/g, '');
  const D = BANDEAUX_DEFAUT.anniversaire;
  const fiches = ((R.bandeaux?.anniversaire?.fiches || []).length ? R.bandeaux.anniversaire.fiches : D.fiches).map(s => c.bySlug.get(s)).filter(p => p && p.statut !== 'masque');
  const gateaux = GATEAUX_ANNIV.map(s => c.bySlug.get(s)).filter(p => p && p.statut !== 'masque');
  const rubVue = new Set(c.rubriques.filter(r => r.statut !== 'masque').map(r => '/' + r.slug).concat('/lieux'));
  const tuiles = BESOINS_ANNIV.map(([t, sous, href]) => {
    if (!rubVue.has(href)) return null;
    const r = c.rubriques.find(x => '/' + x.slug === href);
    const v = videoAccueil(href === '/lieux' ? 'lieux' : r?.slug, r);
    const ph = href === '/lieux' ? c.lieux[0]?.photos?.[0] : (r?.photoAccueil || r?.photo || r?.bandeauPhoto);
    return `<a class="tile" href="${esc(href)}">${v || img(ph, '')}<span class="tile-t"><b>${esc(t)}</b><small>${esc(sous)}</small></span></a>`;
  }).filter(Boolean).join('');
  const carte = c.rubriques.find(r => r.slug === 'carte-magnolia' && r.statut !== 'masque');
  const defile = D.defile.map(t => t.replace('{avis}', nbAvisSite(c).replace(/^p/, 'P')));
  /* bandeau en vidéo (Jean-Luc 2026-12-09) : adultes qui soufflent leurs bougies entourés d'amis, en soirée ; version portrait sous 700 px.
     Une vidéo envoyée au back-office passe devant ; sinon celle-ci, même si la case Vidéo a été enregistrée vide. Sources : data/credits-videos-anniversaire.md */
  const FA = '/site/v/anniversaire/fond-soiree', vPerso = String(R.bandeaux?.anniversaire?.video || '').trim();
  const media = !vPerso && logoExiste(FA + '.mp4')
    ? `<video poster="${versionne(FA + '.jpg')}" autoplay muted loop playsinline preload="metadata" aria-hidden="true" data-autoplay>${logoExiste(FA + '-tel.mp4') ? `<source src="${versionne(FA + '-tel.mp4')}" type="video/mp4" media="(max-width: 700px)">` : ''}<source src="${versionne(FA + '.mp4')}" type="video/mp4"></video>`
    : B.video
    ? `<video${vSrc(B.video).a} poster="${esc(B.photo || '')}"${B.position ? ` style="object-position:${esc(B.position)}"` : ''} autoplay muted loop playsinline preload="metadata" aria-hidden="true" data-autoplay>${vSrc(B.video).i}</video>`
    : img(B.photo, B.alt || '', '', `fetchpriority="high"${B.position ? ` style="object-position:${esc(B.position)}"` : ''}`).replace(' loading="lazy"', '');
  const hero = `<section class="phero land lp-hero anniv-hero${kb(c, B.video || media.startsWith('<video') ? '' : B.photo, 'anniversaire')}">${media}<div class="phero-c wrap">
    <p class="lp-sur">${esc(B.surtitre || D.surtitre)}</p><h1>${titreLignes(B.titre)}</h1><p class="lead">${esc(B.chapo)}</p>
    <div class="row land-cta"><a class="btn btn-or" href="${esc(B.ancre || '#devis-anniversaire')}">${esc(B.bouton || 'Recevoir mon devis')}</a><a class="btn btn-ghost-light" href="tel:${esc(tel)}">${icon.phone}<span>${esc(R.telephone || '')}</span></a></div>
    <div class="lp-conf">${gBadge(c, 'clair')}<p class="lp-livr">Livraison 7 j/7 sur Paris et toute l’Île-de-France</p>${P4.site('landing')}</div></div></section>`;
  const bande = `<div class="marquee lp-defile" aria-label="${esc(defile.join(' · '))}"><div class="marquee-t">${[0, 1].map(k => defile.map(t => `<span${k ? ' aria-hidden="true"' : ''}>${esc(t)}<i>✳\uFE0E</i></span>`).join('')).join('')}</div></div>`;
  const avis = AVIS_ANNIV.map(id => c.avis.find(a => a.id === id && a.statut !== 'masque')).filter(Boolean);
  const titreAvis = t => { t = t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; return t.charAt(0).toUpperCase() + t.slice(1); };
  const avisHtml = avis.length ? `<section class="lp-avis band-creme" id="avis"><div class="wrap">
    <div class="lp-avis-h"><div><p class="eyebrow">Avis clients</p><h2>Ils ont fêté leur anniversaire avec nous</h2></div>${gBadge(c)}</div>
    <div class="lp-av">${avis.map(a => `<figure class="ent-q">${+a.note ? `<p class="stars" aria-label="${+a.note} sur 5">${'★'.repeat(+a.note)}</p>` : ''}${a.titre ? `<h3>${esc(titreAvis(a.titre))}</h3>` : ''}<blockquote>« ${esc(trunc(String(a.texte).replace(/\s*\n+\s*/g, ' ').replace(/\s*Avis (du )?client.*$|\s*Avis reçu.*$/i, ''), 240))} »</blockquote><figcaption>${esc(a.auteur || 'Client Magnolia')}${a.date ? `<small>${esc(a.date)}</small>` : ''}</figcaption></figure>`).join('')}</div>
    <p class="center lp-avis-tous"><a class="lnk" href="/temoignages">Lire tous nos avis clients ${icon.arrow}</a></p></div></section>` : '';
  const chiffres = (A.chiffres || []).filter(x => x.valeur).map(x => `<div><b>${esc(x.valeur)}</b>${/\/\s*5\s*$/.test(x.valeur || '') ? '<i class="etoiles" aria-hidden="true">★★★★★</i>' : ''}<span>${esc(x.label === 'prestations en ligne, prix TTC' ? 'prestations en ligne' : x.label)}</span></div>`).join('');
  const body = `${hero}${bande}
<section class="wrap ent-intro">${introHtml(B.introTitre, B.introTexte)}</section>
<section class="wrap" id="univers"><div class="sec-h"><div><p class="eyebrow">Composez votre fête</p><h2>Tout pour votre anniversaire</h2></div><p>Un clic sur une idée : vous arrivez sur nos propositions, avec photos, compositions et prix TTC.</p></div>
  <div class="tiles ent-tiles anniv-tiles">${tuiles}</div>
  ${carte ? `<p class="anniv-carte">Plutôt un dîner assis, servi à table ? <a class="lnk" href="/carte-magnolia">Découvrez aussi la carte Magnolia ${icon.arrow}</a></p>` : ''}</section>
${fiches.length ? `<section class="wrap" id="formules"><div class="sec-h"><div><p class="eyebrow">Les plus choisis pour un anniversaire</p><h2>Nos idées de menus</h2></div><a class="lnk" href="/boutique">Voir toute la boutique ${icon.arrow}</a></div>
  <div class="cards scroller ent-cards">${fiches.map(p => card(p, c)).join('')}</div></section>` : ''}
${gateaux.length ? `<section class="wrap" id="gateaux"><div class="sec-h"><div><p class="eyebrow">Le moment des bougies</p><h2>Le gâteau d’anniversaire</h2></div><a class="lnk" href="/douceurs">Tous nos desserts ${icon.arrow}</a></div>
  <div class="cards scroller ent-cards">${gateaux.map(p => card(p, c)).join('')}</div></section>` : ''}
${avisHtml}
<section class="band-creme ent-atouts"><div class="wrap"><p class="eyebrow center">Pourquoi Magnolia</p><h2 class="center">Vous fêtez, on s’occupe du reste</h2>
  <div class="ent-a">${ATOUTS_ANNIV.map(([ic, t, x]) => `<div class="ent-a-i"><span class="ent-ic">${ic}</span><h3>${esc(t)}</h3><p>${esc(x)}</p></div>`).join('')}</div></div></section>
${chiffres ? `<section class="chiffres wrap ent-chiffres">${chiffres}</section>` : ''}
<section class="wrap ent-form" id="devis-anniversaire"><div class="ent-form-in">
  <div class="ent-form-t"><p class="eyebrow">Devis anniversaire</p><h2>Parlez-nous de votre fête</h2><p class="lead">Quelques champs suffisent : votre devis en quelques minutes.</p>
    <ul class="ent-ok"><li>Sans engagement</li><li>Buffet, gâteau, boissons, personnel, DJ et lieu dans un seul devis</li><li>Livraison 7 j/7 sur Paris et toute l’Île-de-France</li></ul>
    <p class="ent-tel">Une question ? <a href="tel:${esc(tel)}">${icon.phone}<b>${esc(R.telephone || '')}</b></a></p>
    ${gBadge(c, 'clair')}
    ${B.photoForm ? `<div class="ent-ph">${img(B.photoForm, 'Fête d’anniversaire')}</div>` : ''}</div>
  <form class="card-form" data-anniversaire novalidate>
    <div class="f2"><label>Prénom <i class="obl">*</i><input name="prenom" required maxlength="60" autocomplete="given-name" data-nom2 data-lib="votre prénom"></label><label>Nom <i class="obl">*</i><input name="nomFamille" data-lib="votre nom" required maxlength="60" autocomplete="family-name" data-nom2></label></div><input type="hidden" name="nom"><label>Téléphone<input type="tel" name="tel" required autocomplete="tel"></label>
    <label>E-mail<input type="email" name="email" required autocomplete="email"></label>
    <label>Quel anniversaire ?<select name="evenement">${AGES_ANNIV.map(e => `<option>${esc(e)}</option>`).join('')}</select></label>
    <div class="f2 ent-2"><label>Invités<input type="number" name="invites" inputmode="numeric" min="1" max="5000" placeholder="40" required aria-label="Nombre d’invités"></label><label>Date<input type="date" name="date" required></label></div>
    <label>Code postal du lieu<input name="cp" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="75015"></label>
    ${choixEnviesHtml(ENVIES_ANNIV, { exemple: 'Ex. : les 50 ans de ma femme, buffet antillais avec accras, gâteau au chocolat, un serveur.' })}
    <label class="check"><input type="checkbox" name="offres" value="1"><span>J’accepte de recevoir les nouveautés et offres de Magnolia par e-mail et SMS (désinscription en un clic).</span></label>
    <input name="site" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
    <p class="cons-err" data-cons-err role="alert"></p>
    ${reglesTraiteurHtml(R, c)}
    <button class="btn btn-vert wide" data-send>Recevoir mon devis en quelques minutes</button>
  </form></div></section>
<section class="wrap prose ent-faq"><h2>Vos questions sur votre anniversaire</h2>${FAQ_ANNIV.map(([q, r]) => `<details><summary>${esc(q)}</summary><p>${esc(r)}</p></details>`).join('')}</section>
<section class="cta wrap lp-fin"><h2>Votre plus bel anniversaire commence ici</h2><div class="row"><a class="btn btn-vert" href="#devis-anniversaire">Demander mon devis</a><a class="lnk" href="tel:${esc(tel)}">ou appelez le ${esc(R.telephone || '')}</a></div>${gBadge(c)}</section>
<div class="lpp-barre" data-lpp-barre><a class="btn btn-or" href="#devis-anniversaire">Mon devis</a><a class="btn btn-vert" href="tel:${esc(tel)}" aria-label="Appeler le ${esc(R.telephone || '')}">${icon.phone}<span>Appeler</span></a></div><script>(()=>{const b=document.querySelector('[data-lpp-barre]'),h=document.querySelector('.lp-hero .land-cta'),f=document.querySelector('#devis-anniversaire');if(!b||!h||!('IntersectionObserver'in window)){b&&b.classList.add('on');return}let haut=false,form=false;const maj=()=>b.classList.toggle('on',haut&&!form);new IntersectionObserver(e=>{haut=!e[0].isIntersecting&&e[0].boundingClientRect.top<0;maj()}).observe(h);if(f)new IntersectionObserver(e=>{form=e[0].isIntersecting;maj()}).observe(f)})()</script>`;
  const schema = [{ '@context': 'https://schema.org', '@type': 'Service', name: 'Traiteur pour anniversaire', serviceType: 'Traiteur pour fête d’anniversaire', provider: { '@type': 'Caterer', name: R.nom, telephone: R.telephone }, areaServed: 'Île-de-France' },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ_ANNIV.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) }];
  return layout(c, { title: 'Traiteur anniversaire : buffets, gâteaux, personnel et DJ', description: B.chapo, body, path: '/anniversaire', schema, image: B.photo, bodyClass: 'page-ent page-lp page-lpp page-anniv' });
}

function commander(c) {
  const html = `<ol class="etapes big"><li><b>Faites vos choix</b><span>Consultez la composition de chaque prestation, les prix TTC, les unités et les minimums, puis ajoutez-les à <a href="/ma-selection">votre sélection</a>. Pour les menus à choix, sélectionnez vos plats directement sur la fiche.</span></li>
  <li><b>Précisez votre événement</b><span>Ajustez les quantités, ajoutez le personnel ou les packs traiteur, une note pour chaque prestation, puis la date, le nombre d’invités, la ville et l’horaire de livraison.</span></li>
  <li><b>Relisez, puis validons votre devis</b><span>Vous recevez une référence et un accès à votre espace client. L’équipe vérifie les disponibilités et vous envoie votre devis, que vous signez en ligne. Un acompte valide la réservation, par un lien de paiement sécurisé.</span></li></ol>
  <h2>Questions fréquentes</h2>
  <details><summary>Est-ce une commande ?</summary><p>Non : votre envoi est une demande à étudier. L’équipe vérifie les disponibilités, les détails et le montant avant validation.</p></details>
  <details><summary>Quand payer ?</summary><p>Après validation du devis : pour une commande de moins de 800 € TTC, la totalité est réglée à la signature ; au-delà, un acompte de 50 % réserve la date et le solde est réglé au plus tard 10 jours avant l’événement. Si l’événement a lieu dans moins de 10 jours, la totalité est réglée à la signature. Aucun paiement n’est demandé sur le site.</p></details>
  <details><summary>Puis-je modifier ma sélection ?</summary><p>Oui, à tout moment avant l’envoi ; ensuite l’équipe ajuste le devis avec vous.</p></details>
  <details><summary>Et les allergies ?</summary><p>Indiquez-les dans la note de chaque prestation ou dans votre message ; l’équipe vous répond plat par plat. Voir aussi <a href="/allergenes">l’information allergènes</a>.</p></details>
  <p class="row"><a class="btn btn-vert" href="/boutique">Commencer ma sélection</a></p>`;
  return texte(c, { titre: 'Comment commander', chapo: 'Composez votre réception, nous affinons ensemble.', html, path: '/comment-commander' });
}

function temoignages(c, { retour = '' } = {}) {
  const R = c.reglages;
  /* venu d'un devis (bouton « Voir les centaines d'avis ») : barre fixe « ← Revenir à mon devis » (Jean-Luc 2026-12-16) */
  const ret = retourDevisValide(retour);
  const barreRetour = ret ? `<div class="avis-retour"><a class="btn btn-or" href="${esc(ret)}#avis-devis">← Revenir à mon devis</a></div>` : '';
  const avis = c.avis;
  const bande = bandeLogos(c);
  const PAR = 24;
  const carte = (a, i) => `<figure class="quote" id="avis-${esc(a.id)}"${i >= PAR ? ' hidden' : ''} data-avis-item>${+a.note ? `<p class="stars" aria-label="${+a.note} sur 5">${'★'.repeat(+a.note)}</p>` : ''}${a.titre ? `<h3>${esc(a.titre)}</h3>` : ''}<blockquote>« ${esc(a.texte)} »</blockquote>${a.photo ? `<img class="quote-ph" src="${esc(a.photo)}" alt="" loading="lazy" decoding="async">` : ''}<figcaption>${a.auteur ? `<b class="avis-nom">${esc(a.auteur)}</b>` : ''}${[societeAvis(a), a.lieu, a.evenement, a.date].filter(Boolean).map(esc).join(' · ')}</figcaption></figure>`;
  /* un seul geste pour plier ou déplier la liste (Jean-Luc 2026-12-23) : bouton en haut, et le même sous les avis pour ne pas remonter */
  const plier = (bas = false) => avis.length ? `<button class="btn btn-line avis-plier" type="button" data-avis-plier${bas ? '="bas"' : ''} aria-expanded="true" aria-controls="avis-pli"><span>Replier les avis</span> <i aria-hidden="true">▴</i></button>` : '';
  const html = `<div id="avis-pli"><div class="masonry" data-avis-liste>${avis.map(carte).join('')}</div>${avis.length > PAR ? `<p class="center"><button class="btn btn-line" type="button" data-avis-plus="${PAR}">Voir plus d’avis <small>(${avis.length - PAR})</small></button></p>` : ''}<p class="center">${plier(true)}</p></div>`;
  const form = `<section class="avis-form" id="laisser-un-avis"><h2>Vous avez fêté un moment avec nous ?</h2><p>Racontez-le en quelques mots : votre avis sera publié après relecture par l’équipe.</p>
  <form class="card-form" data-avis novalidate><div class="f2"><label>Prénom et ville<input name="auteur" required maxlength="80" placeholder="Claire, Massy"></label><label>Votre événement<select name="evenement">${(c.reglages.evenements || []).map(e => `<option>${esc(e)}</option>`).join('')}</select></label></div>
  <div class="f2"><label>Votre note<select name="note"><option value="5">★★★★★ Excellent</option><option value="4">★★★★ Très bien</option><option value="3">★★★ Bien</option><option value="2">★★ Moyen</option><option value="1">★ Décevant</option></select></label><label>E-mail (jamais publié)<input type="email" name="email" required autocomplete="email"></label></div>
  <label>Votre avis<textarea name="texte" rows="4" required minlength="20" maxlength="1500"></textarea></label><input name="site" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true"><button class="btn btn-vert">Envoyer mon avis</button></form></section>`;
  const B = bandeauDe(c, 'temoignages');
  /* fond vidéo (Jean-Luc 2026-12-07) : une femme souriante qui donne son avis sur son téléphone ; noir et blanc éclairci, fondus enchaînés,
     même mécanique que les pages d'arrivée (.mer-fond + video[data-mer], public/js/site.js, fondu d'arrivée automatique) ;
     sources data/credits-videos-avis.md. Ne reprend pas la vidéo du bandeau du haut (temoignages-table.mp4). */
  const FA = '/site/v/avis/fond-avis';
  const fond = `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FA}.jpg"><source src="${FA}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FA}.mp4?v=1" type="video/mp4"></video></div>`;
  const body = `${barreRetour}${fond}${bandeau(c, 'temoignages')}${bande}<section class="wrap avis-page" id="avis"><div class="avis-tete"><p class="avis-compte"><b>${avis.length}</b> avis publiés · <a href="${esc(R.avisGoogle?.url || '#')}" target="_blank" rel="noopener">voir aussi nos avis Google</a></p>${plier()}</div><p class="avis-regle small">Avis demandés à nos clients après leur prestation, les plus récents d’abord. ${REGLE_AVIS}</p>${html}${form}</section>`;
  return layout(c, { title: B.titre, description: B.chapo, body, path: '/temoignages', image: B.photo, bodyClass: 'p-avis page-mer' + (ret ? ' avis-depuis-devis' : '') });
}

/* page « Votre avis » ouverte depuis l'e-mail envoyé après la prestation (Jean-Luc, 2026-12-23, server/envoi-avis.js) */
function votreAvis(c, { d, note = 0, question = '', quoi = 'Votre prestation', quand = '', auteur = '', notes = [], repondu = false }) {
  const R = c.reglages, merci = '<h1>Merci pour votre réponse</h1><p class="lead">Nous l’avons bien reçue.</p><p><a class="btn btn-line" href="/">Retour au site</a></p>';
  const form = `<h1>Votre avis</h1><p class="lead">${esc(quoi)} du ${esc(quand)}. ${esc(question)}</p>
  <form class="card-form va-form" data-votre-avis novalidate><fieldset class="va-notes"><legend>Votre note</legend><div class="va-et">${[...notes].map(([n, t]) => `<input type="radio" name="note" value="${n}" id="va-${n}" data-mot="${esc(t)}"${n === note ? ' checked' : ''}><label for="va-${n}" title="${esc(t)}"><span aria-hidden="true">★</span><span class="va-sr">${n} sur 5, ${esc(t)}</span></label>`).join('')}</div><p class="va-mot" data-va-mot aria-live="polite">${esc((notes.find(x => x[0] === note) || [, 'Touchez une étoile'])[1])}</p></fieldset>
  <label>Quelques mots<textarea name="texte" rows="5" maxlength="1500" placeholder="Ce qui vous a plu, ou ce qui n’allait pas"></textarea></label>
  <label>Nom affiché avec votre avis<input name="auteur" maxlength="60" value="${esc(auteur)}"></label>
  <label class="check"><input type="checkbox" name="rappel" value="1"><span>Je souhaite être rappelé(e)</span></label>
  <label class="check"><input type="checkbox" name="sansPublier" value="1"><span>Ne pas publier mon avis sur le site</span></label>
  <p class="va-err" data-va-err role="alert" hidden></p><button class="btn btn-vert">Envoyer mon avis</button>
  <p class="small">${REGLE_AVIS} Une question ? <a href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${esc(R.telephone)}</a></p></form>`;
  return layout(c, { title: 'Votre avis', body: `<section class="wrap va-page">${repondu ? merci : form}</section>`, path: '/votre-avis', bodyClass: 'p-votre-avis', conseil: false }).replace('<head>', '<head><meta name="robots" content="noindex">');
}
/* information due aux lecteurs : comment les avis sont recueillis et triés (code de la consommation) */
const REGLE_AVIS = 'Les avis de 4 et 5 étoiles sont publiés automatiquement. Quand un client signale un problème, nous l’appelons d’abord, puis son avis est publié. Le bon de réduction envoyé après chaque prestation est offert à tous, avec ou sans avis.';

function contact(c) {
  const R = c.reglages;
  const html = `<div class="cols2"><div><h2>Parlons de votre événement</h2><p><a class="big-tel" href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${esc(R.telephone)}</a></p><p><a href="mailto:${esc(R.email)}">${esc(R.email)}</a></p><p>${esc(R.adresse)}</p><p class="small">${esc(R.horaires)}</p></div>
  <form class="card-form" data-contact novalidate><div class="f2"><label>Prénom<input name="prenom" required autocomplete="given-name" data-nom2></label><label>Nom<input name="nomFamille" required autocomplete="family-name" data-nom2></label></div><input type="hidden" name="nom"><div class="f2"><label>E-mail<input type="email" name="email" required autocomplete="email"></label><label>Téléphone<input type="tel" name="tel" autocomplete="tel"></label></div>
  <label>Sujet<select name="sujet"><option>Demande d’information</option><option>Devis sur mesure</option><option>Un devis en cours</option><option>Partenariat / lieu</option><option>Autre</option></select></label>
  <label>Message<textarea name="message" rows="5" required></textarea></label><label class="check"><input type="checkbox" name="offres" value="1"><span>J’accepte de recevoir les nouveautés et offres de Magnolia par e-mail et SMS (désinscription en un clic).</span></label><button class="btn btn-vert">Envoyer</button></form></div>`;
  return texte(c, { titre: 'Contact', chapo: 'Une question, un devis sur mesure ? Nous vous répondons vite.', html, path: '/contact' });
}

function legal(c, url, fallbackTitre) {
  const pg = c.pages[url] || {};
  /* remarketing (Back-office > CRM > Remarketing) : information obligatoire sur les sélections gardées et les relances */
  const rmk = url === '/confidentialite' ? `<h2>Sélections non envoyées et rappels</h2><p>Quand vous préparez une sélection et écrivez votre e-mail ou votre téléphone, nous gardons cette sélection (prestations, date, nombre d’invités, coordonnées) pour pouvoir vous la renvoyer si vous n’avez pas eu le temps d’envoyer votre demande. Nous pouvons alors vous envoyer quelques rappels par e-mail, parfois avec une offre ; les rappels par SMS ne partent que si vous avez coché la case des offres. Chaque message contient un lien pour ne plus rien recevoir, et un SMS peut être arrêté en répondant STOP. Ces sélections sont effacées au plus tard 90 jours après, et ne sont jamais transmises à un tiers.</p>` : '';
  return texte(c, { titre: pg.titre || fallbackTitre, html: (textToHtml(url === '/cgv' ? remplirCgv(pg.texte, c.reglages) : pg.texte) || '<p>Page en cours de rédaction.</p>') + rmk, path: url });
}

function erreur(c, code = 404) {
  const body = `<section class="wrap page-h">${crumbs([['Page introuvable']])}<h1>Cette page n’existe pas</h1><p class="lead">Le lien est peut-être ancien : tout le catalogue est dans la boutique.</p><p class="row"><a class="btn btn-vert" href="/boutique">Voir la boutique</a><a class="lnk" href="/contact">Nous écrire</a></p></section>`;
  return layout(c, { title: code === 404 ? 'Page introuvable' : 'Erreur', body });
}

/* ---------- espace client, devis et factures (pages privées, non indexées) ---------- */
/* Espace client (Jean-Luc 2026-11-30) : connexion e-mail + mot de passe, onglets Demandes / Devis / Factures / Mes informations */
/* fond vidéo de Mon espace (Jean-Luc 2026-12-08) : fête d'anniversaire façon cocktail, des gens qui rient et soufflent les bougies ;
   noir et blanc éclairci, fondus enchaînés, boucle sans saut ; mécanique .mer-fond + video[data-mer] (public/js/site.js) ;
   sources data/credits-videos-espace.md. Classe body page-anniv : cadres sur fond blanc (fin de site.css). */
const FE = '/site/v/espace/fond-anniv';
const ESP_FOND = `<div class="mer-fond" aria-hidden="true"><video data-mer muted loop playsinline preload="none" poster="${FE}.jpg"><source src="${FE}-tel.mp4?v=1" type="video/mp4" media="(max-width: 700px)"><source src="${FE}.mp4?v=1" type="video/mp4"></video></div>`;
function espaceAuth(c, { titre, lead, inner, title }) {
  const body = `${ESP_FOND}<section class="esp-auth"><div class="esp-auth-photo"><div><p class="eyebrow light">Mon espace Magnolia</p><p class="esp-auth-slogan">Vos demandes, vos devis et vos factures, au même endroit.</p></div></div>
  <div class="esp-auth-form"><h1>${titre}</h1><p class="lead">${lead}</p>${inner}</div></section>`;
  return layout(c, { title: title || 'Mon espace', body, path: '/espace-client', bodyClass: 'p-espace page-mer page-anniv' });
}
function espaceConnexion(c, msg = '', { oubli = false } = {}) {
  const inner = `${msg ? `<p class="alert">${esc(msg)}</p>` : ''}
  <form class="card-form esp-form" data-connexion novalidate${oubli ? ' hidden' : ''}><label>Votre adresse e-mail<input type="email" name="email" required autocomplete="username"></label>
  <label>Votre mot de passe<span class="esp-mdp"><input type="password" name="password" required autocomplete="current-password"><button type="button" class="esp-voir" data-voir aria-label="Afficher le mot de passe">Afficher</button></span></label>
  <button class="btn btn-vert wide">Me connecter</button><p class="small esp-msg" data-msg role="status"></p>
  <button type="button" class="lnk" data-bascule>Première connexion ou mot de passe oublié ?</button></form>
  <form class="card-form esp-form" data-lien novalidate${oubli ? '' : ' hidden'}><p class="esp-etape"><b>Première connexion ou mot de passe oublié</b><br>Indiquez l’e-mail utilisé pour votre demande ou votre devis : nous vous envoyons un lien pour choisir votre mot de passe.</p>
  <label>Votre adresse e-mail<input type="email" name="email" required autocomplete="email"></label><button class="btn btn-vert wide">Recevoir le lien par e-mail</button><p class="small esp-msg" data-lien-msg role="status"></p>
  <button type="button" class="lnk" data-bascule>← J’ai déjà un mot de passe</button></form>
  <p class="small esp-pied">Pas encore de demande ? <a href="/boutique">Composez votre sélection</a> : votre espace s’ouvre avec votre première demande.</p>`;
  return espaceAuth(c, { titre: 'Mon espace client', lead: 'Connectez-vous avec votre e-mail et votre mot de passe.', inner });
}
function espaceMotDePasse(c, { token, client, deja }) {
  const inner = `<form class="card-form esp-form" data-mdp="${esc(token)}" novalidate><label>Adresse e-mail<input type="email" value="${esc(client.email || '')}" autocomplete="username" readonly></label>
  <label>${deja ? 'Nouveau mot de passe' : 'Choisissez un mot de passe'}<span class="esp-mdp"><input type="password" name="password" required minlength="8" autocomplete="new-password"><button type="button" class="esp-voir" data-voir aria-label="Afficher le mot de passe">Afficher</button></span><small>8 caractères minimum</small></label>
  <label>Confirmez le mot de passe<input type="password" name="password2" required minlength="8" autocomplete="new-password"></label>
  <button class="btn btn-vert wide">Enregistrer et ouvrir mon espace</button><p class="small esp-msg" data-msg role="status"></p></form>`;
  return espaceAuth(c, { titre: `Bonjour ${esc(client.prenom || prenomDe(client.nom))}`, lead: deja ? 'Choisissez votre nouveau mot de passe.' : 'Créez votre mot de passe : il vous servira à chaque connexion.', inner, title: 'Mot de passe' });
}

const STATUTS = { demande: 'Demande reçue', devis_envoye: 'Devis envoyé', relance: 'Devis envoyé', discussion: 'Devis envoyé', accord: 'Devis accepté', reserve: 'Réservé', refuse: 'Clôturé', termine: 'Événement passé' };
function espace(c, { client, demandes, devis, factures, onglet = '', aMotDePasse = true }) {
  const R = c.reglages, today = new Date().toISOString().slice(0, 10);
  const expire = d => d.statut === 'envoye' && d.validiteJusquau && d.validiteJusquau < today;
  const etatDevis = d => expire(d) ? ['refuse', 'Expiré'] : ({ envoye: ['envoye', 'À signer'], accepte: ['accepte', 'Signé'], refuse: ['refuse', 'Refusé'] }[d.statut] || ['', '']);
  const etatFac = f => { const e = FAC.etat(f); return f.type === 'avoir' ? ['accepte', 'Avoir', e] : f.annuleeParAvoir || f.annulation ? ['refuse', 'Annulée', e] : e.payee ? ['accepte', 'Réglée', e] : e.regleCents ? ['envoye', 'Acompte reçu', e] : ['envoye', 'À régler', e]; };
  const aSigner = devis.filter(d => d.statut === 'envoye' && !expire(d));
  const aRegler = factures.filter(f => { const [, l] = etatFac(f); return l === 'À régler' || l === 'Acompte reçu'; });
  const actif = onglet || (aSigner.length ? 'devis' : demandes.length ? 'demandes' : devis.length ? 'devis' : factures.length ? 'factures' : 'demandes');
  const titreEv = ev => [ev?.type, ev?.date ? dateFr(ev.date) : ''].filter(Boolean).join(' · ');
  const resume = [aSigner.length ? `<b>${aSigner.length}</b> devis à signer` : '', aRegler.length ? `<b>${aRegler.length}</b> facture${aRegler.length > 1 ? 's' : ''} à régler` : ''].filter(Boolean).join(' · ');
  const vide = (txt, lien) => `<div class="esp-vide"><p>${txt}</p>${lien || ''}</div>`;
  const payer = /^https:\/\//.test(R.paiement?.lien || '');
  /* Prénom et Nom sur deux lignes (Jean-Luc, 2026-12-08) : cases de la fiche si elles existent, sinon découpe du « Prénom NOM » */
  const prenomCl = String(client.prenom || prenomDe(client.nom) || '').trim();
  const nomCl = String(client.nomFamille || (String(client.nom || '').trim().startsWith(prenomCl) ? String(client.nom || '').trim().slice(prenomCl.length) : '')).trim().toLocaleUpperCase('fr-FR');

  const cDemandes = demandes.length ? demandes.map(d => {
    const dv = devis.filter(x => x.demandeId === d.id), ev = d.evenement || {};
    return `<article class="esp-carte"><header><div><p class="eyebrow">${esc(titreEv(ev) || 'Demande')}</p><h3>${ev.invites ? `${esc(ev.invites)} invité${+ev.invites > 1 ? 's' : ''}` : 'Votre demande'}${ev.ville ? ' · ' + esc(ev.ville) : ''}</h3></div><span class="pill p-${esc(d.statut)}">${esc(d.annulee ? 'Annulé' : d.cloture ? 'Clôturé' : STATUTS[d.statut] || d.statut || '')}</span></header>
    <p class="small">Référence ${esc(d.ref || '')} · envoyée le ${esc(dateFr(d.createdAt))}</p>
    ${(d.lignes || []).length ? `<details class="esp-det"><summary>${d.lignes.length} prestation${d.lignes.length > 1 ? 's' : ''} demandée${d.lignes.length > 1 ? 's' : ''}${d.totalEstimeCents ? ` · estimation ${esc(euros(d.totalEstimeCents))} TTC` : ''}</summary><ul class="lignes">${d.lignes.map(l => `<li><span>${titreHtml(l.titre)}${l.resume ? `<small>${esc(l.resume)}</small>` : ''}</span><b>${esc(qteUnite(l.qte, l.unite))}</b></li>`).join('')}</ul></details>` : ''}
    ${dv.length ? `<div class="esp-liens">${dv.map(x => { const [k, l] = etatDevis(x); return `<a class="esp-lien" href="/devis/${esc(x.token)}"><span>Devis ${esc(x.numero)} · <b>${esc(euros(x._ttc))}</b></span><span class="pill p-${k}">${l}</span></a>`; }).join('')}</div>` : `<p class="small esp-attente">Votre conseiller prépare votre devis : vous le recevrez par e-mail et il apparaîtra ici.</p>`}
    </article>`;
  }).join('') : vide('Vous n’avez pas encore fait de demande sur le site.', '<a class="btn btn-vert" href="/boutique">Composer mon événement</a>');

  const cDevis = devis.length ? devis.map(d => {
    const [k, l] = etatDevis(d), ev = d.evenement || {}, dem = demandes.find(x => x.id === d.demandeId);
    const evt = titreEv({ type: ev.type || dem?.evenement?.type, date: ev.date || dem?.evenement?.date });
    const ac = regleAcompte(d._ttc, d, R.tarifs);
    const regle = factures.some(f => f.devisId === d.id && FAC.etat(f).regleCents);
    const btn = k === 'envoye' ? `<a class="btn btn-or" href="/devis/${esc(d.token)}#bon">Voir et signer</a>`
      : d.statut === 'accepte' && !regle && (payer || R.paiement?.iban || d.paiementDemande) ? `<a class="btn btn-or" href="/devis/${esc(d.token)}#bon">${ac.total ? 'Régler ma commande' : 'Régler l’acompte'}</a><a class="btn btn-line" href="/devis/${esc(d.token)}">Voir le devis</a>`
      : `<a class="btn btn-line" href="/devis/${esc(d.token)}">Voir le devis</a>`;
    return `<article class="esp-carte"><header><div><p class="eyebrow">Devis ${esc(d.numero)}${evt ? ' · ' + esc(evt) : ''}</p><h3>${esc(d.titre || (ev.type || dem?.evenement?.type ? 'Votre ' + String(ev.type || dem.evenement.type).toLowerCase() : 'Votre événement'))}</h3></div><span class="pill p-${k}">${l}</span></header>
    <div class="esp-montant"><b>${esc(euros(d._ttc))}</b> <span>TTC</span></div>
    <p class="small">Émis le ${esc(dateFr(d.envoyeLe || d.createdAt))}${k === 'envoye' && d.validiteJusquau ? ` · valable jusqu’au ${esc(dateFr(d.validiteJusquau))}` : ''}${d.statut === 'accepte' && d.signature?.at ? ` · signé le ${esc(dateFr(d.signature.at))}` : ''}${d.statut === 'accepte' ? (regle ? ' · règlement reçu ✓' : ` · ${ac.total ? 'règlement' : 'acompte'} attendu : ${esc(euros(ac.cents))}`) : ''}</p>
    <div class="row esp-btns">${btn}</div></article>`;
  }).join('') : vide('Aucun devis pour le moment. Dès que votre conseiller vous envoie un devis, il apparaît ici.');

  const cFactures = factures.length ? factures.map(f => {
    const [k, l, e] = etatFac(f), avoir = f.type === 'avoir';
    return `<article class="esp-carte"><header><div><p class="eyebrow">${avoir ? 'Avoir' : 'Facture'} ${esc(f.numero || '')}${f.devisNumero ? ' · devis ' + esc(f.devisNumero) : ''}</p><h3>${esc(f.objet || (avoir ? 'Avoir' : 'Facture'))}</h3></div><span class="pill p-${k}">${l}</span></header>
    <div class="esp-montant"><b>${avoir ? '− ' : ''}${esc(euros(avoir ? e.ttcCents - (f.dejaRegleCents || 0) : e.dueCents))}</b> <span>TTC</span></div>
    <p class="small">Du ${esc(dateFr(f.date))}${!avoir && !f.annuleeParAvoir && e.regleCents && e.resteCents ? ` · déjà réglé ${esc(euros(e.regleCents))} · <b>reste ${esc(euros(e.resteCents))}</b>` : ''}</p>
    <div class="row esp-btns">${!avoir && !f.annuleeParAvoir && e.resteCents && payer ? `<a class="btn btn-or" href="${esc(PC.lien({ base: R.paiement.lien, type: 'facture', token: f.token, ref: f.numero, email: f.client?.email }))}" rel="noopener">Régler ${esc(euros(e.resteCents))} par carte</a>` : ''}<a class="btn btn-line" href="/facture/${esc(f.token)}">Voir ${avoir ? 'l’avoir' : 'la facture'}</a><a class="lnk" href="/facture/${esc(f.token)}/pdf" download="${esc(nomFichier(f))}">⬇ Télécharger le PDF</a></div></article>`;
  }).join('') : vide('Aucune facture pour le moment.');

  const adrCl = [client.adresse, [client.cp, client.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const champ = (lab, name, val, extra = '') => `<label>${lab}<input name="${name}" value="${esc(val || '')}"${extra}></label>`;
  const cInfos = `<div class="esp-infos"><article class="esp-carte" data-coord><div class="esp-coord-h"><h3>Mes coordonnées</h3><button type="button" class="btn btn-or esp-modif" data-coord-ouvrir>✏ Modifier mes coordonnées</button></div>
    <div data-coord-vue><dl class="esp-dl"><div><dt>Prénom</dt><dd>${esc(prenomCl)}</dd></div><div><dt>Nom</dt><dd>${esc(nomCl)}</dd></div>${client.societe ? `<div><dt>Société</dt><dd>${esc(client.societe)}</dd></div>` : ''}<div><dt>E-mail</dt><dd>${esc(client.email || '')}</dd></div>${client.tel ? `<div><dt>Téléphone</dt><dd>${esc(client.tel)}</dd></div>` : ''}${adrCl ? `<div><dt>Adresse</dt><dd>${esc(adrCl)}</dd></div>` : ''}</dl>
    <p class="small">Une question ? Écrivez-nous à <a href="mailto:${esc(R.email || '')}">${esc(R.email || '')}</a> ou appelez le ${esc(R.telephone || '')}.</p></div>
    <form class="card-form esp-form" data-coord-form novalidate hidden><div class="f2">${champ('Prénom', 'prenom', prenomCl, ' required maxlength="60" autocomplete="given-name"')}${champ('Nom', 'nomFamille', nomCl, ' required maxlength="60" autocomplete="family-name"')}</div>
    ${champ('Société <small>(facultatif)</small>', 'societe', client.societe, ' maxlength="120" autocomplete="organization"')}${champ('Téléphone', 'tel', client.tel, ' type="tel" maxlength="30" autocomplete="tel"')}
    ${champ('Adresse <small>(facultatif)</small>', 'adresse', client.adresse, ' maxlength="200" autocomplete="street-address"')}<div class="f2">${champ('Code postal', 'cp', client.cp, ' maxlength="10" inputmode="numeric" autocomplete="postal-code"')}${champ('Ville', 'ville', client.ville, ' maxlength="80" autocomplete="address-level2"')}</div>
    <label>E-mail<input type="email" value="${esc(client.email || '')}" readonly><small>C’est votre identifiant de connexion : pour le changer, écrivez-nous à ${esc(R.email || '')}.</small></label>
    <div class="row"><button class="btn btn-vert">Enregistrer</button><button type="button" class="lnk" data-coord-annuler>Annuler</button></div><p class="small esp-msg" data-msg role="status"></p></form></article>
    <article class="esp-carte"><h3>${aMotDePasse ? 'Changer mon mot de passe' : 'Créer mon mot de passe'}</h3>${aMotDePasse ? '' : '<p class="small">Créez-le maintenant : vous pourrez ensuite vous connecter avec votre e-mail et ce mot de passe.</p>'}
    <form class="card-form esp-form" data-mdp="" novalidate><label>${aMotDePasse ? 'Nouveau mot de passe' : 'Mot de passe'}<span class="esp-mdp"><input type="password" name="password" required minlength="8" autocomplete="new-password"><button type="button" class="esp-voir" data-voir aria-label="Afficher le mot de passe">Afficher</button></span><small>8 caractères minimum</small></label><label>Confirmez<input type="password" name="password2" required minlength="8" autocomplete="new-password"></label><button class="btn btn-vert">Enregistrer</button><p class="small esp-msg" data-msg role="status"></p></form></article></div>`;

  const tabs = [['demandes', 'Mes demandes', demandes.length], ['devis', 'Mes devis', devis.length], ['factures', 'Mes factures', factures.length], ['infos', 'Mes informations', null]];
  const body = `${ESP_FOND}<section class="esp-hero"><div class="wrap"><div><p class="eyebrow light">Mon espace Magnolia</p><h1>Bonjour ${esc(prenomCl)}</h1><p class="esp-resume">${resume || 'Retrouvez ici vos demandes, vos devis et vos factures.'}</p></div>
  <div class="esp-hero-act"><a class="btn btn-or" href="/boutique">Nouvel événement</a><form method="post" action="/espace-client/deconnexion"><button class="lnk esp-deco">Me déconnecter</button></form></div></div></section>
  ${aMotDePasse ? '' : `<div class="wrap"><p class="esp-bandeau-mdp">🔒 Pour vous reconnecter facilement, <a href="?o=infos" data-onglet-lien="infos">créez votre mot de passe</a>.</p></div>`}
  <section class="wrap esp" data-espace>
  <nav class="esp-tabs" role="tablist">${tabs.map(([k, l, n]) => `<a href="?o=${k}" role="tab" data-onglet="${k}" aria-selected="${k === actif}" class="${k === actif ? 'on' : ''}">${l}${n !== null ? ` <span>${n}</span>` : ''}</a>`).join('')}</nav>
  ${[['demandes', cDemandes], ['devis', cDevis], ['factures', cFactures], ['infos', cInfos]].map(([k, h]) => `<div class="esp-panel" role="tabpanel" data-panel="${k}"${k === actif ? '' : ' hidden'}>${h}</div>`).join('')}
  <p class="small esp-aide">Une question ? Appelez-nous au <a href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">${esc(R.telephone || '')}</a> ou écrivez à <a href="mailto:${esc(R.email || '')}">${esc(R.email || '')}</a>.</p>
  </section>`;
  return layout(c, { title: 'Mon espace', body, path: '/espace-client', bodyClass: 'p-espace page-mer page-anniv' });
}

/* c : catalogue, seulement pour les devis → détail des cocktails et buffets sous leur ligne (Jean-Luc, 2026-12-18) ; factures sans */
/* choix : 'client' (cases à cocher actives), 'apercu' (grisées), 'lecture' (devis signé : la liste des choix) — server/choix-client.js */
function devisLignesHtml(d, c = null, { choix = '' } = {}) {
  const RG = require('./regimes'), compo = l => c && l.produit ? require('./devis-compo').html(c.bySlug?.get(l.produit), l) : c && l.descriptif ? require('./devis-compo').htmlTexte(l.descriptif) : '';
  const CF = require('./choix-client'), fs = c && choix ? CF.formules(d, c.bySlug) : [], fParI = new Map(fs.map(f => [f.i, f]));
  const blocChoix = i => fParI.has(i) ? (h => h ? `<tr class="fc-tr"><td colspan="4">${h}</td></tr>` : '')(CF.blocHtml(fParI.get(i), choix)) : '';
  return `${fs.length ? (choix === 'lecture' ? '' : CF.bandeauHtml(fs)) : require('./formule-choix').bandeauHtml(d)}<table class="tab"><thead><tr><th>Désignation</th><th class="n">Qté</th><th class="n">PU TTC</th><th class="n">Total TTC</th></tr></thead><tbody>
  ${(d.lignes || []).map((l, i) => l.type === 'titre' && l.note ? (String(l.designation || '').trim() ? `<tr class="obs"><td colspan="4"><span>💬 Observation</span>${esc(String(l.designation).trim()).replace(/\n/g, '<br>')}</td></tr>` : '') : l.type === 'titre' ? `<tr class="t"><td colspan="4">${esc(l.designation)}</td></tr>` : `<tr><td>${titreHtml(l.designation)}${l.detail ? `<small>${esc(l.detail)}</small>` : ''}${RG.html(l)}${(l.offert || +l.remisePct >= 100) && !l.promo ? '<small class="rem">🎁 Offert</small>' : l.remisePct && l.puBaseCents > l.puCents ? `<small class="rem">${l.promo ? `🎁 Offre promo −${esc(String(l.remisePct).replace('.', ','))} %` : `Remise ${esc(String(l.remisePct).replace('.', ','))} %`}</small>` : l.promo && l.puCents < 0 ? '<small class="rem">🎁 Offre promo</small>' : ''}</td><td class="n">${esc(qteUnite(l.qte, l.unite))}</td><td class="n">${l.remisePct && l.puBaseCents > l.puCents ? `<s>${esc(euros(l.puBaseCents))}</s><br>` : ''}${(l.offert || +l.remisePct >= 100) && !l.promo && !(+l.puCents) ? 'Offert' : esc(euros(l.puCents))}</td><td class="n">${(l.offert || +l.remisePct >= 100) && !l.promo && !(+l.puCents) ? 'Offert' : esc(euros(Math.round(l.puCents * l.qte)))}</td></tr>${(h => h ? `<tr class="compo"><td colspan="4">${h}</td></tr>` : '')(fParI.has(i) && choix !== 'lecture' ? compo(l).replace('<details class="dv-compo" open>', '<details class="dv-compo">') : compo(l))}${blocChoix(i)}`).join('')}
  </tbody></table>${(d.lignes || []).some(l => l.promo || l.offreTraiteur) ? '<p class="dv-cumul">🎁 Offres non cumulables avec d’autres promotions : une seule offre s’applique par commande.</p>' : ''}`;
}
function totauxHtml(t) {
  return `<dl class="totaux">${t.remiseCents ? `<div><dt>Sous-total</dt><dd>${euros(t.brutCents)}</dd></div><div><dt>Remise${t.remisePct ? ' ' + String(t.remisePct).replace('.', ',') + ' %' : ''}${t.remiseMotif ? ` <small>(${esc(t.remiseMotif)})</small>` : ''}</dt><dd>− ${euros(t.remiseCents)}</dd></div>` : ''}
  ${Object.entries(t.tva).filter(([, v]) => v).map(([taux, v]) => `<div class="sm"><dt>dont TVA ${String(taux).replace(".", ",")} %</dt><dd>${euros(v)}</dd></div>`).join('')}
  <div class="sm"><dt>Total HT</dt><dd>${euros(t.htCents)}</dd></div><div class="tot"><dt>Total TTC</dt><dd>${euros(t.ttcCents)}</dd></div></dl>`;
}

/* identité de l'entreprise (Back-office > Mon entreprise) : logo, mentions légales, CGV */
function entrepriseInfos(R) {
  const E = R.entreprise || {};
  const nom = E.raisonSociale || 'Magnolia Traiteur';
  const mentions = [nom + (E.forme ? ' ' + E.forme : '') + (E.capital ? ' au capital de ' + E.capital : ''), E.siret ? 'SIRET ' + E.siret : E.siren ? 'SIREN ' + E.siren : '', E.rcs && (E.siren || E.siret) ? 'RCS ' + E.rcs + ' ' + (E.siren || String(E.siret).replace(/\s/g, '').slice(0, 9)) : '', E.ape ? 'APE ' + E.ape : '', E.tva ? 'TVA ' + E.tva : '', E.assurance ? 'Assurance RC pro : ' + E.assurance : ''].filter(Boolean).join(' · ');
  const identite = [nom + (E.forme ? ', ' + E.forme : '') + (E.capital ? ' au capital de ' + E.capital : '') + ', ' + (R.adresse || '') + '.', E.siren || E.siret ? `SIREN ${E.siren || String(E.siret).replace(/\s/g, '').slice(0, 9)}${E.siret ? ', SIRET ' + E.siret : ''}${E.rcs ? ', RCS ' + E.rcs : ''}.` : '', E.ape ? `Code APE ${E.ape}.` : '', E.tva ? `TVA intracommunautaire ${E.tva}.` : '', R.telephone ? `Téléphone : ${R.telephone}.` : '', R.email ? `E-mail : ${R.email}.` : '', E.assurance ? `Assurance responsabilité civile professionnelle : ${E.assurance}.` : ''].filter(Boolean).join(' ');
  const logo = E.logo ? `<img class="doc-logo" src="${esc(E.logo)}" alt="${esc(nom)}">` : `${MONO}<p class="brand-txt">Magnolia<small>${esc(R.sousNom || '')}</small></p>`;
  return { nom, mentions, identite, logo, mediateur: E.mediateur || '', tribunal: E.tribunal || 'tribunal de commerce d’Évry' };
}
/* les CGV (Back-office > Outils) peuvent utiliser {{identite}}, {{mediateur}}, {{tribunal}} : remplis depuis Mon entreprise */
function remplirCgv(texte, R) {
  const I = entrepriseInfos(R);
  return String(texte || '').replace(/\{\{identite\}\}/g, I.identite).replace(/\{\{tribunal\}\}/g, I.tribunal)
    .replace(/\{\{mediateur\}\}/g, I.mediateur ? `le médiateur ${I.mediateur}` : 'un médiateur de la consommation, dont les coordonnées lui sont communiquées sur simple demande,');
}

/* Lieux à privatiser présents dans un devis (Jean-Luc, 2026-11-24) : ligne venue du site (produit « lieu-<slug> »),
   ligne du back-office qui porte le nom d'un lieu, ou lieu de l'événement = nom d'un lieu. Chacun est montré en 3 photos. */
const normLieu = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function lieuxDuDevis(c, d) {
  const tous = c.lieux || [], vus = new Map();
  const ajoute = l => { if (l && !vus.has(l.slug)) vus.set(l.slug, l); };
  for (const ln of d.lignes || []) {
    if (ln.type === 'titre') continue;
    const m = /^lieu-(.+)$/.exec(String(ln.produit || ''));
    if (m) { ajoute(tous.find(l => l.slug === m[1])); continue; }
    const t = ' ' + normLieu(ln.designation) + ' ';
    ajoute(tous.find(l => normLieu(l.nom).length >= 6 && t.includes(' ' + normLieu(l.nom) + ' ')));
  }
  const ev = d.separe === 'traiteur' ? '' : normLieu(d.evenement?.lieu); /* devis traiteur séparé : le lieu a son propre devis */
  if (ev) ajoute(tous.find(l => normLieu(l.nom).length >= 6 && (' ' + ev + ' ').includes(' ' + normLieu(l.nom) + ' ')));
  return [...vus.values()];
}
/* adresse complète de livraison à demander à la signature (Jean-Luc, 2026-12-23) : on ne l'a pas, et ce n'est pas dans un de nos lieux
   (devis traiteur séparé d'un lieu compris) */
function adresseADemander(c, d) {
  const e = d?.evenement || {};
  if (d?.commandeDirecte || (e.adresse && /^\d{5}$/.test(e.cp || '') && e.ville)) return false;
  return !lieuxDuDevis(c, { ...d, separe: '' }).length;
}
function devisLieuxHtml(c, d) {
  const L = lieuxDuDevis(c, d);
  if (!L.length) return '';
  const carte = l => {
    const ph = [...new Set((l.photos || []).filter(Boolean))].slice(0, 3);
    const infos = [l.type, l.ville].filter(Boolean).map(esc).join(' · ');
    return `<article class="dl-lieu">
    <div class="dl-mos dl-n${ph.length}">${ph.map((s, i) => `<figure class="dl-ph${i ? '' : ' dl-g'}"><img src="${esc(s)}" alt="${esc(l.nom)}${i ? ` · photo ${i + 1}` : ''}"${i ? ' loading="lazy"' : ''}>${i ? '' : `<figcaption><span>${infos || 'Lieu de réception'}</span><b>${esc(l.nom)}</b></figcaption>`}</figure>`).join('')}</div>
    <div class="dl-txt">${ph.length ? '' : `<p class="eyebrow">${infos || 'Lieu de réception'}</p><h3>${esc(l.nom)}</h3>`}
    ${(l.capacite || (l.equipements || []).length) ? `<ul class="dl-atouts">${l.capacite ? `<li><b>Jusqu’à ${esc(l.capacite)}</b> personnes</li>` : ''}${(l.equipements || []).slice(0, 4).map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    ${l.description ? `<p>${esc(trunc(l.description, 330))}</p>` : ''}
    ${l.slug && l.statut !== 'masque' ? `<p class="noprint"><a class="lnk" href="/lieux/${esc(l.slug)}" target="_blank" rel="noopener">Découvrir le lieu en photos ${icon.arrow}</a></p>` : ''}</div></article>`;
  };
  return `<section class="dl-lieux" aria-label="Votre lieu de réception"><p class="eyebrow">${L.length > 1 ? 'Vos lieux de réception' : 'Votre lieu de réception'}</p>${L.map(carte).join('')}</section>`;
}

/* « diapo » de photos sous le devis (Jean-Luc, 2026-12-02) : une grande photo + deux petites, juste après les totaux */
function devisPhotosHtml(c, d) {
  const L = DPH.photosDuDevis(c, d);
  if (!L.length) return '';
  const g = DPH.legende(d);
  return `<section class="dp" aria-label="${esc(g.sur + ' ' + g.titre.toLowerCase())}"><div class="dp-slide dp-n${L.length}">${L.map((x, i) => i ? `<figure class="dp-ph"><img src="${esc(x.src)}" alt="${esc(x.titre || 'Magnolia Traiteur')}" loading="lazy" decoding="async">${x.titre ? `<figcaption>${esc(x.titre)}</figcaption>` : ''}</figure>`
    : `<figure class="dp-ph dp-g"><img src="${esc(x.src)}" alt="${esc(x.titre || g.titre)}" decoding="async"><figcaption><span>${esc(g.sur)}</span><b>${esc(g.titre)}</b><i>${x.titre ? esc(x.titre) + ' · ' : ''}Magnolia Traiteur</i></figcaption></figure>`).join('')}</div></section>`;
}

/* Avis clients juste avant la signature (Jean-Luc 2026-12-16) : « le gage de notre sérieux, on ne le voit pas assez ».
   Gros bouton vers /temoignages?retour=<adresse du devis> : la page des avis montre alors « ← Revenir à mon devis » (retourDevisValide).
   Chiffres justes (PR #449) : note Google 4,9 seule ; les « plus de 650 » avis sont ceux du site, jamais présentés comme Google. */
function devisAvisHtml(c, retour) {
  const G = c.reglages.avisGoogle || {}, nb = nbAvisSite(c);
  const vedettes = (c.avis || []).filter(a => a.statut === 'vedette' && String(a.texte || '').length >= 60).slice(0, 2);
  const href = '/temoignages?retour=' + encodeURIComponent(retour);
  return `<section class="dv-avis noprint" id="avis-devis"><div class="dv-avis-h">
    <div class="dv-avis-note" aria-label="Note Google ${esc(G.note || '4,9')} sur 5"><b>${esc(G.note || '4,9')}</b><span><i aria-hidden="true">★★★★★</i><small>Note Google</small></span></div>
    <div><p class="eyebrow">Avant de signer</p><h2>${esc(nb.replace(/^p/, 'P'))} avis de nos clients</h2><p>Mariages, anniversaires, réceptions d’entreprise : ils nous ont confié leur événement et le racontent.</p></div></div>
    ${vedettes.length ? `<div class="dv-avis-l">${vedettes.map(a => `<figure>${+a.note ? `<p class="stars" aria-label="${+a.note} sur 5">${'★'.repeat(+a.note)}</p>` : ''}<blockquote>« ${esc(trunc(a.texte, 170))} »</blockquote><figcaption>${esc(signatureAvis(a))}</figcaption></figure>`).join('')}</div>` : ''}
    <p class="dv-avis-go"><a class="btn btn-or dv-avis-btn" href="${esc(href)}">⭐ Voir les centaines d’avis de nos clients</a><small>Un bouton vous ramène ensuite à votre devis.</small></p></section>`;
}
/* bloc avis à la fin des e-mails « votre demande est bien reçue » (Jean-Luc 2026-12-17 : « même s'ils reçoivent un seul mail,
   ils sont rassurés sur le fait qu'on est professionnel »). Note Google 4,9 seule ; les « plus de 650 » avis sont ceux du SITE (PR #449). */
function avisMailHtml(c, site = '') {
  const G = c.reglages?.avisGoogle || {}, nb = nbAvisSite(c).replace(/^p/, 'P');
  const v = (c.avis || []).filter(a => a.statut === 'vedette' && String(a.texte || '').length >= 60).slice(0, 2);
  const q = a => `<tr><td style="padding:10px 0 0;font:italic 14px/1.5 Georgia,'Times New Roman',serif;color:#33413a">« ${esc(trunc(String(a.texte).replace(/\s*\n+\s*/g, ' '), 150))} »<br><span style="font:600 12px/1.6 Arial,Helvetica,sans-serif;color:#8a6d3b;font-style:normal">★★★★★ ${esc(signatureAvis(a) || 'Client Magnolia')}</span></td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 10px;background:#f6f1e6;border:1px solid #e6dcc6;border-radius:10px"><tr><td style="padding:18px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="78" valign="middle" style="font:700 34px/1 Georgia,'Times New Roman',serif;color:#1d3b2f">${esc(G.note || '4,9')}</td><td valign="middle" style="font:13px/1.4 Arial,Helvetica,sans-serif;color:#5d6661"><span style="color:#d4a017;font-size:17px;letter-spacing:1px">★★★★★</span><br>Note Google</td></tr></table>
<p style="margin:12px 0 4px;font:700 17px/1.35 Georgia,'Times New Roman',serif;color:#1d3b2f">${esc(nb)} avis de nos clients</p>
<p style="margin:0;font:14px/1.5 Arial,Helvetica,sans-serif;color:#33413a">Mariages, anniversaires, réceptions d’entreprise : ils nous ont confié leur événement et le racontent. Vous êtes entre de bonnes mains.</p>
${v.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${v.map(q).join('')}</table>` : ''}
<p style="margin:16px 0 0"><a href="${esc(site)}/temoignages" style="background:#b08a4f;color:#fff;padding:11px 20px;text-decoration:none;border-radius:6px;display:inline-block;font:700 14px Arial,Helvetica,sans-serif">⭐ Lire les avis de nos clients</a></p>
</td></tr></table>`;
}
/* adresse de retour acceptée par /temoignages?retour= : seulement une page devis client ou l'aperçu équipe (jamais un autre site) */
function retourDevisValide(u) {
  const s = String(u || '');
  return /^\/devis\/[\w-]{8,80}$/.test(s) || /^\/devis-equipe\/[\w-]{8,80}$/.test(s) || /^\/api\/admin\/devis\/[\w-]{1,80}\/apercu$/.test(s) ? s : '';
}
/* les 2 adresses du devis, côte à côte (Jean-Luc, 2026-12-29) */
function adressesHtml(d, client) {
  const f = ADR_V.lignes(ADR_V.facturation(d, client)), l = ADR_V.lignes(ADR_V.livraison(d));
  const bloc = (t, x) => x.length ? `<div><p class="eyebrow">${t}</p><p>${x.map(esc).join('<br>')}</p></div>` : '';
  return f.length || l.length ? `<div class="doc-adr">${bloc('Adresse de facturation', f)}${bloc('Adresse de livraison', l)}</div>` : '';
}
/* devis signé puis corrigé (date, adresse) : le client voit ce qui a changé et quand */
const modifsSigneHtml = d => (d.modifsEvenement || []).filter(m => m.signe).map(m => `<p class="small">Mis à jour le ${esc(dateFr(m.at, { day: 'numeric', month: 'long', year: 'numeric' }))}, après la signature : ${esc(m.texte)}</p>`).join('');
/* devis signé puis modifié (server/devis-avenant.js) : la modification à valider en tête de page, jamais présentée comme signée */
const quandFr = x => esc(dateFr(x, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
const lienVersion = (d, i, admin) => admin ? `/api/admin/devis/${encodeURIComponent(String(d.id || ''))}/apercu?version=${i}` : `/devis/${encodeURIComponent(String(d.token || ''))}/version/${i}`;
function avenantHtml(d, t, { client, apercu, admin }) {
  const a = AVN.enAttente(d); if (!a) return '';
  const i = (d.avenants || []).length, [pre, ...reste] = String(client?.nom || '').split(' ');
  return `<section class="avn" id="modification"${apercu ? '' : ` data-avn="${esc(d.token)}"`}><h2>Votre devis a été modifié : à valider</h2>
  <p>Le ${esc(dateFr(a.at, { day: 'numeric', month: 'long', year: 'numeric' }))}, à la suite de nos échanges. Voici ce qui change :</p>
  <ul>${a.changements.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <p class="avn-tot">Total TTC : <s>${euros(a.ttcAvant)}</s> → <b>${euros(t.ttcCents)}</b></p>
  <p class="small">Le détail complet est juste en dessous. Tant que vous ne l’avez pas validé, c’est la <a href="${esc(lienVersion(d, i, admin))}">version que vous avez signée</a> qui reste valable.</p>
  <form class="card-form noprint" novalidate${apercu ? ' onsubmit="return false"' : ' data-avn-form'}><input type="hidden" name="version" value="${esc(a.at)}"><div class="f2"><label>Votre prénom<input name="prenom" required maxlength="60" autocomplete="given-name" value="${esc(pre || '')}"></label><label>Votre nom<input name="nomFamille" required maxlength="60" autocomplete="family-name" value="${esc(reste.join(' '))}"></label></div>
  <label class="check"><input type="checkbox" name="ok" required><span>J’accepte cette modification, « bon pour accord ».</span></label>
  <div class="row"><button class="btn btn-vert"${apercu ? ' disabled' : ''}>Valider la modification</button><a class="btn btn-line" href="#commentaire">J’ai une question</a></div><p class="err" data-avn-msg role="alert"></p></form></section>`;
}
const avenantsHtml = (d, admin) => (d.avenants || []).map((a, i) => `<p class="ok">✓ Modification du ${esc(dateFr(a.at, { day: 'numeric', month: 'long', year: 'numeric' }))} (${euros(a.ttcAvant)} → ${euros(a.ttcApres)} TTC) ${a.accord?.enLigne ? `validée en ligne par <b>${esc(a.accord.nom)}</b> le ${quandFr(a.accord.at)}` : `acceptée par le client le ${esc(dateFr(a.accord?.at, { day: 'numeric', month: 'long', year: 'numeric' }))}`}. <a class="lnk" href="${esc(lienVersion(d, i, admin))}">Voir la version d’avant</a></p>`).join('');
function devisPage(c, d0, t, { client, demande, apercu = false, merci = false, envoi = null, equipe = null, klarnaKo = false, resteCents = null, versionSignee = null }) {
  const R = c.reglages;
  /* aperçu équipe : le devis tel que le client le recevra, sans rien envoyer ni signer */
  const d = apercu && d0.statut === 'brouillon' ? { ...d0, statut: 'envoye', envoyeLe: d0.envoyeLe || new Date().toISOString() } : d0;
  const signe = d.statut === 'accepte', avn = signe && !versionSignee ? AVN.enAttente(d) : null, admin = apercu && !equipe;
  /* modification acceptée alors qu'un règlement est déjà arrivé : on demande le reste, plus l'acompte d'origine */
  const reste = signe && !versionSignee && AVN.dernier(d) && AVN.demandePerimee(d) && resteCents != null && resteCents < t.ttcCents ? resteCents : null;
  const expire = d.validiteJusquau && d.validiteJusquau < new Date().toISOString().slice(0, 10) && !signe;
  const ac = regleAcompte(t.ttcCents, d, R.tarifs), acompte = reste ?? ac.cents;
  const com = d.commercial === null ? null : (d.commercial || (R.alertes?.personnes || []).find(x => x.nom) || null);
  /* commande entièrement offerte par un bon d'achat (Jean-Luc, 2026-12-18) : rien à régler, seulement la signature */
  const offertBon = t.ttcCents <= 0 && (d.lignes || []).some(l => l.bon);
  const quoi = reste != null ? `Reste à régler : <b>${euros(reste)}</b> (déjà réglé : ${euros(t.ttcCents - reste)}), au plus tard ${ac.delai} jours avant l’événement` : offertBon ? '<b>Rien à régler</b> : votre bon d’achat couvre toute la commande' : ac.total ? `Règlement de la totalité, soit <b>${euros(acompte)}</b>` : `Acompte de <b>${euros(acompte)}</b> (${ac.pct} %)`;
  const I = entrepriseInfos(R);
  const cgv = remplirCgv(c.pages?.['/cgv']?.texte, R).split('\n').map(l => l.trim()).filter(l => l && !/À compléter|^Les articles ci-dessous|^Conditions générales de vente$|^Voir aussi|^et la politique|^\.$/.test(l));
  const https = u => /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';
  const payer = https(d.lienPaiement) || https(R.paiement?.lien);
  /* paiement demandé par le commercial (« Renvoyer le devis avec lien de paiement ») : montant et moyens choisis */
  const PD = avn || versionSignee || AVN.dernier(d) && AVN.demandePerimee(d) ? '' : d.commandeDirecte ? require('./commande-plateaux').blocHtml(d, R, t.ttcCents, { email: client?.email }) /* commande directe de plateaux repas (2026-12-01) */
    : d.paiementDemande && !expire && d.statut !== 'refuse' ? PAY.blocHtml({ ...d.paiementDemande, ttcCents: t.ttcCents }, d, R, { email: client?.email }) : '';
  /* lien « Envoyer à une autre personne » (Jean-Luc 2026-12-18) : même page que le client, signature désactivée, rien n'est noté « vu » */
  /* moins de 4 jours avant l'événement ou moins que le minimum de commande de traiteur : pas de signature en ligne, le client appelle (server/regles-traiteur.js) */
  const tard = d.statut === 'envoye' ? DT_V.blocageSignature(d, c.bySlug, R, client) : '';
  const evA = d.evenement || {}, champsAdr = !tard && adresseADemander(c, d) ? `<p class="sign-adr"><b>Votre adresse de livraison</b></p><label>Numéro et rue<input name="adresse" required minlength="4" maxlength="200" autocomplete="street-address" placeholder="Ex. : 12 avenue de la Baltique" value="${esc(evA.adresse || '')}"></label><label>Complément <small>(bâtiment, étage, digicode)</small><input name="complement" maxlength="200"></label>${/^\d{5}$/.test(evA.cp || '') && evA.ville ? `<p class="small">${esc(evA.cp)} ${esc(evA.ville)}. Une autre ville ? Appelez-nous, les frais de livraison peuvent changer.</p>` : `<div class="f2"><label>Code postal<input name="cp" required inputmode="numeric" pattern="\\d{5}" maxlength="5" autocomplete="postal-code" value="${esc(evA.cp || '')}"${/^\d{5}$/.test(evA.cp || '') ? ' readonly' : ''}></label><label>Ville<input name="ville" required maxlength="80" autocomplete="address-level2" value="${esc(evA.ville || '')}"${evA.ville ? ' readonly' : ''}></label></div>`}` : '';
  /* paiement en plusieurs fois sans frais (Klarna), seulement pendant l'offre envoyée avec une relance (server/paiement-4fois.js) */
  const p4 = !!P4.pourDevis(d, { cl: client, ttcCents: t.ttcCents }).ok;
  const body = `${equipe ? `<div class="apercu-bar noprint"><p><b>👥 Devis transmis par ${esc(equipe.par || 'Magnolia Traiteur')}</b> · lien interne : vous voyez exactement ce que le client voit${d0.statut === 'brouillon' ? ' (devis pas encore envoyé au client)' : ''}. La signature est désactivée ici.</p></div>` : versionSignee ? `<div class="apercu-bar noprint"><p><b>📄 Version signée du devis</b> · gardée telle quelle avant la modification du ${esc(dateFr(versionSignee.at, { day: 'numeric', month: 'long', year: 'numeric' }))}.</p>${versionSignee.token ? `<a class="btn btn-line" href="/devis/${esc(versionSignee.token)}">Revenir au devis à jour</a>` : ''}</div>` : apercu ? `<div class="apercu-bar noprint"><p>${envoi ? `<b>📨 ${esc(envoi.titre)}</b> · copie figée de la version envoyée au client le ${esc(dateFr(envoi.at, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}.` : `<b>👁 Aperçu du devis</b> · exactement ce que le client recevra.${d0.statut === 'brouillon' ? ' Rien n’a été envoyé.' : ''}`}</p><button class="btn btn-line" type="button" onclick="if(window.top!==window){parent.postMessage('mg-fermer-apercu',location.origin)}else{window.close();setTimeout(function(){location.href='/admin/#/devis/${esc(String(d0.id || ''))}'},250)}">Fermer l’aperçu</button></div>` : ''}<section class="wrap doc">
  <header class="doc-h"><div>${entrepriseInfos(R).logo}<p class="doc-livr">Livraison sur Paris et toute l’Île-de-France, 7 j/7</p><p class="small">${esc(R.adresse)}<br>${esc(R.telephone)} · ${esc(R.email)}</p></div>
  <div class="doc-ref"><h1>${d.commandeDirecte ? 'Commande' : 'Devis'} ${esc(d.numero)}</h1>${d.titre ? `<p class="doc-titre"><b>${esc(d.titre)}</b></p>` : ''}<p>Émis le ${esc(dateFr(d.envoyeLe || d.createdAt))}${d.validiteJusquau && !d.commandeDirecte ? `<br>Valable jusqu’au ${esc(dateFr(d.validiteJusquau))}` : ''}</p><span class="pill p-${avn ? 'envoye' : esc(d.statut)}">${avn ? 'Modification à valider' : esc({ envoye: 'À signer', accepte: d.commandeDirecte ? 'Commande validée' : 'Signé', refuse: 'Refusé', brouillon: 'Brouillon' }[d.statut] || '')}</span></div></header>
  <div class="doc-parties"><div><p class="eyebrow">Client</p><p><b>${esc(client?.nom || '')}</b>${client?.societe ? '<br>' + esc(client.societe) : ''}<br>${esc(client?.email || '')}<br>${esc(client?.tel || '')}</p></div>
  ${(() => { const nat = d.evenement?.type || demande?.evenement?.type || '', dt = d.evenement?.date || demande?.evenement?.date, nb = d.evenement?.invites || demande?.evenement?.invites, lieu = d.evenement?.lieu || (d.evenement?.ville ? '' : demande?.evenement?.ville || ''), ev = d.evenement || {}, hor = ev.horaire || demande?.evenement?.horaire || '';
    return `<div><p class="eyebrow">Événement</p><p>${nat ? `Nature : <b>${esc(nat)}</b><br>` : ''}${dt ? `Le ${esc(dateFr(dt))}<br>` : ''}${nb ? `${esc(nb)} ${d.commandeDirecte ? 'plateau' + (+nb > 1 ? 'x' : '') : 'personne' + (+nb > 1 ? 's' : '')}<br>` : ''}${lieu ? esc(lieu) + '<br>' : ''}${hor ? `Horaire de livraison : ${esc(hor)}` : ''}</p></div>`; })()}${com?.nom ? `<div><p class="eyebrow">Votre conseiller</p><p><b>${esc(com.nom)}</b>${com.tel ? `<br><a href="tel:${esc(com.tel.replace(/\s/g, ''))}">${esc(com.tel)}</a>` : ''}${com.email ? `<br>${esc(com.email)}` : ''}</p></div>` : ''}</div>
  ${adressesHtml(d, client)}
  ${avn ? avenantHtml(d, t, { client, apercu, admin }) : ''}
  ${d.intro ? `<p class="doc-intro">${esc(d.intro)}</p>` : ''}
  ${devisLieuxHtml(c, d)}
  ${signe || d.statut === 'refuse' || apercu && !d.token ? '' : require('./offre-traiteur-salle').pageHtml(require('./offre-traiteur-salle').duDevis(c, d), { token: d.token, note: c.reglages?.avisGoogle?.note, nbAvis: nbAvisSite(c) })}
  ${signe || d.statut === 'refuse' ? '' : require('./lieux-similaires').pageHtml(require('./lieux-similaires').duDevis(c, [d]))}
  ${devisLignesHtml(d, c, { choix: signe || d.statut === 'refuse' ? 'lecture' : apercu || equipe || expire ? 'apercu' : 'client' })}
  ${totauxHtml(t)}
  ${devisAllergenesHtml(c, d)}
  ${devisPhotosHtml(c, d)}
  ${d.conditions ? `<p class="small">${esc(d.conditions)}</p>` : ''}
  ${!signe && d.statut !== 'refuse' ? devisAvisHtml(c, equipe ? `/devis-equipe/${encodeURIComponent(String(equipe.cle || ''))}` : apercu ? `/api/admin/devis/${encodeURIComponent(String(d0.id || ''))}/apercu` : `/devis/${encodeURIComponent(String(d.token || ''))}`) : ''}
  <div class="sign" id="bon"${apercu ? ' data-apercu' : ` data-sign="${esc(d.token)}" data-ttc="${+t.ttcCents || 0}"`}>
  ${merci ? '<p class="ok">✓ Merci ! Votre paiement par carte est bien reçu.</p>' : ''}
  ${klarnaKo ? `<p class="note-paiement">Le paiement en plusieurs fois n’a pas pu s’ouvrir. Appelez-nous au ${esc(R.telephone || '')} : nous vous aidons tout de suite.</p>` : ''}
  ${signe ? `${d.commandeDirecte ? `<p class="ok">✓ Commande passée en ligne le ${esc(dateFr(d.commandeDirecte.at, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}, conditions générales de vente acceptées.</p>` : `<p class="ok">✓ Devis signé en ligne par <b>${esc(d.signature?.nom || '')}</b> le ${esc(dateFr(d.signature?.at, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}.</p>`}${versionSignee ? '' : avenantsHtml(d, admin)}${modifsSigneHtml(d)}
     ${versionSignee ? '' : avn ? '<p class="note-paiement">Votre devis a été modifié depuis cette signature. <a href="#modification">Voir et valider la modification</a></p>' : `${p4 && !d.regle ? P4.blocHtml(d, { token: d.token, resteCents: resteCents == null ? t.ttcCents : resteCents, signe: true, apercu: apercu || !!equipe }) : ''}
     ${reste === 0 ? '<p class="ok">✓ Tout est réglé. Merci !</p>' : offertBon && !PD ? '<p class="ok">🎁 Rien à régler : votre commande est entièrement offerte par votre bon d’achat. Votre date est réservée.</p>' : PD || `${payer ? `<p>${quoi}${reste != null ? '' : ' pour réserver votre date'} :</p>${PC.rappelMontant(acompte)}<p><a class="btn btn-or" href="${esc(PC.lien({ base: payer, type: 'devis', token: d.token, ref: d.numero, email: client?.email }))}" rel="noopener">${ac.total || reste != null ? 'Régler' : 'Régler l’acompte de'} ${euros(acompte)} par carte</a></p>` : ''}
     ${R.paiement?.iban ? `<div class="virement"><p class="eyebrow">${payer ? 'Ou par virement' : `${reste != null ? 'Solde' : ac.total ? 'Règlement' : 'Acompte'} de ${euros(acompte)} par virement`}</p><p>Titulaire : <b>${esc(R.paiement.titulaire || 'Magnolia Traiteur')}</b><br>IBAN : <b class="mono">${esc(R.paiement.iban)}</b>${R.paiement.bic ? `<br>BIC : <b class="mono">${esc(R.paiement.bic)}</b>` : ''}<br>Référence à indiquer : <b>${esc(d.numero)}</b></p></div>` : ''}
     ${!payer && !R.paiement?.iban ? `<p>L’équipe vous envoie le lien de paiement ${reste != null ? 'du solde' : ac.total ? 'de la totalité' : 'de l’acompte'} (${euros(acompte)}).</p>` : ''}`}`}`
    : d.statut === 'refuse' ? '<p>Merci pour votre réponse : ce devis est clôturé. Si vous changez d’avis, appelez-nous pour en établir un nouveau.</p>'
    : expire ? `<p>Ce devis a expiré. Appelez-nous au ${esc(R.telephone)} : nous le mettons à jour.</p>`
    : `${p4 ? P4.blocHtml(d) : ''}${PD ? `<h2>Votre règlement</h2>${PD}` : ''}<h2>Bon pour accord</h2><p>${PD ? 'Signez ci-dessous pour confirmer votre commande' : offertBon ? `${quoi} : signez simplement pour la confirmer` : `${quoi} à la signature${ac.total ? (ac.raison === 'seuil' ? ' (commande inférieure à ' + euros(ac.seuil) + ' TTC)' : '') : `, solde au plus tard ${ac.delai} jours avant l’événement`}`}. En signant, vous acceptez les conditions générales de vente ci-dessous.</p>${ac.raison === 'proche' && !PD && !offertBon ? `<p class="note-paiement">Votre événement ayant lieu dans moins de ${ac.delai} jours, le paiement en deux fois n’est pas possible : la totalité est réglée à la signature.</p>` : ''}
     <form class="card-form"${apercu ? ' onsubmit="return false"' : ' data-accept'} novalidate>${tard ? `<p class="note-paiement" data-bloque>⚠ ${esc(tard)}</p>${R.telephone ? `<p><a class="btn btn-vert" href="tel:${esc(R.telephone.replace(/\s/g, ''))}">📞 Appeler le ${esc(R.telephone)}</a></p>` : ''}` : `<div class="f2"><label>Votre prénom<input name="prenom" required maxlength="60" autocomplete="given-name" data-nom2></label><label>Votre nom<input name="nomFamille" required maxlength="60" autocomplete="family-name" data-nom2></label></div><input type="hidden" name="nom">${champsAdr}<label class="check"><input type="checkbox" name="ok" required><span>Je déclare accepter ce devis « bon pour accord ».</span></label>`}<div class="row">${tard ? '' : `<button class="btn btn-vert"${apercu ? ' disabled' : ''}>Signer le devis</button>`}<button class="btn btn-line" type="button"${apercu ? ' disabled' : ' data-refuse'}>Je ne donne pas suite</button>${(d.rappels || []).some(r => !r.traiteLe) ? '' : `<button class="btn btn-rappel" type="button"${apercu ? ' disabled' : ' data-rappel'}>📞 Rappelez-moi pour en parler</button>`}</div>${(d.rappels || []).some(r => !r.traiteLe) ? '<p class="ok rappel-ok" data-rappel-ok>✓ C’est noté : votre conseiller vous rappelle très vite pour parler de votre devis.</p>' : '<p class="ok rappel-ok" data-rappel-ok hidden></p>'}<p class="small" data-accept-msg>${apercu ? 'Aperçu : la signature est désactivée ici.' : ''}</p></form>`}
  </div>
  <section class="doc-com noprint" id="commentaire"${apercu ? ' data-apercu' : ` data-com="${esc(d.token)}"`}><h2>Laisser un commentaire</h2>
  <p class="small">Une question, une modification, une précision sur votre événement ? Écrivez-nous ici : ${com?.nom ? `<b>${esc(com.nom)}</b>, votre conseiller, le reçoit` : 'votre conseiller le reçoit'} tout de suite et vous répond rapidement.</p>
  ${(d.commentaires || []).length ? `<ul class="com-liste">${d.commentaires.map(m => `<li><p>${esc(m.texte).replace(/\n/g, '<br>')}</p><small>Envoyé le ${esc(dateFr(m.at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</small></li>`).join('')}</ul>` : ''}
  <form class="card-form" data-com-form novalidate${apercu ? ' onsubmit="return false"' : ''}><label>Votre commentaire<textarea name="texte" rows="4" maxlength="2000" required placeholder="Par exemple : pouvez-vous remplacer le dessert par un fraisier ? Nous serons finalement 45."></textarea></label><div class="row"><button class="btn btn-vert"${apercu ? ' disabled' : ''}>Envoyer mon commentaire</button></div><p class="small" data-com-msg>${apercu ? 'Aperçu : l’envoi est désactivé ici.' : ''}</p></form></section>
  <p class="row noprint"><button class="btn btn-line" type="button" onclick="print()">Imprimer / PDF</button><a class="lnk" href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">Une question ? ${esc(R.telephone)}</a></p>
  ${I.mentions ? `<p class="doc-mentions">${esc(I.mentions)}</p>` : ''}
  ${cgv.length ? `<section class="doc-cgv" id="cgv"><h2>Conditions générales de vente</h2>${cgv.map(l => /^Article \d+/.test(l) ? `<h3>${esc(l)}</h3>` : `<p>${esc(l)}</p>`).join('')}</section>` : ''}
  </section>`;
  return layout(c, { title: 'Devis ' + d.numero, body, bodyClass: 'p-doc' }).replace('<head>', '<head><meta name="robots" content="noindex">');
}

function facturePage(c, f, t, { apercu = false, barre = true } = {}) {
  const R = c.reglages, I = entrepriseInfos(R);
  const e = FAC.etat(f), regs = FAC.libelles(f), avoir = f.type === 'avoir';
  const ech = FAC.echeance(f, R.tarifs || {});
  const P = R.paiement || {};
  const etiquette = avoir ? ['accepte', 'Avoir'] : f.annuleeParAvoir ? ['refuse', 'Annulée par avoir'] : f.annulation ? ['refuse', 'Annulée'] : e.payee ? ['accepte', 'Acquittée'] : e.regleCents ? ['envoye', 'Acompte reçu'] : ['envoye', 'À régler'];
  const reglementsHtml = avoir ? '' : (regs.length || (f.dejaRegleCents || 0)) ? `<dl class="totaux regl">
    ${(f.dejaRegleCents || 0) ? `<div><dt>${esc(f.dejaRegleLibelle || 'Déjà réglé (facture d’acompte)')}</dt><dd>− ${euros(f.dejaRegleCents)}</dd></div>` : ''}
    ${regs.map(r => `<div><dt>${esc(r.libelle)} versé le ${esc(dateFr(r.date))} <small>(${esc(r.moyen)})</small></dt><dd>− ${euros(r.montantCents)}</dd></div>`).join('')}
    ${(f.remboursements || []).map(r => `<div><dt>Remboursé le ${esc(dateFr(r.date))} <small>(${esc(r.moyen)})</small></dt><dd>+ ${euros(r.montantCents)}</dd></div>`).join('')}
    <div class="tot"><dt>${e.resteCents ? 'Solde restant dû' : 'Solde'}</dt><dd>${e.resteCents ? euros(e.resteCents) : '0,00 €'}</dd></div></dl>
    ${e.resteCents || !e.payee || f.annuleeParAvoir || f.annulation ? '' : `<p class="ok">✓ Facture entièrement réglée${regs.length ? ' le ' + esc(dateFr(regs[regs.length - 1].date)) : ''}. Merci !</p>`}` : '';
  const payer = !avoir && !f.annuleeParAvoir && e.resteCents ? `<div class="virement"><p class="eyebrow">Règlement du solde${ech ? ' · au plus tard le ' + esc(dateFr(ech)) : ''}</p>${/^https:\/\//.test(P.lien || '') ? `${PC.rappelMontant(e.resteCents)}<p><a class="btn btn-or" href="${esc(PC.lien({ base: P.lien, type: 'facture', token: f.token, ref: f.numero, email: f.client?.email }))}" rel="noopener">Régler ${euros(e.resteCents)} par carte</a></p>` : ''}${P.iban ? `<p>Par virement · Titulaire : <b>${esc(P.titulaire || 'Magnolia Traiteur')}</b><br>IBAN : <b class="mono">${esc(P.iban)}</b>${P.bic ? `<br>BIC : <b class="mono">${esc(P.bic)}</b>` : ''}<br>Référence à indiquer : <b>${esc(f.numero)}</b></p>` : ''}${!/^https:\/\//.test(P.lien || '') && !P.iban ? `<p>Pour régler le solde de <b>${euros(e.resteCents)}</b>, appelez-nous au ${esc(R.telephone || '')} : nous vous envoyons le lien de paiement.</p>` : ''}</div>` : '';
  /* Télécharger / Partager / Imprimer (Jean-Luc, 2026-12-27) : le lien partagé est toujours celui du client, jamais l'adresse du back-office */
  const lienF = '/facture/' + encodeURIComponent(f.token || ''), nomDoc = `${avoir ? 'Avoir' : 'Facture'} ${f.numero}`;
  const actions = f.token ? `<div class="wrap doc-act noprint" data-docpdf="${esc(lienF)}/pdf" data-doclien="${esc(lienF)}" data-docnom="${esc(nomDoc)}" data-docfichier="${esc(nomFichier(f))}"><a class="btn btn-vert" href="${esc(lienF)}/pdf" download="${esc(nomFichier(f))}">⬇ Télécharger le PDF</a><button class="btn btn-line" type="button" data-docpartage>📤 Partager</button><button class="btn btn-line" type="button" data-docimprime>🖨 Imprimer</button></div>` : '';
  const body = `${apercu && barre ? `<div class="apercu-bar noprint"><p><b>👁 Aperçu de la facture</b> · exactement ce que le client verra.</p><button class="btn btn-line" type="button" onclick="if(window.top!==window){parent.postMessage('mg-fermer-apercu',location.origin)}else{window.close();setTimeout(function(){location.href='/admin/#/factures/${esc(String(f.id || ''))}'},250)}">Fermer l’aperçu</button></div>` : ''}${actions}<section class="wrap doc">
  <header class="doc-h"><div>${I.logo}<p class="doc-livr">Livraison sur Paris et toute l’Île-de-France, 7 j/7</p><p class="small">${esc(R.adresse)}<br>${esc(R.telephone)} · ${esc(R.email)}</p></div>
  <div class="doc-ref"><h1>${avoir ? 'Avoir' : 'Facture'} ${esc(f.numero)}</h1><p>Émis${avoir ? '' : 'e'} le ${esc(dateFr(f.date))}${f.devisNumero ? `<br>Devis ${esc(f.devisNumero)}` : ''}${avoir ? `<br>Annule la facture ${esc(f.factureNumero || '')}` : ''}${!avoir && ech && e.resteCents ? `<br>Échéance du solde : ${esc(dateFr(ech))}` : ''}</p><span class="pill p-${etiquette[0]}">${etiquette[1]}</span></div></header>
  <div class="doc-parties"><div><p class="eyebrow">Client</p><p><b>${esc(f.client?.nom || '')}</b>${f.client?.societe ? '<br>' + esc(f.client.societe) : ''}${f.client?.adresse ? '<br>' + esc(f.client.adresse).replace(/\n/g, '<br>') : ''}<br>${esc(f.client?.email || '')}</p></div><div><p class="eyebrow">Objet</p><p>${esc(f.objet || '')}${f.livraison ? `<br>Livraison : ${esc(f.livraison)}` : ''}</p></div></div>
  ${f.annuleeParAvoir ? `<p class="note-paiement">Cette facture est annulée par l’avoir ${esc(f.annuleeParAvoir.numero)}.</p>` : ''}
  ${devisLignesHtml(f)}
  ${avoir ? `<dl class="totaux"><div class="tot"><dt>Montant de l’avoir (TTC)</dt><dd>− ${euros(e.ttcCents - (f.dejaRegleCents || 0))}</dd></div></dl>` : totauxHtml(t)}
  ${reglementsHtml}
  ${payer}
  <p class="small">${esc(f.mentions || (avoir ? 'Avoir valant annulation de la facture citée ci-dessus.' : 'En cas de retard de paiement, pénalités au taux légal et indemnité forfaitaire de 40 € pour frais de recouvrement (clients professionnels). Pas d’escompte pour paiement anticipé.'))}</p>
  <p class="row noprint"><a class="lnk" href="tel:${esc((R.telephone || '').replace(/\s/g, ''))}">Une question ? ${esc(R.telephone)}</a></p>
  ${I.mentions ? `<p class="doc-mentions">${esc(I.mentions)}</p>` : ''}</section>`;
  return layout(c, { title: (avoir ? 'Avoir ' : 'Facture ') + f.numero, body, bodyClass: 'p-doc p-facture' }).replace('<head>', '<head><meta name="robots" content="noindex">');
}

/* Politique cookies (Jean-Luc, 2026-12-04) : ce qui est déposé, pourquoi, combien de temps, et le bouton pour changer d'avis */
function politiqueCookies(c) {
  const R = c.reglages, ads = ADS_RE.test(R.suivi?.googleAdsId || '');
  const ligne = (nom, but, duree, qui) => `<tr><td><b>${nom}</b></td><td>${but}</td><td>${duree}</td><td>${qui}</td></tr>`;
  const html = `<div class="ck-page">
  <p class="ck-page-btn"><button type="button" class="btn btn-vert" data-cookies>Modifier mes choix</button></p>
  <h2>En quelques mots</h2>
  <p>Un cookie est un petit fichier gardé par votre navigateur. Sur notre site, <b>rien qui serve à la publicité ou à la mesure d’audience n’est déposé sans votre accord</b>. Si vous refusez, le site fonctionne exactement de la même façon : vous pouvez composer votre sélection et demander votre devis normalement.</p>
  <p>Votre choix est gardé 6 mois, puis nous vous le redemandons. Vous pouvez le changer à tout moment avec le bouton ci-dessus ou le lien « Gérer mes cookies » en bas de chaque page.</p>
  <h2>1. Les indispensables (toujours actifs)</h2>
  <p>Ils servent seulement à faire marcher le site, ne vous suivent pas ailleurs et ne sont jamais transmis à personne.</p>
  <div class="table ck-tab"><table><thead><tr><th>Nom</th><th>À quoi il sert</th><th>Durée</th><th>Déposé par</th></tr></thead><tbody>
  ${ligne('mg_consent', 'Retenir votre choix sur les cookies.', '6 mois', esc(R.nom || 'Magnolia Traiteur'))}
  ${ligne('mg_sel, mg_contact, mg_evt…', 'Garder votre sélection et ce que vous avez déjà écrit, pour ne pas tout retaper.', 'Jusqu’à ce que vous les effaciez', esc(R.nom || 'Magnolia Traiteur'))}
  ${ligne('mg_visite', 'Retenir la page par laquelle vous êtes arrivé et la campagne qui vous a amené, pour la joindre à votre demande de devis. L’identifiant de clic Google n’y est joint qu’avec votre accord « Publicité ».', 'Le temps de la visite (effacé à la fermeture de l’onglet)', esc(R.nom || 'Magnolia Traiteur'))}
  ${ligne('Session de l’espace client', 'Vous garder connecté à votre espace client.', 'Le temps de la connexion', esc(R.nom || 'Magnolia Traiteur'))}
  </tbody></table></div>
  <h2>2. Mesure d’audience (avec votre accord)</h2>
  <p>Compter les visites et les pages les plus consultées, de façon globale, pour améliorer le site.</p>
  <h2>3. Publicité Google (avec votre accord)</h2>
  <p>Nous faisons connaître Magnolia avec des annonces Google Ads. Avec votre accord, Google nous indique si une annonce a amené une demande de devis, un appel ou un devis signé : cela nous permet de garder les annonces utiles et d’arrêter les autres. Nous ne vendons jamais vos données.</p>
  <div class="table ck-tab"><table><thead><tr><th>Nom</th><th>À quoi il sert</th><th>Durée</th><th>Déposé par</th></tr></thead><tbody>
  ${ligne('_gcl_au, _gcl_aw', 'Relier une demande de devis à l’annonce Google sur laquelle vous avez cliqué.', '90 jours', 'Google')}
  ${ligne('_ga, _ga_…', 'Mesure d’audience Google (si elle est activée).', '13 mois', 'Google')}
  </tbody></table></div>
  <p>Nous utilisons le « mode consentement » de Google : tant que vous n’avez pas accepté, la balise Google n’est même pas chargée. Google est responsable de ses propres traitements : <a href="https://policies.google.com/technologies/cookies?hl=fr" target="_blank" rel="noopener">politique cookies de Google</a>.</p>
  ${ads ? '' : '<p class="small">Pour l’instant, aucune balise Google n’est installée sur le site : rien n’est déposé par Google, même si vous acceptez.</p>'}
  <h2>Vos droits</h2>
  <p>Vous pouvez aussi bloquer ou effacer les cookies depuis les réglages de votre navigateur. Pour toute question sur vos données, écrivez-nous à <a href="mailto:${esc(R.email || '')}">${esc(R.email || '')}</a> ; vous pouvez aussi vous adresser à la CNIL (<a href="https://www.cnil.fr" target="_blank" rel="noopener">cnil.fr</a>). Voir aussi notre page <a href="/confidentialite">Confidentialité</a>.</p>
  </div>`;
  return texte(c, { titre: 'Politique cookies', chapo: 'Ce que nous déposons sur votre navigateur, pourquoi, et comment changer d’avis.', html, path: '/cookies' });
}

module.exports = { prodHref,
  BUDGETS_CONSEIL, BUDGETS_IA, ENVIES_CONSEIL, ENVIES_FORMULAIRES, avisMailHtml, nbAvisSite, ENVIES_IA, enviesDePage, ENVIES_ANCIENNES,
  politiqueCookies, CONVERSIONS, entrepriseInfos,
  pagePlateaux,
  apercuProduit,
  sousPhotoHtml, devisLignesHtml,
  adresseADemander, sectionsRub, plateau3dHtml, LANDINGS, pageLanding, universListe, RANGEMENTS, pageSpecialites, specialite, sousVisibles, layout, home, boutique, produit, lieux, filtrerLieux, lieu, selection, texte, maison, livraison, commander, temoignages, votreAvis, contact, entreprises, anniversaire, AGES_ANNIV, EVTS_ENT, PAIEMENTS_ENT, legal, erreur, espaceConnexion, espaceMotDePasse, espace, devisPage, lieuxDuDevis, facturePage, textToHtml, V, BANDEAUX_DEFAUT, VIDEOS_ACCUEIL, heroDuJour, banqueAccueil, jourParis, noelAccueil };
