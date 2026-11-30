'use strict';
/* Plateaux repas (Jean-Luc, 2026-11-30)
   Une vignette d'univers « Plateaux repas » sur l'accueil (avec la nourriture, juste après « Coffrets & plateaux »),
   qui mène à la page « Les plateaux repas » (adresse /plateaux-repas).
   Les dix plateaux viennent d'un partenaire (jamais nommé sur le site ni dans le dépôt) : mêmes photos, mêmes descriptifs,
   même nombre de plateaux. Prix de vente = prix de la carte du partenaire, affiché TTC (demande de Jean-Luc) ;
   prix d'achat (coutCents, 🔒 jamais montré au client) = prix de vente − 40 %.
   Créé une seule fois : Jean-Luc modifie ensuite tout dans Back-office › Catalogue › Plateaux repas. */

const SLUG = 'plateaux-repas';
/* prix d'achat = prix de vente − 40 % (en entiers, pour éviter les erreurs d'arrondi) */
const achat = c => Math.round(c * 6 / 10);
const PH = n => `/site/c/plateaux-repas/${n}.webp`;
const LIVRE = 'Livré dans un plateau et des contenants en bois, avec couverts en bambou, serviette, condiments et pain individuel.';
const DELAI = 'À commander au plus tard la veille avant 16 h. Minimum 5 plateaux.';

/* [slug, nom, prix TTC (centimes), composition courte, [entrée, plat, fromage ou mezze, dessert], allergènes, régime, sans gluten] */
const PLATEAUX = [
  ['comme-au-reveillon', 'Comme au réveillon', 3900,
    'Légumes oubliés rôtis, stracciatella & truffe · Lentilles, foie gras & magret fumé · Gouda à la truffe · Mousse aux marrons',
    [['Entrée', 'Méli-mélo de topinambours & patates douces rôties à l’huile de truffe, stracciatella, pickles d’oignons rouges, pommes grenailles à l’origan, crème de truffe & pignons de pin'],
      ['Plat', 'Lentilles parfumées à l’huile de noix, fines tranches de magret de canard fumé, foie gras fondant, patate douce rôtie, duo d’endives blanches et rouges & ciboulette fraîche'],
      ['Fromage', 'Gouda à la truffe, fruits secs & mesclun'],
      ['Dessert', 'Mousse aux marrons, meringue & orange confite']],
    ['Œufs', 'Lait', 'Fruits à coque', 'Moutarde', 'Sulfites'], '', true],
  ['bistrot-d-hiver', 'Bistrot d’hiver', 3200,
    'Légumes d’hiver rôtis, lentilles & féta · Parmentier de canard revisité · Comté · Crumble poire chocolat',
    [['Entrée', 'Légumes rôtis (carottes multicolores, céleri, patate douce), lentilles à l’huile de noix, pickles d’oignons rouges, féta grecque & granola maison'],
      ['Plat', 'Effiloché de canard confit à l’orange, patate douce rôtie, purée de pommes de terre au beurre, oignons caramélisés, ciboulette & crème de balsamique au poivre de Sichuan'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Crumble poire chocolat']],
    ['Gluten', 'Lait', 'Fruits à coque', 'Céleri', 'Moutarde', 'Sésame', 'Sulfites'], '', false],
  ['escale-nordique', 'Escale nordique', 3200,
    'Salade d’endives, chèvre & comté · Saumon au citron confit · Comté · Trifle',
    [['Entrée', 'Duo d’endives, billes de chèvre, comté, granola maison, pickles d’oignons rouges, raisin noir & pomme Granny'],
      ['Plat', 'Pavé de saumon MSC rôti, carottes multicolores & patates douces rôties, pousses d’épinards fraîches, duo de quinoa rouge & blanc, sauce citron confit gingembre'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Trifle : mousse crémeuse aux pommes caramélisées & spéculoos']],
    ['Gluten', 'Œufs', 'Poissons', 'Lait', 'Fruits à coque', 'Moutarde', 'Sésame', 'Sulfites'], '', false],
  ['umami', 'Umami', 3000,
    'Carottes & patates douces au gochujang, féta & sésame · Poulet teriyaki & nouilles aux légumes · Comté · Salade aux deux kiwis',
    [['Entrée', 'Carottes & patates douces sautées au gochujang, féta, pickles d’oignons rouges, cébette & sésame doré'],
      ['Plat', 'Poulet teriyaki, nouilles chinoises & légumes sautés à la sauce thaï, citron vert, cébette, coriandre, sésame doré & piment doux'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Salade aux deux kiwis']],
    ['Gluten', 'Soja', 'Lait', 'Moutarde', 'Sésame', 'Sulfites'], '', false],
  ['table-francaise', 'Table française', 3000,
    'Champignons & œufs à la truffe · Poulet aux deux poireaux & pommes grenailles · Comté · Mousse au chocolat',
    [['Entrée', 'Poêlée de champignons, œufs brouillés au comté & truffe'],
      ['Plat', 'Poulet rôti au pesto de poireaux, pommes de terre grenailles à l’origan, pignons de pin, châtaignes grillées & fondue de poireaux à l’huile fumée'],
      ['Fromage', 'Comté AOP (lait cru), mesclun & fruits secs'],
      ['Dessert', 'Mousse au chocolat à l’ancienne & éclats d’amandes']],
    ['Œufs', 'Lait', 'Fruits à coque'], '', true],
  ['retour-de-peche', 'Retour de pêche', 3000,
    'Poireaux mimosa · Merlu en croûte d’herbes · Comté · Tiramisu au café',
    [['Entrée', 'Poireaux fondants, œuf dur & vinaigrette aux câpres'],
      ['Plat', 'Pavé de merlu rôti en croûte d’herbes, sauce tartare maison, carottes multicolores rôties, radis & navets croquants, duo de boulgour & quinoa aux agrumes'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Tiramisu traditionnel de Trévise au café']],
    ['Gluten', 'Œufs', 'Poissons', 'Soja', 'Lait', 'Moutarde', 'Sulfites'], '', false],
  ['ete-indien', 'Été indien', 2900,
    'Tikka massala veggie · Méli-mélo de choux & purée de carotte au gingembre · Comté · Banoffee',
    [['Entrée', 'Carottes multicolores rôties, chou-fleur au curcuma & cumin, patate douce rôtie, épinards, citron vert, persil, duo de riz basmati & lentilles beluga, sauce tikka massala maison'],
      ['Plat', 'Méli-mélo de chou-fleur, romanesco & chou chinois au curcuma et cumin, purée de carotte au gingembre et à l’orange, pickles de chou rouge'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Banoffee : mousse à la crème de salidou & spéculoos, banane fraîche']],
    ['Gluten', 'Œufs', 'Lait', 'Sulfites'], 'vegetarien', false],
  ['trattoria-d-automne', 'Trattoria d’automne', 2900,
    'Légumes rôtis au zaatar & crème de ricotta · Butternut rôti aux herbes & burratina · Comté · Tiramisu spéculoos',
    [['Entrée', 'Betterave jaune, carottes multicolores & patates douces rôties, ricotta à l’huile d’olive, sauce zaatar, persil plat & cerfeuil'],
      ['Plat', 'Burratina sur son lit de risoni au pesto de roquette, butternut rôti au romarin & thym, noix de pécan, roquette fraîche'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Tiramisu du chef aux éclats de spéculoos']],
    ['Gluten', 'Céleri', 'Sésame'], 'vegetarien', false],
  ['des-sous-bois', 'Des sous-bois', 2900,
    'Légumes d’hiver & quinoa, sauce grenade sumac · Champignons sauce tahini, châtaigne & romanesco · Mezze · Salade de fruits',
    [['Entrée', 'Butternut rôti au romarin & thym, granola maison, pickles de chou rouge, betterave jaune rôtie, radis rouge, duo de quinoa blanc & rouge, ciboulette & vinaigrette grenade-sumac'],
      ['Plat', 'Poêlée de pleurotes & champignons de Paris sautés à la sauce tahini, châtaignes grillées, chou romanesco & potimarron rôtis, épinards sautés & persil plat'],
      ['Mezze', 'Feuilles de vigne farcies au riz citronné à la libanaise'],
      ['Dessert', 'Salade de fruits de saison']],
    ['Soja', 'Fruits à coque', 'Moutarde', 'Sésame', 'Sulfites'], 'vegan', true],
  ['douceurs-de-l-atlas', 'Douceurs de l’Atlas', 2900,
    'Duo de betterave & chou-fleur rôti aux épices · Couscous de l’Atlas revisité · Mezze · Salade d’oranges à la marocaine',
    [['Entrée', 'Betteraves jaunes rôties, chou-fleur rôti au curcuma & cumin, pickles d’oignons rouges, houmous de betterave, raisins secs & persil plat'],
      ['Plat', 'Couscous à la chermoula, légumes rôtis aux épices (butternut, carottes multicolores, céleri & patate douce), olives Kalamata, pois chiches, raisins secs, coriandre, persil & sauce chermoula à la harissa douce'],
      ['Mezze', 'Dips houmous & pitas'],
      ['Dessert', 'Salade d’oranges à la fleur d’oranger & cannelle']],
    ['Gluten', 'Céleri', 'Sésame'], 'vegan', false],
];

const RUBRIQUE = {
  slug: SLUG, nom: 'Plateaux repas', titrePage: 'Les plateaux repas',
  accroche: 'Le déjeuner de bureau, livré',
  chapo: 'Entrée, plat, fromage et dessert dans un joli plateau en bois : le déjeuner de réunion livré prêt à déguster, 7 j/7.',
  introTitre: 'Des plateaux repas complets, pour vos déjeuners de travail',
  introTexte: 'Réunion, séminaire, formation ou déjeuner d’équipe : chaque plateau est un vrai repas complet, avec entrée, plat, fromage et dessert, des recettes de saison et des portions généreuses.\nTout arrive prêt à déguster, dans un plateau et des contenants en bois aussi élégants qu’écologiques, avec couverts en bambou, serviette, condiments et pain individuel. Des plateaux végétariens et véganes sont proposés pour que chacun trouve son bonheur.',
  seoTitre: 'Plateaux repas livrés au bureau | Magnolia Traiteur',
  seoDescription: 'Plateaux repas complets pour vos réunions : entrée, plat, fromage et dessert, plateaux végétariens et véganes. Livraison 7 j/7.',
  statut: 'visible', tva: 10,
  photoAccueil: PH('table-francaise'), photo: PH('table-francaise'),
};

const titreDe = nom => 'Plateau repas · ' + nom;

function fiche([slug, nom, prix, compo, lignes, allergenes, regime, sansGluten], i) {
  const id = 'plateau-repas-' + slug, titre = titreDe(nom);
  const extrait = compo + '.';
  return {
    id, slug: id, rubrique: SLUG, autresRubriques: [], rangement: '',
    titre, prixCents: prix, coutCents: achat(prix), prixTexte: null, unite: 'plateau', min: 5, minimumTexte: 'Minimum 5 plateaux',
    extrait, description: [extrait],
    sousPhoto: ['Un repas complet, de l’entrée au dessert :', '', ...lignes.map(([t, x]) => `- **${t}** : ${x}`), '',
      ...(sansGluten ? ['Sans gluten.', ''] : []), LIVRE, DELAI],
    sousPhotoAuto: false,
    photos: [{ src: PH(slug), alt: titre }], video: null, sections: [], details: [], variantes: [], groupes: [],
    regles: {}, ordre: i, statut: 'visible', maison: false, tva: 10, allergenes, regime, aCompleter: false,
    creeLe: new Date().toISOString(),
  };
}

/* une seule fois : la rubrique, ses dix fiches, et sa place parmi les vignettes (juste après « Coffrets & plateaux ») */
async function initPlateauxRepas(store) {
  if (await store.get('_migr/plateauxRepas1')) return;
  if (!(await store.get('rubriques/' + SLUG))) {
    const rubs = (await store.list('rubriques')).sort((a, b) => (a.data.ordre ?? 99) - (b.data.ordre ?? 99));
    const L = rubs.map(r => r.id), i = L.indexOf('coffrets-plateaux');
    L.splice(i < 0 ? L.length : i + 1, 0, SLUG);
    await store.set('rubriques/' + SLUG, { ...RUBRIQUE, ordre: L.indexOf(SLUG) + 1 });
    for (const r of rubs) { const o = L.indexOf(r.id) + 1; if (r.data.ordre !== o) await store.set('rubriques/' + r.id, { ...r.data, ordre: o }); }
  }
  let n = 0;
  for (const [i, x] of PLATEAUX.entries()) {
    const id = 'plateau-repas-' + x[0];
    if (await store.get('produits/' + id)) continue;
    await store.set('produits/' + id, fiche(x, i)); n++;
  }
  await store.set('_migr/plateauxRepas1', { at: new Date().toISOString(), fiches: n });
}

module.exports = { SLUG, PLATEAUX, RUBRIQUE, achat, initPlateauxRepas };
