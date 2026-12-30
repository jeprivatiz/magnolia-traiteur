'use strict';
/* Catalogue en mémoire (relu après chaque modification du back-office). */
const { norm } = require('./util');
const { finAtteinte, prochaineFin } = require('./noel');
/* offre de saison (champ `finLe`, ex. Menu de Noël) : passée la date, la fiche ou la rubrique est traitée comme masquée */
const finie = x => (finAtteinte(x) ? { ...x, statut: 'masque', finie: true } : x);

/* position d'une prestation dans une rubrique : le numéro choisi au back-office (champ ordres[rubrique]), sinon après les
   prestations numérotées, dans l'ordre habituel (champ ordre) */
const ordreDans = (p, r) => p?.ordres?.[r] != null && Number.isFinite(+p.ordres[r]) ? +p.ordres[r] : 1000 + (+p?.ordre || 0);
/* Classement par prix (Jean-Luc, 2026-12-09 : « les moins chers au début et les plus chers après ») : dans ces rubriques, les
   prestations sans numéro choisi au back-office sont rangées par prix (prix de départ pour une fourchette « dès »), les fiches
   « Sur devis » ou sans prix à la fin. Un numéro tapé dans « 🔢 Ordre sur le site » passe toujours devant. Même règle pour
   « Nos buffets » des spécialités (buffetsParPrix). Copie dans public/admin/admin.js. */
const RUB_PRIX = new Set(['cocktails-buffets', 'traiteur-vegetarien-vegan']);
const prixTri = p => p?.prixCents != null && p.prixCents !== '' && Number.isFinite(+p.prixCents) ? +p.prixCents : Infinity;
const numeroDans = (p, r) => p?.ordres?.[r] != null && p.ordres[r] !== '' && Number.isFinite(+p.ordres[r]) ? +p.ordres[r] : null;
/* comparaison : numéro choisi d'abord, puis prix croissant ; 0 = égalité (l'ordre d'avant est gardé, tri stable) */
function compareRub(a, b, r) {
  if (!RUB_PRIX.has(r)) return ordreDans(a, r) - ordreDans(b, r);
  const na = numeroDans(a, r), nb = numeroDans(b, r);
  if (na != null || nb != null) return na == null ? 1 : nb == null ? -1 : na - nb;
  const pa = prixTri(a), pb = prixTri(b);
  return pa === pb ? 0 : pa < pb ? -1 : 1;
}
const parPrix = L => L.slice().sort((a, b) => { const pa = prixTri(a), pb = prixTri(b); return pa === pb ? 0 : pa < pb ? -1 : 1; });

async function allergenesPlateauxParFormule(store) {
  const out = new Map();
  try {
    const liste = (await store.get('metro/plateaux'))?.plateaux || [];
    if (!liste.some(x => (x.allergenes || []).length)) return out;
    const PM = require('./plateaux-metro');
    for (const { id, data } of await store.list('metroFormules')) {
      if (!data || data.efface) continue;
      const a = PM.allergenesFormule(data, liste);
      if (a.length) out.set(id, a);
    }
  } catch { /* sans les plateaux, la fiche garde ses propres allergènes */ }
  return out;
}
/* tous les allergènes d'une fiche : ceux cochés sur la fiche + ceux de ses plateaux */
function allergenesTous(p) {
  const L = [...(p?.allergenes || [])];
  for (const a of p?.allergenesPlateaux || []) if (!L.includes(a)) L.push(a);
  return L;
}

function createCatalogue(store) {
  let cache = null, loading = null;

  async function load() {
    const [rub, prod, lieux, avis, reglages, pages, blog, medias, promos] = await Promise.all([
      store.list('rubriques'), store.list('produits'), store.list('lieux'), store.list('avis'), store.get('site/reglages'), store.list('pages'), store.list('blog'), store.get('site/medias'), store.list('promos'),
    ]);
    const rubriques = rub.map(d => finie(d.data)).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
    /* vignette d'univers masquée au back-office (interrupteur « Affichée / Masquée », Jean-Luc 2026-11-30) : ses fiches disparaissent
       aussi du site (boutique, recherche, adresses), sauf si elles sont aussi rangées dans une autre rubrique affichée */
    const rubMasquee = new Set(rubriques.filter(r => r.statut === 'masque').map(r => r.slug));
    const rubVisible = new Set(rubriques.filter(r => r.statut !== 'masque').map(r => r.slug));
    const horsRub = p => p.statut !== 'masque' && rubMasquee.has(p.rubrique) && !(p.autresRubriques || []).some(r => rubVisible.has(r)) ? { ...p, statut: 'masque', rubriqueMasquee: true } : p;
    /* plateaux repas « du mois » (Jean-Luc, 2026-11-30) : hors de leurs mois, retirés du site ; le cache se refait au moins toutes les heures */
    const PR = require('./plateaux-repas'), mois = PR.moisCle(), duMois = p => p.statut !== 'masque' && PR.horsDuMois(p, mois) ? { ...p, statut: 'masque', horsMois: true } : p;
    /* rupture de stock d'un plateau (Jean-Luc, 2026-12-01, CRM › Plateaux repas) : retiré du site le temps de la rupture, sans toucher au statut de la fiche */
    const rupt = p => p.statut !== 'masque' && p.rupture ? { ...p, statut: 'masque', enRupture: true } : p;
    /* stock des plateaux (Jean-Luc, 2026-12-05, server/stock-plateaux.js) : option générale « un plateau sans stock renseigné n'est pas affiché » */
    const SP = require('./stock-plateaux'), sansStock = p => p.statut !== 'masque' && SP.masqueSansStock(p, reglages) ? { ...p, statut: 'masque', sansStock: true } : p;
    /* allergènes des plateaux achetés cochés dans une formule (Gestion des plateaux, Jean-Luc 2026-12-08) : ajoutés à ceux de la fiche
       sur le site, le devis et le bon de préparation (champ calculé `allergenesPlateaux`, jamais enregistré) */
    const AP = await allergenesPlateauxParFormule(store);
    const avecAP = p => AP.has(p.slug) ? { ...p, allergenesPlateaux: AP.get(p.slug) } : p;
    const byId = new Map();
    const produits = prod.map(d => { const p = avecAP(sansStock(rupt(duMois(horsRub(finie(d.data)))))); byId.set(d.id, p); return p; }).sort((a, b) => (b.maison ? 1 : 0) - (a.maison ? 1 : 0) || (a.ordre ?? 0) - (b.ordre ?? 0));
    /* grands gâteaux à la place des petits fours : valeurs calculées à chaque lecture (server/grand-cocktail-gateaux.js), jamais enregistrées */
    if (produits.some(p => (p.groupes || []).some(g => g.mode === 'gateaux'))) {
      const GG = require('./grand-cocktail-gateaux'), pl = (await store.get('metro/plateaux').catch(() => null))?.plateaux || [];
      for (let i = 0; i < produits.length; i++) if ((produits[i].groupes || []).some(g => g.mode === 'gateaux')) {
        const p = produits[i], q = produits[i] = GG.chiffrer(p, s => produits.find(x => x.slug === s), await store.get('metroFormules/' + p.slug).catch(() => null), pl);
        for (const [id, x] of byId) if (x === p) byId.set(id, q);
      }
    }
    const bySlug = new Map(produits.map(p => [p.slug, p]));
    const byRub = new Map(rubriques.map(r => [r.slug, []]));
    for (const p of produits) {
      if (p.statut === 'masque' || p.formatDe) continue; /* format vendu sur la fiche d'un autre produit (magnum, server/champagne-formats.js) : pas de vignette à part */
      for (const r of [p.rubrique, ...(p.autresRubriques || [])]) if (byRub.has(r)) byRub.get(r).push(p);
    }
    /* ordre choisi au back-office pour une rubrique (Jean-Luc, 2026-12-04 : « mettre le numéro de la prestation qui apparaîtra en premier… ») */
    for (const [r, L] of byRub) byRub.set(r, L.map((p, i) => [p, i]).sort((a, b) => compareRub(a[0], b[0], r) || a[1] - b[1]).map(x => x[0]));
    const lieuxL = lieux.map(d => d.data).sort((a, b) => (b.maison ? 1 : 0) - (a.maison ? 1 : 0) || (a.ordre ?? 0) - (b.ordre ?? 0));
    const index = produits.filter(p => p.statut !== 'masque').map(p => ({
      p, t: norm([p.titre, p.extrait, (p.description || []).join(' '), ...(p.sections || []).flatMap(s => [s.titre, ...(s.items || [])]), ...(p.groupes || []).flatMap(g => (g.options || []).map(o => o.label)), rubriques.find(r => r.slug === p.rubrique)?.nom].join(' ')),
    }));
    cache = {
      reglages: reglages || {}, rubriques, produits, bySlug, byId, byRub, lieux: lieuxL, index,
      avis: avis.map(d => ({ id: d.id, ...d.data })).filter(a => a.statut === 'visible' || a.statut === 'vedette' || !a.statut).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0)),
      /* reportages publiés, du plus récent au plus ancien selon la date du reportage (accueil, /blog) */
      blog: blog.map(d => d.data).filter(a => a && a.statut === 'publie' && a.slug).sort(require('./blog').parDate),
      pages: Object.fromEntries(pages.map(d => [d.data.url, d.data])),
      /* médiathèque : nom donné à chaque image (texte alternatif pour Google) et images retirées (Jean-Luc, 2026-11-27) */
      medias: { noms: medias?.noms || {}, caches: medias?.caches || [] },
      /* offres promo (Back-office > CRM > Offre promo, server/promos.js) */
      promos: promos.map(d => d.data).filter(Boolean),
      loadedAt: Date.now(),
      /* moment où une offre de saison se termine : le catalogue est relu à cet instant */
      finA: Math.min(prochaineFin([...rub.map(d => d.data), ...prod.map(d => d.data)]), prod.some(d => (d.data?.moisPlateau || []).length) ? Date.now() + 3600e3 : Infinity),
    };
    cache.search = (c, q, limit) => search(c || cache, q, limit);
    return cache;
  }

  /* recherche simple : chaque mot doit apparaître (accents ignorés), titres d'abord */
  function search(c, q, limit = 60) {
    const mots = norm(q).split(/[^a-z0-9]+/).filter(w => w.length > 1).map(w => w.replace(/s$/, ''));
    if (!mots.length) return [];
    const res = [];
    for (const { p, t } of c.index) {
      if (!mots.every(w => t.includes(w))) continue;
      const titre = norm(p.titre);
      res.push({ p, score: mots.reduce((s, w) => s + (titre.includes(w) ? 3 : 1), 0) + (p.maison ? 1 : 0) });
    }
    return res.sort((a, b) => b.score - a.score).slice(0, limit).map(x => x.p);
  }

  return {
    search,
    async get() { if (cache && Date.now() >= cache.finA) cache = null; if (cache) return cache; if (!loading) loading = load().finally(() => { loading = null; }); return loading; },
    invalidate() { cache = null; },
  };
}

/* prix affiché sur une carte : « 24,90 € / personne » ou « Sur devis » */
function prixCourt(p, euros) {
  if (p.prixCents == null) return { prix: p.prixAffiche || 'Sur devis', unite: '' };
  /* corbeille à plusieurs contenances : « dès 78,00 € » */
  if ((p.groupes || []).some(g => g.radio && (g.options || []).length > 1 && g.options.some(o => +o.supCents > 0))) return { prix: 'dès ' + euros(p.prixCents), unite: p.unite ? '/ ' + p.unite : '' };
  return { prix: euros(p.prixCents), unite: p.unite ? '/ ' + p.unite + (p.contenuPortion ? ` (${p.contenuPortion})` : '') : '' };
}

module.exports = { allergenesTous, allergenesPlateauxParFormule, createCatalogue, prixCourt, ordreDans, compareRub, parPrix, RUB_PRIX };
