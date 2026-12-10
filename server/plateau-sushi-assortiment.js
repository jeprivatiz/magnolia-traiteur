'use strict';
/* Plateau sushi assortiment, 95 pièces (Jean-Luc, 2026-12-10) : « il s'appelle le plateau sushi assortiment », 120 € TTC (99 € annoncé puis corrigé),
   prix d'achat 60 € TTC (coutCents stocké TTC, comme au back-office). UNIQUEMENT dans « Nos coffrets à partager »
   (rubrique coffrets-plateaux, unité « coffret »), pas dans les plateaux à partager ni dans la page japonaise.
   « Livré avec bouteille de sauce soja salée, baguettes, wasabi, serviettes. »
   Photo fournie par Jean-Luc (déjà sur fond blanc), mise au format 4:3 des vignettes avec marges blanches.
   Composition = ce qu'on voit sur la photo, case par case (9 cases), ramenée aux 95 pièces annoncées par Jean-Luc.
   Créée une fois (_migr/plateauSushi95) ; une fiche déjà présente n'est jamais réécrite : ensuite tout se retouche au back-office. */
const SLUG = 'plateau-sushi-assortiment-95-pieces';
const PHOTO = { src: '/site/c/coffrets/plateau-sushi-assortiment-95.webp', alt: 'Plateau sushi assortiment de 95 pièces en 9 cases : sushis saumon et thon, crevettes, california rolls, makis, rainbow rolls, tatakis de thon et rolls croustillants' };

const COMPO = [
  '10 sushis saumon',
  '10 sushis thon',
  '2 sushis crevette',
  '22 california rolls saumon ou thon, avocat, roulés dans les œufs de poisson ou le sésame',
  '10 futomakis thon, saumon, avocat et légumes croquants',
  '6 makis saumon concombre',
  '5 rainbow rolls saumon, thon et avocat',
  '2 california rolls surimi',
  '8 tatakis de thon, sauce mayonnaise épicée',
  '6 spicy rolls',
  '8 crispy rolls panés, dont crevette tempura',
  '6 bouchées croustillantes nappées de sauce mayonnaise',
];
const TOTAL = COMPO.reduce((t, l) => t + parseInt(l, 10), 0);

const EXTRAIT = '95 pièces · pour 20 à 25 personnes en cocktail (4 pièces par personne) · livré avec sauce soja, baguettes, wasabi et serviettes';

const SOUS_PHOTO = [
  'Un grand plateau de **95 pièces** en 9 cases, pour régaler **20 à 25 personnes** en cocktail :', '',
  '- **10 sushis saumon**',
  '- **10 sushis thon**',
  '- **2 sushis crevette**',
  '- **22 california rolls** saumon ou thon et avocat, roulés dans les œufs de poisson ou le sésame',
  '- **10 futomakis** thon, saumon, avocat et légumes croquants',
  '- **6 makis** saumon concombre',
  '- **5 rainbow rolls** saumon, thon et avocat',
  '- **2 california rolls** surimi',
  '- **8 tatakis de thon**, sauce mayonnaise épicée',
  '- **6 spicy rolls**',
  '- **8 crispy rolls** panés, dont crevette tempura',
  '- **6 bouchées croustillantes** nappées de sauce mayonnaise',
  '- **Gingembre mariné** et **wasabi**', '',
  '**Livré avec** une bouteille de sauce soja salée, des baguettes, du wasabi et des serviettes.',
];

async function creerPlateauSushi95(store) {
  if (await store.get('_migr/plateauSushi95')) return false;
  const now = new Date().toISOString();
  if (!(await store.get('produits/' + SLUG))) {
    const modele = (await store.get('produits/plateau-japonais-75-pieces')) || {};
    await store.set('produits/' + SLUG, {
      id: SLUG, slug: SLUG, rubrique: 'coffrets-plateaux', autresRubriques: [],
      titre: 'Plateau sushi assortiment', prixCents: 12000, prixTexte: '120,00 € TTC', prixAffiche: null, coutCents: 6000,
      unite: 'coffret', min: 1, minimumTexte: null,
      extrait: EXTRAIT, description: [EXTRAIT], sousPhoto: SOUS_PHOTO, sousPhotoAuto: false,
      photos: [{ ...PHOTO }], video: null, sansVideo: true,
      sections: [],
      details: [],
      groupes: [], variantes: [],
      regles: { ...(modele.regles || { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null }) },
      ordre: typeof modele.ordre === 'number' ? modele.ordre + 0.5 : 51.5, statut: 'visible', maison: true, tva: 10,
      allergenes: ['Gluten', 'Crustacés', 'Œufs', 'Poissons', 'Soja', 'Sésame'], allergenesAuto: false, sansAllergene: false, aCompleter: false,
      creeLe: now, updatedAt: now,
    });
  }
  await store.set('_migr/plateauSushi95', { at: now });
  return true;
}


/* Jean-Luc (2026-12-10, 15 h 30) : nouvelle photo, celle avec les bouteilles de sauce soja au milieu (case centrale :
   petites bouteilles de soja, wasabi, gingembre ; plus de futomakis), et prix 109 € TTC au lieu de 120 €, 85 pièces (achat inchangé 60 € TTC).
   15 h 31 : le plateau fait 85 pièces (et non 95). Recompte sur la photo : environ 90 pièces visibles dans les 8 autres cases ;
   l'écart est retiré des california rolls (le plus représenté). Adresse de la fiche (slug « 95 pièces ») gardée pour ne casser aucun lien. Une seule fois ; ensuite tout au back-office. */
const PHOTO2 = { src: '/site/c/coffrets/plateau-sushi-assortiment-95-soja.webp', alt: 'Plateau sushi assortiment de 85 pièces : sushis saumon et thon, crevettes, california rolls, rainbow rolls, tatakis de thon et rolls croustillants, petites bouteilles de sauce soja, wasabi et gingembre au centre, baguettes' };
const EXTRAIT2 = '85 pièces · pour une vingtaine de personnes en cocktail (4 pièces par personne) · livré avec sauce soja, baguettes, wasabi et serviettes';
const SOUS_PHOTO2 = [
  'Un grand plateau de **85 pièces** en 9 cases, pour régaler **une vingtaine de personnes** en cocktail :', '',
  '- **10 sushis saumon**',
  '- **10 sushis thon**',
  '- **2 sushis crevette**',
  '- **20 california rolls** saumon ou thon et avocat, roulés dans les œufs de poisson ou le sésame',
  '- **2 futomakis** thon et légumes croquants',
  '- **6 makis** saumon concombre',
  '- **5 rainbow rolls** saumon, thon et avocat',
  '- **2 california rolls** surimi',
  '- **8 tatakis de thon**, sauce mayonnaise épicée',
  '- **6 spicy rolls**',
  '- **8 crispy rolls** panés, dont crevette tempura',
  '- **6 bouchées croustillantes** nappées de sauce mayonnaise',
  '- Au centre : **petites bouteilles de sauce soja**, **wasabi** et **gingembre mariné**', '',
  '**Livré avec** une bouteille de sauce soja salée, des baguettes, du wasabi et des serviettes.',
];
async function plateauSushi109(store) {
  if (await store.get('_migr/plateauSushi109')) return false;
  const p = await store.get('produits/' + SLUG), now = new Date().toISOString();
  if (p) {
    const autres = (p.photos || []).filter(x => x.src !== PHOTO.src && x.src !== PHOTO2.src);
    await store.set('produits/' + SLUG, { ...p, prixCents: 10900, prixTexte: '109,00 € TTC', prixAffiche: null, coutCents: 6000,
      photos: [{ ...PHOTO2 }, ...autres], extrait: EXTRAIT2, description: [EXTRAIT2], sousPhoto: SOUS_PHOTO2, sousPhotoAuto: false,
      seoTitre: undefined, seoDescription: undefined, seoAuto: undefined, updatedAt: now });
  }
  await store.set('_migr/plateauSushi109', { at: now });
  return !!p;
}

/* Jean-Luc (2026-12-10, 18 h 54) : le Grand plateau de sushis (plateau-japonais-75-pieces) sort de « Nos plateaux à partager » :
   le sushi est déjà dans les coffrets (Plateau sushi assortiment). La fiche reste en ligne dans la page japonaise. Une fois. */
async function sushis75HorsCoffrets(store) {
  if (await store.get('_migr/sushis75HorsCoffrets')) return false;
  const k = 'produits/plateau-japonais-75-pieces', p = await store.get(k);
  if (p && (p.autresRubriques || []).includes('coffrets-plateaux')) await store.set(k, { ...p, autresRubriques: p.autresRubriques.filter(r => r !== 'coffrets-plateaux'), updatedAt: new Date().toISOString() });
  await store.set('_migr/sushis75HorsCoffrets', { at: new Date().toISOString() });
  return !!p;
}

module.exports = { SLUG, PHOTO, PHOTO2, COMPO, TOTAL, SOUS_PHOTO, SOUS_PHOTO2, creerPlateauSushi95, plateauSushi109, sushis75HorsCoffrets };
