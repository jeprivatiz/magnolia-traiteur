'use strict';
/* Plateaux repas (Jean-Luc, 2026-11-30)
   Une vignette d'univers « Plateaux repas » sur l'accueil (avec la nourriture, juste après « Coffrets & plateaux »),
   qui mène à la page « Les plateaux repas » (adresse /plateaux-repas).
   Les dix plateaux viennent d'un partenaire (jamais nommé sur le site ni dans le dépôt) : mêmes photos, mêmes descriptifs,
   même nombre de plateaux. Prix de vente = prix de la carte du partenaire, affiché TTC (demande de Jean-Luc) ;
   prix d'achat (coutCents, 🔒 jamais montré au client) = prix de vente − 40 %.
   Créé une seule fois : Jean-Luc modifie ensuite tout dans Back-office › Catalogue › Plateaux repas. */

const SLUG = 'plateaux-repas';
/* Plateaux du mois (Jean-Luc, 2026-11-30) : 3 plateaux fixes toute l'année (section « plateaux-jour »), les autres « selon l'humeur
   du chef » : champ produit `moisPlateau` = liste de mois « AAAA-MM » où le plateau est proposé (vide = toujours). Mois à l'heure de Paris. */
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const moisCle = (d = new Date(), plus = 0) => {
  const [y, m] = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(d).split('-').map(Number);
  const t = y * 12 + (m - 1) + plus; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`;
};
const moisLibelle = (cle = moisCle()) => { const [y, m] = String(cle).split('-').map(Number); return `${MOIS[m - 1] || ''} ${y}`; };
/* date du jour à l'heure de Paris, ex. « Mardi 1er décembre 2026 » (Jean-Luc, 2026-12-01 : sous le titre du plateau du jour) */
const jourLibelle = (d = new Date()) => {
  const f = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(d).map(x => [x.type, x.value]));
  const j = f.day === '1' ? '1er' : f.day;
  return `${f.weekday.charAt(0).toUpperCase()}${f.weekday.slice(1)} ${j} ${f.month} ${f.year}`;
};
const horsDuMois = (p, cle = moisCle()) => Array.isArray(p?.moisPlateau) && p.moisPlateau.length > 0 && !p.moisPlateau.includes(cle);
/* prix d'achat = prix de vente − 40 % (en entiers, pour éviter les erreurs d'arrondi) */
const achat = c => Math.round(c * 6 / 10);
const PH = n => `/site/c/plateaux-repas/${n}.webp`;
const INTRO_BOIS = 'Réunion, séminaire, formation ou déjeuner d’équipe : chaque plateau est un vrai repas complet, avec entrée, plat, fromage et dessert, des recettes de saison et des portions généreuses.\nTout arrive prêt à déguster, dans un plateau et des contenants en bois aussi élégants qu’écologiques, avec couverts en bambou, serviette, condiments et pain individuel. Des plateaux végétariens et véganes sont proposés pour que chacun trouve son bonheur.';
const LIVRE_BOIS = 'Livré dans un plateau et des contenants en bois, avec couverts en bambou, serviette, condiments et pain individuel.';
const LIVRE_CH_BOIS = 'Livré dans un plateau et des contenants en bois, avec couverts, serviette et baguettes.';
const LIVRE_CH = 'Livré dans des bols kraft à couvercle transparent (dessert en barquette kraft), avec la carte du menu, couverts, serviette et baguettes.';
const LIVRE = 'Livré dans des bols kraft à couvercle transparent (dessert en barquette kraft), avec la carte du menu, couverts, serviette, condiments et pain.';
const DELAI_200 = 'À commander au moins 48 h à l’avance. Livraison dès 200 € de commande.';
const DELAI = 'À commander la veille avant midi pour le lendemain. Livraison offerte dans un rayon de 8 km autour de notre laboratoire, dès 3 plateaux ou 100 € de commande.';
const DELAI_2 = 'À commander au moins 48 h à l’avance. Minimum 3 plateaux.';
const MIN_CMD = 10000; /* minimum de commande des plateaux : 100 € TTC pour le démarrage (Jean-Luc, 2026-12-01 ; avant 150 €) */
const DELAI_CMD = 'la veille avant midi pour le lendemain';
/* photo des plateaux du jour (envoyée par Jean-Luc, 2026-11-30) : plateau noir compartimenté à couvercle transparent */
const BANDEAU_V = '/site/v/bandeaux/plateaux-repas-5.mp4', BANDEAU_P = '/site/v/bandeaux/plateaux-repas-5.jpg';
const PHOTO_JOUR = '/site/c/plateaux-repas/plateau-du-jour.webp';

/* [slug, nom, prix TTC (centimes), composition courte, [entrée, plat, fromage ou mezze, dessert], allergènes, régime, sans gluten] */
const PLATEAUX = [
  ['soir-de-fete', 'Soir de fête', 3900,
    'Légumes oubliés rôtis, stracciatella & truffe · Lentilles, foie gras & magret fumé · Gouda à la truffe · Mousse aux marrons',
    [['Entrée', 'Méli-mélo de topinambours & patates douces rôties à l’huile de truffe, stracciatella, pickles d’oignons rouges, pommes grenailles à l’origan, crème de truffe & pignons de pin'],
      ['Plat', 'Lentilles parfumées à l’huile de noix, fines tranches de magret de canard fumé, foie gras fondant, patate douce rôtie, duo d’endives blanches et rouges & ciboulette fraîche'],
      ['Fromage', 'Gouda à la truffe, fruits secs & mesclun'],
      ['Dessert', 'Mousse aux marrons, meringue & orange confite']],
    ['Œufs', 'Lait', 'Fruits à coque', 'Moutarde', 'Sulfites'], '', true],
  ['coin-du-feu', 'Au coin du feu', 3200,
    'Légumes d’hiver rôtis, lentilles & féta · Parmentier de canard revisité · Comté · Crumble poire chocolat',
    [['Entrée', 'Légumes rôtis (carottes multicolores, céleri, patate douce), lentilles à l’huile de noix, pickles d’oignons rouges, féta grecque & granola maison'],
      ['Plat', 'Effiloché de canard confit à l’orange, patate douce rôtie, purée de pommes de terre au beurre, oignons caramélisés, ciboulette & crème de balsamique au poivre de Sichuan'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Crumble poire chocolat']],
    ['Gluten', 'Lait', 'Fruits à coque', 'Céleri', 'Moutarde', 'Sésame', 'Sulfites'], '', false],
  ['cap-au-nord', 'Cap au Nord', 3200,
    'Salade d’endives, chèvre & comté · Saumon au citron confit · Comté · Trifle',
    [['Entrée', 'Duo d’endives, billes de chèvre, comté, granola maison, pickles d’oignons rouges, raisin noir & pomme Granny'],
      ['Plat', 'Pavé de saumon MSC rôti, carottes multicolores & patates douces rôties, pousses d’épinards fraîches, duo de quinoa rouge & blanc, sauce citron confit gingembre'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Trifle : mousse crémeuse aux pommes caramélisées & spéculoos']],
    ['Gluten', 'Œufs', 'Poissons', 'Lait', 'Fruits à coque', 'Moutarde', 'Sésame', 'Sulfites'], '', false],
  ['wok-et-sesame', 'Wok & sésame', 3000,
    'Carottes & patates douces au gochujang, féta & sésame · Poulet teriyaki & nouilles aux légumes · Comté · Salade aux deux kiwis',
    [['Entrée', 'Carottes & patates douces sautées au gochujang, féta, pickles d’oignons rouges, cébette & sésame doré'],
      ['Plat', 'Poulet teriyaki, nouilles chinoises & légumes sautés à la sauce thaï, citron vert, cébette, coriandre, sésame doré & piment doux'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Salade aux deux kiwis']],
    ['Gluten', 'Soja', 'Lait', 'Moutarde', 'Sésame', 'Sulfites'], '', false],
  ['tradition-francaise', 'Tradition française', 3000,
    'Champignons & œufs à la truffe · Poulet aux deux poireaux & pommes grenailles · Comté · Mousse au chocolat',
    [['Entrée', 'Poêlée de champignons, œufs brouillés au comté & truffe'],
      ['Plat', 'Poulet rôti au pesto de poireaux, pommes de terre grenailles à l’origan, pignons de pin, châtaignes grillées & fondue de poireaux à l’huile fumée'],
      ['Fromage', 'Comté AOP (lait cru), mesclun & fruits secs'],
      ['Dessert', 'Mousse au chocolat à l’ancienne & éclats d’amandes']],
    ['Œufs', 'Lait', 'Fruits à coque'], '', true],
  ['maree-du-jour', 'Marée du jour', 3000,
    'Poireaux mimosa · Merlu en croûte d’herbes · Comté · Tiramisu au café',
    [['Entrée', 'Poireaux fondants, œuf dur & vinaigrette aux câpres'],
      ['Plat', 'Pavé de merlu rôti en croûte d’herbes, sauce tartare maison, carottes multicolores rôties, radis & navets croquants, duo de boulgour & quinoa aux agrumes'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Tiramisu traditionnel de Trévise au café']],
    ['Gluten', 'Œufs', 'Poissons', 'Soja', 'Lait', 'Moutarde', 'Sulfites'], '', false],
  ['route-des-epices', 'Route des épices', 2900,
    'Tikka massala veggie · Méli-mélo de choux & purée de carotte au gingembre · Comté · Banoffee',
    [['Entrée', 'Carottes multicolores rôties, chou-fleur au curcuma & cumin, patate douce rôtie, épinards, citron vert, persil, duo de riz basmati & lentilles beluga, sauce tikka massala maison'],
      ['Plat', 'Méli-mélo de chou-fleur, romanesco & chou chinois au curcuma et cumin, purée de carotte au gingembre et à l’orange, pickles de chou rouge'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Banoffee : mousse à la crème de salidou & spéculoos, banane fraîche']],
    ['Gluten', 'Œufs', 'Lait', 'Sulfites'], 'vegetarien', false],
  ['dolce-autunno', 'Dolce autunno', 2900,
    'Légumes rôtis au zaatar & crème de ricotta · Butternut rôti aux herbes & burratina · Comté · Tiramisu spéculoos',
    [['Entrée', 'Betterave jaune, carottes multicolores & patates douces rôties, ricotta à l’huile d’olive, sauce zaatar, persil plat & cerfeuil'],
      ['Plat', 'Burratina sur son lit de risoni au pesto de roquette, butternut rôti au romarin & thym, noix de pécan, roquette fraîche'],
      ['Fromage', 'Comté AOP, mesclun & fruits secs'],
      ['Dessert', 'Tiramisu du chef aux éclats de spéculoos']],
    ['Gluten', 'Céleri', 'Sésame'], 'vegetarien', false],
  ['balade-en-foret', 'Balade en forêt', 2900,
    'Légumes d’hiver & quinoa, sauce grenade sumac · Champignons sauce tahini, châtaigne & romanesco · Mezze · Salade de fruits',
    [['Entrée', 'Butternut rôti au romarin & thym, granola maison, pickles de chou rouge, betterave jaune rôtie, radis rouge, duo de quinoa blanc & rouge, ciboulette & vinaigrette grenade-sumac'],
      ['Plat', 'Poêlée de pleurotes & champignons de Paris sautés à la sauce tahini, châtaignes grillées, chou romanesco & potimarron rôtis, épinards sautés & persil plat'],
      ['Mezze', 'Feuilles de vigne farcies au riz citronné à la libanaise'],
      ['Dessert', 'Salade de fruits de saison']],
    ['Soja', 'Fruits à coque', 'Moutarde', 'Sésame', 'Sulfites'], 'vegan', true],
  ['soleil-de-marrakech', 'Soleil de Marrakech', 2900,
    'Duo de betterave & chou-fleur rôti aux épices · Couscous de l’Atlas revisité · Mezze · Salade d’oranges à la marocaine',
    [['Entrée', 'Betteraves jaunes rôties, chou-fleur rôti au curcuma & cumin, pickles d’oignons rouges, houmous de betterave, raisins secs & persil plat'],
      ['Plat', 'Couscous à la chermoula, légumes rôtis aux épices (butternut, carottes multicolores, céleri & patate douce), olives Kalamata, pois chiches, raisins secs, coriandre, persil & sauce chermoula à la harissa douce'],
      ['Mezze', 'Dips houmous & pitas'],
      ['Dessert', 'Salade d’oranges à la fleur d’oranger & cannelle']],
    ['Gluten', 'Céleri', 'Sésame'], 'vegan', false],
];

/* page en deux parties (Jean-Luc, 2026-11-30) : « Les plateaux du jour » (antillais et chinois) puis tous les plateaux */
const SECTIONS = { parSections: true, ordreSections: ['plateaux-prestige', 'plateaux-jour', 'plateaux-froids', 'plateaux-repas'], titresSections: { 'plateaux-jour': 'Les plateaux du jour', 'plateaux-repas': 'Nos plateaux repas complets' } };
const CHAPO_200 = 'Entrée, plat, fromage et dessert dans un joli plateau en bois : le déjeuner de réunion livré prêt à déguster, 7 j/7. À commander 48 h à l’avance, livraison dès 200 € de commande.';
const CHAPO_150_BOIS = 'Entrée, plat, fromage et dessert dans un joli plateau en bois : le déjeuner de réunion livré prêt à déguster, 7 j/7. Commande la veille avant midi pour le lendemain ; livraison offerte à moins de 8 km de notre laboratoire, dès 150 € de commande.';
const CHAPO_7J = 'Entrée, plat, fromage et dessert dans un plateau individuel prêt à déguster : le déjeuner de réunion livré 7 j/7. Commande la veille avant midi pour le lendemain ; livraison offerte à moins de 8 km de notre laboratoire, dès 150 € de commande.';
const CHAPO = 'Entrée, plat, fromage et dessert dans un plateau individuel prêt à déguster : le déjeuner de réunion livré du lundi au samedi. Commande la veille avant midi pour le lendemain ; livraison offerte à moins de 8 km de notre laboratoire, dès 150 € de commande.';
const CHAPO_2 = 'Entrée, plat, fromage et dessert dans un joli plateau en bois : le déjeuner de réunion livré prêt à déguster, 7 j/7. À commander 48 h à l’avance, dès 3 plateaux.';
const CHAPO_1 = 'Entrée, plat, fromage et dessert dans un joli plateau en bois : le déjeuner de réunion livré prêt à déguster, 7 j/7.';
const SEO_DESC_19 = 'Plateaux repas faits maison livrés en Essonne : Villebon, Massy, Palaiseau, Saclay, Courtabœuf. Dès 19,90 €, livraison offerte à 8 km.';
const SEO_DESC_FM = 'Plateaux repas faits maison livrés au bureau en Essonne : Villebon, Massy, Palaiseau, Saclay, Courtabœuf. Livraison offerte à 8 km dès 100 €.';
const SEO_DESC = 'Plateaux repas livrés au bureau en Essonne : Villebon, Massy, Palaiseau, Saclay, Courtabœuf. Livraison offerte à 8 km dès 100 €.';
const RUBRIQUE = {
  slug: SLUG, nom: 'Plateaux repas', titrePage: 'Les plateaux repas Magnolia Traiteur',
  accroche: 'Le déjeuner de bureau, livré et à déguster',
  chapo: CHAPO,
  introTitre: 'Des plateaux repas complets, pour vos déjeuners de travail',
  introTexte: 'Réunion, séminaire, formation ou déjeuner d’équipe : chaque plateau est un vrai repas complet, avec entrée, plat, fromage et dessert, des recettes de saison et des portions généreuses.\nTout arrive prêt à déguster, dans un plateau individuel bien fermé, avec couverts, serviette, condiments et pain individuel. Des plateaux végétariens et véganes sont proposés pour que chacun trouve son bonheur.',
  seoTitre: 'Plateau repas Essonne (91) livré au bureau | Magnolia',
  seoDescription: SEO_DESC,
  statut: 'visible', tva: 10, ...SECTIONS,
  photoAccueil: PH('tradition-francaise'), photo: PH('tradition-francaise'),
};

/* anciens noms (ceux du partenaire, PR #549) → nouveaux noms (Jean-Luc, 2026-11-30 : « même produit, nom différent ») */
const ANCIENS = {'comme-au-reveillon': 'soir-de-fete', 'bistrot-d-hiver': 'coin-du-feu', 'escale-nordique': 'cap-au-nord', 'umami': 'wok-et-sesame', 'table-francaise': 'tradition-francaise', 'retour-de-peche': 'maree-du-jour', 'ete-indien': 'route-des-epices', 'trattoria-d-automne': 'dolce-autunno', 'des-sous-bois': 'balade-en-foret', 'douceurs-de-l-atlas': 'soleil-de-marrakech'};
const titreDe = nom => 'Plateau repas · ' + nom;

function fiche([slug, nom, prix, compo, lignes, allergenes, regime, sansGluten], i) {
  const id = 'plateau-repas-' + slug, titre = titreDe(nom);
  const extrait = compo + '.';
  return {
    id, slug: id, rubrique: SLUG, autresRubriques: [], rangement: '',
    titre, prixCents: prix, coutCents: achat(prix), prixTexte: null, unite: 'plateau', min: 1, minimumTexte: null, delaiCommande: DELAI_CMD, minCommandeCents: MIN_CMD,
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
  await creer(store);
  await plateauxRepas2(store);
  await plateauAntillais(store);
  await prixAntillais(store);
  await plateauChinois(store);
  await platsDuJour(store);
  await sansMinimum(store);
  await photoEtVideo(store);
  await boissons(store);
  await photosEtVideo2(store);
  await veille150(store);
  await duMois(store);
  await sansBois(store);
  await bandeau3(store);
  await quatreDuMois(store);
  await bandeauCadre(store);
  await bandeauIphone(store);
  await coinDuFeu(store);
  await bandeauPhoto(store);
  await antillaisAuChoix(store);
  await painSup(store);
  await sacIsotherme(store);
  await sacLocation(store);
  await photosJeanLuc(store);
  await plateauxAComposer(store);
  await landingSeo(store);
  await prestige(store);
  await plateauxFroids(store);
  await incontournables(store);
  await bistrot(store);
  await biere(store);
  await biereSupplement(store);
  await mentionMicroOndes(store);
  await photoPrestige(store);
  await boissonsSupplement(store);
  await tsingtaoChinoisSeul(store);
  await plateauIndien(store);
  await demiBouteilles(store);
  await prestigeAuChoix(store);
  await plateauDuJour(store);
  await commandeMidi(store);
  await prixDuJour(store);
  await minimum100(store);
  await caisseRefrigeree(store);
  await caissePhoto(store);
  await seoSansPrix(store);
  await faitMaisonExotiques(store);
  await photoUnique(store);
  await plateauLibanais(store);
  await plateauEspagnol(store);
  await photoDuJourRemise(store);
  await plateauJaponais(store);
  await himalaya(store);
  await japonais18(store);
  await origines(store);
  /* Jean-Luc (2026-12-02) : plus de livraison de plateaux le dimanche → « 7 j/7 » retiré du chapeau, s'il est d'origine */
  { const r = await store.get('rubriques/' + SLUG); if (r && r.chapo === CHAPO_7J) await store.set('rubriques/' + SLUG, { ...r, chapo: CHAPO }); }
  await titreTraiteur(store);
  await japonaisCouverts(store);
  await boissonsAlcoolisees(store);
  await himalayaGalerie(store);
  await plateauFruitsDeMer(store);
  await plateauFruitsDeMer2(store);
  await plateauFruitsDeMer3(store);
  await plateauFruitsDeMer4(store);
  await plateauFruitsDeMer5(store);
  await plateauFruitsDeMer6(store);
  await plateauFruitsDeMer7(store);
  await plateauFruitsDeMer8(store);
  await biereIndienne(store);
  await plateauNepalais(store);
  await plateauNepalaisOuvert(store);
  await plateauNepalaisPhotos(store);
  await vinsFichesCave(store);
  await vinsFichesCave2(store);
  await brouillyAppellation(store);
  await demiRougeRavatys(store);
  await demiBlancChablis(store);
  /* Jean-Luc (2026-12-02) : dix plateaux froids + plateau chaud ou froid */
  { const M = require('./plateaux-froids-monde'); await M.creerPlateauxFroidsMonde(store); await M.bandeauEstimation(store); await M.temperatures(store); }
  await vinsPlateaux(store);
  /* Jean-Luc (2026-12-03) : plateau chinois 100 % vapeur « Panier de Bambou » (server/plateau-dim-sum.js), une fois */
  await require('./plateau-dim-sum').creerPlateauDimSum(store);
  await require('./plateau-dim-sum').dimSum14(store); /* Jean-Luc 2026-12-08 : 14 dim sum */
  /* Jean-Luc (2026-12-03) : formule midi chinoise « Pause Lotus » (server/formule-midi-chinoise.js), une fois */
  await require('./formule-midi-chinoise').creerFormuleMidiChinoise(store);
  await require('./formule-midi-chinoise').platAuChoix(store);
  await require('./formule-midi-chinoise').titreOrigine(store);
  await require('./formule-midi-chinoise').maitreChang(store);
  await semaineBoissonOfferte(store);
  await indienNepalaisSansPerte(store);
}
/* Jean-Luc (2026-12-07) : « aucun plateau vendu à perte ». Les plateaux indien et népalais (25,90 € TTC) coûtaient plus cher
   que leur prix de vente avec les plats achetés au partenaire + l'emballage (4,60 € HT). Nouveau prix d'achat enregistré = le
   plateau le plus cher à composer (emballage compris), nouveau prix de vente = ce coût + 30 % au moins, arrondi en ,90.
   Un prix déjà monté à la main au-dessus n'est pas baissé. Avant/après gardés dans le drapeau. Une fois. */
const SANS_PERTE = {
  'plateau-repas-palais-de-jaipur': { prixCents: 4090, coutCents: 3141 },
  'plateau-repas-saveurs-de-katmandou': { prixCents: 4490, coutCents: 3439 },
};
async function indienNepalaisSansPerte(store) {
  if (await store.get('_migr/plateauxIndNepSansPerte')) return;
  const now = new Date().toISOString(), L = [];
  for (const [id, v] of Object.entries(SANS_PERTE)) {
    const p = await store.get('produits/' + id);
    if (!p) continue;
    const prixCents = Math.max(+p.prixCents || 0, v.prixCents);
    L.push({ id, avant: { prixCents: p.prixCents, coutCents: p.coutCents ?? null }, apres: { prixCents, coutCents: v.coutCents } });
    await store.set('produits/' + id, { ...p, prixCents, coutCents: v.coutCents, updatedAt: now });
  }
  await store.set('_migr/plateauxIndNepSansPerte', { at: now, changes: L });
}
/* Jean-Luc (2026-12-05), plateau de la semaine SEULEMENT : boisson sans alcool offerte, une au choix par plateau (« Choix de la
   boisson ») ; les boissons alcoolisées ne sont plus écrites dans la présentation (bloc de la page et fiche), mais restent à
   choisir, en supplément, dans le formulaire de commande. Une fois. */
async function semaineBoissonOfferte(store) {
  if (await store.get('_migr/semaineBoissonOfferte')) return;
  const p = await store.get('produits/' + DU_JOUR_SLUG);
  if (p) {
    const softs = ((p.groupes || []).find(g => g.id === 'boisson')?.options || []).filter(o => !/biere/.test(o.id));
    const opts = (softs.length ? softs : GROUPE_BOISSON.options).map(o => ({ ...o, supCents: 0 }));
    const choix = { ...GROUPE_BOISSON, titre: 'Choix de la boisson', legende: 'offerte', options: opts,
      aide: 'Une boisson sans alcool offerte par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 Coca-Cola et 1 Evian.' };
    const groupes = (p.groupes || []).some(g => g.id === 'boisson') ? p.groupes.map(g => g.id === 'boisson' ? choix : g) : [choix, ...(p.groupes || [])];
    const noms = opts.map(o => o.label.replace(/^(Eau|Jus)/, m => m.toLowerCase())).join(', ');
    const sousPhoto = [];
    for (const l of p.sousPhoto || []) {
      if (/^- \*\*Boissons? sans alcool|^- \*\*Boisson\*\*|^- \*\*Boisson (en supplément|au choix)/.test(l)) sousPhoto.push('- **Boisson sans alcool offerte** : une au choix (' + noms + ')');
      else if (/^- \*\*Boissons alcoolisées/.test(l) || /^\*L’abus d’alcool/.test(l)) continue;
      else sousPhoto.push(l);
    }
    if (!sousPhoto.some(l => /Boisson sans alcool offerte/.test(l))) { let k = -1; sousPhoto.forEach((l, i) => { if (/^- \*\*/.test(l)) k = i; }); sousPhoto.splice(k + 1, 0, '- **Boisson sans alcool offerte** : une au choix (' + noms + ')'); }
    await store.set('produits/' + DU_JOUR_SLUG, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/semaineBoissonOfferte', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02) : « Plateau de fruits de mer pour 2 », livré à domicile comme les plateaux repas. Prix fixés par
   Jean-Luc : 59 € TTC le plateau (pour deux), achat 40 €. Composition par personne dictée par Jean-Luc (crevettes roses :
   « 150 100 g » lu comme 100 g corrigé). Français (drapeau), mais livré le samedi (Jean-Luc : « si, il peut être livré le samedi ») : champ `samedi: true`.
   Minimum de commande = un plateau (59 €), pour qu'un couple puisse commander seul. Photo principale = présentoir de
   Jean-Luc ; galerie : son dôme cristal (emballage de livraison) puis les produits sur fond blanc. Une fois. */
const MER_SLUG = 'plateau-fruits-de-mer-pour-2';
const MER_BLANC = n => `/site/c/seafood30/blanc/${n}.webp`;
async function plateauFruitsDeMer(store) {
  if (await store.get('_migr/plateauFruitsDeMer')) return;
  if (!(await store.get('produits/' + MER_SLUG))) {
    const f = fiche(['fruits-de-mer', 'fruits de mer', 5900, '', [], ['Crustacés', 'Mollusques', 'Sulfites'], '', true], 50);
    const extrait = 'Pour 2 personnes : ½ homard, 6 huîtres de pleine mer, 6 langoustines, crevettes roses et grises, bulots, bigorneaux et coquillages, par personne.';
    await store.set('produits/' + MER_SLUG, { ...f, id: MER_SLUG, slug: MER_SLUG, titre: 'Plateau de fruits de mer pour 2 (français)', origine: 'français', samedi: true,
      rangement: 'plateaux-mer', moisPlateau: [], prixCents: 5900, coutCents: 4000, minCommandeCents: 5900, extrait, description: [extrait],
      sousPhoto: ['Un vrai plateau de fruits de mer, en plat principal pour deux. Pour chaque personne :', '',
        '- **Homard** : ½ homard cuit (un homard entier pour le plateau)',
        '- **Huîtres** : 6 huîtres de pleine mer (12 pour le plateau)',
        '- **Langoustines** : 6 langoustines cuites (12 pour le plateau)',
        '- **Crevettes roses** : 100 g de crevettes roses cuites, environ 8 à 12 pièces selon le calibre',
        '- **Crevettes grises** : 150 g de crevettes grises cuites',
        '- **Bulots** : 250 g de bulots cuits, environ 8 à 10 pièces',
        '- **Bigorneaux** : 150 g de bigorneaux cuits',
        '- **Coquillages** : 3 palourdes, praires ou amandes de mer, selon la saison', '',
        'Livré avec rince-doigts, vinaigre à l’échalote, serviettes, un bac et un petit coffret en plastique pour les coquilles.',
        'Livré à bonne température, dans une caisse isotherme de traiteur.',
        'À commander la veille avant midi pour le lendemain. Livraison offerte dans un rayon de 8 km autour de notre laboratoire, dès un plateau.'],
      photos: [
        { src: '/site/c/plateaux-repas/fruits-de-mer/plateau.webp', alt: 'Plateau de fruits de mer Magnolia : huîtres, homard, tourteau, langoustines, crevettes et bulots' },
        { src: '/site/c/plateaux-repas/fruits-de-mer/dome-cristal.webp', alt: 'Le plateau de fruits de mer livré sous son dôme transparent' },
        { src: MER_BLANC('demi-homard'), alt: 'Demi-homard cuit' }, { src: MER_BLANC('pleine-mer'), alt: 'Huîtres de pleine mer' },
        { src: MER_BLANC('langoustines-v2'), alt: 'Langoustines cuites' }, { src: MER_BLANC('crevettes-roses-v3'), alt: 'Crevettes roses cuites' },
        { src: MER_BLANC('crevettes-grises'), alt: 'Crevettes grises' }, { src: MER_BLANC('bulots'), alt: 'Bulots cuits' }],
      photosOrigine: [], groupes: [] });
    /* boissons au choix, comme sur les autres plateaux (vin blanc, champagne…) : groupes et lignes repris du plateau Riviera */
    const ref = await store.get('produits/plateau-repas-riviera'), m = await store.get('produits/' + MER_SLUG);
    if (ref && m) {
      const groupes = (ref.groupes || []).filter(g => ['boisson', 'alcool'].includes(g.id));
      const lignes = (ref.sousPhoto || []).filter(l => /^- \*\*Boissons|abus d’alcool/.test(l));
      const sp = m.sousPhoto.slice(), i = sp.findIndex(l => /^Livré avec rince-doigts/.test(l));
      sp.splice(i, 0, ...lignes, '');
      await store.set('produits/' + MER_SLUG, { ...m, groupes, sousPhoto: sp });
    }
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r,
    textesSections: { ...(r.textesSections || {}), 'plateaux-mer': (r.textesSections || {})['plateaux-mer'] || 'Le plaisir d’un plateau de fruits de mer à la maison : huîtres, crevettes grises et bulots pour deux, livrés à bonne température avec tout le nécessaire pour la dégustation.' } });
  await store.set('_migr/plateauFruitsDeMer', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02, 2e version) : plateau de fruits de mer pour 2 sans homard, sans bigorneaux ni palourdes ;
   12 huîtres de pleine mer et 6 langoustines pour le plateau ; crevettes roses, crevettes grises et bulots inchangés.
   Prix gardé à 59 € en attendant que Jean-Luc le fixe. Composition, extrait, photos (demi-homard retiré). Une fois. */
const MER_COMPO_2 = [
  '- **Huîtres** : 12 huîtres de pleine mer pour le plateau (6 par personne)',
  '- **Langoustines** : 6 langoustines cuites pour le plateau (3 par personne)',
  '- **Crevettes roses** : 100 g de crevettes roses cuites par personne, environ 8 à 12 pièces selon le calibre',
  '- **Crevettes grises** : 150 g de crevettes grises cuites par personne',
  '- **Bulots** : 250 g de bulots cuits par personne, environ 8 à 10 pièces'];
const MER_EXTRAIT_2 = 'Pour 2 personnes : 12 huîtres de pleine mer, 6 langoustines, crevettes roses, crevettes grises et bulots.';
async function plateauFruitsDeMer2(store) {
  if (await store.get('_migr/plateauFruitsDeMer2')) return;
  const p = await store.get('produits/' + MER_SLUG);
  if (p) {
    const sp = (p.sousPhoto || []).slice();
    const i = sp.findIndex(l => /^- \*\*Homard\*\*/.test(l)), j = sp.findIndex(l => /^- \*\*Coquillages\*\*/.test(l));
    if (i >= 0 && j >= i) sp.splice(i, j - i + 1, ...MER_COMPO_2);
    const k = sp.findIndex(l => /^Un vrai plateau de fruits de mer, en plat principal pour deux\. Pour chaque personne :$/.test(l));
    if (k >= 0) sp[k] = 'Un vrai plateau de fruits de mer, en plat principal pour deux :';
    const ext = /½ homard/.test(p.extrait || '') ? MER_EXTRAIT_2 : p.extrait;
    const photos = (p.photos || []).filter(ph => !/demi-homard/.test(ph?.src || ph)).map(ph => ph?.src === '/site/c/plateaux-repas/fruits-de-mer/plateau.webp' && /homard/.test(ph.alt || '') ? { ...ph, alt: 'Plateau de fruits de mer Magnolia : huîtres, langoustines, crevettes et bulots' } : ph);
    await store.set('produits/' + MER_SLUG, { ...p, sousPhoto: sp, extrait: ext, description: (p.description || []).map(d => d === p.extrait ? ext : d), photos, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauFruitsDeMer2', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02, 3e version : « le plateau est beaucoup trop cher ») : langoustines et crevettes roses retirées.
   Reste : 12 huîtres de pleine mer, crevettes grises et bulots. Prix gardé à 59 € en attendant Jean-Luc. Une fois. */
const MER_EXTRAIT_3 = 'Pour 2 personnes : 12 huîtres de pleine mer, crevettes grises et bulots.';
async function plateauFruitsDeMer3(store) {
  if (await store.get('_migr/plateauFruitsDeMer3')) return;
  const p = await store.get('produits/' + MER_SLUG);
  if (p) {
    const sp = (p.sousPhoto || []).filter(l => !/^- \*\*(Langoustines|Crevettes roses)\*\*/.test(l));
    const ext = p.extrait === MER_EXTRAIT_2 ? MER_EXTRAIT_3 : p.extrait;
    const photos = (p.photos || []).filter(ph => !/langoustines|crevettes-roses/.test(ph?.src || ph))
      .map(ph => /langoustines/.test(ph?.alt || '') && ph?.src === '/site/c/plateaux-repas/fruits-de-mer/plateau.webp' ? { ...ph, alt: 'Plateau de fruits de mer Magnolia : huîtres, crevettes et bulots' } : ph);
    await store.set('produits/' + MER_SLUG, { ...p, sousPhoto: sp, extrait: ext, description: (p.description || []).map(d => d === p.extrait ? ext : d), photos, updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG), t = (r?.textesSections || {})['plateaux-mer'];
  const MER_TEXTE_AVANT = /huîtres, (homard, )?langoustines, crevettes et coquillages/;
  if (r && t && MER_TEXTE_AVANT.test(t)) await store.set('rubriques/' + SLUG, { ...r,
    textesSections: { ...r.textesSections, 'plateaux-mer': t.replace(MER_TEXTE_AVANT, 'huîtres, crevettes grises et bulots') } });
  await store.set('_migr/plateauFruitsDeMer3', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02, 4e version) : « c'est de la livraison à domicile » → le dôme cristal devient la photo principale, à la
   place du présentoir (retiré) ; prix 69 € TTC le plateau (au lieu de 59 €, seulement s'il est encore à 59 €). Une fois. */
const MER_DOME = '/site/c/plateaux-repas/fruits-de-mer/dome-cristal.webp';
async function plateauFruitsDeMer4(store) {
  if (await store.get('_migr/plateauFruitsDeMer4')) return;
  const p = await store.get('produits/' + MER_SLUG);
  if (p) {
    const L = (p.photos || []).filter(ph => (ph?.src || ph) !== '/site/c/plateaux-repas/fruits-de-mer/plateau.webp');
    const dome = L.find(ph => (ph?.src || ph) === MER_DOME) || { src: MER_DOME, alt: 'Le plateau de fruits de mer livré sous son dôme transparent' };
    const photos = [dome, ...L.filter(ph => ph !== dome)];
    await store.set('produits/' + MER_SLUG, { ...p, photos, ...(p.prixCents === 5900 ? { prixCents: 6900 } : {}), ...(p.minCommandeCents === 5900 ? { minCommandeCents: 6900 } : {}), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauFruitsDeMer4', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02, 5e version) : 79,90 € TTC le plateau ; achat 43 € = 40 € + 3 € pour le dôme. Livraison non comptée
   (livreur payé au mois), rince-doigts et vinaigre offerts par le poissonnier. Seulement si encore à 69 € / 40 €. Une fois. */
async function plateauFruitsDeMer5(store) {
  if (await store.get('_migr/plateauFruitsDeMer5')) return;
  const p = await store.get('produits/' + MER_SLUG);
  if (p) await store.set('produits/' + MER_SLUG, { ...p, ...(p.prixCents === 6900 ? { prixCents: 7990 } : {}), ...(p.minCommandeCents === 6900 ? { minCommandeCents: 7990 } : {}),
    ...(p.coutCents === 4000 ? { coutCents: 4300 } : {}), updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauFruitsDeMer5', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02, 6e version) : on ajoute un pot de tarama au saumon (achat 3 € → achat du plateau 43 € + 3 € = 46 €),
   2 mini-plaquettes de beurre salé et du pain coupé en tranches (pas de prix d'achat donné : non comptés). Composition,
   accroche sous le prix, allergènes et photo du tarama. Une fois. */
const MER_EXTRAIT_6 = 'Pour 2 personnes : 12 huîtres de pleine mer, crevettes grises, bulots et un pot de tarama au saumon, avec pain en tranches et beurre salé.';
async function plateauFruitsDeMer6(store) {
  if (await store.get('_migr/plateauFruitsDeMer6')) return;
  const p = await store.get('produits/' + MER_SLUG);
  if (p) {
    const sp = (p.sousPhoto || []).slice();
    if (!sp.some(l => /tarama/i.test(l))) {
      const i = sp.findIndex(l => /^- \*\*Bulots\*\*/.test(l));
      sp.splice(i >= 0 ? i + 1 : sp.length, 0, '- **Tarama** : un pot de tarama au saumon', '- **Pain et beurre** : pain coupé en tranches et 2 mini-plaquettes de beurre salé');
    }
    const ext = p.extrait === MER_EXTRAIT_3 ? MER_EXTRAIT_6 : p.extrait;
    const photos = (p.photos || []).some(ph => /tarama/.test(ph?.src || ph)) ? p.photos : [...(p.photos || []), { src: MER_BLANC('tarama-v2'), alt: 'Tarama' }];
    const allergenes = [...new Set([...(p.allergenes || []), 'Poissons', 'Œufs', 'Gluten', 'Lait'])];
    await store.set('produits/' + MER_SLUG, { ...p, sousPhoto: sp, extrait: ext, description: (p.description || []).map(d => d === p.extrait ? ext : d), photos, allergenes,
      ...(p.coutCents === 4300 ? { coutCents: 4600 } : {}), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauFruitsDeMer6', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02, 7e version) : + 6 crevettes roses (achat 5 €), pain de seigle en tranches (achat 2 €), bulots 300 g
   pour le plateau (au lieu de 250 g par personne), pot de tarama au saumon de 90 g. Achat 46 € → 53 €. Prix de vente 79,90 € → 95 € TTC
   (Jean-Luc), minimum de commande = 1 plateau. Une fois. */
const MER_EXTRAIT_7 = 'Pour 2 personnes : 12 huîtres de pleine mer, 6 crevettes roses, crevettes grises, bulots et tarama au saumon, avec pain de seigle et beurre salé.';
async function plateauFruitsDeMer7(store) {
  if (await store.get('_migr/plateauFruitsDeMer7')) return;
  const p = await store.get('produits/' + MER_SLUG);
  if (p) {
    let sp = (p.sousPhoto || []).map(l => /^- \*\*Bulots\*\* : 250 g/.test(l) ? '- **Bulots** : 300 g de bulots cuits pour le plateau'
      : l === '- **Tarama** : un pot de tarama au saumon' ? '- **Tarama** : un pot de tarama au saumon (90 g)'
      : l === '- **Pain et beurre** : pain coupé en tranches et 2 mini-plaquettes de beurre salé' ? '- **Pain et beurre** : pain de seigle coupé en tranches et 2 mini-plaquettes de beurre salé' : l);
    if (!sp.some(l => /^- \*\*Crevettes roses\*\*/.test(l))) {
      const i = sp.findIndex(l => /^- \*\*Crevettes grises\*\*/.test(l));
      sp.splice(i >= 0 ? i : sp.length, 0, '- **Crevettes roses** : 6 crevettes roses cuites pour le plateau');
    }
    const ext = p.extrait === MER_EXTRAIT_6 ? MER_EXTRAIT_7 : p.extrait;
    const photos = (p.photos || []).some(ph => /crevettes-roses/.test(ph?.src || ph)) ? p.photos : (() => { const L = (p.photos || []).slice(), i = L.findIndex(ph => /crevettes-grises/.test(ph?.src || ph)); L.splice(i >= 0 ? i : L.length, 0, { src: MER_BLANC('crevettes-roses-v3'), alt: 'Crevettes roses cuites' }); return L; })();
    await store.set('produits/' + MER_SLUG, { ...p, sousPhoto: sp, extrait: ext, description: (p.description || []).map(d => d === p.extrait ? ext : d), photos,
      ...(p.coutCents === 4600 ? { coutCents: 5300 } : {}), ...(p.prixCents === 7990 ? { prixCents: 9500 } : {}), ...(p.minCommandeCents === 7990 ? { minCommandeCents: 9500 } : {}), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauFruitsDeMer7', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02) : « pour le plateau », ça sert à rien → retiré des lignes crevettes roses et bulots. Une fois. */
async function plateauFruitsDeMer8(store) {
  if (await store.get('_migr/plateauFruitsDeMer8')) return;
  const p = await store.get('produits/' + MER_SLUG);
  if (p) await store.set('produits/' + MER_SLUG, { ...p, sousPhoto: (p.sousPhoto || []).map(l => l === '- **Crevettes roses** : 6 crevettes roses cuites pour le plateau' ? '- **Crevettes roses** : 6 crevettes roses cuites'
    : l === '- **Bulots** : 300 g de bulots cuits pour le plateau' ? '- **Bulots** : 300 g de bulots cuits' : l), updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauFruitsDeMer8', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02) : sur le plateau Palais de l’Himalaya seulement, la photo principale reste et la galerie en dessous
   prend ses 7 photos HD (curries, biryanis, samossas). Elles remplacent les 13 petites photos floues mises avant (dossier
   /plateaux-repas/himalaya/, retirées). Ajoutées à la suite des photos déjà là, sans doublon. Une fois. */
const HIMALAYA_GALERIE = [
  ['thali-curries-naan', 'Curries indiens, riz au safran et naans'], ['curry-poulet', 'Curry de poulet aux piments'],
  ['curries-riz-naan', 'Curries, riz basmati et naan'], ['biryani', 'Biryani au poulet'], ['biryani-cassolette', 'Biryani en cassolette'],
  ['biryani-agneau', 'Biryani d’agneau et crudités'], ['samossas-tikka-ardoise', 'Samossas, poulet tikka et dessert sur ardoise'],
].map(([n, alt]) => ({ src: `/site/c/plateaux-repas/himalaya-hd/${n}.webp`, alt }));
async function himalayaGalerie(store) {
  if (await store.get('_migr/plateauHimalayaGalerieHD')) return;
  const p = await store.get('produits/' + INDIEN_SLUG);
  if (p) {
    const gardees = (p.photos || []).filter(ph => !String(ph?.src || ph).includes('/plateaux-repas/himalaya/'));
    const deja = new Set(gardees.map(ph => ph?.src || ph));
    await store.set('produits/' + INDIEN_SLUG, { ...p, photos: [...gardees, ...HIMALAYA_GALERIE.filter(ph => !deja.has(ph.src))], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauHimalayaGalerieHD', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02) : l'origine entre parenthèses à côté du nom de CHAQUE plateau, « pour aider le client à choisir »
   (ex. « Plateau Palais de l’Himalaya (indien) »). Posée dans le titre (page, fiche, sélection, devis, back-office) et dans le
   champ `origine`. Un nouveau plateau : mettre son origine dans le titre au back-office. Une fois. */
const ORIGINES = {
  'plateau-fruits-de-mer-pour-2': 'français',
  'plateau-repas-palais-de-jaipur': 'indien', 'plateau-repas-jardin-de-canton': 'chinois', 'plateau-repas-panier-de-bambou': 'chinois', 'plateau-repas-soleil-des-iles': 'antillais',
  'plateau-repas-saveurs-de-beyrouth': 'libanais', 'plateau-repas-fiesta-de-valence': 'espagnol', 'plateau-repas-fleur-de-kyoto': 'japonais',
  'plateau-repas-bistrot-du-chef': 'français', 'plateau-repas-du-jour': 'français', 'plateau-repas-prestige': 'français',
  'plateau-repas-riviera': 'français', 'plateau-repas-escale-oceane': 'français', 'plateau-repas-jardin-potager': 'français',
  'plateau-repas-tradition-francaise': 'français',
};
async function origines(store) {
  if (await store.get('_migr/plateauxOrigines')) return;
  for (const [slug, o] of Object.entries(ORIGINES)) {
    const p = await store.get('produits/' + slug);
    if (!p || !p.titre) continue;
    const titre = /\([^)]*\)\s*$/.test(p.titre) ? p.titre : `${p.titre} (${o})`;
    await store.set('produits/' + slug, { ...p, titre, origine: o, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxOrigines', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-01/02, confirmé en connaissance de cause) : le plateau indien s'appelle « Palais de l’Himalaya » (au lieu de
   « Palais de Jaipur »). Exception voulue à la règle « nom du fournisseur jamais visible », pour CE plateau seulement (NOM_PLATEAU_INDIEN,
   retiré avant les contrôles INTERDIT de seo.js / textes.js / blog.js). L'adresse (plateau-repas-palais-de-jaipur) ne change pas,
   pour ne casser ni les commandes ni les liens. Textes enregistrés (fiche et rubrique). Une fois. */
const versHimalaya = v => typeof v === 'string' ? v.replace(/Palais de Jaipur/g, 'Palais de l’Himalaya') : Array.isArray(v) ? v.map(versHimalaya) : (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, versHimalaya(x)])) : v);
async function himalaya(store) {
  if (await store.get('_migr/plateauHimalaya')) return;
  const p = await store.get('produits/' + INDIEN_SLUG);
  if (p) await store.set('produits/' + INDIEN_SLUG, versHimalaya({ ...p, updatedAt: new Date().toISOString() }));
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r, textesSections: versHimalaya(r.textesSections || {}), chapo: versHimalaya(r.chapo), introTexte: versHimalaya(r.introTexte) });
  await store.set('_migr/plateauHimalaya', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-01) : le plateau du jour reprend sa photo d'avant (plateau noir : volaille sauce crème, flan, tarte aux pommes). Une fois. */
async function photoDuJourRemise(store) {
  if (await store.get('_migr/plateauDuJourPhotoRemise')) return;
  const p = await store.get('produits/' + DU_JOUR_SLUG);
  if (p && p.photosOrigine?.length && p.photos?.[0]?.src === PHOTO_UNIQUE.src) {
    const { photosOrigine, ...reste } = p;
    await store.set('produits/' + DU_JOUR_SLUG, { ...reste, photos: photosOrigine, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauDuJourPhotoRemise', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-01) : « comme c'est un brouillon », TOUS les plateaux prennent la même photo, celle du plateau kraft
   (quiche, melon, salade, feuilleté, fromages). Les photos d'avant sont gardées dans `photosOrigine` (fiches) et
   `photoOrigine` / `photoAccueilOrigine` (rubrique) pour les remettre plus tard. Une fois. */
const PHOTO_UNIQUE = { src: PH('tradition-francaise-v3'), alt: 'Plateau repas Magnolia : quiche et melon, feuilleté sur salade, fromages et dessert' };
async function photoUnique(store) {
  if (await store.get('_migr/plateauxPhotoUnique')) return;
  const now = new Date().toISOString();
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG || [SAC_SLUG, DU_JOUR_SLUG].includes(p.slug || id)) continue; /* le plateau du jour garde sa photo (Jean-Luc, 2026-12-01) */
    await store.set('produits/' + id, { ...p, photosOrigine: p.photosOrigine || p.photos || [], photos: [{ ...PHOTO_UNIQUE }], updatedAt: now });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r, photoOrigine: r.photoOrigine || r.photo || '', photoAccueilOrigine: r.photoAccueilOrigine || r.photoAccueil || '',
    photo: PHOTO_UNIQUE.src, photoAccueil: PHOTO_UNIQUE.src });
  await store.set('_migr/plateauxPhotoUnique', { at: now });
}
/* Jean-Luc (2026-12-01) : « fait maison » seulement sur les plateaux chinois, antillais, indien (et libanais) ; retiré des plateaux
   français et des textes de la page qui le disaient pour tous. Sur les fiches et la rubrique enregistrées. Une fois. */
const sansFaitMaison = t => typeof t !== 'string' ? t : t
  .replace(/,\s*généreux et fait maison dans notre laboratoire de Villebon-sur-Yvette/gi, ', simple et généreux')
  .replace(/,\s*tout est fait maison dans notre laboratoire de Villebon-sur-Yvette/gi, '')
  .replace(/,\s*faits? maison,/gi, ',')
  .replace(/\s+faits? maison\b/gi, '');
const nettoieFM = v => Array.isArray(v) ? v.map(sansFaitMaison) : sansFaitMaison(v);
async function faitMaisonExotiques(store) {
  if (await store.get('_migr/plateauxFaitMaison')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG || ['plateau-repas-soleil-des-iles', 'plateau-repas-jardin-de-canton', INDIEN_SLUG].includes(p.slug || id) || /liban/i.test(p.slug || id)) continue;
    const n = { ...p, extrait: nettoieFM(p.extrait), description: nettoieFM(p.description), sousPhoto: nettoieFM(p.sousPhoto), chapo: nettoieFM(p.chapo) };
    if (JSON.stringify(n) !== JSON.stringify(p)) await store.set('produits/' + id, { ...n, updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) {
    const ts = Object.fromEntries(Object.entries(r.textesSections || {}).map(([k, v]) => [k, sansFaitMaison(v)]));
    const n = { ...r, textesSections: ts, chapo: sansFaitMaison(r.chapo), introTexte: sansFaitMaison(r.introTexte), accroche: sansFaitMaison(r.accroche),
      seoDescription: r.seoDescription === SEO_DESC_FM ? SEO_DESC : sansFaitMaison(r.seoDescription) };
    if (JSON.stringify(n) !== JSON.stringify(r)) await store.set('rubriques/' + SLUG, n);
  }
  await store.set('_migr/plateauxFaitMaison', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-01) : plus de « Dès 19,90 € » dans la description (Google et aperçu du lien envoyé). Seulement si le texte est d'origine. Une fois. */
async function seoSansPrix(store) {
  if (await store.get('_migr/plateauxSeoSansPrix')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r && r.seoDescription === SEO_DESC_19) await store.set('rubriques/' + SLUG, { ...r, seoDescription: SEO_DESC });
  await store.set('_migr/plateauxSeoSansPrix', { at: new Date().toISOString() });
}
/* la photo de la caisse (Jean-Luc, 2026-12-01) remplace le dessin dans l'option « Gardez vos plateaux au frais ! ». Une fois. */
async function caissePhoto(store) {
  if (await store.get('_migr/plateauxCaissePhoto')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG || !(p.groupes || []).some(g => g.id === 'sac')) continue;
    await store.set('produits/' + id, { ...p, groupes: p.groupes.map(g => g.id === 'sac' ? { ...g, options: (g.options || []).map(o => o.id === 'sac-isotherme' ? { ...o, label: GROUPE_SAC.options[0].label, photos: [CAISSE_PHOTO] } : o) } : g), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxCaissePhoto', { at: new Date().toISOString() });
}
async function caisseRefrigeree(store) {
  if (await store.get('_migr/plateauxCaisseRefrigeree')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG || !(p.groupes || []).some(g => g.id === 'sac')) continue;
    await store.set('produits/' + id, { ...p, groupes: p.groupes.map(g => g.id === 'sac' ? GROUPE_SAC : g), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxCaisseRefrigeree', { at: new Date().toISOString() });
}

/* Plateau repas antillais de la maison (Jean-Luc, 2026-11-30) : accras en entrée, colombo de poulet et son riz, pain,
   part de gâteau à l'ananas fait maison. Photos des produits antillais du catalogue. Prix fixé par Claude, dans la gamme
   des autres plateaux (29 € à 39 €) ; prix d'achat laissé vide (produit Magnolia) : à saisir au back-office. Placé en premier. */
const ANTILLAIS = {
  slug: 'plateau-repas-soleil-des-iles', titre: 'Plateau repas · Soleil des îles', prixCents: 1990, coutCents: 880,
  extrait: 'Accras de morue · Colombo de poulet et son riz · Pain · Gâteau à l’ananas fait maison.',
  sousPhoto: ['Un repas complet aux couleurs des Antilles, de l’entrée au dessert :', '',
    '- **Entrée** : accras de morue croustillants, cuits le jour même',
    '- **Plat** : colombo de poulet mijoté aux épices créoles, et son riz blanc',
    '- **Pain** : petit pain individuel',
    '- **Dessert** : part de gâteau à l’ananas fait maison', '',
    LIVRE, DELAI],
  photos: [{ src: PHOTO_JOUR, alt: 'Plateau repas noir à couvercle transparent' }],
  allergenes: ['Gluten', 'Œufs', 'Poissons', 'Lait', 'Céleri', 'Moutarde'],
};
async function plateauAntillais(store) {
  if (await store.get('_migr/plateauRepasAntillais1')) return;
  if (!(await store.get('produits/' + ANTILLAIS.slug))) {
    const f = fiche(['soleil-des-iles', 'Soleil des îles', ANTILLAIS.prixCents, '', [], ANTILLAIS.allergenes, '', false], -1);
    await store.set('produits/' + ANTILLAIS.slug, { ...f, id: ANTILLAIS.slug, slug: ANTILLAIS.slug, titre: ANTILLAIS.titre, coutCents: ANTILLAIS.coutCents,
      extrait: ANTILLAIS.extrait, description: [ANTILLAIS.extrait], sousPhoto: ANTILLAIS.sousPhoto, photos: ANTILLAIS.photos });
  }
  await store.set('_migr/plateauRepasAntillais1', { at: new Date().toISOString() });
}
async function creer(store) {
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

/* une seule fois (Jean-Luc, 2026-11-30) : nouveaux noms et adresses des plateaux (plus ceux du partenaire), minimum 3 plateaux,
   commande 48 h à l'avance. Titre, texte et photo changés seulement s'ils n'ont pas été retouchés au back-office. */
async function plateauxRepas2(store) {
  if (await store.get('_migr/plateauxRepas2')) return;
  const neuf = new Map(PLATEAUX.map((x, i) => [x[0], { x, i }]));
  const vieuxTitres = {}; for (const [a, b] of Object.entries(ANCIENS)) vieuxTitres[b] = a;
  let n = 0;
  for (const [ancien, nouveau] of Object.entries(ANCIENS)) {
    const p = await store.get('produits/plateau-repas-' + ancien), id = 'plateau-repas-' + nouveau;
    if (!p || await store.get('produits/' + id)) continue;
    const f = fiche(neuf.get(nouveau).x, neuf.get(nouveau).i);
    const vieillePhoto = `/site/c/plateaux-repas/${ancien}.webp`;
    await store.set('produits/' + id, {
      ...p, id, slug: id, min: 3, minimumTexte: f.minimumTexte, delaiCommande: f.delaiCommande,
      titre: /^Plateau repas · /.test(p.titre || '') ? f.titre : p.titre,
      photos: (p.photos || []).map(ph => ph.src === vieillePhoto ? { ...ph, src: f.photos[0].src, alt: f.titre } : ph),
      sousPhoto: (p.sousPhoto || []).map(l => /^À commander au plus tard la veille/.test(l) ? DELAI : l),
      seoTitre: null, seoAuto: null, updatedAt: new Date().toISOString(),
    });
    await store.delete('produits/plateau-repas-' + ancien); n++;
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) {
    const vieille = PH('table-francaise'), nv = x => (x === vieille ? PH('tradition-francaise') : x);
    await store.set('rubriques/' + SLUG, { ...r, chapo: r.chapo === CHAPO_1 ? CHAPO : r.chapo, photoAccueil: nv(r.photoAccueil), photo: nv(r.photo), bandeauPhoto: nv(r.bandeauPhoto) });
  }
  await store.set('_migr/plateauxRepas2', { at: new Date().toISOString(), fiches: n });
}

/* Prix donnés par Jean-Luc (2026-11-30) : plateau antillais 19,90 € TTC, prix d'achat 8 € HT (stocké TTC : 8,80 €). Une fois,
   seulement si le prix n'a pas déjà été changé au back-office. */
async function prixAntillais(store) {
  if (await store.get('_migr/plateauRepasAntillaisPrix1')) return;
  const p = await store.get('produits/' + ANTILLAIS.slug);
  if (p && p.prixCents === 2900) await store.set('produits/' + ANTILLAIS.slug, { ...p, prixCents: ANTILLAIS.prixCents, coutCents: ANTILLAIS.coutCents, updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauRepasAntillaisPrix1', { at: new Date().toISOString() });
}

/* Plateau repas chinois (Jean-Luc, 2026-11-30) : assortiment vapeur, brochettes de poulet, riz cantonais, litchis.
   Mêmes prix que le plateau antillais (19,90 € TTC, achat 8 € HT). Photos des produits du buffet chinois du catalogue. */
const CHINOIS = {
  slug: 'plateau-repas-jardin-de-canton', titre: 'Plateau repas · Jardin de Canton', prixCents: 1990, coutCents: 880,
  extrait: 'Assortiment de bouchées vapeur · Brochettes de poulet yakitori · Riz cantonais · Litchis.',
  sousPhoto: ['Un repas complet aux saveurs de la Chine, de l’entrée au dessert :', '',
    '- **Entrée** : assortiment de bouchées vapeur',
    '- **Plat** : brochettes de poulet yakitori, laquées et grillées',
    '- **Accompagnement** : riz cantonais',
    '- **Dessert** : litchis au sirop', '',
    LIVRE_CH, DELAI],
  photos: [{ src: PHOTO_JOUR, alt: 'Plateau repas noir à couvercle transparent' }],
  allergenes: ['Gluten', 'Crustacés', 'Œufs', 'Soja', 'Sésame'],
};
async function plateauChinois(store) {
  if (await store.get('_migr/plateauRepasChinois1')) return;
  if (!(await store.get('produits/' + CHINOIS.slug))) {
    const f = fiche(['jardin-de-canton', 'Jardin de Canton', CHINOIS.prixCents, '', [], CHINOIS.allergenes, '', false], -1);
    await store.set('produits/' + CHINOIS.slug, { ...f, id: CHINOIS.slug, slug: CHINOIS.slug, titre: CHINOIS.titre, coutCents: CHINOIS.coutCents, ordre: -0.5,
      extrait: CHINOIS.extrait, description: [CHINOIS.extrait], sousPhoto: CHINOIS.sousPhoto, photos: CHINOIS.photos });
  }
  await store.set('_migr/plateauRepasChinois1', { at: new Date().toISOString() });
}

async function platsDuJour(store) {
  if (await store.get('_migr/plateauxDuJour1')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r, ...SECTIONS });
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG || p.rangement) continue;
    await store.set('produits/' + id, { ...p, rangement: [ANTILLAIS.slug, CHINOIS.slug].includes(p.slug) ? 'plateaux-jour' : 'plateaux-repas' });
  }
  await store.set('_migr/plateauxDuJour1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : plus de minimum de plateaux (on peut en commander 1), mais la livraison demande 200 € de commande au total
   (affiché sur la page, les fiches et Ma sélection, où l'envoi est bloqué tant qu'il manque). Une fois. */
async function sansMinimum(store) {
  if (await store.get('_migr/plateauxRepasMin200')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    await store.set('produits/' + id, { ...p, min: p.min === 3 ? 1 : p.min, minimumTexte: null, minCommandeCents: MIN_CMD,
      sousPhoto: (p.sousPhoto || []).map(l => l === DELAI_2 ? DELAI : l), updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r && r.chapo === CHAPO_2) await store.set('rubriques/' + SLUG, { ...r, chapo: CHAPO });
  await store.set('_migr/plateauxRepasMin200', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : sa photo de plateau sur les deux plateaux du jour, et la vidéo de réunion (Pexels 8519404) en bandeau de la page.
   La vignette de l'accueil prend la vidéo par VIDEOS_ACCUEIL (server/views.js). Une fois. */
async function photoEtVideo(store) {
  if (await store.get('_migr/plateauxRepasPhotoVideo1')) return;
  for (const slug of [ANTILLAIS.slug, CHINOIS.slug]) {
    const p = await store.get('produits/' + slug);
    if (p) await store.set('produits/' + slug, { ...p, photos: [{ src: PHOTO_JOUR, alt: p.titre }], updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r && !r.bandeauVideo) await store.set('rubriques/' + SLUG, { ...r, bandeauVideo: BANDEAU_V, bandeauPoster: BANDEAU_P });
  await store.set('_migr/plateauxRepasPhotoVideo1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : une boisson comprise par plateau, au choix parmi cinq (sans supplément). Groupe « en portions »
   avec une boisson par plateau : le total des boissons = le nombre de plateaux. Ligne « Boisson » ajoutée à la description. Une fois. */
const BOISSONS = ['Coca-Cola Zéro (canette)', 'Coca-Cola (canette)', 'Eau Evian (50 cl)', 'Eau pétillante San Pellegrino (50 cl)', 'Jus d’orange (canette)'];
const GROUPE_BOISSON = {
  id: 'boisson', titre: 'Votre boisson', singulier: 'boisson', unite: 'boisson', par: 'plateau', mode: 'quantites', minParVariete: 1, facultatif: false,
  aide: 'Une boisson comprise par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 Coca-Cola et 1 Evian.',
  options: BOISSONS.map(label => ({ id: label.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), label, supCents: 0 })),
};
const LIGNE_BOISSON = '- **Boisson** : une boisson au choix (Coca-Cola, Coca-Cola Zéro, Evian, San Pellegrino ou jus d’orange)';
async function boissons(store) {
  if (await store.get('_migr/plateauxRepasBoisson1')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    const sp = [...(p.sousPhoto || [])];
    if (!sp.some(l => /^- \*\*Boisson\*\*/.test(l))) {
      let k = -1; sp.forEach((l, i) => { if (/^- \*\*/.test(l)) k = i; });
      sp.splice(k >= 0 ? k + 1 : sp.length, 0, LIGNE_BOISSON);
    }
    await store.set('produits/' + id, { ...p, groupes: [...(p.groupes || []).filter(g => g.id !== 'boisson'), GROUPE_BOISSON], sousPhoto: sp, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxRepasBoisson1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : page de test pour trouver des idées avec le futur responsable du département : ses 10 photos de plateaux
   remplacent celles des 10 plateaux d'origine (textes, étiquettes et logos effacés). Vidéo de bandeau : deux collègues qui déjeunent
   (Pexels 4109359) puis la réunion d'avant (8519404), sous un nouveau nom pour passer le cache. Une fois. */
async function photosEtVideo2(store) {
  if (await store.get('_migr/plateauxRepasPhotos2')) return;
  for (const [slug] of PLATEAUX) {
    const id = 'plateau-repas-' + slug, p = await store.get('produits/' + id);
    if (p) await store.set('produits/' + id, { ...p, photos: [{ src: PH(slug + '-v2'), alt: p.titre }], updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r && (!r.bandeauVideo || r.bandeauVideo === '/site/v/bandeaux/plateaux-repas.mp4')) await store.set('rubriques/' + SLUG, { ...r, bandeauVideo: BANDEAU_V, bandeauPoster: BANDEAU_P });
  await store.set('_migr/plateauxRepasPhotos2', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : commande la veille avant 14 h (au lieu de 48 h), livraison dès 150 € (au lieu de 200 €),
   offerte à moins de 8 km du laboratoire (règle dans public/js/livraison-paliers.js). Textes changés seulement s'ils sont d'origine. Une fois. */
async function veille150(store) {
  if (await store.get('_migr/plateauxRepasVeille150')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    await store.set('produits/' + id, { ...p, delaiCommande: p.delaiCommande === '48 h' ? DELAI_CMD : p.delaiCommande,
      minCommandeCents: p.minCommandeCents === 20000 ? MIN_CMD : p.minCommandeCents,
      sousPhoto: (p.sousPhoto || []).map(l => (l === DELAI_200 || l === DELAI_2 ? DELAI : l === LIVRE_BOIS ? LIVRE : l === LIVRE_CH_BOIS ? LIVRE_CH : l)), updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r && (r.chapo === CHAPO_200 || r.chapo === CHAPO_2 || r.chapo === CHAPO_150_BOIS)) await store.set('rubriques/' + SLUG, { ...r, chapo: CHAPO });
  await store.set('_migr/plateauxRepasVeille150', { at: new Date().toISOString() });
}

/* Section « Zone de livraison de nos plateaux repas » (Jean-Luc, 2026-11-30) : carte du laboratoire + cercle de 8 km,
   case « Vérifier mon adresse » (public/js/zone-plateaux.js). Placée sous les plateaux sur la page de la rubrique. */
/* Jean-Luc (2026-11-30) : bien faire comprendre qu'on ne livre pas tout le monde à midi (texte à lui, gras comme sur sa capture) */
const matinHtml = () => `<aside class="pr-matin" role="note"><p class="pr-matin-t">🕙 Livraison le matin, entre 10 h et 12 h</p><p>Vous choisissez votre créneau à la commande : <b>entre 10 h et 11 h</b>, ou <b>entre 11 h et 12 h</b> (sans rendez-vous). <b>Il est donc préférable d’avoir la possibilité de garder au frais les plateaux jusqu’à votre pause déjeuner.</b> La livraison s’effectue en <b>caisses frigorifiques</b> permettant de garder les plateaux au frais durant les livraisons.</p></aside>`;
function zoneHtml() {
  const min = (MIN_CMD / 100).toLocaleString('fr-FR') + ' €';
  return `<link rel="stylesheet" href="/vendor/maplibre/maplibre-gl.css" media="print" onload="this.media='all'">
<section class="wrap zp" id="zone-de-livraison" data-zp data-zp-min="${MIN_CMD}">
  <div class="zp-txt">
    <p class="eyebrow">Livraison</p>
    <h2>Zone de livraison de nos plateaux repas</h2>
    <p>Nos plateaux partent chaque matin de notre laboratoire de Villebon-sur-Yvette. Dans un rayon de <b>8 km</b>, la <b>livraison est offerte</b> dès 3 plateaux ou ${min} de commande.</p>
    ${matinHtml()}
    <ul class="zp-pts"><li>Commande la veille avant midi pour le lendemain</li><li><b>Moins de 8 km</b> (cercle vert) : livraison <b>offerte</b>, dès 3 plateaux ou ${min} de commande</li><li><b>De 8 à 15 km</b> : livraison <b>15 € TTC</b>, offerte dès 250 €</li><li><b>De 15 à 25 km</b> : livraison <b>29 € TTC</b>, offerte dès 600 €</li><li><b>Au-delà de 25 km</b> : sur devis, faites-nous une demande</li></ul>
    <div class="zp-q"><label for="zp-q">Vérifier mon adresse</label>
      <div class="zp-row"><input id="zp-q" type="search" autocomplete="street-address" placeholder="Ex. : 10 rue de la Paix, Massy" data-zp-q><button type="button" class="btn btn-or" data-zp-go>Vérifier</button></div>
      <ul class="zp-sugg" data-zp-sugg role="listbox" hidden></ul></div>
    <p class="zp-res" data-zp-res aria-live="polite" hidden></p>
    <p class="small">Distances à vol d’oiseau depuis notre laboratoire (cercles en pointillés sur la carte). <a href="/contact">Nous faire une demande</a></p>
  </div>
  <div class="zp-map" data-zp-map role="img" aria-label="Carte : notre laboratoire de Villebon-sur-Yvette, le cercle de 8 km de livraison offerte et les zones de 15 et 25 km"></div>
</section>`;
}

/* Jean-Luc (2026-11-30) : trois plateaux fixes (chinois, antillais, Tradition française) en tête, toute l'année ; les neuf autres
   deviennent « Nos plateaux de décembre 2026 », selon l'humeur du chef (proposés en novembre et décembre 2026). Une fois. */
const TITRES_MOIS = { 'plateaux-jour': 'Nos trois plateaux, toute l’année', 'plateaux-repas': 'Nos plateaux de {mois}' };
const TEXTES_MOIS = {
  'plateaux-jour': 'Le Jardin de Canton, le Soleil des îles et notre Tradition française : nos trois incontournables, à commander toute l’année.',
  'plateaux-repas': 'Le reste de notre carte, c’est selon l’humeur du chef ! Chaque mois, il compose de nouveaux plateaux avec les produits de saison qu’il a choisis.\nRevenez le mois prochain : la carte aura changé.',
};
async function duMois(store) {
  if (await store.get('_migr/plateauxDuMois1')) return;
  const mois = [moisCle(), moisCle(new Date(), 1)];
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    if (id === 'plateau-repas-tradition-francaise') await store.set('produits/' + id, { ...p, rangement: 'plateaux-jour', ordre: 1, moisPlateau: [], updatedAt: new Date().toISOString() });
    else if ((p.rangement || '') !== 'plateaux-jour' && !(p.moisPlateau || []).length) await store.set('produits/' + id, { ...p, rangement: 'plateaux-repas', moisPlateau: mois, updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r, titresSections: { ...(r.titresSections || {}), ...TITRES_MOIS }, textesSections: { ...TEXTES_MOIS, ...(r.textesSections || {}) } });
  await store.set('_migr/plateauxDuMois1', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : les nouvelles photos montrent des plateaux noirs ou kraft : plus de « plateau en bois » dans les textes. Une fois. */
async function sansBois(store) {
  if (await store.get('_migr/plateauxRepasSansBois')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    const sp = (p.sousPhoto || []).map(l => (l === LIVRE_BOIS ? LIVRE : l === LIVRE_CH_BOIS ? LIVRE_CH : l));
    if (sp.join('\n') !== (p.sousPhoto || []).join('\n')) await store.set('produits/' + id, { ...p, sousPhoto: sp, updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r, chapo: [CHAPO_150_BOIS, CHAPO_200, CHAPO_2, CHAPO_1].includes(r.chapo) ? CHAPO : r.chapo, introTexte: r.introTexte === INTRO_BOIS ? RUBRIQUE.introTexte : r.introTexte });
  await store.set('_migr/plateauxRepasSansBois', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : on doit VOIR le repas : vidéo d'un déjeuner au bureau, boîte repas en gros plan (Pexels 5971270 puis 5971275),
   sur la vignette et le bandeau (nouveau nom pour passer le cache). Une fois, si le bandeau est l'un des nôtres. */
async function bandeau3(store) {
  if (await store.get('_migr/plateauxRepasBandeau3')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r && (!r.bandeauVideo || /\/site\/v\/bandeaux\/plateaux-repas(-2)?\.mp4$/.test(r.bandeauVideo))) await store.set('rubriques/' + SLUG, { ...r, bandeauVideo: BANDEAU_V, bandeauPoster: BANDEAU_P });
  await store.set('_migr/plateauxRepasBandeau3', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : en plus des 3 incontournables, seulement Soir de fête, Cap au Nord et Route des épices ce mois-ci
   (Tradition française est déjà l'incontournable français) ; les 6 autres sont retirés du site (moisPlateau ['aucun']),
   gardés au back-office pour un autre mois. Une fois. */
const DU_MOIS = ['soir-de-fete', 'cap-au-nord', 'route-des-epices'];
async function quatreDuMois(store) {
  if (await store.get('_migr/plateauxQuatreDuMois')) return;
  const mois = [moisCle(), moisCle(new Date(), 1)];
  for (const [slug] of PLATEAUX) {
    if (slug === 'tradition-francaise') continue;
    const id = 'plateau-repas-' + slug, p = await store.get('produits/' + id);
    if (p) await store.set('produits/' + id, { ...p, rangement: 'plateaux-repas', moisPlateau: DU_MOIS.includes(slug) ? mois : ['aucun'], ordre: DU_MOIS.includes(slug) ? DU_MOIS.indexOf(slug) : p.ordre, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxQuatreDuMois', { at: new Date().toISOString() });
}

/* la vidéo -3 était en 4:4:4, que l'iPhone (Safari) ne lit pas : elle ne s'affichait pas. -4 = même montage en 4:2:0. Une fois. */
async function bandeauIphone(store) {
  if (await store.get('_migr/plateauxRepasBandeauIphone')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r && /\/site\/v\/bandeaux\/plateaux-repas-3\.mp4$/.test(r.bandeauVideo || '')) await store.set('rubriques/' + SLUG, { ...r, bandeauVideo: BANDEAU_V, bandeauPoster: BANDEAU_P });
  await store.set('_migr/plateauxRepasBandeauIphone', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : 4 plateaux du mois, pas 3 → Au coin du feu rejoint Soir de fête, Cap au Nord et Route des épices. Une fois. */
async function coinDuFeu(store) {
  if (await store.get('_migr/plateauxCoinDuFeu')) return;
  const id = 'plateau-repas-coin-du-feu', p = await store.get('produits/' + id);
  if (p) await store.set('produits/' + id, { ...p, rangement: 'plateaux-repas', moisPlateau: [moisCle(), moisCle(new Date(), 1)], ordre: 3, updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauxCoinDuFeu', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : bandeau = SA photo du plateau kraft (petite, 450 px) animée en lent zoom, posée à droite sur un fond
   flou d'elle-même (le texte est à gauche) ; cadrée à 74 % sur iPhone pour voir le plateau. Remplace la vidéo du déjeuner au bureau. Une fois. */
async function bandeauPhoto(store) {
  if (await store.get('_migr/plateauxRepasBandeauPhoto')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r && /\/site\/v\/bandeaux\/plateaux-repas(-[2-5])?\.mp4$/.test(r.bandeauVideo || '')) await store.set('rubriques/' + SLUG, { ...r, bandeauVideo: BANDEAU_V, bandeauPoster: BANDEAU_P, bandeauPosition: '74% 50%' });
  await store.set('_migr/plateauxRepasBandeauPhoto', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : le plateau antillais se compose : une entrée, un plat, un dessert et une boisson au choix pour chaque
   plateau (pain individuel compris), même principe que la boisson ; prix inchangé (19,90 € TTC). Description réécrite. Une fois. */
const idOpt = label => label.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const groupePlateau = (id, titre, singulier, aide, labels) => ({ id, titre, singulier, unite: singulier, par: 'plateau', mode: 'quantites', minParVariete: 1, facultatif: false,
  aide, options: labels.map(label => ({ id: idOpt(label), label, supCents: 0 })) });
const ANTILLAIS_CHOIX = {
  entree: ['4 accras de morue', '2 samoussas au poulet', '2 samoussas aux légumes', '1 boudin créole'], /* nombre en tête : pas de « 1 portion = … » ajouté */
  plat: ['Colombo de poulet et son riz', 'Colombo de porc et son riz', 'Rougail saucisse et son riz', 'Cuisse de poulet boucané et son riz'],
  dessert: ['Fondant au chocolat', 'Salade de fruits exotiques', 'Gâteau à l’ananas fait maison'],
};
const GROUPES_ANTILLAIS = [
  groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 accras et 1 boudin.', ANTILLAIS_CHOIX.entree),
  groupePlateau('plat', 'Votre plat', 'plat', 'Un plat par plateau, servi avec son riz. Indiquez combien de chaque.', ANTILLAIS_CHOIX.plat),
  groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', ANTILLAIS_CHOIX.dessert),
];
const SOUS_PHOTO_ANTILLAIS = ['Un repas complet aux couleurs des Antilles, composé à votre goût pour chaque plateau :', '',
  '- **Entrée au choix** : 4 accras de morue, 2 samoussas au poulet, 2 samoussas aux légumes ou 1 boudin créole',
  '- **Plat au choix** : colombo de poulet, colombo de porc, rougail saucisse ou cuisse de poulet boucané, servi avec son riz',
  '- **Pain** : petit pain individuel',
  '- **Dessert au choix** : fondant au chocolat, salade de fruits exotiques ou gâteau à l’ananas fait maison',
  '- **Boisson au choix** : Coca-Cola (canette), Coca-Cola Zéro (canette), eau Evian (50 cl), eau pétillante San Pellegrino (50 cl) ou jus d’orange (canette)', '',
  LIVRE, DELAI];
const EXTRAIT_ANTILLAIS = 'À composer : entrée, plat, dessert et boisson au choix · Accras, samoussas ou boudin · Colombo, rougail ou poulet boucané · Pain individuel.';
async function antillaisAuChoix(store) {
  if (await store.get('_migr/plateauAntillaisAuChoix')) return;
  const p = await store.get('produits/' + ANTILLAIS.slug);
  if (p) {
    const autres = (p.groupes || []).filter(g => !['entree', 'plat', 'dessert', 'boisson'].includes(g.id));
    const boisson = (p.groupes || []).find(g => g.id === 'boisson') || GROUPE_BOISSON;
    await store.set('produits/' + ANTILLAIS.slug, { ...p, groupes: [...autres, ...GROUPES_ANTILLAIS, boisson], sousPhoto: SOUS_PHOTO_ANTILLAIS,
      extrait: EXTRAIT_ANTILLAIS, description: [EXTRAIT_ANTILLAIS], allergenes: [...new Set([...(p.allergenes || []), 'Gluten', 'Œufs', 'Poissons', 'Lait', 'Céleri', 'Moutarde'])],
      updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauAntillaisAuChoix', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : sur tous les plateaux, « petit pain individuel supplémentaire » à 1 € TTC, quantité libre (0 = aucun).
   Groupe libre facultatif ; le supplément s'ajoute sur sa propre ligne du devis (« Supplément petit pain individuel »).
   Prix d'achat = vente − 40 % comme les plateaux. Photo Pexels 30767546 (petit pain seul sur planche). Une fois. */
const PHOTO_PAIN = 'https://images.pexels.com/photos/30767546/pexels-photo-30767546.jpeg?auto=compress&cs=tinysrgb&w=400&h=400&fit=crop';
const GROUPE_PAIN = { id: 'pain', titre: 'Petit pain individuel supplémentaire', singulier: 'petit pain', pluriel: 'petits pains', legende: '1,00 € TTC l’unité', masc: true, par: 'plateau', mode: 'quantites', libre: true, facultatif: true, minParVariete: 1, max: null, exact: false,
  aide: 'Un petit pain individuel est déjà compris dans chaque plateau. Envie d’un petit pain de plus ? 1,00 € TTC l’unité.',
  options: [{ id: 'petit-pain', label: 'Petit pain individuel', supCents: 100, coutCents: 60, photos: [PHOTO_PAIN] }] };
async function painSup(store) {
  if (await store.get('_migr/plateauxPainSup')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    await store.set('produits/' + id, { ...p, groupes: [...(p.groupes || []).filter(g => g.id !== 'pain'), GROUPE_PAIN], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxPainSup', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : location d'un sac isotherme Magnolia (6 plateaux par sac), 15 € TTC le sac, prix d'achat 5 €,
   proposé dans la commande de tous les plateaux. Ligne à part sur le devis (« Location sac isotherme Magnolia »), TVA 20 % (location).
   Photo : sac de Jean-Luc (même modèle), logo Magnolia Traiteur posé à la place de l'ancien marquage. Une fois. */
/* Jean-Luc (2026-12-01) : le sac devient une caisse traiteur réfrigérée (plaques réfrigérantes), 15 € TTC, 6 plateaux, récupérée le lendemain
   ou le surlendemain. Même groupe ('sac') et même option (id 'sac-isotherme') pour ne rien casser ; textes et photo changés (migration caisseRefrigeree). */
const CAISSE_PHOTO = '/site/c/plateaux-repas/caisse-refrigeree.webp'; /* photo envoyée par Jean-Luc (2026-12-01), à la place du dessin provisoire */
const GROUPE_SAC = { id: 'sac', titre: 'Gardez vos plateaux au frais !', singulier: 'caisse', masc: false, par: 'plateau', parN: 6, legende: 'location · 15,00 € TTC la caisse',
  mode: 'quantites', libre: true, facultatif: true, minParVariete: 1, max: null, exact: false,
  aide: 'Pas de réfrigérateur ? Nous vous laissons une caisse traiteur réfrigérée, avec plaques réfrigérantes : jusqu’à 6 plateaux restent bien frais jusqu’au déjeuner. Nous la récupérons le lendemain ou le surlendemain.',
  options: [{ id: 'sac-isotherme', label: 'Caisse réfrigérée (6 plateaux)', ligne: 'Location caisse réfrigérée Magnolia (6 plateaux)', unite: 'caisse', tva: 20,
    supCents: 1500, coutCents: 500, photos: [CAISSE_PHOTO] }] };
async function sacIsotherme(store) {
  if (await store.get('_migr/plateauxSacIsotherme')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    await store.set('produits/' + id, { ...p, groupes: [...(p.groupes || []).filter(g => g.id !== 'sac'), GROUPE_SAC], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxSacIsotherme', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : le sac isotherme est aussi une fiche du catalogue location (Mobilier et matériel à la location,
   Matériel de cuisine & de service) : mêmes nom, prix (15 € TTC), prix d'achat (5 €) et photo que l'option des plateaux repas. Une fois. */
const SAC_SLUG = 'sac-isotherme-magnolia-6-plateaux';
async function sacLocation(store) {
  if (await store.get('_migr/sacIsothermeLocation')) return;
  if (!(await store.get('produits/' + SAC_SLUG))) {
    const ref = await store.get('produits/bouilloire-electrique-inox-1-5-l') || await store.get('produits/cuiseur-a-riz-professionnel');
    const caution = (ref?.details || []).filter(d => /caution/i.test(d));
    const texte = 'Sac isotherme Magnolia pour 6 plateaux repas : vos plateaux restent bien au frais jusqu’à l’heure du déjeuner. 15 € TTC la location.';
    await store.set('produits/' + SAC_SLUG, {
      id: SAC_SLUG, slug: SAC_SLUG, rubrique: 'mobilier-a-la-location', autresRubriques: [], rangement: ref?.rangement || 'materiel',
      titre: 'Sac isotherme Magnolia (6 plateaux)', statut: 'visible', prixCents: 1500, coutCents: 500, tva: 20,
      prixTexte: null, unite: 'sac', min: 1, minimumTexte: null, aCompleter: false,
      extrait: texte, description: [texte],
      sousPhoto: ['Pas de réfrigérateur à portée de main ? Nos grands sacs isothermes noirs, doublés d’une paroi isolante et fermés par une fermeture éclair, gardent vos plateaux repas au frais entre la livraison du matin et la pause déjeuner. Un sac contient 6 plateaux.', '',
        '- **Capacité** : 6 plateaux repas',
        '- **Prix** : 15 € TTC la location', '',
        'Vous commandez des plateaux repas ? Le sac se loue aussi directement depuis la fiche de chaque plateau.'],
      sousPhotoAuto: false,
      photos: [{ src: '/site/c/plateaux-repas/sac-isotherme-magnolia.webp', alt: 'Sac isotherme noir Magnolia Traiteur, ouvert, doublure argentée' }],
      sections: [{ note: null, apres: null, titre: 'Caractéristiques', paragraphes: [], items: ['Sac isotherme noir à doublure isolante, fermeture éclair et anses', 'Capacité : 6 plateaux repas', 'Prix : 15 € TTC la location'] }],
      details: ['Hors frais de livraison.', ...caution],
      ordre: (ref?.ordre ?? 0) + 0.02, seoTitre: '', seoDescription: '', createdAt: new Date().toISOString() });
  }
  await store.set('_migr/sacIsothermeLocation', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : un plateau « Prestige », plus haut de gamme, mis en avant en tête de page (section « plateaux-prestige ») ;
   les trois plateaux fixes deviennent « Plateau standard · … ». Prestige à composer comme les autres, avec les produits nobles
   de La carte Magnolia (repas servis à table). Prix proposé par Claude : 45 € TTC, achat 27 € (−40 %), à valider par Jean-Luc.
   Photo : plateau noir à couvercle (vraie photo de produit, déjà utilisée pour les plateaux du jour). Une fois. */
const PRESTIGE_SLUG = 'plateau-repas-prestige';
const PRESTIGE_CHOIX = {
  entree: ['Foie gras & douceur de figues', 'Tartare de noix de Saint-Jacques', 'Salade de jeunes pousses aux gambas'],
  plat: ['Magret de canard et sa sauce', 'Saumon, sauce beurre blanc', 'Souris d’agneau confite'],
  dessert: ['Paris-Brest praliné', 'Opéra chocolat-café', 'Millefeuille à la crème'],
};
const PRESTIGE_SOUS_PHOTO = ['Notre plateau haut de gamme, pour vos clients, vos comités de direction et les grandes occasions, composé à votre goût :', '',
  '- **Entrée au choix** : foie gras & douceur de figues, tartare de noix de Saint-Jacques ou salade de jeunes pousses aux gambas',
  '- **Plat au choix** : magret de canard et sa sauce, saumon sauce beurre blanc ou souris d’agneau confite',
  '- **Fromage** : le trio affiné',
  '- **Pain** : petit pain individuel',
  '- **Dessert au choix** : Paris-Brest praliné, opéra chocolat-café ou millefeuille à la crème',
  '- **Boisson au choix** : Coca-Cola (canette), Coca-Cola Zéro (canette), eau Evian (50 cl), eau pétillante San Pellegrino (50 cl) ou jus d’orange (canette)', '',
  LIVRE, DELAI];
const PRESTIGE_EXTRAIT = 'Notre plateau haut de gamme · Foie gras, Saint-Jacques ou gambas · Magret, saumon beurre blanc ou souris d’agneau · Trio de fromages affinés · Dessert de pâtissier.';
const STANDARDS = ['plateau-repas-soleil-des-iles', 'plateau-repas-jardin-de-canton', 'plateau-repas-tradition-francaise'];
async function prestige(store) {
  if (await store.get('_migr/plateauPrestige')) return;
  if (!(await store.get('produits/' + PRESTIGE_SLUG))) {
    const f = fiche(['prestige', 'Prestige', 4500, '', [], ['Gluten', 'Œufs', 'Lait', 'Poissons', 'Crustacés', 'Mollusques', 'Fruits à coque', 'Céleri', 'Moutarde', 'Sulfites'], '', false], -10);
    await store.set('produits/' + PRESTIGE_SLUG, { ...f, id: PRESTIGE_SLUG, slug: PRESTIGE_SLUG, titre: 'Plateau repas Prestige', rangement: 'plateaux-prestige', moisPlateau: [],
      prixCents: 4500, coutCents: achat(4500), extrait: PRESTIGE_EXTRAIT, description: [PRESTIGE_EXTRAIT], sousPhoto: PRESTIGE_SOUS_PHOTO,
      photos: [{ src: PHOTO_JOUR, alt: 'Plateau repas Prestige Magnolia : saumon, gambas et légumes dans un plateau noir à couvercle' }],
      groupes: [
        groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 foies gras et 1 tartare.', PRESTIGE_CHOIX.entree),
        groupePlateau('plat', 'Votre plat', 'plat', 'Un plat par plateau. Indiquez combien de chaque.', PRESTIGE_CHOIX.plat),
        groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', PRESTIGE_CHOIX.dessert),
        GROUPE_BOISSON, GROUPE_PAIN, GROUPE_SAC,
      ] });
  }
  for (const slug of STANDARDS) {
    const p = await store.get('produits/' + slug);
    if (p && /^Plateau repas · /.test(p.titre || '')) await store.set('produits/' + slug, { ...p, titre: p.titre.replace(/^Plateau repas · /, 'Plateau standard · '), updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) {
    const ordre = r.ordreSections || [];
    await store.set('rubriques/' + SLUG, { ...r, ordreSections: ordre.includes('plateaux-prestige') ? ordre : ['plateaux-prestige', ...ordre],
      titresSections: { ...(r.titresSections || {}), 'plateaux-prestige': 'Notre plateau Prestige', ...((r.titresSections || {})['plateaux-jour'] === 'Nos trois plateaux, toute l’année' ? { 'plateaux-jour': 'Nos trois plateaux standard, toute l’année' } : {}) } });
  }
  await store.set('_migr/plateauPrestige', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : lancement des plateaux FROIDS, créés par Magnolia, qui REMPLACENT tous les plateaux d'avant.
   3 plateaux froids (dont un végétarien) + le Prestige, refait en froid (même adresse). Composition fixe, boisson au choix,
   petit pain en supplément et sac isotherme comme avant. Noms, compositions et prix proposés par Claude, à valider par Jean-Luc ;
   prix d'achat = −40 %. Photos : celles de Jean-Luc déjà au site (plateaux d'avant), en attendant les photos de ses produits.
   Les anciens plateaux sont masqués (fiches gardées au back-office) et leur adresse mène à la page Plateaux repas. Une fois. */
const BOISSON_LIGNE = '- **Boisson au choix** : Coca-Cola (canette), Coca-Cola Zéro (canette), eau Evian (50 cl), eau pétillante San Pellegrino (50 cl) ou jus d’orange (canette)';
const FROIDS = [
  { slug: 'plateau-repas-riviera', titre: 'Plateau froid · Riviera', prix: 2290, ordre: 1, regime: '',
    accroche: 'Le soleil de la Méditerranée dans un plateau frais et léger :',
    lignes: [['Entrée', 'taboulé aux herbes fraîches, menthe et citron'], ['Plat', 'émincé de poulet rôti, salade croquante et sauce yaourt-citron'],
      ['Fromage', 'tomme de brebis'], ['Pain', 'petit pain individuel'], ['Dessert', 'tiramisu maison']],
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Moutarde'],
    photo: ['/site/c/plateaux-repas/maree-du-jour-v2.webp', 'Plateau repas froid : salades composées, pain et dessert dans un plateau kraft'] },
  { slug: 'plateau-repas-escale-oceane', titre: 'Plateau froid · Escale océane', prix: 2490, ordre: 2, regime: '',
    accroche: 'Un plateau iodé, frais et généreux :',
    lignes: [['Entrée', 'crevettes et avocat, sauce cocktail'], ['Plat', 'saumon mi-cuit, sauce aux herbes, salade de pommes grenailles'],
      ['Fromage', 'comté'], ['Pain', 'petit pain individuel'], ['Dessert', 'tarte au citron']],
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Poissons', 'Crustacés', 'Moutarde'],
    photo: ['/site/c/plateaux-repas/soir-de-fete-v2.webp', 'Plateau repas froid : crevettes, saumon, olives et crudités'] },
  { slug: 'plateau-repas-jardin-potager', titre: 'Plateau froid · Jardin potager', prix: 1990, ordre: 3, regime: 'vegetarien',
    accroche: 'Notre plateau végétarien, plein de légumes et de couleurs :',
    lignes: [['Entrée', 'tomates cerises et mozzarella, basilic'], ['Plat', 'salade de penne au pesto, légumes grillés et copeaux de parmesan'],
      ['Fromage', 'chèvre frais aux herbes'], ['Pain', 'petit pain individuel'], ['Dessert', 'salade de fruits frais']],
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Fruits à coque'],
    photo: ['/site/c/plateaux-repas/dolce-autunno-v2.webp', 'Plateau repas froid végétarien : salade de pâtes, tomates et crudités'] },
  { slug: 'plateau-repas-prestige', titre: 'Plateau Prestige · Belle Époque', prix: 4500, ordre: -10, regime: '', rangement: 'plateaux-prestige',
    accroche: 'Notre plateau haut de gamme, pour vos clients, vos comités de direction et les grandes occasions :',
    lignes: [['Entrée', 'foie gras de canard, chutney de figues et pain d’épices'], ['Plat', 'magret de canard rôti en fines tranches, jeunes pousses et légumes croquants au sésame'],
      ['Fromage', 'le trio affiné : comté 18 mois, brie de Meaux et chèvre'], ['Pain', 'petit pain individuel'], ['Dessert', 'tartelette du pâtissier aux fruits de saison']],
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Sésame', 'Sulfites', 'Moutarde', 'Fruits à coque'],
    photo: ['/site/c/plateaux-repas/coin-du-feu-v2.webp', 'Plateau repas Prestige : magret de canard, légumes au sésame, fromage, pain et tartelette'] },
];
const FROIDS_SLUGS = FROIDS.map(f => f.slug);
async function plateauxFroids(store) {
  if (await store.get('_migr/plateauxFroids')) return;
  const now = new Date().toISOString();
  for (const f of FROIDS) {
    const base = (await store.get('produits/' + f.slug)) || fiche([f.slug.replace('plateau-repas-', ''), f.titre, f.prix, '', [], f.allergenes, f.regime, false], f.ordre);
    const extrait = f.lignes.filter(([t]) => t !== 'Pain').map(([, x]) => x.charAt(0).toUpperCase() + x.slice(1)).join(' · ') + ' · Boisson au choix.';
    await store.set('produits/' + f.slug, { ...base, id: f.slug, slug: f.slug, rubrique: SLUG, titre: f.titre, rangement: f.rangement || 'plateaux-froids', moisPlateau: [],
      prixCents: f.prix, coutCents: achat(f.prix), ordre: f.ordre, statut: 'visible', regime: f.regime, allergenes: f.allergenes, froid: true,
      extrait, description: [extrait], sousPhoto: [f.accroche, '', ...f.lignes.map(([t, x]) => `- **${t}** : ${x}`), BOISSON_LIGNE, '', 'Un plateau 100 % froid, prêt à déguster : rien à réchauffer.', LIVRE, DELAI],
      sousPhotoAuto: false, photos: [{ src: f.photo[0], alt: f.photo[1] }], groupes: [GROUPE_BOISSON, GROUPE_PAIN, GROUPE_SAC], updatedAt: now });
  }
  for (const d of await store.list('produits')) {
    const p = d.data;
    if (p.rubrique !== SLUG || FROIDS_SLUGS.includes(p.slug || d.id) || p.statut === 'masque') continue;
    await store.set('produits/' + d.id, { ...p, statut: 'masque', redirigeVers: '/' + SLUG, updatedAt: now });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) {
    const ordre = (r.ordreSections || []).filter(k => !['plateaux-prestige', 'plateaux-froids'].includes(k));
    await store.set('rubriques/' + SLUG, { ...r, ordreSections: ['plateaux-prestige', 'plateaux-froids', ...ordre],
      titresSections: { ...(r.titresSections || {}), 'plateaux-prestige': 'Notre plateau Prestige', 'plateaux-froids': 'Nos plateaux froids' },
      textesSections: { ...(r.textesSections || {}), 'plateaux-froids': 'Trois plateaux 100 % froids, prêts à déguster dès la fin de votre réunion : rien à réchauffer. Entrée, plat, fromage, dessert, pain et boisson au choix. Le Jardin potager est végétarien.' } });
  }
  await store.set('_migr/plateauxFroids', { at: now });
}

/* Jean-Luc (2026-11-30) : erreur corrigée, Soleil des îles et Jardin de Canton RESTENT (ils avaient été masqués avec
   les plateaux froids). Remis en ligne tels quels (choix, descriptions, photos, prix), titre « Plateau repas · … », dans la
   section « Nos incontournables, disponibles toute l'année », juste après le Prestige. Tradition française reste masqué. Une fois. */
const INCONTOURNABLES = ['plateau-repas-soleil-des-iles', 'plateau-repas-jardin-de-canton'];
async function incontournables(store) {
  if (await store.get('_migr/plateauxIncontournables')) return;
  for (const slug of INCONTOURNABLES) {
    const p = await store.get('produits/' + slug);
    if (!p) continue;
    const q = { ...p, statut: 'visible', rangement: 'plateaux-jour', titre: String(p.titre || '').replace(/^Plateau standard · /, 'Plateau repas · '),
      ...Object.fromEntries(['seoTitre', 'seoDescription'].filter(k => typeof p[k] === 'string').map(k => [k, p[k].replace(/Plateau standard/g, 'Plateau repas')])), updatedAt: new Date().toISOString() };
    delete q.redirigeVers;
    await store.set('produits/' + slug, q);
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) {
    const reste = (r.ordreSections || []).filter(k => !['plateaux-prestige', 'plateaux-jour', 'plateaux-froids'].includes(k));
    await store.set('rubriques/' + SLUG, { ...r, ordreSections: ['plateaux-prestige', 'plateaux-jour', 'plateaux-froids', ...reste],
      titresSections: { ...(r.titresSections || {}), 'plateaux-jour': 'Nos incontournables, disponibles toute l’année' },
      textesSections: { ...(r.textesSections || {}), 'plateaux-jour': 'Le Soleil des îles et le Jardin de Canton, nos deux plateaux à composer, à commander toute l’année : pour chaque plateau, l’entrée, le plat, le dessert et la boisson au choix.' } });
  }
  await store.set('_migr/plateauxIncontournables', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : le plateau chaud « Bistrot du chef » (fiche de production validée) rejoint les incontournables.
   Livré froid le matin avec les autres, plat en barquette qui passe au micro-ondes : 2 min. 22,90 € TTC, achat −40 %.
   Photos de Jean-Luc : plat chaud en barquette à couvercle, puis plateau complet. Une fois. */
const BISTROT_SLUG = 'plateau-repas-bistrot-du-chef';
async function bistrot(store) {
  if (await store.get('_migr/plateauBistrot')) return;
  if (!(await store.get('produits/' + BISTROT_SLUG))) {
    const f = fiche(['bistrot-du-chef', 'Bistrot du chef', 2290, '', [], ['Gluten', 'Œufs', 'Lait', 'Moutarde', 'Céleri', 'Sulfites'], '', false], 0);
    const extrait = 'À réchauffer 2 min au micro-ondes · Salade de lentilles · Suprême de volaille sauce forestière, écrasé de pommes de terre · Brie · Moelleux au chocolat · Boisson au choix.';
    await store.set('produits/' + BISTROT_SLUG, { ...f, id: BISTROT_SLUG, slug: BISTROT_SLUG, titre: 'Plateau repas · Bistrot du chef', rangement: 'plateaux-jour', moisPlateau: [],
      prixCents: 2290, coutCents: achat(2290), chaud: true, extrait, description: [extrait],
      sousPhoto: ['Le déjeuner de bistrot, avec un vrai plat chaud : livré le matin, réchauffé 2 minutes au micro-ondes au moment du repas.', '',
        '- **Entrée** : salade de lentilles vertes, vinaigrette à l’échalote',
        '- **Plat chaud, à réchauffer** : suprême de volaille, sauce forestière, écrasé de pommes de terre, en barquette qui passe au micro-ondes (2 min)',
        '- **Fromage** : brie',
        '- **Pain** : petit pain individuel',
        '- **Dessert** : moelleux au chocolat',
        '- **Boisson au choix** : Coca-Cola (canette), Coca-Cola Zéro (canette), eau Evian (50 cl), eau pétillante San Pellegrino (50 cl) ou jus d’orange (canette)', '',
        LIVRE, DELAI],
      photos: [{ src: '/site/c/plateaux-repas/wok-et-sesame-v2.webp', alt: 'Plat chaud en barquette à couvercle, à réchauffer au micro-ondes' },
        { src: '/site/c/plateaux-repas/tradition-francaise-v3.webp', alt: 'Plateau repas complet : entrée, plat, fromage et dessert' }],
      groupes: [GROUPE_BOISSON, GROUPE_PAIN, GROUPE_SAC] });
  }
  const r = await store.get('rubriques/' + SLUG);
  const T = r && (r.textesSections || {})['plateaux-jour'];
  if (r && (!T || /^Le Soleil des îles et le Jardin de Canton, nos deux plateaux/.test(T))) await store.set('rubriques/' + SLUG, { ...r,
    textesSections: { ...(r.textesSections || {}), 'plateaux-jour': 'Le Soleil des îles et le Jardin de Canton, à composer, et le Bistrot du chef, avec son plat chaud à réchauffer 2 minutes au micro-ondes : nos incontournables, à commander toute l’année.' } });
  await store.set('_migr/plateauBistrot', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : la bière Heineken 33 cl (La cave de Magnolia) était prévue pour les plateaux repas livrés :
   ajoutée aux boissons au choix de tous les plateaux, sans supplément (supplément éventuel à confirmer par Jean-Luc).
   La ligne « Boisson » de la description sous le prix est complétée. Une fois. */
const OPTION_BIERE = { id: 'biere-heineken-canette-33-cl', label: 'Bière Heineken (canette 33 cl)', supCents: 0 };
async function biere(store) {
  if (await store.get('_migr/plateauxBiere')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG) continue;
    const groupes = (p.groupes || []).map(g => g.id === 'boisson' && !(g.options || []).some(o => o.id === OPTION_BIERE.id)
      ? { ...g, options: [...(g.options || []), OPTION_BIERE], aide: String(g.aide || '').replace('par exemple 2 Coca-Cola et 1 Evian', 'par exemple 2 Coca-Cola et 1 Heineken') } : g);
    const sousPhoto = (p.sousPhoto || []).map(l => !/^- \*\*Boisson/.test(l) || /Heineken/.test(l) ? l
      : l.replace(' ou jus d’orange (canette)', ', jus d’orange (canette) ou bière Heineken (canette 33 cl)').replace(' ou jus d’orange)', ', jus d’orange ou bière Heineken)'));
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxBiere', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30, carte de décision) : la Heineken des plateaux coûte + 1 € TTC (achat 1,50 €). Le supplément
   s'ajoute sur sa propre ligne du devis (« Bière Heineken : n × 1 € »). Une fois. */
async function biereSupplement(store) {
  if (await store.get('_migr/plateauxBiereSup')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG) continue;
    let ch = false;
    const groupes = (p.groupes || []).map(g => g.id !== 'boisson' ? g : { ...g, options: (g.options || []).map(o => o.id !== OPTION_BIERE.id || o.supCents ? o : (ch = true, { ...o, supCents: 100, coutCents: 150, unite: 'bière' })) });
    const sousPhoto = (p.sousPhoto || []).map(l => /^- \*\*Boisson/.test(l) ? l.replace('bière Heineken (canette 33 cl)', 'bière Heineken (canette 33 cl, + 1 €)').replace('ou bière Heineken)', 'ou bière Heineken, + 1 €)') : l);
    if (ch) await store.set('produits/' + id, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxBiereSup', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : sur les incontournables (Soleil des îles, Jardin de Canton, Bistrot du chef), la mention
   « Produits livrés en barquettes micro-ondables, 2 minutes de chauffe pour les plats » : sous le titre de la section
   (pagePlateaux) et en tête de la description de chaque fiche. Une fois. */
const MENTION_MICRO_ONDES = 'Plats livrés en bols kraft qui passent au micro-ondes, couvercle retiré : 2 minutes de chauffe, en remuant à mi-chauffe'; /* bols kraft (Jean-Luc, 2026-12-07), ancien texte : plateaux-bols-kraft.js */
async function mentionMicroOndes(store) {
  if (await store.get('_migr/plateauxMicroOndes')) return;
  for (const slug of ['plateau-repas-soleil-des-iles', 'plateau-repas-jardin-de-canton', BISTROT_SLUG]) {
    const p = await store.get('produits/' + slug);
    if (!p || (p.sousPhoto || []).some(l => l.includes(MENTION_MICRO_ONDES))) continue;
    const S = (p.sousPhoto || []).slice();
    S.splice(S.length ? 1 : 0, 0, '', '**🔥 ' + MENTION_MICRO_ONDES + '.**');
    await store.set('produits/' + slug, { ...p, sousPhoto: S, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxMicroOndes', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : sa photo de plateau (charcuterie, melon, taboulé, coleslaw, tartelette, pain) remplace
   la photo du plateau Prestige. Une fois. */
const PHOTO_PRESTIGE = '/site/c/plateaux-repas/prestige-belle-epoque.webp';
async function photoPrestige(store) {
  if (await store.get('_migr/prestigePhotoJL')) return;
  const p = await store.get('produits/' + PRESTIGE_SLUG);
  if (p) await store.set('produits/' + PRESTIGE_SLUG, { ...p, photos: [{ src: PHOTO_PRESTIGE, alt: 'Plateau repas Prestige Magnolia : melon et jambon cru, coleslaw, taboulé, jambon et cornichons, tartelette et petit pain' }], updatedAt: new Date().toISOString() });
  await store.set('_migr/prestigePhotoJL', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : les boissons ne sont plus comprises. Dans tous les plateaux : boissons sans alcool et Heineken
   + 1 € TTC, bière chinoise Tsingtao + 2 € TTC ; boisson facultative (en supplément, sur sa ligne du devis). Textes « boisson
   comprise / au choix » retirés (fiches, descriptions Google, sections). Section des plateaux froids : « Nos plateaux froids
   du mois ({mois}) », mois mis à jour tout seul à l'affichage. Une fois. */
const OPTION_TSINGTAO = { id: 'biere-chinoise-tsingtao-33-cl', label: 'Bière chinoise Tsingtao (33 cl)', supCents: 200, unite: 'bière' };
const LIGNE_BOISSON_SUP = '- **Boisson en supplément** : 1 € TTC (Coca-Cola, Coca-Cola Zéro, eau Evian 50 cl, eau pétillante San Pellegrino 50 cl, jus d’orange ou bière Heineken 33 cl) ; bière chinoise Tsingtao 2 € TTC';
const sansBoissonComprise = t => typeof t !== 'string' ? t : t
  .replace('entrée, plat, accompagnement, dessert et boisson au choix', 'entrée, plat, accompagnement et dessert')
  .replace('entrée, plat, dessert et boisson au choix', 'entrée, plat et dessert')
  .replace(/ · Boisson au choix\./, '.').replace(/,? ?boisson comprise/gi, '').replace(/, une boisson comprise/gi, '')
  .replace('pain et boisson au choix', 'et pain').replace(' et la boisson au choix', '');
async function boissonsSupplement(store) {
  if (await store.get('_migr/plateauxBoissonsSup')) return;
  const now = new Date().toISOString();
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG) continue;
    const groupes = (p.groupes || []).map(g => {
      if (g.id !== 'boisson') return g;
      const options = (g.options || []).map(o => /biere/.test(o.id) ? { ...o, supCents: o.supCents || 100 } : { ...o, supCents: 100, unite: 'boisson' });
      if (!options.some(o => o.id === OPTION_TSINGTAO.id)) options.push(OPTION_TSINGTAO);
      return { ...g, titre: 'Vos boissons', options, libre: true, facultatif: true, legende: 'en supplément',
        aide: 'Les boissons sont en supplément : 1 € TTC (bière chinoise Tsingtao : 2 €). Indiquez combien de chaque, ou rien si vous n’en voulez pas.' };
    });
    const sousPhoto = (p.sousPhoto || []).map(l => /^- \*\*Boisson/.test(l) ? LIGNE_BOISSON_SUP : sansBoissonComprise(l));
    const extrait = sansBoissonComprise(p.extrait);
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, extrait, description: (p.description || []).map(sansBoissonComprise),
      ...(typeof p.seoDescription === 'string' ? { seoDescription: sansBoissonComprise(p.seoDescription) } : {}), updatedAt: now });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) {
    const T = {}; for (const [k, v] of Object.entries(r.textesSections || {})) T[k] = sansBoissonComprise(v);
    await store.set('rubriques/' + SLUG, { ...r, textesSections: T, seoDescription: sansBoissonComprise(r.seoDescription),
      titresSections: { ...(r.titresSections || {}), 'plateaux-froids': 'Nos plateaux froids du mois ({mois})' } });
  }
  await store.set('_migr/plateauxBoissonsSup', { at: now });
}

/* Jean-Luc (2026-11-30) : la bière chinoise Tsingtao seulement sur le plateau chinois (Jardin de Canton) ; retirée des
   boissons, de l'aide et de la description de tous les autres plateaux. Une fois. */
const SLUG_CHINOIS = 'plateau-repas-jardin-de-canton';
async function tsingtaoChinoisSeul(store) {
  if (await store.get('_migr/plateauxTsingtaoChinois')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG || (p.slug || id) === SLUG_CHINOIS) continue;
    const groupes = (p.groupes || []).map(g => g.id !== 'boisson' ? g : { ...g, options: (g.options || []).filter(o => o.id !== OPTION_TSINGTAO.id),
      aide: String(g.aide || '').replace(' (bière chinoise Tsingtao : 2 €)', '') });
    const sousPhoto = (p.sousPhoto || []).map(l => /^- \*\*Boisson/.test(l) ? l.replace(' ; bière chinoise Tsingtao 2 € TTC', '') : l);
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxTsingtaoChinois', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : un plateau indien rejoint les incontournables, à composer comme les autres (un plateau à la fois) :
   3 entrées, 2 plats, 2 accompagnements et 3 desserts au choix, pris dans la carte du Buffet indien. Boissons en supplément
   comme partout (1 €, Heineken 1 €, pas de Tsingtao). Mention micro-ondes. Achat −40 % comme les plateaux. Une fois. */
const INDIEN_SLUG = 'plateau-repas-palais-de-jaipur';
const INDIEN_CHOIX = {
  entree: ['2 samossas aux légumes', 'Oignon bhaji', 'Pakoras de légumes'],
  plat: ['Poulet tikka massala', 'Poulet korma, sauce douce'],
  accomp: ['Riz au safran', 'Cheese naan'],
  dessert: ['Gulab jamun', 'Kheer, riz au lait indien', 'Halwa maison'],
};
async function plateauIndien(store) {
  if (await store.get('_migr/plateauIndien')) return;
  if (!(await store.get('produits/' + INDIEN_SLUG))) {
    const f = fiche(['palais-de-jaipur', 'Palais de Jaipur', 2490, '', [], ['Gluten', 'Lait', 'Fruits à coque', 'Moutarde'], '', false], 1);
    const boisson = { ...GROUPE_BOISSON, titre: 'Vos boissons', libre: true, facultatif: true, legende: 'en supplément',
      aide: 'Les boissons sont en supplément : 1 € TTC. Indiquez combien de chaque, ou rien si vous n’en voulez pas.',
      options: [...GROUPE_BOISSON.options.map(o => ({ ...o, supCents: 100, unite: 'boisson' })), { ...OPTION_BIERE, supCents: 100, coutCents: 150, unite: 'bière' }] };
    const extrait = 'À composer : entrée, plat, accompagnement et dessert au choix · Samossas, oignon bhaji ou pakoras · Poulet tikka massala ou korma · Riz au safran ou cheese naan.';
    await store.set('produits/' + INDIEN_SLUG, { ...f, id: INDIEN_SLUG, slug: INDIEN_SLUG, titre: 'Plateau repas · Palais de Jaipur', rangement: 'plateaux-jour', moisPlateau: [],
      prixCents: 2490, coutCents: achat(2490), extrait, description: [extrait],
      sousPhoto: ['Un repas complet aux saveurs de l’Inde, composé à votre goût pour chaque plateau :', '',
        '**🔥 ' + MENTION_MICRO_ONDES + '.**', '',
        '- **Entrée au choix** : ' + ouListe(INDIEN_CHOIX.entree),
        '- **Plat au choix** : poulet tikka massala ou poulet korma, sauce douce',
        '- **Accompagnement au choix** : riz au safran ou cheese naan (pain au fromage)',
        '- **Dessert au choix** : gulab jamun, kheer (riz au lait indien) ou halwa maison',
        LIGNE_BOISSON_SUP.replace(' ; bière chinoise Tsingtao 2 € TTC', ''), '',
        LIVRE, DELAI],
      photos: [{ src: '/site/c/indien-menus/menu-client-2.webp.webp', alt: 'Poulet tikka massala, riz basmati et naan' },
        { src: '/site/c/indien-menus/samossas-legumes.webp.webp', alt: 'Samossas aux légumes' }],
      groupes: [
        groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque.', INDIEN_CHOIX.entree),
        groupePlateau('plat', 'Votre plat', 'plat', 'Un plat par plateau. Indiquez combien de chaque.', INDIEN_CHOIX.plat),
        groupePlateau('accompagnement', 'Votre accompagnement', 'accompagnement', 'Un accompagnement par plateau, pour aller avec le plat. Indiquez combien de chaque.', INDIEN_CHOIX.accomp),
        groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', INDIEN_CHOIX.dessert),
        boisson, GROUPE_PAIN, GROUPE_SAC] });
  }
  const r = await store.get('rubriques/' + SLUG);
  const T = r && (r.textesSections || {})['plateaux-jour'];
  if (T && T.includes('Le Soleil des îles et le Jardin de Canton, à composer')) await store.set('rubriques/' + SLUG, { ...r,
    textesSections: { ...r.textesSections, 'plateaux-jour': T.replace('Le Soleil des îles et le Jardin de Canton, à composer', 'Le Soleil des îles, le Jardin de Canton et le Palais de Jaipur, à composer') } });
  await store.set('_migr/plateauIndien', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01) : un plateau libanais rejoint les incontournables, à composer comme le Palais de Jaipur (un plateau
   à la fois) : houmous et taboulé compris, un mezzé chaud, un plat, un accompagnement et un dessert au choix, pris dans la
   carte du Buffet libanais ; pain pita compris. Plat chaud à réchauffer 2 min. Boissons en supplément comme partout
   (1 €, pas de Tsingtao). Prix fixés par Jean-Luc : 27,90 € TTC, achat 15 €. Une fois. */
const LIBANAIS_SLUG = 'plateau-repas-saveurs-de-beyrouth';
const LIBANAIS_CHOIX = {
  entree: ['2 falafels', '2 sambousseks à la viande', '2 fatayers aux épinards', '2 rikakats au fromage'],
  plat: ['Chich taouk, poulet mariné grillé', 'Kefta de bœuf grillée aux épices', 'Moussaka libanaise, aubergines et pois chiches'],
  accomp: ['Riz oriental aux vermicelles', 'Boulghour à la tomate'],
  dessert: ['2 baklawas aux pistaches', 'Mouhalabié à la fleur d’oranger'],
};
async function plateauLibanais(store) {
  if (await store.get('_migr/plateauLibanais')) return;
  if (!(await store.get('produits/' + LIBANAIS_SLUG))) {
    const f = fiche(['saveurs-de-beyrouth', 'Saveurs de Beyrouth', 2790, '', [], ['Gluten', 'Sésame', 'Fruits à coque', 'Lait'], '', false], 2);
    const boisson = { ...GROUPE_BOISSON, titre: 'Vos boissons', libre: true, facultatif: true, legende: 'en supplément',
      aide: 'Les boissons sont en supplément : 1 € TTC. Indiquez combien de chaque, ou rien si vous n’en voulez pas.',
      options: [...GROUPE_BOISSON.options.map(o => ({ ...o, supCents: 100, unite: 'boisson' })), { ...OPTION_BIERE, supCents: 100, coutCents: 150, unite: 'bière' }] };
    const extrait = 'À composer : houmous et taboulé, mezzé chaud, plat, accompagnement et dessert au choix · Falafels, sambousseks ou fatayers · Chich taouk, kefta ou moussaka · Pain pita.';
    await store.set('produits/' + LIBANAIS_SLUG, { ...f, id: LIBANAIS_SLUG, slug: LIBANAIS_SLUG, titre: 'Plateau Saveurs de Beyrouth', rangement: 'plateaux-jour', moisPlateau: [],
      prixCents: 2790, coutCents: 1500, chaud: true, extrait, description: [extrait],
      sousPhoto: ['Un repas complet aux saveurs du Liban, composé à votre goût pour chaque plateau :', '',
        '**🔥 ' + MENTION_MICRO_ONDES + '.**', '',
        '- **Mezzés froids** : houmous et taboulé',
        '- **Mezzé chaud au choix** : ' + ouListe(LIBANAIS_CHOIX.entree),
        '- **Plat au choix, à réchauffer 2 min** : chich taouk (poulet mariné grillé), kefta de bœuf grillée aux épices ou moussaka libanaise (végétarienne)',
        '- **Accompagnement au choix** : riz oriental aux vermicelles ou boulghour à la tomate',
        '- **Pain** : pain pita libanais',
        '- **Dessert au choix** : 2 baklawas aux pistaches ou mouhalabié à la fleur d’oranger',
        LIGNE_BOISSON_SUP.replace(' ; bière chinoise Tsingtao 2 € TTC', ''), '',
        LIVRE, DELAI],
      photos: [{ ...PHOTO_UNIQUE }], photosOrigine: [{ src: '/site/c/libanais-mezzes.webp.webp', alt: 'Mezzés libanais : houmous, taboulé et falafels' }],
      groupes: [
        { ...groupePlateau('entree', 'Votre mezzé chaud', 'mezzé', 'Un mezzé chaud par plateau, en plus du houmous et du taboulé. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 plateaux avec falafels et 1 avec fatayers.', LIBANAIS_CHOIX.entree), masc: true },
        groupePlateau('plat', 'Votre plat', 'plat', 'Un plat par plateau. Indiquez combien de chaque.', LIBANAIS_CHOIX.plat),
        groupePlateau('accompagnement', 'Votre accompagnement', 'accompagnement', 'Un accompagnement par plateau, pour aller avec le plat. Indiquez combien de chaque.', LIBANAIS_CHOIX.accomp),
        groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', LIBANAIS_CHOIX.dessert),
        boisson, GROUPE_PAIN, GROUPE_SAC] });
  }
  const r = await store.get('rubriques/' + SLUG);
  const T = r && (r.textesSections || {})['plateaux-jour'];
  if (T && T.includes('le Jardin de Canton et le Palais de Jaipur')) await store.set('rubriques/' + SLUG, { ...r,
    textesSections: { ...r.textesSections, 'plateaux-jour': T.replace('le Jardin de Canton et le Palais de Jaipur', 'le Jardin de Canton, le Palais de Jaipur et les Saveurs de Beyrouth') } });
  await store.set('_migr/plateauLibanais', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01) : plateau espagnol dicté par Jean-Luc : empanadas en entrée, paella en plat (à réchauffer 2 min),
   tarte maison en dessert, pain. Garniture des empanadas au choix (un plateau à la fois). Pas de « fait maison » sur la fiche
   (réservé aux plateaux chinois, antillais, indien, libanais). Prix PROPOSÉ par Claude, à valider : 24,90 € TTC, achat −40 %.
   Photo provisoire commune à tous les plateaux (brouillon). Une fois. */
const ESPAGNOL_SLUG = 'plateau-repas-fiesta-de-valence';
const ESPAGNOL_CHOIX = { entree: ['2 empanadas au bœuf', '2 empanadas au poulet', '2 empanadas aux légumes'] };
async function plateauEspagnol(store) {
  if (await store.get('_migr/plateauEspagnol')) return;
  if (!(await store.get('produits/' + ESPAGNOL_SLUG))) {
    const f = fiche(['fiesta-de-valence', 'Fiesta de Valence', 2490, '', [], ['Gluten', 'Crustacés', 'Mollusques', 'Poissons', 'Œufs', 'Lait', 'Céleri'], '', false], 3);
    const boisson = { ...GROUPE_BOISSON, titre: 'Vos boissons', libre: true, facultatif: true, legende: 'en supplément',
      aide: 'Les boissons sont en supplément : 1 € TTC. Indiquez combien de chaque, ou rien si vous n’en voulez pas.',
      options: [...GROUPE_BOISSON.options.map(o => ({ ...o, supCents: 100, unite: 'boisson' })), { ...OPTION_BIERE, supCents: 100, coutCents: 150, unite: 'bière' }] };
    const extrait = 'Empanadas au choix · Paella royale à réchauffer 2 min au micro-ondes · Tarte maison · Pain.';
    await store.set('produits/' + ESPAGNOL_SLUG, { ...f, id: ESPAGNOL_SLUG, slug: ESPAGNOL_SLUG, titre: 'Plateau Fiesta de Valence', rangement: 'plateaux-jour', moisPlateau: [],
      prixCents: 2490, coutCents: achat(2490), chaud: true, extrait, description: [extrait],
      sousPhoto: ['Un repas complet aux couleurs de l’Espagne, avec sa paella :', '',
        '**🔥 ' + MENTION_MICRO_ONDES + '.**', '',
        '- **Entrée au choix** : 2 empanadas au bœuf, au poulet ou aux légumes',
        '- **Plat, à réchauffer 2 min** : paella royale (poulet, chorizo, gambas, moules et calamars, riz au safran)',
        '- **Pain** : petit pain individuel',
        '- **Dessert** : part de tarte maison',
        LIGNE_BOISSON_SUP.replace(' ; bière chinoise Tsingtao 2 € TTC', ''), '',
        LIVRE, DELAI],
      photos: [{ ...PHOTO_UNIQUE }], photosOrigine: [{ src: '/site/c/paella-royale/client-1.webp.webp', alt: 'Paella royale' }, { src: '/site/c/brochure/empanadas.webp', alt: 'Empanadas' }],
      groupes: [
        groupePlateau('entree', 'Vos empanadas', 'entrée', 'Deux empanadas par plateau, de la même garniture. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 au bœuf et 1 aux légumes.', ESPAGNOL_CHOIX.entree),
        boisson, GROUPE_PAIN, GROUPE_SAC] });
  }
  const r = await store.get('rubriques/' + SLUG);
  const T = r && (r.textesSections || {})['plateaux-jour'];
  if (T && T.includes('le Palais de Jaipur et les Saveurs de Beyrouth')) await store.set('rubriques/' + SLUG, { ...r,
    textesSections: { ...r.textesSections, 'plateaux-jour': T.replace('le Palais de Jaipur et les Saveurs de Beyrouth', 'le Palais de Jaipur, les Saveurs de Beyrouth et la Fiesta de Valence') } });
  await store.set('_migr/plateauEspagnol', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : plateau japonais. Entrée au choix (soupe miso ou salade de chou), assortiment de 8 pièces
   sushis et makis, dessert au choix (gâteau au chocolat, fondant au chocolat, cheesecake japonais trouvé par Claude).
   Pas de pain. Boissons habituelles à 1 € + bière japonaise Asahi 33 cl à 3 € TTC, seulement sur ce plateau. Prix fixés
   par Jean-Luc : 27,90 € TTC, achat 17,90 €. Photo commune provisoire en attendant le shooting. Une fois. */
const JAPONAIS_SLUG = 'plateau-repas-fleur-de-kyoto';
const OPTION_ASAHI = { id: 'biere-japonaise-asahi-33-cl', label: 'Bière japonaise Asahi (33 cl)', supCents: 300, coutCents: 180, unite: 'bière' };
const JAPONAIS_CHOIX = {
  entree: ['Soupe miso', 'Salade de chou à la japonaise'],
  dessert: ['Gâteau au chocolat', 'Fondant au chocolat', 'Cheesecake japonais'],
};
async function plateauJaponais(store) {
  if (await store.get('_migr/plateauJaponais')) return;
  if (!(await store.get('produits/' + JAPONAIS_SLUG))) {
    const f = fiche(['fleur-de-kyoto', 'Fleur de Kyoto', 2790, '', [], ['Poissons', 'Soja', 'Sésame', 'Gluten', 'Œufs', 'Lait'], '', false], 4);
    const boisson = { ...GROUPE_BOISSON, titre: 'Vos boissons', libre: true, facultatif: true, legende: 'en supplément',
      aide: 'Les boissons sont en supplément : 1 € TTC, la bière japonaise Asahi 3 € TTC. Indiquez combien de chaque, ou rien si vous n’en voulez pas.',
      options: [...GROUPE_BOISSON.options.map(o => ({ ...o, supCents: 100, unite: 'boisson' })), { ...OPTION_BIERE, supCents: 100, coutCents: 150, unite: 'bière' }, { ...OPTION_ASAHI }] };
    const extrait = 'À composer : soupe miso ou salade de chou · Assortiment de 8 sushis et makis · Gâteau au chocolat, fondant ou cheesecake japonais.';
    await store.set('produits/' + JAPONAIS_SLUG, { ...f, id: JAPONAIS_SLUG, slug: JAPONAIS_SLUG, titre: 'Plateau Fleur de Kyoto', rangement: 'plateaux-jour', moisPlateau: [],
      prixCents: 2790, coutCents: 1790, extrait, description: [extrait],
      sousPhoto: ['Un repas complet aux saveurs du Japon, composé à votre goût pour chaque plateau :', '',
        '- **Entrée au choix** : soupe miso (à réchauffer 1 minute au micro-ondes) ou salade de chou à la japonaise, sauce sésame',
        '- **Plat** : assortiment de 8 pièces, sushis et makis',
        '- **Dessert au choix** : gâteau au chocolat, fondant au chocolat ou cheesecake japonais (gâteau au fromage soufflé, léger comme un nuage)',
        '- **Boisson en supplément** : 1 € TTC (Coca-Cola, Coca-Cola Zéro, eau Evian 50 cl, eau pétillante San Pellegrino 50 cl, jus d’orange ou bière Heineken 33 cl) ; bière japonaise Asahi 33 cl 3 € TTC', '',
        'Livré dans un plateau individuel fermé, avec baguettes, couverts, serviette, sauce soja, wasabi et gingembre.', DELAI],
      photos: [{ ...PHOTO_UNIQUE }], photosOrigine: [],
      groupes: [
        groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 soupes miso et 1 salade de chou.', JAPONAIS_CHOIX.entree),
        groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', JAPONAIS_CHOIX.dessert),
        boisson, GROUPE_SAC] });
  }
  const r = await store.get('rubriques/' + SLUG);
  const T = r && (r.textesSections || {})['plateaux-jour'];
  if (T && T.includes('les Saveurs de Beyrouth et la Fiesta de Valence')) await store.set('rubriques/' + SLUG, { ...r,
    textesSections: { ...r.textesSections, 'plateaux-jour': T.replace('les Saveurs de Beyrouth et la Fiesta de Valence', 'les Saveurs de Beyrouth, la Fiesta de Valence et la Fleur de Kyoto') } });
  await store.set('_migr/plateauJaponais', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : le Fleur de Kyoto passe à 18 pièces : 6 sushis saumon, 6 California rolls et 6 makis en
   assortiment, avec wasabi, sauce soja salée et sauce soja sucrée. Composition écrite sur la carte du plateau (extrait)
   et sur la fiche. Prix inchangé. Seulement si les textes sont encore ceux d'origine. Une fois. */
const JAPONAIS_EXTRAIT_18 = '18 pièces : 6 sushis saumon, 6 California rolls et 6 makis en assortiment · Soupe miso ou salade de chou · Dessert au choix.';
const JAPONAIS_PLAT_18 = '- **Plat** : assortiment de 18 pièces : 6 sushis saumon, 6 California rolls en assortiment et 6 makis en assortiment, avec wasabi, sauce soja salée et sauce soja sucrée';
const JAPONAIS_LIVRE_18 = 'Livré dans un plateau individuel fermé, avec baguettes, couverts, serviette, wasabi, sauce soja salée, sauce soja sucrée et gingembre.';
async function japonais18(store) {
  if (await store.get('_migr/plateauJaponais18')) return;
  const p = await store.get('produits/' + JAPONAIS_SLUG);
  if (p) {
    const ext = /8 sushis et makis/.test(p.extrait || '') ? JAPONAIS_EXTRAIT_18 : p.extrait;
    const sousPhoto = (p.sousPhoto || []).map(l => l === '- **Plat** : assortiment de 8 pièces, sushis et makis' ? JAPONAIS_PLAT_18 : /^Livré dans un plateau individuel fermé, avec baguettes, couverts, serviette, sauce soja, wasabi et gingembre\.$/.test(l) ? JAPONAIS_LIVRE_18 : l);
    await store.set('produits/' + JAPONAIS_SLUG, { ...p, extrait: ext, description: (p.description || []).map(d => d === p.extrait ? ext : d), sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauJaponais18', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : sur le plateau japonais, le client choisit pour chaque plateau des couverts classiques ou des
   baguettes. Groupe « Vos couverts » ajouté avant les boissons ; phrase de livraison ajustée. Une fois. */
const GROUPE_COUVERTS_JP = { ...groupePlateau('couverts', 'Vos couverts', 'couvert', 'Pour ce plateau : des couverts classiques ou des baguettes, comme vous préférez.', ['Couverts (fourchette, couteau, cuillère)', 'Baguettes']), masc: true };
async function japonaisCouverts(store) {
  if (await store.get('_migr/plateauJaponaisCouverts')) return;
  const p = await store.get('produits/' + JAPONAIS_SLUG);
  if (p && !(p.groupes || []).some(g => g.id === 'couverts')) {
    const G = (p.groupes || []).slice();
    const i = G.findIndex(g => g.id === 'boisson');
    G.splice(i >= 0 ? i : G.length, 0, GROUPE_COUVERTS_JP);
    const sousPhoto = (p.sousPhoto || []).map(l => /^Livré dans un plateau individuel fermé, avec baguettes, couverts, serviette/.test(l)
      ? l.replace('avec baguettes, couverts, serviette', 'avec couverts ou baguettes au choix, serviette') : l);
    const iD = sousPhoto.findIndex(l => /^- \*\*Dessert/.test(l));
    if (iD >= 0) sousPhoto.splice(iD + 1, 0, '- **Couverts au choix** : couverts (fourchette, couteau, cuillère) ou baguettes');
    await store.set('produits/' + JAPONAIS_SLUG, { ...p, groupes: G, sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauJaponaisCouverts', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : sur tous les plateaux, deux blocs de boissons séparés : « Boissons sans alcool » (softs, 1 €) et
   « Boissons alcoolisées » : les bières (Heineken, Tsingtao sur le chinois, Asahi sur le japonais) + 4 bouteilles de 75 cl à
   partager prises dans La cave de Magnolia (vin rouge, blanc, rosé, champagne André Diligent), au prix et au coût de la cave,
   TVA 20 %, avec « L’abus d’alcool est dangereux pour la santé ». Le Prestige (boisson incluse) ne change pas. Une fois. */
const MODERATION = 'L’abus d’alcool est dangereux pour la santé, à consommer avec modération.';
const BOUTEILLES_PLATEAUX = [
  ['bouteille-vin-rouge', 'jean-des-valanges-pinot-noir-rouge', 'Vin rouge', 1590],
  ['bouteille-vin-blanc', 'jean-des-valanges-chardonnay-blanc', 'Vin blanc', 1590],
  ['bouteille-vin-rose', 'batti-batti-2024-rose', 'Vin rosé', 1590],
  ['bouteille-champagne-andre-diligent', 'champagne-andre-diligent', 'Champagne André Diligent', 2850],
];
/* Jean-Luc (2026-12-02) : paquet de glaçons 1 kg à 2 € TTC (achat 0,50 €) dans les boissons alcoolisées, et sa fiche dans
   La cave de Magnolia (accessoires), photo des glaçons de la cave. */
const GLACONS_SLUG = 'paquet-de-glacons-1-kg';
const GLACONS_PHOTO = { src: 'https://images.pexels.com/photos/11931271/pexels-photo-11931271.jpeg?auto=compress&cs=tinysrgb&w=1600', alt: 'Glaçons' };
const OPTION_GLACONS = { id: 'paquet-glacons-1-kg', label: 'Paquet de glaçons (1 kg)', supCents: 200, coutCents: 50, unite: 'paquet', ligne: 'Paquet de glaçons (1 kg)', photos: [GLACONS_PHOTO.src] };
async function ficheGlacons(store) {
  if (await store.get('produits/' + GLACONS_SLUG)) return;
  const extrait = 'Un paquet de 1 kg de glaçons, livré avec votre commande pour garder vos boissons bien fraîches.';
  await store.set('produits/' + GLACONS_SLUG, { id: GLACONS_SLUG, slug: GLACONS_SLUG, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'accessoires',
    titre: 'Paquet de glaçons (1 kg)', prixCents: 200, coutCents: 50, prixTexte: null, unite: 'paquet', min: 1, minimumTexte: null, extrait,
    description: [extrait, 'Glaçons alimentaires en paquet fermé de 1 kg : de quoi rafraîchir environ une bouteille de vin, de champagne ou quelques boissons.', 'À garder au congélateur jusqu’au moment de servir.'],
    sections: [], details: [], photos: [GLACONS_PHOTO], video: null, groupes: [], variantes: [], regles: {}, ordre: 95,
    statut: 'visible', maison: false, tva: 10, allergenes: [], aCompleter: false, createdAt: new Date().toISOString() });
}
const euros = c => (c / 100).toFixed(2).replace('.', ',').replace(',00', '') + ' €';
async function boissonsAlcoolisees(store) {
  if (await store.get('_migr/plateauxAlcools')) return;
  await ficheGlacons(store);
  const bouteilles = [];
  for (const [id, slug, nom, prix] of BOUTEILLES_PLATEAUX) {
    const c = await store.get('produits/' + slug);
    const vin = c && !/^Champagne/.test(nom) ? ' ' + String(c.titre || '').replace(/,\s*vin (rouge|blanc|rosé)$/i, '').replace(/\s*\(.*\)$/, '') : '';
    const label = `${nom}${vin} (bouteille 75 cl)`;
    bouteilles.push({ id, label, supCents: c?.prixCents || prix, coutCents: c?.coutCents ?? Math.round((c?.prixCents || prix) * 0.8), tva: 20, unite: 'bouteille', ligne: label,
      ...(c?.photos?.[0] ? { photos: [c.photos[0].src || c.photos[0]] } : {}) });
  }
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG) continue;
    const G = p.groupes || [];
    const ib = G.findIndex(g => g.id === 'boisson');
    if (ib < 0 || !G[ib].libre || G.some(g => g.id === 'alcool')) continue;
    const softs = (G[ib].options || []).filter(o => !/biere/.test(o.id));
    const bieres = (G[ib].options || []).filter(o => /biere/.test(o.id));
    const sansAlcool = { ...G[ib], titre: 'Boissons sans alcool', options: softs,
      aide: 'Les boissons sans alcool sont en supplément : 1 € TTC. Indiquez combien de chaque, ou rien si vous n’en voulez pas.' };
    const alcool = { id: 'alcool', titre: 'Boissons alcoolisées', singulier: 'boisson', unite: 'boisson', legende: 'en supplément', par: 'plateau', mode: 'quantites',
      libre: true, facultatif: true, minParVariete: 1, max: null, exact: false,
      aide: 'Bières et bouteilles de 75 cl à partager, en supplément. Indiquez combien de chaque, ou rien. ' + MODERATION,
      options: [...bieres, ...bouteilles, { ...OPTION_GLACONS }] };
    const groupes = [...G.slice(0, ib), sansAlcool, alcool, ...G.slice(ib + 1)];
    const ligneSoft = '- **Boissons sans alcool en supplément** : 1 € TTC (' + softs.map(o => o.label.replace(/^(Eau|Jus)/, m => m.toLowerCase())).join(', ') + ')';
    const ligneAlcool = '- **Boissons alcoolisées en supplément** : ' + bieres.map(o => o.label.replace(/^Bière /, 'bière ') + ' ' + euros(o.supCents) + ' TTC').join(', ')
      + (bieres.length ? ' ; ' : '') + 'bouteilles à partager : ' + bouteilles.map(o => o.label.replace(/ \(bouteille 75 cl\)$/, ' (75 cl)').replace(/^Vin/, 'vin') + ' ' + euros(o.supCents)).join(', ') + ' TTC ; paquet de glaçons 1 kg 2 € TTC';
    const sousPhoto = [];
    let fait = false;
    for (const l of p.sousPhoto || []) {
      if (/^- \*\*Boisson(s)? (en supplément|au choix)/.test(l) && !fait) { sousPhoto.push(ligneSoft, ligneAlcool, '*' + MODERATION + '*'); fait = true; }
      else sousPhoto.push(l);
    }
    if (!fait) { const iL = sousPhoto.findIndex(l => /^Livré dans/.test(l)); sousPhoto.splice(iL >= 0 ? iL : sousPhoto.length, 0, ligneSoft, ligneAlcool, '*' + MODERATION + '*', ''); }
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxAlcools', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : sur le plateau indien, la bière indienne Kingfisher (33 cl) remplace la Heineken : 3 € TTC,
   achat 1,50 €. Sa fiche est créée dans La cave de Magnolia (Bières), même photo sans marque que la Tsingtao. Une fois. */
const KINGFISHER_SLUG = 'biere-indienne-kingfisher-33-cl';
const OPTION_KINGFISHER = { id: 'biere-indienne-kingfisher-33-cl', label: 'Bière indienne Kingfisher (33 cl)', supCents: 300, coutCents: 150, unite: 'bière' };
async function biereIndienne(store) {
  if (await store.get('_migr/plateauIndienKingfisher')) return;
  if (!(await store.get('produits/' + KINGFISHER_SLUG))) await store.set('produits/' + KINGFISHER_SLUG, {
    id: KINGFISHER_SLUG, slug: KINGFISHER_SLUG, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'bieres', titre: 'Bière indienne Kingfisher · 33 cl',
    prixCents: 300, coutCents: 150, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null,
    extrait: 'La bière blonde indienne Kingfisher, légère et désaltérante, en 33 cl. Parfaite avec un repas indien. À consommer avec modération.',
    description: ['La bière blonde indienne Kingfisher, légère et désaltérante, en 33 cl : l’accord naturel des currys et des plats épicés.', MODERATION],
    sections: [], details: [], photos: [{ src: '/site/c/cave/biere-blonde-verre.webp', alt: 'Verre de bière blonde bien fraîche' }], video: null, groupes: [], variantes: [], regles: {}, ordre: 52,
    statut: 'visible', tva: 20, allergenes: ['Gluten (orge)'], aCompleter: false, createdAt: new Date().toISOString() });
  const p = await store.get('produits/' + INDIEN_SLUG);
  if (p) {
    const groupes = (p.groupes || []).map(g => g.id !== 'alcool' && g.id !== 'boisson' ? g
      : { ...g, options: (g.options || []).flatMap(o => o.id === OPTION_BIERE.id ? (g.options.some(x => x.id === OPTION_KINGFISHER.id) ? [] : [{ ...OPTION_KINGFISHER }]) : [o]) });
    const sousPhoto = (p.sousPhoto || []).map(l => l.replace(/bière Heineken \((canette )?33 cl\) 1 € TTC/, 'bière indienne Kingfisher (33 cl) 3 € TTC'));
    await store.set('produits/' + INDIEN_SLUG, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauIndienKingfisher', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : sur tous les plateaux repas, les bouteilles de vin à partager deviennent des vins de La cave de
   Magnolia : rouge = le Brouilly, blanc = le Chardonnay du Domaine Royal de Jarras, rosé = le Pink Flamingo, au prix et au
   coût de leur fiche (coût inconnu = 80 % du prix, comme les autres vins). Vérifié à chaque démarrage : une couleur n'est
   remplacée que si sa fiche existe avec un prix (le Brouilly peut être créé plus tard au back-office), puis plus jamais
   retouchée (drapeau par couleur). */
const VINS_PLATEAUX = [
  ['bouteille-vin-rouge', 'Vin rouge', /brouilly/i],
  ['bouteille-vin-blanc', 'Vin blanc', /jarras/i],
  ['bouteille-vin-rose', 'Vin rosé', /flamingo/i],
];
const titreVin = t => String(t || '').replace(/,\s*vin (rouge|blanc|rosé)$/i, '').replace(/\s*\(.*\)$/, '').trim();
/* Jean-Luc (2026-12-02, redemandé) : Brouilly, Chardonnay bio du Domaine Royal de Jarras et Pink Flamingo tout de suite sur les
   plateaux. Fiche Brouilly créée dans La cave ; Jarras et Pink Flamingo (anciennes fiches masquées « Sur devis ») rendues
   visibles. Prix provisoire = celui des vins des plateaux jusqu'ici (15,90 € TTC, achat repris de l'ancien vin) :
   Jean-Luc le corrige dans La cave de Magnolia, et vinsPlateaux reporte le nouveau prix sur les plateaux. Une fois. */
const VINS_FICHES = [
  { re: /brouilly/i, slug: 'brouilly-vin-rouge', ancien: 'jean-des-valanges-pinot-noir-rouge', rangement: 'vins-rouges', titre: 'Brouilly, vin rouge',
    extrait: 'Un beaujolais cru, fruité et souple, bouteille de 75 cl.',
    description: ['Un cru du Beaujolais, fruité et souple, aux notes de fruits rouges : il accompagne aussi bien un plateau repas qu’un buffet.', 'Bouteille de 75 cl. À consommer avec modération.'],
    photo: ['/site/c/cave/rouge-brouilly.webp', 'Bouteille de Brouilly'] },
  { re: /jarras/i, slug: 'chardonnay-bio-du-domaine-royal-de-jarras', ancien: 'jean-des-valanges-chardonnay-blanc', rangement: 'vins-blancs' },
  { re: /flamingo/i, slug: 'pink-flamingo-origine-gris-de-camargue-bio', ancien: 'batti-batti-2024-rose', rangement: 'vins-roses' },
];
async function vinsFichesCave(store) {
  if (await store.get('_migr/vinsFichesCave')) return;
  const produits = (await store.list('produits')).map(x => x.data).filter(Boolean);
  for (const v of VINS_FICHES) {
    const a = await store.get('produits/' + v.ancien);
    const prixCents = 1590, coutCents = a?.coutCents ?? Math.round(prixCents * 0.8);
    const x = produits.find(p => p.slug === v.slug) || produits.find(p => p.rubrique === 'boissons' && v.re.test((p.titre || '') + ' ' + (p.slug || '')));
    if (x) {
      if (x.prixCents > 0 && x.statut !== 'masque') continue;
      await store.set('produits/' + x.slug, { ...x, rubrique: 'boissons', rangement: v.rangement, masqueCave: false, statut: 'visible', prixCents: x.prixCents > 0 ? x.prixCents : prixCents,
        coutCents: x.coutCents ?? coutCents, prixTexte: null, unite: 'bouteille', min: 1, tva: 20, updatedAt: new Date().toISOString() });
    } else if (v.titre) {
      await store.set('produits/' + v.slug, { id: v.slug, slug: v.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: v.rangement, titre: v.titre,
        prixCents, coutCents, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null, extrait: v.extrait, description: v.description, sections: [], details: [],
        photos: [{ src: v.photo[0], alt: v.photo[1] }], video: null, groupes: [], variantes: [], regles: {}, ordre: 5, statut: 'visible', maison: false, tva: 20,
        allergenes: ['Sulfites'], aCompleter: false, createdAt: new Date().toISOString() });
    }
  }
  await store.set('_migr/vinsFichesCave', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02, 2e fois) : le blanc et le rosé n'avaient pas changé en ligne : les anciennes fiches Jarras et
   Pink Flamingo avaient été supprimées du catalogue (pierre tombale : on ne peut plus les réécrire). Nouvelles fiches
   sous un autre nom, si aucune fiche de La cave avec un prix ne porte encore ces noms. Brouilly : photo de la bouteille
   envoyée par Jean-Luc à la place du verre. Une fois. */
const VINS_FICHES_2 = [
  { re: /jarras/i, slug: 'chardonnay-bio-domaine-royal-de-jarras-vin-blanc', ancien: 'jean-des-valanges-chardonnay-blanc', rangement: 'vins-blancs',
    titre: 'Chardonnay bio du Domaine Royal de Jarras, vin blanc', extrait: 'Chardonnay bio des sables de Camargue, frais et fruité, bouteille de 75 cl.',
    description: ['Robe jaune paille aux reflets verts ; nez de fleurs blanches, de noisette fraîche et d’amande ; bouche fruitée et légère, finale saline. Domaine conduit en agriculture biologique.', 'Bouteille de 75 cl. À consommer avec modération.'],
    photo: ['https://images.pexels.com/photos/3171735/pexels-photo-3171735.jpeg?auto=compress&cs=tinysrgb&w=1600', 'Verre de vin blanc'] },
  { re: /flamingo/i, slug: 'pink-flamingo-gris-de-camargue-bio-vin-rose', ancien: 'batti-batti-2024-rose', rangement: 'vins-roses',
    titre: 'Pink Flamingo, gris de Camargue bio, vin rosé', extrait: 'Gris de Camargue bio, frais et fruité, bouteille de 75 cl.',
    description: ['Un gris de Camargue certifié bio : nez intense de petits fruits rouges et de pêche blanche, touche d’agrumes. Parfait à l’apéritif et pendant le repas.', 'Bouteille de 75 cl. À consommer avec modération.'],
    photo: ['https://images.pexels.com/photos/9009956/pexels-photo-9009956.jpeg?auto=compress&cs=tinysrgb&w=1600', 'Deux verres de gris de Camargue au bord de la mer'] },
];
const BROUILLY_PHOTO = { src: '/site/c/cave/rouge-brouilly.webp', alt: 'Bouteille de Brouilly' };
async function vinsFichesCave2(store) {
  if (await store.get('_migr/vinsFichesCave2')) return;
  const produits = (await store.list('produits')).map(x => x.data).filter(Boolean);
  for (const v of VINS_FICHES_2) {
    if (produits.some(p => p.rubrique === 'boissons' && p.prixCents > 0 && v.re.test((p.titre || '') + ' ' + (p.slug || '')))) continue;
    if (await store.get('produits/' + v.slug)) continue;
    const a = await store.get('produits/' + v.ancien);
    await store.set('produits/' + v.slug, { id: v.slug, slug: v.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: v.rangement, titre: v.titre,
      prixCents: 1590, coutCents: a?.coutCents ?? 1272, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null, extrait: v.extrait, description: v.description, sections: [], details: [],
      photos: [{ src: v.photo[0], alt: v.photo[1] }], video: null, groupes: [], variantes: [], regles: {}, ordre: 5, statut: 'visible', maison: false, tva: 20,
      allergenes: ['Sulfites'], aCompleter: false, createdAt: new Date().toISOString() });
  }
  const b = await store.get('produits/brouilly-vin-rouge');
  if (b && !/rouge-brouilly/.test(b.photos?.[0]?.src || '')) await store.set('produits/brouilly-vin-rouge', { ...b, photos: [BROUILLY_PHOTO, ...(b.photos || []).filter(f => !/312080/.test(f.src || f))], updatedAt: new Date().toISOString() });
  await store.set('_migr/vinsFichesCave2', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02) : appellations de sa bouteille de Brouilly (libellé « Bourgogne » gardé tel qu'il l'a donné).
   Seulement si la fiche porte encore le titre de départ. Une fois. */
const BROUILLY = { titre: 'Fernand Laroche Maison Aujoux Brouilly AOP, vin rouge', extrait: 'Bourgogne · Brouilly AOP · Rouge · 75 cl.',
  description: ['Fernand Laroche, Maison Aujoux : un Brouilly AOP fruité et souple, aux notes de fruits rouges, qui accompagne aussi bien un plateau repas qu’un buffet.',
    'Bourgogne · Brouilly AOP · Rouge · 75 cl.', 'À consommer avec modération.'] };
async function brouillyAppellation(store) {
  if (await store.get('_migr/brouillyAppellation')) return;
  const b = await store.get('produits/brouilly-vin-rouge');
  if (b && b.titre === 'Brouilly, vin rouge') await store.set('produits/brouilly-vin-rouge', { ...b, ...BROUILLY, updatedAt: new Date().toISOString() });
  await store.set('_migr/brouillyAppellation', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-02) : la demi-bouteille de vin rouge de La cave = Brouilly 2022 du Château des Ravatys, photo de la
   bouteille (capture du site de son fournisseur, recadrée sur la bouteille). 12,90 € TTC, achat 8,90 € (Jean-Luc), 37,5 cl.
   Seulement si la fiche porte encore son titre de départ. Une fois. */
const DEMI_ROUGE = { titre: 'Demi-bouteille Brouilly 2022, Château des Ravatys (37,5 cl)', prixCents: 1290, coutCents: 890, prixTexte: null,
  extrait: 'Rouge · Beaujolais · Brouilly AOP · 2022 · 14 % vol. · Demi-bouteille de 37,5 cl.',
  description: ['Un Brouilly du Château des Ravatys, aux arômes délicats de fruits rouges, fraise et framboise. La bouche est souple et fine, bien équilibrée : un vin agréable du début à la fin du repas.',
    'Vendanges faites à la main au château, pour garder toute la qualité du raisin.',
    'Rouge · Beaujolais · Brouilly AOP · millésime 2022 · 14 % vol. · demi-bouteille de 37,5 cl, la bonne mesure pour un repas individuel ou un plateau repas.',
    'Comprise au choix dans notre plateau repas Prestige.', 'À consommer avec modération.'],
  photos: [{ src: '/site/c/cave/demi-rouge-brouilly-ravatys.webp', alt: 'Bouteille de Brouilly du Château des Ravatys' }] };
async function demiRougeRavatys(store) {
  if (await store.get('_migr/demiRougeRavatys')) return;
  const d = await store.get('produits/demi-bouteille-vin-rouge-37-5-cl');
  if (d && d.titre === 'Demi-bouteille de vin rouge (37,5 cl)') await store.set('produits/demi-bouteille-vin-rouge-37-5-cl', { ...d, ...DEMI_ROUGE, sousPhoto: '', sousPhotoAuto: false, updatedAt: new Date().toISOString() });
  await store.set('_migr/demiRougeRavatys', { at: new Date().toISOString() });
}
/* Jean-Luc (2026-12-07) : la demi-bouteille de vin blanc de La cave = Chablis AOP 2023 de l'Union des Viticulteurs de
   Chablis, photo de la bouteille envoyée par Jean-Luc, texte tiré de la fiche de son fournisseur. 9,90 € TTC, achat 6,50 €
   (Jean-Luc), 37,5 cl. Seulement si la fiche porte encore son titre de départ. Une fois. */
const DEMI_BLANC = { titre: 'Demi-bouteille Chablis 2023, Union des Viticulteurs de Chablis (37,5 cl)', prixCents: 990, coutCents: 650, prixTexte: null,
  extrait: 'Blanc sec · Bourgogne · Chablis AOP · 2023 · 100 % chardonnay · Demi-bouteille de 37,5 cl.',
  description: ['Un Chablis AOP de l’Union des Viticulteurs de Chablis, 100 % chardonnay, au cœur de la Bourgogne. Sa robe est brillante ; au nez, des notes légèrement toastées, des épices douces et fruitées et une touche de fleurs blanches.',
    'En bouche, il est énergique et juteux, avec une jolie rondeur et une belle longueur. Parfait avec des viandes blanches, à servir bien frais à 12 °C.',
    'Blanc sec · Bourgogne · Chablis AOP · millésime 2023 · demi-bouteille de 37,5 cl, la bonne mesure pour un repas individuel, un plateau repas ou un dîner en amoureux.',
    'Comprise au choix dans notre plateau repas Prestige.', 'À consommer avec modération.'],
  sousPhoto: ['Un Chablis frais et élégant, en demi-bouteille : la bonne mesure pour un repas à deux ou un plateau repas.', '',
    '**LE VIN**',
    '- **Appellation** : Chablis AOP, Bourgogne (France)',
    '- **Domaine** : Union des Viticulteurs de Chablis',
    '- **Millésime** : 2023',
    '- **Cépage** : 100 % chardonnay',
    '- **Couleur** : blanc sec',
    '- **Contenance** : demi-bouteille de 37,5 cl', '',
    '**LA DÉGUSTATION**',
    '- **Robe** : brillante',
    '- **Nez** : intense, notes légèrement toastées, épices douces et fruitées, fleurs blanches',
    '- **Bouche** : énergique et juteuse, jolie rondeur et belle longueur', '',
    '**LES CONSEILS**',
    '- **Accords** : viandes blanches',
    '- **Service** : à 12 °C',
    '- **Garde** : à boire dans les 2 ans',
    '- **Allergène** : sulfites'],
  sousPhotoAuto: false, allergenes: ['Sulfites'],
  photos: [{ src: '/site/c/cave/demi-blanc-chablis-uvc-v2.webp', alt: 'Demi-bouteille de Chablis de l’Union des Viticulteurs de Chablis' }] };
async function demiBlancChablis(store) {
  if (await store.get('_migr/demiBlancChablis')) return;
  const d = await store.get('produits/demi-bouteille-vin-blanc-37-5-cl');
  if (d && /^Demi-bouteille de vin blanc/.test(d.titre || '')) await store.set('produits/demi-bouteille-vin-blanc-37-5-cl', { ...d, ...DEMI_BLANC, updatedAt: new Date().toISOString() });
  await store.set('_migr/demiBlancChablis', { at: new Date().toISOString() });
}
async function vinsPlateaux(store) {
  /* pas une migration unique : relancé au démarrage et à chaque enregistrement d'une boisson, pour que le prix corrigé
     dans La cave de Magnolia arrive aussi sur les plateaux (rien n'est réécrit si rien n'a changé) */
  const cave = (await store.list('produits')).map(x => x.data).filter(p => p && p.rubrique === 'boissons' && p.prixCents > 0 && !/demi-bouteille/.test(p.slug || ''));
  const nouv = {};
  for (const [id, nom, re] of VINS_PLATEAUX) {
    const c = cave.filter(p => re.test((p.titre || '') + ' ' + (p.slug || ''))).sort((a, b) => (a.statut === 'masque') - (b.statut === 'masque'))[0];
    if (!c) continue;
    const label = `${nom} ${titreVin(c.titre)} (bouteille 75 cl)`;
    nouv[id] = { id, label, supCents: c.prixCents, coutCents: c.coutCents ?? Math.round(c.prixCents * 0.8), tva: 20, unite: 'bouteille', ligne: label,
      ...(c.photos?.[0] ? { photos: [c.photos[0].src || c.photos[0]] } : {}) };
  }
  if (!Object.keys(nouv).length) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || p.rubrique !== SLUG || !(p.groupes || []).some(g => g.id === 'alcool')) continue;
    const groupes = p.groupes.map(g => g.id !== 'alcool' ? g : { ...g, options: (g.options || []).map(o => nouv[o.id] ? { ...nouv[o.id] } : o) });
    const a = groupes.find(g => g.id === 'alcool');
    /* Jean-Luc (2026-12-03) : « 75 cl » écrit à côté de chaque bouteille dans la description, pas seulement dans le choix */
    const liste = a.options.filter(o => /^bouteille-/.test(o.id)).map(o => o.label.replace(/ \(bouteille 75 cl\)$/, ' (75 cl)').replace(/^Vin/, 'vin') + ' ' + euros(o.supCents)).join(', ');
    const sousPhoto = (p.sousPhoto || []).map(l => /^- \*\*Boissons alcoolisées en supplément/.test(l) ? l.replace(/bouteilles (de 75 cl )?à partager : .*? TTC/, 'bouteilles à partager : ' + liste + ' TTC') : l);
    if (JSON.stringify(groupes) === JSON.stringify(p.groupes) && JSON.stringify(sousPhoto) === JSON.stringify(p.sousPhoto || [])) continue;
    await store.set('produits/' + id, { ...p, groupes, sousPhoto, updatedAt: new Date().toISOString() });
  }
}

/* Jean-Luc (2026-11-30) : demi-bouteilles (37,5 cl) de vin rouge, blanc et rosé créées dans La cave de Magnolia,
   pour la boisson du plateau Prestige. Prix proposés par Claude (à valider), achat dans le rapport des vins de la cave.
   Photos : haut des bouteilles de la cave, sans étiquette, en attendant de vraies photos. Une fois. */
const DEMI_BOUTEILLES = [
  { slug: 'demi-bouteille-vin-rouge-37-5-cl', couleur: 'rouge', rangement: 'vins-rouges', ordre: 90 },
  { slug: 'demi-bouteille-vin-blanc-37-5-cl', couleur: 'blanc', rangement: 'vins-blancs', ordre: 90 },
  { slug: 'demi-bouteille-vin-rose-37-5-cl', couleur: 'rosé', rangement: 'vins-roses', ordre: 90 },
];
async function demiBouteilles(store) {
  if (await store.get('_migr/caveDemiBouteilles')) return;
  for (const x of DEMI_BOUTEILLES) {
    if (await store.get('produits/' + x.slug)) continue;
    const titre = `Demi-bouteille de vin ${x.couleur} (37,5 cl)`;
    const extrait = `Une demi-bouteille de vin ${x.couleur}, la bonne mesure pour un repas individuel ou un plateau repas. 37,5 cl.`;
    await store.set('produits/' + x.slug, {
      id: x.slug, slug: x.slug, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: x.rangement, titre, prixCents: 890, coutCents: 712, prixTexte: null,
      unite: 'demi-bouteille', min: 1, minimumTexte: null, extrait, description: [extrait, 'Comprise au choix dans notre plateau repas Prestige.', 'À consommer avec modération.'], sections: [], details: [],
      photos: [{ src: `/site/c/cave/demi-vin-${x.couleur === 'rosé' ? 'rose' : x.couleur}.webp`, alt: `Bouteille de vin ${x.couleur}` }], video: null, groupes: [], variantes: [], regles: {}, ordre: x.ordre,
      statut: 'visible', maison: false, tva: 20, allergenes: ['Sulfites'], aCompleter: false, createdAt: new Date().toISOString(),
    });
  }
  await store.set('_migr/caveDemiBouteilles', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : le Prestige se compose plateau par plateau : entrée au choix (foie gras ou saumon fumé), plat au
   choix viande ou poisson, fromage et dessert fixes. Boisson INCLUSE dans le prix (sans supplément), une par plateau, au choix :
   demi-bouteille de vin rouge, blanc ou rosé, Heineken ou soft. Prix inchangé (45 €). Une fois. */
const PRESTIGE_V2 = {
  entree: ['Foie gras de canard, chutney de figues', 'Saumon fumé d’Écosse, crème à l’aneth et blinis'],
  plat: ['Viande : magret de canard rôti', 'Poisson : filet de bar, sauce vierge'],
};
const DEMI_LABELS = ['Demi-bouteille de vin rouge (37,5 cl)', 'Demi-bouteille de vin blanc (37,5 cl)', 'Demi-bouteille de vin rosé (37,5 cl)'];
const LIGNE_BOISSON_PRESTIGE = '- **Boisson incluse, au choix** : une demi-bouteille de vin rouge, blanc ou rosé (37,5 cl), une bière Heineken 33 cl ou un soft (Coca-Cola, Coca-Cola Zéro, eau Evian 50 cl, eau pétillante San Pellegrino 50 cl ou jus d’orange)';
async function prestigeAuChoix(store) {
  if (await store.get('_migr/prestigeAuChoix')) return;
  const p = await store.get('produits/' + PRESTIGE_SLUG);
  if (p) {
    const boisson = { id: 'boisson', titre: 'Votre boisson, incluse', singulier: 'boisson', unite: 'boisson', par: 'plateau', mode: 'quantites', minParVariete: 1, facultatif: false,
      legende: 'comprise dans le prix', aide: 'Une boisson comprise par plateau, sans supplément. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 vins rouges et 1 Evian.',
      options: [...DEMI_LABELS, 'Bière Heineken (canette 33 cl)', ...BOISSONS].map(label => ({ id: idOpt(label), label, supCents: 0 })) };
    const sp = (p.sousPhoto || []).filter(l => !/^- \*\*(Entrée|Plat|Boisson)/.test(l));
    const iF = sp.findIndex(l => /^- \*\*Fromage/.test(l));
    sp.splice(iF >= 0 ? iF : 2, 0, '- **Entrée au choix** : foie gras de canard, chutney de figues et pain d’épices, ou saumon fumé d’Écosse, crème à l’aneth et blinis',
      '- **Plat au choix, viande ou poisson** : magret de canard rôti en fines tranches, ou filet de bar, sauce vierge ; jeunes pousses et légumes croquants au sésame');
    const iD = sp.findIndex(l => /^- \*\*Dessert/.test(l));
    sp.splice(iD + 1, 0, LIGNE_BOISSON_PRESTIGE);
    sp[0] = String(sp[0]).replace(/ :$/, ', composé à votre goût :');
    const extrait = 'Notre plateau haut de gamme · Foie gras ou saumon fumé · Magret de canard ou filet de bar · Trio de fromages affinés · Tartelette du pâtissier · Demi-bouteille de vin ou boisson incluse.';
    await store.set('produits/' + PRESTIGE_SLUG, { ...p, sousPhoto: sp, sousPhotoAuto: false, extrait, description: [extrait],
      allergenes: [...new Set([...(p.allergenes || []), 'Poissons', 'Sulfites'])],
      groupes: [groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 foies gras et 1 saumon fumé.', PRESTIGE_V2.entree),
        groupePlateau('plat', 'Votre plat, viande ou poisson', 'plat', 'Un plat par plateau. Indiquez combien de chaque.', PRESTIGE_V2.plat),
        boisson, ...(p.groupes || []).filter(g => !['entree', 'plat', 'boisson'].includes(g.id))], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/prestigeAuChoix', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01) : « Le plateau du jour » prend la place du Prestige en tête de la page : entrée, plat (à réchauffer
   2 min), fromage, pain et dessert, 24,90 € TTC, boisson en supplément (1 €) comme partout. Photo de Jean-Luc (plateau blanc :
   volaille sauce crème, quiche, tarte fine aux pommes). Le Prestige rejoint « Nos plateaux du mois » (ex « plateaux froids du
   mois »), avec son plat chaud à réchauffer. Titres = nom du plateau : « Plateau Riviera », « Plateau Soleil des îles »… Une fois. */
const DU_JOUR_SLUG = 'plateau-repas-du-jour';
const TITRES_NOMS = { 'plateau-repas-riviera': 'Plateau Riviera', 'plateau-repas-escale-oceane': 'Plateau Escale océane', 'plateau-repas-jardin-potager': 'Plateau Jardin potager', [PRESTIGE_SLUG]: 'Plateau Prestige' };
async function plateauDuJour(store) {
  if (await store.get('_migr/plateauDuJour')) return;
  const now = new Date().toISOString();
  if (!(await store.get('produits/' + DU_JOUR_SLUG))) {
    const f = fiche(['du-jour', 'du jour', 2490, '', [], ['Gluten', 'Œufs', 'Lait', 'Céleri', 'Moutarde'], '', false], -20);
    const boisson = { ...GROUPE_BOISSON, titre: 'Vos boissons', libre: true, facultatif: true, legende: 'en supplément',
      aide: 'Les boissons sont en supplément : 1 € TTC. Indiquez combien de chaque, ou rien si vous n’en voulez pas.',
      options: [...GROUPE_BOISSON.options.map(o => ({ ...o, supCents: 100, unite: 'boisson' })), { ...OPTION_BIERE, supCents: 100, coutCents: 150, unite: 'bière' }] };
    const extrait = 'Quiche lorraine et jeunes pousses · Suprême de volaille, sauce crème aux champignons, flan de légumes · Brie de Meaux · Tarte fine aux pommes · Pain.';
    await store.set('produits/' + DU_JOUR_SLUG, { ...f, id: DU_JOUR_SLUG, slug: DU_JOUR_SLUG, titre: 'Le plateau du jour', rangement: 'plateaux-prestige', moisPlateau: [],
      prixCents: 2490, coutCents: achat(2490), chaud: true, extrait, description: [extrait],
      sousPhoto: ['Le déjeuner de la maison, simple et généreux :', '',
        '**🔥 ' + MENTION_MICRO_ONDES + '.**', '',
        '- **Entrée** : quiche lorraine individuelle et sa salade de jeunes pousses',
        '- **Plat, à réchauffer 2 min** : suprême de volaille, sauce crème aux champignons, et son flan de légumes',
        '- **Fromage** : brie de Meaux',
        '- **Pain** : petit pain individuel',
        '- **Dessert** : tarte fine aux pommes',
        LIGNE_BOISSON_SUP.replace(' ; bière chinoise Tsingtao 2 € TTC', ''), '',
        LIVRE, DELAI],
      photos: [{ src: '/site/c/plateaux-repas/tradition-francaise-v2.webp', alt: 'Le plateau du jour : volaille sauce crème, quiche, salade, tarte fine aux pommes et pain' }],
      groupes: [boisson, GROUPE_PAIN, GROUPE_SAC] });
  }
  const pr = await store.get('produits/' + PRESTIGE_SLUG);
  if (pr) {
    const sp = (pr.sousPhoto || []).filter(l => !/100 % froid|rien à réchauffer/.test(l));
    const iL = sp.findIndex(l => /^Livré dans/.test(l));
    sp.splice(iL >= 0 ? iL : sp.length, 0, 'Le plat chaud arrive dans un bol kraft qui passe au micro-ondes : 2 minutes de chauffe.');
    await store.set('produits/' + PRESTIGE_SLUG, { ...pr, rangement: 'plateaux-froids', chaud: true, sousPhoto: sp, updatedAt: now });
  }
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG || p.statut === 'masque') continue;
    const t = TITRES_NOMS[p.slug || id] || (/^Plateau repas · /.test(p.titre || '') ? p.titre.replace(/^Plateau repas · /, 'Plateau ') : null);
    if (t && t !== p.titre) await store.set('produits/' + id, { ...p, titre: t, updatedAt: now });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r,
    titresSections: { ...(r.titresSections || {}), 'plateaux-prestige': 'Le plateau du jour', 'plateaux-froids': 'Nos plateaux du mois ({mois})' },
    textesSections: { ...(r.textesSections || {}), 'plateaux-froids': 'Nos trois plateaux froids, prêts à déguster : entrée, plat, fromage, dessert et pain ; le Jardin potager est végétarien. Et notre plateau Prestige, haut de gamme, avec son plat chaud à réchauffer 2 minutes au micro-ondes et sa boisson incluse.' } });
  await store.set('_migr/plateauDuJour', { at: now });
}

/* Jean-Luc (2026-12-01) : sur tous les plateaux, commande « la veille avant midi pour le lendemain » (au lieu de 14 h) :
   délai de la fiche, description sous le prix, extrait, textes de la rubrique. Une fois. */
const midi = t => typeof t !== 'string' ? t : t.replace(/la veille avant 14 h( pour le lendemain)?/g, 'la veille avant midi pour le lendemain').replace(/Commandez la veille avant 14 h/g, 'Commandez la veille avant midi');
async function commandeMidi(store) {
  if (await store.get('_migr/plateauxCommandeMidi')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG) continue;
    await store.set('produits/' + id, { ...p, delaiCommande: midi(p.delaiCommande), sousPhoto: (p.sousPhoto || []).map(midi), extrait: midi(p.extrait),
      description: (p.description || []).map(midi), updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) { const T = {}; for (const [k, v] of Object.entries(r.textesSections || {})) T[k] = midi(v);
    await store.set('rubriques/' + SLUG, { ...r, chapo: midi(r.chapo), seoDescription: midi(r.seoDescription), textesSections: T }); }
  await store.set('_migr/plateauxCommandeMidi', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01) : le plateau du jour passe à 28,90 € TTC (contenant oublié : plateau + sac, environ 5 €). Une fois. */
async function prixDuJour(store) {
  if (await store.get('_migr/plateauDuJour2890')) return;
  const p = await store.get('produits/' + DU_JOUR_SLUG);
  if (p && p.prixCents === 2490) await store.set('produits/' + DU_JOUR_SLUG, { ...p, prixCents: 2890, coutCents: achat(2890), updatedAt: new Date().toISOString() });
  await store.set('_migr/plateauDuJour2890', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-01) : minimum de commande des plateaux repas à 100 € TTC pour le démarrage (au lieu de 150 €), textes compris. Une fois. */
const cent = t => typeof t !== 'string' ? t : t.replace(/dès 150 €/g, 'dès 100 €').replace(/150 € de commande/g, '100 € de commande');
async function minimum100(store) {
  if (await store.get('_migr/plateauxMinimum100')) return;
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG) continue;
    await store.set('produits/' + id, { ...p, ...(p.minCommandeCents === 15000 ? { minCommandeCents: MIN_CMD } : {}), sousPhoto: (p.sousPhoto || []).map(cent), extrait: cent(p.extrait),
      description: (p.description || []).map(cent), updatedAt: new Date().toISOString() });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) { const T = {}; for (const [k, v] of Object.entries(r.textesSections || {})) T[k] = cent(v);
    await store.set('rubriques/' + SLUG, { ...r, chapo: cent(r.chapo), seoDescription: cent(r.seoDescription), textesSections: T }); }
  await store.set('_migr/plateauxMinimum100', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : la page devient une page d'arrivée Google Ads (« plateau repas » dans le 91) : grand titre
   « Les plateaux repas Magnolia », titre et description Google pour l'Essonne. Textes tapés au back-office gardés. Une fois. */
async function landingSeo(store) {
  if (await store.get('_migr/plateauxLandingSeo')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r) await store.set('rubriques/' + SLUG, { ...r,
    titrePage: !r.titrePage || r.titrePage === 'Les plateaux repas' ? RUBRIQUE.titrePage : r.titrePage,
    seoTitre: !r.seoTitre || r.seoTitre === 'Plateaux repas livrés au bureau | Magnolia Traiteur' ? RUBRIQUE.seoTitre : r.seoTitre,
    seoDescription: !r.seoDescription || r.seoDescription === 'Plateaux repas complets pour vos réunions : entrée, plat, fromage et dessert, plateaux végétariens et véganes. Livraison 7 j/7.' ? RUBRIQUE.seoDescription : r.seoDescription });
  await store.set('_migr/plateauxLandingSeo', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : Jardin de Canton et Tradition française se composent comme le Soleil des îles : entrée, plat,
   dessert et boisson au choix pour chaque plateau, prix inchangés. Choix pris parmi les moins chers de nos cartes :
   - chinois : entrées et plats du buffet chinois à l'unité, accompagnement riz cantonais ou nouilles, litchis + 2 desserts ;
   - français : entrées et plats de La carte Magnolia (repas servis à table) : un poisson, une viande, une volaille ;
     desserts demandés par Jean-Luc (salade de fruits, 4 petits fours, fondant au chocolat). Comté gardé. Descriptions réécrites. Une fois. */
const CHINOIS_CHOIX = {
  entree: ['3 nems aux légumes', '3 nems aux crevettes', '3 raviolis aux légumes', '3 bouchées vapeur assorties'],
  plat: ['Porc aigre-doux', 'Poulet aux noix de cajou', 'Poulet au curry', 'Poulet en beignet au citron'],
  accomp: ['Riz cantonais', 'Nouilles sautées aux légumes'],
  dessert: ['Litchis au sirop', '2 perles coco', '2 mochis'],
};
const FRANCAIS_CHOIX = {
  entree: ['Carpaccio de tomates', 'Tartare de saumon', 'Carpaccio de bœuf'],
  plat: ['Bœuf bourguignon', 'Parmentier de canard', 'Dos de cabillaud, sauce citronnée'],
  dessert: ['Salade de fruits', '4 petits fours', 'Fondant au chocolat'],
};
const minus = x => x.charAt(0).toLowerCase() + x.slice(1);
const ouListe = L => L.slice(0, -1).map(minus).join(', ') + ' ou ' + minus(L[L.length - 1]);
const LIGNE_BOISSON_CHOIX = '- **Boisson au choix** : Coca-Cola (canette), Coca-Cola Zéro (canette), eau Evian (50 cl), eau pétillante San Pellegrino (50 cl) ou jus d’orange (canette)';
const COMPOSES = {
  'plateau-repas-jardin-de-canton': {
    groupes: [
      groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 nems et 1 bouchées vapeur.', CHINOIS_CHOIX.entree),
      groupePlateau('plat', 'Votre plat', 'plat', 'Un plat par plateau. Indiquez combien de chaque.', CHINOIS_CHOIX.plat),
      groupePlateau('accompagnement', 'Votre accompagnement', 'accompagnement', 'Un accompagnement par plateau, pour aller avec le plat. Indiquez combien de chaque.', CHINOIS_CHOIX.accomp),
      groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', CHINOIS_CHOIX.dessert),
    ],
    sousPhoto: ['Un repas complet aux saveurs de la Chine, composé à votre goût pour chaque plateau :', '',
      '- **Entrée au choix** : ' + ouListe(CHINOIS_CHOIX.entree),
      '- **Plat au choix** : ' + ouListe(CHINOIS_CHOIX.plat),
      '- **Accompagnement au choix** : riz cantonais ou nouilles sautées aux légumes',
      '- **Dessert au choix** : ' + ouListe(CHINOIS_CHOIX.dessert),
      LIGNE_BOISSON_CHOIX, '', LIVRE_CH, DELAI],
    extrait: 'À composer : entrée, plat, accompagnement, dessert et boisson au choix · Nems, raviolis ou bouchées vapeur · Porc aigre-doux ou poulet · Riz cantonais ou nouilles.',
    allergenes: ['Gluten', 'Crustacés', 'Œufs', 'Soja', 'Sésame', 'Fruits à coque', 'Lait'],
  },
  'plateau-repas-tradition-francaise': {
    groupes: [
      groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 tartares de saumon et 1 carpaccio de bœuf.', FRANCAIS_CHOIX.entree),
      groupePlateau('plat', 'Votre plat', 'plat', 'Un plat par plateau : une viande, une volaille ou un poisson. Indiquez combien de chaque.', FRANCAIS_CHOIX.plat),
      groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', FRANCAIS_CHOIX.dessert),
    ],
    sousPhoto: ['Un repas complet à la française, composé à votre goût pour chaque plateau :', '',
      '- **Entrée au choix** : ' + ouListe(FRANCAIS_CHOIX.entree),
      '- **Plat au choix** : bœuf bourguignon (viande), parmentier de canard (volaille) ou dos de cabillaud, sauce citronnée (poisson)',
      '- **Fromage** : Comté AOP, mesclun & fruits secs',
      '- **Pain** : petit pain individuel',
      '- **Dessert au choix** : salade de fruits, assortiment de 4 petits fours ou fondant au chocolat',
      LIGNE_BOISSON_CHOIX, '', LIVRE, DELAI],
    extrait: 'À composer : entrée, plat, dessert et boisson au choix · Carpaccio ou tartare · Bœuf bourguignon, parmentier de canard ou cabillaud · Comté.',
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Poissons', 'Céleri', 'Moutarde', 'Fruits à coque', 'Sulfites'],
  },
};
async function plateauxAComposer(store) {
  if (await store.get('_migr/plateauxChinoisFrancaisAuChoix')) return;
  for (const [slug, x] of Object.entries(COMPOSES)) {
    const p = await store.get('produits/' + slug);
    if (!p) continue;
    const ids = ['entree', 'plat', 'accompagnement', 'dessert', 'boisson'];
    const autres = (p.groupes || []).filter(g => !ids.includes(g.id));
    const boisson = (p.groupes || []).find(g => g.id === 'boisson') || GROUPE_BOISSON;
    await store.set('produits/' + slug, { ...p, groupes: [...x.groupes, boisson, ...autres], sousPhoto: x.sousPhoto, sousPhotoAuto: false,
      extrait: x.extrait, description: [x.extrait], allergenes: [...new Set([...(p.allergenes || []), ...x.allergenes])], regime: '',
      updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxChinoisFrancaisAuChoix', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-11-30) : ses photos remplacent la première photo de 3 plateaux (fiche et page Plateaux repas). Une fois.
   - Soleil des îles : table antillaise (accras, salade aux crevettes, bananes plantain).
   - Jardin de Canton : seul le plateau du premier plan (nouilles, sauté, nems), détouré sur fond blanc.
   - Tradition française : plateau kraft (quiche, melon, fromage), détouré sur fond blanc. */
const PHOTOS_JL = [
  [ANTILLAIS.slug, '/site/c/plateaux-repas/soleil-des-iles-table.webp', 'Accras de morue, salade aux crevettes et bananes plantain sur une table antillaise'],
  ['plateau-repas-jardin-de-canton', '/site/c/plateaux-repas/jardin-de-canton-blanc.webp', 'Plateau repas chinois : nouilles sautées, poulet aux légumes, nems et salade'],
  ['plateau-repas-tradition-francaise', '/site/c/plateaux-repas/tradition-francaise-v3.webp', 'Plateau repas kraft : quiche, melon, salade, fromage et dessert'],
];
async function photosJeanLuc(store) {
  if (await store.get('_migr/plateauxPhotosJeanLuc')) return;
  for (const [slug, src, alt] of PHOTOS_JL) {
    const p = await store.get('produits/' + slug);
    if (p) await store.set('produits/' + slug, { ...p, photos: [{ src, alt }, ...(p.photos || []).slice(1)], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxPhotosJeanLuc', { at: new Date().toISOString() });
}

/* bandeau très large sur ordinateur : on cadre plus bas pour voir la boîte repas, pas seulement la fourchette. Une fois, si non réglé. */
async function bandeauCadre(store) {
  if (await store.get('_migr/plateauxRepasBandeauCadre')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r && !r.bandeauPosition && r.bandeauVideo === BANDEAU_V) await store.set('rubriques/' + SLUG, { ...r, bandeauPosition: 'center 72%' });
  await store.set('_migr/plateauxRepasBandeauCadre', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : grand titre « Les plateaux repas Magnolia Traiteur » (au lieu de « … Magnolia »). Titre tapé
   autrement au back-office gardé. Une fois. */
async function titreTraiteur(store) {
  if (await store.get('_migr/plateauxTitreTraiteur')) return;
  const r = await store.get('rubriques/' + SLUG);
  if (r && (!r.titrePage || /^Les plateaux repas(\s*[|\n]?\s*Magnolia)?$/.test(r.titrePage.trim()))) await store.set('rubriques/' + SLUG, { ...r, titrePage: RUBRIQUE.titrePage });
  await store.set('_migr/plateauxTitreTraiteur', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : « rajoute-moi spécialité népalaise avec une photo d'un plat népalais, on mettra le contenu après ».
   Plateau du monde (origine « népalais », drapeau du Népal) en attendant sa composition et son prix : champ `bientot` = carte et
   fiche « Bientôt disponible », pas de prix, pas de commande possible (refusée aussi par le serveur). Pour l'ouvrir : Back-office ›
   Catalogue › la fiche › décocher « Bientôt disponible », avec prix et composition. Photo : momos vapeur et sauce tomate épicée,
   Pexels 41076505 (Jahra Tasfia Reza, licence Pexels). Livrable le samedi comme tous les plateaux du monde. Une fois. */
const NEPALAIS_SLUG = 'plateau-repas-saveurs-de-katmandou';
const PHOTO_NEPALAIS = { src: '/site/c/plateaux-repas/nepalais/momos-vapeur.webp', alt: 'Momos népalais cuits à la vapeur, sauce tomate épicée, sur un plateau en osier' };
async function plateauNepalais(store) {
  if (await store.get('_migr/plateauNepalais')) return;
  if (!(await store.get('produits/' + NEPALAIS_SLUG))) {
    const f = fiche(['saveurs-de-katmandou', 'Saveurs de Katmandou', 0, '', [], [], '', false], 5);
    const extrait = 'Bientôt sur notre carte : un plateau aux saveurs du Népal, avec ses momos, ces raviolis vapeur servis avec une sauce tomate épicée.';
    await store.set('produits/' + NEPALAIS_SLUG, { ...f, id: NEPALAIS_SLUG, slug: NEPALAIS_SLUG, titre: 'Plateau Saveurs de Katmandou (népalais)', origine: 'népalais',
      rangement: 'plateaux-jour', moisPlateau: [], bientot: true, prixCents: null, coutCents: null, extrait, description: [extrait],
      sousPhoto: ['Un repas complet aux saveurs du Népal, en cours de préparation par notre chef.', '', 'Sa composition et son prix arrivent très bientôt. Une envie de momos d’ici là ? Appelez-nous, nous vous dirons quand il sera disponible.'],
      photos: [{ ...PHOTO_NEPALAIS }], photosOrigine: [], allergenes: [], allergenesAuto: false });
  }
  await store.set('_migr/plateauNepalais', { at: new Date().toISOString() });
}

/* Jean-Luc (2026-12-02) : le plateau népalais ouvre, à composer comme le plateau indien (même fournisseur) : une entrée, un plat
   et un dessert au choix, pris dans les Spécialités népalaises (desserts = les desserts indiens, aussi affichés côté népalais).
   Prix comme le plateau indien du même fournisseur : 24,90 € TTC, achat −40 % (règle des plateaux), modifiable au back-office.
   Boissons : celles du plateau indien (dont la Kingfisher). Plus « Bientôt disponible ». Seulement si la fiche attend encore
   son contenu (bientot, sans prix). Une fois. */
const NEPALAIS_CHOIX = {
  entree: ['Momos, raviolis vapeur', 'Chicken 65', 'Tamatar ko soupe'],
  plat: ['Daal bhaat tarkari (végétarien)', 'Bhutuwa, agneau et riz basmati', 'Chicken chilli et riz basmati', 'Chow chow au poulet'],
  dessert: ['Gulab jamun', 'Kheer, riz au lait indien', 'Halwa maison'],
};
/* Jean-Luc (2026-12-02) : sur le plateau népalais, la photo des momos au petit pot rouge passe à la fin de la galerie ;
   la photo du riz et des trois plats en premier (« ça donnera plus envie »). Une fois. */
async function plateauNepalaisPhotos(store) {
  if (await store.get('_migr/plateauNepalaisPhotos')) return;
  const p = await store.get('produits/' + NEPALAIS_SLUG);
  if (p && (p.photos || []).length > 1) {
    const momos = p.photos.filter(ph => /momos-vapeur/.test(ph.src || '')), autres = p.photos.filter(ph => !/momos-vapeur/.test(ph.src || ''));
    const i = autres.findIndex(ph => /thali-curries-naan/.test(ph.src || ''));
    if (i > 0) autres.unshift(...autres.splice(i, 1));
    await store.set('produits/' + NEPALAIS_SLUG, { ...p, photos: [...autres, ...momos], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauNepalaisPhotos', { at: new Date().toISOString() });
}
async function plateauNepalaisOuvert(store) {
  if (await store.get('_migr/plateauNepalaisOuvert')) return;
  const p = await store.get('produits/' + NEPALAIS_SLUG);
  if (p && p.bientot && p.prixCents == null) {
    const ind = await store.get('produits/' + INDIEN_SLUG);
    const boisson = (ind?.groupes || []).filter(g => g.id === 'boisson' || g.id === 'alcool');
    const lignesBoisson = (ind?.sousPhoto || []).filter(l => /^- \*\*Boissons? .*en supplément|abus d’alcool/.test(l));
    if (!lignesBoisson.length) lignesBoisson.push(LIGNE_BOISSON_SUP.replace(' ; bière chinoise Tsingtao 2 € TTC', ''));
    const extrait = 'À composer : entrée, plat et dessert au choix · Momos, chicken 65 ou soupe de tomates · Daal bhaat, bhutuwa, chicken chilli ou chow chow.';
    await store.set('produits/' + NEPALAIS_SLUG, { ...p, bientot: false, prixCents: 2490, coutCents: achat(2490), minCommandeCents: MIN_CMD, extrait, description: [extrait],
      sousPhoto: ['Un repas complet aux saveurs du Népal, composé à votre goût pour chaque plateau :', '',
        '**🔥 ' + MENTION_MICRO_ONDES + '.**', '',
        '- **Entrée au choix** : momos (raviolis népalais à la viande, cuits à la vapeur, sauce tomate relevée), chicken 65 (poulet mariné au gingembre et à l’ail, frit et relevé) ou tamatar ko soupe (soupe de tomates aux épices et à la coriandre)',
        '- **Plat au choix** : daal bhaat tarkari (lentilles, riz et légumes, végétarien), bhutuwa (agneau sauté à la népalaise, riz basmati), chicken chilli (poulet sauté aux oignons et poivrons, riz basmati) ou chow chow au poulet (nouilles sautées aux épices népalaises)',
        '- **Dessert au choix** : gulab jamun, kheer (riz au lait indien) ou halwa maison',
        ...lignesBoisson, '',
        LIVRE.replace(' et pain', ''), DELAI],
      photos: [{ src: '/site/c/plateaux-repas/himalaya-hd/thali-curries-naan.webp', alt: 'Currys, riz et légumes servis à la népalaise' },
        { src: '/site/c/chinois-menus/nouilles-legumes-sans-logo-20261106.webp.webp', alt: 'Chow chow, nouilles sautées aux épices' }, { ...PHOTO_NEPALAIS }],
      allergenes: ['Gluten', 'Lait', 'Fruits à coque', 'Moutarde'], allergenesAuto: false,
      ...(p.seoAuto && p.seoTitre === p.seoAuto.titre ? { seoTitre: null, seoDescription: null, seoAuto: null } : {}),
      groupes: [
        groupePlateau('entree', 'Votre entrée', 'entrée', 'Une entrée par plateau. Indiquez combien de chaque : pour 3 plateaux, par exemple 2 momos et 1 chicken 65.', NEPALAIS_CHOIX.entree),
        groupePlateau('plat', 'Votre plat', 'plat', 'Un plat par plateau. Indiquez combien de chaque.', NEPALAIS_CHOIX.plat),
        groupePlateau('dessert', 'Votre dessert', 'dessert', 'Un dessert par plateau. Indiquez combien de chaque.', NEPALAIS_CHOIX.dessert),
        ...boisson, GROUPE_SAC],
      updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauNepalaisOuvert', { at: new Date().toISOString() });
}

/* Nouveaux prix des plateaux repas (Jean-Luc, 2026-12-03) : plus aucun plateau sous 23,90 € TTC (le contenant coûte 4 €, la livraison
   est offerte à 8 km) ; les autres prennent 1 €, sans dépasser 29,90 € (prix moyen du marché, ~27 € HT). Prestige (45 €) et plateaux
   de fruits de mer inchangés. Prix d'achat inchangés. Avant/après gardés dans _migr/plateauxPrix2390. Une fois. */
const PRIX_PLANCHER = 2390, PRIX_PLAFOND = 2990;
const nouveauPrix = c => !(c > 0) || c >= 4500 ? c : c < PRIX_PLANCHER ? PRIX_PLANCHER : Math.min(c + 100, Math.max(c, PRIX_PLAFOND));
async function prixEchelle(store) {
  if (await store.get('_migr/plateauxPrix2390')) return [];
  const now = new Date().toISOString(), L = [];
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG || !/plateau/i.test(p.unite || '') || p.rangement === 'plateaux-mer') continue;
    if (id === 'plateau-repas-panier-de-bambou' || id === 'plateau-repas-pause-lotus') continue; /* créés au prix plancher après cette hausse (Jean-Luc, 2026-12-03) */
    const n = nouveauPrix(+p.prixCents);
    if (!n || n === p.prixCents) continue;
    L.push({ id, titre: p.titre, avant: p.prixCents, apres: n, coutCents: p.coutCents ?? null, statut: p.statut || 'visible' });
    await store.set('produits/' + id, { ...p, prixCents: n, updatedAt: now });
  }
  await store.set('_migr/plateauxPrix2390', { at: now, changes: L });
  return L;
}

/* Gamme resserrée à 8 plateaux (Jean-Luc, 2026-12-03) : plateau du jour, Prestige, Soleil des îles, Jardin de Canton,
   Palais de l'Himalaya, Bistrot du chef, Riviera, Jardin potager. Les autres sont MASQUÉS (pas supprimés, page → /plateaux-repas).
   Liste fixe : un plateau créé plus tard (ex. chinois vapeur) n'est pas touché ; plateau de fruits de mer inchangé. Une fois. */
const MASQUES_8 = ['escale-oceane', 'saveurs-de-beyrouth', 'fiesta-de-valence', 'fleur-de-kyoto', 'saveurs-de-katmandou', 'fjord', 'dolce-vita',
  'santorin', 'manhattan', 'bangkok', 'marrakech', 'byblos', 'seville', 'terroir', 'rive-gauche'].map(s => 'plateau-repas-' + s);
async function gamme8(store) {
  if (await store.get('_migr/plateauxGamme8')) return [];
  const now = new Date().toISOString(), L = [];
  for (const id of MASQUES_8) {
    const p = await store.get('produits/' + id);
    if (!p || p.statut === 'masque') continue;
    await store.set('produits/' + id, { ...p, statut: 'masque', redirigeVers: '/' + SLUG, avantGamme8: p.statut || 'visible', updatedAt: now });
    L.push(id);
  }
  await store.set('_migr/plateauxGamme8', { at: now, masques: L });
  return L;
}
/* remet en vente les plateaux masqués par gamme8 (pour les tests, ou si Jean-Luc change d'avis) */
async function annulerGamme8(store) {
  for (const id of MASQUES_8) {
    const p = await store.get('produits/' + id);
    if (!p || !p.avantGamme8) continue;
    const { avantGamme8, redirigeVers, ...q } = p; void redirigeVers;
    await store.set('produits/' + id, { ...q, statut: avantGamme8, updatedAt: new Date().toISOString() });
  }
}

/* Jean-Luc (2026-12-03) : le plateau antillais « à composer » (entrée, plat, dessert au choix) était trop compliqué. Il devient
   DEUX plateaux tout composés, sans aucun choix, au même prix (23,90 € TTC) : le client indique seulement combien de chaque.
   - Soleil des îles (nouvelle fiche, plateau-repas-soleil-accras) : 5 accras de morue, colombo de poulet et riz, gâteau.
   - Case créole (nouvelle fiche) : 2 boudins créoles, même colombo de poulet et riz, même gâteau. Le boudin seul sur ce plateau
     (« tout le monde n'aime pas le boudin »).
   L'ancien plateau à composer n'est PAS supprimé (Jean-Luc : « on s'en servira peut-être un jour ») : il est masqué (décoché),
   renommé « Soleil des îles à composer » au back-office, et son ancienne adresse mène au nouveau Soleil des îles.
   Pour le remettre : le recocher au back-office (ou annulerAntillaisDeux).
   Les groupes entrée / plat / dessert sont retirés ; boissons, pain en plus et caisse réfrigérée restent en supplément.
   Photos : les photos de Jean-Luc du Buffet antillais (accras ou boudin, colombo, gâteau à l'ananas). Fiches techniques
   (590 g et 570 g) depuis fiches-estimations.js, posées si personne n'a enregistré la fiche à la main. Une fois. */
const CASE_CREOLE_SLUG = 'plateau-repas-case-creole', SOLEIL_ACCRAS_SLUG = 'plateau-repas-soleil-accras';
const PH_ANT = {
  accras: { src: '/site/c/antilles-menus/accras-client-20261101.webp.webp', alt: 'Accras de morue croustillants' },
  boudin: { src: '/site/c/antilles-site/boudin-antillais-40g-1-20261101.webp.webp', alt: 'Boudins créoles' },
  colombo: { src: '/site/c/antilles-site/colombo-de-poulet-1-20261101.webp.webp', alt: 'Colombo de poulet et son riz' },
  gateau: { src: '/site/c/antilles-site/gateau-a-lananas-fait-maison-1-20261101.webp.webp', alt: 'Gâteau à l’ananas fait maison' },
};
const ANTILLAIS_DEUX = [
  { slug: SOLEIL_ACCRAS_SLUG, nom: 'Soleil des îles', ordre: -1, entree: '5 accras de morue croustillants (100 g)', court: '5 accras de morue', photo: 'accras',
    autre: 'Vous préférez le boudin ? Choisissez notre plateau Case créole : 2 boudins créoles, le même colombo et le même dessert.',
    allergenes: ['Gluten', 'Œufs', 'Poissons', 'Lait', 'Céleri', 'Moutarde'] },
  { slug: CASE_CREOLE_SLUG, nom: 'Case créole', ordre: -0.9, entree: '5 accras de morue croustillants (100 g)', court: '5 accras de morue', photo: 'accras', /* accras à la place des 2 boudins (Jean-Luc, 2026-12-08) */
    autre: '',
    allergenes: ['Gluten', 'Œufs', 'Poissons', 'Lait', 'Céleri', 'Moutarde'] },
];
const TEXTE_JOUR_AVANT = 'Le Soleil des îles, le Jardin de Canton';
const TEXTE_JOUR_APRES = 'Le Soleil des îles et la Case créole, nos deux plateaux antillais déjà composés ; le Jardin de Canton';
async function antillaisDeux(store) {
  if (await store.get('_migr/plateauxAntillaisDeux')) return [];
  const ref = await store.get('produits/' + ANTILLAIS.slug);
  if (!ref) { await store.set('_migr/plateauxAntillaisDeux', { at: new Date().toISOString(), faits: [] }); return []; }
  const now = new Date().toISOString(), FE = require('./fiches-estimations'), FT = require('./fiches-techniques'), faits = [];
  const sp = ref.sousPhoto || [];
  const chauffe = sp.find(l => l.includes(MENTION_MICRO_ONDES)) || `**🔥 ${MENTION_MICRO_ONDES}.**`;
  const boissons = sp.filter(l => /^- \*\*Boissons|abus d’alcool/.test(l));
  const fin = sp.filter(l => /^Livré dans|^À commander/.test(l));
  const groupes = (ref.groupes || []).filter(g => !['entree', 'plat', 'dessert'].includes(g.id));
  for (const d of ANTILLAIS_DEUX) {
    if (await store.get('produits/' + d.slug)) continue; /* déjà créée */
    const titre = `Plateau ${d.nom} (antillais)`;
    const extrait = `${d.court} · Colombo de poulet et son riz · Gâteau à l’ananas fait maison.`;
    const seoTitre = `${titre} | Magnolia Traiteur`;
    const seoDescription = `Plateau repas antillais fait maison : ${d.court}, colombo de poulet et son riz, gâteau à l’ananas. Livré au bureau en Essonne.`; /* ≤ 158 caractères */
    const base = { ...ref };
    delete base.photosOrigine; delete base.redirigeVers; delete base.avantAntillaisDeux;
    await store.set('produits/' + d.slug, {
      ...base, id: d.slug, slug: d.slug, titre, origine: 'antillais', temperature: 'chaud', rangement: 'plateaux-jour', ordre: d.ordre, statut: 'visible',
      prixCents: ref.prixCents, coutCents: ref.coutCents, extrait, description: [extrait],
      sousPhoto: ['Un repas complet aux couleurs des Antilles, déjà composé : il suffit d’indiquer le nombre de plateaux.', '', chauffe, '',
        `- **Entrée** : ${d.entree}`,
        '- **Plat, à réchauffer 2 minutes** : colombo de poulet mijoté aux épices créoles, et son riz (340 g)',
        '- **Pain** : petit pain individuel',
        '- **Dessert** : gâteau à l’ananas fait maison (100 g)',
        ...boissons, '', ...(d.autre ? [d.autre, ''] : []), ...fin],
      sousPhotoAuto: false, groupes,
      photos: [PH_ANT[d.photo], PH_ANT.colombo, PH_ANT.gateau].map(x => ({ ...x })),
      allergenes: d.allergenes, seoTitre, seoDescription, seoAuto: { titre: seoTitre, description: seoDescription },
      creeLe: now, updatedAt: now,
    });
    const f = await store.get('fichesTechniques/' + d.slug);
    if (!f || /^Estimation|^Claude/.test(f.majPar || '')) {
      await store.set('fichesTechniques/' + d.slug, { ...FT.nette(FE.ficheEstimee(d.slug)), id: d.slug, majLe: now, majPar: 'Estimation (moyennes Île-de-France)' });
    }
    faits.push(d.slug);
  }
  /* l'ancien plateau à composer : gardé, masqué, renommé ; son adresse mène au nouveau Soleil des îles */
  if (ref.statut !== 'masque') await store.set('produits/' + ref.slug, { ...ref, statut: 'masque', avantAntillaisDeux: ref.statut || 'visible',
    titre: 'Plateau Soleil des îles à composer (antillais)', redirigeVers: `/${SLUG}/${SOLEIL_ACCRAS_SLUG}`, updatedAt: now });
  const r = await store.get('rubriques/' + SLUG), t = r?.textesSections?.['plateaux-jour'];
  if (t && t.startsWith(TEXTE_JOUR_AVANT)) await store.set('rubriques/' + SLUG, { ...r, textesSections: { ...r.textesSections, 'plateaux-jour': TEXTE_JOUR_APRES + t.slice(TEXTE_JOUR_AVANT.length) } });
  await store.set('_migr/plateauxAntillaisDeux', { at: now, faits });
  return faits;
}
/* Jean-Luc (2026-12-03) : la vignette du Soleil des îles montrait un fondant au chocolat (photo ajoutée au back-office, alors
   que le dessert est un gâteau à l'ananas). On retire ce fondant et l'on met les accras en premier. Une fois. */
async function soleilPhotos(store) {
  if (await store.get('_migr/soleilAccrasPhotos')) return false;
  const p = await store.get('produits/' + SOLEIL_ACCRAS_SLUG);
  let fait = false;
  if (p) {
    const L = (p.photos || []).filter(x => x?.src && !/tempimagejr6rtp|fondant|chocolat/i.test(x.src + ' ' + (x.alt || '')));
    if (!L.some(x => x.src === PH_ANT.accras.src)) L.unshift({ ...PH_ANT.accras });
    L.sort((a, b) => (/accras/i.test(b.src + b.alt) ? 1 : 0) - (/accras/i.test(a.src + a.alt) ? 1 : 0));
    if (!L.some(x => x.src === PH_ANT.gateau.src)) L.push({ ...PH_ANT.gateau });
    if (JSON.stringify(L) !== JSON.stringify(p.photos)) { await store.set('produits/' + SOLEIL_ACCRAS_SLUG, { ...p, photos: L, updatedAt: new Date().toISOString() }); fait = true; }
  }
  await store.set('_migr/soleilAccrasPhotos', { at: new Date().toISOString(), fait });
  return fait;
}
/* remet en vente l'ancien plateau à composer (pour les tests, ou si Jean-Luc change d'avis) ; les deux nouveaux restent */
async function annulerAntillaisDeux(store) {
  const p = await store.get('produits/' + ANTILLAIS.slug);
  if (!p || !p.avantAntillaisDeux) return;
  const { avantAntillaisDeux, redirigeVers, ...q } = p; void redirigeVers;
  await store.set('produits/' + ANTILLAIS.slug, { ...q, statut: avantAntillaisDeux, titre: 'Plateau Soleil des îles (antillais)', updatedAt: new Date().toISOString() });
}

/* Minimum de commande des plateaux = 3 plateaux OU 100 € (Jean-Luc, 2026-12-03) : textes des fiches et de la rubrique. Une fois. */
const trois = t => typeof t !== 'string' || /3 plateaux ou/.test(t) ? t : t.replace(/dès 100 € de commande/g, 'dès 3 plateaux ou 100 € de commande').replace(/dès 100 €(?! de)/g, 'dès 3 plateaux ou 100 €');
async function minimum3Plateaux(store) {
  if (await store.get('_migr/plateauxMinimum3')) return;
  const now = new Date().toISOString();
  for (const { id, data: p } of await store.list('produits')) {
    if (p.rubrique !== SLUG || p.rangement === 'plateaux-mer') continue;
    const q = { ...p, sousPhoto: Array.isArray(p.sousPhoto) ? p.sousPhoto.map(trois) : trois(p.sousPhoto), extrait: trois(p.extrait), description: Array.isArray(p.description) ? p.description.map(trois) : p.description };
    if (JSON.stringify(q) !== JSON.stringify(p)) await store.set('produits/' + id, { ...q, updatedAt: now });
  }
  const r = await store.get('rubriques/' + SLUG);
  if (r) { const T = {}; for (const [k, v] of Object.entries(r.textesSections || {})) T[k] = trois(v);
    await store.set('rubriques/' + SLUG, { ...r, chapo: trois(r.chapo), textesSections: T }); }
  await store.set('_migr/plateauxMinimum3', { at: now });
}

/* Jean-Luc (2026-12-03) : coquille sur le plateau « Soleil des îles à composer » (masqué, gardé) : le choix « 2 samoussas », sans
   précision, est retiré des entrées (restent accras, samoussas au poulet, samoussas aux légumes, boudin) ; « Cuisse de poulet boucané
   et son riz » ajoutée aux plats au choix. Fiche produit, description et fiche technique (si elle n'a pas été saisie à la main). Une fois. */
const BOUCANE = 'Cuisse de poulet boucané et son riz';
const PHOTOS_CHOIX_ANT = {
  '4 accras de morue': '/site/c/antilles-menus/accras-client-20261101.webp.webp',
  '2 samoussas au poulet': '/site/c/antilles-site/samoussas-au-poulet-4-pieces-par-personne-1-20261101.webp.webp',
  '2 samoussas aux légumes': '/site/c/antilles-site/samoussas-legumes-4-pieces-par-personne-1-20261101.webp.webp',
  '1 boudin créole': '/site/c/antilles-site/boudin-antillais-40g-1-20261101.webp.webp',
  'Colombo de poulet et son riz': '/site/c/antilles-site/colombo-de-poulet-1-20261101.webp.webp',
  'Colombo de porc et son riz': '/site/c/antilles-site/colombo-de-porc-1-20261101.webp.webp',
  'Rougail saucisse et son riz': '/site/c/antilles-site/rougail-saucisses-de-la-reunion-entree-plat-pour-minimum-6-personnes-1-20261101.webp.webp',
  [BOUCANE]: '/site/c/antilles-menus/poulet-boucane.jpg.webp',
  'Salade de fruits exotiques': '/site/c/antilles-site/salade-de-fruits-exotiques-1-20261101.webp.webp',
  'Gâteau à l’ananas fait maison': '/site/c/antilles-site/gateau-a-lananas-fait-maison-1-20261101.webp.webp',
};
/* Jean-Luc (2026-12-03) : il manquait un plateau rougail saucisse parmi les plateaux antillais tout composés. Troisième plateau,
   même modèle et même prix que le Soleil des îles (copie de sa fiche) : 5 accras de morue, rougail saucisse et son riz, pain, gâteau
   à l'ananas. Fiche technique depuis fiches-estimations.js. Une fois. */
const MARCHE_CREOLE_SLUG = 'plateau-repas-marche-creole';
async function antillaisRougail(store) {
  if (await store.get('_migr/plateauAntillaisRougail')) return false;
  const ref = await store.get('produits/' + SOLEIL_ACCRAS_SLUG), now = new Date().toISOString();
  let fait = false;
  if (ref && !(await store.get('produits/' + MARCHE_CREOLE_SLUG))) {
    const titre = 'Plateau Marché créole (antillais)';
    const extrait = '5 accras de morue · Rougail saucisse et son riz · Gâteau à l’ananas fait maison.';
    const seoTitre = `${titre} | Magnolia Traiteur`;
    const seoDescription = 'Plateau repas antillais fait maison : 5 accras de morue, rougail saucisse et son riz, gâteau à l’ananas. Livré au bureau en Essonne.';
    const sousPhoto = (ref.sousPhoto || []).map(l => /^- \*\*Plat/.test(l) ? '- **Plat, à réchauffer 2 minutes** : rougail saucisse, saucisses fumées mijotées à la tomate et aux épices, et son riz (340 g)'
      : /^Vous préférez/.test(l) ? 'Vous préférez le colombo de poulet ? Choisissez notre plateau Soleil des îles (avec 5 accras) ou Case créole (avec 2 boudins créoles).' : l);
    await store.set('produits/' + MARCHE_CREOLE_SLUG, { ...ref, id: MARCHE_CREOLE_SLUG, slug: MARCHE_CREOLE_SLUG, titre, ordre: -0.8, statut: 'visible', extrait, description: [extrait], sousPhoto,
      photos: [PHOTOS_CHOIX_ANT['Rougail saucisse et son riz'], PHOTOS_CHOIX_ANT['4 accras de morue']].map((src, i) => ({ src, alt: ['Rougail saucisse et son riz', 'Accras de morue'][i] })), /* pas le gâteau entier : une seule part par plateau */
      seoTitre, seoDescription, seoAuto: { titre: seoTitre, description: seoDescription }, creeLe: now, updatedAt: now });
    if (!(await store.get('fichesTechniques/' + MARCHE_CREOLE_SLUG))) await store.set('fichesTechniques/' + MARCHE_CREOLE_SLUG, { ...require('./fiches-techniques').nette(require('./fiches-estimations').ficheEstimee(MARCHE_CREOLE_SLUG)), id: MARCHE_CREOLE_SLUG, majLe: now, majPar: 'Estimation (moyennes Île-de-France)' });
    fait = true;
  }
  const r = await store.get('rubriques/' + SLUG), t = r?.textesSections?.['plateaux-jour'];
  const A = 'Le Soleil des îles et la Case créole, nos deux plateaux antillais déjà composés';
  if (fait && t && t.includes(A)) await store.set('rubriques/' + SLUG, { ...r, textesSections: { ...r.textesSections, 'plateaux-jour': t.replace(A, 'Le Soleil des îles, la Case créole et le Marché créole, nos trois plateaux antillais déjà composés') } });
  await store.set('_migr/plateauAntillaisRougail', { at: now });
  return fait;
}
/* Jean-Luc (2026-12-03) : le gâteau à l'ananas ENTIER ne doit pas être montré sur les plateaux tout composés (une seule part par plateau) :
   photo retirée de la galerie de la Case créole (en attendant une photo d'une seule part). Une fois. */
const GATEAU_ENTIER = '/site/c/antilles-site/gateau-a-lananas-fait-maison-1-20261101.webp.webp';
async function sansGateauEntier(store) {
  if (await store.get('_migr/antillaisSansGateauEntier')) return [];
  const faits = [];
  for (const slug of [CASE_CREOLE_SLUG]) { /* demandé pour la Case créole ; le Soleil des îles garde sa photo (soleilPhotos) */
    const p = await store.get('produits/' + slug);
    if (!p || !(p.photos || []).some(x => (x?.src || x) === GATEAU_ENTIER) || p.photos.length < 2) continue;
    await store.set('produits/' + slug, { ...p, photos: p.photos.filter(x => (x?.src || x) !== GATEAU_ENTIER), updatedAt: new Date().toISOString() });
    faits.push(slug);
  }
  await store.set('_migr/antillaisSansGateauEntier', { at: new Date().toISOString(), faits });
  return faits;
}
/* Jean-Luc (2026-12-03) : sur la Case créole, une assiette avec seulement 2 boudins (ce que contient le plateau) au lieu de l'assiette
   pleine. Retouche de SA photo du Buffet antillais (mêmes boudins, même assiette, même piment), sans IA. Une fois. */
const PHOTO_2_BOUDINS = { src: '/site/c/plateaux-repas/case-creole-2-boudins.webp', alt: 'Deux boudins créoles sur une assiette' };
async function caseCreole2Boudins(store) {
  if (await store.get('_migr/caseCreole2Boudins')) return false;
  const p = await store.get('produits/' + CASE_CREOLE_SLUG);
  let fait = false;
  if (p) {
    const L = (p.photos || []).map(x => (x?.src || x) === PH_ANT.boudin.src ? { ...PHOTO_2_BOUDINS } : x);
    if (!L.some(x => x?.src === PHOTO_2_BOUDINS.src)) L.unshift({ ...PHOTO_2_BOUDINS });
    await store.set('produits/' + CASE_CREOLE_SLUG, { ...p, photos: L, updatedAt: new Date().toISOString() }); fait = true;
  }
  await store.set('_migr/caseCreole2Boudins', { at: new Date().toISOString() });
  return fait;
}
/* Jean-Luc (2026-12-03, 17 h 43) : la retouche « 2 boudins » est refusée (assiette trop grande, piment trop grand) et le gâteau
   entier était encore dans la galerie en ligne. Sur la Case créole : on retire toute photo de gâteau (repérée par son adresse ou
   sa légende, quelle que soit sa source) et la retouche ; le colombo passe en tête, en attendant ses photos (2 boudins sur une
   petite assiette avec de la salade, une part de gâteau). Une fois. */
async function caseCreolePhotos3(store) {
  if (await store.get('_migr/caseCreolePhotos3')) return [];
  const p = await store.get('produits/' + CASE_CREOLE_SLUG), retires = [];
  if (p) {
    const L = (p.photos || []).filter(x => {
      const t = `${x?.src || x || ''} ${x?.alt || ''}`;
      const non = /ananas|g[aâ]teau|case-creole-2-boudins/i.test(t);
      if (non) retires.push(x?.src || x);
      return !non;
    });
    if (!L.some(x => (x?.src || x) === PH_ANT.colombo.src)) L.unshift({ ...PH_ANT.colombo });
    L.sort((a, b) => ((b?.src || b) === PH_ANT.colombo.src) - ((a?.src || a) === PH_ANT.colombo.src));
    await store.set('produits/' + CASE_CREOLE_SLUG, { ...p, photos: L, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/caseCreolePhotos3', { at: new Date().toISOString(), retires });
  return retires;
}
async function antillaisAComposer2(store) {
  if (await store.get('_migr/antillaisAComposer2')) return false;
  const p = await store.get('produits/' + ANTILLAIS.slug), now = new Date().toISOString();
  if (p) {
    const groupes = (p.groupes || []).map(g => g.id === 'entree' ? { ...g, options: g.options.filter(o => o.label !== '2 samoussas') }
      : g.id === 'plat' && !g.options.some(o => o.label === BOUCANE) ? { ...g, options: [...g.options, { id: idOpt(BOUCANE), label: BOUCANE, supCents: 0 }] } : g)
      /* une photo à côté de chaque choix (photos du Buffet antillais), si le choix n'en a pas déjà une */
      .map(g => ['entree', 'plat', 'dessert'].includes(g.id) ? { ...g, options: g.options.map(o => !o.photos?.length && PHOTOS_CHOIX_ANT[o.label] ? { ...o, photos: [PHOTOS_CHOIX_ANT[o.label]] } : o) } : g);
    const sousPhoto = (p.sousPhoto || []).map(l => l.replace(/^(- \*\*Entrée au choix\*\* : .*?), 2 samoussas, /, '$1, ')
      .replace('colombo de poulet, colombo de porc ou rougail saucisse, servi avec son riz', 'colombo de poulet, colombo de porc, rougail saucisse ou cuisse de poulet boucané, servi avec son riz'));
    const ext = t => typeof t === 'string' ? t.replace('Colombo ou rougail', 'Colombo, rougail ou poulet boucané') : t;
    await store.set('produits/' + ANTILLAIS.slug, { ...p, groupes, sousPhoto, extrait: ext(p.extrait), description: (p.description || []).map(ext), updatedAt: now });
  }
  const f = await store.get('fichesTechniques/' + ANTILLAIS.slug);
  if (f && /^Estimation|^Claude/.test(f.majPar || '')) {
    const els = (f.elements || []).filter(e => !(/choix/i.test(e.titre || '') && e.nom === '2 samoussas'));
    if (!els.some(e => e.nom === BOUCANE)) {
      const i = els.map(e => /^Plat/i.test(e.titre || '')).lastIndexOf(true);
      const n = require('./fiches-estimations').ficheEstimee(ANTILLAIS.slug).elements.find(e => e.nom === BOUCANE);
      if (n) els.splice(i + 1, 0, n);
    }
    await store.set('fichesTechniques/' + ANTILLAIS.slug, { ...f, elements: els, majLe: now });
  }
  await store.set('_migr/antillaisAComposer2', { at: now });
  return !!p;
}

module.exports = { indienNepalaisSansPerte, SANS_PERTE, caseCreolePhotos3, caseCreole2Boudins, sansGateauEntier, antillaisRougail, MARCHE_CREOLE_SLUG, antillaisAComposer2, minimum3Plateaux, soleilPhotos, antillaisDeux, annulerAntillaisDeux, CASE_CREOLE_SLUG, SOLEIL_ACCRAS_SLUG, gamme8, annulerGamme8, MASQUES_8, prixEchelle, nouveauPrix, PHOTO_PAIN, vinsPlateaux, NEPALAIS_SLUG, HIMALAYA_GALERIE, ORIGINES, sansFaitMaison, DU_JOUR_SLUG, INDIEN_SLUG, LIBANAIS_SLUG, ESPAGNOL_SLUG, JAPONAIS_SLUG, MENTION_MICRO_ONDES, BISTROT_SLUG, FROIDS_SLUGS, PRESTIGE_SLUG, COMPOSES, SAC_SLUG, GROUPE_SAC, GROUPE_PAIN, matinHtml, GROUPES_ANTILLAIS, moisCle, moisLibelle, jourLibelle, horsDuMois, zoneHtml, BOISSONS, GROUPE_BOISSON, MIN_CMD, SLUG, PLATEAUX, RUBRIQUE, ANCIENS, ANTILLAIS, CHINOIS, achat, initPlateauxRepas };
