'use strict';
/* Menus manquants (Jean-Luc, 2026-12-10, PDF « Menus manquants à trier ») : « Le PDF des menus à charger sur notre site.
   Tu remplaceras le menu vegan 14 pièces par le menu vegan 15 pièces […] Donc tu effaces le 14 pièces. »
   - Prix de vente TTC et prix d'achat repris du PDF. Le prix d'achat est compris HT (comme le champ « Prix d'achat HT » du
     back-office : stocké TTC, TVA 10 %). Cocktail avec 2 animations : prix d'achat absent du PDF → laissé vide.
   - Minimums : 10 personnes (règle des formules), sauf « Cocktail 18 pièces halal » : 30 personnes (écrit dans le PDF).
   - Notes internes du PDF jamais publiées (nom de la cuisinière, « à vérifier », « menu source »…).
   - Déjà au catalogue, complétés plutôt que doublés :
       « Buffet traiteur végétarien » = fiche « Buffet végétarien » (prix 27,90 €, min 10, composition du PDF ; le thon de la
         salade niçoise et le poulet du cake ne vont pas dans un buffet végétarien : salade grecque et cake aux trois fromages
         gardés à leur place, signalé à Jean-Luc) ;
       « Grand Buffet Végétarien » = fiche « Grand cocktail dînatoire végétarien » (même composition) : prix 25,90 €, min 10,
         renommée « Grand buffet végétarien » (adresse gardée) ;
       « Cocktail Traiteur Magnolia » = « Cocktail Signature Magnolia » (créé le 2026-12-09) : rien changé.
     Ces deux fiches ne sont complétées que si elles sont encore sans prix (un prix posé au back-office n'est jamais écrasé).
   - Cocktail végane 14 pièces supprimé (pierre tombale comme au back-office), son adresse redirige (301) vers le 15 pièces.
   - Photos : vraies photos déjà sur le site (médias de Jean-Luc, partenaires, Pexels déjà retenues), sans texte ni logo.
   - Ordre : du moins cher au plus cher, automatique (aucun `ordres` posé, voir magnolia-ordre-prix).
   Une seule fois (_migr/menusPdf1). Ensuite tout se change au back-office. */

const AL = require('./allergenes');
const SEO = require('./seo');

const CB = 'cocktails-buffets';
const VEG = 'traiteur-vegetarien-vegan';
const ANCIEN_VEGAN = 'cocktail-vegane-14-pieces';
const VEGAN = 'cocktail-vegane-15-pieces';
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const px = (id, w = 1600) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;

/* photos (toutes déjà présentes sur le site) */
const PH = {
  canapes: { src: '/site/c/cocktail7-photos/canapes-buffet-lac.webp', alt: 'Canapés de réception sur un buffet en plein air, au bord d’un lac' } /* photo de Jean-Luc (2026-12-14), à la place de Pexels 36933442 qui « fait trop IA » */,
  canapesVerrines: { src: '/site/c/brochure/canapes-verrines.webp', alt: 'Canapés et verrines de cocktail sur un buffet' },
  miniBrochettes: { src: '/site/c/brochure/mini-brochettes-plateau.webp', alt: 'Mini-brochettes servies sur ardoise' },
  tomateMozza: { src: '/site/c/brochure/brochettes-tomate-mozzarella.webp', alt: 'Brochettes tomate confite et mozzarella sur un buffet' },
  miniClubs: { src: '/site/c/coffrets/mini-clubs-buffet-olives-vertes.webp', alt: 'Mini-clubs sandwichs et olives vertes' },
  miniClubsCouleurs: { src: '/site/c/cocktail7-photos/mini-clubs.webp.webp', alt: 'Mini-clubs sandwichs aux pains de couleur' },
  wraps: { src: '/site/c/coffrets/plateau-mini-wraps.webp', alt: 'Mini-wraps garnis sur planche en bois' },
  burgers: { src: '/site/c/page19-burger-poster.jpg.webp', alt: 'Mini-burgers de cocktail' },
  arancini: { src: '/site/c/italien-buffets/arancini.webp', alt: 'Arancini dorés' },
  sucre: { src: '/site/c/cocktail7-photos/assortiment-sucre.webp.webp', alt: 'Assortiment de petits fours sucrés : éclairs, tartelettes, opéras' },
  mignardises: { src: '/site/c/bandeaux-lp/animations-sucrees-mignardises.webp', alt: 'Mignardises sucrées sur présentoir de buffet' },
  macarons: { src: '/site/c/douceurs/pyramide-macarons-2.webp', alt: 'Pyramide de macarons' },
  risotto: { src: '/site/c/italien-buffets/risotto-champignons.webp', alt: 'Risotto aux champignons servi chaud' },
  taboule: { src: '/site/c/brochure/salade-taboule.webp', alt: 'Taboulé frais aux herbes' },
  buffetClient: { src: '/site/c/cocktail10-client-20261104.jpg.webp', alt: 'Invités autour d’un buffet cocktail Magnolia' },
  foieGras: { src: '/site/c/three-bars/foie-hero-clean.webp.webp', alt: 'Bar à foie gras : foie gras tranché devant les invités' },
  saumon: { src: '/site/c/three-bars/saumon-hero-clean.webp.webp', alt: 'Bar à saumon : saumon fumé tranché à la minute' },
  huitres: { src: '/site/c/three-bars/huitres-hero-sans-logo-20261106.webp.webp', alt: 'Huîtres ouvertes devant les invités' },
  crepes: { src: '/site/c/crepes-20261101.webp.webp', alt: 'Crêpes préparées sur place' },
  gaufres: { src: '/site/c/gaufres-20261101.webp.webp', alt: 'Stand de gaufres et garnitures' },
  sushis: { src: '/site/c/japon-buffet-sushi.webp', alt: 'Sushis servis sur un buffet' },
  crudites: { src: '/site/c/coffrets/coffret-crudites-fond-blanc-2.webp', alt: 'Coffret de crudités croquantes' },
  fruits: { src: '/site/c/coffrets/coffret-fruits-frais-fond-blanc-2.webp', alt: 'Coffret de fruits frais de saison' },
  verrinesRouges: { src: '/site/c/italien-buffets/verrine-mascarpone.webp', alt: 'Verrines sucrées aux fruits rouges' },
  miniBurgersVeg: { src: px(17369181), alt: 'Mini-burgers végétaux aux pains colorés' },
  falafels: { src: '/site/c/libanais-falafels.webp.webp', alt: 'Falafels de pois chiches et leur sauce' },
  houmous: { src: '/site/c/libanais-houmous.webp.webp', alt: 'Houmous maison' },
  legumes: { src: '/site/c/italien-buffets/legumes-grilles.webp', alt: 'Légumes grillés' },
};

const REGLES = { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null };
const S = (titre, items) => ({ titre, note: null, apres: null, paragraphes: [], items });
const opt = (id, label, supCents = 0) => ({ id, label, supCents, coutCents: null });

/* ---------- les nouvelles fiches ---------- */
const MENUS = [
  {
    slug: VEGAN, rub: VEG, titre: 'Cocktail végane (15 pièces)', prix: 3289, achatHT: 2000, regime: 'vegan', halal: true,
    extrait: '15 pièces par personne, 100 % végétales : bowls, verrines, falafels, mini-burger vegan et douceurs aux fruits. Sans viande, sans poisson, sans lait ni œufs.',
    sections: [
      S('Salé', ['Bowl de quinoa et céréales cuisinés aux petits légumes', 'Bowl de ratatouille provençale', 'Coffret de crudités croquantes et sa sauce légère', 'Verrine de guacamole et tartare de tomates fraîches', 'Verrine de houmous à la grenade', 'Verrine de caviar d’aubergine et petits légumes', 'Gaspacho de tomates fraîches au basilic', 'Falafels de pois chiches aux épices douces', 'Mini-burger vegan']),
      S('Sucré', ['Coffret gourmand de fruits frais de saison', 'Assortiment de verrines de compotées de fraise, pomme et pêche', 'Délice végétal aux fruits rouges et à la noix de coco']),
    ],
    compris: ['**Salé** : bowls de quinoa et de ratatouille, crudités croquantes, verrines (guacamole-tomates, houmous à la grenade, caviar d’aubergine), gaspacho au basilic, falafels et mini-burger vegan.', '**Sucré** : fruits frais de saison, verrines de compotées (fraise, pomme, pêche) et délice végétal fruits rouges-coco.'],
    plus: '- **100 % végétal** : idéal pour vos invités véganes, végétariens ou qui évitent le lait et les œufs.',
    allergenes: ['Gluten', 'Soja', 'Céleri', 'Moutarde', 'Sésame'],
    photos: [PH.miniBurgersVeg, PH.falafels, PH.crudites, PH.houmous, PH.legumes, PH.fruits],
  },
  {
    slug: 'cocktail-14-pieces', rub: CB, titre: 'Cocktail 14 pièces', prix: 1990, achatHT: 1100,
    extrait: '14 pièces par personne : 11 pièces salées (canapés, mini-pièces froides et chaudes) et 3 pièces sucrées.',
    sections: [
      S('Canapés', ['Saveurs gourmets : foie de canard-framboise-amande, fromage ail et fines herbes-crevette, comté-pastrami, Saint-Jacques-tomate-pesto, involtini-tomate, chèvre-ananas, sardine-tomate, saumon-citron', 'Saveurs végétariennes : burger coriandre-yuzu-pois gourmand-teriyaki-sésame, sandwich aux légumes, cake oignons-mascarpone-noix-cranberries, financier tomate-ricotta-mozzarella, blini aux poivrons, cake épinards-mascarpone-soja']),
      S('Mini-pièces froides', ['Bagels : saumon-pavot, légumes marinés, pastrami, chèvre-tomate-pesto ou poulet-moutarde', 'Mini-clubs : saumon-aneth, comté-beurre aux noix ou tomate-pesto', 'Wraps : chèvre-légumes, saumon, poulet-poivrons ou pastrami', 'Brochette tomate confite-mozzarella']),
      S('Pièces chaudes', ['Black burger bœuf Charolais halal, cheddar, pain noir-sésame', 'Mini-croque champignons et truffe noire', 'Arancini risotto tomate, cœur mozzarella']),
      S('Sucré (3 pièces)', ['Macarons, petits fours Envie Sucrée, Élégance et chocolat, ou mini-cœurs fondants au chocolat']),
    ],
    compris: ['**11 pièces salées** : canapés saveurs gourmets et végétariennes, bagels, mini-clubs, wraps, brochette tomate-mozzarella, et des pièces chaudes (black burger bœuf Charolais halal, mini-croque truffe, arancini).', '**3 pièces sucrées** : macarons, petits fours ou mini-cœurs fondants au chocolat.'],
    photos: [PH.canapes, PH.miniClubs, PH.burgers, PH.arancini, PH.sucre],
  },
  {
    slug: 'cocktail-premium-15-pieces', rub: CB, titre: 'Cocktail Premium 15 pièces', prix: 2490, achatHT: 1450,
    extrait: '15 pièces par personne : 12 pièces salées (canapés saveurs d’évasion et végétariens, mini-pièces froides et chaudes) et 3 pièces sucrées.',
    sections: [
      S('Canapés', ['Saveurs d’évasion : saumon-tzatziki-concombre-pavot, coppa-basilic-cake aux olives, chèvre-figue-pain aux noix, foie gras-chutney mangue-abricot-brioche, tomate mi-séchée-fromage-cake tomate, saumon-œufs de truite-soja-pain polaire, fromage curry-crevette, thon-piquillos, courgette-fromage de brebis', 'Assortiment végétarien : burger coriandre-yuzu, sandwich aux légumes, cake aux oignons, financier tomate, blini aux poivrons, cake aux épinards']),
      S('Mini-pièces froides', ['Bagels : saumon-pavot, légumes marinés, pastrami-poivrons, chèvre-tomate-pesto ou poulet-moutarde', 'Wraps : chèvre-légumes, saumon, poulet-poivrons ou pastrami', 'Brochette tomate confite-mozzarella']),
      S('Mini-pièces chaudes', ['Pita poulet-légumes-mayonnaise aillée', 'Croque-monsieur crème de champignons et truffe noire', 'Black burger bœuf Charolais, cheddar, pain noir-sésame']),
      S('Sucré (3 pièces)', ['Douceurs pâtissières, Élégance et chocolat, mini-cœurs fondants au chocolat']),
    ],
    compris: ['**12 pièces salées** : canapés saveurs d’évasion et végétariens, bagels, wraps, brochette tomate-mozzarella, et des mini-pièces chaudes (pita poulet, croque truffe, black burger bœuf Charolais).', '**3 pièces sucrées** : douceurs pâtissières, Élégance et chocolat, mini-cœurs fondants.'],
    photos: [PH.canapesVerrines, PH.wraps, PH.miniClubsCouleurs, PH.tomateMozza, PH.sucre],
  },
  {
    slug: 'cocktail-18-pieces-halal', rub: CB, titre: 'Cocktail 18 pièces halal', prix: 2790, achatHT: 1800, min: 30, halal: true,
    extrait: '18 pièces par personne, viandes halal : 14 pièces salées (wraps, sandwichs, mini-brioches, brochettes, bagels) et 4 pièces sucrées.',
    sections: [
      S('Trio de wraps', ['Poulet frit, tomate, salade, sauce cheese, oignon frit', 'Thon, crudités, poivron rôti, mayonnaise', 'Saumon fumé, concombre, tomate, salade, mayonnaise']),
      S('Sandwichs', ['Burger poulet-crudités', 'Suédois canard-figue', 'Grec poulet-crudités-curry', 'Grec thon-crudités']),
      S('Mini-brioches', ['Poulet aux épices et crudités', 'Poulet-crudités', 'Thon-crudités-citron confit', 'Cottage et fines herbes-tomate confite', 'Poulet-curry', 'Canard-pavot']),
      S('Brochettes et bagels', ['Brochette poulet tandoori, sauce pimentée', 'Brochette tomate confite-mozzarella', 'Bagel saumon fumé-cottage-tomate confite', 'Bagel pastrami de bœuf fumé-cornichon-moutarde']),
      S('Sucré (4 pièces)', ['Assortiment de macarons et douceurs pâtissières']),
    ],
    compris: ['**14 pièces salées** : trio de wraps, sandwichs (burger poulet, suédois canard-figue, grecs), mini-brioches garnies, brochettes poulet tandoori et tomate-mozzarella, bagels saumon et pastrami.', '**4 pièces sucrées** : macarons et douceurs pâtissières.'],
    plus: '- **Viandes halal**.',
    photos: [PH.wraps, PH.burgers, PH.miniClubs, PH.tomateMozza, PH.macarons],
  },
  {
    slug: 'cocktail-22-pieces-halal', rub: CB, titre: 'Cocktail 22 pièces halal', prix: 2990, achatHT: 1490, halal: true,
    extrait: '22 pièces par personne, viandes halal : 16 pièces salées (canapés végétariens, mini-bagels, mini-clubs, pièces chaudes) et 6 pièces sucrées.',
    sections: [
      S('Canapés et pièces froides', ['Canapés végétariens : burger coriandre-yuzu-pois gourmand-teriyaki-sésame, sandwich aux légumes, cake oignons-mascarpone-framboise-noix-cranberries, financier tomate-ricotta-mozzarella, blini aux poivrons, cake épinards-mascarpone-soja', 'Macaron salé saumon-aneth', 'Mini-bagels légumes marinés ou saumon fumé', 'Mini-clubs saumon-aneth, comté-beurre aux noix ou tomate-pesto', 'Brochette tomate confite-mozzarella']),
      S('Pièces chaudes', ['Mini black burger bœuf Charolais, cheddar, pain noir-sésame', 'Arancini tomate-mozzarella', 'Mini-lasagne aux légumes', 'Brochette de poulet panée', 'Mini-pita poulet et légumes, sauce grecque à l’ail']),
      S('Sucré (6 pièces)', ['Macarons, douceurs pâtissières, Élégance et chocolat, mini-cœurs fondants au chocolat']),
    ],
    compris: ['**16 pièces salées** : canapés végétariens, macaron salé saumon-aneth, mini-bagels, mini-clubs, brochette tomate-mozzarella, et des pièces chaudes (mini black burger, arancini, mini-lasagne, brochette de poulet panée, mini-pita poulet).', '**6 pièces sucrées** : macarons, douceurs pâtissières et mini-cœurs fondants.'],
    plus: '- **Viandes halal**.',
    photos: [PH.buffetClient, PH.burgers, PH.arancini, PH.miniClubsCouleurs, PH.mignardises],
  },
  {
    slug: 'cocktail-sans-gluten', rub: CB, titre: 'Cocktail sans gluten', prix: 3690, achatHT: 1800,
    extrait: '22 pièces par personne, sans gluten : 16 pièces salées (guacamole et tortillas de maïs, brochettes, macarons salés, sushis, salades) et 6 pièces sucrées.',
    sections: [
      S('Salé (16 pièces)', ['Guacamole et tortillas de maïs', 'Mini-brochettes de poulet', 'Brochettes figue-comté-tomate, olive Kalamon-mozzarella pistache-tomate jaune, Serrano-chèvre-cranberries-pistache-ananas, tomate-mozzarella', 'Macarons salés basilic-tomate ou chèvre-piment d’Espelette', 'Coffret de crudités', 'Assortiment de sushis', 'Salade pommes de terre-thon', 'Salade coleslaw']),
      S('Sucré (6 pièces)', ['Coffret de fruits frais', 'Verrines caramel, chocolat, panna cotta framboise et citron meringué']),
    ],
    compris: ['**16 pièces salées** : guacamole et tortillas de maïs, mini-brochettes de poulet, brochettes figue-comté, olive-mozzarella, Serrano-chèvre et tomate-mozzarella, macarons salés, crudités, sushis, salades pommes de terre-thon et coleslaw.', '**6 pièces sucrées** : fruits frais et verrines (caramel, chocolat, panna cotta framboise, citron meringué).'],
    plus: '- **Sans gluten** : pour vos invités intolérants ou qui l’évitent.',
    allergenes: ['Crustacés', 'Œufs', 'Poissons', 'Soja', 'Lait', 'Fruits à coque', 'Moutarde', 'Sésame', 'Sulfites'],
    photos: [PH.tomateMozza, PH.sushis, PH.crudites, PH.verrinesRouges, PH.fruits],
  },
  {
    slug: 'cocktail-gourmand', rub: CB, titre: 'Cocktail Gourmand', prix: 3690, achatHT: 1700,
    extrait: '6 pièces salées, 2 verrines, 1 cassolette chaude, 2 parts de tarte, 2 salades et 6 pièces sucrées par personne, à composer selon vos goûts.',
    sections: [
      S('Canapés et mini-pièces (6 par personne)', ['Canapés réception gourmands, saveurs d’évasion et végétariennes', 'Mini-wraps chèvre-légumes du soleil, saumon-ciboulette, poulet-poivrons ou pastrami-moutarde', 'Brochette tomate confite-mozzarella']),
      S('2 verrines salées au choix', ['Foie gras-figue', 'Saumon-tzatziki', 'Chèvre-miel', 'Ricotta-légumes marinés']),
      S('1 cassolette chaude au choix', ['Risotto aux cèpes', 'Ratatouille', 'Bœuf bourguignon et riz', 'Risotto Saint-Jacques-crevettes (+ 1 € par personne)', 'Poêlée champignons-asperges', 'Autres choix de saison possibles']),
      S('2 parts au choix : tartes, quiches et croustillant', ['Tarte aux légumes', 'Quiche jambon-lardons', 'Quiche saumon-épinards', 'Tarte quatre fromages', 'Croustillant de homard']),
      S('2 salades au choix', ['Taboulé au poulet rôti', 'Mini penne, tomates, mozzarella et basilic', 'Niçoise au thon', 'Piémontaise', 'Pommes de terre au thon', 'Tagliatelles aux deux saumons']),
      S('Sucré (6 pièces)', ['Macarons, petits fours Envie Sucrée, Mirliton, Art et Déco, verrines caramel, chocolat, panna cotta framboise ou citron meringué']),
    ],
    groupes: [
      { id: 'verrines', titre: 'Vos 2 verrines salées', radio: false, liste: false, max: 2, exact: true, facultatif: false, aide: 'Deux verrines par personne.', options: [opt('foie-gras-figue', 'Foie gras-figue'), opt('saumon-tzatziki', 'Saumon-tzatziki'), opt('chevre-miel', 'Chèvre-miel'), opt('ricotta-legumes', 'Ricotta-légumes marinés')] },
      { id: 'cassolette', titre: 'Votre cassolette chaude', radio: true, liste: true, max: 1, exact: true, facultatif: false, aide: 'Une cassolette par personne, servie chaude. Risotto Saint-Jacques-crevettes : + 1 € par personne.', options: [opt('risotto-cepes', 'Risotto aux cèpes'), opt('ratatouille', 'Ratatouille'), opt('bourguignon-riz', 'Bœuf bourguignon et riz'), opt('risotto-saint-jacques', 'Risotto Saint-Jacques-crevettes', 100), opt('poelee-champignons-asperges', 'Poêlée champignons-asperges')] },
      { id: 'tartes', titre: 'Vos 2 parts de tarte, quiche ou croustillant', radio: false, liste: false, max: 2, exact: true, facultatif: false, aide: 'Deux parts par personne.', options: [opt('tarte-legumes', 'Tarte aux légumes'), opt('quiche-lorraine', 'Quiche jambon-lardons'), opt('quiche-saumon', 'Quiche saumon-épinards'), opt('tarte-4-fromages', 'Tarte quatre fromages'), opt('croustillant-homard', 'Croustillant de homard')] },
      { id: 'salades', titre: 'Vos 2 salades', radio: false, liste: false, max: 2, exact: true, facultatif: false, aide: 'Deux salades au choix.', options: [opt('taboule-poulet', 'Taboulé au poulet rôti'), opt('penne-mozza', 'Mini penne, tomates, mozzarella et basilic'), opt('nicoise', 'Niçoise au thon'), opt('piemontaise', 'Piémontaise'), opt('pdt-thon', 'Pommes de terre au thon'), opt('tagliatelles-saumons', 'Tagliatelles aux deux saumons')] },
    ],
    compris: ['**6 canapés et mini-pièces** : canapés réception gourmands, d’évasion et végétariens, mini-wraps, brochette tomate-mozzarella.', '**2 verrines salées**, **1 cassolette chaude**, **2 parts de tarte ou quiche** et **2 salades**, au choix.', '**6 pièces sucrées** : macarons, petits fours et verrines.'],
    photos: [PH.risotto, PH.canapesVerrines, PH.wraps, PH.taboule, PH.sucre],
  },
  {
    slug: 'cocktail-fete-de-fin-d-annee-magnolia', rub: CB, titre: 'Cocktail Fête de fin d’année Magnolia', prix: 3790, achatHT: 1900,
    extrait: '22 pièces par personne pour vos fêtes de fin d’année : 16 pièces salées (bagels briochés, macarons au foie gras, mini-brochettes, pièces signatures à la truffe) et 6 pièces sucrées.',
    sections: [
      S('Bagels briochés', ['Saumon fumé-fromage frais ciboulette', 'Pastrami-fromage frais persillé', 'Chèvre-tomate-pesto', 'Poulet rôti-moutarde au moût de raisin']),
      S('Macarons salés', ['Saumon et crème d’aneth', 'Foie gras et fleur de sel de Guérande']),
      S('Assortiment végétarien', ['Burger coriandre-yuzu-pois gourmand-teriyaki-sésame', 'Sandwich aux légumes, pain de mie vert', 'Cake oignons-mascarpone-framboise-noix-cranberries', 'Financier tomate-ricotta-mozzarella', 'Blini aux poivrons', 'Cake épinards-mascarpone-soja-pois gourmand']),
      S('Mini-brochettes et pièces signatures', ['Figue-comté-tomate', 'Olive Kalamon-mozzarella pistache-tomate jaune', 'Serrano-chèvre-cranberries-pistache-ananas', 'Tomate confite-mozzarella', 'Trésor cube foie gras', 'Krokini al Tartufo, croque champignons et truffe noire (végétarien)']),
      S('Sucré (6 pièces)', ['Macarons, petits fours Élégance et chocolat, mini-Tropézienne, verrines caramel, chocolat, panna cotta framboise ou citron meringué, bûches selon les arrivages']),
    ],
    compris: ['**16 pièces salées** : bagels briochés, macarons salés saumon-aneth et foie gras, assortiment végétarien, mini-brochettes, trésor cube foie gras et croque à la truffe noire.', '**6 pièces sucrées** : macarons, petits fours, mini-Tropézienne, verrines et bûches selon les arrivages.'],
    photos: [PH.canapesVerrines, PH.miniBrochettes, PH.tomateMozza, PH.macarons, PH.mignardises],
  },
  {
    slug: 'cocktail-magnolia-avec-2-animations', rub: CB, titre: 'Cocktail Magnolia avec 2 animations', prix: 3990, achatHT: null,
    extrait: '12 pièces salées et 3 pièces sucrées par personne, avec une animation salée et une animation sucrée au choix, préparées devant vos invités.',
    sections: [
      S('12 pièces salées', ['Canapés réception gourmands, saveurs d’évasion et végétariennes', 'Mini-clubs, bagels, wraps, brochettes tomate-mozzarella', 'Verrines foie gras-figue, saumon-tzatziki, chèvre-miel ou ricotta-légumes']),
      S('1 animation salée au choix', ['Bar à foie gras', 'Bar à saumon', 'Saint-Jacques préparées sur place', 'Gambas à la plancha', 'Bar à burrata', 'Autres animations selon vos envies et la saison']),
      S('3 pièces sucrées', ['Macarons, petits fours Envie Sucrée, Mirliton, Élégance et chocolat, verrines caramel, chocolat, panna cotta framboise ou citron meringué']),
      S('1 animation sucrée au choix', ['Crêpes', 'Gaufres', 'Brioche perdue', 'Fontaine à chocolat', 'Autres animations selon vos envies et la saison']),
    ],
    groupes: [
      { id: 'animation-salee', titre: 'Votre animation salée', radio: true, liste: true, max: 1, exact: true, facultatif: false, aide: 'Préparée devant vos invités. D’autres animations sont possibles selon vos envies et la saison : dites-le-nous.', options: [opt('bar-foie-gras', 'Bar à foie gras'), opt('bar-saumon', 'Bar à saumon'), opt('saint-jacques', 'Saint-Jacques préparées sur place'), opt('gambas-plancha', 'Gambas à la plancha'), opt('bar-burrata', 'Bar à burrata')] },
      { id: 'animation-sucree', titre: 'Votre animation sucrée', radio: true, liste: true, max: 1, exact: true, facultatif: false, aide: 'Préparée devant vos invités.', options: [opt('crepes', 'Crêpes'), opt('gaufres', 'Gaufres'), opt('brioche-perdue', 'Brioche perdue'), opt('fontaine-chocolat', 'Fontaine à chocolat')] },
    ],
    compris: ['**12 pièces salées** : canapés, mini-clubs, bagels, wraps, brochettes et verrines.', '**1 animation salée au choix** : bar à foie gras, bar à saumon, Saint-Jacques, gambas à la plancha ou bar à burrata.', '**3 pièces sucrées** et **1 animation sucrée au choix** : crêpes, gaufres, brioche perdue ou fontaine à chocolat.'],
    photos: [PH.foieGras, PH.crepes, PH.canapesVerrines, PH.saumon, PH.gaufres],
  },
  {
    slug: 'cocktail-premium-22-pieces-avec-animation', rub: CB, titre: 'Cocktail Premium 22 pièces avec animation', prix: 5900, achatHT: 3000,
    extrait: '22 pièces par personne (16 salées et 6 sucrées) et une animation salée au choix : bar à saumon, bar à huîtres ou bar à foie gras.',
    sections: [
      S('1 animation salée au choix', ['Bar à saumon', 'Bar à huîtres', 'Bar à foie gras']),
      S('Pièces salées froides', ['Canapés saveurs d’évasion et végétariens', 'Macarons salés saumon-crème d’aneth ou foie gras-fleur de sel', 'Mini-bagels pavot-saumon, légumes marinés, pastrami-poivrons, chèvre-tomate-pesto ou poulet-moutarde', 'Bouchée foie gras sur pain d’épices et confit d’oignons']),
      S('Pièces salées chaudes', ['Mini-pita poulet', 'Mini-croque champignons et truffe noire', 'Mini black burger bœuf Charolais, cheddar, pain noir-sésame']),
      S('Sucré (6 pièces)', ['Macarons, douceurs pâtissières, Élégance et chocolat, mini-cœurs fondants au chocolat']),
    ],
    groupes: [
      { id: 'animation-salee', titre: 'Votre animation salée', radio: true, liste: true, max: 1, exact: true, facultatif: false, aide: 'Préparée devant vos invités.', options: [opt('bar-saumon', 'Bar à saumon'), opt('bar-huitres', 'Bar à huîtres'), opt('bar-foie-gras', 'Bar à foie gras')] },
    ],
    compris: ['**1 animation salée au choix** : bar à saumon, bar à huîtres ou bar à foie gras.', '**16 pièces salées** : canapés d’évasion et végétariens, macarons salés, mini-bagels, bouchée foie gras-pain d’épices, et des pièces chaudes (mini-pita poulet, croque truffe, mini black burger).', '**6 pièces sucrées** : macarons, douceurs pâtissières et mini-cœurs fondants.'],
    photos: [PH.saumon, PH.huitres, PH.foieGras, PH.miniBrochettes, PH.macarons],
  },
];

function fiche(m, now) {
  const min = m.min || 10;
  const f = {
    id: m.slug, slug: m.slug, rubrique: m.rub, autresRubriques: [],
    ...(m.rub === VEG ? { rangement: 'veg-formules', rangements: { [VEG]: 'veg-formules' } } : {}),
    titre: m.titre, prixCents: m.prix, coutCents: m.achatHT ? Math.round(m.achatHT * 1.1) : null, prixTexte: null, prixAffiche: null,
    unite: 'personne', min, minimumTexte: `Minimum : ${min} personnes`,
    extrait: m.extrait, description: [m.extrait],
    sections: m.sections.map(s => ({ ...s, items: [...s.items] })),
    groupes: (m.groupes || []).map(g => ({ ...g, options: g.options.map(o => ({ ...o })) })),
    variantes: [], details: [],
    sousPhoto: [m.extrait, '', '**CE QUI EST COMPRIS (PAR PERSONNE)**', ...m.compris.map(x => '- ' + x), '', '**INFOS CLÉS**',
      `- **Tarif** : ${eur(m.prix)} TTC par personne, ${min} personnes minimum.`, ...(m.plus ? [m.plus] : []), '- **Personnel et livraison** : en supplément.'],
    sousPhotoAuto: false,
    photos: m.photos.map(p => ({ ...p })), creditPhotos: null, video: null,
    regles: { ...REGLES }, statut: 'visible', maison: true, tva: 10,
    regime: m.regime || '', ...(m.halal ? { halal: true } : {}), aCompleter: false,
    creeLe: now, createdAt: now, updatedAt: now,
  };
  /* titre et description Google automatiques (conformes, l'IA peut les réécrire ensuite) */
  SEO.remplirProduit(f, { extraitsCommuns: new Set() });
  if (m.allergenes) { f.allergenes = [...m.allergenes]; f.allergenesAuto = false; }
  else { f.allergenes = AL.allergenesProbables(f); f.allergenesAuto = true; }
  return f;
}

/* ---------- fiches existantes complétées (seulement si encore sans prix) ---------- */
const BUFFET_VEG = {
  slug: 'buffet-vegetarien', prix: 2790, achatHT: 1500, min: 10,
  extrait: 'Salades, cakes, tartes, brochettes, plateau de fromages et 5 pièces sucrées par personne : un buffet végétarien copieux.',
  sections: [
    S('Salades', ['Mini penne, tomates fraîches, cerises et mi-séchées, sauce tomate au basilic', 'Salade grecque : concombre, tomates, olives Kalamata, feta, boulgour, oignons', 'Taboulé oriental à la menthe : semoule, poivrons, tomates, menthe, oignons, persil']),
    S('Cakes', ['Chèvre-courgette', 'Cake aux trois fromages']),
    S('Tartes et brochettes', ['Tarte aux trois fromages', 'Tarte aux poivrons', 'Brochettes tomate confite et billes de mozzarella']),
    S('Fromages', ['Comté 12 mois AOP, brie de Meaux affiné aux trois quarts et mimolette jeune française (3 kg)', 'Assortiment de pains et 3 kg de raisins']),
    S('Desserts (5 pièces sucrées par personne)', ['Assortiment de macarons, douceurs pâtissières et petits fours']),
  ],
};
const GRAND_VEG = { slug: 'grand-cocktail-dinatoire-vegetarien-sale-et-sucre', titre: 'Grand buffet végétarien', prix: 2590, achatHT: 1600, min: 10 };

function completerBuffetVeg(p, now) {
  const b = BUFFET_VEG;
  const sousPhoto = [b.extrait, '', '**CE QUI EST COMPRIS**',
    '- **Salades** : mini penne à la tomate et au basilic, salade grecque, taboulé oriental à la menthe.',
    '- **Cakes, tartes et brochettes** : chèvre-courgette, trois fromages, tarte aux poivrons, brochettes tomate confite-mozzarella.',
    '- **Fromages** : comté 12 mois AOP, brie de Meaux et mimolette, pains et raisins.',
    '- **Desserts** : 5 pièces sucrées par personne (macarons, douceurs pâtissières, petits fours).',
    '', '**INFOS CLÉS**', `- **Tarif** : ${eur(b.prix)} TTC par personne, ${b.min} personnes minimum.`, '- **Personnel et livraison** : en supplément.'];
  return { ...p, prixCents: b.prix, coutCents: Math.round(b.achatHT * 1.1), prixTexte: null, prixAffiche: null, min: b.min, minimumTexte: `Minimum : ${b.min} personnes`,
    extrait: b.extrait, description: [b.extrait], sections: b.sections.map(s => ({ ...s, items: [...s.items] })), sousPhoto, sousPhotoAuto: false, aCompleter: false, updatedAt: now };
}
function completerGrandVeg(p, now) {
  const g = GRAND_VEG;
  const sp = Array.isArray(p.sousPhoto) ? p.sousPhoto.filter(l => !/\*\*Tarif\*\*/.test(l)) : null;
  return { ...p, titre: g.titre, prixCents: g.prix, coutCents: Math.round(g.achatHT * 1.1), prixTexte: null, prixAffiche: null, min: g.min, minimumTexte: `Minimum : ${g.min} personnes`,
    ...(sp ? { sousPhoto: sp } : {}), aCompleter: false, updatedAt: now };
}

/* supprimer(id) : suppression comme au back-office (pierre tombale), fournie par server/index.js */
async function menusPdf(store, supprimer) {
  if (await store.get('_migr/menusPdf1')) return false;
  const now = new Date().toISOString();
  const bilan = { crees: [], completes: [], gardes: [], supprime: false };
  for (const m of MENUS) {
    const avant = await store.get('produits/' + m.slug);
    if (avant && avant.prixCents > 0) { bilan.gardes.push(m.slug); continue; }
    const f = fiche(m, now);
    if (avant) Object.assign(f, { creeLe: avant.creeLe || avant.createdAt || now, createdAt: avant.createdAt || now, photos: [...f.photos, ...(avant.photos || []).filter(x => x?.src && !f.photos.some(y => y.src === x.src))] });
    await store.set('produits/' + m.slug, f);
    bilan.crees.push(m.slug);
  }
  for (const [slug, fn] of [[BUFFET_VEG.slug, completerBuffetVeg], [GRAND_VEG.slug, completerGrandVeg]]) {
    const p = await store.get('produits/' + slug);
    if (!p) continue;
    if (p.prixCents > 0) { bilan.gardes.push(slug); continue; }
    await store.set('produits/' + slug, fn(p, now));
    bilan.completes.push(slug);
  }
  if (await store.get('produits/' + ANCIEN_VEGAN)) { await supprimer(ANCIEN_VEGAN); bilan.supprime = true; }
  await store.set('_migr/menusPdf1', { at: now, ...bilan });
  return true;
}

module.exports = { MENUS, BUFFET_VEG, GRAND_VEG, ANCIEN_VEGAN, VEGAN, fiche, completerBuffetVeg, completerGrandVeg, menusPdf };
