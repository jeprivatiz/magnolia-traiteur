'use strict';
/* Deux plateaux repas végétariens FROIDS de plus, à côté du Jardin potager (Jean-Luc, 2026-12-08) : « 2 plateaux supplémentaires
   en complément du plateau Jardin potager, végétariens, froids, tarif entre 19 et 23 €, tu gardes les marges (50 %) ».
   - Composés (pas de choix), entrée / plat / fromage ou dessert / pain, 550 à 600 g, en bols kraft (règle du 2026-12-07).
   - Noms et compositions choisis par Claude ; prix 21,90 € et 22,90 € TTC.
   - Prix d'achat = (matière + emballage 2,10 € HT de la fiche) × 1,1, comme les autres végétariens (server/plateaux-vegetariens.js).
   - Photo provisoire : notre bol kraft de salade, en attendant les photos Gemini de Jean-Luc (prompts dans
     /mnt/project-files/plateaux-repas/textes-gemini-photos-bols-kraft.md).
   Créés une fois (_migr/plateauxVegeFroids2) ; une fiche déjà présente n'est jamais réécrite. */
const V = require('./plateaux-vegetariens');

const PHOTO = '/site/c/plateaux-repas/bols-kraft/bol-kraft-salade.webp';
const PLATEAUX = [
  { slug: 'plateau-repas-mykonos', nom: 'Plateau Mykonos', origine: 'grec', prix: 2190, regime: 'vegetarien', temperature: 'froid', ordre: 3.1,
    accroche: 'Un déjeuner frais et ensoleillé des îles grecques, 100 % végétarien :',
    allergenes: ['Gluten', 'Lait', 'Fruits à coque', 'Sésame'],
    photos: [[PHOTO, 'Salade végétarienne dans un bol kraft']],
    elements: [
      ['Entrée', 'Tzatziki maison, crudités à croquer et houmous', 140,
        [['Yaourt grec', 45, 'g', 350], ['Concombre', 35, 'g', 200], ['Ail, aneth et menthe', 2, 'g', 1500], ['Houmous', 30, 'g', 700], ['Bâtonnets de carotte et de poivron', 28, 'g', 300]],
        'Tzatziki : yaourt, concombre râpé égoutté, ail, aneth, menthe. Houmous et crudités à côté, dans le même bol kraft.'],
      ['Plat', 'Salade d’orzo à la grecque : tomates, concombre, poivron, olives de Kalamata, oignon rouge, feta et 3 falafels', 290,
        [['Orzo (poids sec)', 50, 'g', 220], ['Tomates cerises', 45, 'g', 500], ['Concombre', 30, 'g', 200], ['Poivron', 25, 'g', 300], ['Olives de Kalamata', 15, 'g', 900], ['Oignon rouge', 8, 'g', 150], ['Feta AOP', 40, 'g', 1100], ['Falafels', 3, 'pièce', 18], ['Huile d’olive et origan', 10, 'ml', 900]],
        'Cuire l’orzo, refroidir. Mélanger aux légumes en dés et aux olives, huile d’olive et origan. Feta en dés et falafels (réchauffés au four le matin, refroidis) dessus.'],
      ['Dessert', 'Yaourt grec au miel et aux noix', 120,
        [['Yaourt grec', 100, 'g', 350], ['Miel', 12, 'g', 800], ['Cerneaux de noix', 8, 'g', 1200]],
        'Yaourt en pot fermé, miel et noix concassées dessus.'],
      ['Pain', 'Pain pita', 50, [['Pain pita', 1, 'pièce', 30]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-montmartre', nom: 'Plateau Montmartre', origine: 'français', prix: 2290, regime: 'vegetarien', temperature: 'froid', ordre: 3.2,
    accroche: 'Un plateau de bistrot parisien, gourmand et sans viande :',
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Moutarde', 'Fruits à coque'],
    photos: [[PHOTO, 'Salade végétarienne dans un bol kraft']],
    elements: [
      ['Entrée', 'Œufs mimosa et carottes râpées au citron', 120,
        [['Œuf', 1, 'pièce', 18], ['Mayonnaise', 12, 'g', 500], ['Carottes râpées', 60, 'g', 250], ['Jus de citron, huile et persil', 8, 'ml', 600]],
        'Œuf dur coupé en deux, jaune écrasé à la mayonnaise ; carottes râpées assaisonnées à côté.'],
      ['Plat', 'Salade de quinoa, patate douce rôtie, pois chiches, avocat, chèvre frais et graines de courge, sauce yaourt-citron', 290,
        [['Quinoa (poids sec)', 45, 'g', 450], ['Patate douce', 70, 'g', 250], ['Pois chiches cuits', 50, 'g', 250], ['Avocat', 35, 'g', 700], ['Chèvre frais', 30, 'g', 1200], ['Jeunes pousses', 10, 'g', 1000], ['Graines de courge', 5, 'g', 1000], ['Sauce yaourt-citron', 25, 'ml', 400]],
        'Quinoa cuit et refroidi ; patate douce en cubes rôtie au four, refroidie. Dresser avec pois chiches, avocat citronné, chèvre émietté, pousses et graines ; sauce en ramequin.'],
      ['Fromage', 'Comté', 25, [['Comté AOP', 25, 'g', 1400]], 'Portion sous film.'],
      ['Dessert', 'Mousse au chocolat', 90, [['Mousse au chocolat', 90, 'g', 600]], 'En pot fermé.'],
      ['Pain', 'Petit pain individuel', 50, [['Petit pain', 1, 'pièce', 25]], 'En sachet individuel.'],
    ] },
];
const SLUGS = PLATEAUX.map(p => p.slug);
const creer = store => V.creerPlateauxVegetariens(store, PLATEAUX, '_migr/plateauxVegeFroids2', true);

module.exports = { PLATEAUX, SLUGS, creer };
