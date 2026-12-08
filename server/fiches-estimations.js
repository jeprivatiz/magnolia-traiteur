'use strict';
/* Fiches techniques des plateaux repas : grammages et prix d'achat ESTIMÉS (Jean-Luc, 2026-12-02 : « complète-les avec les prix
   moyens et les poids moyens pratiqués pour ces produits par les traiteurs en Île-de-France »).
   Grammages : portions habituelles d'un plateau repas de traiteur (entrée 120-150 g, plat 300-350 g, fromage 30 g, dessert 90-120 g).
   Prix : prix d'achat moyens HT chez les grossistes d'Île-de-France (Metro, Promocash, Transgourmet), fin 2026, au kilo, au litre
   ou à la pièce. Ce sont des ESTIMATIONS, signalées comme telles sur la fiche et le document : à vérifier avec les factures.
   Posées UNE fois (_migr/fichesEstimees1) sur les plateaux dont la fiche n'a encore aucun prix saisi ; une fiche déjà
   remplie à la main n'est jamais touchée. Format d'un ingrédient : [nom, quantité, unité, prix d'achat HT en € par kg / l / pièce]. */

const DATE = '2 décembre 2026';
const NOTE = `Grammages et prix d’achat estimés le ${DATE} d’après les moyennes pratiquées par les traiteurs et les grossistes d’Île-de-France (Metro, Promocash…) : à vérifier avec vos factures et vos pesées.`;
const TAUX = 22; /* € HT de l'heure : coût moyen chargé d'un commis de cuisine en Île-de-France */
const PAIN = ['Pain', 'Petit pain individuel', 50, [['Petit pain individuel précuit', 1, 'pièce', 0.22]]];
const BOISSON = ['Boisson (au choix)', 'Une boisson par plateau', null, [['Boisson (canette 33 cl ou bouteille 50 cl)', 1, 'pièce', 0.55]]];
const VINAIGRETTE = (ml = 10) => ['Vinaigrette maison', ml, 'ml', 4.5];
/* desserts indiens et népalais (mêmes recettes) */
const DESSERTS_INDE = [
  ['Dessert (au choix)', 'Gulab jamun', 80, [['Gulab jamun', 2, 'pièce', 0.3]]],
  ['Dessert (au choix)', 'Kheer, riz au lait indien', 150, [['Lait entier', 120, 'ml', 1.05], ['Riz basmati', 15, 'g', 2.4], ['Sucre', 15, 'g', 1.1], ['Cardamome, pistaches', 3, 'g', 28]]],
  ['Dessert (au choix)', 'Halwa maison', 100, [['Semoule fine', 30, 'g', 1.9], ['Ghee (beurre clarifié)', 15, 'g', 12], ['Sucre', 20, 'g', 1.1], ['Fruits secs (amandes, raisins)', 8, 'g', 14]]],
];

/* plat, pain et dessert communs aux deux plateaux antillais (Soleil des îles, Case créole) : 550-600 g en tout */
const ANTILLAIS_SUITE = [
  ['Plat, à réchauffer 2 min', 'Colombo de poulet et son riz', 340, [['Haut de cuisse de poulet désossé', 150, 'g', 7.5], ['Poudre à colombo', 3, 'g', 18], ['Oignons, ail, légumes', 40, 'g', 2], ['Riz long grain (cru)', 70, 'g', 1.6], ['Barquette passant au micro-ondes', 1, 'pièce', 0.18]]],
  PAIN,
  ['Dessert', 'Gâteau à l’ananas fait maison', 100, [['Farine', 25, 'g', 0.9], ['Sucre', 20, 'g', 1.1], ['Œuf', 1, 'pièce', 0.18], ['Beurre', 15, 'g', 8], ['Ananas', 40, 'g', 3]]],
];

const E = {
  'plateau-repas-du-jour': { mo: 10, temps: '10 min par plateau (plat réchauffé à part)', el: [
    ['Entrée', 'Quiche lorraine individuelle et sa salade de jeunes pousses', 155, [['Quiche lorraine individuelle 120 g', 1, 'pièce', 0.95], ['Jeunes pousses (mesclun)', 25, 'g', 9.5], VINAIGRETTE(10)]],
    ['Plat, à réchauffer 2 min', 'Suprême de volaille, sauce crème aux champignons, et son flan de légumes', 330, [['Suprême de volaille', 150, 'g', 9.9], ['Crème liquide 35 %', 40, 'ml', 4.2], ['Champignons de Paris', 40, 'g', 3.5], ['Flan de légumes 90 g', 1, 'pièce', 0.85]]],
    ['Fromage', 'Brie de Meaux', 30, [['Brie de Meaux AOP', 30, 'g', 13.5]]],
    PAIN,
    ['Dessert', 'Tarte fine aux pommes', 110, [['Tarte fine aux pommes individuelle 110 g', 1, 'pièce', 1.1]]],
    BOISSON] },

  'plateau-repas-prestige': { emb: 1.6, mo: 14, temps: '14 min par plateau', el: [
    ['Entrée (au choix)', 'Foie gras de canard, chutney de figues', 90, [['Foie gras de canard mi-cuit', 50, 'g', 48], ['Chutney de figues', 20, 'g', 12], ['Pain d’épices', 20, 'g', 6]]],
    ['Entrée (au choix)', 'Saumon fumé d’Écosse, crème à l’aneth et blinis', 110, [['Saumon fumé d’Écosse', 60, 'g', 32], ['Crème fraîche épaisse', 25, 'g', 4.5], ['Aneth frais', 2, 'g', 30], ['Blinis cocktail', 2, 'pièce', 0.12]]],
    ['Plat, viande ou poisson (au choix)', 'Viande : magret de canard rôti', 250, [['Magret de canard', 160, 'g', 16.5], ['Jeunes pousses et légumes croquants', 80, 'g', 4.5], ['Graines de sésame', 3, 'g', 8], ['Sauce au miel et soja', 15, 'ml', 6]]],
    ['Plat, viande ou poisson (au choix)', 'Poisson : filet de bar, sauce vierge', 260, [['Filet de bar', 140, 'g', 24], ['Tomates', 30, 'g', 3], ['Huile d’olive vierge extra', 15, 'ml', 7], ['Basilic frais', 2, 'g', 25], ['Légumes croquants', 80, 'g', 4.5]]],
    ['Fromage', 'Le trio affiné : comté 18 mois, brie de Meaux et chèvre', 75, [['Comté 18 mois', 25, 'g', 19], ['Brie de Meaux AOP', 25, 'g', 13.5], ['Bûche de chèvre', 25, 'g', 14]]],
    PAIN,
    ['Dessert', 'Tartelette du pâtissier aux fruits de saison', 90, [['Tartelette aux fruits 90 g', 1, 'pièce', 1.6]]],
    BOISSON] },

  /* ancien plateau antillais à composer : masqué le 2026-12-03, gardé (fiche technique inchangée) */
  'plateau-repas-soleil-des-iles': { mo: 9, temps: '9 min par plateau', el: [
    ['Entrée (au choix)', '4 accras de morue', 80, [['Accras de morue', 4, 'pièce', 0.18]]],
    ['Entrée (au choix)', '2 samoussas au poulet', 70, [['Samoussas au poulet', 2, 'pièce', 0.22]]],
    ['Entrée (au choix)', '2 samoussas aux légumes', 70, [['Samoussas aux légumes', 2, 'pièce', 0.2]]],
    ['Entrée (au choix)', '1 boudin créole', 80, [['Boudin créole', 1, 'pièce', 0.85]]],
    ['Plat (au choix)', 'Colombo de poulet et son riz', 340, [['Haut de cuisse de poulet désossé', 150, 'g', 7.5], ['Poudre à colombo', 3, 'g', 18], ['Oignons, ail, légumes', 40, 'g', 2], ['Riz long grain (cru)', 70, 'g', 1.6]]],
    ['Plat (au choix)', 'Colombo de porc et son riz', 340, [['Échine de porc', 150, 'g', 7.9], ['Poudre à colombo', 3, 'g', 18], ['Oignons, ail, légumes', 40, 'g', 2], ['Riz long grain (cru)', 70, 'g', 1.6]]],
    ['Plat (au choix)', 'Rougail saucisse et son riz', 340, [['Saucisse fumée', 150, 'g', 8.5], ['Tomates', 60, 'g', 2.5], ['Oignons, ail, piment', 20, 'g', 2], ['Riz long grain (cru)', 70, 'g', 1.6]]],
    ['Plat (au choix)', 'Cuisse de poulet boucané et son riz', 360, [['Cuisse de poulet entière', 220, 'g', 4.9], ['Marinade boucané (épices, citron vert, ail)', 10, 'g', 12], ['Riz long grain (cru)', 70, 'g', 1.6]]],
    PAIN,
    ['Dessert (au choix)', 'Fondant au chocolat', 90, [['Fondant au chocolat 90 g', 1, 'pièce', 0.85]]],
    ['Dessert (au choix)', 'Salade de fruits exotiques', 120, [['Fruits exotiques (mangue, ananas, papaye)', 120, 'g', 5.5]]],
    ['Dessert (au choix)', 'Gâteau à l’ananas fait maison', 100, [['Farine', 25, 'g', 0.9], ['Sucre', 20, 'g', 1.1], ['Œuf', 1, 'pièce', 0.18], ['Beurre', 15, 'g', 8], ['Ananas', 40, 'g', 3]]],
    BOISSON] },

  /* Jean-Luc (2026-12-03) : deux plateaux antillais tout composés, sans choix (accras OU boudin), au lieu d'un plateau à composer */
  'plateau-repas-soleil-accras': { mo: 8, temps: '8 min par plateau (plat en barquette à réchauffer)', el: [
    ['Entrée', '5 accras de morue', 100, [['Accras de morue', 5, 'pièce', 0.18]]],
    ...ANTILLAIS_SUITE] },

  'plateau-repas-marche-creole': { mo: 8, temps: '8 min par plateau (plat en barquette à réchauffer)', el: [
    ['Entrée', '5 accras de morue', 100, [['Accras de morue', 5, 'pièce', 0.18]]],
    ['Plat, à réchauffer 2 min', 'Rougail saucisse et son riz', 340, [['Saucisse fumée', 150, 'g', 8.5], ['Tomates', 60, 'g', 2.5], ['Oignons, ail, piment', 20, 'g', 2], ['Riz long grain (cru)', 70, 'g', 1.6], ['Barquette passant au micro-ondes', 1, 'pièce', 0.18]]],
    ANTILLAIS_SUITE[1], ANTILLAIS_SUITE[2]] },

  'plateau-repas-case-creole': { mo: 8, temps: '8 min par plateau (plat en barquette à réchauffer)', el: [
    ['Entrée', '5 accras de morue', 100, [['Accras de morue', 5, 'pièce', 0.18]]], /* 5 accras à la place des 2 boudins (Jean-Luc, 2026-12-08) */
    ...ANTILLAIS_SUITE] },

  'plateau-repas-jardin-de-canton': { mo: 9, temps: '9 min par plateau', el: [
    ['Entrée (au choix)', '3 nems aux légumes', 90, [['Nems aux légumes', 3, 'pièce', 0.22], ['Sauce nems', 20, 'ml', 4]]],
    ['Entrée (au choix)', '3 nems aux crevettes', 90, [['Nems aux crevettes', 3, 'pièce', 0.32], ['Sauce nems', 20, 'ml', 4]]],
    ['Entrée (au choix)', '3 raviolis aux légumes', 75, [['Raviolis vapeur aux légumes', 3, 'pièce', 0.25]]],
    ['Entrée (au choix)', '3 bouchées vapeur assorties', 75, [['Bouchées vapeur (crevette, porc, poulet)', 3, 'pièce', 0.3]]],
    ['Plat (au choix)', 'Porc aigre-doux', 250, [['Porc (échine)', 150, 'g', 7.9], ['Sauce aigre-douce', 50, 'ml', 4], ['Poivrons, ananas, oignons', 50, 'g', 3]]],
    ['Plat (au choix)', 'Poulet aux noix de cajou', 220, [['Filet de poulet', 150, 'g', 7.5], ['Noix de cajou', 20, 'g', 16], ['Légumes sautés', 50, 'g', 3]]],
    ['Plat (au choix)', 'Poulet au curry', 250, [['Filet de poulet', 150, 'g', 7.5], ['Lait de coco', 50, 'ml', 3.2], ['Curry en poudre', 3, 'g', 15], ['Légumes', 50, 'g', 3]]],
    ['Plat (au choix)', 'Poulet en beignet au citron', 220, [['Filet de poulet', 150, 'g', 7.5], ['Farine et fécule (pâte à beignet)', 30, 'g', 1.2], ['Sauce au citron', 40, 'ml', 4.5], ['Huile de friture', 15, 'ml', 2.2]]],
    ['Accompagnement (au choix)', 'Riz cantonais', 180, [['Riz long grain (cru)', 70, 'g', 1.6], ['Œuf', 0.5, 'pièce', 0.18], ['Jambon, petits pois', 30, 'g', 6]]],
    ['Accompagnement (au choix)', 'Nouilles sautées aux légumes', 180, [['Nouilles de blé', 80, 'g', 3.2], ['Légumes sautés', 60, 'g', 3], ['Sauce soja', 10, 'ml', 3.5]]],
    ['Dessert (au choix)', 'Litchis au sirop', 120, [['Litchis au sirop (égouttés)', 120, 'g', 5.5]]],
    ['Dessert (au choix)', '2 perles coco', 70, [['Perles de coco', 2, 'pièce', 0.3]]],
    ['Dessert (au choix)', '2 mochis', 70, [['Mochis', 2, 'pièce', 0.55]]],
    BOISSON] },

  'plateau-repas-bistrot-du-chef': { mo: 10, temps: '10 min par plateau (plat chaud en barquette)', el: [
    ['Entrée', 'Salade de lentilles vertes, vinaigrette à l’échalote', 150, [['Lentilles vertes (sèches)', 50, 'g', 3.2], ['Échalote', 10, 'g', 5], ['Carotte, persil', 20, 'g', 3], VINAIGRETTE(15)]],
    ['Plat chaud, à réchauffer', 'Suprême de volaille, sauce forestière, écrasé de pommes de terre', 360, [['Suprême de volaille', 150, 'g', 9.9], ['Champignons (forestière)', 40, 'g', 3.5], ['Crème liquide 35 %', 30, 'ml', 4.2], ['Pommes de terre', 180, 'g', 1.1], ['Beurre', 10, 'g', 8], ['Barquette passant au micro-ondes', 1, 'pièce', 0.18]]],
    ['Fromage', 'Brie', 30, [['Brie', 30, 'g', 9]]],
    PAIN,
    ['Dessert', 'Moelleux au chocolat', 90, [['Moelleux au chocolat 90 g', 1, 'pièce', 0.85]]],
    BOISSON] },

  'plateau-repas-riviera': { mo: 10, temps: '10 min par plateau', el: [
    ['Entrée', 'Taboulé aux herbes fraîches, menthe et citron', 140, [['Semoule moyenne', 35, 'g', 1.9], ['Tomates', 30, 'g', 2.5], ['Concombre', 25, 'g', 2], ['Persil plat et menthe', 8, 'g', 20], ['Citron', 0.25, 'pièce', 0.3], ['Huile d’olive', 8, 'ml', 7]]],
    ['Plat', 'Émincé de poulet rôti, salade croquante et sauce yaourt-citron', 260, [['Filet de poulet rôti', 130, 'g', 8.9], ['Salade croquante et crudités', 80, 'g', 4], ['Yaourt grec', 40, 'g', 3.5], ['Citron, herbes', 5, 'g', 10]]],
    ['Fromage', 'Tomme de brebis', 30, [['Tomme de brebis', 30, 'g', 18]]],
    PAIN,
    ['Dessert', 'Tiramisu maison', 100, [['Mascarpone', 40, 'g', 7.5], ['Biscuits à la cuillère', 15, 'g', 6], ['Café', 20, 'ml', 2], ['Sucre', 10, 'g', 1.1], ['Œuf', 0.5, 'pièce', 0.18], ['Cacao en poudre', 2, 'g', 12]]],
    BOISSON] },

  'plateau-repas-palais-de-jaipur': { mo: 9, temps: '9 min par plateau', el: [
    ['Entrée (au choix)', '2 samossas aux légumes', 80, [['Samossas aux légumes', 2, 'pièce', 0.35]]],
    ['Entrée (au choix)', 'Oignon bhaji', 100, [['Oignons', 80, 'g', 1.8], ['Farine de pois chiche', 30, 'g', 3], ['Épices', 2, 'g', 15], ['Huile de friture', 15, 'ml', 2.2]]],
    ['Entrée (au choix)', 'Pakoras de légumes', 100, [['Légumes (chou-fleur, pomme de terre, épinards)', 80, 'g', 3], ['Farine de pois chiche', 30, 'g', 3], ['Huile de friture', 15, 'ml', 2.2]]],
    ['Plat (au choix)', 'Poulet tikka massala', 250, [['Filet de poulet', 150, 'g', 7.5], ['Sauce tomate', 60, 'g', 2.2], ['Crème liquide', 30, 'ml', 4.2], ['Épices tikka massala', 4, 'g', 15]]],
    ['Plat (au choix)', 'Poulet korma, sauce douce', 250, [['Filet de poulet', 150, 'g', 7.5], ['Crème liquide', 30, 'ml', 4.2], ['Noix de cajou', 10, 'g', 16], ['Oignons', 40, 'g', 1.8], ['Épices korma', 4, 'g', 15]]],
    ['Accompagnement (au choix)', 'Riz au safran', 180, [['Riz basmati (cru)', 75, 'g', 2.4], ['Safran / curcuma', 0.5, 'g', 40]]],
    ['Accompagnement (au choix)', 'Cheese naan', 120, [['Cheese naan', 1, 'pièce', 0.75]]],
    ...DESSERTS_INDE,
    BOISSON] },

  'plateau-repas-escale-oceane': { mo: 10, temps: '10 min par plateau', el: [
    ['Entrée', 'Crevettes et avocat, sauce cocktail', 130, [['Crevettes décortiquées cuites', 60, 'g', 14], ['Avocat', 0.5, 'pièce', 0.75], ['Sauce cocktail', 20, 'ml', 5], ['Salade', 15, 'g', 9.5]]],
    ['Plat', 'Saumon mi-cuit, sauce aux herbes, salade de pommes grenailles', 330, [['Pavé de saumon', 140, 'g', 17], ['Fromage blanc et herbes (sauce)', 33, 'g', 4.5], ['Pommes de terre grenailles', 150, 'g', 2.2], VINAIGRETTE(10)]],
    ['Fromage', 'Comté', 30, [['Comté AOP', 30, 'g', 15]]],
    PAIN,
    ['Dessert', 'Tarte au citron', 100, [['Tarte au citron individuelle 100 g', 1, 'pièce', 1.1]]],
    BOISSON] },

  'plateau-repas-saveurs-de-beyrouth': { mo: 11, temps: '11 min par plateau', el: [
    ['Mezzés froids', 'Houmous et taboulé', 160, [['Houmous', 80, 'g', 6.5], ['Persil plat', 30, 'g', 8], ['Boulghour fin', 10, 'g', 2.2], ['Tomates', 30, 'g', 2.5], ['Citron, huile d’olive', 10, 'ml', 7]]],
    ['Mezzé chaud (au choix)', '2 falafels', 50, [['Falafels', 2, 'pièce', 0.15]]],
    ['Mezzé chaud (au choix)', '2 sambousseks à la viande', 60, [['Sambousseks à la viande', 2, 'pièce', 0.3]]],
    ['Mezzé chaud (au choix)', '2 fatayers aux épinards', 70, [['Fatayers aux épinards', 2, 'pièce', 0.28]]],
    ['Mezzé chaud (au choix)', '2 rikakats au fromage', 50, [['Rikakats au fromage', 2, 'pièce', 0.25]]],
    ['Plat (au choix)', 'Chich taouk, poulet mariné grillé', 175, [['Filet de poulet', 150, 'g', 7.5], ['Yaourt (marinade)', 20, 'g', 3.5], ['Ail, citron, épices', 5, 'g', 15]]],
    ['Plat (au choix)', 'Kefta de bœuf grillée aux épices', 170, [['Bœuf haché', 150, 'g', 9.5], ['Oignon, persil', 20, 'g', 4], ['Épices', 3, 'g', 15]]],
    ['Plat (au choix)', 'Moussaka libanaise, aubergines et pois chiches', 300, [['Aubergines', 180, 'g', 2.8], ['Pois chiches cuits', 50, 'g', 2.2], ['Sauce tomate', 60, 'g', 2.2], ['Huile d’olive', 15, 'ml', 7]]],
    ['Accompagnement (au choix)', 'Riz oriental aux vermicelles', 170, [['Riz long grain (cru)', 65, 'g', 1.6], ['Vermicelles', 10, 'g', 2.5], ['Beurre', 5, 'g', 8]]],
    ['Accompagnement (au choix)', 'Boulghour à la tomate', 170, [['Boulghour', 65, 'g', 2.2], ['Concentré de tomate', 15, 'g', 4], ['Oignon', 15, 'g', 1.8]]],
    ['Pain', 'Pain pita libanais', 60, [['Pain pita libanais', 1, 'pièce', 0.2]]],
    ['Dessert (au choix)', '2 baklawas aux pistaches', 50, [['Baklawas aux pistaches', 2, 'pièce', 0.45]]],
    ['Dessert (au choix)', 'Mouhalabié à la fleur d’oranger', 130, [['Lait entier', 120, 'ml', 1.05], ['Maïzena', 10, 'g', 3], ['Sucre', 15, 'g', 1.1], ['Eau de fleur d’oranger', 3, 'ml', 12], ['Pistaches concassées', 3, 'g', 30]]],
    BOISSON] },

  'plateau-repas-jardin-potager': { mo: 9, temps: '9 min par plateau', el: [
    ['Entrée', 'Tomates cerises et mozzarella, basilic', 135, [['Tomates cerises', 80, 'g', 5.5], ['Billes de mozzarella', 50, 'g', 8.5], ['Basilic frais', 2, 'g', 25], ['Huile d’olive', 5, 'ml', 7]]],
    ['Plat', 'Salade de penne au pesto, légumes grillés et copeaux de parmesan', 290, [['Penne (crues)', 60, 'g', 1.5], ['Pesto au basilic', 20, 'g', 11], ['Légumes grillés (courgette, poivron, aubergine)', 80, 'g', 4.5], ['Copeaux de parmesan', 10, 'g', 18]]],
    ['Fromage', 'Chèvre frais aux herbes', 40, [['Chèvre frais aux herbes', 40, 'g', 12]]],
    PAIN,
    ['Dessert', 'Salade de fruits frais', 130, [['Fruits frais de saison', 130, 'g', 4.5]]],
    BOISSON] },

  'plateau-repas-fiesta-de-valence': { mo: 10, temps: '10 min par plateau (paella réchauffée à part)', el: [
    ['Plat, à réchauffer 2 min', 'Paella royale (poulet, chorizo, gambas, moules et calamars, riz au safran)', 380, [['Riz rond (cru)', 80, 'g', 2.2], ['Haut de cuisse de poulet', 70, 'g', 7.5], ['Chorizo', 25, 'g', 11], ['Gambas', 2, 'pièce', 0.55], ['Moules décortiquées', 40, 'g', 6], ['Anneaux de calamars', 40, 'g', 8], ['Poivrons, petits pois, oignons', 40, 'g', 3], ['Safran, paprika, fumet', 2, 'g', 30]]],
    ['Empanadas (au choix)', '2 empanadas au bœuf', 120, [['Empanadas au bœuf', 2, 'pièce', 0.55]]],
    ['Empanadas (au choix)', '2 empanadas au poulet', 120, [['Empanadas au poulet', 2, 'pièce', 0.5]]],
    ['Empanadas (au choix)', '2 empanadas aux légumes', 120, [['Empanadas aux légumes', 2, 'pièce', 0.45]]],
    PAIN,
    ['Dessert', 'Part de tarte maison', 110, [['Part de tarte (fruits de saison)', 1, 'pièce', 1]]],
    BOISSON] },

  'plateau-repas-fleur-de-kyoto': { mo: 15, temps: '15 min par plateau (roulage des sushis compris)', el: [
    ['Entrée (au choix)', 'Soupe miso', 250, [['Pâte miso', 18, 'g', 9], ['Tofu', 15, 'g', 5], ['Algue wakamé', 1, 'g', 40], ['Ciboule', 3, 'g', 8]]],
    ['Entrée (au choix)', 'Salade de chou à la japonaise', 100, [['Chou blanc', 80, 'g', 1.5], ['Sauce sésame', 15, 'ml', 9], ['Graines de sésame', 2, 'g', 8]]],
    ['Plat', 'Assortiment de 18 pièces : 6 sushis saumon, 6 California rolls en assortiment et 6 makis en assortiment, avec wasabi, sauce soja salée et sauce soja sucrée', 340, [['Riz à sushi (cru)', 110, 'g', 2.8], ['Saumon frais qualité sushi', 70, 'g', 17], ['Avocat', 0.25, 'pièce', 0.75], ['Surimi', 15, 'g', 7], ['Concombre', 15, 'g', 2], ['Feuilles de nori', 1.5, 'pièce', 0.08], ['Vinaigre de riz assaisonné', 12, 'ml', 3.5], ['Gingembre mariné', 10, 'g', 8], ['Wasabi', 3, 'g', 30], ['Dosette de sauce soja salée', 1, 'pièce', 0.06], ['Dosette de sauce soja sucrée', 1, 'pièce', 0.07]]],
    ['Couverts (au choix)', 'Couverts (fourchette, couteau, cuillère)', null, [['Kit couverts', 1, 'pièce', 0.12]]],
    ['Couverts (au choix)', 'Baguettes', null, [['Baguettes en bambou', 1, 'pièce', 0.05]]],
    ['Dessert (au choix)', 'Gâteau au chocolat', 90, [['Part de gâteau au chocolat', 1, 'pièce', 0.85]]],
    ['Dessert (au choix)', 'Fondant au chocolat', 90, [['Fondant au chocolat 90 g', 1, 'pièce', 0.85]]],
    ['Dessert (au choix)', 'Cheesecake japonais', 90, [['Part de cheesecake japonais', 1, 'pièce', 1.2]]],
    BOISSON] },

  'plateau-repas-saveurs-de-katmandou': { mo: 10, temps: '10 min par plateau', el: [
    ['Entrée (au choix)', 'Momos, raviolis vapeur', 120, [['Momos (raviolis vapeur)', 6, 'pièce', 0.22], ['Sauce tomate épicée (achar)', 20, 'ml', 5]]],
    ['Entrée (au choix)', 'Chicken 65', 130, [['Filet de poulet', 120, 'g', 7.5], ['Farine, fécule et épices', 15, 'g', 4], ['Huile de friture', 15, 'ml', 2.2]]],
    ['Entrée (au choix)', 'Tamatar ko soupe', 250, [['Tomates', 200, 'g', 2.5], ['Oignon', 20, 'g', 1.8], ['Épices', 3, 'g', 15]]],
    ['Plat (au choix)', 'Daal bhaat tarkari (végétarien)', 330, [['Lentilles corail', 50, 'g', 2.8], ['Riz basmati (cru)', 70, 'g', 2.4], ['Légumes de saison (tarkari)', 120, 'g', 3], ['Épices', 4, 'g', 15]]],
    ['Plat (au choix)', 'Bhutuwa, agneau et riz basmati', 330, [['Épaule d’agneau désossée', 140, 'g', 14], ['Oignons, tomates', 50, 'g', 2.5], ['Riz basmati (cru)', 70, 'g', 2.4], ['Épices', 4, 'g', 15]]],
    ['Plat (au choix)', 'Chicken chilli et riz basmati', 330, [['Filet de poulet', 140, 'g', 7.5], ['Poivrons, oignons', 60, 'g', 3], ['Sauce chili', 20, 'ml', 5], ['Riz basmati (cru)', 70, 'g', 2.4]]],
    ['Plat (au choix)', 'Chow chow au poulet', 300, [['Nouilles de blé', 80, 'g', 3.2], ['Filet de poulet', 100, 'g', 7.5], ['Légumes sautés', 60, 'g', 3], ['Sauce soja', 10, 'ml', 3.5]]],
    ...DESSERTS_INDE,
    BOISSON] },

  'plateau-fruits-de-mer-pour-2': { emb: 3.5, mo: 20, temps: '20 min par plateau (ouverture des huîtres comprise)', el: [
    ['Huîtres', '12 huîtres de pleine mer (6 par personne)', 960, [['Huîtres creuses n° 3', 12, 'pièce', 0.6]]],
    ['Crevettes roses', '6 crevettes roses cuites', 120, [['Crevettes roses cuites', 120, 'g', 22]]],
    ['Crevettes grises', '150 g de crevettes grises cuites par personne', 300, [['Crevettes grises cuites', 300, 'g', 28]]],
    ['Bulots', '300 g de bulots cuits', 300, [['Bulots cuits', 300, 'g', 12], ['Mayonnaise', 40, 'g', 4.5]]],
    ['Tarama', 'Un pot de tarama au saumon (90 g)', 90, [['Tarama au saumon 90 g', 1, 'pièce', 1.9]]],
    ['Pain et beurre', 'Pain de seigle coupé en tranches et 2 mini-plaquettes de beurre salé', 140, [['Pain de seigle', 120, 'g', 5], ['Mini-plaquettes de beurre salé', 2, 'pièce', 0.15], ['Citron', 1, 'pièce', 0.3], ['Vinaigre à l’échalote', 30, 'ml', 4]]],
    BOISSON] },
};

/* une fiche estimée complète, prête à enregistrer (prix en centimes HT) */
function ficheEstimee(slug) {
  const x = E[slug]; if (!x) return null;
  return {
    elements: x.el.map(([titre, nom, grammes, ingr]) => ({ titre, nom, grammes, preparation: '', ingredients: ingr.map(([n, q, u, pr]) => ({ nom: n, qte: q, unite: u, prixCents: Math.round(pr * 100) })) })),
    emballageCents: require('./fiches-techniques').EMBALLAGE_PLATEAU, /* plateau 4 € + couverts 0,60 € HT (Jean-Luc, 2026-12-02) */ moMinutes: x.mo, tauxHoraireCents: TAUX * 100, tempsPrepa: x.temps || '', conservation: 'Entre 0 °C et +3 °C, du laboratoire jusqu’à la livraison.', assemblage: require('./fiches-techniques').preRemplir({}).assemblage,
    estimee: NOTE,
  };
}
const SLUGS = Object.keys(E);
/* une seule fois : les plateaux dont la fiche technique n'a encore aucun prix saisi reçoivent l'estimation */
async function appliquer(store, { nette } = require('./fiches-techniques')) {
  if (await store.get('_migr/fichesEstimees1')) return [];
  const faits = [];
  for (const slug of SLUGS) {
    if (!(await store.get('produits/' + slug))) continue;
    const avant = await store.get('fichesTechniques/' + slug);
    if (avant && (avant.elements || []).some(e => (e.ingredients || []).some(i => i.prixCents != null))) continue; /* déjà remplie à la main */
    await store.set('fichesTechniques/' + slug, { ...nette(ficheEstimee(slug)), id: slug, majLe: new Date().toISOString(), majPar: 'Estimation (moyennes Île-de-France)' });
    faits.push(slug);
  }
  await store.set('_migr/fichesEstimees1', { at: new Date().toISOString(), faits });
  return faits;
}
/* Jean-Luc (2026-12-02) : « on a oublié sur le prix de revient de chaque plateau le prix du plateau, 4 € HT, et des couverts, 0,60 € HT ».
   L'emballage de TOUTES les fiches techniques de plateaux passe à 4,60 € HT (il REMPLACE l'ancien chiffre, sans le doubler).
   Les 10 plateaux froids du 2026-12-02 : leur prix d'achat (matière + emballage) est recalculé s'il n'a pas été changé à la main. Une fois. */
async function emballagePlateau(store) {
  if (await store.get('_migr/fichesEmballage460')) return [];
  const FT = require('./fiches-techniques'), M = require('./plateaux-froids-monde');
  const faits = [];
  for (const { id, data: p } of await store.list('produits')) {
    if (!FT.estPlateau(p)) continue;
    const f = await store.get('fichesTechniques/' + id);
    if (f && f.emballageCents !== FT.EMBALLAGE_PLATEAU) { await store.set('fichesTechniques/' + id, { ...f, emballageCents: FT.EMBALLAGE_PLATEAU }); faits.push(id); }
    const d = M.PLATEAUX.find(x => x.slug === id);
    if (d && p.coutCents === Math.round(M.coutHt(d, 150) * 1.1)) await store.set('produits/' + id, { ...p, coutCents: Math.round(M.coutHt(d) * 1.1), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/fichesEmballage460', { at: new Date().toISOString(), faits });
  return faits;
}
/* Jean-Luc (2026-12-08) : avec les bols kraft, « le tout nous revient à 2,10 € au niveau des couverts, des plateaux, du sac »
   (au lieu de 4,60 € HT). Toutes les fiches techniques de plateaux à 4,60 € passent à 2,10 € HT, SAUF le plateau de fruits de mer
   (plateau polyester + glace, emballage à part). Les prix d'achat qui comptaient l'ancien emballage baissent de 2,50 € HT
   (2,75 € TTC) : ceux calculés « matière + emballage » et les plateaux indien / népalais (PR « sans perte »). Un prix d'achat
   tapé à la main autrement n'est pas touché. Prix de vente inchangés. Avant/après gardés dans le drapeau. Une fois. */
const SANS_EMBALLAGE_KRAFT = ['plateau-fruits-de-mer-pour-2'];
async function emballageBolsKraft(store) {
  if (await store.get('_migr/fichesEmballage210')) return [];
  const FT = require('./fiches-techniques');
  const ecart = FT.EMBALLAGE_ANCIEN - FT.EMBALLAGE_PLATEAU, faits = [], now = new Date().toISOString();
  const sansPerte = { 'plateau-repas-palais-de-jaipur': 3141, 'plateau-repas-saveurs-de-katmandou': 3439 };
  for (const { id, data: p } of await store.list('produits')) {
    if (!FT.estPlateau(p) || SANS_EMBALLAGE_KRAFT.includes(id)) continue;
    const f = await store.get('fichesTechniques/' + id), ligne = { id, coutAvant: p.coutCents ?? null };
    if (f && f.emballageCents === FT.EMBALLAGE_ANCIEN) {
      await store.set('fichesTechniques/' + id, { ...f, emballageCents: FT.EMBALLAGE_PLATEAU, majLe: now });
      ligne.fiche = true;
      const tva = +(p.tva ?? 10) || 10, k = 1 + tva / 100, matiere = FT.calculs(f, p).matiere;
      if (p.coutCents != null && Math.abs(p.coutCents - Math.round((matiere + FT.EMBALLAGE_ANCIEN) * k)) <= 1)
        ligne.coutApres = Math.round((matiere + FT.EMBALLAGE_PLATEAU) * k);
    }
    if (ligne.coutApres == null && sansPerte[id] === p.coutCents) ligne.coutApres = p.coutCents - Math.round(ecart * 1.1);
    if (ligne.coutApres != null) await store.set('produits/' + id, { ...p, coutCents: ligne.coutApres, updatedAt: now });
    if (ligne.fiche || ligne.coutApres != null) faits.push(ligne);
  }
  await store.set('_migr/fichesEmballage210', { at: now, faits });
  return faits;
}
module.exports = { emballagePlateau, emballageBolsKraft, ficheEstimee, appliquer, SLUGS, NOTE, TAUX };
