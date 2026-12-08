'use strict';
/* Plateau chinois 100 % vapeur (Jean-Luc, 2026-12-03) : « un plateau Dim Sum, entièrement en vapeur, 12 vapeurs avec un dessert,
   et en entrée salade de chou ; le soja et tout ce dont on a besoin pour les vapeurs, baguettes et autres ; la fiche technique ;
   de belles photos de vapeur ; un nom plus accrocheur ; pas trop cher, au prix minimum ».
   - Nom choisi par Claude (Jean-Luc ne veut pas de choix A/B/C) : « Panier de Bambou », le panier où cuisent les dim sum.
   - Prix : 23,90 € TTC, le plancher des plateaux (PR #756). Prix d'achat = matière + emballage de la fiche technique (× 1,1).
   - 12 dim sum vapeur, une seule composition (pas de choix) : 3 har gow, 3 siu mai, 2 brioches au porc laqué, 2 raviolis au
     poulet, 2 raviolis aux légumes ; dessert vapeur : 3 perles de coco. Sauces à part, baguettes + cuillère + fourchette.
   - À réchauffer (barquette micro-ondable) : temperature 'chaud', pavé « Plat à réchauffer ».
   - Boissons et caisse réfrigérée : celles du Jardin de Canton (dont la bière chinoise Tsingtao).
   - Photos : photos de Jean-Luc (brouillon), le logo gravé sur le panier des har gow effacé.
   - Fiche technique : grammages et prix HT ESTIMÉS (grossistes asiatiques d'Île-de-France), bandeau « Estimation à vérifier ».
   Créé une fois (_migr/plateauDimSum) ; une fiche déjà présente n'est jamais réécrite. */
const FT = require('./fiches-techniques');

const SLUG = 'plateau-repas-panier-de-bambou';
const NOM = 'Plateau Panier de Bambou';
const PRIX = 2390;
const DOSSIER = '/site/c/plateaux-repas/dim-sum/';
const ESTIMEE = 'Grammages et prix d’achat HT estimés le 3 décembre 2026 d’après les prix des grossistes asiatiques d’Île-de-France (Tang Frères, Paris Store, Metro) : à vérifier avec vos factures et vos pesées.';

/* [titre, nom, grammage total, [[ingrédient, quantité, unité, prix HT en centimes au kg / litre / pièce]], préparation] */
const ELEMENTS = [
  ['Entrée', 'Salade de chou croquante, carottes et sésame, sauce au vinaigre de riz', 150,
    [['Chou blanc émincé', 80, 'g', 120], ['Chou rouge émincé', 20, 'g', 150], ['Carottes en julienne', 30, 'g', 120], ['Sauce vinaigre de riz, huile de sésame et sucre', 17, 'ml', 650], ['Graines de sésame grillées', 2, 'g', 800], ['Coriandre fraîche', 1, 'g', 2500]],
    'Émincer finement les choux, carottes en julienne. Mélanger, parsemer de sésame et de coriandre ; sauce à part en ramequin fermé (le chou reste croquant).'],
  ['14 dim sum vapeur', '3 har gow aux crevettes, 3 siu mai au porc et aux crevettes, 2 brioches vapeur au porc laqué, 3 raviolis au poulet et à la ciboulette, 3 raviolis aux légumes', 380,
    [['Har gow (ravioli de crevettes, 22 g)', 3, 'pièce', 32], ['Siu mai porc-crevettes (25 g)', 3, 'pièce', 28], ['Char siu bao, brioche vapeur au porc laqué (45 g)', 2, 'pièce', 45], ['Ravioli poulet-ciboulette (25 g)', 3, 'pièce', 25], ['Ravioli aux légumes (25 g)', 3, 'pièce', 20]],
    'Cuire les dim sum surgelés 8 à 10 minutes à la vapeur (brioches 12 minutes), sur papier perforé. Refroidir rapidement en cellule (+3 °C en moins de 2 h). Ranger les 14 pièces sans qu’elles se touchent dans le bol kraft micro-ondable, sur une feuille de papier cuisson.'],
  ['Sauces', 'Sauce soja, vinaigre noir au gingembre et huile pimentée', 45,
    [['Sauce soja', 20, 'ml', 350], ['Vinaigre noir de Chinkiang et gingembre en julienne', 15, 'ml', 500], ['Huile pimentée', 10, 'ml', 1200]],
    'En trois ramequins fermés.'],
  ['Dessert', '3 perles de coco, gâteaux de riz gluant cuits à la vapeur', 105,
    [['Perles de coco (35 g)', 3, 'pièce', 30]],
    'Cuire 8 minutes à la vapeur avec les dim sum ou servir à température ambiante ; en caissettes.'],
];
const ACCESSOIRES = 'Baguettes, cuillère chinoise, fourchette, serviette et lingette (comptés dans les couverts).';

const g = n => n >= 1000 ? `${String(Math.round(n / 10) / 100).replace('.', ',')} kg` : `${n} g`;
function ficheTechnique(emballage = FT.EMBALLAGE_PLATEAU) {
  return {
    elements: ELEMENTS.map(([titre, nom, grammes, ingr, preparation]) => ({ titre, nom, grammes, preparation,
      ingredients: ingr.map(([n, qte, unite, prixCents]) => ({ nom: n, qte, unite, prixCents })) })),
    emballageCents: emballage, moMinutes: 8, tauxHoraireCents: 2200, tempsPrepa: '8 min par plateau (cuisson vapeur à part, par fournées)',
    conservation: 'Entre 0 °C et +3 °C, du laboratoire jusqu’à la livraison. À réchauffer chez le client : bol des dim sum 2 minutes au micro-ondes, couvercle retiré, avec une cuillère à soupe d’eau. À consommer le jour de la livraison.',
    assemblage: [
      'Travailler sur un plan de travail propre et désinfecté, avec gants et charlotte.',
      'Cuire les dim sum à la vapeur par fournées, refroidir en cellule, puis peser : 14 pièces par plateau (3 har gow, 3 siu mai, 2 brioches, 3 raviolis poulet, 3 raviolis légumes).',
      'Dresser les dim sum dans le bol kraft micro-ondable, la salade de chou dans son bol kraft, les perles de coco en caissettes.',
      'Ajouter les trois sauces en ramequins fermés et les accessoires : ' + ACCESSOIRES.charAt(0).toLowerCase() + ACCESSOIRES.slice(1),
      'Fermer le plateau et coller l’étiquette : nom du plateau, « À réchauffer », date de fabrication, date limite, allergènes.',
      'Ranger en chambre froide entre 0 °C et +3 °C jusqu’au départ en caisse frigorifique.'],
    remarques: 'ESTIMATIONS : grammages et prix HT des ingrédients proposés par Claude d’après les prix des dim sum surgelés chez les grossistes asiatiques. À corriger avec vos vrais prix d’achat.',
    estimee: ESTIMEE,
  };
}
const coutHt = () => { const c = FT.calculs(ficheTechnique(), { prixCents: PRIX, tva: 10 }); return c.matiere + c.emballage; };
const poidsTotal = () => ELEMENTS.reduce((t, e) => t + e[2], 0);

const EXTRAIT = '14 dim sum vapeur : har gow, siu mai, brioches au porc laqué, raviolis au poulet et aux légumes · Salade de chou · 3 perles de coco.';
const PHOTOS = [
  { src: DOSSIER + 'har-gow-vapeur.webp', alt: 'Har gow aux crevettes fumants dans leur panier vapeur en bambou' },
  { src: DOSSIER + 'siu-mai-panier.webp', alt: 'Siu mai au porc et aux crevettes dans un panier vapeur' },
  { src: DOSSIER + 'raviolis-legumes-vapeur.webp', alt: 'Raviolis aux légumes dans un panier vapeur en bambou, sauce soja et baguettes' },
  { src: DOSSIER + 'bouchees-crevettes-baguettes.webp', alt: 'Bouchées vapeur aux crevettes, sauce soja et baguettes' },
];

async function creerPlateauDimSum(store) {
  if (await store.get('_migr/plateauDimSum')) return false;
  const now = new Date().toISOString();
  if (!(await store.get('produits/' + SLUG))) {
    const PR = require('./plateaux-repas');
    const canton = (await store.get('produits/plateau-repas-jardin-de-canton')) || {};
    const groupes = (canton.groupes || []).filter(x => ['boisson', 'alcool', 'sac'].includes(x.id)).map(x => ({ ...x }));
    if (!groupes.length) groupes.push(PR.GROUPE_BOISSON, PR.GROUPE_SAC);
    const boissons = (canton.sousPhoto || []).filter(l => /^- \*\*Boissons?|abus d’alcool/.test(l));
    const commande = (canton.sousPhoto || []).find(l => /^À commander/.test(l)) || 'À commander la veille avant midi pour le lendemain.';
    await store.set('produits/' + SLUG, {
      id: SLUG, slug: SLUG, rubrique: PR.SLUG, autresRubriques: [], rangement: 'plateaux-jour', moisPlateau: [],
      titre: NOM + ' (chinois)', origine: 'chinois', temperature: 'chaud',
      prixCents: PRIX, coutCents: Math.round(coutHt() * 1.1), prixTexte: null, unite: 'plateau', min: 1, minimumTexte: null,
      delaiCommande: 'la veille avant midi pour le lendemain', minCommandeCents: PR.MIN_CMD,
      extrait: EXTRAIT, description: [EXTRAIT],
      sousPhoto: ['Un déjeuner 100 % vapeur, comme dans une maison de thé de Hong Kong :', '',
        '**🔥 ' + PR.MENTION_MICRO_ONDES + '.**', '',
        `- **Entrée** : salade de chou croquante, carottes et sésame, sauce au vinaigre de riz (${g(150)})`,
        `- **14 dim sum vapeur** : 3 har gow aux crevettes, 3 siu mai au porc et aux crevettes, 2 brioches vapeur au porc laqué (char siu bao), 3 raviolis au poulet et à la ciboulette, 3 raviolis aux légumes (${g(380)})`,
        '- **Dessert** : 3 perles de coco, petits gâteaux de riz gluant cuits à la vapeur (105 g)',
        '- **Sauces** : sauce soja, vinaigre noir au gingembre et huile pimentée, chacune dans son petit pot',
        ...boissons, '',
        `Environ ${poidsTotal()} g par plateau. Livré dans des bols kraft à couvercle transparent (dessert en barquette kraft), le tout réuni dans un coffret kraft Magnolia avec la carte du menu, baguettes, cuillère chinoise, fourchette, serviette et lingette.`,
        commande],
      sousPhotoAuto: false,
      photos: PHOTOS.map(p => ({ ...p })), photosOrigine: [],
      video: null, sections: [], details: [], variantes: [], regles: {}, groupes,
      ordre: (typeof canton.ordre === 'number' ? canton.ordre : -0.5) + 0.05, statut: 'visible', maison: false, tva: 10,
      allergenes: ['Crustacés', 'Gluten', 'Soja', 'Sésame', 'Œufs'], allergenesAuto: false, regime: '', aCompleter: false,
      creeLe: now, updatedAt: now,
    });
  }
  if (!(await store.get('fichesTechniques/' + SLUG))) await store.set('fichesTechniques/' + SLUG, { ...ficheTechnique(), majLe: now, majPar: 'Claude (estimations)' });
  await store.set('_migr/plateauDimSum', { at: now });
  return true;
}

/* Jean-Luc, 2026-12-08 : « c'est 14 dim sum et non pas 12 » : 3 raviolis au poulet et 3 raviolis aux légumes (au lieu de 2 + 2).
   Corrige une fois la fiche déjà en ligne (textes, prix d'achat, fiche technique) ; prix de vente inchangé. */
function vers14(t) {
  return String(t).replace(/12 dim sum/g, '14 dim sum').replace(/12 pièces/g, '14 pièces')
    .replace(/2 raviolis au poulet/g, '3 raviolis au poulet').replace(/2 raviolis aux légumes/g, '3 raviolis aux légumes')
    .replace(/2 raviolis poulet, 2 raviolis légumes/g, '3 raviolis poulet, 3 raviolis légumes')
    .replace(/(aux légumes \()330 g\)/g, '$1380 g)').replace(/Environ (\d+) g par plateau/, (m, n) => `Environ ${Number(n) + 50} g par plateau`);
}
const v14 = x => typeof x === 'string' ? vers14(x) : Array.isArray(x) ? x.map(v14) : x;
async function dimSum14(store) {
  if (await store.get('_migr/plateauDimSum14')) return false;
  const p = await store.get('produits/' + SLUG), now = new Date().toISOString();
  if (p && JSON.stringify(p).includes('12 dim sum')) await store.set('produits/' + SLUG, { ...p, extrait: v14(p.extrait), description: v14(p.description), sousPhoto: v14(p.sousPhoto),
    coutCents: Math.round(coutHt() * 1.1), updatedAt: now });
  const f = await store.get('fichesTechniques/' + SLUG);
  if (f && JSON.stringify(f).includes('12 dim sum')) {
    const neuve = ficheTechnique(f.emballageCents ?? FT.EMBALLAGE_PLATEAU);
    const elements = (f.elements || []).map(e => {
      if (!/dim sum/i.test(e.titre || '')) return e;
      const n = neuve.elements.find(x => /dim sum/i.test(x.titre));
      return { ...e, titre: n.titre, nom: n.nom, grammes: n.grammes, preparation: n.preparation,
        ingredients: (e.ingredients || []).map(i => /^Ravioli/.test(i.nom) ? { ...i, qte: 3 } : i) };
    });
    await store.set('fichesTechniques/' + SLUG, { ...f, elements, assemblage: v14(f.assemblage), majLe: now });
  }
  await store.set('_migr/plateauDimSum14', { at: now });
  return !!p;
}

module.exports = { SLUG, NOM, PRIX, ELEMENTS, PHOTOS, ficheTechnique, coutHt, poidsTotal, creerPlateauDimSum, dimSum14, vers14 };
