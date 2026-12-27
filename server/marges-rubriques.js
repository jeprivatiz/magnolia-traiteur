'use strict';
/* Marge moyenne des rubriques et spécialités, de la meilleure à la moins bonne (Jean-Luc 2026-12-27 : « classe les rubriques
   avec les meilleures marges » sur l'écran Bons d'achat) — INTERNE, jamais montré au client.
   Même moyenne que Statistiques et Catalogue (margeCatalogue), avec ce qui la rend peu sûre :
   prix d'achat manquants, estimés (fiches techniques) ou tous calculés au même pourcentage, produits vendus sous leur prix d'achat.
   Une marge connue sur moins de la moitié des produits n'est pas classée (fiable: false, en fin de liste). */
const { margeCatalogue } = require('./statistiques');

const taux = p => 100 * (p.prixCents - p.coutCents) / p.prixCents;
const connu = p => p.prixCents > 0 && p.coutCents != null && p.coutCents !== '';

/* nombre de produits qui ont la même marge, à 0,3 point près */
function memeMarge(t) {
  const s = [...t].sort((a, b) => a - b);
  let mieux = 0;
  for (let i = 0, j = 0; j < s.length; j++) { while (s[j] - s[i] > 0.6) i++; mieux = Math.max(mieux, j - i + 1); }
  return mieux;
}

function margeDe(prods, estimes = new Set()) {
  const L = prods.filter(p => p.statut !== 'masque'), m = margeCatalogue(L);
  const C = L.filter(connu), perte = C.filter(p => p.coutCents >= p.prixCents), T = C.filter(p => p.coutCents < p.prixCents).map(taux).sort((a, b) => a - b);
  const q = x => Math.round(T[Math.round((T.length - 1) * x)]);
  const nbEst = C.filter(p => estimes.has(p.id) || estimes.has(p.slug)).length, meme = memeMarge(T);
  return {
    pct: m.pct, total: L.length, connus: C.length, sansAchat: m.sansAchat, fiable: m.pct != null && C.length * 2 >= L.length,
    de: T.length > 2 ? q(0.1) : null, a: T.length > 2 ? q(0.9) : null,
    estimes: nbEst, calcules: T.length >= 8 && meme * 2 >= T.length ? meme : 0,
    perte: perte.map(p => String(p.titre || '').replace(/\*\*/g, '')).slice(0, 5),
  };
}

const parMarge = (a, b) => (b.marge.fiable - a.marge.fiable) || ((b.marge.pct ?? -1) - (a.marge.pct ?? -1));

/* rubriques : [{ slug, nom, sous: [{ slug, nom }] }] → les mêmes, avec `marge`, classées ; + les meilleures, spécialités comprises */
function classer(rubriques, produits, estimes) {
  const l = rubriques.map(r => ({
    ...r, marge: margeDe(produits.filter(p => p.rubrique === r.slug || (p.autresRubriques || []).includes(r.slug)), estimes),
    sous: (r.sous || []).map(s => ({ ...s, marge: margeDe(produits.filter(p => p.rubrique === r.slug && (p.sous === s.slug || (p.autresSous || []).includes(s.slug))), estimes) })).sort(parMarge),
  })).sort(parMarge);
  const meilleures = l.flatMap(r => (r.sous.length ? r.sous : [r])).filter(x => x.marge.fiable).sort(parMarge).slice(0, 5).map(x => ({ slug: x.slug, nom: x.nom, pct: x.marge.pct }));
  return { rubriques: l, meilleures };
}

module.exports = { classer, margeDe, memeMarge };
