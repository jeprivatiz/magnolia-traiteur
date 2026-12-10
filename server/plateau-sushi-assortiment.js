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

module.exports = { SLUG, PHOTO, COMPO, TOTAL, SOUS_PHOTO, creerPlateauSushi95 };
