'use strict';
/* Petit Cocktail Apéritif 8 pièces (Jean-Luc, 2026-12-18) : « un client me demande un cocktail français 8 pièces ;
   le prix = prix du 7 pièces ÷ 7 × 8, avec les photos du 7 pièces, mais marqué 8 pièces », puis « trouve aussi des photos
   par rapport à la description du produit, qu'on n'a pas sur le 7 pièces, en complément des autres ».
   La fiche est copiée de la fiche EN LIGNE du 7 pièces (petit-cocktail-aperitif) au démarrage : mêmes textes, mêmes
   allergènes, mêmes photos ; « 7 » devient « 8 » dans les textes ; prix de vente et prix d'achat × 8/7.
   Photos ajoutées (vraies photos déjà sur le site, sans texte ni logo) : mini-wraps, mini-clubs, brochettes tomate-mozzarella,
   trois pièces décrites dans la composition. Pas de numéro d'ordre : la rubrique se range par prix.
   Une fiche déjà présente n'est jamais réécrite. Une seule fois (_migr/cocktailAperitif8). */

const SOURCE = 'petit-cocktail-aperitif';
const SLUG = 'petit-cocktail-aperitif-8-pieces';
const NOM = 'Petit Cocktail Apéritif 8 pièces';
const PHOTOS_EN_PLUS = [
  { src: '/site/c/coffrets/plateau-mini-wraps.webp', alt: 'Mini-wraps garnis sur planche en bois' },
  { src: '/site/c/coffrets/mini-clubs-buffet-olives-vertes.webp', alt: 'Mini-clubs sandwichs piqués d’olives vertes' },
  { src: '/site/c/brochure/brochettes-tomate-mozzarella.webp', alt: 'Mini-brochettes de tomate et billes de mozzarella sur un buffet' },
];

const huit = s => typeof s === 'string' ? s.replace(/\b7(\s*)(pièces|PIÈCES|pieces|PIECES)/g, '8$1$2') : s;
const huitTout = v => Array.isArray(v) ? v.map(huitTout) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, huitTout(x)])) : huit(v);
const x87 = c => (c == null || c === '') ? c : Math.round(Number(c) * 8 / 7);

function fiche8(p7, now) {
  const f = huitTout(JSON.parse(JSON.stringify(p7)));
  const deja = new Set((f.photos || []).map(x => x?.src));
  Object.assign(f, {
    id: SLUG, slug: SLUG, titre: NOM,
    prixCents: x87(p7.prixCents), coutCents: x87(p7.coutCents),
    photos: [...(f.photos || []).map(x => ({ ...x, alt: x.alt === p7.titre ? NOM : x.alt })), ...PHOTOS_EN_PLUS.filter(x => !deja.has(x.src)).map(x => ({ ...x }))],
    seoTitre: 'Petit Cocktail Apéritif 8 pièces | Magnolia Traiteur',
    seoDescription: 'Petit Cocktail Apéritif : une formule conviviale de 8 pièces salées, dès 10 personnes. Livraison 7 j/7 en Île-de-France.',
    seoAuto: null, ordres: {}, creeLe: now, createdAt: now, updatedAt: now, statut: 'visible',
  });
  delete f.ordre; delete f.page;
  return f;
}

async function creerCocktailAperitif8(store) {
  if (await store.get('_migr/cocktailAperitif8')) return false;
  const now = new Date().toISOString();
  const p7 = await store.get('produits/' + SOURCE);
  const avant = await store.get('produits/' + SLUG);
  let cree = false;
  if (p7 && p7.prixCents != null && !avant) {
    await store.set('produits/' + SLUG, fiche8(p7, now));
    cree = true;
  }
  await store.set('_migr/cocktailAperitif8', { at: now, cree, prix7: p7?.prixCents ?? null });
  return cree;
}

/* 2e passage (Jean-Luc, 2026-12-18) : « 5 pièces salées et 3 pièces sucrées, avec le détail complet des 5 salées et des 3 sucrées
   pris sur le 7 pièces ». Salées = composition de la fiche 7 pièces (canapés, mini-clubs, mini-wraps, brochettes) ; sucrées =
   les « pièces sucrées » du 7 pièces dans la brochure (server/brochure.js : crumble citron, moelleux noisette-praliné…), la fiche
   en ligne du 7 pièces n'en détaille aucune. Prix, photos et ordre gardés. Une seule fois (_migr/cocktailAperitif8b). */
const AL = require('./allergenes');
const EXTRAIT2 = 'Une formule conviviale de 8 pièces : 5 salées et 3 sucrées.';
const SOUS_PHOTO2 = [
  'COCKTAIL APÉRITIF 8 PIÈCES : 5 SALÉES ET 3 SUCRÉES',
  'POUR UN MINIMUM DE 10 PERSONNES',
  '',
  '**5 PIÈCES SALÉES, EN ASSORTIMENT :**',
  '',
  '**CANAPÉS SAVEURS RÉGIONALES :**',
  '- crème de camembert de Normandie aux pommes – éclats de fruits secs – poudre de pistache – pain de mie au malt d’orge,',
  '- crème citronnée aux échalotes – algues – vin blanc – saumon fumé – blinis blé noir,',
  '- tomate – poivrons rouges et jaunes marinés – olives noires – basilic – pain de mie ciabatta,',
  '- crème aux oignons façon Flammekueche – lardons cuits et fumés – ciboulette – tartine pâte à Bretzel,',
  '- délice de poivron au piment d’Espelette – chiffonnade de noix de jambon – clafouti poivron rouge.',
  '',
  '**CANAPÉS SAVEURS VÉGÉTARIENNES :**',
  '- burger crème de coriandre – yuzu – pois gourmand – sauce teriyaki – sésame doré,',
  '- sandwich – légumes – pain de mie vert aux céréales,',
  '- cake aux oignons – mousse mascarpone saveur framboise – noix – cranberries,',
  '- Financier tomate – crème ricotta – bille de mozzarella – tomate marinée,',
  '- blini – crème épicée aux poivrons – poivrons grillés et mariné,',
  '- cake aux épinards – crème mascarpone – fève de soja – pois gourmand.',
  '',
  '**MINI CLUBS :**',
  '- pain polaire – saumon fumé – fromage frais – aneth,',
  '- pain de mie – comté – beurre à la noix,',
  '- pain de mie à la tomate – fromage frais au pesto – tomate.',
  '',
  '**MINI WRAPS :**',
  '- fromage de chèvre – légumes du soleil,',
  '- saumon fumé – ciboulette,',
  '- poulet – poivrons fondants,',
  '- pastrami – moutarde à l’ancienne.',
  '',
  '**MINI BROCHETTES :**',
  '- Quartier de tomate confite et billes de mozzarella.',
  '',
  '**3 PIÈCES SUCRÉES, EN ASSORTIMENT (DOUCEURS PÂTISSIÈRES) :**',
  '- crumble au crémeux citron,',
  '- moelleux noisette-praliné,',
  '- financier citron vert, coco et framboise,',
  '- chou vanille,',
  '- crème d’amande et poire,',
  '- biscuit vanille-mangue.',
];

async function sucreSale8(store) {
  if (await store.get('_migr/cocktailAperitif8b')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const f = { ...p, extrait: EXTRAIT2, description: [EXTRAIT2], sousPhoto: SOUS_PHOTO2.slice(),
      sousPhotoAuto: { texte: 'Avec ses 8 pièces, 5 salées et 3 sucrées, le Petit Cocktail Apéritif est la formule conviviale pour un moment simple et gourmand. Idéal pour un pot entre collègues, un vernissage ou un apéritif avant le repas, à commander dès 10 personnes.' },
      seoDescription: 'Petit Cocktail Apéritif : 8 pièces par personne, 5 salées et 3 sucrées, dès 10 personnes. Livraison 7 j/7 en Île-de-France.',
      updatedAt: new Date().toISOString() };
    /* allergènes : ceux du 7 pièces + ceux des pièces sucrées (dans le doute, on coche) */
    f.allergenes = AL.netteAllergenes([...new Set([...(p.allergenes || []), ...AL.allergenesProbables({ ...f, titre: 'petits fours crumble financier chou biscuit', sousPhoto: SOUS_PHOTO2.slice(-7) })])]);
    await store.set('produits/' + SLUG, f);
  }
  await store.set('_migr/cocktailAperitif8b', { at: new Date().toISOString(), fait: !!p });
  return !!p;
}

/* 3e passage (Jean-Luc, 2026-12-18) : « indique-le dans le titre de la fiche : 5 pièces salées et 3 pièces sucrées ».
   Une seule fois (_migr/cocktailAperitif8c) ; un titre changé ensuite au back-office est gardé. */
const TITRE3 = 'Petit Cocktail Apéritif 8 pièces (5 pièces salées et 3 pièces sucrées)';
async function titre8(store) {
  if (await store.get('_migr/cocktailAperitif8c')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) await store.set('produits/' + SLUG, { ...p, titre: TITRE3,
    photos: (p.photos || []).map(x => x?.alt === NOM ? { ...x, alt: TITRE3 } : x),
    seoTitre: 'Petit Cocktail Apéritif 8 pièces, 5 salées et 3 sucrées | Magnolia Traiteur', updatedAt: new Date().toISOString() });
  await store.set('_migr/cocktailAperitif8c', { at: new Date().toISOString(), fait: !!p });
  return !!p;
}

module.exports = { creerCocktailAperitif8, sucreSale8, titre8, fiche8, SLUG };
