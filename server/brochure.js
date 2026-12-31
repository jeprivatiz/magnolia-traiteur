'use strict';
/* La brochure Magnolia (Jean-Luc, 2026-11-27) : la brochure papier refaite aux couleurs du site,
   en A4 imprimable, SANS AUCUN PRIX. À la place de chaque prix, un QR code (cliquable dans le PDF)
   qui mène à la page du site : les prix y sont toujours à jour.
   - /brochure : la brochure en page web (format A4, prête à imprimer). ?base=https://… choisit l'adresse des QR codes.
   - /b/:cle : adresse courte des QR codes → la fiche, la spécialité, l'univers ou la page du moment
     (une fiche masquée ou renommée ne casse pas un QR code déjà imprimé).
   - Le PDF (public/brochure/magnolia-traiteur-brochure.pdf) est fabriqué à partir de /brochure par
     scripts/brochure-pdf.js (GitHub › Actions › « Fabriquer la brochure PDF »).
   Photos et titres viennent du catalogue : une fiche masquée disparaît toute seule de la brochure. */
const QR = require('./vendor/qrcode');
const { esc, titreHtml, coupeTitre } = require('./util');
const cartes = require('./cartes');
const { rangementDe } = require('./seed');
const { pays: PAYS_CARTE, points: POINTS_CARTE } = require('./cartes.json');

const PAGES_SITE = { accueil: '/', lieux: '/lieux', contact: '/contact', 'zone-de-livraison': '/zone-de-livraison', 'comment-commander': '/comment-commander', temoignages: '/temoignages', avis: '/temoignages', 'blog-entreprises': '/blog?type=entreprises', 'blog-maison': '/blog?type=maison', envoyer: '/envoyer-la-brochure', maison: '/maison', boutique: '/boutique', 'ma-selection': '/ma-selection' };

/* fiches remplacées exprès par une page entière (pas de bandeau « n'est plus proposé ») */
const DEPLACES = { 'materiel-traiteur': '/indispensables', 'cocktail-vegane-14-pieces': '/traiteur-vegetarien-vegan/cocktail-vegane-15-pieces' };

/* adresse réelle d'une clé de QR code. Un QR code ne tombe jamais dans le vide (Jean-Luc, 2026-12-10) :
   fiche visible → sa page ; fiche renommée → sa page (mémoire des adresses, server/qr-memoire.js) ;
   fiche masquée ou supprimée → la page de sa spécialité ou de son univers, avec « ?retire=<titre> » qui affiche
   le bandeau « … n'est plus proposé, découvrez nos autres propositions » (public/js/site.js). */
function cible(c, cle, memoire) {
  cle = String(cle || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 120);
  if (!cle || cle === 'accueil') return '/';
  if (PAGES_SITE[cle]) return PAGES_SITE[cle];
  if (cle === 'instagram') { const u = String(((c.reglages || {}).instagram) || ''); return /^https:\/\/(www\.)?instagram\.com\//.test(u) ? u : 'https://www.instagram.com/magnoliatraiteur/'; }
  const visible = x => x && x.statut !== 'masque';
  const rubs = c.rubriques.filter(visible);
  const enLigne = p => visible(p) && rubs.some(r => r.slug === p.rubrique);
  const p = c.bySlug.get(cle);
  if (enLigne(p)) return `/${p.rubrique}/${p.slug}`;
  const r = rubs.find(x => x.slug === cle);
  if (r) return '/' + r.slug;
  for (const ru of rubs) { const s = (ru.sous || []).find(x => x.slug === cle && visible(x)); if (s) return `/${ru.slug}/${s.slug}`; }
  const l = c.lieux.find(x => x.slug === cle);
  if (visible(l)) return '/lieux/' + l.slug;
  if (l) return '/lieux?retire=' + encodeURIComponent(l.nom || 'Ce lieu');
  /* la fiche notée à cette adresse le jour de l'impression : renommée depuis, on la retrouve par son numéro */
  const m = (memoire || {})[cle];
  const q = p || (m && c.byId && c.byId.get(m.id)) || (c.byId && c.byId.get(cle));
  if (enLigne(q)) return `/${q.rubrique}/${q.slug}`;
  const ref = q || m;
  if (DEPLACES[cle]) return DEPLACES[cle];
  if (ref) { /* fiche masquée ou supprimée depuis l'impression : sa spécialité, sinon son univers, sinon la boutique */
    const retire = '?retire=' + encodeURIComponent(String(ref.titre || '').replace(/\*\*/g, '').trim().slice(0, 120) || 'Ce produit');
    const ru = rubs.find(x => x.slug === ref.rubrique) || (q && rubs.find(x => (q.autresRubriques || []).includes(x.slug)));
    const s = ru && (ru.sous || []).find(x => x.slug === ref.sous && visible(x));
    if (s) return `/${ru.slug}/${s.slug}${retire}`;
    if (ru) return '/' + ru.slug + retire;
    return '/boutique' + retire;
  }
  return '/boutique?q=' + encodeURIComponent(cle.replace(/-/g, ' '));
}

/* QR code en SVG (modules vert Magnolia, lignes regroupées pour un fichier léger) */
function qrSvg(texte) {
  const q = QR(0, 'M'); q.addData(texte); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) {
    let c0 = -1;
    for (let c = 0; c <= n; c++) {
      const on = c < n && q.isDark(r, c);
      if (on && c0 < 0) c0 = c;
      if (!on && c0 >= 0) { d += `M${c0} ${r}h${c - c0}v1h-${c - c0}z`; c0 = -1; }
    }
  }
  return `<svg class="qr-svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" aria-hidden="true"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#1d3b2f"/></svg>`;
}

/* texte d'une fiche sans aucun prix (la brochure n'en montre jamais) */
const AVEC_PRIX = /€|\bTTC\b|\bHT\b|sur devis|\beuros?\b/i;
function sansPrix(t) {
  return String(t || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(s => s && !AVEC_PRIX.test(s)).join(' ').trim();
}
function court(t, max = 170) {
  t = sansPrix(t); if (t.length <= max) return t;
  const x = t.slice(0, max); const i = Math.max(x.lastIndexOf('. '), x.lastIndexOf(' · '));
  return (i > max * .55 ? x.slice(0, i + 1) : x.replace(/\s+\S*$/, '') + '…').trim();
}
/* photos Pexels (licence Pexels, vraies photos) choisies le 2026-12-10 pour les pages « nos formules » des buffets du monde :
   un bandeau de buffet entier, à la hauteur de la photo de la page d'en face (Jean-Luc) */
const px = (id, w = 2400) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;
const BANDEAU_FORMULES = { 'buffet-antillais': px(32689486), 'buffet-libanais': px(7962389), 'buffet-chinois': px(4007057), 'buffet-italien': px(34307854), 'buffet-indien': px(958547), 'buffet-africain': px(28736731) };
/* grande photo en fond perdu quand les formules tiennent sous la présentation (Couscous party : table marocaine, semoule et tajine) */
const PHOTO_PLEINE = { 'couscous-party': [px(23025176), 'Le couscous, un plat qui rassemble'] };
/* Grand Cocktail Magnolia : vraie photo de canapés sur planches lors d'une réception (Pexels 36933442, licence Pexels) à la place
   du plateau de canapés de studio, qui « se voit énormément comme une photo IA » (Jean-Luc, 2026-12-10) ; posée aussi en tête de la fiche */
/* 2026-12-14 : la photo Pexels 36933442 « fait trop IA » elle aussi (Jean-Luc) : remplacée par sa photo de canapés au bord d'un lac */
const PHOTO_GRAND_COCKTAIL = '/site/c/cocktail7-photos/canapes-buffet-lac.webp';
/* photos choisies pour la brochure seulement (Jean-Luc, 2026-11-28 : un burger, pas des frites, pour le stand à burgers) */
/* Jean-Luc 2026-12-11 : ses photos pour la brochure (brochure seulement) : ardoise de canapés pour le Grand Cocktail,
   plateau de verrines tenu par un serveur ganté pour le Cocktail Premium (au lieu de la découpe du saumon, déjà en vignette en bas) */
const PHOTO_BROCHURE = { 'grand-cocktail-magnolia': '/site/c/brochure/grand-cocktail-ardoise-canapes.webp', 'cocktail-premium-magnolia': '/site/c/brochure/cocktail-premium-verrines.webp', 'accueil-cafe-ou-petit-dejeuner-de-base': 'https://images.pexels.com/photos/27846221/pexels-photo-27846221.jpeg?auto=compress&cs=tinysrgb&w=2400' /* sa photo du site = celle du classique dans la brochure : une autre photo de petit-déjeuner du site (2026-12-10) */, 'pause-cafe': '/site/c/brochure/pdj-pause-cafe.webp', 'petit-dejeuner-classique': '/site/c/brochure/pdj-classique-buffet.webp' /* photo Magnolia : mini viennoiseries, jus d'orange et de pomme, café, thé (Jean-Luc, 2026-11-28) */, 'petit-dejeuner-luxe': '/site/c/brochure/pdj-table-luxe.webp', 'stand-a-burgers': '/site/c/page19-burger-poster.jpg.webp', 'bar-a-pates': '/site/c/bar-a-pates-chef.webp', 'chef-sushi-a-domicile': '/site/c/sushiman-mains.webp',
  /* Vistaprint (2026-12-11) : photos trop petites pour l'impression (< 150 ppp) remplacées par de vraies photos Pexels en grand format (licence Pexels) */
  'petit-cocktail-aperitif': px(34034720) /* amuse-bouches en brochettes sur présentoirs blancs */, 'cocktail-corporate-magnolia': px(31970818) /* buffet de réception, nappes blanches */, 'buffet-des-traditions': px(28976231) /* charcuteries et fromages sur buffet en bois */ };
const photoDe = x => {
  if (x && PHOTO_BROCHURE[x.slug]) return PHOTO_BROCHURE[x.slug];
  const ph = (x && x.photos) || [];
  const s = ph.map(y => (y && y.src) || y).filter(Boolean);
  /* fiche en vidéo sans photo (open bars, bar à shots, sangria…) : l'image d'aperçu de la vidéo (Jean-Luc, 2026-11-28) */
  return s[0] || (x && x.video && x.video.poster) || '';
};

/* ---------------- contenu ---------------- */
/* chaque page : { t: type, … }. Les fiches sont désignées par leur adresse (slug). */
/* petites photos du bas de page = ce que contient la formule, plus de photos de plateaux (Jean-Luc, 2026-11-28) */
/* Saveurs du monde : la carte du monde à plat, verte, du site (vue à plat du globe), avec nos pays en doré et leur nom (Jean-Luc, 2026-11-28) */
const NOMBRES = ['Zéro', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf', 'Dix', 'Onze', 'Douze'];
const ETIQ = { espagne: [-6, -4, 'end'], italie: [3, -8, 'middle'], liban: [5, 1, 'start'], maghreb: [-8, 6, 'end'], afrique: [6, 6, 'middle'], antilles: [-4, 11, 'middle'], chine: [0, -9, 'middle'], inde: [0, 12, 'middle'], japon: [6, 0, 'start'], nepal: [0, -6, 'middle'] };
function carteMonde(ss, ancre) {
  const vus = new Set(); let terres = '', marques = '';
  for (const s of ss) {
    const l = cartes.lieuDe(s); if (!l || vus.has(l[0])) continue; vus.add(l[0]);
    const sel = l[2].map(id => PAYS_CARTE[id]).filter(Boolean);
    terres += sel.map(x => x.d).join('');
    let c = l[3] ? POINTS_CARTE[l[3]] : null;
    if (!c && sel.length) { const big = sel.filter(x => !x.petit); const L = big.length ? big : sel; c = [L.reduce((a, x) => a + x.c[0], 0) / L.length, L.reduce((a, x) => a + x.c[1], 0) / L.length]; }
    if (!c) continue;
    if (l[0] === 'afrique') c = [212, 150];
    const [dx, dy, pos] = ETIQ[l[0]] || [5, 0, 'start'];
    const x = c[0].toFixed(1), y = c[1].toFixed(1);
    marques += `<a href="${esc(ancre(s.slug))}"><circle class="halo" cx="${x}" cy="${y}" r="4.5"/><circle cx="${x}" cy="${y}" r="1.7" fill="#fff"/><text x="${(c[0] + dx).toFixed(1)}" y="${(c[1] + dy).toFixed(1)}" text-anchor="${pos}" dominant-baseline="middle">${esc(s.pays || l[1])}</text></a>`;
  }
  return `<svg class="monde-carte" viewBox="30 34 340 162" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Carte de nos saveurs du monde"><image href="/cartes/monde.svg" x="0" y="0" width="400" height="300"/>`
    + `<path d="${terres}" fill="#c9a56b" stroke="#e3c58f" stroke-width=".4"/><g class="monde-noms">${marques}</g></svg>`;
}

/* page « Envoyer la brochure » : ouverte depuis le PDF (couverture et pied de chaque page) ou le site, sur téléphone surtout.
   Un PDF ne peut pas avoir de bouton « Partager » : ce lien mène ici (Jean-Luc, 2026-11-28). */
function pageEnvoyer(opts = {}) {
  const lienPdf = (opts.base || '') + '/brochure.pdf', lienWeb = (opts.base || '') + '/brochure';
  const titre = 'La brochure Magnolia Traiteur', texte = 'Voici la brochure de Magnolia Traiteur, traiteur et événementiel, à feuilleter en ligne : ' + lienWeb; /* le lien envoyé ouvre le catalogue à feuilleter (Jean-Luc, 2026-12-23) */
  const u = encodeURIComponent;
  const bt = (href, txt, cls = '') => `<a class="e-b ${cls}" href="${esc(href)}">${txt}</a>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Envoyer la brochure · Magnolia Traiteur</title>
<style>html{-webkit-text-size-adjust:100%}body{margin:0;font-family:Jost,Poppins,system-ui,sans-serif;background:#1d3b2f;color:#f6f1e8;min-height:100vh;display:flex;align-items:center;justify-content:center}
main{width:100%;max-width:440px;padding:28px 20px}h1{font-family:Georgia,serif;font-weight:500;font-size:1.7rem;margin:.2em 0 .3em;color:#fff}p{margin:0 0 22px;opacity:.88;line-height:1.5}
.e-b{display:block;text-align:center;text-decoration:none;font-size:1.08rem;font-weight:500;padding:15px 18px;border-radius:999px;margin:0 0 12px;border:1.5px solid #c9a46a;color:#f6f1e8;background:transparent;cursor:pointer;width:100%;box-sizing:border-box;font-family:inherit}
.e-b.or{background:#b08a4f;border-color:#b08a4f;color:#fff}.eyebrow{font-size:.75rem;letter-spacing:.22em;text-transform:uppercase;color:#c9a46a;margin:0}.pt{font-size:.85rem;opacity:.7;margin-top:18px}.pt a{color:#e9d3a6}</style></head>
<body><main><p class="eyebrow">Magnolia Traiteur</p><h1>Envoyer la brochure</h1><p>Choisissez comment l’envoyer : votre correspondant recevra le lien de la brochure, à feuilleter page par page.</p>
<button class="e-b or" type="button" id="e-part" hidden>Partager (SMS, WhatsApp, e-mail…)</button>
${bt('mailto:?subject=' + u(titre) + '&body=' + u(texte), 'Par e-mail')}${bt('sms:?&body=' + u(texte), 'Par SMS')}${bt('https://wa.me/?text=' + u(texte), 'Par WhatsApp')}
<button class="e-b" type="button" id="e-copie">Copier le lien</button>
<p class="pt"><a href="${esc(lienPdf)}">Ouvrir la brochure PDF</a> · <a href="${esc(lienWeb)}">La brochure en ligne</a></p></main>
<script>(function(){var l=${JSON.stringify(lienWeb)},t=${JSON.stringify(titre)},x=${JSON.stringify('Voici la brochure de Magnolia Traiteur, traiteur et événementiel, à feuilleter en ligne : ')};
var p=document.getElementById('e-part');if(navigator.share){p.hidden=false;p.addEventListener('click',function(){navigator.share({title:t,text:x,url:l}).catch(function(){});});}
var c=document.getElementById('e-copie');c.addEventListener('click',function(){try{navigator.clipboard.writeText(l);c.textContent='Lien copié ✓';}catch(e){prompt('Copiez ce lien :',l);}});})();</script></body></html>`;
}

const FRANCAIS = [
  { slug: 'grand-cocktail-magnolia', tags: ['22 pièces par personne', '16 salées · 6 sucrées', 'Dès 15 personnes'], accroche: 'Un cocktail généreux, une réception qui vous ressemble.',
    chapo: 'Pour vos cocktails déjeunatoires ou dînatoires : des bouchées raffinées, des saveurs variées et une finale sucrée, du premier canapé au dernier petit four.',
    compo: [['Canapés réception gourmands', 'Foie gras, framboise, amande · Fromage ail et fines herbes, crevette marinée · Comté fondu, pastrami · Saint-Jacques, tomate, pesto · Involtini, tomate · Chèvre, ananas · Saumon fumé, citron.'],
      ['Canapés saveurs d’évasion', 'Saumon fumé, tzatziki et concombre sur blini · Coppa, basilic, cake aux olives · Chèvre, figue rôtie, pain aux noix · Foie gras, chutney mangue-abricot, brioche perdue · Thon, piquillos, câpres · Courgette, brebis, pain à la tomate.'],
      ['Canapés saveurs régionales', 'Camembert de Normandie, pomme, pistache · Saumon fumé, crème citronnée, blini de blé noir · Tomate, poivrons marinés, olive, basilic · Crème d’oignon façon Flammekueche, lardon fumé, bretzel.'],
      ['Canapés végétariens', 'Burger coriandre-yuzu, pois gourmand, teriyaki · Sandwich légumes, pain vert aux céréales · Financier tomate, ricotta, mozzarella · Millefeuille brioché de légumes confits.'],
      ['Mini-clubs, wraps & moricettes', 'Clubs saumon fumé-aneth, comté-beurre aux noix, pesto-tomate · Wraps chèvre-légumes du soleil, saumon-ciboulette, poulet-poivrons, pastrami-moutarde · Moricettes tomate-mozzarella, saumon fumé, jambon sec ou coppa.'],
      ['Mini-brochettes & verrines', 'Figue, comté, tomate marinée · Olive Kalamon, mozzarella à la pistache · Serrano, chèvre aux cranberries, ananas · Verrines pesto-parmesan, tartare tomate-thon, guacamole et cocktail de crevettes.'],
      ['6 pièces sucrées', 'Mini macarons (vanille, pistache, café, framboise, citron, chocolat) · Crumble citron, moelleux noisette-praliné, financier citron vert-coco-framboise, chou vanille, amande-poire · Petits fours artistiques et verrines sucrées.']],
    vignettes: ['/site/c/brochure/canapes-verrines.webp', 'macarons-36-pieces'] },
  /* Cocktail Signature Magnolia (fiche du 2026-12-09, PR #1188) : ajouté à la brochure le 2026-12-10 */
  { slug: 'cocktail-signature-magnolia', tags: ['20 pièces par personne', 'Une cassolette chaude au choix', 'Dès 10 personnes'], accroche: 'Notre cocktail dînatoire le plus complet.',
    chapo: 'Des canapés et mini-pièces froides, une cassolette servie chaude, des mini-bouchées et un final sucré : le meilleur rapport qualité-prix pour un vrai cocktail dînatoire.',
    compo: [['11 pièces salées froides', 'Canapés réception gourmands · Saveurs d’évasion · Saveurs régionales · Saveurs végétariennes · Mini-clubs · Mini-wraps · Mini-brochettes.'],
      ['1 cassolette chaude au choix', 'Risotto aux cèpes · Ratatouille · Bœuf bourguignon et riz · Poêlée de champignons et asperges · Risotto Saint-Jacques et crevettes, sauce Chardonnay · Cassolette au croustillant de homard.'],
      ['2 mini-bouchées', 'Champignon, ail et persil · Tartiflette · Saumon et aneth · Tomate, chèvre et basilic · Chou-fleur et brocoli.'],
      ['6 pièces sucrées', 'Macarons, douceurs pâtissières et petits fours, pour finir en beauté.'],
      ['À compléter selon vos envies', 'Personnel de service, pack traiteur, boissons et animations en option.']],
    vignettes: ['/site/c/italien-buffets/risotto-champignons.webp', '/site/c/cocktail7-photos/assortiment-sucre.webp.webp'] },
  { slug: 'cocktail-street-food', tags: ['17 pièces par personne', '12 salées · 5 sucrées', 'Dès 10 personnes'], accroche: 'L’esprit street food, le plaisir de partager.',
    chapo: 'Des incontournables de la street food, des bouchées chaudes et une finale sucrée : partagez un cocktail convivial et généreux.',
    compo: [['Mini-burgers gourmands', 'Pain brioché au sésame, bœuf français, cheddar, sauce ketchup aux oignons et cornichons.'],
      ['Mini croque-monsieur', 'Jambon blanc, emmental et fromage fondant : une bouchée chaude et généreuse.'],
      ['Mini pitas au poulet', 'Poulet cuisiné, légumes, mayonnaise aillée et épices.'],
      ['Mini-clubs en assortiment', 'Saumon fumé et fromage frais · Comté et beurre aux noix · Fromage frais au pesto et tomate séchée.'],
      ['Mini empanadas au bœuf', 'Bœuf, pommes de terre, poivrons, maïs et sauce tomate façon chili.'],
      ['Wraps aux saveurs variées', 'Saumon-concombre · Chorizo et légumes grillés · Chèvre et légumes du soleil · Poulet-poivrons · Pastrami-moutarde.'],
      ['Mini nems croustillants', 'Farce de légumes, viande, poulet ou crevette, dans l’esprit de la tradition vietnamienne.'],
      ['5 pièces sucrées', 'Éclairs vanille, tartelettes cacao-fraise et citron, entremets nougat, fondants au chocolat, moelleux pistache-abricot et coco, croquants chocolat-passion.'],
      ['Ou un grand gâteau d’anniversaire', 'À la place des petits fours : fraisier, framboisier, entremets chocolat ou opéra, de 16 à 40 parts, avec bougies et prénom.']],
    vignettes: ['/site/c/brochure/nems.webp', '/site/c/brochure/empanadas.webp'] },
  { slug: 'petit-cocktail-festif', tags: ['13 pièces salées par personne', 'Dès 10 personnes'], accroche: 'Le plaisir du salé, à vous de choisir le dessert.',
    chapo: 'Un cocktail convivial et gourmand pour recevoir en toute simplicité : un assortiment salé à partager, et vous composez vous-même votre finale sucrée.',
    compo: [['Canapés saveurs régionales', 'Camembert de Normandie, pomme et pistache sur pain au malt · Saumon fumé, crème citronnée sur blini de blé noir · Tomate, poivrons marinés et basilic sur ciabatta · Flammekueche sur bretzel · Poivron au piment d’Espelette et noix de jambon.'],
      ['Canapés végétariens', 'Mini-burger coriandre-yuzu · Sandwich aux légumes · Cake oignon, mascarpone-framboise · Financier tomate-ricotta · Blini, crème de poivron épicée · Cake épinard, mascarpone, pois gourmand.'],
      ['Mini-clubs en assortiment', 'Saumon fumé et aneth · Comté et beurre aux noix · Fromage frais au pesto et tomate.'],
      ['Mini-wraps', 'Chèvre et légumes du soleil · Saumon fumé-ciboulette · Poulet-poivrons · Pastrami et moutarde à l’ancienne.'],
      ['Mille-feuilles de légumes confits', 'De fines couches de légumes confits : une bouchée végétarienne savoureuse et colorée.'],
      ['Krokini caprese', 'Pain de mie grillé, tomate fraîche et confite, mozzarella : une bouchée aux accents italiens.'],
      ['À vous de choisir le dessert', 'Formule entièrement salée : prévoyez votre dessert ou votre gâteau d’anniversaire, ou complétez avec nos plateaux de charcuteries et de fromages.'],
      ['Une réception facile à organiser', 'Plateaux livrés en boîtes traiteur, dans des sacs isothermes : il ne reste qu’à les disposer. Personnel de service et pack traiteur en option.']],
    vignettes: ['/site/c/brochure/mini-brochettes-plateau.webp', '/site/c/brochure/brochettes-tomate-mozzarella.webp'] },
  { slug: 'cocktail-corporate-magnolia', tags: ['15 pièces par personne', '12 salées · 3 sucrées'], accroche: 'L’équilibre du salé et du sucré, pour des instants à partager.',
    chapo: 'Des bouchées variées pour ouvrir l’appétit, des mini-pièces à partager et une touche sucrée pour terminer : réunissez vos invités autour d’un cocktail convivial.',
    compo: [['Canapés saveurs gourmets', 'Foie de canard, framboise et amande · Crevette et fromage aux herbes · Comté et pastrami · Saint-Jacques au pesto · Saumon citronné.'],
      ['Canapés saveurs d’évasion', 'Saumon, tzatziki et concombre · Coppa et basilic · Chèvre et figue · Foie gras et chutney mangue-abricot · Thon, piquillos et câpres.'],
      ['Canapés végétariens', 'Légumes, ricotta, mozzarella, poivrons, épinards et pois gourmands : un assortiment coloré pour varier les plaisirs.'],
      ['Mini-clubs & mini-wraps', 'Clubs au saumon, au comté ou au pesto · Wraps chèvre-légumes, saumon-ciboulette, poulet-poivrons ou pastrami-moutarde.'],
      ['Mini-brochettes', 'Comté et figue · Mozzarella à la pistache · Serrano, chèvre et ananas · Tomate confite et mozzarella.'],
      ['3 pièces sucrées', 'Macarons, douceurs pâtissières et petits fours : citron, chocolat, vanille, praliné, fruits et autres parfums gourmands.'],
      ['Composez votre réception', 'Complétez avec des plateaux à partager ou une animation culinaire. Pack traiteur et personnel de service en option.']],
    vignettes: ['/site/c/brochure/brochettes-tomate-mozzarella.webp', 'petits-fours-sucres'] },
  { slug: 'cocktail-premium-magnolia', tags: ['20 pièces par personne', 'Stand de saumon fumé 1 h', 'Dès 10 personnes'], accroche: 'Des bouchées raffinées, pour une réception d’exception.',
    chapo: 'Un assortiment sélectionné pour vous : canapés raffinés, mini-pièces froides et chaudes, un stand de saumon fumé pendant 1 h, une grande finale chocolatée et une généreuse corbeille de fruits de saison.',
    compo: [['Canapés saveurs d’évasion', 'Saumon fumé, tzatziki, pavot et blini · Coppa, basilic et cake aux olives · Chèvre et figue rôtie · Foie gras, chutney mangue-abricot et brioche perdue · Délice de saumon et œufs de truite · Crevette paprika sur pain aux graines.'],
      ['Canapés végétariens', 'Burger coriandre-yuzu, teriyaki et sésame · Sandwich légumes au pain vert · Financier tomate, ricotta, mozzarella · Millefeuille de légumes confits.'],
      ['Mini-clubs, wraps & brochettes', 'Clubs saumon, comté, chèvre-pesto, poulet rôti-moutarde · Wraps chèvre-légumes, saumon-ciboulette, poulet-poivrons, pastrami · Brochettes tomate confite et mozzarella.'],
      ['Mini-pièces chaudes', 'Mini-pita au poulet épicé · Mini-croque-monsieur, crème de champignons et truffe noire · Mini-black burger au bœuf Charolais et cheddar.'],
      ['Stand de saumon fumé', 'Animation d’une heure · Saumon tranché devant vos invités · Servi sur toasts, au fil des envies.'],
      ['6 pièces sucrées', 'Macarons vanille, pistache, café, chocolat, framboise, citron · Douceurs pâtissières · Élégance et chocolat : tartelette chocolat-café, brownie, mini-éclair, entremets praliné-gianduja · Mini-cœurs fondants au chocolat.'],
      ['Corbeille de fruits de saison', 'Une généreuse corbeille de fruits de saison de 7 kg, pour sublimer votre buffet sucré et régaler vos invités.']],
    vignettes: ['/site/c/three-bars/saumon-hero-clean.webp.webp', '/site/c/corbeilles/saison-1.webp'] },
  { slug: 'buffet-des-traditions', tags: ['3 salades au choix', 'Charcuteries & fromages', '5 pièces sucrées'], accroche: 'Le goût des traditions, le plaisir de recevoir.',
    chapo: 'De l’entrée au dessert, retrouvez les saveurs des grandes tablées : un buffet généreux et convivial, à partager avec vos invités.',
    compo: [['3 salades au choix', 'Taboulé au poulet rôti · Salade grecque, feta et olives Kalamata · Mini-penne à l’italienne · Salade niçoise au thon · Piémontaise · Pommes de terre au thon · Tagliatelles aux deux saumons. Servies en saladiers avec leurs couverts.'],
      ['Cakes salés & terrine de saumon', 'Cake chèvre-courgette · Cake au poulet et au curry · Terrine de saumon et de saumon fumé, en tranches sur planchas en grès noir.'],
      ['Plateaux de charcuteries', 'Jambon à l’ancienne Label Rouge, jambon cru de Parme, pavé au poivre, rôti de porc, mousse de canard au porto, coppa Label Rouge, rôti de bœuf, avec condiments et baguette artisanale.'],
      ['Plateaux de fromages', 'Comté 20 mois AOP, Saint-Nectaire fermier AOP, Roquefort AOP, Brie de Meaux, Selles-sur-Cher AOP, servis avec du pain frais.'],
      ['5 pièces sucrées', 'Mini macarons et petits fours : éclairs vanille, tartelettes cacao-fraise et citron, fondants au chocolat · Douceurs pâtissières et verrines à la mousse de fruits.']],
    vignettes: ['/site/c/brochure/salade-taboule.webp', '/site/c/plateau-charcuteries.webp'] },
  { slug: 'petit-cocktail-aperitif', cadrage: 1.24 /* sans les desserts au bord droit de la photo */, tags: ['7 pièces salées par personne', 'Dès 10 personnes'], accroche: 'La convivialité, dès les premières bouchées.',
    chapo: 'Un assortiment uniquement salé pour ouvrir la réception : canapés, mini-clubs, wraps et mini-brochettes à savourer ensemble.',
    compo: [['Canapés saveurs régionales', 'Camembert de Normandie et pomme sur pain au malt · Saumon fumé et crème citronnée sur blini · Tomate, poivrons marinés et basilic · Flammekueche sur bretzel · Poivron au piment d’Espelette.'],
      ['Canapés végétariens', 'Mini-burger coriandre-yuzu · Sandwich aux légumes · Cake oignon, mascarpone-framboise · Financier tomate-ricotta · Blini à la crème de poivron.'],
      ['Mini-clubs & wraps', 'Clubs saumon fumé-aneth, comté-beurre aux noix, pesto-tomate · Wraps chèvre-légumes, saumon-ciboulette, poulet-poivrons, pastrami-moutarde.'],
      ['Mini-brochettes', 'Tomate confite et mozzarella : une bouchée fraîche pour compléter l’apéritif.'],
      /* que du salé (Jean-Luc, 2026-12-31) : pas de pièces sucrées dans cette formule */
      ['À compléter selon vos envies', 'Une formule légère pour commencer la réception : ajoutez des amuse-bouches ou des plateaux de charcuteries et de fromages.']],
    vignettes: ['/site/c/brochure/canapes-verrines.webp', '/site/c/brochure/brochettes-tomate-mozzarella.webp'] },
];

const MONDE = [
  { sous: 'buffet-antillais', titre: 'Buffet antillais', tags: ['Entrée · plat · dessert', 'Dès 5 personnes'], accroche: 'Les saveurs des Antilles, dans une ambiance chaleureuse.',
    chapo: 'Colombo de poulet parfumé, spécialités créoles et buffet généreux : partagez les saveurs des Antilles. Plusieurs formules : entrées seules, plat seul, entrée et plat, ou entrée, plat et dessert.',
    compo: [['Entrées · spécialités des Antilles', '4 pièces maison par personne : accras de morue, boudins créoles, samoussas aux légumes ou au poulet. Livrées avec piment et sauces.'],
      ['Plats · 2 choix maximum', 'Colombo de poulet · Colombo de porc · Curry d’agneau · Fricassée de chatrou · Coq roussi · Cuisse de poulet grillée ou boucanée · Rougail saucisse · Dombrés aux crevettes.'],
      ['Accompagnements · 2 choix maximum', 'Riz nature · Riz aux légumes · Gratin de bananes plantains · Gratin de christophines · Gratin de patates douces et giraumon · Gratin d’igname · Haricots rouges · Mini-brochette de banane.'],
      ['Desserts · 2 choix maximum', 'Salade de fruits exotiques · Flan coco · Gâteau roulé au coco · Sorbet coco maison · Blanc-manger coco · Gâteau à l’ananas.'],
      ['Aussi à l’unité', 'Accras, boudins, bokits, pâtés, crabe farci, coffret « Saveurs pays » : toutes nos spécialités antillaises se commandent aussi à la pièce.'],
      ['Personnel & pack traiteur', 'Le personnel de service et le pack traiteur sont à prévoir en option.']],
    /* pas le paysage déjà en tête de Saveurs du monde : une ambiance de buffet antillais (sa photo), puis acras et boudin (Jean-Luc, 2026-11-28) */
    photo: '/site/c/antilles-menus/buffet-colombo-chafing.webp', vignettes: ['/site/c/antilles-menus/accras-client-20261101.webp.webp', 'boudin-antillais-80-gr'] },
  { sous: 'paella-party', titre: 'Paëlla party', tags: ['400 g par personne', 'Livrée chaude'], accroche: 'Une paëlla dans les règles de l’art.',
    chapo: 'Le secret de notre recette ? L’équilibre entre le riz safrané, les épices, le poulet et les fruits de mer, relevé par notre touche maison. Anniversaire, repas entre amis ou événement d’entreprise : rassemblez vos invités autour d’une paëlla généreuse et colorée.',
    compo: [['Une recette généreuse', 'Oignons et petits pois · Poivrons rouges et verts · Poulet · Moules décortiquées · Calamars · Crevettes du Pacifique · Grosses moules de Nouvelle-Zélande · Chorizo · Riz safrané et mélange d’épices maison.'],
      ['Royale ou de la mer', 'Choisissez la paëlla royale ou la paëlla de la mer, selon vos envies.'],
      ['Livrée chaude', 'Nous livrons au jour et à l’heure convenus, sur Paris et toute l’Île-de-France.'],
      ['Dès 40 personnes : le service « zéro stress »', 'Chafing dishes professionnels et gels chauffants mis gracieusement à votre disposition. Notre livreur installe le matériel et lance le réchauffage ; nous reprenons tout le lendemain.'],
      ['Bon à savoir', 'L’installation du buffet est incluse dans le pack traiteur. Le personnel de service reste à prévoir en option.']],
    vignettes: ['paella-royale', 'paella-de-la-mer'] },
  { sous: 'couscous-party', titre: 'Couscous party', tags: ['1, 2 ou 3 viandes, ou végétarien', 'Dès 6 personnes'], accroche: 'Le goût du partage, la chaleur du Maghreb.',
    chapo: 'Semoule légère, légumes fondants, bouillon parfumé : notre couscous rassemble toutes les générations autour d’un plat généreux, préparé le jour de votre événement.',
    compo: [['Viandes au choix · 1, 2 ou 3 (le royal)', 'Agneau · Poulet · Merguez · Boulettes de bœuf.'],
      ['Légumes & semoule', 'Poivron, navet, fenouil, courgette, carotte, pois chiches et semoule de grain moyen, légère et bien détachée.'],
      ['Une préparation traditionnelle', 'Des produits frais et des légumes qui mijotent dans un bouillon parfumé aux épices orientales, préparés le jour même.'],
      ['Livraison, réchauffage & installation', 'Livré à température puis réchauffé sur place. Dès 40 personnes : mise en place du buffet, prêt des chafing dishes et reprise du matériel.'],
      ['En option · pâtisseries orientales', 'Miel, amandes, pistaches et fleur d’oranger pour finir en douceur.']],
    /* toutes les formules couscous (1 viande, 2 viandes, royal, végétarien) sont dans « Nos formules » sous la présentation (Jean-Luc, 2026-12-11) : vignettes du bas = garnitures */
    vignettes: ['brochette-agneau-couscous', 'tfaya-couscous'] },
  { sous: 'buffet-libanais', titre: 'Buffet libanais', tags: ['8 mezzés au choix', 'Formules avec plat et dessert'], accroche: 'Le Liban à partager, tout simplement.',
    chapo: 'Herbes fraîches, textures fondantes et bouchées dorées : composez votre assortiment de mezzés et offrez à vos invités un voyage gourmand aux accents du Liban.',
    compo: [['Mezzés froids', 'Houmous · Feuilles de vigne · Salade de boulgour · Fattouche · Roulade de feta · Roulade de zaatar · Moutabal · Taboulé · Caviar d’aubergine · Roulade de soujouk.'],
      ['Mezzés chauds', 'Kebbé végétarien · Kebbé à la viande · Fatayer aux épinards · Sanbousek · Falafel · Manakish zaatar · Fatayer au fromage · Rikakat au fromage.'],
      ['Plats', 'Chich taouk · Shawarma de poulet · Kefta · Aubergine fondante · Daoud bacha, et leurs versions vegan.'],
      ['Desserts', 'Baklawa · Mohallabieh · Meghli · Halawet el jibn · Osmaliyeh.'],
      ['Pack traiteur & personnel en option', 'Installation du buffet avec tables, nappages et décoration, service à l’assiette, mise en place des desserts et rangement.']],
    vignettes: ['houmous-libanais', 'falafel-libanais'] },
  { sous: 'buffet-chinois', titre: 'Buffet chinois', tags: ['6 pièces apéritives', 'Plat + accompagnement', 'Dès 5 personnes'], accroche: 'Une escapade gourmande aux saveurs de Chine.',
    chapo: 'Bouchées vapeur délicates, nems croustillants et plats généreux : offrez à vos invités un buffet varié, haut en saveurs et en convivialité.',
    compo: [['Entrées apéritives · 6 pièces par personne', 'Bouchées vapeur aux crevettes · Nems au poulet · Nems aux crevettes · Samoussas au bœuf et curry · Hacao aux crevettes.'],
      ['Plats · 2 choix maximum', 'Poulet à la citronnelle · Canard laqué · Porc au caramel · Crevettes à l’ail · Porc aigre-doux · Boulettes de poulet piquantes et sucrées.'],
      ['Accompagnements', 'Riz cantonais · Nouilles sautées aux légumes · Riz sauté aux légumes.'],
      ['Et toute notre carte', 'Potages, raviolis, plats et desserts : plus de cent spécialités chinoises se commandent aussi à l’unité.'],
      ['Livraison ou pack traiteur', 'Livré en barquettes isothermes avec conseils de réchauffage, ou présenté sur buffet avec chauffe-plats en inox. Personnel de service en option.']],
    /* rangée de chafing dishes, choisie par Jean-Luc le 2026-12-23 (Adobe Stock 454103353, licence achetée) */
    photo: '/site/c/brochure/buffet-chinois-chafing-dishes.webp', vignettes: ['canard-laque-chinois', 'nems-au-poulet-chinois'] },
  { sous: 'buffet-italien', titre: 'Buffet italien', tags: ['Entrée · plat · dessert', 'Dès 5 personnes'], accroche: 'La dolce vita à votre table.',
    chapo: 'Tomates parfumées, mozzarella di bufala, charcuteries généreuses et fromages italiens : offrez à vos invités un buffet ensoleillé, gourmand et convivial.',
    compo: [['Entrées', 'Tomates confites aux herbes · Brochettes de mozzarella di bufala et petites tomates · Cake jambon-olives · Gressins à l’huile d’olive · Olives noires et vertes.'],
      ['Grand plateau de charcuterie', 'Jambon Label Rouge, jambon de Parme, pavé au poivre, rôti de porc, mousse de canard au porto, coppa, rôti de bœuf et Spianata, avec pain baguette et tradition.'],
      ['Une salade au choix', 'Mini-pennes à l’italienne (tomates, mozzarella, basilic, olives) ou La Belle Toscane (conchiglie, poulet rôti, tomates cerises, fromage italien).'],
      ['Plateau de fromages', 'Taleggio · Provolone · Gorgonzola.'],
      ['En option', 'Lasagnes à la bolognaise au bœuf charolais et Parmigiano Reggiano, et nos desserts.']],
    /* Vistaprint 2026-12-11 : photo HD (Pexels 4087611, antipasti, fromages, carpaccio et pâtes) à la place de l'aperçu de vidéo trop petit */
    photo: px(4087611), vignettes: ['/site/c/italien22-produits/mini-pennes.webp.webp', '/site/c/italien22-produits/buffet-menu.webp.webp'] },
  { sous: 'buffet-indien', titre: 'Buffet indien', tags: ['Entrée · plat · dessert', 'Dès 5 personnes'], accroche: 'L’Inde, une invitation au partage.',
    chapo: 'Épices parfumées, currys onctueux et recettes généreuses : offrez à vos invités une escale haute en couleur, avec des options végétariennes.',
    compo: [['Entrées au choix', 'Samossas au poulet ou aux légumes · Oignon bhajia · Begnan pakora · Mix pakora · Chicken tandoori · Agneau tikka · Chicken tikka salade · Prawn salade · Kinkiri.'],
      ['Plats faits maison', 'Chicken tikka massala · Chicken shahi korma · Fish tikka malai · Prawn madras · Agneau shahi korma · Agneau madras · Crevettes massala.'],
      ['Accompagnements', 'Riz au safran · Riz kashmiri · Naans en option.'],
      ['Desserts · les douceurs des Indes', 'Gulab jamun · Malaï, flan indien à la rose · Lassi aux différents parfums.'],
      ['Toute la carte', 'Tandooris, biryanis, currys, naans… plus de quatre-vingts spécialités indiennes se commandent aussi à l’unité.']],
    /* Vistaprint 2026-12-11 : photo HD (Pexels 29850004, currys, naans, riz safrané) à la place de l'aperçu de vidéo trop petit */
    photo: px(29850004), vignettes: ['butter-chicken-indien', 'naan-indien'] },
  { sous: 'buffet-africain', titre: 'Buffet africain', tags: ['Entrée + plat ou plat + dessert', 'Dès 5 personnes'], accroche: 'Un voyage gourmand à partager.',
    chapo: 'Un plaisir pour les papilles, une invitation à voyager : épices et savoir-faire révèlent toute la richesse des saveurs africaines.',
    compo: [['Entrées · 2 choix', 'Accras de morue · Samoussas aux légumes ou à la viande · Pastels au poisson · Nems · Avocat aux crevettes · Salade piémontaise · Salade composée · Plateaux de charcuterie, de crevettes ou de saumon fumé.'],
      ['Plats mijotés · 2 choix maximum', 'Thiebou dien · Yassa · Mafé · Kédjénou · Saka saka · Ndolé · Tripes à la tomate · Pépé soupe · Mijoté de poulet aux bananes plantains.'],
      ['Ou grillades', 'Brochette de bœuf aux épices · Tilapia braisé · Poulet fermier braisé · Poisson capitaine frit.'],
      ['Accompagnements · 2 choix', 'Riz blanc · Alloco · Attiéké · Banane plantain ou igname vapeur · Foutou · Placali · Ablo · Bobolo · Chikwangue · Semoule.'],
      ['Desserts · 2 choix', 'Salade de fruits frais · Pyramide de fruits · Tarte tatin · Gâteau coco · Dégué · Plateaux de mangues ou d’ananas.']],
    /* Vistaprint 2026-12-11 : photo HD (Pexels 13971298, riz, bananes plantains et poulet en cocottes) à la place de l'aperçu de vidéo trop petit */
    photo: px(13971298), vignettes: ['poulet-yassa-300-g', 'alloco-300g-pers'] },
  /* Spécialités népalaises (PR #710), ajoutées à la brochure le 2026-12-10 */
  { sous: 'specialites-nepalaises', titre: 'Spécialités népalaises', photo: '/site/c/plateaux-repas/nepalais/momos-vapeur.webp', tags: ['À l’unité', 'Dès 5 portions'], accroche: 'Le Népal, une cuisine de montagne à partager.',
    chapo: 'Au Népal, on reçoit avec des momos, de petits raviolis cuits à la vapeur trempés dans une sauce tomate relevée. Une cuisine parfumée et généreuse, plus douce qu’on ne le croit, à mélanger sans hésiter avec nos plats indiens.',
    fiches: ['momos-indien', 'chow-chow-au-poulet-indien', 'daal-bhaat-tarkari-indien', 'bhutuwa-indien', 'cotelettes-d-agneau-nepalaises-indien', 'chicken-chilli-indien', 'chow-chow-vegetarien-indien'],
    vignettes: ['chow-chow-royal-indien', 'daal-bhaat-mashu-indien'] },
  { sous: 'specialites-japonaises', titre: 'Spécialités japonaises', photo: '/site/c/sushis-assortiment.webp' /* assortiment de sushis, pas le mont Fuji (Jean-Luc, 2026-11-28) */, tags: ['Plateaux prêts à présenter', 'Baguettes, sauces et wasabi offerts'], accroche: 'L’élégance du Japon à partager.',
    chapo: 'Sushis, makis et bouchées délicates : nous livrons de très beaux plateaux, prêts à poser sur votre table ou votre buffet, pour un repas ou un cocktail convivial.',
    fiches: ['plateau-japonais-75-pieces', 'plateau-japonais-38-pieces', 'plateau-de-luxe-42-pieces', 'plateau-japonais-36-pieces', 'plateau-californias-et-makis-40-pieces', 'plateau-sushi-tout-cuit-20-pieces', 'chef-sushi-a-domicile'],
    vignettes: ['plateau-japonais-75-pieces', 'chef-sushi-a-domicile'] },
];

const REPAS = { slug: 'repas-servi-a-table-elabore-par-le-chef', tags: ['6 entrées, 6 plats, 6 desserts au choix', 'Dès 20 personnes'], accroche: 'Un vrai repas de chef, servi à l’assiette.',
  chapo: 'Repas servi à table selon votre choix, proposé par le chef : à vous de sélectionner ce que vous désirez. Chaque convive est servi d’une entrée, d’un plat et d’un dessert parmi ceux que vous avez retenus.',
  compo: [['6 entrées au choix', 'Foie gras et douceur de figues, salade de jeunes pousses aux gambas, tartare de noix de Saint-Jacques, tartare de saumon, carpaccio de bœuf, carpaccio de tomates et burrata.'],
    ['6 plats au choix', 'Magret de canard, souris d’agneau confite, noix de Saint-Jacques, saumon au beurre blanc, blanquette de veau, rôti de bœuf, avec leurs accompagnements.'],
    ['6 desserts au choix', 'Paris-Brest praliné, millefeuille, opéra chocolat-café, entremets chocolat-praliné, douceur vanille-passion, entremets poire-caramel.'],
    ['Compris dans la prestation', 'Le chef, les nappages, les assiettes, les couverts, les serviettes et la verrerie.'],
    ['En option', 'Les boissons et le personnel de service.']],
  vignettes: ['souris-d-agneau-confite', 'plateau-de-fromages'] };

/* zone de livraison des plateaux repas (repris du flyer du 2026-12-08) : km depuis le laboratoire (x vers l'est, y vers le nord) */
const VILLES_ZONE = [
  { n: 'Massy', x: 4.3, y: 4.2, ancre: 'start' }, { n: 'Palaiseau', x: 2.45, y: 2.42, ancre: 'start' }, { n: 'Igny', x: 1.0, y: 5.0, ancre: 'end' },
  { n: 'Saclay', x: -2.98, y: 4.34, ancre: 'end' }, { n: 'Orsay', x: -1.82, y: 0.73, ancre: 'end' }, { n: 'Gif-sur-Yvette', x: -5.75, y: 0.9, ancre: 'start', dy: -2.6 },
  { n: 'Les Ulis', x: -3.15, y: -1.21, ancre: 'end' }, { n: 'Longjumeau', x: 6.2, y: 0.15, ancre: 'end' }, { n: 'Nozay', x: 2.3, y: -3.75, ancre: 'start' },
  { n: 'Marcoussis', x: 1.4, y: -5.7, ancre: 'start' },
];
function zoneLivraison() {
  const R = 50, k = R / 8;
  const villes = VILLES_ZONE.map(v => {
    const x = v.x * k, y = -v.y * k, dx = v.ancre === 'start' ? 2.4 : -2.4;
    const tx = v.dy ? x : x + dx, ty = v.dy ? y + v.dy : y + 1.6, an = v.dy ? 'middle' : v.ancre;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.1" class="pt"/><text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${an}" class="vl">${v.n}</text>`;
  }).join('');
  return `<div class="plr-zone"><svg viewBox="-58 -58 116 116" class="plr-carte"><circle cx="0" cy="0" r="${R + 6}" class="halo"/><circle cx="0" cy="0" r="${R}" class="z1"/><circle cx="0" cy="0" r="${R * 0.5}" class="anneau"/>${villes}<circle cx="0" cy="0" r="3.6" class="lab"/><circle cx="0" cy="0" r="1.6" class="lab2"/><text x="0" y="9" class="vl lab-t">Villebon</text></svg>
<div class="plr-txt"><p class="eyebrow or">Notre zone de livraison</p><h3>Livraison offerte dans notre zone, dès 3 plateaux</h3>
<p class="plr-villes">Villebon-sur-Yvette, Massy, Palaiseau, Saclay, Orsay, Les Ulis, Courtabœuf, Gif-sur-Yvette, Igny, Longjumeau, Nozay, Marcoussis…</p>
<p class="plr-loin"><b>Plus loin ?</b> Contactez-nous : nous pouvons aussi vous livrer.</p></div>
<ul class="plr-at"><li><b>Livré le matin</b>de 10 h à 12 h, au bureau</li><li><b>Bols kraft éco-responsables</b>qui passent au micro-ondes</li><li><b>Tout est fourni</b>couverts, serviette, condiments</li></ul></div>`;
}

const GRILLES = {
  entrees: { eyebrow: 'La carte Magnolia', titre: 'Nos entrées', intro: 'Ouvrez votre repas avec nos entrées fraîches et gourmandes. Entre terre et mer, des saveurs délicates pour régaler vos invités dès la première bouchée. 5 portions minimum du même choix, commande 4 jours à l’avance.',
    cle: 'carte-magnolia', classe: 'g-remplit g-entrees',
    /* bandeau = photo de Jean-Luc (Adobe Stock, achetée) : le chef dépose les pousses, cadrée pour montrer les doigts ET l'assiette entière (2026-12-11) */
    bandeauPhoto: '/site/c/brochure/entrees-chef-dressage.webp',
    items: ['carpaccio-de-tomates', 'tartare-de-noix-de-saint-jacques', 'tartare-de-saumon', 'carpaccio-de-boeuf', 'carpaccio-de-thon', 'foie-gras-et-douceur-de-figues', 'salade-de-jeunes-pousses-aux-gambas', 'le-trio-affine', 'menu-enfant-3-a-12-ans'] },
  desserts: { eyebrow: 'La carte Magnolia', titre: 'Nos desserts', bandeauPhoto: '/site/c/desserts-bandeau.webp', intro: 'Six desserts qui peuvent varier selon la saison, l’humeur du chef et surtout vos désirs. 5 portions minimum du même choix.',
    cle: 'carte-magnolia', classe: 'g-remplit g-desserts' /* bandeau à la hauteur de celui de Nos plats, page d'en face (Jean-Luc, 2026-12-11) */, items: ['paris-brest-praline', 'millefeuille-a-la-creme', 'opera-chocolat-cafe', 'entremets-chocolat-praline', 'douceur-vanille-passion', 'entremets-poire-caramel'] },
  coffrets: { eyebrow: 'Coffrets & plateaux', titre: 'Nos coffrets gourmands', intro: 'Faites voyager vos invités avec nos coffrets aux saveurs du monde, pour 8 à 10 personnes. À partager, ils sont le complément idéal de vos apéritifs et de vos buffets.',
    cle: 'coffrets-plateaux', items: ['le-coffret-antillais-saveurs-pays', 'coffret-italien-mamma-mia', 'coffret-libanais-du-chef-leon', 'coffret-chinois-aux-neuf-saveurs', 'coffret-mexicain', 'coffret-crudites-bio-du-jardin', 'coffret-fromages-de-nos-regions', 'coffret-fruits-frais', 'plateau-sushi-assortiment-95-pieces' /* ajouté le 2026-12-10 dans les coffrets (Jean-Luc) */] },
  plateaux: { eyebrow: 'Coffrets & plateaux', titre: 'Nos plateaux à partager', intro: 'Des plateaux généreux pour réunir vos invités autour de bouchées gourmandes : à l’apéritif, en cocktail ou au buffet, ils donnent à chaque réception le goût de la convivialité.',
    cle: 'coffrets-plateaux', items: ['plateau-de-20-mini-cheeseburgers', 'plateau-de-48-mini-wraps', 'plateau-de-80-mini-clubs', 'plateau-de-20-mini-bokits', 'plateau-de-charcuteries', 'plateau-de-fromages' /* grand plateau de sushis retiré des plateaux à partager le 2026-12-10 (reste sur la page japonaise) */] },
  boissons: { eyebrow: 'Les boissons de votre réception', titre: 'La cave de Magnolia', intro: 'Du vin au soft, en passant par les alcools : notre champagne de petit récoltant, une sélection de vins, nos open bars et nos barmans pour servir vos invités.',
    cle: 'boissons', cols: 3, items: ['champagne-andre-diligent', 'open-bar-vins-et-champagnes', 'nos-open-bars', 'bar-a-cocktails-4-h-au-cocktail', 'bar-a-shots-a-volonte-1-h-30', 'sangria-maison-au-litre', 'chateau-minuty-prestige-rose', 'jean-des-valanges-chardonnay-blanc', 'livraison-de-glacons-sac-de-20-kg'] },
  /* Ajouts du 2026-12-10 (brochure remise à jour pour l'impression Vistaprint) */
  menus: { eyebrow: 'La carte Magnolia', titre: 'Nos menus servis à table', intro: 'Quatre menus servis à l’assiette, de l’esprit bistrot au grand repas à la française : un menu pour toute la table, dès 10 personnes.',
    cle: 'carte-magnolia', cols: 2, prix: true, bandeau: true, classe: 'g-remplit', items: ['menu-bistrot', 'menu-gourmet', 'menu-prestige', 'menu-excellence'] },
  vegetarien: { eyebrow: 'Végétarien & végane', titre: 'Nos cocktails et buffets végétariens', intro: 'Sans viande ni poisson, et même 100 % végétal : des formules complètes pour que tous vos invités se régalent. Et plus de cent recettes végétariennes à l’unité, dans toutes nos spécialités du monde.',
    cle: 'traiteur-vegetarien-vegan', cols: 2, prix: true, bandeauPhoto: 'https://images.pexels.com/photos/32121345/pexels-photo-32121345.jpeg?auto=compress&cs=tinysrgb&w=2400' /* buffet de légumes colorés (Pexels 32121345) */, classe: 'g-remplit', items: ['cocktail-vegane-15-pieces', 'petit-cocktail-vegetarien-14-pieces-salees', 'grand-cocktail-dinatoire-vegetarien-sale-et-sucre', 'buffet-vegetarien'] },
  /* Plateaux repas (Jean-Luc, 2026-12-11) : bandeau photo comme les autres pages + zone de livraison (8 km seulement sur les imprimés, jamais de km ni de forfait) ; 6 exemples */
  plateauxRepas: { eyebrow: 'Au bureau', titre: 'Nos plateaux repas', intro: 'Le déjeuner de vos équipes, livré au bureau. Quelques exemples de notre carte, qui change régulièrement : scannez le QR code pour voir tous les plateaux du moment.',
    cle: 'plateaux-repas', sansQr: true, plusCle: 'plateaux-repas', classe: 'g-remplit g-plr', max: 6, bandeauPhoto: '/site/c/plateaux-repas/bols-kraft/bandeau-bols-kraft.webp', bas: () => zoneLivraison(),
    prendre: 6 /* les 6 premiers en ligne : une fiche masquée laisse sa place à la suivante */,
    items: ['plateau-repas-prestige', 'plateau-repas-bistrot-du-chef', 'plateau-repas-jardin-potager', 'plateau-repas-case-creole', 'plateau-repas-jardin-de-canton', 'plateau-repas-palais-de-jaipur', 'plateau-repas-saveurs-de-beyrouth', 'plateau-repas-panier-de-bambou', 'plateau-repas-fleur-de-kyoto', 'plateau-repas-riviera', 'plateau-repas-fiesta-de-valence'] },
  petitsDej: { eyebrow: 'Pour bien commencer la journée', titre: 'Nos petits-déjeuners', intro: ['Réunions matinales, séminaires, journées de formation ou accueil de vos invités : le petit-déjeuner donne le ton de toute la journée. Nous livrons des buffets gourmands et soignés, dressés pour être servis dès l’arrivée de vos convives, à partir de 20 personnes.',
      'Mini viennoiseries, café, thé et jus de fruits : choisissez l’accueil café pour recevoir simplement, la pause café pour une courte réunion, le petit-déjeuner classique pour l’essentiel, ou le petit-déjeuner luxe pour recevoir comme à l’hôtel. Livraison 7 j/7 sur Paris et toute l’Île-de-France, et un serveur peut s’occuper du service sur place.'],
    cle: 'petits-dejeuners', cols: 4, bandeau: true, bandeauPhoto: '/site/c/bandeaux-lp/petits-dejeuners-croissants.webp' /* café, croissants et jus d'orange : on reconnaît tout de suite un petit-déjeuner (Jean-Luc, 2026-12-10 : l'ancien bandeau, distributeur de jus, ne se comprenait pas) */, classe: 'g-pdj', prix: true, items: [
      { slug: 'accueil-cafe-ou-petit-dejeuner-de-base', texte: 'Café, thés, jus de fruits, eaux et 2 mini viennoiseries pur beurre par personne : l’accueil du matin simple et généreux, livré et installé.' },
      { slug: 'pause-cafe', texte: 'Café, thé et jus d’orange, avec des mini viennoiseries : la pause qui relance une réunion, un séminaire ou une formation.' },
      { slug: 'petit-dejeuner-classique', texte: 'Café et thé Earl Grey à volonté, eaux plate et gazeuse, jus d’orange et de pomme, 2 mini viennoiseries par personne. Thermos et percolateurs fournis, installation comprise.' },
      { slug: 'petit-dejeuner-luxe', texte: 'Une version plus généreuse, avec plus de choix et de douceurs, pour recevoir vos invités comme à l’hôtel.' }] },
  salees1: { eyebrow: 'Animations culinaires', titre: 'Nos animations salées', intro: 'Du spectacle, des saveurs et de la convivialité : nos animations culinaires éveillent les papilles et réunissent vos invités autour d’un moment gourmand.',
    cle: 'animations-salees', cols: 2, items: ['bar-a-saumon-fume', 'bar-a-foie-gras', 'bar-a-huitres', 'saint-jacques-a-la-plancha', 'animation-ti-punch-acras-et-boudins', 'animation-barbecue'] },
  salees2: { eyebrow: 'Animations culinaires', titre: 'Le spectacle en cuisine', intro: 'Burgers, pâtes, pizzas ou sushis préparés sous les yeux de vos invités : une animation qui fait toujours son effet.',
    cle: 'animations-salees', cols: 2, items: ['stand-a-burgers', 'bar-a-pates', 'bar-a-burrata', 'animation-pates-a-la-meule-de-parmesan', 'pizzaiolo-a-domicile', 'chef-sushi-a-domicile'] },
  sucrees: { eyebrow: 'Animations gourmandes', titre: 'Nos animations sucrées', intro: 'Des animations gourmandes pour petits et grands : offrez à vos invités une pause conviviale, festive et pleine de douceur.',
    cle: 'douceurs', items: ['buffet-tout-sucre', 'crepes-a-volonte', 'animation-de-gaufre', 'brioche-perdue', 'animation-barbe-a-papa-a-volonte', 'animation-pop-corn', 'animation-fontaine-a-chocolat', 'animation-sorbet-coco-a-l-antillaise', 'stand-de-churros'] },
  corbeilles: { eyebrow: 'Desserts & pâtisseries', titre: 'Corbeilles de fruits & pâtisseries', intro: 'Des compositions fraîches et généreuses à offrir ou à partager, et des petites pâtisseries pour toutes les envies sucrées.',
    cle: 'douceurs', items: ['corbeille-fruits-de-saison', 'corbeille-exotique', 'corbeille-gourmande', 'corbeille-prestige', 'corbeille-love', 'plateau-de-fruits-secs', 'petits-fours-sucres', 'macarons-36-pieces', 'macarons-72-pieces'] },
  gateaux: { eyebrow: 'Desserts & pâtisseries', titre: 'Nos gâteaux & pièces montées', intro: 'Des gâteaux à partager pour vos moments de fête, et des créations spectaculaires pour les grands événements de la vie.',
    cle: 'douceurs', items: ['fraisier-32-parts', 'framboisine-32-parts', 'gateau-chocolat-32-parts', 'tarte-duo-chocolat-10-parts', 'craqueline-16-parts', 'croquant-caramel-16-parts', 'piece-montee-romantica', 'piece-montee-bella-rosa', 'croquembouche-50-parts-200-choux'] },
  indisp1: { eyebrow: 'Notre service location', titre: 'Les indispensables', intro: 'Packs traiteur, vaisselle, tireuse à bière, photo booth et mobilier : tout ce qu’il faut pour une réception réussie, livré et repris par nos équipes.',
    cle: 'indispensables', items: ['petit-pack-traiteur-eco-responsable', 'grand-pack-traiteur-vaisselle-en-dur', 'vaisselle-complete', 'notre-tireuse-a-bieres', 'notre-photo-booth', 'tente-de-reception-4-4-m', 'tables-rectangulaires-2-m-0-60-m', 'nappage-170-250-cm', 'mange-debout'] },
  indisp2: { eyebrow: 'Notre service location', titre: 'Mobilier, verrerie & matériel', intro: 'Des équipements pour composer votre réception dans les moindres détails.',
    cle: 'mobilier-a-la-location', items: ['chaise-pliante-de-luxe-en-velours-bordeaux', 'verres-a-vin', 'flutes-a-champagne', 'verres-tumbler', 'set-de-vaisselle-dessert-par-personne', 'decoration', 'materiel-traiteur', 'chauffeur-prive-berlines-et-vans', 'livre-d-or-audio-telephone-a-messages'] },
  personnel: { eyebrow: 'Nos équipes à votre service', titre: 'Le personnel de votre réception', intro: 'Des professionnels à vos côtés, du premier accueil au dernier service. Minimum 4 heures par personne, heures supplémentaires au même tarif horaire.',
    cle: 'personnel', items: ['personnel-de-service-polyvalent', 'maitre-d-hotel', 'barman', 'grilladin', 'pizzaiolo-personnel', 'regisseur', 'animateur-trice-animations-sucrees-et-salees', 'vigile'] },
  son: { eyebrow: 'Son, lumière & images', titre: 'Donnez le ton de votre événement', intro: 'DJ professionnel, jeux de lumière, sonorisation, écrans : une ambiance sur mesure, installée et réglée par nos équipes.',
    cle: 'musique-animations', items: ['dj-forfait-4-heures', 'dj-forfait-7-heures', 'jeux-de-lumiere', 'ambiance-lumiere-et-sonorisation', 'ecran-led', 'ecran-videoprojecteur', 'videoprojecteur-xgimi', 'enceinte-bose-s1-pro', 'enceinte-bose-l1-pro'] },
  live: { eyebrow: 'Nos animations musicales', titre: 'La musique en live', intro: 'Saxophone, piano, voix, jazz ou grande formation : la musique live donne le ton à votre événement.',
    cle: 'musique-animations', items: ['formule-live-band', 'saxophoniste-2-heures', 'pianiste', 'chanteurs-et-chanteuses', 'duo-guitare-voix-2-45-min', 'duo-flaming-soul', 'jazz-soliste', 'jazz-trio', 'jazz-quatuor'] },
  surprendre: { eyebrow: 'Nos artistes & intervenants', titre: 'L’art de surprendre', intro: 'Magie, mentalisme, caricature ou show : des artistes qui créent la surprise et font parler de votre soirée longtemps après.',
    cle: 'musique-animations', items: ['animation-drag-queen', 'magicien-1-h-30', 'faux-serveur', 'mentaliste-2-30-min', 'caricaturiste-1-h-30', 'ventriloque-2-30-min', 'contorsionniste-2-4-min', 'diseuse-de-bonne-aventure-1-heure', 'hermine-animatrice-pour-les-enfants-de-3-a-8-ans'] },
  jeux: { eyebrow: 'Jeux & animations', titre: 'Faites jouer vos invités', intro: 'Casino, blind test, karaoké, jeux géants ou borne photo : des animations qui rassemblent tous les âges.',
    cle: 'musique-animations', items: ['casino', 'blind-test', 'karaoke', 'escape-game', 'videobooth-a-360', 'puissance-4-geant', 'taureau-mecanique', 'baby-foot-bonzini-b90', 'animations-pour-enfants'] },
};

/* ---------------- rendu ---------------- */
/* année de la couverture (Jean-Luc, 2026-12-24 : « 2027 ») : dès le 1er décembre, celle de l'année qui vient */
function anneeBrochure(d = new Date()) { return d.getFullYear() + (d.getMonth() === 11 ? 1 : 0); }
function html(c, opts = {}) {
  const R = c.reglages || {};
  const base = String(opts.base || '').replace(/\/+$/, '');
  const lien = cle => `${base}/b/${cle}`;
  const vis = x => x && x.statut !== 'masque';
  const P = slug => { const p = c.bySlug.get(slug); return vis(p) && c.rubriques.some(r => r.slug === p.rubrique && vis(r)) ? p : null; };
  const rub = slug => c.rubriques.find(r => r.slug === slug && vis(r));
  const sous = slug => { for (const r of c.rubriques) { const s = (r.sous || []).find(x => x.slug === slug && vis(x)); if (s) return s; } return null; };
  const photo = (x, alt = '', cls = '') => x ? `<img src="${esc(x)}" alt="${esc(alt)}"${cls ? ` class="${cls}"` : ''}>` : '<div class="noimg"></div>';
  const vignette = v => v.startsWith('/') ? v : photoDe(P(v));
  const tel = R.telephone || '07 63 66 98 92', telHref = 'tel:' + tel.replace(/\s/g, '');
  const site = (R.entreprise && R.entreprise.siteInternet) || 'magnoliatraiteur.fr';
  const siteTxt = String(site).replace(/^https?:\/\//, '').replace(/\/$/, '');
  const qr = (cle, taille = 'm', legende = 'Voir le prix') => `<a class="qr qr-${taille}" href="${esc(lien(cle))}">${qrSvg(lien(cle))}${legende ? `<span>${esc(legende)}</span>` : ''}</a>`;

  const pages = []; /* [{ id, html(n) }] */
  const dejaVues = new Set();
  const sommaire = [];
  const pageDe = {}; /* numéro de page de chaque formule (liens internes de la carte du monde) */
  const ajoute = (fn, titreSommaire, niveau = 2) => { const n = pages.length + 1; pages.push(fn); if (titreSommaire) sommaire.push({ n, t: titreSommaire, niveau }); return n; };
  const pied = n => `<footer class="pg-f"><span>Magnolia Traiteur · <a href="${esc(telHref)}">${esc(tel)}</a> · <a href="${esc(lien('accueil'))}">${esc(siteTxt)}</a> · <a class="pf-env" href="${esc(lien('envoyer'))}">Envoyer cette brochure ↗</a></span><b>${n}</b></footer>`;

  /* Bulles de champagne dans les deux flûtes de la couverture (Jean-Luc, 2026-12-11 : « on a l'impression que le champagne est éventé »).
     Contour du liquide visible (hors des doigts) des deux flûtes de devant, en % de la page (couverture-toast.webp).
     En ligne, les bulles remontent (animation CSS) ; dans le PDF (média print), elles restent fixes, réparties dans le verre. */
  const bullesCouverture = () => {
    const FLUTES = [
      [[47.6, 28.4], [51.9, 28.4], [52.3, 31.8], [50.9, 32.4], [48.6, 29.3]],
      [[52.8, 26.6], [60.1, 26.4], [60.5, 29.8], [55.5, 31.0], [53.1, 34.0]]
    ];
    let graine = 7;
    const hasard = () => { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; };
    const dedans = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    return FLUTES.map(P => {
      const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      /* quelques colonnes de bulles (comme dans un vrai verre) + des bulles isolées */
      const colonnes = Array.from({ length: 4 }, () => x0 + .5 + hasard() * (x1 - x0 - 1));
      const bulles = [];
      for (let n = 0; bulles.length < 24 && n < 2000; n++) {
        const x = hasard() < .7 ? colonnes[Math.floor(hasard() * colonnes.length)] + (hasard() - .5) * .6 : x0 + hasard() * (x1 - x0);
        const y = y0 + .3 + hasard() * (y1 - y0 - .5);
        if (!dedans(x, y, P)) continue;
        const t = .22 + hasard() * .4; /* taille en mm : plus grosses en remontant */
        const d = 2.2 + hasard() * 2.6, r = -hasard() * d;
        bulles.push(`<i style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;width:${t.toFixed(2)}mm;height:${t.toFixed(2)}mm;animation-duration:${d.toFixed(2)}s;animation-delay:${r.toFixed(2)}s"></i>`);
      }
      return `<div class="couv-bulles" aria-hidden="true" style="clip-path:polygon(${P.map(([x, y]) => `${x}% ${y}%`).join(',')})">${bulles.join('')}</div>`;
    }).join('');
  };
  /* 1. couverture */
  const chiffres = (R.accueil && R.accueil.chiffres) || [];
  const note = (R.avisGoogle && R.avisGoogle.note) || '4,9';
  /* couverture : des amis qui trinquent au champagne (photo choisie par Jean-Luc le 2026-12-24, Adobe Stock 285437691, licence achetée) ; le fond de lumières est prolongé en haut, derrière le logo */
  ajoute(n => `<section class="pg couv couv-claire" id="p${n}">${photo('/site/c/brochure/couverture-toast.webp', 'Des amis qui trinquent au champagne', 'couv-img')}
${bullesCouverture()}
<div class="couv-voile"></div>
<a class="couv-env" href="${esc(lien('envoyer'))}">Envoyer cette brochure ↗</a>
<div class="couv-h"><img class="couv-mono" src="/brand/monogramme.svg" alt=""><p class="couv-marque">MAGNOLIA TRAITEUR<small>Traiteur · Événementiel</small></p></div>
<div class="couv-b"><p class="eyebrow or">La brochure ${anneeBrochure()}</p>
<h1>Vos événements privés<br>et professionnels</h1>
<p class="couv-sous">Plus de 200 idées pour recevoir : traiteur français, saveurs du monde, animations salées et sucrées, boissons, personnel, location, musique et lieux de réception.</p>
<ul class="couv-chiffres"><li><b>${esc(note)}/5</b><span>note Google</span></li><li><b>800</b><span>prestations par an</span></li><li><b>7 j/7</b><span>livraison sur Paris et toute l’Île-de-France</span></li></ul>
<div class="couv-qr">${qr('accueil', 'l', '')}<p><b>Tous nos prix sont en ligne</b>Scannez ou cliquez les QR codes de cette brochure : ils ouvrent la page du site, avec les photos, le prix à jour et la commande.<a href="${esc(telHref)}">${esc(tel)}</a></p></div></div></section>`);

  /* Photos détourées sur fond blanc pour la brochure (Jean-Luc, 2026-12-10) */
  const EQUIPE_FOND_BLANC = { 'Stéphanie de Campos': '/site/c/brochure/equipe-stephanie-de-campos-blanc.webp', 'Liam Bernard': '/site/c/brochure/equipe-liam-2027.webp' /* photo choisie par Jean-Luc le 2026-12-24, brochure seulement */ };
  /* 2. édito + équipe + mode d'emploi */
  const equipe = (R.equipe || []).filter(e => e && e.photo).slice(0, 4); /* toute l'équipe de La maison, Stéphanie et Liam compris (Jean-Luc, 2026-12-10) */
  ajoute(n => `<section class="pg edito" id="p${n}"><div class="pg-in">
<p class="eyebrow">Magnolia Traiteur</p><h2>Votre événement, de A à Z.</h2>
<p class="lead">Le goût de recevoir, l’art de vous réunir. Anniversaire, mariage, fête de famille, séminaire, salon ou soirée d’entreprise : nous imaginons, cuisinons, livrons et servons vos réceptions, avec une seule demande et un seul interlocuteur du début à la fin.</p>
<div class="edito-eq">${equipe.map(e => `<figure>${photo(EQUIPE_FOND_BLANC[e.nom] || e.photo, e.nom)}<figcaption><b>${esc(String(e.nom || '').trim().split(/\s+/)[0])}</b>${esc(e.role || '')}</figcaption></figure>`).join('')}
<div class="edito-mot"><p>« Nous mettons tout notre savoir-faire au service de votre réception : des saveurs généreuses, des idées pour surprendre vos invités, et une équipe qui s’occupe de tout pour que vous profitiez pleinement de votre événement. »</p><p class="sig">L’équipe Magnolia</p></div></div>
<h3 class="titre-or">Comment utiliser cette brochure</h3>
<ol class="etapes"><li><b>1</b><span><strong>Choisissez</strong>Feuilletez nos univers : cocktails, buffets du monde, animations, boissons, personnel, location et lieux.</span></li>
<li><b>2</b><span><strong>Scannez ou cliquez</strong>Chaque QR code ouvre la bonne page du site : photos, composition, prix toujours à jour et minimum de commande.</span></li>
<li><b>3</b><span><strong>Composez</strong>Ajoutez vos coups de cœur à votre sélection, en ligne, en quelques clics.</span></li>
<li><b>4</b><span><strong>Recevez votre devis</strong>Nous vous répondons très vite avec un devis complet, à signer en ligne.</span></li></ol>
<ul class="chiffres">${(chiffres.length ? chiffres : [{ valeur: note + '/5', label: 'Sur Google' }, { valeur: '800', label: 'prestations par an' }]).slice(0, 4).map(x => `<li><b>${esc(x.valeur)}</b><span>${esc(x.label)}</span></li>`).join('')}</ul>
</div>${pied(n)}</section>`);

  /* 3. sommaire (rempli à la fin) */
  const nSommaire = ajoute(null);

  /* ouverture de chapitre */
  const ouverture = (num, titre, texte, ph, cle, contenu, classe = '') => ajoute(n => `<section class="pg ouv${classe && ' ' + classe}" id="p${n}">${photo(ph, titre, 'ouv-img')}
<div class="ouv-b"><p class="ouv-num">${num}</p><h2>${esc(titre)}</h2><p>${esc(texte)}</p>
<div class="ouv-pied"><ul>${contenu.map(t => `<li>${esc(t)}</li>`).join('')}</ul>${cle ? qr(cle, 'm', 'Voir sur le site') : ''}</div></div>${pied(n)}</section>`, titre, 1);

  /* contenu des menus en liste à puces (Jean-Luc, 2026-11-28) : « A · B · C » → une puce par élément ; une phrase seule reste un paragraphe */
  const puces = x => {
    const l = String(x || '').split(/\s+·\s+/).map(t => t.trim().replace(/\.$/, '')).filter(Boolean);
    return l.length > 1 ? `<ul class="puces">${l.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p>${esc(x)}</p>`;
  };
  /* page formule : grande photo, composition, QR à la place du prix */
  const formule = (d, eyebrow) => {
    const p = d.slug ? P(d.slug) : null, s = d.sous ? sous(d.sous) : null;
    if (d.slug && !p) return; if (d.sous && !s) return;
    const titre = d.titre || (p ? coupeTitre(p.titre)[0] : s.nom) /* nombre de pièces : déjà dans les pastilles de la page */, cle = d.slug || d.sous;
    const ph = d.photo || (p ? photoDe(p) : (s.bandeauPhoto || s.photo));
    let vign = (d.vignettes || []).map(vignette).filter(Boolean).slice(0, 2);
    let ph2 = ph;
    if (ph2 && dejaVues.has(ph2) && vign.length) { ph2 = vign[0]; vign = vign.slice(1).concat(ph); }
    dejaVues.add(ph2);
    let compo = d.compo || [];
    if (d.fiches) compo = d.fiches.map(P).filter(Boolean).map(f => [f.titre, court(f.extrait || (f.description || [])[0] || '', 190), f.slug]);
    pageDe[cle] = pages.length + 1;
    if (p) montres.add(p.slug);
    compo.forEach(x => x[2] && montres.add(x[2]));
    ajoute(n => `<section class="pg form" id="p${n}"><div class="form-ph"${d.cadrage ? ` style="--cadrage:${d.cadrage}"` : ''}>${photo(ph2, titre)}<div class="form-voile"></div><div class="form-t"><p class="eyebrow or">${esc(eyebrow)}</p><h2>${esc(titre)}</h2></div></div>
<div class="pg-in form-in"><div class="form-intro"><p class="accroche">${esc(d.accroche || '')}</p><ul class="tags">${(d.tags || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
<p class="chapo">${esc(d.chapo || '')}</p>
<div class="compo">${compo.map(([t, x, slug]) => `<div class="compo-b"><h4>${slug ? `<a href="${esc(lien(slug))}">${esc(t)} ↗</a>` : esc(t)}</h4>${puces(x)}</div>`).join('')}</div>${(d.inline || []).length ? `<div class="f-inline"><h3 class="titre-or">Nos formules</h3><div class="f-inl${d.inline.length === 4 ? ' f-inl4' : ''}">${d.inline.map(p => `<a class="f-inl-c" href="${esc(lien(p.slug))}">${photo(photoDe(p), p.titre)}<span><b>${esc(p.titre)}</b><i>Voir le prix ↗</i></span>${qrSvg(lien(p.slug))}</a>`).join('')}</div></div>` : ''}</div>
<div class="form-bas">${qr(cle, 'l', '')}<div class="form-bas-t"><b>Le prix, les photos et la commande</b><span>Scannez ce QR code avec l’appareil photo de votre téléphone, ou cliquez dessus : vous arrivez directement sur la page du site.</span><a href="${esc(lien(cle))}">Voir sur le site →</a></div>${vign.map(v => `<div class="form-vg">${photo(v)}</div>`).join('')}</div>${pied(n)}</section>`, d.sommaire || titre);
  };

  /* page grille : une vignette par fiche, chacune avec son QR code */
  /* prix de tri (formules du moins cher au plus cher, « Sur devis » à la fin : règle Jean-Luc du 2026-12-09) */
  const prixDe = p => (p && p.prixCents != null && p.prixCents > 0 ? p.prixCents : Infinity);
  const parPrixB = L => L.slice().sort((a, b) => prixDe(a) - prixDe(b));
  const montres = new Set(); /* fiches déjà présentes dans la brochure (pour les pages « Et aussi ») */
  /* page grille : une vignette par fiche, chacune avec son QR code ; au-delà d'une page, la suite sur la page suivante */
  const grille = g => {
    const textes = {}; for (const x of g.items) if (x && x.texte) textes[x.slug] = x.texte;
    let items = g.items.map(x => typeof x === 'string' ? x : x.slug).map(P).filter(Boolean);
    if (g.prix) items = parPrixB(items);
    if (g.prendre) items = items.slice(0, g.prendre);
    if (!items.length) return;
    items.forEach(p => montres.add(p.slug));
    const cols = g.cols || 3;
    const r = rub(g.cle);
    const bandeau = (g.bandeauMosaique && g.bandeauMosaique[0]) || g.bandeauPhoto || (g.bandeau && r ? (r.bandeauPhoto || r.photo) : '');
    const parPage = g.max || (cols === 2 ? 6 : 9);
    for (let i = 0; i < items.length; i += parPage) {
      const morceau = items.slice(i, i + parPage), suite = i > 0;
      const bd = suite ? '' : bandeau;
      ajoute(n => `<section class="pg grille g${cols}${bd ? ' avec-bandeau' : ''}${g.classe ? ' ' + g.classe : ''}" id="p${n}">${bd ? (g.bandeauMosaique ? `<div class="g-bandeau g-mosaique">${g.bandeauMosaique.map(src => photo(src, g.titre)).join('')}</div>` : `<div class="g-bandeau">${photo(bd, g.titre)}</div>`) : ''}<div class="pg-in">
<header class="g-h"><div><p class="eyebrow">${esc(g.eyebrow)}</p><h2>${esc(g.titre)}${suite ? ' <small class="g-suite">(suite)</small>' : ''}</h2>${suite ? '' : [].concat(g.intro || []).map(t => `<p class="intro">${esc(t)}</p>`).join('')}</div>${g.cle ? qr(g.cle, g.sansQr ? 'm' : 's', g.sansQr ? 'Toute la carte' : 'Tout voir') : ''}</header>
<div class="cartes">${morceau.map(p => `<article class="carte"><div class="carte-ph">${photo(photoDe(p), p.titre)}${g.sansQr ? '' : qr(p.slug, 's', '')}</div><div class="carte-b"><h3>${g.sansQr ? titreHtml(p.titre) : `<a href="${esc(lien(p.slug))}">${titreHtml(p.titre)}</a>`}</h3><p>${esc(textes[p.slug] || court(p.extrait || (p.description || [])[0] || '', cols === 2 ? 230 : 140))}</p>${g.sansQr ? '' : `<a class="voir" href="${esc(lien(p.slug))}">Voir le prix sur le site ↗</a>`}</div></article>`).join('')}</div>${!suite && g.bas ? g.bas() : ''}
</div>${pied(n)}</section>`, suite || g.noSom ? null : g.titre);
    }
  };
  /* formules d'une spécialité du monde (« Nos buffets » du site), du moins cher au plus cher (ajout du 2026-12-10) */
  const formulesDe = d => {
    const s = d.sous && sous(d.sous); if (!s || d.fiches) return [];
    const dejaPage = new Set([...(d.vignettes || [])]);
    return parPrixB(c.produits.filter(p => p.sous === s.slug && vis(p) && P(p.slug) && rangementDe(p) === 'buffets' && photoDe(p) && !dejaPage.has(p.slug)));
  };
  /* peu de formules (3 au plus) : sous la présentation, et la page d'en face = grande photo en fond perdu (Jean-Luc, 2026-12-10) */
  const pagePhoto = (src, legende) => ajoute(n => `<section class="pg photo-pleine" id="p${n}">${photo(src, legende)}<div class="pp-voile"></div>${legende ? `<p class="pp-legende">${esc(legende)}</p>` : ''}${pied(n)}</section>`);
  const formulesMonde = (d, L) => {
    const s = sous(d.sous); if (!s || L.length < 2) return;
    if (L.length <= 3 || (PHOTO_PLEINE[d.sous] && L.length <= 4)) return;
    grille({ eyebrow: 'Saveurs du monde', titre: `${d.titre || s.nom} : nos formules`, intro: 'Du moins cher au plus cher : scannez le QR code d’une formule pour voir sa composition, son prix et la commander.', cle: s.slug, prix: true, noSom: true, max: 6, cols: L.length === 4 ? 2 : 3 /* 4 formules = 2 × 2, sans trou blanc */,
      bandeauPhoto: BANDEAU_FORMULES[d.sous], classe: 'g-formules g-remplit', items: L.map(p => p.slug) });
  };
  /* « Et aussi » : les fiches d'une rubrique (avec photo) qui ne sont encore sur aucune page de la brochure (ajout du 2026-12-10) */
  const etAussi = (rubs, eyebrow, titre, intro, photoFin) => {
    let L = c.produits.filter(p => rubs.includes(p.rubrique) && vis(p) && P(p.slug) && !montres.has(p.slug) && photoDe(p) && !/sur-mesure|sac-isotherme/.test(p.slug));
    if (!L.length) return;
    /* jamais une vignette seule sur une page : les 1 ou 2 dernières laissent la place à une grande photo (Jean-Luc, 2026-12-11) */
    const reste = L.length % 9;
    if (photoFin && L.length > 9 && reste && reste <= 2) L = L.slice(0, L.length - reste);
    grille({ eyebrow, titre, intro, cle: rubs[0], noSom: true, items: L.map(p => p.slug) });
    if (photoFin) {
      pagePhoto(photoFin[0], photoFin[1]);
      /* la grande photo toujours sur la page de gauche (Jean-Luc, 2026-12-24) : tombée à droite, elle passe devant la dernière page de fiches */
      if (pages.length % 2) pages.push(...pages.splice(-2).reverse());
    }
  };

  /* ---------- chapitre 1 : le traiteur français ---------- */
  ouverture('01', 'Le traiteur français', 'Du petit-déjeuner au dîner : cocktails déjeunatoires ou dînatoires, buffets généreux et repas servis à table, des recettes de tradition et des bouchées raffinées préparées pour vos invités.', '/site/c/brochure/chef-gants-dressage.webp' /* gros plan de mains gantées qui dressent un plat : jamais de bras poilus sur les pages traiteur (Jean-Luc, 2026-11-28) */, 'cocktails-buffets', ['Nos petits-déjeuners', 'Nos cocktails & buffets français', 'La carte Magnolia : repas servi à table, entrées, plats, desserts']);
  /* les petits-déjeuners ouvrent l'offre traiteur : c'est le premier moment de la journée (Jean-Luc, 2026-11-28) */
  grille(GRILLES.petitsDej);
  /* formules du moins cher au plus cher (règle Jean-Luc du 2026-12-09), comme sur le site */
  for (const d of FRANCAIS.slice().sort((a, b) => prixDe(P(a.slug)) - prixDe(P(b.slug)))) formule(d, 'Cocktails & buffets français');
  grille(GRILLES.vegetarien);
  /* La carte Magnolia : le repas servi à table la présente, puis ses entrées, ses plats et ses desserts (Jean-Luc, 2026-11-28) */
  grille(GRILLES.menus);
  formule(REPAS, 'La carte Magnolia');
  grille(GRILLES.entrees);
  const gammes = [['Gamme Tradition', ['boeuf-bourguignon', 'lasagnes-a-la-bolognaise', 'tartiflette', 'saute-de-veau-aux-champignons', 'roti-de-porc', 'parmentier-de-canard']],
    ['Gamme Gourmet', ['blanquette-de-veau', 'filet-mignon-de-porc-sauce-moutarde', 'paupiette-de-veau-sauce-forestiere', 'confit-de-canard', 'dos-de-cabillaud-sauce-citronnee', 'roti-de-boeuf']],
    ['Gamme Prestige', ['magret-de-canard-et-sa-sauce', 'saumon-sauce-beurre-blanc', 'noix-de-saint-jacques-sauce-cremeuse', 'souris-d-agneau-confite']]];
  const accomp = ['Pommes de terre grenaille rôties', 'Gratin dauphinois', 'Purée maison', 'Écrasé de pommes de terre', 'Haricots verts', 'Carottes glacées', 'Champignons poêlés', 'Légumes rôtis', 'Légumes de saison', 'Fondue de poireaux', 'Riz basmati', 'Riz pilaf', 'Risotto aux légumes', 'Tagliatelles fraîches', 'Jeunes pousses', 'Roquette, parmesan et tomates cerises'];
  ajoute(n => `<section class="pg carte-pl avec-bandeau" id="p${n}"><div class="g-bandeau">${photo(px(5638535), 'Nos plats')}</div><div class="pg-in">
<header class="g-h"><div><p class="eyebrow">La carte Magnolia</p><h2>Nos plats</h2><p class="intro">Trois gammes, Tradition, Gourmet et Prestige : recettes conviviales ou assiettes raffinées, en buffet ou servies à table. Les accompagnements sont compris. 5 portions minimum du même choix.</p></div></header>
<div class="gammes">${gammes.map(([t, L]) => { const ps = L.map(P).filter(Boolean); return `<div class="gamme"><div class="gamme-h"><h3>${esc(t)}</h3>${qr(ps[0] ? ps[0].slug : 'carte-magnolia', 's', 'Voir les prix')}</div><ul>${ps.map(p => `<li>${photo(photoDe(p), p.titre)}<a href="${esc(lien(p.slug))}">${esc(p.titre)}</a></li>`).join('')}</ul></div>`; }).join('')}</div>
<div class="accomp"><h3 class="titre-or">Nos accompagnements, compris dans le prix du plat</h3><p>${accomp.map(esc).join(' · ')}</p><p class="petit">Pour les repas servis à table : un plat unique pour tous les convives, avec jusqu’à deux accompagnements. Des adaptations pour les régimes particuliers peuvent être prévues dans votre devis.</p></div>
</div>${pied(n)}</section>`, 'La carte Magnolia : nos plats');
  /* les desserts ferment la carte, après tout le salé (Jean-Luc, 2026-11-28) */
  grille(GRILLES.desserts);

  /* ---------- chapitre 2 : saveurs du monde ---------- */
  const sm = rub('saveurs-du-monde');
  if (sm) {
    const ss = MONDE.map(d => sous(d.sous)).filter(Boolean);
    /* photos pleine page choisies par Jean-Luc (2026-12-24), toujours sur la page de gauche, le texte à droite : un buffet avant la carte
       du monde, une paëlla avant la page Paëlla party (Adobe Stock 69060208), le couscous avant Couscous party. Le buffet antillais
       et ses formules sont en vis-à-vis. */
    pagePhoto('/site/c/brochure/cocktails-buffet-chauffant.webp', 'Des buffets généreux, à partager');
    ajoute(n => `<section class="pg monde" id="p${n}"><div class="monde-ph">${carteMonde(ss, slug => pageDe[slug] ? '#p' + pageDe[slug] : lien(slug))}<div class="monde-titre"><p class="eyebrow or">02 · Saveurs du monde</p><h2>Cocktails & buffets du monde</h2></div><p class="monde-aide">Cliquez sur le pays de votre choix</p></div><div class="pg-in">
<h3 class="monde-h3">${esc(NOMBRES[ss.length] || String(ss.length))} traiteurs, une seule maison</h3>
<p class="lead">Un monde de saveurs, une même attention. Choisissez l’univers culinaire qui vous ressemble : notre équipe vous accompagne pour composer un menu et un service adaptés à votre réception.</p>
<div class="monde-g">${ss.map(s => `<div class="monde-t">${photo(s.photo && !/\.mp4$/.test(s.photo) ? s.photo : s.bandeauPhoto, s.nom)}<a class="monde-n" href="${esc(lien(s.slug))}"><b>${esc(s.nom)}</b><i>Voir le prix ↗</i></a>${qr(s.slug, 'xs', '')}</div>`).join('')}</div>
</div>${pied(n)}</section>`, 'Saveurs du monde', 1);
    for (const d of MONDE) {
      if (d.sous === 'paella-party' && sous(d.sous)) pagePhoto('/site/c/brochure/paella-pleine-page.webp', 'La paëlla, généreuse et colorée');
      const L = formulesDe(d), peu = L.length >= 2 && (L.length <= 3 || (PHOTO_PLEINE[d.sous] && L.length <= 4)); /* jusqu'à 4 sous la présentation quand la page d'en face est une grande photo (couscous) */
      if (PHOTO_PLEINE[d.sous] && L.length <= 4 && sous(d.sous)) pagePhoto(PHOTO_PLEINE[d.sous][0], PHOTO_PLEINE[d.sous][1]);
      formule(peu ? { ...d, inline: L } : d, 'Saveurs du monde');
      if (peu) L.forEach(p => montres.add(p.slug));
      formulesMonde(d, L);
    }
  }
  /* fruits de mer */
  const gl = rub('grand-large');
  if (gl) {
    const fdm = [['huitres-pleine-mer', '6 pièces'], ['huitres-utah-beach', '6 pièces'], ['huitres-gillardeau-n-3', '6 pièces'], ['praires', '6 pièces'], ['langoustines-cuites', '2 pièces'], ['crevettes-roses-bio-de-madagascar', '6 pièces'], ['crevettes-grises', '100 g'], ['bulots-cuits', '300 g'], ['homard-europeen-de-bretagne', '450 à 500 g'], ['demi-homard-europeen-de-bretagne', '200 à 250 g'], ['tourteau-entier-cuit', 'environ 560 g'], ['demi-tourteau-cuit', 'environ 280 g'], ['oursin-selon-la-saison', 'à l’unité'], ['saumon-fume-maison', '200 g'], ['oeufs-de-saumon', '100 g'], ['caviar-imperial-francais', '50 g'], ['anchois-marines', '120 g'], ['tarama', '90 g'], ['tarama-de-cabillaud', '90 g'], ['pot-de-tarama-d-oursins', '90 g'], ['blinis', '25 pièces']]
      .map(([s, q]) => [P(s), q]).filter(x => x[0]);
    ajoute(n => `<section class="pg form" id="p${n}"><div class="form-ph">${photo(gl.bandeauPhoto || gl.photo, 'Plateaux de fruits de mer')}<div class="form-voile"></div><div class="form-t"><p class="eyebrow or">Au grand large</p><h2>Plateaux de fruits de mer</h2></div></div>
<div class="pg-in form-in"><div class="form-intro"><p class="accroche">Le savoir-faire du poissonnier Marc Auguet, l’attention du traiteur.</p><ul class="tags"><li>Poissonnier depuis 1975</li><li>Marchés de Saxe et Monge</li></ul></div>
<p class="chapo">La passion des beaux produits de la mer rencontre l’art de recevoir : huîtres, langoustines, crevettes, homard ou tourteau, présentés sur un lit de glace pilée avec citron et rince-doigts, prêts à prendre place sur votre table ou votre buffet. Composez votre plateau selon vos envies et le nombre de vos invités. Commande au moins 4 jours à l’avance.</p>
<div class="fdm-zone"><a class="fdm-ph" href="${esc(lien('grand-large'))}">${photo('/site/plateau-fruits-de-mer.webp', 'Plateau de fruits de mer sur son présentoir')}</a><div class="fdm">${fdm.map(([p, q]) => `<a href="${esc(lien(p.slug))}"><b>${esc(p.titre)}</b><i>${esc(q)}</i></a>`).join('')}</div></div></div>
<div class="form-bas">${qr('grand-large', 'l', '')}<div class="form-bas-t"><b>Composez votre plateau en ligne</b><span>Scannez ou cliquez : choisissez vos produits, voyez les prix à jour et ajoutez-les à votre sélection.</span><a href="${esc(lien('grand-large'))}">Voir sur le site →</a></div></div>${pied(n)}</section>`, 'Plateaux de fruits de mer');
  }

  /* ---------- chapitre 3 : coffrets, plateaux, boissons ---------- */
  ouverture('03', 'Coffrets, plateaux & boissons', 'Des coffrets à partager, des plateaux généreux, notre cave et nos open bars.', '/site/c/brochure/coffrets-a-partager.webp' /* photo choisie par Jean-Luc (2026-12-24) */, 'coffrets-plateaux', ['Nos coffrets gourmands', 'Nos plateaux à partager', 'La cave de Magnolia'], 'ouv-haute');
  grille(GRILLES.coffrets); grille(GRILLES.plateaux); grille(GRILLES.plateauxRepas); grille(GRILLES.boissons);

  /* ---------- chapitre 4 : animations & douceurs ---------- */
  ouverture('04', 'Animations & douceurs', 'Des stands qui font le spectacle, des douceurs pour petits et grands, des corbeilles de fruits et des gâteaux de fête.', '/site/c/brochure/barbecue-convives.webp' /* photo choisie par Jean-Luc (2026-12-24) */, 'animations-salees', ['Nos animations salées', 'Nos animations sucrées', 'Corbeilles de fruits & pâtisseries', 'Gâteaux & pièces montées'], 'ouv-haute ouv-tres-haute');
  grille(GRILLES.salees1); grille(GRILLES.salees2); grille(GRILLES.sucrees); grille(GRILLES.corbeilles); grille(GRILLES.gateaux);
  etAussi(['animations-salees', 'douceurs'], 'Animations & douceurs', 'Et aussi', 'D’autres idées gourmandes pour votre réception : chaque QR code ouvre la fiche, avec ses photos et son prix.', ['/site/c/brochure/churros-pleine-page.webp' /* churros, photo choisie par Jean-Luc (2026-12-24) */, 'Une touche sucrée pour finir la fête']);

  /* ---------- chapitre 5 : votre réception de A à Z ---------- */
  ouverture('05', 'Votre réception, dans les moindres détails', 'Location, personnel, son, lumière, musique, artistes et lieux de réception : une seule demande pour tout organiser.', '/site/c/brochure/service-coupe-champagne.webp' /* photo choisie par Jean-Luc (2026-12-24) */, 'indispensables', ['Les indispensables & la location', 'Le personnel de réception', 'Son, lumière, musique & artistes', 'Nos lieux de réception', 'Commander & livraison']);
  grille(GRILLES.indisp1); grille(GRILLES.indisp2); grille(GRILLES.personnel); grille(GRILLES.son); grille(GRILLES.live); grille(GRILLES.surprendre); grille(GRILLES.jeux);
  etAussi(['indispensables', 'mobilier-a-la-location'], 'Notre service location', 'Et aussi, à la location', 'Vaisselle, matériel de cuisine et petits équipements : tout ce qu’il faut, livré et repris par nos équipes.');
  etAussi(['musique-animations'], 'Musique & animations', 'Et aussi, pour animer la soirée', 'Jeux, lumières, souvenirs et animations pour petits et grands.');

  /* lieux */
  /* page Lieux (Jean-Luc, 2026-11-28) : aucun lieu nommé, un texte qui donne envie, 4 photos d'ambiance (péniche, loft, lieu atypique,
     château) qui ouvrent chacune sa fiche, et surtout le QR code du moteur de recherche. L'adresse du moteur se change sans toucher
     au code : variable BROCHURE_LIEUX_URL (par ex. Je Privatise plus tard), sinon la page Lieux du site. */
  const rechLieux = /^https?:\/\//.test(opts.lieuxUrl || '') ? opts.lieuxUrl : lien('lieux');
  const avecPhoto = c.lieux.filter(vis).filter(l => photoDe(l));
  const prisL = new Set();
  /* les plus belles photos d'abord (choisies le 2026-11-28), sinon le premier lieu du bon genre */
  const choixL = [['Péniche', 'peniche-notre-dame-de-paris', /p[ée]niche|bateau|yacht/i], ['Loft', 'le-loft-montmartre', /loft/i],
    ['Lieu atypique', 'le-petit-paris-cache', /atypique|cach[ée]|rooftop|appartement|salle/i], ['Château & demeure', 'manoir-celle-saint-cloud', /ch[âa]teau|manoir|demeure|domaine|jardin/i]]
    .map(([t, pref, re]) => { const l = avecPhoto.find(x => x.slug === pref && !prisL.has(x.slug)) || avecPhoto.find(x => !prisL.has(x.slug) && re.test([x.slug, x.nom, x.type].join(' '))); if (l) prisL.add(l.slug); return l ? [t, l] : null; }).filter(Boolean);
  ajoute(n => `<section class="pg lieux-pg" id="p${n}"><div class="pg-in">
<p class="eyebrow">Lieux de réception</p><h2>Le lieu de votre événement</h2>
<div class="lieux-txt"><p class="lead">Un lieu à la hauteur de votre événement : c’est souvent le cadre qui fait la moitié du souvenir.</p>
<p>Péniche amarrée sur la Seine, loft baigné de lumière, appartement avec terrasse, lieu atypique qui surprend vos invités ou château au milieu des arbres : pour un anniversaire, un mariage, un séminaire ou une soirée d’entreprise, chaque réception mérite son décor. Depuis des années, nous livrons et servons nos réceptions dans des lieux d’Île-de-France que nous connaissons bien, avec leurs accès, leurs cuisines et leurs petites contraintes.</p>
<p>Pour trouver le vôtre, nous avons créé un <strong>moteur de recherche des lieux</strong> : indiquez la localisation, le nombre d’invités, le type de lieu et le type d’événement, et découvrez en quelques secondes les lieux qui vous correspondent, avec leurs photos, leur capacité et leurs équipements.</p>
<p>Vous avez trouvé ? Ajoutez le lieu à votre sélection avec le traiteur, les boissons, le personnel et les animations : vous recevez <strong>un seul devis</strong>, et un seul interlocuteur s’occupe de tout, de la visite jusqu’au jour J.</p></div>
${choixL.length ? `<div class="lieux-mos">${choixL.map(([t, l]) => `<a href="${esc(lien(l.slug))}">${photo(photoDe(l), t)}<span>${esc(t)}</span></a>`).join('')}</div>` : ''}
</div><div class="form-bas lieux-cta"><a class="qr qr-l" href="${esc(rechLieux)}">${qrSvg(rechLieux)}</a><div class="form-bas-t"><b>Trouvez le lieu qui correspondra à votre demande</b><span>Scannez ce QR code avec l’appareil photo de votre téléphone, ou cliquez dessus : vous arrivez directement sur notre moteur de recherche des lieux.</span><a href="${esc(rechLieux)}">Rechercher un lieu →</a></div></div>${pied(n)}</section>`, 'Nos lieux de réception');

  /* commander & livraison */
  /* à gauche de « Commander » : une cliente enthousiaste qui commande sur son ordinateur, au lieu d'une page « Vos notes » (Jean-Luc, 2026-12-11 ; Pexels 35184613, ale.studio_17) */
  ajoute(n => `<section class="pg photo-pleine pp-commande" id="p${n}">${photo(px(35184613), 'Commandez en quelques clics')}<div class="pp-voile"></div><p class="pp-legende">Commandez en quelques clics</p>${pied(n)}</section>`);
  ajoute(n => `<section class="pg cmd" id="p${n}"><div class="pg-in">
<p class="eyebrow">Simple et rapide</p><h2>Commander, en toute sérénité</h2>
<ol class="etapes grandes"><li><b>1</b><span><strong>Votre sélection</strong>Sur le site, ajoutez vos prestations à « Ma sélection » : le total s’affiche, livraison comprise.</span></li>
<li><b>2</b><span><strong>Votre demande</strong>Indiquez la date, le lieu et le nombre d’invités : une seule demande pour tout votre événement.</span></li>
<li><b>3</b><span><strong>Votre devis</strong>Nous vous envoyons un devis complet par e-mail et par SMS, à signer en ligne.</span></li>
<li><b>4</b><span><strong>Le jour J</strong>Nous livrons, installons, servons et reprenons le matériel : vous profitez de vos invités.</span></li></ol>
<div class="cmd-2"><div class="cmd-b"><h3 class="titre-or">Nos zones de livraison</h3><p><strong>Livraison 7 j/7 sur Paris et toute l’Île-de-France.</strong> Les frais de livraison dépendent de la distance et du montant de votre commande : ils sont calculés automatiquement sur le site. Plus loin, consultez-nous.</p>${qr('zone-de-livraison', 'm', 'Nos zones')}</div>
<div class="cmd-b"><h3 class="titre-or">Une question, un conseil ?</h3><p>Notre équipe vous répond du lundi au samedi et vous aide à composer votre événement selon vos envies et votre budget.</p><p class="cmd-tel"><a href="${esc(telHref)}">${esc(tel)}</a><a href="mailto:${esc(R.email || 'infos@magnoliatraiteur.fr')}">${esc(R.email || 'infos@magnoliatraiteur.fr')}</a></p>${qr('contact', 'm', 'Nous écrire')}</div></div>
<p class="petit">Les prix, les minimums de commande et la composition de chaque prestation sont indiqués sur le site et confirmés dans votre devis. Allergènes : merci de nous contacter pour toute question.</p>
</div>${pied(n)}</section>`, 'Commander & livraison');

  /* brochure agrafée : un nombre de pages multiple de 4 (Vistaprint refuse 66 pages). Les photos pleine page des pages 21 et 24 donnent 68 ;
     s'il en manque un jour, l'impression est complétée par des pages « Vos notes » avant le dos. */
  if (opts.multiple4) while ((pages.length + 1) % 4) ajoute(n => `<section class="pg notes" id="p${n}"><div class="pg-in"><p class="eyebrow">Votre réception</p><h2>Vos notes</h2><div class="notes-l">${'<i></i>'.repeat(22)}</div></div>${pied(n)}</section>`);
  /* dos */
  ajoute(n => `<section class="pg dos" id="p${n}"><div class="dos-in"><img class="couv-mono" src="/brand/monogramme.svg" alt=""><p class="couv-marque">MAGNOLIA TRAITEUR<small>Traiteur · Événementiel</small></p>
<p class="dos-slogan">${esc(R.slogan || 'Des saveurs, des idées, votre événement.')}</p>
<div class="dos-qr">${qr('accueil', 'xl', '')}<p>Scannez pour découvrir tout le site<br><a href="${esc(lien('accueil'))}">${esc(siteTxt)}</a></p></div>
<ul class="dos-c"><li><a href="${esc(telHref)}">${esc(tel)}</a></li><li class="dos-livr">Livraison 7 j/7 sur Paris et toute l’Île-de-France</li><li><a href="mailto:${esc(R.email || 'infos@magnoliatraiteur.fr')}">${esc(R.email || 'infos@magnoliatraiteur.fr')}</a></li><li>${esc(R.adresse || '')}</li><li>${esc(R.horaires || '')}</li></ul>
<p class="dos-m">${esc(R.mentionPied || '')}</p></div></section>`);

  /* sommaire */
  pages[nSommaire - 1] = n => `<section class="pg som" id="p${n}"><div class="pg-in"><p class="eyebrow">Magnolia Traiteur</p><h2>Sommaire</h2><p class="lead">Cliquez sur une rubrique pour y aller directement.</p>
<ol class="som-l">${sommaire.map(x => `<li class="niv${x.niveau}"><a href="#p${x.n}"><span>${esc(x.t)}</span><i></i><b>${x.n}</b></a></li>`).join('')}</ol></div>
<div class="som-plus"><p class="eyebrow">Et aussi, en ligne</p><ul>${[['avis', 'Tous nos avis', 'Ce que disent nos clients'], ['instagram', 'Notre Instagram', '@magnoliatraiteur'], ['blog-entreprises', 'Nos reportages entreprises', 'Séminaires, soirées, inaugurations'], ['blog-maison', 'La maison Magnolia', 'Nos coulisses et nos nouveautés']].map(([k, t, st]) => `<li>${qr(k, 'xs', '')}<a href="${esc(lien(k))}"><b>${esc(t)}</b><span>${esc(st)}</span></a></li>`).join('')}</ul></div>${pied(n)}</section>`;

  const corps = pages.map((fn, i) => fn(i + 1)).join('\n');
  const enLigne = opts.barre !== false; /* sinon : la version « impression » que l'on photographie pour le PDF */
  /* en ligne (mode catalogue) : les photos se chargent au fil des pages, les grandes photos Pexels en 1 200 px de large suffisent à l'écran */
  const corpsEcran = () => corps.replace(/<img /g, '<img loading="lazy" ').replace(/(images\.pexels\.com[^"]*?[?&;]w=)(\d+)/g, (m, d, w) => d + Math.min(+w, 1200));
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const description = 'Plus de 200 idées pour vos événements privés et professionnels, à feuilleter page par page.';
  const haut = () => `<div class="cat" id="cat" data-sommaire="${nSommaire}" hidden>
<header class="cat-h"><a class="cat-b cat-ret" href="/">← Le site</a><div class="cat-marque">MAGNOLIA<small>Traiteur · Événementiel</small></div>
<button type="button" class="cat-b" id="cat-som">${ic('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>')}<span>Sommaire</span></button>
<button type="button" class="cat-b" id="cat-loupe" aria-pressed="false">${ic('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/>')}<span>Agrandir</span></button>
${opts.pdf ? `<a class="cat-b" href="${esc(opts.pdf)}" download="Brochure-Magnolia-Traiteur.pdf">${ic('<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>')}<span>Télécharger le PDF</span></a><a class="cat-b cat-imp" href="${esc(opts.pdf)}" target="_blank" rel="noopener"><span>Imprimer</span></a>` : ''}
<button type="button" class="cat-b or" id="cat-envoyer">Envoyer</button></header>
<main class="cat-m"><div class="cat-zone" id="cat-zone"><div class="cat-cale" id="cat-cale"><div class="cat-livre" id="cat-livre"></div></div></div>
<button type="button" class="cat-fl" id="cat-prec" aria-label="Page précédente">${ic('<path d="m15 5-7 7 7 7"/>')}</button><button type="button" class="cat-fl" id="cat-suiv" aria-label="Page suivante">${ic('<path d="m9 5 7 7-7 7"/>')}</button></main>
<div class="cat-p"><label>Page <input id="cat-n" type="number" inputmode="numeric" min="1" max="${pages.length}" value="1"> <span id="cat-reste">sur ${pages.length}</span></label><p class="cat-aide">Tournez les pages avec les flèches ou en faisant glisser la page.</p></div>
</div>
<dialog class="cat-env" id="cat-env" aria-labelledby="cat-env-t"><button type="button" id="cat-ferme" aria-label="Fermer">×</button><h2 id="cat-env-t">Envoyer la brochure</h2><p>Votre correspondant reçoit un lien et feuillette la brochure sur son téléphone ou son ordinateur.</p>
<label class="cat-choix"><input type="radio" name="cat-quoi" id="cat-tout" checked> Depuis la couverture</label><label class="cat-choix"><input type="radio" name="cat-quoi" id="cat-cette"> <span id="cat-cette-t">Ouverte à cette page</span></label>
<button type="button" class="cat-b or" id="cat-part" hidden>Partager avec un contact</button>
<div class="cat-moyens"><a class="cat-b" id="cat-mail" href="mailto:">E-mail</a><a class="cat-b" id="cat-sms" href="sms:">SMS</a><a class="cat-b" id="cat-wa" href="https://wa.me/" target="_blank" rel="noopener">WhatsApp</a></div>
<div class="cat-copie"><input id="cat-lien" readonly aria-label="Lien de la brochure"><button type="button" class="cat-b" id="cat-copie">Copier le lien</button></div></dialog>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1${enLigne ? ', viewport-fit=cover' : ''}">
<title>Brochure Magnolia Traiteur</title><meta name="robots" content="noindex">
${enLigne ? `<meta name="description" content="${description}"><meta name="theme-color" content="#14291f">
<meta property="og:type" content="website"><meta property="og:site_name" content="Magnolia Traiteur"><meta property="og:title" content="La brochure Magnolia Traiteur"><meta property="og:description" content="${description}"><meta property="og:image" content="${esc(base)}/site/c/brochure/partage-brochure.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<script>document.documentElement.className='cat-js'</script>` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@300;400;500;600&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/brochure.css?v=${opts.v || ''}"></head>
<body class="brochure">${enLigne ? haut() : ''}
${enLigne ? corpsEcran() : corps}
${enLigne ? `<script src="/js/brochure.js?v=${opts.v || ''}"></script>` : ''}
</body></html>`;
}

module.exports = { anneeBrochure, PHOTO_GRAND_COCKTAIL, html, pageEnvoyer, cible, qrSvg, sansPrix, court, FRANCAIS, MONDE, GRILLES, REPAS };
