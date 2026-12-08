'use strict';
/* Quatre plateaux repas végétariens et deux végans (Jean-Luc, 2026-12-03) : « rajoute-moi en produit 4 plateaux végétariens
   et 2 plateaux véganes, complets avec la fiche technique et tout ce qui va avec ».
   - Tout composés (pas de choix), entrée / plat / dessert (+ pain selon la spécialité), 560 à 600 g (règle 550-600 g, PR #750).
   - Noms choisis par Claude (Jean-Luc ne veut pas de choix A/B/C), une spécialité de la maison par plateau.
   - Prix : 23,90 € TTC (plancher des plateaux, PR #756) ou 24,90 € ; prix d'achat = matière + emballage de la fiche × 1,1.
   - Fiche technique pré-remplie (fichesTechniques/<slug>) : grammages et prix HT grossistes ESTIMÉS (Transgourmet, DS Distribution,
     Metro, grossistes asiatiques et antillais d'Île-de-France), emballage plateau 4,00 € + couverts 0,60 € HT, bandeau
     « Estimation à vérifier ». Jamais réécrite si elle existe.
   - Régime : champ `regime` 'vegetarien' / 'vegan' (étiquette + filtre « Végétarien » de la page). Les deux végans sont aussi
     cochés « Halal » (aucun produit animal, ni alcool) : à vérifier par Jean-Luc, décochable dans la fiche.
   - Photos : Pexels (licence libre, usage commercial), sources dans data/credits-photos-univers.md, sans texte ni logo.
   Créés une fois (_migr/plateauxVegetariens) ; une fiche déjà présente n'est jamais réécrite. */
const FT = require('./fiches-techniques');

const EMBALLAGE = FT.EMBALLAGE_PLATEAU;
const MO_MIN = 8, TAUX = 2200;
const ESTIMEE = 'Grammages et prix d’achat HT estimés le 3 décembre 2026 d’après les prix des grossistes (Transgourmet, DS Distribution, Metro, grossistes asiatiques et antillais d’Île-de-France) : à vérifier avec vos factures et vos pesées.';
const pexels = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`;

/* elements : [titre, nom affiché, grammage, [[ingrédient, quantité, unité, prix HT en centimes au kg / litre / pièce]], préparation] */
const PLATEAUX = [
  { slug: 'plateau-repas-maharani', nom: 'Plateau Maharani', origine: 'indien', prix: 2490, regime: 'vegetarien', temperature: 'chaud',
    accroche: 'Le meilleur de l’Inde végétarienne, doux et parfumé :',
    allergenes: ['Lait', 'Gluten'],
    photos: [[31249589, 'Palak paneer : épinards à la crème d’épices et dés de paneer'], [29148133, 'Thali indien : paneer, riz basmati et naan']],
    elements: [
      ['Entrée', '2 samossas aux légumes, raïta au concombre et à la menthe', 110,
        [['Samossas aux légumes (35 g)', 2, 'pièce', 40], ['Raïta (yaourt, concombre, menthe)', 40, 'g', 450]],
        'Cuire les samossas surgelés au four le matin, refroidir. Raïta en ramequin fermé.'],
      ['Plat', 'Palak paneer (épinards et fromage frais indien aux épices douces), riz basmati au cumin', 340,
        [['Paneer en dés', 70, 'g', 1400], ['Épinards hachés surgelés', 110, 'g', 250], ['Base oignon, tomate, crème et épices', 30, 'g', 600], ['Riz basmati (poids sec)', 55, 'g', 250], ['Graines de cumin et huile', 3, 'g', 1500]],
        'Cuire le palak paneer la veille, refroidir en cellule. Riz cuit, refroidi, cumin revenu à l’huile. Dresser dans le bol kraft micro-ondable.'],
      ['Dessert', '2 gulab jamun au sirop parfumé à la cardamome', 70, [['Gulab jamun (35 g)', 2, 'pièce', 35]], 'En pot fermé, avec un peu de sirop.'],
      ['Pain', 'Naan nature', 70, [['Naan nature', 1, 'pièce', 45]], 'Réchauffé avec le plat ou mangé tel quel ; en sachet individuel.'],
    ] },
  { slug: 'plateau-repas-portofino', nom: 'Plateau Portofino', origine: 'italien', prix: 2490, regime: 'vegetarien', temperature: 'froid',
    accroche: 'Un déjeuner frais de la Riviera italienne, 100 % végétarien :',
    allergenes: ['Lait', 'Gluten', 'Œufs', 'Fruits à coque'],
    photos: [[5639959, 'Tomates, mozzarella et basilic à l’huile d’olive'], [5150310, 'Salade de pâtes au pesto, tomates et feta']],
    elements: [
      ['Entrée', 'Tomates et mozzarella, basilic frais et huile d’olive vierge extra', 140,
        [['Mozzarella fior di latte', 60, 'g', 900], ['Tomates', 70, 'g', 300], ['Basilic frais', 3, 'g', 2500], ['Huile d’olive vierge extra', 7, 'ml', 900]],
        'Tomates et mozzarella en tranches alternées, basilic ; huile d’olive en ramequin.'],
      ['Plat', 'Salade de fusilli au pesto, légumes grillés, tomates cerises, feta, roquette et pignons', 290,
        [['Fusilli (poids sec)', 60, 'g', 150], ['Pesto au basilic', 25, 'g', 1000], ['Légumes grillés surgelés', 80, 'g', 600], ['Tomates cerises', 40, 'g', 500], ['Feta', 25, 'g', 900], ['Roquette', 10, 'g', 1000], ['Pignons de pin', 3, 'g', 4000]],
        'Cuire les fusilli al dente, refroidir, mélanger au pesto et aux légumes grillés décongelés. Tomates, feta en dés, roquette et pignons dessus.'],
      ['Dessert', 'Tiramisu', 90, [['Tiramisu portion surgelée', 1, 'pièce', 110]], 'Décongeler la veille au réfrigérateur.'],
      ['Pain', 'Mini focaccia au romarin', 50, [['Mini focaccia', 1, 'pièce', 50]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-madinina', nom: 'Plateau Madinina', origine: 'antillais', prix: 2390, regime: 'vegetarien', temperature: 'chaud',
    accroche: 'L’île aux fleurs en version végétarienne, ensoleillée et généreuse :',
    allergenes: ['Gluten', 'Œufs', 'Lait'],
    photos: [[27556972, 'Bananes plantain poêlées et riz aux haricots rouges'], [2116093, 'Colombo de légumes et pois chiches']],
    elements: [
      ['Entrée', '4 accras de légumes, sauce chien', 100,
        [['Accras de légumes (20 g)', 4, 'pièce', 15], ['Sauce chien (oignon, cive, piment, citron vert)', 20, 'g', 800]],
        'Cuire les accras le matin, refroidir. Sauce chien en ramequin fermé.'],
      ['Plat', 'Colombo de légumes (patate douce, christophine, giraumon, pois chiches) au lait de coco, riz aux haricots rouges et bananes plantain poêlées', 380,
        [['Patate douce', 60, 'g', 200], ['Christophine', 40, 'g', 350], ['Giraumon (potiron)', 40, 'g', 250], ['Pois chiches cuits', 40, 'g', 250], ['Sauce colombo (lait de coco, oignon, épices)', 40, 'ml', 500], ['Riz long (poids sec)', 50, 'g', 250], ['Haricots rouges cuits', 30, 'g', 250], ['Banane plantain mûre', 60, 'g', 300]],
        'Cuire le colombo la veille, refroidir en cellule. Riz cuit avec les haricots rouges. Bananes plantain en tranches, poêlées le matin. Dresser dans le bol kraft micro-ondable.'],
      ['Dessert', 'Part de flan coco maison', 100, [['Flan coco (part de 100 g, fabrication maison)', 1, 'pièce', 80]], 'Démouler, couper en parts, en pot fermé.'],
    ] },
  { slug: 'plateau-repas-luberon', nom: 'Plateau Luberon', origine: 'français', prix: 2490, regime: 'vegetarien', temperature: 'froid',
    accroche: 'Un air de Provence, entre marché et potager :',
    allergenes: ['Gluten', 'Œufs', 'Lait', 'Fruits à coque', 'Moutarde'],
    photos: [[568370, 'Quiche aux légumes et aux tomates'], [5419294, 'Part de quiche aux légumes et au fromage']],
    elements: [
      ['Entrée', 'Salade de betteraves, chèvre frais, noix et mâche', 120,
        [['Betterave cuite', 70, 'g', 250], ['Chèvre frais', 30, 'g', 1200], ['Cerneaux de noix', 8, 'g', 1200], ['Mâche', 10, 'g', 1500], ['Vinaigrette à la moutarde', 10, 'ml', 400]],
        'Betterave en dés, chèvre émietté, noix concassées, mâche ; vinaigrette en ramequin.'],
      ['Plat', 'Quiche aux légumes du soleil (part de 150 g), salade de lentilles vertes aux petits légumes', 300,
        [['Pâte brisée', 40, 'g', 300], ['Œuf', 1, 'pièce', 18], ['Crème fraîche', 40, 'g', 400], ['Légumes du soleil grillés surgelés', 60, 'g', 600], ['Emmental râpé', 15, 'g', 800], ['Lentilles vertes (poids sec)', 50, 'g', 250], ['Carottes et échalote', 20, 'g', 150], ['Vinaigrette', 15, 'ml', 400]],
        'Quiche cuite la veille, refroidie, coupée en parts de 150 g. Lentilles cuites, refroidies, assaisonnées avec carottes en brunoise et échalote.'],
      ['Dessert', 'Tarte au citron meringuée', 90, [['Tarte au citron meringuée portion surgelée', 1, 'pièce', 100]], 'Décongeler la veille au réfrigérateur.'],
      ['Pain', 'Petit pain individuel', 50, [['Petit pain individuel', 1, 'pièce', 25]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-cedre', nom: 'Plateau du Cèdre', origine: 'libanais', prix: 2390, regime: 'vegan', temperature: 'froid',
    accroche: 'Nos mezzés libanais, 100 % végétal :',
    allergenes: ['Sésame', 'Gluten'],
    photos: [[8286755, 'Falafels, houmous et crudités'], [39976633, 'Assiette de falafels, houmous et salade']],
    elements: [
      ['Entrée', 'Houmous et taboulé libanais', 140,
        [['Houmous', 60, 'g', 600], ['Taboulé libanais (traiteur)', 80, 'g', 700]],
        'Houmous en ramequin fermé, filet d’huile d’olive ; taboulé dans son bol kraft.'],
      ['Plat', '4 falafels, 2 feuilles de vigne au riz, salade de boulgour à la tomate, sauce tahiné et crudités', 290,
        [['Falafels surgelés (20 g)', 4, 'pièce', 15], ['Feuilles de vigne au riz', 2, 'pièce', 20], ['Salade de boulgour à la tomate', 110, 'g', 600], ['Sauce tahiné', 30, 'g', 800], ['Crudités (tomate, concombre, radis)', 50, 'g', 250]],
        'Falafels cuits au four le matin, refroidis. Boulgour, falafels, feuilles de vigne, crudités ; sauce tahiné en ramequin.'],
      ['Dessert', 'Salade d’oranges à la fleur d’oranger, cannelle et dattes', 100,
        [['Oranges en suprêmes', 90, 'g', 250], ['Dattes', 10, 'g', 800], ['Eau de fleur d’oranger et cannelle', 2, 'ml', 1500]], 'En pot fermé.'],
      ['Pain', 'Pain pita', 60, [['Pain pita', 1, 'pièce', 30]], 'En sachet individuel.'],
    ] },
  { slug: 'plateau-repas-fleur-de-lotus', nom: 'Plateau Fleur de Lotus', origine: 'chinois', prix: 2390, regime: 'vegan', temperature: 'chaud',
    accroche: 'Un déjeuner végétal à la chinoise, croquant et parfumé :',
    allergenes: ['Soja', 'Gluten', 'Sésame'],
    photos: [[5848482, 'Tofu sauté aux légumes et champignons'], [15801053, 'Rouleaux aux légumes et leurs sauces']],
    elements: [
      ['Entrée', '3 nems aux légumes, salade, menthe et sauce aigre-douce', 115,
        [['Nems aux légumes (25 g)', 3, 'pièce', 18], ['Salade et menthe', 20, 'g', 1000], ['Sauce aigre-douce', 20, 'ml', 400]],
        'Cuire les nems au four le matin, refroidir. Salade et menthe à côté ; sauce en ramequin fermé.'],
      ['Plat', 'Tofu sauté aux légumes croquants et champignons noirs, sauce soja-gingembre, riz parfumé', 360,
        [['Tofu ferme', 90, 'g', 600], ['Brocoli', 50, 'g', 300], ['Poivron', 30, 'g', 300], ['Pois gourmands', 30, 'g', 700], ['Champignons noirs réhydratés', 20, 'g', 1200], ['Sauce soja, gingembre et huile de sésame', 20, 'ml', 500], ['Riz jasmin (poids sec)', 60, 'g', 220]],
        'Tofu en dés doré au wok, légumes saisis croquants, sauce ; refroidir en cellule. Riz cuit, refroidi. Dresser dans le bol kraft micro-ondable.'],
      ['Dessert', 'Salade de litchis et mangue', 100, [['Litchis au sirop égouttés', 50, 'g', 500], ['Mangue en dés surgelée', 50, 'g', 500]], 'En pot fermé.'],
    ] },
];
const SLUGS = PLATEAUX.map(p => p.slug);

const g = n => `${n} g`;
const poidsTotal = d => d.elements.reduce((t, e) => t + e[2], 0);
function ficheTechnique(d, emballage = EMBALLAGE) {
  const chaud = d.temperature === 'chaud';
  return {
    elements: d.elements.map(([titre, nom, grammes, ingr, preparation]) => ({ titre, nom, grammes, preparation,
      ingredients: ingr.map(([n, qte, unite, prixCents]) => ({ nom: n, qte, unite, prixCents })) })),
    emballageCents: emballage, moMinutes: MO_MIN, tauxHoraireCents: TAUX, tempsPrepa: '8 min par plateau (hors cuissons faites à l’avance)',
    conservation: chaud
      ? 'Entre 0 °C et +3 °C, du laboratoire jusqu’à la livraison. À réchauffer chez le client : bol du plat 2 minutes au micro-ondes, couvercle retiré. À consommer le jour de la livraison.'
      : 'Entre 0 °C et +3 °C, du laboratoire jusqu’à la livraison. Prêt à déguster, rien à réchauffer. À consommer le jour de la livraison.',
    assemblage: [
      'Travailler sur un plan de travail propre et désinfecté, avec gants et charlotte ; ' + (d.regime === 'vegan' ? 'plateau VÉGAN : ustensiles et bacs réservés, aucun produit animal (ni beurre, ni crème, ni œuf, ni miel).' : 'plateau VÉGÉTARIEN : aucune viande, aucun poisson, aucune gélatine.'),
      'Peser chaque élément selon le grammage de la fiche.',
      chaud ? 'Plat chaud dans le bol kraft micro-ondable ; entrée, dessert et sauces dans leurs bols kraft ou ramequins fermés.' : 'Dresser chaque élément dans son bol kraft (entrée 500 ml, plat 500 ml, accompagnement 750 ml), le dessert en barquette kraft ; sauces et vinaigrettes à part, en ramequin fermé.',
      `Fermer le plateau et coller l’étiquette : nom du plateau, « ${d.regime === 'vegan' ? 'Végan' : 'Végétarien'} »${chaud ? ', « À réchauffer »' : ''}, date de fabrication, date limite, allergènes.`,
      'Ranger en chambre froide entre 0 °C et +3 °C jusqu’au départ en caisse frigorifique.'],
    remarques: 'ESTIMATIONS : grammages et prix HT des ingrédients proposés par Claude d’après les prix grossistes courants. À corriger avec vos vrais prix d’achat.',
    estimee: ESTIMEE,
  };
}
const coutHt = (d, emballage = EMBALLAGE) => { const c = FT.calculs(ficheTechnique(d, emballage), { prixCents: d.prix, tva: 10 }); return c.matiere + c.emballage; };
const titre = d => `${d.nom} (${d.origine})`;
const ligne = ([t, nom, grammes]) => `- **${t}** : ${nom.charAt(0).toLowerCase() + nom.slice(1)} (${g(grammes)})`;

async function creerPlateauxVegetariens(store, liste = PLATEAUX, drapeau = '_migr/plateauxVegetariens', photosLocales = false) {
  if (await store.get(drapeau)) return [];
  const now = new Date().toISOString(), faits = [];
  const PR = require('./plateaux-repas');
  const ref = (await store.get('produits/plateau-repas-riviera')) || {};
  const groupesRef = (ref.groupes || []).length ? ref.groupes : [PR.GROUPE_BOISSON, PR.GROUPE_PAIN, PR.GROUPE_SAC];
  const boissons = (ref.sousPhoto || []).filter(l => /^- \*\*Boissons?|abus d’alcool/.test(l));
  const commande = (ref.sousPhoto || []).find(l => /^À commander/.test(l)) || 'À commander la veille avant midi pour le lendemain.';
  for (const [i, d] of liste.entries()) {
    if (!(await store.get('produits/' + d.slug))) {
      const chaud = d.temperature === 'chaud', sansPain = !d.elements.some(e => e[0] === 'Pain');
      const extrait = d.elements.filter(([t]) => t !== 'Pain').map(([, n]) => n.replace(/\s*\([^)]*\)/g, '')).join(' · ') + '.';
      const regimeTxt = d.regime === 'vegan' ? '🌱 Plateau végan : aucun produit d’origine animale.' : '🌿 Plateau végétarien : sans viande ni poisson.';
      await store.set('produits/' + d.slug, {
        id: d.slug, slug: d.slug, rubrique: PR.SLUG, autresRubriques: [], rangement: chaud ? 'plateaux-jour' : 'plateaux-froids', moisPlateau: [],
        titre: titre(d), origine: d.origine, temperature: d.temperature, ...(chaud ? {} : { froid: true }),
        prixCents: d.prix, coutCents: Math.round(coutHt(d) * 1.1), prixTexte: null, unite: 'plateau', min: 1, minimumTexte: null,
        delaiCommande: 'la veille avant midi pour le lendemain', minCommandeCents: PR.MIN_CMD,
        extrait, description: [extrait],
        sousPhoto: [d.accroche, '', ...(chaud ? ['**🔥 ' + PR.MENTION_MICRO_ONDES + '.**', ''] : []), ...d.elements.map(ligne), ...boissons, '',
          regimeTxt,
          `Environ ${poidsTotal(d)} g par plateau. ${chaud ? 'Le plat se réchauffe 2 minutes au micro-ondes, en remuant à mi-chauffe.' : 'Un plateau 100 % froid, prêt à déguster : rien à réchauffer.'}`,
          'Livré dans des bols kraft à couvercle transparent (dessert en barquette kraft), avec la carte du menu, ' + (d.origine === 'chinois' ? 'baguettes, ' : '') + 'couverts, serviette et condiments.',
          commande],
        sousPhotoAuto: false,
        photos: d.photos.map(([id, alt]) => ({ src: photosLocales ? id : pexels(id), alt })), photosOrigine: [],
        video: null, sections: [], details: [], variantes: [], regles: {},
        groupes: groupesRef.filter(x => !(sansPain && x.id === 'pain')).map(x => ({ ...x })),
        ordre: d.ordre ?? 50 + i, statut: 'visible', maison: false, tva: 10, allergenes: d.allergenes, allergenesAuto: false,
        regime: d.regime, ...(d.regime === 'vegan' ? { halal: true } : {}), aCompleter: false,
        creeLe: now, updatedAt: now,
      });
      faits.push(d.slug);
    }
    if (!(await store.get('fichesTechniques/' + d.slug))) await store.set('fichesTechniques/' + d.slug, { ...ficheTechnique(d), majLe: now, majPar: 'Claude (estimations)' });
  }
  await store.set(drapeau, { at: now, faits });
  return faits;
}

module.exports = { PLATEAUX, SLUGS, ficheTechnique, coutHt, poidsTotal, titre, pexels, creerPlateauxVegetariens };
