'use strict';
/* Dix plateaux repas FROIDS (Jean-Luc, 2026-12-02) : « rajoute-moi 10 plateaux froids, entrée plat dessert, avec le grammage et la
   fiche technique ; inspire-toi des autres traiteurs, regarde leurs tarifs, et des plateaux faciles à faire pour nous :
   viandes en poche (DS Distribution, Transgourmet), petits gâteaux et tartelettes surgelés ».
   - Recettes d'assemblage : viandes cuites sous vide tranchées, saumon fumé, charcuteries, salades traiteur, fromages à la coupe,
     desserts surgelés de qualité, pain. Rien à cuire au laboratoire, sauf pâtes, boulgour, semoule, riz et lentilles.
   - Prix de vente : dans la moyenne des plateaux repas d'Île-de-France (gamme « classique » 21 à 29 € TTC), jamais au-dessus.
   - Huit plateaux du monde (livrables le samedi) et deux français (pas le samedi, règle de commande-plateaux.js).
   - Fiche technique pré-remplie pour chacun (fichesTechniques/<slug>) : grammages et prix HT des ingrédients = ESTIMATIONS de
     Claude (prix grossiste courants), à corriger par Jean-Luc avec ses vrais prix. Jamais écrasée si elle existe déjà.
   - Prix d'achat (coutCents, stocké TTC) = coût matière + emballage de la fiche technique, sans la main d'œuvre.
   Créés une fois (_migr/plateauxFroidsMonde) ; une fiche déjà présente n'est jamais réécrite. */
const FT = require('./fiches-techniques');

const SLUG = 'plateaux-repas';
const EMBALLAGE = FT.EMBALLAGE_PLATEAU; /* plateau 4,00 € HT + couverts 0,60 € HT (Jean-Luc, 2026-12-02 ; avant : 1,50 € estimé) */
const MO_MIN = 8, TAUX = 2000; /* 8 minutes d'assemblage à 20 € HT de l'heure chargée (estimation) */
const ESTIMEE = 'Grammages et prix d’achat HT estimés le 2 décembre 2026 d’après les prix des grossistes (DS Distribution, Transgourmet, Metro) : à vérifier avec vos factures et vos pesées.';
const PAIN = ['Pain', 'Petit pain individuel', 50, [['Petit pain individuel', 1, 'pièce', 25]], 'Sortir du congélateur la veille ou cuire le matin ; en sachet individuel.'];

/* [titre, nom affiché, grammage total, [[ingrédient, quantité, unité, prix HT en centimes au kg / litre / pièce]], préparation] */
const PLATEAUX = [
  { slug: 'plateau-repas-fjord', nom: 'Plateau Fjord', origine: 'norvégien', prix: 2590, regime: '',
    accroche: 'Le grand classique nordique, frais et iodé :',
    allergenes: ['Poissons', 'Gluten', 'Lait', 'Œufs'],
    photo: ['fjord', 'Saumon fumé sur toasts, crème et aneth'],
    elements: [
      ['Entrée', 'Salade de pommes de terre ratte, concombre et aneth', 150, [['Pommes de terre ratte cuites sous vide', 100, 'g', 350], ['Concombre', 35, 'g', 180], ['Sauce crème-aneth', 15, 'g', 600]],
        'Couper les rattes en rondelles, le concombre en demi-lunes. Mélanger avec la sauce au dernier moment.'],
      ['Plat', 'Saumon fumé de Norvège (90 g), 2 blinis, crème à la ciboulette, salade de quinoa au citron, jeunes pousses et citron', 300, [['Saumon fumé tranché', 90, 'g', 3000], ['Blinis', 2, 'pièce', 15], ['Crème fraîche épaisse', 30, 'g', 400], ['Ciboulette', 3, 'g', 2500], ['Jeunes pousses', 25, 'g', 1000], ['Citron (quartier)', 0.25, 'pièce', 30], ['Quinoa (poids sec)', 35, 'g', 450], ['Radis et fenouil émincés', 15, 'g', 300], ['Huile d’olive et jus de citron', 5, 'ml', 900]],
        'Plier les tranches de saumon en rosace. Crème + ciboulette ciselée en ramequin fermé. Blinis à côté, jeunes pousses, quartier de citron. Quinoa cuit la veille, refroidi, mélangé au radis, au fenouil, à l’huile d’olive et au citron.'],
      ['Dessert', 'Tartelette aux framboises', 75, [['Tartelette framboise surgelée', 1, 'pièce', 120]], 'Décongeler la veille au réfrigérateur, dans sa caissette.'],
      ['Pain', 'Pain de seigle', 50, [['Pain de seigle (2 tranches)', 1, 'pièce', 30]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-dolce-vita', nom: 'Plateau Dolce Vita', origine: 'italien', prix: 2590, regime: '',
    accroche: 'L’Italie à la table de votre réunion :',
    allergenes: ['Lait', 'Gluten', 'Œufs', 'Poissons', 'Fruits à coque'],
    photo: ['dolce-vita', 'Vitello tonnato : fines tranches de veau, sauce au thon et câpres'],
    elements: [
      ['Entrée', 'Mozzarella di bufala, tomates cerises, basilic et huile d’olive', 130, [['Mozzarella di bufala', 60, 'g', 1300], ['Tomates cerises', 60, 'g', 500], ['Basilic frais', 3, 'g', 2500], ['Huile d’olive vierge extra', 8, 'ml', 900]],
        'Mozzarella en morceaux, tomates coupées en deux, basilic ciselé ; huile d’olive en ramequin.'],
      ['Plat', 'Vitello tonnato (veau rôti, sauce au thon et câpres), salade de penne au pesto et légumes grillés', 300, [['Rôti de veau cuit tranché (poche sous vide)', 100, 'g', 2200], ['Sauce tonnato', 40, 'g', 700], ['Câpres', 5, 'g', 1200], ['Penne (poids sec)', 55, 'g', 150], ['Pesto au basilic', 20, 'g', 1000], ['Légumes grillés surgelés', 50, 'g', 600]],
        'Cuire les penne al dente, refroidir, mélanger au pesto et aux légumes grillés décongelés. Veau en éventail, sauce tonnato par-dessus, câpres.'],
      ['Dessert', 'Tiramisu', 90, [['Tiramisu portion surgelée', 1, 'pièce', 110]], 'Décongeler la veille au réfrigérateur.'],
      ['Pain', 'Mini focaccia', 50, [['Mini focaccia', 1, 'pièce', 50]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-santorin', nom: 'Plateau Santorin', origine: 'grec', prix: 2390, regime: '',
    accroche: 'Le soleil des îles grecques, frais et léger :',
    allergenes: ['Lait', 'Gluten', 'Fruits à coque'],
    photo: ['santorin', 'Brochettes de poulet façon souvlaki, tzatziki et légumes'], photo2: ['santorin-salade', 'Salade grecque, feta et olives'],
    elements: [
      ['Entrée', 'Salade grecque : tomate, concombre, poivron, oignon rouge, olives Kalamata et feta', 150, [['Tomate', 45, 'g', 250], ['Concombre', 35, 'g', 180], ['Poivron', 20, 'g', 300], ['Oignon rouge', 10, 'g', 150], ['Olives Kalamata', 15, 'g', 800], ['Feta AOP', 30, 'g', 900], ['Huile d’olive et origan', 8, 'ml', 900]],
        'Légumes en gros dés, feta en cubes posée dessus, olives ; huile d’olive à l’origan en ramequin.'],
      ['Plat', 'Poulet mariné façon souvlaki (120 g), tzatziki et boulgour aux herbes', 290, [['Émincé de poulet rôti (poche sous vide)', 120, 'g', 1100], ['Tzatziki', 50, 'g', 600], ['Boulgour (poids sec)', 50, 'g', 200], ['Persil et menthe', 3, 'g', 2500], ['Citron', 0.25, 'pièce', 30]],
        'Cuire le boulgour, refroidir, ajouter herbes et jus de citron. Poulet tranché sur le boulgour, tzatziki en ramequin fermé.'],
      ['Dessert', 'Yaourt à la grecque, miel et noix', 120, [['Yaourt à la grecque', 100, 'g', 450], ['Miel', 15, 'g', 800], ['Cerneaux de noix', 8, 'g', 1200]], 'En pot fermé : yaourt, miel, noix concassées dessus.'],
      ['Pain', 'Pain pita', 60, [['Pain pita', 1, 'pièce', 30]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-manhattan', nom: 'Plateau Manhattan', origine: 'américain', prix: 2490, regime: '',
    accroche: 'L’esprit des delis de New York :',
    allergenes: ['Gluten', 'Lait', 'Œufs', 'Moutarde', 'Poissons', 'Sésame'],
    photo: ['manhattan', 'Sandwich au pastrami façon deli de New York'],
    elements: [
      ['Entrée', 'Salade Caesar : romaine, parmesan, croûtons et sauce Caesar', 120, [['Salade romaine', 70, 'g', 250], ['Parmesan en copeaux', 10, 'g', 1600], ['Croûtons', 10, 'g', 600], ['Sauce Caesar', 25, 'g', 700]],
        'Romaine coupée, parmesan et croûtons dessus ; sauce en ramequin fermé (les croûtons restent croustillants).'],
      ['Plat', 'Pastrami (100 g), cornichons aigre-doux et moutarde, salade de pommes de terre à la moutarde', 280, [['Pastrami tranché', 100, 'g', 2000], ['Cornichons aigre-doux', 20, 'g', 500], ['Moutarde', 10, 'g', 400], ['Salade de pommes de terre à la moutarde (traiteur)', 150, 'g', 400]],
        'Pastrami plié, cornichons, moutarde en ramequin ; salade de pommes de terre dans son bol kraft.'],
      ['Dessert', 'Cheesecake New York', 90, [['Cheesecake portion surgelée', 1, 'pièce', 130]], 'Décongeler la veille au réfrigérateur.'],
      ['Pain', 'Bagel au sésame', 90, [['Bagel au sésame', 1, 'pièce', 45]], 'Ouvert en deux, en sachet individuel.'],
    ] },
  { slug: 'plateau-repas-bangkok', nom: 'Plateau Bangkok', origine: 'thaïlandais', prix: 2490, regime: '',
    accroche: 'Frais, parfumé et légèrement relevé :',
    allergenes: ['Arachides', 'Poissons', 'Soja', 'Gluten'],
    photo: ['bangkok', 'Salade thaïe au bœuf, herbes fraîches et légumes croquants'],
    elements: [
      ['Entrée', 'Salade de vermicelles de riz, carottes, concombre, menthe et coriandre', 150, [['Vermicelles de riz (poids sec)', 35, 'g', 500], ['Carottes', 40, 'g', 120], ['Concombre', 30, 'g', 180], ['Menthe et coriandre', 5, 'g', 2500], ['Sauce nuoc-mâm et citron vert', 20, 'ml', 600]],
        'Réhydrater les vermicelles, rincer à froid. Carottes et concombre en julienne, herbes ; sauce en ramequin.'],
      ['Plat', 'Salade de bœuf thaïe (110 g) à la citronnelle et aux cacahuètes, riz jasmin', 300, [['Rôti de bœuf cuit tranché (poche sous vide)', 110, 'g', 2200], ['Oignon rouge et citronnelle', 15, 'g', 600], ['Sauce soja et citron vert', 20, 'ml', 600], ['Cacahuètes grillées', 8, 'g', 700], ['Riz jasmin (poids sec)', 55, 'g', 220]],
        'Cuire le riz, refroidir. Bœuf en lanières, oignon rouge émincé, citronnelle ; cacahuètes concassées dessus, sauce en ramequin.'],
      ['Dessert', 'Salade de mangue et ananas au lait de coco', 120, [['Mangue en dés surgelée', 60, 'g', 500], ['Ananas en dés', 50, 'g', 350], ['Lait de coco', 20, 'ml', 300]], 'En pot fermé.'],
    ] },
  { slug: 'plateau-repas-marrakech', nom: 'Plateau Marrakech', origine: 'marocain', prix: 2390, regime: '',
    accroche: 'Les épices douces du Maroc :',
    allergenes: ['Gluten', 'Fruits à coque', 'Sulfites'],
    photo: ['marrakech', 'Salade de semoule aux légumes et au citron'],
    elements: [
      ['Entrée', 'Salade de carottes au cumin, à l’orange et à la coriandre', 130, [['Carottes', 100, 'g', 120], ['Orange', 30, 'g', 200], ['Cumin et coriandre', 2, 'g', 2500], ['Huile d’olive', 8, 'ml', 900]], 'Carottes râpées, segments d’orange, cumin et coriandre ; mélanger la veille.'],
      ['Plat', 'Poulet rôti au citron confit et aux olives (120 g), semoule aux légumes et raisins secs', 300, [['Émincé de poulet rôti (poche sous vide)', 120, 'g', 1100], ['Citron confit', 10, 'g', 1000], ['Olives vertes', 10, 'g', 700], ['Semoule moyenne (poids sec)', 60, 'g', 150], ['Poivron et courgette grillés surgelés', 70, 'g', 300], ['Raisins secs', 8, 'g', 600]],
        'Gonfler la semoule, refroidir, ajouter légumes et raisins. Poulet tranché, citron confit et olives dessus.'],
      ['Dessert', '3 cornes de gazelle', 90, [['Cornes de gazelle', 3, 'pièce', 60]], 'En caissettes.'],
      ['Pain', 'Petit pain individuel', 50, [['Petit pain individuel', 1, 'pièce', 25]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-byblos', nom: 'Plateau Byblos', origine: 'libanais', prix: 2290, regime: 'vegetarien',
    accroche: 'Nos mezzés libanais, 100 % végétariens :',
    allergenes: ['Sésame', 'Gluten', 'Fruits à coque'],
    photo: ['byblos', 'Houmous et pain pita'],
    elements: [
      ['Entrée', 'Houmous et moutabal (caviar d’aubergine au tahiné)', 140, [['Houmous', 80, 'g', 600], ['Moutabal', 60, 'g', 800]], 'En deux ramequins fermés, filet d’huile d’olive.'],
      ['Plat', 'Taboulé libanais, 4 falafels, sauce tahiné et crudités', 320, [['Taboulé libanais (traiteur)', 170, 'g', 700], ['Falafels surgelés', 4, 'pièce', 15], ['Sauce tahiné', 30, 'g', 800], ['Crudités (tomate, concombre, radis)', 70, 'g', 250]],
        'Falafels cuits au four le matin, refroidis. Taboulé, falafels, crudités ; sauce tahiné en ramequin.'],
      ['Dessert', '2 baklawas', 50, [['Baklawas', 2, 'pièce', 55]], 'En caissettes.'],
      ['Pain', 'Pain pita', 60, [['Pain pita', 1, 'pièce', 30]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-seville', nom: 'Plateau Séville', origine: 'espagnol', prix: 2590, regime: '',
    accroche: 'Un déjeuner de tapas, à l’andalouse :',
    allergenes: ['Lait', 'Œufs', 'Gluten', 'Céleri'],
    photo: ['seville', 'Tapas espagnoles : pan con tomate, croquetas et charcuterie'], photo2: ['seville-tortilla', 'Tortilla de patatas'],
    elements: [
      ['Entrée', 'Gaspacho andalou (25 cl)', 250, [['Gaspacho (bouteille)', 25, 'cl', 350]], 'En bouteille ou pot fermé, bien frais.'],
      ['Plat', 'Assiette de tapas : jambon serrano, chorizo, manchego, tortilla de patatas, piquillos et olives', 240, [['Jambon serrano tranché', 40, 'g', 1800], ['Chorizo tranché', 25, 'g', 1200], ['Manchego', 30, 'g', 1800], ['Tortilla de patatas', 100, 'g', 600], ['Poivrons piquillos', 30, 'g', 900], ['Olives', 15, 'g', 700]],
        'Tortilla en parts, jambon et chorizo pliés, manchego en triangles, piquillos et olives.'],
      ['Dessert', 'Crème catalane', 100, [['Crème catalane (pot)', 1, 'pièce', 90]], 'Pot fermé.'],
      ['Pain', 'Petit pain individuel', 50, [['Petit pain individuel', 1, 'pièce', 25]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-terroir', nom: 'Plateau Terroir', origine: 'français', prix: 2290, regime: '',
    accroche: 'Le bon goût de nos régions :',
    allergenes: ['Gluten', 'Lait', 'Œufs', 'Moutarde', 'Sulfites'],
    photo: ['terroir', 'Terrine en bocal, cornichons et pain de campagne grillé'],
    elements: [
      ['Entrée', 'Terrine de campagne, cornichons et salade', 100, [['Terrine de campagne', 70, 'g', 800], ['Cornichons', 15, 'g', 500], ['Salade', 15, 'g', 1000]], 'Une tranche de terrine, cornichons, quelques feuilles de salade.'],
      ['Plat', 'Rôti de porc au thym (120 g), moutarde à l’ancienne, salade de lentilles vertes', 280, [['Rôti de porc cuit tranché (poche sous vide)', 120, 'g', 1000], ['Moutarde à l’ancienne', 10, 'g', 500], ['Lentilles vertes (poids sec)', 50, 'g', 250], ['Carottes et échalote', 20, 'g', 150], ['Vinaigrette', 15, 'ml', 400]],
        'Cuire les lentilles, refroidir, assaisonner avec carottes en brunoise et échalote. Rôti en tranches, moutarde en ramequin.'],
      ['Fromage', 'Saint-Nectaire AOP', 30, [['Saint-Nectaire AOP', 30, 'g', 1400]], 'Une part, filmée.'],
      ['Dessert', 'Tarte normande aux pommes', 90, [['Tarte normande portion surgelée', 1, 'pièce', 95]], 'Décongeler la veille au réfrigérateur.'],
      PAIN,
    ] },
  { slug: 'plateau-repas-rive-gauche', nom: 'Plateau Rive Gauche', origine: 'français', prix: 2790, regime: '',
    accroche: 'La brasserie parisienne, en plateau :',
    allergenes: ['Œufs', 'Crustacés', 'Moutarde', 'Lait', 'Gluten'],
    photo: ['rive-gauche', 'Bœuf rosé tranché, jeunes pousses et légumes'],
    elements: [
      ['Entrée', 'Œuf mimosa aux crevettes et jeunes pousses', 110, [['Œuf dur', 1, 'pièce', 18], ['Mayonnaise', 20, 'g', 400], ['Crevettes décortiquées', 30, 'g', 1500], ['Jeunes pousses', 20, 'g', 1000]], 'Œufs écalés, coupés en deux, jaunes mélangés à la mayonnaise ; crevettes dessus.'],
      ['Plat', 'Rôti de bœuf rosé (120 g), sauce tartare, salade de haricots verts et tomates cerises', 300, [['Rôti de bœuf cuit tranché (poche sous vide)', 120, 'g', 2200], ['Sauce tartare', 30, 'g', 600], ['Haricots verts extra-fins surgelés', 110, 'g', 250], ['Tomates cerises', 30, 'g', 500], ['Vinaigrette à l’échalote', 10, 'ml', 400]],
        'Haricots cuits croquants, refroidis à l’eau glacée, avec les tomates. Bœuf en éventail, sauce tartare en ramequin.'],
      ['Fromage', 'Brie de Meaux AOP', 30, [['Brie de Meaux AOP', 30, 'g', 1200]], 'Une part, filmée.'],
      ['Dessert', 'Éclair au chocolat', 80, [['Éclair au chocolat surgelé', 1, 'pièce', 85]], 'Décongeler la veille au réfrigérateur.'],
      PAIN,
    ] },
];
const SLUGS = PLATEAUX.map(p => p.slug);

const g = n => n >= 1000 ? `${String(Math.round(n / 10) / 100).replace('.', ',')} kg` : `${n} g`;
/* fiche technique complète d'un plateau */
function ficheTechnique(d, emballage = EMBALLAGE) {
  return {
    elements: d.elements.map(([titre, nom, grammes, ingr, preparation]) => ({ titre, nom, grammes, preparation,
      ingredients: ingr.map(([n, qte, unite, prixCents]) => ({ nom: n, qte, unite, prixCents })) })),
    emballageCents: emballage, moMinutes: MO_MIN, tauxHoraireCents: TAUX, tempsPrepa: '8 min par plateau (hors cuisson des féculents)',
    conservation: 'Entre 0 °C et +3 °C, du laboratoire jusqu’à la livraison. À consommer le jour de la livraison.',
    assemblage: [
      'Travailler sur un plan de travail propre et désinfecté, avec gants et charlotte ; sortir les produits de la chambre froide au dernier moment.',
      'Peser chaque élément selon le grammage de la fiche.',
      'Dresser chaque élément dans son bol kraft (entrée 500 ml, plat 500 ml, accompagnement 750 ml), le dessert en barquette kraft ; sauces et vinaigrettes à part, en ramequin fermé.',
      'Fermer le plateau et coller l’étiquette : nom du plateau, date de fabrication, date limite, allergènes.',
      'Ranger en chambre froide entre 0 °C et +3 °C jusqu’au départ en caisse frigorifique.'],
    remarques: 'ESTIMATIONS : grammages et prix HT des ingrédients proposés par Claude d’après les prix grossistes courants (DS Distribution, Transgourmet, Metro). À corriger avec vos vrais prix d’achat.',
    estimee: ESTIMEE,
  };
}
/* coût matière + emballage, en centimes HT */
const coutHt = (d, emballage = EMBALLAGE) => { const c = FT.calculs(ficheTechnique(d, emballage), { prixCents: d.prix, tva: 10 }); return c.matiere + c.emballage; };
const titre = d => `${d.nom} (${d.origine})`;
const lignes = d => d.elements.map(([t, nom, grammes]) => `- **${t}** : ${nom.charAt(0).toLowerCase() + nom.slice(1)} (${g(grammes)})`);

async function creerPlateauxFroidsMonde(store) {
  if (await store.get('_migr/plateauxFroidsMonde')) return;
  const now = new Date().toISOString();
  const PR = require('./plateaux-repas');
  const ref = (await store.get('produits/plateau-repas-riviera')) || {};
  /* boissons (sans alcool, alcoolisées), pain en plus et caisse réfrigérée : comme sur les autres plateaux froids */
  const groupes = (ref.groupes || []).length ? ref.groupes.map(x => ({ ...x })) : [PR.GROUPE_BOISSON, PR.GROUPE_PAIN, PR.GROUPE_SAC];
  const boissons = (ref.sousPhoto || []).filter(l => /^- \*\*Boissons|abus d’alcool/.test(l));
  for (const [i, d] of PLATEAUX.entries()) {
    if (!(await store.get('produits/' + d.slug))) {
      const extrait = d.elements.filter(([t]) => t !== 'Pain').map(([, n]) => n.replace(/\s*\([^)]*\)/g, '')).join(' · ') + '.';
      await store.set('produits/' + d.slug, {
        id: d.slug, slug: d.slug, rubrique: SLUG, autresRubriques: [], rangement: 'plateaux-froids', moisPlateau: [],
        titre: titre(d), origine: d.origine, temperature: 'froid', froid: true,
        prixCents: d.prix, coutCents: Math.round(coutHt(d) * 1.1), prixTexte: null, unite: 'plateau', min: 1, minimumTexte: null,
        delaiCommande: 'la veille avant midi pour le lendemain', minCommandeCents: PR.MIN_CMD,
        extrait, description: [extrait],
        sousPhoto: [d.accroche, '', ...lignes(d), ...boissons, '', 'Un plateau 100 % froid, prêt à déguster : rien à réchauffer.',
          'Livré dans des bols kraft à couvercle transparent (dessert en barquette kraft), le tout réuni dans un coffret kraft Magnolia avec la carte du menu, couverts, serviette et condiments.',
          'À commander la veille avant midi pour le lendemain. Livraison offerte dans un rayon de 8 km autour de notre laboratoire, dès 3 plateaux ou 100 € de commande.'],
        sousPhotoAuto: false,
        photos: [d.photo, d.photo2].filter(Boolean).map(([n, alt]) => ({ src: `/site/c/plateaux-repas/froids/${n}.webp`, alt })),
        video: null, sections: [], details: [], variantes: [], regles: {}, groupes,
        ordre: 10 + i, statut: 'visible', maison: false, tva: 10, allergenes: d.allergenes, regime: d.regime, aCompleter: false,
        creeLe: now, updatedAt: now,
      });
    }
    if (!(await store.get('fichesTechniques/' + d.slug))) await store.set('fichesTechniques/' + d.slug, { ...ficheTechnique(d), majLe: now, majPar: 'Claude (estimations)' });
  }
  await store.set('_migr/plateauxFroidsMonde', { at: now });
}

/* fiches créées avant le bandeau « Estimation à vérifier » (PR #741) : bandeau ajouté une fois, si personne ne les a modifiées */
async function bandeauEstimation(store) {
  if (await store.get('_migr/plateauxFroidsMondeEstimee')) return;
  for (const slug of SLUGS) {
    const f = await store.get('fichesTechniques/' + slug);
    if (f && !f.estimee && f.majPar === 'Claude (estimations)') await store.set('fichesTechniques/' + slug, { ...f, estimee: ESTIMEE });
  }
  await store.set('_migr/plateauxFroidsMondeEstimee', { at: new Date().toISOString() });
}

/* Plateaux trop légers (Jean-Luc, 2026-12-02 : « Un plateau à 500 grammes, donc c'est pas bon. ») : tous les plateaux repas à
   550-600 g, surtout plus d'accompagnement dans le plat. Fjord, Dolce Vita, Bangkok, Marrakech et Byblos remontés dans PLATEAUX ;
   appliqué une fois aux données en ligne : fiche technique (si personne ne l'a enregistrée à la main), lignes de grammage et accroche
   de la page produit (si inchangées), prix d'achat (s'il venait encore de la fiche). */
const POIDS_550 = ['plateau-repas-fjord', 'plateau-repas-dolce-vita', 'plateau-repas-bangkok', 'plateau-repas-marrakech', 'plateau-repas-byblos'];
const ligneEl = e => `- **${e.titre}** : ${e.nom.charAt(0).toLowerCase() + e.nom.slice(1)} (${g(e.grammes)})`;
const extraitEls = els => els.filter(e => e.titre !== 'Pain').map(e => e.nom.replace(/\s*\([^)]*\)/g, '')).join(' · ') + '.';
async function poids550(store) {
  if (await store.get('_migr/plateauxPoids550')) return [];
  const faits = [], now = new Date().toISOString();
  for (const slug of POIDS_550) {
    const d = PLATEAUX.find(x => x.slug === slug), f = await store.get('fichesTechniques/' + slug), p = await store.get('produits/' + slug);
    if (!d || !f || !p || f.majPar !== 'Claude (estimations)') continue;
    const neuf = ficheTechnique(d, f.emballageCents ?? EMBALLAGE), ancien = f.elements || [];
    const coutAvant = (() => { const c = FT.calculs(f, p); return Math.round((c.matiere + c.emballage) * 1.1); })();
    await store.set('fichesTechniques/' + slug, { ...f, elements: neuf.elements, majLe: now });
    const sp = (p.sousPhoto || []).map(l => { const i = ancien.findIndex(e => ligneEl(e) === l); return i >= 0 && neuf.elements[i] ? ligneEl(neuf.elements[i]) : l; });
    const ext = p.extrait === extraitEls(ancien) ? extraitEls(neuf.elements) : p.extrait;
    const desc = (p.description || []).map(x => x === p.extrait ? ext : x);
    const cout = p.coutCents === coutAvant ? Math.round(coutHt(d, neuf.emballageCents) * 1.1) : p.coutCents;
    await store.set('produits/' + slug, { ...p, sousPhoto: sp, extrait: ext, description: desc, coutCents: cout, updatedAt: now });
    faits.push(slug);
  }
  await store.set('_migr/plateauxPoids550', { at: now, faits });
  return faits;
}

/* Plateau chaud ou froid (Jean-Luc, 2026-12-02) : chaque plateau porte `temperature` ('chaud' = plat à réchauffer au micro-ondes,
   'froid' = rien à réchauffer), modifiable au back-office (fiche produit). Le site propose « Plateaux chauds / Plateaux froids ».
   Réglé une fois sur les plateaux déjà en ligne. */
const CHAUDS = ['plateau-repas-du-jour', 'plateau-repas-prestige', 'plateau-repas-soleil-des-iles', 'plateau-repas-soleil-accras', 'plateau-repas-case-creole', 'plateau-repas-marche-creole', 'plateau-repas-jardin-de-canton', 'plateau-repas-bistrot-du-chef',
  'plateau-repas-palais-de-jaipur', 'plateau-repas-saveurs-de-beyrouth', 'plateau-repas-fiesta-de-valence', 'plateau-repas-saveurs-de-katmandou'];
const FROIDS = ['plateau-repas-riviera', 'plateau-repas-escale-oceane', 'plateau-repas-jardin-potager', 'plateau-repas-fleur-de-kyoto', 'plateau-fruits-de-mer-pour-2', 'plateau-repas-tradition-francaise'];
async function temperatures(store) {
  if (await store.get('_migr/plateauxTemperature')) return;
  for (const [L, t] of [[CHAUDS, 'chaud'], [FROIDS, 'froid']]) for (const slug of L) {
    const p = await store.get('produits/' + slug);
    if (p && !p.temperature) await store.set('produits/' + slug, { ...p, temperature: t, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/plateauxTemperature', { at: new Date().toISOString() });
}
/* chaud ou froid : le champ du back-office d'abord, sinon l'ancien repère `chaud` */
const temperatureDe = p => p?.temperature === 'chaud' || p?.temperature === 'froid' ? p.temperature : p?.chaud === true || CHAUDS.includes(p?.slug) ? 'chaud' : 'froid';

/* Halal (Jean-Luc, 2026-12-03) : filtre « Halal » de la page Plateaux repas ; champ produit `halal` (case dans la fiche du
   back-office). Pré-coché UNE fois sur les plateaux sans porc ni alcool d'après leur composition, À VÉRIFIER par Jean-Luc
   (halal = engagement envers le client : viande certifiée). Jamais remis si décoché. */
const HALAL_PROPOSES = ['plateau-repas-soleil-accras', 'plateau-repas-palais-de-jaipur', 'plateau-repas-jardin-potager'];
async function halalPlateaux(store) {
  if (await store.get('_migr/plateauxHalal')) return [];
  const faits = [];
  for (const slug of HALAL_PROPOSES) {
    const p = await store.get('produits/' + slug);
    if (p && p.halal === undefined) { await store.set('produits/' + slug, { ...p, halal: true, updatedAt: new Date().toISOString() }); faits.push(slug); }
  }
  await store.set('_migr/plateauxHalal', { at: new Date().toISOString(), faits });
  return faits;
}
const halalDe = p => p?.halal === true;
const vegeDe = p => p?.regime === 'vegetarien' || p?.regime === 'vegan';
/* Végan et casher (Jean-Luc, 2026-12-03) : filtres du back-office (Plateaux repas › Plateaux en vente) et de la page publique.
   Casher = case de la fiche (champ `casher`), à cocher seulement pour un plateau certifié (aucun par défaut). */
const veganDe = p => p?.regime === 'vegan';
const casherDe = p => p?.casher === true;
/* spécialité d'un plateau : l'origine entre parenthèses à la fin du titre, sinon le champ `origine` */
const specialiteDe = p => { const m = String(p?.titre || '').replace(/\*\*/g, '').match(/\(([^)]+)\)\s*$/); const o = m && !/pi[eè]ces?|portions?|\d/.test(m[1]) ? m[1] : p?.origine || ''; return String(o).trim().toLowerCase(); };

module.exports = { HALAL_PROPOSES, halalPlateaux, halalDe, vegeDe, veganDe, casherDe, specialiteDe, poids550, POIDS_550, bandeauEstimation, PLATEAUX, SLUGS, CHAUDS, FROIDS, ficheTechnique, coutHt, titre, creerPlateauxFroidsMonde, temperatures, temperatureDe };
