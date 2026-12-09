'use strict';
/* Cocktail végane, 14 pièces (Jean-Luc, 2026-12-09) : « Peux-tu me créer ce cocktail vegan dans la partie végétarien-vegan
   de 14 pièces ? Tu me le crées naturellement dans le catalogue. […] Le menu végane est vendu à 36,90 € et on l'achète 25 €. »
   Descriptif repris tel quel : 12 salées + 2 sucrées par personne ; salé : mini-burgers végétaux, chaussons poireaux-curry,
   wraps au soja, muffins aux légumes, tartelettes légumes-fromage végétal et houmous maison ; sucré : mini-cupcakes et
   salades de fruits de saison. (Sa note interne sur la température de service n'est pas reprise.)
   - Rubrique « Produits végétariens et véganes », section des buffets et cocktails, juste après le Petit cocktail végétarien.
   - Minimum, unité et règles (personnel, packs) repris du Petit cocktail végétarien, comme les autres cocktails végétariens.
   - Prix de vente 36,90 € TTC par personne. Prix d'achat : 25 € compris HT, comme le champ « Prix d'achat HT » du
     back-office (stocké TTC, TVA 10 % → 27,50 €).
   - Allergènes posés à la main, dans le doute on coche : gluten (pains, pâtes, wraps, muffins, cupcakes), soja (wraps,
     galettes végétales), fruits à coque (fromage végétal souvent à base de cajou), céleri (chaussons au curry),
     moutarde (sauces), sésame (houmous, pains à burger). Pas de lait ni d'œufs : 100 % végétal.
   - Grille des plateaux (Gestion des plateaux) : la fiche y apparaît d'elle-même (« cocktail » dans la rubrique végétarienne).
   - Photos Pexels (licence libre, vraies photos, sans texte), voir data/credits-photos.md.
   Créée une fois (_migr/cocktailVegane1) ; une fiche vide du même nom créée par « Créer la formule » est complétée.
   Ensuite tout se change au back-office. */

const SLUG = 'cocktail-vegane-14-pieces';
const VEG = 'traiteur-vegetarien-vegan';
const MODELE = 'petit-cocktail-vegetarien-14-pieces-salees';
const PRIX = 3690;
const ACHAT_HT = 2500;
const TITRE = 'Cocktail végane (14 pièces)';
const px = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`;
const PHOTOS = [
  { src: px(17369181), alt: 'Mini-burgers végétaux aux pains colorés sur une assiette' },
  { src: px(5112589), alt: 'Wraps aux légumes coupés en bouchées sur une planche en bois' },
  { src: px(4374580), alt: 'Plateau végane : houmous, crudités, olives et crackers' },
  { src: px(1179002), alt: 'Mini-cupcakes sur un présentoir en verre' },
];
const EXTRAIT = '14 pièces par personne, 100 % végétales : 12 pièces salées et 2 pièces sucrées, sans viande, sans poisson, sans lait ni œufs.';
const SALE = ['Mini-burgers végétaux', 'Chaussons poireaux-curry', 'Wraps au soja', 'Muffins aux légumes', 'Tartelettes légumes-fromage végétal', 'Houmous maison'];
const SUCRE = ['Mini-cupcakes', 'Salades de fruits de saison'];
const ALLERGENES = ['Gluten', 'Soja', 'Fruits à coque', 'Céleri', 'Moutarde', 'Sésame'];

const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

function fiche(modele, existante, now) {
  const min = modele.min || 10;
  const ordre = typeof modele.ordre === 'number' ? modele.ordre + 0.1 : 200;
  const ordres = modele.ordres?.[VEG] != null && Number.isFinite(+modele.ordres[VEG]) ? { [VEG]: +modele.ordres[VEG] + 0.1 } : {};
  return {
    ...(existante || {}),
    id: SLUG, slug: SLUG, rubrique: VEG, autresRubriques: existante?.autresRubriques || [],
    rangement: 'veg-formules', rangements: { [VEG]: 'veg-formules' }, ordres: { ...(existante?.ordres || {}), ...ordres },
    titre: TITRE, prixCents: PRIX, coutCents: Math.round(ACHAT_HT * 1.1), prixTexte: null, prixAffiche: null,
    unite: modele.unite || 'personne', min, minimumTexte: modele.minimumTexte || `${min} personnes`,
    extrait: EXTRAIT,
    description: ['12 salées + 2 sucrées par personne.'],
    sections: [
      { note: null, apres: null, titre: 'Salé (12 pièces par personne)', paragraphes: [], items: [...SALE] },
      { note: null, apres: null, titre: 'Sucré (2 pièces par personne)', paragraphes: [], items: [...SUCRE] },
    ],
    sousPhoto: [
      EXTRAIT, '',
      '**CE QUI EST COMPRIS**',
      '- **Salé** : mini-burgers végétaux, chaussons poireaux-curry, wraps au soja, muffins aux légumes, tartelettes légumes-fromage végétal et houmous maison.',
      '- **Sucré** : mini-cupcakes et salades de fruits de saison.',
      '', '**INFOS CLÉS**',
      `- **Tarif** : ${eur(PRIX)} TTC par personne, ${min} personnes minimum.`,
      '- **100 % végétal** : idéal pour vos invités véganes, végétariens ou qui évitent le lait et les œufs.',
    ], sousPhotoAuto: false,
    seoTitre: 'Cocktail végane 14 pièces livré | Magnolia Traiteur',
    seoDescription: `Cocktail 100 % végétal : 12 pièces salées et 2 sucrées par personne (mini-burgers végétaux, wraps, houmous maison, cupcakes…). ${eur(PRIX)} TTC/pers., dès ${min} personnes.`,
    photos: PHOTOS.map(p => ({ ...p })), creditPhotos: null, video: null,
    groupes: [], variantes: [], details: [],
    regles: modele.regles ? { ...modele.regles } : { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: null, packs: false, notePrix: null },
    ordre, statut: 'visible', maison: true, tva: 10,
    allergenes: [...ALLERGENES], allergenesAuto: false, regime: 'vegan', aCompleter: false,
    creeLe: existante?.creeLe || now, createdAt: existante?.createdAt || now, updatedAt: now,
  };
}

async function creerCocktailVegane(store) {
  if (await store.get('_migr/cocktailVegane1')) return false;
  const now = new Date().toISOString();
  const existante = await store.get('produits/' + SLUG);
  /* une fiche déjà remplie (prix posé au back-office) n'est jamais écrasée */
  if (!existante || !(existante.prixCents > 0)) {
    const modele = (await store.get('produits/' + MODELE)) || {};
    await store.set('produits/' + SLUG, fiche(modele, existante, now));
  }
  await store.set('_migr/cocktailVegane1', { at: now });
  return true;
}

module.exports = { SLUG, PRIX, ACHAT_HT, ALLERGENES, fiche, creerCocktailVegane };
