'use strict';
/* Photos « façon diapo PowerPoint » sous le devis (Jean-Luc, 2026-12-02) : une grande photo + deux petites, juste après
   les totaux, pour donner envie de signer. Choisies automatiquement d'après les produits du devis (photos des fiches du
   catalogue, la nourriture d'abord, les lignes les plus importantes d'abord) ; le commercial peut les changer ou les retirer
   dans l'écran Devis (champ `photosDevis` du devis : { masque: true } ou { choix: [src, src, src] }). */
const { coupeTitre } = require('./util');
const fs = require('fs'), path = require('path');

/* même photo enregistrée sous deux noms (ex. antilles-site/… et antilles-unit/…) : reconnue à sa taille exacte */
const PUB = path.join(__dirname, '..', 'public'), _cle = new Map();
const cle = src => {
  if (_cle.has(src)) return _cle.get(src);
  let k = src;
  if (/^\/site\//.test(src)) try { k = 'taille:' + fs.statSync(path.join(PUB, decodeURI(src.split('?')[0]))).size; } catch (e) { /* fichier absent : nom gardé */ }
  _cle.set(src, k); return k;
};

/* photos à ne jamais montrer : vignette « photo à venir », dessins, captures d'écran */
const bonne = src => typeof src === 'string' && /^(\/(?!\/)|https:\/\/)[^\s"'<>]+$/.test(src) && !/photo-a-venir|\.svg(\?|$)|\/media\/capture|logo/i.test(src);
/* Jamais de bouteilles sur un devis (Jean-Luc, 2026-12-16 : « ça fait très cheap ») : ni sodas, ni eaux, ni jus, ni vins,
   bières ou alcools ; seul le champagne est permis. Les photos de plats passent avant tout. */
const CHAMPAGNE = /champagne|diligent/i;
const BOUTEILLE = /\/site\/c\/cave\/|coca-?cola|pepsi|soda|orangina|schweppes|perrier|evian|cristaline|pellegrino|tropicana|limonade|canette/i;
const sansBouteille = p => !p || p.rubrique !== 'boissons' || CHAMPAGNE.test([p.slug, p.titre, p.rangement].join(' '));
const photoPermise = src => !BOUTEILLE.test(src) || CHAMPAGNE.test(src);
/* la nourriture d'abord ; boissons et animations ensuite ; personnel / musique ; matériel et livraison en dernier */
const RANG = { boissons: 1, 'animations-salees': 1, douceurs: 0, personnel: 2, 'musique-animations': 2, indispensables: 3, 'mobilier-a-la-location': 3, lieux: 4 };
const rang = p => Math.min(...[p.rubrique, ...(p.autresRubriques || [])].map(r => RANG[r] ?? 0));
const nomDe = p => coupeTitre(p.titre || '')[0].replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*·.*$/, '').trim();

/* produits du devis rangés du plus « montrable » au moins montrable */
function produitsDuDevis(c, lignes) {
  const par = new Map();
  for (const l of lignes || []) {
    if (!l || l.type === 'titre' || !l.produit || /^lieu-/.test(String(l.produit)) || l.livraison || l.unite === 'km') continue;
    const p = c.bySlug?.get(l.produit) || (c.produits || []).find(x => x.slug === l.produit);
    if (!p || !sansBouteille(p)) continue;
    const poids = Math.abs(Math.round((l.puCents || 0) * (+l.qte || 0)));
    par.set(p.slug, { p, poids: (par.get(p.slug)?.poids || 0) + poids });
  }
  return [...par.values()].sort((a, b) => rang(a.p) - rang(b.p) || b.poids - a.poids).map(x => x.p);
}

/* toutes les photos possibles des produits du devis (pour le choix du commercial) */
function candidats(c, lignes) {
  const vus = new Set(), L = [];
  for (const p of produitsDuDevis(c, lignes)) for (const ph of p.photos || []) {
    if (!bonne(ph?.src) || !photoPermise(ph.src) || vus.has(cle(ph.src))) continue;
    vus.add(cle(ph.src)); L.push({ src: ph.src, titre: nomDe(p), produit: p.slug });
  }
  return L;
}

/* choix automatique : la 1re photo de chaque produit (dans l'ordre ci-dessus), puis les 2es photos s'il en manque */
function auto(c, lignes, n = 3) {
  const prods = produitsDuDevis(c, lignes), vus = new Set(), L = [];
  for (let k = 0; k < 4 && L.length < n; k++) for (const p of prods) {
    if (L.length >= n) break;
    const ph = (p.photos || []).filter(x => bonne(x?.src) && photoPermise(x.src))[k];
    if (!ph || vus.has(cle(ph.src))) continue;
    vus.add(cle(ph.src)); L.push({ src: ph.src, titre: nomDe(p), produit: p.slug });
  }
  return L;
}

/* photos montrées sous un devis : [] = pas de bloc */
function photosDuDevis(c, d) {
  const P = d.photosDevis || {};
  if (P.masque) return [];
  const a = auto(c, d.lignes, 6);
  const choix = (Array.isArray(P.choix) ? P.choix : []).filter(x => bonne(x) && photoPermise(x)).slice(0, 3);
  if (!choix.length) return a.slice(0, 3);
  const tous = candidats(c, d.lignes);
  const deCat = src => { const p = (c.produits || []).find(x => (x.photos || []).some(ph => ph?.src === src)); return p ? { src, titre: nomDe(p), produit: p.slug } : { src, titre: '' }; };
  const L = choix.map(src => tous.find(x => x.src === src) || deCat(src));
  for (const x of a) { if (L.length >= 3) break; if (!L.some(y => cle(y.src) === cle(x.src))) L.push(x); }
  return L.slice(0, 3);
}

/* titre de la diapo : « Un avant-goût de · Votre mariage » */
function legende(d) {
  const t = String(d.evenement?.type || '').trim().slice(0, 60);
  return { sur: 'Un avant-goût de', titre: /^autre$/i.test(t) ? 'Votre événement' : t ? 'Votre ' + t.charAt(0).toLowerCase() + t.slice(1) : 'Votre réception' };
}

module.exports = { photosDuDevis, candidats, auto, legende, bonne, photoPermise };
